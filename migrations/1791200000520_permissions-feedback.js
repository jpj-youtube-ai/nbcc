/* eslint-disable camelcase */

// Admin > Content > Feedback (docs/superpowers/specs/2026-12-29-feedback-admin-design.md) is for two
// people by name, Jaimie and Jon. More accounts than theirs hold the admin role, so the "feedback"
// section is the first that no role carries (roleToPermissions gives none to everybody), and this gives
// it to their two accounts.
//
// effectivePermissions treats a saved matrix as the whole of a person's access, and somebody with no
// saved matrix takes their role's defaults. So, in order:
//   1. the two, where they have no saved matrix, get a complete one: everything the admin role gives
//      them today, and feedback;
//   2. the two, where they have one, get feedback added to it;
//   3. everybody else with a saved matrix gets it named as none, so their Team page is complete.
// Anybody else without a saved matrix is untouched: their role's default is already none.
//
// Additive: no access is taken away and no table changes. Each account given or named is recorded in
// audit_log as admin_user.permissions_backfilled.

const THE_TWO = "('jaimie.wakefield@nbcc.scot', 'jon@nbcc.scot')";

// Every section as it stands today. A section added later brings its own migration, as always.
const EVERY_SECTION = [
  "overview", "search", "donations", "claims", "gasds", "subscriptions", "stories", "ticker", "ball",
  "events", "fundraising", "contact", "newsletter", "thank-you", "audit", "email-audit", "site",
  "outreach", "business-supporters", "analytics", "red-bag", "elf", "feedback", "team"
];

const recorded = (update) => `
    WITH given AS (
      ${update}
      RETURNING id, permissions->>'feedback' AS level
    )
    INSERT INTO audit_log (actor, action, entity, entity_id, data)
    SELECT 'migration:feedback-admin', 'admin_user.permissions_backfilled', 'user', id,
           jsonb_build_object('section', 'feedback', 'level', level)
      FROM given
  `;

exports.up = (pgm) => {
  const everything = JSON.stringify(Object.fromEntries(EVERY_SECTION.map((s) => [s, "edit"])));
  pgm.sql(recorded(`
      UPDATE users
         SET permissions = '${everything}'::jsonb
       WHERE lower(email) IN ${THE_TWO}
         AND role = 'admin'
         AND (permissions IS NULL OR permissions = '{}'::jsonb)`));
  pgm.sql(recorded(`
      UPDATE users
         SET permissions = permissions || jsonb_build_object(
               'feedback', CASE WHEN lower(email) IN ${THE_TWO} THEN 'edit' ELSE 'none' END)
       WHERE permissions IS NOT NULL
         AND permissions <> '{}'::jsonb
         AND NOT (permissions ? 'feedback')`));
};

// Deliberately does nothing, like the other backfills: once the screen exists, a saved matrix naming it
// may be somebody's choice. To take access away, use Team > Manage access.
exports.down = () => {};
