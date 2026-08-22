import { parseArgs } from "node:util";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { auditPackages } from "../engine/audit.js";
import { readProject } from "../engine/project.js";
import { loadCorpus } from "../engine/corpus.js";
import { renderReport } from "./report.js";
import { writeInit } from "./guard.js";
import { runAgentHook } from "./agent-hook.js";
import { parseSpec } from "./spec.js";
import type { Verdict } from "../types.js";

// Re-exported so existing callers that import parseSpec from here keep working.
export { parseSpec };

export interface CliArgs {
  command: "audit" | "check" | "install" | "init" | "guard" | "hook" | "help" | "version";
  packages: string[];
  strict: boolean;
  json: boolean;
  agent: boolean;
}

export interface InstallCommand { command: string; args: string[]; }

const COMMANDS = new Set(["audit", "install", "init", "guard", "hook", "help", "version"]);

export function parseCliArgs(argv: string[]): CliArgs {
  const { values, positionals } = parseArgs({
    args: argv,
    options: {
      strict: { type: "boolean", default: false },
      json: { type: "boolean", default: false },
      agent: { type: "boolean", default: false },
      ci: { type: "boolean", default: false },
      help: { type: "boolean", short: "h", default: false },
      version: { type: "boolean", short: "v", default: false }
    },
    allowPositionals: true,
    strict: false
  });

  const first = positionals[0];
  if (values.version) {
    return { command: "version", packages: [], strict: false, json: false, agent: false };
  }
  if (values.help || first === "help") {
    return { command: "help", packages: [], strict: false, json: false, agent: false };
  }

  const known = first !== undefined && COMMANDS.has(first);
  const command = known ? (first as CliArgs["command"]) : first ? "check" : "audit";

  return {
    command,
    packages: known ? positionals.slice(1) : positionals,
    // --ci is an alias for --strict, because that is what people expect it to mean.
    strict: Boolean(values.strict) || Boolean(values.ci),
    json: Boolean(values.json),
    agent: Boolean(values.agent)
  };
}

export function exitCodeFor(verdicts: Verdict[], strict: boolean): number {
  if (verdicts.some((v) => v.level === "critical")) return 1;
  if (strict && verdicts.some((v) => v.level === "warn")) return 1;
  return 0;
}

/**
 * Returns the command to hand over to, or null when something critical was found.
 * The original argv passes through untouched, flags included, so `vetdeps install`
 * behaves exactly like `npm install` once the check passes.
 */
export function buildInstallCommand(argv: string[], verdicts: Verdict[]): InstallCommand | null {
  if (verdicts.some((v) => v.level === "critical")) return null;
  return { command: "npm", args: ["install", ...argv] };
}

export function runInstall(cmd: InstallCommand): number {
  const result = spawnSync(cmd.command, cmd.args, {
    stdio: "inherit",
    shell: process.platform === "win32"
  });
  return result.status ?? 1;
}

const HELP = `
  vetdeps - tells you whether a package you are about to install is the one you think it is

  vetdeps                     audit this project
  vetdeps <package>           check one package before adding it
  vetdeps install <pkgs...>   check, then hand over to your package manager
  vetdeps init                add the preinstall gate to package.json
  vetdeps init --agent        write the Claude Code / Cursor hook
  vetdeps --strict            treat warnings as failures (alias: --ci)
  vetdeps --json              machine readable output
`;

/** Read from package.json so the number can never drift from what was published. */
export function readVersion(): string {
  try {
    const url = new URL("../../package.json", import.meta.url);
    return (JSON.parse(readFileSync(url, "utf8")) as { version?: string }).version ?? "unknown";
  } catch {
    return "unknown";
  }
}

export async function main(argv: string[]): Promise<number> {
  const args = parseCliArgs(argv);

  if (args.command === "version") {
    process.stdout.write(readVersion() + "\n");
    return 0;
  }

  if (args.command === "help") {
    process.stdout.write(HELP);
    return 0;
  }

  if (args.command === "init") return writeInit(process.cwd(), args.agent);
  if (args.command === "hook") return runAgentHook();

  const corpus = loadCorpus();
  const refs = args.command === "audit" || args.command === "guard"
    ? readProject(process.cwd())
    : args.packages.filter((p) => !p.startsWith("-")).map(parseSpec);

  if (refs.length === 0) {
    process.stderr.write("vetdeps: nothing to check\n");
    return 2;
  }

  const verdicts = await auditPackages(refs, { corpus });

  if (args.json) {
    process.stdout.write(JSON.stringify(verdicts, null, 2) + "\n");
  } else {
    process.stdout.write(renderReport(verdicts));
  }

  if (args.command === "install") {
    const handover = buildInstallCommand(args.packages, verdicts);
    if (!handover) {
      process.stderr.write("vetdeps: refusing to install, see the critical finding above\n");
      return 1;
    }
    return runInstall(handover);
  }

  return exitCodeFor(verdicts, args.strict);
}
