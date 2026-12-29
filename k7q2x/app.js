/* ROIBOT.us visitor metrics page. Talks only to /api/session, /api/stats and /api/visits.
   Every chart, list and table is worked out here from the list of visits, so a click on any of them
   can narrow the whole page to those visits. */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var days = 30, data = null;
  var nf = new Intl.NumberFormat("en-US");
  var countryName = (function () {
    try { var dn = new Intl.DisplayNames(["en"], { type: "region" }); return function (c) { if (!c || c === "??") return "Unknown"; try { return dn.of(c) || c; } catch (e) { return c; } }; }
    catch (e) { return function (c) { return c; }; }
  })();
  var langName = (function () {
    try { var dn = new Intl.DisplayNames(["en"], { type: "language" }); return function (c) { try { return dn.of(c) || c; } catch (e) { return c; } }; }
    catch (e) { return function (c) { return c; }; }
  })();
  var SECTIONS = ["hero", "problem", "platform", "product", "results", "solutions", "trust", "company", "contact"];
  var SECTION_NAMES = { hero: "Top of page (live floor)", problem: "The problem", platform: "Platform", product: "Product views", results: "Results", solutions: "Solutions", trust: "Trust", company: "Company", contact: "Contact / Book a demo" };
  var SECTION_SHORT = { hero: "Top", problem: "Problem", platform: "Platform", product: "Product", results: "Results", solutions: "Solutions", trust: "Trust", company: "Company", contact: "Contact" };
  var WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  var CLICK_SEP = "\u001f";

  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function show(id, on) { $(id).hidden = !on; }
  function dur(ms) {
    var s = Math.round(ms / 1000);
    if (s < 60) return s + " s";
    var m = Math.floor(s / 60); s = s % 60;
    return m < 60 ? m + " min" + (s ? " " + s + " s" : "") : Math.floor(m / 60) + " h " + (m % 60) + " min";
  }
  function many(n, word) { return nf.format(n) + " " + word + (n === 1 ? "" : "s"); }
  function pct(a, b) { return b ? Math.round((a / b) * 100) + "%" : "–"; }
  function hourLabel(h) { return (h % 12 || 12) + (h < 12 ? " am" : " pm"); }
  function fmtDay(s) { var p = s.split("-"); return new Date(+p[0], +p[1] - 1, +p[2]).toLocaleDateString("en-US", { month: "short", day: "numeric" }); }
  function placeName(p) { p = p || ""; var i = p.lastIndexOf(", "); return i > 0 ? p.slice(0, i) + ", " + countryName(p.slice(i + 2)) : countryName(p); }
  function api(path, opts) {
    return fetch(path, Object.assign({ credentials: "same-origin", headers: { "Content-Type": "application/json" } }, opts || {}))
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { j._status = r.status; return j; }); });
  }

  // ---------- sign in ----------
  function start() {
    // Layout preview with made-up numbers, only away from the real site.
    if (/[?&]sample\b/.test(location.search) && !/(^|\.)roibot\.us$/.test(location.hostname)) {
      var sc = document.createElement("script");
      sc.src = "/k7q2x/sample.js";
      sc.onload = function () { data = window.ROIBOT_SAMPLE; setLinks({ links: data.sampleLinks }); BOTS = data.sampleBots; show("controls", true); visitsLoaded(data.sampleVisits.slice()); };
      document.head.appendChild(sc);
      return;
    }
    api("/api/session").then(function (s) {
      if (s._status !== 200) return notice("The metrics service isn't running on this deployment.");
      if (!s.passwordSet) return notice("Sign-in isn't set up yet. The site owner sets the password in the hosting settings.");
      if (!s.signedIn) { show("login", true); $("pw").focus(); return; }
      load();
    }).catch(function () { notice("Couldn't reach the metrics service. Check your connection and reload."); });
  }
  function notice(text, warn) { var n = $("notice"); n.textContent = text; n.className = "m-card m-notice" + (warn ? " m-warn" : ""); show("notice", true); }

  $("login-form").addEventListener("submit", function (e) {
    e.preventDefault();
    var btn = e.target.querySelector("button");
    btn.disabled = true; $("login-error").textContent = "";
    api("/api/session", { method: "POST", body: JSON.stringify({ password: $("pw").value }) }).then(function (r) {
      btn.disabled = false;
      if (r.ok) { $("pw").value = ""; show("login", false); try { localStorage.setItem("roibot-metrics-ignore", "1"); } catch (err) {} load(); return; }
      $("login-error").textContent = r.error === "too-many-tries" ? "Too many tries. Wait 15 minutes and try again." : r.error === "password-not-set" ? "Sign-in isn't set up yet." : "That password isn't right.";
    }).catch(function () { btn.disabled = false; $("login-error").textContent = "Couldn't reach the server. Try again."; });
  });
  $("logout").addEventListener("click", function () { api("/api/session", { method: "DELETE" }).then(function () { location.reload(); }); });
  $("refresh").addEventListener("click", function () { load(); });
  Array.prototype.forEach.call(document.querySelectorAll(".m-range button"), function (b) {
    b.addEventListener("click", function () {
      days = Number(b.getAttribute("data-days"));
      Array.prototype.forEach.call(document.querySelectorAll(".m-range button"), function (x) { x.setAttribute("aria-pressed", x === b ? "true" : "false"); });
      load();
    });
  });
  var ignore = $("ignore");
  try { ignore.checked = localStorage.getItem("roibot-metrics-ignore") === "1"; } catch (e) {}
  ignore.addEventListener("change", function () {
    try { if (ignore.checked) localStorage.setItem("roibot-metrics-ignore", "1"); else localStorage.removeItem("roibot-metrics-ignore"); } catch (e) {}
  });

  // ---------- loading ----------
  var loadId = 0;
  function load() {
    show("controls", true);
    if (data && data.sample) { visitsLoaded(data.sampleVisits.slice()); return; }
    var id = ++loadId;
    $("refresh").disabled = true;
    api("/api/stats?lite=1&days=" + days).then(function (d) {
      if (id !== loadId) return;
      if (d._status === 401) { $("refresh").disabled = false; show("dash", false); show("controls", false); show("login", true); return; }
      if (d.error === "no-store") { $("refresh").disabled = false; notice("Signed in. Visit counting isn't connected yet: the site needs its free Upstash Redis database linked in Vercel. Numbers appear here once it is."); return; }
      if (d.error) { $("refresh").disabled = false; notice("The metrics store didn't answer. Try Refresh in a minute."); return; }
      data = d;
      notice("Loading visits…");
      var windows = [], left = days, skip = 0;
      while (left > 0) { var n = Math.min(31, left); windows.push([n, skip]); skip += n; left -= n; }
      return Promise.all([Promise.all(windows.map(function (w) { return api("/api/visits?days=" + w[0] + "&skip=" + w[1]); })), api("/api/links"), api("/api/bots?days=" + days)]).then(function (res) {
        if (id !== loadId) return;
        var parts = res[0];
        setLinks(res[1]);
        BOTS = res[2] && !res[2].error && res[2]._status === 200 ? res[2] : { error: true };
        $("refresh").disabled = false;
        if (parts.some(function (r) { return r._status === 401; })) { show("dash", false); show("login", true); return; }
        if (parts.some(function (r) { return r.error; })) { notice("Couldn't load the visits. Try Refresh."); return; }
        var got = [];
        parts.forEach(function (r) {
          r.rows.forEach(function (row) {
            var v = {};
            r.columns.forEach(function (c, j) { v[c] = r.text.indexOf(c) >= 0 ? r.dict[row[j]] : row[j]; });
            got.push(v);
          });
        });
        visitsLoaded(got);
      });
    }).catch(function () { $("refresh").disabled = false; notice("Couldn't load the metrics. Try Refresh."); });
  }

  var ptParts = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", weekday: "long", hourCycle: "h23" });
  var whenFmt = new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  var timeFmt = new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", hour: "numeric", minute: "2-digit" });
  var ALL = [], LINKS = {}, BOTS = null;
  function setLinks(r) {
    LINKS = {};
    ((r && r.links) || []).forEach(function (l) { LINKS[l.code] = l; });
    ALL.forEach(linkName);
  }
  function linkName(v) { v.lkName = v.lk && LINKS[v.lk] ? LINKS[v.lk].name : ""; }
  function enrich(v, i) {
    v.n = i;
    var p = v.place || "", k = p.lastIndexOf(", ");
    v.cc = k > 0 ? p.slice(k + 2) : (p || "??");
    v.country = countryName(v.cc);
    v.city = placeName(p);
    var d = (v.dev || "").split(" · ");
    v.device = d[0] || "Unknown"; v.browser = d[1] || "Unknown"; v.os = d[2] || "Unknown";
    var parts = {}; ptParts.formatToParts(new Date(v.t)).forEach(function (x) { parts[x.type] = x.value; });
    v.day = parts.year + "-" + parts.month + "-" + parts.day; v.weekday = WEEKDAYS.indexOf(parts.weekday); v.hour = Number(parts.hour) % 24;
    v.secList = SECTIONS.filter(function (s, j) { return v.sections & (1 << j); });
    v.when = whenFmt.format(new Date(v.t));
    v.clList = v.cl ? v.cl.split(CLICK_SEP) : (v.demo ? ["demo: " + v.demo] : []);
    // A visitor is one browser on one day (the code changes daily). Older visits have no code: each is its own visitor.
    v.vkey = v.day + "|" + (v.who || "v" + i);
    v.tag = v.who ? "#" + v.who.slice(0, 4) : "";
    var g = (v.geo || "").split(",");
    v.lat = g.length === 2 ? Number(g[0]) : NaN; v.lon = g.length === 2 ? Number(g[1]) : NaN;
    v.utm = v.utm || "";
    v.lk = v.lk || ""; linkName(v);
    return v;
  }
  function visitsLoaded(list) {
    show("notice", false);
    ALL = list.sort(function (a, b) { return b.t - a.t; }).map(enrich);
    // Older visits have no map position: borrow one from a later visit from the same city.
    var pos = {};
    ALL.forEach(function (v) { if (isFinite(v.lat) && !pos[v.place]) pos[v.place] = [v.lat, v.lon]; });
    ALL.forEach(function (v) { if (!isFinite(v.lat) && pos[v.place]) { v.lat = pos[v.place][0]; v.lon = pos[v.place][1]; } });
    var keep = {};
    Object.keys(F).forEach(function (k) { if (k !== "visitor" && k !== "visit" && k !== "day") keep[k] = F[k]; });
    F = keep; T.page = 0;
    renderAll();
  }

  // ---------- filters ----------
  // Each kind of filter: how to read it from a visit, how to name it, and how to test it.
  var DIMS = {
    day: { name: "Day", get: function (v) { return v.day; }, fmt: fmtDay },
    hour: { name: "Hour", get: function (v) { return v.hour; }, fmt: function (h) { return hourLabel(h) + " to " + hourLabel((h + 1) % 24); } },
    weekday: { name: "Day of week", get: function (v) { return v.weekday; }, fmt: function (w) { return WEEKDAYS[w]; } },
    cc: { name: "Country", get: function (v) { return v.cc; }, fmt: countryName },
    place: { name: "City", get: function (v) { return v.place; }, fmt: placeName },
    src: { name: "Came via", get: function (v) { return v.src; } },
    utm: { name: "Campaign", get: function (v) { return v.utm; }, fmt: function (u) { return u || "No campaign"; } },
    device: { name: "Device", get: function (v) { return v.device; } },
    browser: { name: "Browser", get: function (v) { return v.browser; } },
    os: { name: "System", get: function (v) { return v.os; } },
    screen: { name: "Screen", get: function (v) { return v.screen || "Unknown"; } },
    lang: { name: "Language", get: function (v) { return v.lang || "unknown"; }, fmt: langName },
    page: { name: "First page", get: function (v) { return v.page; } },
    section: { name: "Saw", test: function (v, s) { return v.secList.indexOf(s) >= 0; }, fmt: function (s) { return SECTION_NAMES[s] || s; } },
    scroll: { name: "Scrolled", test: function (v, m) { return v.scroll >= m; }, fmt: function (m) { return m === 100 ? "all the way down" : m + "% or more"; } },
    reach: { name: "Engaged", test: function (v, r) { var p = r.split("-"); return v.eng >= Number(p[0]) * 1000 && (p[1] === "" || v.eng < Number(p[1]) * 1000); }, fmt: function (r) { for (var i = 0; i < REACH.length; i++) if (REACH[i][0] === r) return REACH[i][1].toLowerCase(); return r === "10-" ? "10 s or more" : r; } },
    click: { name: "Clicked", test: function (v, c) { return v.clList.indexOf(c) >= 0; }, fmt: clickName },
    demo: { name: "Book a demo", test: function (v) { return !!v.demo; }, fmt: function () { return "clicked"; } },
    visitor: { name: "Visitor", get: function (v) { return v.vkey; }, fmt: visitorName },
    link: { name: "Named link", get: function (v) { return v.lkName ? v.lk : ""; }, fmt: function (c) { return LINKS[c] ? LINKS[c].name : "a deleted link"; } },
    visit: { name: "Visit", get: function (v) { return v.n; }, fmt: function (n) { var v = ALL[n]; return v ? v.when + " from " + v.city : "one visit"; } },
    q: { name: "Search", test: function (v, q) { return (v.city + " " + v.src + " " + v.utm + " " + v.page + " " + v.dev + " " + v.tag + " " + v.lkName).toLowerCase().indexOf(q) >= 0; }, fmt: function (q) { return "“" + q + "”"; } }
  };
  var REACH = [["0-1", "Under 1 s"], ["1-3", "1 to 3 s"], ["3-10", "3 to 10 s"], ["10-30", "10 to 30 s"], ["30-60", "30 s to 1 min"], ["60-180", "1 to 3 min"], ["180-600", "3 to 10 min"], ["600-", "10 min or more"]];
  var ORDER = ["visit", "visitor", "link", "day", "hour", "weekday", "cc", "place", "src", "utm", "device", "browser", "os", "screen", "lang", "page", "section", "scroll", "reach", "click", "demo", "q"];
  var F = {};
  function clickName(c) { var i = c.indexOf(": "); return i > 0 ? c.slice(i + 2) : c; }
  function visitorName(key) {
    var v = null; for (var i = 0; i < ALL.length; i++) if (ALL[i].vkey === key) { v = ALL[i]; break; }
    if (!v) return "one visitor";
    return (v.tag ? v.tag + ", " : "") + v.city + ", " + fmtDay(v.day);
  }
  function passes(v, except) {
    for (var k in F) {
      if (k === except) continue;
      var d = DIMS[k];
      if (d.test ? !d.test(v, F[k]) : d.get(v) !== F[k]) return false;
    }
    return true;
  }
  function rowsExcept(key) { return ALL.filter(function (v) { return passes(v, key); }); }
  function setFilter(key, val) {
    if (F.hasOwnProperty(key) && F[key] === val) delete F[key]; else F[key] = val;
    T.page = 0;
    renderAll();
  }
  function clearFilter(key) { delete F[key]; if (key === "q") $("f-q").value = ""; T.page = 0; renderAll(); }
  $("reset").addEventListener("click", function () { F = {}; $("f-q").value = ""; T.page = 0; renderAll(); });
  var qt; $("f-q").addEventListener("input", function () {
    clearTimeout(qt);
    qt = setTimeout(function () { var q = $("f-q").value.trim().toLowerCase(); if (q) F.q = q; else delete F.q; T.page = 0; renderAll(); }, 220);
  });

  function chipsBar(n) {
    var keys = ORDER.filter(function (k) { return F.hasOwnProperty(k); });
    var c = $("chips"); c.textContent = "";
    keys.forEach(function (k) {
      var d = DIMS[k], val = F[k];
      var b = el("button", "m-chip"); b.type = "button";
      b.appendChild(el("span", "m-chip-k", d.name + ":"));
      b.appendChild(document.createTextNode(" " + (d.fmt ? d.fmt(val) : val) + " "));
      var x = el("span", "m-chip-x", "×"); x.setAttribute("aria-hidden", "true"); b.appendChild(x);
      b.setAttribute("aria-label", "Remove filter " + d.name + " " + (d.fmt ? d.fmt(val) : val));
      b.addEventListener("click", function () { clearFilter(k); });
      c.appendChild(b);
    });
    $("reset").hidden = !keys.length;
    $("filter-label").textContent = keys.length ? "Showing " + nf.format(n) + " of " + nf.format(ALL.length) + " visits:" : "Showing all " + nf.format(ALL.length) + " visits in this range.";
    $("filterbar").classList.toggle("is-on", !!keys.length);
  }

  // ---------- render ----------
  function renderAll() {
    show("dash", true);
    var d = data || {};
    $("range-note").textContent = (d.days === 1 ? "Today, " + fmtDay(d.to) : fmtDay(d.from) + " to " + fmtDay(d.to)) + " · Pacific time" + (d.sample ? " · Sample data, made up to show the layout" : d.test ? " · Preview data, not the live site" : "");
    var shown = ALL.filter(function (v) { return passes(v); });
    chipsBar(shown.length);
    kpis(shown);
    dailyChart();
    drawMap();
    list("src"); list("utm", "No tagged links yet. Add ?utm_source=linkedin&utm_campaign=name to links you share.");
    list("cc"); list("place"); list("device"); list("browser"); list("os"); list("screen"); list("lang"); list("page");
    hourChart();
    funnel("section", SECTIONS.map(function (s) { return [s, SECTION_NAMES[s]]; }));
    funnel("scroll", [25, 50, 75, 100].map(function (m) { return [m, m === 100 ? "All the way down" : m + "% of the page"]; }));
    funnel("reach", REACH);
    clickList();
    linksCard();
    explorer(shown);
    botsSection();
    storeUse(d);
  }

  function visitorCount(list) { var s = {}; list.forEach(function (v) { s[v.vkey] = 1; }); return Object.keys(s).length; }
  function kpis(s) {
    var n = s.length, eng = 0, engaged = 0, pages = 0, demo = 0, ld = 0, ldn = 0;
    s.forEach(function (v) { eng += v.eng; if (v.eng >= 10000) engaged++; pages += v.pages || 1; if (v.demo) demo++; if (v.ld) { ld += v.ld; ldn++; } });
    var t = (data && data.totals) || {};
    if (!ldn && !Object.keys(F).length && t.ld_n) { ld = t.ld_sum; ldn = t.ld_n; }
    var tiles = [
      ["Visitors", nf.format(visitorCount(s)), "one browser per day"],
      ["Visits", nf.format(n), "a visit ends after 30 min idle"],
      ["Page views", nf.format(pages), ""],
      ["Engaged time per visit", n ? dur(eng / n) : "–", "tab open and in use"],
      ["Engaged visits", pct(engaged, n), nf.format(engaged) + " stayed 10 s or more", "reach", "10-"],
      ["Book a demo clicks", nf.format(demo), pct(demo, n) + " of visits clicked", "demo", "yes"],
      ["On the site now", nf.format((data && data.live) || 0), "whole site, last 5 min"],
      ["Page load time", ldn ? (ld / ldn / 1000).toFixed(1) + " s" : "–", ldn ? "average, full load" + (ldn < n && Object.keys(F).length ? " (" + nf.format(ldn) + " of these visits sent it)" : "") : n ? "not sent for these visits" : "average, full load"]
    ];
    var k = $("kpis"); k.textContent = "";
    tiles.forEach(function (x) {
      var c = el(x[3] ? "button" : "div", "m-kpi");
      if (x[3]) {
        c.type = "button"; c.classList.add("m-kpi-btn");
        var on = F[x[3]] === x[4]; c.setAttribute("aria-pressed", on ? "true" : "false");
        c.title = on ? "Click to remove this filter" : "Click to show only these visits";
        c.addEventListener("click", function () { setFilter(x[3], x[4]); });
      }
      c.appendChild(el("div", "m-kpi-label", x[0]));
      c.appendChild(el("div", "m-kpi-value", x[1]));
      if (x[2]) c.appendChild(el("div", "m-kpi-sub", x[2]));
      k.appendChild(c);
    });
  }

  // A clickable list of counts for one kind of filter. Counts use every other filter, so the other rows stay in view.
  var expanded = {};
  function list(key, empty) {
    var c = $("list-" + key); c.textContent = "";
    var dim = DIMS[key], m = {}, rows = rowsExcept(key), numeric = false;
    rows.forEach(function (v) { var k = dim.get(v); numeric = typeof k === "number"; m[k] = (m[k] || 0) + 1; });
    var items = Object.keys(m).map(function (k) { return [numeric ? Number(k) : k, m[k]]; }).sort(function (a, b) { return b[1] - a[1]; });
    if (key === "utm") items = items.filter(function (x) { return x[0]; });
    if (!items.length) { c.appendChild(el("p", "m-empty", empty || "No visits match.")); return; }
    var limit = expanded[key] ? items.length : 8, has = F.hasOwnProperty(key);
    if (has && !items.slice(0, limit).some(function (x) { return x[0] === F[key]; })) limit = items.length;
    rowsOut(c, items.slice(0, limit).map(function (x) { return { key: x[0], name: dim.fmt ? dim.fmt(x[0]) : String(x[0]), value: x[1] }; }), rows.length, key);
    if (items.length > 8) {
      var more = el("button", "m-link m-more", expanded[key] ? "Show fewer" : "Show all " + items.length);
      more.type = "button";
      more.addEventListener("click", function () { expanded[key] = !expanded[key]; list(key, empty); });
      c.appendChild(more);
    }
  }
  function funnel(key, defs) {
    var c = $("list-" + key); c.textContent = "";
    var rows = rowsExcept(key), dim = DIMS[key];
    if (!rows.length) { c.appendChild(el("p", "m-empty", "No visits match.")); return; }
    rowsOut(c, defs.map(function (x) { return { key: x[0], name: x[1], value: rows.filter(function (v) { return dim.test(v, x[0]); }).length }; }), rows.length, key, true);
  }
  function clickList() {
    var c = $("list-click"); c.textContent = "";
    var rows = rowsExcept("click"), m = {};
    rows.forEach(function (v) { v.clList.forEach(function (k) { m[k] = (m[k] || 0) + 1; }); });
    var items = Object.keys(m).map(function (k) { return { key: k, name: clickName(k), value: m[k] }; }).sort(function (a, b) { return b.value - a.value; });
    if (!items.length) { c.appendChild(el("p", "m-empty", "No clicks yet.")); return; }
    rowsOut(c, items.slice(0, expanded.click ? items.length : 10), rows.length, "click");
    if (items.length > 10) {
      var more = el("button", "m-link m-more", expanded.click ? "Show fewer" : "Show all " + items.length); more.type = "button";
      more.addEventListener("click", function () { expanded.click = !expanded.click; clickList(); });
      c.appendChild(more);
    }
  }
  function rowsOut(container, items, base, key, share, state, pick) {
    state = state || F; pick = pick || setFilter;
    var max = share ? base : items.reduce(function (m, x) { return Math.max(m, x.value); }, 0) || 1;
    var has = state.hasOwnProperty(key);
    items.forEach(function (x) {
      var on = has && state[key] === x.key;
      var r = el("button", "m-row" + (on ? " is-on" : has ? " is-dim" : "")); r.type = "button";
      r.setAttribute("aria-pressed", on ? "true" : "false");
      var bar = el("span", "m-row-bar"); bar.style.width = Math.max(share ? 1 : 2, Math.min(100, (x.value / (max || 1)) * 100)) + "%";
      r.appendChild(bar);
      r.appendChild(el("span", "m-row-name", x.name));
      var val = el("span", "m-row-val", share ? pct(x.value, base) : nf.format(x.value));
      val.appendChild(el("small", null, " " + (share ? nf.format(x.value) : pct(x.value, base))));
      r.appendChild(val);
      r.title = x.name + ": " + many(x.value, x.unit || "visit") + " (" + pct(x.value, base) + "). " + (on ? "Click to remove this filter." : "Click to show only these " + (x.unit || "visit") + "s.");
      r.addEventListener("click", function () { pick(key, x.key); });
      container.appendChild(r);
    });
  }

  function dailyChart() {
    var rows = rowsExcept("day"), by = {};
    rows.forEach(function (v) { var b = by[v.day] || (by[v.day] = { keys: {}, visits: 0, pv: 0, demo: 0 }); b.keys[v.vkey] = 1; b.visits++; b.pv += v.pages || 1; if (v.demo) b.demo++; });
    var dayList = (data && data.daily ? data.daily.map(function (x) { return x.day; }) : Object.keys(by).sort());
    var items = dayList.map(function (day) {
      var b = by[day] || { keys: {}, visits: 0, pv: 0, demo: 0 }, uv = Object.keys(b.keys).length;
      return { key: day, label: fmtDay(day), value: uv, tip: fmtDay(day) + "\n" + many(uv, "visitor") + " · " + many(b.visits, "visit") + "\n" + many(b.pv, "page view") + " · " + nf.format(b.demo) + " Book a demo", row: [day, uv, b.visits, b.pv, b.demo] };
    });
    barChart($("chart-daily"), items, "visitors", "day");
    var w = $("table-daily"); w.textContent = "";
    w.appendChild(table(["Day", "Visitors", "Visits", "Page views", "Book a demo"], items.slice().reverse().map(function (x) { return [x.row[0], nf.format(x.row[1]), nf.format(x.row[2]), nf.format(x.row[3]), nf.format(x.row[4])]; })));
  }
  function hourChart() {
    var rows = rowsExcept("hour"), m = []; for (var h = 0; h < 24; h++) m.push(0);
    rows.forEach(function (v) { m[v.hour]++; });
    barChart($("chart-hour"), m.map(function (n, h) { return { key: h, label: hourLabel(h), value: n, tip: hourLabel(h) + " to " + hourLabel((h + 1) % 24) + "\n" + many(n, "visit") }; }), "visits", "hour");
  }

  // One-series bar chart in SVG. Hover or focus shows the numbers; click or Enter filters to that bar.
  function barChart(box, items, unit, key, state, pick) {
    state = state || F; pick = pick || setFilter;
    box.textContent = "";
    var W = box.clientWidth || 800, H = box.classList.contains("m-chart-short") ? 160 : 220, padL = 40, padB = 26, padT = 10;
    var max = items.reduce(function (m, x) { return Math.max(m, x.value); }, 0);
    var top = 4;
    if (max > 4) { var raw = max / 4, p10 = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / p10; top = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p10 * 4; }
    var ns = "http://www.w3.org/2000/svg", has = state.hasOwnProperty(key);
    var svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 " + W + " " + H); svg.setAttribute("width", "100%"); svg.setAttribute("height", H);
    svg.setAttribute("role", "group"); svg.setAttribute("aria-label", "Bar chart of " + unit + ", highest " + nf.format(max) + ". Each bar is a button that filters the page.");
    var plotH = H - padB - padT, plotW = W - padL - 6;
    for (var g = 0; g <= 4; g++) {
      var y = padT + plotH - (g / 4) * plotH;
      var ln = document.createElementNS(ns, "line");
      ln.setAttribute("x1", padL); ln.setAttribute("x2", W - 6); ln.setAttribute("y1", y); ln.setAttribute("y2", y);
      ln.setAttribute("class", g ? "m-grid-line" : "m-axis-line"); svg.appendChild(ln);
      var tx = document.createElementNS(ns, "text");
      tx.setAttribute("x", padL - 8); tx.setAttribute("y", y + 4); tx.setAttribute("text-anchor", "end"); tx.setAttribute("class", "m-axis-text");
      tx.textContent = nf.format(Math.round((g / 4) * top)); svg.appendChild(tx);
    }
    var step = plotW / items.length, bw = Math.max(2, Math.min(36, step - 2));
    var every = Math.ceil(items.length / Math.max(1, Math.floor(plotW / 64)));
    items.forEach(function (it, i) {
      var on = has && state[key] === it.key;
      var x = padL + i * step + (step - bw) / 2;
      var h = top ? (it.value / top) * plotH : 0;
      if (on) {
        var band = document.createElementNS(ns, "rect");
        band.setAttribute("x", padL + i * step); band.setAttribute("y", padT); band.setAttribute("width", step); band.setAttribute("height", plotH);
        band.setAttribute("class", "m-band"); svg.appendChild(band);
      }
      if (it.value > 0) {
        var r = document.createElementNS(ns, "path");
        var y0 = padT + plotH, y1 = y0 - Math.max(h, 2), rad = Math.min(4, bw / 2, h / 2);
        r.setAttribute("d", "M" + x + "," + y0 + "V" + (y1 + rad) + "Q" + x + "," + y1 + " " + (x + rad) + "," + y1 + "H" + (x + bw - rad) + "Q" + (x + bw) + "," + y1 + " " + (x + bw) + "," + (y1 + rad) + "V" + y0 + "Z");
        r.setAttribute("class", "m-bar" + (on ? " is-on" : has ? " is-dim" : "")); svg.appendChild(r);
      }
      var hit = document.createElementNS(ns, "rect");
      hit.setAttribute("x", padL + i * step); hit.setAttribute("y", padT); hit.setAttribute("width", step); hit.setAttribute("height", plotH);
      hit.setAttribute("class", "m-hit"); hit.setAttribute("tabindex", "0"); hit.setAttribute("role", "button");
      hit.setAttribute("aria-pressed", on ? "true" : "false");
      hit.setAttribute("aria-label", it.tip.replace(/\n/g, ", ") + (on ? ". Selected, press to remove." : ". Press to filter."));
      var tipText = it.tip + "\n" + (on ? "Click to remove this filter" : "Click to show only these " + unit);
      hit.addEventListener("mouseenter", function (e) { tip(tipText, e); });
      hit.addEventListener("mousemove", function (e) { tip(tipText, e); });
      hit.addEventListener("focus", function () { var b = hit.getBoundingClientRect(); tip(tipText, { clientX: b.left + b.width / 2, clientY: b.top + 30 }); });
      hit.addEventListener("mouseleave", hideTip); hit.addEventListener("blur", hideTip);
      hit.addEventListener("click", function () { hideTip(); pick(key, it.key); });
      hit.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(key, it.key); } });
      svg.appendChild(hit);
      if (i % every === 0) {
        var lt = document.createElementNS(ns, "text");
        lt.setAttribute("x", padL + i * step + step / 2); lt.setAttribute("y", H - 8); lt.setAttribute("text-anchor", "middle"); lt.setAttribute("class", "m-axis-text");
        lt.textContent = it.label; svg.appendChild(lt);
      }
    });
    box.appendChild(svg);
  }
  function tip(text, e) {
    var t = $("tip"); t.textContent = text; t.hidden = false;
    var x = Math.min(e.clientX + 14, window.innerWidth - t.offsetWidth - 8), y = Math.max(8, e.clientY - t.offsetHeight - 12);
    t.style.left = x + "px"; t.style.top = y + "px";
  }
  function hideTip() { $("tip").hidden = true; }

  function table(head, body) {
    var tb = el("table", "m-table"), tr = el("tr");
    head.forEach(function (h) { tr.appendChild(el("th", null, h)); });
    var th = el("thead"); th.appendChild(tr); tb.appendChild(th);
    var tbody = el("tbody");
    body.forEach(function (row) { var r = el("tr"); row.forEach(function (c) { r.appendChild(el("td", null, c)); }); tbody.appendChild(r); });
    tb.appendChild(tbody); return tb;
  }
  document.querySelector('[data-table="daily"]').addEventListener("click", function (e) {
    var on = $("table-daily").hidden;
    $("table-daily").hidden = !on; $("chart-daily").hidden = on;
    e.target.textContent = on ? "Show as chart" : "Show as table";
  });

  // ---------- map ----------
  var MAP = { world: null, loading: false, svg: null, view: null, countries: {}, dots: null };
  var NS = "http://www.w3.org/2000/svg";
  function project(lat, lon) {
    // Natural Earth 1, the same projection the outlines in world.json were drawn with.
    var w = MAP.world, l = lon * Math.PI / 180, p = lat * Math.PI / 180, p2 = p * p, p4 = p2 * p2;
    var x = l * (0.8707 - 0.131979 * p2 + p4 * (-0.013791 + p4 * (0.003971 * p2 - 0.001529 * p4)));
    var y = p * (1.007226 + p2 * (0.015085 + p4 * (-0.044475 + 0.028874 * p2 - 0.005916 * p4)));
    return [w.t[0] + w.k * x, w.t[1] - w.k * y];
  }
  function drawMap() {
    if (!MAP.world) {
      if (!MAP.loading) {
        MAP.loading = true;
        fetch("/k7q2x/world.json").then(function (r) { return r.json(); }).then(function (w) { MAP.world = w; buildMap(); drawMap(); })
          .catch(function () { $("map").textContent = "The map couldn't load. The Countries and Cities lists below have the same numbers."; });
      }
      return;
    }
    var rows = rowsExcept("cc").filter(function (v) { return passes(v, "place"); });
    var byCc = {}, byPlace = {};
    rows.forEach(function (v) {
      byCc[v.cc] = (byCc[v.cc] || 0) + 1;
      var p = byPlace[v.place] || (byPlace[v.place] = { place: v.place, cc: v.cc, n: 0, keys: {}, lat: v.lat, lon: v.lon });
      p.n++; p.keys[v.vkey] = 1;
      if (!isFinite(p.lat) && isFinite(v.lat)) { p.lat = v.lat; p.lon = v.lon; }
    });
    var max = 0; Object.keys(byCc).forEach(function (k) { max = Math.max(max, byCc[k]); });
    var steps = Math.min(5, max);
    var bin = function (n) { return n ? Math.max(1, Math.min(steps, Math.ceil((n / max) * steps))) : 0; };
    var cls = function (b) { return b ? "m-c" + (steps <= 1 ? 3 : Math.round(1 + (b - 1) * 4 / (steps - 1))) : "m-c0"; };
    var hasCc = F.hasOwnProperty("cc");
    Object.keys(MAP.countries).forEach(function (cc) {
      var n = byCc[cc] || 0, on = hasCc && F.cc === cc;
      MAP.countries[cc].forEach(function (pth) {
        pth.setAttribute("class", "m-land " + cls(bin(n)) + (on ? " is-on" : "") + (n ? " has" : ""));
        pth._n = n;
        if (n) {
          pth.setAttribute("tabindex", "0"); pth.setAttribute("role", "button"); pth.removeAttribute("aria-hidden");
          pth.setAttribute("aria-label", countryName(cc) + ", " + many(n, "visit") + (on ? ". Selected, press to remove." : ". Press to filter."));
        } else {
          pth.removeAttribute("tabindex"); pth.removeAttribute("role"); pth.removeAttribute("aria-label"); pth.setAttribute("aria-hidden", "true");
        }
      });
    });
    // City dots, biggest first so small ones sit on top.
    var g = MAP.dots; g.textContent = "";
    var places = Object.keys(byPlace).map(function (k) { return byPlace[k]; }).filter(function (p) { return isFinite(p.lat); }).sort(function (a, b) { return b.n - a.n; });
    var pmax = places.length ? places[0].n : 1, hasPlace = F.hasOwnProperty("place");
    places.forEach(function (p) {
      var xy = project(p.lat, p.lon), on = hasPlace && F.place === p.place;
      var c = document.createElementNS(NS, "circle");
      c.setAttribute("cx", xy[0]); c.setAttribute("cy", xy[1]);
      c._r = 3 + 11 * Math.sqrt(p.n / pmax);
      c.setAttribute("class", "m-dot" + (on ? " is-on" : hasPlace ? " is-dim" : ""));
      c.setAttribute("tabindex", "0"); c.setAttribute("role", "button");
      var visitors = Object.keys(p.keys).length;
      var label = placeName(p.place) + "\n" + many(p.n, "visit") + " · " + many(visitors, "visitor");
      c.setAttribute("aria-label", label.replace("\n", ", ") + (on ? ". Selected, press to remove." : ". Press to filter."));
      c._tip = label + "\n" + (on ? "Click to remove this filter" : "Click to show only this city");
      c._act = function () { setFilter("place", p.place); };
      g.appendChild(c);
    });
    sizeDots();
    var noPos = rows.filter(function (v) { return !isFinite(v.lat); }).length;
    legend(max, steps, noPos);
  }
  function legend(max, steps, noPos) {
    var L = $("map-legend"); L.textContent = "";
    L.appendChild(el("span", "m-legend-t", "Visits per country"));
    var sw = function (c, t) { var s = el("span", "m-legend-i"); var b = el("i", "m-sw " + c); s.appendChild(b); s.appendChild(document.createTextNode(t)); L.appendChild(s); };
    sw("m-c0", "None");
    if (max) {
      for (var b = 1; b <= steps; b++) {
        var lo = Math.floor(((b - 1) / steps) * max) + 1, hi = Math.floor((b / steps) * max);
        if (hi < lo) continue;
        sw("m-c" + (steps <= 1 ? 3 : Math.round(1 + (b - 1) * 4 / (steps - 1))), lo === hi ? nf.format(lo) : nf.format(lo) + " to " + nf.format(hi));
      }
    }
    var d = el("span", "m-legend-i"); d.appendChild(el("i", "m-sw-dot")); d.appendChild(document.createTextNode("City, sized by visits")); L.appendChild(d);
    if (noPos) L.appendChild(el("span", "m-legend-i m-muted", nf.format(noPos) + " visits from before the map started count in their country only"));
  }
  function buildMap() {
    var w = MAP.world, box = $("map"); box.textContent = "";
    var svg = document.createElementNS(NS, "svg");
    svg.setAttribute("class", "m-map-svg"); svg.setAttribute("role", "group");
    svg.setAttribute("aria-label", "World map of visits. Countries are shaded by visits; dots are cities. Each country with visits and each dot is a button that filters the page.");
    var ocean = document.createElementNS(NS, "rect");
    ocean.setAttribute("x", -w.w); ocean.setAttribute("y", -w.h); ocean.setAttribute("width", w.w * 3); ocean.setAttribute("height", w.h * 3); ocean.setAttribute("class", "m-ocean");
    svg.appendChild(ocean);
    var land = document.createElementNS(NS, "g");
    w.countries.forEach(function (c) {
      var p = document.createElementNS(NS, "path");
      p.setAttribute("d", c.d); p.setAttribute("class", "m-land m-c0"); p.setAttribute("vector-effect", "non-scaling-stroke");
      p._cc = c.cc;
      (MAP.countries[c.cc] || (MAP.countries[c.cc] = [])).push(p);
      land.appendChild(p);
    });
    svg.appendChild(land);
    MAP.dots = document.createElementNS(NS, "g"); svg.appendChild(MAP.dots);
    box.appendChild(svg);
    MAP.svg = svg; MAP.view = { x: 0, y: 0, k: 1 };
    setView(0, 0, 1);

    // Pointer handling: drag to pan, pinch to zoom, click to filter (a drag is not a click).
    var pts = {}, moved = 0, last = null, pinch = null;
    var toMap = function (cx, cy) { var r = svg.getBoundingClientRect(), V = MAP.view; return [V.x + (cx - r.left) / r.width * (w.w / V.k), V.y + (cy - r.top) / r.height * (w.h / V.k)]; };
    var zoomAt = function (cx, cy, factor) {
      var r = svg.getBoundingClientRect(), V = MAP.view, m = toMap(cx, cy), k = Math.max(1, Math.min(16, V.k * factor));
      setView(m[0] - (cx - r.left) / r.width * (w.w / k), m[1] - (cy - r.top) / r.height * (w.h / k), k);
    };
    svg.addEventListener("pointerdown", function (e) {
      pts[e.pointerId] = [e.clientX, e.clientY]; moved = 0; last = [e.clientX, e.clientY];
      var ids = Object.keys(pts);
      if (ids.length === 2) { var a = pts[ids[0]], b = pts[ids[1]]; pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), k: MAP.view.k }; }
    });
    svg.addEventListener("pointermove", function (e) {
      if (!pts[e.pointerId]) {
        var t = e.target; if (t._tip || t._cc) hoverTip(t, e); else hideTip();
        return;
      }
      pts[e.pointerId] = [e.clientX, e.clientY];
      var ids = Object.keys(pts);
      if (ids.length === 2 && pinch) {
        var a = pts[ids[0]], b = pts[ids[1]], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
        zoomAt((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (pinch.k * d / pinch.d) / MAP.view.k); moved = 99; return;
      }
      if (ids.length === 1 && last) {
        var dx = e.clientX - last[0], dy = e.clientY - last[1]; moved += Math.abs(dx) + Math.abs(dy);
        if (moved > 4 && MAP.view.k > 1) {
          var r = svg.getBoundingClientRect(), V = MAP.view;
          setView(V.x - dx / r.width * (w.w / V.k), V.y - dy / r.height * (w.h / V.k), V.k);
          svg.classList.add("is-drag"); hideTip();
          if (svg.setPointerCapture) try { svg.setPointerCapture(e.pointerId); } catch (err) {}
        }
        last = [e.clientX, e.clientY];
      }
    });
    var up = function (e) { delete pts[e.pointerId]; if (Object.keys(pts).length < 2) pinch = null; svg.classList.remove("is-drag"); };
    svg.addEventListener("pointerup", up); svg.addEventListener("pointercancel", up);
    svg.addEventListener("pointerleave", function (e) { if (!pts[e.pointerId]) hideTip(); });
    svg.addEventListener("click", function (e) {
      if (moved > 4) return;
      var t = e.target; hideTip();
      if (t._act) t._act(); else if (t._cc && t._n) setFilter("cc", t._cc);
    });
    svg.addEventListener("dblclick", function (e) { e.preventDefault(); zoomAt(e.clientX, e.clientY, 2); });
    svg.addEventListener("wheel", function (e) {
      if (!e.ctrlKey && !e.metaKey) { $("map-note").classList.add("is-hint"); clearTimeout(MAP.ht); MAP.ht = setTimeout(function () { $("map-note").classList.remove("is-hint"); }, 1400); return; }
      e.preventDefault(); zoomAt(e.clientX, e.clientY, e.deltaY < 0 ? 1.25 : 0.8);
    }, { passive: false });
    svg.addEventListener("keydown", function (e) {
      var t = e.target;
      if ((e.key === "Enter" || e.key === " ") && (t._act || (t._cc && t._n))) { e.preventDefault(); if (t._act) t._act(); else setFilter("cc", t._cc); }
    });
    svg.addEventListener("focusin", function (e) { var t = e.target; if (t._tip || t._cc) { var b = t.getBoundingClientRect(); hoverTip(t, { clientX: b.left + b.width / 2, clientY: b.top }); } });
    svg.addEventListener("focusout", hideTip);
    var center = function () { var r = svg.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
    $("map-in").addEventListener("click", function () { var c = center(); zoomAt(c[0], c[1], 1.6); });
    $("map-out").addEventListener("click", function () { var c = center(); zoomAt(c[0], c[1], 1 / 1.6); });
    $("map-home").addEventListener("click", function () { setView(0, 0, 1); });
    $("map-fit").addEventListener("click", fitVisits);
  }
  function hoverTip(t, e) {
    if (t._tip) return tip(t._tip, e);
    var n = t._n || 0;
    tip(countryName(t._cc) + "\n" + (n ? many(n, "visit") + "\n" + (F.cc === t._cc ? "Click to remove this filter" : "Click to show only this country") : "No visits"), e);
  }
  function setView(x, y, k) {
    var w = MAP.world, vw = w.w / k, vh = w.h / k;
    x = Math.max(0, Math.min(w.w - vw, x)); y = Math.max(0, Math.min(w.h - vh, y));
    MAP.view = { x: x, y: y, k: k };
    MAP.svg.setAttribute("viewBox", x + " " + y + " " + vw + " " + vh);
    MAP.svg.classList.toggle("is-zoomed", k > 1.01);
    sizeDots();
  }
  function sizeDots() {
    if (!MAP.dots) return;
    var k = MAP.view.k, scale = MAP.world.w / (MAP.svg.getBoundingClientRect().width || MAP.world.w);
    Array.prototype.forEach.call(MAP.dots.childNodes, function (c) { c.setAttribute("r", (c._r * Math.min(scale, 1.6)) / Math.sqrt(k)); });
  }
  function fitVisits() {
    var rows = ALL.filter(function (v) { return passes(v) && isFinite(v.lat); });
    if (!rows.length) return setView(0, 0, 1);
    var x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    rows.forEach(function (v) { var p = project(v.lat, v.lon); x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); });
    var w = MAP.world, pad = 40;
    var k = Math.max(1, Math.min(10, w.w / (x1 - x0 + pad * 2), w.h / (y1 - y0 + pad * 2)));
    setView((x0 + x1) / 2 - w.w / k / 2, (y0 + y1) / 2 - w.h / k / 2, k);
  }

  // ---------- named links ----------
  function linkUrl(code) {
    var base = /(^|\.)roibot\.us$/.test(location.hostname) ? "https://www.roibot.us" : location.origin;
    return base + "/?r=" + code;
  }
  function copyText(text, done) {
    var ok = function () { done(true); }, fail = function () { done(false); };
    try { if (navigator.clipboard && window.isSecureContext) { navigator.clipboard.writeText(text).then(ok, fail); return; } } catch (e) {}
    fail();
  }
  function linksCard() {
    var w = $("links"); w.textContent = "";
    var codes = Object.keys(LINKS);
    if (!codes.length) { w.appendChild(el("p", "m-empty", "No named links yet. Make one above, then send it to that person or company.")); return; }
    var rows = rowsExcept("link"), st = {};
    codes.forEach(function (c) { st[c] = { visits: 0, keys: {}, last: 0 }; });
    rows.forEach(function (v) { var x = st[v.lk]; if (x && v.lkName) { x.visits++; x.keys[v.vkey] = 1; x.last = Math.max(x.last, v.t); } });
    var list = codes.map(function (c) { var x = st[c]; return { code: c, name: LINKS[c].name, created: LINKS[c].created, visits: x.visits, people: Object.keys(x.keys).length, last: x.last }; })
      .sort(function (a, b) { return (b.last - a.last) || (b.created - a.created); });
    var tb = el("table", "m-table m-table-click"), tr = el("tr");
    ["Name", "Link to send", "Visits", "Visitors", "Last visit (PT)", ""].forEach(function (h, i) { var th = el("th", i >= 2 && i <= 3 ? "num" : null, h); tr.appendChild(th); });
    var th0 = el("thead"); th0.appendChild(tr); tb.appendChild(th0);
    var body = el("tbody");
    list.forEach(function (l) {
      var row = el("tr");
      row.appendChild(el("td", "m-strong", l.name));
      var lc = el("td", "m-linkcell");
      lc.appendChild(el("code", null, linkUrl(l.code).replace(/^https:\/\//, "")));
      var cp = el("button", "m-btn m-btn-small", "Copy"); cp.type = "button"; cp.setAttribute("aria-label", "Copy the link for " + l.name);
      cp.addEventListener("click", function (e) { e.stopPropagation(); copyText(linkUrl(l.code), function (ok) { cp.textContent = ok ? "Copied" : "Select and copy"; setTimeout(function () { cp.textContent = "Copy"; }, 1600); }); });
      cp.addEventListener("keydown", function (e) { e.stopPropagation(); });
      lc.appendChild(cp); row.appendChild(lc);
      row.appendChild(el("td", "num", nf.format(l.visits)));
      row.appendChild(el("td", "num", nf.format(l.people)));
      row.appendChild(el("td", null, l.last ? whenFmt.format(new Date(l.last)) : "Not opened yet"));
      var dc = el("td"), del = el("button", "m-btn m-btn-small m-btn-quiet", "Delete"); del.type = "button";
      del.setAttribute("aria-label", "Delete the link for " + l.name);
      del.addEventListener("click", function (e) {
        e.stopPropagation();
        if (data && data.sample) { $("link-msg").textContent = "This is the sample page, so links can't be changed here."; return; }
        if (!window.confirm("Delete the link for " + l.name + "? The link stops being tracked, and its past visits lose the name.")) return;
        api("/api/links?code=" + l.code, { method: "DELETE" }).then(function (r) {
          if (!r.ok) { $("link-msg").textContent = "Couldn't delete that link. Try again."; return; }
          delete LINKS[l.code]; if (F.link === l.code) delete F.link;
          ALL.forEach(linkName); $("link-msg").textContent = "Deleted the link for " + l.name + "."; renderAll();
        });
      });
      del.addEventListener("keydown", function (e) { e.stopPropagation(); });
      dc.appendChild(del); row.appendChild(dc);
      clickableRow(row, F.link === l.code, "Click to show only visits from this link", function () { setFilter("link", l.code); });
      body.appendChild(row);
    });
    tb.appendChild(body); w.appendChild(tb);
  }
  $("link-form").addEventListener("submit", function (e) {
    e.preventDefault();
    var name = $("link-name").value.trim(), msg = $("link-msg"), btn = e.target.querySelector("button");
    if (!name) return;
    if (data && data.sample) { msg.textContent = "This is the sample page, so links can't be made here."; return; }
    btn.disabled = true; msg.textContent = "";
    api("/api/links", { method: "POST", body: JSON.stringify({ name: name }) }).then(function (r) {
      btn.disabled = false;
      if (!r.ok) { msg.textContent = r.error === "too-many" ? "You have 500 links already. Delete some first." : r.error === "signed-out" ? "You're signed out. Reload and sign in." : "Couldn't make the link. Try again."; return; }
      LINKS[r.link.code] = r.link; $("link-name").value = "";
      var url = linkUrl(r.link.code);
      copyText(url, function (ok) { msg.textContent = "Link for " + r.link.name + " is ready" + (ok ? " and copied" : "") + ": " + url; });
      renderAll();
    }).catch(function () { btn.disabled = false; msg.textContent = "Couldn't reach the server. Try again."; });
  });

  // ---------- bots ----------
  var BF = {}, BSHOW = 25;
  var BOT_DIMS = { day: "Day", name: "Bot", kind: "Kind", cc: "From", path: "Asked for" };
  function pickBot(key, val) { if (BF[key] === val) delete BF[key]; else BF[key] = val; BSHOW = 25; botsSection(); }
  function botsSection() {
    var sum = $("bots-sum"), b = BOTS;
    ["bots-sum", "chart-bots", "bot-name", "bot-kind", "bot-cc", "bot-path", "bot-recent"].forEach(function (id) { $(id).textContent = ""; });
    if (!b || b.error) { sum.appendChild(el("p", "m-empty", "Bot counts couldn't load. Try Refresh.")); return; }
    var total = 0; b.daily.forEach(function (d) { total += d.total; });
    var detailed = 0; Object.keys(b.dims.name).forEach(function (k) { detailed += b.dims.name[k]; });
    var ai = (b.dims.kind["AI crawler"] || 0) + (b.dims.kind["AI assistant"] || 0);
    var names = Object.keys(b.dims.name).sort(function (x, y) { return b.dims.name[y] - b.dims.name[x]; });
    [[nf.format(total), "bot requests in this range"], [nf.format(names.length), "different bots"], [names[0] || "–", "most active bot"], [pct(ai, detailed), "from AI crawlers and assistants"]].forEach(function (t) {
      var d = el("div"); d.appendChild(el("b", null, t[0])); d.appendChild(el("span", null, t[1])); sum.appendChild(d);
    });
    var note = "Search engines, AI crawlers, link previews, monitors and scripts. Most never run the page's counter, so they are noted when they ask for a page. No IP addresses are kept.";
    if (b.capped) note += " On " + many(b.capped, "day") + " more than " + nf.format(b.detailPerDay) + " bot requests came in; past that, only the day's total is kept.";
    $("bots-note").textContent = note;
    barChart($("chart-bots"), b.daily.map(function (d) { return { key: d.day, label: fmtDay(d.day), value: d.total, tip: fmtDay(d.day) + "\n" + many(d.total, "bot request") }; }), "bot requests", "day", BF, pickBot);
    var listOf = function (id, key, obj, fmt) {
      var items = Object.keys(obj).map(function (k) { return { key: k, name: fmt ? fmt(k) : k, value: obj[k], unit: "request" }; }).sort(function (x, y) { return y.value - x.value; }).slice(0, 10);
      if (!items.length) { $(id).appendChild(el("p", "m-empty", "No bot requests in this range.")); return; }
      rowsOut($(id), items, detailed, key, false, BF, pickBot);
    };
    listOf("bot-name", "name", b.dims.name);
    listOf("bot-kind", "kind", b.dims.kind);
    listOf("bot-cc", "cc", b.dims.cc, countryName);
    listOf("bot-path", "path", b.dims.path);
    // chips for the bot filters
    var bf = $("bot-filter"); bf.textContent = "";
    var keys = Object.keys(BF);
    bf.hidden = !keys.length;
    keys.forEach(function (k) {
      var c = el("button", "m-chip"); c.type = "button";
      c.appendChild(el("span", "m-chip-k", BOT_DIMS[k] + ":"));
      c.appendChild(document.createTextNode(" " + (k === "day" ? fmtDay(BF[k]) : k === "cc" ? countryName(BF[k]) : BF[k]) + " "));
      var x = el("span", "m-chip-x", "×"); x.setAttribute("aria-hidden", "true"); c.appendChild(x);
      c.addEventListener("click", function () { delete BF[k]; botsSection(); });
      bf.appendChild(c);
    });
    if (keys.length) { var clr = el("button", "m-btn m-btn-small", "Show all bot requests"); clr.type = "button"; clr.addEventListener("click", function () { BF = {}; botsSection(); }); bf.appendChild(clr); }
    // recent requests, newest first
    var rec = b.recent.filter(function (r) {
      var parts = {}; ptParts.formatToParts(new Date(r.t)).forEach(function (x) { parts[x.type] = x.value; });
      var day = parts.year + "-" + parts.month + "-" + parts.day;
      return (!BF.day || BF.day === day) && (!BF.name || BF.name === r.n) && (!BF.kind || BF.kind === r.k) && (!BF.cc || BF.cc === r.c) && (!BF.path || BF.path === r.p);
    });
    var w = $("bot-recent");
    if (!rec.length) { w.appendChild(el("p", "m-empty", b.recent.length ? "No recent bot requests match." : "No bot requests noted yet.")); return; }
    var shown = rec.slice(0, BSHOW);
    w.appendChild(table(["When (PT)", "Bot", "Kind", "Asked for", "From", "How it was seen"], shown.map(function (r) {
      return [whenFmt.format(new Date(r.t)), r.n, r.k, (r.m && r.m !== "GET" ? r.m + " " : "") + r.p, r.ci ? r.ci + ", " + countryName(r.c) : countryName(r.c), r.v];
    })));
    Array.prototype.forEach.call(w.querySelectorAll("tbody tr"), function (tr, i) { if (shown[i].ua) tr.title = shown[i].ua; });
    if (rec.length > shown.length) {
      var more = el("button", "m-link m-more", "Show " + Math.min(100, rec.length - shown.length) + " more of " + nf.format(rec.length)); more.type = "button";
      more.addEventListener("click", function () { BSHOW += 100; botsSection(); });
      w.appendChild(more);
    }
    w.appendChild(el("p", "m-muted m-small", "The list keeps the last 500 bot requests. Hover a row to see the bot's full browser name."));
  }

  // ---------- visitors and visits ----------
  var T = { mode: "people", page: 0, sort: { people: { key: "t", dir: -1 }, visits: { key: "t", dir: -1 } }, gsort: { key: "visits", dir: -1 } };
  var PAGE = 50;
  $("tab-people").addEventListener("click", function () { setMode("people"); });
  $("tab-visits").addEventListener("click", function () { setMode("visits"); });
  function setMode(m) {
    T.mode = m; T.page = 0;
    $("tab-people").setAttribute("aria-selected", m === "people" ? "true" : "false");
    $("tab-visits").setAttribute("aria-selected", m === "visits" ? "true" : "false");
    $("table-hint").textContent = m === "people" ? "A visitor is one browser on one day. Click a row to show only that visitor; click it again to go back." : "Click a row to show only that visit; click it again to go back.";
    explorer(ALL.filter(function (v) { return passes(v); }));
  }
  $("group-by").addEventListener("change", function () { groups(ALL.filter(function (v) { return passes(v); })); });

  function explorer(s) {
    $("visits-note").textContent = nf.format(ALL.length) + " visits from " + nf.format(visitorCount(ALL)) + " visitors in this range. Each visit is kept for about 13 months.";
    summary(s); groups(s); people(s);
  }
  function summary(s) {
    var n = s.length, eng = 0, half = 0, contact = 0, demo = 0;
    s.forEach(function (v) { eng += v.eng; if (v.scroll >= 50) half++; if (v.sections & (1 << 8)) contact++; if (v.demo) demo++; });
    var tiles = [
      [nf.format(visitorCount(s)), "visitors"],
      [nf.format(n), n === ALL.length ? "visits" : "of " + nf.format(ALL.length) + " visits (" + pct(n, ALL.length) + ")"],
      [n ? dur(eng / n) : "–", "engaged time per visit"],
      [pct(half, n), "scrolled half the page or more"],
      [pct(contact, n), "reached the Book a demo section"],
      [nf.format(demo), "clicked Book a demo (" + pct(demo, n) + ")"]
    ];
    var w = $("vsum"); w.textContent = "";
    tiles.forEach(function (t) { var d = el("div"); d.appendChild(el("b", null, t[0])); d.appendChild(el("span", null, t[1])); w.appendChild(d); });
  }
  function sectionsCell(list) {
    var td = el("td", "m-secs");
    if (!list.length) { td.textContent = "–"; return td; }
    SECTIONS.forEach(function (s) { if (list.indexOf(s) >= 0) td.appendChild(el("span", "m-sec", SECTION_SHORT[s])); });
    td.title = list.length + " of 9 sections: " + list.map(function (s) { return SECTION_NAMES[s]; }).join(", ");
    return td;
  }
  function cmp(key, dir) {
    return function (a, b) {
      var x = a[key], y = b[key];
      if (typeof x === "string" || typeof y === "string") return dir * String(x || "").localeCompare(String(y || ""));
      return dir * ((x || 0) - (y || 0));
    };
  }
  function headRow(cols, state, onSort) {
    var tr = el("tr");
    cols.forEach(function (c) {
      var th = el("th"); if (c[2]) th.className = "num";
      var b = el("button"); b.type = "button";
      b.appendChild(document.createTextNode(c[0]));
      var arrow = el("span", "arrow", state.key === c[1] ? (state.dir < 0 ? "▼" : "▲") : ""); arrow.setAttribute("aria-hidden", "true"); b.appendChild(arrow);
      if (state.key === c[1]) th.setAttribute("aria-sort", state.dir < 0 ? "descending" : "ascending");
      b.addEventListener("click", function () { if (state.key === c[1]) state.dir = -state.dir; else { state.key = c[1]; state.dir = c[2] ? -1 : 1; } onSort(); });
      th.appendChild(b); tr.appendChild(th);
    });
    var h = el("thead"); h.appendChild(tr); return h;
  }
  function clickableRow(tr, on, label, act) {
    tr.className = "m-click" + (on ? " is-on" : "");
    tr.tabIndex = 0; tr.setAttribute("aria-pressed", on ? "true" : "false");
    tr.title = on ? "Click to show everything again" : label;
    tr.addEventListener("click", act);
    tr.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); act(); } });
  }
  function people(s) {
    var w = $("visits"); w.textContent = "";
    var rows;
    if (T.mode === "people") {
      var m = {};
      s.slice().sort(function (a, b) { return a.t - b.t; }).forEach(function (v) {
        var p = m[v.vkey] || (m[v.vkey] = { key: v.vkey, tag: v.tag || "–", t: v.t, last: v.last || v.t, city: v.city, src: v.src, dev: v.dev, visits: 0, pages: 0, eng: 0, secs: {}, demo: "", clicks: 0, lkName: "" });
        if (v.lkName && !p.lkName) p.lkName = v.lkName;
        p.visits++; p.pages += v.pages || 1; p.eng += v.eng; p.clicks += v.clicks; p.last = Math.max(p.last, v.last || v.t);
        v.secList.forEach(function (x) { p.secs[x] = 1; }); if (v.demo) p.demo = "Yes";
      });
      rows = Object.keys(m).map(function (k) { var p = m[k]; p.secList = Object.keys(p.secs); p.secCount = p.secList.length; p.when = whenFmt.format(new Date(p.t)) + (p.last - p.t > 60000 ? " to " + timeFmt.format(new Date(p.last)) : ""); return p; });
    } else rows = s.slice();
    var st = T.sort[T.mode];
    rows.sort(cmp(st.key, st.dir));
    var n = rows.length;
    if (!n) { w.appendChild(el("p", "m-empty", ALL.length ? "No visits match these filters." : "No visits in this range yet.")); $("pager").hidden = true; return; }
    var pages = Math.ceil(n / PAGE); if (T.page >= pages) T.page = pages - 1;
    var slice = rows.slice(T.page * PAGE, T.page * PAGE + PAGE);
    var cols = T.mode === "people"
      ? [["Visitor", "tag"], ["When (PT)", "t", 1], ["From", "city"], ["Came via", "src"], ["Device", "dev"], ["Visits", "visits", 1], ["Engaged", "eng", 1], ["Sections seen", "secCount", 1], ["Book a demo", "demo"]]
      : [["When (PT)", "t", 1], ["Visitor", "tag"], ["From", "city"], ["Came via", "src"], ["Campaign", "utm"], ["Device", "dev"], ["Engaged", "eng", 1], ["Scrolled", "scroll", 1], ["Sections seen", "secCount", 1], ["Clicks", "clicks", 1], ["Book a demo", "demo"]];
    if (Object.keys(LINKS).length) cols.splice(1, 0, ["Named link", "lkName"]);
    var tb = el("table", "m-table m-table-click");
    tb.appendChild(headRow(cols, st, function () { T.page = 0; people(ALL.filter(function (v) { return passes(v); })); }));
    var body = el("tbody");
    slice.forEach(function (r) {
      var tr = el("tr");
      cols.forEach(function (c) {
        var k = c[1], text;
        if (k === "secCount") { tr.appendChild(sectionsCell(r.secList)); return; }
        if (k === "t") text = r.when;
        else if (k === "eng") text = r.eng ? dur(r.eng) : "under 1 s";
        else if (k === "scroll") text = r.scroll ? r.scroll + "%" : "top only";
        else if (k === "demo") text = r.demo ? "Yes" : "";
        else if (k === "tag") text = r.tag || "–";
        else text = String(r[k] == null ? "" : r[k]);
        tr.appendChild(el("td", c[2] ? "num" : null, text));
      });
      if (T.mode === "people") clickableRow(tr, F.visitor === r.key, "Click to show only this visitor", function () { setFilter("visitor", r.key); });
      else clickableRow(tr, F.visit === r.n, "Click to show only this visit", function () { setFilter("visit", r.n); });
      body.appendChild(tr);
    });
    tb.appendChild(body); w.appendChild(tb);
    var what = T.mode === "people" ? "Visitors " : "Visits ";
    $("page-note").textContent = what + nf.format(T.page * PAGE + 1) + " to " + nf.format(Math.min(n, T.page * PAGE + PAGE)) + " of " + nf.format(n);
    $("newer").disabled = T.page === 0; $("older").disabled = T.page >= pages - 1;
    $("pager").hidden = pages < 2;
  }
  $("newer").addEventListener("click", function () { if (T.page > 0) { T.page--; people(ALL.filter(function (v) { return passes(v); })); } });
  $("older").addEventListener("click", function () { T.page++; people(ALL.filter(function (v) { return passes(v); })); });

  var GCOLS = [["Visitors", "people", 1], ["Visits", "visits", 1], ["Share", "share", 1], ["Engaged per visit", "eng", 1], ["Stayed 10 s+", "engagedPct", 1], ["Scrolled half+", "halfPct", 1], ["Book a demo", "demo", 1]];
  function groups(s) {
    var by = $("group-by").value, label = $("group-by").selectedOptions[0].textContent, dim = DIMS[by];
    var m = {}, n = s.length;
    s.forEach(function (v) {
      var k = dim.get(v);
      var g = m[k] || (m[k] = { key: k, name: dim.fmt ? dim.fmt(k) : (k === "" ? "Unknown" : String(k)), visits: 0, keys: {}, engSum: 0, engaged: 0, half: 0, demo: 0 });
      g.visits++; g.keys[v.vkey] = 1; g.engSum += v.eng; if (v.eng >= 10000) g.engaged++; if (v.scroll >= 50) g.half++; if (v.demo) g.demo++;
    });
    var rows = Object.keys(m).map(function (k) {
      var g = m[k]; g.people = Object.keys(g.keys).length; g.share = g.visits / (n || 1); g.eng = g.engSum / g.visits; g.engagedPct = g.engaged / g.visits; g.halfPct = g.half / g.visits;
      g.order = typeof g.key === "number" || by === "day" ? g.key : g.name; return g;
    });
    var w = $("groups"); w.textContent = "";
    if (!rows.length) { w.appendChild(el("p", "m-empty", "Nothing to summarize.")); return; }
    var cols = [[label, "order"]].concat(GCOLS);
    rows.sort(cmp(T.gsort.key, T.gsort.dir));
    var tb = el("table", "m-table m-table-click");
    tb.appendChild(headRow(cols, T.gsort, function () { groups(ALL.filter(function (v) { return passes(v); })); }));
    var body = el("tbody");
    rows.forEach(function (g) {
      var tr = el("tr");
      cols.forEach(function (c) {
        var k = c[1], t;
        if (k === "order") t = g.name;
        else if (k === "visits" || k === "demo" || k === "people") t = nf.format(g[k]);
        else if (k === "share" || k === "engagedPct" || k === "halfPct") t = Math.round(g[k] * 100) + "%";
        else if (k === "eng") t = dur(g.eng);
        tr.appendChild(el("td", c[2] ? "num" : null, t));
      });
      clickableRow(tr, F.hasOwnProperty(by) && F[by] === g.key, "Click to show only these visits", function () { setFilter(by, g.key); });
      body.appendChild(tr);
    });
    tb.appendChild(body); w.appendChild(tb);
  }

  var csvCell = function (x) { var s = String(x == null ? "" : x); if (/^[=+\-@]/.test(s)) s = "'" + s; return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  $("csv").addEventListener("click", function () {
    var rows = [["When (Pacific)", "Visitor", "City", "Country", "Came via", "Campaign", "Device", "Browser", "OS", "Screen", "Language", "First page", "Pages", "Engaged seconds", "Scrolled %", "Sections seen", "Clicks", "Clicked", "Book a demo", "Named link"]];
    ALL.filter(function (v) { return passes(v); }).forEach(function (v) {
      rows.push([v.day + " " + new Date(v.t).toLocaleTimeString("en-US", { timeZone: "America/Los_Angeles", hour12: false }), v.tag, v.city, v.country, v.src, v.utm, v.device, v.browser, v.os, v.screen, v.lang, v.page, v.pages, Math.round(v.eng / 1000), v.scroll, v.secList.map(function (s) { return SECTION_SHORT[s]; }).join(" "), v.clicks, v.clList.map(clickName).join("; "), v.demo, v.lkName]);
    });
    var blob = new Blob(["\ufeff" + rows.map(function (r) { return r.map(csvCell).join(","); }).join("\r\n")], { type: "text/csv;charset=utf-8" });
    var a = document.createElement("a"); a.href = URL.createObjectURL(blob);
    a.download = "roibot-visits-" + (data ? data.from + "-to-" + data.to : "export") + ".csv";
    document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  });

  function storeUse(d) {
    var s = d.store; if (!s) return;
    var used = s.commands / s.commandLimit;
    $("store-use").textContent = "Free store use this month: " + nf.format(s.commands) + " of " + nf.format(s.commandLimit) + " commands (" + Math.round(used * 100) + "%) · about " + s.estMB + " MB of " + s.storageLimitMB + " MB stored · " + nf.format(s.visitsKept) + " visits kept.";
    if (used >= s.pauseAt) notice("Counting is paused until the 1st of next month: the free store's monthly allowance is almost used up. The site itself keeps working.", true);
    else if (used >= 0.8 || s.estMB >= s.storageLimitMB * 0.8) notice("The free store is over 80% used (" + Math.round(used * 100) + "% of this month's commands, about " + s.estMB + " MB stored). Counting pauses at 95% until the next month starts.", true);
  }

  var rt, lastW = window.innerWidth;
  window.addEventListener("resize", function () {
    clearTimeout(rt);
    rt = setTimeout(function () { if (window.innerWidth !== lastW && !$("dash").hidden) { lastW = window.innerWidth; dailyChart(); hourChart(); sizeDots(); } }, 200);
  });
  start();
})();
