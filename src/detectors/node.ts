import type { Detector, Requirement, Step } from "../types.js";
import { nodeInstalled } from "./installed.js";
import { first, has, read } from "./util.js";

const LOCKFILES: [string, string][] = [
  ["pnpm-lock.yaml", "pnpm"],
  ["yarn.lock", "yarn"],
  ["bun.lockb", "bun"],
  ["bun.lock", "bun"],
  ["package-lock.json", "npm"],
];

export const detectNode: Detector = (dir) => {
  const raw = read(dir, "package.json");
  const versionFile = first(dir, [".nvmrc", ".node-version"]);
  if (raw === undefined && !versionFile) return null;

  const files: string[] = [];
  const requirements: Requirement[] = [];
  const steps: Step[] = [];

  if (versionFile) {
    files.push(versionFile);
    const v = read(dir, versionFile)!.trim().replace(/^v/, "");
    // "lts/*", "node" etc. are aliases: needs node, version unknown
    // a pinned version file is the team's preferred Node, not a ceiling: newer majors are allowed but get a note
    const pin = /^\d/.test(v) ? v : undefined;
    requirements.push({ tool: "node", range: pin && `>=${pin}`, pin, source: versionFile });
  }

  let tooling = false;
  if (raw !== undefined) {
    files.push("package.json");
    const pkg = JSON.parse(raw) as {
      dependencies?: Record<string, string>;
      engines?: Record<string, string>;
      packageManager?: string;
      scripts?: Record<string, string>;
    };
    if (pkg.engines?.node) requirements.push({ tool: "node", range: pkg.engines.node, source: "package.json engines" });
    if (!versionFile && !pkg.engines?.node) requirements.push({ tool: "node", source: "package.json" });

    // No runtime deps and nothing to build/start: Node is only test tooling (e.g. Django's JS tests).
    tooling = !pkg.dependencies && !["build", "dev", "start"].some((s) => pkg.scripts?.[s]);

    const lock = LOCKFILES.find(([f]) => has(dir, f));
    if (lock) files.push(lock[0]);
    const [declared, declaredVer] = (pkg.packageManager ?? "").split("@");
    const pm = declared || lock?.[1] || "npm";
    const pmSource = declared ? "package.json packageManager" : lock ? lock[0] : "package.json";
    const pmRange = declaredVer?.split("+")[0] || pkg.engines?.[pm];
    if (pm !== "npm" || pmRange) requirements.push({ tool: pm, range: pmRange, source: pmSource });

    steps.push({ cmd: `${pm} install`, kind: "install", source: pmSource, installed: nodeInstalled(dir, lock?.[0]) });
    const kinds = { build: "build", dev: "run", start: "run", test: "test" } as const;
    for (const [name, kind] of Object.entries(kinds)) {
      if (pkg.scripts?.[name]) steps.push({ cmd: `${pm} run ${name}`, kind, source: "package.json scripts" });
    }
  }

  return { ecosystem: "node", requirements, steps, files, auxiliary: tooling };
};
