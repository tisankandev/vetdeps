import { findConfusableMatches } from "./similarity.js";
import type { PackageFacts, Reason, Verdict } from "../types.js";

/**
 * Every name in the corpus is a high-impact package, so corpus membership already
 * is the popularity signal. A candidate that is confusable with one and sits below
 * this floor has no real adoption of its own. Measured squats: 1, 3, 4 and 201
 * weekly downloads, so the margin here is roughly 250x.
 */
export const ADOPTION_FLOOR = 50_000;
const NEW_PACKAGE_DAYS = 30;

const daysSince = (iso: string): number => (Date.now() - Date.parse(iso)) / 86_400_000;
const format = (n: number): string => n.toLocaleString("en-US");

export function scorePackage(facts: PackageFacts, corpus: Set<string>): Verdict {
  const base = { name: facts.name, version: facts.version };

  if (facts.skipped === "private-registry") {
    return { ...base, level: "ok", reasons: [{
      code: "unchecked",
      message: "resolved from a private registry, so it was not sent to any public API"
    }] };
  }

  const malicious = facts.advisories.filter((a) => a.malicious);
  if (malicious.length > 0) {
    return { ...base, level: "critical", reasons: [{
      code: "known-malware",
      message: `known malicious package: ${malicious.map((a) => a.id).join(", ")}`
    }] };
  }

  if (facts.exists === false) {
    return { ...base, level: "critical", reasons: [{
      code: "not-found",
      message: "this package does not exist on the npm registry"
    }] };
  }

  const reasons: Reason[] = [];
  const downloads = facts.weeklyDownloads;
  const lowAdoption = downloads !== null && downloads < ADOPTION_FLOOR;

  if (lowAdoption) {
    const match = findConfusableMatches(facts.name, corpus)[0];
    if (match) {
      reasons.push({
        code: "name-confusion",
        message: `looks like ${match.target}, but has only ${format(downloads!)} weekly downloads`
      });
    }
  }

  if (facts.createdAt && daysSince(facts.createdAt) < NEW_PACKAGE_DAYS && lowAdoption) {
    reasons.push({
      code: "brand-new",
      message: `first published ${Math.round(daysSince(facts.createdAt))} days ago with ${format(downloads!)} weekly downloads`
    });
  }

  if (facts.hasInstallScript === true && lowAdoption) {
    reasons.push({
      code: "install-script",
      message: "runs an install script, and has little adoption to vouch for it"
    });
  }

  return { ...base, level: reasons.length > 0 ? "warn" : "ok", reasons };
}
