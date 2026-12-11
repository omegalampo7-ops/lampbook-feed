# lampbook-feed — فيديوهات قناة LampBook كبيانات

مصدر واحد بيتحدّث لوحده: أي فيديو جديد على القناة يظهر في `feed.json` خلال نص ساعة، والتطبيق
(بدءًا من 2.7) بيقرأه ويحدّث «القناة» من غير أي تدخّل.

- القناة: LampBook — `UCy_z3vKMnY2cr0rd94JVSKw`
- المصدر: RSS العام بتاع يوتيوب (`youtube.com/feeds/videos.xml`) + فحص `oEmbed` للتأكد إن الفيديو
  لسه متاح. **مفيش أي مفتاح API ولا سر في الريبو.**
- الجدولة: GitHub Action كل ٣٠ دقيقة (`.github/workflows/sync.yml`)، وبيـcommit بس لما البيانات تتغيّر.

## الملفات

| ملف | إيه ده |
| --- | --- |
| `feed.json` | اللي التطبيق بيقراه وقت ما النت موجود |
| `app/feed.js` | نفس البيانات كنسخة مدمجة جوه الـAPK (`window.LBFEED`) — التطبيق ما يبقاش فاضي أوفلاين |
| `sync/sync.py` | بيبني الاتنين من RSS |
| `sync/topic-map.json` | كلمات مفتاحية ← جسم جوه التطبيق (أوروبا، تيتان، الثقوب السوداء...) |
| `PATCH.md` | اللي لازم يتعمل في التطبيق نفسه (مانيفست + كود) |
| `app/` | ملفات الواجهة المعدّلة (index.html, style.css, js/app.js) — جاهزة للنسخ على 2.7 |

## شكل الفيديو في feed.json

```json
{
  "id": "Q7V__LGJ3zA",
  "title": "قمر أوروبا: ألف طن أوكسجين من الجليد كل يوم",
  "published": "2026-12-10T13:00:35+00:00",
  "url": "https://www.youtube.com/watch?v=Q7V__LGJ3zA",
  "thumb": "https://i.ytimg.com/vi/Q7V__LGJ3zA/hqdefault.jpg",
  "summary": "...",
  "desc": "الوصف الكامل",
  "source": {"name": "(ناسا / مهمة جونو)", "url": "https://www.nasa.gov/..."},
  "topic": {"kind": "body", "id": "europa", "label": "أوروبا"}
}
```

`topic.kind`: `body` (جسم في المحاكي) · `deepsky` · `deepsky-group` · `galaxy` · `solar` · `missions` · `space` · `ocean` · أو `null`.
