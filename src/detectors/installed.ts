import { existsSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import type { Step } from "../types.js";

export type Installed = NonNullable<Step["installed"]>;

const SLACK_MS = 2000;
const mtime = (p: string) => {
  try {
    return statSync(p).mtimeMs;
  } catch {
    return undefined;
  }
};
const ls = (p: string) => {
  try {
    return readdirSync(p);
  } catch {
    return [];
  }
};

/** node_modules present and non-empty; stale if the lockfile is newer than the last install stamp. */
export function nodeInstalled(dir: string, lockfile?: string): Installed | undefined {
  const nm = join(dir, "node_modules");
  if (!ls(nm).length) return undefined;
  // each package manager rewrites one of these on every install; a dir mtime is the fallback
  const stamps = [".package-lock.json", ".yarn-integrity", ".yarn-state.yml", ".modules.yaml"]
    .map((f) => mtime(join(nm, f)))
    .filter((t): t is number => t !== undefined);
  const installedAt = stamps.length ? Math.max(...stamps) : mtime(nm) ?? 0;
  const lockAt = lockfile ? mtime(join(dir, lockfile)) : undefined;
  return lockfile && lockAt !== undefined && lockAt > installedAt + SLACK_MS
    ? { state: "stale", note: `node_modules is older than ${lockfile}` }
    : { state: "yes", note: "node_modules exists" };
}

/** vendor/ with an autoloader (composer writes it on every install); stale if composer.lock is newer. */
export function phpInstalled(dir: string, lockfile?: string): Installed | undefined {
  const at = mtime(join(dir, "vendor", "autoload.php"));
  if (at === undefined) return undefined;
  const lockAt = lockfile ? mtime(join(dir, lockfile)) : undefined;
  return lockfile && lockAt !== undefined && lockAt > at + SLACK_MS
    ? { state: "stale", note: `vendor is older than ${lockfile}` }
    : { state: "yes", note: "vendor exists" };
}

// What a fresh venv already contains
const BASE = /^(pip|setuptools|wheel|pkg_resources|_distutils_hack|distutils-precedence|__pycache__)|\.pth$/;

export interface Venv {
  name?: string; // ".venv" or "venv" when one exists in the project
  site?: string; // its site-packages
}

export function findVenv(dir: string): Venv {
  for (const name of [".venv", "venv"]) {
    if (!existsSync(join(dir, name, "pyvenv.cfg"))) continue;
    const posix = ls(join(dir, name, "lib")).find((d) => d.startsWith("python"));
    const site = join(dir, name, ...(posix ? ["lib", posix, "site-packages"] : ["Lib", "site-packages"]));
    return { name, site };
  }
  return {};
}

/**
 * Packages in the venv beyond pip/setuptools; stale if a dependency file changed after the last install.
 * shortcut: only venvs inside the project are seen (not poetry/pipenv's cached ones); upgrade if that matters.
 */
export function pythonInstalled(dir: string, venv: Venv, inputs: string[]): Installed | undefined {
  if (!venv.name || !venv.site || !ls(venv.site).some((e) => !BASE.test(e))) return undefined;
  const installedAt = mtime(venv.site) ?? 0;
  const newer = inputs.find((f) => (mtime(join(dir, f)) ?? 0) > installedAt + SLACK_MS);
  return newer
    ? { state: "stale", note: `${venv.name} is older than ${newer}` }
    : { state: "yes", note: `${venv.name} has packages installed` };
}
