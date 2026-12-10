// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// TASK-040 (REQ-031): a sitewide guard for the NBCC house style across the
// marketing pages' VISIBLE copy — the text content of <body> plus the
// alt / title / aria-label / placeholder attributes; NOT URLs, mailto:/tel:
// hrefs, data-* attributes, code / SVG path data, or HTML comments. Rules:
//   1. no dash characters in visible copy: hyphen-minus '-' between word
//      characters, en dash '–', em dash '—';
//   2. the string 'NB4CC' never appears anywhere (use 'NBCC');
//   3. wherever beneficiaries are described, the full phrasing
//      'children, young people and vulnerable adults' is used — no truncated
//      variants (e.g. 'children and young people').
// DB-free; mirrors the structural HTML scan of perf-budget / seo-metadata tests.

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const read = (rel: string) => readFileSync(resolve(ROOT, rel), "utf8");

// supporters.html and thank-you.html are guarded defensively — scanned only if/when
// they exist.
const PAGES = [
  "index.html",
  "about.html",
  "donate.html",
  "contact.html",
  "supporters.html",
  "thank-you.html",
  "gift-aid.html",
  "portal.html",
  "privacy.html",
  "404.html",
  "sitemap.html",
  "whats-on.html",
  "get-involved.html",
  // The short pages under /get-involved/.
  "get-involved-drop-off-points.html",
  "get-involved-referrals.html",
  "get-involved-volunteer.html",
  "get-involved-business.html",
  "get-involved-schools.html",
  "get-involved-groups.html",
  // TASK-494: the fundraising pages (a fundraiser's page is checked as drawn, in fundraising-render.test.ts).
  "fundraise.html",
  "fundraise-manage.html",
  // TASK-498: the fundraising help page.
  "fundraise-help.html",
  // TASK-504: the logo pack.
  "fundraise-logos.html",
  // Joining the mailing list.
  "newsletter.html",
  // Workshop drop-offs: the tablet page in the Elves' Workshop.
  "workshop.html",
  "feedback.html",
].filter((f) => existsSync(resolve(ROOT, f)));

const VISIBLE_ATTRS = ["alt", "title", "aria-label", "placeholder"];
const FULL_PHRASE = "children, young people and vulnerable adults";

// Hyphenated PROPER NAMES are legitimate and exempt from the no-hyphen house
// style (the rule targets phrases like "one-off" / "volunteer-run", not names).
// Stripped from the copy before the hyphen scan so the guard still catches the
// style violations it is meant to.
// "T-shirt" is the one ordinary word allowed its hyphen (Jaimie, 2026-10-03): it is how the word is
// spelt, and "T shirt" reads as a mistake. Only that whole word (or T-shirts), in either
// case: "sweat-shirt" and every other hyphen are still caught.
// "Drop-off points" is the name of a page (Jaimie, 2026-10-31: wording as the prototype), and it reads
// the same in the middle of a sentence ("a drop-off point near you").
const ALLOWED_HYPHENATED = ["Lisa-Marie", "Drop-off", "drop-off"];
const ALLOWED_WORD = /\bT-shirts?\b/gi;

// The rendered, human-visible copy of a page: <body> text (with script / style /
// svg stripped, so code and path data never count) plus the four human-facing
// attributes. URLs, mailto:/tel: hrefs and data-* attributes are excluded by
// reading only those attributes and the text nodes. Comments are not part of
// textContent. The result is whitespace-normalised.
function visibleCopy(html: string): string {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const body = doc.body;
  body.querySelectorAll("script, style, svg").forEach((el) => el.remove());
  const parts: string[] = [body.textContent ?? ""];
  for (const attr of VISIBLE_ATTRS) {
    for (const el of body.querySelectorAll(`[${attr}]`)) {
      parts.push(el.getAttribute(attr) ?? "");
    }
  }
  return parts.join("  ").replace(/\s+/g, " ").trim();
}

const occurrences = (s: string, sub: string): number => (sub ? s.split(sub).length - 1 : 0);

describe.each(PAGES)("copy rules (REQ-031): %s", (page) => {
  const raw = read(page);
  const copy = visibleCopy(raw);
  const lower = copy.toLowerCase();

  it("has no en dash or em dash in visible copy", () => {
    const matches = copy.match(/[–—]/g) ?? [];
    expect(matches, `en/em dash(es) in visible copy: ${matches.join(" ")}`).toEqual([]);
  });

  it("has no hyphen between word characters (e.g. one-off, year-round, volunteer-run)", () => {
    // Allow hyphenated proper names (e.g. "Lisa-Marie") but keep guarding phrases.
    let scan = copy;
    for (const name of ALLOWED_HYPHENATED) scan = scan.split(name).join(" "); scan = scan.replace(ALLOWED_WORD, " ");
    const matches = scan.match(/\w-\w/g) ?? [];
    expect(matches, `hyphenated word(s) in visible copy: ${[...new Set(matches)].join(", ")}`).toEqual(
      [],
    );
  });

  it("never contains 'NB4CC' (the campaign is 'NBCC')", () => {
    expect(raw.includes("NB4CC")).toBe(false);
  });

  it("uses the full beneficiary phrasing where beneficiaries are described", () => {
    const refsBeneficiaries = /young people|vulnerable adults/i.test(lower);
    if (!refsBeneficiaries) return;

    // The exact phrase must be present...
    expect(lower).toContain(FULL_PHRASE);
    // ...and every mention of the beneficiary groups must sit inside it, so no
    // truncated variant ("children and young people", "young people" alone) leaks.
    expect(occurrences(lower, "young people")).toBe(occurrences(lower, FULL_PHRASE));
    expect(occurrences(lower, "vulnerable adults")).toBe(occurrences(lower, FULL_PHRASE));
    expect(lower).not.toContain("children and young people");
  });
});

it("scans at least the four core marketing pages", () => {
  for (const f of ["index.html", "about.html", "donate.html", "contact.html"]) {
    expect(PAGES).toContain(f);
  }
});

// TASK-218: on donor-facing pages the monetary donation is called a "donation",
// never a "gift". "Gift Aid" (the HMRC scheme's proper name) is allowed and is
// stripped before the scan. Pages that legitimately describe PHYSICAL presents (the
// Red Bag gifts) — index, about, donate — are out of scope for this terminology rule.
const DONATION_TERM_PAGES = [
  "thank-you.html",
  "supporters.html",
  "portal.html",
  "privacy.html",
].filter((f) => existsSync(resolve(ROOT, f)));

describe.each(DONATION_TERM_PAGES)("donation terminology (TASK-218): %s", (page) => {
  it("calls the donation a 'donation', never a 'gift' (only the 'Gift Aid' scheme name allowed)", () => {
    const withoutGiftAid = visibleCopy(read(page)).toLowerCase().split("gift aid").join(" ");
    const strays = withoutGiftAid.match(/gift/g) ?? [];
    expect(strays, `"gift" (meaning the donation) in visible copy of ${page}`).toEqual([]);
  });
});

// The exception for "T-shirt" is narrow: only that word, and every other hyphen is still caught.
describe("the one hyphenated word allowed", () => {
  it("lets T-shirt through and nothing else", () => {
    let scan = "A one-off T-shirt for a year-round t-shirt wearer, and a sweat-shirt";
    for (const name of ALLOWED_HYPHENATED) scan = scan.split(name).join(" "); scan = scan.replace(ALLOWED_WORD, " ");
    expect(scan.match(/\w-\w/g)).toEqual(["e-o", "r-r", "t-s"]);
  });
});
