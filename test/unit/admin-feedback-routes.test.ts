import { describe, it, expect, vi, beforeEach } from "vitest";

// Admin > Content > Feedback: the server side (src/routes/admin-feedback.ts). The database is mocked.
// Invented names only.

const m = vi.hoisted(() => ({
  getUserAuthRow: vi.fn(), listFeedbackResponses: vi.fn(), countToContact: vi.fn(), countFeedbackSignups: vi.fn(),
  setFollowUp: vi.fn(), setQuotable: vi.fn(),
}));
vi.mock("../../src/db/admin-users", () => ({ getUserAuthRow: m.getUserAuthRow }));
vi.mock("../../src/db/feedback", () => ({
  listFeedbackResponses: m.listFeedbackResponses, countToContact: m.countToContact, countFeedbackSignups: m.countFeedbackSignups,
  setFollowUp: m.setFollowUp, setQuotable: m.setQuotable,
}));
vi.mock("../../src/config", () => ({ config: { NODE_ENV: "development", ADMIN_SESSION_SECRET: "test-admin-secret" } }));

import { getAdminFeedback, getAdminFeedbackWaiting, patchAdminFeedback } from "../../src/routes/admin-feedback";
import { signAdminSession } from "../../src/admin/session";

const tokenFor = (role: "admin" | "editor" | "viewer", permissions: Record<string, string> | null) => {
  m.getUserAuthRow.mockResolvedValue({ id: 4, email: "staff@example.com", status: "active", role, permissions });
  return signAdminSession({ sub: 4, email: "staff@example.com", role, now: new Date(), secret: "test-admin-secret" }).token;
};
type MockRes = { statusCode: number; body: unknown; headers: Record<string, string>; status: (c: number) => MockRes; json: (b: unknown) => MockRes; setHeader: (k: string, v: string) => MockRes };
function mockRes(): MockRes {
  const res = { statusCode: 200, body: undefined as unknown, headers: {} as Record<string, string> } as MockRes;
  res.status = (c) => { res.statusCode = c; return res; };
  res.json = (b) => { res.body = b; return res; };
  res.setHeader = (k, v) => { res.headers[k.toLowerCase()] = v; return res; };
  return res;
}
const call = async (handler: (rq: never, rs: never) => Promise<unknown>, token: string | null, body: unknown = {}, id = "4") => {
  const res = mockRes();
  await handler({ headers: token ? { authorization: `Bearer ${token}` } : {}, params: { id }, query: {}, body } as never, res as never);
  return res;
};
const EDIT = { feedback: "edit" };
const ACTOR = "admin:staff@example.com";

beforeEach(() => {
  vi.clearAllMocks();
  m.listFeedbackResponses.mockResolvedValue([{ id: 4 }]);
  m.countToContact.mockResolvedValue(2);
  m.countFeedbackSignups.mockResolvedValue(7);
  m.setFollowUp.mockResolvedValue(true);
  m.setQuotable.mockResolvedValue(true);
});

describe("who may open it", () => {
  const handlers = [getAdminFeedback, getAdminFeedbackWaiting, patchAdminFeedback];
  it("is closed to an admin who was not given it, saved access or none", async () => {
    for (const h of handlers) {
      expect((await call(h, tokenFor("admin", null), { quotable: true })).statusCode).toBe(403);
      expect((await call(h, tokenFor("admin", { donations: "edit", team: "edit" }), { quotable: true })).statusCode).toBe(403);
    }
    expect(m.listFeedbackResponses).not.toHaveBeenCalled();
    expect(m.setQuotable).not.toHaveBeenCalled();
  });

  it("is closed to nobody signed in", async () => {
    for (const h of handlers) expect((await call(h, null)).statusCode).toBe(401);
  });

  it("lets somebody with view look but not change", async () => {
    const res = await call(getAdminFeedback, tokenFor("viewer", { feedback: "view" }));
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ responses: [{ id: 4 }], newsletterSignups: 7, mayEdit: false });
    expect((await call(patchAdminFeedback, tokenFor("viewer", { feedback: "view" }), { status: "contacted" })).statusCode).toBe(403);
  });
});

describe("GET /api/admin/feedback", () => {
  it("gives every response, never kept by a browser or a cache", async () => {
    const res = await call(getAdminFeedback, tokenFor("admin", EDIT));
    expect(res.body).toMatchObject({ responses: [{ id: 4 }], mayEdit: true });
    expect(res.headers["cache-control"]).toBe("no-store");
  });

  it("says so plainly when the answers cannot load", async () => {
    vi.spyOn(console, "error").mockImplementationOnce(() => undefined);
    m.listFeedbackResponses.mockRejectedValueOnce(new Error("db down"));
    const res = await call(getAdminFeedback, tokenFor("admin", EDIT));
    expect(res.statusCode).toBe(500);
    expect(res.body).toEqual({ error: "The survey answers could not load. Please try again." });
  });
});

describe("GET /api/admin/feedback/waiting", () => {
  it("gives the number for the menu and nothing else", async () => {
    expect((await call(getAdminFeedbackWaiting, tokenFor("admin", EDIT))).body).toEqual({ waiting: 2 });
  });
});

describe("PATCH /api/admin/feedback/:id", () => {
  it("ticks somebody off, and puts them back", async () => {
    for (const status of ["contacted", "to_contact"]) {
      const res = await call(patchAdminFeedback, tokenFor("admin", EDIT), { status });
      expect(res.statusCode).toBe(200);
      expect(m.setFollowUp).toHaveBeenLastCalledWith(4, { status }, ACTOR);
    }
  });

  it("saves notes, trimmed, and an empty box clears them", async () => {
    await call(patchAdminFeedback, tokenFor("admin", EDIT), { notes: "  Rang on Tuesday " });
    expect(m.setFollowUp).toHaveBeenLastCalledWith(4, { notes: "Rang on Tuesday" }, ACTOR);
    await call(patchAdminFeedback, tokenFor("admin", EDIT), { notes: "  " });
    expect(m.setFollowUp).toHaveBeenLastCalledWith(4, { notes: null }, ACTOR);
  });

  it("keeps a quote, and lets it go", async () => {
    await call(patchAdminFeedback, tokenFor("admin", EDIT), { quotable: true });
    expect(m.setQuotable).toHaveBeenLastCalledWith(4, true, ACTOR);
  });

  it.each([{}, { status: "ignored" }, { notes: 4 }, { notes: "x".repeat(2001) }, { quotable: "yes" }, { status: "contacted", quotable: true }, { name: "Robin" }])(
    "refuses anything else: %j",
    async (body) => {
      expect((await call(patchAdminFeedback, tokenFor("admin", EDIT), body)).statusCode).toBe(400);
      expect(m.setFollowUp).not.toHaveBeenCalled();
      expect(m.setQuotable).not.toHaveBeenCalled();
    },
  );

  it("answers 404 for a response that is not there, is anonymous, or may not be quoted", async () => {
    m.setFollowUp.mockResolvedValue(false);
    m.setQuotable.mockResolvedValue(false);
    expect((await call(patchAdminFeedback, tokenFor("admin", EDIT), { status: "contacted" })).statusCode).toBe(404);
    expect((await call(patchAdminFeedback, tokenFor("admin", EDIT), { quotable: true })).statusCode).toBe(404);
    expect((await call(patchAdminFeedback, tokenFor("admin", EDIT), { status: "contacted" }, "abc")).statusCode).toBe(404);
  });
});
