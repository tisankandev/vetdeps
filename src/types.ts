export type VerdictLevel = "critical" | "warn" | "ok";

export type ReasonCode =
  | "known-malware"
  | "not-found"
  | "name-confusion"
  | "brand-new"
  | "low-adoption"
  | "install-script"
  | "unchecked";

export interface Reason {
  code: ReasonCode;
  /** Human readable, with the evidence inline. Reasons, never scores. */
  message: string;
}

export interface PackageRef {
  name: string;
  version?: string;
}

export interface Advisory {
  id: string;
  summary: string;
  /** True for OSV MAL- advisories and GHSA advisories describing malicious code. */
  malicious: boolean;
}

export interface PackageFacts {
  name: string;
  version?: string;
  exists: boolean | null;
  weeklyDownloads: number | null;
  createdAt: string | null;
  versionCount: number | null;
  hasInstallScript: boolean | null;
  repository: string | null;
  advisories: Advisory[];
  /** Set when the package was deliberately not checked. Never treated as risk. */
  skipped?: "private-registry";
}

export interface Verdict {
  name: string;
  version?: string;
  level: VerdictLevel;
  reasons: Reason[];
}

export type FetchLike = typeof globalThis.fetch;
