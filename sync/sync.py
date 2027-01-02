# Copyright (c) 2026 OMEGA Song (أوميجا سونج). All rights reserved.
# This file is part of LampBook, proprietary software.
# Copying, modification or distribution without written permission is prohibited.
# See the LICENSE file in the repository root. Contact: omegasong9@gmail.com

#!/usr/bin/env python3
"""Build LampBook's video feed from the channel's public RSS feed.

No API key, no quota, no secret: YouTube's public Atom feed plus an oEmbed
liveness check. Writes feed.json (served to the app) and app/feed.js (the
snapshot bundled inside the APK so the app is never empty offline).
"""
import json
import os
import re
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timezone

CHANNEL_ID = "UCy_z3vKMnY2cr0rd94JVSKw"
CHANNEL_NAME = "LampBook"
CHANNEL_URL = "https://www.youtube.com/@LampBookOfficial"
# تنبيه: @lampbook_ar = UCcqdwQ8Gxp-BVVdO1Lv01cQ قناة أخرى بنفس الاسم، ليست قناتنا،
# ولا تُستخدم ولا تُذكر فى أى رابط. قناتنا هى CHANNEL_ID فوق.
RSS_URL = "https://www.youtube.com/feeds/videos.xml?channel_id=" + CHANNEL_ID
UA = "LampBookFeed/1.0 (+https://github.com/omegalampo7-ops/lampbook-feed)"
NS = {
    "a": "http://www.w3.org/2005/Atom",
    "m": "http://search.yahoo.com/mrss/",
    "yt": "http://www.youtube.com/xml/schemas/2015",
}

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)


def fetch(url, timeout=30):
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read().decode("utf-8", "replace")


def alive(video_id):
    """What YouTube says about one video: "ok", "dead" or "restricted".

    The three cases are NOT the same thing and must not be treated as one:
      ok          oEmbed answered with JSON -> public and playable
      dead        404 -> the video does not exist any more (deleted)
      restricted  401 / 403 -> the video exists but is not public (private, unlisted
                  in a way that blocks embedding, or region/age blocked). It must not
                  be shown in the app, but it is not gone: it may come back.
    Anything else (network error, 5xx) is treated as "ok" so a flaky call never
    deletes a good video from the feed.
    """
    q = urllib.parse.quote("https://www.youtube.com/watch?v=" + video_id, safe="")
    try:
        body = fetch("https://www.youtube.com/oembed?format=json&url=" + q, timeout=20)
        return "ok" if '"title"' in body else "restricted"
    except urllib.error.HTTPError as e:
        if e.code == 404:
            return "dead"
        if e.code in (401, 403):
            return "restricted"
        return "ok"
    except Exception:
        return "ok"


def clean(text):
    return re.sub(r"\s+", " ", (text or "")).strip()


def extract_source(desc):
    lines = [l.strip() for l in (desc or "").splitlines() if l.strip()]
    for i, line in enumerate(lines):
        low = line.lower()
        if ("المصدر" in line or "المصادر" in line or low.startswith("source")):
            m = re.search(r"https?://[^\s»«)\]]+", line)
            url = m.group(0).rstrip(".,;،؛") if m else None
            if not url:  # a URL on its own line just under the label
                for nxt in lines[i + 1:i + 3]:
                    m2 = re.search(r"https?://[^\s»«)\]]+", nxt)
                    if m2:
                        url = m2.group(0).rstrip(".,;،؛")
                        break
            name = re.sub(r"https?://[^\s]+", "", line)
            name = re.sub(r"^(المصدر|المصادر|Sources?|Source)\s*[:\-–]?\s*", "", name, flags=re.I)
            name = clean(name).strip(" .:،-–—|")
            if len(name) > 45:  # a whole sentence is not a source label
                name = None
            if name and not re.search(r"[A-Za-z]|ناسا|إيسا|ايسا|وكالة|مرصد|جامعة|مهمة|معهد|مركز", name):
                name = None  # a stray fragment, not an institution
            if not url:
                m3 = re.search(r"\b((?:[a-z0-9-]+\.)+(?:gov|com|org|net|edu|int|mil|eg|ca|uk|de|fr|jp|au))(/[^\s]*)?", line, re.I)
                if m3:
                    url = "https://" + m3.group(0).rstrip(".,;،؛")
            if url or name:
                return {"name": name, "url": url}
    m = re.search(r"https?://[^\s»«)\]]+", desc or "")
    if m:
        return {"name": None, "url": m.group(0).rstrip(".,;،؛")}
    return None


def load_topics():
    with open(os.path.join(HERE, "topic-map.json"), encoding="utf-8") as f:
        return json.load(f)


AL = re.compile(r"(^|[\s،.:؛\-])ال")


def norm(text):
    """Drop the Arabic definite article so 'الثقب الأسود' matches 'ثقب أسود'."""
    return AL.sub(r"\1", (text or "").lower())


def pick_topic(title, desc, rules):
    """The first rule that names the object wins; a title match outranks a description match."""
    t = norm(title)
    d = norm(desc)
    for rule in rules:
        kws = [norm(k) for k in rule["kw"]]
        if any(k in t for k in kws):
            return rule["topic"]
    arabic = re.compile(r"[\u0600-\u06FF]")
    for rule in rules:
        if rule.get("desc") is False:
            continue
        kws = [norm(k) for k in rule["kw"]]
        # A Latin name in a description is usually a tool, a voice or a URL, not the
        # subject ("Gemini TTS Charon"), so descriptions only trust Arabic keywords.
        if rule.get("desc") is not True:
            kws = [k for k in kws if arabic.search(k)]
        if any(k in d for k in kws):
            return rule["topic"]
    return None


def summary_of(desc):
    text = clean(re.sub(r"https?://\S+", "", desc or ""))
    if len(text) <= 220:
        return text
    cut = text[:220]
    return cut[:cut.rfind(" ")] + "…"


def first_sentence(text):
    text = clean(re.sub(r"https?://\S+", "", text or ""))
    for sep in ("\u061f", ".", "!", "\n"):
        if sep in text:
            head = text.split(sep)[0].strip()
            if len(head) > 25:
                return (head + ("\u061f" if sep == "\u061f" else ".")).strip()
    return text[:160]


# كلمات عامة ما ينفعش تكون لوحدها سبب ربط: بتربط كنز بأي فيديو بيذكرها عرضًا.
GENERIC = {"محيط", "فضاء", "قمر", "أرض", "شمس", "ماء", "جليد", "نجم", "كون", "كوكب", "عالم"}
# فيديوهات دعائية أو قوائم ما تتربطش بكنز أبدًا.
NOT_SCIENCE = ("مواقع", "تطبيقات", "تطبيق", "إعلان", "رعاية", "خصم", "اشترك", "كوبون")


def _bare(w):
    w = (w or "").strip().lower()
    return w[2:] if w.startswith("ال") else w


def bind_treasures(videos):
    """A treasure with no video yet takes the newest video that names it, plus that
    video's first sentence as the quote the achievement shows. A hand-written
    videoId in treasures.json always wins.

    قواعد الربط (ملزمة، مش اقتراح):
      1) الكلمة المطابقة لازم تكون في عنوان الفيديو نفسه، مش في الوصف.
      2) الكلمات العامة (المحيط، الفضاء، القمر...) ما تربطش لوحدها.
      3) أي فيديو دعائي/قوائم (مواقع، تطبيقات، إعلان) يتستبعد بالكامل.
      4) مفيش تطابق واضح؟ الـvideoId يفضل فاضي — أحسن من اقتباس غلط.
    """
    path = os.path.join(ROOT, "treasures.json")
    if not os.path.exists(path):
        return
    with open(path, encoding="utf-8") as f:
        doc = json.load(f)
    changed = 0
    for t in doc.get("treasures", []):
        if t.get("videoId"):
            continue
        kws = [k.lower() for k in (t.get("match") or [])]
        if not kws:
            continue
        strong = [k for k in kws if _bare(k) not in GENERIC]
        if not strong:
            continue
        for v in videos:
            title = (v["title"] or "").lower()
            if any(w in title for w in NOT_SCIENCE):
                continue
            if any(k in title for k in strong):
                t["videoId"] = v["id"]
                t["quote"] = first_sentence(v["desc"])
                t["bound_at"] = datetime.now(timezone.utc).replace(microsecond=0).isoformat()
                changed += 1
                break
    if changed:
        with open(path, "w", encoding="utf-8") as f:
            json.dump(doc, f, ensure_ascii=False, indent=1)
            f.write("\n")
    print("treasures: %d bound" % changed)


def mark_visible():
    """يكتب visible لكل كنز فى treasures.json، والقيمة دى هى الحكم فى التطبيق.

    السبب: الظهور زمان كان بيتحسب فى التطبيق من نافذة آخر ٢٤ فيديو فى الفيد
    (videoById)، فكنز قديم كان يختفى كل ما فيديو جديد ينزل — يعنى كنز المستخدم
    فتحه مرة يضيع. الرقم بقى محسوب هنا من حالة الفيديو نفسه وقت التصدير:
      true  -> الفيديو علنى أو unlisted (بيجاوب oEmbed بعنوانه)
      false -> الفيديو private أو ممسوح، أو الكنز من غير videoId أصلاً
    """
    path = os.path.join(ROOT, "treasures.json")
    if not os.path.exists(path):
        return
    with open(path, encoding="utf-8") as f:
        doc = json.load(f)
    changed = 0
    visible = 0
    for t in doc.get("treasures", []):
        vid = (t.get("videoId") or "").strip()
        flag = False
        if vid:
            flag = alive(vid)
            if not flag:
                flag = alive(vid)  # محاولة تانية قبل ما نحكم إن الفيديو مش متاح
        if t.get("visible") is not flag:
            t["visible"] = flag
            changed += 1
        if flag:
            visible += 1
    doc["updated"] = datetime.now(timezone.utc).replace(microsecond=0).isoformat()
    with open(path, "w", encoding="utf-8") as f:
        json.dump(doc, f, ensure_ascii=False, indent=1)
        f.write("\n")
    print("treasures: %d visible of %d, %d flags changed"
          % (visible, len(doc.get("treasures", [])), changed))


def main():
    rules = load_topics()["rules"]
    xml_text = fetch(RSS_URL)
    root = ET.fromstring(xml_text)

    videos, dropped, hidden = [], [], []
    for e in root.findall("a:entry", NS):
        vid = e.findtext("yt:videoId", namespaces=NS)
        if not vid:
            continue
        state = alive(vid)
        if state == "dead":
            dropped.append(vid)
            continue
        if state == "restricted":
            # exists but not public: keep it out of the app, remember why
            hidden.append({"id": vid, "status": 401})
            continue
        title = clean(e.findtext("a:title", namespaces=NS))
        desc = e.findtext("m:group/m:description", namespaces=NS) or ""
        published = e.findtext("a:published", namespaces=NS)
        videos.append({
            "id": vid,
            "title": title,
            "published": published,
            "url": "https://www.youtube.com/watch?v=" + vid,
            "thumb": "https://i.ytimg.com/vi/%s/hqdefault.jpg" % vid,
            "summary": summary_of(desc),
            "desc": desc.strip(),
            "source": extract_source(desc),
            "topic": pick_topic(title, desc, rules),
        })

    # Keep what the RSS window no longer carries: the channel has more videos than the
    # 15 the feed returns, and a video that scrolled out must not vanish from the app.
    try:
        with open(os.path.join(ROOT, "feed.json"), encoding="utf-8") as f:
            old_videos = json.load(f).get("videos") or []
    except Exception:
        old_videos = []
    have = {v["id"] for v in videos}
    skip = set(dropped) | {h["id"] for h in hidden}
    kept = [v for v in old_videos if v.get("id") and v["id"] not in have and v["id"] not in skip]
    if kept:
        videos.extend(kept)
        print("kept %d videos the RSS window no longer returns" % len(kept))

    videos.sort(key=lambda v: v["published"] or "", reverse=True)
    feed = {
        "channel": {"id": CHANNEL_ID, "name": CHANNEL_NAME, "url": CHANNEL_URL},
        "updated": datetime.now(timezone.utc).replace(microsecond=0).isoformat(),
        "count": len(videos),
        "videos": videos,
        "hidden": hidden,
        "dead": dropped,
    }

    bind_treasures(videos)
    mark_visible()

    with open(os.path.join(ROOT, "feed.json"), "w", encoding="utf-8") as f:
        json.dump(feed, f, ensure_ascii=False, indent=1)
        f.write("\n")

    app_dir = os.path.join(ROOT, "app")
    os.makedirs(app_dir, exist_ok=True)
    with open(os.path.join(app_dir, "feed.js"), "w", encoding="utf-8") as f:
        f.write("window.LBFEED=")
        json.dump(feed, f, ensure_ascii=False, separators=(",", ":"))
        f.write(";\n")

    print("feed: %d videos, %d dropped (%s)" % (len(videos), len(dropped), ",".join(dropped) or "-"))
    for v in videos[:3]:
        print("  -", v["id"], v["title"][:50], "|", (v["topic"] or {}).get("label", "-"))


if __name__ == "__main__":
    main()
