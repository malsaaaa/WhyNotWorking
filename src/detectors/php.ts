import { readdirSync } from "node:fs";
import { validRange } from "semver";
import type { Detector, Finding, Requirement, Step } from "../types.js";
import { phpInstalled } from "./installed.js";
import { first, has, read } from "./util.js";

/** Composer constraints use "," or a space for AND; semver wants a space. Undefined if it is not a range semver understands. */
const toRange = (c: unknown): string | undefined => {
  if (typeof c !== "string") return undefined;
  const r = c.replace(/,/g, " ").replace(/@\w+$/, "").trim();
  return validRange(r) ? r : undefined;
};

const sqlDump = (dir: string) => readdirSync(dir).find((f) => /\.sql$/i.test(f));
const hasRootPhp = (dir: string) => readdirSync(dir).some((f) => /\.php$/i.test(f));

/**
 * composer.json / .php-version / a root-level *.php file (plain PHP sites like XAMPP projects have no manifest).
 * shortcut: PHP extensions (ext-*) are not probed, so a missing extension only shows up when the app runs.
 */
function php(dir: string, manifestOnly: boolean): Finding | null {
  const raw = read(dir, "composer.json");
  const pin = read(dir, ".php-version")?.trim();
  if (raw === undefined && !pin && (manifestOnly || !hasRootPhp(dir))) return null;

  const composer = raw === undefined ? {} : (JSON.parse(raw) as { require?: Record<string, string>; "require-dev"?: Record<string, string> });
  const deps = Object.keys({ ...composer.require, ...composer["require-dev"] }).filter((k) => k !== "php" && !k.startsWith("ext-"));
  const files = [raw !== undefined ? "composer.json" : undefined, pin ? ".php-version" : undefined].filter((f): f is string => !!f);
  const requirements: Requirement[] = [
    { tool: "php", range: toRange(composer.require?.php) ?? (pin && /^\d+(\.\d+)*$/.test(pin) ? `>=${pin}` : undefined), source: files[0] ?? "*.php files" },
  ];
  const steps: Step[] = [];

  if (deps.length) {
    requirements.push({ tool: "composer", source: "composer.json" });
    const installed = phpInstalled(dir, has(dir, "composer.lock") ? "composer.lock" : undefined);
    steps.push({ cmd: "composer install", kind: "install", source: "composer.json", ...(installed && { installed }) });
  }
  const dump = sqlDump(dir);
  if (dump) {
    requirements.push({ tool: "mysql", source: dump, optional: true }); // XAMPP bundles its own mysql, so it need not be on PATH
    steps.push({
      cmd: `mysql -u root -p DATABASE_NAME < ${dump}`,
      kind: "run",
      source: dump,
      note: "create an empty database first, then import this file (or phpMyAdmin > Import)",
    });
  }
  const laravel = has(dir, "artisan");
  if (laravel) {
    steps.push(
      { cmd: "php artisan key:generate", kind: "install", source: "artisan", note: "generate the app's secret key (your .env file must exist first)" },
      { cmd: "php artisan migrate", kind: "run", source: "artisan", note: "create the database tables (the database in .env must exist and be running)" },
      { cmd: "php artisan serve", kind: "run", source: "artisan", note: "start the Laravel server, then open http://localhost:8000" },
    );
  }
  else if (has(dir, "index.php"))
    steps.push({ cmd: "php -S localhost:8000", kind: "run", source: "index.php", note: "start the app, then open http://localhost:8000 (XAMPP's Apache works too)" });

  // wnw cannot see whether a server is running, so say what must be running instead of letting "ready" mislead
  const readme = first(dir, ["README.md", "readme.md", "README.txt", "README"]);
  const stack = readme ? read(dir, readme)?.match(/\b(xampp|wamp|mamp|laragon)\b/i)?.[1] : undefined;
  const notes: string[] = [];
  if (laravel) notes.push("Laravel needs a database. Put its connection details in the DB_ lines of .env and make sure that database server is running. wnw cannot check this.");
  if (dump) notes.push("This project needs a MySQL server running, and wnw does not check that. Start MySQL before you open the app.");
  if (stack) notes.push(`The README sets this project up with ${stack.toUpperCase() === "XAMPP" ? "XAMPP" : stack}: start Apache and MySQL in its control panel and keep the project folder inside its web folder (for XAMPP, htdocs), instead of using php -S.`);

  return { ecosystem: "php", requirements, steps, notes, files: [...files, ...(dump ? [dump] : [])] };
}

export const detectPhp: Detector = (dir) => php(dir, false);
/** For sub-folders: only a real manifest counts, so a stray *.php file does not add requirements. */
export const detectPhpManifest: Detector = (dir) => php(dir, true);
