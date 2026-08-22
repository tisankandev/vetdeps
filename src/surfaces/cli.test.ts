import test from "node:test";
import assert from "node:assert/strict";
import { parseCliArgs, exitCodeFor, buildInstallCommand } from "./cli.js";
import type { Verdict } from "../types.js";

const verdict = (level: Verdict["level"]): Verdict[] => [{ name: "x", level, reasons: [] }];

test("defaults to auditing the current project", () => {
  assert.equal(parseCliArgs([]).command, "audit");
});

test("treats a bare package name as a single check", () => {
  const parsed = parseCliArgs(["unused-imports"]);
  assert.equal(parsed.command, "check");
  assert.deepEqual(parsed.packages, ["unused-imports"]);
});

test("recognises the install command and its packages", () => {
  const parsed = parseCliArgs(["install", "express", "lodash"]);
  assert.equal(parsed.command, "install");
  assert.deepEqual(parsed.packages, ["express", "lodash"]);
});

test("recognises init and the agent flag", () => {
  const parsed = parseCliArgs(["init", "--agent"]);
  assert.equal(parsed.command, "init");
  assert.equal(parsed.agent, true);
});

test("recognises the strict and json flags", () => {
  const parsed = parseCliArgs(["--strict", "--json"]);
  assert.equal(parsed.strict, true);
  assert.equal(parsed.json, true);
});

test("treats --ci as an alias for --strict", () => {
  assert.equal(parseCliArgs(["--ci"]).strict, true);
});

test("exits 1 on a critical finding", () => {
  assert.equal(exitCodeFor(verdict("critical"), false), 1);
});

test("exits 0 on a warning by default", () => {
  assert.equal(exitCodeFor(verdict("warn"), false), 0);
});

test("exits 1 on a warning under strict", () => {
  assert.equal(exitCodeFor(verdict("warn"), true), 1);
});

test("exits 0 when everything passes", () => {
  assert.equal(exitCodeFor(verdict("ok"), true), 0);
});

test("hands the original install over to npm when nothing is wrong", () => {
  assert.deepEqual(buildInstallCommand(["express"], []), { command: "npm", args: ["install", "express"] });
});

test("passes flags through to the package manager untouched", () => {
  assert.deepEqual(buildInstallCommand(["--save-dev", "typescript"], []),
    { command: "npm", args: ["install", "--save-dev", "typescript"] });
});

test("refuses to hand over when there is a critical finding", () => {
  assert.equal(buildInstallCommand(["bad"], [{ name: "bad", level: "critical", reasons: [] }]), null);
});

test("still hands over on a warning, because a warning is not a block", () => {
  assert.ok(buildInstallCommand(["odd"], [{ name: "odd", level: "warn", reasons: [] }]));
});
