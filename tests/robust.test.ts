import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { detect } from "../src/detect.js";

it("handles a BOM, and one broken nested manifest does not hide the others", () => {
  const d = mkdtempSync(join(tmpdir(), "wnw-bom-"));
  writeFileSync(join(d, "package.json"), '\uFEFF{"name":"root","engines":{"node":">=18"}}');
  for (const [dir, body] of [["a", "{ not json"], ["b", '{"name":"b","engines":{"node":">=22"}}']]) {
    mkdirSync(join(d, "apps", dir), { recursive: true });
    writeFileSync(join(d, "apps", dir, "package.json"), body);
  }
  const p = detect(d);
  expect(p.requirements.map((r) => r.range)).toEqual([">=18", ">=22"]);
  expect(p.warnings).toHaveLength(1);
  expect(p.warnings[0]).toContain("apps/a");
});
