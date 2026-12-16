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

  /* ---------- Floor view: robots drive the loop ---------- */
  var botsGroup = document.getElementById("floor-bots");
  var floorPanel = document.getElementById("panel-floor");
  if (botsGroup && floorPanel && !reduceMotion) {
    // Loop around the racks: rectangle from (150,50) to (650,350)
    var L = { x0: 150, y0: 50, x1: 650, y1: 350 };
    var W = L.x1 - L.x0, H = L.y1 - L.y0, P = 2 * (W + H);
    function pointAt(d) {
      d = ((d % P) + P) % P;
      if (d < W) return [L.x0 + d, L.y0];
      d -= W; if (d < H) return [L.x1, L.y0 + d];
      d -= H; if (d < W) return [L.x1 - d, L.y1];
      d -= W; return [L.x0, L.y1 - d];
    }
    function distOf(x, y) {
      if (Math.abs(y - L.y0) < 1) return x - L.x0;
      if (Math.abs(x - L.x1) < 1) return W + (y - L.y0);
      if (Math.abs(y - L.y1) < 1) return W + H + (L.x1 - x);
      return 2 * W + H + (L.y1 - y);
    }
    var movers = Array.prototype.slice.call(botsGroup.querySelectorAll("circle.b-move")).map(function (c) {
      return { el: c, d: distOf(+c.getAttribute("cx"), +c.getAttribute("cy")) };
    });
    var last = 0;
    function tick(t) {
      if (!floorPanel.hidden && floorVisible) {
        var dt = last ? Math.min(0.05, (t - last) / 1000) : 0;
        movers.forEach(function (m, i) {
          m.d += dt * (70 + i * 6);
          var p = pointAt(m.d);
          m.el.setAttribute("cx", p[0].toFixed(1));
          m.el.setAttribute("cy", p[1].toFixed(1));
        });
      }
      last = t;
      requestAnimationFrame(tick);
    }
    var floorVisible = true;
    if ("IntersectionObserver" in window) {
      new IntersectionObserver(function (entries) {
        floorVisible = entries[0].isIntersecting;
      }).observe(floorPanel);
    }
    requestAnimationFrame(tick);
  }

  /* ---------- Reveal sections as they scroll in ---------- */
  if (!reduceMotion && "IntersectionObserver" in window) {
    var targets = document.querySelectorAll(".section-head, .pain, .pillar, .app, .case-card, .sol, .trust-list li, .today li");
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

  /* ---------- Hero counter API used by the 3D scene ---------- */
  var hud = document.getElementById("hud-totes");
  var totes = 0;
  window.ROIBOT = window.ROIBOT || {};
  window.ROIBOT.delivered = function () {
    totes += 1;
    if (hud) hud.textContent = totes.toLocaleString("en-US");
  };
})();
