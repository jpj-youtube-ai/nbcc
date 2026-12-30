import { pool } from "./pool";
import { writeWithAudit, type AuditInput } from "./donations";
import type { CleanResponse } from "../feedback/survey";

// The 2026 feedback survey (docs/superpowers/specs/2026-12-10-feedback-survey-design.md). One row per
// response. The date it was sent is set by the database (UK date, never a time). An anonymous response
// is saved with every contact column empty, and the table's CHECK refuses anything else.

export async function insertFeedbackResponse(r: CleanResponse): Promise<number> {
  const anon = r.anonymous;
  const res = await pool.query<{ id: number }>(
    `INSERT INTO feedback_responses
       (roles, role_other, anonymous, name, email, phone, organisation, talk_how, talk_when,
        answers, ideas, may_quote, src, here_all_year_follow_up, follow_up_status)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
     RETURNING id`,
    [
      r.roles,
      r.roleOther,
      anon,
      anon ? null : r.name,
      anon ? null : r.email,
      anon ? null : r.phone,
      anon ? null : r.organisation,
      anon ? [] : r.talkHow,
      anon ? [] : r.talkWhen,
      JSON.stringify(r.answers),
      r.ideas,
      r.mayQuote,
      r.src,
      anon ? false : r.hereAllYearFollowUp,
      anon ? null : "to_contact",
    ],
  );
  return res.rows[0].id;
}

// ---- Admin > Content > Feedback (docs/superpowers/specs/2026-12-29-feedback-admin-design.md) ----

export interface FeedbackRow {
  id: number;
  /** The UK day it was sent, "2026-12-20". No time is kept. */
  answeredOn: string;
  roles: string[];
  roleOther: string | null;
  anonymous: boolean;
  name: string | null;
  email: string | null;
  phone: string | null;
  organisation: string | null;
  talkHow: string[];
  talkWhen: string[];
  answers: Record<string, string | number | string[]>;
  ideas: string[];
  mayQuote: boolean;
  quotable: boolean;
  src: string | null;
  hereAllYearFollowUp: boolean;
  followUpStatus: string | null;
  followUpNotes: string | null;
}

interface Row {
  id: number;
  answered_on: string;
  roles: string[];
  role_other: string | null;
  anonymous: boolean;
  name: string | null;
  email: string | null;
  phone: string | null;
  organisation: string | null;
  talk_how: string[];
  talk_when: string[];
  answers: Record<string, string | number | string[]>;
  ideas: string[];
  may_quote: boolean;
  quotable: boolean;
  src: string | null;
  here_all_year_follow_up: boolean;
  follow_up_status: string | null;
  follow_up_notes: string | null;
}

/** Every response, newest first. A few hundred at most, so the whole list goes to the screen. */
export async function listFeedbackResponses(): Promise<FeedbackRow[]> {
  const res = await pool.query<Row>(
    `SELECT id, to_char(answered_on, 'YYYY-MM-DD') AS answered_on, roles, role_other, anonymous, name, email, phone,
            organisation, talk_how, talk_when, answers, ideas, may_quote, quotable, src, here_all_year_follow_up,
            follow_up_status, follow_up_notes
       FROM feedback_responses
      ORDER BY feedback_responses.answered_on DESC, id DESC`,
  );
  return res.rows.map((r) => ({
    id: r.id,
    answeredOn: r.answered_on,
    roles: r.roles,
    roleOther: r.role_other,
    anonymous: r.anonymous,
    name: r.name,
    email: r.email,
    phone: r.phone,
    organisation: r.organisation,
    talkHow: r.talk_how,
    talkWhen: r.talk_when,
    answers: r.answers,
    ideas: r.ideas,
    mayQuote: r.may_quote,
    quotable: r.quotable,
    src: r.src,
    hereAllYearFollowUp: r.here_all_year_follow_up,
    followUpStatus: r.follow_up_status,
    followUpNotes: r.follow_up_notes,
  }));
}

/** How many people said we may get in touch and have not been ticked off: the number in the menu. */
export async function countToContact(): Promise<number> {
  const res = await pool.query<{ n: string }>("SELECT count(*) AS n FROM feedback_responses WHERE follow_up_status = 'to_contact'");
  return Number(res.rows[0].n);
}

/** Newsletter sign ups made on the survey. Only a count: they are kept apart from the answers. */
export async function countFeedbackSignups(): Promise<number> {
  const res = await pool.query<{ n: string }>("SELECT count(*) AS n FROM list_subscribers WHERE consent_source = 'feedback'");
  return Number(res.rows[0].n);
}

// Thrown inside the transaction when nothing matched, so it rolls back and no audit line is written.
class NothingChanged extends Error {}

async function change(sql: string, params: unknown[], audit: Omit<AuditInput, "entity" | "entityId">): Promise<boolean> {
  try {
    await writeWithAudit(
      async (client) => {
        const res = await client.query(sql, params);
        if (!res.rowCount) throw new NothingChanged();
      },
      () => ({ ...audit, entity: "feedback_response", entityId: Number(params[0]) }),
    );
    return true;
  } catch (err) {
    if (err instanceof NothingChanged) return false;
    throw err;
  }
}

export type FollowUp = { status: "to_contact" | "contacted" } | { notes: string | null };

/**
 * Ticks somebody off (or puts them back), or saves the notes about them. False when there is no such
 * response or it is anonymous: nothing may ever be written about who an anonymous person might be. The
 * audit log says that it changed and who changed it, never what the notes say.
 */
export function setFollowUp(id: number, f: FollowUp, actor: string): Promise<boolean> {
  const status = "status" in f ? f.status : null;
  const notes = "notes" in f ? f.notes : null;
  return change(
    `UPDATE feedback_responses
        SET follow_up_status = COALESCE($2, follow_up_status),
            follow_up_notes = CASE WHEN $3 THEN $4 ELSE follow_up_notes END
      WHERE id = $1 AND NOT anonymous
      RETURNING id`,
    [id, status, "notes" in f, notes],
    status ? { actor, action: "feedback.follow_up", data: { status } } : { actor, action: "feedback.notes", data: {} },
  );
}

/** Keeps a response's comments as ones worth quoting. False unless the person said yes to that. */
export function setQuotable(id: number, quotable: boolean, actor: string): Promise<boolean> {
  return change("UPDATE feedback_responses SET quotable = $2 WHERE id = $1 AND may_quote RETURNING id", [id, quotable], {
    actor,
    action: "feedback.quotable",
    data: { quotable },
  });
}
