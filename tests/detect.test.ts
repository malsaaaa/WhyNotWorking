import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { detect } from "../src/detect.js";
import { toSemverRange } from "../src/detectors/python.js";

const fx = (n: string) => detect(`tests/fixtures/${n}`);
const req = (p: ReturnType<typeof fx>, tool: string) => p.requirements.filter((r) => r.tool === tool);

describe("detect", () => {
  it("node + pnpm: engines, nvmrc, packageManager, scripts, env, readme", () => {
    const p = fx("node-pnpm");
    expect(p.ecosystems).toEqual(["node"]);
    expect(req(p, "node").map((r) => r.range)).toEqual([">=20.11.0", ">=18 <21"]); // .nvmrc is a preference (>=), engines is the limit
    expect(req(p, "pnpm")[0].range).toBe("9.1.0");
    expect(p.steps.map((s) => s.cmd)).toEqual(["pnpm install", "pnpm run build", "pnpm run dev"]);
    expect(p.envExample).toBe(".env.example");
    expect(p.readme).toBe("README.md");
  });

  it("poetry project", () => {
    const p = fx("python-poetry");
    expect(req(p, "python")[0].range).toBe("^3.10");
    expect(p.steps.map((s) => s.cmd)).toEqual(["poetry install"]);
  });

  it("maven: 1.8 means Java 8", () => {
    expect(req(fx("java-maven"), "java")[0].range).toBe(">=8");
  });

  it("docker/make are optional next to a real toolchain, required alone", () => {
    expect(req(fx("node-docker"), "docker")[0].optional).toBe(true);
    expect(req(fx("node-docker"), "node")[0].optional).toBeUndefined();
    expect(req(fx("docker-make-only"), "make")[0].optional).toBeUndefined();
    expect(fx("node-docker").steps.map((s) => s.cmd)).toContain("docker compose up --build");
  });

  it("go.mod and Cargo.toml (workspace rust-version, not the inherited one)", () => {
    expect(req(fx("go-mod"), "go")[0].range).toBe(">=1.22");
    const r = fx("rust-cargo");
    expect(req(r, "rust").map((x) => x.range)).toEqual([">=1.85", undefined]);
    expect(r.steps.map((s) => s.cmd)).toEqual(["cargo build"]);
  });

  it("examples/ and docs/ do not impose requirements, unless nothing else exists", () => {
    const p = fx("examples-noise");
    expect(req(p, "python").map((r) => r.range)).toEqual([">=3.11"]);
    expect(req(p, "node")).toEqual([]);
    expect(req(fx("docs-only"), "node")[0].range).toBe(">=20");
  });

  it("Node used only for tests next to Python is optional and its install becomes an optional test step", () => {
    const p = fx("python-js-tooling");
    expect(req(p, "node").every((r) => r.optional)).toBe(true);
    expect(p.steps.map((s) => [s.cmd, s.kind])).toEqual(expect.arrayContaining([["npm install", "test"]]));
  });

  it("empty dir detects nothing", () => {
    expect(detect(mkdtempSync(join(tmpdir(), "wnw-empty-"))).ecosystems).toEqual([]);
  });

  it("Pipfile: python version + pipenv", () => {
    const p = fx("pipenv");
    expect(req(p, "python")[0].range).toBe("3.9");
    expect(p.steps.map((s) => s.cmd)).toEqual(["pipenv install"]);
  });

  it("monorepo: nested engines count, root install covers the workspaces", () => {
    const p = fx("monorepo");
    expect(req(p, "node").map((r) => [r.range, r.source])).toContainEqual([">=24", "apps/web/package.json engines"]);
    expect(p.steps.map((s) => s.cmd)).toEqual(["npm install"]);
  });

  it("no root manifests: each sub-project gets its own cd'd steps", () => {
    const cmds = fx("polyglot").steps.map((s) => s.cmd);
    expect(cmds.some((c) => /^cd backend(;| &&) .*-m pip install -r requirements.txt$/.test(c))).toBe(true);
    expect(cmds.some((c) => /^cd backend(;| &&) (python3?) -m venv .venv$/.test(c))).toBe(true);
    expect(cmds.some((c) => /^cd frontend(;| &&) npm install$/.test(c))).toBe(true);
  });
});

describe("toSemverRange", () => {
  it.each([
    [">=3.9,<4", ">=3.9 <4"],
    ["~=3.9", "^3.9"],
    ["~=3.9.2", "~3.9.2"],
    ["==3.10.*", "3.10.*"],
    [">=3.8,!=3.9.0", ">=3.8"],
  ])("%s -> %s", (a, b) => expect(toSemverRange(a)).toBe(b));
});

describe("php", () => {
  it("plain XAMPP-style project: no manifest, php + optional mysql, import and serve steps", () => {
    const p = fx("php-xampp");
    expect(p.ecosystems).toEqual(["php"]);
    expect(req(p, "php")[0].range).toBeUndefined();
    expect(req(p, "mysql")[0].optional).toBe(true);
    expect(p.steps.map((s) => s.cmd)).toEqual(["mysql -u root -p DATABASE_NAME < myhmsdb.sql", "php -S localhost:8000"]);
  });

  it("composer.json: php range, composer, install step, artisan serve; ext-* ignored", () => {
    const p = fx("php-composer");
    expect(req(p, "php")[0].range).toBe("^8.2");
    expect(req(p, "composer")).toHaveLength(1);
    expect(p.steps.map((s) => s.cmd)).toEqual(["composer install", "php artisan key:generate", "php artisan migrate", "php artisan serve"]);
  });

  it("an empty composer.json ({}) needs no composer", () => {
    const d = mkdtempSync(join(tmpdir(), "wnw-php-"));
    writeFileSync(join(d, "composer.json"), "{}");
    const p = detect(d);
    expect(req(p, "php")).toHaveLength(1);
    expect(req(p, "composer")).toHaveLength(0);
  });
});

describe("php bundled libraries", () => {
  it("a nested composer.json under a PHP root (e.g. TCPDF) adds no requirements", () => {
    const d = mkdtempSync(join(tmpdir(), "wnw-lib-"));
    writeFileSync(join(d, "index.php"), "<?php");
    mkdirSync(join(d, "TCPDF"));
    writeFileSync(join(d, "TCPDF", "composer.json"), '{"require":{"php":">=5.3.0"}}');
    expect(req(detect(d), "php").map((r) => r.range)).toEqual([undefined]);
  });
});

describe("php notes", () => {
  it("a .sql dump means a MySQL server must be running; a README naming XAMPP says so", () => {
    const d = mkdtempSync(join(tmpdir(), "wnw-note-"));
    writeFileSync(join(d, "index.php"), "<?php");
    writeFileSync(join(d, "app.sql"), "");
    writeFileSync(join(d, "README.md"), "1. Install XAMPP");
    const n = detect(d).notes;
    expect(n).toHaveLength(2);
    expect(n[0]).toMatch(/MySQL server running/);
    expect(n[1]).toMatch(/XAMPP.*htdocs/);
    expect(detect("tests/fixtures/php-composer").notes).toHaveLength(1); // only the Laravel database note, no MySQL/XAMPP ones
  });
});
