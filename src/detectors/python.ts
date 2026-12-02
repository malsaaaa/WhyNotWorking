import type { Detector, Requirement, Step } from "../types.js";
import { findVenv, pythonInstalled } from "./installed.js";
import { has, read } from "./util.js";

/** PEP 440 / poetry specifier -> semver range. Drops "!=" clauses (semver can't express them). */
export function toSemverRange(spec: string): string {
  return spec
    .split(",")
    .map((c) => c.trim())
    .filter((c) => c && !c.startsWith("!="))
    .map((c) => {
      const m = c.match(/^~=\s*(\d+(?:\.\d+)*)$/); // compatible release
      if (!m) return c.replace(/^==\s*/, "");
      return m[1].split(".").length > 2 ? `~${m[1]}` : `^${m[1]}`;
    })
    .join(" ");
}

export const detectPython: Detector = (dir) => {
  const pyVersion = read(dir, ".python-version")?.split(/\r?\n/)[0].trim();
  const pyproject = read(dir, "pyproject.toml");
  const hasReqs = has(dir, "requirements.txt");
  const pipfile = read(dir, "Pipfile");
  const venv = findVenv(dir);
  if (!pyVersion && pyproject === undefined && !hasReqs && pipfile === undefined) return null;

  const files: string[] = [];
  const requirements: Requirement[] = [];
  const steps: Step[] = [];
  let python: Requirement | undefined;

  if (pyVersion && /^\d+(\.\d+){0,2}$/.test(pyVersion)) {
    files.push(".python-version");
    python = { tool: "python", range: pyVersion, source: ".python-version" };
  }
  const poetry = pyproject !== undefined && /^\[tool\.poetry\]/m.test(pyproject);
  if (pyproject !== undefined) {
    files.push("pyproject.toml");
    const spec =
      pyproject.match(/^\s*requires-python\s*=\s*["']([^"']+)["']/m)?.[1] ??
      (poetry ? pyproject.match(/^python\s*=\s*["']([^"']+)["']/m)?.[1] : undefined);
    if (spec && !python) python = { tool: "python", range: toSemverRange(spec), source: "pyproject.toml" };
  }
  if (pipfile !== undefined) {
    files.push("Pipfile");
    const v = pipfile.match(/^\s*python_(?:full_)?version\s*=\s*["']([^"']+)["']/m)?.[1];
    if (v && !python) python = { tool: "python", range: v, source: "Pipfile" };
  }
  if (hasReqs) files.push("requirements.txt");
  requirements.push(python ?? { tool: "python", source: hasReqs ? "requirements.txt" : pipfile !== undefined ? "Pipfile" : "pyproject.toml" });

  if (poetry || has(dir, "poetry.lock")) {
    requirements.push({ tool: "poetry", source: "pyproject.toml" });
    steps.push({ cmd: "poetry install", kind: "install", source: "pyproject.toml" });
  } else if (has(dir, "uv.lock")) {
    requirements.push({ tool: "uv", source: "uv.lock" });
    steps.push({
      cmd: "uv sync",
      kind: "install",
      source: "uv.lock",
      installed: pythonInstalled(dir, venv, ["uv.lock", "pyproject.toml"]),
    });
  } else if (pipfile !== undefined) {
    requirements.push({ tool: "pipenv", source: "Pipfile" });
    steps.push({ cmd: "pipenv install", kind: "install", source: "Pipfile" });
  } else if (hasReqs || pyproject !== undefined) {
    // Always through a project venv, and by calling the venv's python directly: activation does not
    // survive between separate commands, so a bare "pip install" would hit the global Python.
    const source = hasReqs ? "requirements.txt" : "pyproject.toml";
    const name = venv.name ?? ".venv";
    const win = process.platform === "win32";
    if (!venv.name) steps.push({ cmd: `${win ? "python" : "python3"} -m venv ${name}`, kind: "install", source });
    steps.push({
      cmd: `${win ? `${name}\\Scripts\\python` : `${name}/bin/python`} -m pip install ${hasReqs ? "-r requirements.txt" : "-e ."}`,
      kind: "install",
      source,
      installed: pythonInstalled(dir, venv, hasReqs ? ["requirements.txt"] : ["pyproject.toml"]),
    });
    steps.push({
      cmd: win ? `${name}\\Scripts\\Activate.ps1` : `source ${name}/bin/activate`,
      kind: "run",
      source,
      note: "activate the venv in YOUR terminal before running anything (wnw --run cannot do this for you)",
    });
  }

  return { ecosystem: "python", requirements, steps, files };
};
