import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";
import { createHash } from "node:crypto";

interface Entry<T> { at: number; value: T; }

export const defaultCacheDir = (): string => join(homedir(), ".cache", "vetdeps");

/**
 * One small file per key. Reads and writes never throw, because a cache problem
 * must never break somebody's install.
 */
export class Cache {
  constructor(private dir: string, private ttlMs: number) {}

  private pathFor(key: string): string {
    return join(this.dir, createHash("sha256").update(key).digest("hex").slice(0, 32) + ".json");
  }

  get<T>(key: string): T | undefined {
    try {
      const entry = JSON.parse(readFileSync(this.pathFor(key), "utf8")) as Entry<T>;
      if (Date.now() - entry.at > this.ttlMs) return undefined;
      return entry.value;
    } catch {
      return undefined;
    }
  }

  set<T>(key: string, value: T): void {
    try {
      mkdirSync(this.dir, { recursive: true });
      const entry: Entry<T> = { at: Date.now(), value };
      writeFileSync(this.pathFor(key), JSON.stringify(entry));
    } catch {
      // A cache write failure is not an error worth surfacing.
    }
  }
}
