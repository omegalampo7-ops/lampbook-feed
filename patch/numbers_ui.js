/*
 * Copyright (c) 2026 OMEGA Song (أوميجا سونج). All rights reserved.
 * This file is part of LampBook, proprietary software.
 * Copying, modification or distribution without written permission is prohibited.
 * See the LICENSE file in the repository root. Contact: omegasong9@gmail.com
 */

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
