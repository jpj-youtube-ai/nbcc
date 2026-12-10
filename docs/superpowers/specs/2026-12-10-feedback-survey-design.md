# The 2026 feedback survey: design

Jaimie's brief (10 December 2026), "Build brief: the NBCC 2026 feedback survey on nbcc.scot", asks
for a public survey at nbcc.scot/feedback, a Feedback area in the admin for Jaimie and Jon
(invitations, reminders, responses, summary, follow ups, newsletter sign ups), invitation and reminder
emails, and an A4 QR poster for the hall. Jaimie said "just skip to the survey", so this first piece
is the public survey only. The admin area, the emails and the poster follow.

## Why

2027 is NBCC's tenth year. A lot was new in 2026. The survey gathers honest, wide views from everyone
involved, especially what could be better, to confirm or redirect the ideas for 2027. It must be warm,
light on time, and must keep its promise to anonymous people.

## What is built

- One page, `feedback.html`, using the brief's wording. People tick their roles (A1), say they are 16
  or over (A2) and choose anonymous or contactable (A3). Then the core questions (B), one section per
  role ticked (C1 to C8), the Elves' Workshop visit section after a yes to A4 (D), ideas for 2027 (E)
  drawn from every role ticked, staying in touch (F) and before you send (G).
- Answers kept in the browser as people go; cleared once sent. Only the questions on show are sent.
- A part counter under the fixed banner. Phone first, big tap targets, every group a fieldset with a
  legend, errors beside the box they belong to.
- Thank you screen in two versions (anonymous, contactable) and the story box; the closed message after
  11:59pm on Friday 5th February 2027.
- `src` recorded (hall, invite, social, website, newsletter).

## Anonymity (brief section 5)

- Anonymous: no name, email, phone, organisation, invitation, time, IP address or device stored. Only
  the UK date. The page sends no contact details; the server drops them anyway; a database CHECK
  refuses them.
- The newsletter sign up goes to the newsletter list as its own record (consent_source `feedback`)
  and is never linked to the answers.
- Contactable responses keep their contact details and start at follow up status "to contact"; a
  contactable referrer who picks "No, tell me more" about HERE ALL YEAR is flagged.

## Calls made (Jaimie can change any)

- A2 is a Yes / No question rather than a single tick box, so "No" can show the under 16 message.
- Elf Detective School is left out of C7's event list: it was cancelled and did not run.
- "Drop off" is written without a dash, the site's own copy rule.
- Scales show words at each end: "Not great" to "Brilliant" (B1, and other "how was it" scales),
  "Not well" to "Really well" (B4), "Not easy" to "Very easy" (ease questions).
- A short note appears for an anonymous referrer who picks "No, tell me more", saying how to hear more.
- When three ideas (or three "more of" choices) are picked, the rest are held back with a line saying
  to untick one first.
- Rate limit 30 an hour per connection, enough for a hall full of elves on one wifi.

## Not built yet

The admin Feedback area, invitation links (`invite` codes, pre-ticked roles and pre-filled contact
details), the emails and reminders, and the A4 QR poster. The emails' sender and reply-to addresses are
still Jaimie's to choose.
