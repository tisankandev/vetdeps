import test from "node:test";
import assert from "node:assert/strict";
import { renderReport } from "./report.js";
import type { Verdict } from "../types.js";

const ESC = String.fromCharCode(27);

const verdicts: Verdict[] = [
  { name: "express", version: "4.18.2", level: "ok", reasons: [] },
  { name: "unused-imports", version: "1.0.0", level: "warn", reasons: [
    { code: "name-confusion", message: "looks like eslint-plugin-unused-imports, but has only 201 weekly downloads" }
  ] },
  { name: "@ctrl/tinycolor", version: "4.1.1", level: "critical", reasons: [
    { code: "known-malware", message: "known malicious package: MAL-2025-47141" }
  ] }
];

test("lists critical entries before warnings and hides passing ones", () => {
  const out = renderReport(verdicts, { color: false });
  assert.ok(out.indexOf("@ctrl/tinycolor") < out.indexOf("unused-imports"));
  assert.ok(!out.includes("express"));
});

test("shows the reason next to the package", () => {
  const out = renderReport(verdicts, { color: false });
  assert.match(out, /MAL-2025-47141/);
  assert.match(out, /eslint-plugin-unused-imports/);
});

test("summarises the counts", () => {
  const out = renderReport(verdicts, { color: false });
  assert.match(out, /1 critical/);
  assert.match(out, /1 warning/);
  assert.match(out, /1 ok/);
});

test("says so plainly when nothing is wrong", () => {
  const out = renderReport([{ name: "express", version: "4.18.2", level: "ok", reasons: [] }], { color: false });
  assert.match(out, /1 ok/);
  assert.match(out, /nothing to flag/i);
});

test("emits no escape sequences when color is off", () => {
  assert.equal(renderReport(verdicts, { color: false }).includes(ESC), false);
});

test("emits escape sequences when color is on", () => {
  assert.equal(renderReport(verdicts, { color: true }).includes(ESC), true);
});
