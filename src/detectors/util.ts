import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

export const has = (dir: string, f: string) => existsSync(join(dir, f));

export const read = (dir: string, f: string) =>
  has(dir, f) ? readFileSync(join(dir, f), "utf8").replace(/^﻿/, "") : undefined; // Windows editors add a BOM

export const first = (dir: string, names: string[]) => names.find((n) => has(dir, n));

/** Command to run a project-local wrapper script (mvnw, gradlew) in the user's shell. */
export const wrapper = (name: string) =>
  process.platform === "win32" ? `.\\${name}.cmd` : `./${name}`;
