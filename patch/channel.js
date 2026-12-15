/*
 * Copyright (c) 2026 OMEGA Song (أوميجا سونج). All rights reserved.
 * This file is part of LampBook, proprietary software.
 * Copying, modification or distribution without written permission is prohibited.
 * See the LICENSE file in the repository root. Contact: omegasong9@gmail.com
 */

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
    if (s.url) { var m = /^https?:\/\/([^\/]+)/.exec(s.url); return m ? m[1].replace(/^www\./, '') : s.url; }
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
    // الفيد بيوصل من النت بعد ما الكنوز اتحمّلت: من غير ده كنز فيديو جديد يفضل مخفي لحد ما التطبيق يتقفل ويتفتح
    try { if (window.LBTREASURES) { renderCab(); syncBeacons(); } } catch (e) {}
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
    var kd = v.topic && v.topic.kind;
    fb.style.display = v.topic ? '' : 'none';
    fb.textContent = kd === 'body' ? 'تفاصيل الجسم'
      : kd === 'galaxy' ? 'شوف المجرّة'
      : kd === 'solar' ? 'النظام الشمسي'
      : kd === 'missions' ? 'المهمّات'
      : 'شوف المكان';
    focusTopic(v.topic);
    try { localStorage.setItem('lbseen', v.id); } catch (e) {}
    var dot = el('chb-dot'); if (dot) dot.style.display = 'none';
  }
  function closeVideo() { document.body.classList.remove('vfocus'); openChannel(); }

  // المشغّل جوه الـWebView ممكن يفضل إطار أسود (يوتيوب مش بيشتغل جوه التطبيق على ناس كتير).
  // فمفيش سكوت: الزرار فوق الإطار من أول لحظة، ولو مفيش تشغيل في ٤ ثواني البانل بياخد مكان الإطار.
  var plTimer = null, plAlive = false;
  function plAliveNow() {
    plAlive = true;
    document.body.classList.remove('plfail');
  }
  window.addEventListener('message', function (e) {
    var o = String(e.origin || '');
    if (o.indexOf('youtube.com') < 0 && o.indexOf('youtube-nocookie.com') < 0) return;
    var d = e.data;
    if (typeof d === 'string') { try { d = JSON.parse(d); } catch (err) { return; } }
    if (!d || !d.event) return;
    // info 1 = بيشتغل، 3 = بيحمّل؛ الاتنين معناهم إن المشغّل عايش وبيحاول يشغّل
    if (d.event === 'onStateChange' && (d.info === 1 || d.info === 3)) plAliveNow();
  });
  function playVideo(v) {
    if (!v) return;
    // لو الرابط فيه لحظة محددة (&t=)، المشغل يبدأ منها بدل أول الفيديو
    var at = null, mt = /[?&]t=(\d+)/.exec(String(v.url || ''));
    if (mt) at = mt[1];
    el('pl-frame').src = 'https://www.youtube.com/embed/' + encodeURIComponent(v.id) +
      '?autoplay=1&rel=0&playsinline=1&modestbranding=1&enablejsapi=1' + (at ? ('&start=' + at) : '');
    el('pl-title').textContent = v.title;
    el('pl-ext').href = v.url;
    var t1 = el('pl-ext-top'); if (t1) t1.href = v.url;
    var t2 = el('pl-ext-fail'); if (t2) t2.href = v.url;
    document.body.classList.remove('plfail');
    plAlive = false;
    if (plTimer) clearTimeout(plTimer);
    plTimer = setTimeout(function () {
      if (!plAlive && document.body.classList.contains('plon')) document.body.classList.add('plfail');
    }, 4000);
    document.body.classList.add('plon');
  }
  function closePlayer() {
    if (plTimer) clearTimeout(plTimer);
    document.body.classList.remove('plfail');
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
