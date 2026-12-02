export interface Requirement {
  tool: string; // "node", "python", "java", "docker", "pnpm" ...
  range?: string; // semver range; absent = any version will do
  source: string; // file that said so, e.g. "package.json engines"
  optional?: boolean; // e.g. Docker/make next to a normal toolchain
  pin?: string; // the exact version a project pins in .nvmrc: range is then ">=pin" (newer usually works)
}

export interface Step {
  cmd: string;
  kind: "install" | "build" | "run" | "test";
  source: string;
  installed?: { state: "yes" | "stale"; note: string }; // an install step whose result already exists locally
  note?: string; // shown next to the command in the report
}

/** What one detector found. Ecosystem is absent for env/readme findings. */
export interface Finding {
  ecosystem?: string;
  requirements?: Requirement[];
  steps?: Step[];
  auxiliary?: boolean; // only side tooling (optional) when another ecosystem is the real project
  notes?: string[]; // things the user must know that wnw cannot check (a running database ...)
  files: string[]; // files read, relative to the project dir
  envExample?: string;
  readme?: string;
}

export type Detector = (dir: string) => Finding | null;

export interface Project {
  dir: string;
  ecosystems: string[];
  requirements: Requirement[];
  steps: Step[];
  envExample?: string;
  readme?: string;
  files: string[];
  warnings: string[];
  notes: string[];
}
