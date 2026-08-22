import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";

export interface ProjectRef {
  name: string;
  version?: string;
  /** True when the package did not resolve to the public npm registry. Never queried. */
  private?: boolean;
}

// registry.yarnpkg.com is a CNAME for the npm registry that classic yarn writes into
// every `resolved` URL. Without it here, every package in every yarn project reads as
// "private", the audit skips all of them, and vetdeps reports a clean run while it
// checked nothing.
const PUBLIC_HOSTS = new Set(["registry.npmjs.org", "registry.npmjs.com", "registry.yarnpkg.com"]);

/** No resolved URL means npm used the default registry, which is public. */
export function isPublicRegistry(resolved: string | undefined): boolean {
  if (!resolved) return true;
  try {
    return PUBLIC_HOSTS.has(new URL(resolved).hostname);
  } catch {
    return false;
  }
}

function readNpmLock(file: string): ProjectRef[] {
  const doc = JSON.parse(readFileSync(file, "utf8")) as {
    packages?: Record<string, { version?: string; resolved?: string }>;
  };
  const refs: ProjectRef[] = [];
  for (const [path, entry] of Object.entries(doc.packages ?? {})) {
    const marker = "node_modules/";
    const index = path.lastIndexOf(marker);
    if (index === -1) continue;
    const name = path.slice(index + marker.length);
    if (!name) continue;
    refs.push({
      name,
      version: entry.version,
      ...(isPublicRegistry(entry.resolved) ? {} : { private: true })
    });
  }
  return refs;
}

/**
 * Targeted regex over the packages: block rather than a YAML parser, because a
 * parser would be a runtime dependency and zero dependencies is a product claim.
 * Keys look like `express@4.18.2:` or `'@types/node@20.1.0':`.
 */
function readPnpmLock(file: string): ProjectRef[] {
  const text = readFileSync(file, "utf8");
  const block = text.split(/^packages:\s*$/m)[1];
  if (!block) return [];

  const refs: ProjectRef[] = [];
  const seen = new Set<string>();
  const line = /^ {2}'?((?:@[^/\s']+\/)?[^@\s']+)@([^\s':(]+)'?:/gm;
  let match: RegExpExecArray | null;
  while ((match = line.exec(block)) !== null) {
    const key = `${match[1]}@${match[2]}`;
    if (seen.has(key)) continue;
    seen.add(key);
    refs.push({ name: match[1], version: match[2] });
  }
  return refs;
}

/**
 * Classic yarn v1 only. A block is an unindented header line ending in `:`
 * followed by indented detail lines. `resolved` gives the registry for the
 * privacy check; the installed version comes from the `version` line, never
 * from the range in the header (`accepts@~1.3.8` resolves to `1.3.8`).
 *
 * Yarn berry (v2+) lockfiles use a similar header shape but usually drop the
 * `resolved` URL entirely, so there is no reliable way left to tell a private
 * package from a public one without a YAML parser. Rather than risk marking a
 * private berry package as public, anything that isn't the classic v1 header
 * is left unparsed and returns nothing.
 */
function readYarnLock(file: string): ProjectRef[] {
  try {
    const text = readFileSync(file, "utf8");
    if (!/^# yarn lockfile v1/m.test(text)) return [];

    const refs: ProjectRef[] = [];
    const seen = new Set<string>();
    const block = /^(\S.*):[ \t]*\r?\n((?:[ \t]+.*\r?\n?)*)/gm;
    let match: RegExpExecArray | null;
    while ((match = block.exec(text)) !== null) {
      // A header can list several ranges for one resolved version, e.g.
      // `debug@2.6.9, debug@^2.6.0:`. Only the first range names the package.
      const firstRange = match[1].split(",")[0].trim().replace(/^"(.*)"$/, "$1");
      const at = firstRange.lastIndexOf("@");
      if (at <= 0) continue;
      const name = firstRange.slice(0, at);

      const body = match[2];
      const version = /^[ \t]*version "([^"]+)"/m.exec(body)?.[1];
      const resolved = /^[ \t]*resolved "([^"]+)"/m.exec(body)?.[1];

      const key = `${name}@${version ?? ""}`;
      if (seen.has(key)) continue;
      seen.add(key);

      refs.push({
        name,
        version,
        ...(isPublicRegistry(resolved) ? {} : { private: true })
      });
    }
    return refs;
  } catch {
    return [];
  }
}

/**
 * bun.lock is JSONC: identical to JSON except it allows a trailing comma
 * before a closing `}` or `]`. A full JSONC parser would be a runtime
 * dependency, so trailing commas are stripped with a narrow regex that only
 * matches a comma directly before a closing bracket. Package names, versions
 * and integrity hashes never contain that sequence, so string values are
 * left untouched.
 */
function stripTrailingCommas(text: string): string {
  return text.replace(/,(\s*[}\]])/g, "$1");
}

/**
 * Each entry in `packages` is `[name@version, registry, meta, integrity]`.
 * An empty registry string means bun used the default public registry; any
 * other value means a custom registry, which is treated as private.
 */
function readBunLock(file: string): ProjectRef[] {
  try {
    const raw = readFileSync(file, "utf8");
    const doc = JSON.parse(stripTrailingCommas(raw)) as {
      packages?: Record<string, [string, string, ...unknown[]]>;
    };
    const refs: ProjectRef[] = [];
    for (const entry of Object.values(doc.packages ?? {})) {
      const [nameAtVersion, registry] = entry;
      const at = nameAtVersion.lastIndexOf("@");
      if (at <= 0) continue;
      refs.push({
        name: nameAtVersion.slice(0, at),
        version: nameAtVersion.slice(at + 1),
        ...(registry ? { private: true } : {})
      });
    }
    return refs;
  } catch {
    return [];
  }
}

function readManifest(file: string): ProjectRef[] {
  const doc = JSON.parse(readFileSync(file, "utf8")) as Record<string, Record<string, string>>;
  const names = new Set<string>();
  for (const field of ["dependencies", "devDependencies", "optionalDependencies"]) {
    for (const name of Object.keys(doc[field] ?? {})) names.add(name);
  }
  return [...names].map((name) => ({ name }));
}

/** Prefers a lockfile because it carries exact versions and the resolved registry. */
/**
 * Every reader runs behind this. A corrupt or truncated lockfile must never throw,
 * because this same code runs inside the preinstall gate, where an uncaught error
 * fails `npm install` outright. Breaking somebody's install to tell them their
 * lockfile is odd is far worse than checking nothing, and "it will not break your
 * install" is a promise this package makes in its readme.
 */
function readSafely(label: string, read: () => ProjectRef[]): ProjectRef[] {
  try {
    return read();
  } catch {
    process.stderr.write(`vetdeps: could not read ${label}, skipping the check\n`);
    return [];
  }
}

/** Prefers a lockfile because it carries exact versions and the resolved registry. */
export function readProject(dir: string): ProjectRef[] {
  const npmLock = join(dir, "package-lock.json");
  if (existsSync(npmLock)) return readSafely("package-lock.json", () => readNpmLock(npmLock));

  const pnpmLock = join(dir, "pnpm-lock.yaml");
  if (existsSync(pnpmLock)) return readSafely("pnpm-lock.yaml", () => readPnpmLock(pnpmLock));

  const yarnLock = join(dir, "yarn.lock");
  if (existsSync(yarnLock)) return readSafely("yarn.lock", () => readYarnLock(yarnLock));

  const bunLock = join(dir, "bun.lock");
  if (existsSync(bunLock)) return readSafely("bun.lock", () => readBunLock(bunLock));

  // Older bun writes a binary bun.lockb, which can't be parsed without bun itself.
  // Silence here would report a clean audit while checking nothing, so say why.
  const bunBinaryLock = join(dir, "bun.lockb");
  if (existsSync(bunBinaryLock)) {
    process.stderr.write(
      "vetdeps: found bun.lockb, which is binary and cannot be read. Run `bun install --save-text-lockfile` to generate a text bun.lock.\n"
    );
    return [];
  }

  const manifest = join(dir, "package.json");
  if (existsSync(manifest)) return readSafely("package.json", () => readManifest(manifest));

  return [];
}
