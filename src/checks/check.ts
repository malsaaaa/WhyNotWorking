import semver from "semver";
import type { Requirement } from "../types.js";
import { probeTool, TOOLS } from "./probe.js";

export type Status = "ok" | "missing" | "wrong-version" | "unknown";

export interface CheckResult {
  requirement: Requirement;
  status: Status;
  found?: string;
}

// A pinned x.y.z in .nvmrc / packageManager means "this line", not "exactly this patch".
// python pins by minor (3.11.4 -> 3.11.x), everything else by major.
export function relax(r: Requirement): string | undefined {
  if (!r.range || !/^\d+\.\d+\.\d+$/.test(r.range)) return r.range;
  return `${r.tool === "python" ? "~" : "^"}${r.range}`;
}

export async function checkRequirements(
  reqs: Requirement[],
  probe: (tool: string) => Promise<string | undefined> = probeTool,
): Promise<CheckResult[]> {
  const cache = new Map<string, Promise<string | undefined>>();
  const installed = (tool: string) => {
    if (!cache.has(tool)) cache.set(tool, probe(tool));
    return cache.get(tool)!;
  };

  return Promise.all(
    reqs.map(async (requirement): Promise<CheckResult> => {
      if (!(requirement.tool in TOOLS)) return { requirement, status: "unknown" };
      const found = await installed(requirement.tool);
      if (!found) return { requirement, status: "missing" };
      const range = relax(requirement);
      if (!range) return { requirement, status: "ok", found };
      if (!semver.validRange(range)) return { requirement, status: "unknown", found };
      const ok = semver.satisfies(found, range, { includePrerelease: true });
      return { requirement, status: ok ? "ok" : "wrong-version", found };
    }),
  );
}
