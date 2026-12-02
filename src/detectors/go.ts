import type { Detector } from "../types.js";
import { read } from "./util.js";

export const detectGo: Detector = (dir) => {
  const mod = read(dir, "go.mod");
  if (mod === undefined) return null;
  const v = mod.match(/^go\s+(\d+\.\d+(?:\.\d+)?)/m)?.[1];
  return {
    ecosystem: "go",
    requirements: [{ tool: "go", range: v ? `>=${v}` : undefined, source: "go.mod" }],
    steps: [
      { cmd: "go mod download", kind: "install", source: "go.mod" },
      { cmd: "go build ./...", kind: "build", source: "go.mod" },
    ],
    files: ["go.mod"],
  };
};
