import type { Detector } from "../types.js";
import { first } from "./util.js";

export const detectReadme: Detector = (dir) => {
  const f = first(dir, ["README.md", "readme.md", "README.rst", "README.txt", "README"]);
  return f ? { readme: f, files: [f] } : null;
};
