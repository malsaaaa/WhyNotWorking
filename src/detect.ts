import { readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { detectDocker } from "./detectors/docker.js";
import { detectEnv } from "./detectors/env.js";
import { detectGo } from "./detectors/go.js";
import { detectJava } from "./detectors/java.js";
import { detectRust } from "./detectors/rust.js";
import { detectMake } from "./detectors/make.js";
import { detectNode } from "./detectors/node.js";
import { detectPython } from "./detectors/python.js";
import { detectPhp, detectPhpManifest } from "./detectors/php.js";
import { detectReadme } from "./detectors/readme.js";
import type { Detector, Finding, Project } from "./types.js";

const detectors = [detectNode, detectPython, detectJava, detectGo, detectRust, detectPhp, detectDocker, detectMake, detectEnv, detectReadme];
const subDetectors: Detector[] = [detectNode, detectPython, detectJava, detectGo, detectRust, detectPhpManifest];
// Docker/make next to a real toolchain are a convenience, not a requirement.
const AUX = new Set(["docker", "make"]);

const SKIP = new Set(["node_modules", "dist", "build", "target", "vendor", "venv", "env", "out", "coverage", "__pycache__"]);
// Example/doc/test projects must not impose requirements on the real project (flask's examples/, vite's docs/).
// shortcut: they are scanned only when nothing else is found, so a docs-only repo still works.
const SIDE = new Set(["docs", "doc", "examples", "example", "samples", "sample", "playground", "playgrounds", "demo", "demos", "test", "tests", "e2e", "fixtures", "benchmarks", "benchsuite", "fuzz"]);
const MAX_SUBPROJECTS = 20;

/**
 * Sub-folders up to 2 levels deep (apps/web, backend), skipping dot-dirs and build output.
 * side=false: the real project's folders (docs/examples/tests excluded at both levels).
 * side=true: only docs/examples/... and what is inside them.
 */
function subdirs(root: string, side: boolean): string[] {
  const dirs = (rel: string, keep: (name: string) => boolean) =>
    readdirSync(join(root, rel), { withFileTypes: true })
      .filter((e) => e.isDirectory() && !e.name.startsWith(".") && !SKIP.has(e.name) && keep(e.name))
      .map((e) => (rel ? `${rel}/${e.name}` : e.name));
  const level1 = dirs("", (n) => SIDE.has(n) === side);
  return [...level1, ...level1.flatMap((d) => dirs(d, (n) => side || !SIDE.has(n)))];
}

const cd = (rel: string, cmd: string) =>
  `cd ${/\s/.test(rel) ? `"${rel}"` : rel}${process.platform === "win32" ? ";" : " &&"} ${cmd}`;

/**
 * Manifests in sub-folders (monorepos, backend/ + frontend/). Their requirements always count.
 * Their setup steps are added only for ecosystems the root does not already install
 * (a root `npm install` covers workspaces), prefixed with `cd <folder>`.
 * shortcut: a root Node project with an independent nested Node project gets no steps for the nested one.
 */
function detectSubprojects(root: string, rootEcosystems: Set<string>, warnings: string[], side: boolean): Finding[] {
  const out: Finding[] = [];
  for (const rel of subdirs(root, side)) {
    for (const d of subDetectors) {
      let f: Finding | null = null;
      try {
        f = d(join(root, rel)); // one broken nested manifest must not hide the others
      } catch (e) {
        warnings.push(`${rel}: ${(e as Error).message}`);
      }
      if (!f) continue;
      // shortcut: nested composer.json under a PHP root is taken to be a bundled library (TCPDF), not a second app
      if (f.ecosystem === "php" && rootEcosystems.has("php")) continue;
      const keepSteps = !rootEcosystems.has(f.ecosystem ?? "");
      out.push({
        ...f,
        requirements: f.requirements?.map((r) => ({ ...r, source: `${rel}/${r.source}` })),
        steps: keepSteps
          ? f.steps?.map((s) => ({
              ...s,
              cmd: cd(rel, s.cmd),
              source: `${rel}/${s.source}`,
              installed: s.installed && { ...s.installed, note: `${rel}/${s.installed.note}` },
            }))
          : [],
        files: f.files.map((x) => `${rel}/${x}`),
      });
    }
    if (out.length >= MAX_SUBPROJECTS) break;
  }
  return out;
}

export function detect(dir: string): Project {
  const root = resolve(dir);
  const findings: Finding[] = [];
  const warnings: string[] = [];
  const run = (d: Detector, path: string, into: Finding[]) => {
    try {
      const f = d(path);
      if (f) into.push(f);
    } catch (e) {
      warnings.push(`${d.name}: ${(e as Error).message}`);
    }
  };
  for (const d of detectors) run(d, root, findings);

  const rootEcosystems = new Set(findings.flatMap((f) => (f.ecosystem ? [f.ecosystem] : [])));
  try {
    const real = detectSubprojects(root, rootEcosystems, warnings, false);
    findings.push(...real);
    // a docs-only or examples-only repo still gets detected
    if (!rootEcosystems.size && !real.length) findings.push(...detectSubprojects(root, rootEcosystems, warnings, true));
  } catch (e) {
    warnings.push(`subprojects: ${(e as Error).message}`);
  }

  // docker/make are optional next to any toolchain. Node used only for tests (auxiliary, e.g. Django's JS tests)
  // is optional only when another, real ecosystem exists.
  const hasToolchain = findings.some((f) => f.ecosystem && !AUX.has(f.ecosystem));
  const hasPrimary = findings.some((f) => f.ecosystem && !AUX.has(f.ecosystem) && !f.auxiliary);
  const optional = (f: Finding) => (AUX.has(f.ecosystem ?? "") ? hasToolchain : !!f.auxiliary && hasPrimary);
  return {
    dir: root,
    ecosystems: [...new Set(findings.flatMap((f) => (f.ecosystem ? [f.ecosystem] : [])))],
    requirements: findings.flatMap((f) =>
      (f.requirements ?? []).map((r) => (optional(f) ? { ...r, optional: true } : r)),
    ),
    // aux Node steps (npm install for JS tests) move to the end as optional test steps
    steps: findings.flatMap((f) =>
      (f.steps ?? []).map((s) => (optional(f) && f.auxiliary ? { ...s, kind: "test" as const } : s)),
    ),
    envExample: findings.find((f) => f.envExample)?.envExample,
    readme: findings.find((f) => f.readme)?.readme,
    files: findings.flatMap((f) => f.files),
    warnings,
    notes: [...new Set(findings.flatMap((f) => f.notes ?? []))],
  };
}
