// The hero floor: six robots move totes from Pick to Drop and charge when their battery
// runs low, on the example layout from the amr_demo Pack (floor.yaml, scaled 10 px per metre).
(function () {
  "use strict";
  var svg = document.getElementById("floor-svg");
  var layer = document.getElementById("robots");
  if (!svg || !layer) return;

  var NS = "http://www.w3.org/2000/svg";
  var P = {
    staging: [90, 100], pickA: [145, 280], pickB: [175, 280],
    drop: [560, 280], chgIn: [560, 180], charger: [360, 120], chgOut: [160, 180]
  };
  var SPEED = 70;         // px per second on screen
  var TOTE_VALUE = 0.625; // USD per tote: the demo's example value (25 USD an hour / 40 totes an hour)
  var totesEl = document.getElementById("totes");
  var valueEl = document.getElementById("value");
  var delivered = 0;
  function deliver() {
    delivered += 1;
    if (totesEl) totesEl.textContent = delivered.toLocaleString("en-US");
    if (valueEl) valueEl.textContent = "$" + (delivered * TOTE_VALUE).toFixed(2);
  }
  var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function dist(a, b) { return Math.hypot(b[0] - a[0], b[1] - a[1]); }

  // A plan is a list of legs: move along points, or wait in place.
  function cycle(slot, charge) {
    var pick = slot ? P.pickB : P.pickA;
    var legs = [
      { wait: 2.2, state: "pick", tote: false },
      { path: [pick, [pick[0], 280], P.drop], tote: true },
      { wait: 1.4, state: "drop", tote: true }
    ];
    if (charge) {
      legs.push({ path: [P.drop, P.chgIn, P.charger], tote: false });
      legs.push({ wait: 5, state: "charging", tote: false });
      legs.push({ path: [P.charger, P.chgOut, pick], tote: false });
    } else {
      legs.push({ path: [P.drop, pick], tote: false });
    }
    return legs;
  }

  function makeRobot(i) {
    var g = document.createElementNS(NS, "g");
    g.setAttribute("class", "robot");
    var body = document.createElementNS(NS, "rect");
    body.setAttribute("class", "body");
    body.setAttribute("x", -11); body.setAttribute("y", -8);
    body.setAttribute("width", 22); body.setAttribute("height", 16); body.setAttribute("rx", 3);
    var tote = document.createElementNS(NS, "rect");
    tote.setAttribute("class", "tote");
    tote.setAttribute("x", -6); tote.setAttribute("y", -5);
    tote.setAttribute("width", 12); tote.setAttribute("height", 10);
    g.appendChild(body); g.appendChild(tote);
    layer.appendChild(g);
    return { g: g, tote: tote, slot: i % 2, n: 0, legs: [], leg: 0, t: 0, pos: P.staging.slice(), delay: i * 1.6 };
  }

  var robots = [];
  for (var i = 0; i < 6; i++) robots.push(makeRobot(i));

  function place(r) {
    r.g.setAttribute("transform", "translate(" + r.pos[0].toFixed(1) + " " + r.pos[1].toFixed(1) + ")");
  }

  function start(r) {
    var pick = r.slot ? P.pickB : P.pickA;
    r.legs = [{ path: [P.staging, P.chgOut, [pick[0], 230], pick], tote: false }];
    r.leg = 0; r.t = 0;
  }

  function nextLegs(r) {
    r.n += 1;
    // Every third trip, a robot goes to charge on its way back (the charging rule).
    r.legs = cycle(r.slot, r.n % 3 === 0);
    r.leg = 0; r.t = 0;
  }

  function pointAlong(path, d) {
    for (var k = 0; k < path.length - 1; k++) {
      var seg = dist(path[k], path[k + 1]);
      if (d <= seg) {
        var f = seg ? d / seg : 0;
        return [path[k][0] + (path[k + 1][0] - path[k][0]) * f, path[k][1] + (path[k + 1][1] - path[k][1]) * f];
      }
      d -= seg;
    }
    return path[path.length - 1].slice();
  }
  function length(path) { var s = 0; for (var k = 0; k < path.length - 1; k++) s += dist(path[k], path[k + 1]); return s; }

  function step(r, dt) {
    if (r.delay > 0) { r.delay -= dt; place(r); return; }
    if (!r.legs.length) start(r);
    var leg = r.legs[r.leg];
    r.t += dt;
    r.tote.style.display = leg.tote ? "" : "none";
    r.g.classList.toggle("charging", leg.state === "charging");
    if (leg.path) {
      var L = length(leg.path);
      r.pos = pointAlong(leg.path, Math.min(L, r.t * SPEED));
      if (r.t * SPEED >= L) advance(r);
    } else if (r.t >= leg.wait) {
      advance(r);
    }
    place(r);
  }
  function advance(r) {
    if (r.legs[r.leg] && r.legs[r.leg].state === "drop") deliver();
    r.leg += 1; r.t = 0;
    if (r.leg >= r.legs.length) nextLegs(r);
  }

  if (reduce) {
    // A still picture: robots spread along their route, nothing moves.
    var still = [P.pickA, P.pickB, [300, 280], [450, 280], P.drop, P.charger];
    // No live count without motion: show the demo's whole-shift figures instead.
    var firstLabel = document.querySelector(".chip-live .chip-label");
    if (firstLabel) firstLabel.textContent = "Totes a shift";
    var secondLabel = document.querySelectorAll(".chip-live .chip-label")[1];
    if (secondLabel) secondLabel.textContent = "Value a shift";
    delivered = 1933; deliver(); delivered = 0;
    robots.forEach(function (r, k) {
      r.pos = still[k].slice();
      r.tote.style.display = (k >= 2 && k <= 4) ? "" : "none";
      place(r);
    });
    return;
  }

  var last = null, running = true;
  function frame(ts) {
    if (!running) { last = null; return; }
    if (last === null) last = ts;
    var dt = Math.min(0.1, (ts - last) / 1000);
    last = ts;
    robots.forEach(function (r) { step(r, dt); });
    requestAnimationFrame(frame);
  }
  robots.forEach(place);

  // Pause when the floor is off screen, to save the visitor's battery.
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(function (entries) {
      var visible = entries[0].isIntersecting;
      if (visible && !running) { running = true; requestAnimationFrame(frame); }
      else if (!visible) { running = false; }
    }).observe(svg);
  }
  requestAnimationFrame(frame);
})();
