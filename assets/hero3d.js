/* ROIBOT.us hero: a small 3D warehouse with robots driving a pick-to-drop loop.
   Illustration only. Built with three.js r128 (MIT, see assets/vendor/three.LICENSE.txt). */
(function () {
  "use strict";

  var stage = document.getElementById("twin");
  var canvas = document.getElementById("twin-canvas");
  if (!stage || !canvas) return;

  function noWebGL() { stage.classList.add("no-3d"); }
  if (!window.THREE) { noWebGL(); return; }
  var THREE = window.THREE;

  var reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  var renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, alpha: true, powerPreference: "low-power" });
  } catch (e) { noWebGL(); return; }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputEncoding = THREE.sRGBEncoding;

  var scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x0a1222, 34, 62);

  var camera = new THREE.PerspectiveCamera(36, 16 / 10, 0.1, 200);

  /* ---------- Lights ---------- */
  scene.add(new THREE.HemisphereLight(0xbcd3ff, 0x0b1220, 0.75));
  var sun = new THREE.DirectionalLight(0xffffff, 0.9);
  sun.position.set(-10, 22, 12);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  var sc = sun.shadow.camera;
  sc.left = -18; sc.right = 18; sc.top = 14; sc.bottom = -14; sc.near = 1; sc.far = 60;
  sun.shadow.bias = -0.0008;
  scene.add(sun);
  var rim = new THREE.PointLight(0x8fb0ff, 0.6, 40);
  rim.position.set(14, 6, -10);
  scene.add(rim);

  /* ---------- Floor ---------- */
  var floor = new THREE.Mesh(
    new THREE.PlaneGeometry(44, 30),
    new THREE.MeshStandardMaterial({ color: 0x0e1830, roughness: 0.95, metalness: 0.05 })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);
  var grid = new THREE.GridHelper(44, 44, 0x1f2e4d, 0x18243d);
  grid.position.y = 0.005;
  scene.add(grid);

  /* ---------- Robot loop and lane marking ---------- */
  var X = 12, Z = 7;                  // loop half-size
  var W = 2 * X, H = 2 * Z, P = 2 * (W + H);
  var DROP_D = W + Z;                 // middle of the right edge
  var PICK_D = W + H + W + Z;         // middle of the left edge

  function pointAt(d) {
    d = ((d % P) + P) % P;
    if (d < W) return { x: -X + d, z: -Z, a: 0 };
    d -= W; if (d < H) return { x: X, z: -Z + d, a: -Math.PI / 2 };
    d -= H; if (d < W) return { x: X - d, z: Z, a: Math.PI };
    d -= W; return { x: -X, z: Z - d, a: Math.PI / 2 };
  }

  var laneGeo = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(-X, 0.02, -Z), new THREE.Vector3(X, 0.02, -Z),
    new THREE.Vector3(X, 0.02, Z), new THREE.Vector3(-X, 0.02, Z), new THREE.Vector3(-X, 0.02, -Z)
  ]);
  var lane = new THREE.Line(laneGeo, new THREE.LineDashedMaterial({ color: 0xf5b83d, dashSize: 0.6, gapSize: 0.5, transparent: true, opacity: 0.55 }));
  lane.computeLineDistances();
  scene.add(lane);

  /* ---------- Racks with totes (instanced) ---------- */
  var rackRows = [-4.5, -1.5, 1.5, 4.5];
  var RX0 = -8, RX1 = 8, DEPTH = 1.2, LEVELS = [0.55, 1.25, 1.95], BAY = 1.6;
  var bays = Math.round((RX1 - RX0) / BAY);

  var steel = new THREE.MeshStandardMaterial({ color: 0x3a5488, roughness: 0.6, metalness: 0.5 });
  var beamMat = new THREE.MeshStandardMaterial({ color: 0xf08a24, roughness: 0.55, metalness: 0.3 });

  var upGeo = new THREE.BoxGeometry(0.08, 2.4, 0.08);
  var upCount = rackRows.length * (bays + 1) * 2;
  var uprights = new THREE.InstancedMesh(upGeo, steel, upCount);
  var beamGeo = new THREE.BoxGeometry(RX1 - RX0, 0.07, 0.06);
  var beams = new THREE.InstancedMesh(beamGeo, beamMat, rackRows.length * LEVELS.length * 2);
  var shelfGeo = new THREE.BoxGeometry(RX1 - RX0, 0.03, DEPTH);
  var shelfMat = new THREE.MeshStandardMaterial({ color: 0x23365a, roughness: 0.8 });
  var shelves = new THREE.InstancedMesh(shelfGeo, shelfMat, rackRows.length * LEVELS.length);

  var toteGeo = new THREE.BoxGeometry(0.62, 0.38, 0.9);
  var toteMat = new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0.05 });
  var toteSlots = rackRows.length * LEVELS.length * bays * 2;
  var totes = new THREE.InstancedMesh(toteGeo, toteMat, toteSlots);
  var tonePalette = [0x2563eb, 0x2f7df6, 0x4f6b99, 0x8aa2c8, 0xf5b83d, 0x2563eb, 0x4f6b99];

  var m = new THREE.Matrix4(), col = new THREE.Color();
  var ui = 0, bi = 0, si = 0, ti = 0, seed = 7;
  function rand() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }

  rackRows.forEach(function (rz) {
    for (var b = 0; b <= bays; b++) {
      var x = RX0 + b * BAY;
      [-DEPTH / 2, DEPTH / 2].forEach(function (dz) {
        m.makeTranslation(x, 1.2, rz + dz); uprights.setMatrixAt(ui++, m);
      });
    }
    LEVELS.forEach(function (ly) {
      [-DEPTH / 2, DEPTH / 2].forEach(function (dz) {
        m.makeTranslation(0, ly, rz + dz); beams.setMatrixAt(bi++, m);
      });
      m.makeTranslation(0, ly + 0.02, rz); shelves.setMatrixAt(si++, m);
      for (var b2 = 0; b2 < bays; b2++) {
        for (var k = 0; k < 2; k++) {
          var filled = rand() < 0.72;
          var tx = RX0 + b2 * BAY + 0.42 + k * 0.76;
          m.makeTranslation(tx, ly + 0.23, rz);
          if (!filled) m.scale(new THREE.Vector3(0.0001, 0.0001, 0.0001));
          totes.setMatrixAt(ti, m);
          col.setHex(tonePalette[Math.floor(rand() * tonePalette.length)]);
          totes.setColorAt(ti, col);
          ti++;
        }
      }
    });
  });
  [uprights, beams, shelves, totes].forEach(function (im) {
    im.castShadow = true; im.receiveShadow = true;
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    scene.add(im);
  });

  /* ---------- Stations ---------- */
  function pad(x, z, w, d, color) {
    var p = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial({ color: color, transparent: true, opacity: 0.18 }));
    p.rotation.x = -Math.PI / 2; p.position.set(x, 0.015, z); scene.add(p);
    var edges = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(w, 0.001, d)), new THREE.LineBasicMaterial({ color: color, transparent: true, opacity: 0.8 }));
    edges.position.set(x, 0.02, z); scene.add(edges);
  }
  function station(x, z, color) {
    var g = new THREE.Group();
    var table = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.9, 3.2), new THREE.MeshStandardMaterial({ color: 0x2a3d63, roughness: 0.6, metalness: 0.4 }));
    table.position.y = 0.45; table.castShadow = true; table.receiveShadow = true; g.add(table);
    var top = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.06, 3.3), new THREE.MeshStandardMaterial({ color: color, emissive: color, emissiveIntensity: 0.25, roughness: 0.5 }));
    top.position.y = 0.93; g.add(top);
    for (var i = 0; i < 3; i++) {
      var t = new THREE.Mesh(toteGeo, new THREE.MeshStandardMaterial({ color: i === 1 ? 0x2563eb : 0x4f6b99, roughness: 0.6 }));
      t.position.set(0, 1.15, -1 + i); t.rotation.y = Math.PI / 2; t.castShadow = true; g.add(t);
    }
    g.position.set(x, 0, z);
    scene.add(g);
  }
  station(-X - 1.9, 0, 0x2f7df6);  pad(-X, 0, 2.2, 3.4, 0x2f7df6);   // pick
  station(X + 1.9, 0, 0x2563eb);   pad(X, 0, 2.2, 3.4, 0x2563eb);    // drop

  // Charger
  var CHG = { x: 0, z: Z + 2.3 };
  var charger = new THREE.Group();
  var post = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.3, 0.35), new THREE.MeshStandardMaterial({ color: 0x2a3d63, roughness: 0.5, metalness: 0.5 }));
  post.position.set(0, 0.65, 0.95); post.castShadow = true; charger.add(post);
  var glow = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.12, 0.05), new THREE.MeshBasicMaterial({ color: 0x4ade80 }));
  glow.position.set(0, 1.0, 0.77); charger.add(glow);
  charger.position.set(CHG.x, 0, CHG.z);
  scene.add(charger);
  pad(CHG.x, CHG.z, 2.0, 2.0, 0x4ade80);

  /* ---------- Robots ---------- */
  var COLORS = { move: 0x8fb0ff, work: 0xa78bfa, wait: 0xf5b83d, chg: 0x4ade80 };
  var bodyMat = new THREE.MeshStandardMaterial({ color: 0xdfe6f2, roughness: 0.45, metalness: 0.25 });
  var deckMat = new THREE.MeshStandardMaterial({ color: 0x2b3a55, roughness: 0.6, metalness: 0.3 });
  var lidarMat = new THREE.MeshStandardMaterial({ color: 0x0b1220, roughness: 0.3, metalness: 0.6 });
  var bodyGeo = new THREE.BoxGeometry(1.3, 0.34, 0.95);
  var deckGeo = new THREE.BoxGeometry(1.12, 0.05, 0.8);
  var ledGeo = new THREE.BoxGeometry(1.32, 0.05, 0.97);
  var lidarGeo = new THREE.CylinderGeometry(0.1, 0.1, 0.12, 16);
  var carryGeo = new THREE.BoxGeometry(0.62, 0.38, 0.9);

  function makeRobot() {
    var g = new THREE.Group();
    var body = new THREE.Mesh(bodyGeo, bodyMat); body.position.y = 0.24; body.castShadow = true; g.add(body);
    var deck = new THREE.Mesh(deckGeo, deckMat); deck.position.y = 0.43; g.add(deck);
    var ledMat = new THREE.MeshBasicMaterial({ color: COLORS.move });
    var led = new THREE.Mesh(ledGeo, ledMat); led.position.y = 0.2; g.add(led);
    var lidar = new THREE.Mesh(lidarGeo, lidarMat); lidar.position.set(0.5, 0.5, 0); g.add(lidar);
    var tote = new THREE.Mesh(carryGeo, new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.55 }));
    tote.position.y = 0.65; tote.rotation.y = Math.PI / 2; tote.castShadow = true; g.add(tote);
    scene.add(g);
    return { g: g, led: ledMat, tote: tote };
  }

  var bots = [];
  var LOOP_BOTS = 5;
  for (var i = 0; i < LOOP_BOTS; i++) {
    var r = makeRobot();
    r.d = (i / LOOP_BOTS) * P + 3;
    r.speed = 3.1 + (i % 3) * 0.25;
    r.stop = 0;
    r.state = "move";
    r.carry = r.d > PICK_D || r.d < DROP_D;
    r.angle = pointAt(r.d).a;
    bots.push(r);
  }
  // One robot on the charger
  var parked = makeRobot();
  parked.g.position.set(CHG.x, 0, CHG.z);
  parked.g.rotation.y = -Math.PI / 2;
  parked.led.color.setHex(COLORS.chg);
  parked.tote.visible = false;

  function crossed(prev, next, target) {
    var a = ((prev % P) + P) % P, b = a + (next - prev), t = target;
    if (t < a) t += P;
    return t >= a && t <= b;
  }

  var GAP = 2.1;
  function step(dt) {
    bots.forEach(function (b) {
      if (b.stop > 0) {
        b.stop -= dt;
        b.state = "work";
        if (b.stop <= 0) b.state = "move";
        return;
      }
      // Distance to the robot ahead on the loop
      var gap = Infinity;
      bots.forEach(function (o) {
        if (o === b) return;
        var g = ((o.d - b.d) % P + P) % P;
        if (g > 0 && g < gap) gap = g;
      });
      if (gap < GAP) { b.state = "wait"; return; }
      b.state = "move";
      var move = Math.min(b.speed * dt, Math.max(0, gap - GAP));
      var prev = b.d;
      b.d += move;
      if (crossed(prev, b.d, DROP_D) && b.carry) {
        b.d = prev + ((DROP_D - prev) % P + P) % P;
        b.carry = false; b.stop = 1.4;
        if (window.ROIBOT && window.ROIBOT.delivered) window.ROIBOT.delivered();
      } else if (crossed(prev, b.d, PICK_D) && !b.carry) {
        b.d = prev + ((PICK_D - prev) % P + P) % P;
        b.carry = true; b.stop = 1.6;
      }
      if (b.d > P * 1000) b.d -= P * 1000;
    });
  }

  function place(dt) {
    bots.forEach(function (b) {
      var p = pointAt(b.d);
      b.g.position.set(p.x, 0, p.z);
      var diff = p.a - b.angle;
      while (diff > Math.PI) diff -= 2 * Math.PI;
      while (diff < -Math.PI) diff += 2 * Math.PI;
      b.angle += diff * Math.min(1, dt * 8);
      b.g.rotation.y = b.angle;
      b.tote.visible = b.carry;
      b.led.color.setHex(COLORS[b.state]);
    });
  }

  /* ---------- Camera, sizing, loop ---------- */
  function resize() {
    var w = stage.clientWidth, h = stage.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.fov = camera.aspect < 1.2 ? 46 : 36;
    camera.updateProjectionMatrix();
  }

  var R = 31, BASE = 0.55;
  function aim(t) {
    var a = BASE + Math.sin(t * 0.06) * 0.32;
    camera.position.set(Math.sin(a) * R, 19, Math.cos(a) * R);
    camera.lookAt(Math.sin(a) * 3.2, 0, Math.cos(a) * 3.2);
  }

  var running = false, visible = true, last = 0, clock = 0;
  function frame(now) {
    if (!running) return;
    var dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
    last = now;
    clock += dt;
    step(dt);
    place(dt);
    aim(clock);
    glow.material.color.setHSL(0.38, 0.7, 0.45 + Math.sin(clock * 3) * 0.12);
    renderer.render(scene, camera);
    requestAnimationFrame(frame);
  }
  function start() {
    if (running || reduceMotion || !visible || document.hidden) return;
    running = true; last = 0; requestAnimationFrame(frame);
  }
  function stop() { running = false; }

  resize();
  window.addEventListener("resize", function () {
    resize();
    if (!running) { place(0); aim(clock); renderer.render(scene, camera); }
  });

  // First frame, always drawn (also the still frame for reduced motion)
  place(1); aim(0); renderer.render(scene, camera);

  if (reduceMotion) {
    var hud = document.getElementById("hud-totes");
    if (hud) hud.textContent = "1,378";
    return;
  }

  if ("IntersectionObserver" in window) {
    new IntersectionObserver(function (entries) {
      visible = entries[0].isIntersecting;
      if (visible) start(); else stop();
    }).observe(stage);
  }
  document.addEventListener("visibilitychange", function () {
    if (document.hidden) stop(); else start();
  });
  start();
})();
