/* LampBook 2.9 — «وضع السطح»: التكبير من المدار لحد المليمتر.
   التفاصيل تحت كيلومتر مولّدة إجرائياً على الجهاز (مفيش صور حقيقية بالمقياس ده)،
   ومكتوب على الشاشة. الأرقام في شريط المقياس حقيقية: عرض اللي على الشاشة بالأمتار. */
(function () {
  var ARD = '٠١٢٣٤٥٦٧٨٩';
  function ar(s) { return String(s).replace(/[0-9]/g, function (d) { return ARD[+d]; }); }

  var PAL = {
    rock:  { base: [136, 134, 128], dark: [84, 82, 78], light: [192, 189, 180] },
    sand:  { base: [176, 126, 86],  dark: [112, 74, 48], light: [220, 180, 134] },
    water: { base: [24, 70, 102],   dark: [10, 42, 68],  light: [96, 158, 184] },
    ice:   { base: [204, 214, 222], dark: [154, 172, 188], light: [242, 248, 252] }
  };
  var KIND = {
    moon: 'rock', mercury: 'rock', ceres: 'rock', callisto: 'rock',
    venus: 'sand', mars: 'sand', io: 'sand', titan: 'sand',
    earth: 'water', europa: 'ice', ganymede: 'ice', triton: 'ice', pluto: 'ice'
  };
  // metres each tile covers, finest first: 1 cm … 10 km
  var COV = [0.01, 0.1, 1, 10, 100, 1000, 10000];
  var RADF = [0.011, 0.015, 0.021, 0.030, 0.042, 0.058, 0.078];   // feature radius as a share of the tile
  var NUM  = [430, 330, 240, 170, 110, 62, 30];
  var WMIN = 0.02, WMAX = 60000;
  var ENTER_M = 200000, EXIT_W = 150000;
  var S = 192;

  var ov, cv, cx, elName, elScale, btnBack;
  var on = false, blending = false, blendT0 = 0, W = 20000, Wt = 20000, jumping = false, lastT = 0;
  var kind = 'rock', bodyName = '', lastFrame = 0, anchor = 0.37, drift = 0;
  var tiles = {}, CW = 1, CH = 1, DPR = 1;

  /* ---------- noise ---------- */
  function hash2(x, y, s) {
    var h = (x | 0) * 374761393 + (y | 0) * 668265263 + (s | 0) * 1274126177;
    h = (h ^ (h >> 13)) * 1274126177;
    h = h ^ (h >> 16);
    return (h >>> 0) / 4294967296;
  }
  function pnoise(x, y, per, s) {
    var xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    var u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    var x0 = ((xi % per) + per) % per, y0 = ((yi % per) + per) % per;
    var x1 = (x0 + 1) % per, y1 = (y0 + 1) % per;
    var a = hash2(x0, y0, s), b = hash2(x1, y0, s), c = hash2(x0, y1, s), d = hash2(x1, y1, s);
    return a * (1 - u) * (1 - v) + b * u * (1 - v) + c * (1 - u) * v + d * u * v;
  }
  function fbm(x, y, per, s, oct) {
    var v = 0, amp = 0.5, f = 1, nrm = 0;
    for (var i = 0; i < oct; i++) { v += amp * pnoise(x * f, y * f, per * f, s + i * 17); nrm += amp; amp *= 0.5; f *= 2; }
    return v / nrm;
  }
  function mulberry(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* ---------- tiles ---------- */
  function makeTile(kd, lvl) {
    var c = document.createElement('canvas');
    c.width = c.height = S;
    var g = c.getContext('2d'), pal = PAL[kd] || PAL.rock;
    var seed = 1013 + lvl * 7717 + (kd === 'water' ? 31 : kd === 'sand' ? 61 : kd === 'ice' ? 97 : 11);
    var per = 3 + lvl;
    var img = g.createImageData(S, S), d = img.data;
    for (var y = 0; y < S; y++) {
      for (var x = 0; x < S; x++) {
        var u = x / S * per, v = y / S * per;
        var n = fbm(u, v, per, seed, 3);
        var m = fbm(u * 2.7, v * 2.7, Math.max(2, Math.round(per * 2.7)), seed + 91, 2);
        var t = n * 0.7 + m * 0.3;
        var k = (t - 0.5) * 2;
        var i4 = (y * S + x) * 4;
        for (var ch = 0; ch < 3; ch++) {
          var mid = pal.base[ch], lo = pal.dark[ch], hi = pal.light[ch];
          d[i4 + ch] = k < 0 ? mid + (lo - mid) * (-k) : mid + (hi - mid) * k;
        }
        d[i4 + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
    stamps(g, kd, lvl, seed);
    return c;
  }

  function stamps(g, kd, lvl, seed) {
    var rnd = mulberry(seed * 31 + 7), pal = PAL[kd] || PAL.rock, i;
    function rgb(c, f) {
      return 'rgb(' + Math.round(Math.min(255, c[0] * f)) + ',' + Math.round(Math.min(255, c[1] * f)) + ',' + Math.round(Math.min(255, c[2] * f)) + ')';
    }
    function blob(x, y, rx, ry, rot, fill, a) {
      g.globalAlpha = a; g.fillStyle = fill;
      for (var ox = -S; ox <= S; ox += S) {
        for (var oy = -S; oy <= S; oy += S) {
          var px = x + ox, py = y + oy;
          if (px < -rx - 2 || px > S + rx + 2 || py < -ry - 2 || py > S + ry + 2) continue;
          g.beginPath(); g.ellipse(px, py, rx, ry, rot, 0, 6.2832); g.fill();
        }
      }
      g.globalAlpha = 1;
    }
    if (kd === 'water') {
      for (i = 0; i < 24 + lvl * 8; i++) {
        var bx = rnd() * S, by = rnd() * S, bl = S * (0.06 + rnd() * 0.3), bh = 0.6 + rnd() * (0.8 + lvl * 0.5);
        blob(bx, by, bl / 2, bh, 0, rgb(pal.light, 0.95 + rnd() * 0.45), 0.05 + rnd() * 0.13);
      }
      for (i = 0; i < 14 + lvl * 6; i++) {
        blob(rnd() * S, rnd() * S, 0.7 + rnd() * 1.8, 0.7 + rnd() * 1.8, 0, rgb(pal.light, 1.25), 0.10 + rnd() * 0.18);
      }
      return;
    }
    var rad = S * RADF[lvl], n = NUM[lvl];
    if (lvl >= 4) {                                     // kilometres: craters — dark floor, lit rim on one side
      for (i = 0; i < n; i++) {
        var cr = rad * (0.5 + rnd() * 1.5), cxp = rnd() * S, cyp = rnd() * S, ro = rnd() * 3.14;
        blob(cxp, cyp, cr, cr * (0.72 + rnd() * 0.4), ro, rgb(pal.dark, 0.80 + rnd() * 0.14), 0.30);
        g.globalAlpha = 0.20 + rnd() * 0.12;
        g.strokeStyle = rgb(pal.light, 1.08);
        g.lineWidth = Math.max(0.8, cr * 0.10);
        g.beginPath(); g.ellipse(cxp, cyp, cr, cr * (0.72 + rnd() * 0.4), ro, 0, 6.2832); g.stroke();
        g.globalAlpha = 1;
      }
      for (i = 0; i < 5; i++) blob(rnd() * S, rnd() * S, rad * (1.6 + rnd() * 2), rad * (1.2 + rnd() * 1.6), rnd() * 3, rgb(pal.light, 1.0), 0.05 + rnd() * 0.05);
      return;
    }
    // metres and below: stones and grains, each with a lit top edge and a shadow underneath
    for (i = 0; i < n; i++) {
      var r = rad * (0.45 + rnd() * 1.5), x = rnd() * S, y = rnd() * S;
      var sq = 0.62 + rnd() * 0.5, rot = rnd() * 3.14;
      blob(x + r * 0.22, y + r * 0.26, r, r * sq, rot, rgb(pal.dark, 0.62 + rnd() * 0.2), 0.42);      // shadow
      blob(x, y, r * 0.94, r * sq * 0.94, rot, rgb(pal.base, 0.92 + rnd() * 0.2), 0.85);               // body
      blob(x - r * 0.26, y - r * 0.30, r * 0.52, r * sq * 0.52, rot, rgb(pal.light, 1.08 + rnd() * 0.1), 0.55); // lit top
      if (lvl <= 1) blob(x - r * 0.34, y - r * 0.38, r * 0.18, r * sq * 0.18, rot, '#fff', 0.30);       // spark
    }
  }

  function tile(lvl) {
    var key = kind + ':' + lvl;
    if (!tiles[key]) tiles[key] = makeTile(kind, lvl);
    return tiles[key];
  }

  /* ---------- DOM ---------- */
  var CSS = [
    '#surf{position:fixed;inset:0;z-index:46;opacity:0;pointer-events:none;background:#070605}',
    '#surf.on{pointer-events:auto}',
    '#surf canvas{position:absolute;inset:0;width:100%;height:100%;display:block}',
    '#surf .sf-top{position:absolute;top:0;left:0;right:0;padding:10px 14px 26px;background:linear-gradient(180deg,rgba(7,6,5,.86),rgba(7,6,5,0));display:flex;align-items:flex-start;gap:8px}',
    '#surf .sf-nm{font-size:12.5px;color:#EFE3C6;font-weight:700;line-height:1.5}',
    '#surf .sf-nm i{display:block;font-style:normal;font-size:10px;color:#A99772;font-weight:400;margin-top:2px}',
    '#surf .sf-x{margin-inline-start:auto;flex:0 0 auto;width:32px;height:32px;border-radius:10px;border:1px solid #3a3021;background:rgba(12,10,7,.8);color:#D9C79E;font-size:14px;font-family:inherit}',
    '#surf .sf-bot{position:absolute;bottom:0;left:0;right:0;padding:26px 14px calc(14px + env(safe-area-inset-bottom,0px));background:linear-gradient(0deg,rgba(7,6,5,.9),rgba(7,6,5,0));display:flex;flex-direction:column;gap:9px}',
    '#surf .sf-row{display:flex;align-items:center;gap:8px}',
    '#surf .sf-scale{display:flex;align-items:center;gap:7px;color:#E4D7B8;font-size:11px;background:rgba(10,8,5,.6);border:1px solid #2c2417;border-radius:8px;padding:4px 9px}',
    '#surf .sf-scale i{display:block;height:2px;width:64px;background:#D9B44A;border-radius:1px}',
    '#surf .sf-note{font-size:9.5px;color:#8C8069;line-height:1.6;background:rgba(10,8,5,.6);border:1px solid #241d13;border-radius:8px;padding:4px 8px}',
    '#surf .sf-jump{border:1px solid #4a3d26;background:linear-gradient(180deg,#1b1509,#100c07);color:#E8C766;font-family:inherit;font-size:11px;border-radius:9px;padding:7px 11px;white-space:nowrap}',
    '#surf .sf-hint{font-size:9.5px;color:#6E6455;text-align:center}'
  ].join('\n');

  function build() {
    if (ov) return;
    var s = document.createElement('style'); s.textContent = CSS; document.head.appendChild(s);
    ov = document.createElement('div');
    ov.id = 'surf';
    ov.innerHTML =
      '<canvas id="surfcv"></canvas>' +
      '<div class="sf-top"><div class="sf-nm" id="sf-nm">سطح</div>' +
      '<button class="sf-x" id="sf-x" type="button" aria-label="رجوع للفضاء">↩</button></div>' +
      '<div class="sf-bot">' +
      '<div class="sf-row"><div class="sf-scale"><i></i><span id="sf-len">—</span></div>' +
      '<button class="sf-jump" id="sf-jump" type="button">⤓ للمليمتر</button></div>' +
      '<div class="sf-note">التفاصيل اللي تحت الكيلومتر <b>مولّدة</b> على الجهاز — مفيش صور حقيقية بالمقياس ده. الأرقام في المقياس حقيقية.</div>' +
      '<div class="sf-hint">اسحب بإصبعين للتكبير والتصغير · ↩ ترجع للفضاء</div>' +
      '</div>';
    document.body.appendChild(ov);
    cv = ov.querySelector('#surfcv'); cx = cv.getContext('2d');
    elName = ov.querySelector('#sf-nm'); elScale = ov.querySelector('#sf-len');
    btnBack = ov.querySelector('#sf-x');

    btnBack.addEventListener('click', function (e) { e.stopPropagation(); close(); });
    ov.querySelector('#sf-jump').addEventListener('click', function (e) {
      e.stopPropagation(); jumping = true; Wt = WMIN;
    });
    function stop(e) { e.stopPropagation(); }
    ['pointerdown', 'pointerup', 'pointermove', 'click'].forEach(function (n) {
      ov.addEventListener(n, stop, { passive: true });
    });
    ov.addEventListener('wheel', function (e) {
      e.preventDefault(); e.stopPropagation();
      jumping = false;
      zoom(Math.pow(0.72, e.deltaY > 0 ? 1 : -1));
    }, { passive: false });
    var pd = 0;
    ov.addEventListener('touchmove', function (e) {
      if (e.touches.length === 2) {
        e.preventDefault(); e.stopPropagation();
        var d = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
        if (pd) { jumping = false; zoom(d / pd); }
        pd = d;
      }
    }, { passive: false });
    ov.addEventListener('touchend', function () { pd = 0; }, { passive: true });
    resize();
  }

  function resize() {
    if (!cv) return;
    DPR = Math.min(2, window.devicePixelRatio || 1);
    CW = cv.clientWidth || 1; CH = cv.clientHeight || 1;
    cv.width = Math.round(CW * DPR); cv.height = Math.round(CH * DPR);
    if (cx) cx.setTransform(DPR, 0, 0, DPR, 0, 0);
  }

  function zoom(f) {
    Wt = Math.max(WMIN, Math.min(WMAX, Wt * f));
    if (Wt > EXIT_W) close();
  }

  function clampW(m) { return Math.max(WMIN, Math.min(60000, m)); }

  function open(o) {
    build();
    if (!ov) return;
    bodyName = o.name || '';
    kind = KIND[o.id] || 'rock';
    on = true; blending = true; jumping = false; blendT0 = performance.now();
    W = Wt = clampW(Math.max(1, o.altM) * 0.9);
    ov.style.opacity = '0';
    ov.classList.remove('on');
    tile(5); tile(4);
    elName.innerHTML = 'سطح ' + bodyName + '<i>وضع السطح — تكبير لحد المليمتر</i>';
  }

  function close() {
    if (!on) return;
    on = false; blending = false; jumping = false;
    ov.classList.remove('on');
    ov.style.opacity = '0';
    if (window.lbSurfExit) { try { window.lbSurfExit(); } catch (e) {} }
  }

  /* ---------- render ---------- */
  function fmt(m) {
    if (m >= 1000) return ar((m / 1000).toFixed(m >= 10000 ? 0 : 1)) + ' كم';
    if (m >= 1) return ar(m.toFixed(m >= 10 ? 0 : 1)) + ' م';
    if (m >= 0.01) return ar((m * 100).toFixed(m >= 0.1 ? 0 : 1)) + ' سم';
    return ar((m * 1000).toFixed(1)) + ' مم';
  }

  function paint(now) {
    if (!cx) return;
    var target = W / 3, k = COV.length - 1, i;
    for (i = 0; i < COV.length; i++) { if (COV[i] >= target) { k = i; break; } }
    var f = 0;
    if (k > 0 && target < COV[k]) {
      f = Math.log(COV[k] / target) / Math.log(COV[k] / COV[k - 1]);
      f = Math.max(0, Math.min(1, f));
    }
    var pal = PAL[kind] || PAL.rock;
    cx.fillStyle = 'rgb(' + pal.base.join(',') + ')';
    cx.fillRect(0, 0, CW, CH);

    var sPx = CW / W;
    function layer(lvl, mul) {
      var t = tile(lvl), size = COV[lvl] * sPx;
      if (size < 6) return;
      cx.globalAlpha = mul;
      var ox = ((anchor * COV[lvl] * sPx) % size + size) % size;
      var oy = ((anchor * 1.7 * COV[lvl] * sPx + (kind === 'water' ? drift : 0)) % size + size) % size;
      var j = 0, i2, xx, yy;
      for (yy = -size + oy - size; yy < CH; yy += size, j++) {
        i2 = 0;
        for (xx = -size + ox - size; xx < CW; xx += size, i2++) {
          // mirror alternate cells: kills the obvious grid repetition of one tile
          cx.save();
          cx.translate(xx + ((i2 & 1) ? size : 0), yy + ((j & 1) ? size : 0));
          cx.scale((i2 & 1) ? -1 : 1, (j & 1) ? -1 : 1);
          cx.drawImage(t, 0, 0, size, size);
          cx.restore();
        }
      }
      cx.globalAlpha = 1;
    }
    layer(k, 1);
    if (f > 0.001 && k > 0) layer(k - 1, f);

    if (kind === 'water') {
      cx.globalAlpha = 0.13;
      var gx = cx.createLinearGradient(0, 0, CW, CH);
      gx.addColorStop(0, 'rgba(255,255,255,0)');
      gx.addColorStop(Math.max(0.05, Math.min(0.95, 0.45 + 0.1 * Math.sin(now / 1400))), 'rgba(230,246,255,0.85)');
      gx.addColorStop(1, 'rgba(255,255,255,0)');
      cx.fillStyle = gx; cx.fillRect(0, 0, CW, CH);
      cx.globalAlpha = 1;
    }
    // screen-space soft shading: breaks the flat, evenly-lit look of a repeating tile
    var sh = cx.createLinearGradient(0, 0, CW * 0.8, CH);
    sh.addColorStop(0, 'rgba(255,250,235,0.10)');
    sh.addColorStop(0.5, 'rgba(0,0,0,0)');
    sh.addColorStop(1, 'rgba(0,0,0,0.20)');
    cx.fillStyle = sh; cx.fillRect(0, 0, CW, CH);
    var vg = cx.createRadialGradient(CW / 2, CH * 0.46, Math.min(CW, CH) * 0.16, CW / 2, CH * 0.46, Math.max(CW, CH) * 0.78);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(0,0,0,0.58)');
    cx.fillStyle = vg; cx.fillRect(0, 0, CW, CH);

    elScale.textContent = fmt(W * (64 / CW));
  }

  function loop(now) {
    var dt = lastT ? Math.min(200, now - lastT) : 16; lastT = now;
    if (!on) { requestAnimationFrame(loop); return; }
    if (blending) {
      var a = Math.min(1, (now - blendT0) / 900);
      ov.style.opacity = String(a);
      if (a >= 1) { blending = false; ov.style.opacity = '1'; ov.classList.add('on'); }
    } else {
      if (jumping) {
        Wt = WMIN + (Wt - WMIN) * Math.exp(-dt / 240);
        if (Wt - WMIN < WMIN * 0.05) { Wt = WMIN; jumping = false; }
      }
      W += (Wt - W) * (1 - Math.exp(-dt / 80));
    }
    drift = Math.sin(now / 900) * 6;
    if (now - lastFrame > 40) { lastFrame = now; paint(now); }
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);

  window.addEventListener('resize', resize);

  window.lbSurface = {
    tick: function (o) {
      if (!o) { if (on) close(); return; }
      if (!on) { if (o.altM <= ENTER_M && o.altM >= 0) open(o); return; }
      bodyName = o.name || bodyName;
      if (o.altM > ENTER_M * 1.15) close();
    },
    isOn: function () { return on; },
    state: function () { return { on: on, blending: blending, W: W, opacity: ov ? ov.style.opacity : null, kind: kind }; },
    close: close
  };
})();
