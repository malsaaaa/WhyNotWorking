import { readdirSync } from "node:fs";
import type { Detector, Step } from "../types.js";
import { has } from "./util.js";

// config.example.json -> config.json. .env.example is the env detector's job (it also checks the keys).
const EXAMPLE = /^(?!\.env)(.+)\.(?:example|sample|dist)(\.[A-Za-z0-9]+)$/;

/** Example config files whose real counterpart does not exist yet: the user must create it by copying. */
export const detectConfigExample: Detector = (dir) => {
  const steps: Step[] = [];
  const files: string[] = [];
  for (const f of readdirSync(dir)) {
    const m = f.match(EXAMPLE);
    if (!m) continue;
    const target = `${m[1]}${m[2]}`;
    if (has(dir, target)) continue;
    files.push(f);
    steps.push({
      cmd: `${process.platform === "win32" ? "copy" : "cp"} ${f} ${target}`,
      kind: "install",
      source: f,
      note: `create your own ${target} from the example, then open it and fill in your settings`,
    });
  }
  return steps.length ? { steps, files } : null;
};
