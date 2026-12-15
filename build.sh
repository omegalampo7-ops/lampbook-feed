# Copyright (c) 2026 OMEGA Song (أوميجا سونج). All rights reserved.
# This file is part of LampBook, proprietary software.
# Copying, modification or distribution without written permission is prohibited.
# See the LICENSE file in the repository root. Contact: omegasong9@gmail.com

#!/bin/bash
# بناء assets التطبيق من أصول 2.6 النضيفة + patch/.
# المصدر: assets/ (أصول 2.6، مش متعدّلة). الناتج: dist/ (مش في الريبو).
set -e
cd "$(dirname "$0")"
rm -rf dist
cp -r assets dist
LB_SRC="$PWD/assets" LB_ROOT="$PWD/dist" python3 patch/apply.py
python3 patch/arabic_digits.py dist/js/content.js dist/js/app.js
cp patch/topics.js dist/js/topics.js
# فيد القناة: نحدّثه من RSS الأول (لو الشبكة مش متاحة نكمّل باللي عندنا)
python3 tools/update_feed.py || echo "feed: تحديث الـRSS ما اشتغلش — هنبني بالـfeed.json الحالي"
python3 - <<'PYF'
import json
d = json.load(open('feed.json', encoding='utf-8'))
open('dist/js/feed.js', 'w', encoding='utf-8').write('window.LBFEED=' + json.dumps(d, ensure_ascii=False, separators=(',', ':')) + ';')
print('feed baked:', d['count'], 'videos')
PYF
python3 - <<'PY'
import json
d = json.load(open('treasures.json', encoding='utf-8'))
open('dist/js/treasures.js', 'w', encoding='utf-8').write('window.LBTREASURES=' + json.dumps(d, ensure_ascii=False, separators=(',', ':')) + ';')
a = json.load(open('apps.json', encoding='utf-8'))
open('dist/js/apps.js', 'w', encoding='utf-8').write('window.LBAPPS=' + json.dumps(a, ensure_ascii=False, separators=(',', ':')) + ';')
print('data js ok')
PY
echo "build ok: $(du -sh dist | cut -f1)"
