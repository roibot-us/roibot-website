/* ROIBOT.us operator interviews page. Talks only to /api/session, /api/iv-admin and /api/iv-export. */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var data = null;
  var f = $("invite-form");

  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function show(id, on) { $(id).hidden = !on; }
  function when(t) { return t ? new Date(t).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : ""; }
  function api(path, opts) {
    return fetch(path, Object.assign({ credentials: "same-origin", headers: { "Content-Type": "application/json" } }, opts || {}))
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { j._status = r.status; return j; }); });
  }
  function linkFor(token) { return location.origin + "/interview/?k=" + token; }
  function notice(text) { var n = $("notice"); n.textContent = text; show("notice", true); }
  function tip(text) { var t = $("tip"); t.textContent = text; t.style.left = "50%"; t.style.bottom = "24px"; t.style.transform = "translateX(-50%)"; t.hidden = false; setTimeout(function () { t.hidden = true; }, 1800); }
  function copy(text) {
    (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(function () { tip("Link copied"); }, function () { window.prompt("Copy this link", text); });
  }

  // Layout preview with made-up people and answers (?sample), only away from the real site.
  if (/[?&]sample\b/.test(location.search) && !/(^|\.)roibot\.us$/.test(location.hostname)) {
    api("/api/iv-form?schema=1").then(function (pub) {
      var now = Date.now(), H = 3600000;
      var schema = Object.assign({}, pub.schema, { tests: { B2: ["H1"], B3: ["H2"], E1: ["H7"], R3: ["H11"] } });
      data = { sample: true, keepDays: 400, schema: schema, config: { openLink: false },
        invites: [
          { token: "SAMPLEaaaaaaaaaa", name: "Jordan Lee", company: "Example Fulfillment", role: "VP of operations", mode: "short", created: now - 50 * H, opened: now - 30 * H, submitted: now - 28 * H, notes: "Made-up person for this preview." },
          { token: "SAMPLEbbbbbbbbbb", name: "Sam Ortiz", company: "Sample 3PL", mode: "full", created: now - 20 * H, opened: now - 3 * H },
          { token: "SAMPLEcccccccccc", name: "Alex Kim", company: "Demo Logistics", mode: "short", created: now - 2 * H, disabled: true } ],
        responses: [
          { id: "SAMPLEaaaaaaaaaa", invite: "SAMPLEaaaaaaaaaa", source: "invite", mode: "short", submitted: now - 28 * H, updated: now - 28 * H,
            contact: { name: "Jordan Lee", company: "Example Fulfillment", role: "VP of operations" },
            answers: { B2: "Cost per order, fully loaded.", B3: "Under 18 months; most contracts are 3 years.", E1: "Maybe 40% by hand.", R3: "A few thousand dollars a site." },
            numbers: { orders_normal_day: "1,200", orders_peak_day: "3k", pick_method: "Batch", loaded_cost_hour: "$24.50" },
            parsed: { orders_normal_day: 1200, orders_peak_day: 3000, loaded_cost_hour: 24.5 }, note: "", flags: [], seconds: 640, botCheck: "human",
            original: { answers: { B2: "Cost per order.", B3: "Under 18 months; most contracts are 3 years.", E1: "Maybe 40% by hand.", R3: "A few thousand dollars a site." },
              numbers: { orders_normal_day: "1,200", orders_peak_day: "2,500", pick_method: "Batch", loaded_cost_hour: "$24.50" }, note: "" },
            editedByYou: now - 26 * H, reviewed: now - 26 * H, callNotes: "On the call: peak is closer to 3,000 since the new beauty client. Wants a look at batch vs zone." },
          { id: "oSAMPLEdddddddddd", source: "open-link", mode: "full", submitted: now - 5 * H, updated: now - 5 * H,
            contact: { company: "Anonymous warehouse" }, answers: { R3: "Per site per year, like our WMS." }, numbers: { orders_normal_day: "900", orders_peak_day: "400" }, parsed: { orders_normal_day: 900, orders_peak_day: 400 },
            flags: ["Peak day is below a normal day", "Sent within 90 seconds of opening"], seconds: 41, botCheck: "human" } ] };
      show("controls", true); render(data); show("dash", true);
    });
    return;
  }

  // ---------- sign in (same password as the metrics page) ----------
  api("/api/session").then(function (s) {
    if (s._status !== 200) return notice("The interview service isn't running on this deployment.");
    if (!s.passwordSet) return notice("Sign-in isn't set up yet. The site owner sets the password in the hosting settings.");
    if (!s.storeConnected) return notice("The data store isn't connected to this deployment.");
    if (!s.signedIn) { show("login", true); $("pw").focus(); return; }
    load();
  }).catch(function () { notice("Couldn't reach the server. Check your connection and reload."); });

  $("login-form").addEventListener("submit", function (e) {
    e.preventDefault();
    var btn = e.target.querySelector("button"); btn.disabled = true; $("login-error").textContent = "";
    api("/api/session", { method: "POST", body: JSON.stringify({ password: $("pw").value }) }).then(function (r) {
      btn.disabled = false;
      if (r.ok) { $("pw").value = ""; show("login", false); load(); return; }
      $("login-error").textContent = r.error === "too-many-tries" ? "Too many tries. Wait 15 minutes and try again." : "That password isn't right.";
    }).catch(function () { btn.disabled = false; $("login-error").textContent = "Couldn't reach the server. Try again."; });
  });
  $("logout").addEventListener("click", function () { api("/api/session", { method: "DELETE" }).then(function () { location.reload(); }); });
  $("refresh").addEventListener("click", function () { load(); });

  function load() {
    show("controls", true);
    api("/api/iv-admin").then(function (d) {
      if (d._status === 401) { show("dash", false); show("controls", false); show("login", true); return; }
      if (d._status !== 200) return notice("Couldn't load the interviews. Try Refresh.");
      data = d; render(d); show("dash", true);
    });
  }

  function statusOf(inv, resp) {
    if (inv.disabled) return ["Switched off", "off"];
    if (resp && resp.submitted && inv.allowEdit) return ["Reopened", "mid"];
    if (resp && resp.reviewed) return ["Reviewed", "ok"];
    if (resp && resp.source === "call") return ["From the call", "seen"];
    if (resp && resp.submitted) return ["Answered", "ok"];
    if (resp) return ["In progress", "mid"];
    if (inv.opened) return ["Opened", "seen"];
    return ["Not opened", ""];
  }

  function render(d) {
    var byId = {}; d.responses.forEach(function (r) { byId[r.id] = r; });
    var answered = d.responses.filter(function (r) { return r.submitted; });
    var open = answered.filter(function (r) { return r.source === "open-link"; }).length;
    var kp = $("kpis"); kp.textContent = "";
    [["Invites", d.invites.length], ["Opened", d.invites.filter(function (i) { return i.opened; }).length],
     ["Answered", answered.length - open], ["Reviewed", d.responses.filter(function (r) { return r.reviewed; }).length], ["To look at", d.responses.filter(function (r) { return (r.flags || []).length; }).length]].forEach(function (k) {
      var c = el("div", "m-kpi"); c.appendChild(el("div", "m-kpi-label", k[0])); c.appendChild(el("div", "m-kpi-value", String(k[1]))); kp.appendChild(c);
    });

    var on = d.config && d.config.openLink;
    $("open-state").textContent = on ? "On" : "Off"; $("open-state").className = "iv-pill " + (on ? "ok" : "off");
    $("open-note").textContent = on ? "On: anyone with " + location.origin + "/interview/ can answer, with at most 3 sends a day from one network. Their answers are marked Open link." :
      "Off: only people with a personal link can answer." + (open ? " " + (open === 1 ? "1 earlier open-link answer is" : open + " earlier open-link answers are") + " kept below." : "");
    $("open-toggle").textContent = on ? "Turn off" : "Turn on";
    $("keep-note").textContent = "Answers are kept for about " + Math.round(d.keepDays / 30) + " months after their last change. The JSON download keeps each answer with the belief it tests and the numbers as parsed values, ready to load into a Pack.";

    // invites
    var w = $("invites"); w.textContent = "";
    if (!d.invites.length) { w.appendChild(el("p", "m-empty", "No invites yet. Make one above.")); }
    else {
      var t = el("table", "m-table"), hr = el("tr");
      ["Name", "Company", "Form", "Status", "Made", "Last answer", ""].forEach(function (h) { hr.appendChild(el("th", null, h)); });
      var th = el("thead"); th.appendChild(hr); t.appendChild(th);
      var tb = el("tbody");
      d.invites.forEach(function (inv) {
        var r = byId[inv.token], st = statusOf(inv, r), tr = el("tr");
        tr.appendChild(el("td", null, inv.name || "")); tr.appendChild(el("td", null, inv.company || ""));
        tr.appendChild(el("td", null, inv.mode === "short" ? "Short" : "Full"));
        var sc = el("td"); sc.appendChild(el("span", "iv-pill " + st[1], st[0])); tr.appendChild(sc);
        tr.appendChild(el("td", null, when(inv.created))); tr.appendChild(el("td", null, r ? when(r.updated) : ""));
        var actCell = el("td");
        var acts = [["Copy link", function () { copy(linkFor(inv.token)); }], ["Edit", function () { edit(inv); }],
          [inv.disabled ? "Switch on" : "Switch off", function () { act({ action: "switch", token: inv.token, on: Boolean(inv.disabled) }); }]];
        if (r && r.submitted && !inv.allowEdit && !inv.disabled) acts.push(["Let them change answers", function () { act({ action: "reopen", token: inv.token }); }]);
        if (!r) acts.push(["Enter answers from the call", function () { fromCall(inv); }]);
        acts.push(["Delete", function () { del("invite", inv.token, inv.name || inv.company); }]);
        acts.forEach(function (a) { var b = el("button", "m-link", a[0]); b.type = "button"; b.addEventListener("click", a[1]); actCell.appendChild(b); });
        tr.appendChild(actCell); tb.appendChild(tr);
      });
      t.appendChild(tb); w.appendChild(t);
    }

    // answers
    var invBy = {}; d.invites.forEach(function (i) { invBy[i.token] = i; });
    var a = $("answers"); a.textContent = "";
    if (!d.responses.length) { a.appendChild(el("p", "m-empty", "No answers yet.")); return; }
    d.responses.forEach(function (r) { a.appendChild(answerCard(r, invBy[r.invite], d.schema)); });
  }

  // An invite with no answers yet: write down what they said on the call.
  function fromCall(inv) {
    var a = $("answers"), empty = a.querySelector(".m-empty"); if (empty) empty.remove();
    var r = { id: inv.token, invite: inv.token, source: "call", mode: inv.mode, answers: {}, numbers: {}, note: "", contact: {}, fresh: true };
    var card = answerCard(r, inv, data.schema);
    a.insertBefore(card, a.firstChild); card.open = true;
    card.querySelector(".iv-review-open").click();
    card.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function answerCard(r, inv, schema) {
    var c = r.contact || {};
    var det = el("details", "iv-resp"), sum = el("summary");
    sum.appendChild(el("span", null, [c.name || (inv && inv.name), c.company || (inv && inv.company)].filter(Boolean).join(", ") || "No name given"));
    if (r.source !== "call") sum.appendChild(el("span", "iv-pill " + (r.submitted ? "ok" : "mid"), r.submitted ? "Sent" : "Saved, not sent"));
    sum.appendChild(el("span", "iv-pill " + (r.source === "open-link" ? "off" : "seen"), r.source === "open-link" ? "Open link, not invited" : r.source === "call" ? "From the call" : "Invited, " + (r.mode === "short" ? "short form" : "full form")));
    if (r.reviewed) sum.appendChild(el("span", "iv-pill ok", "Reviewed"));
    else if (r.reviewedBefore) sum.appendChild(el("span", "iv-pill warn", "Changed after your review"));
    if (r.editedByYou && r.source !== "call") sum.appendChild(el("span", "iv-pill seen", "Corrected by you"));
    var fl = r.flags || [];
    if (fl.length) sum.appendChild(el("span", "iv-pill warn", fl.length === 1 ? "1 thing to check" : fl.length + " things to check"));
    var n = Object.keys(r.answers || {}).length, m = Object.keys(r.numbers || {}).length;
    sum.appendChild(el("span", "m-muted m-small", [n + (n === 1 ? " answer" : " answers"), m + (m === 1 ? " number" : " numbers"), when(r.updated)].filter(Boolean).join(", ")));
    det.appendChild(sum);
    var body = el("div", "iv-body");
    var who = [c.role, c.email].filter(Boolean).join(" · ");
    if (who) body.appendChild(el("p", "m-small", who));
    if (fl.length) { var ul = el("ul", "iv-flags"); fl.forEach(function (x) { ul.appendChild(el("li", null, x)); }); body.appendChild(ul); }
    var meta = [];
    if (typeof r.seconds === "number") meta.push("Sent " + (r.seconds < 120 ? r.seconds + " seconds" : Math.round(r.seconds / 60) + " minutes") + " after opening the page");
    if (r.botCheck && r.botCheck !== "skipped") meta.push("Vercel bot check: " + ({ human: "looks human", bot: "said bot", bypassed: "bypassed", unchecked: "couldn't run" }[r.botCheck] || r.botCheck));
    if (meta.length) body.appendChild(el("p", "m-muted m-small", meta.join(" · ")));
    schema.sections.forEach(function (s) {
      var qs = s.questions.filter(function (q) { return r.answers && r.answers[q.id]; });
      if (!qs.length) return;
      body.appendChild(el("h3", null, s.title));
      var dl = el("dl", "iv-qa");
      qs.forEach(function (q) {
        var dt = el("dt", null, q.id + ". " + q.q);
        var tests = (schema.tests[q.id] || []).join(", ");
        if (tests) dt.appendChild(el("span", "iv-tests", tests));
        dl.appendChild(dt); dl.appendChild(el("dd", null, r.answers[q.id]));
        var was = r.original && r.original.answers ? r.original.answers[q.id] || "" : null;
        if (was != null && was !== r.answers[q.id]) dl.appendChild(el("dd", "iv-was", was ? "They wrote: " + was : "They left this empty"));
      });
      body.appendChild(dl);
    });
    if (m) {
      body.appendChild(el("h3", null, "Numbers"));
      var t = el("table", "m-table"), tb = el("tbody");
      schema.numberGroups.forEach(function (g) { g.fields.forEach(function (fl) {
        if (!r.numbers[fl.id]) return;
        var tr = el("tr"); tr.appendChild(el("td", null, fl.label)); tr.appendChild(el("td", null, r.numbers[fl.id] + (fl.unit ? " " + fl.unit : "")));
        var pv = r.parsed && r.parsed[fl.id]; tr.appendChild(el("td", "num m-muted", pv == null ? "" : "→ " + pv));
        var wasN = r.original && r.original.numbers ? r.original.numbers[fl.id] || "" : null;
        tr.appendChild(el("td", "iv-was", wasN != null && wasN !== r.numbers[fl.id] ? (wasN ? "They wrote " + wasN : "They left this empty") : ""));
        tb.appendChild(tr);
      }); });
      t.appendChild(tb); body.appendChild(t);
    }
    if (r.note) { body.appendChild(el("h3", null, "Anything else")); body.appendChild(el("p", "iv-qa", r.note)); }
    if (r.callNotes) { body.appendChild(el("h3", null, "Your notes from the call")); body.appendChild(el("p", "iv-qa", r.callNotes)); }
    if (r.reviewedBefore && !r.reviewed) body.appendChild(el("p", "iv-flags", "They changed their answers after your review" + (r.yourEarlier ? ". Your earlier corrections are kept in the JSON download." : ".")));
    if (inv && inv.notes) { body.appendChild(el("h3", null, "Your notes")); body.appendChild(el("p", null, inv.notes)); }
    var row = el("div", "iv-actions iv-left");
    var ed = el("button", "m-btn m-btn-primary iv-review-open", r.source === "call" && r.fresh ? "Enter answers" : "Correct after the call"); ed.type = "button";
    ed.addEventListener("click", function () { row.hidden = true; body.appendChild(reviewForm(r, schema, function () { row.hidden = false; })); });
    row.appendChild(ed);
    if (!r.fresh) {
      var mk = el("button", "m-btn", r.reviewed ? "Unmark reviewed" : "Mark reviewed"); mk.type = "button";
      mk.addEventListener("click", function () { saveReview(r, { answers: r.answers, numbers: r.numbers, note: r.note, callNotes: r.callNotes || "", reviewed: !r.reviewed }); });
      row.appendChild(mk);
      var b = el("button", "m-btn m-btn-quiet", "Delete these answers"); b.type = "button";
      b.addEventListener("click", function () { del("resp", r.id, "these answers"); });
      row.appendChild(b);
    }
    body.appendChild(row);
    det.appendChild(body);
    return det;
  }

  // ---------- correct answers after the call ----------
  // Every question and number is open to change here, the ones they skipped too. Their own answers
  // stay as they sent them in the store and the "as sent" download; the form never shows them your changes.
  function reviewForm(r, schema, done) {
    var fm = el("form", "iv-form iv-review");
    fm.appendChild(el("p", "m-small m-muted", r.source === "call" ? "Write down what they told you on the call. If they fill in the form later, their answers become the main ones and yours are kept in the JSON download." :
      "Change what you heard on the call. Their answers as they sent them are kept apart, and they never see your changes."));
    var short = r.mode === "short" && schema.short ? schema.short : null;
    schema.sections.forEach(function (s) {
      var fs = el("fieldset", "iv-mode"); fs.appendChild(el("legend", null, s.title));
      s.questions.forEach(function (q) {
        var lab = el("label", null, q.id + ". " + q.q + (short && short.questions.indexOf(q.id) < 0 ? " (full form)" : ""));
        var ta = el("textarea"); ta.rows = 2; ta.maxLength = 3000; ta.name = "q_" + q.id; ta.value = (r.answers && r.answers[q.id]) || "";
        lab.appendChild(ta); fs.appendChild(lab);
      });
      fm.appendChild(fs);
    });
    var ng = el("fieldset", "iv-mode"); ng.appendChild(el("legend", null, "Numbers"));
    var grid = el("div", "iv-grid");
    schema.numberGroups.forEach(function (g) { g.fields.forEach(function (fl) {
      var lab = el("label", null, fl.label + (fl.unit ? " (" + fl.unit + ")" : "")), inp;
      if (fl.type === "choice") {
        inp = el("select"); inp.appendChild(el("option", null, ""));
        fl.options.forEach(function (o) { var op = el("option", null, o); op.value = o; inp.appendChild(op); });
      } else { inp = el("input"); inp.maxLength = fl.type === "text" ? 300 : 60; }
      inp.name = "n_" + fl.id; inp.value = (r.numbers && r.numbers[fl.id]) || "";
      lab.appendChild(inp); grid.appendChild(lab);
    }); });
    ng.appendChild(grid); fm.appendChild(ng);
    var nl = el("label", null, "Anything else they said"); var nt = el("textarea"); nt.rows = 2; nt.name = "note"; nt.value = r.note || ""; nl.appendChild(nt); fm.appendChild(nl);
    var cl = el("label", null, "Your notes from the call (private)"); var ct = el("textarea"); ct.rows = 3; ct.maxLength = 4000; ct.name = "callNotes"; ct.value = r.callNotes || ""; cl.appendChild(ct); fm.appendChild(cl);
    var rl = el("label", "iv-check"); var rc = el("input"); rc.type = "checkbox"; rc.name = "reviewed"; rc.checked = true; rl.appendChild(rc); rl.appendChild(document.createTextNode(" Mark as reviewed")); fm.appendChild(rl);
    var err = el("p", "m-error"); err.setAttribute("role", "alert");
    var acts = el("div", "iv-actions");
    var cancel = el("button", "m-btn m-btn-quiet", "Cancel"); cancel.type = "button";
    cancel.addEventListener("click", function () { if (r.fresh) { load(); return; } fm.remove(); done(); });
    var save = el("button", "m-btn m-btn-primary", "Save"); save.type = "submit";
    acts.appendChild(cancel); acts.appendChild(save); fm.appendChild(err); fm.appendChild(acts);
    fm.addEventListener("submit", function (e) {
      e.preventDefault();
      var answers = {}, numbers = {};
      Array.prototype.forEach.call(fm.elements, function (x) {
        if (!x.name || !x.value.trim()) return;
        if (x.name.indexOf("q_") === 0) answers[x.name.slice(2)] = x.value;
        else if (x.name.indexOf("n_") === 0) numbers[x.name.slice(2)] = x.value.trim();
      });
      save.disabled = true;
      saveReview(r, { answers: answers, numbers: numbers, note: nt.value, callNotes: ct.value, reviewed: rc.checked }, function (msg) { save.disabled = false; err.textContent = msg; });
    });
    setTimeout(function () { var first = fm.querySelector("textarea"); if (first) first.focus(); }, 0);
    return fm;
  }
  function saveReview(r, body, fail) {
    if (data && data.sample) { tip("Sample page: nothing is saved"); if (fail) fail(""); return; }
    api("/api/iv-admin", { method: "POST", body: JSON.stringify(Object.assign({ action: "review", id: r.id }, body)) }).then(function (res) {
      if (res.ok) { tip(body.reviewed ? "Saved and marked reviewed" : "Saved"); load(); return; }
      var msg = res._status === 401 ? "Signed out. Reload and sign in." : "That didn't save. Try again.";
      if (fail) fail(msg); else tip(msg);
    });
  }

  // ---------- make or change an invite ----------
  function edit(inv) {
    f.token.value = inv.token; f.name.value = inv.name || ""; f.company.value = inv.company || ""; f.role.value = inv.role || "";
    f.email.value = inv.email || ""; f.intro.value = inv.intro || ""; f.notes.value = inv.notes || "";
    f.querySelector('input[name=mode][value="' + (inv.mode === "short" ? "short" : "full") + '"]').checked = true;
    $("invite-save").textContent = "Save changes"; show("invite-cancel", true); show("made", false);
    f.scrollIntoView({ behavior: "smooth", block: "start" }); f.name.focus();
  }
  function resetForm() { f.reset(); f.token.value = ""; $("invite-save").textContent = "Make their link"; show("invite-cancel", false); }
  $("invite-cancel").addEventListener("click", resetForm);

  f.addEventListener("submit", function (e) {
    e.preventDefault();
    $("invite-error").textContent = "";
    var body = { name: f.name.value, company: f.company.value, role: f.role.value, email: f.email.value, intro: f.intro.value, notes: f.notes.value,
      mode: f.querySelector("input[name=mode]:checked").value };
    if (f.token.value) body.token = f.token.value;
    if (!body.name.trim() && !body.company.trim()) { $("invite-error").textContent = "Add a name or a company."; return; }
    var btn = $("invite-save"); btn.disabled = true;
    api("/api/iv-admin", { method: "POST", body: JSON.stringify(body) }).then(function (r) {
      btn.disabled = false;
      if (!r.ok) { $("invite-error").textContent = r._status === 401 ? "Signed out. Reload and sign in." : "That didn't save. Try again."; return; }
      var inv = r.invite, link = linkFor(inv.token);
      $("made-who").textContent = [inv.name, inv.company].filter(Boolean).join(" at ");
      $("made-link").value = link;
      var first = (inv.name || "").trim().split(/\s+/)[0];
      $("made-mail").href = "mailto:" + encodeURIComponent(inv.email || "") + "?subject=" + encodeURIComponent("A few questions about your warehouse") +
        "&body=" + encodeURIComponent("Hi" + (first ? " " + first : "") + ",\n\nI'm building ROIBOT and would value your view on how you decide on warehouse technology. " +
        "These questions take about " + (inv.mode === "short" ? "10" : "20") + " minutes, every one is optional, and you can save and come back:\n\n" + link + "\n\nThank you,\n");
      show("made", true); resetForm(); load();
    });
  });
  $("made-copy").addEventListener("click", function () { copy($("made-link").value); });

  function act(body) {
    if (data && data.sample) { tip("Sample page: nothing is saved"); return; }
    api("/api/iv-admin", { method: "POST", body: JSON.stringify(body) }).then(function (r) { if (r.ok) load(); else tip("That didn't save. Try again."); });
  }
  $("open-toggle").addEventListener("click", function () {
    var on = data && data.config && data.config.openLink;
    if (!on && !window.confirm("Turn on the open link? Anyone who finds " + location.origin + "/interview/ can then answer. Their answers are marked Open link.")) return;
    act({ action: "config", openLink: !on });
  });

  function del(kind, id, label) {
    var msg = kind === "invite" ? "Delete the invite for " + (label || "this person") + " and any answers they gave? Their link stops working. This can't be undone." :
      "Delete these answers? This can't be undone.";
    if (!window.confirm(msg)) return;
    api("/api/iv-admin?" + kind + "=" + encodeURIComponent(id), { method: "DELETE" }).then(function (r) { if (r.ok) load(); else tip("That didn't delete. Try again."); });
  }
})();
