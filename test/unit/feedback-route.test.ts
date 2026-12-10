import { describe, it, expect, vi, beforeEach, afterAll, afterEach } from "vitest";
import express from "express";
import type { AddressInfo } from "node:net";

// POST /api/feedback and GET /api/feedback/status: the 2026 feedback survey (src/routes/feedback.ts).
// The database and the newsletter are mocked. Every name and address here is invented.

const { insertFeedbackResponse, subscribeSelf } = vi.hoisted(() => ({ insertFeedbackResponse: vi.fn(), subscribeSelf: vi.fn() }));
vi.mock("../../src/db/feedback", () => ({ insertFeedbackResponse }));
vi.mock("../../src/newsletter/self-signup", () => ({ subscribeSelf }));
vi.mock("../../src/db/pool", () => ({ pool: { query: vi.fn(), connect: vi.fn() } }));
vi.mock("../../src/config", () => ({ config: { NODE_ENV: "test" } }));

import { feedbackRouter, resetFeedbackRateLimit } from "../../src/routes/feedback";

const app = express();
app.use(express.json());
app.use(feedbackRouter);
const server = app.listen(0);
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
afterAll(() => server.close());

const post = (body: unknown) =>
  fetch(`${base}/api/feedback`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const GOOD = { roles: ["volunteer"], over16: "yes", anonymous: "anonymous", answers: { overall: 5 } };

beforeEach(() => {
  resetFeedbackRateLimit();
  insertFeedbackResponse.mockReset().mockResolvedValue(1);
  subscribeSelf.mockReset().mockResolvedValue("added");
});
afterEach(() => vi.useRealTimers());

describe("POST /api/feedback", () => {
  it("saves an anonymous response with no contact details and says so", async () => {
    const res = await post({ ...GOOD, contact: { name: "Robin Example", email: "robin@example.com" }, invite: "abc" });
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ ok: true, anonymous: true });
    const saved = insertFeedbackResponse.mock.calls[0][0];
    expect(saved.name).toBeNull();
    expect(saved.email).toBeNull();
    expect(saved.invite).toBeNull();
    expect(JSON.stringify(saved)).not.toContain("robin@example.com");
  });

  it("answers 400 with the field when a required answer is missing, and saves nothing", async () => {
    const res = await post({ ...GOOD, over16: "no" });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "Please tell us whether you are 16 or over.", field: "over16" });
    expect(insertFeedbackResponse).not.toHaveBeenCalled();
  });

  it("quietly drops a robot that fills the hidden box", async () => {
    const res = await post({ ...GOOD, website: "http://spam.example" });
    expect(res.status).toBe(200);
    expect(insertFeedbackResponse).not.toHaveBeenCalled();
  });

  it("signs up to the newsletter separately, and a newsletter failure never loses the response", async () => {
    subscribeSelf.mockRejectedValueOnce(new Error("list down"));
    const res = await post({ ...GOOD, newsletter: true, newsletterEmail: "robin@example.com" });
    expect(res.status).toBe(201);
    expect(subscribeSelf).toHaveBeenCalledWith({ name: "", email: "robin@example.com", phone: null }, "feedback");
  });

  it("says sorry and keeps nothing half done when the save fails", async () => {
    insertFeedbackResponse.mockRejectedValueOnce(new Error("db down"));
    const res = await post({ ...GOOD, newsletter: true, newsletterEmail: "robin@example.com" });
    expect(res.status).toBe(500);
    expect(subscribeSelf).not.toHaveBeenCalled();
  });

  it("slows down a flood from one address", async () => {
    for (let i = 0; i < 30; i += 1) expect((await post(GOOD)).status).toBe(201);
    expect((await post(GOOD)).status).toBe(429);
  });

  it("refuses answers after the closing date, and the status says closed", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-02-06T09:00:00Z"));
    const res = await post(GOOD);
    expect(res.status).toBe(410);
    expect((await res.json()).closed).toBe(true);
    expect(await (await fetch(`${base}/api/feedback/status`)).json()).toEqual({ open: false });
    expect(insertFeedbackResponse).not.toHaveBeenCalled();
  });
});

describe("GET /api/feedback/status", () => {
  it("says open before the closing date, never cached", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-12T09:00:00Z"));
    const res = await fetch(`${base}/api/feedback/status`);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ open: true });
  });
});
