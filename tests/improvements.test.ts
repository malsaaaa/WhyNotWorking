import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { checkRequirements } from "../src/checks/check.js";
import { detect } from "../src/detect.js";
import { fixFor } from "../src/report/fixes.js";
import { buildReport, targetFor } from "../src/report/report.js";

const fx = (n: string) => detect(`tests/fixtures/${n}`);
async function friendly(fixture: string, machine: Record<string, string>) {
  const p = fx(fixture);
  const checks = await checkRequirements(p.requirements, async (t) => machine[t]);
  return buildReport(p, checks, undefined, "win32", { color: false, width: 120, mode: "friendly" }).text;
}

describe("java modules", () => {
  it("a module inside a maven build with a wrapper does not make maven a requirement", () => {
    const p = fx("java-modules");
    expect(p.requirements.map((r) => r.tool)).not.toContain("maven");
    expect(p.steps).toHaveLength(1);
  });
  it("several plain java minimums collapse to the highest", async () => {
    const t = await friendly("gradle-modules", { java: "21.0.0" });
    expect(t).toContain("needs Java 17 or newer)");
    expect(t).not.toMatch(/and 17 or newer/);
    expect(t).not.toContain("Gradle is not installed");
  });
});

describe("components that are not the project", () => {
  it("lib/ukrust (a Rust library inside a make project) does not require Rust", () => {
    expect(fx("make-lib").ecosystems).toEqual(["make"]);
  });
});

describe("make shortcuts", () => {
  it("are never the recommended start, and say so, when make is not installed", async () => {
    const t = await friendly("go-make", { go: "1.22.0" });
    expect(t).toMatch(/make dev\s+# .*needs make, which is not installed/);
    expect(t).not.toMatch(/make dev.*use this one to begin/);
  });
});

describe("python", () => {
  it("the venv step says it creates a virtual environment", () => {
    const s = fx("python-requirements").steps.find((x) => /-m venv/.test(x.cmd));
    expect(s?.note).toMatch(/virtual environment/);
  });
  it("targets the newest allowed minor, not the end-of-life lowest", () => {
    expect(targetFor([">=3.10 <3.13"], "python")?.v).toBe("3.12");
    expect(targetFor([">=3.9 <4"], "python")).toMatchObject({ major: 3, minor: 9 });
    expect(targetFor([">=18 <21"], "node")?.v).toBe("18");
  });
  it("tells you how to use a new python that sits next to the old one", () => {
    const t = targetFor([">=3.10 <3.13"], "python");
    expect(fixFor("python", t, false, "win32").join("\n")).toContain('py -3.12');
    expect(fixFor("python", t, true, "win32")).toEqual(["winget install Python.Python.3.12"]);
  });
});

describe(".nvmrc is a preference, not a ceiling", () => {
  it("a newer Node is fine, with a note; an older one is still a problem", async () => {
    const t = await friendly("nvmrc-newer", { node: "22.14.0", npm: "10.0.0" });
    expect(t).toMatch(/OK\s+Node\.js 22\.14\.0 is installed/);
    expect(t).toMatch(/NOTE\s+The project is written for Node\.js 18\.20\.4 and you have a newer one/);
    expect(await friendly("nvmrc-newer", { node: "16.0.0", npm: "8.0.0" })).toMatch(/FIX\s+Node\.js 16\.0\.0 is installed, but/);
    expect(await friendly("nvmrc-newer", { node: "18.20.4", npm: "10.0.0" })).not.toMatch(/written for/);
  });
});

describe("laravel", () => {
  const cmds = fx("php-composer").steps.map((s) => s.cmd);
  it("composer install first, then key, database, serve", () => {
    expect(cmds).toEqual(["composer install", "php artisan key:generate", "php artisan migrate", "php artisan serve"]);
  });
  it("warns that a database must be running", () => {
    expect(fx("php-composer").notes.join(" ")).toMatch(/needs a database/);
  });
});

describe("python entry point and example config", () => {
  it("offers python main.py through the venv, and copies config.example.json", () => {
    const cmds = fx("py-entry").steps.map((s) => s.cmd);
    expect(cmds.some((c) => /python main\.py$/.test(c) && /venv|bin|Scripts/.test(c))).toBe(true);
    expect(cmds.some((c) => /^(copy|cp) config\.example\.json config\.json$/.test(c))).toBe(true);
  });
  it("does not offer the copy when the real file already exists", () => {
    const d = mkdtempSync(join(tmpdir(), "wnw-cfg-"));
    writeFileSync(join(d, "config.example.json"), "{}");
    writeFileSync(join(d, "config.json"), "{}");
    writeFileSync(join(d, "go.mod"), "module x\n\ngo 1.22\n");
    expect(detect(d).steps.map((s) => s.cmd).some((c) => /config\.json/.test(c))).toBe(false);
  });
  it("docker compose is labelled as an alternative to the python steps", async () => {
    expect(await friendly("py-entry", { python: "3.12.0" })).toMatch(/docker compose up --build\s+# start everything in Docker containers \(an alternative/);
  });
});

describe("notes about what wnw cannot check", () => {
  it("android: says the SDK is needed", () => {
    expect(fx("android-lib").notes.join(" ")).toMatch(/Android SDK/);
    expect(fx("java-modules").notes).toEqual([]);
  });
  it("rust on windows: build tools, only when rust must be installed", async () => {
    expect(await friendly("rust-cargo", {})).toMatch(/Visual Studio C\+\+ Build Tools/);
    expect(await friendly("rust-cargo", { rust: "1.90.0" })).not.toMatch(/Build Tools/);
  });
  it("docker: must be running; optional and missing docker stays quiet", async () => {
    expect(await friendly("node-docker", { node: "20.0.0", pnpm: "9.1.0", docker: "27.0.0" })).toMatch(/If you run the project with Docker: Docker has to be open and running/);
    expect(await friendly("node-docker", { node: "20.0.0", pnpm: "9.1.0" })).not.toMatch(/open and running/);
    expect(await friendly("docker-make-only", { docker: "27.0.0" })).toMatch(/\nKeep in mind[\s\S]*Docker has to be open and running/);
  });
});

describe("the verdict is only 'ready' when nothing is left to set up", () => {
  it("a machine that is fine but a project that is not installed yet", async () => {
    const t = await friendly("py-entry", { python: "3.12.0" });
    expect(t).toMatch(/Your machine has everything this project needs\. Now follow the steps below/);
    expect(t).not.toMatch(/You are ready to start/);
  });
  it("a project whose packages are all installed", async () => {
    const d = mkdtempSync(join(tmpdir(), "wnw-ready-"));
    writeFileSync(join(d, "main.go"), "package main\n");
    writeFileSync(join(d, "go.mod"), "module x\n\ngo 1.22\n");
    const p = detect(d);
    p.steps = p.steps.filter((s) => s.kind !== "install"); // as when everything is installed
    const text = buildReport(p, await checkRequirements(p.requirements, async () => "1.22.0"), undefined, "win32", { color: false, width: 100 }).text;
    expect(text).toMatch(/Nothing is missing\. You are ready to start the project/);
  });
});
