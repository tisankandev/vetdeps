import type { FetchLike } from "../types.js";

export const BULK_LIMIT = 128;
const BASE = "https://api.npmjs.org/downloads/point/last-week";
const CONCURRENCY = 16;

async function runWithLimit(tasks: Array<() => Promise<void>>): Promise<void> {
  let next = 0;
  const worker = async (): Promise<void> => {
    while (next < tasks.length) {
      const index = next++;
      await tasks[index]();
    }
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, tasks.length) }, () => worker()));
}

/** Scoped names are not supported by the bulk endpoint, so they go one at a time. */
export async function fetchWeeklyDownloads(
  names: string[],
  fetchImpl: FetchLike = fetch
): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  const scoped = names.filter((n) => n.startsWith("@"));
  const plain = names.filter((n) => !n.startsWith("@"));

  // Each bulk batch and each scoped package is an independent task, run through a
  // bounded worker pool. out.set is safe from multiple workers because every task
  // writes distinct keys.
  const tasks: Array<() => Promise<void>> = [];

  for (let i = 0; i < plain.length; i += BULK_LIMIT) {
    const batch = plain.slice(i, i + BULK_LIMIT);
    tasks.push(async () => {
      try {
        const res = await fetchImpl(`${BASE}/${batch.join(",")}`);
        if (!res.ok) {
          // A lone unscoped name with no download data (never existed, or
          // unpublished) 404s instead of coming back as a null entry in a map,
          // which is how a multi-name batch represents the same "no data"
          // answer. Record the same zero here so a package's adoption signal
          // does not depend on which other names happened to share its batch.
          if (batch.length === 1 && res.status === 404) out.set(batch[0], 0);
          return;
        }
        const body = (await res.json()) as Record<string, { downloads?: number } | null>;
        // A single-name request returns the record directly rather than a map.
        if (batch.length === 1 && body && typeof (body as any).downloads === "number") {
          out.set(batch[0], (body as any).downloads);
          return;
        }
        for (const [name, entry] of Object.entries(body)) {
          if (entry && typeof entry.downloads === "number") {
            out.set(name, entry.downloads);
          } else if (entry === null) {
            // The API answered and said it has no data for this package, which means
            // genuinely no downloads. That is different from the API not answering,
            // where we record nothing and the package stays unknown.
            out.set(name, 0);
          }
        }
      } catch {
        // Fail open: an unknown download count is not a finding.
      }
    });
  }

  for (const name of scoped) {
    tasks.push(async () => {
      try {
        const res = await fetchImpl(`${BASE}/${name}`);
        if (!res.ok) return;
        const body = (await res.json()) as { downloads?: number };
        if (typeof body.downloads === "number") out.set(name, body.downloads);
      } catch {
        // Fail open.
      }
    });
  }

  await runWithLimit(tasks);

  return out;
}
