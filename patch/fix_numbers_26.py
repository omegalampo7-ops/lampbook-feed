# Copyright (c) 2026 OMEGA Song (أوميجا سونج). All rights reserved.
# This file is part of LampBook, proprietary software.
# Copying, modification or distribution without written permission is prohibited.
# See the LICENSE file in the repository root. Contact: omegasong9@gmail.com

#!/usr/bin/env python3
"""إصلاح الأرقام الفلكية في LampBook 2.6 — ٣ تعديلات بس، من غير أي حاجة تانية.

الاستخدام:  python3 fix_numbers_26.py /path/to/apk/assets
بيعدّل ملفين: js/app.js و js/content.js. بيعمل نسخة .bak قبل أي تعديل.
"""
import sys, os, shutil, re

ROOT = sys.argv[1] if len(sys.argv) > 1 else '/tmp/apk/assets'
app = os.path.join(ROOT, 'js', 'app.js')
con = os.path.join(ROOT, 'js', 'content.js')

# ---------- 1) app.js: تسمية زمن الدورة ----------
s = open(app, encoding='utf-8').read()
old_period = "      meta.push('\u0632\u0645\u0646 \u0627\u0644\u062f\u0648\u0631\u0629 \u062d\u0648\u0644 \u0627\u0644\u0634\u0645\u0633: ' + ar(b.period) + ' \u064a\u0648\u0645 \u0623\u0631\u0636\u064a');"
new_period = """      if (b.parent && byId[b.parent]) {
        meta.push('\u0632\u0645\u0646 \u0627\u0644\u062f\u0648\u0631\u0629 \u062d\u0648\u0644 ' + byId[b.parent].name + ': ' + ar(b.period) + ' \u064a\u0648\u0645 \u0623\u0631\u0636\u064a');
        meta.push('\u0632\u0645\u0646 \u0627\u0644\u062f\u0648\u0631\u0629 \u062d\u0648\u0644 \u0627\u0644\u0634\u0645\u0633: ' + ar(byId[b.parent].period) + ' \u064a\u0648\u0645 \u0623\u0631\u0636\u064a');
      } else {
        meta.push('\u0632\u0645\u0646 \u0627\u0644\u062f\u0648\u0631\u0629 \u062d\u0648\u0644 \u0627\u0644\u0634\u0645\u0633: ' + ar(b.period) + ' \u064a\u0648\u0645 \u0623\u0631\u0636\u064a');
      }"""
if 'byId[b.parent].period' in s:
    print('app.js: period label already fixed')
else:
    assert old_period in s, 'period label line not found in app.js'
    shutil.copy(app, app + '.bak_numbers')
    s = s.replace(old_period, new_period, 1)

# ---------- 2) app.js: بُعد المدار بأرقام معقولة ----------
old_au = "' \u0648\u062d\u062f\u0629 \u0641\u0644\u0643\u064a\u0629');"
if 'toFixed(5)' in s:
    print('app.js: AU already rounded')
else:
    s = s.replace("ar(b.a) + '\u0020\u0648\u062d\u062f\u0629 \u0641\u0644\u0643\u064a\u0629'", "ar(+b.a.toFixed(5)) + ' \u0648\u062d\u062f\u0629 \u0641\u0644\u0643\u064a\u0629'", 1)
open(app, 'w', encoding='utf-8').write(s)

# ---------- 3) content.js: دورات الأقمار ----------
c = open(con, encoding='utf-8').read()
if '"period": 3.551' in c:
    print('content.js: already fixed')
else:
    shutil.copy(con, con + '.bak_numbers')
    c = c.replace('"period": 3.6', '"period": 3.551', 1)
    c = c.replace('"period": 1.8', '"period": 1.769', 1)
    open(con, 'w', encoding='utf-8').write(c)

print('done:', ROOT)
