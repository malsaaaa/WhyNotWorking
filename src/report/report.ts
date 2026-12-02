import semver from "semver";
import { relax, type CheckResult, type Status } from "../checks/check.js";
import type { EnvResult } from "../checks/env.js";
import type { Project, Step } from "../types.js";
import { fixFor, type Target } from "./fixes.js";
import { friendlyReport } from "./friendly.js";
import { makeStyle, wrap } from "./style.js";

export interface Row {
  tool: string;
  status: Status;
  found?: string;
  ranges: string[];
  sources: string[];
  optional: boolean;
  pin?: string;
}

const SEVERITY: Status[] = ["missing", "wrong-version", "unknown", "ok"];
// Runtimes first: pnpm/poetry are installed with node/pip, so they must come after.
const RANK: Record<string, number> = { node: 0, python: 0, java: 0, go: 0, rust: 0, docker: 2, make: 2, git: 2 };
const KIND_ORDER = ["install", "build", "run", "test"];

function group(checks: CheckResult[]): Row[] {
  const rows = new Map<string, Row>();
  for (const { requirement: r, status, found } of checks) {
    const row = rows.get(r.tool) ?? { tool: r.tool, status, found, ranges: [], sources: [], optional: true };
    if (SEVERITY.indexOf(status) < SEVERITY.indexOf(row.status)) row.status = status;
    const range = relax(r);
    if (range && !row.ranges.includes(range)) row.ranges.push(range);
    if (!row.sources.includes(r.source)) row.sources.push(r.source);
    row.optional &&= !!r.optional;
    row.pin ??= r.pin;
    rows.set(r.tool, row);
  }
  for (const r of rows.values()) {
    // several plain minimums are one requirement: the highest (java modules often state 8, 9 and 17)
    if (r.ranges.length > 1 && r.ranges.every((x) => /^>=\d+(\.\d+){0,2}$/.test(x))) {
      r.ranges = [r.ranges.reduce((a, b) => (semver.gt(semver.coerce(b)!, semver.coerce(a)!) ? b : a))];
    }
  }
  return [...rows.values()];
}

/** Lowest version satisfying ALL the ranges the project states for this tool. */
export function targetFor(ranges: string[], tool?: string): Target | undefined {
  if (!ranges.length) return undefined;
  const simple = ranges.filter((r) => !r.includes("||")); // semver can't AND "||" ranges by joining
  if (tool === "python") {
    // ">=3.10 <3.13": install 3.12, the newest allowed (the lowest, 3.10, may already be end-of-life).
    // shortcut: only a "<X.Y" bound with Y>0 is used; "<4" keeps the lowest.
    const j = simple.join(" ");
    const hi = semver.validRange(j) ? new semver.Range(j).set[0].find((c) => c.operator === "<" && c.semver.minor > 0 && c.semver.patch === 0) : undefined;
    if (hi) {
      const minor = hi.semver.minor - 1;
      if (semver.satisfies(`${hi.semver.major}.${minor}.99`, j)) return { v: `${hi.semver.major}.${minor}`, major: hi.semver.major, minor };
    }
  }
  for (const r of [simple.join(" "), ranges[0]]) {
    const min = r && semver.validRange(r) ? semver.minVersion(r) : null;
    if (min) {
      const bare = min.minor === 0 && min.patch === 0; // ">=18" -> any 18.x
      return { v: bare ? `${min.major}` : min.version, major: min.major, minor: min.minor };
    }
  }
  return undefined;
}

function describe(r: Row): string {
  const needs = r.ranges.length ? `needs ${r.ranges.join(" and ")}` : "";
  const text = {
    ok: `${r.tool} ${r.found}${needs ? ` (${needs})` : ""}`,
    missing: `${r.tool} not found${needs ? ` (${needs})` : ""}`,
    "wrong-version": `${r.tool} ${r.found} installed, ${needs}`,
    unknown: `${r.tool}: can't check${needs ? ` (${needs})` : ""}`,
  }[r.status];
  const src = r.sources.length > 3 ? `${r.sources.slice(0, 3).join(", ")} +${r.sources.length - 3} more` : r.sources.join(", ");
  return `${text}  <- ${src}`;
}

const TAG: Record<Status, string> = { ok: "ok", missing: "MISSING", "wrong-version": "WRONG", unknown: "?" };
const needsFix = (r: Row) => r.status === "missing" || r.status === "wrong-version";

function stepComment(s: Step): string | undefined {
  if (s.note) return s.note;
  if (s.installed) return s.installed.state === "yes" ? "already installed, skip unless something is broken" : `re-run: ${s.installed.note}`;
  return s.kind === "test" ? "optional: run the tests" : undefined;
}

/** One command wnw may offer to run (--run). Only fixes, env setup, install and build; never dev servers. */
export interface PlanItem {
  title: string;
  cmd: string;
  ai?: boolean; // suggested by AI from the README: untrusted
}

export interface ReportOptions {
  color?: boolean;
  width?: number; // terminal columns; long checklist rows and comments wrap to this
  mode?: "friendly" | "details" | "short"; // default: friendly
}

const runnable = (cmds: string[]) => cmds.filter((c) => !c.startsWith("#"));

/** Things that depend on the tool's check result and that wnw cannot see for itself. */
function toolNotes(rows: Row[], platform: NodeJS.Platform): string[] {
  const out: string[] = [];
  const row = (t: string) => rows.find((r) => r.tool === t);
  const rust = row("rust");
  if (rust && (rust.status === "missing" || rust.status === "wrong-version") && platform === "win32") {
    out.push('On Windows, Rust also needs the Visual Studio C++ Build Tools to compile anything. If "cargo build" complains about a missing linker (link.exe), install them from https://visualstudio.microsoft.com/visual-cpp-build-tools/ and choose "Desktop development with C++".');
  }
  const docker = row("docker");
  if (docker && !(docker.optional && docker.status === "missing")) {
    out.push(`${docker.optional ? "If you run the project with Docker: " : ""}Docker has to be open and running, not just installed (on Windows and macOS, start Docker Desktop). wnw cannot check this.`);
  }
  return out;
}

export function buildReport(
  project: Project,
  checks: CheckResult[],
  env?: EnvResult,
  platform = process.platform,
  opts: ReportOptions = {},
): { text: string; ok: boolean; plan: PlanItem[] } {
  const st = makeStyle(opts);
  const rows = group(checks);
  project = { ...project, notes: [...project.notes, ...toolNotes(rows, platform)] };
  const required = rows.filter((r) => needsFix(r) && !r.optional);
  const optional = rows.filter((r) => needsFix(r) && r.optional);
  const paintTag = (tag: string) => {
    const p = tag === "ok" ? st.green : tag === "MISSING" || tag === "WRONG" ? st.red : st.yellow;
    return p(tag);
  };
  // "  [MISSING ] text": the tag is coloured, long text wraps under itself
  const row = (tag: string, body: string) => {
    const label = `[${tag.padEnd(8)}]`;
    const lines = wrap(body, st.width, `  ${label} `, " ".repeat(13));
    lines[0] = lines[0].replace(label, `[${paintTag(tag)}${" ".repeat(8 - tag.length)}]`);
    return lines;
  };

  // ---- data shared by the full and the short report
  const fixes = [...required].sort((a, b) => (RANK[a.tool] ?? 1) - (RANK[b.tool] ?? 1));
  const hasEnvFix = !!env?.missing.length;
  const sections: { title: string; cmds: string[]; short: string; row?: Row; target?: Target }[] = fixes.map((r) => ({
    row: r,
    target: targetFor(r.ranges, r.tool),
    title: `${r.tool} (${r.status === "missing" ? "missing" : "wrong version"})`,
    cmds: fixFor(r.tool, targetFor(r.ranges, r.tool), r.status === "missing", platform),
    short: brief(r),
  }));
  if (env && hasEnvFix) {
    const copy = platform === "win32" ? "copy" : "cp";
    const list = env.missing.join(", ");
    const hasEnv = env.found.includes(".env");
    const sample = env.missing.length > 3 ? `${env.missing.slice(0, 3).join(", ")} +${env.missing.length - 3} more` : list;
    sections.push({
      title: "Environment",
      cmds: hasEnv ? [`# add these keys to .env: ${list}`] : [`${copy} ${env.template} .env`, `# then fill in: ${list}`],
      short: `${env.missing.length} .env key${env.missing.length > 1 ? "s" : ""} missing (${sample})`,
    });
  }
  const steps = [...new Map(project.steps.map((s) => [s.cmd, s])).values()].sort(
    (a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind),
  );
  const plan: PlanItem[] = [
    ...sections.flatMap((s) => runnable(s.cmds).map((cmd) => ({ title: s.title, cmd }))),
    ...steps
      .filter((s) => (s.kind === "install" || s.kind === "build") && s.installed?.state !== "yes")
      .map((s) => ({
        title: `Project ${s.kind}${s.installed ? ` (${s.installed.note})` : ""}`,
        cmd: s.cmd,
        ai: s.source.includes("AI"),
      })),
  ];
  const stale = [...new Map(project.steps.filter((s) => s.kind === "install" && s.installed?.state === "stale").map((s) => [s.installed!.note, s])).values()];
  const result = (text: string[]) => ({ text: text.join("\n"), ok: !fixes.length && !hasEnvFix, plan });

  // ---- short: one line per problem
  if (opts.mode === "short") {
    const out: string[] = [];
    for (const s of sections) {
      const tag = s.title.endsWith("(wrong version)") ? "WRONG" : "MISSING";
      out.push(`${st.red(tag.padEnd(8))} ${s.short}  ${st.dim("->")}  ${runnable(s.cmds).join(" ; ") || (s.title === "Environment" ? "add them to .env" : "see the full report")}`);
    }
    for (const s of stale) out.push(`${st.yellow("STALE".padEnd(8))} ${s.installed!.note}  ${st.dim("->")}  ${s.cmd}`);
    for (const w of project.warnings) out.push(`${st.yellow("WARN".padEnd(8))} ${w}`);
    const next = [...plan.filter((p) => !sections.some((s) => runnable(s.cmds).includes(p.cmd))).map((p) => p.cmd), ...steps.filter((s) => s.kind === "run").slice(0, 1).map((s) => s.cmd)];
    for (const n of project.notes) out.push(`${st.yellow("NOTE".padEnd(8))} ${n}`);
    if (!rows.length && !env) out.unshift(`${st.yellow("NOTE".padEnd(8))} nothing recognised, so nothing was checked`);
    else if (!sections.length && !stale.length) out.unshift(`${st.green("OK".padEnd(8))} nothing to fix`);
    if (next.length) out.push(`${st.dim("then:".padEnd(8))} ${next.join(" ; ")}`);
    if (!steps.length && !sections.length) out.push(`${st.dim("note:".padEnd(8))} could not work out the setup steps${project.readme ? `; see ${project.readme}` : ""}`);
    return result(out);
  }

  if (opts.mode !== "details") {
    const tools = sections.flatMap((s) => (s.row ? [{ row: s.row, cmds: s.cmds, target: s.target }] : []));
    return result(friendlyReport({ project, rows, tools, env, steps, platform }, st));
  }

  // ---- details: the technical report (sources, version ranges)
  const out = [st.bold(`WhyNotWorking: ${project.dir}`), `Detected: ${project.ecosystems.join(", ") || "nothing recognised"}`, "", st.bold("Checklist")];
  for (const r of rows) out.push(...row(r.optional && needsFix(r) ? "optional" : TAG[r.status], describe(r)));
  if (env) {
    out.push(
      ...(env.missing.length
        ? row("MISSING", `${env.missing.length} key${env.missing.length > 1 ? "s" : ""} from ${env.template} not set in ${env.found.join(" + ") || ".env"}: ${env.missing.join(", ")}`)
        : row("ok", `${env.found.join(" + ")} has every key from ${env.template}`)),
    );
  }
  const seen = new Set<string>();
  for (const s of project.steps) {
    if (s.kind !== "install" || !s.installed || seen.has(s.installed.note)) continue;
    seen.add(s.installed.note);
    out.push(
      ...(s.installed.state === "yes"
        ? row("ok", `dependencies already installed (${s.installed.note}); skip \`${s.cmd}\` unless something is broken`)
        : row("stale", `${s.installed.note}: re-run \`${s.cmd}\``)),
    );
  }
  for (const w of project.warnings) out.push(...row("warning", w));
  for (const n of project.notes) out.push(...row("note", n));

  if (sections.length) out.push("", st.bold("Fix it, in this order"));
  sections.forEach((s, i) => {
    out.push(`  ${i + 1}. ${s.title}`);
    for (const c of s.cmds) {
      // commands are never wrapped (copy-paste); comments are, and stay comments
      out.push(...(c.startsWith("#") ? wrap(c, st.width, "       ", "       #   ").map(st.dim) : [`       ${c}`]));
    }
  });

  const ai = steps.some((s) => s.source.includes("AI"));
  out.push("", st.bold(steps.length ? `Then set up and run${ai ? " (suggested by AI from the README: read before running)" : ""}` : "Setup steps"));
  if (steps.length) {
    for (const s of steps) out.push(`  ${s.cmd}${stepComment(s) ? st.dim(`   # ${stepComment(s)}`) : ""}`);
  } else {
    out.push(`  Could not work out the setup steps from the project files${project.readme ? `; see ${project.readme}` : ""}.`);
  }

  if (optional.length) {
    out.push("", st.bold("Optional (only if you want that route)"));
    for (const r of optional) out.push(`  ${r.tool}: ${fixFor(r.tool, targetFor(r.ranges, r.tool), true, platform).join(" ; ")}`);
  }
  out.push("", ...wrap("wnw only prints these commands. 'wnw --run' offers to run them one by one, asking before each.", st.width, "", "").map(st.dim));
  return result(out);
}

/** Short problem text for the one-line report. */
function brief(r: Row): string {
  const needs = r.ranges.length ? `needs ${r.ranges.join(" and ")}` : "";
  return r.status === "missing" ? `${r.tool} not found${needs ? ` (${needs})` : ""}` : `${r.tool} ${r.found}, ${needs}`;
}

/** The problems the report would tell the user to fix, as stable ids (used by the accuracy eval). */
export function findProblems(project: Project, checks: CheckResult[], env?: EnvResult): string[] {
  return [
    ...group(checks).filter((r) => needsFix(r) && !r.optional).map((r) => `${r.status}:${r.tool}`),
    ...(env?.missing ?? []).map((k) => `env:${k}`),
    ...(project.steps.length ? [] : ["no-steps"]),
  ].sort();
}
