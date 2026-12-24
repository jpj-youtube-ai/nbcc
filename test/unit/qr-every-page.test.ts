import { describe, it, expect } from "vitest";
import { LINKABLE_PAGES, PRIVATE_PAGES, SITE_PAGES, renderSitemapTree, renderSitemapXml } from "../../src/site/pages";
import { labelQrScans, qrRows, ALL_GATES_OPEN } from "../../src/site/qr";
import { destinationTitle, isDestination, namedTarget, qrDestinations } from "../../src/site/qr-named";

// TASK-657 (Jaimie, 24 December 2026): the feedback survey could not be chosen in Admin > QR codes,
// because the list was the public site map and the survey is kept off that. Every page a person can be
// sent a link to is offered now, on the site map or not.
const SHUT = { ballOpen: false, eventsOn: false, fundraisingOn: false, elfOn: false };

describe("the pages a QR code or tracked link can go to", () => {
  it("offers the feedback survey, live, by name", () => {
    expect(qrDestinations(LINKABLE_PAGES, SHUT).find((d) => d.value === "/feedback")).toEqual({
      value: "/feedback", title: "Feedback survey 2026", group: "page", live: true,
    });
    expect(isDestination("/feedback", LINKABLE_PAGES)).toBe(true);
    expect(destinationTitle("/feedback", LINKABLE_PAGES)).toBe("Feedback survey 2026");
    expect(namedTarget("/feedback", 12)).toBe("https://nbcc.scot/feedback?utm_medium=qr&utm_campaign=c12");
  });

  it("offers the other pages that are off the site map too, after the site's own", () => {
    const paths = qrRows(LINKABLE_PAGES, ALL_GATES_OPEN).map((r) => r.path);
    const own = qrRows(SITE_PAGES, ALL_GATES_OPEN).map((r) => r.path);
    expect(paths.slice(0, own.length)).toEqual(own);
    expect(paths.slice(own.length).sort()).toEqual(["/feedback", "/fundraise/sponsor-form", "/sitemap", "/workshop"]);
    expect(new Set(paths).size).toBe(paths.length);
  });

  it("never misses a new unlisted page, unless it only forwards to another", () => {
    const paths = LINKABLE_PAGES.map((p) => p.path);
    for (const p of PRIVATE_PAGES.filter((x) => x.reach === "unlisted" && !x.forwards)) expect(paths).toContain(p.path);
    expect(paths).not.toContain("/bag"); // the Ball is over: it goes to Fill a Red Bag
  });

  it("never offers a staff page, or one made for a single person's own link", () => {
    for (const p of PRIVATE_PAGES.filter((x) => x.reach !== "unlisted")) expect(isDestination(p.path, LINKABLE_PAGES), p.path).toBe(false);
  });

  it("marks the sponsor form not live while fundraising is off", () => {
    const live = (on: boolean) => qrRows(LINKABLE_PAGES, { ...SHUT, fundraisingOn: on }).find((r) => r.path === "/fundraise/sponsor-form")?.live;
    expect(live(false)).toBe(false);
    expect(live(true)).toBe(true);
  });

  it("names a scan of the survey's own code in Analytics", () => {
    expect(labelQrScans([{ campaign: "feedback", visits: 3 }], LINKABLE_PAGES)).toEqual([{ label: "Feedback survey 2026", visits: 3 }]);
  });

  it("keeps the survey off the public site map and away from search engines", () => {
    expect(renderSitemapTree(SITE_PAGES, true, true, true, true)).not.toContain("/feedback");
    expect(renderSitemapXml(SITE_PAGES, "https://nbcc.scot", new Map([["/feedback", true]]), true, true, true, true)).not.toContain("/feedback");
  });
});
