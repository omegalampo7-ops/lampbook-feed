#!/usr/bin/env python3
# Copyright (c) 2026 OMEGA Song (أوميجا سونج). All rights reserved.
# This file is part of LampBook, proprietary software.
# Copying, modification or distribution without written permission is prohibited.
# See the LICENSE file in the repository root.

"""التحديث اليومى: feed.json + app/feed.js + treasures.json — من غير ما يمسح فيديو قديم.

ليه الملف ده موجود جانب `sync.py`؟
`sync.py` بيبنى الفيد من RSS من الأول، والـRSS بيرجّع آخر ١٥ فيديو بس — فلو شغّلته
على `feed.json` الحالى (٢٤ فيديو) بيرجّعه ١٥ ويمسح ٩ فيديوهات. الملف ده بيدمج بدل
ما يبنى: كل فيديو موجود بيفضل مكانه، والجديد بس بيتضاف، بنفس الحقول اللى
`sync.py` بيحسبها (`summary` / `source` / `topic`).

وفيه ضمانة تانية: لو مفيش جديد، الملفات بتخرج زى ما هى بالحرف — حتى `updated`
ما بيتغيّرش. يعنى الـworkflow ما يعملش كوميت فاضى ولا كوميت تاريخ بس.

الاستخدام: python3 sync/daily.py
"""

import json
import os
import sys
import xml.etree.ElementTree as ET
from datetime import datetime, timezone

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)

import sync as S  # noqa: E402  (نستخدم نفس الدوال المعتمدة: clean/summary_of/extract_source/pick_topic/alive)


def now_iso():
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


def read_json(path, default=None):
    if not os.path.exists(path):
        return default
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def write_json(path, doc):
    with open(path, "w", encoding="utf-8") as f:
        json.dump(doc, f, ensure_ascii=False, indent=1)
        f.write("\n")


def fetch_rss():
    root = ET.fromstring(S.fetch(S.RSS_URL))
    out = []
    for e in root.findall("a:entry", S.NS):
        vid = e.findtext("yt:videoId", namespaces=S.NS)
        if not vid:
            continue
        out.append({
            "id": vid,
            "title": S.clean(e.findtext("a:title", namespaces=S.NS)),
            "published": e.findtext("a:published", namespaces=S.NS),
            "desc": e.findtext("m:group/m:description", namespaces=S.NS) or "",
        })
    return out


def merge_feed(feed, fresh, rules):
    """بيدمج الجديد فى القديم. بيرجّع (الفيديوهات، عدد المضاف، عدد المتغيّر)."""
    by_id = {v["id"]: v for v in feed.get("videos", [])}
    added = 0
    touched = 0
    dead = 0
    for v in fresh:
        cur = by_id.get(v["id"])
        if cur is None:
            if not S.alive(v["id"]):
                dead += 1
                continue
            by_id[v["id"]] = {
                "id": v["id"],
                "title": v["title"],
                "published": v["published"],
                "url": "https://www.youtube.com/watch?v=" + v["id"],
                "thumb": "https://i.ytimg.com/vi/%s/hqdefault.jpg" % v["id"],
                "summary": S.summary_of(v["desc"]),
                "desc": v["desc"].strip(),
                "source": S.extract_source(v["desc"]),
                "topic": S.pick_topic(v["title"], v["desc"], rules),
            }
            added += 1
            continue
        # فيديو موجود: بنحدّث اللى جاي من يوتيوب بس، ونسيب topic/source/summary بتاعتنا
        changed = False
        for k in ("title", "published", "desc"):
            val = v[k].strip() if k == "desc" else v[k]
            if val and cur.get(k) != val:
                cur[k] = val
                changed = True
        if changed:
            touched += 1
    vids = sorted(by_id.values(), key=lambda x: x.get("published") or "", reverse=True)
    return vids, added, touched, dead


def main():
    rules = S.load_topics()["rules"]
    try:
        fresh = fetch_rss()
    except Exception as ex:  # شبكة وقعت؟ ما نكتبش حاجة أحسن من نكتب فيد فاضى
        print("RSS FAILED: %s — مفيش حاجة اتكتبت" % ex)
        return 2
    if not fresh:
        print("RSS EMPTY: صفر فيديو — مفيش حاجة اتكتبت")
        return 2

    feed_path = os.path.join(ROOT, "feed.json")
    feed = read_json(feed_path)
    if feed is None:
        print("feed.json مش موجود — شغّل sync/sync.py مرة الأول")
        return 2

    old_videos = feed.get("videos", [])
    vids, added, touched, dead = merge_feed(feed, fresh, rules)
    feed_changed = vids != old_videos
    if feed_changed:
        feed["videos"] = vids
        feed["count"] = len(vids)
        feed["updated"] = now_iso()
        write_json(feed_path, feed)
        app_dir = os.path.join(ROOT, "app")
        os.makedirs(app_dir, exist_ok=True)
        with open(os.path.join(app_dir, "feed.js"), "w", encoding="utf-8") as f:
            f.write("window.LBFEED=")
            json.dump(feed, f, ensure_ascii=False, separators=(",", ":"))
            f.write(";\n")
        print("feed: %d فيديو (%d جديد، %d متحدّث، %d ميت اتخطى) — اتكتب" % (len(vids), added, touched, dead))
    else:
        print("feed: %d فيديو — مفيش جديد، مفيش كتابة" % len(vids))

    # الكنوز: نفس دوال sync.py المعتمدة، وبعدها لو الحاجة الوحيدة اللى اتغيّرت
    # هى `updated` بنرجّعها زى ما كانت عشان الملف يفضل زى ما هو بالحرف.
    tre_path = os.path.join(ROOT, "treasures.json")
    before = read_json(tre_path)
    if before is not None:
        S.bind_treasures(vids)
        S.mark_visible()
        after = read_json(tre_path)
        same = {k: v for k, v in before.items() if k != "updated"} == \
               {k: v for k, v in after.items() if k != "updated"}
        if same:
            after["updated"] = before.get("updated")
            write_json(tre_path, after)
            print("treasures: مفيش تغيير")
        else:
            visible = sum(1 for t in after.get("treasures", []) if t.get("visible") is True)
            print("treasures: %d ظاهر من %d — اتكتب" % (visible, len(after.get("treasures", []))))
    return 0


if __name__ == "__main__":
    sys.exit(main())
