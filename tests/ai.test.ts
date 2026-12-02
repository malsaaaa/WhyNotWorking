import { mkdtempSync, readFileSync } from "node:fs";
import { homedir, tmpdir, userInfo } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { setupSection } from "../src/ai/readme.js";
import { redact } from "../src/ai/redact.js";
import { AiError, aiSetup, aiWhy, whyContext } from "../src/ai/tasks.js";
import { checkRequirements } from "../src/checks/check.js";
import { detect } from "../src/detect.js";
import { buildReport } from "../src/report/report.js";

const id = { username: "alice", home: "C:\Users\alice", host: "ALICE-PC" };
const tmp = () => mkdtempSync(join(tmpdir(), "wnw-test-"));

describe("redact", () => {
  it.each([
    ["C:\Users\alice\proj\app.js failed", "alice"],
    ["C:/Users/alice/proj failed", "alice"],
    ["ANTHROPIC_API_KEY=sk-ant-api03-abcdefghijklmnop", "abcdefghijklmnop"],
    ["Authorization: Bearer abcdef1234567890", "abcdef1234567890"],
    ["DB_PASSWORD=hunter2", "hunter2"],
    ['{"apiKey": "s3cr3tvalue"}', "s3cr3tvalue"],
    ["git clone https://bob:ghp_pass1234@github.com/x", "pass1234"],
    ["contact me at alice@example.com", "alice@example.com"],
    ["token ghp_abcdefghijklmnopqrstuvwxyz0123456789", "abcdefghijklmnop"],
    ["host ALICE-PC refused", "ALICE-PC"],
  ])("%s", (text, secret) => expect(redact(text, id)).not.toContain(secret));
  it("keeps ordinary error text", () => {
    expect(redact("Error: Cannot find module 'express' at line 12", id)).toBe("Error: Cannot find module 'express' at line 12");
  });
});

describe("setupSection", () => {
  it("keeps setup sections, drops the rest", () => {
    const s = setupSection(readFileSync("tests/fixtures/readme-only/README.md", "utf8"));
    expect(s).toContain("npm ci");
    expect(s).not.toMatch(/marketing|MIT/);
  });
});

describe("aiSetup", () => {
  const reply = '```json\n{"requirements":[{"tool":"node","range":">=20"},{"tool":"cobol"}],"steps":[{"cmd":"npm ci","kind":"install"},{"cmd":"npm run dev","kind":"run"}]}\n```';

  it("adds validated steps and known tools, flags them as AI-suggested, and caches", async () => {
    const cache = tmp();
    let calls = 0;
    const complete = async () => (calls++, reply);
    const p = detect("tests/fixtures/readme-only");
    expect(p.steps).toEqual([]);
    await aiSetup(p, complete, cache);
    expect(p.steps.map((s) => s.cmd)).toEqual(["npm ci", "npm run dev"]);
    expect(p.requirements.map((r) => r.tool)).toEqual(["node"]);
    const checks = await checkRequirements(p.requirements, async () => "22.0.0");
    expect(buildReport(p, checks).text).toContain("suggested by AI");
    await aiSetup(detect("tests/fixtures/readme-only"), complete, cache);
    expect(calls).toBe(1);
  });
  it("rejects replies that do not match the schema", async () => {
    const p = detect("tests/fixtures/readme-only");
    await expect(aiSetup(p, async () => '{"steps":[{"cmd":"rm -rf /","kind":"destroy"}]}', tmp())).rejects.toBeInstanceOf(AiError);
    await expect(aiSetup(p, async () => "sorry, I can't", tmp())).rejects.toBeInstanceOf(AiError);
    expect(p.steps).toEqual([]);
  });
});

describe("aiWhy", () => {
  it("sends redacted error + project facts, never values, and returns validated JSON", async () => {
    const p = detect("tests/fixtures/env-missing");
    const checks = await checkRequirements(p.requirements, async () => undefined);
    const ctx = whyContext(p, checks, { template: ".env.example", found: [".env"], missing: ["B"] });
    const me = userInfo().username;
    const err = `Error: ENOENT at ${join(homedir(), "proj", "x.js")} DB_PASSWORD=hunter2 user ${me}`;
    let sent = "";
    const r = await aiWhy(err, ctx, async (_s, u) => ((sent = u), '{"cause":"node is missing","explanation":"Install it.","fix":["nvm install 20"]}'), tmp());
    expect(r.fix).toEqual(["nvm install 20"]);
    expect(sent).toContain('"status":"missing"');
    expect(sent).toContain('"env_keys_missing":["B"]');
    expect(sent).not.toContain("hunter2");
    if (me.length >= 3) expect(sent.toLowerCase()).not.toContain(me.toLowerCase());
    expect(sent).not.toContain(homedir());
  });
});
