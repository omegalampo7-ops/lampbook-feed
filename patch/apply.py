# Copyright (c) 2026 OMEGA Song (أوميجا سونج). All rights reserved.
# This file is part of LampBook, proprietary software.
# Copying, modification or distribution without written permission is prohibited.
# See the LICENSE file in the repository root. Contact: omegasong9@gmail.com

import io, os, shutil, sys

PDIR = os.path.dirname(os.path.abspath(__file__))
ROOT = os.environ.get('LB_ROOT', os.path.join(os.path.dirname(PDIR), 'assets'))


def read_patch(name):
    """ملف patch من مجلد السكربت نفسه — ممنوع أي مسار ثابت."""
    fp = os.path.join(PDIR, name)
    if not os.path.exists(fp):
        raise PatchError('ملف الـpatch ناقص: %s — البناء واقف.' % fp)
    with open(fp, encoding='utf-8') as f:
        return f.read()


class PatchError(Exception):
    pass


def _hook(t, v, tb):
    if isinstance(v, PatchError):
        print('\nBUILD STOPPED — ' + str(v) + '\n', file=sys.stderr)
        os._exit(2)
    sys.__excepthook__(t, v, tb)


sys.excepthook = _hook

# ---------- حارس الأصول: المصدر لازم يكون أصول 2.6 النضيفة ----------
SRC = os.environ.get('LB_SRC')
if SRC:
    _marks = ('FEED_URL', 'lbBodyVideo', 'chbtn', 'achbtn', 'LBTREASURES', 'openModelFor')
    _bad = []
    for _f in (os.path.join(SRC, 'js', 'app.js'), os.path.join(SRC, 'index.html')):
        if not os.path.exists(_f):
            raise PatchError('حارس الأصول: مش لاقي %s.' % _f)
        _t = open(_f, encoding='utf-8').read()
        for _m in _marks:
            if _m in _t and _m not in _bad:
                _bad.append(_m)
    if _bad:
        raise PatchError(
            'المصدر %s متعدّل بالفعل (%s). ابدأ من أصول 2.6 النضيفة: التعديل فوق المعدّل بيكرّر البلوكات '
            '(FEED_URL مرتين، addEventListener مرتين).' % (SRC, '، '.join(_bad)))


def once(text, marker, anchor, block, name):
    """تحقن البلوك مرة واحدة. لو موجود خلاص، بتعدّي. لو المرساة مش موجودة، بتقول بوضوح."""
    if marker in text:
        return text
    if anchor not in text:
        raise PatchError(
            '%s: مش لاقي المرساة (%r) في %s. تخطيط الملف الأصلي اتغيّر — راجع apply.py قبل أي بناء.' % (name, anchor[:70], ROOT))
    return text.replace(anchor, block, 1)


def sub_once(text, old, new, name):
    """استبدال نص مرة واحدة. لو الاستبدال حاصل خلاص، بتعدّي. لو الاتنين مش موجودين، بتقول بوضوح."""
    if new in text:
        return text          # الاستبدال حاصل خلاص — منعديش تاني
    if old in text:
        return text.replace(old, new, 1)
    raise PatchError('%s: مش لاقي النص الأصلي (%r) في %s.' % (name, old[:70], ROOT))
ch_js = read_patch('channel.js')
extra_css = read_patch('extra.css')

# ---------- index.html ----------
p = os.path.join(ROOT, 'index.html')
h = open(p, encoding='utf-8').read()

hint = '  <div id="hint">اسحب بإصبعك لتدوير المشهد · دوس على كوكب</div>\n</div>'
chbtn = '''  <div id="hint">اسحب بإصبعك لتدوير المشهد · دوس على كوكب</div>
  <button id="chbtn" type="button" aria-label="قناة LampBook">
    <span id="chbtn-thumb"><i>▶</i></span>
    <span class="chb-tx"><b>قناة LampBook</b><i id="chb-sub">الفيديوهات جوه التطبيق</i></span>
    <span id="chb-dot"></span>
  </button>
  <button id="tpin" type="button" aria-label="كنز"><span class="tpin-ring">🕯</span><b id="tpin-tx"></b></button>
</div>'''
h = once(h, 'id="chbtn"', hint, chbtn, 'index.html: أزرار القناة والكنز')

sheet_anchor = '<div id="sheet">'
overlays = '''<section id="tcard" aria-label="كنز">
  <div class="tc-head">
    <span class="tc-ic">🕯</span>
    <div class="tc-tx"><h3 id="tc-title"></h3><div class="tc-place" id="tc-place"></div></div>
    <button id="tc-close" class="vc-x" type="button" aria-label="إغلاق">✕</button>
  </div>
  <div class="tc-quote" id="tc-quote"></div>
  <div class="tc-time" id="tc-time"></div>
  <div class="tc-acts">
    <button id="tc-claim" class="vc-b main" type="button">خد الإنجاز</button>
    <a id="tc-src" class="vc-b" href="#" target="_blank" rel="noopener">المصدر العلمي</a>
    <button id="tc-model" class="vc-b" type="button" style="display:none">الموديل \u0663D</button>
    <button id="tc-play" class="vc-b" type="button">الفيديو</button>
  </div>
</section>

<section id="cab" aria-label="الإنجازات">
  <div class="chv-grab"><span></span></div>
  <div class="chv-head">
    <div class="chv-title">خزانة <b>الإنجازات</b></div>
    <div class="chv-sub" id="cab-sub"></div>
    <button id="cab-close" class="chv-x" type="button" aria-label="إغلاق">✕</button>
  </div>
  <div class="chv-body" id="cab-body"></div>
</section>

<div id="toast"></div>

<section id="chview" aria-label="فيديوهات القناة">
  <div class="chv-grab"><span></span></div>
  <div class="chv-head">
    <div class="chv-title">قناة <b>LampBook</b></div>
    <div class="chv-sub" id="chv-sub"></div>
    <button id="chv-close" class="chv-x" type="button" aria-label="إغلاق">✕</button>
  </div>
  <div class="chv-body" id="chv-body"></div>
</section>

<section id="vcard" aria-label="الفيديو">
  <div class="vc-row">
    <button id="vc-thumb" class="vc-thumb" type="button" aria-label="شاهد"><span>▶</span></button>
    <div class="vc-tx">
      <h3 id="vc-title"></h3>
      <div class="vc-meta" id="vc-meta"></div>
    </div>
    <button id="vc-close" class="vc-x" type="button" aria-label="رجوع">✕</button>
  </div>
  <div class="vc-acts">
    <button id="vc-play" class="vc-b main" type="button">▶ شاهد الآن</button>
    <a id="vc-src" class="vc-b" href="#" target="_blank" rel="noopener">المصدر</a>
    <button id="vc-facts" class="vc-b" type="button">تفاصيل الجسم</button>
  </div>
</section>

<div id="player" aria-label="مشاهدة">
  <div class="pl-head"><span id="pl-title"></span><button id="pl-close" type="button" aria-label="إغلاق">✕</button></div>
  <div class="pl-box"><iframe id="pl-frame" src="about:blank" title="YouTube" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen frameborder="0"></iframe>
    <a id="pl-ext-top" class="pl-over" href="#" target="_blank" rel="noopener">افتح على يوتيوب</a>
    <div class="pl-fail"><b>الفيديو مش بيلعب جوه التطبيق</b><span>افتحه على يوتيوب وشوفه من اللحظة اللي على الكارت.</span><a id="pl-ext-fail" class="pl-big" href="#" target="_blank" rel="noopener">افتح على يوتيوب</a></div></div>
  <div class="pl-foot">
    <a id="pl-ext" href="#" target="_blank" rel="noopener">افتح على يوتيوب</a>
    <span class="pl-note">لو الفيديو مش بيلعب جوه التطبيق، افتحه على يوتيوب.</span>
  </div>
</div>

'''
h = once(h, 'id="tcard"', sheet_anchor, overlays + sheet_anchor, 'index.html: كروت الكنز والفيديو والمشغّل')

# خانة تطبيقاتنا: زر في قائمة الخيارات + البانل
fit_btn = '<button id="fitall" class="tab">كل الكواكب</button>'
h = once(h, 'id="appsbtn"', fit_btn,
         fit_btn + '\n  <button id="appsbtn" class="tab" type="button">تطبيقاتنا</button>',
         'index.html: زر تطبيقاتنا')

apps_panel = '''<section id="apps" aria-label="تطبيقاتنا">
  <div class="chv-grab"><span></span></div>
  <div class="chv-head">
    <div class="chv-title">تطبيقات<b>نا</b></div>
    <div class="chv-sub" id="apps-sub">كل تطبيقاتنا في مكان واحد</div>
    <button id="apps-close" class="chv-x" type="button" aria-label="إغلاق">✕</button>
  </div>
  <div class="chv-body" id="apps-body"></div>
</section>

'''
chv_anchor = '<section id="chview" aria-label="فيديوهات القناة">'
h = once(h, 'id="apps"', chv_anchor, apps_panel + chv_anchor, 'index.html: بانل تطبيقاتنا')

more_btn = '<button id="more" class="more" aria-label="خيارات">⋮</button>'
h = once(h, 'id="achbtn"', more_btn,
         more_btn + '\n  <button id="achbtn" type="button" aria-label="الإنجازات"><span>🏆</span><i id="achbtn-n">٠</i></button>',
         'index.html: زر الإنجازات')

bmeta = '<div id="bmeta"></div>'
h = once(h, 'id="bvideo"', bmeta, bmeta + '\n  <div id="bvideo" class="bvideo" hidden></div>',
         'index.html: صف فيديو الجسم')

# كل وسم بيتفحص لوحده: علامة واحدة (titan) كانت بتخلّي الحقن يتخطى لو titan موجود وnumbers_ui ناقص
for _tag in ('numbers_ui', 'bh', 'titan'):
    if 'js/%s.js' % _tag in h:
        continue
    _a = '<script src="js/app.js"></script>'
    if _a not in h:
        raise PatchError('index.html: مش لاقي وسم app.js — سكربت %s مش هيتحط.' % _tag)
    h = h.replace(_a, '<script src="js/%s.js"></script>\n' % _tag + _a, 1)

h = once(h, 'js/feed.js', '<script src="js/app.js"></script>',
         '<script src="js/feed.js"></script>\n<script src="js/topics.js"></script>\n<script src="js/treasures.js"></script>\n<script src="js/apps.js"></script>\n<script src="js/surface.js"></script>\n<script src="js/app.js"></script>',
         'index.html: سكربتات js')
open(p, 'w', encoding='utf-8').write(h)

# ---------- style.css ----------
p = os.path.join(ROOT, 'style.css')
css = open(p, encoding='utf-8').read()
if '2.7 — قناة LampBook' not in css:
    open(p, 'w', encoding='utf-8').write(css.rstrip() + '\n' + extra_css)

# ---------- app.js ----------
p = os.path.join(ROOT, 'js', 'app.js')
js = open(p, encoding='utf-8').read()

# resize() must not throw the camera back to the solar fit while a body is focused
old_resize = "    if (!userZoomed && !fly) {"
new_resize = "    if (!userZoomed && !fly && focusId === 'sun') {"
js = sub_once(js, old_resize, new_resize, 'app.js: حارس resize')

old_body_tail = """    video.href = D.channel;
    video.textContent = b.video ? '▶ شوف الفيديو على القناة' : '▶ القناة على يوتيوب';"""
new_body_tail = """    video.href = b.video || D.channel;
    video.textContent = b.video ? '▶ شوف الفيديو على القناة' : '▶ القناة على يوتيوب';
    if (window.lbBodyVideo) window.lbBodyVideo(b);"""
js = sub_once(js, old_body_tail, new_body_tail, 'app.js: رابط فيديو الجسم')

old_other = """    video.href = D.channel;
    video.textContent = '▶ القناة على يوتيوب';"""
new_other = """    video.href = D.channel;
    video.textContent = '▶ القناة على يوتيوب';
    if (window.lbBodyVideo) window.lbBodyVideo(null);"""
if new_other in js:
    n = js.count(new_other)          # متصلّحة خلاص
elif old_other in js:
    n = js.count(old_other)
    js = js.replace(old_other, new_other)
else:
    raise PatchError('app.js: مش لاقي روابط القناة الأخرى (%r).' % old_other[:70])


# ---------- ملفات الموديلات: تتنسخ كملفات مستقلة في js/ ----------
MODEL_FILES = ['numbers_ui.js', 'bh.js', 'titan.js']
for mf in MODEL_FILES:
    src_p = os.path.join(PDIR, mf)
    if not os.path.exists(src_p):
        raise PatchError('ملف الـpatch ناقص: %s — البناء واقف.' % src_p)
    if not os.path.exists(src_p):
        raise PatchError('apply.py: مش لاقي %s — ملف الموديل ناقص.' % src_p)
    shutil.copyfile(src_p, os.path.join(ROOT, 'js', mf))
    if not os.path.exists(os.path.join(ROOT, 'js', mf)):
        raise PatchError('apply.py: فشل نسخ %s إلى %s.' % (mf, ROOT))

# ---------- 2.9: وضع السطح + التكبير للمليمتر ----------
sf_js = read_patch('surface.js')
open(os.path.join(ROOT, 'js', 'surface.js'), 'w', encoding='utf-8').write(sf_js)

old_minzoom = """  function minZoom() {
    if (mode === 'real') return 0.03;
    if (mode === 'deepsky') return 0.00004;
    if (mode === 'galaxies') return 0.0012;
    return 0.02;
  }"""
new_minzoom = """  function minZoom() {
    if (mode === 'deepsky') return 0.00004;
    if (mode === 'galaxies') return 0.0012;
    // 2.9 — أقرب مسافة بقت مربوطة بنصف قطر الجسم المختار، مش رقم ثابت
    var fb = byId[focusId];
    if ((mode === 'simple' || mode === 'real') && fb && fb.radius_km && fb.id !== 'sun') {
      return Math.max(1e-7, bodyRadius(fb) * 1.03);
    }
    if (mode === 'real') return 0.03;
    return 0.02;
  }"""
js = sub_once(js, old_minzoom, new_minzoom, 'app.js: minZoom')

old_near = "    camera.near = Math.max(0.0008, camR * 0.0012);"
new_near = """    // 2.9 — وضع السطح: لما نقرب أوي من جسم، الطبقة المولّدة تاخد الشاشة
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
    camera.near = Math.max(0.0008, camR * 0.0012);"""
js = sub_once(js, old_near, new_near, 'app.js: هوك وضع السطح')

old_rs = "  window.addEventListener('resize', resize);"
# resize listener
new_rs = """  // 2.9 — رجوع من وضع السطح: الكاميرا تبعد شوية عن الجسم
  window.lbSurfExit = function () {
    var b = byId[focusId];
    if (b && b.radius_km) camRTarget = Math.max(0.12, bodyRadius(b) * 4.2);
    userZoomed = false;
  };
  window.addEventListener('resize', resize);"""
js = sub_once(js, old_rs, new_rs, 'app.js: مستمع resize')

# ---------- 2.9.1: تصحيح تسمية زمن الدورة (القمر بيلف حول كوكبه مش حول الشمس) ----------
old_period = """      meta.push('زمن الدورة حول الشمس: ' + ar(b.period) + ' يوم أرضي');"""
new_period = """      if (b.parent && byId[b.parent]) {
        meta.push('زمن الدورة حول ' + byId[b.parent].name + ': ' + ar(b.period) + ' يوم أرضي');
        meta.push('زمن الدورة حول الشمس: ' + ar(byId[b.parent].period) + ' يوم أرضي');
      } else {
        meta.push('زمن الدورة حول الشمس: ' + ar(b.period) + ' يوم أرضي');
      }"""
js = sub_once(js, old_period, new_period, 'app.js: تسمية زمن الدورة')

old_au = "if (b.a) meta.push('\u0628\u064f\u0639\u062f \u0627\u0644\u0645\u062f\u0627\u0631: ' + ar(b.a) + ' \u0648\u062d\u062f\u0629 \u0641\u0644\u0643\u064a\u0629');"
new_au = "if (b.a) meta.push('\u0628\u064f\u0639\u062f \u0627\u0644\u0645\u062f\u0627\u0631: ' + ar(+b.a.toFixed(5)) + ' \u0648\u062d\u062f\u0629 \u0641\u0644\u0643\u064a\u0629');"
js = sub_once(js, old_au, new_au, 'app.js: سطر الوحدة الفلكية')

# أرقام دورات الأقمار: القيم المقرّبة كانت بعيدة (أوروبا ٣٫٦ → ٣٫٥٥، آيو ١٫٨ → ١٫٧٧)
cj = os.path.join(ROOT, 'js', 'content.js')
txt = open(cj, encoding='utf-8').read()
if '"id": "europa"' in txt and '"period": 3.6' in txt:
    txt = txt.replace('"period": 3.6', '"period": 3.551', 1)
if '"period": 1.8' in txt:
    txt = txt.replace('"period": 1.8', '"period": 1.769', 1)
open(cj, 'w', encoding='utf-8').write(txt)


# ---------- قطب الأجسام اللي مالهاش تكستشر: صفوف التكستشر بتتقارب في نقطة ----------
POLAR_JS = """  // قطب الكرة: صفوف التكستشر بتتقارب في نقطة، فالبلوبات بتطلع خطوط إشعاعية (نجمة).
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
"""
old_bt = "  var bodyTexCache = {};\n  function bodyTexture(col) {"
new_bt = "  var bodyTexCache = {};\n" + POLAR_JS + "  function bodyTexture(col) {"
js = sub_once(js, old_bt, new_bt, 'app.js: bodyTexture')
old_bt2 = "    var t = new THREE.CanvasTexture(c);\n    bodyTexCache[col] = t; return t;"
new_bt2 = "    polarSmooth(c, 0.26);\n    var t = new THREE.CanvasTexture(c);\n    bodyTexCache[col] = t; return t;"
js = sub_once(js, old_bt2, new_bt2, 'app.js: نداء polarSmooth')

boot_anchor = "  if (document.readyState === 'complete') boot();"
tr_js = read_patch('treasure.js')
ap_js = read_patch('apps.js')
missing = [blk.rstrip() for blk in (ch_js, tr_js, ap_js) if blk.rstrip() not in js]
if missing:
    if boot_anchor not in js:
        raise PatchError('app.js: مش لاقي نقطة التشغيل (boot) في %s — الحقن مش هيحصل.' % ROOT)
    js = js.replace(boot_anchor, '\n\n'.join(missing) + "\n\n" + boot_anchor, 1)
    print('injected into app.js: %d block(s)' % len(missing))
open(p, 'w', encoding='utf-8').write(js)

print('patched: %s (%d extra video links)' % (ROOT, n))

# ---------- تأكيد إن الناتج فيه كل حاجة (بدل ما البناء يعدّي وهو مش بيعمل حاجة) ----------
h_out = open(os.path.join(ROOT, 'index.html'), encoding='utf-8').read()
js_out = open(os.path.join(ROOT, 'js', 'app.js'), encoding='utf-8').read()
checks = [
    ('وسم js/titan.js', 'js/titan.js' in h_out),
    ('وسم js/bh.js', 'js/bh.js' in h_out),
    ('وسم js/numbers_ui.js', 'js/numbers_ui.js' in h_out),
    ('وسم js/surface.js', 'js/surface.js' in h_out),
    ('openModelFor في app.js', 'openModelFor' in js_out),
    ('موديلات في js/titan.js', 'window.open_titan' in open(os.path.join(ROOT, 'js', 'titan.js'), encoding='utf-8').read()),
    ('موديل الثقب الأسود في js/bh.js', 'window.open_bh' in open(os.path.join(ROOT, 'js', 'bh.js'), encoding='utf-8').read()),
]
bad = [name for name, ok in checks if not ok]
if bad:
    raise PatchError('الناتج ناقص: ' + '، '.join(bad) + ' — البناء اتمنع.')
print('checks ok: ' + '، '.join(n for n, _ in checks))


# ---- بصمة ملفات الـpatch: إثبات إن اللي اتبنى هو اللي في الريبو ----
import hashlib
_fp = []
for _n in sorted(os.listdir(PDIR)):
    if _n.endswith(('.js', '.css', '.py')):
        _h = hashlib.sha256(open(os.path.join(PDIR, _n), 'rb').read()).hexdigest()[:12]
        _fp.append('%s=%s' % (_n, _h))
print('patch fingerprint: ' + ' '.join(_fp))
