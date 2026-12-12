set -e
rm -rf /tmp/build/assets
cp -r /tmp/apk/assets /tmp/build/assets
rm -f /tmp/build/assets/style.css.bak_* /tmp/build/assets/js/app.js.bak_26
python3 /tmp/build/patch/apply.py
python3 /tmp/build/patch/arabic_digits.py /tmp/build/assets/js/content.js /tmp/build/assets/js/app.js
cat /tmp/build/patch/numbers_ui.js >> /tmp/build/assets/js/app.js
cat /tmp/build/patch/bh.js >> /tmp/build/assets/js/app.js
cat /tmp/build/patch/titan.js >> /tmp/build/assets/js/app.js
cp /tmp/build/app/feed.js /tmp/build/assets/js/feed.js
cp /tmp/build/patch/topics.js /tmp/build/assets/js/topics.js
python3 -c "
import json
d=json.load(open('/tmp/build/treasures.json',encoding='utf-8'))
open('/tmp/build/assets/js/treasures.js','w',encoding='utf-8').write('window.LBTREASURES='+json.dumps(d,ensure_ascii=False,separators=(',',':'))+';')
"
python3 -c "
import json
d=json.load(open('/tmp/build/apps.json',encoding='utf-8'))
open('/tmp/build/assets/js/apps.js','w',encoding='utf-8').write('window.LBAPPS='+json.dumps(d,ensure_ascii=False,separators=(',',':'))+';')
"
echo "build ok: $(du -sh /tmp/build/assets | cut -f1)"
