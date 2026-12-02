import { spawn } from "node:child_process";
import { createInterface } from "node:readline/promises";
import type { PlanItem } from "../report/report.js";

export const readline = () => createInterface({ input: process.stdin, output: process.stdout });

/**
 * Windows runs commands through cmd.exe (not PowerShell, whose npm.ps1 is often blocked by execution policy),
 * so the PowerShell-style "cd dir; cmd" prefix is rewritten to "cd /d dir && cmd".
 * shortcut: only the leading cd prefix is translated; upgrade if other PowerShell-only syntax is ever generated.
 */
export const winCmd = (cmd: string) => cmd.replace(/^cd ("[^"]*"|\S+);\s*/, "cd /d $1 && ");

/** Runs one command in the foreground with the terminal attached; resolves to its exit code. */
export const shellExec = (cmd: string): Promise<number> =>
  new Promise((resolve) => {
    const child = spawn(process.platform === "win32" ? winCmd(cmd) : cmd, { shell: true, stdio: "inherit" });
    child.on("error", () => resolve(1));
    child.on("close", (code) => resolve(code ?? 1));
  });

export interface RunIO {
  ask: (question: string) => Promise<string>;
  exec: (cmd: string) => Promise<number>;
  log: (line: string) => void;
}

/** Offer each command; run it only on an explicit "y". Stops at the first failure (later steps depend on it). */
export async function runPlan(plan: PlanItem[], io: RunIO) {
  const result = { ran: 0, skipped: 0, failed: undefined as string | undefined };
  if (!plan.length) io.log("Nothing to run.");
  for (const [i, item] of plan.entries()) {
    io.log(`[${i + 1}/${plan.length}] ${item.title}\n  > ${item.cmd}`);
    if (item.ai) io.log("  ! suggested by AI from the README (untrusted text): read it carefully.");
    const answer = (await io.ask("  Run it? [y/N/q] ")).trim().toLowerCase();
    if (answer === "q") break;
    if (answer !== "y" && answer !== "yes") {
      result.skipped++;
      continue;
    }
    const code = await io.exec(item.cmd);
    if (code !== 0) {
      result.failed = `${item.cmd} (exit ${code})`;
      io.log(`  Failed with exit code ${code}. Stopping: later steps depend on this one.`);
      break;
    }
    result.ran++;
  }
  return result;
}
