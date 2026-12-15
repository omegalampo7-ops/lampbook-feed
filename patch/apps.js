/*
 * Copyright (c) 2026 OMEGA Song (أوميجا سونج). All rights reserved.
 * This file is part of LampBook, proprietary software.
 * Copying, modification or distribution without written permission is prohibited.
 * See the LICENSE file in the repository root. Contact: omegasong9@gmail.com
 */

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
