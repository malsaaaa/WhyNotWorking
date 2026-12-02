import { readdirSync, readFileSync } from "node:fs";
import { afterAll, describe, expect, it } from "vitest";
import { checkRequirements } from "../src/checks/check.js";
import { checkEnv } from "../src/checks/env.js";
import { detect } from "../src/detect.js";
import { findProblems } from "../src/report/report.js";

interface Expected {
  machine: Record<string, string>;
  problems: string[];
  knownGap?: string;
}

const ROOT = "tests/fixtures";
const names = readdirSync(ROOT).filter((n) => { try { readFileSync(`${ROOT}/${n}/expected.json`); return true; } catch { return false; } });
const rows: { name: string; tp: number; fp: number; fn: number; gap?: string; extra: string[]; missed: string[] }[] = [];

async function actual(name: string, machine: Record<string, string>) {
  const p = detect(`${ROOT}/${name}`);
  const checks = await checkRequirements(p.requirements, async (t) => machine[t]); // simulated machine
  return findProblems(p, checks, p.envExample ? checkEnv(p.dir, p.envExample) : undefined);
}

describe("accuracy on fixture repos", () => {
  it.each(names)("%s", async (name) => {
    const exp = JSON.parse(readFileSync(`${ROOT}/${name}/expected.json`, "utf8")) as Expected;
    const got = await actual(name, exp.machine);
    const want = [...exp.problems].sort();
    const tp = got.filter((g) => want.includes(g)).length;
    rows.push({ name, tp, fp: got.length - tp, fn: want.length - tp, gap: exp.knownGap, extra: got.filter((g) => !want.includes(g)), missed: want.filter((w) => !got.includes(w)) });
    // Known gaps must keep failing: when one starts passing, delete its knownGap flag.
    if (exp.knownGap) expect(got).not.toEqual(want);
    else expect(got).toEqual(want);
  });

  afterAll(() => {
    const sum = (f: (r: (typeof rows)[number]) => number, set = rows) => set.reduce((a, r) => a + f(r), 0);
    const pct = (a: number, b: number) => (b ? `${((100 * a) / b).toFixed(0)}%` : "n/a");
    const covered = rows.filter((r) => !r.gap);
    const lines = rows.sort((a, b) => a.name.localeCompare(b.name)).map((r) =>
      `${r.fp + r.fn === 0 ? "PASS" : "FAIL"}  ${r.name.padEnd(20)} found ${r.tp}/${r.tp + r.fn}${r.extra.length ? `  false alarms: ${r.extra}` : ""}${r.missed.length ? `  missed: ${r.missed}` : ""}${r.gap ? `  [known gap: ${r.gap}]` : ""}`);
    console.log(
      `\n${lines.join("\n")}\n\n` +
        `All ${rows.length} fixtures:  problems found ${sum((r) => r.tp)}/${sum((r) => r.tp + r.fn)} (${pct(sum((r) => r.tp), sum((r) => r.tp + r.fn))}), ` +
        `precision ${pct(sum((r) => r.tp), sum((r) => r.tp + r.fp))}, repos fully right ${rows.filter((r) => r.fp + r.fn === 0).length}/${rows.length}\n` +
        `Excluding known gaps (${covered.length}): problems found ${pct(sum((r) => r.tp, covered), sum((r) => r.tp + r.fn, covered))}, precision ${pct(sum((r) => r.tp, covered), sum((r) => r.tp + r.fp, covered))}\n`,
    );
  });
});
