/* Offline renders for the ROIBOT.us site. Generic warehouse and AMR scenes, no brands. */
(function () {
  var Q = new URLSearchParams(location.search);
  var SHOT = Q.get("shot") || "aisle";
  var W = +(Q.get("w") || 1600), H = +(Q.get("h") || 1000);

  var canvas = document.getElementById("c");
  var renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(W, H);
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.92;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  var scene = new THREE.Scene();
  var camera = new THREE.PerspectiveCamera(40, W / H, 0.05, 300);

  var seed = 11;
  function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
  function pick(a) { return a[Math.floor(rnd() * a.length)]; }

  /* ---------- Materials ---------- */
  function lin(hex) { return new THREE.Color(hex).convertSRGBToLinear(); }
  function std(color, rough, metal, extra) {
    var o = { color: lin(color), roughness: rough == null ? 0.6 : rough, metalness: metal || 0 };
    if (extra) for (var k in extra) o[k] = extra[k];
    return new THREE.MeshStandardMaterial(o);
  }
  var M = {
    upright: std(0x2c4f96, 0.5, 0.35),
    beam: std(0xd8692c, 0.5, 0.3),
    deck: std(0x8b93a1, 0.5, 0.6),
    pallet: std(0xa57a4c, 0.85, 0),
    carton: std(0xffffff, 0.8, 0),
    tote: std(0xffffff, 0.5, 0),
    toteIn: std(0x0b1430, 0.9, 0),
    body: std(0xeef1f6, 0.32, 0.05),
    bumper: std(0x1b2230, 0.55, 0.2),
    dark: std(0x0e131c, 0.25, 0.5),
    deckTop: std(0x2b3342, 0.7, 0.3),
    yellow: std(0xf2c230, 0.55, 0),
    white: std(0xf1f3f6, 0.6, 0),
    wall: std(0xd7dbe2, 0.9, 0),
    ceiling: std(0x9aa2ae, 0.9, 0),
    steelGrey: std(0x5b6575, 0.45, 0.6),
    roller: std(0xb7bec9, 0.3, 0.8)
  };
  function glow(color, intensity) {
    return new THREE.MeshStandardMaterial({ color: lin(color), emissive: lin(color), emissiveIntensity: intensity || 2, roughness: 0.4 });
  }
  var LED = { blue: glow(0x2f6bff, 2.2), green: glow(0x22c55e, 2.2), amber: glow(0xf5a623, 2.2) };
  var panelMat = new THREE.MeshBasicMaterial({ color: 0xffffff });

  /* ---------- Instanced boxes ---------- */
  var batches = {};
  function box(mat, x, y, z, sx, sy, sz, color, ry) {
    var key = mat.uuid;
    (batches[key] = batches[key] || { mat: mat, items: [] }).items.push([x, y, z, sx, sy, sz, color, ry || 0]);
  }
  function flush() {
    var geo = new THREE.BoxGeometry(1, 1, 1);
    var m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), c = new THREE.Color();
    Object.keys(batches).forEach(function (k) {
      var b = batches[k];
      var mesh = new THREE.InstancedMesh(geo, b.mat, b.items.length);
      b.items.forEach(function (it, i) {
        e.set(0, it[7], 0); q.setFromEuler(e);
        m.compose(new THREE.Vector3(it[0], it[1], it[2]), q, new THREE.Vector3(it[3], it[4], it[5]));
        mesh.setMatrixAt(i, m);
        if (it[6] != null) { c.setHex(it[6]).convertSRGBToLinear(); mesh.setColorAt(i, c); }
      });
      mesh.castShadow = true; mesh.receiveShadow = true;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      scene.add(mesh);
    });
    batches = {};
  }

  /* ---------- Textures ---------- */
  function concrete(base, size, speck) {
    var cv = document.createElement("canvas"); cv.width = cv.height = 1024;
    var g = cv.getContext("2d");
    g.fillStyle = base; g.fillRect(0, 0, 1024, 1024);
    for (var i = 0; i < 40; i++) {
      var x = rnd() * 1024, y = rnd() * 1024, r = 80 + rnd() * 260;
      var gr = g.createRadialGradient(x, y, 0, x, y, r);
      var a = 0.03 + rnd() * 0.05, dark = rnd() < 0.5;
      gr.addColorStop(0, (dark ? "rgba(0,0,0," : "rgba(255,255,255,") + a + ")");
      gr.addColorStop(1, "rgba(0,0,0,0)");
      g.fillStyle = gr; g.fillRect(0, 0, 1024, 1024);
    }
    for (var j = 0; j < (speck == null ? 90000 : speck); j++) {
      g.fillStyle = rnd() < 0.5 ? "rgba(0,0,0,0.06)" : "rgba(255,255,255,0.05)";
      g.fillRect(rnd() * 1024, rnd() * 1024, 1 + rnd() * 2, 1 + rnd() * 2);
    }
    g.strokeStyle = "rgba(0,0,0,0.18)"; g.lineWidth = 2;
    g.beginPath(); g.moveTo(0, 1); g.lineTo(1024, 1); g.moveTo(1, 0); g.lineTo(1, 1024); g.stroke();
    var t = new THREE.CanvasTexture(cv);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = renderer.capabilities.getMaxAnisotropy();
    t.encoding = THREE.sRGBEncoding;
    t.userData = { size: size || 6 };
    return t;
  }
  function floorPlane(w, d, tex, color, rough) {
    var t = tex.clone(); t.needsUpdate = true;
    t.repeat.set(w / tex.userData.size, d / tex.userData.size);
    var mat = new THREE.MeshStandardMaterial({ map: t, color: color || 0xffffff, roughness: rough == null ? 0.7 : rough, metalness: 0.05 });
    var p = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
    p.rotation.x = -Math.PI / 2; p.receiveShadow = true; scene.add(p);
    return p;
  }
  function gradientBg(top, bottom) {
    var cv = document.createElement("canvas"); cv.width = 4; cv.height = 512;
    var g = cv.getContext("2d"), gr = g.createLinearGradient(0, 0, 0, 512);
    gr.addColorStop(0, top); gr.addColorStop(1, bottom);
    g.fillStyle = gr; g.fillRect(0, 0, 4, 512);
    var t = new THREE.CanvasTexture(cv); t.encoding = THREE.sRGBEncoding; return t;
  }

  /* ---------- Floor marking ---------- */
  function stripe(x0, z0, x1, z1, wdt, mat) {
    var dx = x1 - x0, dz = z1 - z0, len = Math.hypot(dx, dz);
    var p = new THREE.Mesh(new THREE.PlaneGeometry(len, wdt), mat || M.yellow);
    p.rotation.x = -Math.PI / 2; p.rotation.z = -Math.atan2(dz, dx);
    p.position.set((x0 + x1) / 2, 0.004, (z0 + z1) / 2); p.receiveShadow = true; scene.add(p);
  }
  function dashed(x0, z0, x1, z1, wdt, dash, gap, mat) {
    var dx = x1 - x0, dz = z1 - z0, len = Math.hypot(dx, dz), ux = dx / len, uz = dz / len;
    for (var s = 0; s < len; s += dash + gap) {
      var e = Math.min(len, s + dash);
      stripe(x0 + ux * s, z0 + uz * s, x0 + ux * e, z0 + uz * e, wdt, mat);
    }
  }

  /* ---------- Racks ---------- */
  var TOTE_COLORS = [0x2f55a8, 0x23396b, 0x3a4a66, 0x5b6b85, 0x2f55a8, 0x1f3566];
  var CARTON = [0xc49a63, 0xb98d57, 0xd2ab78, 0xa97f4f, 0xcfae80];
  // Runs along X from x0 to x1, centred at z, facing both sides. levels in metres.
  function rackRun(x0, x1, z, depth, levels, opts) {
    opts = opts || {};
    var bay = opts.bay || 2.7, top = levels[levels.length - 1] + (opts.headroom || 1.0);
    var n = Math.round((x1 - x0) / bay);
    for (var b = 0; b <= n; b++) {
      var x = x0 + b * bay;
      [-depth / 2, depth / 2].forEach(function (dz) { box(M.upright, x, top / 2, z + dz, 0.09, top, 0.09); });
      for (var br = 0.6; br < top; br += 1.2) box(M.upright, x, br, z, 0.04, 0.04, depth);
    }
    levels.forEach(function (ly, li) {
      if (ly > 0.05) {
        [-depth / 2, depth / 2].forEach(function (dz) { box(M.beam, (x0 + x1) / 2, ly - 0.06, z + dz, x1 - x0, 0.12, 0.06); });
        box(M.deck, (x0 + x1) / 2, ly - 0.005, z, x1 - x0, 0.01, depth);
      }
      for (var b2 = 0; b2 < n; b2++) {
        var bx = x0 + b2 * bay + bay / 2;
        if (rnd() < (opts.empty || 0.1)) continue;
        var kind = opts.kind ? opts.kind(li, ly) : (li < 2 ? "tote" : "pallet");
        if (kind === "tote") {
          var per = 3;
          for (var k = 0; k < per; k++) {
            if (rnd() < 0.15) continue;
            var tx = bx - bay / 2 + (k + 0.5) * (bay / per);
            [-1, 1].forEach(function (side) {
              if (rnd() < 0.15) return;
              tote(tx, ly, z + side * depth / 4, 0.6, 0.34, depth / 2 - 0.08, pick(TOTE_COLORS));
            });
          }
        } else {
          [-0.62, 0.62].forEach(function (off) {
            if (rnd() < 0.12) return;
            var px = bx + off;
            box(M.pallet, px, ly + 0.07, z, 1.1, 0.14, depth - 0.1);
            var hgt = 0.5 + rnd() * 0.5;
            var rows = 2, cols = 2;
            for (var r1 = 0; r1 < rows; r1++) for (var c1 = 0; c1 < cols; c1++) {
              var cw = 1.04 / cols, cd = (depth - 0.16) / rows;
              var hh = hgt * (0.85 + rnd() * 0.15);
              box(M.carton, px - 0.52 + cw * (c1 + 0.5), ly + 0.14 + hh / 2, z - (depth - 0.16) / 2 + cd * (r1 + 0.5), cw - 0.02, hh, cd - 0.02, pick(CARTON));
            }
          });
        }
      }
    });
  }
  function tote(x, y, z, w, h, d, color) {
    box(M.tote, x, y + h / 2, z, w, h, d, color);
    box(M.toteIn, x, y + h + 0.001, z, w - 0.06, 0.004, d - 0.06);
  }

  /* ---------- AMR ---------- */
  var contactMat = (function () {
    var cv = document.createElement("canvas"); cv.width = cv.height = 256;
    var g = cv.getContext("2d"), gr = g.createRadialGradient(128, 128, 20, 128, 128, 128);
    gr.addColorStop(0, "rgba(0,0,0,0.55)"); gr.addColorStop(0.55, "rgba(0,0,0,0.3)"); gr.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
    return new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false });
  })();
  function roundedRect(w, d, r) {
    var s = new THREE.Shape(), x = -w / 2, y = -d / 2;
    s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
    s.lineTo(x + w, y + d - r); s.quadraticCurveTo(x + w, y + d, x + w - r, y + d);
    s.lineTo(x + r, y + d); s.quadraticCurveTo(x, y + d, x, y + d - r);
    s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
    return s;
  }
  function slab(w, d, r, h, mat, y, bevel) {
    var g = new THREE.ExtrudeGeometry(roundedRect(w, d, r), { depth: h, bevelEnabled: !!bevel, bevelThickness: bevel || 0, bevelSize: bevel || 0, bevelSegments: 3, curveSegments: 10 });
    g.rotateX(-Math.PI / 2);
    var m = new THREE.Mesh(g, mat); m.position.y = y; m.castShadow = true; m.receiveShadow = true;
    return m;
  }
  // Robot faces +X. Size roughly 1.05 m long.
  function amr(opts) {
    opts = opts || {};
    var g = new THREE.Group();
    var L = 1.05, Wd = 0.74;
    g.add(slab(L + 0.02, Wd + 0.02, 0.16, 0.08, M.bumper, 0.035, 0));
    g.add(slab(L - 0.02, Wd - 0.02, 0.15, 0.2, M.body, 0.1, 0.02));
    var led = slab(L + 0.03, Wd + 0.03, 0.17, 0.032, LED[opts.led || "blue"], 0.105, 0);
    led.castShadow = false; g.add(led);
    g.add(slab(L - 0.22, Wd - 0.18, 0.1, 0.025, M.deckTop, 0.32, 0));
    // front sensor window
    var win = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.06, 0.42), M.dark); win.position.set(L / 2 + 0.005, 0.2, 0); g.add(win);
    var winR = win.clone(); winR.position.x = -L / 2 - 0.005; winR.scale.z = 0.6; g.add(winR);
    // lidar
    var lid = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.065, 0.06, 24), M.dark); lid.position.set(L / 2 - 0.13, 0.36, 0); lid.castShadow = true; g.add(lid);
    var lidTop = new THREE.Mesh(new THREE.CylinderGeometry(0.066, 0.066, 0.012, 24), M.steelGrey); lidTop.position.set(L / 2 - 0.13, 0.395, 0); g.add(lidTop);
    // e-stop
    var es = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.03, 20), std(0xd8262d, 0.4, 0)); es.position.set(-L / 2 + 0.12, 0.33, Wd / 2 - 0.12); g.add(es);
    var esb = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.012, 20), M.yellow); esb.position.set(-L / 2 + 0.12, 0.312, Wd / 2 - 0.12); g.add(esb);
    // wheels
    [-1, 1].forEach(function (s) {
      var wh = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.05, 24), M.dark);
      wh.rotation.x = Math.PI / 2; wh.position.set(0, 0.075, s * (Wd / 2 - 0.02)); g.add(wh);
    });
    if (opts.load === "tote") {
      var tg = new THREE.Group();
      var t = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.34, 0.46), M.tote.clone()); t.material.color.setHex(opts.toteColor || 0x2f55a8).convertSRGBToLinear();
      t.position.y = 0.33 + 0.17 + 0.012; t.castShadow = true; t.receiveShadow = true; tg.add(t);
      var ti = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.004, 0.4), M.toteIn); ti.position.y = 0.33 + 0.34 + 0.014; tg.add(ti);
      var lip = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.03, 0.5), t.material); lip.position.y = 0.33 + 0.33 + 0.012; lip.castShadow = true; tg.add(lip);
      // cartons inside, peeking out
      var cb = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.12, 0.18), M.carton.clone()); cb.material.color.setHex(0xc49a63).convertSRGBToLinear();
      cb.position.set(-0.1, 0.33 + 0.34 + 0.03, 0.05); cb.rotation.y = 0.2; cb.castShadow = true; tg.add(cb);
      g.add(tg);
    }
    var cs = new THREE.Mesh(new THREE.PlaneGeometry(L + 0.5, Wd + 0.45), contactMat);
    cs.rotation.x = -Math.PI / 2; cs.position.y = 0.006; cs.renderOrder = 1; g.add(cs);
    g.traverse(function (o) { if (o === cs) return; if (o.isMesh && o.material !== LED.blue && o.material !== LED.green && o.material !== LED.amber) o.castShadow = true; });
    if (opts.x != null) g.position.set(opts.x, 0, opts.z);
    g.rotation.y = opts.ry || 0;
    scene.add(g);
    return g;
  }

  function charger(x, z, ry, on) {
    var g = new THREE.Group();
    var base = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.06, 0.7), M.steelGrey); base.position.y = 0.03; base.castShadow = true; g.add(base);
    var body = slabX(0.16, 0.6, 0.5, std(0x2b3445, 0.4, 0.35)); body.position.y = 0.06; g.add(body);
    var strip = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.025, 0.36), on ? LED.green : LED.blue); strip.position.set(0.082, 0.5, 0); g.add(strip);
    var plate = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.1, 0.3), M.dark); plate.position.set(0.085, 0.2, 0); g.add(plate);
    [-0.08, 0.08].forEach(function (s) { var c = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.035, 0.05), M.roller); c.position.set(0.11, 0.2, s); g.add(c); });
    g.position.set(x, 0, z); g.rotation.y = ry || 0; scene.add(g);
    return g;
  }
  function slabX(w, h, d, mat) {
    var g = new THREE.ExtrudeGeometry(roundedRect(w, d, 0.05), { depth: h, bevelEnabled: false, curveSegments: 8 });
    g.rotateX(-Math.PI / 2);
    var m = new THREE.Mesh(g, mat); m.castShadow = true; m.receiveShadow = true; return m;
  }

  function workstation(x, z, ry) {
    var g = new THREE.Group();
    var len = 2.6, wd = 0.8, hgt = 0.82;
    // frame legs
    [[-1, -1], [-1, 1], [1, -1], [1, 1]].forEach(function (p) {
      var l = new THREE.Mesh(new THREE.BoxGeometry(0.06, hgt, 0.06), M.steelGrey); l.position.set(p[0] * (len / 2 - 0.05), hgt / 2, p[1] * (wd / 2 - 0.05)); l.castShadow = true; g.add(l);
    });
    var side = new THREE.Mesh(new THREE.BoxGeometry(len, 0.1, 0.05), M.steelGrey);
    [-1, 1].forEach(function (s) { var sm = side.clone(); sm.position.set(0, hgt - 0.05, s * wd / 2); sm.castShadow = true; g.add(sm); });
    var rg = new THREE.CylinderGeometry(0.03, 0.03, wd - 0.06, 14); rg.rotateX(Math.PI / 2);
    var rollers = new THREE.InstancedMesh(rg, M.roller, Math.floor(len / 0.09));
    var mm = new THREE.Matrix4();
    for (var i = 0; i < rollers.count; i++) { mm.makeTranslation(-len / 2 + 0.06 + i * 0.09, hgt - 0.03, 0); rollers.setMatrixAt(i, mm); }
    rollers.castShadow = true; rollers.receiveShadow = true; g.add(rollers);
    // two totes on the conveyor
    [-0.7, 0.4].forEach(function (tx, k) {
      var t = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.34, 0.46), M.tote.clone()); t.material.color.setHex(k ? 0x3a4a66 : 0x2f55a8).convertSRGBToLinear();
      t.position.set(tx, hgt + 0.17, 0); t.castShadow = true; g.add(t);
    });
    // light curtain posts
    [-1, 1].forEach(function (s) {
      var p = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.7, 0.05), M.yellow); p.position.set(len / 2 + 0.1, 0.85, s * wd / 2); p.castShadow = true; g.add(p);
    });
    g.position.set(x, 0, z); g.rotation.y = ry || 0; scene.add(g);
    return g;
  }

  function ceilingPanels(x0, x1, z0, z1, y, stepX, stepZ, pw, pd) {
    for (var x = x0; x <= x1 + 0.01; x += stepX) for (var z = z0; z <= z1 + 0.01; z += stepZ) {
      var p = new THREE.Mesh(new THREE.PlaneGeometry(pw, pd), panelMat);
      p.rotation.x = Math.PI / 2; p.position.set(x, y, z); scene.add(p);
    }
  }

  function sunLight(pos, target, size, mapSize, intensity, color) {
    var s = new THREE.DirectionalLight(color || 0xffffff, intensity);
    s.position.copy(pos); s.target.position.copy(target); scene.add(s.target);
    s.castShadow = true; s.shadow.mapSize.set(mapSize, mapSize);
    var c = s.shadow.camera; c.left = -size; c.right = size; c.top = size; c.bottom = -size; c.near = 0.5; c.far = 120;
    s.shadow.bias = -0.0004; s.shadow.normalBias = 0.02; s.shadow.radius = 4;
    scene.add(s); return s;
  }

  /* ---------- Shots ---------- */
  var concreteTex = concrete("#b8bdc5", 6);

  function shotAisle() {
    scene.background = new THREE.Color(0xd9dde4);
    scene.fog = new THREE.Fog(lin(0xd9dde4), 14, 55);
    floorPlane(40, 90, concreteTex, 0xffffff, 0.55).position.z = -30;
    var levels = [0, 1.45, 2.9, 4.35, 5.8];
    var kind = function (li) { return li <= 2 ? "tote" : "pallet"; };
    // Aisle along Z: build racks running along X then rotate the group
    var g = new THREE.Group(); scene.add(g);
    var keep = scene.add.bind(scene);
    scene.add = function (o) { return g.add(o); };
    rackRun(-60, 6, -2.4, 1.1, levels, { kind: kind, empty: 0.06 });
    rackRun(-60, 6, 2.4, 1.1, levels, { kind: kind, empty: 0.06 });
    rackRun(-60, 6, 7.6, 1.1, levels, { kind: kind, empty: 0.06 });
    rackRun(-60, 6, -7.6, 1.1, levels, { kind: kind, empty: 0.06 });
    flush();
    scene.add = keep;
    g.rotation.y = -Math.PI / 2; // run along -Z
    // Lane lines
    stripe(-1.55, 6, -1.55, -60, 0.08); stripe(1.55, 6, 1.55, -60, 0.08);
    dashed(0, 6, 0, -60, 0.05, 0.9, 0.9, M.white);
    // Ceiling
    var ceil = new THREE.Mesh(new THREE.PlaneGeometry(40, 90), M.ceiling); ceil.rotation.x = Math.PI / 2; ceil.position.set(0, 9.5, -30); scene.add(ceil);
    ceilingPanels(0, 0, -58, 4, 9.45, 1, 4.5, 0.5, 2.4);
    ceilingPanels(-5, 5, -58, 4, 9.45, 10, 4.5, 0.5, 2.4);
    // Robots
    amr({ x: 0.35, z: -1.4, ry: Math.PI / 2 + 0.05, load: "tote" });     // coming toward camera
    amr({ x: -0.45, z: -9.5, ry: -Math.PI / 2, load: "tote", toteColor: 0x3a4a66 }); // going away
    amr({ x: 0.4, z: -19, ry: Math.PI / 2, load: null });
    amr({ x: -0.4, z: -29, ry: -Math.PI / 2, load: "tote" });
    // Lights
    scene.add(new THREE.HemisphereLight(0xf3f6ff, 0x6b717c, 0.5));
    sunLight(new THREE.Vector3(6, 22, 4), new THREE.Vector3(0, 0, -6), 16, 4096, 1.35, 0xfff6ea);
    for (var z = 2; z > -60; z -= 9) { var pl = new THREE.PointLight(0xffffff, 0.35, 16, 2); pl.position.set(0, 8.5, z); scene.add(pl); }
    camera.fov = 42; camera.position.set(0.75, 1.25, 4.2); camera.lookAt(-0.2, 1.05, -16);
  }

  function shotStudio() {
    scene.background = new THREE.Color(0x0b1747);
    var floorTex = concrete("#142240", 3, 6000);
    floorPlane(60, 60, floorTex, 0xffffff, 0.3);
    scene.fog = new THREE.Fog(lin(0x3a5590), 5, 13);
    // faint digital grid
    var grid = new THREE.GridHelper(40, 80, 0x2f6bff, 0x1c3366); grid.position.y = 0.006;
    grid.material.transparent = true; grid.material.opacity = 0.35; scene.add(grid);
    amr({ x: 0, z: 0, ry: -0.55, load: "tote", toteColor: 0x2f55a8 });
    amr({ x: -2.9, z: -0.6, ry: 0.35, load: null, led: "blue" });
    scene.add(new THREE.HemisphereLight(0xbcd3ff, 0x0b1220, 0.55));
    sunLight(new THREE.Vector3(-4, 7, 5), new THREE.Vector3(0, 0, 0), 5, 2048, 1.6, 0xffffff);
    var rim = new THREE.DirectionalLight(0x8fb0ff, 1.4); rim.position.set(4, 3, -5); scene.add(rim);
    var fill = new THREE.PointLight(0xffffff, 0.5, 12); fill.position.set(3, 2, 3); scene.add(fill);
    camera.fov = 30; camera.position.set(2.5, 1.45, 3.0); camera.lookAt(-0.35, 0.32, -0.2);
  }

  function shotFleet() {
    scene.background = new THREE.Color(0xd6dae1);
    scene.fog = new THREE.Fog(lin(0xd6dae1), 30, 70);
    floorPlane(70, 60, concreteTex, 0xffffff, 0.6);
    var levels = [0, 1.45, 2.9, 4.35];
    var kind = function (li) { return li <= 1 ? "tote" : "pallet"; };
    [-9.5, -4.5, 0.5, 5.5].forEach(function (z) {
      rackRun(-16, -16 + 2.7 * 8, z - 0.6, 1.1, levels, { kind: kind });
      rackRun(-16, -16 + 2.7 * 8, z + 0.6, 1.1, levels, { kind: kind });
    });
    flush();
    // main cross aisle at x = 8.5 .. 12, pick stations at x = 15
    stripe(7.4, -14, 7.4, 12, 0.1); stripe(13.6, -14, 13.6, 12, 0.1);
    dashed(10.5, -14, 10.5, 12, 0.06, 0.9, 0.9, M.white);
    stripe(-17, 9.2, 7.4, 9.2, 0.1); stripe(-17, 12.6, 7.4, 12.6, 0.1);
    // aisle lines between racks
    [-7, -2, 3].forEach(function (z) { dashed(-16, z, 6, z, 0.05, 0.7, 0.9, M.yellow); });
    workstation(16.2, -6, Math.PI / 2); workstation(16.2, -1, Math.PI / 2); workstation(16.2, 4, Math.PI / 2);
    // charger row on the back wall (negative z)
    var back = new THREE.Mesh(new THREE.BoxGeometry(70, 8, 0.4), M.wall); back.position.set(0, 4, -16); back.receiveShadow = true; scene.add(back);
    [8.6, 10.2, 11.8].forEach(function (x, i) { charger(x, -15.6, -Math.PI / 2, i < 2); });
    amr({ x: 8.6, z: -14.7, ry: -Math.PI / 2, led: "green" });
    amr({ x: 10.2, z: -14.7, ry: -Math.PI / 2, led: "green" });
    // fleet on the move
    amr({ x: 9.6, z: -6.5, ry: -Math.PI / 2, load: "tote" });
    amr({ x: 11.4, z: -2.5, ry: Math.PI / 2, load: null });
    amr({ x: 9.6, z: 4.2, ry: -Math.PI / 2, load: "tote", toteColor: 0x3a4a66 });
    amr({ x: 14.6, z: -6, ry: 0, load: "tote", led: "amber" });
    amr({ x: 14.6, z: 4, ry: 0, load: "tote" });
    amr({ x: 2.5, z: -7, ry: Math.PI, load: "tote" });
    amr({ x: -4, z: -2, ry: 0, load: null });
    amr({ x: 3.5, z: 3, ry: 0, load: "tote" });
    amr({ x: -1.5, z: -7, ry: 0, load: null });
    amr({ x: 0, z: 10.9, ry: 0, load: "tote" });
    amr({ x: -7, z: 10.9, ry: Math.PI, load: "tote", toteColor: 0x3a4a66 });
    scene.add(new THREE.HemisphereLight(0xf3f6ff, 0x6b717c, 0.52));
    sunLight(new THREE.Vector3(10, 30, 14), new THREE.Vector3(2, 0, -1), 26, 4096, 1.3, 0xfff6ea);
    camera.fov = 38; camera.position.set(19, 11.5, 13.5); camera.lookAt(4.5, 0, -2.5);
  }

  function shotCharge() {
    scene.background = new THREE.Color(0xdde1e7);
    scene.fog = new THREE.Fog(lin(0xdde1e7), 12, 30);
    floorPlane(40, 30, concreteTex, 0xffffff, 0.45);
    var back = new THREE.Mesh(new THREE.BoxGeometry(40, 8, 0.4), M.wall); back.position.set(0, 4, -2); back.receiveShadow = true; scene.add(back);
    var band = new THREE.Mesh(new THREE.BoxGeometry(40, 0.9, 0.02), std(0x24365c, 0.75, 0)); band.position.set(0, 0.45, -1.79); scene.add(band);
    var xs = [-3, -1.6, -0.2, 1.2, 2.6];
    xs.forEach(function (x, i) {
      charger(x, -1.55, -Math.PI / 2, i < 3);
      stripe(x - 0.6, -1.4, x - 0.6, 0.2, 0.05); stripe(x + 0.6, -1.4, x + 0.6, 0.2, 0.05);
    });
    stripe(-3.6, 0.2, 3.2, 0.2, 0.06);
    amr({ x: -3, z: -0.62, ry: -Math.PI / 2, led: "green" });
    amr({ x: -1.6, z: -0.62, ry: -Math.PI / 2, led: "green" });
    amr({ x: -0.2, z: -0.62, ry: -Math.PI / 2, led: "green" });
    amr({ x: 1.7, z: 1.9, ry: Math.PI / 2 + 0.5, load: null });
    amr({ x: 4.6, z: 2.6, ry: Math.PI - 0.2, load: "tote" });
    scene.add(new THREE.HemisphereLight(0xf3f6ff, 0x6b717c, 0.5));
    sunLight(new THREE.Vector3(5, 14, 9), new THREE.Vector3(0, 0, 0), 8, 4096, 1.35, 0xfff6ea);
    camera.fov = 34; camera.position.set(2.6, 2.0, 6.4); camera.lookAt(-0.6, 0.35, -0.6);
  }

  function shotStation() {
    scene.background = new THREE.Color(0xd9dde4);
    scene.fog = new THREE.Fog(lin(0xd9dde4), 12, 34);
    floorPlane(40, 40, concreteTex, 0xffffff, 0.5);
    var levels = [0, 1.45, 2.9, 4.35];
    rackRun(-20, 8, -5, 1.1, levels, { kind: function (li) { return li <= 1 ? "tote" : "pallet"; } });
    flush();
    workstation(0.6, 0, Math.PI / 2);
    workstation(-2.6, 0, Math.PI / 2);
    stripe(-5, 1.8, 6, 1.8, 0.08); dashed(-5, 3.2, 6, 3.2, 0.05, 0.8, 0.8, M.white); stripe(-5, 4.6, 6, 4.6, 0.08);
    amr({ x: 0.6, z: 2.05, ry: Math.PI, load: "tote" });
    amr({ x: -4.6, z: 3.3, ry: Math.PI, load: "tote", toteColor: 0x3a4a66 });
    amr({ x: -2.6, z: 2.05, ry: Math.PI, load: null, led: "amber" });
    scene.add(new THREE.HemisphereLight(0xf3f6ff, 0x6b717c, 0.52));
    sunLight(new THREE.Vector3(6, 16, 10), new THREE.Vector3(0, 0, 0), 10, 4096, 1.3, 0xfff6ea);
    camera.fov = 36; camera.position.set(4.6, 2.3, 7.0); camera.lookAt(-0.6, 0.6, 0.9);
  }

  function shotHero() {
    // Night-shift floor in the site's navy tones. Open floor on the left for the headline,
    // racks, robots and glowing planned routes on the right.
    scene.background = new THREE.Color(0x0b1747);
    scene.fog = new THREE.Fog(lin(0x2b4683), 22, 70);
    renderer.toneMappingExposure = 1.05;
    floorPlane(400, 400, concrete("#2c3548", 8, 9000), 0xffffff, 0.35);
    var grid = new THREE.GridHelper(120, 120, 0x2f6bff, 0x1d3466); grid.position.y = 0.006;
    grid.material.transparent = true; grid.material.opacity = 0.22; scene.add(grid);
    M.upright.color.copy(lin(0x2a4a8a)); M.beam.color.copy(lin(0xc0601f));
    var levels = [0, 1.45, 2.9, 4.35];
    var kind = function (li) { return li <= 1 ? "tote" : "pallet"; };
    [-20, -14.5, -9, -3.5].forEach(function (z) {
      rackRun(2, 2 + 2.7 * 9, z - 0.6, 1.1, levels, { kind: kind });
      rackRun(2, 2 + 2.7 * 9, z + 0.6, 1.1, levels, { kind: kind });
    });
    flush();
    var route = glow(0x2f6bff, 0.55), route2 = glow(0x4f7dff, 0.4);
    // main cross aisle in front of the racks, and routes into each rack aisle
    stripe(-14, 1.6, 30, 1.6, 0.07, route);
    dashed(-14, 3.1, 30, 3.1, 0.05, 0.9, 0.9, route2);
    [-17.25, -11.75, -6.25].forEach(function (z) { dashed(1.2, z, 26, z, 0.05, 0.7, 0.9, route2); });
    [ -1.0 ].forEach(function () { stripe(-14, 4.6, 30, 4.6, 0.07, route); });
    // planned path curving out of the open floor toward the racks
    var pts = [[-12, 13], [-8, 11.5], [-4, 8.5], [-1.2, 5.2], [1.5, 3.1], [6, 3.1]];
    for (var i = 0; i < pts.length - 1; i++) dashed(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], 0.06, 0.45, 0.35, route);
    amr({ x: 4.2, z: 3.1, ry: 0, load: "tote" });
    amr({ x: 11, z: 1.6, ry: Math.PI, load: null });
    amr({ x: 17.5, z: 3.1, ry: 0, load: "tote", toteColor: 0x3a4a66 });
    amr({ x: 8.5, z: -6.25, ry: Math.PI, load: "tote" });
    amr({ x: 14.5, z: -11.75, ry: 0, load: null, led: "amber" });
    amr({ x: -1.8, z: 5.4, ry: -0.9, load: "tote" });
    amr({ x: 5.2, z: -17.25, ry: 0, load: "tote", led: "green" });
    amr({ x: 20, z: -6.25, ry: Math.PI, load: null });
    amr({ x: 23, z: 4.6, ry: Math.PI, load: "tote" });
    scene.add(new THREE.HemisphereLight(0x8aa6e6, 0x0a1020, 0.42));
    sunLight(new THREE.Vector3(14, 26, 16), new THREE.Vector3(8, 0, -6), 28, 4096, 0.9, 0xe8efff);
    [[6, 2], [14, 2], [22, 2], [8, -12], [18, -12], [-6, -4]].forEach(function (p) {
      var pl = new THREE.PointLight(0xfff1dc, 1.1, 16, 2); pl.position.set(p[0], 7.5, p[1]); scene.add(pl);
    });
    camera.fov = 34; camera.position.set(-8, 8.6, 19.5); camera.lookAt(9, 0.4, -6);
    camera.userData.shift = +(Q.get("shift") || 0.1);
  }



  function shotHeroDay() {
    // Daylight version of the hero floor: bright, neutral greys, with blue planned routes.
    scene.background = new THREE.Color(0xdfe3ea);
    scene.fog = new THREE.Fog(lin(0xf2f4f8), 24, 80);
    var fl = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), std(0xc9cfd8, 0.5, 0.05));
    fl.rotation.x = -Math.PI / 2; fl.receiveShadow = true; scene.add(fl);
    var seams = new THREE.GridHelper(400, 100, 0xaab3c0, 0xaab3c0); seams.position.y = 0.004;
    seams.material.transparent = true; seams.material.opacity = 0.35; scene.add(seams);
    var levels = [0, 1.45, 2.9, 4.35];
    var kind = function (li) { return li <= 1 ? "tote" : "pallet"; };
    [-20, -14.5, -9, -3.5].forEach(function (z) {
      rackRun(2, 2 + 2.7 * 9, z - 0.6, 1.1, levels, { kind: kind });
      rackRun(2, 2 + 2.7 * 9, z + 0.6, 1.1, levels, { kind: kind });
    });
    flush();
    var route = std(0x2563eb, 0.6, 0), route2 = std(0x6b93f0, 0.6, 0);
    stripe(-14, 1.6, 30, 1.6, 0.08, route);
    dashed(-14, 3.1, 30, 3.1, 0.06, 0.9, 0.9, route2);
    stripe(-14, 4.6, 30, 4.6, 0.08, route);
    [-17.25, -11.75, -6.25].forEach(function (z) { dashed(1.2, z, 26, z, 0.05, 0.7, 0.9, M.yellow); });
    amr({ x: 4.2, z: 3.1, ry: 0, load: "tote" });
    amr({ x: 11, z: 1.6, ry: Math.PI, load: null });
    amr({ x: 17.5, z: 3.1, ry: 0, load: "tote", toteColor: 0x3a4a66 });
    amr({ x: 8.5, z: -6.25, ry: Math.PI, load: "tote" });
    amr({ x: 14.5, z: -11.75, ry: 0, load: null, led: "amber" });
    amr({ x: 5.2, z: -17.25, ry: 0, load: "tote", led: "green" });
    amr({ x: 20, z: -6.25, ry: Math.PI, load: null });
    amr({ x: 23, z: 4.6, ry: Math.PI, load: "tote" });
    scene.add(new THREE.HemisphereLight(0xf3f6ff, 0x6b717c, 0.55));
    sunLight(new THREE.Vector3(14, 30, 18), new THREE.Vector3(8, 0, -6), 30, 4096, 1.3, 0xfff6ea);
    camera.fov = 34; camera.position.set(-8, 8.6, 19.5); camera.lookAt(9, 0.4, -6);
    camera.userData.shift = +(Q.get("shift") || 0.1);
  }

  ({ hero: shotHero, heroday: shotHeroDay, aisle: shotAisle, studio: shotStudio, fleet: shotFleet, charge: shotCharge, station: shotStation }[SHOT])();
  flush();
  camera.aspect = W / H;
  if (camera.userData.shift) {
    // Lens shift: render the left part of a wider frame so the vanishing point sits right of centre
    var FW = Math.round(W * (1 + 2 * camera.userData.shift));
    camera.aspect = FW / H;
    camera.setViewOffset(FW, H, 0, 0, W, H);
  }
  camera.updateProjectionMatrix();
  renderer.render(scene, camera);
  renderer.render(scene, camera);
  window.__done = true;
})();
