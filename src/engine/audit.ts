import { fetchRegistryFacts } from "../sources/registry.js";
import { fetchWeeklyDownloads } from "../sources/downloads.js";
import { fetchAdvisories } from "../sources/osv.js";
import { scorePackage } from "./score.js";
import { Cache, defaultCacheDir } from "./cache.js";
import type { ProjectRef } from "./project.js";
import type { Advisory, FetchLike, PackageFacts, Verdict } from "../types.js";

export const REGISTRY_TTL_MS = 24 * 60 * 60 * 1000;

export interface AuditOptions {
  corpus: Set<string>;
  fetchImpl?: FetchLike;
  /** Bounded so we never open hundreds of sockets against the registry. */
  concurrency?: number;
  cache?: Cache;
}

type RegistryFacts = Awaited<ReturnType<typeof fetchRegistryFacts>>;

async function mapWithLimit<T, R>(items: T[], limit: number, worker: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await worker(items[index]);
    }
  });
  await Promise.all(runners);
  return results;
}

export async function auditPackages(refs: ProjectRef[], options: AuditOptions): Promise<Verdict[]> {
  const { corpus, fetchImpl = fetch, concurrency = 8 } = options;
  const cache = options.cache ?? new Cache(defaultCacheDir(), REGISTRY_TTL_MS);

  const checkable = refs.filter((r) => !r.private);
  const skipped = refs.filter((r) => r.private);

  // A corpus member can never produce a warning: name-confusion returns empty for
  // it by definition, and brand-new and install-script both need registry fields we
  // deliberately never fetch for it. So its download count cannot change any verdict
  // and asking for it is pure waste. On a real 550 package project this removes 519
  // of them. Advisories are NOT filtered this way, because popular packages are
  // exactly the ones that get compromised.
  const needDownloads = checkable.filter((r) => !corpus.has(r.name));

  const [downloads, advisories] = await Promise.all([
    needDownloads.length
      ? fetchWeeklyDownloads(needDownloads.map((r) => r.name), fetchImpl)
      : Promise.resolve(new Map<string, number>()),
    checkable.length
      ? fetchAdvisories(checkable.map((r) => ({ name: r.name, version: r.version })), fetchImpl)
      : Promise.resolve(new Map<string, Advisory[]>())
  ]);

  // Corpus members are known-good by construction, so they never need a registry call.
  const unknown = checkable.filter((r) => !corpus.has(r.name));
  const registryFacts = new Map<string, RegistryFacts>();
  const fetched = await mapWithLimit(unknown, concurrency, async (ref) => {
    const key = `registry:${ref.name}`;
    const hit = cache.get<RegistryFacts>(key);
    if (hit) return hit;

    const facts = await fetchRegistryFacts(ref.name, fetchImpl);
    // Only cache a definite answer. A failed lookup must be retried, not remembered.
    if (facts.exists !== null) cache.set(key, facts);
    return facts;
  });
  unknown.forEach((ref, index) => registryFacts.set(ref.name, fetched[index]));

  const verdicts = checkable.map((ref) => {
    const registry = registryFacts.get(ref.name);
    const facts: PackageFacts = {
      name: ref.name,
      version: ref.version,
      exists: registry ? registry.exists : true,
      weeklyDownloads: downloads.get(ref.name) ?? null,
      createdAt: registry?.createdAt ?? null,
      versionCount: registry?.versionCount ?? null,
      hasInstallScript: registry?.hasInstallScript ?? null,
      repository: registry?.repository ?? null,
      advisories: advisories.get(`${ref.name}@${ref.version ?? ""}`) ?? []
    };
    return scorePackage(facts, corpus);
  });

  const skippedVerdicts = skipped.map((ref) => scorePackage({
    name: ref.name, version: ref.version, exists: null, weeklyDownloads: null,
    createdAt: null, versionCount: null, hasInstallScript: null, repository: null,
    advisories: [], skipped: "private-registry"
  }, corpus));

  return [...verdicts, ...skippedVerdicts];
}
