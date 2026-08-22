import test from "node:test";
import assert from "node:assert/strict";
import { findConfusableMatches, allowedDistance } from "./similarity.js";

const corpus = new Set([
  "express", "lodash", "@types/node", "node-fetch", "ajv", "jscodeshift",
  "eslint-plugin-unused-imports", "eslint-plugin-prettier", "react-dom", "prettier"
]);

test("allowedDistance scales with name length", () => {
  assert.equal(allowedDistance(3), 0);
  assert.equal(allowedDistance(6), 1);
  assert.equal(allowedDistance(14), 2);
});

test("catches a dropped ecosystem prefix", () => {
  const m = findConfusableMatches("unused-imports", corpus);
  assert.equal(m[0]?.target, "eslint-plugin-unused-imports");
  assert.equal(m[0]?.rule, "prefix-drop");
});

test("catches a simple typo", () => {
  const m = findConfusableMatches("lodahs", corpus);
  assert.equal(m[0]?.target, "lodash");
});

test("resolves a typo to the nearest target, not an arbitrary one", () => {
  const m = findConfusableMatches("expres", corpus);
  assert.equal(m[0]?.target, "express");
});

test("catches a dropped scope", () => {
  const m = findConfusableMatches("types-node", corpus);
  assert.equal(m[0]?.target, "@types/node");
});

test("catches reordered words", () => {
  const m = findConfusableMatches("fetch-node", corpus);
  assert.equal(m[0]?.rule, "reorder");
  assert.equal(m[0]?.target, "node-fetch");
});

test("treats underscores and dots as separators", () => {
  const m = findConfusableMatches("node_fetch", corpus);
  assert.equal(m[0]?.target, "node-fetch");
});

test("never flags a package that is itself in the corpus", () => {
  assert.deepEqual(findConfusableMatches("express", corpus), []);
});

// Regression: the prototype flagged the legitimate package znv as a typo of ajv.
// Short names are naturally close together, which is why distance scales with length.
test("does not flag short legitimate names", () => {
  assert.deepEqual(findConfusableMatches("znv", corpus), []);
  assert.deepEqual(findConfusableMatches("ky", corpus), []);
});

test("does not flag an unrelated legitimate name", () => {
  assert.deepEqual(findConfusableMatches("react-fetch-hook", corpus), []);
});

// Regression: these are legitimate packages. Stripping an affix from the candidate
// flagged both, which is the kind of false positive that gets a security tool deleted.
test("does not flag legitimate companion packages", () => {
  const wide = new Set(["chalk", "vue", "express"]);
  assert.deepEqual(findConfusableMatches("chalk-cli", wide), []);
  assert.deepEqual(findConfusableMatches("vite-plugin-vue", wide), []);
});

test("still catches a dropped prefix, which is the valuable direction", () => {
  const m = findConfusableMatches("unused-imports", corpus);
  assert.equal(m[0]?.rule, "prefix-drop");
  assert.equal(m[0]?.target, "eslint-plugin-unused-imports");
});
