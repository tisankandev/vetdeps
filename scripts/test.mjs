// Finds the compiled test files and hands them to node --test explicitly.
//
// Why not just `node --test "dist/**/*.test.js"`: glob expansion inside --test only
// arrived in Node 22, so on Node 20 it fails with "Could not find".
// Why not `node --test dist`: that treats the directory as a single test file and
// passes vacuously, reporting 1 passing test while running none of them. A false
// green is worse than a red build.
import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

function findTests(dir) {
  const found = [];
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) found.push(...findTests(path));
    else if (entry.endsWith(".test.js")) found.push(path);
  }
  return found;
}

const files = findTests("dist").sort();
if (files.length === 0) {
  console.error("no test files found in dist, did the build run?");
  process.exit(1);
}

const result = spawnSync(process.execPath, ["--test", ...files], { stdio: "inherit" });
process.exit(result.status ?? 1);
