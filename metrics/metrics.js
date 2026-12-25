/* ROIBOT.us visitor metrics page. Talks only to /api/metrics-login and /api/stats. */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var days = 30, data = null;
  var nf = new Intl.NumberFormat("en-US");
  var countryName = (function () {
    try { var dn = new Intl.DisplayNames(["en"], { type: "region" }); return function (c) { try { return dn.of(c) || c; } catch (e) { return c; } }; }
    catch (e) { return function (c) { return c; }; }
  })();
  var SECTION_NAMES = { hero: "Top of page (live floor)", problem: "The problem", platform: "Platform", product: "Product views", results: "Results", solutions: "Solutions", trust: "Trust", company: "Company", contact: "Contact / Book a demo" };

  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function show(id, on) { $(id).hidden = !on; }
  function dur(ms) {
    var s = Math.round(ms / 1000);
    if (s < 60) return s + " s";
    var m = Math.floor(s / 60); s = s % 60;
    return m < 60 ? m + " min " + (s ? s + " s" : "") : Math.floor(m / 60) + " h " + (m % 60) + " min";
  }
  function pct(a, b) { return b ? Math.round((a / b) * 100) + "%" : "–"; }
  function api(path, opts) {
    return fetch(path, Object.assign({ credentials: "same-origin", headers: { "Content-Type": "application/json" } }, opts || {}))
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { j._status = r.status; return j; }); });
  }

  // ---------- sign in ----------
  function start() {
    // Layout preview with made-up numbers, only away from the real site.
    if (/[?&]sample\b/.test(location.search) && !/(^|\.)roibot\.us$/.test(location.hostname)) {
      var sc = document.createElement("script");
      sc.src = "/metrics/sample.js";
      sc.onload = function () { data = window.ROIBOT_SAMPLE; show("controls", true); render(data); startVisits(data); };
      document.head.appendChild(sc);
      return;
    }
    api("/api/metrics-login").then(function (s) {
      if (s._status !== 200) return notice("The metrics service isn't running on this deployment.");
      if (!s.passwordSet) return notice("Sign-in isn't set up yet. The site owner sets the password in the hosting settings.");
      if (!s.signedIn) { show("login", true); $("pw").focus(); return; }
      load();
    }).catch(function () { notice("Couldn't reach the metrics service. Check your connection and reload."); });
  }
  function notice(text) { var n = $("notice"); n.textContent = text; show("notice", true); }

  $("login-form").addEventListener("submit", function (e) {
    e.preventDefault();
    var btn = e.target.querySelector("button");
    btn.disabled = true; $("login-error").textContent = "";
    api("/api/metrics-login", { method: "POST", body: JSON.stringify({ password: $("pw").value }) }).then(function (r) {
      btn.disabled = false;
      if (r.ok) { $("pw").value = ""; show("login", false); try { localStorage.setItem("roibot-metrics-ignore", "1"); } catch (err) {} load(); return; }
      $("login-error").textContent = r.error === "too-many-tries" ? "Too many tries. Wait 15 minutes and try again." : r.error === "password-not-set" ? "Sign-in isn't set up yet." : "That password isn't right.";
    }).catch(function () { btn.disabled = false; $("login-error").textContent = "Couldn't reach the server. Try again."; });
  });

  $("logout").addEventListener("click", function () {
    api("/api/metrics-login", { method: "DELETE" }).then(function () { location.reload(); });
  });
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

  function load() {
    show("controls", true);
    if (data && data.sample) { render(data); return; }
    $("refresh").disabled = true;
    api("/api/stats?days=" + days).then(function (d) {
      $("refresh").disabled = false;
      if (d._status === 401) { show("dash", false); show("controls", false); show("login", true); return; }
      if (d.error === "no-store") { notice("Signed in. Visit counting isn't connected yet: the site needs its free Upstash Redis database linked in Vercel. Numbers appear here once it is."); return; }
      if (d.error) { notice("The metrics store didn't answer. Try Refresh in a minute."); return; }
      show("notice", false);
      data = d; render(d); startVisits(d);
    }).catch(function () { $("refresh").disabled = false; notice("Couldn't load the metrics. Try Refresh."); });
  }

  // ---------- render ----------
  function render(d) {
    show("dash", true);
    var t = d.totals;
    var fmtDay = function (s) { var p = s.split("-"); return new Date(+p[0], +p[1] - 1, +p[2]).toLocaleDateString("en-US", { month: "short", day: "numeric" }); };
    $("range-note").textContent = (d.days === 1 ? "Today, " + fmtDay(d.to) : fmtDay(d.from) + " to " + fmtDay(d.to)) + " · Pacific time" + (d.sample ? " · Sample data, made up to show the layout" : d.test ? " · Preview data, not the live site" : "");

    var visits = t.visits || 0;
    var kpis = [
      ["Visitors", nf.format(t.uv || 0), "unique people, counted per day"],
      ["Visits", nf.format(visits), "a visit ends after 30 min idle"],
      ["Page views", nf.format(t.pv || 0), ""],
      ["Engaged time per visit", visits ? dur((t.eng_ms || 0) / visits) : "–", "tab open and in use"],
      ["Engaged visits", pct(t.engaged || 0, visits), nf.format(t.engaged || 0) + " stayed 10 s or more"],
      ["Book a demo clicks", nf.format(t.demo || 0), pct(t.demo_visits || 0, visits) + " of visits clicked"],
      ["On the site now", nf.format(d.live || 0), "active in the last 5 min"],
      ["Page load time", t.ld_n ? (t.ld_sum / t.ld_n / 1000).toFixed(1) + " s" : "–", "average, full load"]
    ];
    var k = $("kpis"); k.textContent = "";
    kpis.forEach(function (x) {
      var c = el("div", "m-kpi");
      c.appendChild(el("div", "m-kpi-label", x[0]));
      c.appendChild(el("div", "m-kpi-value", x[1]));
      if (x[2]) c.appendChild(el("div", "m-kpi-sub", x[2]));
      k.appendChild(c);
    });

    barChart($("chart-daily"), d.daily.map(function (x) {
      return { label: fmtDay(x.day), value: x.uv, tip: fmtDay(x.day) + "\n" + nf.format(x.uv) + " visitors · " + nf.format(x.visits) + " visits\n" + nf.format(x.pv) + " page views · " + nf.format(x.demo) + " demo clicks" };
    }), "visitors");
    dailyTable(d);

    var hours = [];
    for (var h = 0; h < 24; h++) {
      var v = d.dims.hour[String(h)] || 0;
      var lab = (h % 12 || 12) + (h < 12 ? " am" : " pm");
      hours.push({ label: lab, value: v, tip: lab + " to " + ((h + 1) % 12 || 12) + ((h + 1) % 24 < 12 ? " am" : " pm") + "\n" + nf.format(v) + " visits" });
    }
    barChart($("chart-hour"), hours, "visits");

    list("list-ref", d.dims.ref, visits);
    list("list-utm", d.dims.utm, visits, "No tagged links yet. Add ?utm_source=linkedin&utm_campaign=name to links you share.");
    list("list-country", d.dims.country, visits, null, countryName);
    list("list-city", d.dims.city, visits, null, function (s) { var i = s.lastIndexOf(", "); return i > 0 ? s.slice(0, i) + ", " + countryName(s.slice(i + 2)) : countryName(s); });
    list("list-device", d.dims.device, visits);
    list("list-browser", d.dims.browser, visits);
    list("list-os", d.dims.os, visits);
    list("list-screen", d.dims.screen, visits);
    list("list-lang", d.dims.lang, visits, null, function (c) { try { return new Intl.DisplayNames(["en"], { type: "language" }).of(c) || c; } catch (e) { return c; } });
    list("list-page", d.dims.page, t.pv || 0, null, null, "views");

    funnel("list-scroll", [25, 50, 75, 100].map(function (m) { return [m === 100 ? "All the way down" : m + "% of the page", d.dims.scroll[String(m)] || 0]; }), visits);
    funnel("list-reach", [["10 s or more", 10], ["30 s or more", 30], ["1 min or more", 60], ["3 min or more", 180], ["10 min or more", 600]].map(function (x) { return [x[0], d.dims.reach[String(x[1])] || 0]; }), visits);
    funnel("list-section", Object.keys(SECTION_NAMES).map(function (s) { return [SECTION_NAMES[s], d.dims.section[s] || 0]; }), visits);
    list("list-click", d.dims.click, null, "No clicks yet.", null, "clicks");
    storeUse(d);
  }

  function sorted(obj) { return Object.keys(obj).map(function (k) { return [k, obj[k]]; }).sort(function (a, b) { return b[1] - a[1]; }); }

  function rows(container, items, base, unit) {
    var max = items.reduce(function (m, x) { return Math.max(m, x[1]); }, 0) || 1;
    items.forEach(function (x) {
      var r = el("div", "m-row");
      var bar = el("div", "m-row-bar"); bar.style.width = Math.max(2, (x[1] / max) * 100) + "%";
      r.appendChild(bar);
      r.appendChild(el("span", "m-row-name", x[0]));
      var val = el("span", "m-row-val", nf.format(x[1]));
      if (base) val.appendChild(el("small", null, " " + pct(x[1], base)));
      r.appendChild(val);
      r.title = x[0] + ": " + nf.format(x[1]) + " " + (unit || "visits") + (base ? " (" + pct(x[1], base) + ")" : "");
      container.appendChild(r);
    });
  }

  function list(id, obj, base, empty, nameFn, unit) {
    var c = $(id); c.textContent = "";
    var items = sorted(obj || {});
    if (!items.length) { c.appendChild(el("p", "m-empty", empty || "No data in this range yet.")); return; }
    var top = items.slice(0, 8);
    if (items.length > 8) top.push(["Other (" + (items.length - 8) + ")", items.slice(8).reduce(function (s, x) { return s + x[1]; }, 0)]);
    if (nameFn) top = top.map(function (x) { return [/^Other \(/.test(x[0]) ? x[0] : nameFn(x[0]), x[1]]; });
    rows(c, top, base, unit);
  }

  function funnel(id, items, base) {
    var c = $(id); c.textContent = "";
    if (!base) { c.appendChild(el("p", "m-empty", "No visits in this range yet.")); return; }
    items.forEach(function (x) {
      var r = el("div", "m-row");
      var bar = el("div", "m-row-bar"); bar.style.width = Math.max(1, Math.min(100, (x[1] / base) * 100)) + "%";
      r.appendChild(bar);
      r.appendChild(el("span", "m-row-name", x[0]));
      var val = el("span", "m-row-val", pct(x[1], base)); val.appendChild(el("small", null, " " + nf.format(x[1])));
      r.appendChild(val);
      c.appendChild(r);
    });
  }

  // One-series bar chart in SVG with a hover tooltip.
  function barChart(box, items, unit) {
    box.textContent = "";
    var W = box.clientWidth || 800, H = box.classList.contains("m-chart-short") ? 160 : 220, padL = 40, padB = 26, padT = 10;
    var max = items.reduce(function (m, x) { return Math.max(m, x.value); }, 0);
    var top = 4;
    if (max > 4) { var raw = max / 4, p10 = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / p10; top = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p10 * 4; }
    var ns = "http://www.w3.org/2000/svg";
    var svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 " + W + " " + H); svg.setAttribute("width", "100%"); svg.setAttribute("height", H);
    svg.setAttribute("role", "img"); svg.setAttribute("aria-label", "Bar chart of " + unit + ", highest " + nf.format(max));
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
      var x = padL + i * step + (step - bw) / 2;
      var h = top ? (it.value / top) * plotH : 0;
      if (it.value > 0) {
        var r = document.createElementNS(ns, "path");
        var y0 = padT + plotH, y1 = y0 - Math.max(h, 2), rad = Math.min(4, bw / 2, h / 2);
        r.setAttribute("d", "M" + x + "," + y0 + "V" + (y1 + rad) + "Q" + x + "," + y1 + " " + (x + rad) + "," + y1 + "H" + (x + bw - rad) + "Q" + (x + bw) + "," + y1 + " " + (x + bw) + "," + (y1 + rad) + "V" + y0 + "Z");
        r.setAttribute("class", "m-bar"); svg.appendChild(r);
      }
      var hit = document.createElementNS(ns, "rect");
      hit.setAttribute("x", padL + i * step); hit.setAttribute("y", padT); hit.setAttribute("width", step); hit.setAttribute("height", plotH);
      hit.setAttribute("class", "m-hit"); hit.setAttribute("tabindex", "0");
      hit.setAttribute("aria-label", it.tip.replace(/\n/g, ", "));
      hit.addEventListener("mouseenter", function (e) { tip(it.tip, e); });
      hit.addEventListener("mousemove", function (e) { tip(it.tip, e); });
      hit.addEventListener("focus", function () { var b = hit.getBoundingClientRect(); tip(it.tip, { clientX: b.left + b.width / 2, clientY: b.top + 30 }); });
      hit.addEventListener("mouseleave", hideTip); hit.addEventListener("blur", hideTip);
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
  function dailyTable(d) {
    var w = $("table-daily"); w.textContent = "";
    w.appendChild(table(["Day", "Visitors", "Visits", "Page views", "Demo clicks"], d.daily.slice().reverse().map(function (x) { return [x.day, nf.format(x.uv), nf.format(x.visits), nf.format(x.pv), nf.format(x.demo)]; })));
  }
  document.querySelector('[data-table="daily"]').addEventListener("click", function (e) {
    var on = $("table-daily").hidden;
    $("table-daily").hidden = !on; $("chart-daily").hidden = on;
    e.target.textContent = on ? "Show as chart" : "Show as table";
  });

  // ---------- every visit, a page at a time ----------
  var cursors = [null], pageIx = 0;
  var SECTION_SHORT = { hero: "Top", problem: "Problem", platform: "Platform", product: "Product", results: "Results", solutions: "Solutions", trust: "Trust", company: "Company", contact: "Contact" };
  function placeName(p) { p = p || ""; var i = p.lastIndexOf(", "); return i > 0 ? p.slice(0, i) + ", " + countryName(p.slice(i + 2)) : countryName(p); }
  function visitsTable(list) {
    var w = $("visits"); w.textContent = "";
    if (!list.length) { w.appendChild(el("p", "m-empty", "No visits in this range yet.")); return; }
    var tf = new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
    var tb = table(["When (PT)", "From", "Came via", "Device", "Engaged", "Scrolled", "Sections seen", "Clicks", "Book a demo"], list.map(function (v) {
      var secs = Array.isArray(v.sections) ? v.sections.map(function (x) { return SECTION_SHORT[x] || x; }).join(", ") : String(v.sections || "");
      return [tf.format(new Date(v.t)), placeName(v.place), v.src || "Direct", v.dev || "", v.eng ? dur(v.eng) : "under 1 s", v.scroll ? v.scroll + "%" : "top only", secs || "–", String(v.clicks || 0), v.demo ? "Yes" : ""];
    }));
    Array.prototype.forEach.call(tb.querySelectorAll("tbody td:nth-child(7)"), function (td) { td.className = "m-wrap-cell"; });
    w.appendChild(tb);
  }
  function visitsPage() {
    var size = 50, from = pageIx * size + 1;
    $("pager").hidden = true;
    api("/api/visits?days=" + days + (cursors[pageIx] ? "&before=" + cursors[pageIx] : "")).then(function (r) {
      if (r._status === 401) return load();
      if (r.error) { $("visits").textContent = "Couldn't load the visits. Try Refresh."; return; }
      visitsTable(r.visits);
      cursors[pageIx + 1] = r.next;
      var total = data ? data.visitsInRange : 0;
      $("page-note").textContent = r.visits.length ? "Visits " + nf.format(from) + " to " + nf.format(from + r.visits.length - 1) + " of " + nf.format(total) : "";
      $("newer").disabled = pageIx === 0;
      $("older").disabled = !r.next;
      $("pager").hidden = !(pageIx > 0 || r.next);
    }).catch(function () { $("visits").textContent = "Couldn't load the visits. Try Refresh."; });
  }
  $("newer").addEventListener("click", function () { if (pageIx > 0) { pageIx--; visitsPage(); $("visits-card").scrollIntoView({ block: "start" }); } });
  $("older").addEventListener("click", function () { if (cursors[pageIx + 1]) { pageIx++; visitsPage(); $("visits-card").scrollIntoView({ block: "start" }); } });
  function startVisits(d) {
    $("visits-note").textContent = nf.format(d.visitsInRange || 0) + " visits in this range, newest first. Each visit is kept for about 13 months.";
    $("csv").href = "/api/visits?days=" + days + "&format=csv";
    if (d.sample) { visitsTable(d.sampleVisits || []); $("pager").hidden = true; $("csv").removeAttribute("href"); return; }
    cursors = [null]; pageIx = 0; visitsPage();
  }

  function storeUse(d) {
    var s = d.store; if (!s) return;
    var used = s.commands / s.commandLimit;
    $("store-use").textContent = "Free store use this month: " + nf.format(s.commands) + " of " + nf.format(s.commandLimit) + " commands (" + Math.round(used * 100) + "%) · about " + s.estMB + " MB of " + s.storageLimitMB + " MB stored · " + nf.format(s.visitsKept) + " visits kept.";
    var n = $("notice");
    if (used >= s.pauseAt) { n.textContent = "Counting is paused until the 1st of next month: the free store's monthly allowance is almost used up. The site itself keeps working."; n.className = "m-card m-notice m-warn"; show("notice", true); }
    else if (used >= 0.8 || s.estMB >= s.storageLimitMB * 0.8) { n.textContent = "The free store is over 80% used (" + Math.round(used * 100) + "% of this month's commands, about " + s.estMB + " MB stored). Counting pauses at 95% until the next month starts."; n.className = "m-card m-notice m-warn"; show("notice", true); }
  }

  var rt;
  window.addEventListener("resize", function () { clearTimeout(rt); rt = setTimeout(function () { if (data && !$("dash").hidden) render(data); }, 200); });
  start();
})();
