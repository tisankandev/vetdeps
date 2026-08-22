import test from "node:test";
import assert from "node:assert/strict";
import { fetchWeeklyDownloads, BULK_LIMIT } from "./downloads.js";

test("batches unscoped packages into requests of at most 128", async () => {
  const names = Array.from({ length: 300 }, (_, i) => `pkg-${i}`);
  const calls: string[] = [];
  const fake = async (url: any) => {
    calls.push(String(url));
    const requested = String(url).split("/last-week/")[1].split(",");
    const body: Record<string, unknown> = {};
    for (const n of requested) body[n] = { downloads: 5 };
    return new Response(JSON.stringify(body), { status: 200 });
  };

  const result = await fetchWeeklyDownloads(names, fake as any);
  assert.equal(calls.length, Math.ceil(300 / BULK_LIMIT));
  assert.equal(result.get("pkg-0"), 5);
  assert.equal(result.get("pkg-299"), 5);
});

test("requests scoped packages individually", async () => {
  const fake = async () => new Response(JSON.stringify({ downloads: 42 }), { status: 200 });
  const result = await fetchWeeklyDownloads(["@types/node"], fake as any);
  assert.equal(result.get("@types/node"), 42);
});

test("returns an empty map rather than throwing when the network fails", async () => {
  const broken = async () => { throw new Error("network down"); };
  const result = await fetchWeeklyDownloads(["express"], broken as any);
  assert.equal(result.get("express"), undefined);
});
