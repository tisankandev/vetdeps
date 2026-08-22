import test from "node:test";
import assert from "node:assert/strict";
import { fetchRegistryFacts } from "./registry.js";

const packument = {
  name: "left-pad",
  time: { created: "2014-03-12T00:00:00.000Z" },
  "dist-tags": { latest: "1.3.0" },
  versions: {
    "1.3.0": { hasInstallScript: false, repository: { url: "git+https://github.com/x/y.git" } }
  }
};

const okFetch = async () => new Response(JSON.stringify(packument), { status: 200 });
const notFoundFetch = async () => new Response("{}", { status: 404 });
const brokenFetch = async () => { throw new Error("network down"); };

test("reads age, version count, install script and repository", async () => {
  const f = await fetchRegistryFacts("left-pad", okFetch as any);
  assert.equal(f.exists, true);
  assert.equal(f.createdAt, "2014-03-12T00:00:00.000Z");
  assert.equal(f.versionCount, 1);
  assert.equal(f.hasInstallScript, false);
  assert.equal(f.repository, "git+https://github.com/x/y.git");
});

test("reports a missing package as not existing", async () => {
  const f = await fetchRegistryFacts("does-not-exist", notFoundFetch as any);
  assert.equal(f.exists, false);
});

// Fails open. A network failure is unknown, never a finding.
test("returns nulls rather than throwing when the network fails", async () => {
  const f = await fetchRegistryFacts("left-pad", brokenFetch as any);
  assert.equal(f.exists, null);
  assert.equal(f.createdAt, null);
});
