import { mkdirSync, mkdtempSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { checkRequirements } from "../src/checks/check.js";
import { detect } from "../src/detect.js";
import { buildReport } from "../src/report/report.js";

const tmp = () => mkdtempSync(join(tmpdir(), "wnw-inst-"));
const put = (dir: string, file: string, body = "x") => {
  const p = join(dir, file);
  mkdirSync(join(p, ".."), { recursive: true });
  writeFileSync(p, body);
  return p;
};
const age = (p: string, secondsAgo: number) => {
  const t = new Date(Date.now() - secondsAgo * 1000);
  utimesSync(p, t, t);
};
const install = (dir: string) => detect(dir).steps.find((s) => s.kind === "install" && /install$/.test(s.cmd));

describe("node: dependencies already installed?", () => {
  const project = () => {
    const d = tmp();
    put(d, "package.json", '{"name":"a","dependencies":{"x":"1"},"scripts":{"dev":"vite"}}');
    return d;
  };
  it("no node_modules, or an empty one: not installed", () => {
    const d = project();
    expect(install(d)?.installed).toBeUndefined();
    mkdirSync(join(d, "node_modules"));
    expect(install(d)?.installed).toBeUndefined();
  });
  it("node_modules with an up-to-date lockfile: installed", () => {
    const d = project();
    age(put(d, "package-lock.json"), 100);
    put(d, "node_modules/.package-lock.json");
    expect(install(d)?.installed?.state).toBe("yes");
  });
  it("lockfile newer than the last install: stale", () => {
    const d = project();
    age(put(d, "node_modules/.package-lock.json"), 100);
    put(d, "package-lock.json");
    expect(install(d)?.installed).toMatchObject({ state: "stale", note: "node_modules is older than package-lock.json" });
  });
  it("report says skip, and --run does not offer the install", async () => {
    const d = project();
    age(put(d, "package-lock.json"), 100);
    put(d, "node_modules/.package-lock.json");
    const p = detect(d);
    const r = buildReport(p, await checkRequirements(p.requirements, async () => "22.0.0"), undefined, process.platform, { mode: "details" });
    expect(r.text).toContain("dependencies already installed (node_modules exists)");
    expect(r.plan.map((i) => i.cmd)).not.toContain("npm install");
  });
});

describe("python: venv", () => {
  const project = () => {
    const d = tmp();
    put(d, "requirements.txt", "flask\n");
    return d;
  };
  const cmds = (d: string) => detect(d).steps.map((s) => s.cmd.split("\\").join("/"));

  it("no venv: create one, install through the venv's python, then activate", () => {
    const win = process.platform === "win32";
    expect(cmds(project())).toEqual([
      expect.stringMatching(/^python3? -m venv \.venv$/),
      `${win ? ".venv/Scripts/python" : ".venv/bin/python"} -m pip install -r requirements.txt`,
      win ? ".venv/Scripts/Activate.ps1" : "source .venv/bin/activate",
    ]);
  });
  it("existing venv with packages: no create step, marked installed", () => {
    const d = project();
    put(d, ".venv/pyvenv.cfg");
    const site = ".venv/lib/python3.12/site-packages";
    put(d, `${site}/pip/__init__.py`);
    put(d, `${site}/flask/__init__.py`);
    age(put(d, "requirements.txt", "flask\n"), 100);
    const steps = detect(d).steps;
    expect(steps.some((s) => s.cmd.includes("-m venv"))).toBe(false);
    expect(steps.find((s) => s.cmd.includes("pip install"))?.installed?.state).toBe("yes");
  });
  it("venv with only pip/setuptools is not 'installed'", () => {
    const d = project();
    put(d, ".venv/pyvenv.cfg");
    put(d, ".venv/lib/python3.12/site-packages/pip/__init__.py");
    put(d, ".venv/lib/python3.12/site-packages/setuptools/__init__.py");
    expect(detect(d).steps.find((s) => s.cmd.includes("pip install"))?.installed).toBeUndefined();
  });
  it("requirements.txt newer than the venv's packages: stale", () => {
    const d = project();
    put(d, ".venv/pyvenv.cfg");
    const flask = put(d, ".venv/lib/python3.12/site-packages/flask/__init__.py");
    age(join(flask, "..", ".."), 100);
    expect(detect(d).steps.find((s) => s.cmd.includes("pip install"))?.installed?.state).toBe("stale");
  });
  it("the activate step is never offered by --run", async () => {
    const p = detect(project());
    const r = buildReport(p, await checkRequirements(p.requirements, async () => "3.13.0"));
    expect(r.plan.some((i) => /activate/i.test(i.cmd))).toBe(false);
    expect(r.text).toContain("activate the venv in YOUR terminal");
  });
});
