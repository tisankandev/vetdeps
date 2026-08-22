import type { Advisory, FetchLike, PackageRef } from "../types.js";

export const OSV_BATCH = 100;
const ENDPOINT = "https://api.osv.dev/v1/querybatch";

const keyOf = (ref: PackageRef): string => `${ref.name}@${ref.version ?? ""}`;

/**
 * MAL- advisories are OSV's malicious package feed. GHSA advisories are only
 * treated as malicious when the summary says so, because most GHSA entries are
 * ordinary vulnerabilities rather than planted code.
 */
const isMalicious = (id: string, summary: string): boolean =>
  id.startsWith("MAL-") || /malicious|embedded malicious code/i.test(summary);

export async function fetchAdvisories(
  refs: PackageRef[],
  fetchImpl: FetchLike = fetch
): Promise<Map<string, Advisory[]>> {
  const out = new Map<string, Advisory[]>();

  for (let i = 0; i < refs.length; i += OSV_BATCH) {
    const batch = refs.slice(i, i + OSV_BATCH);
    try {
      const res = await fetchImpl(ENDPOINT, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          queries: batch.map((r) => ({
            package: { name: r.name, ecosystem: "npm" },
            ...(r.version ? { version: r.version } : {})
          }))
        })
      });
      if (!res.ok) continue;

      const body = (await res.json()) as { results?: Array<{ vulns?: Array<{ id: string; summary?: string }> }> };
      body.results?.forEach((result, index) => {
        const vulns = result?.vulns;
        if (!vulns?.length) return;
        out.set(keyOf(batch[index]), vulns.map((v) => ({
          id: v.id,
          summary: v.summary ?? "",
          malicious: isMalicious(v.id, v.summary ?? "")
        })));
      });
    } catch {
      // Fail open.
    }
  }

  return out;
}
