// @vitest-environment jsdom
import { describe, it, expect, beforeAll, vi } from "vitest";
import { createRequire } from "node:module";
import { resolve } from "node:path";

// TASK-660: Admin > Content > Feedback fed what the REAL server sends. GET /api/admin/feedback
// (src/routes/admin-feedback.ts) and listFeedbackResponses (src/db/feedback.ts) run for real, with the
// query answered by invented rows in the table's own shape (snake_case, the date from to_char), so a
// mismatch between the server and the screen fails here. The screen tests beside this answer by hand.

vi.mock("../../src/db/pool", async () => ({ pool: (await import("./helpers/real-server")).db.pool }));
vi.mock("../../src/config", async () => ({ config: (await import("./helpers/real-server")).CONFIG }));

import { db, callRoute, type Reply } from "./helpers/real-server";
import { getAdminFeedback } from "../../src/routes/admin-feedback";

const ROOT = resolve(__dirname, "../..");
const require_ = createRequire(import.meta.url);
const survey = require_(resolve(ROOT, "assets/js/feedback.js"));
const kit = require_(resolve(ROOT, "assets/js/admin/kit.js"));
const screen_ = require_(resolve(ROOT, "assets/js/admin/feedback.js"));

const row = (over: Record<string, unknown>) => ({
  id: 1, answered_on: "2026-12-20", roles: ["volunteer"], role_other: null, anonymous: true, name: null, email: null, phone: null,
  organisation: null, talk_how: [], talk_when: [], answers: {}, ideas: [], may_quote: false, quotable: false, src: null,
  here_all_year_follow_up: false, follow_up_status: null, follow_up_notes: null, ...over,
});
const ROWS = [
  row({
    id: 12, answered_on: "2026-12-22", roles: ["dropoff"], anonymous: false, name: "Casey Example", email: "casey@example.com",
    organisation: "Example Cafe", talk_how: ["email"], talk_when: ["weekend"], may_quote: true, src: "invite",
    follow_up_status: "to_contact", follow_up_notes: "Email after New Year", answers: { overall: 3, dp_kit: "mostly", dp_kit_more: "A bigger box" },
  }),
  row({ id: 11, answers: { overall: 5, vol_hall_flow: "better" } }),
];

let real: Reply;
beforeAll(async () => {
  db.answer([["FROM feedback_responses", ROWS], ["FROM list_subscribers", [{ n: "4" }]]], { permissions: { feedback: "edit" } });
  real = await callRoute(getAdminFeedback);
});

async function show() {
  document.body.innerHTML = '<section class="admin-view ak" id="view-feedback"><div id="feedbackAdmin"></div></section>';
  const s = screen_.initAdminFeedback(document, {
    fetch: async () => ({ ok: real.status < 400, status: real.status, json: async () => structuredClone(real.body) }),
    sessionStorage: { getItem: () => "tok" }, NbccSurvey: survey, AdminKit: kit,
  });
  await s.open();
  (document.querySelector('[data-akpart="answers"]') as HTMLElement).click();
}
const answerTo = (label: string) => {
  const dt = [...document.querySelectorAll("[data-fb-each] dt")].find((d) => d.textContent!.trim() === label);
  return dt ? dt.nextElementSibling!.textContent!.replace(/\s+/g, " ").trim() : null;
};

describe("Feedback with the real server's answer", () => {
  it("the real handler answered", () => {
    expect(real.status).toBe(200);
    expect((real.body as { responses: unknown[] }).responses).toHaveLength(2);
  });

  it("shows each response in full from what the server sent", async () => {
    await show();
    expect(document.querySelector("[data-fb-pos]")!.textContent).toBe("Response 1 of 2");
    expect(answerTo("Name")).toBe("Casey Example");
    expect(answerTo("Answered on")).toBe("Tue 22 Dec 2026");
    expect(answerTo("How they heard")).toBe("An invitation");
    expect(answerTo("Did you have what you needed (box, poster, information)?")).toBe("Mostly");
    expect(answerTo("What else would help?")).toBe("A bigger box");
    expect(answerTo("Our notes")).toBe("Email after New Year");
    expect(document.querySelector("[data-fb-tocontact]")).not.toBeNull();
    (document.querySelector("[data-fb-next]") as HTMLElement).click();
    expect(answerTo("Name")).toBe("Anonymous");
    expect(answerTo("How the work flowed (tags, the rail, packing, checking, wrapping)")).toBe("Could be better");
  });
});
