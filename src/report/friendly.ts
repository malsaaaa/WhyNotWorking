import { basename } from "node:path";
import semver from "semver";
import type { EnvResult } from "../checks/env.js";
import type { Project, Step } from "../types.js";
import type { Row } from "./report.js";
import type { Target } from "./fixes.js";
import { wrap, type Style } from "./style.js";

const NAMES: Record<string, string> = {
  node: "Node.js", python: "Python", java: "Java", go: "Go", rust: "Rust", docker: "Docker", maven: "Maven",
  gradle: "Gradle", php: "PHP", composer: "Composer", mysql: "MySQL", poetry: "Poetry", pipenv: "Pipenv", uv: "uv", make: "make", git: "Git", npm: "npm",
  pnpm: "pnpm", yarn: "Yarn", bun: "Bun",
};
export const nice = (tool: string) => NAMES[tool] ?? tool;

/** Why you may skip an optional tool. */
const WHY_OPTIONAL: Record<string, string> = {
  docker: "run the project in containers",
  make: "use the project's make shortcuts",
  mysql: "use MySQL from the command line (XAMPP and phpMyAdmin include their own)",
};

const ver = (v: string) => v.replace(/(\.0)+$/, ""); // 22.0.0 -> 22, 20.11.0 -> 20.11
const V = String.raw`(\d+(?:\.\d+){0,2})`;

function one(r: string): string {
  let m: RegExpMatchArray | null;
  if ((m = r.match(new RegExp(`^>=\\s*${V}$`)))) return `${ver(m[1])} or newer`;
  if ((m = r.match(new RegExp(`^>=\\s*${V}\\s+<\\s*${V}$`)))) {
    return /^\d+$/.test(m[2]) ? `${ver(m[1])} to ${Number(m[2]) - 1}` : `${ver(m[1])} up to (not including) ${m[2]}`;
  }
  if ((m = r.match(new RegExp(`^\\^\\s*${V}$`))) && !m[1].startsWith("0")) {
    const major = m[1].split(".")[0];
    return ver(m[1]) === major ? `version ${major}` : `version ${major} (${ver(m[1])} or newer)`;
  }
  if ((m = r.match(new RegExp(`^~\\s*${V}$`)))) {
    const [a, b] = m[1].split(".");
    return `version ${a}.${b ?? "0"} (${ver(m[1])} or newer)`;
  }
  if ((m = r.match(new RegExp(`^${V}$`)))) return `version ${ver(m[1])}`;
  return r; // anything unusual is shown as the project wrote it
}

/** "22 or newer", "version 20 (20.11 or newer)", "18 to 20" ... readable after the tool's name. */
export const humanRange = (range: string) => range.split("||").map((p) => one(p.trim())).join(" or ");

const needs = (r: Row) => (r.ranges.length ? `${nice(r.tool)} ${r.ranges.map(humanRange).join(" and ")}` : "");

export interface FriendlyData {
  project: Project;
  rows: Row[];
  tools: { row: Row; cmds: string[]; target?: Target }[]; // required tools to fix, in install order
  env?: EnvResult;
  steps: Step[];
  platform: NodeJS.Platform;
}

function stepLabel(s: Step, recommended: Step | undefined, alt = false): string | undefined {
  if (s.note) return s.note;
  if (s.kind === "install") return s.installed?.state === "stale" ? "reinstall the project's packages (they are out of date)" : "install the project's packages";
  if (s.kind === "build") return "build the project (make a production version)";
  if (s.kind === "test") return "run the tests (optional)";
  if (/compose/.test(s.cmd)) return `start everything in Docker containers${alt ? " (an alternative to the steps above, not an extra step)" : ""}`;
  const use = s === recommended ? " (use this one to begin)" : "";
  if (/\bdev\b/.test(s.cmd)) return `start the app for development${use}`;
  if (/\bstart\b/.test(s.cmd)) return `start the app, usually after a build${use}`;
  return `run the project${use}`;
}

export function friendlyReport(d: FriendlyData, st: Style): string[] {
  const { project, rows, tools, env, platform } = d;
  const tag = (t: "OK" | "FIX" | "SKIP" | "NOTE", text: string) => {
    const paint = t === "OK" ? st.green : t === "FIX" ? st.red : st.yellow;
    const lines = wrap(text, st.width, `  ${t.padEnd(5)} `, " ".repeat(8));
    lines[0] = lines[0].replace(t, paint(t));
    return lines;
  };
  const hasEnvFix = !!env?.missing.length;
  const problems = tools.length + (hasEnvFix ? 1 : 0);
  const out: string[] = [];

  out.push(`${st.bold("Checked:")} ${basename(project.dir)}  ${st.dim(project.dir)}`);
  out.push(`This project uses: ${project.ecosystems.map(nice).join(", ") || "nothing wnw recognises"}`, "");
  const checked = rows.length > 0 || !!env;
  // "ready" is only true when nothing is left to install or build; otherwise the machine is fine but the project is not set up yet
  const setupLeft = d.steps.some((s) => s.kind === "install" && s.installed?.state !== "yes");
  out.push(
    problems
      ? st.bold(st.red(`${problems} thing${problems > 1 ? "s" : ""} to fix before this project can run.`))
      : checked
        ? st.bold(st.green(setupLeft ? "Your machine has everything this project needs. Now follow the steps below to set it up and run it." : "Nothing is missing. You are ready to start the project."))
        : st.bold(st.yellow(`I could not tell what this project needs, so I checked nothing.${project.readme ? ` Read ${project.readme}.` : ""}`)),
    "",
  );

  out.push(st.bold("What I found"));
  for (const r of rows) {
    const need = needs(r);
    if (r.status === "ok") {
      out.push(...tag("OK", `${nice(r.tool)} ${r.found} is installed${need ? ` (the project needs ${need})` : ""}`));
      if (r.pin && r.found && semver.major(r.found) > (semver.coerce(r.pin)?.major ?? Infinity)) {
        out.push(...tag("NOTE", `The project is written for ${nice(r.tool)} ${r.pin} and you have a newer one. That usually works. If something breaks, switch to ${r.pin}.`));
      }
    }
    else if (r.status === "unknown") out.push(...tag("NOTE", `I could not check ${nice(r.tool)}${need ? ` (the project needs ${need})` : ""}`));
    else if (r.optional) {
      out.push(...tag("SKIP", `${nice(r.tool)} is not installed. You only need it to ${WHY_OPTIONAL[r.tool] ?? "use an alternative way of running the project"}, so you can skip it.`));
    } else if (r.status === "missing") out.push(...tag("FIX", `${nice(r.tool)} is not installed${need ? ` (the project needs ${need})` : ""}`));
    else out.push(...tag("FIX", `${nice(r.tool)} ${r.found} is installed, but the project needs ${need}`));
  }
  if (env) {
    if (!env.missing.length) out.push(...tag("OK", `Your ${env.found.includes(".env") ? ".env" : env.found[0]} file has every setting the project expects`));
    else if (!env.found.length) out.push(...tag("FIX", `This project needs a .env file (settings and secrets) and you do not have one yet`));
    else out.push(...tag("FIX", `Your ${env.found.includes(".env") ? ".env" : env.found[0]} file is missing ${env.missing.length} setting${env.missing.length > 1 ? "s" : ""} the project expects`));
  }
  const seen = new Set<string>();
  for (const s of project.steps) {
    if (s.kind !== "install" || !s.installed || seen.has(s.installed.note)) continue;
    seen.add(s.installed.note);
    out.push(
      ...(s.installed.state === "yes"
        ? tag("OK", `Packages are already installed (${s.installed.note})`)
        : tag("NOTE", `Your installed packages may be out of date (${s.installed.note}). Reinstall them with: ${s.cmd}`)),
    );
  }
  for (const w of project.warnings) out.push(...tag("NOTE", w));

  // ---- what to do
  if (problems) {
    out.push("", st.bold("What to do, in this order"));
    let n = 0;
    const cmd = (c: string) => (c.startsWith("#") ? st.dim(`       ${c}`) : `       ${c}`);
    for (const t of tools) {
      const name = nice(t.row.tool);
      const title =
        t.row.status === "missing"
          ? `Install ${name}${t.target ? ` ${t.target.v}` : ""}`
          : `Switch to a ${name} version the project accepts (you have ${t.row.found})`;
      out.push(`  ${++n}. ${title}`, ...t.cmds.map(cmd));
    }
    if (env && hasEnvFix) {
      const editor = platform === "win32" ? "notepad .env" : platform === "darwin" ? "open -e .env" : "nano .env";
      const copy = platform === "win32" ? "copy" : "cp";
      const note = (text: string) => wrap(text, st.width, "     ", "     ");
      if (env.found.includes(".env")) {
        out.push(`  ${++n}. Add the missing settings to your .env file`, cmd(editor));
        out.push(...note("Add a line for each of these, then give it a value (ask whoever gave you the project; these are the project's secrets and configuration):"));
        out.push(...env.missing.map((k) => `       ${k}=`));
      } else {
        out.push(`  ${++n}. Create your .env file and fill it in`, cmd(`${copy} ${env.template} .env`), cmd(editor));
        out.push(...note("The first command creates .env with every setting the project expects, left empty. Fill in each value (ask whoever gave you the project; these are secrets and configuration)."));
      }
    }
  }

  // ---- how to run it
  const steps = d.steps.filter((s) => s.installed?.state !== "yes");
  out.push("", st.bold(steps.length ? "Then set up and run the project" : "Setup steps"));
  if (!steps.length) {
    out.push(`  I could not work out the setup steps from the project files${project.readme ? `; look in ${project.readme}` : ""}.`);
  } else {
    // a skipped (not installed) make cannot run the make shortcuts, so they are never the recommended start
    const noMake = rows.some((r) => r.tool === "make" && r.status === "missing");
    const isMake = (s: Step) => noMake && /^make\b/.test(s.cmd);
    const usable = steps.filter((s) => !isMake(s));
    const recommended = usable.find((s) => s.kind === "run" && /\bdev\b/.test(s.cmd)) ?? usable.find((s) => s.kind === "run" && !s.note && !/compose/.test(s.cmd));
    const w = Math.min(Math.max(...steps.map((s) => s.cmd.length)), 44);
    for (const s of steps) {
      const base = stepLabel(s, recommended, project.ecosystems.some((e) => e !== "docker" && e !== "make"));
      const label = isMake(s) ? `${base ?? "run the project"} (needs make, which is not installed)` : base;
      out.push(`  ${s.cmd.padEnd(w)}${label ? st.dim(`  # ${label}`) : ""}`);
    }
  }

  if (project.notes.length) {
    out.push("", st.bold("Keep in mind (wnw cannot check these)"));
    for (const n of project.notes) out.push(...wrap(n, st.width, "  - ", "    "));
  }

  const aiSteps = steps.some((s) => s.source.includes("AI"));
  if (aiSteps) out.push("", ...tag("NOTE", "These steps were suggested by AI from the README. Read them before you run anything."));

  out.push(
    "",
    ...wrap("Nothing was installed or changed. To let wnw run these steps with you, use: wnw --run", st.width, "", "").map(st.dim),
    ...wrap("Other views: wnw --short (one line per problem), wnw --details (technical).", st.width, "", "").map(st.dim),
  );
  return out;
}
