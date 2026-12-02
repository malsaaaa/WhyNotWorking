import { describe, expect, it } from "vitest";
import { checkRequirements } from "../src/checks/check.js";
import { checkEnv } from "../src/checks/env.js";
import { detect } from "../src/detect.js";
import { buildReport } from "../src/report/report.js";
import { makeStyle, wrap } from "../src/report/style.js";

async function report(opts: Parameters<typeof buildReport>[4]) {
  const p = detect("tests/fixtures/node-pnpm");
  const checks = await checkRequirements(p.requirements, async (t) => ({ node: "22.14.0" } as Record<string, string>)[t]);
  return buildReport(p, checks, checkEnv(p.dir, p.envExample!), "win32", { mode: "details", ...opts });
}
const strip = (s: string) => s.replace(/\x1b\[[0-9;]*m/g, "");

describe("wrap", () => {
  it("wraps under a hanging indent and never drops words", () => {
    const lines = wrap("aaa bbb ccc ddd eee fff", 14, "> ", "    ");
    expect(lines).toEqual(["> aaa bbb ccc", "    ddd eee", "    fff"]);
    expect(lines.map((l) => l.trim().replace(/^>/, "").trim()).join(" ").split(/\s+/)).toHaveLength(6);
  });
  it("keeps an over-long word whole", () => {
    expect(wrap("x " + "y".repeat(30), 20, "", "  ")).toEqual(["x", "  " + "y".repeat(30)]);
  });
});

describe("colour", () => {
  it("off: no escape codes at all", async () => {
    expect((await report({ color: false })).text).not.toContain("\x1b");
  });
  it("on: same text once the codes are removed, problems red", async () => {
    const plain = (await report({ color: false })).text;
    const colored = (await report({ color: true })).text;
    expect(colored).toContain("\x1b[31m");
    expect(strip(colored)).toBe(plain);
  });
  it("makeStyle(off) is the identity", () => {
    expect(makeStyle().red("x")).toBe("x");
  });
});

describe("long env lists wrap to the terminal width", () => {
  it("no line is longer than the width, except unbreakable commands", async () => {
    const lines = (await report({ width: 70 })).text.split("\n");
    expect(lines.filter((l) => l.length > 70 && !l.startsWith("WhyNotWorking:") && !/^ {7}[^#]/.test(l) && !/^ {2}\S/.test(l))).toEqual([]);
    expect(lines.join(" ")).toContain("API_KEY, DB_URL");
  });
  it("comment lines keep their # when wrapped", async () => {
    const lines = (await report({ width: 60 })).text.split("\n").filter((l) => /^ {7}#/.test(l));
    expect(lines.length).toBeGreaterThan(0);
  });
});

describe("--short", () => {
  it("one line per problem, with the fix on the same line", async () => {
    const r = await report({ mode: "short" });
    const lines = r.text.split("\n");
    expect(lines[0]).toMatch(/^WRONG\s+node 22\.14\.0, needs >=20\.11\.0 and >=18 <21\s+->\s+nvm install 20\.11\.0 ; nvm use 20\.11\.0$/);
    expect(lines[1]).toMatch(/^MISSING\s+pnpm not found \(needs \^9\.1\.0\)\s+->\s+npm install -g pnpm@9\.1\.0$/);
    expect(lines[2]).toMatch(/^MISSING\s+2 \.env keys missing \(API_KEY, DB_URL\)\s+->\s+copy \.env\.example \.env$/);
    expect(lines[3]).toMatch(/^then:\s+pnpm install ; pnpm run build ; pnpm run dev$/);
    expect(r.ok).toBe(false);
    expect(r.plan.length).toBeGreaterThan(0); // --run still works with --short
  });
  it("nothing to fix: OK line", async () => {
    const p = detect("tests/fixtures/java-maven");
    const checks = await checkRequirements(p.requirements, async () => "21.0.0");
    const r = buildReport(p, checks, undefined, "win32", { mode: "short" });
    expect(r.text.split("\n")[0]).toMatch(/^OK\s+nothing to fix/);
    expect(r.ok).toBe(true);
  });
});
