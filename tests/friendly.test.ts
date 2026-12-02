import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { checkRequirements } from "../src/checks/check.js";
import { checkEnv } from "../src/checks/env.js";
import { detect } from "../src/detect.js";
import { humanRange } from "../src/report/friendly.js";
import { buildReport } from "../src/report/report.js";

async function friendly(fixture: string, machine: Record<string, string>, platform: NodeJS.Platform = "win32") {
  const p = detect(`tests/fixtures/${fixture}`);
  const checks = await checkRequirements(p.requirements, async (t) => machine[t]);
  return buildReport(p, checks, p.envExample ? checkEnv(p.dir, p.envExample) : undefined, platform).text;
}

describe("humanRange", () => {
  it.each([
    [">=22", "22 or newer"],
    [">= 3.12", "3.12 or newer"],
    [">=18 <21", "18 to 20"],
    ["^20.11.0", "version 20 (20.11 or newer)"],
    ["^20", "version 20"],
    ["~3.11.4", "version 3.11 (3.11.4 or newer)"],
    ["3.9", "version 3.9"],
    ["^20.19.0 || >=22.12.0", "version 20 (20.19 or newer) or 22.12 or newer"],
    ["weird || thing", "weird or thing"],
  ])("%s -> %s", (a, b) => expect(humanRange(a)).toBe(b));
});

describe("friendly report (the default)", () => {
  it("says up front how many things need fixing, in plain words", async () => {
    const t = (await friendly("node-pnpm", { node: "22.14.0" })).replace(/\s+/g, " ");
    expect(t).toContain("3 things to fix before this project can run.");
    expect(t).toContain("FIX Node.js 22.14.0 is installed, but the project needs Node.js 20.11 or newer and 18 to 20");
    expect(t).toContain("FIX pnpm is not installed");
    expect(t).toContain("This project needs a .env file");
  });
  it("no developer syntax: no ranges, no <- sources, no [TAGS]", async () => {
    const t = await friendly("node-pnpm", { node: "22.14.0" });
    expect(t).not.toMatch(/<-|\^20|>=18|\[MISSING|\[ok/);
  });
  it("env fix is an action: create the file, open it", async () => {
    const t = await friendly("node-pnpm", { node: "20.12.0", pnpm: "9.1.0" });
    expect(t).toContain("Create your .env file and fill it in");
    expect(t).toContain("copy .env.example .env");
    expect(t).toContain("notepad .env");
    const withEnv = await friendly("env-missing", { node: "22.0.0", npm: "10.0.0" });
    expect(withEnv).toMatch(/Add the missing settings to your \.env file[\s\S]*\n {7}B=\n {7}C=\n/); // keys once, one per line
  });
  it("labels each command and points at one to begin with", async () => {
    const t = await friendly("node-pnpm", { node: "20.12.0", pnpm: "9.1.0" });
    expect(t).toMatch(/pnpm run build\s+# build the project/);
    expect(t).toMatch(/pnpm run dev\s+# start the app for development \(use this one to begin\)/);
  });
  it("optional tools are explained, not alarming", async () => {
    const t = await friendly("node-docker", { node: "22.0.0", pnpm: "9.0.0" });
    expect(t).toContain("Your machine has everything this project needs.");
    expect(t).toMatch(/SKIP\s+Docker is not installed\. You only need it to run the project in containers/);
  });
  it("tells you when it could not find setup steps", async () => {
    expect(await friendly("readme-only", {})).toContain("could not work out the setup steps");
  });
});

describe("nothing recognised", () => {
  it("never claims the project is ready when nothing was checked", async () => {
    const d = mkdtempSync(join(tmpdir(), "wnw-none-"));
    const p = detect(d);
    for (const mode of ["friendly", "short"] as const) {
      const t = buildReport(p, [], undefined, "win32", { color: false, width: 80, mode }).text;
      expect(t).not.toMatch(/ready|nothing is missing|nothing to fix/i);
      expect(t).toMatch(/could not tell|nothing recognised/i);
    }
  });
});
