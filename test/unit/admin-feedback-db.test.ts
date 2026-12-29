import { describe, it, expect, vi, beforeEach } from "vitest";

// The admin's reads and writes of survey responses (src/db/feedback.ts). Every name here is invented.

const { query, clientQuery, release } = vi.hoisted(() => ({ query: vi.fn(), clientQuery: vi.fn(), release: vi.fn() }));
vi.mock("../../src/db/pool", () => ({
  pool: { query: (...a: unknown[]) => query(...a), connect: async () => ({ query: clientQuery, release }) },
}));

import { countFeedbackSignups, countToContact, listFeedbackResponses, setFollowUp, setQuotable } from "../../src/db/feedback";

const ROW = {
  id: 4, answered_on: "2026-12-20", roles: ["volunteer"], role_other: null, anonymous: false, name: "Robin Example",
  email: "robin@example.com", phone: null, organisation: null, talk_how: ["phone"], talk_when: ["weekend"],
  answers: { overall: 5 }, ideas: ["app"], may_quote: true, quotable: false, src: "hall", here_all_year_follow_up: false,
  follow_up_status: "to_contact", follow_up_notes: null,
};
const ACTOR = "admin:staff@example.com";
/** The statements a change ran, without the transaction's own. */
const ran = () => clientQuery.mock.calls.map(([sql, params]) => ({ sql: String(sql), params })).filter((c) => !/^(BEGIN|COMMIT|ROLLBACK)/.test(c.sql));
const ending = () => String(clientQuery.mock.calls[clientQuery.mock.calls.length - 1][0]);

beforeEach(() => {
  query.mockReset();
  release.mockReset();
  clientQuery.mockReset().mockImplementation(async (sql: string) => ({ rows: /UPDATE/.test(sql) ? [{ id: 4 }] : [], rowCount: /UPDATE/.test(sql) ? 1 : 0 }));
});

describe("listFeedbackResponses", () => {
  it("gives every response, newest first, the date as a plain day", async () => {
    query.mockResolvedValueOnce({ rows: [ROW] });
    expect(await listFeedbackResponses()).toEqual([
      {
        id: 4, answeredOn: "2026-12-20", roles: ["volunteer"], roleOther: null, anonymous: false, name: "Robin Example",
        email: "robin@example.com", phone: null, organisation: null, talkHow: ["phone"], talkWhen: ["weekend"],
        answers: { overall: 5 }, ideas: ["app"], mayQuote: true, quotable: false, src: "hall", hereAllYearFollowUp: false,
        followUpStatus: "to_contact", followUpNotes: null,
      },
    ]);
    const sql = String(query.mock.calls[0][0]);
    expect(sql).toContain("to_char(answered_on, 'YYYY-MM-DD')");
    expect(sql).toContain("ORDER BY feedback_responses.answered_on DESC, id DESC");
  });
});

describe("the counts", () => {
  it("counts the people still waiting to be contacted", async () => {
    query.mockResolvedValueOnce({ rows: [{ n: "3" }] });
    expect(await countToContact()).toBe(3);
    expect(String(query.mock.calls[0][0])).toContain("follow_up_status = 'to_contact'");
  });

  it("counts newsletter sign ups from the survey, and reads nothing about who they are", async () => {
    query.mockResolvedValueOnce({ rows: [{ n: "12" }] });
    expect(await countFeedbackSignups()).toBe(12);
    const sql = String(query.mock.calls[0][0]);
    expect(sql).toContain("consent_source = 'feedback'");
    expect(sql).not.toMatch(/email|name/);
  });
});

describe("setFollowUp", () => {
  it("ticks somebody off, never touching an anonymous response", async () => {
    expect(await setFollowUp(4, { status: "contacted" }, ACTOR)).toBe(true);
    const [update, audit] = ran();
    expect(update.sql).toContain("NOT anonymous");
    expect(update.params).toEqual([4, "contacted", false, null]);
    expect(audit.sql).toContain("INSERT INTO audit_log");
    expect(JSON.stringify(audit.params)).toContain("feedback.follow_up");
    expect(ending()).toBe("COMMIT");
  });

  it("saves notes, and the audit log says only that they changed", async () => {
    expect(await setFollowUp(4, { notes: "Rang Robin, likes Tuesdays" }, ACTOR)).toBe(true);
    const [update, audit] = ran();
    expect(update.params).toEqual([4, null, true, "Rang Robin, likes Tuesdays"]);
    expect(JSON.stringify(audit.params)).toContain("feedback.notes");
    expect(JSON.stringify(audit.params)).not.toContain("Robin");
  });

  it("says no, and keeps nothing, when there is nobody there to contact", async () => {
    clientQuery.mockImplementation(async () => ({ rows: [], rowCount: 0 }));
    expect(await setFollowUp(9, { status: "contacted" }, ACTOR)).toBe(false);
    expect(ran().some((c) => c.sql.includes("audit_log"))).toBe(false);
    expect(ending()).toBe("ROLLBACK");
    expect(release).toHaveBeenCalled();
  });

  it("lets a real fault through", async () => {
    clientQuery.mockImplementation(async (sql: string) => {
      if (/UPDATE/.test(sql)) throw new Error("db down");
      return { rows: [], rowCount: 0 };
    });
    await expect(setFollowUp(4, { status: "contacted" }, ACTOR)).rejects.toThrow("db down");
  });
});

describe("setQuotable", () => {
  it("keeps a quote only from somebody who said yes to being quoted", async () => {
    expect(await setQuotable(4, true, ACTOR)).toBe(true);
    const [update, audit] = ran();
    expect(update.sql).toContain("may_quote");
    expect(update.params).toEqual([4, true]);
    expect(JSON.stringify(audit.params)).toContain("feedback.quotable");
  });
});
