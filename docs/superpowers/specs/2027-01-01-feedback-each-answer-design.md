# Feedback: each answer in full, one at a time (TASK-660)

Admin > Content > Feedback, the fourth part. It replaces All answers (a list of cards that opened one
at a time) from `2026-12-29-feedback-admin-design.md`. Summary, To contact and Quotes are unchanged.

## Why

Jaimie asked for the survey's responses to read the way Microsoft Forms and Google Forms show them:
one response at a time, scrolling all the way through it, then on to the next, and able to narrow
down by who they are, keeping the summary as it is. The key thing was to see absolutely every answer
somebody gave, including what the Summary shows. All answers missed some: it left out their roles
and how they heard, dropped questions they skipped, and never showed the quote question, the date
or their follow up.

## What it does

- **The top line:** Previous, "Response 7 of 43", Next, and a Jump to list of every response in the
  current filter (name or Anonymous, and the date). The left and right arrow keys move too, while the
  part is showing and focus is not in a field or on the bar of parts. The same Previous, "Response N
  of M" and Next sit at the foot of the response too. Pressing either pair goes straight (no smooth
  scroll) to the top of the new response, with focus on its heading; a screen reader hears where
  they are.
- **The response in full**, growing the page (nothing scrolls inside a box):
  - Who they are: name (or Anonymous), organisation, their roles, their own words for who they are,
    when they answered, how they heard ("Not known" when the link had no source), email, phone, how
    and when they like to talk, and whether we may quote them.
  - Every question of the survey in its own order and wording (`window.NbccSurvey`), including each
    row of a rated grid, the visit question, the quote question and every follow-on comment. A skipped
    question reads "No answer", quieter than the answers. Scores read as the Summary words them: "5 out
    of 5 (Brilliant)", "3 out of 5", or "Haven't used it".
  - Their follow up for named people: Waiting or Contacted, whether they asked about HERE ALL YEAR,
    and our notes, read only. An editor gets "Open in To contact", which goes to their card there.
    Anonymous responses have none of this, by design.
- **Filters** above the top line, with a count ("12 of 43 match"): kind of person (the Summary's own
  list, and shared with it), named or anonymous, how they heard, wants to be contacted, and a search
  of name and organisation. A change keeps the response showing if it still matches, otherwise goes
  to the first match. Nothing matching says so, with a button to clear the filters. Signing out
  forgets them.

## Changed from the approved design, and why

- **A part meant for other roles** (for example "About being a drop off point" for a volunteer) says
  "Not asked. This part was for other people." instead of listing a dozen questions as "No answer".
  They were never shown those questions, so "No answer" would suggest they skipped them. If anything
  was answered in such a part, the whole part shows.
- **May we quote them** reads "Yes", or "No, or left blank": the survey saves only whether they said
  yes, so a skipped question and a No look the same in the database.

## Left out

- The newsletter tick is never shown per person: sign ups stay apart from answers on purpose.
- The Summary and Quotes privacy rules are as they were.
- No editing here: notes and Contacted stay in To contact.

Tests: `test/unit/admin-feedback-each.test.ts` (the screen) and
`test/unit/admin-feedback-contract.test.ts` (the real GET handler's answer on the screen).
