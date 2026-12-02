import type { Detector } from "../types.js";
import { first } from "./util.js";

// Only the file name is recorded here; values are never read (phase 3 reads key names only).
export const detectEnv: Detector = (dir) => {
  const f = first(dir, [".env.example", ".env.sample", ".env.template", "example.env"]);
  return f ? { envExample: f, files: [f] } : null;
};
