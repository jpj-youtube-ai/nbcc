// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

// Admin > Content > Feedback, the screen (assets/js/admin/feedback.js), run over the survey's own
// questions (assets/js/feedback.js). A fake fetch stands in for the server. Every person is invented.

const ROOT = resolve(__dirname, "../..");
const require_ = createRequire(import.meta.url);
const survey = require_(resolve(ROOT, "assets/js/feedback.js"));
const kit = require_(resolve(ROOT, "assets/js/admin/kit.js"));
const screen_ = require_(resolve(ROOT, "assets/js/admin/feedback.js"));

type R = Record<string, unknown>;
const ROW = (over: R = {}): R => ({
  id: 1, answeredOn: "2026-12-20", roles: ["volunteer"], roleOther: null, anonymous: true, name: null, email: null, phone: null,
  organisation: null, talkHow: [], talkWhen: [], answers: {}, ideas: [], mayQuote: false, quotable: false, src: null,
  hereAllYearFollowUp: false, followUpStatus: null, followUpNotes: null, ...over,
});
const ROBIN = (over: R = {}) =>
  ROW({
    id: 2, roles: ["referrer_school"], anonymous: false, name: "Robin Example", email: "robin@example.com", phone: "07700 900123",
    organisation: "Example Primary", talkHow: ["phone", "meet"], talkWhen: ["weekday_evening"], src: "newsletter",
    hereAllYearFollowUp: true, followUpStatus: "to_contact", mayQuote: true,
    answers: { overall: 4, worked_well: "The bags were lovely", ref_hay: "tell_me_more", three_words: ["Kind", "warm"] },
    ideas: ["est_delivery", "app"], ...over,
  });
const ANON = (over: R = {}) =>
  ROW({
    id: 3, mayQuote: false, src: "hall",
    answers: { overall: 5, worked_well: "Everyone was so kind", vol_hall_welcome: "great", website: 0, three_words: ["kind"] }, ideas: ["app"], ...over,
  });

let listing: R;
let calls: { url: string; method: string; body: unknown }[];
let answer: { ok: boolean; status: number; body: unknown };
let hold: Promise<void> | null; // makes the next replies wait, to act while one is on its way
let refreshCount: ReturnType<typeof vi.fn>;
let downloads: { name: string; rows: unknown[][] }[];
const flush = async () => {
  for (let i = 0; i < 15; i += 1) await Promise.resolve();
};
const $ = (sel: string) => document.querySelector(sel) as HTMLElement;
const $$ = (sel: string) => [...document.querySelectorAll(sel)] as HTMLElement[];
const words = (sel = "#feedbackAdmin") => ($(sel)?.textContent || "").replace(/\s+/g, " ").trim();
const part = (key: string) => `[data-akpart-body="${key}"]`;

async function open(rows: R[], over: R = {}) {
  listing = { responses: rows, newsletterSignups: 6, mayEdit: true, ...over };
  const s = screen_.initAdminFeedback(document, {
    fetch: async (url: string, init: { method?: string; body?: string } = {}) => {
      const method = init.method || "GET";
      calls.push({ url, method, body: init.body ? JSON.parse(init.body) : undefined });
      const reply = structuredClone(listing);
      const { ok, status, body } = answer;
      if (hold) await hold;
      if (method === "GET") return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(reply) });
      return Promise.resolve({ ok, status, json: () => Promise.resolve(body) });
    },
    sessionStorage: { getItem: () => "tok" },
    NbccSurvey: survey,
    AdminKit: { ...kit, downloadCsv: (name: string, rows_: unknown[][]) => { downloads.push({ name, rows: rows_ }); return true; }, copyText: async () => true },
    AdminFeedbackCount: { refresh: refreshCount },
  });
  await s.open();
  await flush();
  return s;
}
const show = (key: string) => $(`[data-akpart="${key}"]`).click();

beforeEach(() => {
  document.body.innerHTML = '<section class="admin-view ak" id="view-feedback"><div id="feedbackAdmin"></div></section>';
  calls = [];
  downloads = [];
  hold = null;
  answer = { ok: true, status: 200, body: { ok: true } };
  refreshCount = vi.fn();
});

describe("working out the summary", () => {
  const sum = (rows: R[]) => screen_.summarise(survey, rows);
  const q = (rows: R[], id: string) => sum(rows).sections.flatMap((s: { items: R[] }) => s.items).find((i: R) => i.id === id);

  it("averages a score over the people who gave one", () => {
    const got = q([ANON(), ROBIN(), ROW({ id: 9 })], "overall");
    expect(got.average).toBe(4.5);
    expect(got.n).toBe(2);
    expect(got.bars.map((b: R) => [b.label, b.count])).toEqual([["5 (Brilliant)", 1], ["4", 1], ["3", 0], ["2", 0], ["1 (Not great)", 0]]);
  });

  it("never counts \"Haven't used it\" as a score of nought", () => {
    const got = q([ANON(), ROW({ id: 9, answers: { website: 5 } })], "website");
    expect(got.average).toBe(5);
    expect(got.n).toBe(1);
    expect(got.na).toEqual({ label: "Haven't used it", count: 1 });
  });

  it("counts each answer to a rated question under its own row", () => {
    const got = q([ANON()], "vol_hall");
    expect(got.heads).toEqual(["Great", "OK", "Could be better", "Didn't apply"]);
    expect(got.rows).toEqual([{ label: "Feeling welcome when I arrived", counts: [1, 0, 0, 0] }]);
  });

  it("ranks the ideas by how many picked them, and leaves out the ones nobody did", () => {
    const got = q([ANON(), ROBIN()], "ideas");
    expect(got.bars.map((b: R) => [b.id, b.count])).toEqual([["app", 2], ["est_delivery", 1]]);
  });

  it("gathers the three words, however they were typed", () => {
    expect(q([ANON(), ROBIN()], "three_words").bars.map((b: R) => [b.label, b.count])).toEqual([["kind", 2], ["warm", 1]]);
  });

  it("leaves out questions and parts nobody answered", () => {
    const got = sum([ANON()]);
    expect(got.sections.map((s: R) => s.id)).toEqual(["core", "volunteer", "ideas", "touch"]);
    expect(q([ANON()], "loop")).toBeUndefined();
  });

  it("ignores answers to questions the survey never asked", () => {
    expect(sum([ROW({ answers: { made_up: "hello", overall: 9, again: "nonsense" } })]).sections).toEqual([]);
  });
});

describe("the screen", () => {
  it("opens on the summary, with the counts across the top", async () => {
    await open([ROBIN(), ANON()]);
    expect(calls[0]).toMatchObject({ url: "/api/admin/feedback", method: "GET" });
    expect($$(".ak-tile").map((t) => t.textContent!.replace(/\s+/g, " ").trim())).toEqual([
      "2Answers so far1 anonymous", "1Waiting to be contacted1 asked about HERE ALL YEAR", "1Happy to be quotedNever with their name", "6Newsletter sign upsKept apart from the answers",
    ]);
    expect($(part("summary")).hidden).toBe(false);
    expect($(part("contact")).hidden).toBe(true);
    expect(words(part("summary"))).toContain("4.5 out of 5");
    expect(words(part("summary"))).toContain("Everyone was so kind");
  });

  it("never puts a name beside a comment in the summary", async () => {
    await open([ROBIN(), ANON()]);
    expect(words(part("summary"))).toContain("The bags were lovely");
    for (const who of ["Robin", "Example Primary", "robin@example.com", "07700"]) expect(words(part("summary"))).not.toContain(who);
  });

  it("can be narrowed to one kind of person", async () => {
    await open([ROBIN(), ANON()]);
    const pick = $('[data-fb-role="summary"]') as HTMLSelectElement;
    expect([...pick.options].map((o) => o.textContent)).toEqual(["Everyone (2)", "Volunteer (Elf) (1)", "Referrer: school or nursery (1)"]);
    pick.value = "volunteer";
    pick.dispatchEvent(new Event("change", { bubbles: true }));
    expect(words(part("summary"))).toContain("5 out of 5");
    expect(words(part("summary"))).not.toContain("The bags were lovely");
  });

  it("puts what people typed on the page as words, never as markup", async () => {
    const bad = "<img src=x onerror=alert(1)>";
    await open([ROBIN({ name: bad, organisation: bad, followUpNotes: bad, roles: ["other"], roleOther: bad, answers: { worked_well: bad, three_words: [bad] } })]);
    for (const key of ["contact", "quotes", "answers"]) show(key);
    $("[data-fb-open]").click();
    expect($("#feedbackAdmin img")).toBeNull();
    expect(words()).toContain(bad);
  });

  it("says plainly when nobody has answered yet", async () => {
    await open([]);
    expect(words()).toContain("Nobody has answered the survey yet.");
  });

  it("says plainly when the answers cannot load", async () => {
    const s = screen_.initAdminFeedback(document, {
      fetch: () => Promise.resolve({ ok: false, status: 500, json: () => Promise.resolve({ error: "The survey answers could not load. Please try again." }) }),
      sessionStorage: { getItem: () => "tok" }, NbccSurvey: survey, AdminKit: kit,
    });
    await s.open();
    expect($(".is-error").textContent).toBe("The survey answers could not load. Please try again.");
  });
});

describe("To contact", () => {
  it("shows how to reach each person, and nobody who is anonymous", async () => {
    await open([ROBIN(), ANON()]);
    show("contact");
    const t = words(part("contact"));
    for (const w of ["Robin Example", "Example Primary", "Phone or Google Meet", "Weekday evening", "Asked about HERE ALL YEAR"]) expect(t).toContain(w);
    expect($$(`${part("contact")} .fbk-person`)).toHaveLength(1);
    expect($('a[href="mailto:robin@example.com"]')).not.toBeNull();
    expect($('a[href="tel:07700900123"]')).not.toBeNull();
  });

  it("ticks somebody off, moves them to the end, and brings the menu's number up to date", async () => {
    await open([ROBIN(), ROBIN({ id: 5, name: "Sam Example" })]);
    show("contact");
    $('[data-fb-status="2"]').click();
    await flush();
    expect(calls[calls.length - 1]).toEqual({ url: "/api/admin/feedback/2", method: "PATCH", body: { status: "contacted" } });
    expect($$(".fbk-person__name").map((h) => h.textContent)).toEqual(["Sam Example", "Robin Example"]);
    expect($('[data-fb-status="2"]').textContent).toBe("Put back on the list");
    expect($('[data-akpart="contact"]').textContent).toContain("1");
    expect(refreshCount).toHaveBeenCalled();
  });

  it("saves notes, and keeps what is half typed when somebody else is ticked off", async () => {
    await open([ROBIN(), ROBIN({ id: 5, name: "Sam Example" })]);
    show("contact");
    const box = () => $('[data-fb-notes="5"]') as HTMLTextAreaElement;
    box().value = "Ring after six";
    box().dispatchEvent(new Event("input", { bubbles: true }));
    $('[data-fb-status="2"]').click();
    await flush();
    expect(box().value).toBe("Ring after six");
    $('[data-fb-save="5"]').click();
    await flush();
    expect(calls[calls.length - 1].body).toEqual({ notes: "Ring after six" });
    expect(words(part("contact"))).toContain("Saved.");
  });

  it("leaves them on the list, and says so, when it does not save", async () => {
    await open([ROBIN()]);
    show("contact");
    answer = { ok: false, status: 500, body: { error: "That did not save. Please try again." } };
    $('[data-fb-status="2"]').click();
    await flush();
    expect($(`${part("contact")} .is-error`).textContent).toBe("That did not save. Please try again.");
    expect($('[data-fb-status="2"]').textContent).toBe("Tick off as contacted");
    expect(($('[data-fb-status="2"]') as HTMLButtonElement).disabled).toBe(false);
  });

  it("offers nothing to change to somebody who may only look", async () => {
    await open([ROBIN({ followUpNotes: "Rang Tuesday" })], { mayEdit: false });
    expect($("[data-fb-status], [data-fb-notes], [data-fb-save], [data-fb-keep]")).toBeNull();
    expect(words(part("contact"))).toContain("Rang Tuesday");
  });
});

describe("while a change is still saving", () => {
  let letGo: () => void;
  const wait = () => { hold = new Promise<void>((r) => { letGo = r; }); };
  const type = (id: number, text: string) => {
    const box = $(`[data-fb-notes="${id}"]`) as HTMLTextAreaElement;
    box.focus();
    box.value = text;
    box.setSelectionRange(text.length, text.length);
    box.dispatchEvent(new Event("input", { bubbles: true }));
  };
  const two = () => open([ROBIN(), ROBIN({ id: 5, name: "Sam Example" })]);

  it("leaves whoever is typing where they are", async () => {
    await two();
    show("contact");
    wait();
    $('[data-fb-status="2"]').click();
    type(5, "Ring af");
    letGo();
    await flush();
    const at = document.activeElement as HTMLTextAreaElement;
    expect(at.getAttribute("data-fb-notes")).toBe("5");
    expect([at.value, at.selectionStart]).toEqual(["Ring af", 7]);
  });

  it("moves to whoever is next once somebody is ticked off, not to the card that went to the end", async () => {
    await two();
    show("contact");
    $('[data-fb-status="2"]').focus();
    $('[data-fb-status="2"]').click();
    await flush();
    expect(document.activeElement!.textContent).toBe("Sam Example");
    expect($("[data-fb-live]").textContent).toBe("Robin Example is ticked off as contacted.");
  });

  it("keeps a button out of use until its own reply comes, whatever else finishes first", async () => {
    await two();
    show("contact");
    wait();
    $('[data-fb-status="2"]').click();
    const first = letGo;
    hold = null;
    $('[data-fb-status="5"]').click();
    await flush();
    expect(($('[data-fb-status="2"]') as HTMLButtonElement).disabled).toBe(true);
    first();
    await flush();
    expect(($('[data-fb-status="2"]') as HTMLButtonElement).disabled).toBe(false);
  });

  it("takes Saved away as soon as there is something new to save", async () => {
    await two();
    show("contact");
    type(5, "Ring after six");
    $('[data-fb-save="5"]').click();
    await flush();
    expect(words(part("contact"))).toContain("Saved.");
    type(5, "Ring after seven");
    expect(words(part("contact"))).not.toContain("Saved.");
  });

  it("reads the answers again when Feedback was reopened meanwhile, so nothing old is left showing", async () => {
    const s = await two();
    show("contact");
    wait();
    $('[data-fb-status="2"]').click();
    const saved = letGo;
    hold = null;
    await s.open();
    listing = { ...listing, responses: [ROBIN({ followUpStatus: "contacted" }), ROBIN({ id: 5, name: "Sam Example" })] };
    saved();
    await flush();
    expect($('[data-fb-status="2"]').textContent).toBe("Put back on the list");
  });
});

describe("signing out", () => {
  it("clears everything off the page, and what was half typed", async () => {
    const s = await open([ROBIN()]);
    const box = $('[data-fb-notes="2"]') as HTMLTextAreaElement;
    box.value = "Half typed";
    box.dispatchEvent(new Event("input", { bubbles: true }));
    s.reset();
    expect(words()).toBe("");
    await s.open();
    expect(($('[data-fb-notes="2"]') as HTMLTextAreaElement).value).toBe("");
  });

  it("draws nothing from a reply that arrives afterwards", async () => {
    const s = await open([ROBIN()]);
    let letGo = () => undefined as void;
    hold = new Promise<void>((r) => { letGo = r; });
    const opening = s.open();
    s.reset();
    letGo();
    await opening;
    await flush();
    expect(words()).toBe("");
  });
});

describe("Quotes", () => {
  it("holds only comments from people who said yes, and never who they are", async () => {
    await open([ROBIN({ roles: ["referrer_school", "other"], roleOther: "Head of Example Primary" }), ANON()]);
    show("quotes");
    const t = words(part("quotes"));
    expect(t).toContain("The bags were lovely");
    expect(t).toContain("Referrer: school or nursery");
    expect(t).not.toContain("Everyone was so kind");
    for (const who of ["Robin", "Example Primary", "robin@example.com"]) expect(t).not.toContain(who);
  });

  it("keeps a good one, and can show only those kept", async () => {
    await open([ROBIN(), ROBIN({ id: 5, answers: { worked_well: "So well organised" } })]);
    show("quotes");
    $('[data-fb-keep="5"]').click();
    await flush();
    expect(calls[calls.length - 1]).toEqual({ url: "/api/admin/feedback/5", method: "PATCH", body: { quotable: true } });
    expect($('[data-fb-keep="5"]').getAttribute("aria-pressed")).toBe("true");
    $('[data-fb-kept="kept"]').click();
    expect(words(part("quotes"))).toContain("So well organised");
    expect(words(part("quotes"))).not.toContain("The bags were lovely");
  });
});

describe("All answers", () => {
  it("opens one response in full, in the survey's own words", async () => {
    await open([ROBIN(), ANON()]);
    show("answers");
    expect($$("[data-fb-open]").map((b) => b.querySelector(".ak-item__name")!.textContent)).toEqual(["Robin Example", "Anonymous"]);
    $("[data-fb-open]").click();
    const t = words(part("answers"));
    expect(t).toContain("No, tell me more");
    expect(t).toContain("4 out of 5");
    expect(t).toContain("An estimated delivery date when referrals close");
    expect($("[data-fb-open]").getAttribute("aria-expanded")).toBe("true");
  });

  it("shows 25 at a time", async () => {
    await open(Array.from({ length: 30 }, (_, i) => ANON({ id: i + 1 })));
    show("answers");
    expect($$("[data-fb-open]")).toHaveLength(25);
    $("[data-fb-more]").click();
    expect($$("[data-fb-open]")).toHaveLength(30);
  });
});

describe("the spreadsheet", () => {
  it("has one row a response and a column for every question asked", async () => {
    await open([ROBIN(), ANON()]);
    $("[data-fb-download]").click();
    expect(downloads[0].name).toMatch(/^nbcc-feedback-\d{4}-\d{2}-\d{2}\.csv$/);
    const [heads, robin, anon] = downloads[0].rows as string[][];
    const col = (row: unknown[], head: string) => row[heads.indexOf(head)];
    expect(heads.length).toBe(robin.length);
    expect(new Set(heads).size).toBe(heads.length);
    expect(col(robin, "Name")).toBe("Robin Example");
    expect(col(robin, "Overall, how was your experience with NBCC this Christmas?")).toBe(4);
    expect(col(anon, "Anonymous")).toBe("Yes");
    expect(col(anon, "Name")).toBe("");
    expect(col(anon, "How was your time at the Elves' Workshop? Feeling welcome when I arrived")).toBe("Great");
    expect(col(anon, "How easy is our website to use for finding information, donating or signing up?")).toBe("Haven't used it");
  });
});

describe("the wording it borrows", () => {
  it("asks about visiting exactly as the survey page does", () => {
    const page = new DOMParser().parseFromString(readFileSync(resolve(ROOT, "feedback.html"), "utf8"), "text/html");
    const words_ = (e: Element | null) => (e?.textContent || "").replace(/\s+/g, " ").trim();
    expect(words_(page.querySelector("#fbVisitedQ legend"))).toBe(screen_.WORDS.visited);
    for (const [name, map] of [["talk_how", screen_.TALK_HOW], ["talk_when", screen_.TALK_WHEN]] as const) {
      const asked = Object.fromEntries([...page.querySelectorAll(`input[name="${name}"]`)].map((i) => [i.getAttribute("value"), words_(i.parentElement)]));
      expect(map).toEqual(asked);
    }
  });

  it("has a name for every place the survey can say people came from", async () => {
    const { SOURCES } = await import("../../src/feedback/survey");
    expect(Object.keys(screen_.SOURCES).sort()).toEqual([...SOURCES].sort());
  });
});
