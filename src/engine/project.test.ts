import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readProject, isPublicRegistry } from "./project.js";

const withTempDir = (fn: (dir: string) => void): void => {
  const dir = mkdtempSync(join(tmpdir(), "vetdeps-proj-"));
  try { fn(dir); } finally { rmSync(dir, { recursive: true, force: true }); }
};

test("reads name and version pairs from package-lock.json", () => {
  withTempDir((dir) => {
    writeFileSync(join(dir, "package-lock.json"), JSON.stringify({
      lockfileVersion: 3,
      packages: {
        "": { name: "root" },
        "node_modules/express": { version: "4.18.2", resolved: "https://registry.npmjs.org/express/-/express-4.18.2.tgz" },
        "node_modules/@types/node": { version: "20.1.0", resolved: "https://registry.npmjs.org/@types/node/-/node-20.1.0.tgz" }
      }
    }));
    const refs = readProject(dir);
    assert.deepEqual(refs.find((r) => r.name === "express"), { name: "express", version: "4.18.2" });
    assert.ok(refs.some((r) => r.name === "@types/node"));
  });
});

test("marks packages from a private registry as skipped", () => {
  withTempDir((dir) => {
    writeFileSync(join(dir, "package-lock.json"), JSON.stringify({
      lockfileVersion: 3,
      packages: {
        "node_modules/@acme/internal": { version: "1.0.0", resolved: "https://npm.acme-corp.internal/@acme/internal/-/internal-1.0.0.tgz" }
      }
    }));
    const refs = readProject(dir);
    assert.equal(refs.find((r) => r.name === "@acme/internal")?.private, true);
  });
});

test("reads pnpm-lock.yaml without a yaml parser", () => {
  withTempDir((dir) => {
    writeFileSync(join(dir, "pnpm-lock.yaml"), [
      "lockfileVersion: '9.0'",
      "packages:",
      "  express@4.18.2:",
      "    resolution: {integrity: sha512-abc}",
      "  '@types/node@20.1.0':",
      "    resolution: {integrity: sha512-def}"
    ].join("\n"));
    const refs = readProject(dir);
    assert.ok(refs.some((r) => r.name === "express" && r.version === "4.18.2"));
    assert.ok(refs.some((r) => r.name === "@types/node" && r.version === "20.1.0"));
  });
});

test("falls back to package.json dependency names when there is no lockfile", () => {
  withTempDir((dir) => {
    writeFileSync(join(dir, "package.json"), JSON.stringify({
      dependencies: { express: "^4.18.2" }, devDependencies: { typescript: "^5.6.0" }
    }));
    const refs = readProject(dir);
    assert.ok(refs.some((r) => r.name === "express"));
    assert.ok(refs.some((r) => r.name === "typescript"));
  });
});

test("recognises the public registry host", () => {
  assert.equal(isPublicRegistry("https://registry.npmjs.org/express/-/express-4.18.2.tgz"), true);
  assert.equal(isPublicRegistry("https://npm.acme-corp.internal/x/-/x-1.0.0.tgz"), false);
  assert.equal(isPublicRegistry(undefined), true);
});

test("returns nothing for a directory with no manifest at all", () => {
  withTempDir((dir) => {
    assert.deepEqual(readProject(dir), []);
  });
});
