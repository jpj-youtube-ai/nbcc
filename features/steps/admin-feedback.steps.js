const { Given, When, Then, AfterAll } = require("@cucumber/cucumber");
const assert = require("node:assert/strict");
const { Pool } = require("pg");

// Steps for admin-feedback.feature (docs/superpowers/specs/2026-12-29-feedback-admin-design.md). Every
// person here is invented. The staff come from the shared @admin steps.
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const BASE_URL = process.env.BASE_URL || "http://localhost:3000";
const PASSWORD = "fb-pw-123";

async function post(path, body) {
  const res = await fetch(`${BASE_URL}${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  return res.json().catch(() => ({}));
}
async function login(email) {
  const first = await post("/api/admin/login", { email, password: PASSWORD });
  if (first.token) return first.token;
  const second = first.devCode ? await post("/api/admin/login/2fa", { email, code: first.devCode }) : {};
  if (second.token) return second.token;
  throw new Error(`could not sign in as ${email}: ${JSON.stringify(first)}`);
}
// One sign-in per person per scenario: each one mints and spends a code.
async function call(world, method, path, email, body) {
  world.fbTokens = world.fbTokens || {};
  if (email && !world.fbTokens[email]) world.fbTokens[email] = await login(email);
  const headers = { "Content-Type": "application/json" };
  if (email) headers.Authorization = `Bearer ${world.fbTokens[email]}`;
  const res = await fetch(`${BASE_URL}${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
  world.fbStatus = res.status;
  world.fbBody = await res.json().catch(() => ({}));
}
const change = (world, email, body) => call(world, "PATCH", `/api/admin/feedback/${world.fbId}`, email, body);
const saved = async (id) => (await pool.query("SELECT * FROM feedback_responses WHERE id = $1", [id])).rows[0];

Given("{string} has been given Feedback", async function (email) {
  await pool.query("UPDATE users SET permissions = '{\"overview\":\"view\",\"feedback\":\"edit\"}'::jsonb WHERE email = $1", [email]);
});

Given("a survey answer from somebody happy to be contacted", async function () {
  const { rows } = await pool.query(
    `INSERT INTO feedback_responses (roles, anonymous, name, email, answers, may_quote, follow_up_status)
     VALUES ('{volunteer}', false, 'Robin Example', 'robin@example.com', '{"overall":5}', true, 'to_contact') RETURNING id`,
  );
  this.fbId = rows[0].id;
});

Given("an anonymous survey answer that may not be quoted", async function () {
  const { rows } = await pool.query("INSERT INTO feedback_responses (roles, anonymous, answers) VALUES ('{donor}', true, '{\"overall\":4}') RETURNING id");
  this.fbId = rows[0].id;
});

When("I ask for the survey answers without a session", async function () {
  await call(this, "GET", "/api/admin/feedback", null);
});
When("{string} asks for the survey answers", async function (email) {
  await call(this, "GET", "/api/admin/feedback", email);
});
When("{string} saves the notes {string} on that answer", async function (email, notes) {
  await change(this, email, { notes });
});
When("{string} ticks that answer off", async function (email) {
  await call(this, "GET", "/api/admin/feedback/waiting", email);
  this.fbWaiting = this.fbBody.waiting;
  this.fbWho = email;
  await change(this, email, { status: "contacted" });
});
When("{string} keeps that answer as a quote", async function (email) {
  await change(this, email, { quotable: true });
});

Then("the feedback answer is {int}", function (status) {
  assert.equal(this.fbStatus, status);
});
Then("that survey answer is in the list, waiting to be contacted", function () {
  const found = (this.fbBody.responses || []).find((r) => r.id === this.fbId);
  assert.ok(found, "the answer is in the list");
  assert.equal(found.name, "Robin Example");
  assert.equal(found.followUpStatus, "to_contact");
  assert.match(found.answeredOn, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(this.fbBody.mayEdit, true);
});
Then("one fewer person is waiting to be contacted", async function () {
  await call(this, "GET", "/api/admin/feedback/waiting", this.fbWho);
  assert.equal(this.fbBody.waiting, this.fbWaiting - 1);
});
Then("the answer is saved as contacted with the notes {string}", async function (notes) {
  const row = await saved(this.fbId);
  assert.equal(row.follow_up_status, "contacted");
  assert.equal(row.follow_up_notes, notes);
});
Then("the audit log has the change without the name or the notes", async function () {
  const { rows } = await pool.query("SELECT action, data FROM audit_log WHERE entity = 'feedback_response' AND entity_id = $1 ORDER BY id", [this.fbId]);
  assert.deepEqual(rows.map((r) => r.action), ["feedback.notes", "feedback.follow_up"]);
  assert.ok(!JSON.stringify(rows).includes("Robin"));
});

AfterAll(async function () {
  await pool.end();
});
