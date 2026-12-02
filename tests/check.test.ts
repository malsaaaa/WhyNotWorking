import { describe, expect, it } from "vitest";
import { checkRequirements } from "../src/checks/check.js";
import { parseVersion, probeTool } from "../src/checks/probe.js";

const machine = (v: Record<string, string>) => async (t: string) => v[t];
const status = async (tool: string, range: string | undefined, installed: Record<string, string>) =>
  (await checkRequirements([{ tool, range, source: "t" }], machine(installed)))[0].status;

describe("checkRequirements", () => {
  it("ok / wrong / missing", async () => {
    expect(await status("node", ">=18 <21", { node: "20.1.0" })).toBe("ok");
    expect(await status("node", ">=18 <21", { node: "22.14.0" })).toBe("wrong-version");
    expect(await status("node", ">=18", {})).toBe("missing");
    expect(await status("docker", undefined, { docker: "24.0.0" })).toBe("ok");
  });
  it("pinned x.y.z accepts the same major (python: same minor)", async () => {
    expect(await status("node", "20.11.0", { node: "20.18.0" })).toBe("ok");
    expect(await status("node", "20.11.0", { node: "22.0.0" })).toBe("wrong-version");
    expect(await status("python", "3.11.4", { python: "3.11.9" })).toBe("ok");
    expect(await status("python", "3.11.4", { python: "3.12.0" })).toBe("wrong-version");
  });
  it("unknown tool or unparseable range", async () => {
    expect(await status("cobol", ">=1", { cobol: "1.0.0" })).toBe("unknown");
    expect(await status("node", "not a range", { node: "20.0.0" })).toBe("unknown");
  });
  it("probes each tool once", async () => {
    let n = 0;
    await checkRequirements(
      [{ tool: "node", range: ">=18", source: "a" }, { tool: "node", range: "<30", source: "b" }],
      async () => (n++, "20.0.0"),
    );
    expect(n).toBe(1);
  });
});

describe("parseVersion", () => {
  it.each([
    ["node", "v20.11.0", "20.11.0"],
    ["python", "Python 3.11.4", "3.11.4"],
    ["python", "Python was not found; run without arguments to install from the Microsoft Store", undefined],
    ["java", 'openjdk version "17.0.2" 2022-01-18', "17.0.2"],
    ["java", 'java version "1.8.0_292"', "8.0.0"],
    ["java", 'openjdk version "21" 2023-09-19', "21.0.0"],
    ["git", "git version 2.43.0.windows.1", "2.43.0"],
    ["docker", "Docker version 24.0.7, build afdd53b", "24.0.7"],
    ["poetry", "Poetry (version 1.8.2)", "1.8.2"],
    ["go", "go version go1.22.1 windows/amd64", "1.22.1"],
    ["rust", "rustc 1.85.0 (4d91de4e4 2025-02-17)", "1.85.0"],
  ])("%s %j", (tool, text, want) => expect(parseVersion(tool, text)).toBe(want));
});

describe("probeTool (real machine)", () => {
  it("finds node, and reports a missing tool as undefined", async () => {
    expect(await probeTool("node")).toMatch(/^\d+\.\d+\.\d+$/);
    expect(await probeTool("cobol")).toBeUndefined();
  });
});
