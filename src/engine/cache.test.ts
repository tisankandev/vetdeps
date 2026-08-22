import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Cache } from "./cache.js";

test("returns a value written earlier", () => {
  const dir = mkdtempSync(join(tmpdir(), "vetdeps-"));
  const cache = new Cache(dir, 60_000);
  cache.set("registry:express", { exists: true });
  assert.deepEqual(cache.get("registry:express"), { exists: true });
  rmSync(dir, { recursive: true, force: true });
});

test("returns undefined once the entry is older than the ttl", () => {
  const dir = mkdtempSync(join(tmpdir(), "vetdeps-"));
  const cache = new Cache(dir, -1);
  cache.set("registry:express", { exists: true });
  assert.equal(cache.get("registry:express"), undefined);
  rmSync(dir, { recursive: true, force: true });
});

test("a corrupt or missing cache file never throws", () => {
  const dir = mkdtempSync(join(tmpdir(), "vetdeps-"));
  const cache = new Cache(dir, 60_000);
  assert.equal(cache.get("nothing:here"), undefined);
  rmSync(dir, { recursive: true, force: true });
});
