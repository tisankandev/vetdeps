import test from "node:test";
import assert from "node:assert/strict";
import { scorePackage, ADOPTION_FLOOR } from "./score.js";
import type { PackageFacts } from "../types.js";

const corpus = new Set(["express", "eslint-plugin-unused-imports"]);

const facts = (over: Partial<PackageFacts>): PackageFacts => ({
  name: "x", exists: true, weeklyDownloads: 1_000_000, createdAt: "2015-01-01T00:00:00.000Z",
  versionCount: 50, hasInstallScript: false, repository: "git+https://github.com/a/b.git",
  advisories: [], ...over
});

test("known malware is critical", () => {
  const v = scorePackage(facts({
    name: "@ctrl/tinycolor",
    advisories: [{ id: "MAL-2025-47141", summary: "Malicious code", malicious: true }]
  }), corpus);
  assert.equal(v.level, "critical");
  assert.equal(v.reasons[0].code, "known-malware");
});

test("a package that does not exist is critical", () => {
  const v = scorePackage(facts({ name: "totally-made-up", exists: false }), corpus);
  assert.equal(v.level, "critical");
  assert.equal(v.reasons[0].code, "not-found");
});

test("a confusable low adoption package warns and names the target", () => {
  const v = scorePackage(facts({ name: "unused-imports", weeklyDownloads: 201 }), corpus);
  assert.equal(v.level, "warn");
  const reason = v.reasons.find((r) => r.code === "name-confusion");
  assert.ok(reason);
  assert.match(reason!.message, /eslint-plugin-unused-imports/);
  assert.match(reason!.message, /201/);
});

// The adoption gate. Real adoption means it is not a fresh squat.
test("a confusable package with real adoption is not flagged for confusion", () => {
  const v = scorePackage(facts({ name: "unused-imports", weeklyDownloads: ADOPTION_FLOOR + 1 }), corpus);
  assert.equal(v.reasons.find((r) => r.code === "name-confusion"), undefined);
});

test("a brand new package with almost no adoption warns", () => {
  const v = scorePackage(facts({
    name: "react-codeshift", weeklyDownloads: 1, versionCount: 1,
    createdAt: new Date(Date.now() - 5 * 86_400_000).toISOString()
  }), corpus);
  assert.equal(v.level, "warn");
  assert.ok(v.reasons.some((r) => r.code === "brand-new"));
});

test("a popular package is ok", () => {
  const v = scorePackage(facts({ name: "express" }), corpus);
  assert.equal(v.level, "ok");
});

// Fail open. Unknown must never read as risk.
test("a package skipped for privacy is ok and says why", () => {
  const v = scorePackage(facts({ name: "@acme/internal", skipped: "private-registry" }), corpus);
  assert.equal(v.level, "ok");
  assert.equal(v.reasons[0].code, "unchecked");
});

test("missing facts produce ok rather than a false finding", () => {
  const v = scorePackage(facts({
    name: "unknown-thing", exists: null, weeklyDownloads: null, createdAt: null,
    versionCount: null, hasInstallScript: null
  }), corpus);
  assert.equal(v.level, "ok");
});

test("a non-malicious advisory does not make a package critical", () => {
  const v = scorePackage(facts({
    name: "express",
    advisories: [{ id: "GHSA-qw6h-vgh9-j6wx", summary: "express vulnerable to XSS", malicious: false }]
  }), corpus);
  assert.equal(v.level, "ok");
});
