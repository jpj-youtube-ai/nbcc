/* eslint-disable */
// The 2026 feedback survey at /feedback (docs/superpowers/specs/2026-12-10-feedback-survey-design.md):
// one row per response sent.
//
// Anonymity is kept by what this table can hold. An anonymous response stores no name, email, phone,
// organisation, invitation or time: only the UK date it was sent (answered_on), never a timestamp, and
// never an IP address or device. The route blanks every contact column before saving when the person
// chose to stay anonymous; the CHECK below makes the database refuse it even if the code ever did not.
// Newsletter sign ups from the survey go to the newsletter list (consent_source 'feedback') and are never
// linked to a response.
//
// Additive: a new table, and the newsletter's consent check widened to take 'feedback' (older code
// never writes it).

exports.up = (pgm) => {
  pgm.createTable(
    "feedback_responses",
    {
      id: "id",
      answered_on: { type: "date", notNull: true, default: pgm.func("(now() AT TIME ZONE 'Europe/London')::date") },
      roles: { type: "text[]", notNull: true },
      role_other: { type: "text" },
      anonymous: { type: "boolean", notNull: true },
      name: { type: "text" },
      email: { type: "text" },
      phone: { type: "text" },
      organisation: { type: "text" },
      talk_how: { type: "text[]", notNull: true, default: "{}" },
      talk_when: { type: "text[]", notNull: true, default: "{}" },
      // Every other answer, keyed by question id (see assets/js/feedback.js for the questions).
      answers: { type: "jsonb", notNull: true, default: "{}" },
      // E1: the idea ids picked, at most three.
      ideas: { type: "text[]", notNull: true, default: "{}" },
      // G1: may we quote them without their name? Only a yes lets staff tick a response as quotable.
      may_quote: { type: "boolean", notNull: true, default: false },
      quotable: { type: "boolean", notNull: true, default: false },
      // Where they came from: hall, invite, social, website or newsletter (null when not given).
      src: { type: "text" },
      // A referrer who asked to hear more about HERE ALL YEAR and can be contacted.
      here_all_year_follow_up: { type: "boolean", notNull: true, default: false },
      // The invitation a CONTACTABLE response came from (the invitations table arrives with the admin).
      invitation_id: { type: "integer" },
      follow_up_status: { type: "text" },
      follow_up_notes: { type: "text" },
    },
    { comment: "One response to the 2026 feedback survey at /feedback. Anonymous rows hold no contact details and no time." },
  );
  pgm.addConstraint("feedback_responses", "feedback_responses_anonymous_holds_nobody", {
    check:
      "NOT anonymous OR (name IS NULL AND email IS NULL AND phone IS NULL AND organisation IS NULL AND invitation_id IS NULL AND talk_how = '{}' AND talk_when = '{}' AND NOT here_all_year_follow_up AND follow_up_status IS NULL)",
  });
  pgm.addConstraint("feedback_responses", "feedback_responses_quotable_needs_yes", { check: "may_quote OR NOT quotable" });
  pgm.addConstraint("feedback_responses", "feedback_responses_src_known", {
    check: "src IS NULL OR src IN ('hall', 'invite', 'social', 'website', 'newsletter')",
  });
  pgm.createIndex("feedback_responses", "answered_on");

  pgm.dropConstraint("list_subscribers", "list_subscribers_consent_source_check");
  pgm.addConstraint("list_subscribers", "list_subscribers_consent_source_check", {
    check: "consent_source IN ('footer', 'import', 'admin', 'fundraise', 'elf', 'workshop', 'feedback')",
  });
};

exports.down = (pgm) => {
  // Back to the narrower set: only safe while no row says 'feedback' (down is never run on production).
  pgm.dropConstraint("list_subscribers", "list_subscribers_consent_source_check");
  pgm.addConstraint("list_subscribers", "list_subscribers_consent_source_check", {
    check: "consent_source IN ('footer', 'import', 'admin', 'fundraise', 'elf', 'workshop')",
  });
  pgm.dropTable("feedback_responses");
};
