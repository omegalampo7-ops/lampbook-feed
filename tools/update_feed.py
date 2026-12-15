# Copyright (c) 2026 OMEGA Song (أوميجا سونج). All rights reserved.
# This file is part of LampBook, proprietary software.
# Copying, modification or distribution without written permission is prohibited.
# See the LICENSE file in the repository root. Contact: omegasong9@gmail.com

#!/usr/bin/env python3
"""تحديث feed.json من RSS القناة بدون أي مفتاح API.

- بيقرا RSS القناة (آخر ١٥ فيديو).
- بيدمج مع اللي موجود في feed.json (مش بيمسح حاجة) عشان الكنوز القديمة تفضل شغالة.
- بيحافظ على topic/source/summary القديمة لو الفيديو موجود بالفعل.
- الاستخدام: python3 tools/update_feed.py [--check]
"""
import json, re, sys, urllib.request, datetime, html

CHANNEL = 'UCy_z3vKMnY2cr0rd94JVSKw'
RSS = 'https://www.youtube.com/feeds/videos.xml?channel_id=' + CHANNEL
FEED = 'feed.json'


def fetch(url):
    req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0 (LampBook feed updater)'})
    return urllib.request.urlopen(req, timeout=30).read().decode('utf-8')


def parse(xml):
    out = []
    for m in re.finditer(r'<entry>(.*?)</entry>', xml, re.S):
        e = m.group(1)

        def g(tag):
            mm = re.search(r'<%s[^>]*>(.*?)</%s>' % (tag, tag), e, re.S)
            return mm.group(1) if mm else ''

        vid = g('yt:videoId').strip()
        if not vid:
            continue
        desc = html.unescape(g('media:description'))
        title = html.unescape(g('title'))
        pub = g('published').strip()
        out.append({
            'id': vid,
            'title': title,
            'published': pub,
            'url': 'https://www.youtube.com/watch?v=' + vid,
            'thumb': 'https://i.ytimg.com/vi/%s/hqdefault.jpg' % vid,
            'summary': (desc.split('\n')[0][:200] + ('…' if len(desc.split('\n')[0]) > 200 else '')) if desc else '',
            'desc': desc,
            'source': {'name': '', 'url': ''},
            'topic': None,
        })
    return out


def main():
    try:
        fresh = parse(fetch(RSS))
    except Exception as ex:
        print('FETCH FAILED:', ex)
        return 2
    if not fresh:
        print('FETCH EMPTY: RSS رجع صفر فيديو — مش هنكتب حاجة')
        return 2
    old = json.load(open(FEED, encoding='utf-8'))
    old_v = old.get('videos', [])
    by_id = {v['id']: v for v in old_v}
    added = 0
    for v in fresh:
        if v['id'] not in by_id:
            by_id[v['id']] = v
            added += 1
        else:
            cur = by_id[v['id']]
            # نحدّث الحقول اللي بتيجي من يوتيوب بس، ونسيب topic/source/summary بتاعتنا
            for k in ('title', 'published', 'url', 'thumb', 'desc'):
                if v.get(k):
                    cur[k] = v[k]
            if not cur.get('summary') and v.get('summary'):
                cur['summary'] = v['summary']
    vids = sorted(by_id.values(), key=lambda x: x.get('published', ''), reverse=True)
    out = {'channel': old.get('channel', {'id': CHANNEL, 'name': 'LampBook',
                                          'url': 'https://www.youtube.com/@LampBookOfficial'}),
           'updated': datetime.datetime.now(datetime.timezone.utc).replace(microsecond=0).isoformat(),
           'count': len(vids), 'videos': vids}
    print('rss=%d old=%d new_total=%d added=%d' % (len(fresh), len(old_v), len(vids), added))
    if '--check' in sys.argv:
        return 0
    json.dump(out, open(FEED, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print('feed.json written')
    return 0


if __name__ == '__main__':
    sys.exit(main())
