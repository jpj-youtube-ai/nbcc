// The 2026 feedback survey (docs/superpowers/specs/2026-12-10-feedback-survey-design.md): the rules
// the server holds a response to before saving it. Pure, so it is unit tested without a database.
//
// The questions themselves live in the page's script (assets/js/feedback.js). The server does not
// need to know every question: it checks the few answers the survey depends on (who they are, 16 or
// over, anonymous or not, how to reach them), keeps the rest as a tidy bag of short answers keyed by
// question id, and, above all, makes sure an anonymous response carries nothing that could say who
// sent it.

/** A1: the roles a person can tick. "support" is "I or my family received support from NBCC". */
export const ROLE_IDS = [
  "volunteer",
  "referrer_school",
  "referrer_org",
  "dropoff",
  "donor",
  "business",
  "fundraiser",
  "event",
  "support",
  "other",
] as const;
export type RoleId = (typeof ROLE_IDS)[number];

/** Roles that are asked for an organisation when they choose to be contactable. */
export const ORGANISATION_ROLES: readonly RoleId[] = ["referrer_school", "referrer_org", "dropoff", "business"];

/** E1: every idea's id, in the order the brief lists them. */
export const IDEA_IDS = [
  "app",
  "simpler_comms",
  "more_updates",
  "hall_rota",
  "shift_reminders",
  "welcome_person",
  "tag_printing",
  "progress_screen",
  "gatherings",
  "induction",
  "est_delivery",
  "bag_tracking",
  "ready_messages",
  "delivery_driver_tracking",
  "no_login_collections",
  "easy_booking",
  "collection_driver_tracking",
  "most_needed",
  "donor_slots",
  "staff_volunteer_days",
] as const;

export const SOURCES = ["hall", "invite", "social", "website", "newsletter"] as const;
export const TALK_HOW = ["workshop", "phone", "meet", "email"] as const;
export const TALK_WHEN = ["weekday_day", "weekday_evening", "weekend"] as const;

/** The survey closes at 11:59pm on Friday 5th February 2027, UK time (GMT in February). */
export const CLOSES_AT = new Date("2027-02-05T23:59:59Z");

export function isOpen(now: Date = new Date()): boolean {
  return now.getTime() <= CLOSES_AT.getTime();
}

export interface CleanResponse {
  roles: RoleId[];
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
  src: string | null;
  hereAllYearFollowUp: boolean;
  /** Only ever set for a contactable response; always null when anonymous. */
  invite: string | null;
  newsletter: { email: string; name: string } | null;
}

export type CleanResult = { ok: true; value: CleanResponse } | { ok: false; field: string; error: string };

export const MESSAGES: Record<string, string> = {
  roles: "Please tick at least one box to tell us who you are.",
  over16: "Please tell us whether you are 16 or over.",
  anonymous: "Please choose whether to stay anonymous.",
  name: "Please tell us your name, so we know who to get in touch with.",
  contact: "Please give us an email address or a phone number, so we can get in touch.",
  email: "Please check the email address.",
  newsletterEmail: "Please check the email address for the newsletter.",
};

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const KEY = /^[a-z][a-z0-9_]{0,40}$/;
const MAX_ANSWERS = 160;
const MAX_TEXT = 3000;
const MAX_LIST = 20;
const MAX_ITEM = 100;

function text(v: unknown, max: number): string | null {
  if (typeof v !== "string") return null;
  const t = v.trim();
  return t ? t.slice(0, max) : null;
}

function pick<T extends string>(v: unknown, allowed: readonly T[]): T[] {
  if (!Array.isArray(v)) return [];
  const out: T[] = [];
  for (const x of v) if (typeof x === "string" && (allowed as readonly string[]).includes(x) && !out.includes(x as T)) out.push(x as T);
  return out;
}

/** Keep only short, well formed answers: text, small whole numbers and short lists of short words. */
export function cleanAnswers(v: unknown): Record<string, string | number | string[]> {
  const out: Record<string, string | number | string[]> = {};
  if (!v || typeof v !== "object" || Array.isArray(v)) return out;
  let n = 0;
  for (const [key, raw] of Object.entries(v as Record<string, unknown>)) {
    if (n >= MAX_ANSWERS) break;
    if (!KEY.test(key)) continue;
    let kept: string | number | string[] | null = null;
    if (typeof raw === "string") kept = text(raw, MAX_TEXT);
    else if (typeof raw === "number" && Number.isInteger(raw) && raw >= 0 && raw <= 10) kept = raw;
    else if (Array.isArray(raw)) {
      const list = raw.filter((x): x is string => typeof x === "string" && x.trim().length > 0).map((x) => x.trim().slice(0, MAX_ITEM));
      kept = list.length ? Array.from(new Set(list)).slice(0, MAX_LIST) : null;
    }
    if (kept !== null) {
      out[key] = kept;
      n += 1;
    }
  }
  return out;
}

export function cleanResponse(body: unknown): CleanResult {
  const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const fail = (field: string): CleanResult => ({ ok: false, field, error: MESSAGES[field] });

  const roles = pick(b.roles, ROLE_IDS);
  if (!roles.length) return fail("roles");
  if (b.over16 !== "yes") return fail("over16");
  if (b.anonymous !== "anonymous" && b.anonymous !== "contact") return fail("anonymous");
  const anonymous = b.anonymous === "anonymous";

  const c = (b.contact && typeof b.contact === "object" ? b.contact : {}) as Record<string, unknown>;
  let name: string | null = null;
  let email: string | null = null;
  let phone: string | null = null;
  let organisation: string | null = null;
  let talkHow: string[] = [];
  let talkWhen: string[] = [];
  let invite: string | null = null;
  if (!anonymous) {
    name = text(c.name, 100);
    email = text(c.email, 200);
    phone = text(c.phone, 30);
    if (!name) return fail("name");
    if (!email && !phone) return fail("contact");
    if (email && !EMAIL.test(email)) return fail("email");
    organisation = roles.some((r) => ORGANISATION_ROLES.includes(r)) ? text(c.organisation, 150) : null;
    talkHow = pick(c.how, TALK_HOW);
    talkWhen = pick(c.when, TALK_WHEN);
    const code = text(b.invite, 64);
    invite = code && /^[A-Za-z0-9_-]+$/.test(code) ? code : null;
  }

  const answers = cleanAnswers(b.answers);
  // The support role is never shown the ideas list (E1).
  const supportOnly = roles.length === 1 && roles[0] === "support";
  const ideas = supportOnly ? [] : pick(b.ideas, IDEA_IDS).slice(0, 3);
  const referrer = roles.includes("referrer_school") || roles.includes("referrer_org");

  let newsletter: CleanResponse["newsletter"] = null;
  if (b.newsletter === true) {
    const address = text(b.newsletterEmail, 200) ?? email;
    if (!address || !EMAIL.test(address)) return fail("newsletterEmail");
    newsletter = { email: address, name: name ?? "" };
  }

  const src = typeof b.src === "string" && (SOURCES as readonly string[]).includes(b.src) ? b.src : null;

  return {
    ok: true,
    value: {
      roles,
      roleOther: roles.includes("other") ? text(b.roleOther, 200) : null,
      anonymous,
      name,
      email,
      phone,
      organisation,
      talkHow,
      talkWhen,
      answers,
      ideas,
      mayQuote: b.quote === "yes",
      src,
      hereAllYearFollowUp: !anonymous && referrer && answers.ref_hay === "tell_me_more",
      invite,
      newsletter,
    },
  };
}
