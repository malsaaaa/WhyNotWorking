import { readFileSync } from "node:fs";
import { join } from "node:path";
import { has } from "../detectors/util.js";

export interface EnvResult {
  template: string;
  found: string[]; // env files that exist (.env, .env.local)
  missing: string[]; // keys in the template that no env file defines
}

// Keeps KEY NAMES only: each line is reduced to its name and the value is dropped immediately.
// shortcut: a quoted multi-line value whose inner line looks like KEY=... counts as a key; upgrade if that bites.
function keyNames(file: string): string[] {
  return readFileSync(file, "utf8")
    .split(/\r?\n/)
    .flatMap((line) => line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/)?.[1] ?? []);
}

export function checkEnv(dir: string, template: string): EnvResult {
  const found = [".env", ".env.local"].filter((f) => has(dir, f));
  const defined = new Set(found.flatMap((f) => keyNames(join(dir, f))));
  const missing = [...new Set(keyNames(join(dir, template)))].filter((k) => !defined.has(k));
  return { template, found, missing };
}
