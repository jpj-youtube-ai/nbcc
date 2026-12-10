const { When, Then, AfterAll } = require("@cucumber/cucumber");
const assert = require("node:assert/strict");
const { Pool } = require("pg");
const { randomBytes } = require("node:crypto");

// Steps for feedback.feature (docs/superpowers/specs/2026-12-10-feedback-survey-design.md). Every name
// and address here is invented. Each response carries its own made up marker so the step can find it.
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const BASE_URL = process.env.BASE_URL || "http://localhost:3000";
const token = () => randomBytes(5).toString("hex");

async function send(world, body) {
  world.feedbackMarker = `marker ${token()}`;
  body.answers = { ...(body.answers || {}), worked_well: world.feedbackMarker };
  const res = await fetch(`${BASE_URL}/api/feedback`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  world.feedbackStatus = res.status;
}
const row = async (marker) =>
  (await pool.query("SELECT * FROM feedback_responses WHERE answers->>'worked_well' = $1", [marker])).rows;

When("somebody sends the survey anonymously, having typed their name, and ticks the newsletter box", async function () {
  this.feedbackEmail = `robin.${token()}@example.com`;
  await send(this, {
    roles: ["donor"], over16: "yes", anonymous: "anonymous", src: "hall",
    contact: { name: "Robin Example", email: "robin@example.com" },
    newsletter: true, newsletterEmail: this.feedbackEmail,
  });
});

When("a referrer happy to be contacted sends the survey asking to hear more about HERE ALL YEAR", async function () {
  await send(this, {
    roles: ["referrer_school"], over16: "yes", anonymous: "contact",
    contact: { name: "Robin Example", email: `robin.${token()}@example.com`, organisation: "Example Primary", how: ["phone"] },
    answers: { ref_hay: "tell_me_more" },
  });
});

When("somebody opens the survey page", async function () {
  const res = await fetch(`${BASE_URL}/feedback`);
  this.feedbackStatus = res.status;
  this.feedbackHtml = await res.text();
});

Then("the survey answers {int}", function (status) {
  assert.equal(this.feedbackStatus, status);
});

Then("the response is saved as anonymous with no name, email or time", async function () {
  const rows = await row(this.feedbackMarker);
  assert.equal(rows.length, 1);
  const r = rows[0];
  assert.equal(r.anonymous, true);
  assert.equal(r.name, null);
  assert.equal(r.email, null);
  assert.equal(r.src, "hall");
  assert.ok(!Object.keys(r).some((k) => /created_at|time|ip/.test(k)), "no time or address column");
  assert.ok(!JSON.stringify(r).includes(this.feedbackEmail), "the newsletter address is not on the response");
});

Then("the newsletter address is on the newsletter list, signed up through the survey", async function () {
  const { rows } = await pool.query(
    `SELECT s.consent_source FROM list_subscribers s JOIN subscriber_lists l ON l.id = s.list_id
      WHERE l.slug = 'newsletter' AND s.email = $1`,
    [this.feedbackEmail],
  );
  assert.equal(rows.length, 1);
  assert.equal(rows[0].consent_source, "feedback");
});

Then("the response is saved with their name and flagged for a HERE ALL YEAR follow up", async function () {
  const rows = await row(this.feedbackMarker);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].name, "Robin Example");
  assert.equal(rows[0].organisation, "Example Primary");
  assert.equal(rows[0].here_all_year_follow_up, true);
  assert.equal(rows[0].follow_up_status, "to_contact");
});

Then("saving an anonymous response with a name is refused by the database", async function () {
  await assert.rejects(
    pool.query("INSERT INTO feedback_responses (roles, anonymous, name) VALUES ('{donor}', true, 'Robin Example')"),
    /feedback_responses_anonymous_holds_nobody/,
  );
});

Then("the survey page asks search engines not to list it", function () {
  assert.ok(this.feedbackHtml.includes('<meta name="robots" content="noindex" />'));
});

AfterAll(async function () {
  await pool.end();
});
