import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, readFileSync, rmSync, existsSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { writeInit, PREINSTALL_SCRIPT, HOOK_COMMAND } from "./guard.js";

const withProject = (fn: (dir: string) => void): void => {
  const dir = mkdtempSync(join(tmpdir(), "vetdeps-init-"));
  writeFileSync(join(dir, "package.json"), JSON.stringify({ name: "demo", scripts: {} }, null, 2));
  try { fn(dir); } finally { rmSync(dir, { recursive: true, force: true }); }
};

test("adds the preinstall gate to package.json", () => {
  withProject((dir) => {
    assert.equal(writeInit(dir, false), 0);
    const doc = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
    assert.equal(doc.scripts.preinstall, PREINSTALL_SCRIPT);
  });
});

test("does not duplicate the gate when run twice", () => {
  withProject((dir) => {
    writeInit(dir, false);
    writeInit(dir, false);
    const doc = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
    assert.equal(doc.scripts.preinstall, PREINSTALL_SCRIPT);
  });
});

test("never overwrites somebody else's preinstall script", () => {
  withProject((dir) => {
    const file = join(dir, "package.json");
    writeFileSync(file, JSON.stringify({ name: "demo", scripts: { preinstall: "echo mine" } }, null, 2));
    assert.equal(writeInit(dir, false), 1);
    assert.equal(JSON.parse(readFileSync(file, "utf8")).scripts.preinstall, "echo mine");
  });
});

// Fails open on a fresh clone, where the binary does not exist yet.
test("the gate script swallows a missing vetdeps install", () => {
  assert.match(PREINSTALL_SCRIPT, /catch/);
  assert.match(PREINSTALL_SCRIPT, /import\(/);
});

test("writes the agent hook into .claude/settings.json", () => {
  withProject((dir) => {
    assert.equal(writeInit(dir, true), 0);
    const file = join(dir, ".claude", "settings.json");
    assert.ok(existsSync(file));
    const doc = JSON.parse(readFileSync(file, "utf8"));
    const cmds = doc.hooks.PreToolUse.flatMap((e: any) => e.hooks.map((h: any) => h.command));
    assert.ok(cmds.includes(HOOK_COMMAND));
    // Regression: a bare "vetdeps hook" exits 127 because node_modules/.bin is not
    // on PATH when the hook runs, so the guard silently does nothing.
    assert.match(HOOK_COMMAND, /^npx --no-install /);
  });
});

test("does not duplicate the agent hook when run twice", () => {
  withProject((dir) => {
    writeInit(dir, true);
    writeInit(dir, true);
    const doc = JSON.parse(readFileSync(join(dir, ".claude", "settings.json"), "utf8"));
    const cmds = doc.hooks.PreToolUse.flatMap((e: any) => e.hooks.map((h: any) => h.command));
    assert.equal(cmds.filter((c: string) => c === HOOK_COMMAND).length, 1);
  });
});

test("preserves existing settings when adding the agent hook", () => {
  withProject((dir) => {
    const dirClaude = join(dir, ".claude");
    mkdirSync(dirClaude, { recursive: true });
    writeFileSync(join(dirClaude, "settings.json"), JSON.stringify({ model: "opus", hooks: { PreToolUse: [] } }));
    writeInit(dir, true);
    const doc = JSON.parse(readFileSync(join(dirClaude, "settings.json"), "utf8"));
    assert.equal(doc.model, "opus");
  });
});
