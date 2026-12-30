// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createRequire } from "node:module";
import { signAdminSession } from "../../src/admin/session";
import { roleToPermissions, type PermissionMap } from "../../src/admin/permissions";

// The number beside Feedback in the admin's menu: how many people are waiting to be contacted
// (Jaimie, 29 December 2026: "number in the admin only", no emails). app.js runs over the real
// admin.html with a fake server.

const ROOT = resolve(__dirname, "../..");
const html = readFileSync(resolve(ROOT, "admin.html"), "utf8");
const appSrc = readFileSync(resolve(ROOT, "assets/js/admin/app.js"), "utf8");
const helpers = createRequire(import.meta.url)(resolve(ROOT, "assets/js/admin/helpers.js"));
const bodyHtml = (html.match(/<body[^>]*>([\s\S]*)<\/body>/i) || ["", ""])[1];
const token = signAdminSession({ sub: 3, email: "staff@example.com", role: "admin", now: new Date(), secret: "s" }).token;

let permissions: PermissionMap;
let waiting: number | "fails";
let asked: string[];
let opened: ReturnType<typeof vi.fn>;
let cleared: ReturnType<typeof vi.fn>;
const settle = async () => {
  for (let i = 0; i < 12; i += 1) await new Promise((r) => setTimeout(r, 0));
};
const link = () => document.querySelector('.admin-nav-link[data-view="feedback"]') as HTMLElement;
const says = (e: Element | null) => (e?.querySelector(".admin-nav-count")?.textContent ?? null);

async function open() {
  document.body.innerHTML = bodyHtml;
  window.sessionStorage.setItem("nbcc_admin_token", token);
  // eslint-disable-next-line no-eval
  (0, eval)(appSrc);
  await settle();
}

beforeEach(() => {
  permissions = { ...roleToPermissions("admin"), feedback: "edit" };
  waiting = 3;
  asked = [];
  opened = vi.fn();
  const w = window as unknown as Record<string, unknown>;
  w.AdminHelpers = helpers;
  cleared = vi.fn();
  w.AdminFeedback = { open: opened, reset: cleared };
  w.scrollTo = () => undefined;
  globalThis.fetch = vi.fn(async (url: string) => {
    asked.push(String(url));
    const ok = (body: unknown) => ({ ok: true, status: 200, json: async () => body, text: async () => "" });
    if (String(url) === "/api/admin/me") return ok({ email: "staff@example.com", role: "admin", permissions });
    if (String(url) === "/api/admin/feedback/waiting") {
      return waiting === "fails" ? { ok: false, status: 500, json: async () => ({ error: "x" }), text: async () => "" } : ok({ waiting });
    }
    return { ok: false, status: 404, json: async () => ({}), text: async () => "" };
  }) as unknown as typeof fetch;
});
afterEach(() => {
  window.sessionStorage.clear();
  vi.restoreAllMocks();
});

describe("the number beside Feedback", () => {
  it("says how many are waiting, on the link, its group and the phone's Menu button", async () => {
    await open();
    expect(link().hidden).toBe(false);
    for (const where of [link(), link().closest(".admin-nav-group")!.querySelector(".admin-nav-grouphead"), document.getElementById("adminNavToggle")]) {
      expect(says(where)).toBe(", 3 waiting to be contacted");
    }
    expect(document.querySelectorAll(".admin-nav-count")).toHaveLength(3);
  });

  it("shows nothing when nobody is waiting, or the count could not be read", async () => {
    for (const none of [0, "fails"] as const) {
      waiting = none;
      await open();
      expect(document.querySelector(".admin-nav-count")).toBeNull();
    }
  });

  it("comes down when the screen says somebody has been ticked off", async () => {
    await open();
    waiting = 2;
    (window as unknown as { AdminFeedbackCount: { refresh: () => void } }).AdminFeedbackCount.refresh();
    await settle();
    expect(says(link())).toBe(", 2 waiting to be contacted");
    expect(document.querySelectorAll(".admin-nav-count")).toHaveLength(3);
  });

  it("is hidden from an admin who was not given Feedback, and never asked for", async () => {
    permissions = roleToPermissions("admin");
    await open();
    expect(link().hidden).toBe(true);
    expect(document.querySelector(".admin-nav-count")).toBeNull();
    expect(asked.some((u) => u.includes("/api/admin/feedback"))).toBe(false);
  });
});

describe("opening Feedback", () => {
  it("shows the screen and has it read the answers afresh", async () => {
    await open();
    link().click();
    await settle();
    expect(document.getElementById("view-feedback")!.hidden).toBe(false);
    expect(opened).toHaveBeenCalledTimes(1);
  });

  it("takes the answers off the page on signing out", async () => {
    await open();
    link().click();
    await settle();
    cleared.mockClear();
    (document.getElementById("logoutBtn") as HTMLElement).click();
    await settle();
    expect(cleared).toHaveBeenCalled();
  });

  it("loads its script after the kit and the survey's questions", () => {
    const at = (src: string) => html.indexOf(`<script defer src="${src}"></script>`);
    for (const src of ["/assets/js/admin/kit.js", "/assets/js/feedback.js", "/assets/js/admin/feedback.js"]) expect(at(src), src).toBeGreaterThan(0);
    expect(at("/assets/js/admin/feedback.js")).toBeGreaterThan(at("/assets/js/feedback.js"));
    expect(at("/assets/js/admin/feedback.js")).toBeGreaterThan(at("/assets/js/admin/kit.js"));
    expect(html).toContain('href="/assets/css/admin-feedback.css"');
  });
});
