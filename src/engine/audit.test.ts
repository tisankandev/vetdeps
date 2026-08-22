import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { auditPackages } from "./audit.js";
import { Cache } from "./cache.js";

const corpus = new Set(["express", "eslint-plugin-unused-imports"]);

const tempCache = (): { cache: Cache; dir: string } => {
  const dir = mkdtempSync(join(tmpdir(), "vetdeps-audit-"));
  return { cache: new Cache(dir, 60_000), dir };
};

const fakeFetch = async (url: any, init?: any) => {
  const target = String(url);
  if (target.includes("api.osv.dev")) {
    const body = JSON.parse(init.body);
    return new Response(JSON.stringify({ results: body.queries.map(() => ({})) }), { status: 200 });
  }
  if (target.includes("api.npmjs.org")) {
    const names = target.split("/last-week/")[1].split(",");
    const out: Record<string, unknown> = {};
    for (const n of names) out[n] = { downloads: n === "unused-imports" ? 201 : 5_000_000 };
    return new Response(JSON.stringify(out), { status: 200 });
  }
  return new Response(JSON.stringify({
    "dist-tags": { latest: "1.0.0" },
    time: { created: "2025-10-27T00:00:00.000Z" },
    versions: { "1.0.0": { hasInstallScript: false } }
  }), { status: 200 });
};

test("flags a confusable low adoption package inside a real audit", async () => {
  const { cache, dir } = tempCache();
  const verdicts = await auditPackages(
    [{ name: "express", version: "4.18.2" }, { name: "unused-imports", version: "1.0.0" }],
    { corpus, fetchImpl: fakeFetch as any, cache }
  );
  assert.equal(verdicts.find((v) => v.name === "express")?.level, "ok");
  const flagged = verdicts.find((v) => v.name === "unused-imports");
  assert.equal(flagged?.level, "warn");
  assert.ok(flagged?.reasons.some((r) => r.code === "name-confusion"));
  rmSync(dir, { recursive: true, force: true });
});

test("never calls the network for a package marked private", async () => {
  const { cache, dir } = tempCache();
  let called = false;
  const spy = async (...args: any[]) => { called = true; return fakeFetch(args[0], args[1]); };
  const verdicts = await auditPackages(
    [{ name: "@acme/internal", version: "1.0.0", private: true }],
    { corpus, fetchImpl: spy as any, cache }
  );
  assert.equal(called, false);
  assert.equal(verdicts[0].level, "ok");
  assert.equal(verdicts[0].reasons[0].code, "unchecked");
  rmSync(dir, { recursive: true, force: true });
});

test("a corpus member never triggers a registry call", async () => {
  const { cache, dir } = tempCache();
  let registryCalls = 0;
  const counting = async (url: any, init?: any) => {
    if (String(url).includes("registry.npmjs.org")) registryCalls++;
    return fakeFetch(url, init);
  };
  await auditPackages([{ name: "express", version: "4.18.2" }], { corpus, fetchImpl: counting as any, cache });
  assert.equal(registryCalls, 0);
  rmSync(dir, { recursive: true, force: true });
});

test("does not ask for download counts of corpus members", async () => {
  const { cache, dir } = tempCache();
  const asked: string[] = [];
  const spy = async (url: any, init?: any) => {
    if (String(url).includes("api.npmjs.org")) asked.push(String(url));
    return fakeFetch(url, init);
  };
  await auditPackages([{ name: "express", version: "4.18.2" }], { corpus, fetchImpl: spy as any, cache });
  assert.equal(asked.length, 0);
  rmSync(dir, { recursive: true, force: true });
});

test("a second audit of the same package makes no registry call", async () => {
  const { cache, dir } = tempCache();
  let registryCalls = 0;
  const counting = async (url: any, init?: any) => {
    if (String(url).includes("registry.npmjs.org")) registryCalls++;
    return fakeFetch(url, init);
  };
  const refs = [{ name: "unused-imports", version: "1.0.0" }];
  await auditPackages(refs, { corpus, fetchImpl: counting as any, cache });
  const afterFirst = registryCalls;
  await auditPackages(refs, { corpus, fetchImpl: counting as any, cache });

  assert.equal(afterFirst > 0, true);
  assert.equal(registryCalls, afterFirst);
  rmSync(dir, { recursive: true, force: true });
});
