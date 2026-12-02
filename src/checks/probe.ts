import { execFile } from "node:child_process";
import { promisify } from "node:util";

const run = promisify(execFile);

// The ONLY commands wnw ever runs: fixed, read-only version queries. No user input reaches them.
export const TOOLS: Record<string, string[][]> = {
  node: [["node", "-v"]],
  npm: [["npm", "-v"]],
  pnpm: [["pnpm", "-v"]],
  yarn: [["yarn", "-v"]],
  bun: [["bun", "-v"]],
  python: [["python", "--version"], ["python3", "--version"], ["py", "-3", "--version"]],
  poetry: [["poetry", "--version"]],
  pipenv: [["pipenv", "--version"]],
  uv: [["uv", "--version"]],
  java: [["java", "-version"]], // prints to stderr
  maven: [["mvn", "-v"]],
  gradle: [["gradle", "-v"]],
  go: [["go", "version"]],
  rust: [["rustc", "--version"]],
  php: [["php", "-v"]],
  composer: [["composer", "--version"]],
  mysql: [["mysql", "--version"]],
  docker: [["docker", "--version"]],
  make: [["make", "--version"]],
  git: [["git", "--version"]],
};

/** Pull "x.y.z" out of a tool's version banner; undefined if there is none. */
export function parseVersion(tool: string, text: string): string | undefined {
  if (tool === "java") {
    // 'java version "1.8.0_292"' means Java 8; 'openjdk version "17.0.2"' means 17
    const m = text.match(/version "(\d+)(?:\.(\d+))?(?:\.(\d+))?/);
    if (!m) return undefined;
    return m[1] === "1" ? `${m[2] ?? 0}.0.0` : `${m[1]}.${m[2] ?? 0}.${m[3] ?? 0}`;
  }
  const m = text.match(/(\d+)\.(\d+)(?:\.(\d+))?/);
  return m ? `${m[1]}.${m[2]}.${m[3] ?? 0}` : undefined;
}

/** Installed version of a tool, or undefined if it is missing / not runnable. */
export async function probeTool(tool: string): Promise<string | undefined> {
  for (const [cmd, ...args] of TOOLS[tool] ?? []) {
    try {
      // shell on Windows so npm/pnpm/yarn .cmd shims resolve; args are the constants above
      const { stdout, stderr } = await run(cmd, args, {
        shell: process.platform === "win32",
        timeout: 8000,
        windowsHide: true,
        env: { ...process.env, COREPACK_ENABLE_DOWNLOAD_PROMPT: "0" },
      });
      const v = parseVersion(tool, `${stdout}\n${stderr}`);
      if (v) return v; // e.g. the Windows Store "python" stub prints no version -> try next
    } catch {
      /* not installed or failed: try next candidate */
    }
  }
  return undefined;
}
