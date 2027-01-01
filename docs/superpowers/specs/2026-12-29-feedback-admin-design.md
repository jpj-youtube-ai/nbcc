# Admin Feedback area

The 2026 feedback survey (`2026-12-10-feedback-survey-design.md`) saves every response, but until now
nothing in the admin showed them, and nobody could see that somebody had asked to be contacted.
Jaimie agreed this area on 29 December 2026: build it and put it live once checked; tell us about
people waiting with a number in the admin only, no extra emails.

## What it does

Admin > Content > Feedback, for Jaimie and Jon only. Four parts:

1. **Summary.** How many answered, who they are and where they came from; every question with its
   average or its counts; the ideas for 2027 ranked; the comments under each question, without names.
   Can be narrowed to one role.
2. **To contact.** Everyone who said we may get in touch: how and when they prefer, whether they asked
   about HERE ALL YEAR, a box for notes, and a button to tick each off. Ticked off people move to
   the end and can be put back.
3. **Quotes.** Only comments from people who said yes to being quoted, never with a name, an
   organisation or their own words for who they are. A star keeps the ones worth using.
4. **All answers.** Each response in full, newest first. (Replaced by **Each answer** in TASK-660: see `2027-01-01-feedback-each-answer-design.md`.)

A **Download a spreadsheet** button gives every response as one row, made in the browser from what
is already on the screen, with cells that would run as formulas made safe.

The menu shows how many people are waiting beside Feedback, on the group's heading and on the
phone's Menu button.

## Choices

- **Access is given by name.** Five accounts hold the admin role, so "admins only" would not be Jaimie
  and Jon only. The new section `feedback` is the first that the admin role does NOT carry: every
  role's default is none, and the migration gives edit to their two accounts. As with every section,
  somebody who may edit Team could still give it to someone; the Team screen shows it and the audit
  log records it. Considered: admins by role (wrong people), and names checked in code (could not be
  changed without a release).
- **Anonymous stays anonymous.** The table holds nothing about an anonymous person. The server refuses
  a follow up status or notes on one, so nobody can write down who they think it was.
- **The wording comes from the survey's own script** (`assets/js/feedback.js`), so the admin can never
  show a question differently from how it was asked.
- **The summary is worked out in the browser** from the same responses, so the numbers always agree
  with the answers below them. A few hundred responses at most.
- **Newsletter sign ups are a count only.** They are kept apart from the answers on purpose.
- **The audit log** says that a follow up, a note or a quote changed and by whom, never who the person
  is or what the note says.

## Not in this piece

Invitations and reminders by email, and deleting a response.
