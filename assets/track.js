/* ROIBOT.us visit counter. No cookies and nothing stored on the visitor's device.
   Sends page views, engaged time, scroll depth, sections seen and button clicks to /api/collect.
   Skipped when the browser asks not to be tracked (Global Privacy Control or Do Not Track),
   and on browsers that the metrics page marked as the owner's. */
(function () {
  "use strict";
  var n = navigator;
  try {
    if (n.globalPrivacyControl || n.doNotTrack === "1" || window.doNotTrack === "1" || n.webdriver) return;
    if (localStorage.getItem("roibot-metrics-ignore") === "1") return;
  } catch (err) { /* storage blocked: keep counting */ }
  var host = location.hostname;
  // Count only the real site, and preview builds when the address has ?track=test.
  var real = host === "roibot.us" || host === "www.roibot.us";
  if (!real && !/[?&]track=test\b/.test(location.search)) return;

  var URL_ = "/api/collect";
  var KEY = "roibot-visit";
  var visit, start;
  // A visit ends after 30 minutes without activity. sessionStorage is cleared when the tab closes.
  try {
    var saved = JSON.parse(sessionStorage.getItem(KEY) || "null");
    if (saved && Date.now() - saved.at < 30 * 60 * 1000) { visit = saved.id; start = saved.start; }
  } catch (err) {}
  if (!start) start = Date.now();
  if (!visit) {
    var a = new Uint8Array(9);
    (window.crypto || window.msCrypto).getRandomValues(a);
    visit = Array.prototype.map.call(a, function (b) { return ("0" + b.toString(36)).slice(-2); }).join("");
  }
  function touch() { try { sessionStorage.setItem(KEY, JSON.stringify({ id: visit, at: Date.now(), start: start })); } catch (err) {} }
  touch();

  function send(obj) {
    obj.v = visit;
    obj.vs = start;
    var body = JSON.stringify(obj);
    try {
      if (n.sendBeacon && n.sendBeacon(URL_, new Blob([body], { type: "text/plain" }))) return;
    } catch (err) {}
    try { fetch(URL_, { method: "POST", body: body, keepalive: true, headers: { "Content-Type": "text/plain" } }); } catch (err) {}
  }

  // ---------- page view ----------
  var ref = "";
  try { if (document.referrer) { var r = new URL(document.referrer); if (r.hostname !== host) ref = r.hostname; } } catch (err) {}
  var q = new URLSearchParams(location.search);
  // A named link (?r=abc123) the owner sent to one contact. Taken off the address bar so a copied link isn't tagged.
  var link = /^[a-z0-9]{6}$/.test(q.get("r") || "") ? q.get("r") : "";
  if (link) {
    try { q.delete("r"); var rest = q.toString(); history.replaceState(history.state, "", location.pathname + (rest ? "?" + rest : "") + location.hash); } catch (err) {}
  }
  // Full page load time. Read when sent: some browsers give a snapshot of the timing entry taken before load ended.
  function loadTime() {
    try {
      var nav = performance.getEntriesByType && performance.getEntriesByType("navigation")[0];
      if (nav && nav.loadEventEnd > 0) return Math.round(nav.loadEventEnd);
      var t = performance.timing;
      if (t && t.loadEventEnd > 0 && t.navigationStart > 0) return t.loadEventEnd - t.navigationStart;
    } catch (err) {}
    return 0;
  }
  function pageview(tries) {
    var ld = loadTime();
    // loadEventEnd is filled in just after the load handlers finish: wait a moment if it isn't there yet.
    if (!ld && (tries || 0) < 3) { setTimeout(function () { pageview((tries || 0) + 1); }, 250); return; }
    var ev = {
      t: "pv", p: location.pathname, r: ref,
      u: { s: q.get("utm_source") || "", m: q.get("utm_medium") || "", c: q.get("utm_campaign") || "" },
      w: screen.width || window.innerWidth, l: n.language || "", ld: ld
    };
    if (link) ev.k = link;
    send(ev);
  }
  if (document.readyState === "complete") pageview(0);
  else window.addEventListener("load", function () { setTimeout(function () { pageview(0); }, 0); }, { once: true });

  // ---------- engaged time: the tab is visible and the visitor moved, scrolled, typed or touched in the last 30 s ----------
  var engaged = 0, sent = 0, lastTick = Date.now(), lastAct = Date.now();
  ["mousemove", "scroll", "keydown", "touchstart", "click"].forEach(function (ev) {
    window.addEventListener(ev, function () { lastAct = Date.now(); }, { passive: true });
  });
  setInterval(function () {
    var now = Date.now();
    if (document.visibilityState === "visible" && now - lastAct < 30000) engaged += now - lastTick;
    lastTick = now;
  }, 1000);

  // ---------- scroll depth ----------
  var marks = [25, 50, 75, 100], reached = {}, newMarks = [];
  function onScroll() {
    var doc = document.documentElement;
    var max = doc.scrollHeight - window.innerHeight;
    var pct = max > 0 ? (window.scrollY / max) * 100 : 100;
    marks.forEach(function (m) { if (pct >= m - 1 && !reached[m]) { reached[m] = 1; newMarks.push(m); } });
  }
  window.addEventListener("scroll", onScroll, { passive: true });

  // ---------- sections seen (at least a third on screen) ----------
  var seen = {}, newSecs = [];
  var map = { "hero-title": "hero", "problem-title": "problem", platform: "platform", product: "product", results: "results", solutions: "solutions", "trust-title": "trust", company: "company", contact: "contact" };
  if ("IntersectionObserver" in window) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        var id = en.target.getAttribute("data-track-sec");
        if (en.isIntersecting && !seen[id]) { seen[id] = 1; newSecs.push(id); io.unobserve(en.target); }
      });
    }, { threshold: 0.33 });
    Object.keys(map).forEach(function (id) {
      var el = document.getElementById(id);
      if (!el) return;
      if (el.tagName !== "SECTION") el = el.closest("section") || el;
      el.setAttribute("data-track-sec", map[id]);
      io.observe(el);
    });
  }

  function flush() {
    var delta = engaged - sent;
    if (delta < 500 && !newMarks.length && !newSecs.length) return;
    sent = engaged;
    send({ t: "eng", ms: delta, sc: newMarks.splice(0), sec: newSecs.splice(0) });
    touch();
  }
  setInterval(flush, 30000);
  document.addEventListener("visibilitychange", function () { if (document.visibilityState === "hidden") flush(); });
  window.addEventListener("pagehide", flush);

  // ---------- clicks ----------
  document.addEventListener("click", function (e) {
    var el = e.target.closest && e.target.closest("a, button");
    if (!el) return;
    var href = el.getAttribute("href") || "";
    var where = el.closest("header") ? "header" : el.closest("footer") ? "footer" : el.closest(".hero") ? "hero" : el.closest(".cta") ? "contact section" : "page";
    var k, name;
    if (/^mailto:/.test(href)) {
      if (/demo/i.test(href) || /demo/i.test(el.textContent)) { k = "demo"; name = "Book a demo (" + where + ")"; }
      else { k = "mail"; name = "Email link (" + where + ")"; }
    } else if (el.getAttribute("role") === "tab") { k = "tab"; name = (el.textContent || "").trim().slice(0, 30); }
    else if (href.charAt(0) === "#") { k = "nav"; name = (href === "#top" ? "Logo" : (el.textContent || "").trim().slice(0, 30)) + " (" + where + ")"; }
    else if (el.id === "floor-play") { k = "ui"; name = "Floor pause/play"; }
    else if (/^https?:/.test(href)) { k = "nav"; name = "Link out: " + (el.hostname || "").replace(/^www\./, ""); }
    else return;
    send({ t: "clk", k: k, n: name });
    touch();
  }, true);
})();
