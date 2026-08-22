import type { FetchLike } from "../types.js";

export interface RegistryFacts {
  exists: boolean | null;
  createdAt: string | null;
  versionCount: number | null;
  hasInstallScript: boolean | null;
  repository: string | null;
}

const unknown: RegistryFacts = {
  exists: null, createdAt: null, versionCount: null, hasInstallScript: null, repository: null
};

export async function fetchRegistryFacts(name: string, fetchImpl: FetchLike = fetch): Promise<RegistryFacts> {
  try {
    const res = await fetchImpl(`https://registry.npmjs.org/${encodeURIComponent(name).replace("%40", "@")}`);
    if (res.status === 404) return { ...unknown, exists: false };
    if (!res.ok) return unknown;

    const doc = (await res.json()) as any;
    const latest: string | undefined = doc?.["dist-tags"]?.latest;
    const version = latest ? doc?.versions?.[latest] : undefined;
    const repo = version?.repository;

    return {
      exists: true,
      createdAt: doc?.time?.created ?? null,
      versionCount: doc?.versions ? Object.keys(doc.versions).length : null,
      hasInstallScript: version?.hasInstallScript ?? false,
      repository: typeof repo === "string" ? repo : (repo?.url ?? null)
    };
  } catch {
    return unknown;
  }
}
