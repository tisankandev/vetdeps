import { auditPackages } from "../engine/audit.js";
import { loadCorpus } from "../engine/corpus.js";
import { renderReport } from "./report.js";
import { parseSpec } from "./spec.js";

const INSTALL_VERBS: Record<string, string[]> = {
  npm: ["install", "i", "add"],
  pnpm: ["install", "i", "add"],
  yarn: ["add"],
  bun: ["install", "i", "add"]
};

/**
 * Returns the package specs an install command would add. A bare `npm install` only
 * restores an existing lockfile, so it adds nothing and returns empty.
 */
export function parseInstallCommand(command: string): string[] {
  for (const segment of command.split(/&&|\|\||;/)) {
    const tokens = segment.trim().split(/\s+/).filter(Boolean);
    const manager = tokens[0];
    const verbs = INSTALL_VERBS[manager];
    if (!verbs || !verbs.includes(tokens[1])) continue;

    const specs = tokens.slice(2).filter((token) => !token.startsWith("-"));
    if (specs.length > 0) return specs;
  }
  return [];
}

function readStdin(): Promise<string> {
  return new Promise((resolve) => {
    let data = "";
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (chunk) => { data += chunk; });
    process.stdin.on("end", () => resolve(data));
    process.stdin.on("error", () => resolve(""));
  });
}

/**
 * Exit 0 lets the agent proceed. Exit 2 blocks the tool call and hands stderr back to
 * the model. Anything unexpected exits 0, because a broken hook must never wedge
 * somebody's agent session.
 */
export async function runAgentHook(): Promise<number> {
  try {
    const raw = await readStdin();
    if (!raw.trim()) return 0;

    const event = JSON.parse(raw) as { tool_name?: string; tool_input?: { command?: string } };
    if (event.tool_name !== "Bash") return 0;

    const specs = parseInstallCommand(event.tool_input?.command ?? "");
    if (specs.length === 0) return 0;

    const verdicts = await auditPackages(specs.map(parseSpec), { corpus: loadCorpus() });
    const critical = verdicts.filter((v) => v.level === "critical");
    if (critical.length === 0) return 0;

    process.stderr.write(
      "Blocked by vetdeps. Do not install this.\n" +
      renderReport(verdicts, { color: false }) +
      "Check the package name against the real one before trying again.\n"
    );
    return 2;
  } catch {
    return 0;
  }
}
