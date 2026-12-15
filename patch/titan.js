/*
 * Copyright (c) 2026 OMEGA Song (أوميجا سونج). All rights reserved.
 * This file is part of LampBook, proprietary software.
 * Copying, modification or distribution without written permission is prohibited.
 * See the LICENSE file in the repository root. Contact: omegasong9@gmail.com
 */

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


  function stars(sc) {
    var g = new T.BufferGeometry(), a = [];
    for (var i = 0; i < 700; i++) {
      var th = fbm(i * 0.7, 1.3) * 6.2832, ph = Math.acos(1 - 2 * fbm(i * 1.9, 4.1));
      var r = 26 + fbm(i * 2.3, 7.7) * 22;
      a.push(Math.sin(ph) * Math.cos(th) * r, Math.cos(ph) * r, Math.sin(ph) * Math.sin(th) * r);
    }
    g.setAttribute('position', new T.Float32BufferAttribute(a, 3));
    sc.add(new T.Points(g, new T.PointsMaterial({ color: 0xf3e4c4, size: 0.13, sizeAttenuation: true, transparent: true, opacity: 0.85 })));
  }

  var MODELS = {};

  MODELS.titan = { title: 'بحر كراكن', sub: 'حجر في بحيرة ميثان على تيتان' };

  /* ===== عطارد: كورة رمادية بفوهات (فريم الفيديو F_4apzu10aI @0:07) ===== */

  /* ===== الشمعة على القمر: شمعة ودخان في فضاء + الأرض (فريم M11RcyMeX2s @0:08) ===== */
  MODELS.candle = {
    title: 'الشمعة على القمر', sub: 'لهب صغير ودخان يتصاعد — مفيش هواء يحترق',
    build: function (sc, st) {
      sc.fog = null;
      if (st.hemi) { st.hemi.color.setHex(0x2a3444); st.hemi.groundColor.setHex(0x0a0a0c); st.hemi.intensity = 0.45; }
      if (st.sun) { st.sun.color.setHex(0xbcc8dc); st.sun.intensity = 0.55; st.sun.position.set(-4, 6, 5); }
      var ground = new T.Mesh(new T.PlaneGeometry(30, 30),
        new T.MeshStandardMaterial({ color: 0x2b2b2e, roughness: 1, metalness: 0 }));
      ground.rotation.x = -Math.PI / 2; ground.position.y = -1.25; sc.add(ground);
      sc.add(new T.AmbientLight(0xffffff, 1.05));
      var body = new T.Mesh(new T.CylinderGeometry(0.44, 0.44, 2.1, 48, 1, false),
        new T.MeshStandardMaterial({ color: 0xf6ecd6, roughness: 0.9, metalness: 0 }));
      body.position.y = -0.2; sc.add(body);
      var wick = new T.Mesh(new T.CylinderGeometry(0.022, 0.022, 0.16, 8),
        new T.MeshStandardMaterial({ color: 0x2a2118, roughness: 1 }));
      wick.position.y = 0.92; sc.add(wick);
      var flame = new T.Mesh(new T.SphereGeometry(0.058, 18, 14),
        new T.MeshBasicMaterial({ color: 0xff8a1e }));
      flame.position.y = 1.03; flame.scale.set(1, 1.32, 1); sc.add(flame);
      var fcore = new T.Mesh(new T.SphereGeometry(0.032, 14, 10),
        new T.MeshBasicMaterial({ color: 0xffe6a8 }));
      fcore.position.y = 1.02; fcore.scale.set(1, 1.35, 1); sc.add(fcore); st.fcore = fcore;
      var fglow = new T.Mesh(new T.SphereGeometry(0.105, 16, 12),
        new T.MeshBasicMaterial({ color: 0xff8a24, transparent: true, opacity: 0.14 }));
      fglow.position.y = 1.03; sc.add(fglow);
      var pl = new T.PointLight(0xff9a3c, 2.2, 9, 2); pl.position.set(0, 1.05, 0.25); sc.add(pl);
      st.flame = flame; st.fglow = fglow; st.pl = pl;
      // دخان
      var N = 120, pos = new Float32Array(N * 3), seed = [];
      for (var i = 0; i < N; i++) { seed.push([Math.random(), Math.random(), Math.random()]); pos[i * 3] = 0; pos[i * 3 + 1] = 1.1; pos[i * 3 + 2] = 0; }
      var sg = new T.BufferGeometry(); sg.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
      var smc = document.createElement('canvas'); smc.width = smc.height = 64;
      var smx = smc.getContext('2d');
      var smg = smx.createRadialGradient(32, 32, 1, 32, 32, 31);
      smg.addColorStop(0, 'rgba(210,210,210,0.95)');
      smg.addColorStop(0.55, 'rgba(170,170,170,0.45)');
      smg.addColorStop(1, 'rgba(150,150,150,0)');
      smx.fillStyle = smg; smx.fillRect(0, 0, 64, 64);
      var smt = new T.CanvasTexture(smc);
      var smoke = new T.Points(sg, new T.PointsMaterial({ map: smt, color: 0xb8b8b8, size: 0.20, sizeAttenuation: true, transparent: true, opacity: 0.22, depthWrite: false }));
      sc.add(smoke); st.smoke = smoke; st.smokeSeed = seed;
      var earth = new T.Mesh(new T.SphereGeometry(0.42, 40, 28),
        new T.MeshStandardMaterial({ color: 0x2f6bb0, emissive: 0x14375e, emissiveIntensity: 0.9, roughness: 1 }));
      earth.position.set(3.3, 2.2, -13.5); sc.add(earth); st.earth = earth;
      stars(sc);
    },
    tick: function (t, st) {
      var f = 1 + Math.sin(t * 9.1) * 0.06 + Math.sin(t * 17.3) * 0.03;
      if (st.flame) { st.flame.scale.set(f, f * 1.32, f); }
      if (st.fcore) { st.fcore.scale.set(f, f * 1.35, f); }
      if (st.fglow) { st.fglow.scale.setScalar(1 + Math.sin(t * 7.7) * 0.06); }
      if (st.pl) { st.pl.intensity = 2.1 + Math.sin(t * 11.3) * 0.35; }
      if (st.smoke) {
        var a = st.smoke.geometry.attributes.position, arr = a.array, N = arr.length / 3;
        for (var i = 0; i < N; i++) {
          var sd = st.smokeSeed[i];
          var life = (t * 0.22 + sd[0]) % 1;
          arr[i * 3] = Math.sin(life * 6.0 + sd[1] * 6.28) * 0.16 * life + (sd[1] - 0.5) * 0.05;
          arr[i * 3 + 1] = 1.14 + life * 2.5;
          arr[i * 3 + 2] = Math.cos(life * 5.0 + sd[2] * 6.28) * 0.14 * life;
        }
        a.needsUpdate = true;
        st.smoke.material.opacity = 0.24;
      }
      if (st.earth) st.earth.rotation.y = t * 0.05;
      st.cam.position.set(0, 0.05, 5.4);
      st.cam.lookAt(0, 0.55, 0);
    }
  };


  /* ===== البقعة الشمسية: سطح الشمس الذهبي ببقع غامقة (فريم NHK7f1Yj_pA @0:08) ===== */
  MODELS.spots = {
    title: 'البقعة الشمسية', sub: 'بقعة غامقة على سطح الشمس — غاز بارد ومجالات مغناطيسية',
    build: function (sc, st) {
      sc.fog = null;
      if (st.hemi) { st.hemi.intensity = 0.0; }
      if (st.sun) { st.sun.intensity = 0.0; }
      var uni = { uT: { value: 0 } };
      var mat = new T.ShaderMaterial({
        uniforms: uni,
        vertexShader: [
          'varying vec2 vUv; varying vec3 vN;',
          'void main(){ vUv = uv; vN = normalize(normalMatrix * normal);',
          '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }'
        ].join('\n'),
        fragmentShader: [
          'precision highp float;',
          'varying vec2 vUv; varying vec3 vN; uniform float uT;',
          'float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }',
          'float vn(vec2 p){',
          '  vec2 i = floor(p), f = fract(p);',
          '  vec2 u = f * f * (3.0 - 2.0 * f);',
          '  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),',
          '             mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);',
          '}',
          'float fbm(vec2 p){ float v = 0.0, a = 0.5;',
          '  for (int k = 0; k < 5; k++) { v += a * vn(p); p *= 2.03; a *= 0.5; } return v; }',
          'void main(){',
          '  vec2 q = vUv * vec2(26.0, 13.0);',
          '  float n1 = fbm(q + vec2(uT * 0.05, uT * 0.03));',
          '  float n2 = fbm(q * 3.1 - vec2(uT * 0.09, uT * 0.02));',
          '  float n3 = fbm(vUv * vec2(120.0, 60.0) + vec2(uT * 0.03, 0.0));',
          '  float f = n1 * 0.40 + n2 * 0.34 + n3 * 0.36;',
          '  float grain = smoothstep(0.34, 0.74, f);',
          '  vec3 col = mix(vec3(0.13, 0.02, 0.0), vec3(0.85, 0.40, 0.03), grain);',
          '  col = mix(col, vec3(1.0, 0.86, 0.50), smoothstep(0.62, 0.94, f) * 0.9);',
          '  col = mix(col, vec3(0.06, 0.01, 0.0), smoothstep(0.40, 0.12, f) * 0.75);',
          '  vec2 sv = vN.xy;',
          '  vec3 spots[3];',
          '  spots[0] = vec3(0.30, -0.26, 0.135);',
          '  spots[1] = vec3(0.10, 0.06, 0.062);',
          '  spots[2] = vec3(-0.46, 0.30, 0.075);',
          '  for (int s = 0; s < 3; s++) {',
          '    vec2 dv = sv - spots[s].xy;',
          '    float ang = atan(dv.y, dv.x);',
          '    float rr = spots[s].z * (1.0 + 0.09 * sin(ang * 3.0 + 1.0) + 0.06 * sin(ang * 5.0 + 2.0) + 0.04 * sin(ang * 9.0 + 5.0));',
          '    float d = length(dv) / rr;',
          '    float streak = 0.60 + 0.40 * sin(ang * 21.0 + f * 7.0);',
          '    float core = 1.0 - smoothstep(0.40, 0.60, d);',
          '    float pen = (1.0 - smoothstep(0.60, 1.0, d)) * (1.0 - core);',
          '    col *= (1.0 - core * 0.92);',
          '    col = mix(col, vec3(0.16, 0.05, 0.01) * streak, pen * 0.80);',
          '    float fac = smoothstep(1.0, 1.14, d) * (1.0 - smoothstep(1.14, 1.45, d));',
          '    col += vec3(1.0, 0.80, 0.34) * fac * 0.45;',
          '  }',
          '  float fd = length(sv - vec2(0.02, 0.20));',
          '  col += vec3(1.0, 0.97, 0.85) * exp(-fd * 34.0) * 1.9;',
          '  col += vec3(1.0, 0.74, 0.30) * exp(-fd * 8.0) * 0.40;',
          '  gl_FragColor = vec4(col, 1.0);',
          '}'
        ].join('\n')
      });
      var sun = new T.Mesh(new T.SphereGeometry(5, 64, 48), mat);
      sc.add(sun);
      st.spotsUni = uni;
    },
    tick: function (t, st) {
      if (st.spotsUni) st.spotsUni.uT.value = t;
      st.cam.position.set(0.5, 0.7, 10.6);
      st.cam.lookAt(0, 0, 0);
    }
  };

  /* ===== الأوكسجين في قاع المحيط: قبة قنديل مضيئة فوق قاع بعقيدات معدنية (فريم WwBK6ie6Hok @0:25) ===== */
  MODELS.oxygen = {
    title: 'أوكسجين من القاع', sub: 'عقيدات معدنية على القاع بتطلّع أوكسجين في الضلمة',
    build: function (sc, st) {
      sc.fog = new T.Fog(0x03101f, 8, 26);
      if (st.hemi) { st.hemi.color.setHex(0x2f6f9e); st.hemi.groundColor.setHex(0x081a26); st.hemi.intensity = 0.55; }
      if (st.sun) { st.sun.color.setHex(0x3f7fb8); st.sun.intensity = 0.35; st.sun.position.set(-3, 7, 4); }
      var seed = 33; function rnd() { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; }
      // القاع والعقيدات
      var floorMat = new T.MeshStandardMaterial({ color: 0x14303d, roughness: 0.95, metalness: 0.1 });
      var fl = new T.Mesh(new T.PlaneGeometry(44, 44), floorMat);
      fl.rotation.x = -Math.PI / 2; fl.position.y = -2.6; sc.add(fl);
      var nodMat = new T.MeshStandardMaterial({ color: 0x2a2f36, roughness: 0.35, metalness: 0.9 });
      var nodGeo = new T.SphereGeometry(0.075, 8, 6);
      var i, x, z;
      for (i = 0; i < 150; i++) {
        x = (rnd() - 0.5) * 17; z = (rnd() - 0.5) * 17;
        var n = new T.Mesh(nodGeo, nodMat);
        n.position.set(x, -2.6 + 0.055 * rnd(), z);
        var ss = 0.6 + rnd() * 0.9; n.scale.set(ss, ss * 0.72, ss);
        sc.add(n);
      }
      var BX = -0.30, BY = 0.80, BR = 1.30;
      // القبة: نص كورة مفتوحة من تحت
      var bellMat = new T.MeshPhongMaterial({
        color: 0xd2ecff, emissive: 0x74c4f6, emissiveIntensity: 0.95,
        transparent: true, opacity: 0.30, shininess: 90, side: T.DoubleSide, depthWrite: false
      });
      var bell = new T.Mesh(new T.SphereGeometry(BR, 36, 22, 0, Math.PI * 2, 0, Math.PI * 0.5), bellMat);
      bell.position.set(BX, BY, 0); bell.scale.set(1, 0.92, 1); sc.add(bell);
      // حرف القبة: حلقة رفيعة
      var rimMat = new T.MeshBasicMaterial({ color: 0xcdeeff, transparent: true, opacity: 0.45, side: T.DoubleSide });
      var rim = new T.Mesh(new T.TorusGeometry(BR, 0.022, 8, 48), rimMat);
      rim.rotation.x = Math.PI / 2; rim.position.set(BX, BY, 0); sc.add(rim);
      // ضوء من جوه القبة
      var inLight = new T.PointLight(0xa8e0ff, 2.6, 8.5, 2);
      inLight.position.set(BX, BY - 0.18, 0); sc.add(inLight);
      var gc = document.createElement('canvas'); gc.width = gc.height = 128;
      var gx = gc.getContext('2d');
      var gg = gx.createRadialGradient(64, 64, 3, 64, 64, 63);
      gg.addColorStop(0, 'rgba(175,225,255,0.9)');
      gg.addColorStop(0.45, 'rgba(90,175,235,0.28)');
      gg.addColorStop(1, 'rgba(40,90,150,0)');
      gx.fillStyle = gg; gx.fillRect(0, 0, 128, 128);
      var halo = new T.Sprite(new T.SpriteMaterial({ map: new T.CanvasTexture(gc), transparent: true, blending: T.AdditiveBlending, depthWrite: false }));
      halo.scale.set(4.2, 4.2, 1); halo.position.set(BX, BY + 0.15, -0.2); sc.add(halo);
      // لوامس من حرف القبة: تطلع لبرّه شوية وبعدين تنزل
      var tenMat = new T.LineBasicMaterial({ color: 0xd8eeff, transparent: true, opacity: 0.48 });
      var k;
      for (i = 0; i < 24; i++) {
        var ang = (i / 24) * Math.PI * 2 + rnd() * 0.12;
        var len = 2.3 + rnd() * 1.4;
        var out = 0.30 + rnd() * 0.35;
        var pts = [];
        for (k = 0; k <= 14; k++) {
          var f = k / 14;
          var rad = BR + (0.35 + out) * Math.sin(Math.min(1, f * 2.2) * Math.PI * 0.55) - 0.18 * f;
          var sway = Math.sin(f * 3.1 + i * 1.6) * 0.16 * f;
          pts.push(new T.Vector3(
            BX + Math.cos(ang) * (rad + sway),
            BY - Math.pow(f, 1.12) * len,
            Math.sin(ang) * (rad + sway)
          ));
        }
        sc.add(new T.Line(new T.BufferGeometry().setFromPoints(pts), tenMat));
      }
      // جزيئات
      var pp = [];
      for (i = 0; i < 240; i++) pp.push((rnd() - 0.5) * 18, (rnd() - 0.2) * 12, (rnd() - 0.5) * 16);
      var pg = new T.BufferGeometry();
      pg.setAttribute('position', new T.Float32BufferAttribute(pp, 3));
      sc.add(new T.Points(pg, new T.PointsMaterial({ color: 0x9fd0ee, size: 0.05, transparent: true, opacity: 0.5 })));
      st.oxyBell = bell; st.oxyHalo = halo;
    },
    tick: function (t, st) {
      var bob = Math.sin(t * 0.9) * 0.09;
      if (st.oxyBell) {
        st.oxyBell.position.y = 0.80 + bob;
        st.oxyBell.scale.set(1 + Math.sin(t * 1.6) * 0.035, 0.92 - Math.sin(t * 1.6) * 0.05, 1 + Math.sin(t * 1.6) * 0.035);
      }
      if (st.oxyHalo) st.oxyHalo.position.y = 0.95 + bob;
      st.cam.position.set(0.2, 0.30, 6.5);
      st.cam.lookAt(-0.2, -0.35, 0);
    }
  };

  /* ===== أوروبا: سهل جليد واسع، شق عميق متعرّج شاقّه، والكاميرا عالية بميل ~٤٠° (فريم Q7V__LGJ3zA) ===== */
  MODELS.europa = {
    title: 'أوروبا', sub: 'صدع في جليد الماء — الأوكسجين بيطلع من تفكيكه',
    build: function (sc, st) {
      sc.fog = new T.Fog(0xa8cbe4, 24, 68);
      if (st.hemi) { st.hemi.color.setHex(0xd6ecfa); st.hemi.groundColor.setHex(0x0a1822); st.hemi.intensity = 0.5; }
      if (st.sun) { st.sun.color.setHex(0xfff8ec); st.sun.intensity = 2.3; st.sun.position.set(-9, 8, -12); }
      var seed = 7; function rnd() { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; }
      // نسيج السهل: جليد أبيض بتشققات رفيعة
      var cA = document.createElement('canvas'); cA.width = cA.height = 512;
      var ga = cA.getContext('2d');
      ga.fillStyle = '#bcdcef'; ga.fillRect(0, 0, 512, 512);
      var i, x, y, rr, grd;
      for (i = 0; i < 260; i++) {
        x = rnd() * 512; y = rnd() * 512; rr = 14 + rnd() * 90;
        grd = ga.createRadialGradient(x, y, rr * 0.1, x, y, rr);
        grd.addColorStop(0, rnd() > 0.4 ? 'rgba(255,255,255,0.85)' : 'rgba(150,196,220,0.55)');
        grd.addColorStop(1, 'rgba(200,228,240,0)');
        ga.fillStyle = grd; ga.beginPath(); ga.arc(x, y, rr, 0, 6.2832); ga.fill();
      }
      for (i = 0; i < 190; i++) {
        x = rnd() * 512; y = rnd() * 512;
        ga.strokeStyle = rnd() > 0.45 ? 'rgba(255,255,255,0.9)' : 'rgba(120,168,196,0.6)';
        ga.lineWidth = 0.5 + rnd() * 1.6;
        ga.beginPath(); ga.moveTo(x, y);
        var px = x, py = y;
        for (var k = 0; k < 5; k++) { px += (rnd() - 0.5) * 80; py += (rnd() - 0.5) * 80; ga.lineTo(px, py); }
        ga.stroke();
      }
      var texA = new T.CanvasTexture(cA);
      texA.wrapS = texA.wrapT = T.RepeatWrapping;
      var plainMat = new T.MeshStandardMaterial({ map: texA, color: 0x9dc9e8, roughness: 0.62, metalness: 0.02, side: T.DoubleSide });
      // نسيج الحيطة: فاتح فوق وغامق تحت
      var cB = document.createElement('canvas'); cB.width = 8; cB.height = 128;
      var gb = cB.getContext('2d');
      var lg = gb.createLinearGradient(0, 0, 0, 128);
      lg.addColorStop(0, '#ffffff'); lg.addColorStop(0.16, '#c3e2f7');
      lg.addColorStop(0.55, '#3f7ba0'); lg.addColorStop(1, '#0d2b3e');
      gb.fillStyle = lg; gb.fillRect(0, 0, 8, 128);
      var texB = new T.CanvasTexture(cB);
      var wallMat = new T.MeshStandardMaterial({ map: texB, color: 0xffffff, roughness: 0.8, metalness: 0.0, side: T.DoubleSide });
      // مسار الشق
      var N = 104, Z0 = 9.5, DZ = 0.5, DEP = 2.4, E = [];
      for (i = 0; i <= N; i++) {
        var z = Z0 - i * DZ;
        var xc = Math.sin(i * 0.055) * 1.5 + Math.sin(i * 0.23) * 0.4 + Math.sin(i * 0.71) * 0.14;
        var hw = (1.0 + Math.sin(i * 0.47) * 0.22 + Math.sin(i * 1.31) * 0.1) * (0.42 + 0.58 * Math.min(1, i / 10));
        E.push({ z: z, xl: xc - hw, xr: xc + hw, xlb: xc - hw + 0.4, xrb: xc + hw - 0.4 });
      }
      // السهل الشمال واليمين كشرايط بتوصل لحواف الشق
      function ribbon(xFrom, xTo, fromLeft) {
        var pp = [], ii = [], uv = [];
        for (var m = 0; m <= N; m++) {
          var q = E[m], xa = fromLeft ? xFrom : q.xr, xb = fromLeft ? q.xl : xTo;
          if (!fromLeft) { xa = q.xr; xb = xTo; }
          pp.push(xa, 0, q.z, xb, 0, q.z);
          uv.push(xa / 6, q.z / 6, xb / 6, q.z / 6);
          if (m > 0) { var b = (m - 1) * 2; ii.push(b, b + 2, b + 1, b + 1, b + 2, b + 3); }
        }
        var gg = new T.BufferGeometry();
        gg.setAttribute('position', new T.Float32BufferAttribute(pp, 3));
        gg.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
        gg.setIndex(ii); gg.computeVertexNormals();
        return new T.Mesh(gg, plainMat);
      }
      sc.add(ribbon(-45, 0, true));
      sc.add(ribbon(0, 45, false));
      // الحيطة الشمال
      function wall(leftSide) {
        var pp = [], ii = [], uv = [];
        for (var m = 0; m <= N; m++) {
          var q = E[m];
          var xt = leftSide ? q.xl : q.xr, xb2 = leftSide ? q.xlb : q.xrb;
          pp.push(xt, 0, q.z, xb2, -DEP, q.z);
          uv.push(0, 1, 1, 0);
          if (m > 0) { var b = (m - 1) * 2; ii.push(b, b + 2, b + 1, b + 1, b + 2, b + 3); }
        }
        var gg = new T.BufferGeometry();
        gg.setAttribute('position', new T.Float32BufferAttribute(pp, 3));
        gg.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
        gg.setIndex(ii); gg.computeVertexNormals();
        return new T.Mesh(gg, wallMat);
      }
      sc.add(wall(true)); sc.add(wall(false));
      // قاع الشق أسود
      var fp = [], fi = [];
      for (i = 0; i <= N; i++) {
        var q3 = E[i];
        fp.push(q3.xlb, -DEP, q3.z, q3.xrb, -DEP, q3.z);
        if (i > 0) { var b3 = (i - 1) * 2; fi.push(b3, b3 + 2, b3 + 1, b3 + 1, b3 + 2, b3 + 3); }
      }
      var rp = [], ri = [];
      for (i = 0; i <= N; i++) {
        var q4 = E[i];
        rp.push(q4.xl - 0.16, 0.03, q4.z, q4.xl, 0.03, q4.z);
        rp.push(q4.xr, 0.03, q4.z, q4.xr + 0.16, 0.03, q4.z);
        if (i > 0) {
          var b5 = (i - 1) * 4;
          ri.push(b5, b5 + 4, b5 + 1, b5 + 1, b5 + 4, b5 + 5);
          ri.push(b5 + 2, b5 + 6, b5 + 3, b5 + 3, b5 + 6, b5 + 7);
        }
      }
      var rg = new T.BufferGeometry();
      rg.setAttribute('position', new T.Float32BufferAttribute(rp, 3));
      rg.setIndex(ri); rg.computeVertexNormals();
      sc.add(new T.Mesh(rg, new T.MeshBasicMaterial({ color: 0xffffff, side: T.DoubleSide, transparent: true, opacity: 0.9 })));
      var fg = new T.BufferGeometry();
      fg.setAttribute('position', new T.Float32BufferAttribute(fp, 3));
      fg.setIndex(fi); fg.computeVertexNormals();
      sc.add(new T.Mesh(fg, new T.MeshBasicMaterial({ color: 0x0a2233, side: T.DoubleSide })));
    },
    tick: function (t, st) {
      st.cam.position.set(0.5, 11.0, 10.0);
      st.cam.lookAt(0, -1.0, -8.0);
    }
  };

  MODELS.mercury = {
    title: 'فوهات القطبين', sub: 'على عطارد — نهار ٤٣٠ درجة وليل ١٨٠ تحت الصفر',
    build: function (sc, st) {
      sc.fog = null;
      if (st.hemi) { st.hemi.color.setHex(0xc8d0da); st.hemi.groundColor.setHex(0x1a1a1e); st.hemi.intensity = 0.62; }
      if (st.sun) { st.sun.color.setHex(0xffffff); st.sun.intensity = 1.15; st.sun.position.set(-6, 3.0, 8); }
      // ضوء تعبئة من ناحية الكاميرا عشان الكوكب يبان مضيء بالكامل زي الفريم
      if (!st._fill) {
        st._fill = new T.DirectionalLight(0xffffff, 0.55);
        st._fill.position.set(4, 2, 9);
        sc.add(st._fill);
      }
      var cv2 = document.createElement('canvas'); cv2.width = 1024; cv2.height = 512;
      var g = cv2.getContext('2d');
      var seed = 1337; function rnd() { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; }
      g.fillStyle = '#4f4f4a'; g.fillRect(0, 0, 1024, 512);
      var i, x, y, rr, grd, dark;
      for (i = 0; i < 60; i++) {
        x = rnd() * 1024; y = rnd() * 512; rr = 30 + rnd() * 120;
        dark = rnd() > 0.5;
        grd = g.createRadialGradient(x, y, rr * 0.1, x, y, rr);
        grd.addColorStop(0, dark ? 'rgba(44,44,42,0.45)' : 'rgba(128,128,120,0.28)');
        grd.addColorStop(1, 'rgba(100,100,96,0)');
        g.fillStyle = grd; g.beginPath(); g.arc(x, y, rr, 0, 6.2832); g.fill();
      }
      for (i = 0; i < 520; i++) {
        x = rnd() * 1024; y = rnd() * 512;
        rr = 4 + Math.pow(rnd(), 2.4) * 46;
        grd = g.createRadialGradient(x, y, rr * 0.05, x, y, rr);
        grd.addColorStop(0, 'rgba(38,38,36,0.62)');
        grd.addColorStop(0.62, 'rgba(76,76,72,0.42)');
        grd.addColorStop(0.92, 'rgba(148,148,140,0.26)');
        grd.addColorStop(1, 'rgba(120,120,114,0)');
        g.fillStyle = grd; g.beginPath(); g.arc(x, y, rr, 0, 6.2832); g.fill();
      }
      for (i = 0; i < 3200; i++) {
        x = rnd() * 1024; y = rnd() * 512; rr = 0.6 + rnd() * 3;
        g.beginPath(); g.arc(x, y, rr, 0, 6.2832); g.fillStyle = 'rgba(56,56,53,0.5)'; g.fill();
      }
      // ألوان محسّنة (زي خريطة ناسا في الفيديو — مش ألوان العين)
      for (i = 0; i < 90; i++) {
        x = rnd() * 1024; y = rnd() * 512; rr = 40 + rnd() * 150;
        var blue = rnd() > 0.45;
        grd = g.createRadialGradient(x, y, rr * 0.05, x, y, rr);
        grd.addColorStop(0, blue ? 'rgba(64,84,150,0.20)' : 'rgba(196,158,96,0.20)');
        grd.addColorStop(1, 'rgba(120,120,120,0)');
        g.fillStyle = grd; g.beginPath(); g.arc(x, y, rr, 0, 6.2832); g.fill();
      }
      var tex = new T.CanvasTexture(cv2);
      var globe = new T.Mesh(new T.SphereGeometry(1, 96, 64),
        new T.MeshStandardMaterial({ map: tex, roughness: 1, metalness: 0, color: 0x8e8e8a }));
      sc.add(globe); st.globe = globe;
      stars(sc);
    },
    tick: function (t, st) {
      st.globe.rotation.y = t * 0.09;
      st.cam.position.set(0, 0, 4.1);
      st.cam.lookAt(0, 0, 0);
    }
  };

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
    // الفضاء أسود زي الفيديو

    st.hemi = new T.HemisphereLight(0xffc98a, 0x241408, 1.15);
    sc.add(st.hemi);
    var sun = new T.DirectionalLight(0xffb066, 1.5);
    sun.position.set(-14, 5, -16);
    sc.add(sun);
    st.sun = sun;

    if ((st.model || 'titan') === 'titan') {
    /* ===== تيتان زي الفيديو: كورة بضباب برتقالي بتدور ===== */
    var GLOBE_FRAG = [
      'precision highp float;',
      'varying vec3 vN; varying vec3 vP; varying vec3 vV;',
      'uniform float uT;',
      'void main(){',
      '  vec3 N = normalize(vN);',
      '  vec3 V = normalize(vV);',
      '  vec3 L = normalize(vec3(-0.55, 0.18, 0.82));',            // الشمس من قدّام شوية
      '  float lam = clamp(dot(N, L), 0.0, 1.0);',
      '  float fres = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 2.6);',  // حافة الضباب
      '  float band = 0.5 + 0.5 * sin(vP.y * 5.0 + vP.x * 1.7);',     // تدرّجات خفيفة
      '  vec3 surf = mix(vec3(0.86, 0.70, 0.34), vec3(0.97, 0.87, 0.55), band * 0.28);',
      '  vec3 haze = vec3(1.0, 0.90, 0.62);',                         // ضباب تيتان الفاتح
      '  vec3 col = mix(surf * (0.55 + 0.70 * lam), haze, clamp(fres * 0.95 + 0.10, 0.0, 0.85));',
      '  col += haze * pow(clamp(dot(N, V), 0.0, 1.0), 1.4) * 0.12;',
      '  float a = smoothstep(0.0, 0.34, dot(N, V));',                 // الحافة بتدوب في السواد
      '  gl_FragColor = vec4(col, a);',
      '}'
    ].join('\n');
    var GLOBE_VERT = [
      'varying vec3 vN; varying vec3 vP; varying vec3 vV;',
      'void main(){',
      '  vN = normalize(normalMatrix * normal);',
      '  vP = position;',
      '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
      '  vV = -mv.xyz;',
      '  gl_Position = projectionMatrix * mv;',
      '}'
    ].join('\n');
    var gs = new T.SphereGeometry(1.0, 96, 64);
    var gm = new T.ShaderMaterial({ uniforms: { uT: { value: 0 } }, vertexShader: GLOBE_VERT, fragmentShader: GLOBE_FRAG, transparent: true, depthWrite: false });
    var globe = new T.Mesh(gs, gm);
    // هالة واسعة بتدوب في السواد
    var gc = document.createElement('canvas'); gc.width = gc.height = 256;
    var gx = gc.getContext('2d');
    var gr = gx.createRadialGradient(128, 128, 40, 128, 128, 128);
    gr.addColorStop(0.00, 'rgba(255,226,150,0.55)');
    gr.addColorStop(0.45, 'rgba(255,196,96,0.26)');
    gr.addColorStop(0.75, 'rgba(255,170,60,0.09)');
    gr.addColorStop(1.00, 'rgba(255,160,50,0.0)');
    gx.fillStyle = gr; gx.fillRect(0, 0, 256, 256);
    var gt = new T.CanvasTexture(gc);
    var glow = new T.Sprite(new T.SpriteMaterial({ map: gt, transparent: true, blending: T.AdditiveBlending, depthWrite: false, depthTest: false }));
    glow.scale.set(3.9, 3.9, 1); glow.position.set(0, 0, -0.6);
    sc.add(glow);
    sc.add(globe);
    st.globe = globe;
    var sp2 = new T.BufferGeometry(), pp = [];
    for (var si = 0; si < 700; si++) {
      var th2 = fbm(si * 0.71, 1.3) * 6.2832, ph2 = Math.acos(1 - 2 * fbm(si * 1.9, 4.1));
      var rr3 = 30 + fbm(si * 2.3, 7.7) * 25;
      pp.push(Math.sin(ph2) * Math.cos(th2) * rr3, Math.cos(ph2) * rr3, Math.sin(ph2) * Math.sin(th2) * rr3);
    }
    sp2.setAttribute('position', new T.Float32BufferAttribute(pp, 3));
    sc.add(new T.Points(sp2, new T.PointsMaterial({ color: 0xf7e6c0, size: 0.22, sizeAttenuation: true, transparent: true, opacity: 0.9 })));

    // نجوم
    var sg2 = new T.BufferGeometry();
    var pts = [];
    for (var si = 0; si < 900; si++) {
      var th = fbm(si * 0.7, 1.3) * Math.PI * 2, ph = Math.acos(1 - 2 * fbm(si * 1.9, 4.1));
      var rr2 = 40 + fbm(si * 2.3, 7.7) * 20;
      pts.push(Math.sin(ph) * Math.cos(th) * rr2, Math.cos(ph) * rr2, Math.sin(ph) * Math.sin(th) * rr2);
    }
    sg2.setAttribute('position', new T.Float32BufferAttribute(pts, 3));
    sc.add(new T.Points(sg2, new T.PointsMaterial({ color: 0xf6e2b8, size: 0.16, sizeAttenuation: true, transparent: true, opacity: 0.85 })));
    } else if (MODELS[st.model]) {
      MODELS[st.model].build(sc, st);
    }
  }

  function frame(now) {
    if (!st.open) return;
    var t = st.fixed != null ? st.fixed : (now - st.t0) / 1000;
    render(t);
    st.raf = requestAnimationFrame(frame);
  }

  function render(t) {
    if (!st.sc || !st.r) return;
    var d = MODELS[st.model || 'titan'];
    if (d && d.tick) d.tick(t, st);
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
      + '<div class="tt-top"><div class="tt-ttl"><b id="tt-h">موديل</b><span id="tt-sub"></span></div>'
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
    st.model = (tre && tre.model) || 'titan';
    buildDom();
    var hd = document.getElementById('tt-h'), sb = document.getElementById('tt-sub');
    var df = MODELS[st.model] || MODELS.titan || {};
    if (hd) hd.textContent = df.title || 'موديل';
    if (sb) sb.textContent = df.sub || '';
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
  MODELS.sunspots = MODELS.spots;          // نفس الموديل باسمين: spots و sunspots
  window.open_sunspots = open;
  ['mercury', 'candle', 'europa', 'spots', 'sunspots', 'oxygen'].forEach(function (m) { window['open_' + m] = open; });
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
