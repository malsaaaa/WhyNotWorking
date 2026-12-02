import { describe, expect, it } from "vitest";
import { checkRequirements } from "../src/checks/check.js";
import { checkEnv } from "../src/checks/env.js";
import { detect } from "../src/detect.js";
import { fixFor } from "../src/report/fixes.js";
import { buildReport, targetFor } from "../src/report/report.js";

async function report(fixture: string, machine: Record<string, string>, platform: NodeJS.Platform = "win32") {
  const p = detect(`tests/fixtures/${fixture}`);
  const checks = await checkRequirements(p.requirements, async (t) => machine[t]);
  const env = p.envExample ? checkEnv(p.dir, p.envExample) : undefined;
  return buildReport(p, checks, env, platform, { mode: "details" });
}

describe("buildReport", () => {
  it("node-pnpm on Windows: merges both node ranges, node before pnpm, env, then steps", async () => {
    const r = await report("node-pnpm", { node: "22.14.0" });
    expect(r.ok).toBe(false);
    expect(r.text).toContain("node 22.14.0 installed, needs >=20.11.0 and >=18 <21");
    const order = ["nvm install 20.11.0", "npm install -g pnpm@9.1.0", "copy .env.example .env", "pnpm install", "pnpm run dev"].map((s) => r.text.indexOf(s));
    expect(order.every((i) => i >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(r.text).not.toContain("NVMforWindows"); // node is installed, only the version is wrong
  });
  it("missing node on Windows also installs nvm-windows", async () => {
    expect((await report("node-pnpm", {})).text).toContain("winget install CoreyButler.NVMforWindows");
  });
  it("everything satisfied -> ok", async () => {
    const r = await report("java-maven", { java: "17.0.1", maven: "3.9.6" });
    expect(r.ok).toBe(true);
    expect(r.text).toContain("mvn install");
  });
  it("docker next to node is optional and does not fail the report", async () => {
    const r = await report("node-docker", { node: "22.0.0", pnpm: "9.0.0" });
    expect(r.ok).toBe(true);
    expect(r.text).toContain("Optional");
  });
  it("missing .env uses cp on non-Windows, and add-keys wording when .env exists", async () => {
    expect((await report("node-pnpm", { node: "20.12.0", pnpm: "9.1.0" }, "linux")).text).toContain("cp .env.example .env");
    expect((await report("env-missing", { node: "22.0.0", npm: "10.0.0" })).text).toContain("add these keys to .env: B, C");
  });
});

describe("targetFor / fixFor", () => {
  it("picks the lowest version satisfying every range", () => {
    expect(targetFor([">=18 <21", "^20.11.0"])).toMatchObject({ v: "20.11.0", major: 20 });
    expect(targetFor([">=18"])).toMatchObject({ v: "18" });
    expect(targetFor([])).toBeUndefined();
  });
  it("platform commands", () => {
    const py = targetFor(["^3.10"]);
    expect(fixFor("python", py, true, "win32")).toEqual(["winget install Python.Python.3.10"]);
    expect(fixFor("python", py, true, "darwin")).toEqual(["brew install python@3.10"]);
    expect(fixFor("java", targetFor([">=8"]), true, "win32")).toEqual(["winget install EclipseAdoptium.Temurin.17.JDK"]);
    expect(fixFor("cobol", undefined, true)[0]).toMatch(/^# install cobol/);
  });
});
