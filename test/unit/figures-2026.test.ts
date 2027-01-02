import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// TASK-661: the site carries the 2026 figures. No public page, and not the thank you letter, may
// still show the 2025 total. The Ball page (left as it was), the cancelled Elf Detective School,
// the prototypes and the film are outside this.
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const FILES = [
  ...readdirSync(ROOT).filter((f) => f.endsWith(".html") && f !== "ball.html"),
  "src/sleigh/page.ts",
  "src/thank-you/letter.ts",
  "src/thank-you/letter-page.ts",
];

describe("the 2026 figures (TASK-661)", () => {
  it("no public page or the thank you letter still says 7,657", () => {
    const stale = FILES.filter((f) => /7,?657/.test(readFileSync(resolve(ROOT, f), "utf8")));
    expect(stale).toEqual([]);
  });
});
