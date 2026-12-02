import type { Detector } from "../types.js";
import { read } from "./util.js";

export const detectRust: Detector = (dir) => {
  const toml = read(dir, "Cargo.toml");
  if (toml === undefined) return null;
  // "rust-version.workspace = true" (inherited) does not match; the workspace root's own value does
  const v = toml.match(/^\s*rust-version\s*=\s*"(\d+\.\d+(?:\.\d+)?)"/m)?.[1];
  return {
    ecosystem: "rust",
    requirements: [{ tool: "rust", range: v ? `>=${v}` : undefined, source: "Cargo.toml" }],
    steps: [{ cmd: "cargo build", kind: "build", source: "Cargo.toml" }],
    files: ["Cargo.toml"],
  };
};
