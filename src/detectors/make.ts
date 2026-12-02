import type { Detector, Step } from "../types.js";
import { first, read } from "./util.js";

const TARGETS = { install: "install", setup: "install", build: "build", test: "test", run: "run", dev: "run", start: "run" } as const;

export const detectMake: Detector = (dir) => {
  const file = first(dir, ["Makefile", "makefile", "GNUmakefile"]);
  if (!file) return null;
  const text = read(dir, file)!;
  const steps: Step[] = Object.entries(TARGETS)
    .filter(([t]) => new RegExp(`^${t}\\s*:`, "m").test(text))
    .map(([t, kind]) => ({ cmd: `make ${t}`, kind, source: file }));
  return { ecosystem: "make", requirements: [{ tool: "make", source: file }], steps, files: [file] };
};
