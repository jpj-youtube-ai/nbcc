/* NBCC survey answers: Admin > Content > Feedback (#view-feedback in admin.html).
 * Design: docs/superpowers/specs/2026-12-29-feedback-admin-design.md.
 *
 * For the people given the "feedback" section by name (Jaimie and Jon). Four parts: Summary, To
 * contact, Quotes and All answers, with a spreadsheet to download. Everything is worked out here from
 * one read of every response, so the numbers always agree with the answers under them.
 *
 * The questions' wording is the survey's own (window.NbccSurvey, from assets/js/feedback.js), so the
 * admin can never show a question differently from how it was asked. What a person typed goes on the
 * page as text, never as markup. The Summary and Quotes never show who said something: no name, no
 * organisation, and not what somebody typed for who they are.
 *
 * Its own file beside app.js, as drop-offs.js is: app.js shows the view, calls open(), and keeps the
 * number in the menu (window.AdminFeedbackCount). A classic <script defer>, exported under a CommonJS
 * guard so it is unit tested in jsdom (test/unit/admin-feedback-js.test.ts).
 */
(function () {
  "use strict";

  var TOKEN_KEY = "nbcc_admin_token";
  var API = "/api/admin/feedback";
  var PAGE = 25;
  var WORDS = {
    loading: "Loading…",
    failed: "The survey answers could not load. Please try again.",
    saveFailed: "That did not save. Please try again.",
    signedOut: "Your session has ended. Please sign in again.",
    none: "Nobody has answered the survey yet. Answers show here as soon as somebody sends them.",
    visited: "Did you visit the Elves' Workshop at Annbank Village Hall this year?",
  };
  // Asked on the page itself (feedback.html) rather than in the survey's script; a test holds the two together.
  var TALK_HOW = { workshop: "In person at the Elves' Workshop", phone: "Phone", meet: "Google Meet", email: "Email" };
  var TALK_WHEN = { weekday_day: "Weekday daytime", weekday_evening: "Weekday evening", weekend: "Weekend" };
  var SOURCES = { hall: "The poster at the hall", invite: "An invitation", social: "Social media", website: "The website", newsletter: "The newsletter" };

  // ---- Working it out (no page needed) --------------------------------------------------------------

  function has(o, k) {
    return Object.prototype.hasOwnProperty.call(o || {}, k);
  }
  function wordsOf(pairs, value) {
    for (var i = 0; i < pairs.length; i += 1) if (pairs[i][0] === value) return pairs[i][1];
    return null;
  }
  function rolesOf(survey, r) {
    return (r.roles || []).map(function (id) { return wordsOf(survey.ROLES, id); }).filter(Boolean);
  }

  /** The survey's parts and their questions as asked, without its notes and the newsletter tick. */
  function partsOf(survey) {
    return survey.SECTIONS.map(function (s) {
      var qs = s.qs.filter(function (q) { return q.t !== "note" && q.t !== "signup"; });
      if (s.id === "visit") qs = [{ id: "visited", t: "radio", label: WORDS.visited, opts: [["yes", "Yes"], ["no", "No"]] }].concat(qs);
      return { id: s.id, title: s.title, qs: qs };
    });
  }

  function scoreOf(v) {
    return typeof v === "number" && v >= 1 && v <= 5 ? v : null;
  }
  function comment(r, id) {
    var v = (r.answers || {})[id];
    return typeof v === "string" && v ? v : null;
  }
  /** One answer in words, for one response: null when they did not answer. A grid gives one per row. */
  function answerWords(survey, q, r) {
    var a = r.answers || {};
    var v = a[q.id];
    if (q.t === "scale") return scoreOf(v) ? v + " out of 5" : v === 0 && q.na ? q.na : null;
    if (q.t === "radio") return wordsOf(q.opts, v);
    if (q.t === "ideas") return listWords(survey.IDEAS, r.ideas);
    if (q.t === "checks") return listWords(q.opts, v);
    if (q.t === "three") return Array.isArray(v) && v.length ? v.join(", ") : null;
    return comment(r, q.id);
  }
  function listWords(pairs, v) {
    var got = (Array.isArray(v) ? v : []).map(function (x) { return wordsOf(pairs, x); }).filter(Boolean);
    return got.length ? got.join("; ") : null;
  }

  function tally(pairs, lists) {
    return pairs.map(function (p) {
      return { id: p[0], label: p[1], count: lists.filter(function (l) { return l.indexOf(p[0]) !== -1; }).length };
    });
  }
  function byCount(a, b) {
    return b.count - a.count;
  }
  function some(b) {
    return b.count > 0;
  }

  /** One question over every response, or null when nobody answered it. */
  function summariseQuestion(survey, q, rows) {
    var out = { id: q.id, kind: q.t, label: q.label, n: 0 };
    if (q.t === "text" || q.t === "short") {
      out.comments = rows.map(function (r) { return comment(r, q.id); }).filter(Boolean);
      out.n = out.comments.length;
      return out.n ? out : null;
    }
    if (q.t === "grid") {
      out.heads = q.opts.map(function (o) { return o[1]; });
      out.rows = q.rows.map(function (row) {
        return {
          label: row[1],
          counts: q.opts.map(function (o) { return rows.filter(function (r) { return (r.answers || {})[q.id + "_" + row[0]] === o[0]; }).length; }),
        };
      }).filter(function (row) { return row.counts.some(Boolean); });
      out.n = out.rows.length;
    } else if (q.t === "scale") {
      var scores = rows.map(function (r) { return scoreOf((r.answers || {})[q.id]); }).filter(Boolean);
      out.n = scores.length;
      out.average = scores.length ? Math.round((scores.reduce(function (a, b) { return a + b; }, 0) / scores.length) * 10) / 10 : null;
      out.bars = [5, 4, 3, 2, 1].map(function (s) {
        var end = s === 5 ? q.ends[1] : s === 1 ? q.ends[0] : "";
        return { label: s + (end ? " (" + end + ")" : ""), count: scores.filter(function (x) { return x === s; }).length };
      });
      if (q.na) out.na = { label: q.na, count: rows.filter(function (r) { return (r.answers || {})[q.id] === 0; }).length };
    } else if (q.t === "three") {
      var counts = {};
      var order = [];
      rows.forEach(function (r) {
        var v = (r.answers || {})[q.id];
        (Array.isArray(v) ? v : []).forEach(function (w) {
          var word = String(w).trim().toLowerCase();
          if (!word) return;
          if (!has(counts, word)) { counts[word] = 0; order.push(word); }
          counts[word] += 1;
        });
      });
      out.bars = order.map(function (w) { return { label: w, count: counts[w] }; }).sort(byCount);
      out.n = order.length;
    } else {
      var pairs = q.t === "ideas" ? survey.IDEAS : q.opts;
      var lists = rows.map(function (r) {
        var v = q.t === "ideas" ? r.ideas : (r.answers || {})[q.id];
        return (Array.isArray(v) ? v : [v]).filter(function (x) { return wordsOf(pairs, x) !== null; });
      }).filter(function (l) { return l.length; });
      out.n = lists.length;
      out.bars = tally(pairs, lists);
      if (q.t === "ideas") out.bars = out.bars.filter(some).sort(byCount);
    }
    if (q.more) {
      out.moreLabel = q.more.label;
      out.comments = rows.map(function (r) { return comment(r, q.more.id); }).filter(Boolean);
    }
    var said = out.n || (out.na && out.na.count) || (out.comments && out.comments.length);
    return said ? out : null;
  }

  /** Everything the Summary shows for these responses. Holds nothing that says who anybody is. */
  function summarise(survey, rows) {
    var from = Object.keys(SOURCES).map(function (k) {
      return { label: SOURCES[k], count: rows.filter(function (r) { return r.src === k; }).length };
    });
    from.push({ label: "Not known", count: rows.filter(function (r) { return !has(SOURCES, r.src); }).length });
    return {
      n: rows.length,
      roles: tally(survey.ROLES, rows.map(function (r) { return r.roles || []; })).filter(some).sort(byCount),
      from: from.filter(some).sort(byCount),
      sections: partsOf(survey).map(function (p) {
        return { id: p.id, title: p.title, items: p.qs.map(function (q) { return summariseQuestion(survey, q, rows); }).filter(Boolean) };
      }).filter(function (s) { return s.items.length; }),
    };
  }

  /** Every comment in one response, with the question each answers. */
  function commentsOf(survey, r) {
    var out = [];
    partsOf(survey).forEach(function (p) {
      p.qs.forEach(function (q) {
        if ((q.t === "text" || q.t === "short") && comment(r, q.id)) out.push({ label: q.label, text: comment(r, q.id) });
        if (q.more && comment(r, q.more.id)) out.push({ label: q.more.label, text: comment(r, q.more.id) });
      });
    });
    return out;
  }

  /** The columns the questions make: a heading, and how to read it from a response. */
  function columnsOf(survey) {
    var cols = [];
    partsOf(survey).forEach(function (p) {
      p.qs.forEach(function (q) {
        if (q.t === "grid") {
          q.rows.forEach(function (row) {
            cols.push([q.label + " " + row[1], function (r) { return wordsOf(q.opts, (r.answers || {})[q.id + "_" + row[0]]); }]);
          });
        } else if (q.t === "scale") {
          // The number itself, so a spreadsheet can average it.
          cols.push([q.label, function (r) { return scoreOf((r.answers || {})[q.id]) || answerWords(survey, q, r); }]);
        } else cols.push([q.label, function (r) { return answerWords(survey, q, r); }]);
        if (q.more) cols.push([q.label + " " + q.more.label, function (r) { return comment(r, q.more.id); }]);
      });
    });
    return cols;
  }
  function mapWords(map, list) {
    return (list || []).map(function (k) { return map[k]; }).filter(Boolean);
  }
  function yes(v) {
    return v ? "Yes" : "No";
  }
  /** Every response as rows for a spreadsheet, the headings first. */
  function spreadsheet(survey, rows) {
    var cols = [
      ["Date sent", function (r) { return r.answeredOn; }],
      ["Who they are", function (r) { return rolesOf(survey, r).join("; "); }],
      ["Who they are, in their words", function (r) { return r.roleOther; }],
      ["Where they came from", function (r) { return has(SOURCES, r.src) ? SOURCES[r.src] : ""; }],
      ["Anonymous", function (r) { return yes(r.anonymous); }],
      ["Name", function (r) { return r.name; }],
      ["Organisation", function (r) { return r.organisation; }],
      ["Email", function (r) { return r.email; }],
      ["Phone", function (r) { return r.phone; }],
      ["How they like to talk", function (r) { return mapWords(TALK_HOW, r.talkHow).join("; "); }],
      ["When they like to talk", function (r) { return mapWords(TALK_WHEN, r.talkWhen).join("; "); }],
      ["Contacted", function (r) { return r.anonymous ? "" : yes(r.followUpStatus === "contacted"); }],
      ["Asked about HERE ALL YEAR", function (r) { return r.anonymous ? "" : yes(r.hereAllYearFollowUp); }],
      ["Our notes", function (r) { return r.followUpNotes; }],
      ["May be quoted", function (r) { return yes(r.mayQuote); }],
      ["Kept as a quote", function (r) { return yes(r.quotable); }],
    ].concat(columnsOf(survey));
    return [cols.map(function (c) { return c[0]; })].concat(rows.map(function (r) {
      return cols.map(function (c) {
        var v = c[1](r);
        return v === null || v === undefined ? "" : v;
      });
    }));
  }

  /** "Sun 20 Dec 2026", from the plain day the database keeps. */
  function dayWords(day) {
    return new Date(day + "T12:00:00Z").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).replace(",", "");
  }
  function todayFile() {
    // en-CA writes a date as 2026-12-29, which sorts by name in a folder.
    return "nbcc-feedback-" + new Date().toLocaleDateString("en-CA", { timeZone: "Europe/London" }) + ".csv";
  }

  // ---- The screen ------------------------------------------------------------------------------------

  function initAdminFeedback(doc, win) {
    var mount = doc.getElementById("feedbackAdmin");
    if (!mount) return { open: function () { return Promise.resolve(); }, reset: function () {} };
    var survey = win.NbccSurvey;
    var kit = win.AdminKit;

    var data = null;
    var parts = null; // the bar of parts, once drawn
    var role = ""; // the kind of person the Summary and All answers are narrowed to
    var kept = "all";
    var shown = PAGE;
    var openIds = {}; // responses opened in All answers
    var folded = {}; // Summary parts the person has opened or closed
    var drafts = {}; // notes typed and not saved yet, by response
    var said = {}; // what to say beside a person: { text, kind }
    var busy = {}; // responses with a change on its way
    var reads = 0; // counts reads of the answers, so only the latest is drawn
    var visit = 0; // counts sign outs, so nothing from before one is drawn after it

    function el(tag, attrs, kids) {
      var n = doc.createElement(tag);
      Object.keys(attrs || {}).forEach(function (k) {
        if (k === "text") n.textContent = attrs[k];
        else if (attrs[k] !== false && attrs[k] !== null && attrs[k] !== undefined) n.setAttribute(k, attrs[k] === true ? "" : String(attrs[k]));
      });
      (kids || []).forEach(function (c) {
        if (c) n.appendChild(typeof c === "string" ? doc.createTextNode(c) : c);
      });
      return n;
    }
    function token() {
      // The admin on a phone's home screen keeps its session in localStorage (app.js, tokenStore).
      var found = null;
      ["sessionStorage", "localStorage"].forEach(function (where) {
        try {
          found = found || win[where].getItem(TOKEN_KEY);
        } catch (e) {
          /* storage blocked */
        }
      });
      return found;
    }
    function api(url, body) {
      var init = { method: body ? "PATCH" : "GET", headers: { Authorization: "Bearer " + token() } };
      if (body) {
        init.headers["Content-Type"] = "application/json";
        init.body = JSON.stringify(body);
      }
      return win.fetch(url, init).then(function (res) {
        if (res.status === 401) throw new Error(WORDS.signedOut);
        return res.json().then(function (d) {
          if (!res.ok) throw new Error((d && d.error) || (body ? WORDS.saveFailed : WORDS.failed));
          return d;
        });
      });
    }
    function status(text, kind) {
      return el("p", { class: "admin-action-status" + (kind ? " is-" + kind : ""), role: "status", text: text });
    }
    function body(key) {
      return mount.querySelector('[data-akpart-body="' + key + '"]');
    }
    function waiting() {
      return data.responses.filter(function (r) { return r.followUpStatus === "to_contact"; });
    }
    function byId(id) {
      return data.responses.filter(function (r) { return String(r.id) === String(id); })[0];
    }
    function narrowed() {
      return role ? data.responses.filter(function (r) { return (r.roles || []).indexOf(role) !== -1; }) : data.responses;
    }
    function empty(text) {
      return el("p", { class: "admin-empty", text: text });
    }

    // ---- The parts each screen is made of ----
    function tile(n, name, says, urgent) {
      return el("li", { class: "ak-tile" + (urgent ? " ak-tile--urgent" : "") + (n ? "" : " is-none") }, [
        el("span", { class: "ak-tile__n", text: String(n) }),
        el("span", { class: "ak-tile__name", text: name }),
        el("span", { class: "ak-tile__says", text: says }),
      ]);
    }
    function tiles() {
      var rows = data.responses;
      var w = waiting();
      var asked = w.filter(function (r) { return r.hereAllYearFollowUp; }).length;
      return el("ul", { class: "ak-tiles", "data-fb-tiles": true }, [
        tile(rows.length, "Answers so far", rows.filter(function (r) { return r.anonymous; }).length + " anonymous"),
        tile(w.length, "Waiting to be contacted", asked ? asked + " asked about HERE ALL YEAR" : "", w.length > 0),
        tile(rows.filter(function (r) { return r.mayQuote; }).length, "Happy to be quoted", "Never with their name"),
        tile(data.newsletterSignups, "Newsletter sign ups", "Kept apart from the answers"),
      ]);
    }
    /** Bars of one colour, each with its words before it and its count after. of: how many answered. */
    function bars(list, of) {
      var most = Math.max.apply(null, list.map(function (b) { return b.count; }).concat([1]));
      return el("ul", { class: "fbk-bars" }, list.map(function (b) {
        var fill = el("span", { class: "fbk-bar__fill" });
        fill.style.width = Math.round((b.count / (of || most)) * 100) + "%";
        return el("li", { class: "fbk-bar" + (b.count ? "" : " is-none") }, [
          el("span", { class: "fbk-bar__label", text: b.label }),
          el("span", { class: "fbk-bar__track", "aria-hidden": "true" }, [fill]),
          el("span", { class: "fbk-bar__n" }, [String(b.count), of && b.count ? el("span", { class: "fbk-bar__pc", text: " " + Math.round((b.count / of) * 100) + "%" }) : null]),
        ]);
      }));
    }
    function comments(list, label) {
      if (!list || !list.length) return null;
      return el("details", { class: "fbk-comments" }, [
        el("summary", {}, [(label ? label + " " : "") + "Read " + kit.plural(list.length, "comment", "comments")]),
        el("ul", { class: "fbk-said" }, list.map(function (c) { return el("li", { text: c }); })),
      ]);
    }
    function grid(item) {
      var table = el("table", { class: "admin-table ak-cards" }, [
        el("thead", {}, [el("tr", {}, [el("th", { scope: "col" }, [el("span", { class: "sr-only", text: "What we asked" })])].concat(item.heads.map(function (h) { return el("th", { scope: "col", text: h }); })))]),
        el("tbody", {}, item.rows.map(function (row) {
          return el("tr", {}, [el("td", { class: "ak-cards__lead", role: "rowheader", text: row.label })].concat(row.counts.map(function (c) {
            return el("td", { class: c ? "" : "is-none", text: String(c) });
          })));
        })),
      ]);
      kit.labelCells(table);
      return el("div", { class: "admin-table-wrap" }, [table]);
    }
    function question(item) {
      var kids = [el("h4", { class: "fbk-q__label", text: item.label })];
      var many = item.kind === "checks" || item.kind === "ideas";
      if (item.kind === "scale") {
        if (item.n) {
          kids.push(el("p", { class: "fbk-score" }, [el("b", { text: String(item.average) }), " out of 5, from " + kit.plural(item.n, "answer", "answers")]));
          kids.push(bars(item.bars, item.n));
        }
        if (item.na && item.na.count) kids.push(el("p", { class: "ak-hint", text: item.na.label + ": " + item.na.count }));
      } else if (item.kind === "grid") {
        if (item.n) kids.push(grid(item));
      } else if (item.kind === "three") {
        kids.push(el("ul", { class: "fbk-words" }, item.bars.map(function (b) {
          return el("li", {}, [b.label, b.count > 1 ? el("b", { text: " " + b.count }) : null]);
        })));
      } else if (item.bars && item.n) {
        kids.push(el("p", { class: "ak-hint", text: kit.plural(item.n, "answer", "answers") + (many ? ". People could tick more than one." : "") }));
        kids.push(bars(item.bars, item.n));
      }
      kids.push(comments(item.comments, item.moreLabel));
      return el("div", { class: "fbk-q" }, kids);
    }
    function rolePicker(where) {
      var pick = el("select", { "data-fb-role": where, id: "fbkRole-" + where }, [el("option", { value: "", text: "Everyone (" + data.responses.length + ")" })].concat(
        tally(survey.ROLES, data.responses.map(function (r) { return r.roles || []; })).filter(some).map(function (t) {
          return el("option", { value: t.id, text: t.label + " (" + t.count + ")" });
        })
      ));
      pick.value = role;
      return el("div", { class: "ak-field fbk-pick" }, [el("label", { for: "fbkRole-" + where, text: "Show answers from" }), pick]);
    }

    // ---- Summary ----
    function drawSummary() {
      var s = summarise(survey, narrowed());
      var who = el("div", { class: "fbk-pair" }, [
        el("section", { class: "ak-card" }, [el("h3", { class: "fbk-h", text: "Who answered" }), bars(s.roles, 0), el("p", { class: "ak-hint", text: "Somebody who ticked two is counted in both." })]),
        el("section", { class: "ak-card" }, [el("h3", { class: "fbk-h", text: "Where they came from" }), bars(s.from, 0)]),
      ]);
      body("summary").replaceChildren.apply(body("summary"), [rolePicker("summary"), who].concat(s.sections.map(function (sec) {
        var isOpen = has(folded, sec.id) ? folded[sec.id] : sec.id === "core";
        return el("details", { class: "ak-item fbk-sec", "data-fb-sec": sec.id, open: isOpen }, [
          el("summary", { class: "ak-item__face" }, [
            el("span", { class: "ak-item__main" }, [
              el("span", { class: "ak-item__name", text: sec.title }),
              el("span", { class: "ak-item__meta", text: kit.plural(sec.items.length, "question", "questions") + " with answers" }),
            ]),
            el("span", { class: "ak-item__chev", "aria-hidden": "true" }),
          ]),
          el("div", { class: "ak-item__more" }, sec.items.map(question)),
        ]);
      })));
    }

    // ---- To contact ----
    function person(r) {
      var done = r.followUpStatus === "contacted";
      var how = mapWords(TALK_HOW, r.talkHow);
      var when = mapWords(TALK_WHEN, r.talkWhen);
      var note = has(drafts, r.id) ? drafts[r.id] : r.followUpNotes || "";
      var s = said[r.id];
      function fact(name, value) {
        return value ? [el("dt", { text: name }), el("dd", {}, [value])] : [];
      }
      return el("li", { class: "ak-card fbk-person" + (done ? " is-done" : "") }, [
        el("h3", { class: "fbk-person__name", tabindex: "-1", text: r.name || "No name given" }),
        el("p", { class: "fbk-person__who", text: [r.organisation, rolesOf(survey, r).join(", "), dayWords(r.answeredOn)].filter(Boolean).join(" · ") }),
        el("p", { class: "fbk-marks" }, [
          done ? el("span", { class: "ak-mark ak-mark--ok", text: "Contacted" }) : el("span", { class: "ak-mark ak-mark--wait", text: "Waiting" }),
          r.hereAllYearFollowUp ? el("span", { class: "ak-mark ak-mark--bad", text: "Asked about HERE ALL YEAR" }) : null,
        ]),
        el("dl", { class: "ak-facts" }, [].concat(
          fact("Email", r.email && el("a", { href: "mailto:" + r.email, text: r.email })),
          fact("Phone", r.phone && el("a", { href: "tel:" + r.phone.replace(/[^\d+]/g, ""), text: r.phone })),
          fact("How", how.join(" or ")),
          fact("When", when.join(" or ")),
          data.mayEdit ? [] : fact("Notes", r.followUpNotes)
        )),
        data.mayEdit ? el("div", { class: "ak-field" }, [
          el("label", { for: "fbkNotes-" + r.id, text: "Your notes" }),
          notesBox(r, note),
        ]) : null,
        data.mayEdit ? el("div", { class: "ak-actions" }, [
          el("button", { class: "admin-btn" + (done ? " ak-btn--plain" : ""), type: "button", "data-fb-status": r.id, disabled: !!busy[r.id], text: done ? "Put back on the list" : "Tick off as contacted" }),
          el("button", { class: "admin-btn ak-btn--plain", type: "button", "data-fb-save": r.id, disabled: !!busy[r.id], text: "Save notes" }),
        ]) : null,
        s ? el("p", { class: "admin-action-status is-" + s.kind, text: s.text }) : null,
      ]);
    }
    function notesBox(r, note) {
      var box = el("textarea", { id: "fbkNotes-" + r.id, "data-fb-notes": r.id, rows: "2", maxlength: "2000" });
      box.value = note;
      return box;
    }
    function drawContact() {
      var w = waiting();
      var done = data.responses.filter(function (r) { return r.followUpStatus === "contacted"; });
      // Whoever asked about HERE ALL YEAR first: they are waiting for something in particular.
      w = w.filter(function (r) { return r.hereAllYearFollowUp; }).concat(w.filter(function (r) { return !r.hereAllYearFollowUp; }));
      var kids = [el("p", { class: "ak-lede", text: "Everyone who said they are happy for you to get in touch. Anonymous answers are never here." })];
      if (!w.length) kids.push(empty(done.length ? "Everybody has been contacted." : "Nobody has asked to be contacted yet."));
      else kids.push(el("ul", { class: "ak-list" }, w.map(person)));
      if (done.length) kids.push(el("h3", { class: "ak-group", text: "Contacted" }), el("ul", { class: "ak-list" }, done.map(person)));
      body("contact").replaceChildren.apply(body("contact"), kids);
    }

    // ---- Quotes ----
    function drawQuotes() {
      var list = data.responses.filter(function (r) { return r.mayQuote && commentsOf(survey, r).length; });
      var show = kept === "kept" ? list.filter(function (r) { return r.quotable; }) : list;
      function seg(key, text) {
        return el("button", { class: "admin-seg", type: "button", "data-fb-kept": key, "aria-pressed": String(kept === key), text: text });
      }
      var kids = [
        el("p", { class: "ak-lede", text: "Only people who said yes to being quoted. Names are left out here, but read each one before you use it in case somebody is named in the comment itself." }),
        list.length ? el("div", { class: "admin-segmented", role: "group", "aria-label": "Which quotes to show" }, [
          seg("all", "All (" + list.length + ")"), seg("kept", "Kept (" + list.filter(function (r) { return r.quotable; }).length + ")"),
        ]) : null,
      ];
      if (!show.length) kids.push(empty(list.length ? "None kept yet. Press Keep this one beside any you like." : "No comments to quote yet."));
      else kids.push(el("ul", { class: "ak-list" }, show.map(function (r) {
        var s = said["q" + r.id];
        return el("li", { class: "ak-card fbk-quote" }, commentsOf(survey, r).map(function (c) {
          return el("figure", { class: "fbk-quote__one" }, [
            el("figcaption", { text: c.label }),
            el("blockquote", { text: c.text }),
            el("button", { class: "admin-link", type: "button", "data-fb-copy": true, text: "Copy these words" }),
          ]);
        }).concat([
          el("p", { class: "fbk-person__who", text: rolesOf(survey, r).join(", ") }),
          data.mayEdit
            ? el("div", { class: "ak-actions" }, [el("button", { class: "admin-btn" + (r.quotable ? "" : " ak-btn--plain"), type: "button", "data-fb-keep": r.id, disabled: !!busy[r.id], "aria-pressed": String(r.quotable), text: r.quotable ? "Kept" : "Keep this one" })])
            : r.quotable ? el("p", { class: "fbk-marks" }, [el("span", { class: "ak-mark ak-mark--ok", text: "Kept" })]) : null,
          s ? el("p", { class: "admin-action-status is-" + s.kind, text: s.text }) : null,
        ]));
      })));
      body("quotes").replaceChildren.apply(body("quotes"), kids.filter(Boolean));
    }

    // ---- All answers ----
    function fullAnswer(r) {
      var out = [];
      function facts(title, pairs) {
        pairs = pairs.filter(function (p) { return p[1]; });
        if (!pairs.length) return;
        out.push(el("section", { class: "fbk-full" }, [
          el("h3", { class: "fbk-full__title", text: title }),
          el("dl", { class: "fbk-answers" }, pairs.reduce(function (kids, p) { return kids.concat([el("dt", { text: p[0] }), el("dd", { text: p[1] })]); }, [])),
        ]));
      }
      facts("Who they are", [
        ["In their words", r.roleOther], ["Organisation", r.organisation], ["Email", r.email], ["Phone", r.phone],
        ["How they like to talk", mapWords(TALK_HOW, r.talkHow).join(" or ")], ["When they like to talk", mapWords(TALK_WHEN, r.talkWhen).join(" or ")],
        ["May we quote them?", yes(r.mayQuote)],
      ]);
      partsOf(survey).forEach(function (p) {
        var pairs = [];
        p.qs.forEach(function (q) {
          if (q.t === "grid") q.rows.forEach(function (row) { pairs.push([row[1], wordsOf(q.opts, (r.answers || {})[q.id + "_" + row[0]])]); });
          else if (q.id !== "quote") pairs.push([q.label, answerWords(survey, q, r)]);
          if (q.more) pairs.push([q.more.label, comment(r, q.more.id)]);
        });
        facts(p.title, pairs);
      });
      return out;
    }
    function drawAnswers() {
      var rows = narrowed();
      var kids = [rolePicker("answers"), el("ul", { class: "ak-list" }, rows.slice(0, shown).map(function (r) {
        var isOpen = !!openIds[r.id];
        return el("li", { class: "ak-item" + (isOpen ? " is-open" : "") }, [
          el("button", { class: "ak-item__face", type: "button", "data-fb-open": r.id, "aria-expanded": String(isOpen), "aria-controls": "fbkFull-" + r.id }, [
            el("span", { class: "ak-item__main" }, [
              el("span", { class: "ak-item__name", text: r.anonymous ? "Anonymous" : r.name || "No name given" }),
              el("span", { class: "ak-item__meta", text: rolesOf(survey, r).concat([dayWords(r.answeredOn)], has(SOURCES, r.src) ? [SOURCES[r.src]] : []).join(" · ") }),
            ]),
            el("span", { class: "ak-item__chev", "aria-hidden": "true" }),
          ]),
          el("div", { class: "ak-item__more", id: "fbkFull-" + r.id, hidden: !isOpen }, isOpen ? fullAnswer(r) : []),
        ]);
      }))];
      if (rows.length > shown) kids.push(el("div", { class: "ak-actions fbk-more" }, [el("button", { class: "admin-btn ak-btn--plain", type: "button", "data-fb-more": true, text: "Show " + Math.min(PAGE, rows.length - shown) + " more" })]));
      body("answers").replaceChildren.apply(body("answers"), kids);
    }

    function drawCounts() {
      mount.querySelector("[data-fb-tiles]").replaceWith(tiles());
      mount.querySelector("[data-fb-waiting]").textContent = waiting().length ? String(waiting().length) : "";
    }
    function draw() {
      if (!data.responses.length) {
        mount.replaceChildren(tiles(), empty(WORDS.none));
        return;
      }
      var was = parts ? parts.current() : null;
      var names = [["summary", "Summary"], ["contact", "To contact"], ["quotes", "Quotes"], ["answers", "All answers"]];
      mount.replaceChildren.apply(mount, [
        tiles(),
        el("div", { class: "ak-actions fbk-top" }, [
          el("button", { class: "admin-btn ak-btn--plain", type: "button", "data-fb-download": true, text: "Download a spreadsheet" }),
          el("span", { class: "ak-says", text: "Every answer, one row each. It holds names and contact details, so keep it somewhere safe." }),
        ]),
        el("div", { class: "ak-parts", role: "group", "aria-label": "Which part to show" }, names.map(function (n) {
          return el("button", { class: "ak-part-btn", type: "button", "data-akpart": n[0], "aria-pressed": "false" }, [n[1], n[0] === "contact" ? el("b", { class: "fbk-count", "data-fb-waiting": true }) : null]);
        })),
      ].concat(names.map(function (n) {
        return el("div", { class: "ak-part fbk-part", "data-akpart-body": n[0], role: "region", "aria-label": n[1], hidden: true });
      }), [el("p", { class: "sr-only", role: "status", "data-fb-live": true })]));
      drawSummary();
      drawContact();
      drawQuotes();
      drawAnswers();
      drawCounts();
      parts = kit.wireParts(mount, { start: was || "summary" });
    }

    /** Reads every answer afresh and draws it. A later read, or signing out, makes an earlier one moot. */
    function load() {
      reads += 1;
      var mine = reads;
      return api(API)
        .then(function (d) {
          if (mine !== reads) return;
          data = d;
          draw();
        })
        .catch(function (err) {
          if (mine === reads) mount.replaceChildren(status((err && err.message) || WORDS.failed, "error"));
        });
    }
    function open() {
      said = {};
      mount.replaceChildren(status(WORDS.loading));
      return load();
    }
    /** Signing out: nothing of the last person's is left for the next one to sign in on this page. */
    function reset() {
      reads += 1;
      visit += 1;
      data = parts = null;
      role = "";
      kept = "all";
      shown = PAGE;
      openIds = {};
      folded = {};
      drafts = {};
      said = {};
      busy = {};
      mount.replaceChildren();
    }

    /** Redraws a part. Somebody typing notes in it stays where they are, in the box they were in. */
    function redrawn(redraw) {
      var at = doc.activeElement;
      var id = at && mount.contains(at) ? at.getAttribute("data-fb-notes") : null;
      var from = id && at.selectionStart;
      var to = id && at.selectionEnd;
      redraw();
      var box = id && mount.querySelector('[data-fb-notes="' + id + '"]');
      if (!box) return;
      box.focus({ preventScroll: true });
      box.setSelectionRange(from, to);
    }
    function announce(text) {
      var live = mount.querySelector("[data-fb-live]");
      if (live) live.textContent = text;
    }

    /**
     * Saves one change to one response, then puts it on the screen. opts: key, where to say how it
     * went; button, the attribute of the button pressed; redraw, the part it is in; apply, the change
     * made here; says, what a screen reader hears; next, where to go when it worked.
     */
    function save(id, change, opts) {
      var r = byId(id);
      if (!r || busy[id]) return;
      // A second press while the first is on its way would send it twice. Kept here and not only on the
      // buttons, so that somebody else's save finishing cannot bring them back early.
      busy[id] = true;
      setBusy(id);
      var here = visit;
      var read = reads;
      var ok = false;
      api(API + "/" + encodeURIComponent(id), change)
        .then(function () {
          ok = true;
        })
        .catch(function (err) {
          if (here === visit) said[opts.key] = { text: (err && err.message) || WORDS.saveFailed, kind: "error" };
        })
        .then(function () {
          if (here !== visit) return null; // signed out meanwhile
          delete busy[id];
          if (ok) {
            delete said[opts.key];
            opts.apply(r);
          }
          // Reopened meanwhile: what is on the way or on screen may be from before this change.
          if (read !== reads) return load();
          var at = doc.activeElement;
          var free = !at || at === doc.body || at.getAttribute(opts.button) === String(id);
          redrawn(opts.redraw);
          drawCounts();
          announce(ok ? opts.says : said[opts.key].text);
          if (free) {
            var to = (ok && opts.next && opts.next()) || mount.querySelector("[" + opts.button + '="' + id + '"]');
            if (to && !to.closest("[hidden]")) to.focus();
          }
          return null;
        });
    }
    function setBusy(id) {
      Array.prototype.forEach.call(mount.querySelectorAll('[data-fb-status="' + id + '"],[data-fb-save="' + id + '"],[data-fb-keep="' + id + '"]'), function (b) {
        b.disabled = !!busy[id];
      });
    }

    mount.addEventListener("click", function (ev) {
      var b = ev.target && ev.target.closest ? ev.target.closest("button") : null;
      if (!b || !data) return;
      var id;
      if (b.hasAttribute("data-fb-download")) {
        kit.downloadCsv(todayFile(), spreadsheet(survey, data.responses), win);
      } else if (b.hasAttribute("data-fb-status")) {
        id = b.getAttribute("data-fb-status");
        var to = byId(id).followUpStatus === "contacted" ? "to_contact" : "contacted";
        var name = byId(id).name || "That person";
        save(id, { status: to }, {
          key: id, button: "data-fb-status", redraw: drawContact,
          says: name + (to === "contacted" ? " is ticked off as contacted." : " is back on the list."),
          apply: function (r) {
            r.followUpStatus = to;
            if (win.AdminFeedbackCount) win.AdminFeedbackCount.refresh();
          },
          // Their card has moved, so go to whoever is waiting next: to the name, not to a button.
          next: function () { return mount.querySelector(".fbk-person__name"); },
        });
      } else if (b.hasAttribute("data-fb-save")) {
        id = b.getAttribute("data-fb-save");
        var note = (has(drafts, id) ? drafts[id] : byId(id).followUpNotes || "").trim();
        save(id, { notes: note }, {
          key: id, button: "data-fb-save", redraw: drawContact, says: "Notes saved.",
          apply: function (r) {
            r.followUpNotes = note || null;
            // Typing that went on while it was saving is kept, still unsaved.
            if (has(drafts, id) && drafts[id].trim() !== note) return;
            delete drafts[id];
            said[id] = { text: "Saved.", kind: "ok" };
          },
        });
      } else if (b.hasAttribute("data-fb-keep")) {
        id = b.getAttribute("data-fb-keep");
        var keep = !byId(id).quotable;
        save(id, { quotable: keep }, {
          key: "q" + id, button: "data-fb-keep", redraw: drawQuotes, says: keep ? "Kept." : "No longer kept.",
          apply: function (r) { r.quotable = keep; },
        });
      } else if (b.hasAttribute("data-fb-kept")) {
        kept = b.getAttribute("data-fb-kept");
        drawQuotes();
        mount.querySelector('[data-fb-kept="' + kept + '"]').focus({ preventScroll: true });
      } else if (b.hasAttribute("data-fb-copy")) {
        kit.copyText(b.parentNode.querySelector("blockquote").textContent, win).then(function (ok) {
          b.textContent = ok ? "Copied" : "Could not copy. Select the words instead.";
        });
      } else if (b.hasAttribute("data-fb-open")) {
        id = b.getAttribute("data-fb-open");
        openIds[id] = !openIds[id];
        drawAnswers();
        mount.querySelector('[data-fb-open="' + id + '"]').focus({ preventScroll: true });
      } else if (b.hasAttribute("data-fb-more")) {
        var next = shown;
        shown += PAGE;
        drawAnswers();
        mount.querySelectorAll("[data-fb-open]")[next].focus({ preventScroll: true });
      }
    });
    mount.addEventListener("input", function (ev) {
      var id = ev.target && ev.target.getAttribute ? ev.target.getAttribute("data-fb-notes") : null;
      if (!id) return;
      drafts[id] = ev.target.value;
      if (!said[id]) return;
      // "Saved." is no longer true once there is something new to save.
      delete said[id];
      var old = ev.target.closest(".fbk-person").querySelector(".admin-action-status");
      if (old) old.remove();
    });
    mount.addEventListener("change", function (ev) {
      var where = ev.target && ev.target.getAttribute ? ev.target.getAttribute("data-fb-role") : null;
      if (!where) return;
      role = ev.target.value;
      shown = PAGE;
      drawSummary();
      drawAnswers();
      mount.querySelector('[data-fb-role="' + where + '"]').focus({ preventScroll: true });
    });
    // "toggle" does not bubble, so it is caught on the way down. Remembered so that narrowing the
    // Summary to one kind of person leaves open whatever was open.
    mount.addEventListener("toggle", function (ev) {
      var sec = ev.target && ev.target.getAttribute ? ev.target.getAttribute("data-fb-sec") : null;
      if (sec && ev.target.isConnected) folded[sec] = ev.target.open;
    }, true);

    return { open: open, reset: reset };
  }

  if (typeof module !== "undefined" && module.exports) {
    module.exports = {
      initAdminFeedback: initAdminFeedback, summarise: summarise, spreadsheet: spreadsheet, commentsOf: commentsOf,
      WORDS: WORDS, TALK_HOW: TALK_HOW, TALK_WHEN: TALK_WHEN, SOURCES: SOURCES,
    };
  } else {
    window.AdminFeedback = initAdminFeedback(document, window);
  }
})();
