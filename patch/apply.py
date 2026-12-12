import io, os, sys

ROOT = '/tmp/build/assets'
ch_js = open('/tmp/build/patch/channel.js', encoding='utf-8').read()
extra_css = open('/tmp/build/patch/extra.css', encoding='utf-8').read()

# ---------- index.html ----------
p = os.path.join(ROOT, 'index.html')
h = open(p, encoding='utf-8').read()

hint = '  <div id="hint">اسحب بإصبعك لتدوير المشهد · دوس على كوكب</div>\n</div>'
assert hint in h, 'hint anchor'
chbtn = '''  <div id="hint">اسحب بإصبعك لتدوير المشهد · دوس على كوكب</div>
  <button id="chbtn" type="button" aria-label="قناة LampBook">
    <span id="chbtn-thumb"><i>▶</i></span>
    <span class="chb-tx"><b>قناة LampBook</b><i id="chb-sub">الفيديوهات جوه التطبيق</i></span>
    <span id="chb-dot"></span>
  </button>
  <button id="tpin" type="button" aria-label="كنز"><span class="tpin-ring">🕯</span><b id="tpin-tx"></b></button>
</div>'''
h = h.replace(hint, chbtn, 1)

sheet_anchor = '<div id="sheet">'
assert sheet_anchor in h
overlays = '''<section id="tcard" aria-label="كنز">
  <div class="tc-head">
    <span class="tc-ic">🕯</span>
    <div class="tc-tx"><h3 id="tc-title"></h3><div class="tc-place" id="tc-place"></div></div>
    <button id="tc-close" class="vc-x" type="button" aria-label="إغلاق">✕</button>
  </div>
  <div class="tc-quote" id="tc-quote"></div>
  <div class="tc-acts">
    <button id="tc-claim" class="vc-b main" type="button">خد الإنجاز</button>
    <a id="tc-src" class="vc-b" href="#" target="_blank" rel="noopener">مكان الكنز</a>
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
  <div class="pl-box"><iframe id="pl-frame" src="about:blank" title="YouTube" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen frameborder="0"></iframe></div>
  <div class="pl-foot">
    <a id="pl-ext" href="#" target="_blank" rel="noopener">افتح على يوتيوب</a>
    <span class="pl-note">لو الفيديو مش بيلعب جوه التطبيق، افتحه على يوتيوب.</span>
  </div>
</div>

'''
h = h.replace(sheet_anchor, overlays + sheet_anchor, 1)

# خانة تطبيقاتنا: زر في قائمة الخيارات + البانل
fit_btn = '<button id="fitall" class="tab">كل الكواكب</button>'
assert fit_btn in h, 'fitall button'
h = h.replace(fit_btn, fit_btn + '\n  <button id="appsbtn" class="tab" type="button">تطبيقاتنا</button>', 1)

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
assert chv_anchor in h
h = h.replace(chv_anchor, apps_panel + chv_anchor, 1)

more_btn = '<button id="more" class="more" aria-label="خيارات">⋮</button>'
assert more_btn in h
h = h.replace(more_btn, more_btn + '\n  <button id="achbtn" type="button" aria-label="الإنجازات"><span>🏆</span><i id="achbtn-n">٠</i></button>', 1)

bmeta = '<div id="bmeta"></div>'
assert bmeta in h
h = h.replace(bmeta, bmeta + '\n  <div id="bvideo" class="bvideo" hidden></div>', 1)

assert '<script src="js/app.js"></script>' in h
h = h.replace('<script src="js/app.js"></script>', '<script src="js/feed.js"></script>\n<script src="js/topics.js"></script>\n<script src="js/treasures.js"></script>\n<script src="js/apps.js"></script>\n<script src="js/app.js"></script>', 1)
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
assert old_resize in js, 'resize guard'
js = js.replace(old_resize, new_resize, 1)

old_body_tail = """    video.href = D.channel;
    video.textContent = b.video ? '▶ شوف الفيديو على القناة' : '▶ القناة على يوتيوب';"""
new_body_tail = """    video.href = b.video || D.channel;
    video.textContent = b.video ? '▶ شوف الفيديو على القناة' : '▶ القناة على يوتيوب';
    if (window.lbBodyVideo) window.lbBodyVideo(b);"""
assert old_body_tail in js, 'body tail'
js = js.replace(old_body_tail, new_body_tail, 1)

old_other = """    video.href = D.channel;
    video.textContent = '▶ القناة على يوتيوب';"""
new_other = """    video.href = D.channel;
    video.textContent = '▶ القناة على يوتيوب';
    if (window.lbBodyVideo) window.lbBodyVideo(null);"""
n = js.count(old_other)
js = js.replace(old_other, new_other)

boot_anchor = "  if (document.readyState === 'complete') boot();"
assert boot_anchor in js
tr_js = open('/tmp/build/patch/treasure.js', encoding='utf-8').read()
ap_js = open('/tmp/build/patch/apps.js', encoding='utf-8').read()
js = js.replace(boot_anchor, ch_js.rstrip() + "\n\n" + tr_js.rstrip() + "\n\n" + ap_js.rstrip() + "\n\n" + boot_anchor, 1)
open(p, 'w', encoding='utf-8').write(js)

print('index.html, style.css and app.js patched (%d extra video links)' % n)
