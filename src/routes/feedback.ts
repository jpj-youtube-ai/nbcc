import { Router, type Request, type Response } from "express";
import { cleanResponse, isOpen } from "../feedback/survey";
import { insertFeedbackResponse } from "../db/feedback";
import { subscribeSelf } from "../newsletter/self-signup";

// The 2026 feedback survey at /feedback (docs/superpowers/specs/2026-12-10-feedback-survey-design.md).
//
//   GET  /api/feedback/status  { open } so the page can show the closed message after the closing date.
//   POST /api/feedback          one response. 201 { ok, anonymous } once saved.
//
// Anonymity: nothing about the request itself is saved. The address is used only for the in-memory
// rate limit below and is never written anywhere; an anonymous response loses its contact details and
// any invitation code in cleanResponse before it gets here. The newsletter sign up, if ticked, goes to
// the newsletter list on its own and is never linked to the response.
//
// Abuse posture, as the workshop and footer forms: a hidden "website" honeypot (filled: a cheerful 200
// and nothing saved) and a fixed window per address. No CAPTCHA, because it puts older people off.
export const feedbackRouter = Router();

const WINDOW_MS = 60 * 60 * 1000;
// Wide enough for a hall full of elves on one wifi connection.
const MAX_PER_WINDOW = 30;
const hits = new Map<string, { count: number; windowStart: number }>();
let posts = 0;

function overLimit(ip: string): boolean {
  const now = Date.now();
  if (++posts % 100 === 0) for (const [k, e] of hits) if (now - e.windowStart > WINDOW_MS) hits.delete(k);
  const entry = hits.get(ip);
  if (!entry || now - entry.windowStart > WINDOW_MS) {
    hits.set(ip, { count: 1, windowStart: now });
    return false;
  }
  entry.count += 1;
  return entry.count > MAX_PER_WINDOW;
}

/** For tests: forget every address's count. */
export function resetFeedbackRateLimit(): void {
  hits.clear();
}

const CLOSED = "Our 2026 feedback survey has now closed. Thank you to everyone who took part.";

feedbackRouter.get("/api/feedback/status", (_req: Request, res: Response) => {
  res.set("Cache-Control", "no-store");
  res.json({ open: isOpen() });
});

feedbackRouter.post("/api/feedback", async (req: Request, res: Response) => {
  if (overLimit(req.ip ?? "unknown")) {
    return res.status(429).json({ error: "Lots of answers are arriving at once. Please wait a few minutes and press Send again." });
  }
  if (typeof req.body?.website === "string" && req.body.website.length > 0) {
    return res.status(200).json({ ok: true });
  }
  if (!isOpen()) return res.status(410).json({ error: CLOSED, closed: true });

  const cleaned = cleanResponse(req.body);
  if (!cleaned.ok) return res.status(400).json({ error: cleaned.error, field: cleaned.field });
  const r = cleaned.value;

  try {
    await insertFeedbackResponse(r);
  } catch (err) {
    console.error("feedback save failed:", err instanceof Error ? err.message : err);
    return res.status(500).json({ error: "Sorry, your answers could not be sent just now. They are still here: please press Send again in a minute." });
  }

  if (r.newsletter) {
    try {
      await subscribeSelf({ name: r.newsletter.name, email: r.newsletter.email, phone: null }, "feedback");
    } catch (err) {
      console.error("feedback newsletter failed:", err instanceof Error ? err.message : err);
    }
  }

  return res.status(201).json({ ok: true, anonymous: r.anonymous });
});
