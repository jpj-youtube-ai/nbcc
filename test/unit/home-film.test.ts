import { describe, it, expect } from "vitest";
import { readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { addFillStageToHome } from "../../src/red-bag/stage";

// The film at the top of the home page: NBCC's Christmas Eve 2026 thank you message, in the place made
// for Freddie's film (docs/superpowers/specs/2026-11-21-home-freddie-film-design.md). The markup, as
// index.html carries it.

const ROOT = resolve(__dirname, "../..");
const home = readFileSync(resolve(ROOT, "index.html"), "utf8");
const section = home.slice(home.indexOf("data-home-film"), home.indexOf("</section>", home.indexOf("data-home-film")));
const words = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&rsquo;/g, "’").replace(/\s+/g, " ");

describe("the film section", () => {
  it("is the first thing in the page, above the hero", () => {
    expect(home.indexOf("data-home-film")).toBeGreaterThan(-1);
    expect(home.indexOf("data-home-film")).toBeLessThan(home.indexOf('class="hero"'));
    expect(home.indexOf("data-home-film")).toBeGreaterThan(home.indexOf('<main'));
  });

  it("says it is a thank you, and nothing of Freddie's film is left in it", () => {
    const w = words(section);
    expect(w).toContain("Christmas Eve 2026");
    expect(w).toContain("A huge thank you");
    expect(w).toContain("To everyone who has supported us this year.");
    expect(w).toContain("Play our thank you message");
    expect(section).not.toMatch(/freddie|animated/i);
  });

  it("has a silent, inline film that loads little until asked, with its still and captions", () => {
    const video = section.match(/<video\b[^>]*>/)![0];
    expect(video).toMatch(/\bmuted\b/);
    expect(video).toMatch(/\bplaysinline\b/);
    expect(video).toContain('preload="metadata"');
    expect(video).toContain('poster="/assets/video/thank-you-2026-edit-poster.jpg"');
    expect(video).not.toMatch(/\bautoplay\b/); // the script decides, so reduced motion and Save-Data are respected
    expect(video).not.toMatch(/\bloop\b/);
    expect(section).toContain('<source src="/assets/video/thank-you-2026-edit.mp4" type="video/mp4" />');
    expect(section).toMatch(/<track kind="captions" srclang="en" label="English" src="\/assets\/video\/thank-you-2026-edit\.en\.vtt" default \/>/);
  });

  it("has Tap for sound, pause, play, captions, and the ending's Fill a bag and Watch again", () => {
    expect(section).toMatch(/data-hf-sound[^>]*>[\s\S]*?Tap for sound/);
    expect(section).toContain("data-hf-pause");
    expect(section).toContain("data-hf-play");
    expect(section).toContain("data-hf-captions");
    // In the file the ending offers Donate; the server makes it Fill a bag while Fill a Red Bag is on.
    expect(section).toMatch(/<a class="btn[^"]*" href="\/donate"[^>]*data-hf-fill[^>]*>Donate<\/a>/);
    expect(section).toMatch(/data-hf-again[^>]*>[\s\S]*?Watch again/);
    expect(section).toMatch(/data-hf-end[^>]*hidden/);
  });

  it("loads its own script without holding the page up, and its own styles", () => {
    expect(home).toContain('<script defer src="/assets/js/home-film.js"></script>');
    expect(home).toContain('<link rel="stylesheet" href="/assets/css/home-film.css" />');
  });

  it("shows this film's own still behind it while it loads", () => {
    const css = readFileSync(resolve(ROOT, "assets/css/home-film.css"), "utf8");
    expect(css).toContain("url(/assets/video/thank-you-2026-edit-poster.jpg)");
    expect(css).not.toContain("freddie-film");
  });

  it("keeps the play button along the bottom, so it never covers a face in the still", () => {
    const css = readFileSync(resolve(ROOT, "assets/css/home-film.css"), "utf8");
    const play = css.match(/^\.hf-play\{[^}]*\}/m)![0];
    expect(play).toContain("align-items:flex-end");
    expect(play).not.toContain("flex-direction:column");
  });

  it("keeps its small buttons together on the left, off the NBCC logo in the film's top right corner", () => {
    const css = readFileSync(resolve(ROOT, "assets/css/home-film.css"), "utf8");
    const bar = section.match(/<div class="hf-bar">[\s\S]*?<\/div>/)![0];
    expect(bar).not.toContain("hf-gap");
    expect(css).not.toContain(".hf-gap");
    expect(css.match(/^\.hf-bar\{[^}]*\}/m)![0]).not.toMatch(/justify-content:(flex-end|space-between|end)/);
  });

  it("keeps the house style: no dashes between words", () => {
    expect(words(section)).not.toMatch(/[–—]/);
  });
});

describe("the film files", () => {
  it("are all there, the film small enough for a phone", () => {
    expect(statSync(resolve(ROOT, "assets/video/thank-you-2026-edit.mp4")).size).toBeLessThan(20 * 1024 * 1024);
    expect(statSync(resolve(ROOT, "assets/video/thank-you-2026-edit-poster.jpg")).size).toBeLessThan(200 * 1024);
  });

  it("captions say it as NBCC says it", () => {
    const vtt = readFileSync(resolve(ROOT, "assets/video/thank-you-2026-edit.en.vtt"), "utf8");
    expect(vtt.startsWith("WEBVTT")).toBe(true);
    for (const w of ["Night Before\nChristmas Campaign", "over 90 drop-off points", "over 170 volunteers", "4,888 children", "Merry Christmas."]) expect(vtt.replace(/\r/g, "")).toContain(w);
    expect(vtt).not.toMatch(/\bum\b/i);
  });

  it("captions run in order, one at a time, done before the film's closing card at 90.7 seconds", () => {
    const vtt = readFileSync(resolve(ROOT, "assets/video/thank-you-2026-edit.en.vtt"), "utf8");
    const secs = (t: string) => t.split(":").reduce((a, b) => a * 60 + Number(b), 0);
    const cues = [...vtt.matchAll(/([\d:.]+) --> ([\d:.]+)/g)].map((m) => [secs(m[1]), secs(m[2])]);
    expect(cues.length).toBeGreaterThan(20);
    cues.forEach(([from, to], i) => {
      expect(to).toBeGreaterThan(from);
      if (i) expect(from).toBeGreaterThanOrEqual(cues[i - 1][1]);
    });
    expect(cues[cues.length - 1][1]).toBeLessThanOrEqual(90.7);
  });
});

describe("the ending's button, as the page goes out", () => {
  it("is Fill a bag, to /fill, while Fill a Red Bag is on (the stage is drawn)", () => {
    const out = addFillStageToHome(home, "<section class=\"fb\"></section>");
    expect(out).toContain('<a class="btn hf-fill" href="/fill" data-hf-fill>Fill a bag</a>');
    expect(out).not.toContain('data-hf-fill>Donate</a>');
  });

  it("stays Donate while Fill a Red Bag is off, so it never sends anyone to a page that is not there", () => {
    expect(addFillStageToHome(home, "")).toContain('<a class="btn hf-fill" href="/donate" data-hf-fill>Donate</a>');
  });
});
