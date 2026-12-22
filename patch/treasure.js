/*
 * Copyright (c) 2026 OMEGA Song (أوميجا سونج). All rights reserved.
 * This file is part of LampBook, proprietary software.
 * Copying, modification or distribution without written permission is prohibited.
 * See the LICENSE file in the repository root. Contact: omegasong9@gmail.com
 */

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
    // الإنجاز اللي المستخدم خده ما يختفيش لو الفيديو خرج من آخر ١٥ فيديو في الفيد
    if (t.achievement && achState && achState[t.achievement.id]) return true;
    // الظهور محسوب وقت التصدير: فيديو علنى أو unlisted = ظاهر، private أو من غير فيديو = مخفى.
    // قبل كده كان بيتشرط إن الفيديو يبقى فى آخر ٢٤ فيديو فى الفيد، فكنز قديم كان بيختفى
    // كل ما فيديو جديد ينزل — يعنى كنز اتفتح مرة يضيع. الرقم بقى من البيانات مش من نافذة الفيد.
    if (typeof t.visible === 'boolean') return t.visible;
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
    // العرض ياخد أرضية الرقم زيّ اللينك بالظبط: 4.5 ثانية تظهر ٠:٠٤ وتفتح على t=4
    var s2 = Math.max(0, Math.floor(sec));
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
      vv2.url = 'https://www.youtube.com/watch?v=' + curTre.videoId + (curTre.t != null ? ('&t=' + Math.floor(curTre.t)) : '');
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
      var base = 'https://www.youtube.com/watch?v=' + id + (at != null ? ('&t=' + Math.floor(at)) : '');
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
