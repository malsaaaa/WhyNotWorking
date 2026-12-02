import { describe, expect, it } from "vitest";
import { checkEnv } from "../src/checks/env.js";

describe("checkEnv", () => {
  it("lists template keys that no .env defines; ignores comments and duplicates", () => {
    const r = checkEnv("tests/fixtures/env-missing", ".env.example");
    expect(r.found).toEqual([".env"]);
    expect(r.missing).toEqual(["B", "C"]);
  });
  it("never leaks values", () => {
    expect(JSON.stringify(checkEnv("tests/fixtures/env-missing", ".env.example"))).not.toMatch(/hunter2|supersecret/);
  });
  it("no .env at all: every key is missing", () => {
    const r = checkEnv("tests/fixtures/node-pnpm", ".env.example");
    expect(r.found).toEqual([]);
    expect(r.missing).toEqual(["API_KEY", "DB_URL"]);
  });
});
