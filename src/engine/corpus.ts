import { readFileSync } from "node:fs";

/** Its own module so the CLI, the guard and the hook can all use it without a cycle. */
export function loadCorpus(): Set<string> {
  const url = new URL("../data/popular.json", import.meta.url);
  return new Set(JSON.parse(readFileSync(url, "utf8")) as string[]);
}
