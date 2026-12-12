// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { PRIVATE_PAGES, RESERVED_PREFIXES } from "../../src/site/pages";

// The 2026 feedback survey page at /feedback (feedback.html) and its script (assets/js/feedback.js).
// See docs/superpowers/specs/2026-12-10-feedback-survey-design.md. Every name and address is invented.

const ROOT = resolve(__dirname, "../..");
const read = (p: string) => readFileSync(resolve(ROOT, p), "utf8").replace(/\r\n/g, "\n");
const HTML = read("feedback.html");
const require_ = createRequire(import.meta.url);
type Api = { update: () => unknown; body: () => Record<string, unknown> };
const survey = require_(resolve(ROOT, "assets/js/feedback.js")) as {
  initFeedback: (doc: Document, win: unknown) => Api | null;
  ideasFor: (roles: string[], visited: boolean) => [string, string, string[]][];
  SECTIONS: { id: string; title: string; intro?: string; qs: Record<string, unknown>[] }[];
  IDEAS: [string, string, string[]][];
};

const body = () => HTML.slice(HTML.indexOf("<body>") + 6, HTML.indexOf("</body>"));
const $ = <T extends HTMLElement = HTMLInputElement>(sel: string) => document.querySelector(sel) as T;
const flush = async () => {
  for (let i = 0; i < 10; i += 1) await Promise.resolve();
};

let fetchMock: ReturnType<typeof vi.fn>;
let storage: Map<string, string>;
let api: Api;
const fakeStorage = () => ({
  getItem: (k: string) => (storage.has(k) ? storage.get(k)! : null),
  setItem: (k: string, v: string) => void storage.set(k, v),
  removeItem: (k: string) => void storage.delete(k),
});
const reply = (status: number, data: unknown) =>
  fetchMock.mockResolvedValueOnce({ ok: status >= 200 && status < 300, status, json: () => Promise.resolve(data) });

function start(search = "", localStorage: unknown = fakeStorage()) {
  document.body.innerHTML = body();
  fetchMock = vi.fn();
  reply(200, { open: true });
  api = survey.initFeedback(document, { fetch: fetchMock, localStorage, location: { search }, innerHeight: 800, scrollTo: () => {} })!;
}

beforeEach(() => {
  storage = new Map();
  start();
});

const tick = (name: string, value: string, on = true) => {
  const el = $(`input[name="${name}"][value="${value}"]`);
  el.checked = on;
  el.dispatchEvent(new Event("change", { bubbles: true }));
};
const type = (id: string, value: string) => {
  const el = document.getElementById(id) as HTMLInputElement;
  el.value = value;
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
};
const shown = (sectionId: string) => !$(`[data-section="${sectionId}"]`).hidden;
const begin = (...roles: string[]) => {
  for (const r of roles) tick("roles", r);
  tick("over16", "yes");
};
const send = () => $<HTMLFormElement>("#fbForm").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
const ideaIds = () => [...document.querySelectorAll<HTMLInputElement>('input[name="ideas"]')].map((i) => i.value);

describe("the page", () => {
  it("is kept out of search engines, opens with the brief's intro and points stories to nbcc.scot/story", () => {
    expect(HTML).toContain('<meta name="robots" content="noindex" />');
    expect($("h1").textContent).toBe("Help us shape our tenth year");
    expect(HTML).toContain("It takes about 5 to 8 minutes, and you can answer as much or as little as you like.");
    expect(HTML).toContain('visit <a href="/story">nbcc.scot/story</a>');
  });

  it("is served at /feedback, in the image, and listed only among the admin's private pages", () => {
    expect(read("_redirects")).toContain("/feedback      /feedback.html    200");
    expect(read("_redirects")).toContain("/feedback.html    /feedback          301!");
    expect(read("Dockerfile")).toContain(" feedback.html ");
    expect(PRIVATE_PAGES.find((p) => p.path === "/feedback")?.reach).toBe("unlisted");
    expect(RESERVED_PREFIXES).toContain("/feedback");
  });

  it("has all ten roles from the brief, in order", () => {
    const roles = [...document.querySelectorAll<HTMLInputElement>('input[name="roles"]')].map((i) => i.value);
    expect(roles).toEqual(["volunteer", "referrer_school", "referrer_org", "dropoff", "donor", "business", "fundraiser", "event", "support", "other"]);
  });
});

describe("who sees what", () => {
  it("shows nothing past About you until a role is ticked and they say they are 16 or over", () => {
    for (const s of survey.SECTIONS) expect(shown(s.id)).toBe(false);
    expect($("#fbAnonQ").hidden).toBe(true);
    tick("roles", "donor");
    expect(shown("core")).toBe(false);
    tick("over16", "yes");
    expect(shown("core")).toBe(true);
    expect(shown("donor")).toBe(true);
    expect($("#fbAnonQ").hidden).toBe(false);
    expect($("#fbFinish").hidden).toBe(false);
  });

  it("shows the under 16 message, and nothing else, to someone who says No", () => {
    tick("roles", "volunteer");
    tick("over16", "no");
    expect($("#fbUnder16").hidden).toBe(false);
    expect($("#fbUnder16").textContent).toContain("This survey is for people aged 16 and over.");
    expect($("#fbAnonQ").hidden).toBe(true);
    expect($("#fbFinish").hidden).toBe(true);
    for (const s of survey.SECTIONS) expect(shown(s.id)).toBe(false);
  });

  it("gives a volunteer only their own section and never asks whether they visited the Elves' Workshop", () => {
    begin("volunteer");
    expect(shown("volunteer")).toBe(true);
    expect(shown("referrer")).toBe(false);
    expect($("#fbVisitedQ").hidden).toBe(true);
    expect($('[data-section="volunteer"] h2').textContent).toBe("About your time as a volunteer");
  });

  it("shows one section for each role ticked, and the referrer section once for both kinds of referrer", () => {
    begin("referrer_school", "referrer_org", "donor");
    expect(shown("referrer")).toBe(true);
    expect(shown("donor")).toBe(true);
    expect(shown("volunteer")).toBe(false);
    expect(document.querySelectorAll('[data-section="referrer"]')).toHaveLength(1);
  });

  it("asks whether they visited for anyone but a volunteer alone, and a yes opens the visit section", () => {
    begin("volunteer", "donor");
    expect($("#fbVisitedQ").hidden).toBe(false);
    expect(shown("visit")).toBe(false);
    tick("visited", "yes");
    expect(shown("visit")).toBe(true);
  });

  it("asks a volunteer what they would help with outside December only after a yes or maybe", () => {
    begin("volunteer");
    expect($('[data-q="vol_outside_what"]').hidden).toBe(true);
    tick("vol_outside", "maybe");
    expect($('[data-q="vol_outside_what"]').hidden).toBe(false);
    tick("vol_outside", "not_now");
    expect($('[data-q="vol_outside_what"]').hidden).toBe(true);
  });

  it("asks for an organisation only from referrers, drop off points and businesses", () => {
    begin("donor");
    tick("anonymous", "contact");
    expect($("#fbContact").hidden).toBe(false);
    expect($("#fbOrgField").hidden).toBe(true);
    tick("roles", "dropoff");
    expect($("#fbOrgField").hidden).toBe(false);
  });

  it("starts the support section with the brief's reassurance", () => {
    begin("support");
    expect($('[data-section="support"]').textContent).toContain("You don't need to tell us anything personal, and you can skip any question.");
  });
});

describe("ideas for 2027", () => {
  it("lists every idea for every role ticked, once each, in the brief's order", () => {
    begin("volunteer", "donor");
    expect(ideaIds()).toEqual([
      "app", "simpler_comms", "more_updates", "hall_rota", "shift_reminders", "welcome_person", "tag_printing",
      "progress_screen", "gatherings", "induction", "most_needed", "donor_slots",
    ]);
  });

  it("adds the hall ideas for anyone who visited the Elves' Workshop", () => {
    begin("event");
    expect(ideaIds()).toEqual(["app", "simpler_comms"]);
    tick("visited", "yes");
    expect(ideaIds()).toEqual(["app", "simpler_comms", "welcome_person", "donor_slots"]);
  });

  it("is not shown to someone whose only role is that they received support", () => {
    begin("support");
    expect($('[data-q="ideas"]').hidden).toBe(true);
    expect(api.body().ideas).toEqual([]);
  });

  it("lets people pick up to three, then holds the rest back", () => {
    begin("volunteer");
    tick("ideas", "app");
    tick("ideas", "hall_rota");
    expect($('input[name="ideas"][value="induction"]').disabled).toBe(false);
    tick("ideas", "gatherings");
    expect($('input[name="ideas"][value="induction"]').disabled).toBe(true);
    expect($('[data-q="ideas"] [data-full]').hidden).toBe(false);
    expect($('[data-q="ideas"] [data-full]').textContent).toContain("You've picked three.");
    expect($('input[name="ideas"][value="app"]').disabled).toBe(false);
    expect(api.body().ideas).toEqual(["app", "hall_rota", "gatherings"]);
  });

  it("has an id and words for all twenty ideas", () => {
    expect(survey.IDEAS.map((i) => i[0])).toHaveLength(20);
    expect(survey.ideasFor(["business"], false).map((i) => i[0])).toEqual(["app", "simpler_comms", "most_needed", "staff_volunteer_days"]);
  });
});

describe("anonymity", () => {
  it("sends no contact details at all from someone who chose to stay anonymous, even after typing them", () => {
    begin("donor");
    tick("anonymous", "contact");
    type("fbName", "Robin Example");
    type("fbEmail", "robin@example.com");
    tick("anonymous", "anonymous");
    const b = api.body();
    expect(b.anonymous).toBe("anonymous");
    expect(b).not.toHaveProperty("contact");
    expect(JSON.stringify(b)).not.toContain("robin@example.com");
    expect(JSON.stringify(b)).not.toContain("Robin");
  });

  it("sends name, email, phone, organisation and how and when to talk from someone happy to be contacted", () => {
    begin("referrer_org");
    tick("anonymous", "contact");
    type("fbName", "Robin Example");
    type("fbEmail", "robin@example.com");
    type("fbOrg", "Example Family Centre");
    tick("talk_how", "phone");
    tick("talk_when", "weekend");
    expect(api.body().contact).toEqual({
      name: "Robin Example", email: "robin@example.com", phone: "", organisation: "Example Family Centre", how: ["phone"], when: ["weekend"],
    });
  });

  it("never sends an answer from a section that was later hidden", () => {
    begin("volunteer", "donor");
    type("fb_vol_harder", "The rail kept tipping over");
    type("fb_don_again", "A thank you card");
    tick("roles", "volunteer", false);
    const answers = api.body().answers as Record<string, unknown>;
    expect(answers).not.toHaveProperty("vol_harder");
    expect(answers.don_again).toBe("A thank you card");
  });

  it("asks volunteers how far they felt part of something bigger, and sends each answer and the comment", () => {
    begin("volunteer");
    const q = survey.SECTIONS.find((s) => s.id === "volunteer")!.qs.find((x) => x.id === "vol_values") as { rows: string[][] };
    expect(q.rows.map((r) => r[0])).toEqual(["bigger", "welcome", "role", "giving", "kind", "together"]);
    expect(q.rows[2][1]).toBe("I knew what my role was and what I needed to do.");
    expect(document.body.textContent).toContain("Please describe what happened rather than naming anyone.");
    tick("vol_values_role", "4");
    tick("vol_values_kind", "unsure");
    type("fb_vol_values_next", "A buddy on the first shift");
    const answers = api.body().answers as Record<string, unknown>;
    expect(answers.vol_values_role).toBe("4");
    expect(answers.vol_values_kind).toBe("unsure");
    expect(answers.vol_values_next).toBe("A buddy on the first shift");
  });

  it("keeps where they came from only when it is one of the five known places", () => {
    start("?src=hall");
    expect(api.body().src).toBe("hall");
    start("?src=somewhere-odd");
    expect(api.body().src).toBeNull();
  });
});

describe("saving progress in the browser", () => {
  it("brings back ticked roles, answers and typed words after the page is closed and opened again", () => {
    begin("volunteer");
    tick("vol_ideas", "sort_of");
    type("fb_worked_well", "The packing tables");
    type("fb_three_words_2", "kind");
    start();
    expect($('input[name="roles"][value="volunteer"]').checked).toBe(true);
    expect(shown("volunteer")).toBe(true);
    expect($('input[name="vol_ideas"][value="sort_of"]').checked).toBe(true);
    expect(($("#fb_worked_well") as unknown as HTMLTextAreaElement).value).toBe("The packing tables");
    expect($("#fb_three_words_2").value).toBe("kind");
  });

  it("still works when the browser refuses storage", () => {
    const refusing = { getItem: () => { throw new Error("denied"); }, setItem: () => { throw new Error("denied"); }, removeItem: () => { throw new Error("denied"); } };
    start("", refusing);
    expect(() => begin("donor")).not.toThrow();
    expect(shown("donor")).toBe(true);
  });
});

describe("sending", () => {
  it("asks for the required answers beside the right boxes and sends nothing", async () => {
    begin("donor");
    send();
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(1); // only the status check
    expect($("#fbAnon-error").textContent).toBe("Please choose whether to stay anonymous.");
    tick("anonymous", "contact");
    type("fbEmail", "not an email");
    send();
    await flush();
    expect($("#fbName-error").textContent).toBe("Please tell us your name, so we know who to get in touch with.");
    expect($("#fbEmail-error").textContent).toBe("Please check the email address.");
  });

  it("shows the anonymous thank you and forgets the saved answers once sent", async () => {
    begin("donor");
    tick("anonymous", "anonymous");
    expect(storage.size).toBe(1);
    reply(201, { ok: true, anonymous: true });
    send();
    await flush();
    const [url, init] = fetchMock.mock.calls[1];
    expect(url).toBe("/api/feedback");
    expect(JSON.parse(init.body).roles).toEqual(["donor"]);
    expect($("#fbForm").hidden).toBe(true);
    expect($("#fbThanks").hidden).toBe(false);
    expect($("#fbThanksAnon").hidden).toBe(false);
    expect($("#fbThanksContact").hidden).toBe(true);
    expect($("#fbThanks").textContent).toContain("by Friday 4th June 2027");
    expect(storage.size).toBe(0);
  });

  it("shows the contactable thank you to someone happy to be contacted", async () => {
    begin("event");
    tick("anonymous", "contact");
    type("fbName", "Robin Example");
    type("fbPhone", "07700 900123");
    reply(201, { ok: true, anonymous: false });
    send();
    await flush();
    expect($("#fbThanksContact").hidden).toBe(false);
    expect($("#fbThanksAnon").hidden).toBe(true);
  });

  it("keeps every answer and says so when sending fails", async () => {
    begin("donor");
    tick("anonymous", "anonymous");
    reply(500, { error: "Sorry, your answers could not be sent just now. They are still here: please press Send again in a minute." });
    send();
    await flush();
    expect($("#fbForm").hidden).toBe(false);
    expect($("#fbStatus").className).toContain("is-error");
    expect(storage.size).toBe(1);
  });

  it("shows the closed message after the closing date", async () => {
    document.body.innerHTML = body();
    fetchMock = vi.fn();
    reply(200, { open: false });
    survey.initFeedback(document, { fetch: fetchMock, localStorage: fakeStorage(), location: { search: "" } });
    await flush();
    expect($("#fbForm").hidden).toBe(true);
    expect($("#fbClosed").hidden).toBe(false);
    expect($("#fbClosed").textContent).toContain("Our 2026 feedback survey has now closed");
  });
});

describe("the words", () => {
  const words: string[] = [];
  const walk = (v: unknown) => {
    if (typeof v === "string") words.push(v);
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === "object") Object.values(v).forEach(walk);
  };
  walk(survey.SECTIONS.map((s) => ({ title: s.title, intro: s.intro, qs: s.qs })));
  walk(survey.IDEAS.map((i) => i[1]));
  const visible = words.filter((w) => /\s/.test(w)).map((w) => w.replace(/<[^>]+>/g, ""));

  it("has no dashes between words and no long dashes", () => {
    for (const w of visible) {
      expect(w, w).not.toMatch(/[–—]/);
      expect(w, w).not.toMatch(/[A-Za-z]-[A-Za-z]/);
    }
  });

  it("always writes Red Bags Full of Joy in full, HERE ALL YEAR in capitals and the Elves' Workshop with its apostrophe", () => {
    const all = visible.join("\n") + body();
    expect(all).not.toMatch(/red bags?\b(?! full of joy)/i);
    // The shared footer says the charity is "here all year" in ordinary words; the survey's own words
    // always mean the support, so always in capitals.
    expect(visible.join("\n")).not.toMatch(/[Hh]ere [Aa]ll [Yy]ear/);
    expect(all).not.toMatch(/Elves Workshop|Elves’ Workshop/);
  });
});
