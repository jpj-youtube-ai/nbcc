import { Router, type Request, type Response } from "express";
import { authorizeSection, loadEffectivePermissions } from "./admin-authz";
import { can } from "../admin/permissions";
import { countFeedbackSignups, countToContact, listFeedbackResponses, setFollowUp, setQuotable, type FollowUp } from "../db/feedback";

// Admin > Content > Feedback (docs/superpowers/specs/2026-12-29-feedback-admin-design.md): the 2026
// survey's answers, for the people given the "feedback" section by name. No role carries it.
//
//   GET   /api/admin/feedback           every response, the newsletter count     feedback view
//   GET   /api/admin/feedback/waiting   { waiting } for the menu                 feedback view
//   PATCH /api/admin/feedback/:id       one of { status }, { notes }, { quotable }   feedback edit
//
// Each change is in audit_log with the change itself (src/db/feedback.ts), without saying who the
// person is or what the notes say.

const MAX_NOTES = 2000;

function idOf(raw: unknown): number | null {
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 && n <= 2147483647 ? n : null;
}

const why = (err: unknown) => (err instanceof Error ? err.message : err);

export async function getAdminFeedback(req: Request, res: Response): Promise<Response | void> {
  const claims = await authorizeSection(req, res, "feedback", "view");
  if (!claims) return;
  res.setHeader("Cache-Control", "no-store");
  try {
    const [responses, newsletterSignups, perms] = await Promise.all([
      listFeedbackResponses(),
      countFeedbackSignups(),
      loadEffectivePermissions(claims.sub),
    ]);
    return res.status(200).json({ responses, newsletterSignups, mayEdit: !!perms && can(perms, "feedback", "edit") });
  } catch (err) {
    console.error("admin feedback: listing failed:", why(err));
    return res.status(500).json({ error: "The survey answers could not load. Please try again." });
  }
}

export async function getAdminFeedbackWaiting(req: Request, res: Response): Promise<Response | void> {
  if (!(await authorizeSection(req, res, "feedback", "view"))) return;
  res.setHeader("Cache-Control", "no-store");
  try {
    return res.status(200).json({ waiting: await countToContact() });
  } catch (err) {
    console.error("admin feedback: count failed:", why(err));
    return res.status(500).json({ error: "The count could not load." });
  }
}

/** Exactly one change at a time, and nothing the screen does not offer. */
function changeOf(body: unknown): FollowUp | { quotable: boolean } | null {
  if (!body || typeof body !== "object") return null;
  const b = body as Record<string, unknown>;
  if (Object.keys(b).length !== 1) return null;
  if (b.status === "to_contact" || b.status === "contacted") return { status: b.status };
  if (typeof b.quotable === "boolean") return { quotable: b.quotable };
  if (typeof b.notes === "string" && b.notes.trim().length <= MAX_NOTES) return { notes: b.notes.trim() || null };
  return null;
}

export async function patchAdminFeedback(req: Request, res: Response): Promise<Response | void> {
  const claims = await authorizeSection(req, res, "feedback", "edit");
  if (!claims) return;
  res.setHeader("Cache-Control", "no-store");
  const change = changeOf(req.body);
  if (!change) return res.status(400).json({ error: "That could not be saved. Notes can be up to 2,000 characters." });
  const id = idOf(req.params.id);
  const actor = `admin:${claims.email}`;
  try {
    const done = id !== null && ("quotable" in change ? await setQuotable(id, change.quotable, actor) : await setFollowUp(id, change, actor));
    if (!done) return res.status(404).json({ error: "That answer is not there any more." });
    return res.status(200).json({ ok: true });
  } catch (err) {
    console.error("admin feedback: saving failed:", why(err));
    return res.status(500).json({ error: "That did not save. Please try again." });
  }
}

export const adminFeedbackRouter = Router();
adminFeedbackRouter.get("/api/admin/feedback", getAdminFeedback);
adminFeedbackRouter.get("/api/admin/feedback/waiting", getAdminFeedbackWaiting);
adminFeedbackRouter.patch("/api/admin/feedback/:id", patchAdminFeedback);
