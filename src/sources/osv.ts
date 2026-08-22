import type { Advisory, FetchLike, PackageRef } from "../types.js";

export const OSV_BATCH = 100;
const QUERYBATCH_ENDPOINT = "https://api.osv.dev/v1/querybatch";
const VULN_ENDPOINT = "https://api.osv.dev/v1/vulns";
const ENRICH_CONCURRENCY = 8;

const keyOf = (ref: PackageRef): string => `${ref.name}@${ref.version ?? ""}`;

/**
 * MAL- is the OpenSSF malicious-packages feed and is the only machine-readable
 * "this is malware" signal OSV offers. GHSA advisories are mostly ordinary CVEs,
 * so they only count as malware when the summary says so outright.
 *
 * Known limit: a compromise that received only a GHSA whose wording avoids the
 * word malicious will not be flagged as malware here. event-stream is the example.
 * Its summary reads "Critical severity vulnerability that affects event-stream and
 * flatmap-stream". It is still surfaced as an advisory, just not as malware.
 * Detecting that class properly needs source analysis, which is out of scope for v1.
 */
const isMalicious = (id: string, summary: string): boolean =>
  id.startsWith("MAL-") || /malicious code|embedded malicious/i.test(summary);

/**
 * querybatch only returns advisory ids, not summaries. Fetch each unique id from
 * the single-vuln endpoint to get its summary, bounded to a handful in flight so a
 * project with many advisories does not fire an unbounded burst of requests.
 */
async function enrichSummaries(ids: Set<string>, fetchImpl: FetchLike): Promise<Map<string, string>> {
  const summaries = new Map<string, string>();
  const queue = Array.from(ids);

  const worker = async (): Promise<void> => {
    while (queue.length > 0) {
      const id = queue.shift();
      if (id === undefined) return;
      try {
        const res = await fetchImpl(`${VULN_ENDPOINT}/${id}`);
        if (!res.ok) continue;
        const body = (await res.json()) as { summary?: string };
        summaries.set(id, body.summary ?? "");
      } catch {
        // Fail open: keep the advisory, just without a summary.
      }
    }
  };

  const workerCount = Math.min(ENRICH_CONCURRENCY, queue.length);
  await Promise.all(Array.from({ length: workerCount }, () => worker()));

  return summaries;
}

export async function fetchAdvisories(
  refs: PackageRef[],
  fetchImpl: FetchLike = fetch
): Promise<Map<string, Advisory[]>> {
  const idsByKey = new Map<string, string[]>();

  // Each OSV_BATCH slice is an independent request, so fetch them through a bounded
  // worker pool instead of one after another. idsByKey.set is safe from multiple
  // workers because each batch writes keys for its own distinct set of refs.
  const batches: PackageRef[][] = [];
  for (let i = 0; i < refs.length; i += OSV_BATCH) {
    batches.push(refs.slice(i, i + OSV_BATCH));
  }

  const queryBatch = async (batch: PackageRef[]): Promise<void> => {
    try {
      const res = await fetchImpl(QUERYBATCH_ENDPOINT, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          queries: batch.map((r) => ({
            package: { name: r.name, ecosystem: "npm" },
            ...(r.version ? { version: r.version } : {})
          }))
        })
      });
      if (!res.ok) return;

      const body = (await res.json()) as { results?: Array<{ vulns?: Array<{ id: string }> }> };
      body.results?.forEach((result, index) => {
        const vulns = result?.vulns;
        if (!vulns?.length) return;
        idsByKey.set(keyOf(batch[index]), vulns.map((v) => v.id));
      });
    } catch {
      // Fail open.
    }
  };

  const batchWorker = async (): Promise<void> => {
    while (batches.length > 0) {
      const batch = batches.shift();
      if (batch === undefined) return;
      await queryBatch(batch);
    }
  };

  const batchWorkerCount = Math.min(ENRICH_CONCURRENCY, batches.length);
  await Promise.all(Array.from({ length: batchWorkerCount }, () => batchWorker()));

  // A clean project has no advisory ids at all, so it triggers zero enrichment requests.
  const uniqueIds = new Set<string>();
  for (const ids of idsByKey.values()) ids.forEach((id) => uniqueIds.add(id));
  const summaries = uniqueIds.size > 0 ? await enrichSummaries(uniqueIds, fetchImpl) : new Map<string, string>();

  const out = new Map<string, Advisory[]>();
  for (const [key, ids] of idsByKey) {
    out.set(key, ids.map((id) => {
      const summary = summaries.get(id) ?? "";
      return { id, summary, malicious: isMalicious(id, summary) };
    }));
  }

  return out;
}
