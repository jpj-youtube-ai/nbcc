// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createRequire } from "node:module";
import { signAdminSession } from "../../src/admin/session";
import { effectivePermissions, type PermissionMap } from "../../src/admin/permissions";

// Jaimie, 19 October 2026: the admin's side menu becomes "a banner across the top that has drop downs
// for each of the sections", New on the banner for a group and beside the screen inside it, so the
// content gets the width back and nobody scrolls to reach a menu. Wider than 860px only: the phone
// menu (TASK-454) is untouched, and admin-fits-a-phone.test.ts still pins it. Every name is invented.

// Each test loads the whole admin page afresh in jsdom, which is slow under a full parallel run.
vi.setConfig({ testTimeout: 20_000 });

const require = createRequire(import.meta.url);
const ROOT = resolve(__dirname, "../..");
const html = readFileSync(resolve(ROOT, "admin.html"), "utf8");
const css = readFileSync(resolve(ROOT, "assets/css/admin.css"), "utf8");
const appSrc = readFileSync(resolve(ROOT, "assets/js/admin/app.js"), "utf8");
const helpers = require(resolve(ROOT, "assets/js/admin/helpers.js"));
const bodyHtml = (html.match(/<body[^>]*>([\s\S]*)<\/body>/i) || ["", ""])[1];

// Every screen's link as it was before the banner: [data-view, its gate, its words]. The banner only
// regroups them; none may change, go or be added (a link is the screen's whole way in, and its gate
// is what hides it from someone who may not see it).
const BEFORE: ReadonlyArray<readonly [string, string, string]> = [
  ["overview", "", "Overview"],
  ["search", "", "Search"],
  // TASK-619: notifications on your own phone. No gate, like Overview: there is no permission
  // behind it, and what you receive is filtered when it is sent. In Monitor rather than Admin,
  // so an ungated link does not stop the Admin group collapsing for somebody without admin rights.
  ["notifications", "", "Notifications"],
  ["donations", "", "Donations"],
  // Invoices for donations: a screen added since the banner, gated on Donations like Monthly givers.
  ["invoices", "view:donations", "Invoices"],
  // Workshop drop-offs: gated on Donations like Invoices.
  ["drop-offs", "view:donations", "Workshop drop-offs"],
  ["red-bag", "", "Fill a Red Bag"],
  // The Santa Sleigh: added since the banner, gated on Donations like Invoices.
  ["sleigh", "view:donations", "Santa Sleigh"],
  ["claims", "", "Claims"],
  ["gasds", "", "GASDS"],
  ["subscriptions", "", "Subscriptions"],
  ["fulfilments", "edit:business-supporters", "Business supporters"],
  ["monthly", "view:donations", "Monthly givers"],
  ["stories", "", "Stories"],
  ["ticker", "", "Partners"],
  ["get-involved", "any:events fundraising", "Get involved"],
  ["ball", "", "Festive Ball"],
  ["elf", "", "Elf Detective School"],
  ["contact", "", "Contact form"],
  // The feedback survey's answers: added since the banner, by its own permission.
  ["feedback", "", "Feedback"],
  ["newsletter", "", "Newsletter"],
  ["thank-you", "", "Thank you"],
  ["outreach", "", "Contact businesses"],
  ["audit", "", "Audit"],
  ["email-audit", "", "Email audit"],
  ["analytics", "", "Analytics"],
  ["site", "", "Site pages"],
  ["qr", "view:site", "QR codes"],
  ["team", "", "Team"],
];
const GROUPS: ReadonlyArray<readonly [string, string, string, readonly string[]]> = [
  ["monitor", "Monitor", "adminNavMonitor", ["overview", "search", "notifications"]],
  ["giving", "Giving", "adminNavGiving", ["donations", "invoices", "drop-offs", "red-bag", "sleigh", "claims", "gasds", "subscriptions", "fulfilments", "monthly"]],
  ["content", "Content", "adminNavContent", ["stories", "ticker", "get-involved", "ball", "elf", "contact", "feedback", "newsletter", "thank-you", "outreach"]],
  ["governance", "Governance", "adminNavGovernance", ["audit", "email-audit"]],
  ["admin", "Admin", "adminNavAdmin", ["analytics", "site", "qr", "team"]],
];

function markup(): Document {
  return new DOMParser().parseFromString(html, "text/html");
}
function gateOf(b: Element): string {
  const edit = b.getAttribute("data-edit-gate");
  const view = b.getAttribute("data-view-gate");
  const any = b.getAttribute("data-view-gate-any");
  return edit ? "edit:" + edit : view ? "view:" + view : any ? "any:" + any : "";
}

describe("the markup: the same screens, in five groups", () => {
  it("keeps every screen's link, with its gate, its words and its order", () => {
    const links = Array.from(markup().querySelectorAll("#adminNavList .admin-nav-link"));
    expect(links.map((b) => [b.getAttribute("data-view"), gateOf(b), (b.textContent || "").trim()])).toEqual(BEFORE);
    for (const b of links) expect(b.getAttribute("type")).toBe("button");
  });

  it("groups them in five, in order, each under a label and a head that opens its own list", () => {
    const doc = markup();
    const groups = Array.from(doc.querySelectorAll("#adminNavList > li.admin-nav-group"));
    expect(groups.map((g) => g.getAttribute("data-nav-group"))).toEqual(GROUPS.map((g) => g[0]));
    groups.forEach((g, i) => {
      const [, name, panelId, views] = GROUPS[i];
      const label = g.querySelector(":scope > .admin-nav-grouplabel")!;
      const head = g.querySelector(":scope > button.admin-nav-grouphead")!;
      const panel = g.querySelector(":scope > ul.admin-nav-panel")!;
      expect(label.textContent!.trim()).toBe(name);
      // The label is the phone menu's, and only there to the eye: the head says it to a screen reader.
      expect(label.getAttribute("aria-hidden")).toBe("true");
      expect(head.textContent!.trim()).toBe(name);
      expect(head.getAttribute("type")).toBe("button");
      expect(head.getAttribute("aria-expanded")).toBe("false");
      expect(head.getAttribute("aria-controls")).toBe(panelId);
      expect(panel.id).toBe(panelId);
      expect(Array.from(panel.querySelectorAll(".admin-nav-link")).map((b) => b.getAttribute("data-view"))).toEqual(views);
    });
  });

  it("keeps the phone's Menu button and list, and the Admin group's id", () => {
    const doc = markup();
    expect(doc.getElementById("adminNavToggle")!.getAttribute("aria-controls")).toBe("adminNavList");
    expect(doc.getElementById("adminNavList")!.tagName).toBe("UL");
    expect(doc.getElementById("teamNavGroup")!.getAttribute("data-nav-group")).toBe("admin");
  });
});

// ---- The script, driven in jsdom ----
const token = signAdminSession({ sub: 3, email: "admin@nbcc", role: "admin", now: new Date(), secret: "s" }).token;
let perms: PermissionMap = {};
let whatsNew: unknown[] = [];
let hoverMouse = false;

function respond(path: string) {
  const j = (payload: unknown, status = 200) => ({
    status,
    ok: status >= 200 && status < 300,
    json: () => Promise.resolve(payload),
    text: () => Promise.resolve(""),
    headers: { get: () => "application/json" },
  });
  if (path === "/api/admin/login") return j({ token, user: { email: "admin@nbcc", role: "admin" } });
  if (path === "/api/admin/me") return j({ email: "admin@nbcc", permissions: perms });
  if (path === "/api/admin/whats-new") return j({ areas: whatsNew });
  if (path === "/api/admin/overview") return j({ needs: [], failed: [], numbers: [], coming: [] });
  return j({ results: [] });
}
const flush = () => new Promise((r) => setTimeout(r, 0));
const settle = async () => {
  for (let i = 0; i < 8; i++) await flush();
};
const el = (id: string) => document.getElementById(id) as HTMLElement;
const group = (key: string) => document.querySelector(`#adminNavList [data-nav-group="${key}"]`) as HTMLElement;
const head = (key: string) => group(key).querySelector(".admin-nav-grouphead") as HTMLElement;
const link = (view: string) => document.querySelector(`.admin-nav-link[data-view="${view}"]`) as HTMLElement;
const isOpen = (key: string) => group(key).classList.contains("is-open");
const openGroups = () =>
  Array.from(document.querySelectorAll("#adminNavList .admin-nav-group.is-open")).map((g) => g.getAttribute("data-nav-group"));

function boot() {
  document.body.innerHTML = bodyHtml;
  (window as unknown as { AdminHelpers: unknown }).AdminHelpers = helpers;
  window.confirm = () => false;
  window.alert = () => undefined;
  (window as unknown as { formatReceived: (s: string) => string }).formatReceived = (s) => String(s);
  // A mouse can hover; a finger cannot. The script asks once, for the banner's hover.
  (window as unknown as { matchMedia: unknown }).matchMedia = (q: string) => ({
    matches: /hover/.test(q) ? hoverMouse : false,
    media: q,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
  });
  (globalThis as unknown as { fetch: unknown }).fetch = (url: unknown) => Promise.resolve(respond(String(url).split("?")[0]));
  // eslint-disable-next-line no-eval
  (0, eval)(appSrc);
}
async function signIn() {
  (el("adminEmail") as HTMLInputElement).value = "admin@nbcc";
  (el("adminPassword") as HTMLInputElement).value = "pw";
  el("loginForm").dispatchEvent(new Event("submit", { cancelable: true, bubbles: true }));
  await settle();
}
const key = (target: HTMLElement, k: string) =>
  target.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }));

beforeEach(() => {
  perms = effectivePermissions({ role: "admin", permissions: null });
  whatsNew = [];
  hoverMouse = false;
  window.sessionStorage.clear();
  boot();
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe("a group shows while any screen in it does", () => {
  it("hides a group none of whose screens this person may see", async () => {
    perms = { ...effectivePermissions({ role: "viewer", permissions: null }), analytics: "none", site: "none", team: "none" };
    await signIn();
    expect(link("analytics").hidden).toBe(true);
    expect(link("site").hidden).toBe(true);
    expect(link("team").hidden).toBe(true);
    expect(group("admin").hidden).toBe(true);
    expect(group("monitor").hidden).toBe(false);
  });

  it("shows it, with only those screens, for someone who may see one of them", async () => {
    perms = { ...effectivePermissions({ role: "viewer", permissions: null }), analytics: "none", site: "view", team: "none" };
    await signIn();
    expect(group("admin").hidden).toBe(false);
    expect(link("site").hidden).toBe(false);
    expect(link("qr").hidden).toBe(false);
    expect(link("team").hidden).toBe(true);
  });
});

describe("New on the banner", () => {
  it("is on a group's head when a screen in it is new, and beside that screen inside", async () => {
    whatsNew = [{ area: "contact", new: true, since: "2026-10-01T00:00:00.000Z" }];
    await signIn();
    await settle();
    expect(head("content").querySelector(".admin-new-pill")).not.toBeNull();
    // Read aloud as "Content, New", as each screen's is.
    expect(head("content").textContent).toBe("Content, New");
    expect(link("contact").querySelector(".admin-new-pill")).not.toBeNull();
    expect(head("giving").querySelector(".admin-new-pill")).toBeNull();
  });

  it("goes from the head when its screen is opened", async () => {
    whatsNew = [{ area: "contact", new: true, since: "2026-10-01T00:00:00.000Z" }];
    await signIn();
    await settle();
    link("contact").click();
    await settle();
    expect(head("content").querySelector(".admin-new-pill")).toBeNull();
  });
});

describe("the drop downs", () => {
  it("opens one on a click, closes any other, and closes it on a second click", async () => {
    await signIn();
    head("giving").click();
    expect(openGroups()).toEqual(["giving"]);
    expect(head("giving").getAttribute("aria-expanded")).toBe("true");
    head("content").click();
    expect(openGroups()).toEqual(["content"]);
    expect(head("giving").getAttribute("aria-expanded")).toBe("false");
    head("content").click();
    expect(openGroups()).toEqual([]);
    expect(head("content").getAttribute("aria-expanded")).toBe("false");
  });

  it("closes when a screen in it is chosen, and shows that screen", async () => {
    await signIn();
    head("giving").click();
    link("claims").click();
    await settle();
    expect(openGroups()).toEqual([]);
    expect(el("view-claims").hidden).toBe(false);
  });

  it("closes on Escape and puts the keyboard back on its head", async () => {
    await signIn();
    head("content").click();
    link("ball").focus();
    key(link("ball"), "Escape");
    expect(isOpen("content")).toBe(false);
    expect(document.activeElement).toBe(head("content"));
  });

  it("closes on a click anywhere else", async () => {
    await signIn();
    head("admin").click();
    el("view-overview").dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(openGroups()).toEqual([]);
  });

  it("closes when the keyboard moves on out of it", async () => {
    await signIn();
    head("governance").click();
    link("audit").focus();
    el("logoutBtn").focus();
    expect(isOpen("governance")).toBe(false);
  });

  it("opens from its head with the down arrow, on its first screen", async () => {
    await signIn();
    head("giving").focus();
    key(head("giving"), "ArrowDown");
    expect(isOpen("giving")).toBe(true);
    expect(document.activeElement).toBe(link("donations"));
  });

  // A short pause before opening (a mouse crossing the banner does not flash every group open on its
  // way) and a longer grace before closing (a mouse that strays off the edge does not lose it).
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

  it("opens to a mouse that rests on it, closes a moment after it leaves, and one at a time", async () => {
    hoverMouse = true;
    boot();
    await signIn();
    group("giving").dispatchEvent(new MouseEvent("mouseenter"));
    expect(openGroups()).toEqual([]);
    await wait(140);
    expect(openGroups()).toEqual(["giving"]);
    // On to the next head: that one opens and the first closes at once.
    group("content").dispatchEvent(new MouseEvent("mouseenter"));
    await wait(140);
    expect(openGroups()).toEqual(["content"]);
    group("content").dispatchEvent(new MouseEvent("mouseleave"));
    await wait(140);
    expect(isOpen("content")).toBe(true);
    await wait(300);
    expect(isOpen("content")).toBe(false);
  });

  it("does not flash open under a mouse just passing across it", async () => {
    hoverMouse = true;
    boot();
    await signIn();
    group("giving").dispatchEvent(new MouseEvent("mouseenter"));
    group("giving").dispatchEvent(new MouseEvent("mouseleave"));
    await wait(140);
    expect(openGroups()).toEqual([]);
  });

  it("stays open for a mouse that leaves and comes back within the moment's grace", async () => {
    hoverMouse = true;
    boot();
    await signIn();
    group("content").dispatchEvent(new MouseEvent("mouseenter"));
    await wait(140);
    group("content").dispatchEvent(new MouseEvent("mouseleave"));
    await wait(120);
    group("content").dispatchEvent(new MouseEvent("mouseenter"));
    await wait(400);
    expect(isOpen("content")).toBe(true);
  });

  it("stays open when a mouse that opened it by hovering then clicks its head", async () => {
    hoverMouse = true;
    boot();
    await signIn();
    group("admin").dispatchEvent(new MouseEvent("mouseenter"));
    await wait(140);
    head("admin").click();
    expect(isOpen("admin")).toBe(true);
    group("admin").dispatchEvent(new MouseEvent("mouseleave"));
    await wait(450);
    expect(isOpen("admin")).toBe(true);
  });

  it("closes on Escape wherever the keyboard is, as one a mouse opened has no focus in it", async () => {
    hoverMouse = true;
    boot();
    await signIn();
    group("giving").dispatchEvent(new MouseEvent("mouseenter"));
    await wait(140);
    key(document.body, "Escape");
    expect(openGroups()).toEqual([]);
  });

  // In Chrome and Edge a button takes focus when clicked. Sent to the head after a mouse choice, the
  // down arrow would open the drop down again rather than scroll the screen just chosen.
  it("leaves the keyboard off the head after a screen is chosen with the mouse", async () => {
    await signIn();
    head("giving").click();
    link("claims").focus();
    link("claims").dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 }));
    await settle();
    expect(openGroups()).toEqual([]);
    expect(el("view-claims").hidden).toBe(false);
    expect(document.activeElement).not.toBe(head("giving"));
  });

  it("puts the keyboard back on the head after a screen is chosen from the keyboard", async () => {
    await signIn();
    head("giving").click();
    link("claims").focus();
    // Enter or Space on a button is a click with no mouse in it: detail 0.
    link("claims").dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 0 }));
    await settle();
    expect(openGroups()).toEqual([]);
    expect(document.activeElement).toBe(head("giving"));
  });

  it("moves along its screens with the up and down arrows, and up from the first to its head", async () => {
    perms = { ...effectivePermissions({ role: "admin", permissions: null }), "red-bag": "none" };
    boot();
    await signIn();
    head("giving").focus();
    key(head("giving"), "ArrowDown");
    expect(document.activeElement).toBe(link("donations"));
    key(link("donations"), "ArrowDown");
    expect(document.activeElement).toBe(link("invoices"));
    // Then Workshop drop-offs. Fill a Red Bag is hidden for this person, so next is the Santa Sleigh, then Claims.
    key(link("invoices"), "ArrowDown");
    expect(document.activeElement).toBe(link("drop-offs"));
    key(link("drop-offs"), "ArrowDown");
    expect(document.activeElement).toBe(link("sleigh"));
    key(link("sleigh"), "ArrowDown");
    expect(document.activeElement).toBe(link("claims"));
    key(link("claims"), "ArrowUp");
    expect(document.activeElement).toBe(link("sleigh"));
    key(link("sleigh"), "ArrowUp");
    expect(document.activeElement).toBe(link("drop-offs"));
    key(link("drop-offs"), "ArrowUp");
    expect(document.activeElement).toBe(link("invoices"));
    key(link("invoices"), "ArrowUp");
    expect(document.activeElement).toBe(link("donations"));
    key(link("donations"), "ArrowUp");
    expect(document.activeElement).toBe(head("giving"));
    expect(isOpen("giving")).toBe(true);
  });

  // A click on a gap between its screens moves the focus to <main tabindex="-1">, which holds the
  // whole nav. That is not the keyboard leaving the drop down.
  it("stays open when focus goes to something that holds it, as a near miss inside it does", async () => {
    await signIn();
    head("content").click();
    link("ball").focus();
    el("admin-main").focus();
    expect(isOpen("content")).toBe(true);
  });

  // Narrowed to a phone's width, the heads are hidden: nothing may be left open behind them. One
  // listener for that width, the phone menu's, does both jobs (a second would be a second answer).
  it("closes when the screen narrows to a phone's width, through the phone menu's one listener", async () => {
    const listeners: Array<(e: { matches: boolean }) => void> = [];
    (window as unknown as { matchMedia: unknown }).matchMedia = (q: string) => ({
      matches: false,
      media: q,
      addEventListener: (_t: string, fn: (e: { matches: boolean }) => void) => {
        if (q === "(max-width:860px)") listeners.push(fn);
      },
    });
    document.body.innerHTML = bodyHtml;
    // eslint-disable-next-line no-eval
    (0, eval)(appSrc);
    await signIn();
    expect(listeners).toHaveLength(1);
    head("content").click();
    expect(isOpen("content")).toBe(true);
    listeners[0]({ matches: true });
    expect(openGroups()).toEqual([]);
  });

  it("does not open to a finger's hover, which is a tap, so a tap opens it and a second tap closes it", async () => {
    hoverMouse = false;
    await signIn();
    group("giving").dispatchEvent(new MouseEvent("mouseenter"));
    await new Promise((r) => setTimeout(r, 140));
    expect(openGroups()).toEqual([]);
    head("giving").click();
    expect(isOpen("giving")).toBe(true);
    head("giving").click();
    expect(isOpen("giving")).toBe(false);
  });
});

describe("the stylesheet", () => {
  // Exactly the phone menu's width turned round. As (min-width:861px) a window 860.5px wide (a zoom,
  // or Windows display scaling) matched neither, and the whole menu opened out over the page.
  const WIDE = "@media not all and (max-width:860px)";
  const wide = () => {
    const at = css.indexOf(WIDE);
    return at === -1 ? "" : css.slice(at, css.indexOf("\n}", at));
  };
  const phone = () => {
    const at = css.indexOf("@media (max-width:860px)");
    return css.slice(at, css.indexOf("\n}", at));
  };

  it("has one block for the banner, at every width the phone menu's does not cover", () => {
    expect(css.indexOf(WIDE)).toBeGreaterThan(-1);
    expect(css).not.toMatch(/@media \(min-width:861px\)/);
  });

  // .admin-nav ul is the more specific selector, and set the drop down's padding to 0 unseen.
  it("pads the drop down, wide enough that a screen's name and its New stay on one line", () => {
    expect(wide()).toMatch(/#adminNavList \.admin-nav-panel\{[^}]*padding:8px/);
    expect(wide()).toMatch(/#adminNavList \.admin-nav-panel\{[^}]*min-width:260px/);
  });

  it("opens the last group's drop down to its left, so it cannot hang off the screen, and lines up the first's", () => {
    expect(wide()).toMatch(/#adminNavList > \.admin-nav-group:last-child \.admin-nav-panel\{[^}]*left:auto[^}]*right:0/);
    expect(wide()).toMatch(/#adminNavList > \.admin-nav-group:first-child \.admin-nav-panel\{[^}]*left:-14px/);
  });

  it("spaces the phone menu as it was: 6px under each label, the screens not inset", () => {
    expect(phone()).toMatch(/\.admin-nav\.is-open \.admin-nav-panel\{[^}]*margin-top:6px/);
    expect(phone()).toMatch(/\.admin-nav-group\{flex-basis:100%;[^}]*padding:10px 0 0/);
  });

  // The banner is the one pinned bar, the height the top bar was, so everything already pinned under
  // 60px (the Festive Ball's sections, the newsletter's composer bar) fits under it as it was.
  it("pins the banner at the top, 60px tall, and lets the top bar scroll away", () => {
    expect(css).toMatch(/\n\.admin-topbar\{(?![^}]*position:sticky)[^}]*\}/);
    expect(wide()).toMatch(/\.admin-nav\{[^}]*position:sticky[^}]*top:0/);
    expect(wide()).toMatch(/#adminNavList\{[^}]*min-height:59px/);
  });

  it("gives the content the width the side menu had, up to 1280px", () => {
    expect(css).toMatch(/\n\.admin-body-grid\{display:block\}/);
    expect(css).toMatch(/\n\.admin-content\{[^}]*max-width:1280px/);
  });

  // TASK-443's restorableView reads a link with no offsetParent as a screen your permissions hide, and
  // display:none gives every link inside it none: a refresh would land on the Overview.
  it("hides a closed drop down with visibility, never display:none", () => {
    expect(wide()).toMatch(/\.admin-nav-panel\{[^}]*visibility:hidden/);
    expect(wide()).not.toMatch(/\.admin-nav-panel\{[^}]*display:none/);
    expect(wide()).toMatch(/\.admin-nav-group\.is-open \.admin-nav-panel\{[^}]*visibility:visible/);
  });

  it("marks the group holding the screen on view", () => {
    expect(wide()).toMatch(/\.admin-nav-group:has\(\.admin-nav-link\.is-active\) \.admin-nav-grouphead\{/);
  });

  it("keeps the phone menu as it was: the labels, not the heads", () => {
    expect(phone()).toMatch(/\.admin-nav-grouphead\{display:none\}/);
    expect(wide()).toMatch(/\.admin-nav-grouplabel\{display:none\}/);
  });
});
