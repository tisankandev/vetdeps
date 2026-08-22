const PREFIXES = [
  "eslint-plugin-", "eslint-config-", "babel-plugin-", "rollup-plugin-",
  "vite-plugin-", "webpack-", "postcss-", "remark-", "gatsby-plugin-"
];
const SUFFIXES = ["-loader", "-cli", "-js", "-node", "-plugin"];

export interface Match {
  rule: "typo" | "prefix-drop" | "prefix-add" | "suffix-drop" | "suffix-add" | "scope-drop" | "reorder";
  target: string;
  distance: number;
}

/**
 * Short names sit naturally close to each other, so a fixed threshold of 2 produces
 * false positives. Measured: it flagged the legitimate package znv as a typo of ajv.
 */
export function allowedDistance(length: number): number {
  if (length < 5) return 0;
  if (length < 10) return 1;
  return 2;
}

export function damerauLevenshtein(a: string, b: string, cap: number): number {
  if (Math.abs(a.length - b.length) > cap) return Infinity;
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => {
    const row = new Array<number>(b.length + 1).fill(0);
    row[0] = i;
    return row;
  });
  for (let j = 0; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    }
  }
  return d[a.length][b.length];
}

const normalise = (s: string): string => s.replace(/[_.]/g, "-").toLowerCase();

const wordKey = (s: string): string =>
  normalise(s).replace(/^@/, "").split(/[-/]/).filter(Boolean).sort().join("-");

/**
 * Returns every corpus name the candidate could be confused with, nearest first.
 * A candidate that is itself in the corpus is never confusable, by definition.
 * Callers must still apply the adoption gate before turning a match into a warning.
 */
export function findConfusableMatches(name: string, corpus: Set<string>): Match[] {
  if (corpus.has(name)) return [];
  const n = normalise(name);
  const cap = allowedDistance(n.length);
  const hits: Match[] = [];

  for (const p of PREFIXES) {
    if (corpus.has(p + name)) hits.push({ rule: "prefix-drop", target: p + name, distance: 0 });
    if (name.startsWith(p) && corpus.has(name.slice(p.length))) {
      hits.push({ rule: "prefix-add", target: name.slice(p.length), distance: 0 });
    }
  }
  for (const s of SUFFIXES) {
    if (corpus.has(name + s)) hits.push({ rule: "suffix-drop", target: name + s, distance: 0 });
    if (name.endsWith(s) && corpus.has(name.slice(0, -s.length))) {
      hits.push({ rule: "suffix-add", target: name.slice(0, -s.length), distance: 0 });
    }
  }
  for (const c of corpus) {
    if (!c.startsWith("@")) continue;
    const flat = c.slice(1).replace("/", "-");
    const bare = c.split("/")[1];
    if (n === flat || n === bare) hits.push({ rule: "scope-drop", target: c, distance: 0 });
  }
  const key = wordKey(name);
  for (const c of corpus) {
    if (c !== name && wordKey(c) === key) hits.push({ rule: "reorder", target: c, distance: 0 });
  }
  if (cap > 0) {
    for (const c of corpus) {
      const d = damerauLevenshtein(n, normalise(c), cap);
      if (d <= cap && d > 0) hits.push({ rule: "typo", target: c, distance: d });
    }
  }

  const seen = new Set<string>();
  return hits
    .sort((a, b) => a.distance - b.distance)
    .filter((h) => (seen.has(h.target) ? false : seen.add(h.target)));
}
