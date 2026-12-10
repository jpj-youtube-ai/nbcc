import { describe, it, expect } from "vitest";
import { readdirSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import {
  BACKUP_DATABASES,
  BACKUP_TABLE_DATA_LEFT_OUT,
  tablesIn,
  expectedTableCount,
  dumpArgs,
  csvTables,
} from "../../src/backup/plan";
import { tinyJpeg } from "./fixtures/tiny-jpeg";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

// TASK-423. This file exists because of a near miss.
//
// NBCC does not have one database, it has THREE. The main charity database, plus two deliberately
// isolated ones so the public "My Story" form and the contact form can never read or write donor
// data (STORIES_DATABASE_URL / CONTACT_DATABASE_URL in src/config/schema.ts). The obvious way to
// write a backup — pg_dump $DATABASE_URL — captures 42 of the 44 tables and silently drops every
// story submission and every contact enquiry. It would have produced a file of plausible size,
// passed any test that only counted its own output, and been discovered during a restore.
//
// So the truth here is not a hand-written list. It is the migration directories on disk. Add a
// fourth database and this fails until the backup knows about it.

describe("the backup plan covers every database that exists", () => {
  it("names all three databases", () => {
    expect(BACKUP_DATABASES.map((d) => d.configKey).sort()).toEqual([
      "CONTACT_DATABASE_URL",
      "DATABASE_URL",
      "STORIES_DATABASE_URL",
    ]);
  });

  it("has no migration directory it does not back up", () => {
    const onDisk = readdirSync(ROOT)
      .filter((n) => n === "migrations" || n.startsWith("migrations-"))
      .filter((n) => existsSync(resolve(ROOT, n)))
      .sort();
    expect(BACKUP_DATABASES.map((d) => d.migrationsDir).sort()).toEqual(onDisk);
  });

  it("gives every database a distinct folder name inside the archive", () => {
    const labels = BACKUP_DATABASES.map((d) => d.label);
    expect(new Set(labels).size).toBe(labels.length);
  });
});

describe("knowing how many tables to expect", () => {
  // A dump that yielded three tables when 44 exist must abort before it overwrites a good backup.
  // 47 since TASK-453 added events, event_images and events_settings; 48 since TASK-464 added
  // ball_report_sends; 49 since TASK-475 added erased_stories to the stories database; 50 since
  // TASK-478 added admin_seen; 54 since TASK-479 added the four site analytics tables; 55 since
  // TASK-491 added business_supporter_calls; 60 since TASK-493 added the five community fundraising
  // tables; 62 since TASK-501 added the private area's sign in codes and sessions; 64 since TASK-503
  // added the fundraising invites and the calls made to fundraisers; 65 since TASK-505 added the
  // fundraising requests (posters, leaflets, buckets and tins, shout outs, someone to come along);
  // 66 since TASK-506 added the news updates organisers post to their pages; 68 since TASK-507
  // added the thank yous organisers send to their supporters, and their gifts; 69 with its address
  // level opt out list; 70 since TASK-511 added the old page links of fundraisers whose link staff
  // changed; 71 with the fundraising categories (the list the sign up form offers); 73 since TASK-515
  // added which automatic emails each fundraiser has had, and the Do it again links; 75 since team
  // pages added the people a team organiser invites, and the team organiser handovers; 76 with the
  // approved automatic email wordings (Jaimie, 2026-10-03); 77 with the impact examples (what gifts
  // could do, shown on fundraiser, event and team pages); 78 since profile pictures added the page
  // photos and round profile photos organisers send; 84 since event tickets added the six ticket
  // tables (types, settings, orders, lines, refunds, requests); 86 with sponsor pledges ("Sponsor now,
  // pay after") and when their Gift Aid declarations were made; 88 since welcome packs added each
  // page's pack and the things in it that staff have ticked; 89 with the Fill a Red Bag list's
  // versions (the draft and every list published); 90 since TASK-562 added the addresses staff
  // have removed from the Email audit's red band; 91 since the Festive Ball chase added which
  // reminders and chase lists have gone, per address and day; 93 since TASK-588 added the named QR codes
  // and their scans per day; 99 since Elf Detective School added its settings, families, detectives,
  // orders, sign in codes and sessions; 101 since invoices for donations added the invoices and
  // the bank details printed on them; 102 since Fill a Red Bag added companies' own Workshops; 103
  // since TASK-596 kept aside the monthly renewals that were recorded twice; 105 since TASK-604 kept
  // uniform payments apart from donations, and the donations moved out to them; 108 since Elf
  // Detective School's Doors added the hiding places, the other names that count for each, and their
  // clues; 110 since the Santa Sleigh added its nights (with the bucket cash) and its settings; 116
  // since Elf Detective School's game added guesses, word tries, visits, photos, photo files and the
  // practice door; 119 since the alerts plan added head elves' mobiles, the alerts sent and the claimed sends;
  // 122 since TASK-619 added the phones to notify, each person's notification settings, and how far
  // each has been told; 124 since Elf Detective School's grand prize added its entries and their
  // pictures (whose rows stay out of the dump, as photos' do); 125 since workshop drop-offs added the
  // people who left their details on the workshop tablet; 126 since the 2026 feedback survey added its
  // responses.
  it("counts 126 across the three databases", () => {
    expect(expectedTableCount(ROOT)).toBe(126);
  });

  it("finds the three tables that live outside the main database", () => {
    // TASK-475: erased_stories remembers, by fingerprint only, the stories that were erased.
    expect(tablesIn(ROOT, "migrations-stories")).toEqual(["erased_stories", "stories"]);
    expect(tablesIn(ROOT, "migrations-contact")).toEqual(["contact_enquiries"]);
  });

  it("reads the main database's tables from its migrations, including the ones easy to forget", () => {
    const main = tablesIn(ROOT, "migrations");
    // Gift Aid (six-year HMRC retention) and the suppression list (losing it means emailing
    // people who opted out) are the two whose absence would be most expensive.
    expect(main).toContain("declarations");
    expect(main).toContain("email_suppressions");
    expect(main).toContain("erasure_log");
    // TASK-453: the events the public page is built from, their pictures, and the page switch.
    expect(main).toContain("events");
    expect(main).toContain("event_images");
    expect(main).toContain("events_settings");
    // TASK-464: which Festive Ball ticket reports went out, when, and to whom.
    expect(main).toContain("ball_report_sends");
    // TASK-478: when each person last opened each admin section, behind the New pills.
    expect(main).toContain("admin_seen");
    // TASK-479: site analytics. Numbers only, but a restore without them would lose the history.
    expect(main).toContain("analytics_settings");
    expect(main).toContain("analytics_salts");
    expect(main).toContain("analytics_views");
    expect(main).toContain("analytics_clicks");
    // TASK-491: every thank you call made to a business that gives monthly.
    expect(main).toContain("business_supporter_calls");
    // TASK-493: community fundraising: the switch, the sign-ups, their waiting changes, the
    // emailed manage links and the cash paid in.
    for (const t of ["fundraising_settings", "fundraisers", "fundraiser_edits", "fundraiser_manage_tokens", "fundraiser_cash"]) {
      expect(main).toContain(t);
    }
    // TASK-501: the private area's emailed sign in codes and signed in sessions (hashes only).
    expect(main).toContain("fundraiser_sign_in_codes");
    expect(main).toContain("fundraiser_sessions");
    // TASK-503: the invites staff send (token hashes only) and the calls made to fundraisers.
    expect(main).toContain("fundraiser_invites");
    expect(main).toContain("fundraiser_calls");
    // TASK-505: what organisers asked us for, tracked to done (buckets and tins out and back).
    expect(main).toContain("fundraiser_requests");
    // TASK-506: the news updates organisers post, with their photos, which wait for staff.
    expect(main).toContain("fundraiser_updates");
    // TASK-507: the thank yous organisers send their supporters, and what happened to each email.
    expect(main).toContain("fundraiser_thanks");
    expect(main).toContain("fundraiser_thank_gifts");
    // TASK-507: who asked us to stop (Stop all emails, or thank yous off), by address.
    expect(main).toContain("email_opt_outs");
    // TASK-511: every old page link, so a QR code printed with one still reaches its page.
    expect(main).toContain("fundraiser_slug_history");
    // The fundraising categories: the list the sign up form offers, and every old one, for good.
    expect(main).toContain("fundraising_categories");
    // TASK-515: which automatic email each fundraiser has had, so none ever goes twice.
    expect(main).toContain("fundraiser_touchpoints");
    // TASK-515: the Do it again links from the year on email (token hashes only).
    expect(main).toContain("fundraiser_again_tokens");
    // Team pages: the people a team organiser added (held, invited, then deleted), and handovers.
    expect(main).toContain("team_invites");
    expect(main).toContain("team_handovers");
    // Which new automatic email wordings an admin has approved (Jaimie, 2026-10-03).
    expect(main).toContain("touch_wording_approvals");
    // What gifts could do: the shared list of "could" examples staff edit in Admin > Fundraising.
    expect(main).toContain("impact_examples");
    // Profile pictures: the page photos and round profile photos organisers send, waiting for staff.
    expect(main).toContain("fundraiser_pictures");
    // Event tickets: buyers' names, emails and phones are on the orders, kept like donation records.
    for (const t of [
      "event_ticket_settings",
      "event_ticket_types",
      "event_ticket_orders",
      "event_ticket_order_lines",
      "event_ticket_refunds",
      "event_ticket_refund_requests",
    ]) {
      expect(main).toContain(t);
    }
    // Sponsor pledges: the promises made on a fundraiser's page, with their Gift Aid declarations.
    expect(main).toContain("sponsor_pledges");
    expect(main).toContain("sponsor_pledge_declarations");
    // Welcome packs: when each was sent and who signs its letter, and what staff have ticked in it.
    expect(main).toContain("welcome_packs");
    expect(main).toContain("welcome_pack_items");
    // Fill a Red Bag: the list staff edit, its draft and every list published.
    expect(main).toContain("red_bag_lists");
    // TASK-562: which addresses staff removed from the Email audit's red band, who and when.
    expect(main).toContain("email_audit_removals");
    // The Festive Ball chase: which reminders and chase lists went, so none goes twice.
    expect(main).toContain("ball_chase_sends");
    // TASK-588: the named QR codes and their scans per day. A printed code's link is its row's id.
    expect(main).toContain("qr_codes");
    expect(main).toContain("qr_code_scans");
    // Elf Detective School: families, detectives and their badges, and the orders that carry the
    // Gift Aid declarations kept on the school's own records.
    expect(main).toContain("elf_families");
    expect(main).toContain("elf_detectives");
    expect(main).toContain("elf_orders");
    // Invoices for donations: the invoices, which hold names, addresses and Gift Aid details while they
    // wait, and the bank details printed on them.
    expect(main).toContain("donation_invoices");
    expect(main).toContain("donation_invoice_settings");
    // Workshop drop-offs: names, emails and mobiles left on the workshop tablet.
    expect(main).toContain("workshop_dropoffs");
    // The 2026 feedback survey: responses, with names and contact details for the contactable ones.
    expect(main).toContain("feedback_responses");
    // Fill a Red Bag: companies' own Workshops, the link each one's printed QR code carries.
    expect(main).toContain("red_bag_workshops");
    // TASK-596: the monthly renewals recorded twice, taken out of donations and kept aside.
    expect(main).toContain("donations_removed_duplicates");
    // TASK-604: uniform payments, which hold buyers' names and addresses, and the donations moved to them.
    expect(main).toContain("uniform_payments");
    expect(main).toContain("donations_moved_to_uniform");
    // Elf Detective School's Doors: the hiding places (staff only, they name secret places), the
    // other names that count, and the clues.
    expect(main).toContain("elf_doors");
    expect(main).toContain("elf_door_names");
    expect(main).toContain("elf_clues");
    // The Santa Sleigh: its nights, with the bucket cash counted for each, and its settings.
    expect(main).toContain("sleigh_nights");
    expect(main).toContain("sleigh_settings");
    // Elf Detective School's game: guesses, word tries, visits, photos (their bytes stay out of the
    // dump), photo files and the practice door.
    for (const t of ["elf_guesses", "elf_word_tries", "elf_visits", "elf_photos", "elf_photo_files", "elf_practice"]) {
      expect(main).toContain(t);
    }
    // Elf Detective School's alerts: head elves' mobiles, the alerts sent and every claimed send.
    for (const t of ["elf_head_elves", "elf_alerts", "elf_sends"]) {
      expect(main).toContain(t);
    }
    // TASK-619: which phones to notify, what each person wants, and how far each has been told.
    // Losing admin_notified to a restore would re-notify every arrival since the backup, so it is
    // worth having in the dump even though the other two matter more.
    for (const t of ["admin_push_subscriptions", "admin_notify_prefs", "admin_notified"]) {
      expect(main).toContain(t);
    }
    // Elf Detective School's grand prize: the entries, and their pictures (whose rows stay out of the
    // dump). The table is still dumped, empty, so a restore has it.
    for (const t of ["elf_grand_prize_entries", "elf_grand_prize_files"]) {
      expect(main).toContain(t);
    }
    expect(main.length).toBe(123);
  });

  it("returns nothing for a directory that does not exist, rather than throwing", () => {
    expect(tablesIn(ROOT, "migrations-nope")).toEqual([]);
  });
});

describe("keeping photo and grand prize picture bytes out of the nightly backup (C12)", () => {
  // The grand prize pictures are handled as photos are (the grand prize plan's carried item 6).
  it("names the photo files and the grand prize pictures as the tables whose data is left out", () => {
    expect(BACKUP_TABLE_DATA_LEFT_OUT).toEqual(["elf_photo_files", "elf_grand_prize_files"]);
  });

  it("tells pg_dump to leave those tables' data out, and only those", () => {
    const args = dumpArgs(BACKUP_TABLE_DATA_LEFT_OUT);
    expect(args).toContain("--exclude-table-data=elf_photo_files");
    expect(args).toContain("--exclude-table-data=elf_grand_prize_files");
    expect(args.filter((a) => a.startsWith("--exclude-table-data"))).toHaveLength(2);
    expect(args).toContain("--format=custom");
    expect(dumpArgs([]).some((a) => a.startsWith("--exclude-table-data"))).toBe(false);
  });

  it("skips those tables when writing the CSVs", () => {
    expect(csvTables(["a", "elf_photo_files", "b"], ["elf_photo_files"])).toEqual(["a", "b"]);
    expect(csvTables(["a", "elf_photo_files"], ["elf_photo_files"])).toEqual(["a"]);
    // The entries hold no picture, so they still get their CSV; only their pictures are left out.
    expect(csvTables(["a", "elf_grand_prize_entries", "elf_grand_prize_files"], BACKUP_TABLE_DATA_LEFT_OUT)).toEqual([
      "a",
      "elf_grand_prize_entries",
    ]);
  });

  it("gives tests a real JPEG", async () => {
    const jpeg = await tinyJpeg();
    expect(Buffer.isBuffer(jpeg)).toBe(true);
    expect(jpeg[0]).toBe(0xff);
    expect(jpeg[1]).toBe(0xd8);
  });
});
