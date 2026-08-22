import test from "node:test";
import assert from "node:assert/strict";
import { parseInstallCommand } from "./agent-hook.js";

test("pulls packages out of an npm install", () => {
  assert.deepEqual(parseInstallCommand("npm install express lodash"), ["express", "lodash"]);
});

test("handles the i and add aliases across package managers", () => {
  assert.deepEqual(parseInstallCommand("npm i express"), ["express"]);
  assert.deepEqual(parseInstallCommand("pnpm add express"), ["express"]);
  assert.deepEqual(parseInstallCommand("yarn add express"), ["express"]);
  assert.deepEqual(parseInstallCommand("bun add express"), ["express"]);
});

test("ignores flags", () => {
  assert.deepEqual(parseInstallCommand("npm install --save-dev typescript"), ["typescript"]);
  assert.deepEqual(parseInstallCommand("npm i -D vitest"), ["vitest"]);
});

test("keeps scoped and versioned specs intact", () => {
  assert.deepEqual(parseInstallCommand("npm i @types/node@20.1.0"), ["@types/node@20.1.0"]);
});

test("returns nothing for a bare install that only restores a lockfile", () => {
  assert.deepEqual(parseInstallCommand("npm install"), []);
  assert.deepEqual(parseInstallCommand("npm ci"), []);
});

test("returns nothing for an unrelated command", () => {
  assert.deepEqual(parseInstallCommand("git status"), []);
  assert.deepEqual(parseInstallCommand("npm run build"), []);
});

test("finds an install inside a chained command", () => {
  assert.deepEqual(parseInstallCommand("cd app && npm i express"), ["express"]);
});
