import { describe, it, expect } from "vitest";
import { cleanResponse, cleanAnswers, isOpen, CLOSES_AT, IDEA_IDS } from "../../src/feedback/survey";

// The rules the server holds a feedback survey response to (src/feedback/survey.ts). Above all: an
// anonymous response carries nothing that could say who sent it. Every name and address is invented.

const BASE = { roles: ["donor"], over16: "yes", anonymous: "anonymous" };
const ok = (body: unknown) => {
  const r = cleanResponse(body);
  if (!r.ok) throw new Error(`expected ok, got ${r.field}`);
  return r.value;
};
const field = (body: unknown) => {
  const r = cleanResponse(body);
  return r.ok ? null : r.field;
};

describe("the required answers", () => {
  it("needs a role, a yes to 16 or over, and an anonymity choice", () => {
    expect(field({ ...BASE, roles: [] })).toBe("roles");
    expect(field({ ...BASE, roles: ["astronaut"] })).toBe("roles");
    expect(field({ ...BASE, over16: "no" })).toBe("over16");
    expect(field({ ...BASE, anonymous: undefined })).toBe("anonymous");
    expect(ok(BASE).roles).toEqual(["donor"]);
  });

  it("needs a name and an email or phone from someone happy to be contacted", () => {
    const contact = { ...BASE, anonymous: "contact" };
    expect(field({ ...contact, contact: { email: "robin@example.com" } })).toBe("name");
    expect(field({ ...contact, contact: { name: "Robin Example" } })).toBe("contact");
    expect(field({ ...contact, contact: { name: "Robin Example", email: "nope" } })).toBe("email");
    expect(ok({ ...contact, contact: { name: "Robin Example", phone: "07700 900123" } }).phone).toBe("07700 900123");
  });
});

describe("anonymity", () => {
  it("drops every contact detail, the invitation code and the HERE ALL YEAR flag from an anonymous response", () => {
    const v = ok({
      ...BASE,
      roles: ["referrer_school"],
      contact: { name: "Robin Example", email: "robin@example.com", phone: "07700 900123", organisation: "Example Primary", how: ["phone"], when: ["weekend"] },
      invite: "abc123",
      answers: { ref_hay: "tell_me_more" },
    });
    expect(v.anonymous).toBe(true);
    expect([v.name, v.email, v.phone, v.organisation, v.invite]).toEqual([null, null, null, null, null]);
    expect(v.talkHow).toEqual([]);
    expect(v.talkWhen).toEqual([]);
    expect(v.hereAllYearFollowUp).toBe(false);
  });

  it("keeps the contact details, the invitation and the HERE ALL YEAR flag for a contactable referrer", () => {
    const v = ok({
      ...BASE,
      roles: ["referrer_org"],
      anonymous: "contact",
      contact: { name: "Robin Example", email: "robin@example.com", organisation: "Example Family Centre", how: ["phone", "carrier pigeon"] },
      invite: "abc123",
      answers: { ref_hay: "tell_me_more" },
    });
    expect([v.name, v.email, v.organisation, v.invite]).toEqual(["Robin Example", "robin@example.com", "Example Family Centre", "abc123"]);
    expect(v.talkHow).toEqual(["phone"]);
    expect(v.hereAllYearFollowUp).toBe(true);
  });

  it("drops an organisation from a role that is never asked for one", () => {
    const v = ok({ ...BASE, anonymous: "contact", contact: { name: "Robin Example", email: "robin@example.com", organisation: "Example Ltd" } });
    expect(v.organisation).toBeNull();
  });

  it("signs an anonymous person up to the newsletter with only the address they typed for it", () => {
    expect(field({ ...BASE, newsletter: true, newsletterEmail: "" })).toBe("newsletterEmail");
    expect(ok({ ...BASE, newsletter: true, newsletterEmail: "robin@example.com" }).newsletter).toEqual({ email: "robin@example.com", name: "" });
    expect(ok({ ...BASE, newsletter: false, newsletterEmail: "robin@example.com" }).newsletter).toBeNull();
  });
});

describe("the other answers", () => {
  it("keeps short text, small whole numbers and short lists, and drops anything else", () => {
    expect(
      cleanAnswers({ overall: 4, worked_well: "  The tags  ", hear: ["email", "", "email"], BAD: "x", deep: { a: 1 }, big: 99, blank: "  " }),
    ).toEqual({ overall: 4, worked_well: "The tags", hear: ["email"] });
    expect(cleanAnswers("nope")).toEqual({});
    expect((cleanAnswers({ long: "x".repeat(5000) }).long as string).length).toBe(3000);
  });

  it("keeps at most three known ideas, and none for someone whose only role is that they received support", () => {
    expect(ok({ ...BASE, ideas: ["app", "made_up", "hall_rota", "gatherings", "induction"] }).ideas).toEqual(["app", "hall_rota", "gatherings"]);
    expect(ok({ ...BASE, roles: ["support"], ideas: ["app"] }).ideas).toEqual([]);
    expect(IDEA_IDS).toHaveLength(20);
  });

  it("keeps where they came from only when it is a known place, and may quote only on a yes", () => {
    expect(ok({ ...BASE, src: "hall" }).src).toBe("hall");
    expect(ok({ ...BASE, src: "elsewhere" }).src).toBeNull();
    expect(ok({ ...BASE, quote: "yes" }).mayQuote).toBe(true);
    expect(ok({ ...BASE, quote: "no" }).mayQuote).toBe(false);
    expect(ok({ ...BASE, roles: ["other"], roleOther: "A neighbour" }).roleOther).toBe("A neighbour");
  });
});

describe("the closing date", () => {
  it("is open until 11:59pm on Friday 5th February 2027, UK time, and closed after", () => {
    expect(CLOSES_AT.toISOString()).toBe("2027-02-05T23:59:59.000Z");
    expect(isOpen(new Date("2027-02-05T23:59:00Z"))).toBe(true);
    expect(isOpen(new Date("2027-02-06T00:00:00Z"))).toBe(false);
  });
});

describe("the migration", () => {
  it("sorts after the one before it, so production runs it", async () => {
    const { readdirSync } = await import("node:fs");
    const { resolve } = await import("node:path");
    const all = readdirSync(resolve(__dirname, "../../migrations")).filter((f) => f.endsWith(".js")).sort();
    expect(all[all.indexOf("1791200000510_feedback-survey.js") - 1]).toBe("1791200000500_workshop-dropoffs.js");
  });
});
