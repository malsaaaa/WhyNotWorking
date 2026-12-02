import { describe, expect, it } from "vitest";
import { checkRequirements } from "../src/checks/check.js";
import { checkEnv } from "../src/checks/env.js";
import { detect } from "../src/detect.js";
import { buildReport } from "../src/report/report.js";
import { runPlan, winCmd } from "../src/run/run.js";

const plan = [
  { title: "a", cmd: "one" },
  { title: "b", cmd: "two" },
  { title: "c", cmd: "three", ai: true },
];
const harness = (answers: string[], exit: Record<string, number> = {}) => {
  const ran: string[] = [];
  const log: string[] = [];
  return {
    ran,
    log,
    io: {
      ask: async () => answers.shift() ?? "",
      exec: async (c: string) => (ran.push(c), exit[c] ?? 0),
      log: (l: string) => void log.push(l),
    },
  };
};

describe("runPlan", () => {
  it("runs only on an explicit y; Enter and n skip", async () => {
    const h = harness(["y", "", "n"]);
    expect(await runPlan(plan, h.io)).toEqual({ ran: 1, skipped: 2, failed: undefined });
    expect(h.ran).toEqual(["one"]);
  });
  it("q stops without running the rest", async () => {
    const h = harness(["y", "q"]);
    await runPlan(plan, h.io);
    expect(h.ran).toEqual(["one"]);
  });
  it("stops at the first failure", async () => {
    const h = harness(["y", "y", "y"], { one: 2 });
    const r = await runPlan(plan, h.io);
    expect(h.ran).toEqual(["one"]);
    expect(r.failed).toBe("one (exit 2)");
  });
  it("warns before AI-suggested commands", async () => {
    const h = harness(["n", "n", "n"]);
    await runPlan(plan, h.io);
    expect(h.log.filter((l) => l.includes("suggested by AI"))).toHaveLength(1);
  });
});

describe("plan from the report", () => {
  it("has fixes, env copy, install and build; no comments, no dev servers or tests", async () => {
    const p = detect("tests/fixtures/node-pnpm");
    const checks = await checkRequirements(p.requirements, async (t) => ({ node: "22.14.0" } as Record<string, string>)[t]);
    const r = buildReport(p, checks, checkEnv(p.dir, p.envExample!), "win32");
    expect(r.plan.map((i) => i.cmd)).toEqual([
      "nvm install 20.11.0",
      "nvm use 20.11.0",
      "npm install -g pnpm@9.1.0",
      "copy .env.example .env",
      "pnpm install",
      "pnpm run build",
    ]);
  });
});

describe("winCmd", () => {
  it("rewrites the PowerShell cd prefix for cmd.exe", () => {
    expect(winCmd("cd backend; pip install -r requirements.txt")).toBe("cd /d backend && pip install -r requirements.txt");
    expect(winCmd('cd "my app"; npm install')).toBe('cd /d "my app" && npm install');
    expect(winCmd("npm install")).toBe("npm install");
  });
});

describe("shellExec (real shell)", () => {
  it("returns the command's exit code", async () => {
    const { shellExec } = await import("../src/run/run.js");
    expect(await shellExec("node -e \"process.exit(0)\"")).toBe(0);
    expect(await shellExec("node -e \"process.exit(3)\"")).toBe(3);
    expect(await shellExec("definitely-not-a-command-xyz 2>nul")).not.toBe(0);
  });
});
