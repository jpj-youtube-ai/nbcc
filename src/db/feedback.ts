import { pool } from "./pool";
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
