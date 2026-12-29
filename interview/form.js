/* ROIBOT.us operator questions: a welcome screen, five short steps, and a snapshot of the person's own numbers at the end.
   Talks only to /api/iv-form. */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var form = $("form");
  var k = new URLSearchParams(location.search).get("k") || "";
  var store = "roibot-iv-" + (k || "open");
  var data = null, showAll = false, dirty = false, timer = null, cur = 0, ft = null;

  // Vercel's free bot check (BotID): its script adds a proof to the form's saves. If it can't load, saving still works.
  try {
    window.process = window.process || { env: { NODE_ENV: "production" } };
    import("/api/iv-botid").then(function (m) { m.initBotId({ protect: [{ path: "/api/iv-form", method: "POST" }] }); }).catch(function () {});
  } catch (e) {}
  var DEFAULT_INTRO = "We're building ROIBOT, a tool that shows a warehouse what its robots would actually deliver on its own floor, whether the fleet runs today or is still a plan. " +
    "Tell us how you decide on warehouse technology, and we'll build the right thing.";

  var ICONS = {
    person: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>',
    target: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r="1"/>',
    clock: '<circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/>',
    chart: '<path d="M4 20V11M10 20V5M16 20v-7M21 20H3"/>',
    eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  };
  var STEPS = [
    { short: "About you", title: "About you", why: "Who you are and the operation you run.", icon: "person", color: "blue", sections: ["A"], contact: true },
    { short: "Deciding", title: "How you decide", why: "What makes a technology worth buying for you.", icon: "target", color: "amber", sections: ["B", "C"] },
    { short: "Day to day", title: "Day to day", why: "Exceptions, breakdowns and the hardest jobs on the floor.", icon: "clock", color: "rose", sections: ["D", "E", "F", "G"] },
    { short: "Numbers", title: "Your numbers", why: "Rough is fine, and every one is optional. These make your snapshot.", icon: "chart", color: "teal", numbers: true },
    { short: "Worth it?", title: "Before you buy", why: "What seeing results on your own floor first would be worth to you.", icon: "eye", color: "violet", sections: ["R"], note: true },
  ];
  var DOTS = ["#1436d9", "#f59e0b", "#22c55e", "#f43f5e", "#14b8a6", "#a855f7"];

  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function icon(name, color) { var s = el("span", "f-icon ic-" + color); s.setAttribute("aria-hidden", "true"); s.innerHTML = '<svg viewBox="0 0 24 24">' + ICONS[name] + "</svg>"; return s; }
  function notice(text) { $("notice").textContent = text; $("notice-wrap").hidden = false; }
  function status(text, kind) { var s = $("status"); s.textContent = text || ""; s.className = "f-status" + (kind ? " f-" + kind : ""); }
  function when(t) { try { return new Date(t).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }); } catch (e) { return ""; } }
  function all(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  fetch("/api/iv-form" + (k ? "?k=" + encodeURIComponent(k) : ""), { headers: { Accept: "application/json" } })
    .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { j._s = r.status; return j; }); })
    .then(function (d) {
      if (d._s === 404) return notice("This link isn't active anymore. Write to contact@roibot.us and we'll send a new one.");
      if (d._s === 410) return notice("This link has been switched off. Write to contact@roibot.us if you'd still like to take part.");
      if (d._s === 403) return notice("These questions go to operators we've invited. If you'd like to take part, write to contact@roibot.us and we'll send you a link.");
      if (d._s !== 200 || !d.schema) return notice("The questions can't load right now. Please try again in a few minutes.");
      data = d; ft = d.ft || null;
      if (d.sent) return alreadySent(d);
      build(d);
    })
    .catch(function () { notice("The questions can't load right now. Check your connection and reload."); });

  // ---------- build ----------
  function build(d) {
    var inv = d.invite;
    // The open link starts with the short form too; anyone can show the rest.
    showAll = !d.open && d.mode === "full";
    if (inv) {
      if (inv.first) $("hello").textContent = "Hi " + inv.first + ", how do you decide on warehouse technology?";
      if (inv.company) $("kicker").textContent = "A few questions for " + inv.company;
      $("save").hidden = false;
    }
    $("intro").textContent = (inv && inv.intro) || DEFAULT_INTRO;

    var bySection = {}; d.schema.sections.forEach(function (s) { bySection[s.id] = s; });
    var stepper = $("stepper"), host = $("steps");
    STEPS.forEach(function (st, i) {
      var b = el("button", "f-step"); b.type = "button"; b.setAttribute("data-go", i);
      b.appendChild(icon(st.icon, st.color)); b.appendChild(el("span", "f-step-label", st.short));
      b.setAttribute("aria-label", "Step " + (i + 1) + ": " + st.title);
      b.addEventListener("click", function () { go(i); });
      stepper.appendChild(b);

      var card = el("section", "f-card f-stepcard"); card.setAttribute("data-step", i); card.hidden = true;
      var head = el("div", "f-stephead"); head.appendChild(icon(st.icon, st.color));
      var ht = el("div"); var h2 = el("h2", null, st.title); h2.tabIndex = -1; ht.appendChild(h2);
      ht.appendChild(el("p", "f-step-why", st.why)); head.appendChild(ht); card.appendChild(head);

      if (st.contact) card.appendChild(contactBlock());
      (st.sections || []).forEach(function (sid) {
        var s = bySection[sid]; if (!s) return;
        var block = el("div", "f-block"); block.setAttribute("data-section", sid);
        if (st.sections.length > 1) block.appendChild(el("h3", "f-sub", s.title));
        s.questions.forEach(function (q) { block.appendChild(question(q)); });
        card.appendChild(block);
      });
      if (st.numbers) numbersBlock(card, d.schema.numberGroups);
      if (st.note) {
        var lab = el("label", "f-q"); lab.appendChild(el("span", null, "Anything else we should know?"));
        var ta = el("textarea"); ta.name = "note"; ta.rows = 3; ta.maxLength = 3000; lab.appendChild(ta); card.appendChild(lab);
      }
      host.appendChild(card);
    });

    fill(pickSaved(d));
    applyMode();
    var saved = d.saved;
    $("fact-time").textContent = showAll ? "About 20 minutes" : "About 10 minutes";
    if (saved || localStep() != null) $("start").textContent = "Pick up where you left off";
    $("welcome").hidden = false; $("gets").hidden = false;

    $("start").addEventListener("click", function () {
      $("welcome").hidden = true; $("gets").hidden = true; form.hidden = false; $("progress").hidden = false;
      go(localStep() || 0);
      if (saved && saved.final) status("You sent these answers on " + when(saved.updated) + ". Change anything and send again.", "ok");
    });
    form.addEventListener("input", function (e) { dirty = true; syncChips(e.target); progress(); clearTimeout(timer); timer = setTimeout(keepLocal, 600); });
    form.addEventListener("change", function () { dirty = true; keepLocal(); });
    $("back").addEventListener("click", function () { go(cur - 1); });
    $("next").addEventListener("click", function () { if (cur < STEPS.length - 1) go(cur + 1); else send(true); });
    $("more").addEventListener("click", function () { showAll = true; applyMode(); go(cur); });
    $("save").addEventListener("click", function () { send(false); });
    form.addEventListener("submit", function (e) { e.preventDefault(); });
    window.addEventListener("beforeunload", function (e) { if (dirty) { e.preventDefault(); e.returnValue = ""; } });
  }

  function contactBlock() {
    var wrap = el("div", "f-block");
    var g = el("div", "f-grid2");
    [["name", "Your name", "name"], ["company", "Company", "organization"], ["role", "Your role", "organization-title"], ["email", "Email, for your summary (optional)", "email"]].forEach(function (f) {
      var lab = el("label", null, f[1]); var i = el("input"); i.name = "c_" + f[0]; i.autocomplete = f[2]; i.maxLength = f[0] === "email" ? 120 : 100;
      if (f[0] === "email") i.type = "email";
      lab.appendChild(i); g.appendChild(lab);
    });
    wrap.appendChild(g);
    var c = el("label", "f-check"); var cb = el("input"); cb.type = "checkbox"; cb.name = "c_summary";
    c.appendChild(cb); c.appendChild(el("span", null, "Email me the summary of what operators told you, with no names or company numbers in it."));
    wrap.appendChild(c);
    return wrap;
  }

  function question(q) {
    // A div, not a label, so the quick-answer buttons keep their own names for screen readers.
    var lab = el("div", "f-q"); lab.setAttribute("data-q", q.id);
    var ta = el("textarea"); ta.name = "q_" + q.id; ta.id = "q-" + q.id; ta.rows = 3; ta.maxLength = 3000;
    var l = el("label", null, q.q); l.htmlFor = ta.id; lab.appendChild(l);
    if (q.chips && q.chips.length) {
      var chips = el("div", "f-chips"); chips.setAttribute("role", "group"); chips.setAttribute("aria-label", "Quick answers to: " + q.q);
      q.chips.forEach(function (c) {
        var b = el("button", "f-chip", c); b.type = "button"; b.setAttribute("aria-pressed", "false");
        b.addEventListener("click", function () { toggleChip(ta, c); });
        chips.appendChild(b);
      });
      lab.appendChild(chips);
      ta.placeholder = "Pick one above, or say it in your own words";
    }
    lab.appendChild(ta);
    return lab;
  }
  function parts(v) { return v.split(/;\s*/).map(function (s) { return s.trim(); }).filter(Boolean); }
  function toggleChip(ta, c) {
    var p = parts(ta.value), i = p.indexOf(c);
    if (i >= 0) p.splice(i, 1); else p.push(c);
    ta.value = p.join("; ");
    ta.dispatchEvent(new Event("input", { bubbles: true }));
  }
  function syncChips(ta) {
    if (!ta || ta.tagName !== "TEXTAREA") return;
    var lab = ta.closest(".f-q"); if (!lab) return;
    var p = parts(ta.value);
    all(".f-chip", lab).forEach(function (b) { b.setAttribute("aria-pressed", p.indexOf(b.textContent) >= 0 ? "true" : "false"); });
  }

  function numbersBlock(card, groups) {
    groups.forEach(function (g, gi) {
      var grp = el("div", "f-group"); grp.style.setProperty("--dot", DOTS[gi % DOTS.length]);
      grp.appendChild(el("h3", null, g.title));
      var fields = el("div", "f-fields");
      g.fields.forEach(function (f) {
        var lab = el("label", "f-field" + (f.type === "text" ? " f-wide" : "")); lab.setAttribute("data-n", f.id);
        var t = el("span", null, f.label + " "); if (f.unit) t.appendChild(el("span", "f-unit", "(" + f.unit + ")"));
        lab.appendChild(t);
        var input;
        if (f.type === "choice") {
          input = el("select"); input.appendChild(new Option("Choose one", ""));
          f.options.forEach(function (o) { input.appendChild(new Option(o, o)); });
        } else {
          input = el("input"); input.maxLength = f.type === "text" ? 300 : 60;
          if (f.type === "num") { input.setAttribute("inputmode", "decimal"); input.placeholder = "Your best guess"; }
        }
        input.name = "n_" + f.id; lab.appendChild(input); fields.appendChild(lab);
      });
      grp.appendChild(fields); card.appendChild(grp);
    });
  }

  // ---------- short form: only some questions show until "Show more questions" ----------
  function applyMode() {
    var sq = data.schema.short.questions, sn = data.schema.short.numbers;
    all("[data-q]").forEach(function (n) { n.hidden = !showAll && sq.indexOf(n.getAttribute("data-q")) < 0 && !n.querySelector("textarea").value; });
    all("[data-n]").forEach(function (n) { n.hidden = !showAll && sn.indexOf(n.getAttribute("data-n")) < 0 && !n.querySelector("input,select").value; });
    all("[data-section], .f-group").forEach(function (c) { c.hidden = !c.querySelector("[data-q]:not([hidden]), [data-n]:not([hidden])"); });
    $("more").hidden = showAll;
  }

  // ---------- moving between steps ----------
  function go(i) {
    i = Math.max(0, Math.min(STEPS.length - 1, i));
    cur = i;
    all("[data-step]").forEach(function (c) { c.hidden = Number(c.getAttribute("data-step")) !== i; });
    all(".f-step").forEach(function (b, j) {
      if (j === i) b.setAttribute("aria-current", "step"); else b.removeAttribute("aria-current");
      b.classList.toggle("done", j < i || stepAnswered(j));
    });
    $("back").style.visibility = i === 0 ? "hidden" : "visible";
    $("next").textContent = i === STEPS.length - 1 ? "Send my answers" : "Next: " + STEPS[i + 1].title;
    progress(); keepLocal();
    window.scrollTo(0, 0);
    var h = document.querySelector('[data-step="' + i + '"] h2'); if (h) h.focus({ preventScroll: true });
  }
  function stepAnswered(j) {
    var card = document.querySelector('[data-step="' + j + '"]');
    return card ? all("textarea, input:not([type=checkbox]), select", card).some(function (e) { return e.value.trim(); }) : false;
  }
  function progress() {
    var visible = all("[data-q]:not([hidden]) textarea, [data-n]:not([hidden]) input, [data-n]:not([hidden]) select");
    var done = visible.filter(function (e) { return e.value.trim(); }).length;
    $("progress-text").textContent = "Step " + (cur + 1) + " of " + STEPS.length + " · " + done + " answered";
    $("progress-bar").style.width = Math.round(((cur + 1) / STEPS.length) * 100) + "%";
    all(".f-step").forEach(function (b, j) { if (j !== cur) b.classList.toggle("done", j < cur || stepAnswered(j)); });
  }

  // ---------- reading and filling the form ----------
  function collect() {
    var out = { k: k || null, contact: {}, answers: {}, numbers: {}, note: "", website: form.website.value };
    ["name", "company", "role", "email"].forEach(function (f) { out.contact[f] = form["c_" + f].value.trim(); });
    out.contact.summary = form.c_summary.checked;
    Array.prototype.forEach.call(form.elements, function (e) {
      if (!e.name || typeof e.value !== "string" || !e.value.trim()) return;
      if (e.name.indexOf("q_") === 0) out.answers[e.name.slice(2)] = e.value.trim();
      else if (e.name.indexOf("n_") === 0) out.numbers[e.name.slice(2)] = e.value.trim();
    });
    out.note = form.note.value.trim();
    return out;
  }
  function fill(v) {
    var inv = data.invite;
    if (!v) { if (inv) { form.c_name.value = inv.name || ""; form.c_company.value = inv.company || ""; form.c_role.value = inv.role || ""; } return; }
    var c = v.contact || {};
    ["name", "company", "role", "email"].forEach(function (f) { form["c_" + f].value = c[f] || ""; });
    form.c_summary.checked = Boolean(c.summary);
    Object.keys(v.answers || {}).forEach(function (id) { var e = form["q_" + id]; if (e) { e.value = v.answers[id]; syncChips(e); } });
    Object.keys(v.numbers || {}).forEach(function (id) { var e = form["n_" + id]; if (e) e.value = v.numbers[id]; });
    form.note.value = v.note || "";
  }
  // Answers typed on this device and not yet saved win over the copy on the server.
  function pickSaved(d) {
    var local = null;
    try { local = JSON.parse(localStorage.getItem(store) || "null"); } catch (e) {}
    if (local && (!d.saved || (local.at || 0) > (d.saved.updated || 0))) return local;
    return d.saved;
  }
  function localStep() { try { var l = JSON.parse(localStorage.getItem(store) || "null"); return l && typeof l.step === "number" ? l.step : null; } catch (e) { return null; } }
  function keepLocal() {
    if (form.hidden) return;
    try { var v = collect(); v.at = Date.now(); v.step = cur; localStorage.setItem(store, JSON.stringify(v)); } catch (e) {}
  }

  // ---------- sending ----------
  function send(final) {
    var body = collect(); body.final = final; body.ft = ft;
    if (final && !Object.keys(body.answers).length && !Object.keys(body.numbers).length && !body.note) {
      return status("Answer at least one question before sending.", "err");
    }
    var btns = [$("save"), $("next")];
    btns.forEach(function (b) { b.disabled = true; });
    status(final ? "Sending..." : "Saving...");
    fetch("/api/iv-form", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { j._s = r.status; return j; }); })
      .then(function (r) {
        btns.forEach(function (b) { b.disabled = false; });
        if (!r.ok) {
          if (r.error === "already-sent") { dirty = false; return alreadySent(data); }
          return status(r.error === "too-fast" ? "Take a moment to look over your answers, then send again." :
            r.error === "reload" ? "This page has been open a long time. Reload it (your answers are kept on this device) and send again." :
            r.error === "switched-off" ? "This link has been switched off." :
            r.error === "invite-only" ? "These questions now go only to operators we've invited." :
            r.error === "bot" ? "We couldn't send this. Write to contact@roibot.us and we'll sort it out." :
            r._s === 429 ? "Too many saves in a short time. Wait a while and try again." :
            r._s === 404 ? "This link isn't active anymore." : "That didn't save. Please try again.", "err");
        }
        dirty = false;
        try { localStorage.removeItem(store); } catch (e) {}
        if (!final) return status("Saved " + when(r.updated) + ". Open this same link to finish.", "ok");
        done(body);
      })
      .catch(function () { btns.forEach(function (b) { b.disabled = false; }); status("That didn't save. Check your connection and try again.", "err"); });
  }

  function done(body) {
    form.hidden = true; $("progress").hidden = true;
    var first = (body.contact.name || "").split(/\s+/)[0];
    $("done-name").textContent = first ? ", " + first : "";
    var tiles = snapshot(body.numbers);
    var snap = $("snap"); snap.textContent = "";
    if (tiles.length) tiles.forEach(function (t, i) {
      var d = el("div", "f-tile"); d.style.setProperty("--dot", DOTS[i % DOTS.length]);
      d.appendChild(el("b", null, t[0])); d.appendChild(el("span", null, t[1])); snap.appendChild(d);
    });
    else snap.appendChild(el("p", "f-help", "Add a few numbers on the Your numbers step, such as orders on a normal and a peak day, and your snapshot appears here."));
    $("next-summary").textContent = body.contact.summary && body.contact.email ?
      "Once we've heard from enough operators, we'll email you a summary of what they said." :
      "Once we've heard from enough operators, we put together a summary of what they said. Leave your email on the first step if you'd like a copy.";
    $("done").hidden = false; window.scrollTo(0, 0);
  }

  // A personal link takes one set of answers. Coming back after sending shows the thank-you page and the snapshot.
  function alreadySent(d) {
    $("welcome").hidden = true; $("gets").hidden = true; form.hidden = true; $("progress").hidden = true;
    var s = d.saved || {};
    $("done-name").textContent = d.invite && d.invite.first ? ", " + d.invite.first : "";
    document.querySelector(".f-done-head p").textContent = "Your answers reached the ROIBOT team" + (s.updated ? " on " + when(s.updated) : "") + ". If you need to change something, write to contact@roibot.us.";
    var tiles = snapshot(s.numbers || {}), snap = $("snap"); snap.textContent = "";
    tiles.forEach(function (t, i) { var x = el("div", "f-tile"); x.style.setProperty("--dot", DOTS[i % DOTS.length]); x.appendChild(el("b", null, t[0])); x.appendChild(el("span", null, t[1])); snap.appendChild(x); });
    $("snap-card").hidden = !tiles.length;
    $("done").hidden = false;
  }

  // ---------- the quick snapshot: plain arithmetic on their own numbers ----------
  function num(raw) {
    if (typeof raw !== "string") return null;
    var m = raw.replace(/,/g, "").match(/\d+(\.\d+)?/g);
    if (!m || m.length > 2) return null;
    var v = m.map(Number), n = v.length === 2 ? (v[0] + v[1]) / 2 : v[0];
    if (/\d\s*k\b/i.test(raw)) n *= 1000;
    return isFinite(n) ? n : null;
  }
  var money = function (n) { return "$" + (n >= 100 ? Math.round(n).toLocaleString("en-US") : n.toFixed(2)); };
  function snapshot(nums) {
    var g = function (id) { return num(nums[id]); }, out = [];
    var normal = g("orders_normal_day"), peak = g("orders_peak_day");
    if (normal && peak) out.push([(peak / normal).toFixed(1) + "x", "Your peak day against a normal day. Anything you buy has to cope with this swing."]);
    var p = g("pickers_per_shift"), s = g("shifts_per_day"), h = g("hours_per_shift"), c = g("loaded_cost_hour");
    if (normal && p && s && h && c) out.push([money((p * s * h * c) / normal), "Picking labor per order on a normal day, from your pickers, shifts and labor cost."]);
    var pay = g("payback_months_required"), con = g("contract_months");
    if (pay && con) out.push([Math.round((pay / con) * 100) + "%", "Share of a typical contract that payback would use up (" + pay + " of " + con + " months)."]);
    var man = g("manual_capacity_pct");
    if (man != null) out.push([Math.round(man) + "%", "Of a normal day you could still ship by hand if your automation stopped."]);
    var dh = g("data_fix_hours_week"), eh = g("exception_hours_week");
    if (c && (dh || eh)) out.push([money(((dh || 0) + (eh || 0)) * 52 * c), "A year of labor spent fixing exceptions and data between systems."]);
    var cb = g("chargebacks_month");
    if (cb) out.push([money(cb * 12), "A year of retailer chargebacks at your current rate."]);
    return out;
  }
})();
