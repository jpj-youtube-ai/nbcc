// The 2026 feedback survey: the form on /feedback (feedback.html).
// docs/superpowers/specs/2026-12-10-feedback-survey-design.md
//
// One page. People say who they are first (A1), and only the sections that apply to them appear: one
// short section for each role they tick, the Elves' Workshop visit section if they visited, and the
// ideas for 2027 drawn from every role they ticked. Only who they are, 16 or over and the anonymity
// choice are required. Answers are kept in this browser as they go (so closing the page by mistake loses
// nothing) and cleared once sent. Only the questions on show are sent, so an answer in a section that
// was later hidden never goes. Choosing to stay anonymous sends no contact details at all.
//
// The wording is Jaimie's, from the brief, with "drop off" written without a dash (the site's own rule).
// A classic <script defer>, exported under a CommonJS guard so it is unit tested in jsdom.
/* global document, window */
(function () {
  "use strict";

  var STORE_KEY = "nbcc-feedback-2026";
  var EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  var SOURCES = ["hall", "invite", "social", "website", "newsletter"];

  // ---- The questions -------------------------------------------------------------------------------

  var ROLES = [
    ["volunteer", "Volunteer (Elf)"],
    ["referrer_school", "Referrer: school or nursery"],
    ["referrer_org", "Referrer: organisation"],
    ["dropoff", "Drop off point (business or venue)"],
    ["donor", "Donor (gave items or money)"],
    ["business", "Business supporter or sponsor"],
    ["fundraiser", "Fundraiser (ran a bake sale, school collection or similar)"],
    ["event", "Came to an event"],
    ["support", "I or my family received support from NBCC"],
    ["other", "Someone else (please tell us)"],
  ];
  var ORG_ROLES = ["referrer_school", "referrer_org", "dropoff", "business"];

  var EASE = ["Not easy", "Very easy"];
  var HOW_WAS = ["Not great", "Brilliant"];

  // Each idea: its id, its words, and who sees it ("all", a role id, or "visited" for anyone who visited
  // the Elves' Workshop).
  var IDEAS = [
    ["app", "A mobile app with notifications, to keep everything in one place", ["all"]],
    ["simpler_comms", "Shorter, simpler emails and updates", ["all"]],
    ["more_updates", "More regular updates, and ways to get involved all year round", ["volunteer"]],
    ["hall_rota", "A clear rota for who's running the hall each day, so you always know who to ask", ["volunteer"]],
    ["shift_reminders", "Shift confirmations and a reminder the day before", ["volunteer"]],
    ["welcome_person", "A welcome person at the hall every day in December", ["volunteer", "visited"]],
    ["tag_printing", "Printed tags with QR codes, and scanners, so tags don't get mixed up", ["volunteer"]],
    ["progress_screen", "A live progress screen at the hall showing how packing is going", ["volunteer"]],
    ["gatherings", "Regular Elves' Gatherings through the year", ["volunteer"]],
    ["induction", "A simple welcome and induction for new elves, with easy guides", ["volunteer"]],
    ["est_delivery", "An estimated delivery date when referrals close, confirmed 24 hours before", ["referrer_school", "referrer_org"]],
    ["bag_tracking", "Tracking the status of your Red Bags Full of Joy online", ["referrer_school", "referrer_org"]],
    ["ready_messages", "A message when bags are ready to collect or out for delivery", ["referrer_school", "referrer_org"]],
    ["delivery_driver_tracking", "Live tracking of the delivery driver", ["referrer_school", "referrer_org"]],
    ["no_login_collections", "Telling us about a collection without logging in", ["dropoff"]],
    ["easy_booking", "Easier ways to request a collection or book a slot to bring things in", ["dropoff"]],
    ["collection_driver_tracking", "Live tracking of the collection driver", ["dropoff"]],
    ["most_needed", "A live “what we need most” list on the website", ["dropoff", "donor", "fundraiser", "business", "other"]],
    ["donor_slots", "Booking a slot to bring donations to the hall", ["donor", "visited"]],
    ["staff_volunteer_days", "Volunteer days for staff teams", ["business"]],
  ];

  // A question: { id, t: type, label, hint, opts: [[value, words]], rows, ends, max, more, moreWhen,
  // show(state) }. Types: checks, radio, scale, grid, text, short, three, note.
  var SECTIONS = [
    {
      id: "core",
      title: "Your thoughts on this Christmas",
      qs: [
        { id: "overall", t: "scale", label: "Overall, how was your experience with NBCC this Christmas?", ends: HOW_WAS },
        { id: "worked_well", t: "text", label: "What worked really well?" },
        { id: "change_one", t: "text", label: "If you could change one thing for next year, what would it be?" },
        { id: "loop", t: "scale", label: "How well did we keep you in the loop?", ends: ["Not well", "Really well"],
          more: { id: "loop_more", label: "Anything we could have told you sooner or more clearly?" } },
        { id: "three_words", t: "three", label: "In three words, how would you describe NBCC to a friend?" },
        { id: "again", t: "radio", label: "How likely are you to be involved with NBCC again next Christmas?",
          opts: [["definitely", "Definitely"], ["probably", "Probably"], ["not_sure", "Not sure"], ["unlikely", "Unlikely"]],
          more: { id: "again_more", label: "What would make it a definite yes?" }, moreWhen: ["probably", "not_sure", "unlikely"] },
      ],
    },
    {
      id: "volunteer",
      role: ["volunteer"],
      title: "About your time as a volunteer",
      qs: [
        { id: "vol_helped", t: "checks", label: "What did you help with this year?", hint: "Tick all that apply.",
          opts: [["packing", "Packing days at the Elves' Workshop (tagging, packing, checking, wrapping or coordinating)"], ["collecting", "Collecting from drop off points"],
            ["deliveries", "Deliveries"], ["events", "Events"], ["social_admin", "Social media or admin"], ["other", "Something else"]] },
        { id: "vol_hall", t: "grid", label: "How was your time at the Elves' Workshop?", hint: "Rate each one.",
          opts: [["great", "Great"], ["ok", "OK"], ["better", "Could be better"], ["na", "Didn't apply"]],
          rows: [["welcome", "Feeling welcome when I arrived"], ["knowing", "Knowing what to do and who to ask"],
            ["flow", "How the work flowed (tags, the rail, packing, checking, wrapping)"], ["space", "Having the right space and equipment"],
            ["warmth", "Warmth, comfort and breaks"], ["shifts", "Finding out about shifts and rotas"], ["appreciated", "Feeling appreciated"]] },
        // Belonging and shared values (Jaimie, 12 Dec 2026): asked about what each elf felt, never about
        // other people, so nobody is asked to judge a friend. The comment box looks ahead, not back.
        { id: "vol_values_intro", t: "note", html: "NBCC is built on giving: a team of elves working together so that families have something special at Christmas." },
        { id: "vol_values", t: "grid", label: "Thinking about your time with NBCC this year, how much do you agree with each of these?",
          opts: [["5", "Strongly agree"], ["4", "Agree"], ["3", "Neither"], ["2", "Disagree"], ["1", "Strongly disagree"], ["unsure", "Not sure"]],
          rows: [["bigger", "I felt part of a team working towards something bigger than me."],
            ["welcome", "I felt welcome and included."],
            ["role", "I knew what my role was and what I needed to do."],
            ["giving", "Volunteering showed me how it feels to give at Christmas."],
            ["kind", "The Elves' Workshop felt kind and welcoming to everyone."],
            ["together", "Everyone pulled together, with the families we support at the heart of it."]] },
        { id: "vol_values_next", t: "text", label: "Is there anything that would help everyone feel this way next year?",
          hint: "Optional. Tell us about the moments that felt right, and any that didn't. Please describe what happened rather than naming anyone." },
        { id: "vol_harder", t: "text", label: "Was there anything that made your shift harder than it needed to be?" },
        { id: "vol_running", t: "text", label: "If you were running the hall next year, what would you do differently?" },
        { id: "vol_ideas", t: "radio", label: "On the day, did you feel you could share ideas or raise a concern?",
          opts: [["yes_easily", "Yes, easily"], ["sort_of", "Sort of"], ["not_really", "Not really"]] },
        { id: "vol_updates", t: "radio", label: "Did volunteer updates reach you at the right time?",
          opts: [["always", "Always"], ["mostly", "Mostly"], ["sometimes", "Sometimes"], ["rarely", "Rarely"]] },
        { id: "vol_outside", t: "radio", label: "Would you like to help outside December?",
          opts: [["yes", "Yes"], ["maybe", "Maybe"], ["not_now", "Not right now"]] },
        { id: "vol_outside_what", t: "checks", label: "What would you like to help with?", hint: "Tick all that apply.",
          show: function (s) { return s.answers.vol_outside === "yes" || s.answers.vol_outside === "maybe"; },
          opts: [["events", "Events"], ["fundraising", "Fundraising"], ["collections", "Collections"], ["admin", "Admin"], ["social", "Social media"],
            ["workshop_days", "Workshop days through the year"], ["welcoming", "Welcoming new elves"], ["other", "Something else"]] },
      ],
    },
    {
      id: "referrer",
      role: ["referrer_school", "referrer_org"],
      title: "About referring people to us",
      qs: [
        { id: "ref_ease", t: "scale", label: "How easy was the new referral system to use?", ends: EASE,
          more: { id: "ref_ease_more", label: "Was anything confusing, or did anything take longer than it should?" } },
        { id: "ref_timing", t: "grid", label: "How did the timings work for you?", hint: "Rate each one.",
          opts: [["well", "Worked well"], ["ok", "OK"], ["didnt", "Didn't work for us"]],
          rows: [["opened", "When referrals opened"], ["deadline", "The referral deadline"], ["ready", "Knowing when bags would be ready"],
            ["collection", "Collection or delivery arrangements"]] },
        { id: "ref_needs", t: "radio", label: "Did the Red Bags Full of Joy meet the needs of the people you referred?",
          opts: [["fully", "Yes, fully"], ["mostly", "Mostly"], ["partly", "Partly"], ["not_really", "Not really"]],
          more: { id: "ref_needs_more", label: "What would have made them even better?", hint: "For example ages, sizes, or ideas for teenagers." } },
        { id: "ref_reactions", t: "text", label: "Any reactions you can share?", hint: "Please don't include names.",
          after: "For a full story, please use <a href=\"/story\">nbcc.scot/story</a>." },
        { id: "ref_hay", t: "radio",
          label: "Before today, did you know about our HERE ALL YEAR support?",
          hint: "This means help through the year, for example after a house fire, with clothing and school costs, or in a crisis.",
          opts: [["used", "Yes, and we've used it"], ["not_used", "Yes, but we haven't used it"], ["tell_me_more", "No, tell me more"]] },
        { id: "ref_hay_anon", t: "note",
          show: function (s) { return s.answers.ref_hay === "tell_me_more" && s.anonymous === "anonymous"; },
          html: "To hear more, choose “I'm happy for you to get in touch” near the top of the page, or email <a href=\"mailto:info@nbcc.scot\">info@nbcc.scot</a>." },
        { id: "ref_reach", t: "text", label: "Is there anyone you support that we aren't reaching yet?" },
      ],
    },
    {
      id: "dropoff",
      role: ["dropoff"],
      title: "About being a drop off point",
      qs: [
        { id: "dp_heard", t: "radio", label: "How did you hear about becoming a drop off point?",
          opts: [["email", "Email from us"], ["phone", "Phone call"], ["social", "Social media"], ["word", "Word of mouth"], ["other", "Other"]] },
        { id: "dp_ease", t: "grid", label: "How easy was it to do each of these?", hint: "Rate each one.",
          opts: [["easy", "Easy"], ["ok", "OK"], ["tricky", "Tricky"], ["didnt_try", "Didn't try"]],
          rows: [["signup", "Sign up"], ["portal", "Use my.nbcc.scot"], ["collection", "Arrange a collection or bring donations in"]] },
        { id: "dp_kit", t: "radio", label: "Did you have what you needed (box, poster, information)?",
          opts: [["yes", "Yes"], ["mostly", "Mostly"], ["no", "No"]], more: { id: "dp_kit_more", label: "What else would help?" } },
        { id: "dp_response", t: "text", label: "How did your customers or community respond?" },
        { id: "dp_again", t: "radio", label: "Would you be a drop off point again next year?",
          opts: [["yes", "Yes"], ["probably", "Probably"], ["not_sure", "Not sure"], ["no", "No"]],
          more: { id: "dp_again_more", label: "What would make it easier?" } },
        { id: "dp_ideas", t: "text", label: "Any ideas for getting more donations through your venue?" },
      ],
    },
    {
      id: "donor",
      role: ["donor"],
      title: "About giving to NBCC",
      qs: [
        { id: "don_how", t: "checks", label: "How did you give this year?", hint: "Tick all that apply.",
          opts: [["dropoff", "Items at a drop off point"], ["hall", "Items at the hall"], ["online", "Money online"], ["event", "Money at an event"],
            ["monthly", "Monthly giving"], ["other", "Other"]] },
        { id: "don_ease", t: "scale", label: "How easy was it to give?", ends: EASE, more: { id: "don_ease_more", label: "Did anything get in the way?" } },
        { id: "don_heard", t: "radio", label: "How did you first hear about NBCC?",
          opts: [["friend", "Friend or family"], ["social", "Social media"], ["school", "School"], ["work", "Workplace"], ["event", "An event"],
            ["press", "News or press"], ["dropoff", "A drop off point"], ["other", "Other"]] },
        { id: "don_know", t: "radio", label: "Do you feel you know what happens to your donation?",
          opts: [["clearly", "Yes, clearly"], ["sort_of", "Sort of"], ["not_really", "Not really"]] },
        { id: "don_again", t: "text", label: "What would encourage you to give again?" },
      ],
    },
    {
      id: "business",
      role: ["business"],
      title: "About supporting us as a business",
      qs: [
        { id: "biz_feel", t: "scale", label: "How did working with NBCC feel this year?", ends: HOW_WAS },
        { id: "biz_team", t: "text", label: "What did your team get out of it?" },
        { id: "biz_next", t: "checks", label: "Next year, would you be interested in any of these?", hint: "Tick all that apply.",
          opts: [["volunteer_days", "Staff volunteer days"], ["sponsoring", "Sponsoring"], ["staff_fundraiser", "A staff fundraiser"],
            ["dropoff", "Being a drop off point"], ["skills", "Offering skills or services"]] },
        { id: "biz_value", t: "text", label: "How could we make the partnership more valuable for your business?",
          hint: "For example: thanks on social media, a listing on our website, an impact report or a certificate." },
      ],
    },
    {
      id: "fundraiser",
      role: ["fundraiser"],
      title: "About your fundraising",
      qs: [
        { id: "fr_what", t: "short", label: "What did you do?" },
        { id: "fr_ease", t: "scale", label: "How easy was it to set up your fundraising page and pay in money?", ends: EASE },
        { id: "fr_help", t: "checks", label: "What would help next time?", hint: "Tick all that apply.",
          opts: [["posters", "Posters and resources"], ["pack", "A fundraising pack"], ["someone", "Someone to talk to"], ["shoutouts", "Social media shout outs"],
            ["certificates", "Certificates for people who took part"], ["ideas", "Ideas"]] },
        { id: "fr_again", t: "radio", label: "Would you fundraise for us again?", opts: [["yes", "Yes"], ["maybe", "Maybe"], ["no", "No"]] },
      ],
    },
    {
      id: "event",
      role: ["event"],
      title: "About our events",
      qs: [
        // Elf Detective School is left out: it was cancelled and did not run this year.
        { id: "ev_which", t: "radio", label: "Which event?",
          opts: [["ball", "A Night to Remember, our ball"], ["sleigh", "The Santa sleigh"], ["other", "Other"]] },
        { id: "ev_how", t: "scale", label: "How was it?", ends: HOW_WAS },
        { id: "ev_best", t: "text", label: "Best bit?" },
        { id: "ev_change", t: "text", label: "One thing you'd change?" },
        { id: "ev_wish", t: "text", label: "What events would you love to see from NBCC?" },
      ],
    },
    {
      id: "support",
      role: ["support"],
      title: "About the support you received",
      intro: "Thank you for sharing your experience. You don't need to tell us anything personal, and you can skip any question.",
      qs: [
        { id: "sup_how", t: "scale", label: "How was getting support from NBCC?", ends: HOW_WAS },
        { id: "sup_found", t: "radio", label: "How did you find out about NBCC?",
          opts: [["school", "School or nursery"], ["org", "An organisation that supports me"], ["friend", "Friend or family"], ["social", "Social media"], ["other", "Other"]] },
        { id: "sup_bag", t: "text", label: "Was anything about your Red Bag Full of Joy especially helpful, or is there anything that would have made it better?" },
        { id: "sup_help", t: "checks", label: "What kind of help through the year would make the biggest difference?", hint: "Tick all that apply.",
          opts: [["clothing", "Clothing and school costs"], ["fuel", "Fuel or top up support"], ["crisis", "Help in a crisis"], ["activities", "Activities for young people"],
            ["other", "Something else"]] },
        { id: "sup_story", t: "note", html: "If you'd like to tell us your story, please visit <a href=\"/story\">nbcc.scot/story</a>." },
      ],
    },
    {
      id: "visit",
      show: function (s) { return s.answers.visited === "yes"; },
      title: "Visiting the Elves' Workshop",
      qs: [
        { id: "visit_why", t: "checks", label: "Why did you visit?", hint: "Tick all that apply.",
          opts: [["dropping", "Dropping off donations"], ["slot", "A workshop or family slot"], ["collecting", "Collecting Red Bags Full of Joy"], ["meeting", "A meeting"], ["other", "Other"]] },
        { id: "visit_rate", t: "grid", label: "How was your visit?", hint: "Rate each one.",
          opts: [["great", "Great"], ["ok", "OK"], ["better", "Could be better"]],
          rows: [["finding", "Finding us, parking and getting in"], ["welcomed", "Being welcomed when you arrived"], ["knowing", "Knowing where to go and what to do"],
            ["time", "How long it took"], ["look", "How the hall looked and felt"]] },
        { id: "visit_better", t: "text", label: "How could we make visiting the hall better?" },
        { id: "visit_book", t: "radio", label: "Would you have liked to book a time to visit?", opts: [["yes", "Yes"], ["no", "No"], ["didnt_mind", "Didn't mind"]] },
      ],
    },
    {
      id: "ideas",
      title: "Ideas for 2027",
      qs: [
        { id: "ideas", t: "ideas", label: "Here are some ideas we're exploring for next year. Which would make the biggest difference to you?", hint: "Pick up to three.",
          show: function (s) { return !(s.roles.length === 1 && s.roles[0] === "support"); } },
        { id: "ideas_missed", t: "text", label: "Anything we've missed?" },
        { id: "wish", t: "text", label: "What's on your wish list for NBCC in 2027?", hint: "Big or small, wild ideas welcome." },
        { id: "elsewhere", t: "text", label: "Is there something another charity, school or business does brilliantly that you'd love us to try?" },
      ],
    },
    {
      id: "touch",
      title: "Staying in touch",
      qs: [
        { id: "hear", t: "checks", label: "How would you like to hear from us?", hint: "Tick all that apply.",
          opts: [["email", "Email"], ["newsletter", "Our newsletter"], ["app", "The NBCC app (once it's ready)"], ["text", "Text message"], ["whatsapp", "WhatsApp"],
            ["facebook", "Facebook"], ["instagram", "Instagram"], ["x", "X"], ["tiktok", "TikTok"], ["linkedin", "LinkedIn"], ["website", "Our website"]] },
        { id: "often", t: "radio", label: "How often?", opts: [["weekly_dec", "Weekly in December"], ["monthly", "Monthly"], ["news_only", "Only when there's news"]] },
        { id: "more_of", t: "checks", max: 3, label: "What would you love to see more of?", hint: "Pick up to three.",
          opts: [["stories", "Stories of the difference you make"], ["behind", "Behind the scenes at the Elves' Workshop"], ["needs", "What we need most"],
            ["used", "How donations are used"], ["involved", "Ways to get involved"], ["events", "Events"], ["shoutouts", "Volunteer shout outs"], ["hay", "HERE ALL YEAR updates"]] },
        { id: "website", t: "scale", label: "How easy is our website to use for finding information, donating or signing up?", ends: EASE, na: "Haven't used it",
          more: { id: "website_more", label: "What would make it better?" } },
        { id: "nl_reached", t: "radio", label: "This year we sent our first ever newsletter. Did it reach you?",
          opts: [["useful", "Yes, and it was useful"], ["not_useful", "Yes, but it wasn't that useful"], ["no", "No"], ["not_sure", "Not sure"]] },
        { id: "newsletter", t: "signup" },
      ],
    },
    {
      id: "send",
      title: "Before you send",
      qs: [
        { id: "quote", t: "radio", label: "Can we quote your comments, without your name, in our reports, funding applications and our “You said, we're doing” summary?",
          opts: [["yes", "Yes"], ["no", "No"]] },
      ],
    },
  ];

  // ---- Small helpers -------------------------------------------------------------------------------

  function esc(s) {
    return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }
  function has(list, v) {
    return list.indexOf(v) !== -1;
  }
  function any(list, wanted) {
    for (var i = 0; i < wanted.length; i += 1) if (has(list, wanted[i])) return true;
    return false;
  }

  /** The ideas a person sees: every idea for any role they ticked (or for visiting), no duplicates. */
  function ideasFor(roles, visited) {
    var out = [];
    for (var i = 0; i < IDEAS.length; i += 1) {
      var who = IDEAS[i][2];
      if (has(who, "all") || any(roles, who) || (visited && has(who, "visited"))) out.push(IDEAS[i]);
    }
    return out;
  }

  // ---- Building the form ---------------------------------------------------------------------------

  function hintHtml(id, hint) {
    return hint ? '<p class="fb-hint" id="' + id + '-hint">' + esc(hint) + "</p>" : "";
  }

  function choiceList(name, type, opts, cls) {
    var h = '<div class="fb-choices' + (cls ? " " + cls : "") + '">';
    for (var i = 0; i < opts.length; i += 1) {
      var id = "fb_" + name + "_" + opts[i][0];
      h += '<label class="fb-choice" for="' + id + '"><input type="' + type + '" id="' + id + '" name="' + name + '" value="' + esc(opts[i][0]) + '" />' +
        "<span>" + esc(opts[i][1]) + "</span></label>";
    }
    return h + "</div>";
  }

  function textBox(id, label, hint, short) {
    var describe = hint ? ' aria-describedby="fb_' + id + '-hint"' : "";
    var box = short
      ? '<input type="text" id="fb_' + id + '" name="' + id + '" maxlength="300"' + describe + " />"
      : '<textarea id="fb_' + id + '" name="' + id + '" rows="3" maxlength="3000"' + describe + "></textarea>";
    return '<label class="fb-label" for="fb_' + id + '">' + esc(label) + "</label>" + hintHtml("fb_" + id, hint) + box;
  }

  function moreHtml(q) {
    if (!q.more) return "";
    return '<div class="fb-more" data-more="' + q.id + '">' + textBox(q.more.id, q.more.label, q.more.hint, false) + "</div>";
  }

  function scaleHtml(q) {
    var h = '<div class="fb-scale" role="radiogroup" aria-labelledby="fb_' + q.id + '-legend">';
    for (var n = 1; n <= 5; n += 1) {
      var id = "fb_" + q.id + "_" + n;
      var word = n === 1 ? q.ends[0] : n === 5 ? q.ends[1] : "";
      h += '<label class="fb-scale-pt" for="' + id + '"><input type="radio" id="' + id + '" name="' + q.id + '" value="' + n + '" />' +
        '<span class="fb-scale-n">' + n + "</span>" + (word ? '<span class="fb-sr">, ' + esc(word) + "</span>" : "") + "</label>";
    }
    h += '</div><div class="fb-scale-ends" aria-hidden="true"><span>' + esc(q.ends[0]) + "</span><span>" + esc(q.ends[1]) + "</span></div>";
    if (q.na) {
      var naId = "fb_" + q.id + "_na";
      h += '<label class="fb-choice fb-na" for="' + naId + '"><input type="radio" id="' + naId + '" name="' + q.id + '" value="0" /><span>' + esc(q.na) + "</span></label>";
    }
    return h;
  }

  function gridHtml(q) {
    var h = "";
    for (var r = 0; r < q.rows.length; r += 1) {
      var name = q.id + "_" + q.rows[r][0];
      h += '<fieldset class="fb-row"><legend>' + esc(q.rows[r][1]) + "</legend>" + choiceList(name, "radio", q.opts, "fb-inline") + "</fieldset>";
    }
    return h;
  }

  function questionHtml(q) {
    var open = '<div class="fb-q" data-q="' + q.id + '">';
    if (q.t === "note") return open + '<p class="fb-note">' + q.html + "</p></div>";
    if (q.t === "text" || q.t === "short") {
      return open + textBox(q.id, q.label, q.hint, q.t === "short") + (q.after ? '<p class="fb-note">' + q.after + "</p>" : "") + "</div>";
    }
    if (q.t === "signup") {
      return open +
        '<label class="fb-tick" for="fb_newsletter"><input type="checkbox" id="fb_newsletter" name="newsletter" /><span>Sign me up to the NBCC newsletter</span></label>' +
        '<div class="fb-more" data-more="newsletter">' +
        '<p class="fb-hint">We\'ll email you our newsletter a few times a year, and you can unsubscribe at any time. Signing up is kept separate from your answers, so it never links your name to what you\'ve told us.</p>' +
        '<div class="fb-field" data-field="newsletterEmail"><label class="fb-label" for="fb_nl_email">Email for the newsletter</label>' +
        '<input type="email" id="fb_nl_email" name="nl_email" maxlength="200" autocomplete="email" aria-describedby="fb_nl_email-error" />' +
        '<span class="fb-error" id="fb_nl_email-error" hidden></span></div></div></div>';
    }
    var body;
    if (q.t === "scale") body = scaleHtml(q);
    else if (q.t === "grid") body = gridHtml(q);
    else if (q.t === "three") {
      body = '<div class="fb-three">';
      for (var w = 1; w <= 3; w += 1) {
        body += '<label class="fb-sr" for="fb_three_words_' + w + '">Word ' + w + "</label>" +
          '<input type="text" id="fb_three_words_' + w + '" name="three_words" maxlength="40" placeholder="Word ' + w + '" />';
      }
      body += "</div>";
    } else if (q.t === "ideas") body = '<div class="fb-choices" data-ideas></div>';
    else body = choiceList(q.id, q.t === "checks" ? "checkbox" : "radio", q.opts);
    var hintId = q.hint ? ' aria-describedby="fb_' + q.id + '-hint"' : "";
    return open + '<fieldset class="fb-set"' + (q.max || q.t === "ideas" ? ' data-max="' + (q.max || 3) + '"' : "") + hintId + ">" +
      '<legend class="fb-label" id="fb_' + q.id + '-legend">' + esc(q.label) + "</legend>" + hintHtml("fb_" + q.id, q.hint) + body +
      (q.max || q.t === "ideas" ? '<p class="fb-note" data-full aria-live="polite" hidden>You\'ve picked three. To choose a different one, untick one first.</p>' : "") +
      "</fieldset>" + moreHtml(q) + "</div>";
  }

  function sectionHtml(s) {
    var h = '<section class="card fb-section" data-section="' + s.id + '" aria-labelledby="fb_s_' + s.id + '" hidden>' +
      '<h2 id="fb_s_' + s.id + '" tabindex="-1">' + esc(s.title) + "</h2>";
    if (s.role) h += '<p class="fb-skip-line">Every question here is optional. <button type="button" class="fb-skip" data-skip="' + s.id + '">Skip this part</button></p>';
    if (s.intro) h += '<p class="fb-intro">' + esc(s.intro) + "</p>";
    for (var i = 0; i < s.qs.length; i += 1) h += questionHtml(s.qs[i]);
    return h + "</section>";
  }

  // ---- The form's behaviour ------------------------------------------------------------------------

  function initFeedback(doc, win) {
    var form = doc.getElementById("fbForm");
    if (!form) return null;
    var slot = doc.getElementById("fbSections");
    var status = doc.getElementById("fbStatus");
    var button = doc.getElementById("fbSend");
    var busy = false;

    slot.innerHTML = SECTIONS.map(sectionHtml).join("");

    var params = {};
    try {
      var search = (win.location && win.location.search) || "";
      search.replace(/^\?/, "").split("&").forEach(function (pair) {
        var kv = pair.split("=");
        if (kv[0]) params[decodeURIComponent(kv[0])] = decodeURIComponent((kv[1] || "").replace(/\+/g, " "));
      });
    } catch (e) {
      params = {};
    }
    var src = has(SOURCES, params.src) ? params.src : null;

    function all(sel, root) {
      return Array.prototype.slice.call((root || doc).querySelectorAll(sel));
    }
    function checked(name) {
      return all('input[name="' + name + '"]:checked', form).map(function (i) { return i.value; });
    }
    function radio(name) {
      var c = checked(name);
      return c.length ? c[0] : "";
    }
    function val(id) {
      var el = doc.getElementById(id);
      return el ? String(el.value || "").trim() : "";
    }
    function visible(el) {
      for (var n = el; n && n !== form; n = n.parentNode) if (n.hidden) return false;
      return true;
    }
    function show(el, on) {
      if (el) el.hidden = !on;
    }

    // Every answer in the form, as the page's rules need them (visible or not).
    function state() {
      var answers = {};
      SECTIONS.forEach(function (s) {
        s.qs.forEach(function (q) {
          if (q.t === "radio" || q.t === "scale") answers[q.id] = radio(q.id);
        });
      });
      answers.visited = radio("visited");
      return { roles: checked("roles"), over16: radio("over16"), anonymous: radio("anonymous"), answers: answers };
    }

    function renderIdeas(s) {
      var box = form.querySelector("[data-ideas]");
      if (!box) return;
      var wanted = ideasFor(s.roles, s.answers.visited === "yes");
      var keep = checked("ideas");
      var key = wanted.map(function (i) { return i[0]; }).join(",");
      if (box.getAttribute("data-key") === key) return;
      box.setAttribute("data-key", key);
      box.innerHTML = choiceList("ideas", "checkbox", wanted).replace(/^<div class="fb-choices">|<\/div>$/g, "");
      keep.forEach(function (v) {
        var i = doc.getElementById("fb_ideas_" + v);
        if (i) i.checked = true;
      });
    }

    function limitPicks() {
      all("fieldset[data-max]", form).forEach(function (set) {
        var max = Number(set.getAttribute("data-max"));
        var boxes = all('input[type="checkbox"]', set);
        var n = boxes.filter(function (b) { return b.checked; }).length;
        boxes.forEach(function (b) {
          b.disabled = !b.checked && n >= max;
          var label = b.closest ? b.closest(".fb-choice") : null;
          if (label) label.classList.toggle("is-off", b.disabled);
        });
        var full = set.querySelector("[data-full]");
        if (full) full.hidden = n < max;
      });
    }

    function update() {
      var s = state();
      var started = s.roles.length > 0;
      var adult = s.over16 === "yes";
      show(doc.getElementById("fbRoleOther"), has(s.roles, "other"));
      show(doc.getElementById("fbUnder16"), s.over16 === "no");
      show(doc.getElementById("fbAnonQ"), adult);
      show(doc.getElementById("fbContact"), adult && s.anonymous === "contact");
      show(doc.getElementById("fbOrgField"), any(s.roles, ORG_ROLES));
      var onlyVolunteer = s.roles.length === 1 && s.roles[0] === "volunteer";
      show(doc.getElementById("fbVisitedQ"), adult && started && !onlyVolunteer);
      if (onlyVolunteer || !adult) s.answers.visited = "";
      var rest = started && adult;
      SECTIONS.forEach(function (sec) {
        var on = rest && (sec.role ? any(s.roles, sec.role) : sec.show ? sec.show(s) : true);
        show(form.querySelector('[data-section="' + sec.id + '"]'), on);
        sec.qs.forEach(function (q) {
          var el = form.querySelector('[data-q="' + q.id + '"]');
          if (q.show) show(el, q.show(s));
          if (q.more) {
            var more = form.querySelector('[data-more="' + q.id + '"]');
            show(more, !q.moreWhen || has(q.moreWhen, s.answers[q.id]));
          }
        });
      });
      show(form.querySelector('[data-more="newsletter"]'), doc.getElementById("fb_newsletter").checked);
      var nlEmail = form.querySelector('[data-field="newsletterEmail"]');
      // We already have their email when they gave it to be contacted.
      show(nlEmail, !(s.anonymous === "contact" && EMAIL.test(val("fbEmail"))));
      show(doc.getElementById("fbFinish"), rest);
      // The part counter appears once there is more than one part to count.
      show(bar, rest);
      renderIdeas(s);
      limitPicks();
      progress();
      return s;
    }

    // ---- Progress: which part of the page they are on ----
    var bar = doc.getElementById("fbProgress");
    function parts() {
      var list = [doc.getElementById("fbAbout")];
      return list.concat(all("[data-section]", form).filter(function (el) { return !el.hidden; }));
    }
    function progress() {
      if (!bar) return;
      var list = parts();
      var h = win.innerHeight || 800;
      var at = 0;
      list.forEach(function (el, i) {
        var top = el.getBoundingClientRect ? el.getBoundingClientRect().top : 0;
        if (top < h * 0.4) at = i;
      });
      var title = list[at].querySelector("h2");
      doc.getElementById("fbProgressText").textContent = "Part " + (at + 1) + " of " + list.length + (title ? ": " + title.textContent : "");
      doc.getElementById("fbProgressFill").style.width = Math.round(((at + 1) / list.length) * 100) + "%";
      bar.setAttribute("aria-valuenow", String(at + 1));
      bar.setAttribute("aria-valuemax", String(list.length));
    }
    if (win.addEventListener) win.addEventListener("scroll", progress, { passive: true });

    // ---- Keeping answers in this browser ----
    function store() {
      return win.localStorage || null;
    }
    function save() {
      var data = {};
      all("input, textarea", form).forEach(function (el) {
        if (!el.name || el.name === "website") return;
        if (el.type === "checkbox" || el.type === "radio") {
          if (el.checked) (data[el.name] = data[el.name] || []).push(el.value);
        } else if (el.value) {
          if (el.name === "three_words") (data.three_words = data.three_words || ["", "", ""])[Number(el.id.slice(-1)) - 1] = el.value;
          else data[el.name] = el.value;
        }
      });
      try {
        var s = store();
        if (s) s.setItem(STORE_KEY, JSON.stringify(data));
      } catch (e) {
        /* private browsing or storage full: the form still works, it just cannot remember */
      }
    }
    function restore() {
      var data = null;
      try {
        var s = store();
        data = s ? JSON.parse(s.getItem(STORE_KEY) || "null") : null;
      } catch (e) {
        data = null;
      }
      if (!data || typeof data !== "object") return;
      // Roles and the visit answer first, so the sections (and the ideas list) are there to fill.
      ["roles", "over16", "anonymous", "visited"].forEach(function (name) { tickAll(name, data[name]); });
      update();
      Object.keys(data).forEach(function (name) {
        var v = data[name];
        if (name === "three_words" && Array.isArray(v)) {
          v.forEach(function (word, i) {
            var el = doc.getElementById("fb_three_words_" + (i + 1));
            if (el) el.value = word || "";
          });
        } else if (Array.isArray(v)) tickAll(name, v);
        else {
          var el = form.querySelector('[name="' + name + '"]');
          if (el && (el.tagName === "TEXTAREA" || el.type === "text" || el.type === "email" || el.type === "tel")) el.value = String(v);
        }
      });
    }
    function tickAll(name, values) {
      if (!Array.isArray(values)) return;
      values.forEach(function (v) {
        all('input[name="' + name + '"]', form).forEach(function (i) {
          if (i.value === v) i.checked = true;
        });
      });
    }
    function forget() {
      try {
        var s = store();
        if (s) s.removeItem(STORE_KEY);
      } catch (e) {
        /* nothing to forget */
      }
    }

    // ---- Errors, beside the box they belong to ----
    function say(text, kind) {
      status.textContent = text;
      status.className = "form-status" + (kind ? " is-" + kind : "");
    }
    // An email that does not look right is said beside the email box, which also takes "email or phone".
    var FIELD_OF = { email: "contact" };
    function wrapOf(field) {
      return form.querySelector('[data-field="' + (FIELD_OF[field] || field) + '"]');
    }
    function mark(field, message) {
      var wrap = wrapOf(field);
      if (!wrap) return;
      var err = wrap.querySelector(".fb-error");
      wrap.classList.toggle("invalid", !!message);
      all("input", wrap).forEach(function (i) {
        if (message) i.setAttribute("aria-invalid", "true");
        else i.removeAttribute("aria-invalid");
      });
      if (err) {
        err.textContent = message || "";
        err.hidden = !message;
      }
    }
    function clearMarks() {
      all("[data-field]", form).forEach(function (w) { mark(w.getAttribute("data-field"), ""); });
    }
    function focusField(field) {
      var wrap = wrapOf(field);
      var input = wrap ? wrap.querySelector("input") : null;
      try {
        if (input) input.focus();
      } catch (e) {
        /* focus unavailable */
      }
    }

    var MSG = {
      roles: "Please tick at least one box to tell us who you are.",
      over16: "Please tell us whether you are 16 or over.",
      anonymous: "Please choose whether to stay anonymous.",
      name: "Please tell us your name, so we know who to get in touch with.",
      contact: "Please give us an email address or a phone number, so we can get in touch.",
      email: "Please check the email address.",
      newsletterEmail: "Please check the email address for the newsletter.",
    };

    function problems(s) {
      var out = [];
      if (!s.roles.length) out.push("roles");
      if (s.over16 !== "yes") out.push("over16");
      else if (!s.anonymous) out.push("anonymous");
      if (s.over16 === "yes" && s.anonymous === "contact") {
        if (!val("fbName")) out.push("name");
        var email = val("fbEmail");
        if (!email && !val("fbPhone")) out.push("contact");
        else if (email && !EMAIL.test(email)) out.push("email");
      }
      if (doc.getElementById("fb_newsletter").checked && visible(doc.getElementById("fb_nl_email"))) {
        if (!EMAIL.test(val("fb_nl_email"))) out.push("newsletterEmail");
      }
      return out;
    }

    // ---- What is sent: only the questions on show ----
    function body(s) {
      var answers = {};
      SECTIONS.forEach(function (sec) {
        var secEl = form.querySelector('[data-section="' + sec.id + '"]');
        if (!secEl || secEl.hidden) return;
        sec.qs.forEach(function (q) {
          var el = form.querySelector('[data-q="' + q.id + '"]');
          if (!el || !visible(el) || q.t === "note" || q.t === "signup" || q.t === "ideas") return;
          if (q.t === "checks") answers[q.id] = checked(q.id);
          else if (q.t === "radio") answers[q.id] = radio(q.id);
          else if (q.t === "scale") answers[q.id] = radio(q.id) ? Number(radio(q.id)) : "";
          else if (q.t === "grid") q.rows.forEach(function (r) { answers[q.id + "_" + r[0]] = radio(q.id + "_" + r[0]); });
          else if (q.t === "three") answers.three_words = all('input[name="three_words"]', el).map(function (i) { return i.value.trim(); }).filter(Boolean);
          else answers[q.id] = val("fb_" + q.id);
          if (q.more) {
            var more = form.querySelector('[data-more="' + q.id + '"]');
            if (more && !more.hidden) answers[q.more.id] = val("fb_" + q.more.id);
          }
        });
      });
      if (visible(doc.getElementById("fbVisitedQ"))) answers.visited = s.answers.visited;
      var send = {
        website: val("fbWebsite"),
        roles: s.roles,
        roleOther: has(s.roles, "other") ? val("fbRoleOtherBox") : "",
        over16: s.over16,
        anonymous: s.anonymous,
        answers: answers,
        ideas: visible(form.querySelector('[data-q="ideas"]')) ? checked("ideas") : [],
        quote: radio("quote"),
        src: src,
        newsletter: doc.getElementById("fb_newsletter").checked,
        newsletterEmail: visible(doc.getElementById("fb_nl_email")) ? val("fb_nl_email") : "",
      };
      // Contact details only ever leave the page for someone who chose to be contactable.
      if (s.anonymous === "contact") {
        send.contact = {
          name: val("fbName"),
          email: val("fbEmail"),
          phone: val("fbPhone"),
          organisation: any(s.roles, ORG_ROLES) ? val("fbOrg") : "",
          how: checked("talk_how"),
          when: checked("talk_when"),
        };
      }
      return send;
    }

    function thank(anonymous) {
      form.hidden = true;
      show(doc.getElementById("fbIntro"), false);
      show(bar, false);
      var done = doc.getElementById("fbThanks");
      show(doc.getElementById("fbThanksAnon"), anonymous);
      show(doc.getElementById("fbThanksContact"), !anonymous);
      show(done, true);
      try {
        if (win.scrollTo) win.scrollTo(0, 0);
        doc.getElementById("fbThanksTitle").focus({ preventScroll: true });
      } catch (e) {
        /* focus unavailable */
      }
    }

    function closed() {
      form.hidden = true;
      show(bar, false);
      show(doc.getElementById("fbIntro"), false);
      show(doc.getElementById("fbClosed"), true);
    }

    form.addEventListener("change", function () {
      update();
      save();
    });
    form.addEventListener("input", function () {
      save();
    });
    form.addEventListener("click", function (e) {
      var t = e.target;
      if (!t || !t.getAttribute || !t.getAttribute("data-skip")) return;
      var list = parts();
      var here = form.querySelector('[data-section="' + t.getAttribute("data-skip") + '"]');
      var next = list[list.indexOf(here) + 1];
      var heading = next ? next.querySelector("h2") : null;
      if (heading) {
        try {
          if (heading.scrollIntoView) heading.scrollIntoView({ block: "start" });
          heading.focus();
        } catch (err) {
          /* focus unavailable */
        }
      }
    });

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      if (busy) return;
      var s = update();
      clearMarks();
      var wrong = problems(s);
      if (wrong.length) {
        wrong.forEach(function (f) { mark(f, MSG[f]); });
        say("Nearly there. Please check the answer" + (wrong.length > 1 ? "s" : "") + " marked in red.", "error");
        focusField(wrong[0]);
        return;
      }
      busy = true;
      button.disabled = true;
      say("Sending your feedback…", "");
      Promise.resolve()
        .then(function () {
          return win.fetch("/api/feedback", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body(s)) });
        })
        .then(function (res) {
          return res.json().then(
            function (data) { return { res: res, data: data || {} }; },
            function () { return { res: res, data: {} }; },
          );
        })
        .then(function (r) {
          if (r.res.ok) {
            forget();
            say("", "");
            thank(s.anonymous === "anonymous");
            return;
          }
          if (r.data.closed) {
            forget();
            closed();
            return;
          }
          if (r.data.field && MSG[r.data.field]) {
            mark(r.data.field, MSG[r.data.field]);
            focusField(r.data.field);
          }
          say(r.data.error || "Sorry, your answers could not be sent just now. They are still here: please press Send again in a minute.", "error");
        })
        .catch(function () {
          say("Sorry, your answers could not be sent just now. They are still here: please check your connection and press Send again.", "error");
        })
        .then(function () {
          busy = false;
          button.disabled = false;
        });
    });

    restore();
    update();

    // After the closing date the page shows the closed message instead of the form.
    if (win.fetch) {
      Promise.resolve()
        .then(function () { return win.fetch("/api/feedback/status", { headers: { Accept: "application/json" } }); })
        .then(function (res) { return res && res.ok ? res.json() : null; })
        .then(function (data) {
          if (data && data.open === false) closed();
        })
        .catch(function () {
          /* leave the form open: the server still says no after the closing date */
        });
    }

    return { update: update, state: state, body: function () { return body(state()); } };
  }

  if (typeof module !== "undefined" && module.exports) {
    module.exports = { initFeedback: initFeedback, ideasFor: ideasFor, SECTIONS: SECTIONS, IDEAS: IDEAS, ROLES: ROLES };
  } else if (typeof document !== "undefined") {
    // The questions, for Admin > Content > Feedback, which shows the answers in the survey's own words.
    window.NbccSurvey = { SECTIONS: SECTIONS, IDEAS: IDEAS, ROLES: ROLES };
    var start = function () { initFeedback(document, window); };
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
    else start();
  }
})();
