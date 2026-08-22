import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";

export interface ProjectRef {
  name: string;
  version?: string;
  /** True when the package did not resolve to the public npm registry. Never queried. */
  private?: boolean;
}

const PUBLIC_HOSTS = new Set(["registry.npmjs.org", "registry.npmjs.com"]);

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

function readManifest(file: string): ProjectRef[] {
  const doc = JSON.parse(readFileSync(file, "utf8")) as Record<string, Record<string, string>>;
  const names = new Set<string>();
  for (const field of ["dependencies", "devDependencies", "optionalDependencies"]) {
    for (const name of Object.keys(doc[field] ?? {})) names.add(name);
  }
  return [...names].map((name) => ({ name }));
}

/** Prefers a lockfile because it carries exact versions and the resolved registry. */
export function readProject(dir: string): ProjectRef[] {
  const npmLock = join(dir, "package-lock.json");
  if (existsSync(npmLock)) return readNpmLock(npmLock);

  const pnpmLock = join(dir, "pnpm-lock.yaml");
  if (existsSync(pnpmLock)) return readPnpmLock(pnpmLock);

  const manifest = join(dir, "package.json");
  if (existsSync(manifest)) return readManifest(manifest);

  return [];
}
