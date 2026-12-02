#!/usr/bin/env node
import { existsSync, statSync } from "node:fs";
import { parseArgs } from "node:util";
import { anthropic, MODEL } from "./ai/client.js";
import { aiSetup, aiWhy, whyContext } from "./ai/tasks.js";
import { checkRequirements } from "./checks/check.js";
import { checkEnv } from "./checks/env.js";
import { detect } from "./detect.js";
import { buildReport } from "./report/report.js";
import { readline, runPlan, shellExec } from "./run/run.js";

const HELP = `wnw [dir] [--short | --details] [--no-color] [--json] [--no-ai] [--run]
  Works out what a project needs, checks your machine, prints the steps to get it running.
  Exit code 1 if something needs fixing.
  --short: one line per problem.
  --details: the technical report (version ranges, which file asked for what).
  --no-color: plain text (also automatic when piped, or when NO_COLOR is set; FORCE_COLOR=1 forces color).
  --run: after the report, offers each fix/install/build command and runs it only if you answer y.
         Nothing runs without a yes. Dev servers and tests are never started for you.

wnw why ["error text"] [--dir <path>]
  Explains an error in plain language using what wnw knows about the project.
  Paste the error when prompted, pipe it in (npm run dev 2>&1 | wnw why), or pass it as text.

AI is optional and only used when ANTHROPIC_API_KEY is set (model: ${MODEL}, override with WNW_MODEL).
Text is redacted (username, paths, tokens, passwords) before it is sent. Replies are cached in ~/.wnw/cache.`;

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    json: { type: "boolean" },
    "no-ai": { type: "boolean" },
    short: { type: "boolean", short: "s" },
    details: { type: "boolean" },
    "no-color": { type: "boolean" },
    run: { type: "boolean" },
    dir: { type: "string" },
    help: { type: "boolean", short: "h" },
  },
});

function projectDir(dir: string | undefined) {
  const d = dir ?? process.cwd();
  if (!existsSync(d) || !statSync(d).isDirectory()) {
    console.error(`Not a directory: ${d}`);
    process.exit(2);
  }
  return d;
}

async function readStdin() {
  if (process.stdin.isTTY) console.error("Paste the error, then press Ctrl+Z and Enter (Windows) or Ctrl+D (macOS/Linux):");
  let text = "";
  for await (const chunk of process.stdin) text += chunk;
  return text.trim();
}

async function main() {
  const project = detect(projectDir(positionals[0]));
  const complete = values["no-ai"] ? undefined : anthropic();

  if (!project.steps.length && project.readme && !values["no-ai"]) {
    if (!complete) {
      console.error(`wnw: no setup steps found in the project files. Set ANTHROPIC_API_KEY to let wnw read ${project.readme}.`);
    } else {
      console.error(`wnw: no setup steps found; sending the redacted setup section of ${project.readme} to ${MODEL}.`);
      try {
        await aiSetup(project, complete);
      } catch (e) {
        project.warnings.push(`AI setup lookup failed: ${(e as Error).message}`);
      }
    }
  }

  const checks = await checkRequirements(project.requirements);
  const env = project.envExample ? checkEnv(project.dir, project.envExample) : undefined;
  if (values.json && values.run) {
    console.error("--json and --run cannot be combined.");
    process.exit(2);
  }
  if (values.json) return console.log(JSON.stringify({ ...project, checks, env }, null, 2));
  const color = !values["no-color"] && !process.env.NO_COLOR && (process.stdout.isTTY || (process.env.FORCE_COLOR ?? "0") !== "0");
  const report = buildReport(project, checks, env, process.platform, { color, width: process.stdout.columns, mode: values.short ? "short" : values.details ? "details" : "friendly" });
  console.log(report.text);
  process.exitCode = report.ok ? 0 : 1;

  if (values.run) {
    if (!process.stdin.isTTY || !process.stdout.isTTY) {
      console.error("\n--run needs an interactive terminal (it asks before each command).");
      process.exit(2);
    }
    console.log("\n--run: I will ask before every command. Enter or n skips it, q stops.\n");
    const rl = readline();
    try {
      const r = await runPlan(report.plan, { ask: (q) => rl.question(q), exec: shellExec, log: console.log });
      console.log(`\nRan ${r.ran}, skipped ${r.skipped}${r.failed ? `, failed: ${r.failed}` : ""}.`);
      if (r.ran) console.log("PATH and nvm changes do not reach this terminal. Open a NEW terminal and run wnw again to confirm.");
      if (r.failed) process.exitCode = 1;
    } finally {
      rl.close();
    }
  }
}

async function why() {
  const complete = anthropic();
  if (!complete) {
    console.error("wnw why needs an API key: set ANTHROPIC_API_KEY.");
    process.exit(2);
  }
  const error = positionals.slice(1).join(" ").trim() || (await readStdin());
  if (!error) {
    console.error("No error text given.");
    process.exit(2);
  }
  const project = detect(projectDir(values.dir));
  const checks = await checkRequirements(project.requirements);
  const env = project.envExample ? checkEnv(project.dir, project.envExample) : undefined;
  try {
    const r = await aiWhy(error, whyContext(project, checks, env), complete);
    console.log(`Cause: ${r.cause}\n\n${r.explanation}`);
    if (r.fix.length) console.log(`\nTry, in order:\n${r.fix.map((f, i) => `  ${i + 1}. ${f}`).join("\n")}`);
    console.log(`\n(${MODEL}, from the redacted error and project facts. wnw ran nothing.)`);
  } catch (e) {
    console.error(`wnw why failed: ${(e as Error).message}`);
    if ((e as { raw?: string }).raw) console.error(`Raw model reply:\n${(e as { raw: string }).raw}`);
    process.exitCode = 1;
  }
}

if (values.help) console.log(HELP);
else if (positionals[0] === "why") await why();
else await main();
