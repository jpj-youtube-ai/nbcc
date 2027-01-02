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

  // TASK-662: the campaign did not grow in 2026, so the letter makes no claim that it grows every
  // year. The email, the printable letter and the admin's preview of it say the same thing.
  it("the thank you letter makes no claim about growing every year, in all three places", () => {
    const letterFiles = ["src/thank-you/letter.ts", "src/thank-you/letter-page.ts", "admin.html"];
    for (const f of letterFiles) {
      const text = readFileSync(resolve(ROOT, f), "utf8");
      expect(text, f).not.toMatch(/need grows every year|every year more people are counting on us/);
      expect(text, f).toContain("every one reached someone who needed to know they had not been forgotten.");
    }
  });
});
