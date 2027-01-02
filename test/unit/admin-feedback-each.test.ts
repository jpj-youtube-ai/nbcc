// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from "vitest";
import { createRequire } from "node:module";
import { resolve } from "node:path";

// TASK-660: Admin > Content > Feedback, "Each answer" (assets/js/admin/feedback.js): one response at a
// time, in full, like the Individual tab of Google Forms, with filters to go through only some.
// Design: docs/superpowers/specs/2027-01-01-feedback-each-answer-design.md. Every person is invented.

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
    id: 2, answeredOn: "2026-12-21", roles: ["referrer_school", "other"], roleOther: "Head teacher", anonymous: false, name: "Robin Example",
    email: "robin@example.com", phone: "07700 900123", organisation: "Example Primary", talkHow: ["phone", "meet"], talkWhen: ["weekday_evening"],
    src: "newsletter", hereAllYearFollowUp: true, followUpStatus: "to_contact", followUpNotes: "Rang once, no answer", mayQuote: true,
    answers: {
      overall: 5, worked_well: "The bags were lovely", ref_hay: "tell_me_more", three_words: ["Kind", "warm"], ref_timing_deadline: "didnt",
      ref_ease: 1, ref_ease_more: "The form timed out", visited: "no",
    },
    ideas: ["est_delivery"], ...over,
  });
const ANON = (over: R = {}) =>
  ROW({ id: 3, answeredOn: "2026-12-19", src: "hall", answers: { overall: 4, website: 0, vol_hall_welcome: "great" }, ...over });
const SAM = (over: R = {}) =>
  ROBIN({ id: 5, name: "Sam Sample", organisation: "Sample Nursery", roles: ["donor"], roleOther: null, src: "social", hereAllYearFollowUp: false, followUpStatus: "contacted", followUpNotes: null, answers: {}, ideas: [], ...over });

let listing: R;
const flush = async () => {
  for (let i = 0; i < 15; i += 1) await Promise.resolve();
};
const $ = (sel: string) => document.querySelector(sel) as HTMLElement;
const $$ = (sel: string) => [...document.querySelectorAll(sel)] as HTMLElement[];
const said = (sel: string) => ($(sel)?.textContent || "").replace(/\s+/g, " ").trim();
const EACH = "[data-fb-each]";
const one = () => said(EACH);

async function open(rows: R[], over: R = {}) {
  listing = { responses: rows, newsletterSignups: 2, mayEdit: true, ...over };
  const s = screen_.initAdminFeedback(document, {
    fetch: async () => ({ ok: true, status: 200, json: async () => structuredClone(listing) }),
    sessionStorage: { getItem: () => "tok" },
    NbccSurvey: survey,
    AdminKit: { ...kit, downloadCsv: () => true, copyText: async () => true },
  });
  await s.open();
  await flush();
  $('[data-akpart="answers"]').click();
  return s;
}
/** What is written against one question or fact: the dd after the dt with these words. */
function answerTo(label: string): string | null {
  const dt = $$(`${EACH} dt`).find((d) => d.textContent!.replace(/\s+/g, " ").trim() === label);
  return dt ? dt.nextElementSibling!.textContent!.replace(/\s+/g, " ").trim() : null;
}
const pos = () => said("[data-fb-pos]");
const choose = (sel: string, value: string) => {
  const f = $(sel) as HTMLSelectElement;
  f.value = value;
  f.dispatchEvent(new Event("change", { bubbles: true }));
};
const key = (k: string, on: Element = document.body) => on.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true }));

beforeEach(() => {
  document.body.innerHTML = '<section class="admin-view ak" id="view-feedback"><div id="feedbackAdmin"></div></section>';
});

describe("Each answer: one response in full", () => {
  it("is the fourth part, named Each answer", async () => {
    await open([ROBIN()]);
    expect($$("[data-akpart]").map((b) => b.firstChild!.textContent)).toEqual(["Summary", "To contact", "Quotes", "Each answer"]);
    expect($('[data-akpart-body="answers"]').hidden).toBe(false);
  });

  it("asks every question of every part they were shown, with No answer where they skipped one", async () => {
    await open([ROBIN()]);
    const asked = survey.SECTIONS.filter((s: R) => !s.role || (s.role as string[]).some((r) => ["referrer_school", "other"].includes(r)));
    for (const s of asked) {
      for (const q of (s as { qs: R[] }).qs.filter((x) => x.t !== "note" && x.t !== "signup")) {
        expect(one()).toContain(q.label as string);
        if (q.more) expect(answerTo((q.more as R).label as string)).not.toBeNull();
      }
    }
    expect(answerTo("What worked really well?")).toBe("The bags were lovely");
    expect(answerTo("If you could change one thing for next year, what would it be?")).toBe("No answer");
    expect($(`${EACH} .fbk-none`)).not.toBeNull();
  });

  it("shows each row of a rated question, with No answer for the rows left blank", async () => {
    await open([ROBIN()]);
    expect(answerTo("The referral deadline")).toBe("Didn't work for us");
    expect(answerTo("When referrals opened")).toBe("No answer");
  });

  it("words a score the way the Summary does, with its end label", async () => {
    await open([ROBIN(), ANON()]);
    expect(answerTo("Overall, how was your experience with NBCC this Christmas?")).toBe("5 out of 5 (Brilliant)");
    expect(answerTo("How easy was the new referral system to use?")).toBe("1 out of 5 (Not easy)");
    expect(answerTo("Was anything confusing, or did anything take longer than it should?")).toBe("The form timed out");
    $("[data-fb-next]").click();
    expect(answerTo("Overall, how was your experience with NBCC this Christmas?")).toBe("4 out of 5");
    expect(answerTo("How easy is our website to use for finding information, donating or signing up?")).toBe("Haven't used it");
  });

  it("says who they are: roles, their own words, the date, how they heard and how to reach them", async () => {
    await open([ROBIN()]);
    expect(answerTo("Name")).toBe("Robin Example");
    expect(answerTo("Organisation")).toBe("Example Primary");
    expect(answerTo("Who they are")).toBe("Referrer: school or nursery, Someone else (please tell us)");
    expect(answerTo("In their own words")).toBe("Head teacher");
    expect(answerTo("Answered on")).toBe("Mon 21 Dec 2026");
    expect(answerTo("How they heard")).toBe("The newsletter");
    expect(answerTo("Email")).toBe("robin@example.com");
    expect(answerTo("Phone")).toBe("07700 900123");
    expect(answerTo("How they like to talk")).toBe("Phone or Google Meet");
    expect(answerTo("When they like to talk")).toBe("Weekday evening");
    expect(answerTo("May we quote them?")).toBe("Yes");
  });

  it("shows a No, the quote question, the visit question and Not known for where they came from", async () => {
    await open([ROBIN({ mayQuote: false, src: null })]);
    expect(answerTo("May we quote them?")).toBe("No, or left blank");
    expect(answerTo(survey.SECTIONS.find((s: R) => s.id === "send").qs[0].label)).toBe("No, or left blank");
    expect(answerTo("Did you visit the Elves' Workshop at Annbank Village Hall this year?")).toBe("No");
    expect(answerTo("How they heard")).toBe("Not known");
    expect(answerTo("Asked about HERE ALL YEAR")).toBe("Yes");
  });

  it("says a part was not for them rather than listing its questions, unless they answered something in it", async () => {
    await open([ROBIN({ answers: { dp_response: "Busy all week" } })]);
    expect(one()).toContain("About your time as a volunteer");
    expect(one()).toContain("Not asked. This part was for other people.");
    expect(one()).not.toContain("What did you help with this year?");
    expect(answerTo("How did your customers or community respond?")).toBe("Busy all week");
  });

  it("shows their follow up, read only, with a way to the person in To contact", async () => {
    await open([ROBIN()]);
    expect(said(`${EACH} [data-fb-followup]`)).toContain("Waiting");
    expect(answerTo("Our notes")).toBe("Rang once, no answer");
    expect($(`${EACH} textarea`)).toBeNull();
    $("[data-fb-tocontact]").click();
    expect($('[data-akpart-body="contact"]').hidden).toBe(false);
    expect(document.activeElement!.textContent).toBe("Robin Example");
  });

  it("offers no way to To contact to somebody who may only look", async () => {
    await open([ROBIN()], { mayEdit: false });
    expect(said(`${EACH} [data-fb-followup]`)).toContain("Rang once, no answer");
    expect($("[data-fb-tocontact]")).toBeNull();
  });

  it("shows nothing of contact details or follow up for an anonymous response", async () => {
    await open([ANON({ email: "should-not-show@example.com" })]);
    expect(answerTo("Name")).toBe("Anonymous");
    for (const f of ["Email", "Phone", "Organisation", "How they like to talk", "When they like to talk", "Our notes"]) expect(answerTo(f)).toBeNull();
    expect($(`${EACH} [data-fb-followup]`)).toBeNull();
    expect(one()).not.toContain("should-not-show@example.com");
  });

  it("never shows the newsletter tick", async () => {
    await open([ROBIN({ newsletter: true, answers: { newsletter: "yes" } })]);
    expect(one().toLowerCase()).not.toContain("sign up");
    expect(one().toLowerCase()).not.toContain("signed up");
    expect(answerTo("newsletter")).toBeNull();
  });

  it("puts what people typed on the page as words, never as markup", async () => {
    const bad = "<img src=x onerror=alert(1)>";
    await open([ROBIN({ name: bad, organisation: bad, roleOther: bad, followUpNotes: bad, answers: { worked_well: bad, three_words: [bad] } })]);
    expect($("#feedbackAdmin img")).toBeNull();
    expect(answerTo("Name")).toBe(bad);
    expect(answerTo("What worked really well?")).toBe(bad);
    expect([...($("[data-fb-jump]") as HTMLSelectElement).options][0].textContent).toContain(bad);
  });
});

describe("Each answer: going from one to the next", () => {
  const three = () => open([ROBIN(), ANON(), SAM()]);

  it("starts on the first, and Previous and Next move one at a time", async () => {
    await three();
    expect(pos()).toBe("Response 1 of 3");
    expect(($("[data-fb-prev]") as HTMLButtonElement).disabled).toBe(true);
    $("[data-fb-next]").click();
    expect(pos()).toBe("Response 2 of 3");
    expect(answerTo("Name")).toBe("Anonymous");
    $("[data-fb-next]").click();
    expect(answerTo("Name")).toBe("Sam Sample");
    expect(($("[data-fb-next]") as HTMLButtonElement).disabled).toBe(true);
    $("[data-fb-prev]").click();
    expect(pos()).toBe("Response 2 of 3");
    expect($("[data-fb-live]").textContent).toBe("Response 2 of 3");
  });

  // Changed on purpose (coordinator, PR #785): a response is long, so pressing Previous or Next now
  // goes to the top of the next one, with focus on its heading, rather than staying on the button.
  it("goes to the top of the new response, with focus on its heading, when Next is pressed", async () => {
    await three();
    const scrolled: Element[] = [];
    const was = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function (this: Element, opts?: unknown) { scrolled.push(this); expect(opts).toEqual({ block: "start" }); };
    try {
      $("[data-fb-next]").focus();
      $("[data-fb-next]").click();
      expect(document.activeElement!.hasAttribute("data-fb-pos")).toBe(true);
      expect(document.activeElement!.textContent).toBe("Response 2 of 3");
      expect(scrolled.at(-1)!.hasAttribute("data-fb-pos")).toBe(true);
    } finally {
      Element.prototype.scrollIntoView = was;
    }
  });

  it("has Previous and Next at the foot of the response too, which move and go to the top", async () => {
    await three();
    const foot = () => $(`${EACH} [data-fb-foot]`);
    expect(said(`${EACH} [data-fb-foot]`)).toContain("Response 1 of 3");
    (foot().querySelector("[data-fb-next]") as HTMLElement).click();
    expect(pos()).toBe("Response 2 of 3");
    expect(document.activeElement).toBe($("[data-fb-pos]"));
    expect(said(`${EACH} [data-fb-foot]`)).toContain("Response 2 of 3");
    (foot().querySelector("[data-fb-prev]") as HTMLElement).click();
    expect(pos()).toBe("Response 1 of 3");
    expect(document.activeElement).toBe($("[data-fb-pos]"));
    expect((foot().querySelector("[data-fb-prev]") as HTMLButtonElement).disabled).toBe(true);
  });

  it("jumps to any response, each listed by name or Anonymous and the date", async () => {
    await three();
    const jump = $("[data-fb-jump]") as HTMLSelectElement;
    expect([...jump.options].map((o) => o.textContent)).toEqual(["Robin Example, Mon 21 Dec 2026", "Anonymous, Sat 19 Dec 2026", "Sam Sample, Mon 21 Dec 2026"]);
    choose("[data-fb-jump]", "5");
    expect(pos()).toBe("Response 3 of 3");
    expect(answerTo("Name")).toBe("Sam Sample");
    expect(document.activeElement!.hasAttribute("data-fb-jump")).toBe(true);
  });

  it("moves with the arrow keys, but not while typing in a field", async () => {
    await three();
    key("ArrowRight");
    expect(pos()).toBe("Response 2 of 3");
    key("ArrowLeft");
    expect(pos()).toBe("Response 1 of 3");
    key("ArrowRight", $("[data-fb-search]"));
    key("ArrowRight", $("[data-fb-jump]"));
    expect(pos()).toBe("Response 1 of 3");
  });

  it("leaves the arrow keys alone while another part is showing", async () => {
    await three();
    $('[data-akpart="summary"]').click();
    key("ArrowRight");
    $('[data-akpart="answers"]').click();
    expect(pos()).toBe("Response 1 of 3");
  });
});

describe("Each answer: filters", () => {
  const four = () => open([ROBIN(), ANON(), SAM(), ANON({ id: 7, roles: ["donor"], src: "website" })]);
  const count = () => said("[data-fb-matches]");
  const names = () => [...($("[data-fb-jump]") as HTMLSelectElement).options].map((o) => o.textContent!.split(",")[0]);

  it("counts what matches", async () => {
    await four();
    expect(count()).toBe("All 4 responses");
    choose("[data-fb-who]", "anonymous");
    expect(count()).toBe("2 of 4 match");
    expect(names()).toEqual(["Anonymous", "Anonymous"]);
  });

  it("narrows to one kind of person, with the role list the Summary uses", async () => {
    await four();
    const pick = $('[data-fb-role="answers"]') as HTMLSelectElement;
    expect([...pick.options].map((o) => o.textContent)).toEqual([
      "Everyone (4)", "Volunteer (Elf) (1)", "Referrer: school or nursery (1)", "Donor (gave items or money) (2)", "Someone else (please tell us) (1)",
    ]);
    choose('[data-fb-role="answers"]', "donor");
    expect(names()).toEqual(["Sam Sample", "Anonymous"]);
    expect(document.activeElement!.getAttribute("data-fb-role")).toBe("answers");
  });

  it("narrows to named people, to how they heard, and to those who want to be contacted", async () => {
    await four();
    choose("[data-fb-who]", "named");
    expect(names()).toEqual(["Robin Example", "Sam Sample"]);
    choose("[data-fb-who]", "");
    choose("[data-fb-src]", "website");
    expect(names()).toEqual(["Anonymous"]);
    choose("[data-fb-src]", "none");
    expect(count()).toBe("0 of 4 match");
    choose("[data-fb-src]", "");
    const wants = $("[data-fb-wants]") as HTMLInputElement;
    wants.checked = true;
    wants.dispatchEvent(new Event("change", { bubbles: true }));
    expect(names()).toEqual(["Robin Example", "Sam Sample"]);
  });

  it("searches names and organisations as you type, and keeps you in the box", async () => {
    await four();
    const box = $("[data-fb-search]") as HTMLInputElement;
    box.focus();
    box.value = "sample nur";
    box.dispatchEvent(new Event("input", { bubbles: true }));
    expect(names()).toEqual(["Sam Sample"]);
    expect(document.activeElement).toBe(box);
    box.value = "robin";
    box.dispatchEvent(new Event("input", { bubbles: true }));
    expect(names()).toEqual(["Robin Example"]);
  });

  it("keeps the response showing when it still matches, and moves to the first match when it does not", async () => {
    await four();
    choose("[data-fb-jump]", "5");
    choose("[data-fb-who]", "named");
    expect(answerTo("Name")).toBe("Sam Sample");
    expect(pos()).toBe("Response 2 of 2");
    choose("[data-fb-who]", "anonymous");
    expect(pos()).toBe("Response 1 of 2");
    expect(answerTo("Name")).toBe("Anonymous");
  });

  it("says plainly when nothing matches, and can clear the filters", async () => {
    await four();
    const box = $("[data-fb-search]") as HTMLInputElement;
    box.value = "nobody by this name";
    box.dispatchEvent(new Event("input", { bubbles: true }));
    expect(one()).toContain("No responses match these filters.");
    expect($("[data-fb-next]")).toBeNull();
    $("[data-fb-clear]").click();
    expect(count()).toBe("All 4 responses");
    expect(($("[data-fb-search]") as HTMLInputElement).value).toBe("");
  });

  it("forgets the filters on signing out", async () => {
    const s = await four();
    choose("[data-fb-who]", "anonymous");
    s.reset();
    await s.open();
    await flush();
    expect(said("[data-fb-matches]")).toBe("All 4 responses");
  });
});
