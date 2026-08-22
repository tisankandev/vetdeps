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

test("enriches advisories with summaries from the vulns endpoint", async () => {
  const fake = async (url: any, init?: any) => {
    if (String(url).includes("querybatch")) {
      return new Response(JSON.stringify({ results: [{ vulns: [{ id: "MAL-2025-47141" }] }] }), { status: 200 });
    }
    return new Response(JSON.stringify({ id: "MAL-2025-47141", summary: "Malicious code in @ctrl/tinycolor (npm)" }), { status: 200 });
  };
  const map = await fetchAdvisories([{ name: "@ctrl/tinycolor", version: "4.1.1" }], fake as any);
  assert.equal(map.get("@ctrl/tinycolor@4.1.1")?.[0].summary, "Malicious code in @ctrl/tinycolor (npm)");
});

test("requests each unique advisory id only once", async () => {
  const vulnCalls: string[] = [];
  const fake = async (url: any) => {
    if (String(url).includes("querybatch")) {
      return new Response(JSON.stringify({
        results: [{ vulns: [{ id: "GHSA-shared" }] }, { vulns: [{ id: "GHSA-shared" }] }]
      }), { status: 200 });
    }
    vulnCalls.push(String(url));
    return new Response(JSON.stringify({ id: "GHSA-shared", summary: "x" }), { status: 200 });
  };
  await fetchAdvisories([{ name: "a", version: "1.0.0" }, { name: "b", version: "1.0.0" }], fake as any);
  assert.equal(vulnCalls.length, 1);
});

test("keeps the advisory when enrichment fails", async () => {
  const fake = async (url: any) => {
    if (String(url).includes("querybatch")) {
      return new Response(JSON.stringify({ results: [{ vulns: [{ id: "MAL-1" }] }] }), { status: 200 });
    }
    throw new Error("enrichment down");
  };
  const map = await fetchAdvisories([{ name: "x", version: "1.0.0" }], fake as any);
  assert.equal(map.get("x@1.0.0")?.[0].id, "MAL-1");
  assert.equal(map.get("x@1.0.0")?.[0].malicious, true);
});

test("a plain CVE advisory is not treated as malware", async () => {
  const fake = async (url: any) => {
    if (String(url).includes("querybatch")) {
      return new Response(JSON.stringify({ results: [{ vulns: [{ id: "GHSA-qw6h-vgh9-j6wx" }] }] }), { status: 200 });
    }
    return new Response(JSON.stringify({ id: "GHSA-qw6h-vgh9-j6wx", summary: "express vulnerable to XSS via response.redirect" }), { status: 200 });
  };
  const map = await fetchAdvisories([{ name: "express", version: "4.18.2" }], fake as any);
  assert.equal(map.get("express@4.18.2")?.[0].malicious, false);
});
