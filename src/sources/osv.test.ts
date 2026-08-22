import test from "node:test";
import assert from "node:assert/strict";
import { fetchAdvisories, OSV_BATCH } from "./osv.js";

test("marks a MAL advisory as malicious", async () => {
  const fake = async () => new Response(JSON.stringify({
    results: [{ vulns: [{ id: "MAL-2025-47141", summary: "Malicious code in @ctrl/tinycolor (npm)" }] }]
  }), { status: 200 });

  const map = await fetchAdvisories([{ name: "@ctrl/tinycolor", version: "4.1.1" }], fake as any);
  const found = map.get("@ctrl/tinycolor@4.1.1");
  assert.equal(found?.[0].id, "MAL-2025-47141");
  assert.equal(found?.[0].malicious, true);
});

test("a clean package produces no advisories", async () => {
  const fake = async () => new Response(JSON.stringify({ results: [{}] }), { status: 200 });
  const map = await fetchAdvisories([{ name: "express", version: "4.18.2" }], fake as any);
  assert.equal(map.get("express@4.18.2"), undefined);
});

test("splits large inputs into batches", async () => {
  let calls = 0;
  const fake = async (_u: any, init: any) => {
    calls++;
    const body = JSON.parse(init.body);
    return new Response(JSON.stringify({ results: body.queries.map(() => ({})) }), { status: 200 });
  };
  const refs = Array.from({ length: 250 }, (_, i) => ({ name: `p${i}`, version: "1.0.0" }));
  await fetchAdvisories(refs, fake as any);
  assert.equal(calls, Math.ceil(250 / OSV_BATCH));
});

test("returns an empty map rather than throwing when the network fails", async () => {
  const broken = async () => { throw new Error("network down"); };
  const map = await fetchAdvisories([{ name: "express", version: "4.18.2" }], broken as any);
  assert.equal(map.size, 0);
});
