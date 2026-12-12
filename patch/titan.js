/* ===== 3.0 — موديل 3D: بحر كراكن على تيتان (الكنز titan-lake) =====
   مشهد 3D حقيقي بـ three.js: شط صخري + بحيرة ميثان بموج + حجر بيغرق وأمواج دائرية.
   مفيش تكستشرات ولا ملفات — كل الجيومتري بيتولد في الكود. */
(function () {
  'use strict';
  if (window.__ttLoaded) return;
  window.__ttLoaded = true;
  var T = window.THREE;
  if (!T) return;

  var st = { r: null, sc: null, cam: null, open: false, raf: 0, t0: 0, fixed: null, el: null,
             water: null, stone: null, splashT: 0, rings: [] };

  function css() {
    if (document.getElementById('tt-css')) return;
    var s = document.createElement('style'); s.id = 'tt-css';
    s.textContent = [
      '#ttview{position:fixed;inset:0;z-index:88;display:none;background:#0a0603;overflow:hidden}',
      'body.ttopen #ttview{display:block}',
      '#ttcv{position:absolute;inset:0;width:100%;height:100%;display:block}',
      '.tt-top{position:absolute;top:0;left:0;right:0;display:flex;align-items:center;gap:10px;padding:calc(10px + env(safe-area-inset-top,0px)) 12px 10px;background:linear-gradient(180deg,rgba(0,0,0,.72),rgba(0,0,0,0));pointer-events:none}',
      '.tt-ttl{flex:1 1 auto;color:#F2E4C0;font-size:13px;line-height:1.35;text-shadow:0 2px 10px #000}',
      '.tt-ttl b{display:block;font-size:16px;color:#FFD9A0}',
      '.tt-x{pointer-events:auto;width:34px;height:34px;border-radius:50%;border:1px solid #4a3d26;background:rgba(18,13,7,.85);color:#E8D9AE;font-size:15px;font-family:inherit}',
      '.tt-bot{position:absolute;left:10px;right:10px;bottom:calc(10px + env(safe-area-inset-bottom,0px));padding:11px 12px;border:1px solid #4a3d26;border-radius:16px;background:linear-gradient(180deg,rgba(26,19,11,.90),rgba(8,6,3,.94))}',
      '.tt-cap{color:#D9C8A2;font-size:12px;line-height:1.55;margin-bottom:9px}',
      '.tt-acts{display:flex;gap:7px}',
      '.tt-acts .vc-b{flex:1 1 auto;padding:10px 4px;border-radius:11px;border:1px solid #3b3122;background:#171208;color:#E8D9AE;font-family:inherit;font-size:11px;text-align:center;text-decoration:none;display:block;line-height:1.3}',
      '.tt-acts .vc-b.main{background:linear-gradient(180deg,#E8C766,#C9A438);color:#1a1408;font-weight:700;border-color:#E8C766}',
      '.tt-acts .vc-b.done{background:#1d2a1a;border-color:#3d5a35;color:#B9E3A4;font-weight:700}',
      '.tt-tag{position:absolute;top:calc(52px + env(safe-area-inset-top,0px));right:12px;font-size:10.5px;color:#8E7C57;border:1px solid #3b3122;border-radius:9px;padding:3px 7px;background:rgba(10,8,4,.7)}',
      '.tt-load{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:#C9B489;font-size:13px}'
    ].join('\n');
    (document.head || document.documentElement).appendChild(s);
  }

  function h2(x, y) { var n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return n - Math.floor(n); }
  function vn(x, y) {
    var xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    var u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    var a = h2(xi, yi), b = h2(xi + 1, yi), c = h2(xi, yi + 1), d = h2(xi + 1, yi + 1);
    return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
  }
  function fbm(x, y) { return 0.55 * vn(x, y) + 0.3 * vn(x * 2.1, y * 2.1) + 0.15 * vn(x * 4.3, y * 4.3); }

  var WATERV = [
    'uniform float uT;',
    'varying vec2 vUv;',
    'varying vec3 vP;',
    'varying vec3 vW;',
    'void main(){',
    '  vec3 p = position;',
    '  float w = sin(p.x * 1.15 + uT * 1.05) * 0.045',
    '          + sin(p.y * 0.83 - uT * 0.79) * 0.038',
    '          + sin((p.x + p.y) * 2.3 + uT * 1.9) * 0.016;',
    '  p.z += w;',
    '  vUv = uv; vP = p;',
    '  vW = (modelMatrix * vec4(p, 1.0)).xyz;',
    '  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);',
    '}'
  ].join('\n');

  var WATERF = [
    'precision highp float;',
    'uniform float uT;',
    'uniform vec3 uSky, uDeep, uSun;',
    'uniform vec2 uSplash;',
    'varying vec2 vUv;',
    'varying vec3 vP;',
    'varying vec3 vW;',
    'void main(){',
    '  vec3 V = normalize(cameraPosition - vW);',
    '  float fres = pow(1.0 - clamp(abs(V.y), 0.0, 1.0), 3.0);',
    '  vec3 col = mix(uDeep, uSky, clamp(fres * 0.30, 0.0, 0.42));',
    '  float a1 = vP.x * 0.92 + vP.z * 0.39;',
    '  float a2 = vP.x * -0.47 + vP.z * 0.88;',
    '  float rip2 = sin(a1 * 5.3 + uT * 1.9) * 0.5 + sin(a2 * 3.1 - uT * 1.3) * 0.35',
    '             + sin((a1 + a2) * 8.7 + uT * 2.7) * 0.15;',
    '  float slope = rip2 * 0.5;',
    '  float glint = pow(max(0.0, slope), 3.0) * 0.22;',
    '  col += vec3(1.0, 0.86, 0.62) * glint;',
    '  float r = length(vUv - uSplash) * 34.0;',
    '  float ring = sin(r * 3.4 - uT * 7.0) * exp(-r * 0.22) * exp(-uT * 0.30);',
    '  col += vec3(1.0, 0.74, 0.42) * ring * 0.16;',
    '  float spec = pow(max(0.0, 1.0 - abs(vUv.x - 0.5) * 7.0), 42.0) * 0.42;',
    '  col += uSun * spec * 0.8;',
    '  gl_FragColor = vec4(col, 1.0);',
    '}'
  ].join('\n');

  function build() {
    var cv = document.getElementById('ttcv');
    var r = new T.WebGLRenderer({ canvas: cv, antialias: true, alpha: false });
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    r.setSize(cv.clientWidth, cv.clientHeight, false);
    st.r = r;

    var sc = new T.Scene();
    sc.fog = new T.FogExp2(0x8a5322, 0.055);
    st.sc = sc;

    var cam = new T.PerspectiveCamera(52, cv.clientWidth / cv.clientHeight, 0.1, 400);
    cam.position.set(0, 1.15, 7.4);
    cam.lookAt(0, -0.18, -2.4);
    st.cam = cam;

    var skyGeo = new T.SphereGeometry(120, 24, 16);
    var skyMat = new T.ShaderMaterial({
      side: T.BackSide, depthWrite: false,
      uniforms: { uSun: { value: new T.Color(0xffd9a0) } },
      vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: [
        'precision highp float;',
        'varying vec3 vP;',
        'uniform vec3 uSun;',
        'void main(){',
        '  float h = clamp(normalize(vP).y * 0.5 + 0.5, 0.0, 1.0);',
        '  vec3 low = vec3(0.86, 0.56, 0.26);',
        '  vec3 mid = vec3(0.62, 0.36, 0.16);',
        '  vec3 top = vec3(0.20, 0.11, 0.06);',
        '  vec3 c = mix(low, mid, smoothstep(0.42, 0.62, h));',
        '  c = mix(c, top, smoothstep(0.62, 0.98, h));',
        '  vec3 d = normalize(vP);',
        '  float sun = pow(max(0.0, dot(d, normalize(vec3(-0.55, 0.16, -0.82)))), 220.0);',
        '  c += uSun * sun * 1.4;',
        '  float glow = pow(max(0.0, dot(d, normalize(vec3(-0.55, 0.16, -0.82)))), 8.0);',
        '  c += vec3(0.35, 0.20, 0.08) * glow * 0.5;',
        '  gl_FragColor = vec4(c, 1.0);',
        '}'
      ].join('\n')
    });
    sc.add(new T.Mesh(skyGeo, skyMat));

    sc.add(new T.HemisphereLight(0xffc98a, 0x241408, 1.15));
    var sun = new T.DirectionalLight(0xffb066, 1.5);
    sun.position.set(-14, 5, -16);
    sc.add(sun);

    var g = new T.PlaneGeometry(70, 70, 130, 130);
    g.rotateX(-Math.PI / 2);
    var pos = g.attributes.position, col = [];
    for (var i = 0; i < pos.count; i++) {
      var x = pos.getX(i), z = pos.getZ(i);
      var d = Math.sqrt(x * x + z * z);
      var wob = (fbm(x * 0.33 + 5.1, z * 0.33 + 2.3) - 0.5) * 2.2;
      d = Math.max(0, d + wob);
      var edge = Math.max(0, d - 5.2);
      var hgt = Math.pow(edge, 1.35) * 0.16 + (fbm(x * 0.28, z * 0.28) - 0.5) * Math.min(2.4, edge * 0.5);
      var basin = 1.0 - Math.min(1, Math.max(0, (d - 3.4) / 2.2));
      hgt -= 1.15 * basin * basin;
      hgt -= 0.10 * Math.exp(-Math.pow((d - 5.6) / 0.9, 2));
      pos.setY(i, hgt);
      var n = fbm(x * 1.7, z * 1.7);
      var t = Math.min(1, edge / 9);
      col.push(0.36 + 0.30 * n - 0.10 * t, 0.26 + 0.22 * n - 0.08 * t, 0.16 + 0.13 * n - 0.05 * t);
    }
    g.setAttribute('color', new T.Float32BufferAttribute(col, 3));
    g.computeVertexNormals();
    sc.add(new T.Mesh(g, new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0.02 })));

    var wg = new T.PlaneGeometry(80, 80, 110, 110);
    wg.rotateX(-Math.PI / 2);
    var wm = new T.ShaderMaterial({
      uniforms: {
        uT: { value: 0 },
        uSky: { value: new T.Color(0x140a04) },
        uDeep: { value: new T.Color(0x050403) },
        uSun: { value: new T.Color(0xffc27a) },
        uSplash: { value: new T.Vector2(0.5, 0.46) }
      },
      vertexShader: WATERV, fragmentShader: WATERF
    });
    var water = new T.Mesh(wg, wm);
    water.position.y = -0.05;
    sc.add(water);
    st.water = water;

    var sg = new T.IcosahedronGeometry(0.30, 3);
    var sp = sg.attributes.position;
    for (var j = 0; j < sp.count; j++) {
      var vx = sp.getX(j), vy = sp.getY(j), vz = sp.getZ(j);
      var f = 0.78 + 0.42 * fbm(vx * 2.6 + 3.1, vz * 2.6 + vy * 1.7);
      sp.setXYZ(j, vx * f, vy * f * 0.85, vz * f);
    }
    sg.computeVertexNormals();
    var stone = new T.Mesh(sg, new T.MeshStandardMaterial({ color: 0x6b5a48, roughness: 0.9, metalness: 0.05 }));
    stone.position.set(0.15, 1.85, 2.2);
    sc.add(stone);
    st.stone = stone;

    for (var q2 = 0; q2 < 5; q2++) {
      var ang = -1.15 + q2 * 0.55 + (fbm(q2 * 3.1, 7.7) - 0.5) * 0.3;
      var dist = 7.4 + fbm(q2 * 1.7, 3.3) * 2.6;
      var sz = 0.35 + fbm(q2 * 2.3, 9.1) * 0.75;
      var rgm = new T.IcosahedronGeometry(sz, 1);
      var rp = rgm.attributes.position;
      for (var r2 = 0; r2 < rp.count; r2++) {
        var rx = rp.getX(r2), ry = rp.getY(r2), rz = rp.getZ(r2);
        var ff = 0.7 + 0.6 * fbm(rx * 3.0 + q2, rz * 3.0 + ry);
        rp.setXYZ(r2, rx * ff, ry * ff * 0.7, rz * ff);
      }
      rgm.computeVertexNormals();
      var rock = new T.Mesh(rgm, new T.MeshStandardMaterial({ color: 0x4a3a28, roughness: 0.95, metalness: 0.02 }));
      rock.position.set(Math.cos(ang) * dist, 0.05, Math.sin(ang) * dist - 1.0);
      rock.rotation.set(fbm(q2, 1) * 1.2, fbm(q2, 2) * 3.1, fbm(q2, 3) * 0.9);
      sc.add(rock);
    }

    var rg = new T.RingGeometry(0.1, 0.16, 64);
    rg.rotateX(-Math.PI / 2);
    st.rings = [];
    for (var k = 0; k < 3; k++) {
      var rr = new T.Mesh(rg, new T.MeshBasicMaterial({ color: 0xffcf92, transparent: true, opacity: 0, side: T.DoubleSide, depthWrite: false }));
      rr.position.y = -0.02; rr.scale.setScalar(0.2);
      sc.add(rr); st.rings.push(rr);
    }
  }

  function frame(now) {
    if (!st.open) return;
    var t = st.fixed != null ? st.fixed : (now - st.t0) / 1000;
    render(t);
    st.raf = requestAnimationFrame(frame);
  }

  function render(t) {
    var w = st.water;
    if (!w) return;
    w.material.uniforms.uT.value = t;
    st.cam.position.x = Math.sin(t * 0.10) * 0.45;
    st.cam.position.y = 1.15 + Math.sin(t * 0.17) * 0.05;
    st.cam.lookAt(0, -0.10 + Math.sin(t * 0.13) * 0.02, -2.4);

    var fall = 1.35, sink = 3.6, s = st.stone;
    if (t < fall) {
      var k = t / fall;
      s.position.y = 1.85 - 1.85 * k * k;
      s.rotation.x = k * 2.2; s.rotation.z = k * 1.4;
      s.visible = true;
      st.rings.forEach(function (r) { r.material.opacity = 0; });
    } else {
      s.visible = t < sink;
      if (t < sink) { var k2 = (t - fall) / (sink - fall); s.position.y = -0.05 - k2 * 1.6; }
      var sp2 = t - fall;
      st.rings.forEach(function (r, i) {
        var tt = sp2 - i * 0.42;
        if (tt < 0) { r.material.opacity = 0; return; }
        r.scale.setScalar(0.2 + tt * 1.5);
        r.material.opacity = Math.max(0, 0.55 - tt * 0.42);
      });
      if (t > sink + 3.2) st.t0 = performance.now() - fall * 1000;
    }
    st.r.render(st.sc, st.cam);
  }

  function buildDom() {
    if (st.el) return st.el;
    css();
    var d = document.createElement('section');
    d.id = 'ttview';
    d.setAttribute('aria-label', 'موديل بحر كراكن');
    d.innerHTML = '<canvas id="ttcv"></canvas>'
      + '<div class="tt-load" id="tt-load">بجهّز الموديل…</div>'
      + '<div class="tt-top"><div class="tt-ttl"><b>بحر كراكن</b>حجر في بحيرة ميثان على تيتان</div>'
      + '<button class="tt-x" id="tt-x" type="button" aria-label="إغلاق">\u2715</button></div>'
      + '<div class="tt-tag">موديل ثلاثي الأبعاد \u00b7 جيومتري</div>'
      + '<div class="tt-bot"><div class="tt-cap" id="tt-cap"></div>'
      + '<div class="tt-acts"><button class="vc-b main" id="tt-claim" type="button">خد الإنجاز</button>'
      + '<button class="vc-b" id="tt-play" type="button">الفيديو</button>'
      + '<a class="vc-b" id="tt-src" href="#" target="_blank" rel="noopener" style="display:none">المصدر العلمي</a></div></div>';
    document.body.appendChild(d);
    st.el = d;
    d.querySelector('#tt-x').onclick = close;
    d.querySelector('#tt-play').onclick = function () {
      var t = st.tre; close();
      if (t && window.LBTR && window.LBTR.play) window.LBTR.play(t.videoId);
    };
    d.querySelector('#tt-claim').onclick = function () {
      if (!st.tre || !window.LBTR) return;
      window.LBTR.setCur(st.tre); window.LBTR.claim(); paintClaim();
    };
    return d;
  }

  function paintClaim() {
    var b = document.getElementById('tt-claim'); if (!b) return;
    var t = st.tre;
    var done = !!(t && window.LBTR && window.LBTR.ach() && window.LBTR.ach()[t.achievement.id]);
    b.textContent = done ? 'الإنجاز معاك \u2713' : 'خد الإنجاز';
    b.className = 'vc-b' + (done ? ' done' : ' main');
  }

  function open(tre) {
    st.tre = tre;
    buildDom();
    document.body.classList.add('ttopen');
    st.open = true;
    var cap = document.getElementById('tt-cap');
    if (cap) cap.textContent = tre && tre.quote ? ('\u00ab' + tre.quote + '\u00bb') : '';
    var src = document.getElementById('tt-src');
    if (src) {
      var su = tre && tre.place_source && /^https:\/\//.test(tre.place_source.url) ? tre.place_source.url : '';
      if (su) { src.href = su; src.style.display = ''; } else { src.style.display = 'none'; }
    }
    paintClaim();
    var load = document.getElementById('tt-load');
    setTimeout(function () {
      try { if (!st.r) build(); } catch (e) { console.error(e); }
      if (load) load.style.display = 'none';
      st.t0 = performance.now();
      st.fixed = null;
      cancelAnimationFrame(st.raf);
      st.raf = requestAnimationFrame(frame);
    }, 60);
  }

  function close() {
    st.open = false;
    cancelAnimationFrame(st.raf);
    document.body.classList.remove('ttopen');
    if (window.LBTR && window.LBTR.renderCab) window.LBTR.renderCab();
  }

  window.open_titan = open;
  window.closeTitan = close;
  window.__ttSetTime = function (t) { st.fixed = t; render(t); };

  window.addEventListener('resize', function () {
    if (!st.open || !st.r) return;
    var cv = document.getElementById('ttcv');
    st.r.setSize(cv.clientWidth, cv.clientHeight, false);
    st.cam.aspect = cv.clientWidth / cv.clientHeight;
    st.cam.updateProjectionMatrix();
    render(st.fixed != null ? st.fixed : 0);
  });
})();
