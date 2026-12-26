/* ROIBOT.us operator questions. Talks only to /api/iv-form. */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var form = $("form");
  var k = new URLSearchParams(location.search).get("k") || "";
  var store = "roibot-iv-" + (k || "open");
  var data = null, showAll = true, dirty = false, timer = null;
  var DEFAULT_INTRO = "We're building ROIBOT, a tool that shows a warehouse what its robots would actually deliver on its own floor, before anyone buys them. " +
    "We'd like to learn how you decide on warehouse technology, so we build the right thing.";

  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function notice(text) { var n = $("notice"); n.textContent = text; n.hidden = false; form.hidden = true; }
  function status(text, kind) { var s = $("status"); s.textContent = text || ""; s.className = "f-status" + (kind ? " f-" + kind : ""); }
  function when(t) { try { return new Date(t).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }); } catch (e) { return ""; } }

  fetch("/api/iv-form" + (k ? "?k=" + encodeURIComponent(k) : ""), { headers: { Accept: "application/json" } })
    .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { j._s = r.status; return j; }); })
    .then(function (d) {
      if (d._s === 404) return notice("This link isn't active anymore. Write to contact@roibot.us and we'll send a new one.");
      if (d._s !== 200 || !d.schema) return notice("The questions can't load right now. Please try again in a few minutes.");
      data = d; build(d);
    })
    .catch(function () { notice("The questions can't load right now. Check your connection and reload."); });

  function build(d) {
    var inv = d.invite;
    var short = d.mode === "short";
    showAll = !short;
    if (inv) {
      $("hello").textContent = inv.first ? "Hi " + inv.first + ", how do you decide on warehouse technology?" : "How do you decide on warehouse technology?";
      if (inv.company) $("kicker").textContent = "Questions for " + inv.company;
      $("save").hidden = false;
    }
    $("intro").textContent = (inv && inv.intro) || DEFAULT_INTRO;
    $("fact-time").textContent = short ? "About 10 minutes" : "About 25 minutes";

    var host = $("sections");
    d.schema.sections.forEach(function (s, i) {
      var card = el("section", "f-card"); card.setAttribute("data-section", s.id);
      var h = el("h2"); h.appendChild(el("span", "f-num", String(i + 1))); h.appendChild(document.createTextNode(s.title));
      card.appendChild(h);
      s.questions.forEach(function (q) {
        var lab = el("label", "f-q"); lab.setAttribute("data-q", q.id);
        var t = el("span"); t.textContent = q.q; lab.appendChild(t);
        var ta = el("textarea"); ta.name = "q_" + q.id; ta.rows = 3; ta.maxLength = 3000;
        lab.appendChild(ta); card.appendChild(lab);
      });
      host.appendChild(card);
    });

    var nh = $("numbers");
    d.schema.numberGroups.forEach(function (g) {
      var grp = el("div", "f-group"); grp.appendChild(el("h3", null, g.title));
      var fields = el("div", "f-fields");
      g.fields.forEach(function (f) {
        var lab = el("label", "f-field" + (f.type === "text" ? " f-wide" : "")); lab.setAttribute("data-n", f.id);
        var t = el("span", null, f.label + " ");
        if (f.unit) t.appendChild(el("span", "f-unit", "(" + f.unit + ")"));
        lab.appendChild(t);
        var input;
        if (f.type === "choice") {
          input = el("select"); input.appendChild(new Option("Choose one", ""));
          f.options.forEach(function (o) { input.appendChild(new Option(o, o)); });
        } else {
          input = el("input"); input.maxLength = f.type === "text" ? 300 : 60;
          if (f.type === "num") input.setAttribute("inputmode", "decimal");
        }
        input.name = "n_" + f.id;
        lab.appendChild(input); fields.appendChild(lab);
      });
      grp.appendChild(fields); nh.appendChild(grp);
    });

    fill(pickSaved(d));
    applyMode(d);
    form.hidden = false; $("progress").hidden = false;
    progress();
    if (d.saved && d.saved.final) status("You sent these answers on " + when(d.saved.updated) + ". Change anything and send again.", "ok");

    form.addEventListener("input", function () { dirty = true; progress(); clearTimeout(timer); timer = setTimeout(keepLocal, 600); });
    form.addEventListener("change", function () { dirty = true; progress(); keepLocal(); });
    $("more").addEventListener("click", function () { showAll = true; applyMode(d); progress(); });
    $("save").addEventListener("click", function () { send(false); });
    form.addEventListener("submit", function (e) { e.preventDefault(); send(true); });
    $("edit").addEventListener("click", function () { $("done").hidden = true; form.hidden = false; $("progress").hidden = false; status(""); window.scrollTo(0, 0); });
    window.addEventListener("beforeunload", function (e) { if (dirty) { e.preventDefault(); e.returnValue = ""; } });
  }

  // In the short form only some questions and numbers show; a button shows the rest.
  function applyMode(d) {
    var sq = d.schema.short.questions, sn = d.schema.short.numbers;
    Array.prototype.forEach.call(document.querySelectorAll("[data-q]"), function (n) { n.hidden = !showAll && sq.indexOf(n.getAttribute("data-q")) < 0 && !n.querySelector("textarea").value; });
    Array.prototype.forEach.call(document.querySelectorAll("[data-n]"), function (n) { var i = n.querySelector("input,select"); n.hidden = !showAll && sn.indexOf(n.getAttribute("data-n")) < 0 && !i.value; });
    Array.prototype.forEach.call(document.querySelectorAll("[data-section], .f-group"), function (c) { c.hidden = !c.querySelector("[data-q]:not([hidden]), [data-n]:not([hidden])"); });
    var n = 0;
    Array.prototype.forEach.call(document.querySelectorAll("[data-section]:not([hidden]) .f-num"), function (b) { b.textContent = String(++n); });
    $("more-wrap").hidden = showAll;
  }

  function collect() {
    var out = { k: k || null, contact: {}, answers: {}, numbers: {}, note: "", website: form.website.value };
    ["name", "company", "role", "email"].forEach(function (f) { out.contact[f] = form["c_" + f].value.trim(); });
    Array.prototype.forEach.call(form.elements, function (e) {
      if (!e.name || !e.value.trim()) return;
      if (e.name.indexOf("q_") === 0) out.answers[e.name.slice(2)] = e.value.trim();
      else if (e.name.indexOf("n_") === 0) out.numbers[e.name.slice(2)] = e.value.trim();
    });
    out.note = form.note.value.trim();
    return out;
  }

  function fill(v) {
    if (!v) {
      var inv = data.invite;
      if (inv) { form.c_name.value = inv.name || ""; form.c_company.value = inv.company || ""; form.c_role.value = inv.role || ""; }
      return;
    }
    var c = v.contact || {};
    ["name", "company", "role", "email"].forEach(function (f) { form["c_" + f].value = c[f] || ""; });
    Object.keys(v.answers || {}).forEach(function (id) { var e = form["q_" + id]; if (e) e.value = v.answers[id]; });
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
  function keepLocal() {
    try { var v = collect(); v.at = Date.now(); localStorage.setItem(store, JSON.stringify(v)); } catch (e) {}
  }

  function progress() {
    var qs = document.querySelectorAll("[data-q]:not([hidden]) textarea, [data-n]:not([hidden]) input, [data-n]:not([hidden]) select");
    var done = 0;
    Array.prototype.forEach.call(qs, function (e) { if (e.value.trim()) done++; });
    $("progress-text").textContent = done + " of " + qs.length + " answered";
    $("progress-bar").style.width = (qs.length ? Math.round((done / qs.length) * 100) : 0) + "%";
  }

  function send(final) {
    var body = collect(); body.final = final;
    if (final && !Object.keys(body.answers).length && !Object.keys(body.numbers).length && !body.note) {
      return status("Answer at least one question before sending.", "err");
    }
    var btns = [$("save"), $("send")];
    btns.forEach(function (b) { b.disabled = true; });
    status(final ? "Sending..." : "Saving...");
    fetch("/api/iv-form", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { j._s = r.status; return j; }); })
      .then(function (r) {
        btns.forEach(function (b) { b.disabled = false; });
        if (!r.ok) {
          return status(r._s === 429 ? "Too many saves in a short time. Wait a while and try again." :
            r._s === 404 ? "This link isn't active anymore." : "That didn't save. Please try again.", "err");
        }
        dirty = false;
        try { localStorage.removeItem(store); } catch (e) {}
        if (!final) return status("Saved " + when(r.updated) + ". Open this same link to finish.", "ok");
        form.hidden = true; $("progress").hidden = true;
        $("done-again").hidden = !k; $("edit").hidden = !k;
        $("done").hidden = false; window.scrollTo(0, 0);
      })
      .catch(function () { btns.forEach(function (b) { b.disabled = false; }); status("That didn't save. Check your connection and try again.", "err"); });
  }
})();
