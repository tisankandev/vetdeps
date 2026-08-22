// Public API. The CLI is the product, but everything it uses is exported and typed
// so vetdeps can be embedded in other tools.
export { auditPackages, REGISTRY_TTL_MS } from "./engine/audit.js";
export { scorePackage, ADOPTION_FLOOR } from "./engine/score.js";
export { findConfusableMatches, allowedDistance, damerauLevenshtein } from "./engine/similarity.js";
export { readProject, isPublicRegistry } from "./engine/project.js";
export { loadCorpus } from "./engine/corpus.js";
export { Cache, defaultCacheDir } from "./engine/cache.js";

export { fetchRegistryFacts } from "./sources/registry.js";
export { fetchWeeklyDownloads, BULK_LIMIT } from "./sources/downloads.js";
export { fetchAdvisories, OSV_BATCH } from "./sources/osv.js";

export { renderReport, supportsColor } from "./surfaces/report.js";
export { parseInstallCommand } from "./surfaces/agent-hook.js";
export { parseSpec } from "./surfaces/spec.js";

export type { Match } from "./engine/similarity.js";
export type { ProjectRef } from "./engine/project.js";
export type { AuditOptions } from "./engine/audit.js";
export type { RegistryFacts } from "./sources/registry.js";
export type { ReportOptions } from "./surfaces/report.js";
export type {
  Advisory, FetchLike, PackageFacts, PackageRef,
  Reason, ReasonCode, Verdict, VerdictLevel
} from "./types.js";
