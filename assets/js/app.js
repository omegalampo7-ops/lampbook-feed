(function () {
  function arNum(n, dec, nogrp) {
    var d = (dec == null) ? 0 : dec;
    var str = Number(n).toFixed(d);
    var parts = str.split('.');
    if (!nogrp) parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, '\u066C');
    return parts.join('\u066B').replace(/[0-9]/g, function (c) { return '٠١٢٣٤٥٦٧٨٩'[+c]; });
  }
  function fromAr(str) {
    return String(str).replace(/[٠-٩]/g, function (c) { return '٠١٢٣٤٥٦٧٨٩'.indexOf(c); })
      .replace(/\u066B/g, '.').replace(/\u066C/g, '').replace(/[^0-9.]/g, '');
  }
  function ar(x) {
    return String(x).replace(/[0-9]/g, function (c) { return '٠١٢٣٤٥٦٧٨٩'[+c]; })
      .replace(/,/g, '٬').replace(/\./g, '٫');
  }
  var D = window.LB, BODIES = D.bodies, byId = {}, KM = 6371, AU_KM = 149597870.7;
  var sbEl = null;
  var audioCtx = null, musicGain = null, sfxGain = null, musicOn = false, musicMood = 0, musicLP = null;
  var padVoices = [], padChord = 0, padTimer = null;
  var CHORDS = [
    [220.00, 261.63, 329.63, 440.00],
    [174.61, 220.00, 261.63, 349.23],
    [261.63, 329.63, 392.00, 523.25],
    [196.00, 246.94, 293.66, 392.00]
  ];
  function makeReverb(ctx) {
    var len = Math.floor(ctx.sampleRate * 2.4);
    var buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (var ch = 0; ch < 2; ch++) {
      var d = buf.getChannelData(ch);
      for (var i2 = 0; i2 < len; i2++) {
        d[i2] = (Math.random() * 2 - 1) * Math.pow(1 - i2 / len, 2.6);
      }
    }
    var conv = ctx.createConvolver();
    conv.buffer = buf;
    return conv;
  }
  function initAudio() {
    if (audioCtx) return;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    audioCtx = new AC();
    var master = audioCtx.createGain();
    master.gain.value = 0.30;
    master.connect(audioCtx.destination);
    musicGain = audioCtx.createGain(); musicGain.gain.value = 0; musicGain.connect(master);
    sfxGain = audioCtx.createGain(); sfxGain.gain.value = 0.18; sfxGain.connect(master);
    var lp = audioCtx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 950; lp.Q.value = 0.6;
    musicLP = lp;
    var rev = makeReverb(audioCtx);
    var wet = audioCtx.createGain(); wet.gain.value = 0.35;
    lp.connect(musicGain);
    lp.connect(rev); rev.connect(wet); wet.connect(musicGain);
    padVoices = [];
    CHORDS[0].forEach(function (f) {
      [-4, 4].forEach(function (cents) {
        var o = audioCtx.createOscillator();
        o.type = 'sine';
        o.frequency.value = f;
        o.detune.value = cents;
        var g = audioCtx.createGain();
        g.gain.value = 0.055;
        o.connect(g); g.connect(lp);
        o.start();
        padVoices.push({ o: o, base: f, det: cents });
      });
    });
    padChord = 0;
  }
  function padStep() {
    if (!audioCtx) return;
    padChord = (padChord + 1) % CHORDS.length;
    var now = audioCtx.currentTime;
    var chord = CHORDS[padChord];
    padVoices.forEach(function (v, idx) {
      var target = chord[idx % chord.length];
      v.o.frequency.cancelScheduledValues(now);
      v.o.frequency.setValueAtTime(v.o.frequency.value, now);
      v.o.frequency.exponentialRampToValueAtTime(target, now + 2.2);
    });
  }
  function sfx(freq, dur) {
    if (!audioCtx || !musicOn) return;
    var o = audioCtx.createOscillator(), g = audioCtx.createGain();
    o.type = 'triangle'; o.frequency.value = freq;
    var t = audioCtx.currentTime;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.22, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(sfxGain); o.start(); o.stop(t + dur + 0.03);
  }
  BODIES.forEach(function (b, i) { byId[b.id] = b; b._m0 = i * 2.399; });

  var HIRES = { earth: 'tex4k/earth.jpg', mars: 'tex4k/mars.jpg', moon: 'tex4k/moon.jpg' };
  // relief strength per body as a fraction of drawn radius; the map itself is the height field (no invented texture)
  var BUMP = { mercury: 0.030, venus: 0.014, earth: 0.020, mars: 0.028, moon: 0.032,
               pluto: 0.030, ceres: 0.030 };  // rocky bodies only: bump on a gas-giant band map aliases into stripes
  var hiTex = {}, hiLoading = {};

  var stage = document.getElementById('stage'), cv = document.getElementById('gl');
  var chips = document.getElementById('chips'), bname = document.getElementById('bname'),
  sbEl = document.getElementById('scalebar');
      bmeta = document.getElementById('bmeta'), factsEl = document.getElementById('facts'),
      video = document.getElementById('video'), credits = document.getElementById('credits'),
      speedEl = document.getElementById('spd'), clockEl = document.getElementById('clock'),
      hint = document.getElementById('hint'), photo = document.getElementById('photo'),
      nogl = document.getElementById('nogl'), modeLabel = document.getElementById('modelabel'),
      spaceEl = document.getElementById('spaceview'), travelList = document.getElementById('travellist');

  var mode = 'simple';
  var renderer, scene, camera, sunLight, glow = null, starSphere = null, belt = null, saturnRing = null, ringMats = [], sunDisc = null, sunMat = null;
  var meshes = [], pivots = {}, orbitLines = [];
  var texBroken = false, texFail = [], texTest = null, lodFrame = 0, glBroken = false;
  var starPoints = null, starPos = [], sunMarker = null, cosmoSun = null, focusStar = null;
  var galSprites = [], galGlows = [], focusGal = null, glowTex = null, starLabels = [];
  var deepSprites = [], deepClouds = [], nebSprites = [], deepLabels = [], focusDeep = null, cmbMesh = null;
  var nebTexCache = {}, bhTex = null;
  var focusId = 'sun', simDays = 0, speed = 0.5, playing = true;
  var theta = 0.6, phi = 0.62, camR = 15, camRTarget = 15, userZoomed = false;
  var target = null, fly = null;

  function dispRadius(km) {
    if (mode === 'real') return 1.9 * (km / AU_KM);
    var r = 0.062 * Math.pow(km / KM, 0.32);
    return Math.min(km > 100000 ? 0.05 : 0.075, r);
  }
  function bodyRadius(b) {
    var r = dispRadius(b.radius_km);
    if (b.parent && byId[b.parent]) r = Math.min(r, dispRadius(byId[b.parent].radius_km) * 0.45);
    return r;
  }
  var compressed = false;
  function dispDist(au) {
    if (mode === 'real') return 1.9 * au;
    if (compressed) return 1.25 * Math.pow(au, 0.62);
    return au;
  }
  function fitDistance(radiusWorld) {
    var vf = camera.fov * Math.PI / 180;
    var hf = 2 * Math.atan(Math.tan(vf / 2) * camera.aspect);
    var half = Math.min(vf, hf) / 2;
    return radiusWorld / Math.tan(half) * 1.12;
  }
  function solarFit() {
    var maxA = 0;
    BODIES.forEach(function (b) { if (!b.parent && b.a && b.a < 35 && b.a > maxA) maxA = b.a; });
    var target = compressed ? dispDist(maxA) : dispDist(2.9);
    return fitDistance(target * 1.08);
  }
  var bodyTexCache = {};
  // قطب الكرة: صفوف التكستشر بتتقارب في نقطة، فالبلوبات بتطلع خطوط إشعاعية (نجمة).
  // بنخلّي الصفوف القطبية متساوية أفقيًا، فالقطب يبقى قرص ناعم دوّار التماثل.
  function polarSmooth(c, frac) {
    try {
      var g = c.getContext('2d'), w = c.width, h = c.height;
      var band = Math.max(3, Math.round(h * frac));
      var img = g.getImageData(0, 0, w, h), d = img.data;
      for (var side = 0; side < 2; side++) {
        for (var k = 0; k < band; k++) {
          var y = side ? (h - 1 - k) : k;
          var wgt = 1 - k / band;
          var rr = 0, gg = 0, bb = 0, x, i, j;
          for (x = 0; x < w; x++) { i = (y * w + x) * 4; rr += d[i]; gg += d[i + 1]; bb += d[i + 2]; }
          rr /= w; gg /= w; bb /= w;
          for (x = 0; x < w; x++) {
            j = (y * w + x) * 4;
            d[j] = d[j] * (1 - wgt) + rr * wgt;
            d[j + 1] = d[j + 1] * (1 - wgt) + gg * wgt;
            d[j + 2] = d[j + 2] * (1 - wgt) + bb * wgt;
          }
        }
      }
      g.putImageData(img, 0, 0);
    } catch (e) {}
  }
  function bodyTexture(col) {
    if (bodyTexCache[col]) return bodyTexCache[col];
    var c = document.createElement('canvas'); c.width = 256; c.height = 128;
    var x = c.getContext('2d');
    x.fillStyle = col; x.fillRect(0, 0, 256, 128);
    for (var i = 0; i < 900; i++) {
      var px = Math.random() * 256, py = Math.random() * 128, rr = 2 + Math.random() * 9;
      var a = 0.04 + Math.random() * 0.09;
      x.fillStyle = (Math.random() < 0.5 ? 'rgba(255,255,255,' : 'rgba(0,0,0,') + a.toFixed(2) + ')';
      x.beginPath(); x.arc(px, py, rr, 0, 6.2832); x.fill();
    }
    for (var k = 0; k < 44; k++) {
      var cx = Math.random() * 256, cy = Math.random() * 128, cr = 1.5 + Math.random() * 5;
      x.strokeStyle = 'rgba(0,0,0,0.16)'; x.lineWidth = 1;
      x.beginPath(); x.arc(cx, cy, cr, 0, 6.2832); x.stroke();
      x.fillStyle = 'rgba(255,255,255,0.05)';
      x.beginPath(); x.arc(cx, cy, cr * 0.8, 0, 6.2832); x.fill();
    }
    polarSmooth(c, 0.26);
    var t = new THREE.CanvasTexture(c);
    bodyTexCache[col] = t; return t;
  }
  var sunTex = null;
  function sunTexture() {
    if (sunTex) return sunTex;
    var c = document.createElement('canvas'); c.width = 256; c.height = 128;
    var x = c.getContext('2d');
    var g = x.createLinearGradient(0, 0, 0, 128);
    g.addColorStop(0, '#ffe9a8'); g.addColorStop(0.45, '#ffc247');
    g.addColorStop(0.75, '#ff9422'); g.addColorStop(1, '#f26a12');
    x.fillStyle = g; x.fillRect(0, 0, 256, 128);
    for (var i = 0; i < 220; i++) {
      var px = Math.random() * 256, py = Math.random() * 128, rr = 2 + Math.random() * 7;
      var rg = x.createRadialGradient(px, py, 0, px, py, rr);
      rg.addColorStop(0, 'rgba(255,255,225,0.5)'); rg.addColorStop(1, 'rgba(255,180,60,0)');
      x.fillStyle = rg; x.beginPath(); x.arc(px, py, rr, 0, 6.2832); x.fill();
    }
    // granulation: darker cells so the disc keeps detail when it is large on screen
    for (var g2 = 0; g2 < 1400; g2++) {
      var gx = Math.random() * 256, gy = Math.random() * 128, gr = 1 + Math.random() * 3.2;
      var dark = Math.random() < 0.62;
      x.fillStyle = dark ? 'rgba(150,62,4,' + (0.10 + Math.random() * 0.16).toFixed(2) + ')'
                         : 'rgba(255,246,200,' + (0.10 + Math.random() * 0.14).toFixed(2) + ')';
      x.beginPath(); x.arc(gx, gy, gr, 0, 6.2832); x.fill();
    }
    sunTex = new THREE.CanvasTexture(c);
    return sunTex;
  }
  function homeDist() { return mode === 'real' ? 78 : 15; }
  function satDist(b) {
    var par = byId[b.parent];
    if (!par) return 0.3;
    var rp = dispRadius(par.radius_km);
    var rs = bodyRadius(b);
    var step = 2.6 * rs + 0.10 * rp;
    if (b.parent === 'saturn') return rp * 2.45 + rs + step * (b._si || 0);
    return rp + rs + 0.40 * rp + step * (b._si || 0);
  }
  function moonDist() { return mode === 'real' ? Math.max(dispDist(0.00257), dispRadius(6371) * 2.6) : 0.30; }

  // قطب الكرة: كل خطوط الطول بتتقابل في نقطة، فالتكستشر بيعمل نجمة إشعاعية.
  // بنسدّ القبعة القطبية بلون الصف اللي عندها بدل الخطوط المتجمّعة.
  function polarFix(img, url) {
    if (/stars|sun\.webp/i.test(url || '')) return img;
    try {
      var w = img.width, h = img.height;
      if (!w || !h || Math.abs(w / h - 2) > 0.25) return img;
      // لو الكانفس متلوّث (getImageData بيرمي) منعملش حاجة — أحسن من إن التكستشر يقع
      var tst = document.createElement('canvas'); tst.width = 1; tst.height = 1;
      var tg = tst.getContext('2d'); tg.drawImage(img, 0, 0, 1, 1); tg.getImageData(0, 0, 1, 1);
      var c = document.createElement('canvas'); c.width = w; c.height = h;
      var g = c.getContext('2d'); g.drawImage(img, 0, 0);
      var band = Math.max(4, Math.round(h * 0.13));
      for (var side = 0; side < 2; side++) {
        var sy = side ? (h - 1 - band) : band;
        for (var k = 0; k < band; k++) {
          var y = side ? (h - 1 - k) : k;
          g.globalAlpha = Math.min(1, 1 - (k / band) * 0.9);
          g.drawImage(img, 0, sy, w, 1, 0, y, w, 1);
        }
      }
      g.globalAlpha = 1;
      return c;
    } catch (e) { return img; }
  }

  function loadTex(url, cb) {
    var img = new Image();
    img.onload = function () {
      var t = new THREE.Texture(polarFix(img, url));
      if (THREE.SRGBColorSpace) t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = (renderer && renderer.capabilities) ? renderer.capabilities.getMaxAnisotropy() : 4;
      t.needsUpdate = true;
      cb(t);
    };
    img.onerror = function () { texFail.push(url); texFallback(); };
    img.src = url;
  }

  function textureSelfTest() {
    try {
      var c2 = document.createElement('canvas');
      c2.width = 2; c2.height = 2;
      var g2 = c2.getContext('2d');
      g2.fillStyle = '#ffffff'; g2.fillRect(0, 0, 2, 2);
      var t2 = new THREE.Texture(c2); t2.needsUpdate = true;
      var rt = new THREE.WebGLRenderTarget(2, 2);
      var sc2 = new THREE.Scene();
      sc2.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ map: t2 })));
      var cam2 = new THREE.Camera();
      renderer.setRenderTarget(rt);
      renderer.render(sc2, cam2);
      var buf = new Uint8Array(4);
      renderer.readRenderTargetPixels(rt, 1, 1, 1, 1, buf);
      renderer.setRenderTarget(null);
      return { r: buf[0], g: buf[1], b: buf[2], a: buf[3] };
    } catch (e) { return { err: String(e && e.message) }; }
  }

  function initGL() {
    if (renderer) return true;
    if (!window.THREE) return false;
    try {
      renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true, logarithmicDepthBuffer: true });
    } catch (e) { return false; }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(45, 1, 0.0015, 900);
    target = new THREE.Vector3();
    scene.add(new THREE.AmbientLight(0xffffff, 0.08));
    scene.add(new THREE.HemisphereLight(0xffe9c4, 0x0b0a08, 0.10));
    var fill = new THREE.DirectionalLight(0xaec6ff, 0.10);
    fill.position.set(3, 2, -4);
    scene.add(fill);
    var rim = new THREE.DirectionalLight(0x9fc0ff, 0.22);
    rim.position.set(-4, 3, -6);
    scene.add(rim);
    sunLight = new THREE.PointLight(0xfff3d6, 3.8, 0, 0);
    scene.add(sunLight);

    texTest = textureSelfTest();
    console.log('LAMPBOOK_TEXTEST ' + JSON.stringify(texTest));
    if (texTest && texTest.r === 0 && texTest.g === 0 && texTest.b === 0) {
      texBroken = true;
      console.log('LAMPBOOK_TEXTEST_RESULT textures_not_supported_using_colours');
    } else {
      console.log('LAMPBOOK_TEXTEST_RESULT textures_ok');
    }

    loadTex('tex/stars.jpg', function (t) {
      var sg = new THREE.SphereGeometry(420, 64, 32);
      starSphere = new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ map: t, side: THREE.BackSide, color: 0x22335a, transparent: true, opacity: 0.85 }));
      starSphere.rotation.y = 0.8;
      scene.add(starSphere);
    });

    var gc = document.createElement('canvas'); gc.width = gc.height = 256;
    var gg = gc.getContext('2d');
    var grd = gg.createRadialGradient(128, 128, 0, 128, 128, 128);
    grd.addColorStop(0, 'rgba(255,225,160,0.95)');
    grd.addColorStop(0.28, 'rgba(255,170,60,0.55)');
    grd.addColorStop(0.62, 'rgba(255,120,20,0.18)');
    grd.addColorStop(1, 'rgba(255,110,0,0)');
    gg.fillStyle = grd; gg.fillRect(0, 0, 256, 256);
    glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: new THREE.CanvasTexture(gc), blending: THREE.AdditiveBlending,
      transparent: true, depthWrite: false, opacity: 0.6
    }));
    scene.add(glow);

    buildScene();
    bindInput();
    resize();
    return true;
  }

  function clearScene() {
    var lb = document.getElementById('labels');
    if (lb) lb.innerHTML = '';
    starLabels = [];
    for (var ci = scene.children.length - 1; ci >= 0; ci--) {
      var o = scene.children[ci];
      if (o.isLight || o === glow || o === starSphere) continue;
      scene.remove(o);
      if (o.geometry) o.geometry.dispose();
      if (o.material && o.material.dispose) o.material.dispose();
    }
    meshes = []; pivots = {}; orbitLines = [];
    deepSprites = []; deepClouds = []; deepLabels = []; galSprites = []; galGlows = [];
    starPoints = null; cosmoSun = null; belt = null; saturnRing = null; ringMats = []; cmbMesh = null;
  }


  // procedural photosphere: 3D noise, so there is no UV pole to pinch (an equirect photo always streaks at the poles)
  function makeSunMaterial() {
    return new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 } },
      vertexShader: [
        '#include <common>',
        '#include <logdepthbuf_pars_vertex>',
        'varying vec3 vN; varying vec3 vV;',
        'void main(){',
        '  vec4 wp = modelMatrix * vec4(position, 1.0);',
        '  vN = normalize(mat3(modelMatrix) * normal);',
        '  vV = normalize(cameraPosition - wp.xyz);',
        '  gl_Position = projectionMatrix * viewMatrix * wp;',
        '  #include <logdepthbuf_vertex>',
        '}'
      ].join('\n'),
      fragmentShader: [
        '#include <common>',
        '#include <logdepthbuf_pars_fragment>',
        'uniform float uTime;',
        'varying vec3 vN; varying vec3 vV;',
        'float hash(vec3 p){ p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3)); p *= 17.0;',
        '  return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }',
        'float vnoise(vec3 x){',
        '  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);',
        '  return mix(mix(mix(hash(i), hash(i + vec3(1.0,0.0,0.0)), f.x),',
        '                 mix(hash(i + vec3(0.0,1.0,0.0)), hash(i + vec3(1.0,1.0,0.0)), f.x), f.y),',
        '             mix(mix(hash(i + vec3(0.0,0.0,1.0)), hash(i + vec3(1.0,0.0,1.0)), f.x),',
        '                 mix(hash(i + vec3(0.0,1.0,1.0)), hash(i + vec3(1.0,1.0,1.0)), f.x), f.y), f.z);',
        '}',
        'float fbm(vec3 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++) { s += a * vnoise(p); p *= 2.03; a *= 0.5; } return s; }',
        'void main(){',
        '  #include <logdepthbuf_fragment>',
        '  vec3 n = normalize(vN);',
        '  float mu = clamp(dot(n, normalize(vV)), 0.0, 1.0);',
        '  float limb = pow(1.0 - mu, 1.7);',
        '  vec3 c = mix(vec3(1.0, 0.97, 0.84), vec3(1.0, 0.52, 0.13), limb);',
        '  float g = fbm(n * 46.0 + vec3(0.0, uTime * 0.05, uTime * 0.02));',
        '  c *= 0.80 + 0.44 * g;',
        '  float sp = 0.0;',
        '  sp += smoothstep(0.13, 0.03, distance(n, normalize(vec3(0.55, 0.62, 0.56))));',
        '  sp += smoothstep(0.10, 0.02, distance(n, normalize(vec3(-0.62, -0.35, 0.70))));',
        '  sp += smoothstep(0.08, 0.02, distance(n, normalize(vec3(0.15, -0.75, -0.64))));',
        '  c *= 1.0 - 0.40 * clamp(sp, 0.0, 1.0);',
        '  gl_FragColor = vec4(c, 1.0);',
        '}'
      ].join('\n')
    });
  }

  function buildScene() {
    clearScene();
    if (glow) glow.visible = true;
    if (starSphere) starSphere.visible = true;
    BODIES.forEach(function (b) {
      var r = bodyRadius(b);
      var baseCol = new THREE.Color(b.col || '#888888');
      var tint = baseCol.clone().lerp(new THREE.Color(0xffffff), 0.6);
      var mat = b.id === 'sun'
        ? new THREE.MeshBasicMaterial({ color: tint })
        : new THREE.MeshStandardMaterial({
            color: tint, roughness: 0.82, metalness: 0, transparent: true, opacity: 1,
            emissive: baseCol.clone().multiplyScalar(0.04)
          });
      var geo = new THREE.SphereGeometry(r, b.id === 'sun' ? 128 : 96, b.id === 'sun' ? 64 : 64);
      var m = new THREE.Mesh(geo, mat);
      m.userData.id = b.id;
      if (b.id === 'sun') { sunMat = makeSunMaterial(); m.material = sunMat; }
      var pivot = new THREE.Object3D();
      pivot.rotation.z = (b.tilt || 0) * Math.PI / 180;
      pivot.add(m);
      if (b.id !== 'sun') {
        var hasAir = (b.id === 'venus' || b.id === 'earth' || b.id === 'mars' || b.id === 'jupiter' ||
                      b.id === 'saturn' || b.id === 'uranus' || b.id === 'neptune' || b.id === 'titan');
        var bglow = new THREE.Sprite(new THREE.SpriteMaterial({
          map: haloTexture(), color: baseCol, transparent: true, opacity: hasAir ? 0.30 : 0.26,
          depthWrite: false, blending: THREE.AdditiveBlending
        }));
        bglow.scale.set(r * (hasAir ? 2.05 : 1.95), r * (hasAir ? 2.05 : 1.95), 1);
        bglow.userData.bodyGlow = true;
        pivot.add(bglow);
      }
      if (b.id === 'saturn') {
        var sbc = document.createElement('canvas'); sbc.width = 64; sbc.height = 256;
        var sbx = sbc.getContext('2d');
        var bg = sbx.createLinearGradient(0, 92, 0, 164);
        bg.addColorStop(0, 'rgba(0,0,0,0)');
        bg.addColorStop(0.34, 'rgba(0,0,0,0.44)');
        bg.addColorStop(0.66, 'rgba(0,0,0,0.44)');
        bg.addColorStop(1, 'rgba(0,0,0,0)');
        sbx.fillStyle = bg; sbx.fillRect(0, 92, 64, 72);
        var sbm = new THREE.Mesh(new THREE.SphereGeometry(r * 1.004, 48, 32),
          new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(sbc), transparent: true, depthWrite: false }));
        pivot.add(sbm);
      }
      scene.add(pivot);
      pivots[b.id] = pivot;
      meshes.push(m);
      if (b.id === 'sun' && !texBroken && !sunMat) {
        sunDisc = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
          uniforms: {
            uMap: { value: null }, uHas: { value: 0 },
            uTint: { value: new THREE.Color(0xffe6c4) }
          },
          vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
          fragmentShader: [
            'uniform sampler2D uMap; uniform float uHas; uniform vec3 uTint; varying vec2 vUv;',
            'void main(){',
            '  float r = length(vUv - 0.5) * 2.0;',
            '  vec3 base = (uHas > 0.5) ? texture2D(uMap, vUv).rgb : vec3(1.0);',
            '  vec3 c = pow(max(base, vec3(0.0)), vec3(0.92)) * uTint * 1.10;',
            '  float limb = smoothstep(0.74, 1.0, r);',
            '  c += vec3(1.0, 0.86, 0.62) * limb * 0.35;',
            '  float edge = smoothstep(0.90, 0.995, r);',   // replace the noisy photo limb with a clean bright ring
            '  c = mix(c, vec3(1.0, 0.90, 0.70) * 1.05, edge * 0.85);',
            '  float a = 1.0 - smoothstep(0.962, 1.0, r);',
            '  gl_FragColor = vec4(c, a);',
            '}'
          ].join('\n'),
          transparent: true, depthWrite: false
        }));
        sunDisc.renderOrder = 3;
        scene.add(sunDisc);
        loadTex('tex/sun.webp', function (t) {
          sunDisc.material.uniforms.uMap.value = t;
          sunDisc.material.uniforms.uHas.value = 1;
        });
      }
      if (b.id === 'sun') {
        if (!sunMat) { mat.map = sunTexture(); mat.color.set(0xffffff); mat.needsUpdate = true; }
      } else if (b.tex && !texBroken) {
        loadTex(b.tex, function (t) {
          mat.map = t; mat.needsUpdate = true; m.userData.loTex = t;
          var bf = BUMP[b.id];
          if (bf) { mat.bumpMap = t; mat.bumpScale = r * bf; mat.needsUpdate = true; }
        });
      } else {
        mat.map = bodyTexture(b.col || '#888888');
        mat.needsUpdate = true;
      }
      if (b.a > 0 && !b.parent) {
        var pts = [], n = 128, R = dispDist(b.a);
        for (var i = 0; i <= n; i++) {
          var t = i / n * Math.PI * 2;
          pts.push(new THREE.Vector3(Math.cos(t) * R, 0, Math.sin(t) * R));
        }
        var ring = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts),
          new THREE.LineBasicMaterial({ color: 0x3a3020 }));
        scene.add(ring);
        orbitLines.push(ring);
      }
    });

    var sr = bodyRadius(byId.saturn);
    ringMats = [];
    saturnRing = new THREE.Group();
    // procedural ring: many thin annuli, real gaps (Cassini, Encke), no texture file
    function ringDensity(t) {           // t = radius in Saturn radii
      if (t < 1.24) return 0;
      if (t < 1.53) return 0.22;        // C ring
      if (t < 1.95) return 0.74;        // B ring
      if (t < 2.03) return 0.05;        // Cassini division
      if (t < 2.21) return 0.50;        // A ring
      if (t < 2.235) return 0.06;       // Encke gap
      if (t < 2.27) return 0.46;        // A ring outer
      if (t < 2.32) return 0.02;        // Roche division
      return 0.20;                      // F ring
    }
    // one mesh, radial UVs, procedural canvas banding (no image file)
    var r0 = 1.24, r1 = 2.35, RTW = 512;
    var rcv = document.createElement('canvas'); rcv.width = RTW; rcv.height = 4;
    var rx = rcv.getContext('2d');
    var seedR = 7331;
    for (var px = 0; px < RTW; px++) {
      var t = r0 + (r1 - r0) * (px / RTW);
      var dens = ringDensity(t);
      seedR = (seedR * 1103515245 + 12345) % 2147483648;
      var jit = ((seedR / 2147483648) - 0.5) * 0.14;
      var op = Math.max(0, Math.min(0.52, dens * 0.50 + jit));
      var warm = 0.62 + 0.10 * Math.sin(px * 0.055);
      var rr = Math.round(255 * (0.98 + 0.02 * warm));
      var gg2 = Math.round(255 * (0.84 + 0.04 * warm));
      var bb = Math.round(255 * (0.60 + 0.03 * warm));
      rx.fillStyle = 'rgba(' + rr + ',' + gg2 + ',' + bb + ',' + op.toFixed(3) + ')';
      rx.fillRect(px, 0, 1, 4);
    }
    var ringTex = new THREE.CanvasTexture(rcv);
    ringTex.minFilter = THREE.LinearFilter; ringTex.magFilter = THREE.LinearFilter;
    var rg2 = new THREE.RingGeometry(sr * r0, sr * r1, 160, 1);
    var pos = rg2.attributes.position, uv = rg2.attributes.uv;
    for (var vi = 0; vi < pos.count; vi++) {
      var vx = pos.getX(vi), vy = pos.getY(vi);
      var rad = Math.sqrt(vx * vx + vy * vy);
      uv.setXY(vi, (rad - sr * r0) / (sr * (r1 - r0)), 0.5);
    }
    uv.needsUpdate = true;
    var ringMesh = new THREE.Mesh(rg2, new THREE.MeshBasicMaterial({
      map: ringTex, transparent: true, side: THREE.DoubleSide, depthWrite: false
    }));
    ringMesh.rotation.x = -Math.PI / 2;
    saturnRing.add(ringMesh);
    var shadowGrp = new THREE.Group();
    shadowGrp.rotation.x = -Math.PI / 2;
    var hg = new THREE.RingGeometry(sr * 1.02, sr * 2.35, 160, 1, 0, Math.PI);
    var hm = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.20, side: THREE.DoubleSide, depthWrite: false });
    var hmesh = new THREE.Mesh(hg, hm);
    shadowGrp.add(hmesh);
    saturnRing.add(shadowGrp);
    ringMats = [shadowGrp];
    if (pivots.saturn) pivots.saturn.add(saturnRing);

    var bIn = dispDist(1.9), bOut = dispDist(4.3), N = 900, pos = new Float32Array(N * 3);
    var seed = 12345;
    function rnd() { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; }
    for (var i = 0; i < N; i++) {
      var a = rnd() * Math.PI * 2, rr = bIn + rnd() * (bOut - bIn);
      pos[i * 3] = Math.cos(a) * rr;
      pos[i * 3 + 1] = (rnd() - 0.5) * (bOut - bIn) * 0.05;
      pos[i * 3 + 2] = Math.sin(a) * rr;
    }
    var bg = new THREE.BufferGeometry();
    bg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    belt = new THREE.Points(bg, new THREE.PointsMaterial({
      color: 0xb9a888, size: mode === 'real' ? 0.035 : 0.014, sizeAttenuation: true,
      transparent: true, opacity: 0.55, depthWrite: false
    }));
    scene.add(belt);

    if (glow) {
      glow.scale.set(dispRadius(byId.sun.radius_km) * 14, dispRadius(byId.sun.radius_km) * 14, 1);
      if (!glow.userData.corona) {
        glow.userData.corona = true;
        var kids = [];
        [[0.17, 0xffd2a0, 0.50, 0.50], [0.30, 0xff9a4a, 0.22, 0.22], [2.4, 0xffb35c, 0.30, 0], [4.2, 0xff8a3a, 0.18, 0], [7.0, 0xff6a22, 0.10, 0]].forEach(function (L) {
          var cs = new THREE.Sprite(new THREE.SpriteMaterial({
            map: glowTexture(), color: L[1], transparent: true, opacity: L[2],
            depthWrite: false, blending: THREE.AdditiveBlending
          }));
          cs.scale.set(L[0], L[0], 1);
          cs.userData.baseOp = L[2];
          cs.userData.floorOp = L[3] || 0;
          glow.add(cs); kids.push(cs);
        });
        glow.userData.coronaKids = kids;
      }
    }
    updateModeLabel();
  }

  var AR_STAR = {
    'Proxima Centauri': 'بروكسيما القنطور',
    'Rigil Kentaurus': 'رجل القنطور',
    'Toliman': 'توليمان',
    "Barnard's Star": 'نجم برنارد',
    'Wolf 359': 'وولف ٣٥٩',
    'Lalande 21185': 'لالاند ٢١١٨٥',
    'Sirius': 'الشعرى اليمانية', 'Sirius A': 'الشعرى اليمانية أ', 'Sirius B': 'الشعرى اليمانية ب',
    'Procyon A': 'الشعرى الشامية أ', 'Procyon B': 'الشعرى الشامية ب', 'Altair': 'النسر الواقع',
    'Epsilon Eridani': 'إبسلون النهر',
    'Tau Ceti': 'تاو قيطس',
    "Teegarden's Star": 'نجم تيجاردن',
    'Epsilon Indi': 'إبسلون الهندي',
    '61 Cygni': '٦١ الدجاجة',
    'Procyon': 'الشعرى الشامية',
    'Altair': 'النسر الواقع',
    'Ross 128': 'روس ١٢٨',
    'Ross 154': 'روس ١٥٤',
    "Luyten's Star": 'نجم لويتن',
    "Kapteyn's Star": 'نجم كابتين',
    'Lacaille 9352': 'لاكاي ٩٣٥٢',
    'Kruger 60': 'كروجر ٦٠',
    'Groombridge 1618': 'جرومبريدج ١٦١٨',
    'Struve 2398': 'ستروفه ٢٣٩٨',
    'Gliese 1': 'جليز ١',
    'EZ Aquarii': 'EZ الدلو',
    'YZ Ceti': 'YZ قيطس',
    'DX Cancri': 'DX السرطان'
  };
  var AR_CONS = {
    'Andromeda': 'المرأة المسلسلة', 'Triangulum': 'المثلث', 'Virgo': 'العذراء', 'Capricornus': 'الجدي', 'Triangulum Australe': 'المثلث الجنوبي', 'Corvus': 'الغراب', 'Crater': 'الباطية', 'Lupus': 'السبع', 'Hydrus': 'الحية المائية', 'Pictor': 'الرسام', 'Sextans': 'السدس', 'Antlia': 'مضخة الهواء', 'Pyxis': 'البوصلة', 'Crux': 'الصليب الجنوبي',
    'Ursa Major': 'الدب الأكبر', 'Canes Venatici': 'السلوقيان', 'Orion': 'الجبار',
    'Taurus': 'الثور', 'Centaurus': 'القنطور', 'Eridanus': 'النهر', 'Cetus': 'قيطس',
    'Indus': 'الهندي', 'Cygnus': 'الدجاجة', 'Canis Major': 'الكلب الأكبر',
    'Canis Minor': 'الكلب الأصغر', 'Aquila': 'العقاب', 'Dorado': 'أبو سيف', 'Dorado/Mensa': 'أبو سيف/الجبل',
    'Mensa': 'الجبل', 'Tucana': 'الطوقان', 'Ophiuchus': 'الحوّاء', 'Serpens': 'الحية',
    'Libra': 'الميزان', 'Aquarius': 'الدلو', 'Pisces': 'الحوت', 'Aries': 'الحمل',
    'Cancer': 'السرطان', 'Leo': 'الأسد', 'Gemini': 'التوأمان', 'Bootes': 'العوّاء',
    'Hercules': 'الجاثي', 'Draco': 'التنين', 'Cepheus': 'قيفاوس',
    'Cassiopeia': 'ذات الكرسي', 'Pegasus': 'الفرس المجنح', 'Hydra': 'الشجاع',
    'Pavo': 'الطاووس', 'Grus': 'الكركي', 'Phoenix': 'العنقاء', 'Sculptor': 'النحات',
    'Fornax': 'الكور', 'Lepus': 'الأرنب', 'Monoceros': 'وحيد القرن', 'Vela': 'الشراع',
    'Carina': 'القاعدة', 'Puppis': 'الكوثل', 'Columba': 'الحمامة', 'Caelum': 'الإزميل',
    'Horologium': 'الساعة', 'Reticulum': 'الشبكة', 'Octans': 'الثمن',
    'Apus': 'طائر الفردوس', 'Chamaeleon': 'الحرباء', 'Volans': 'السمكة الطائرة',
    'Musca': 'الذبابة', 'Circinus': 'البوصلة', 'Norma': 'المسطرة', 'Ara': 'المذبح',
    'Telescopium': 'المقراب', 'Scutum': 'الترس', 'Vulpecula': 'الثعلب',
    'Delphinus': 'الدلفين', 'Sagitta': 'السهم', 'Lacerta': 'السحلية', 'Lynx': 'الوشق',
    'Coma Berenices': 'الهالة', 'Camelopardalis': 'الزرافة', 'Auriga': 'ممسك الأعنة',
    'Perseus': 'حامل رأس الغول', 'Piscis Austrinus': 'الحوت الجنوبي',
    'Microscopium': 'المجهر', 'Sagittarius': 'الرامي', 'Scorpius': 'العقرب',
    'Lyra': 'القيثارة', 'Corona Borealis': 'الإكليل الشمالي', 'Equuleus': 'قطعة الفرس',
    'Antlia': 'مضخة الهواء', 'Pyxis': 'البوصلة', 'Sextans': 'السدس', 'Crux': 'الصليب الجنوبي'
  };
  var ABBR = {And:'Andromeda',Ant:'Antlia',Aps:'Apus',Aqr:'Aquarius',Aql:'Aquila',Ara:'Ara',Ari:'Aries',Aur:'Auriga',Boo:'Bootes',Cae:'Caelum',Cam:'Camelopardalis',Cnc:'Cancer',CVn:'Canes Venatici',CMa:'Canis Major',CMi:'Canis Minor',Cap:'Capricornus',Car:'Carina',Cas:'Cassiopeia',Cen:'Centaurus',Cep:'Cepheus',Cet:'Cetus',Cha:'Chamaeleon',Cir:'Circinus',Col:'Columba',Com:'Coma Berenices',CrA:'Corona Australis',CrB:'Corona Borealis',Crv:'Corvus',Crt:'Crater',Cru:'Crux',Cyg:'Cygnus',Del:'Delphinus',Dor:'Dorado',Dra:'Draco',Equ:'Equuleus',Eri:'Eridanus',For:'Fornax',Gem:'Gemini',Gru:'Grus',Her:'Hercules',Hor:'Horologium',Hya:'Hydra',Hyi:'Hydrus',Ind:'Indus',Lac:'Lacerta',Leo:'Leo',LMi:'Leo Minor',Lep:'Lepus',Lib:'Libra',Lup:'Lupus',Lyn:'Lynx',Lyr:'Lyra',Men:'Mensa',Mic:'Microscopium',Mon:'Monoceros',Mus:'Musca',Nor:'Norma',Oct:'Octans',Oph:'Ophiuchus',Ori:'Orion',Pav:'Pavo',Peg:'Pegasus',Per:'Perseus',Phe:'Phoenix',Pic:'Pictor',Psc:'Pisces',PsA:'Piscis Austrinus',Pup:'Puppis',Pyx:'Pyxis',Ret:'Reticulum',Sge:'Sagitta',Sgr:'Sagittarius',Sco:'Scorpius',Scl:'Sculptor',Sct:'Scutum',Ser:'Serpens',Sex:'Sextans',Tau:'Taurus',Tel:'Telescopium',Tri:'Triangulum',TrA:'Triangulum Australe',Tuc:'Tucana',UMa:'Ursa Major',UMi:'Ursa Minor',Vel:'Vela',Vir:'Virgo',Vol:'Volans',Vul:'Vulpecula'};
  function starName(st) {
    var m = (D.starnames || {})[st.n];
    if (m && m[0]) return m[0] + ' (' + m[1] + ')';
    if (m && m[1]) return m[1] + ' (من غير اسم عربي تقليدي)';
    return AR_STAR[st.n] ? (AR_STAR[st.n] + ' (' + st.n + ')') : st.n + ' (من غير اسم عربي تقليدي)';
  }
  function starShort(st) {
    var m = (D.starnames || {})[st.n];
    if (m && m[0]) return m[0];
    return (m && m[1]) ? m[1] : st.n;
  }
  function consName(c) {
    if (!c) return '';
    if (c === 'Dorado/Mensa') return 'أبو سيف والجبل (Dorado/Mensa)';
    if ((D.consts || {})[c]) return D.consts[c] + ' (' + (ABBR[c] || c) + ')';
    var full = ABBR[c] || c;
    var ar1 = AR_CONS[full];
    return ar1 ? (ar1 + ' (' + full + ')') : full;
  }

  var haloTex = null;
  function haloTexture() {
    if (haloTex) return haloTex;
    var hc = document.createElement('canvas'); hc.width = hc.height = 128;
    var hx = hc.getContext('2d');
    var hr = hx.createRadialGradient(64, 64, 0, 64, 64, 64);
    hr.addColorStop(0, 'rgba(255,255,255,0)');
    hr.addColorStop(0.40, 'rgba(255,255,255,0)');
    hr.addColorStop(0.60, 'rgba(255,255,255,0.45)');
    hr.addColorStop(0.80, 'rgba(255,255,255,0.16)');
    hr.addColorStop(1, 'rgba(255,255,255,0)');
    hx.fillStyle = hr; hx.fillRect(0, 0, 128, 128);
    haloTex = new THREE.CanvasTexture(hc);
    return haloTex;
  }

  function glowTexture() {
    if (glowTex) return glowTex;
    var sc = document.createElement('canvas'); sc.width = sc.height = 64;
    var sx = sc.getContext('2d');
    var rg = sx.createRadialGradient(32, 32, 0, 32, 32, 32);
    rg.addColorStop(0, 'rgba(255,255,255,1)');
    rg.addColorStop(0.25, 'rgba(255,246,214,0.92)');
    rg.addColorStop(0.55, 'rgba(255,226,160,0.30)');
    rg.addColorStop(1, 'rgba(255,210,120,0)');
    sx.fillStyle = rg; sx.fillRect(0, 0, 64, 64);
    glowTex = new THREE.CanvasTexture(sc);
    return glowTex;
  }

  function bgStars(n, r) {
    var pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
    for (var i = 0; i < n; i++) {
      var u = Math.random() * 2 - 1, th = Math.random() * 6.2832, sq = Math.sqrt(1 - u * u);
      var d = r * (0.35 + Math.random() * 0.65);
      pos[i * 3] = d * sq * Math.cos(th);
      pos[i * 3 + 1] = d * u;
      pos[i * 3 + 2] = d * sq * Math.sin(th);
      var b = 0.30 + Math.random() * 0.70;
      col[i * 3] = b * 0.92; col[i * 3 + 1] = b * 0.96; col[i * 3 + 2] = b;
    }
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return new THREE.Points(g, new THREE.PointsMaterial({
      size: r * 0.006, sizeAttenuation: true, map: glowTexture(), vertexColors: true,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending
    }));
  }

  var NEB_PAL = {
    m42: ['rgba(255,150,120,', 'rgba(190,120,255,', 'rgba(120,190,255,', 'rgba(255,230,190,'],
    m1: ['rgba(255,120,80,', 'rgba(255,80,60,', 'rgba(150,190,255,', 'rgba(255,210,140,'],
    m16: ['rgba(255,170,120,', 'rgba(255,120,90,', 'rgba(120,170,255,', 'rgba(240,220,180,'],
    carina: ['rgba(255,140,90,', 'rgba(230,110,140,', 'rgba(140,200,255,', 'rgba(255,235,200,']
  };
  function nebulaTexture(kind) {
    var c = document.createElement('canvas'); c.width = c.height = 160;
    var x = c.getContext('2d');
    x.clearRect(0, 0, 160, 160);
    var cols = NEB_PAL[kind] || NEB_PAL.m42;
    for (var i = 0; i < 70; i++) {
      var a = Math.random() * 6.2832, rr = Math.pow(Math.random(), 0.6) * 62;
      var px = 80 + Math.cos(a) * rr, py = 80 + Math.sin(a) * rr * 0.72;
      var rad = 6 + Math.random() * 22;
      var g2 = x.createRadialGradient(px, py, 0, px, py, rad);
      var col = cols[Math.floor(Math.random() * cols.length)];
      g2.addColorStop(0, col + '0.55)'); g2.addColorStop(1, col + '0)');
      x.fillStyle = g2; x.beginPath(); x.arc(px, py, rad, 0, 6.2832); x.fill();
    }
    var t = new THREE.CanvasTexture(c);
    return t;
  }

  var NEB_COL = {
    m42: [0xff9a78, 0xbe78ff, 0x78beff, 0xffe6be],
    m1: [0xff7850, 0xff503c, 0x96beff, 0xffd28c],
    m16: [0xffaa78, 0xff785a, 0x78aaff, 0xf0dcb4],
    carina: [0xff8c5a, 0xe66e8c, 0x8cc8ff, 0xffebc8]
  };
  var NEB_IMG = { m42: 1, m1: 1, m16: 1, m57: 1, m8: 1, m27: 1, m78: 1 };
  function nebTexture(id) {
    if (nebTexCache[id]) return nebTexCache[id];
    var t = new THREE.TextureLoader().load('img/neb/' + id + '.jpg');
    t.minFilter = THREE.LinearFilter;
    nebTexCache[id] = t;
    return t;
  }
  function bhTexture() {
    if (bhTex) return bhTex;
    var c = document.createElement('canvas'); c.width = c.height = 256;
    var x = c.getContext('2d');
    x.clearRect(0, 0, 256, 256);
    var g = x.createRadialGradient(128, 128, 74, 128, 128, 122);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.30, 'rgba(255,236,190,0.95)');
    g.addColorStop(0.42, 'rgba(255,176,80,0.75)');
    g.addColorStop(0.62, 'rgba(255,120,40,0.28)');
    g.addColorStop(1, 'rgba(255,90,20,0)');
    x.beginPath(); x.arc(128, 128, 122, 0, 6.2832); x.fillStyle = g; x.fill();
    x.beginPath(); x.arc(128, 128, 78, 0, 6.2832); x.fillStyle = '#000'; x.fill();
    x.beginPath(); x.arc(128, 128, 80, 0, 6.2832); x.lineWidth = 5; x.strokeStyle = 'rgba(255,240,205,0.95)'; x.stroke();
    bhTex = new THREE.CanvasTexture(c);
    return bhTex;
  }
  function nebulaCloud(kind, sizeWorld) {
    var N = 900, pos = new Float32Array(N * 3), col = new Float32Array(N * 3);
    var pal = (NEB_COL[kind] || NEB_COL.m42).map(function (h) { return new THREE.Color(h); });
    var c = new THREE.Color();
    for (var i = 0; i < N; i++) {
      var u = Math.random() * 2 - 1, th = Math.random() * 6.2832, sq = Math.sqrt(1 - u * u);
      var r = Math.pow(Math.random(), 0.55);
      pos[i * 3] = sq * Math.cos(th) * r;
      pos[i * 3 + 1] = u * r * 0.62;
      pos[i * 3 + 2] = sq * Math.sin(th) * r * 0.55;
      c.copy(pal[Math.floor(Math.random() * pal.length)]);
      var b = 0.45 + Math.random() * 0.55;
      col[i * 3] = c.r * b; col[i * 3 + 1] = c.g * b; col[i * 3 + 2] = c.b * b;
    }
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    var m = new THREE.PointsMaterial({
      size: sizeWorld * 0.22, sizeAttenuation: true, map: glowTexture(), vertexColors: true,
      transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending
    });
    return new THREE.Points(g, m);
  }

  function galaxyCloud(g) {
    var isEll = /إهليلج/.test(g.t);
    var N = isEll ? 2200 : 3000;
    var pos = new Float32Array(N * 3), col = new Float32Array(N * 3);
    var cCore = new THREE.Color(0xffb066);
    var cMid = new THREE.Color(0xffe4c0);
    var cEdge = new THREE.Color(0x9ec6ff);
    var ellCore = new THREE.Color(0xffc46a), ellEdge = new THREE.Color(0xff9a4a);
    for (var i = 0; i < N; i++) {
      var x, y, z, rr;
      if (isEll) {
        var u = Math.random() * 2 - 1, th = Math.random() * 6.2832, q = Math.pow(Math.random(), 0.4);
        var sq = Math.sqrt(1 - u * u);
        x = 0.55 * q * sq * Math.cos(th); z = 0.55 * q * sq * Math.sin(th); y = 0.36 * q * u;
        rr = Math.min(1, Math.sqrt(x * x + y * y + z * z) / 0.55);
      } else {
        // exponential disk radius
        var uu = Math.random();
        rr = Math.min(1, -Math.log(1 - uu * 0.985) / 3.2);
        var arm = Math.floor(Math.random() * 2);
        var ang = arm * Math.PI + rr * 6.0 + (Math.random() - 0.5) * (0.55 - rr * 0.35);
        var spread = (Math.random() - 0.5) * (0.03 + rr * 0.05);
        var rad = 0.02 + rr * 0.98;
        x = rad * Math.cos(ang) + spread * Math.cos(ang + 1.5708);
        z = rad * Math.sin(ang) + spread * Math.sin(ang + 1.5708);
        y = (Math.random() - 0.5) * Math.max(0.004, 0.05 * (1 - rr) * (1 - rr));
      }
      var c;
      if (isEll) c = ellCore.clone().lerp(ellEdge, rr);
      else c = rr < 0.35 ? cCore.clone().lerp(cMid, rr / 0.35) : cMid.clone().lerp(cEdge, (rr - 0.35) / 0.65);
      pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    var mat = new THREE.PointsMaterial({
      size: isEll ? 0.016 : 0.013, sizeAttenuation: true, map: glowTexture(),
      vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending
    });
    var pts = new THREE.Points(geo, mat);
    pts.userData.flat = isEll ? 0.6 : 0.22;
    // centred soft bulge glow, exactly on the rotation centre
    var bulge = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTexture(), color: 0xffcf8a, transparent: true, opacity: 0.75,
      depthWrite: false, blending: THREE.AdditiveBlending
    }));
    bulge.scale.set(0.34, 0.34, 1);
    bulge.userData.bulge = true;
    pts.add(bulge);
    return pts;
  }

  function buildGalaxies() {
    clearScene();
    if (glow) glow.visible = false;
    if (starSphere) starSphere.visible = false;
    scene.add(bgStars(2500, 300));
    galSprites = []; galGlows = []; focusGal = null;
    var mw = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTexture(), color: 0x9fc4ff, transparent: true, opacity: 0.5,
      depthWrite: false, blending: THREE.AdditiveBlending
    }));
    mw.scale.set(0.1, 0.1, 1);
    mw.position.set(0, 0, 0);
    scene.add(mw);
    D.galaxies.forEach(function (g, i) {
      var mat = new THREE.SpriteMaterial({ map: glowTexture(), color: 0xffdca8, transparent: true, depthWrite: false });
      var sz = Math.max(0.02, g.size * Math.PI / 180 * g.mly * 2) * 3.5;
      var cloud = galaxyCloud(g);
      cloud.position.set(g.x, g.y, g.z);
      cloud.userData.size = sz;
      cloud.rotation.set(0.9 + Math.random() * 0.5, Math.random() * 6.28, 0.35 + Math.random() * 0.4);
      scene.add(cloud);
      galGlows.push(cloud);
      var pick = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: 0xffffff, transparent: true, opacity: 0.001, depthWrite: false }));
      pick.position.set(g.x, g.y, g.z);
      pick.userData = { i: i, size: sz, aspect: 1 };
      pick.scale.set(sz, sz, 1);
      scene.add(pick);
      galSprites.push(pick);
    });
    bname.textContent = 'المجرات';
    bmeta.innerHTML = '<div>' + ar(D.galaxies.length) + ' أجسام: ٨ مجرات وسديمين، على مسافاتها الحقيقية</div><div>المقياس: كل وحدة = مليون سنة ضوئية</div>';
    factsEl.innerHTML = '';
    var li = document.createElement('li');
    var p2 = document.createElement('p');
    p2.textContent = 'النقطة الزرقاء في النص هي مجرتنا درب التبانة. أندروميدا على ٢٫٤٥ مليون سنة ضوئية، ومسييه ٨٧ على ٥٣٫٥ مليون. سديم الجبار والثريا جوه مجرتنا، فبتلاقيهم لما تقرّب على النص.';
    li.appendChild(p2);
    var a2 = document.createElement('a');
    a2.textContent = 'المصدر: ' + D.galaxies_source.s;
    a2.href = D.galaxies_source.u;
    li.appendChild(a2);
    factsEl.appendChild(li);
  }

  function distText(ly) {
    if (ly >= 1e9) return arNum(ly / 1e9, 2) + ' مليار سنة ضوئية';
    if (ly >= 1e6) return arNum(ly / 1e6, 2) + ' مليون سنة ضوئية';
    return arNum(ly, 0) + ' سنة ضوئية';
  }

  var deepGroup = 'neb', deepIdx = [], deepCentroid = new THREE.Vector3(), deepSpread = 1;
  function deepGroupOf(g) {
    var t = g.t || '';
    if (t.indexOf('كوازار') >= 0) return 'qso';
    if (t.indexOf('ثقب أسود') >= 0) return 'bh';
    return 'neb';
  }
  function deepMaxMly() {
    var m = 0;
    D.deepsky.forEach(function (g) { if (deepGroupOf(g) === deepGroup && g.mly > m) m = g.mly; });
    return m || 1;
  }
  function deepFit() { return fitDistance(Math.max(deepSpread, deepMaxMly() * 0.02) * 1.55); }
  function deepCenter() {
    deepCentroid.set(0, 0, 0);
    var n = 0;
    deepIdx.forEach(function (i) { var g = D.deepsky[i]; deepCentroid.x += g.x; deepCentroid.y += g.y; deepCentroid.z += g.z; n++; });
    if (n) deepCentroid.multiplyScalar(1 / n);
    var m = 0;
    deepIdx.forEach(function (i) {
      var g = D.deepsky[i];
      var dx = g.x - deepCentroid.x, dy = g.y - deepCentroid.y, dz = g.z - deepCentroid.z;
      var d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (d > m) m = d;
    });
    deepSpread = Math.max(m, deepMaxMly() * 0.02, 1e-9);
  }
  function buildNebStrip() {
    var row = document.getElementById('nsrow');
    if (!row) return;
    row.innerHTML = '';
    var hd = document.getElementById('nshead');
    if (hd) hd.textContent = (deepGroup === 'qso')
      ? 'الكوازارات — كل صورة حقيقية للجسم، والمسافة زمن السفر الضوئي، والمصدر تحت كل كارت. اسحب يمين وشمال.'
      : 'السدم والعناقيد — كل صورة من ناسا، والمسافة والمصدر تحت كل واحدة. اسحب يمين وشمال.';
    D.deepsky.forEach(function (g, i) {
      if (deepGroupOf(g) !== deepGroup) return;
      var card = document.createElement('div');
      card.className = 'nscard';
      var img = document.createElement('img');
      img.src = (deepGroup === 'qso' ? 'img/qso/' : 'img/neb/') + g.id + '.jpg';
      img.alt = g.n;
      img.loading = 'lazy';
      img.onerror = function () { img.style.display = 'none'; };
      card.appendChild(img);
      var b = document.createElement('div');
      b.className = 'nsbody';
      var h = document.createElement('h3');
      h.textContent = g.n;
      b.appendChild(h);
      var m = document.createElement('div');
      m.className = 'nsmeta';
      m.textContent = g.t + ' · ' + distText(g.ly) + (g.c ? ' · ' + consName(g.c) : '');
      b.appendChild(m);
      var a2 = document.createElement('a');
      a2.href = g.srcu || D.deepsky_src.u;
      a2.textContent = 'المصدر: ' + (g.src || D.deepsky_src.s);
      b.appendChild(a2);
      card.appendChild(b);
      row.appendChild(card);
    });
  }
  function applyDeepLayout() {
    if (mode !== 'deepsky') return;
    var strip = document.getElementById('nebstrip');
    var on = (deepGroup === 'neb' || deepGroup === 'qso');
    if (strip) strip.style.display = on ? 'flex' : 'none';
    document.body.classList.toggle('nebon', on);
    ['stage', 'hud', 'chips', 'modelabel'].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.style.display = on ? 'none' : '';
    });
    var mn = document.querySelector('main');
    if (mn) mn.style.display = on ? 'none' : '';
  }
  function buildDeepSky() {
    clearScene();
    if (glow) glow.visible = false;
    if (starSphere) starSphere.visible = false;
    deepSprites = []; deepClouds = []; nebSprites = []; focusDeep = null;
    scene.add(bgStars(1400, 900));
    cmbMesh = null;
    deepIdx = [];
    D.deepsky.forEach(function (g, i) { if (deepGroupOf(g) === deepGroup) deepIdx.push(i); });
    var maxMly = deepMaxMly();
    deepCenter();
    function deepPos(g) {
      return new THREE.Vector3(g.x, g.y, g.z);
    }
    deepIdx.forEach(function (i, k) {
      var g = D.deepsky[i];
      var dp = deepPos(g);
      var glowS = new THREE.Sprite(new THREE.SpriteMaterial({
        map: glowTexture(), color: 0xffcf8a, transparent: true, opacity: 0.5,
        depthWrite: false, blending: THREE.AdditiveBlending
      }));
      glowS.position.copy(dp);
      glowS.userData = { size: Math.max(0.00002, g.size * Math.PI / 180 * g.mly * 2) * 3, aspect: 1 };
      scene.add(glowS);
      galGlows.push(glowS);
      var mat = new THREE.SpriteMaterial({ map: glowTexture(), color: 0xffe0b0, transparent: true, depthWrite: false });
      var sp = new THREE.Sprite(mat);
      sp.position.copy(dp);
      sp.userData = { i: i, size: Math.max(0.00002, g.size * Math.PI / 180 * g.mly * 2) * 3, aspect: 1 };
      scene.add(sp);
      deepSprites.push(sp);
      if (deepGroup === 'neb' && NEB_IMG[g.id]) {
        mat.opacity = 0.0;
        var nsp = new THREE.Sprite(new THREE.SpriteMaterial({
          map: nebTexture(g.id), transparent: true, depthWrite: false, opacity: 0.96
        }));
        nsp.position.copy(dp);
        nsp.userData = { nebImg: true, base: sp.userData.size * 1.15 };
        nsp.scale.set(nsp.userData.base, nsp.userData.base, 1);
        scene.add(nsp);
        nebSprites.push(nsp);
      } else if (g.id === 'm1' || g.id === 'm42' || g.id === 'm16' || g.id === 'carina') {
        mat.opacity = 0.0;
        var nc = nebulaCloud(g.id, sp.userData.size * 1.4);
        nc.position.copy(dp);
        nc.userData.neb = true;
        scene.add(nc);
        deepClouds.push(nc);
      } else if (deepGroup === 'bh') {
        mat.map = bhTexture(); mat.color.set(0xffffff); mat.opacity = 1;
        mat.blending = THREE.NormalBlending;
      } else {
        mat.color.set(0x9fd0ff);
      }
    });
    var lb = document.getElementById('labels');
    deepLabels = [];
    if (lb) {
      lb.innerHTML = '';
      deepIdx.forEach(function (i, k) {
        var g = D.deepsky[i];
        var el = document.createElement('div');
        el.className = 'dlabel';
        var ln = document.createElement('i');
        var tx = document.createElement('span');
        tx.textContent = g.n;
        el.appendChild(ln); el.appendChild(tx);
        lb.appendChild(el);
        deepLabels.push({ el: el, line: ln, k: k, i: i, w: g.n.length * 7 + 16, ang: -1.1 + k * 0.36 });
      });
    }
    var gname = deepGroup === 'bh' ? 'الثقوب السوداء' : (deepGroup === 'qso' ? 'الكوازارات' : 'السدم والعناقيد');
    bname.textContent = 'الفضاء السحيق — ' + gname;
    bmeta.innerHTML = '<div>' + ar(deepIdx.length) + ' أجسام في قسم ' + gname + '</div><div>المقياس: كل وحدة = مليون سنة ضوئية · الزوم بيبدأ على مقاس القسم</div>';
    factsEl.innerHTML = '';
    var li = document.createElement('li');
    var p2 = document.createElement('p');
    p2.textContent = 'السدم الأربعة جوه مجرتنا على بعد آلاف السنين الضوئية. القوس أ* هو الثقب الأسود في مركز مجرتنا على ٢٦٬٩٩٦ سنة ضوئية. M٨٧* في مجرة مسييه ٨٧ على ٥٣٫٥ مليون. الكوازار ٣C ٢٧٣ على ٢٫٤٤ مليار. الكرة الخفيفة حوالين كل حاجة هي حافة الكون المرئي على ٤٦٬٥٠٠ مليون سنة ضوئية. قرّب براحتك، الزوم بيشتغل على كل المقاييس.';
    li.appendChild(p2);
    var a2 = document.createElement('a');
    a2.textContent = 'المصادر: ' + D.deepsky_src.s + ' · ' + D.cmb.s;
    a2.href = D.deepsky_src.u;
    li.appendChild(a2);
    factsEl.appendChild(li);
  }

  function renderDeep(i) {
    var g = D.deepsky[i];
    bname.textContent = g.n;
    bmeta.innerHTML = '<div>' + g.t + '</div><div>البُعد: ' + distText(g.ly) + '</div>' +
      (g.c ? '<div>الكوكبة: ' + consName(g.c) + '</div>' : '');
    factsEl.innerHTML = '';
    var li = document.createElement('li');
    var p2 = document.createElement('p');
    p2.textContent = 'الموضع محسوب من إحداثياته الحقيقية × المسافة. الحجم المرسوم للعرض مش بمقياس المسافة.';
    li.appendChild(p2);
    if (g.src) {
      var ps = document.createElement('p');
      ps.textContent = 'مصدر المسافة والتصنيف: ' + g.src;
      li.appendChild(ps);
    }
    var a2 = document.createElement('a');
    a2.textContent = 'المصدر: ' + D.deepsky_src.s;
    a2.href = D.deepsky_src.u;
    li.appendChild(a2);
    factsEl.appendChild(li);
    video.href = D.channel;
    video.textContent = '▶ القناة على يوتيوب';
    if (window.lbBodyVideo) window.lbBodyVideo(null);
  }

  function travelToDeep(i) {
    focusDeep = i;
    var g = D.deepsky[i];
    var size = Math.max(0.00002, g.size * Math.PI / 180 * g.mly * 2) * 3;
    fly = { t0: performance.now(), dur: 1500, fromR: camR, toR: Math.max(0.00004, size * 2.2) };
    renderDeep(i);
    hideTravel();
  }

  function renderGalaxy(i) {
    var g = D.galaxies[i];
    bname.textContent = g.n;
    var dist = g.ly >= 1e6 ? (ar((g.ly / 1e6).toFixed(2)) + ' مليون سنة ضوئية')
      : (ar(g.ly.toLocaleString('en-US')) + ' سنة ضوئية');
    bmeta.innerHTML = '<div>' + g.t + '</div><div>البُعد: ' + dist + '</div><div>الكوكبة: ' + consName(g.c) + '</div>';
    factsEl.innerHTML = '';
    var li = document.createElement('li');
    var p2 = document.createElement('p');
    p2.textContent = 'المسافة ' + distText(g.ly) + '، والحجم مرسوم أكبر عشان تشوفها.';
    li.appendChild(p2);
    var a2 = document.createElement('a');
    a2.textContent = 'المصدر: ' + D.galaxies_source.s;
    a2.href = D.galaxies_source.u;
    li.appendChild(a2);
    factsEl.appendChild(li);
    video.href = D.channel;
    video.textContent = '▶ القناة على يوتيوب';
    if (window.lbBodyVideo) window.lbBodyVideo(null);
  }

  function travelToGalaxy(i) {
    focusGal = i;
    var g = D.galaxies[i];
    var size = Math.max(0.02, g.size * Math.PI / 180 * g.mly * 2) * 3.5;
    fly = { t0: performance.now(), dur: 1500, fromR: camR, toR: Math.max(0.0018, size * 3.6) };
    renderGalaxy(i);
    hideTravel();
  }

  function buildCosmos() {
    clearScene();
    if (glow) glow.visible = false;
    if (starSphere) starSphere.visible = true;
    sunMarker = new THREE.Mesh(new THREE.SphereGeometry(0.03, 16, 12),
      new THREE.MeshBasicMaterial({ color: 0xffd27a }));
    scene.add(sunMarker);
    var N = D.stars.length, pos = new Float32Array(N * 3);
    starPos = [];
    D.stars.forEach(function (st, i) {
      pos[i * 3] = st.x; pos[i * 3 + 1] = st.y; pos[i * 3 + 2] = st.z;
      starPos.push(new THREE.Vector3(st.x, st.y, st.z));
    });
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    var sc = document.createElement('canvas'); sc.width = sc.height = 64;
    var sx = sc.getContext('2d');
    var rg = sx.createRadialGradient(32, 32, 0, 32, 32, 32);
    rg.addColorStop(0, 'rgba(255,255,255,1)');
    rg.addColorStop(0.25, 'rgba(255,246,214,0.92)');
    rg.addColorStop(0.55, 'rgba(255,226,160,0.30)');
    rg.addColorStop(1, 'rgba(255,210,120,0)');
    sx.fillStyle = rg; sx.fillRect(0, 0, 64, 64);
    var dotTex = new THREE.CanvasTexture(sc);
    starPoints = new THREE.Points(g, new THREE.PointsMaterial({
      color: 0xffffff, map: dotTex, size: 0.62, sizeAttenuation: true,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending
    }));
    scene.add(starPoints);
    var sunSpr = new THREE.Sprite(new THREE.SpriteMaterial({
      map: dotTex, color: 0xffc65a, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending
    }));
    sunSpr.scale.set(2.2, 2.2, 1);
    sunSpr.position.set(0, 0, 0);
    scene.add(sunSpr);
    cosmoSun = sunSpr;
    focusStar = null;
    buildStarLabels();
    if (glow) glow.scale.set(0.12, 0.12, 1);
    bname.textContent = 'خريطة الكون';
    bmeta.innerHTML = '<div>' + ar(D.stars.length) + ' نجم وجسم قريب داخل ٢٠ سنة ضوئية</div><div>المسافة بالمقياس: كل وحدة = سنة ضوئية</div>';
    factsEl.innerHTML = '';
    var li0 = document.createElement('li');
    var p0 = document.createElement('p');
    p0.textContent = 'النجوم هنا مش صورة: كل واحدة في موضعها المحسوب من إحداثياتها الحقيقية (مطلع مستقيم وميل) ومسافتها. دوس على أي نجمة تشوف اسمها وبُعدها وكوكبتها. الشمس هي النقطة الدهبية في النص.';
    li0.appendChild(p0);
    var a0 = document.createElement('a');
    a0.textContent = 'المصدر: ' + D.stars_source.s;
    a0.href = D.stars_source.u;
    li0.appendChild(a0);
    var noAr = D.stars.filter(function (s) { return !(((D.starnames || {})[s.n] || [''])[0]); }).length;
    var p4 = document.createElement('p');
    p4.textContent = 'الأسماء العربية للنجوم من ويكيبيديا العربية (ar.wikipedia.org). ' + ar(noAr) + ' من ' + ar(D.stars.length) + ' نجم مفيش لهم اسم عربي تقليدي في أي مصدر، وبنكتب اسمهم العلمي زي ما هو.';
    li0.appendChild(p4);
    factsEl.appendChild(li0);
  }

  function buildStarLabels() {
    var box = document.getElementById('labels');
    if (!box) return;
    box.innerHTML = ''; starLabels = [];
    var order = D.stars.map(function (_, i) { return i; })
      .sort(function (a, b) { return D.stars[a].d - D.stars[b].d; }).slice(0, 12);
    order.forEach(function (i) {
      var el = document.createElement('div');
      el.className = 'slabel';
      el.textContent = starShort(D.stars[i]);
      box.appendChild(el);
      starLabels.push({ el: el, i: i });
    });
  }

  function updateLabels() {
    if (!starLabels.length || !starPoints) return;
    var w = stage.clientWidth, h = stage.clientHeight;
    starLabels.forEach(function (L) {
      var v = starPos[L.i].clone().project(camera);
      if (v.z > 1) { L.el.style.display = 'none'; return; }
      var x = (v.x * 0.5 + 0.5) * w, y = (-v.y * 0.5 + 0.5) * h;
      if (x < -60 || x > w + 60 || y < -20 || y > h + 20) { L.el.style.display = 'none'; return; }
      L.el.style.display = 'block';
      L.el.style.left = x + 'px'; L.el.style.top = y + 'px';
    });
  }

  function renderStar(st) {
    bname.textContent = starName(st);
    bmeta.innerHTML = '<div>البُعد: ' + ar(st.d) + ' سنة ضوئية</div>' +
      (st.c ? '<div>الكوكبة: ' + consName(st.c) + '</div>' : '') +
      (st.sp ? '<div>التصنيف الطيفي: ' + st.sp + '</div>' : '');
    factsEl.innerHTML = '';
    var li = document.createElement('li');
    var p2 = document.createElement('p');
    p2.textContent = ar('أقرب ' + D.stars.length + ' جسم معروف داخل ٢٠ سنة ضوئية، وموضعه هنا محسوب من الإحداثيات والمسافة الحقيقية.');
    li.appendChild(p2);
    if (!((D.starnames || {})[st.n] || [''])[0]) {
      var p3 = document.createElement('p');
      p3.textContent = 'النجم ده مفيش له اسم عربي متعارف عليه في أي مصدر، فالمكتوب هو تعيينه العلمي زي ما هو.';
      li.appendChild(p3);
    }
    var a2 = document.createElement('a');
    a2.textContent = 'المصدر: ' + D.stars_source.s;
    a2.href = D.stars_source.u;
    li.appendChild(a2);
    factsEl.appendChild(li);
    video.href = D.channel;
    video.textContent = '▶ القناة على يوتيوب';
    if (window.lbBodyVideo) window.lbBodyVideo(null);
  }

  function travelToStar(i) {
    var st = D.stars[i];
    focusStar = i;
    fly = { t0: performance.now(), dur: 1500, fromR: camR, toR: 0.9 };
    renderStar(st);
    hideTravel();
  }

  function posOf(b, days) {
    var R = dispDist(b.a);
    var ang = (Math.PI * 2) * (days / b.period) + (b._m0 || 0);
    return new THREE.Vector3(Math.cos(ang) * R, 0, Math.sin(ang) * R);
  }

  function layout() {
    BODIES.forEach(function (b) {
      var pv = pivots[b.id];
      if (!pv) return;
      if (b.id === 'sun') { pv.position.set(0, 0, 0); return; }
      if (b.parent && byId[b.parent]) {
        var pp = posOf(byId[b.parent], simDays);
        var mang = (Math.PI * 2) * (simDays / b.period);
        var md = satDist(b);
        pv.position.set(pp.x + Math.cos(mang) * md, 0, pp.z + Math.sin(mang) * md);
      } else {
        pv.position.copy(posOf(b, simDays));
      }
      var mesh = pv.children[0];
      if (mesh && b.rot_h) mesh.rotation.y = (Math.PI * 2) * (simDays * 24 / b.rot_h) + (b._spin || 0);
    });
    if (saturnRing && pivots.saturn) {
      saturnRing.position.set(0, 0, 0);
      var sp = pivots.saturn.position;
      var sh = ringMats[0];
      if (sh) sh.rotation.z = Math.atan2(sp.z, -sp.x);
    }
  }

  function screenSizeFix() {
    if (mode !== 'simple' && mode !== 'real') return;
    var hh = stage.clientHeight || 1;
    var tanH = Math.tan(camera.fov * Math.PI / 360);
    BODIES.forEach(function (b) {
      var m = meshOf(b.id);
      if (!m) return;
      var r = bodyRadius(b);
      var d = Math.max(0.0001, camera.position.distanceTo(worldPos(b.id)));
      var px = (r / d) * (hh / 2) / tanH;
      var minPx = b.id === 'sun' ? 3.4 : 2.2;
      var maxPx = b.id === focusId ? 1e9 : 26;
      var f = 1;
      if (px > 0 && px < minPx) f = minPx / px;
      else if (px > maxPx) f = maxPx / px;
      m.scale.setScalar(f);
      var pv = pivots[b.id];
      if (pv) for (var i = 0; i < pv.children.length; i++) {
        var c = pv.children[i];
        if (c.userData && c.userData.bodyGlow) c.scale.set(r * 2.1 * f, r * 2.1 * f, 1);
      }
    });
  }

  function moonSepFix() {
    if (!camera) return;
    var camDir = new THREE.Vector3();
    camera.getWorldDirection(camDir);
    var v = new THREE.Vector3();
    for (var i = 0; i < BODIES.length; i++) {
      var b = BODIES[i];
      if (!b.parent) continue;
      var pv = pivots[b.id], pp = pivots[b.parent];
      if (!pv || !pp) continue;
      var pm = meshOf(b.parent), sm = meshOf(b.id);
      var rpW = bodyRadius(byId[b.parent]) * (pm ? pm.scale.x : 1);
      var rsW = bodyRadius(b) * (sm ? sm.scale.x : 1);
      var need = rpW * 1.20 + rsW;
      var md = satDist(b);
      var base = Math.atan2(pv.position.z - pp.position.z, pv.position.x - pp.position.x);
      var ok = null;
      for (var k = 0; k <= 24 && ok === null; k++) {
        var cand = [base, base + k * 0.035, base - k * 0.035];
        for (var c = 0; c < cand.length; c++) {
          v.set(Math.cos(cand[c]) * md, 0, Math.sin(cand[c]) * md);
          var along = v.dot(camDir);
          var perp = Math.sqrt(Math.max(0, v.lengthSq() - along * along));
          if (perp >= need) { ok = cand[c]; break; }
        }
      }
      if (ok === null) { ok = base; md = md * 1.8; }
      pv.position.set(pp.position.x + Math.cos(ok) * md, pp.position.y, pp.position.z + Math.sin(ok) * md);
    }
  }

  function meshOf(id) {
    for (var i = 0; i < meshes.length; i++) if (meshes[i].userData.id === id) return meshes[i];
    return null;
  }

  function worldPos(id) {
    var pv = pivots[id];
    return pv ? pv.position.clone() : new THREE.Vector3();
  }

  function updateLOD() {
    if (texBroken) return;
    for (var i = 0; i < BODIES.length; i++) {
      var b = BODIES[i];
      if (!HIRES[b.id]) continue;
      var m = meshOf(b.id);
      if (!m || !m.material) continue;
      var near = camera.position.distanceTo(worldPos(b.id)) < dispRadius(b.radius_km) * 9;
      if (near && m.userData.lod !== 'hi') {
        m.userData.lod = 'hi';
        if (hiTex[b.id]) {
          m.material.map = hiTex[b.id];
          if (BUMP[b.id]) m.material.bumpMap = hiTex[b.id];
          m.material.needsUpdate = true;
        }
        else if (!hiLoading[b.id]) {
          hiLoading[b.id] = true;
          (function (id) {
            loadTex(HIRES[id], function (t) {
              hiTex[id] = t;
              var mm = meshOf(id);
              if (mm && mm.userData.lod === 'hi') {
                mm.material.map = t;
                if (BUMP[id]) mm.material.bumpMap = t;
                mm.material.needsUpdate = true;
              }
            });
          })(b.id);
        }
      } else if (!near && m.userData.lod === 'hi' && m.userData.loTex) {
        m.userData.lod = 'lo';
        m.material.map = m.userData.loTex;
        m.material.needsUpdate = true;
      }
    }
  }

  function resize() {
    if (!renderer) return;
    var w = stage.clientWidth, h = stage.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    if (!userZoomed && !fly && focusId === 'sun') {
      if (mode === 'simple' || mode === 'real') { camRTarget = solarFit(); camR = camRTarget; }
      else if (mode === 'deepsky') { camRTarget = deepFit(); camR = camRTarget; target.copy(deepCentroid); }
      else if (mode === 'galaxies') { camRTarget = fitDistance(58); camR = camRTarget; }
    }
  }

  function tick() {
    requestAnimationFrame(tick);
    if (!renderer) return;
    if (playing && speed !== 0) simDays += (1 / 60) * speed;
    layout();
    screenSizeFix();
    moonSepFix();
    if (glow) {
      var hh0 = stage.clientHeight || 1;
      var tanH0 = Math.tan(camera.fov * Math.PI / 360);
      var sunPv = pivots['sun'];
      var dSun = sunPv ? Math.max(0.0001, camera.position.distanceTo(sunPv.position)) : 1e9;
      var sunPx = (bodyRadius(byId['sun']) / dSun) * (hh0 / 2) / tanH0;
      var gBase = sunPx > 42 ? 0.10 : 0.55;
      glow.material.opacity = gBase + (sunPx > 42 ? 0.02 : 0.07) * Math.sin(performance.now() / 1400);
      // the corona sprites are tens of sun radii wide: fade them out as the camera closes in, otherwise a close-up is a white wash
      var ck = glow.userData.coronaKids;
      if (ck) {
        var cf = Math.max(0, Math.min(1, 1 - (sunPx - 40) / 260));
        for (var ci = 0; ci < ck.length; ci++) {
          var bo = ck[ci].userData.baseOp, fl = ck[ci].userData.floorOp || 0;
          ck[ci].material.opacity = bo * Math.max(cf, fl);   // inner halo keeps a floor so a close-up still has a limb glow
        }
      }
    }
    var focOn = !!(focusId && focusId !== 'sun');
    for (var oi = 0; oi < orbitLines.length; oi++) orbitLines[oi].visible = !focOn;

    var tgt = new THREE.Vector3(0, 0, 0);
    if (mode === 'cosmos') {
      if (focusStar !== null && starPos[focusStar]) tgt.copy(starPos[focusStar]);
    } else if (mode === 'deepsky') {
      if (focusDeep !== null && deepSprites[focusDeep]) tgt.copy(deepSprites[focusDeep].position);
      else tgt.copy(deepCentroid);
    } else if (mode === 'galaxies') {
      if (focusGal !== null && galSprites[focusGal]) tgt.copy(galSprites[focusGal].position);
    } else if (focusId !== 'sun') tgt.copy(worldPos(focusId));
    if (fly) {
      var p = Math.min(1, (performance.now() - fly.t0) / fly.dur);
      var e = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
      camR = fly.fromR + (fly.toR - fly.fromR) * e;
      target.lerp(tgt, 0.12 + 0.5 * e);
      if (p >= 1) { fly = null; camRTarget = camR; target.copy(tgt); }
    } else {
      camR += (camRTarget - camR) * 0.08;
      target.lerp(tgt, 0.08);
    }

    camera.position.set(
      target.x + camR * Math.sin(phi) * Math.sin(theta),
      target.y + camR * Math.cos(phi),
      target.z + camR * Math.sin(phi) * Math.cos(theta)
    );
    camera.lookAt(target);
    if (sunMat) sunMat.uniforms.uTime.value = performance.now() / 1000;
    if (sunDisc) {
      var sPivot = pivots['sun'], sRad = dispRadius(byId.sun.radius_km);
      if (sPivot) {
        var toCam = new THREE.Vector3().subVectors(camera.position, sPivot.position).normalize();
        var dCam = Math.max(sRad * 1.05, camera.position.distanceTo(sPivot.position));
        var off = sRad * 1.02;   // just outside the sphere's surface, otherwise the sphere hides the plane
        sunDisc.position.copy(sPivot.position).addScaledVector(toCam, off);
        sunDisc.quaternion.copy(camera.quaternion);
        var dw = 2.024 * (dCam - off) * sRad / Math.sqrt(Math.max(dCam * dCam - sRad * sRad, 1e-12));
        // 1.2% wider than the exact silhouette so the sphere's polygon edge can never peek out as a bright rim
        sunDisc.scale.set(dw, dw, 1);
      }
    }
    // 2.9 — وضع السطح: لما نقرب أوي من جسم، الطبقة المولّدة تاخد الشاشة
    if (window.lbSurface && (mode === 'simple' || mode === 'real')) {
      var sfB = byId[focusId];
      if (sfB && sfB.radius_km && sfB.id !== 'sun') {
        var sfRW = bodyRadius(sfB);
        var sfAlt = (camR - sfRW) * (sfB.radius_km / sfRW) * 1000;   // metres above the surface
        window.lbSurface.tick({ id: sfB.id, name: sfB.name, altM: Math.max(0, sfAlt), radiusKm: sfB.radius_km });
      } else {
        window.lbSurface.tick(null);
      }
    }
    camera.near = Math.max(0.0008, camR * 0.0012);
    camera.far = Math.max(900, camR * 12);
    if (mode === 'cosmos') {
      if (starPoints) starPoints.material.size = Math.max(0.05, camR * 0.03);
      if (cosmoSun) { var ss = Math.max(0.12, camR * 0.16); cosmoSun.scale.set(ss, ss, 1); }
    }
    if (mode === 'deepsky') {
      if (starSphere) starSphere.visible = false;
      if (glow) glow.visible = false;
      var halfT = Math.tan(camera.fov * Math.PI / 360), sh = Math.max(320, stage.clientHeight);
      deepSprites.forEach(function (sp) {
        var dd = Math.max(0.01, camera.position.distanceTo(sp.position));
        var mw = 2 * halfT * dd * (80 / sh);
        var sz = Math.max(sp.userData.size, camR * 0.02, mw);
        sp.scale.set(sz, sz * (sp.userData.aspect || 1), 1);
      });
      deepClouds.forEach(function (nc) {
        var nd = Math.max(0.01, camera.position.distanceTo(nc.position));
        var nw = Math.max(nc.userData.baseW || 0, 2 * halfT * nd * (95 / sh));
        nc.userData.baseW = nw;
        nc.scale.setScalar(nw);
        nc.material.size = nw * 0.09;
      });
      nebSprites.forEach(function (s) {
        var im = s.material.map && s.material.map.image;
        var asp = (im && im.width) ? (im.width / im.height) : 1;
        var nd2 = Math.max(0.01, camera.position.distanceTo(s.position));
        var minW2 = 2 * halfT * nd2 * (95 / sh);
        var w2 = Math.max(s.userData.base, minW2);
        s.scale.set(w2, w2 / asp, 1);
      });
      if (deepLabels.length) {
        var lw = stage.clientWidth;
        var cand = [];
        deepLabels.forEach(function (L) {
          var sp = deepSprites[L.k];
          if (!sp) { L.el.style.display = 'none'; return; }
          var ps = sp.position;
          var v = ps.clone().project(camera);
          if (v.z > 1) { L.el.style.display = 'none'; return; }
          var x = (v.x * 0.5 + 0.5) * lw, y = (-v.y * 0.5 + 0.5) * sh;
          if (x < -20 || x > lw + 20 || y < -20 || y > sh + 20) { L.el.style.display = 'none'; return; }
          var side = (L.k % 2) ? 1 : -1;
          var lx = x + side * (96 + (L.k % 3) * 14);
          var ly = y + (L.k - 3) * 26;
          cand.push({ L: L, x: x, y: y, lx: lx, ly: ly, d: camera.position.distanceTo(ps) });
        });
        cand.sort(function (p, q) { return p.d - q.d; });
        var placed = [];
        cand.forEach(function (c) {
          var L = c.L, bw = L.w || 120, bh = 20;
          var hit = placed.some(function (p) {
            return Math.abs(p.x - c.lx) < (p.w + bw) / 2 + 6 && Math.abs(p.y - c.ly) < (p.h + bh) / 2 + 4;
          });
          if (hit || placed.length >= 4) { L.el.style.display = 'none'; return; }
          placed.push({ x: c.lx, y: c.ly, w: bw, h: bh });
          var dx = c.lx - c.x, dy = c.ly - c.y, len = Math.sqrt(dx * dx + dy * dy);
          L.el.style.display = 'block';
          L.el.style.left = c.lx + 'px'; L.el.style.top = c.ly + 'px';
          L.line.style.width = len + 'px';
          L.line.style.transform = 'rotate(' + Math.atan2(dy, dx) + 'rad)';
          L.line.style.left = (-dx) + 'px';
          L.line.style.top = (-dy) + 'px';
        });
      }
      galGlows.forEach(function (gl) {
        var gd = Math.max(0.01, camera.position.distanceTo(gl.position));
        var gw = Math.max(gl.userData.size, 2 * halfT * gd * (80 / sh));
        gl.scale.set(gw, gw, 1);
      });
    }
    var halfTan = Math.tan(camera.fov * Math.PI / 360);
    var scrH = Math.max(320, stage.clientHeight);
    if (sbEl) {
      if (mode === 'simple' || mode === 'real') {
        var auW = dispDist(1) * scrH / (2 * halfTan * Math.max(0.001, camR));
        if (auW >= 12 && auW <= 240) {
          sbEl.style.display = 'flex';
          sbEl.firstChild.style.width = Math.round(auW) + 'px';
        } else sbEl.style.display = 'none';
      } else if (mode === 'deepsky') {
        var u = Math.max(1e-9, camR * 0.15);
        var rightV = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion).multiplyScalar(u);
        var pa = new THREE.Vector3(0, 0, 0).project(camera);
        var pb = rightV.project(camera);
        var pxPerU = Math.abs(pb.x - pa.x) * 0.5 * stage.clientWidth;
        var pxPerMly = pxPerU / u;
        var wantLy = (90 / pxPerMly) * 1e6;
        var p10 = Math.pow(10, Math.floor(Math.log(Math.max(1, wantLy)) / Math.LN10));
        var mm = wantLy / p10;
        var nice = (mm >= 5 ? 5 : (mm >= 2 ? 2 : 1)) * p10;
        var px = (nice / 1e6) * pxPerMly;
        if (px >= 20 && px <= 240) {
          sbEl.style.display = 'flex';
          sbEl.firstChild.style.width = Math.round(px) + 'px';
          sbEl.lastChild.textContent = distText(nice);
        } else sbEl.style.display = 'none';
      } else sbEl.style.display = 'none';
    }
    if (mode === 'galaxies') {
      galSprites.forEach(function (sp) {
        var dd = Math.max(0.01, camera.position.distanceTo(sp.position));
        var minW = 2 * halfTan * dd * (95 / scrH);
        var sz = Math.max(sp.userData.size, camR * 0.02, minW);
        sp.scale.set(sz, sz, 1);
      });
      galGlows.forEach(function (cl) {
        var dg = Math.max(0.01, camera.position.distanceTo(cl.position));
        var mw = 2 * halfTan * dg * (95 / scrH);
        var sz = Math.max(cl.userData.size, camR * 0.02, mw);
        cl.scale.set(sz, sz * (cl.userData.flat || 0.22), sz);
        var far = cl.position.length() > 220;
        var want = far ? 500 : 3000;
        if (cl.geometry.drawRange.count !== want) cl.geometry.setDrawRange(0, want);
      });
    }
    camera.updateProjectionMatrix();

    if (glow) {
      var sunD = dispRadius(byId.sun.radius_km);
      glow.material.opacity = 0.6 * Math.max(0, Math.min(1, (camR - sunD * 1.6) / (sunD * 5)));
    }
    if (starSphere) {
      var tw = 0.72 + 0.28 * (0.5 + 0.5 * Math.sin(performance.now() / 5200));
      starSphere.material.color.setScalar(0.30 * tw);
    }
    lodFrame++;
    if (lodFrame % 12 === 0) updateLOD();
    for (var mi = 0; mi < meshes.length; mi++) {
      var mm = meshes[mi];
      var dcam = mm.parent.position.distanceTo(camera.position);
      var lo = camR * 0.10, hi = camR * 0.35;
      var op = dcam <= lo ? 0 : (dcam >= hi ? 1 : (dcam - lo) / (hi - lo));
      mm.material.opacity = op;
      mm.visible = op > 0.02;
    }
    if (mode === 'simple' || mode === 'real') {
      for (var pi = 0; pi < meshes.length; pi++) {
        var pm = meshes[pi];
        if (!pm.parent) continue;
        var pd = Math.max(0.0001, camera.position.distanceTo(pm.parent.position));
        var pr = pm.geometry.parameters.radius || 0.05;
        var pxs = pr * scrH / (2 * halfTan * pd);
        var kk = pxs < 11 ? Math.min(6, 11 / Math.max(0.0001, pxs)) : 1;
        pm.scale.setScalar(kk);
        if (pm.parent.children[1]) pm.parent.children[1].scale.set(pr * 3.4 * kk, pr * 3.4 * kk, 1);
      }
    }
    updateHUD();
    renderer.render(scene, camera);
    if (mode === 'cosmos') updateLabels();
  }

  var lastClock = '';
  function updateHUD() {
    var s = speed === 0 ? 'موقف' : (speed < 0 ? '◀ ×' + ar(-speed) : '×' + ar(speed));
    if (speedEl.textContent !== s) speedEl.textContent = s;
    var c;
    if (simDays < 365.25) c = 'مرّ ' + ar(Math.round(simDays)) + ' يوم';
    else c = 'مرّ ' + ar((simDays / 365.25).toFixed(1)) + ' سنة';
    if (c !== lastClock) { clockEl.textContent = c; lastClock = c; }
  }

  function bindInput() {
    stage.addEventListener('pointerdown', function (e) {
      dragging = true; lx = e.clientX; ly = e.clientY; stage.dataset.moved = '0';
      spinBody = null;
      if ((mode === 'simple' || mode === 'real') && focusId !== 'sun' && byId[focusId]) {
        var rc = cv.getBoundingClientRect();
        var vv = new THREE.Vector2(((e.clientX - rc.left) / rc.width) * 2 - 1, -((e.clientY - rc.top) / rc.height) * 2 + 1);
        var rr = new THREE.Raycaster(); rr.setFromCamera(vv, camera);
        var hh = rr.intersectObjects(meshes, false);
        if (hh.length && hh[0].object.userData.id === focusId) { spinBody = byId[focusId]; lastSpinX = e.clientX; }
      }
    });
    stage.addEventListener('pointermove', function (e) {
      if (!dragging) return;
      var dx = e.clientX - lx, dy = e.clientY - ly;
      if (Math.abs(dx) + Math.abs(dy) > 6) stage.dataset.moved = '1';
      if (spinBody) {
        spinBody._spin = (spinBody._spin || 0) + (e.clientX - lastSpinX) * 0.012;
        lastSpinX = e.clientX; lx = e.clientX; ly = e.clientY;
        return;
      }
      theta -= dx * 0.006;
      phi = Math.max(0.18, Math.min(Math.PI - 0.18, phi - dy * 0.006));
      lx = e.clientX; ly = e.clientY;
    });
    window.addEventListener('pointerup', function (e) {
      dragging = false;
      if (spinBody) { spinBody = null; return; }
      if (stage.dataset.moved === '1') return;
      pick(e.clientX, e.clientY);
    });
    stage.addEventListener('wheel', function (e) {
      e.preventDefault();
      camRTarget = Math.max(minZoom(), Math.min(maxZoom(), camRTarget * (1 + (e.deltaY > 0 ? 0.12 : -0.12))));
      userZoomed = true; fly = null;
    }, { passive: false });
    var pinch = 0;
    stage.addEventListener('touchmove', function (e) {
      if (e.touches.length === 2) {
        var d = Math.hypot(e.touches[0].clientX - e.touches[1].clientX,
                           e.touches[0].clientY - e.touches[1].clientY);
        if (pinch) camRTarget = Math.max(minZoom(), Math.min(maxZoom(), camRTarget * (pinch / d)));
        pinch = d; fly = null;
      }
    }, { passive: true });
    stage.addEventListener('touchend', function () { pinch = 0; });
  }

  var dragging = false, lx = 0, ly = 0, spinBody = null, lastSpinX = 0;
  function minZoom() {
    if (mode === 'deepsky') return 0.00004;
    if (mode === 'galaxies') return 0.0012;
    // 2.9 — أقرب مسافة بقت مربوطة بنصف قطر الجسم المختار، مش رقم ثابت
    var fb = byId[focusId];
    if ((mode === 'simple' || mode === 'real') && fb && fb.radius_km && fb.id !== 'sun') {
      return Math.max(1e-7, bodyRadius(fb) * 1.03);
    }
    if (mode === 'real') return 0.03;
    return 0.02;
  }
  function maxZoom() {
    if (mode === 'deepsky') return 400000;
    if (mode === 'galaxies') return 400;
    return compressed ? 60 : 460;
  }

  function pick(cx, cy) {
    var r = cv.getBoundingClientRect();
    var v = new THREE.Vector2(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
    var ray = new THREE.Raycaster();
    ray.setFromCamera(v, camera);
    if (mode === 'cosmos') {
      if (!starPoints) return;
      ray.params.Points.threshold = Math.max(0.3, camR * 0.07);
      var hs = ray.intersectObject(starPoints, false);
      if (hs.length) travelToStar(hs[0].index);
      return;
    }
    if (mode === 'deepsky') {
      var hd = ray.intersectObjects(deepSprites, false);
      if (hd.length) travelToDeep(hd[0].object.userData.i);
      return;
    }
    if (mode === 'galaxies') {
      var hg = ray.intersectObjects(galSprites, false);
      if (hg.length) travelToGalaxy(hg[0].object.userData.i);
      return;
    }
    var hits = ray.intersectObjects(meshes, false);
    if (hits.length) { sfx(720, 0.16); travelTo(hits[0].object.userData.id); }
  }

  function travelTo(id) {
    sfx(300, 0.30);
    var body = byId[id];
    if (!body) return;
    if (id !== 'sun' && body.a) {
      var wp = worldPos(id);
      if (wp.lengthSq() > 1e-9) theta = Math.atan2(-wp.x, -wp.z);
      phi = Math.min(1.15, Math.max(0.75, phi));
    }
    var toR = Math.max(mode === 'real' ? 0.0025 : 0.12, bodyRadius(body) * 3.2);
    BODIES.forEach(function (x) { if (x.parent === id) toR = Math.max(toR, fitDistance(satDist(x) + bodyRadius(x))); });
    fly = { t0: performance.now(), dur: 1500, fromR: camR, toR: toR };
    focusId = id;
    Array.prototype.forEach.call(chips.children, function (c) { c.classList.toggle('on', c.dataset.id === id); });
    centerInRow(chips.querySelector('.on'));
    renderFacts(body);
    hideTravel();
  }

  function travelHome() {
    if (mode === 'cosmos' || mode === 'galaxies' || mode === 'deepsky') {
      focusStar = null; focusGal = null;
      hideTravel();
      showSolar();
      return;
    }
    fly = { t0: performance.now(), dur: 1500, fromR: camR, toR: homeDist() };
    focusId = 'sun';
    Array.prototype.forEach.call(chips.children, function (c) { c.classList.toggle('on', c.dataset.id === 'sun'); });
    centerInRow(chips.querySelector('.on'));
    renderFacts(byId.sun);
    hideTravel();
  }

  function focus(id) { travelTo(id); }

  // 2.6: 'nearest', not 'center'. Centering the active body on load pushed the fifth chip off the left
  // edge, so the row looked cut mid-word. This still brings an off-screen chip into view when one is chosen.
  function centerInRow(el) {
    if (!el) return;
    try { el.scrollIntoView({ inline: 'nearest', block: 'nearest', behavior: 'smooth' }); } catch (e) {}
  }
  document.addEventListener('click', function (e) {
    var el = e.target && e.target.closest ? e.target.closest('#tabs .tab, #chips .chip') : null;
    if (el) centerInRow(el);
  }, true);

  function showFlat(b) {
    photo.style.display = 'block';
    photo.src = b.img;
    cv.style.display = 'none';
    hint.textContent = 'صورة من ناسا';
  }

  function texFallback() {
    if (glBroken || texFail.length !== 1) return;
    glBroken = true;
    cv.style.display = 'none';
    photo.style.display = 'block';
    nogl.style.display = 'block';
    nogl.textContent = 'الخرائط مش بتحمّل على الجهاز ده — بتشوف صورة ناسا للجسم.';
    showFlat(byId[focusId]);
  }

  function updateModeLabel() {
    if (!modeLabel) return;
    if (mode === 'deepsky') {
      var gn = deepGroup === 'bh' ? 'الثقوب السوداء' : (deepGroup === 'qso' ? 'الكوازارات' : 'السدم والعناقيد');
      modeLabel.textContent = 'المستوى: الفضاء السحيق — قسم ' + gn + ' · ' + ar(deepIdx.length) + ' جسم في مواضعه الحقيقية. دوس على أي جسم.';
      return;
    }
    if (mode === 'galaxies') {
      modeLabel.textContent = 'المستوى: المجرات — كل وحدة = مليون سنة ضوئية · ' + ar(D.galaxies.length) + ' جسم في مواضعه الحقيقية. دوس على أي مجرة.';
      return;
    }
    if (mode === 'cosmos') {
      modeLabel.textContent = 'المستوى: الجوار — كل وحدة = سنة ضوئية · ' + ar(D.stars.length) + ' جسم داخل ٢٠ سنة ضوئية، في مواضعها الحقيقية. دوس على أي نجمة.';
      return;
    }
    modeLabel.textContent = mode === 'real'
      ? 'الوضع الحقيقي: المسافات والأحجام بالنسب الحقيقية — عشان كده الكواكب نقط صغيرة'
      : 'مسافات حقيقية بالوحدات الفلكية · الأحجام مكبّرة عشان تبان · الزوم بيفرّج الكواكب';
    if (mode === 'real') modeLabel.textContent = 'مسافات حقيقية: كل وحدة = ١ و.ف · سرعة الدوران ×١ = ١٢ ساعة كل ثانية · الزوم بيفرّج الكواكب';
    if (compressed) modeLabel.textContent = 'عرض مضغوط تقريبي: المسافات مش بمقياس — للأحجام والمقارنة بس';
  }

  function setMode(m) {
    if (mode !== m) sfx(480, 0.12);
    mode = m;
    var nsEl = document.getElementById('nebstrip');
    if (nsEl && m !== 'deepsky') { nsEl.style.display = 'none'; document.body.classList.remove('nebon'); }
    var modeBtn = document.getElementById('mode');
    modeBtn.style.display = (m === 'cosmos' || m === 'galaxies' || m === 'deepsky') ? 'none' : '';
    modeBtn.textContent = m === 'real' ? 'الوضع الحقيقي' : 'الوضع المبسط';
    var chipsEl = document.getElementById('chips');
    if (chipsEl) chipsEl.style.display = (m === 'cosmos' || m === 'galaxies' || m === 'deepsky') ? 'none' : '';
    var dgEl = document.getElementById('dgroups');
    if (dgEl) dgEl.style.display = (m === 'deepsky') ? 'flex' : 'none';
    var hudEl = document.getElementById('hud');
    if (hudEl) hudEl.style.display = (m === 'cosmos' || m === 'galaxies' || m === 'deepsky') ? 'none' : '';
    var hb = document.getElementById('home');
    if (hb) hb.textContent = (m === 'cosmos' || m === 'galaxies' || m === 'deepsky') ? '↩ رجوع' : '↩ المجموعة الشمسية';
    if (m === 'cosmos') { buildCosmos(); camRTarget = 52; }
    else if (m === 'galaxies') { buildGalaxies(); camRTarget = fitDistance(58); }
    else if (m === 'deepsky') { buildDeepSky(); buildNebStrip(); camRTarget = deepFit(); target.copy(deepCentroid); applyDeepLayout(); }
    else { buildScene(); camRTarget = solarFit(); }
    userZoomed = false;
    if (Math.abs(camRTarget - camR) > camR * 0.8) camR = camRTarget;
    fly = null;
    updateModeLabel();
  }

  function renderFacts(b) {
    bname.textContent = b.name;
    var meta = [];
    if (b.id !== 'sun') {
      if (b.parent && byId[b.parent]) {
        meta.push('زمن الدورة حول ' + byId[b.parent].name + ': ' + ar(b.period) + ' يوم أرضي');
        meta.push('زمن الدورة حول الشمس: ' + ar(byId[b.parent].period) + ' يوم أرضي');
      } else {
        meta.push('زمن الدورة حول الشمس: ' + ar(b.period) + ' يوم أرضي');
      }
      meta.push('نصف القطر: ' + ar(b.radius_km.toLocaleString('en-US')) + ' كم');
      if (b.a) meta.push('بُعد المدار: ' + ar(+b.a.toFixed(5)) + ' وحدة فلكية');
    } else {
      meta.push('نصف القطر: ' + ar(b.radius_km.toLocaleString('en-US')) + ' كم');
    }
    if (b.parent) meta.push('مدار ' + b.name + ' مرسوم مكبّر للعرض — المسافة الحقيقية ' +
      ar(Math.round(b.a * 149597870.7).toLocaleString('en-US')) + ' كم من ' + (byId[b.parent] ? byId[b.parent].name : ''));
    meta.push('الزاوية = ٣٦٠° × الزمن ÷ زمن الدورة');
    bmeta.innerHTML = meta.map(function (x) { return '<div>' + x + '</div>'; }).join('');
    factsEl.innerHTML = '';
    b.facts.forEach(function (f) {
      var li = document.createElement('li');
      var p = document.createElement('p'); p.textContent = ar(f.t); li.appendChild(p);
      var a = document.createElement('a'); a.textContent = 'المصدر: ' + f.s; a.href = f.u; li.appendChild(a);
      factsEl.appendChild(li);
    });
    video.href = b.video || D.channel;
    video.textContent = b.video ? '▶ شوف الفيديو على القناة' : '▶ القناة على يوتيوب';
    if (window.lbBodyVideo) window.lbBodyVideo(b);
  }

  BODIES.forEach(function (b) {
    var c = document.createElement('button');
    c.className = 'chip' + (b.id === 'sun' ? ' on' : '');
    c.dataset.id = b.id;
    c.textContent = b.name;
    c.onclick = function () { travelTo(b.id); };
    chips.appendChild(c);
  });

  // travel list: every body plus the deep-sky objects from the space tab
  function buildTravelList() {
    if (!travelList) return;
    travelList.innerHTML = '<div class="tl-head">سافر إلى</div>';
    var g1 = document.createElement('div'); g1.className = 'tl-group';
    BODIES.forEach(function (b) {
      var btn = document.createElement('button');
      btn.className = 'tl-item';
      btn.textContent = b.name;
      btn.onclick = function () { showSolar(); travelTo(b.id); };
      g1.appendChild(btn);
    });
    travelList.appendChild(g1);
    var g2 = document.createElement('div'); g2.className = 'tl-group';
    D.stars.slice(0, 24).forEach(function (st, i) {
      var btn = document.createElement('button');
      btn.className = 'tl-item';
      btn.textContent = starName(st);
      btn.onclick = function () {
        sfx(560, 0.09);
        if (mode !== 'cosmos') { showCosmos(); }
        travelToStar(i);
      };
      g2.appendChild(btn);
    });
    travelList.appendChild(g2);
  }
  function showTravel() { travelList.style.display = 'block'; }
  function hideTravel() { travelList.style.display = 'none'; }
  document.getElementById('travelbtn').onclick = function () {
    if (travelList.style.display === 'block') hideTravel(); else showTravel();
  };
  document.getElementById('mode').onclick = function () { setMode(mode === 'simple' ? 'real' : 'simple'); };
  document.getElementById('home').onclick = function () { sfx(400, 0.18); travelHome(); };

  var SPEEDS = [0.5, 1, 30, 365, 3650];
  var playEl = document.getElementById('play');
  function paintPlay() {
    playEl.textContent = playing ? '⏸' : '▶';
    playEl.classList.toggle('on', playing);
  }
  playEl.onclick = function () { playing = !playing; sfx(playing ? 660 : 480, 0.09); paintPlay(); };
  document.getElementById('spd').onclick = function () {
    sfx(560, 0.08);
    var i = SPEEDS.indexOf(Math.abs(speed));
    speed = SPEEDS[(i + 1) % SPEEDS.length] * (speed < 0 ? -1 : 1);
    playing = true; paintPlay();
  };
  document.getElementById('revbtn').onclick = function () {
    sfx(420, 0.10);
    speed = -speed;
    this.textContent = speed < 0 ? 'الزمن: للخلف' : 'الزمن: للأمام';
    playing = true; paintPlay();
  };
  function mark(btn) { if (btn && btn.classList) btn.classList.add('on'); }

  var GRAV = [['الشمس', 274], ['عطارد', 3.7], ['الزهرة', 8.9], ['الأرض', 9.8], ['القمر', 1.6],
    ['المريخ', 3.7], ['المشتري', 23.1], ['زحل', 9.0], ['أورانوس', 8.7], ['نبتون', 11.0], ['بلوتو', 0.6]];

  function renderYearDay() {
    var out = document.getElementById('ylist');
    if (!out) return;
    out.innerHTML = '';
    BODIES.forEach(function (b) {
      if (b.parent || !b.a || b.a <= 0) return;
      var yr = b.period / 365.25;
      var yrTxt = yr >= 1 ? arNum(yr, yr >= 100 ? 0 : 2).replace(/\u066B[٠0]+$/, '') + ' سنة أرضية' : arNum(b.period, 1).replace(/\u066B[٠0]+$/, '') + ' يوم';
      var dh = Math.abs(b.rot_h || 0);
      var tsid = dh / 24;                       // sidereal day, Earth days
      var tsol = tsid;                          // solar day = 1/|1/Tsid_signed - 1/Torbit| (signed: retrograde counts negative)
      if (b.period && tsid > 0) {
        var inv = Math.abs(1 / ((b.rot_h || 0) / 24) - 1 / b.period);
        if (inv > 1e-9) tsol = 1 / inv;
      }
      function trim0(x) { return String(x).replace(/\u066B[٠0]+$/, ''); }   // 24.0 -> 24, keeps 58.65
      function dayTxt(v) {
        // enough decimals to keep the two days apart: Pluto is 6.387 sidereal and 6.387 solar
        if (v >= 2) return trim0(arNum(v, v < 10 ? 3 : 2)) + ' يوم أرضي';
        var h = v * 24;
        return trim0(arNum(h, h < 10 ? 2 : 1)) + ' ساعة';
      }
      var retro = (b.rot_h || 0) < 0;
      var li = document.createElement('li');
      // one fact per line, so a unit never wraps in the middle
      var yhtml = '<span>' + b.name + '</span><b>'
        + '<i>سنة: ' + yrTxt + '</i>'
        + '<i>يوم نجمي: ' + dayTxt(tsid) + '</i>'
        + '<i>يوم شمسي: ' + dayTxt(tsol) + '</i>'
        + (retro ? '<i class="retro">دوران عكسي</i>' : '')
        + '</b>';
      li.innerHTML = yhtml.replace(/\./g, '\u066B');   // one decimal separator everywhere: U+066B, never a Latin dot
      out.appendChild(li);
    });
  }

  function renderTemps() {
    var out = document.getElementById('tlist');
    if (!out) return;
    out.innerHTML = '';
    BODIES.forEach(function (b) {
      if (b.temp_c === undefined || b.temp_c === null) return;
      var li = document.createElement('li');
      li.innerHTML = '<span>' + b.name + '</span><b>' + arNum(b.temp_c, 0) + ' °م</b>';
      out.appendChild(li);
    });
  }

  function renderWeights() {
    var el = document.getElementById('kg');
    if (!el) return;
    var kg = parseFloat(fromAr(el.value)) || 0;
    var out = document.getElementById('wlist');
    out.innerHTML = '';
    GRAV.forEach(function (b) {
      var w = kg * b[1] / 9.8;
      var li = document.createElement('li');
      li.innerHTML = '<span>' + b[0] + '</span><b>' + arNum(w, 1, true) + ' كجم</b>';
      out.appendChild(li);
    });
    var g = document.getElementById('gline');
    if (g) g.textContent = 'جاذبية كل جسم بالنسبة للأرض: ' + GRAV.map(function (b) { return b[0] + ' ' + arNum(b[1] / 9.8, 2) + '×'; }).join(' · ');
  }


  // layout v2: options menu + collapsible bottom sheet
  (function () {
    var more = document.getElementById('more'), tools = document.getElementById('tools');
    var grab = document.getElementById('grab'), sheet = document.getElementById('sheet');
    if (more && tools) more.onclick = function (e) {
      e.stopPropagation();
      tools.classList.toggle('show');
    };
    if (tools) tools.addEventListener('click', function () { tools.classList.remove('show'); });
    if (grab && sheet) grab.onclick = function () { sheet.classList.toggle('open'); };
    var ab = document.getElementById('audiobtn');
    if (ab) ab.onclick = function () {
      initAudio();
      if (!audioCtx) { ab.textContent = 'الصوت غير مدعوم'; return; }
      if (audioCtx.state === 'suspended') audioCtx.resume();
      musicMood = (musicMood + 1) % 3;
      musicOn = musicMood > 0;
      musicGain.gain.cancelScheduledValues(audioCtx.currentTime);
      musicGain.gain.setValueAtTime(Math.max(0.0001, musicGain.gain.value), audioCtx.currentTime);
      musicGain.gain.linearRampToValueAtTime(musicOn ? 1 : 0.0001, audioCtx.currentTime + 1.2);
      if (musicLP) musicLP.frequency.setTargetAtTime(musicMood === 2 ? 480 : 950, audioCtx.currentTime, 0.4);
      var padMs = musicMood === 2 ? 18000 : 12000;
      if (padTimer) { clearInterval(padTimer); padTimer = null; }
      if (musicOn) padTimer = setInterval(padStep, padMs);
      ab.textContent = musicMood === 0 ? 'الصوت: مطفأ' : (musicMood === 2 ? 'الموسيقى: عميقة' : 'الموسيقى: هادية');
      if (musicOn) sfx(520, 0.14);
    };
    document.addEventListener('click', function (e) {
      var t = e.target;
      if (!t || !t.closest) return;
      if (t.closest('#chips .chip')) sfx(700, 0.09);
      else if (t.closest('#tab-solar, #tab-cosmos, #tab-galaxies, #tab-deepsky')) sfx(560, 0.10);
    }, true);
    var fa = document.getElementById('fitall');
    if (fa) fa.onclick = function () {
      userZoomed = true; fly = null;
      fly = { t0: performance.now(), dur: 1500, fromR: camR, toR: fitDistance(dispDist(72)) };
      if (tools) tools.classList.remove('show');
    };
    var sc = document.getElementById('scalebtn');
    if (sc) sc.onclick = function () {
      compressed = !compressed;
      sc.textContent = compressed ? 'المقياس: مضغوط (تقريبي)' : 'المقياس: واقعي';
      var ap = document.getElementById('approx');
      if (ap) ap.style.display = compressed ? 'block' : 'none';
      setMode(mode);
    };
    document.addEventListener('pointerdown', function (e) {
      if (tools && tools.classList.contains('show') && !tools.contains(e.target) && e.target !== more) tools.classList.remove('show');
    });
  })();

  function showSims() {
    document.body.classList.add('simson');
    ['hud', 'stage', 'modelabel', 'chips', 'tools', 'travellist'].forEach(function (id) {
      var el = document.getElementById(id); if (el) el.style.display = 'none';
    });
    var mn = document.querySelector('main'); if (mn) mn.style.display = 'none';
    document.getElementById('sims').style.display = 'block';
    ['tab-solar', 'tab-cosmos', 'tab-galaxies', 'tab-deepsky'].forEach(function (id) { document.getElementById(id).classList.remove('on'); });
    document.getElementById('tab-sims').classList.add('on');
    renderWeights(); renderYearDay(); renderTemps();
  }

  function showMissions() {
    hideSims();
    document.body.classList.add('simson');
    ['hud', 'stage', 'modelabel', 'chips', 'tools', 'travellist'].forEach(function (id) {
      var el = document.getElementById(id); if (el) el.style.display = 'none';
    });
    var mn = document.querySelector('main'); if (mn) mn.style.display = 'none';
    var ms = document.getElementById('missions'); if (ms) ms.style.display = 'block';
    ['tab-solar', 'tab-cosmos', 'tab-galaxies', 'tab-deepsky', 'tab-sims'].forEach(function (id) {
      var t = document.getElementById(id); if (t) t.classList.remove('on');
    });
    document.getElementById('tab-missions').classList.add('on');
  }

  function hideSims() {
    document.body.classList.remove('simson');
    var sm = document.getElementById('sims');
    if (sm) sm.style.display = 'none';
    var ms = document.getElementById('missions');
    if (ms) ms.style.display = 'none';
    var tb = document.getElementById('tools');
    if (tb) tb.style.display = '';
  }

  function showSolar() {
    hideSims();
    ['hud', 'stage', 'chips', 'modelabel'].forEach(function (id) {
      var el = document.getElementById(id); if (el) el.style.display = '';
    });
    var mn = document.querySelector('main'); if (mn) mn.style.display = '';
    document.getElementById('tab-solar').classList.add('on');
    document.getElementById('tab-cosmos').classList.remove('on');
    document.getElementById('tab-galaxies').classList.remove('on');
    document.getElementById('tab-deepsky').classList.remove('on');
    hint.textContent = 'اسحب بإصبعك لتدوير المشهد · دوس على كوكب';
    if (mode !== 'simple' && mode !== 'real') setMode('simple');
    resize();
  }
  function showCosmos() {
    hideSims();
    ['hud', 'stage', 'modelabel'].forEach(function (id) {
      var el = document.getElementById(id); if (el) el.style.display = '';
    });
    var mn = document.querySelector('main'); if (mn) mn.style.display = '';
    document.getElementById('tab-cosmos').classList.add('on');
    document.getElementById('tab-solar').classList.remove('on');
    document.getElementById('tab-galaxies').classList.remove('on');
    document.getElementById('tab-deepsky').classList.remove('on');
    hint.textContent = 'اسحب لتدوير · اقرص للتقريب حتى تخرج من المجموعة الشمسية · دوس على نجمة';
    setMode('cosmos');
    resize();
  }
  function showDeepSky() {
    hideSims();
    ['hud', 'stage', 'modelabel'].forEach(function (id) {
      var el = document.getElementById(id); if (el) el.style.display = '';
    });
    var mn = document.querySelector('main'); if (mn) mn.style.display = '';
    ['tab-solar', 'tab-cosmos', 'tab-galaxies'].forEach(function (id) { document.getElementById(id).classList.remove('on'); });
    document.getElementById('tab-deepsky').classList.add('on');
    hint.textContent = 'اسحب لتدوير · اقرص للتقريب · دوس على أي جسم';
    setMode('deepsky');
    resize();
  }

  function showGalaxies() {
    hideSims();
    ['hud', 'stage', 'modelabel'].forEach(function (id) {
      var el = document.getElementById(id); if (el) el.style.display = '';
    });
    var mn = document.querySelector('main'); if (mn) mn.style.display = '';
    ['tab-solar', 'tab-cosmos'].forEach(function (id) { document.getElementById(id).classList.remove('on'); });
    document.getElementById('tab-galaxies').classList.add('on');
    document.getElementById('tab-deepsky').classList.remove('on');
    hint.textContent = 'اسحب لتدوير · اقرص للتقريب · دوس على مجرة';
    setMode('galaxies');
    resize();
  }
  document.getElementById('tab-solar').onclick = showSolar;
  document.getElementById('tab-cosmos').onclick = showCosmos;
  document.getElementById('tab-galaxies').onclick = showGalaxies;
  document.getElementById('tab-deepsky').onclick = showDeepSky;
  document.querySelectorAll('#tabs .tab').forEach(function (t) {
    t.addEventListener('click', function () { try { t.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' }); } catch (e) {} });
  });
  ['neb', 'bh', 'qso'].forEach(function (g) {
    var b = document.getElementById('dg-' + g);
    if (!b) return;
    b.onclick = function () {
      deepGroup = g;
      ['neb', 'bh', 'qso'].forEach(function (x) {
        var e = document.getElementById('dg-' + x); if (e) e.classList.toggle('on', x === g);
      });
      buildDeepSky();
      buildNebStrip();
      camRTarget = deepFit(); camR = camRTarget; userZoomed = false;
      target.copy(deepCentroid);
      applyDeepLayout();
      updateModeLabel();
      sfx(600, 0.09);
    };
  });
  document.getElementById('tab-sims').onclick = showSims;
  var tmEl = document.getElementById('tab-missions');
  if (tmEl) tmEl.onclick = showMissions;
  var kgEl = document.getElementById('kg');
  if (kgEl) kgEl.addEventListener('input', function () {
    // keep the field in Arabic-Indic digits: accept Latin input, show Arabic-Indic
    var conv = String(kgEl.value).replace(/[0-9]/g, function (c) { return '٠١٢٣٤٥٦٧٨٩'[+c]; });
    if (conv !== kgEl.value) kgEl.value = conv;
    renderWeights();
  });

  credits.innerHTML = '<div style="color:#9C8F76;margin-bottom:6px">' + D.attr + '</div>' + 'المصادر والصور: ' + D.credits.map(function (c) {
    return '<a href="' + c.u + '" style="color:#8C8069">' + c.what + ' — ' + c.who + '</a>';
  }).join(' · ') + '<br>' + D.note_scale;

  buildTravelList();

  function start() {
    if (!initGL()) {
      glBroken = true;
      cv.style.display = 'none';
      photo.style.display = 'block';
      nogl.style.display = 'block';
      nogl.textContent = 'جهازك مش بيدعم العرض ثلاثي الأبعاد — بتشوف صورة ناسا للجسم.';
      renderFacts(byId.sun);
      showFlat(byId.sun);
      return;
    }
    layout();
    tick();
    var q = (location.hash || '').replace('#', '');
    if (q && byId[q]) travelTo(q);
    else renderFacts(byId.sun);
  }

  function boot() {
    if (!stage.clientWidth || !stage.clientHeight) { setTimeout(boot, 50); return; }
    start();
    if ((location.hash || '').replace('#', '') === 'cosmos') showCosmos();
    if ((location.hash || '').replace('#', '') === 'galaxies') showGalaxies();
    if ((location.hash || '').replace('#', '') === 'deepsky') showDeepSky();
    if ((location.hash || '').replace('#', '') === 'sims') showSims();
    var gm = (location.hash || '').match(/^#gal=(\d+)$/);
    if (gm) { showGalaxies(); travelToGalaxy(parseInt(gm[1], 10)); }
    var sm = (location.hash || '').match(/^#star=(\d+)$/);
    if (sm) { showCosmos(); travelToStar(parseInt(sm[1], 10)); }
  }
  /* ===== 2.7 — قناة LampBook جوه التطبيق =====
     مصدر البيانات: feed.json من ريبو lampbook-feed (بيتحدّث من GitHub Action كل ٣٠ دقيقة)،
     ونسخة مدمجة في js/feed.js عشان التطبيق يشتغل من غير نت. */
  var FEED_URL = 'https://raw.githubusercontent.com/omegalampo7-ops/lampbook-feed/main/feed.json';
  var FEED = null, curVid = null, feedTried = false;

  function el(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function safeThumb(v) {
    var u = (v && v.thumb) || '';
    return /^https:\/\/i\.ytimg\.com\/vi\/[A-Za-z0-9_-]+\/[a-z0-9]+\.jpg$/.test(u) ? u : '';
  }
  function safeLink(u) {
    return /^https:\/\//.test(String(u || '')) ? u : '';
  }
  function videoById(id) {
    if (!FEED) return null;
    for (var i = 0; i < FEED.videos.length; i++) if (FEED.videos[i].id === id) return FEED.videos[i];
    return null;
  }
  function videoForBody(bid) {
    if (!FEED) return null;
    for (var i = 0; i < FEED.videos.length; i++) {
      var v = FEED.videos[i];
      if (v.topic && v.topic.kind === 'body' && v.topic.id === bid) return v;
    }
    return null;
  }
  function relTime(iso) {
    var t = Date.parse(iso);
    if (!t) return '';
    var mins = Math.round((Date.now() - t) / 60000);
    if (mins < 1) return 'الآن';
    if (mins < 60) return 'قبل ' + ar(mins) + ' دقيقة';
    var hrs = Math.round(mins / 60);
    if (hrs < 24) return 'قبل ' + ar(hrs) + ' ساعة';
    var days = Math.round(hrs / 24);
    if (days === 1) return 'امبارح';
    if (days < 30) return 'قبل ' + ar(days) + ' يوم';
    var d = new Date(t);
    return ar(d.getDate()) + '/' + ar(d.getMonth() + 1) + '/' + ar(d.getFullYear());
  }
  function sourceName(v) {
    var s = v && v.source;
    if (!s) return 'المصدر في الوصف';
    if (s.name) return s.name;
    if (s.url) return s.url.replace(/^https?:\/\//, '').replace(/\/$/, '');
    return 'المصدر في الوصف';
  }
  function chipHtml(v) {
    var t = v && v.topic;
    if (!t) return '<span class="chv-chip off">فيديو عام</span>';
    return '<span class="chv-chip">' + esc(t.label) + '</span>';
  }
  function newer(a, b) {
    if (!a || !a.videos || !a.videos.length) return b;
    if (!b || !b.videos || !b.videos.length) return a;
    return (Date.parse(a.updated) || 0) >= (Date.parse(b.updated) || 0) ? a : b;
  }

  /* مصدر حيّ تاني من غير أي مفتاح: rss2json بيحوّل RSS يوتيوب لـJSON وبيبعت CORS.
     بيشتغل من غير cron، وfeed.json يفضل fallback. */
  var CH_ID = 'UCy_z3vKMnY2cr0rd94JVSKw';
  var LIVE_URL = 'https://api.rss2json.com/v1/api.json?count=50&rss_url=' +
    encodeURIComponent('https://www.youtube.com/feeds/videos.xml?channel_id=' + CH_ID);

  function norm(s) {
    return String(s || '').toLowerCase().replace(/(^|[\s،.:؛\-])ال/g, '$1');
  }
  function pickTopic(title, desc) {
    var rules = (window.LBTOPICS || {}).rules || [], i, k, kws;
    var t = norm(title), d = norm(desc), AR = /[\u0600-\u06FF]/;
    for (i = 0; i < rules.length; i++) {
      kws = rules[i].kw.map(norm);
      for (k = 0; k < kws.length; k++) if (t.indexOf(kws[k]) >= 0) return rules[i].topic;
    }
    for (i = 0; i < rules.length; i++) {
      if (rules[i].desc === false) continue;
      kws = rules[i].kw.map(norm);
      if (rules[i].desc !== true) kws = kws.filter(function (x) { return AR.test(x); });
      for (k = 0; k < kws.length; k++) if (d.indexOf(kws[k]) >= 0) return rules[i].topic;
    }
    return null;
  }
  function stripHtml(s) {
    return String(s || '').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '');
  }
  function sourceOf(html) {
    var text = stripHtml(html);
    var lines = text.split('\n').map(function (l) { return l.trim(); }).filter(Boolean);
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i], low = line.toLowerCase();
      if (line.indexOf('المصدر') >= 0 || line.indexOf('المصادر') >= 0 || low.indexOf('source') === 0) {
        var m = /https?:\/\/[^\s»«)\]]+/.exec(line), url = m ? m[0].replace(/[.,;،؛]+$/, '') : null;
        if (!url) {
          for (var j = i + 1; j < Math.min(i + 3, lines.length); j++) {
            var m2 = /https?:\/\/[^\s»«)\]]+/.exec(lines[j]);
            if (m2) { url = m2[0].replace(/[.,;،؛]+$/, ''); break; }
          }
        }
        var name = line.replace(/https?:\/\/[^\s]+/g, '')
          .replace(/^(المصدر|المصادر|Sources?|Source)\s*[:\-–]?\s*/i, '')
          .trim().replace(/[.:،\-–—|]+$/, '');
        if (name.length > 45) name = null;
        if (name && !/[A-Za-z]|ناسا|إيسا|ايسا|وكالة|مرصد|جامعة|مهمة|معهد|مركز/.test(name)) name = null;
        if (!url) {
          var m3 = /\b((?:[a-z0-9-]+\.)+(?:gov|com|org|net|edu|int|mil|eg|ca|uk|de|fr|jp|au))(\/[^\s]*)?/i.exec(line);
          if (m3) url = 'https://' + m3[0].replace(/[.,;،؛]+$/, '');
        }
        if (url || name) return { name: name || null, url: url || null };
      }
    }
    var m4 = /https?:\/\/[^\s»«)\]]+/.exec(text);
    return m4 ? { name: null, url: m4[0].replace(/[.,;،؛]+$/, '') } : null;
  }
  function fromLive(j) {
    if (!j || j.status !== 'ok' || !j.items || !j.items.length) return null;
    var vids = [], i;
    for (i = 0; i < j.items.length; i++) {
      var it = j.items[i];
      var m = /(?:watch\?v=|\/shorts\/|youtu\.be\/)([A-Za-z0-9_-]{6,})/.exec(it.link || it.guid || '');
      if (!m) continue;
      var id = m[1], desc = stripHtml(it.description || '').trim();
      var iso = String(it.pubDate || '').replace(' ', 'T');
      if (!/Z$|[+-]\d\d:?\d\d$/.test(iso)) iso += 'Z';
      vids.push({
        id: id, title: it.title || '', published: iso,
        url: 'https://www.youtube.com/watch?v=' + id,
        thumb: 'https://i.ytimg.com/vi/' + id + '/hqdefault.jpg',
        summary: desc.replace(/\s+/g, ' ').slice(0, 220), desc: desc,
        source: sourceOf(it.description), topic: pickTopic(it.title, desc)
      });
    }
    if (!vids.length) return null;
    vids.sort(function (a, b) { return a.published < b.published ? 1 : -1; });
    return {
      channel: { id: CH_ID, name: 'LampBook', url: 'https://www.youtube.com/@LampBookOfficial' },
      updated: new Date().toISOString(), count: vids.length, videos: vids
    };
  }
  function newestTs(f) {
    if (!f || !f.videos || !f.videos.length) return 0;
    return Date.parse(f.videos[0].published) || 0;
  }
  function consider(f, isLive) {
    if (!f || !f.videos || !f.videos.length) return;
    if (FEED && isLive && newestTs(f) <= newestTs(FEED)) return;  // live only wins when it really is newer
    if (FEED && !isLive && newer(f, FEED) !== f) return;
    FEED = f;
    try { localStorage.setItem('lbfeed', JSON.stringify(f)); } catch (e) {}
    renderChannel(); linkBodies();
  }

  function renderChannel() {
    if (!FEED || !FEED.videos.length) return;
    var vs = FEED.videos, hero = vs[0];
    var cbSub = el('chb-sub'), cSub = el('chv-sub');
    if (cbSub) cbSub.textContent = hero.title.length > 26 ? hero.title.slice(0, 26) + '…' : hero.title;
    if (cSub) cSub.textContent = ar(vs.length) + ' فيديو · اتحدّث ' + relTime(FEED.updated);
    var body = el('chv-body');
    if (!body) return;
    var h = '';
    var ht = safeThumb(hero);
    h += '<button class="chv-hero" data-vid="' + esc(hero.id) + '">';
    h += '<span class="chv-hth"' + (ht ? ' style="background-image:url(&quot;' + esc(ht) + '&quot;)"' : '') + '>' +
      (ht ? '<img src="' + esc(ht) + '" alt="">' : '') +
      '<span class="chv-grad"></span><span class="chv-badge">جديد</span><span class="chv-bigplay">▶</span></span>';
    h += '<span class="chv-htx"><b>' + esc(hero.title) + '</b><span class="chv-hm">' + chipHtml(hero) +
      '<em>' + esc(sourceName(hero)) + '</em><em>' + relTime(hero.published) + '</em></span></span></button>';
    h += '<div class="chv-sec"><span>كل الفيديوهات</span><i>' + ar(vs.length) + '</i></div><div class="chv-grid">';
    for (var i = 1; i < vs.length; i++) {
      var v = vs[i], t = safeThumb(v);
      h += '<button class="chv-card" data-vid="' + esc(v.id) + '" style="animation-delay:' + Math.min(i * 35, 350) + 'ms">';
      h += '<span class="chv-th"' + (t ? ' style="background-image:url(&quot;' + esc(t) + '&quot;)"' : '') + '>' +
        (t ? '<img src="' + esc(t) + '" alt="" loading="lazy">' : '') + '<i class="chv-pl">▶</i></span>';
      h += '<span class="chv-ct">' + esc(v.title) + '</span>';
      h += '<span class="chv-cm">' + chipHtml(v) + '<em>' + relTime(v.published) + '</em></span>';
      h += '</button>';
    }
    h += '</div>';
    body.innerHTML = h;
    var btn = el('chbtn-thumb');
    var hthumb = safeThumb(hero);
    if (btn && hthumb) btn.style.backgroundImage = 'url("' + hthumb + '")';
  }

  function openChannel() {
    if (!FEED) return;
    document.body.classList.remove('vfocus');
    document.body.classList.add('chon');
    var tools = el('tools'); if (tools) tools.classList.remove('show');
    renderChannel();
    if (!document.body.classList.contains('simson')) {
      var home = el('home'); if (home && home.onclick) home.onclick();
    }
  }
  function closeChannel() { document.body.classList.remove('chon'); }

  function focusTopic(t) {
    if (!t) return;
    var sheet = el('sheet'), i;
    if (t.kind === 'body' && byId[t.id]) {
      travelTo(t.id);
      if (sheet) sheet.classList.remove('open');
    } else if (t.kind === 'deepsky') {
      showDeepSky();
      for (i = 0; i < D.deepsky.length; i++) if (D.deepsky[i].id === t.id) { travelToDeep(i); break; }
    } else if (t.kind === 'galaxy') {
      showGalaxies();
      for (i = 0; i < D.galaxies.length; i++) if (D.galaxies[i].id === t.id) { travelToGalaxy(i); break; }
    } else if (t.kind === 'deepsky-group') {
      showDeepSky();
      var b = el('dg-' + t.id);
      if (b && b.onclick) b.onclick();
    } else if (t.kind === 'missions') {
      showMissions();
    } else if (t.kind === 'solar') {
      showSolar();
    }
  }

  function openVideo(v) {
    if (!v) return;
    curVid = v;
    document.body.classList.remove('chon');
    document.body.classList.add('vfocus');
    el('vc-title').textContent = v.title;
    el('vc-meta').innerHTML = chipHtml(v) + '<span class="dot">·</span>' + esc(sourceName(v)) +
      '<span class="dot">·</span>' + relTime(v.published);
    var t = safeThumb(v);
    el('vc-thumb').style.backgroundImage = t ? 'url("' + t + '")' : '';
    var src = el('vc-src');
    if (v.source && safeLink(v.source.url)) { src.href = v.source.url; src.style.display = ''; }
    else { src.style.display = 'none'; }
    var fb = el('vc-facts');
    fb.style.display = v.topic && v.topic.kind === 'body' ? '' : 'none';
    focusTopic(v.topic);
    try { localStorage.setItem('lbseen', v.id); } catch (e) {}
    var dot = el('chb-dot'); if (dot) dot.style.display = 'none';
  }
  function closeVideo() { document.body.classList.remove('vfocus'); openChannel(); }

  function playVideo(v) {
    if (!v) return;
    // لو الرابط فيه لحظة محددة (&t=)، المشغل يبدأ منها بدل أول الفيديو
    var at = null, mt = /[?&]t=(\d+)/.exec(String(v.url || ''));
    if (mt) at = mt[1];
    el('pl-frame').src = 'https://www.youtube.com/embed/' + encodeURIComponent(v.id) +
      '?autoplay=1&rel=0&playsinline=1&modestbranding=1' + (at ? ('&start=' + at) : '');
    el('pl-title').textContent = v.title;
    el('pl-ext').href = v.url;
    document.body.classList.add('plon');
  }
  function closePlayer() {
    el('pl-frame').src = 'about:blank';
    document.body.classList.remove('plon');
  }

  function lbBodyVideo(b) {
    var box = el('bvideo');
    if (!box) return;
    var v = b ? videoForBody(b.id) : null;
    if (!v) { box.hidden = true; box.innerHTML = ''; return; }
    var t = safeThumb(v);
    box.hidden = false;
    box.innerHTML = '<button class="bv" data-bvid="' + esc(v.id) + '">' +
      '<span class="bv-th"' + (t ? ' style="background-image:url(&quot;' + esc(t) + '&quot;)"' : '') + '><i>▶</i></span>' +
      '<span class="bv-tx"><b>' + esc(v.title) + '</b><span>' + chipHtml(v) + ' · ' + esc(sourceName(v)) +
      '</span></span></button>';
  }
  window.lbBodyVideo = lbBodyVideo;

  function loadFeed() {
    if (feedTried) return;
    feedTried = true;
    var cached = null;
    try { cached = JSON.parse(localStorage.getItem('lbfeed') || 'null'); } catch (e) {}
    FEED = newer(window.LBFEED || null, cached);
    if (FEED) { renderChannel(); linkBodies(); }
    if (!window.fetch) return;
    fetch(FEED_URL + '?t=' + Date.now(), { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (f) { consider(f, false); })
      .catch(function () {});
    fetch(LIVE_URL)
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) { consider(fromLive(j), true); })
      .catch(function () {});
  }
  function linkBodies() {
    if (!FEED) return;
    BODIES.forEach(function (b) {
      var v = videoForBody(b.id);
      if (v) b.video = v.url;
    });
    var dot = el('chb-dot'), seen = null;
    try { seen = localStorage.getItem('lbseen'); } catch (e) {}
    if (dot && FEED.videos[0] && FEED.videos[0].id !== seen) dot.style.display = '';
  }

  var btnCh = el('chbtn');
  if (btnCh) btnCh.onclick = openChannel;
  var btnChClose = el('chv-close');
  if (btnChClose) btnChClose.onclick = closeChannel;
  var bodyCh = el('chv-body');
  if (bodyCh) bodyCh.addEventListener('click', function (e) {
    var b = e.target && e.target.closest ? e.target.closest('[data-vid]') : null;
    if (b) { sfx(660, 0.09); openVideo(videoById(b.getAttribute('data-vid'))); }
  });
  var vcClose = el('vc-close'); if (vcClose) vcClose.onclick = closeVideo;
  var vcPlay = el('vc-play'); if (vcPlay) vcPlay.onclick = function () { playVideo(curVid); };
  var vcThumb = el('vc-thumb'); if (vcThumb) vcThumb.onclick = function () { playVideo(curVid); };
  var vcFacts = el('vc-facts');
  if (vcFacts) vcFacts.onclick = function () {
    document.body.classList.remove('vfocus');
    var sheet = el('sheet');
    if (sheet) sheet.classList.add('open');
    if (curVid && curVid.topic && curVid.topic.kind === 'body') travelTo(curVid.topic.id);
  };
  var plClose = el('pl-close'); if (plClose) plClose.onclick = closePlayer;
  var bvideo = el('bvideo');
  if (bvideo) bvideo.addEventListener('click', function (e) {
    var b = e.target && e.target.closest ? e.target.closest('[data-bvid]') : null;
    if (b) playVideo(videoById(b.getAttribute('data-bvid')));
  });
  if (video) video.addEventListener('click', function (e) {
    var m = /(?:watch\?v=|youtu\.be\/)([A-Za-z0-9_-]{6,})/.exec(video.href || '');
    if (m && videoById(m[1])) { e.preventDefault(); playVideo(videoById(m[1])); }
  });
  var tabsEl = el('tabs');
  if (tabsEl) tabsEl.addEventListener('click', function () { closeChannel(); });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') { closePlayer(); closeChannel(); }
  });

  loadFeed();
  (function () {
    var hash = location.hash || '';
    var w = /#watch=([A-Za-z0-9_-]+)/.exec(hash);
    if (w) { setTimeout(function () { var v = videoById(w[1]); if (v) openVideo(v); }, 500); }
    else if (/#channel/.test(hash)) setTimeout(openChannel, 400);
  })();

  /* ===== 2.8 — الكنوز والإنجازات =====
     كل حاجة اتكلمنا عنها في فيديو بتتحط في مكانها الحقيقي على الجسم.
     البيانات من treasures.json في ريبو lampbook-feed، والنسخة المدمجة js/treasures.js أوفلاين. */
  var TRE = null, achState = {}, curTre = null, beacons = [], pinEl = null, pinTre = null;
  var TRE_URL = 'https://raw.githubusercontent.com/omegalampo7-ops/lampbook-feed/main/treasures.json';

  function tEl(id) { return document.getElementById(id); }
  function loadAch() { try { achState = JSON.parse(localStorage.getItem('lbach') || '{}') || {}; } catch (e) { achState = {}; } }
  function saveAch() { try { localStorage.setItem('lbach', JSON.stringify(achState)); } catch (e) {} }
  function achCount() { var n = 0; for (var k in achState) if (achState[k]) n++; return n; }

  // أيقونة لكل نوع كنز — الشمعة تفضل للشمعة بس
  var TICON = {
    candle: '\uD83D\uDD6F', ice: '\u2744', wave: '\u2248', drop: '\u25CD',
    volcano: '\u25B2', glacier: '\u2744', crater: '\u25CE', storm: '\u273A',
    aurora: '\u2726', mountain: '\u26F0', fish: '\uD83D\uDC1F', sun: '\u2600',
    hole: '\u273A'
  };
  function treIcon(t) { return (t && TICON[t.icon]) || '\u2726'; }

  // كنز بيظهر بس لو ليه فيديو منشور فعلاً على القناة (مش مجرد id في البيانات)
  function treVisible(t) {
    if (!t || !t.videoId) return false;
    // كنز الموديل ما يظهرش في نسخة قديمة من التطبيق مفيهاش كود الموديل
    if (t.model && !window['open_' + t.model]) return false;
    return !!videoById(t.videoId);
  }
  function visibleTreasures() {
    var out = [];
    if (!TRE || !TRE.treasures) return out;
    for (var i = 0; i < TRE.treasures.length; i++) if (treVisible(TRE.treasures[i])) out.push(TRE.treasures[i]);
    return out;
  }

  function latLon(r, lat, lon) {
    var phi = (90 - lat) * Math.PI / 180, th = lon * Math.PI / 180;
    return new THREE.Vector3(r * Math.sin(phi) * Math.cos(th), r * Math.cos(phi), r * Math.sin(phi) * Math.sin(th));
  }

  var softTex = null;
  function softGlow() {
    if (softTex) return softTex;
    var c = document.createElement('canvas'); c.width = c.height = 96;
    var x = c.getContext('2d');
    var g = x.createRadialGradient(48, 48, 1, 48, 48, 47);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.35, 'rgba(255,226,170,.55)');
    g.addColorStop(1, 'rgba(255,200,110,0)');
    x.fillStyle = g; x.fillRect(0, 0, 96, 96);
    softTex = new THREE.CanvasTexture(c);
    return softTex;
  }

  var ICOL = { candle: 0xffd27a, ice: 0x9fd8ff, wave: 0x4fa8d8, drop: 0x6fc0e0, volcano: 0xff7a3c,
    glacier: 0xbfe4ff, crater: 0xd8d0c0, storm: 0xe2a05a, aurora: 0x7ff0c0, mountain: 0xd8c9a8,
    fish: 0x7fd8d0, sun: 0xffd27a };
  function makeCandle(r, ic) {
    var g = new THREE.Group();
    if (ic && ic !== 'candle') {           // مش شمعة: هالة بلون الأيقونة بس، من غير شمع
      var gl2 = new THREE.Sprite(new THREE.SpriteMaterial({
        map: softGlow(), color: ICOL[ic] || 0xffd27a, transparent: true, opacity: 0.85,
        depthWrite: false, blending: THREE.AdditiveBlending
      }));
      gl2.scale.set(r * 0.045, r * 0.045, 1);
      g.add(gl2);
      g.userData.glow = gl2;
      return g;
    }
    var h = r * 0.05;
    var wax = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.012, r * 0.014, h, 12),
      new THREE.MeshStandardMaterial({ color: 0xf3e6c8, roughness: 0.9, emissive: 0x2a2216 }));
    wax.position.y = h / 2;
    g.add(wax);
    var flame = new THREE.Sprite(new THREE.SpriteMaterial({
      map: softGlow(), color: 0xffb347, transparent: true, opacity: 0.95,
      depthWrite: false, blending: THREE.AdditiveBlending
    }));
    flame.scale.set(r * 0.02, r * 0.02, 1);
    flame.position.y = h * 1.06;
    g.add(flame);
    var glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: softGlow(), color: 0xffd27a, transparent: true, opacity: 0.55,
      depthWrite: false, blending: THREE.AdditiveBlending
    }));
    glow.scale.set(r * 0.05, r * 0.05, 1);
    glow.position.y = h * 0.92;
    g.add(glow);
    g.userData.flame = flame; g.userData.glow = glow;
    return g;
  }

  function syncBeacons() {
    if (!TRE || !TRE.treasures) return;
    visibleTreasures().forEach(function (t) {
      if (!t.body) return;                 // كنز موديل مستقل: مش على جسم
      var pv = pivots[t.body], b = byId[t.body];
      if (!pv || !b) return;
      var mesh = null;
      for (var i = 0; i < pv.children.length; i++) if (pv.children[i].isMesh) { mesh = pv.children[i]; break; }
      if (!mesh) return;
      for (var k = 0; k < beacons.length; k++) if (beacons[k].id === t.id && beacons[k].mesh === mesh) return;
      var r = bodyRadius(b);
      var g = makeCandle(r, t.icon);
      g.userData.treasure = t.id;
      var p = latLon(r * 1.01, t.lat, t.lon);
      g.position.copy(p);
      mesh.add(g);
      beacons.push({ id: t.id, group: g, mesh: mesh, body: t.body, r: r });
    });
  }

  function worldOf(bc) {
    var v = new THREE.Vector3();
    bc.group.getWorldPosition(v);
    return v;
  }

  var tLight = null;
  function fillLight() {
    if (tLight) return tLight;
    if (!scene) return null;
    tLight = new THREE.PointLight(0xffffff, 0, 0, 2);
    scene.add(tLight);
    return tLight;
  }

  function tickTreasure() {
    requestAnimationFrame(tickTreasure);
    if (!TRE) return;
    if (!beacons.length) syncBeacons();
    if (!pinEl) return;
    // كشاف خفيف من ناحية المشاهد وقت فتح كنز، عشان الجسم ما يبقاش أسود
    var fl = fillLight();
    var tOpen = document.body.classList.contains('treasure');
    if (fl) {
      fl.intensity = tOpen ? 0.14 : 0;
      if (tOpen) { fl.position.copy(camera.position); fl.distance = Math.max(1e-4, camR * 1.5); }
    }

    var bc = null, i;
    for (i = 0; i < beacons.length; i++) if (beacons[i].body === focusId) { bc = beacons[i]; break; }
    if (!bc) { pinEl.style.display = 'none'; pinTre = null; return; }
    var wp = worldOf(bc);
    var dist = camera.position.distanceTo(wp);
    var t = null;
    for (i = 0; i < TRE.treasures.length; i++) if (TRE.treasures[i].id === bc.id) t = TRE.treasures[i];
    if (dist > bc.r * 26) { pinEl.style.display = 'none'; pinTre = null; return; }
    var v = wp.clone().project(camera);
    if (v.z > 1 || v.z < -1) { pinEl.style.display = 'none'; pinTre = null; return; }
    var w = stage.clientWidth, h = stage.clientHeight;
    pinEl.style.display = 'flex';
    var px = (v.x * 0.5 + 0.5) * w, py = (-v.y * 0.5 + 0.5) * h;
    // خلّي العلامة جوه قرص الكوكب على الشاشة، وبعدين جوه حدود المسرح
    var bw = worldPos(focusId);
    var dcam = Math.max(1e-6, camera.position.distanceTo(bw));
    var vfov = camera.fov * Math.PI / 180;
    var discR = (bc.r / (dcam * Math.tan(vfov / 2))) * (h / 2);
    var ctr = bw.clone().project(camera);
    var ccx = (ctr.x * 0.5 + 0.5) * w, ccy = (-ctr.y * 0.5 + 0.5) * h;
    var dx = px - ccx, dy = py - ccy, dd = Math.hypot(dx, dy), lim = discR * 0.78;
    if (dd > lim && dd > 0.001) { px = ccx + dx / dd * lim; py = ccy + dy / dd * lim; }
    var lw = pinEl.offsetWidth || 180, lh = pinEl.offsetHeight || 34;
    px = Math.max(lw * 0.55, Math.min(w - lw * 0.55, px));
    py = Math.max(lh * 0.7, Math.min(h - lh * 0.7, py));
    pinEl.style.left = Math.round(px) + 'px';
    pinEl.style.top = Math.round(py) + 'px';
    if (pinTre !== t) {
      pinTre = t;
      tEl('tpin-tx').textContent = t ? t.title : '';
      var ring = pinEl.querySelector('.tpin-ring');
      if (ring) ring.textContent = treIcon(t);
      pinEl.classList.toggle('done', !!(t && achState[t.achievement.id]));
    }
    // حجم العلامة ثابت على الشاشة تقريبًا: بتكبر مع بُعد الكاميرا
    var k2 = Math.max(0.8, Math.min(7, dist / Math.max(1e-9, bc.r)));
    bc.group.scale.setScalar(k2 * 0.5);
  }

  function openTreasure(t) {
    if (!treVisible(t)) return;
    var icEl = document.querySelector('#tcard .tc-ic');
    if (icEl) icEl.textContent = treIcon(t);
    if (!t) return;
    curTre = t;
    var done = !!achState[t.achievement.id];
    tEl('tc-title').textContent = t.title;
    tEl('tc-place').textContent = t.place;
    var q = tEl('tc-quote');
    if (t.quote) { q.textContent = '«' + t.quote + '»'; q.style.display = ''; }
    else { q.textContent = 'الفيديو اللي بيتكلم عنها لسه ما نزلش — أول ما ينزل، جملته بتتحط هنا.'; q.style.display = ''; }
    var claim = tEl('tc-claim');
    claim.textContent = done ? 'الإنجاز معاك ✓' : 'خد الإنجاز';
    claim.classList.toggle('done', done);
    var play = tEl('tc-play');
    play.style.display = t.videoId ? '' : 'none';
    // الزرار نفسه يقول اللحظة، مش رقم لوحده في سطر خافت
    if (play) play.textContent = (t.videoId && t.t != null) ? ('▶ الفيديو من ' + mmss(t.t)) : '▶ الفيديو';
    var tm = tEl('tc-time');
    if (tm) {
      if (t.t != null) { tm.textContent = 'اللحظة في الفيديو: ' + mmss(t.t); tm.style.display = ''; }
      else { tm.textContent = 'اللحظة في الفيديو: مش متسجلة'; tm.style.display = ''; }
    }
    var md = tEl('tc-model');
    if (md) {
      if (t.model) { md.style.display = ''; md.onclick = function () { openModelFor(curTre); }; }
      else md.style.display = 'none';
    }
    var src = tEl('tc-src');
    if (t.place_source && /^https:\/\//.test(t.place_source.url)) { src.href = t.place_source.url; src.style.display = ''; }
    else src.style.display = 'none';
    document.body.classList.add('treasure');
    fixStage();
    var bc = null;
    for (var i = 0; i < beacons.length; i++) if (beacons[i].id === t.id) bc = beacons[i];
    if (bc) {
      var wp = worldOf(bc);
      var ctr = worldPos(focusId) || wp;
      if (target) target.copy(ctr);
      // نقف فوق الكنز نفسه: العلامة تبقى في قلب الديسك مش على الحرف
      var dir = wp.clone().sub(ctr);
      var sunDir = new THREE.Vector3(0, 0, 0).sub(ctr);
      if (dir.lengthSq() > 1e-12 && sunDir.lengthSq() > 1e-12) {
        dir.normalize(); sunDir.normalize();
        // نميل شوية ناحية الشمس عشان السطح يبان منوّر
        dir.multiplyScalar(0.62).add(sunDir.multiplyScalar(0.38)).normalize();
        theta = Math.atan2(dir.x, dir.z);
        phi = Math.min(2.5, Math.max(0.35, Math.acos(Math.max(-1, Math.min(1, dir.y)))));
      }
      fly = { t0: performance.now(), dur: 1400, fromR: camR, toR: Math.max(bc.r * 7, 0.0008) };
    }
  }
  function closeTreasure() { document.body.classList.remove('treasure'); fixStage(); }

  function claimTreasure() {
    if (!curTre) return;
    var id = curTre.achievement.id;
    if (achState[id]) return;
    achState[id] = new Date().toISOString();
    saveAch();
    tEl('tc-claim').textContent = 'الإنجاز معاك ✓';
    tEl('tc-claim').classList.add('done');
    toast('إنجاز جديد: ' + curTre.achievement.title);
    renderCab(); updateAchBtn();
    // الإنجاز بيفتح حاجة فعلاً: لو الكنز ليه موديل، الموديل هو المكافأة
    if (curTre.model) setTimeout(function () { openModelFor(curTre); }, 420);
  }

  function toast(msg) {
    var el2 = tEl('toast');
    if (!el2) return;
    el2.textContent = msg;
    el2.classList.add('show');
    clearTimeout(el2._t);
    el2._t = setTimeout(function () { el2.classList.remove('show'); }, 3200);
  }

  function updateAchBtn() {
    var n = tEl('achbtn-n');
    if (n) n.textContent = ar(achCount());
  }

  function renderCab() {
    var box = tEl('cab-body');
    if (!box || !TRE) return;
    var vis = visibleTreasures(), got = 0;
    vis.forEach(function (t) { if (achState[t.achievement.id]) got++; });
    tEl('cab-sub').textContent = 'فتحت ' + ar(got) + ' من ' + ar(vis.length);
    var h = '';
    vis.forEach(function (t) {
      var done = !!achState[t.achievement.id];
      h += '<button class="cab-card' + (done ? ' on' : '') + '" data-tre="' + esc(t.id) + '">';
      h += '<span class="cab-med">' + (done ? treIcon(t) : '\uD83D\uDD12') + '</span>';
      var where = t.where || ('على ' + bodyName(t.body));
      h += '<span class="cab-tx"><b>' + esc(done ? t.achievement.title : (t.model ? ('موديل: ' + t.title) : ('كنز مستخبي ' + where))) + '</b>';
      var sub = done ? t.achievement.desc : (t.riddle || ('فيه حاجة مستنية ' + where + ' — دوّر عليها'));
      h += '<i>' + esc(sub) + '</i></span>';
      h += '</button>';
    });
    box.innerHTML = h;
    updateAchBtn();
  }
  function bodyName(id) { return byId[id] ? byId[id].name : id; }

  // ٩٠ ثانية → ١:٣٠ بأرقام عربية-هندية
  function mmss(sec) {
    var s2 = Math.max(0, Math.round(sec));
    var m = Math.floor(s2 / 60), r = s2 % 60;
    return ar(m) + ':' + (r < 10 ? '٠' : '') + ar(r);
  }

  function openModelFor(t) {
    if (!t || !t.model) return;
    var f = window['open_' + t.model];
    if (f) f(t);
  }

  function openCab() {
    if (!TRE) return;
    renderCab();
    document.body.classList.remove('chon', 'vfocus', 'treasure');
    document.body.classList.add('cabopen');
  }
  function closeCab() { document.body.classList.remove('cabopen'); }

  function loadTreasures() {
    TRE = window.LBTREASURES || null;
    loadAch();
    if (TRE) { renderCab(); syncBeacons(); }
    if (!window.fetch) return;
    fetch(TRE_URL + '?t=' + Date.now(), { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) {
        if (!j || !j.treasures || !j.treasures.length) return;
        TRE = j; beacons = []; renderCab(); syncBeacons();
      })
      .catch(function () {});
  }

  // المسرح بيتغيّر مقاسه لما الكارت أو الخزانة يفتحوا — من غير ده الكوكب بيتمدّد
  if (window.ResizeObserver && stage) {
    try { new ResizeObserver(function () { resize(); }).observe(stage); } catch (e) {}
  }
  function fixStage() { setTimeout(function () { try { resize(); } catch (e) {} }, 80); setTimeout(function () { try { resize(); } catch (e) {} }, 320); }

  pinEl = tEl('tpin');
  if (pinEl) pinEl.addEventListener('click', function () { if (pinTre) { sfx(700, 0.1); openTreasure(pinTre); } });
  var tcClose = tEl('tc-close'); if (tcClose) tcClose.onclick = closeTreasure;
  var tcClaim = tEl('tc-claim'); if (tcClaim) tcClaim.onclick = claimTreasure;
  var tcPlay = tEl('tc-play');
  if (tcPlay) tcPlay.onclick = function () {
    if (!curTre || !curTre.videoId) return;
    var v = videoById(curTre.videoId);
    if (v) { var vv2 = {}; for (var k2 in v) vv2[k2] = v[k2];
      vv2.url = 'https://www.youtube.com/watch?v=' + curTre.videoId + (curTre.t != null ? ('&t=' + Math.round(curTre.t)) : '');
      playVideo(vv2); }
    else playVideo({ id: curTre.videoId, title: curTre.title, url: 'https://www.youtube.com/watch?v=' + curTre.videoId });
  };
  var achBtn = tEl('achbtn'); if (achBtn) achBtn.onclick = openCab;
  var cabClose = tEl('cab-close'); if (cabClose) cabClose.onclick = closeCab;
  var cabBody = tEl('cab-body');
  if (cabBody) cabBody.addEventListener('click', function (e) {
    var b = e.target && e.target.closest ? e.target.closest('[data-tre]') : null;
    if (!b) return;
    var id = b.getAttribute('data-tre');
    for (var i = 0; i < (TRE ? TRE.treasures.length : 0); i++) {
      if (TRE.treasures[i].id !== id) continue;
      var tt = TRE.treasures[i];
      closeCab();
      if (tt.model) { openTreasure(tt); setTimeout(function () { openModelFor(tt); }, 260); }
      else { travelTo(tt.body); setTimeout(function () { openTreasure(tt); }, 900); }
    }
  });

  window.LBTR = {
    setCur: function (t) { curTre = t; },
    claim: claimTreasure,
    ach: function () { return achState; },
    renderCab: renderCab,
    open: openTreasure,
    play: function (id, at) {
      if (!id) return;
      var v = videoById(id);
      var base = 'https://www.youtube.com/watch?v=' + id + (at != null ? ('&t=' + Math.round(at)) : '');
      if (v) { var vv = {}; for (var k in v) vv[k] = v[k]; vv.url = base; playVideo(vv); }
      else playVideo({ id: id, title: 'LampBook', url: base });
    }
  };

  loadTreasures();
  updateAchBtn();
  tickTreasure();
  (function () {
    if (/#ach/.test(location.hash || '')) setTimeout(openCab, 700);
    var m = /#treasure=([A-Za-z0-9_-]+)/.exec(location.hash || '');
    if (m) setTimeout(function () {
      for (var i = 0; i < (TRE ? TRE.treasures.length : 0); i++) {
        if (TRE.treasures[i].id === m[1]) { travelTo(TRE.treasures[i].body); openTreasure(TRE.treasures[i]); }
      }
    }, 900);
  })();

  /* ===== 2.8 — خانة تطبيقاتنا ===== */
  var APPS = null;
  var APPS_URL = 'https://raw.githubusercontent.com/omegalampo7-ops/lampbook-feed/main/apps.json';

  function renderApps() {
    var box = tEl('apps-body');
    if (!box || !APPS) return;
    var h = '';
    APPS.apps.forEach(function (a) {
      var u = /^https:\/\//.test(a.url || '') ? a.url : '#';
      h += '<a class="cab-card app" href="' + esc(u) + '" target="_blank" rel="noopener">';
      h += '<span class="cab-med on">' + esc(a.icon || '📦') + '</span>';
      h += '<span class="cab-tx"><b>' + esc(a.name) + '</b><i>' + esc(a.line || '') + '</i></span>';
      h += '<span class="app-tag">' + esc(a.tag || '') + '</span></a>';
    });
    box.innerHTML = h;
  }
  function openApps() {
    if (!APPS) return;
    renderApps();
    document.body.classList.remove('chon', 'vfocus', 'treasure', 'cabopen');
    document.body.classList.add('appsopen');
  }
  function closeApps() { document.body.classList.remove('appsopen'); }

  APPS = window.LBAPPS || null;
  if (APPS) renderApps();
  if (window.fetch) {
    fetch(APPS_URL + '?t=' + Date.now(), { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) { if (j && j.apps && j.apps.length) { APPS = j; renderApps(); } })
      .catch(function () {});
  }
  var appsBtn = tEl('appsbtn');
  if (appsBtn) appsBtn.onclick = function () { var t = tEl('tools'); if (t) t.classList.remove('show'); openApps(); };
  var appsClose = tEl('apps-close');
  if (appsClose) appsClose.onclick = closeApps;
  if (/#apps/.test(location.hash || '')) setTimeout(openApps, 600);

  if (document.readyState === 'complete') boot();
  else window.addEventListener('load', boot);
  // 2.9 — رجوع من وضع السطح: الكاميرا تبعد شوية عن الجسم
  window.lbSurfExit = function () {
    var b = byId[focusId];
    if (b && b.radius_km) camRTarget = Math.max(0.12, bodyRadius(b) * 4.2);
    userZoomed = false;
  };
  window.addEventListener('resize', resize);
})();
// أرقام اللوحة أكبر من النص حواليها: الفاصلة العربية ٫ صغيرة، فبتضيع لو الرقم بنفس حجم الشرح.
(function () {
  var CSS = '#bmeta .nm,#facts .nm{font-size:1.35em;font-weight:700;color:#DCC79A;letter-spacing:.2px;white-space:nowrap}'
    + '#bmeta .nm i.sep,#facts .nm i.sep{font-style:normal;font-size:1.5em;line-height:0;padding:0}';
  function style() {
    if (document.getElementById('nm-style')) return;
    var s = document.createElement('style'); s.id = 'nm-style'; s.textContent = CSS;
    (document.head || document.documentElement).appendChild(s);
  }
  function wrap(el) {
    if (!el) return;
    if (el.querySelector('.nm')) return;
    var h = el.innerHTML;
    if (!/[٠-٩]/.test(h)) return;
    var n = h.replace(/([٠-٩][٠-٩٫٬]*)/g, function (m) {
      return '<span class="nm">' + m.replace(/[٫٬]/g, '<i class="sep">$&</i>') + '</span>';
    });
    if (n !== h) el.innerHTML = n;
  }
  function boot() {
    style();
    ['bmeta', 'facts'].forEach(function (id) {
      var el = document.getElementById(id);
      if (!el || !window.MutationObserver) return;
      var mo = new MutationObserver(function () { mo.disconnect(); wrap(el); mo.observe(el, { childList: true, subtree: true }); });
      mo.observe(el, { childList: true, subtree: true });
      wrap(el);
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
/* ===== 2.9 — موديل 3D: الثقب الأسود (الكنز bh-lens) =====
   مسار الضوء بيتحسب مرة واحدة في LUT، وبعد كده كل فريم تلوين رخيص.
   من غير ملف موديل ولا تكستشر — كله شيدر، فالحجم كيلوبايتات. */
(function () {
  'use strict';
  if (window.__bhLoaded) return;
  window.__bhLoaded = true;

  var VERT = [
    'attribute vec2 aPos;',
    'void main(){ gl_Position = vec4(aPos, 0.0, 1.0); }'
  ].join('\n');

  // ---- مرة واحدة: مسار الضوء حوالين الثقب (Schwarzschild، Rs = 1) ----
  var MARCH = [
    'precision highp float;',
    'uniform vec2 uRes;',
    'uniform vec3 uCam, uR, uU, uF;',
    'uniform float uTan, uAsp, uIn, uOut, uDith;',
    'float hash21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }',
    'void main(){',
    '  vec2 uv = (gl_FragCoord.xy / uRes) * 2.0 - 1.0;',
    '  vec3 dir = normalize(uF + uR * (uv.x * uTan * uAsp) + uU * (uv.y * uTan));',
    '  vec3 pos = uCam, vel = dir;',
    '  float b = length(cross(uCam, dir));',
    '  float hit = 0.0, rad = 0.0, az = 0.0, cov = 0.0;',
    '  if (b < uOut + 1.5 && dot(pos, vel) < 0.0) {',
    '    vec3 hh = cross(pos, vel); float h2 = dot(hh, hh);',
    '    for (int i = 0; i < 190; i++) {',
    '      float r = length(pos);',
    '      if (r < 1.0) break;',
    '      float dt = clamp(0.035 * r, 0.008, 1.0);',
    '      vec3 acc = -1.5 * h2 * pos / (r * r * r * r * r);',
    '      vec3 nv = vel + acc * dt;',
    '      vec3 np = pos + nv * dt;',
    '      if (pos.y * np.y < 0.0) {',
    '        float s = pos.y / (pos.y - np.y);',
    '        vec3 pp = mix(pos, np, s);',
    '        float rr = length(vec2(pp.x, pp.z));',
    '        if (rr > uIn - 0.45) {',
    '          hit = 1.0; rad = rr; az = atan(pp.z, pp.x);',
    '          cov = smoothstep(uIn - 0.7, uIn + 0.6, rr) * (1.0 - smoothstep(uOut - 2.4, uOut + 0.2, rr));',
    '          break;',
    '        }',
    '      }',
    '      pos = np; vel = nv;',
    '      if (r > 80.0) break;',
    '    }',
    '  }',
    '  float rn = clamp((rad - uIn) / (uOut - uIn), 0.0, 1.0);',
    '  float an = az / 6.2831853 + 0.5;',
    '  gl_FragColor = vec4(rn + uDith * (hash21(gl_FragCoord.xy) - 0.5),',
    '                      an + uDith * (hash21(gl_FragCoord.xy + 37.0) - 0.5), cov, hit);',
    '}'
  ].join('\n');

  // ---- كل فريم: تلوين القرص + عدسة النجوم + حلقة الفوتونات ----
  var SHADE = [
    'precision highp float;',
    'uniform sampler2D uLut;',
    'uniform vec2 uRes;',
    'uniform vec3 uCam, uR, uU, uF;',
    'uniform float uTan, uAsp, uIn, uOut, uT, uZoom, uRoll;',
    'uniform vec2 uLutTexel;',
    'const float BC = 2.5980762;',
    'float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }',
    'float vn(vec2 p){',
    '  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);',
    '  float a = h21(i), b = h21(i + vec2(1.0, 0.0)), c = h21(i + vec2(0.0, 1.0)), d = h21(i + vec2(1.0, 1.0));',
    '  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);',
    '}',
    'vec3 discCol(float rn, float rad, float az, vec3 p){',
    '  float spin = 5.2 / pow(rad, 1.5);',
    '  float a = az - uT * spin;',
    '  float lr = log(rad);',
    '  float w = 1.6 * sin(a * 1.3 + 0.7) + 0.9 * sin(a * 3.1 - 1.9);',
    '  float n = 0.50 * vn(vec2(a * 4.2 + lr * 1.6, lr * 9.0 + w))',
    '          + 0.32 * vn(vec2(a * 12.0 - lr * 3.0, lr * 23.0 + 7.0 + w * 1.7))',
    '          + 0.18 * vn(vec2(a * 29.0 + lr * 5.0, lr * 52.0 + 2.0 - w));',
    '  n = pow(clamp(0.18 + 1.35 * n, 0.0, 1.8), 2.0);',
    '  float bright = pow(uIn / rad, 1.45);',
    '  float edge = smoothstep(0.0, 0.06, rn) * (1.0 - smoothstep(0.55, 1.0, rn));',
    '  vec3 hot = vec3(1.0, 0.98, 0.94);',
    '  vec3 mid = vec3(1.0, 0.66, 0.28);',
    '  vec3 cool = vec3(0.42, 0.10, 0.02);',
    '  vec3 c = mix(hot, mid, smoothstep(0.0, 0.40, rn));',
    '  c = mix(c, cool, smoothstep(0.40, 1.0, rn));',
    '  vec3 vdir = normalize(cross(vec3(0.0, 1.0, 0.0), p));',
    '  float ct = dot(vdir, normalize(uCam - p));',
    '  float beta = 0.44;',
    '  float dop = pow(1.0 / max(0.35, 1.0 - beta * ct), 2.4) * (1.0 + 0.55 * ct);',
    '  vec3 tint = mix(vec3(1.0, 0.72, 0.45), vec3(0.86, 0.93, 1.0), clamp(ct * 1.2, 0.0, 1.0));',
    '  return c * tint * bright * n * edge * dop * 3.1;',
    '}',
    'vec3 bend(vec3 d, float b){',
    '  float a = 2.0 / max(b, BC);',
    '  a = min(a * (1.0 + 0.42 * max(0.0, 4.2 - b)), 2.4);',
    '  vec3 toBH = normalize(-uCam);',
    '  vec3 n = cross(d, toBH);',
    '  float nl = length(n);',
    '  if (nl < 1e-4) return d;',
    '  n /= nl;',
    '  float ca = cos(a), sa = sin(a);',
    '  return normalize(d * ca + cross(n, d) * sa);',
    '}',
    'vec3 sky(vec3 d){',
    '  float th = atan(d.z, d.x), ph = asin(clamp(d.y, -1.0, 1.0));',
    '  vec2 g = vec2(th, ph) * 150.0;',
    '  vec2 id = floor(g), f = fract(g) - 0.5;',
    '  float h = h21(id);',
    '  float st = 0.0;',
    '  if (h > 0.966) {',
    '    vec2 off = (vec2(h21(id + 3.1), h21(id + 8.7)) - 0.5) * 0.62;',
    '    float dd = length(f - off);',
    '    st = exp(-dd * dd * 620.0) * (0.18 + 0.82 * h21(id + 5.5));',
    '  }',
    '  float band = vn(vec2(th * 1.6, ph * 5.0)) * vn(vec2(th * 3.1, ph * 2.0));',
    '  vec3 col = vec3(st) * vec3(1.0, 0.96, 0.90);',
    '  col += vec3(0.05, 0.055, 0.085) * band * 0.55;',
    '  col += vec3(0.012, 0.014, 0.022);',
    '  return col;',
    '}',
    'void main(){',
    '  vec2 uv = (gl_FragCoord.xy / uRes) * 2.0 - 1.0;',
    '  float c = cos(uRoll), s = sin(uRoll);',
    '  vec2 q = vec2(c * uv.x - s * uv.y, s * uv.x + c * uv.y) / uZoom;',
    '  vec3 dir = normalize(uF + uR * (q.x * uTan * uAsp) + uU * (q.y * uTan));',
    '  float b = length(cross(uCam, dir));',
    '  vec2 luv = q * 0.5 + 0.5;',
    '  vec4 L = texture2D(uLut, luv);',
    '  vec2 tx = uLutTexel;',
    '  float ca = L.b;',
    '  float cb = texture2D(uLut, luv + vec2(tx.x * 1.6, 0.0)).b;',
    '  float cc = texture2D(uLut, luv + vec2(0.0, tx.y * 1.6)).b;',
    '  float cd = texture2D(uLut, luv + tx * 0.8).b;',
    '  float cov = (ca * 2.0 + cb + cc + cd) * 0.2;',
    '  float pw = 0.0065;',
    '  float sh = 1.0 - smoothstep(BC * (1.0 - pw), BC * (1.0 + pw), b);',
    '  float lit = 1.0 - sh;',
    '  cov = smoothstep(0.06, 0.55, cov) * step(0.02, L.a);',
    '  float rn = clamp(L.r, 0.0, 1.0), rad = mix(uIn, uOut, rn), az = (L.g - 0.5) * 6.2831853;',
    '  vec3 p = vec3(rad * cos(az), 0.0, rad * sin(az));',
    '  vec3 skyc = sky(bend(dir, b)) * lit;',
    '  vec3 col = mix(skyc, discCol(rn, rad, az, p) * lit, cov);',
    '  float ring = exp(-pow((b - BC) / 0.052, 2.0));',
    '  col += vec3(1.0, 0.87, 0.66) * ring * 0.95;',
    '  col += vec3(1.0, 0.62, 0.30) * exp(-pow((b - BC) / 0.75, 2.0)) * 0.17 * lit;',
    '  col = vec3(1.0) - exp(-col * 1.55);',
    '  col = pow(col, vec3(0.86));',
    '  float vig = smoothstep(1.55, 0.35, length(uv * vec2(0.92, 1.0)));',
    '  col *= mix(0.72, 1.0, vig);',
    '  col += (h21(gl_FragCoord.xy + fract(uT) * 91.7) - 0.5) * 0.014;',
    '  col += (h21(gl_FragCoord.yx * 1.7 + 13.0) - 0.5) * 0.006;',
    '  gl_FragColor = vec4(col, 1.0);',
    '}'
  ].join('\n');

  var st = { gl: null, ok: false, open: false, lut: null, fbo: null, progM: null, progS: null,
             quad: null, W: 0, H: 0, LW: 0, LH: 0, raf: 0, t0: 0, fixedTime: null, el: null };

  // هندسة المشهد: كاميرا ثابتة، القرص من ٣ لـ ١٣ نصف قطر شفارتزشيلد
  var CAM = (function () {
    var D = 20.0, el = 15.0 * Math.PI / 180;
    var pos = [0, Math.sin(el) * D, Math.cos(el) * D];
    var L = Math.hypot(pos[1], pos[2]);
    var f = [-pos[0] / L, -pos[1] / L, -pos[2] / L];
    var r = [-f[2], 0, f[0]]; var rl = Math.hypot(r[0], r[2]); r = [r[0] / rl, 0, r[2] / rl];
    var u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
    var pit = -5.0 * Math.PI / 180, cp = Math.cos(pit), sp = Math.sin(pit);
    var f2 = [f[0] * cp + u[0] * sp, f[1] * cp + u[1] * sp, f[2] * cp + u[2] * sp];
    var u2 = [u[0] * cp - f[0] * sp, u[1] * cp - f[1] * sp, u[2] * cp - f[2] * sp];
    return { pos: pos, r: r, u: u2, f: f2, tan: Math.tan(26 * Math.PI / 180), din: 3.0, dout: 12.0 };
  })();

  function glInit(cv) {
    var gl = cv.getContext('webgl', { antialias: false, alpha: false, depth: false,
      stencil: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' })
      || cv.getContext('experimental-webgl');
    if (!gl) return null;
    function sh(type, src) {
      var s = gl.createShader(type);
      gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        console.error('bh shader', gl.getShaderInfoLog(s)); return null;
      }
      return s;
    }
    function prog(vs, fs) {
      var p = gl.createProgram();
      var a = sh(gl.VERTEX_SHADER, vs), b = sh(gl.FRAGMENT_SHADER, fs);
      if (!a || !b) return null;
      gl.attachShader(p, a); gl.attachShader(p, b);
      gl.bindAttribLocation(p, 0, 'aPos');
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
        console.error('bh link', gl.getProgramInfoLog(p)); return null;
      }
      return p;
    }
    st.progM = prog(VERT, MARCH);
    st.progS = prog(VERT, SHADE);
    if (!st.progM || !st.progS) return null;
    var q = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, q);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    st.quad = q;
    st.gl = gl;
    return gl;
  }

  function uni(gl, p, n) { return gl.getUniformLocation(p, n); }

  function setCam(gl, p) {
    gl.uniform3fv(uni(gl, p, 'uCam'), CAM.pos);
    gl.uniform3fv(uni(gl, p, 'uR'), CAM.r);
    gl.uniform3fv(uni(gl, p, 'uU'), CAM.u);
    gl.uniform3fv(uni(gl, p, 'uF'), CAM.f);
    gl.uniform1f(uni(gl, p, 'uTan'), CAM.tan);
    gl.uniform1f(uni(gl, p, 'uAsp'), st.W / st.H);
    gl.uniform1f(uni(gl, p, 'uIn'), CAM.din);
    gl.uniform1f(uni(gl, p, 'uOut'), CAM.dout);
    gl.uniform2f(uni(gl, p, 'uRes'), st.W, st.H);
  }

  function buildLut() {
    var gl = st.gl;
    st.LW = st.W;
    st.LH = st.H;
    if (st.lut) gl.deleteTexture(st.lut);
    if (st.fbo) gl.deleteFramebuffer(st.fbo);
    var hf = null;
    if (!st.hfChecked) {
      st.hfChecked = true;
      if (window.__bhNoHalf) { st.hfType = 0; return buildLut(); }
      var e1 = gl.getExtension('OES_texture_half_float');
      var e2 = gl.getExtension('OES_texture_half_float_linear');
      var e3 = gl.getExtension('EXT_color_buffer_half_float') || gl.getExtension('WEBGL_color_buffer_float');
      st.hfType = (e1 && e2 && e3) ? e1.HALF_FLOAT_OES : 0;
    }
    if (st.hfType) hf = st.hfType;
    var tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    if (hf) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, st.LW, st.LH, 0, gl.RGBA, hf, null);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, st.LW, st.LH, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    var fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    var fbs = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    if (fbs !== gl.FRAMEBUFFER_COMPLETE && hf) {
      st.hfType = 0;
      gl.deleteTexture(tex); gl.deleteFramebuffer(fb);
      return buildLut();
    }
    gl.viewport(0, 0, st.LW, st.LH);
    gl.useProgram(st.progM);
    gl.bindBuffer(gl.ARRAY_BUFFER, st.quad);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    setCam(gl, st.progM);
    gl.uniform2f(uni(gl, st.progM, 'uRes'), st.LW, st.LH);
    gl.uniform1f(uni(gl, st.progM, 'uDith'), hf ? 0.0 : (1.0 / 255.0));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    st.lut = tex; st.fbo = fb;
  }

  function drawShade(t) {
    var gl = st.gl; if (!gl) return;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, st.W, st.H);
    gl.useProgram(st.progS);
    gl.bindBuffer(gl.ARRAY_BUFFER, st.quad);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    setCam(gl, st.progS);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, st.lut);
    gl.uniform1i(uni(gl, st.progS, 'uLut'), 0);
    gl.uniform1f(uni(gl, st.progS, 'uT'), t);
    gl.uniform1f(uni(gl, st.progS, 'uZoom'), 1.0 + 0.035 * Math.sin(t * 0.21));
    gl.uniform1f(uni(gl, st.progS, 'uRoll'), 0.022 * Math.sin(t * 0.13));
    gl.uniform2f(uni(gl, st.progS, 'uLutTexel'), 1 / st.LW, 1 / st.LH);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function loop(now) {
    if (!st.open) return;
    var t = st.fixedTime != null ? st.fixedTime : (now - st.t0) / 1000;
    drawShade(t);
    st.raf = requestAnimationFrame(loop);
  }

  function css() {
    if (document.getElementById('bh-css')) return;
    var s = document.createElement('style'); s.id = 'bh-css';
    s.textContent = [
      '#bhview{position:fixed;inset:0;z-index:88;display:none;background:#000;overflow:hidden}',
      'body.bhopen #bhview{display:block}',
      '#bhcv{position:absolute;inset:0;width:100%;height:100%;display:block}',
      '.bh-top{position:absolute;top:0;left:0;right:0;display:flex;align-items:center;gap:10px;padding:calc(10px + env(safe-area-inset-top,0px)) 12px 10px;background:linear-gradient(180deg,rgba(0,0,0,.85),rgba(0,0,0,0));pointer-events:none}',
      '.bh-ttl{flex:1 1 auto;color:#F2E4C0;font-size:13px;line-height:1.35;text-shadow:0 2px 10px #000}',
      '.bh-ttl b{display:block;font-size:16px;color:#FFD9A0}',
      '.bh-x{pointer-events:auto;width:34px;height:34px;border-radius:50%;border:1px solid #4a3d26;background:rgba(18,13,7,.85);color:#E8D9AE;font-size:15px;font-family:inherit}',
      '.bh-bot{position:absolute;left:10px;right:10px;bottom:calc(10px + env(safe-area-inset-bottom,0px));padding:11px 12px;border:1px solid #4a3d26;border-radius:16px;background:linear-gradient(180deg,rgba(26,19,11,.90),rgba(8,6,3,.94));backdrop-filter:blur(6px)}',
      '.bh-cap{color:#D9C8A2;font-size:12px;line-height:1.55;margin-bottom:9px}',
      '.bh-acts{display:flex;gap:7px}',
      '.bh-acts .vc-b{flex:1 1 auto;padding:10px 4px;border-radius:11px;border:1px solid #3b3122;background:#171208;color:#E8D9AE;font-family:inherit;font-size:11px;text-align:center;text-decoration:none;display:block;line-height:1.3}',
      '.bh-acts .vc-b.main{background:linear-gradient(180deg,#E8C766,#C9A438);color:#1a1408;font-weight:700;border-color:#E8C766}',
      '.bh-acts .vc-b.done{background:#1d2a1a;border-color:#3d5a35;color:#B9E3A4;font-weight:700}',
      '.bh-load{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:#C9B489;font-size:13px;letter-spacing:.3px}',
      '.bh-tag{position:absolute;top:calc(52px + env(safe-area-inset-top,0px));right:12px;font-size:10.5px;color:#8E7C57;border:1px solid #3b3122;border-radius:9px;padding:3px 7px;background:rgba(10,8,4,.7)}'
    ].join('\n');
    (document.head || document.documentElement).appendChild(s);
  }

  function arNum(n) {
    return String(n).replace(/[0-9]/g, function (d) { return '\u0660\u0661\u0662\u0663\u0664\u0665\u0666\u0667\u0668\u0669'[+d]; });
  }

  function buildDom() {
    if (st.el) return st.el;
    css();
    var d = document.createElement('section');
    d.id = 'bhview';
    d.setAttribute('aria-label', 'موديل الثقب الأسود');
    d.innerHTML = '<canvas id="bhcv"></canvas>'
      + '<div class="bh-load" id="bh-load">بجهّز الموديل…</div>'
      + '<div class="bh-top"><div class="bh-ttl"><b>أفق الحدث</b>الثقب الأسود يلوي ضوء ما خلفه</div>'
      + '<button class="bh-x" id="bh-x" type="button" aria-label="إغلاق">\u2715</button></div>'
      + '<div class="bh-tag">موديل ثلاثي الأبعاد \u00b7 شيدر</div>'
      + '<div class="bh-bot"><div class="bh-cap" id="bh-cap"></div>'
      + '<div class="bh-acts"><button class="vc-b main" id="bh-claim" type="button">خد الإنجاز</button>'
      + '<button class="vc-b" id="bh-play" type="button">الفيديو</button>'
      + '<a class="vc-b" id="bh-src" href="#" target="_blank" rel="noopener" style="display:none">المصدر العلمي</a></div></div>';
    document.body.appendChild(d);
    st.el = d;
    d.querySelector('#bh-x').onclick = function () { close(); };
    d.querySelector('#bh-play').onclick = function () {
      var t = st.tre;
      close();
      if (t && window.LBTR && window.LBTR.play) window.LBTR.play(t.videoId);
    };
    d.querySelector('#bh-claim').onclick = function () {
      var t = st.tre;
      if (!t || !window.LBTR) return;
      window.LBTR.setCur(t);
      window.LBTR.claim();
      paintClaim();
    };
    return d;
  }

  function paintClaim() {
    var b = document.getElementById('bh-claim');
    if (!b) return;
    var t = st.tre;
    var done = !!(t && window.LBTR && window.LBTR.ach() && window.LBTR.ach()[t.achievement.id]);
    b.textContent = done ? 'الإنجاز معاك \u2713' : 'خد الإنجاز';
    b.className = 'vc-b' + (done ? ' done' : ' main');
  }

  function sizeUp(cv) {
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var w = Math.max(240, Math.round(cv.clientWidth * dpr));
    var h = Math.max(240, Math.round(cv.clientHeight * dpr));
    if (w > 1000) { h = Math.round(h * 1000 / w); w = 1000; }
    cv.width = w; cv.height = h;
    st.W = w; st.H = h;
  }

  function flush() {
    var gl = st.gl;
    if (!gl) return;
    var px = new Uint8Array(4);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
  }

  function open(tre) {
    st.tre = tre;
    buildDom();
    document.body.classList.add('bhopen');
    st.open = true;
    var cv = document.getElementById('bhcv');
    var load = document.getElementById('bh-load');
    var cap = document.getElementById('bh-cap');
    var src = document.getElementById('bh-src');
    if (src) {
      var su = tre && tre.place_source && /^https:\/\//.test(tre.place_source.url) ? tre.place_source.url : '';
      if (su) { src.href = su; src.style.display = ''; } else { src.style.display = 'none'; }
    }
    if (cap) cap.textContent = (tre && tre.quote) ? ('\u00ab' + tre.quote + '\u00bb') : '';
    paintClaim();
    if (load) { load.textContent = 'بجهّز الموديل\u2026'; load.style.display = 'flex'; }
    if (!st.gl) {
      sizeUp(cv);
      if (!glInit(cv)) {
        if (load) load.textContent = 'جهازك مش بيدعم WebGL \u2014 الموديل مش هيشتغل هنا.';
        return;
      }
      st.ok = true;
    } else {
      sizeUp(cv);
    }
    st.fixedTime = null;
    st.t0 = performance.now();
    var go = function () {
      var t0 = performance.now();
      try { buildLut(); flush(); } catch (e) { console.error(e); }
      st.buildMs = Math.round(performance.now() - t0);
      if (load) load.style.display = 'none';
      drawShade(0);
      st.t0 = performance.now();
      cancelAnimationFrame(st.raf);
      st.raf = requestAnimationFrame(loop);
    };
    setTimeout(go, 60);
  }

  function close() {
    st.open = false;
    cancelAnimationFrame(st.raf);
    document.body.classList.remove('bhopen');
    if (window.LBTR && window.LBTR.renderCab) window.LBTR.renderCab();
  }

  window.openBH = open;
  window.open_bh = open;
  window.closeBH = close;
  window.__bhSetTime = function (t) { st.fixedTime = t; drawShade(t); };
  window.__bhInfo = function () { return { w: st.W, h: st.H, lw: st.LW, lh: st.LH, ok: !!st.ok, ms: st.buildMs || 0, halfFloat: !!st.hfType }; };
  window.__bhBench = function (n) {
    var t0 = performance.now();
    for (var i = 0; i < n; i++) drawShade(1.0 + i * 0.05);
    flush();
    return Math.round((performance.now() - t0) / n * 10) / 10;
  };

  window.addEventListener('resize', function () {
    if (!st.open || !st.gl) return;
    var cv = document.getElementById('bhcv');
    sizeUp(cv); buildLut(); drawShade(st.fixedTime != null ? st.fixedTime : 0);
  });
})();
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
    title: 'كالوريس على عطارد', sub: 'فوهات القطبين — نهار ٤٣٠ درجة وليل ١٨٠ تحت الصفر',
    build: function (sc, st) {
      sc.fog = null;
      if (st.hemi) { st.hemi.color.setHex(0xc8d0da); st.hemi.groundColor.setHex(0x101014); st.hemi.intensity = 0.18; }
      if (st.sun) { st.sun.color.setHex(0xffffff); st.sun.intensity = 1.6; st.sun.position.set(-8, 2.0, 5); }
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
  ['mercury', 'candle', 'europa', 'spots', 'oxygen'].forEach(function (m) { window['open_' + m] = open; });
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
