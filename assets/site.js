/* ROIBOT.us page behaviour: product tabs, run-page timeline, floor animation, reveal on scroll. */
(function () {
  "use strict";

  var reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------- Product view tabs (WAI-ARIA tabs pattern) ---------- */
  var tabs = Array.prototype.slice.call(document.querySelectorAll('.tabs [role="tab"]'));

  function selectTab(tab, focus) {
    tabs.forEach(function (t) {
      var on = t === tab;
      t.setAttribute("aria-selected", on ? "true" : "false");
      t.tabIndex = on ? 0 : -1;
      var panel = document.getElementById(t.getAttribute("aria-controls"));
      if (panel) panel.hidden = !on;
    });
    if (focus) tab.focus();
  }

  tabs.forEach(function (tab, i) {
    tab.addEventListener("click", function () { selectTab(tab, false); });
    tab.addEventListener("keydown", function (e) {
      var next = null;
      if (e.key === "ArrowDown" || e.key === "ArrowRight") next = tabs[(i + 1) % tabs.length];
      else if (e.key === "ArrowUp" || e.key === "ArrowLeft") next = tabs[(i - 1 + tabs.length) % tabs.length];
      else if (e.key === "Home") next = tabs[0];
      else if (e.key === "End") next = tabs[tabs.length - 1];
      if (next) { e.preventDefault(); selectTab(next, true); }
    });
  });

  /* ---------- Robot timeline rows (Metrics view) ---------- */
  var timeline = document.getElementById("timeline");
  if (timeline) {
    // Illustrative states across the shift so far, per robot: [state, share%]
    var rows = [
      [["move", 18], ["work", 7], ["move", 20], ["wait", 4], ["work", 8], ["move", 22], ["chg", 12], ["move", 9]],
      [["move", 22], ["work", 9], ["wait", 6], ["move", 25], ["work", 7], ["move", 19], ["idle", 4], ["move", 8]],
      [["work", 8], ["move", 24], ["chg", 14], ["move", 21], ["work", 9], ["wait", 5], ["move", 19]],
      [["move", 15], ["wait", 9], ["work", 8], ["move", 26], ["work", 7], ["move", 23], ["work", 6], ["move", 6]],
      [["move", 20], ["work", 7], ["move", 24], ["idle", 6], ["move", 18], ["chg", 13], ["move", 12]],
      [["chg", 10], ["move", 23], ["work", 9], ["move", 21], ["wait", 7], ["work", 8], ["move", 22]]
    ];
    var frag = document.createDocumentFragment();
    rows.forEach(function (segs, r) {
      var row = document.createElement("div");
      row.className = "tl-row";
      var name = document.createElement("span");
      name.textContent = "AMR-" + (r + 1);
      var bar = document.createElement("div");
      bar.className = "tl-bar";
      segs.forEach(function (s) {
        var seg = document.createElement("span");
        seg.className = "b-" + s[0];
        seg.style.width = s[1] + "%";
        bar.appendChild(seg);
      });
      row.appendChild(name);
      row.appendChild(bar);
      frag.appendChild(row);
    });
    timeline.appendChild(frag);
  }

  /* ---------- Hero floor view: robots on a one-way loop, staff at pick and drop ---------- */
  var botsGroup = document.getElementById("floor-bots");
  var floorPanel = document.getElementById("hero-floor");
  if (botsGroup && floorPanel) {
    // One-way loop: Pick (150,210) east to Drop (650,210), down, west past the charger, up.
    var SEG = [[150, 210, 650, 210], [650, 210, 650, 392], [650, 392, 150, 392], [150, 392, 150, 210]];
    var P = 0;
    SEG.forEach(function (g) { g.len = Math.abs(g[2] - g[0]) + Math.abs(g[3] - g[1]); P += g.len; });
    var STOPS = [0, 500];          // pick, drop (distance along the loop)
    var CHG_D = 932;                // bottom lane, right above the charger (x = 400)
    var SLOT = [400, 417];          // charger slot
    var SPEED = 95, GAP = 32, DWELL = 1.8, CHARGE = 9;

    function mod(d) { return ((d % P) + P) % P; }
    function pointAt(d) {
      d = mod(d);
      for (var i = 0; i < SEG.length; i++) {
        var g = SEG[i];
        if (d <= g.len) { var t = d / g.len; return [g[0] + (g[2] - g[0]) * t, g[1] + (g[3] - g[1]) * t]; }
        d -= g.len;
      }
      return [SEG[0][0], SEG[0][1]];
    }

    var bots = Array.prototype.slice.call(botsGroup.querySelectorAll("circle")).map(function (c) {
      var b = { el: c, state: "move", dwell: 0, hold: 0, tween: null };
      if (c.hasAttribute("data-chg")) { b.charging = true; b.state = "chg"; b.charge = 0; }
      else {
        b.d = +c.getAttribute("data-d");
        var m = mod(b.d);
        b.next = m < 1 ? 0 : (m <= STOPS[1] ? 1 : 0);
      }
      return b;
    });
    function loopBots() { return bots.filter(function (b) { return !b.charging; }); }
    function gapAhead(b) {
      var best = Infinity;
      loopBots().forEach(function (o) {
        if (o === b) return;
        var g = mod(o.d - b.d);
        if (g > 0.01 && g < best) best = g;
      });
      return best;
    }

    var people = Array.prototype.slice.call(document.querySelectorAll("#floor-people .person")).map(function (el) {
      var pick = el.getAttribute("data-station") === "pick";
      return { el: el, stop: pick ? 0 : 1, home: pick ? 88 : 712, reach: pick ? 124 : 676, y: 210, k: 0, phase: Math.random() * 6 };
    });

    var swapPending = false;
    function setState(b, st) {
      if (b.state !== st) { b.state = st; b.el.setAttribute("class", "b-" + st); }
    }

    function step(dt, now) {
      // Charging bot: when charged, the next robot to pass the charger takes its place.
      bots.forEach(function (b) {
        if (b.charging && !b.tween) { b.charge += dt; if (b.charge > CHARGE) swapPending = true; }
      });

      var order = loopBots().sort(function (a, c) { return mod(c.d) - mod(a.d); });
      order.forEach(function (b) {
        if (b.tween) return;
        if (b.hold > 0) { b.hold -= dt; setState(b, "move"); return; }
        if (b.dwell > 0) {
          b.dwell -= dt;
          if (b.dwell <= 0) { b.next = 1 - b.next; b.dwell = 0; }
          return;
        }
        var toStop = mod(STOPS[b.next] - b.d);
        if (toStop < 0.5) { b.d += toStop; b.dwell = DWELL; setState(b, "work"); return; }
        var toChg = mod(CHG_D - b.d);
        var adv = Math.min(SPEED * dt, toStop, Math.max(0, gapAhead(b) - GAP));
        if (swapPending && toChg <= adv + 0.01) {
          // This robot goes to charge; the charged one rejoins the loop here.
          b.d += toChg;
          var charged = bots.filter(function (o) { return o.charging; })[0];
          swapPending = false;
          b.charging = true; b.charge = 0; setState(b, "move");
          b.tween = { from: pointAt(b.d), to: SLOT, t: 0, done: function (x) { setState(x, "chg"); } };
          if (charged) {
            charged.charging = false; charged.d = b.d; charged.next = 0; charged.hold = 0.7;
            setState(charged, "move");
            charged.tween = { from: SLOT, to: pointAt(b.d), t: 0, done: null };
          }
          return;
        }
        b.d += adv;
        setState(b, adv < SPEED * dt * 0.25 ? "wait" : "move");
      });

      bots.forEach(function (b) {
        var p;
        if (b.tween) {
          b.tween.t = Math.min(1, b.tween.t + dt / 0.6);
          var t = b.tween.t, e = t * t * (3 - 2 * t);
          p = [b.tween.from[0] + (b.tween.to[0] - b.tween.from[0]) * e, b.tween.from[1] + (b.tween.to[1] - b.tween.from[1]) * e];
          if (t >= 1) { var done = b.tween.done; b.tween = null; if (done) done(b); }
        } else if (b.charging) {
          p = SLOT;
        } else {
          p = pointAt(b.d);
        }
        b.el.setAttribute("cx", p[0].toFixed(1));
        b.el.setAttribute("cy", p[1].toFixed(1));
      });

      // Staff step out to the robot while it is at their station, then back.
      people.forEach(function (h) {
        var busy = loopBots().some(function (b) { return b.dwell > 0 && mod(b.d - STOPS[h.stop]) < 0.5; });
        h.k += (busy ? 1 : -1) * dt / 0.45;
        h.k = Math.max(0, Math.min(1, h.k));
        var walking = h.k > 0 && h.k < 1;
        var x = h.home + (h.reach - h.home) * h.k;
        var sway = walking ? Math.sin(now / 90 + h.phase) * 2.2 : Math.sin(now / 700 + h.phase) * 0.6;
        h.el.setAttribute("transform", "translate(" + x.toFixed(1) + " " + (h.y + sway).toFixed(1) + ")");
      });
    }

    var floorVisible = true, last = 0, playing = true;
    var playBtn = document.getElementById("floor-play");
    if (playBtn) {
      playBtn.hidden = false;
      playBtn.addEventListener("click", function () {
        playing = !playing;
        playBtn.textContent = playing ? "Pause" : "Play";
        playBtn.setAttribute("aria-pressed", playing ? "false" : "true");
      });
    }
    function tick(t) {
      if (playing && !floorPanel.hidden && floorVisible) {
        var dt = last ? Math.min(0.05, (t - last) / 1000) : 0;
        step(dt, t);
      }
      last = t;
      requestAnimationFrame(tick);
    }
    if ("IntersectionObserver" in window) {
      new IntersectionObserver(function (entries) {
        floorVisible = entries[0].isIntersecting;
      }).observe(floorPanel);
    }
    requestAnimationFrame(tick);
  }

  /* ---------- Reveal sections as they scroll in ---------- */
  if (!reduceMotion && "IntersectionObserver" in window) {
    var targets = document.querySelectorAll(".section-head, .pain, .pillar, .screens .app, .case-card, .sol, .trust-list li, .today li");
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); }
      });
    }, { rootMargin: "0px 0px -8% 0px" });
    Array.prototype.forEach.call(targets, function (el) {
      el.classList.add("reveal");
      io.observe(el);
    });
  }
})();

/* Phone menu: open and close the section list from the menu button. */
(function () {
  "use strict";
  var header = document.querySelector(".site-header");
  var btn = header && header.querySelector(".menu-btn");
  if (!btn) return;
  function setOpen(open) {
    header.classList.toggle("menu-open", open);
    btn.setAttribute("aria-expanded", open ? "true" : "false");
    btn.setAttribute("aria-label", open ? "Close menu" : "Open menu");
  }
  btn.addEventListener("click", function () { setOpen(!header.classList.contains("menu-open")); });
  header.querySelectorAll(".nav a").forEach(function (a) { a.addEventListener("click", function () { setOpen(false); }); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && header.classList.contains("menu-open")) { setOpen(false); btn.focus(); } });
  document.addEventListener("click", function (e) { if (header.classList.contains("menu-open") && !header.contains(e.target)) setOpen(false); });
  window.addEventListener("resize", function () { if (window.innerWidth > 820) setOpen(false); });
})();

/* Phones: when a swipe stops near the start of a section, settle that section
   right under the menu bar. Long sections still scroll freely in the middle. */
(function () {
  "use strict";
  var mq = window.matchMedia("(max-width: 820px)");
  var calm = window.matchMedia("(prefers-reduced-motion: reduce)");
  var header = document.querySelector(".site-header");
  var sections = Array.prototype.slice.call(document.querySelectorAll("main > section, .site-footer"));
  if (!sections.length) return;
  var touching = false, busyUntil = 0, timer = null;

  function settle() {
    if (!mq.matches || calm.matches || touching || Date.now() < busyUntil) return;
    var top = header ? header.offsetHeight : 0;
    var room = window.innerHeight - top;
    var best = null, bestGap = room * 0.3;
    sections.forEach(function (s) {
      var gap = s.getBoundingClientRect().top - top;
      if (Math.abs(gap) > 2 && Math.abs(gap) < bestGap) { best = s; bestGap = Math.abs(gap); }
    });
    if (!best) return;
    var target = window.scrollY + best.getBoundingClientRect().top - top;
    var max = document.documentElement.scrollHeight - window.innerHeight;
    if (target > max) return;
    busyUntil = Date.now() + 700;
    window.scrollTo({ top: target, behavior: "smooth" });
  }
  function soon() { clearTimeout(timer); timer = setTimeout(settle, 160); }

  window.addEventListener("touchstart", function () { touching = true; }, { passive: true });
  window.addEventListener("touchend", function () { touching = false; soon(); }, { passive: true });
  window.addEventListener("touchcancel", function () { touching = false; }, { passive: true });
  if ("onscrollend" in window) window.addEventListener("scrollend", soon);
  else window.addEventListener("scroll", soon, { passive: true });
  document.addEventListener("click", function (e) {
    if (e.target.closest && e.target.closest('a[href^="#"]')) busyUntil = Date.now() + 1500;
  });
})();
