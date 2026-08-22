import type { ProjectRef } from "../engine/project.js";

/** `name`, `name@1.2.3` and `@scope/name@1.2.3` all have to parse correctly. */
export function parseSpec(spec: string): ProjectRef {
  const at = spec.lastIndexOf("@");
  if (at > 0) return { name: spec.slice(0, at), version: spec.slice(at + 1) };
  return { name: spec };
}
