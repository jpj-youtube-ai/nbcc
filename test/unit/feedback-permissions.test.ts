import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { SECTIONS, can, effectivePermissions, roleToPermissions, type Section } from "../../src/admin/permissions";

// Admin > Content > Feedback is for Jaimie and Jon only (docs/superpowers/specs/2026-12-29-feedback-
// admin-design.md). Five accounts hold the admin role, so unlike every other section this one never
// arrives with a role: the migration gives it to two accounts by name, and nobody else has it until it
// is given on Team > Manage access.

const ROOT = resolve(__dirname, "../..");
const FILE = "1791200000520_permissions-feedback.js";
const SECTION = "feedback" as Section;
const source = () =>
  readFileSync(resolve(ROOT, "migrations", FILE), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

describe("the feedback section", () => {
  it("is one of the admin's sections, just before Team", () => {
    expect(SECTIONS).toContain(SECTION);
    expect(SECTIONS.indexOf(SECTION)).toBe(SECTIONS.indexOf("team") - 1);
  });

  it.each(["admin", "editor", "viewer", "nobody has heard of this role"])("is not given by role: %s", (role) => {
    expect(can(roleToPermissions(role), SECTION, "view")).toBe(false);
    expect(can(roleToPermissions(role), SECTION, "edit")).toBe(false);
  });

  it("leaves an admin every other section, as before", () => {
    const perms = roleToPermissions("admin");
    for (const s of SECTIONS) if (s !== SECTION) expect(perms[s], s).toBe("edit");
  });

  it("can be given to a person", () => {
    expect(can(effectivePermissions({ role: "admin", permissions: { feedback: "edit" } }), SECTION, "edit")).toBe(true);
    expect(can(effectivePermissions({ role: "viewer", permissions: { feedback: "view" } }), SECTION, "edit")).toBe(false);
  });
});

describe("the migration that gives it to two people", () => {
  it("names their accounts and no others", () => {
    const emails = new Set(source().match(/[\w.]+@[\w.]+/g));
    expect([...emails].sort()).toEqual(["jaimie.wakefield@nbcc.scot", "jon@nbcc.scot"]);
  });

  it("adds the section only where a saved matrix lacks it", () => {
    expect(source()).toContain("NOT (permissions ? 'feedback')");
  });

  // Somebody whose access was never edited has no saved matrix and takes their role's defaults, which
  // do not carry this section. So the two get a complete matrix, or they would gain one section and
  // lose the rest.
  it("gives the two a complete matrix, every section on edit, when they had none saved", () => {
    const full = source().match(/const EVERY_SECTION = \[([\s\S]*?)\];/);
    const listed = full![1].split(",").map((s) => s.trim().replace(/"/g, "")).filter(Boolean);
    expect(listed).toEqual(expect.arrayContaining(["overview", "donations", "email-audit", "elf", "feedback", "team"]));
    // Every section that exists before any added later, in the same order.
    expect(listed).toEqual([...SECTIONS].slice(0, SECTIONS.length).filter((s) => listed.includes(s)));
    expect(listed).toHaveLength(24);
  });

  it("only fills in a whole matrix for an account that holds the admin role", () => {
    expect(source()).toMatch(/role = 'admin'[\s\S]*permissions IS NULL OR permissions = '\{\}'::jsonb/);
  });

  it("is written in the audit log, and changes no table", () => {
    expect(source()).toContain("INSERT INTO audit_log");
    expect(source()).toContain("'admin_user.permissions_backfilled'");
    expect(source()).not.toMatch(/dropColumn|dropTable|alterColumn|renameColumn|createTable/);
  });

  it("sorts after the survey's own table", () => {
    const all = readdirSync(resolve(ROOT, "migrations")).filter((f) => f.endsWith(".js")).sort();
    expect(all.indexOf(FILE)).toBeGreaterThan(all.indexOf("1791200000510_feedback-survey.js"));
  });
});
