/*
 * Copyright (c) 2026 OMEGA Song (أوميجا سونج). All rights reserved.
 * This file is part of LampBook, proprietary software.
 * Copying, modification or distribution without written permission is prohibited.
 * See the LICENSE file in the repository root. Contact: omegasong9@gmail.com
 */

/* 2.5: a tab that is under the edge fade is as good as invisible. Whenever a tab is tapped or becomes
   the active one, the strip scrolls so that tab sits in the middle, which brings its neighbours into view. */
(function () {
  var t = document.getElementById('tabs');
  if (!t) return;
  function center(b) {
    if (!b) return;
    var tr = t.getBoundingClientRect(), br = b.getBoundingClientRect();
    var d = (br.left + br.width / 2) - (tr.left + tr.width / 2);
    if (Math.abs(d) < 2) return;
    try { t.scrollBy({ left: d, behavior: 'smooth' }); } catch (e) { t.scrollLeft += d; }
  }
  t.addEventListener('click', function (e) {
    var b = e.target.closest ? e.target.closest('.tab') : null;
    if (b) setTimeout(function () { center(b); }, 0);
  });
  new MutationObserver(function () { center(t.querySelector('.tab.on')); })
    .observe(t, { attributes: true, subtree: true, attributeFilter: ['class'] });
  window.addEventListener('load', function () { center(t.querySelector('.tab.on')); });
})();
