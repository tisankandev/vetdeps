import type { Verdict } from "../types.js";

export interface ReportOptions { color?: boolean; }

// Built rather than typed, so no literal control byte lives in this file.
const ESC = String.fromCharCode(27);
const ANSI = {
  red: ESC + "[31m",
  yellow: ESC + "[33m",
  dim: ESC + "[2m",
  bold: ESC + "[1m",
  reset: ESC + "[0m"
};

export const supportsColor = (): boolean => Boolean(process.stdout.isTTY) && !process.env.NO_COLOR;

export function renderReport(verdicts: Verdict[], options: ReportOptions = {}): string {
  const color = options.color ?? supportsColor();
  const paint = (code: string, text: string): string => (color ? code + text + ANSI.reset : text);

  const critical = verdicts.filter((v) => v.level === "critical");
  const warnings = verdicts.filter((v) => v.level === "warn");
  const ok = verdicts.filter((v) => v.level === "ok");

  const lines: string[] = [""];
  for (const verdict of [...critical, ...warnings]) {
    const isCritical = verdict.level === "critical";
    const label = paint(isCritical ? ANSI.red : ANSI.yellow, isCritical ? "critical" : "warning ");
    const name = paint(ANSI.bold, verdict.name + (verdict.version ? "@" + verdict.version : ""));
    lines.push(`  ${label}  ${name}`);
    for (const reason of verdict.reasons) lines.push(`            ${paint(ANSI.dim, reason.message)}`);
    lines.push("");
  }

  const plural = warnings.length === 1 ? "" : "s";
  const summary = `${critical.length} critical, ${warnings.length} warning${plural}, ${ok.length} ok`;
  lines.push(`  ${paint(ANSI.bold, summary)}`);
  if (critical.length === 0 && warnings.length === 0) {
    lines.push(`  ${paint(ANSI.dim, "nothing to flag")}`);
  }
  lines.push("");

  return lines.join("\n");
}
