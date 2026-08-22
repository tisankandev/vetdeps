import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";

/**
 * Runs through node -e so a fresh clone, where node_modules is still empty and the
 * vetdeps binary does not exist, proceeds instead of failing. Dynamic import rather
 * than require because the package is ESM and require(esm) is not on Node 20.
 */
export const PREINSTALL_SCRIPT = `node -e "import('vetdeps/guard').catch(() => {})"`;

interface HookCommand { type: string; command: string; }
interface HookEntry { matcher?: string; hooks?: HookCommand[]; }
interface ClaudeSettings { hooks?: { PreToolUse?: HookEntry[] }; [key: string]: unknown; }

/**
 * Goes through npx because node_modules/.bin is not on PATH when the hook runs, so a
 * bare `vetdeps hook` exits 127 and guards nothing. Measured: bare exits 127, this
 * exits 2 and blocks correctly.
 *
 * --no-install matters. Without it npx would fetch vetdeps from the registry when it
 * is missing, and a security tool that quietly downloads itself mid-hook is the last
 * thing anyone wants. With it, a missing install fails loudly instead.
 */
export const HOOK_COMMAND = "npx --no-install vetdeps hook";

const HOOK_ENTRY: HookEntry = {
  matcher: "Bash",
  hooks: [{ type: "command", command: HOOK_COMMAND }]
};

function addPreinstall(dir: string): number {
  const file = join(dir, "package.json");
  if (!existsSync(file)) {
    process.stderr.write("vetdeps: no package.json here\n");
    return 1;
  }

  const doc = JSON.parse(readFileSync(file, "utf8")) as { scripts?: Record<string, string> };
  doc.scripts ??= {};

  const existing = doc.scripts.preinstall;
  if (existing && existing !== PREINSTALL_SCRIPT) {
    process.stderr.write(
      "vetdeps: package.json already has a preinstall script, leaving it alone\n" +
      `         add this yourself if you want the gate: ${PREINSTALL_SCRIPT}\n`
    );
    return 1;
  }

  doc.scripts.preinstall = PREINSTALL_SCRIPT;
  writeFileSync(file, JSON.stringify(doc, null, 2) + "\n");
  process.stdout.write("vetdeps: preinstall gate added to package.json\n");
  return 0;
}

function addAgentHook(dir: string): number {
  const settingsDir = join(dir, ".claude");
  const file = join(settingsDir, "settings.json");
  mkdirSync(settingsDir, { recursive: true });

  const doc: ClaudeSettings = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};

  doc.hooks ??= {};
  doc.hooks.PreToolUse ??= [];

  const already = doc.hooks.PreToolUse.some((entry) =>
    entry.hooks?.some((h) => h.command === HOOK_COMMAND)
  );
  if (!already) doc.hooks.PreToolUse.push(HOOK_ENTRY);

  writeFileSync(file, JSON.stringify(doc, null, 2) + "\n");
  process.stdout.write("vetdeps: agent hook written to .claude/settings.json\n");
  return 0;
}

export function writeInit(dir: string, agent: boolean): number {
  return agent ? addAgentHook(dir) : addPreinstall(dir);
}
