# LampBook 2.7 — الربط بقناة اليوتيوب: اللي لازم يتعمل في التطبيق

الواجهة كلها اتعملت واتجرّبت في متصفح حقيقي بمقاس موبايل. الناقص حاجتين على جانب الأندرويد:

## ١) صلاحية الإنترنت (إجباري)

`AndroidManifest.xml` في 2.6 **مفيهوش** `android.permission.INTERNET` خالص. من غيره التطبيق
مش هيقدر يجيب الـfeed الحيّ، وهيفضل على النسخة المدمجة بس.

```xml
<uses-permission android:name="android.permission.INTERNET"/>
<uses-permission android:name="android.permission.ACCESS_NETWORK_STATE"/>
```

## ٢) الـWebView يسمح بطلب الـfeed من أصل `file://`

الواجهة بتقرأ `https://raw.githubusercontent.com/omegalampo7-ops/lampbook-feed/main/feed.json`.
على WebView بيحمّل من `file:///android_asset/`، لازم واحد من الاتنين:

- الأفضل: `WebViewAssetLoader` (androidx.webkit) وتحميل الصفحة من
  `https://appassets.androidplatform.net/assets/index.html` — ساعتها الطلبات عادية ومفيهاش مشاكل CORS،
  وده كمان بيخلّي الـembed بتاع يوتيوب يشتغل أحسن.
- أو الأبسط: على الـWebView settings:
  `setAllowFileAccessFromFileURLs(true)` و `setAllowUniversalAccessFromFileURLs(true)`.

## ٣) الملفات اللي بتتنسخ

من الريبو ده:
- `app/index.html` → `assets/index.html`
- `app/style.css` → `assets/style.css`
- `app/js/app.js` → `assets/js/app.js`
- `app/feed.js` → `assets/js/feed.js`  ← النسخة المدمجة
- `app/js/topics.js` → `assets/js/topics.js`  ← خريطة المواضيع للقراءة الحيّة (لازم الاتنين قبل `app.js`)

`index.html` المعدّل فيه السطر ده بالفعل:
```html
<script src="js/feed.js"></script>
<script src="js/topics.js"></script>
<script src="js/app.js"></script>
```

## ٤) إيه اللي بقى في التطبيق

- زرار «قناة LampBook» عايم على شاشة المحاكي، بيعرض آخر فيديو وصورته المصغّرة، وعليه نقطة حمرا لو فيه جديد.
- بانل «القناة»: كارت كبير لآخر فيديو (بصورة + شيب الموضوع + اسم المصدر + التاريخ)، وتحته شبكة كروت لكل الفيديوهات.
- تختار فيديو → الكاميرا تطير للجسم اللي الفيديو بيتكلم عنه في **نفس الشاشة**، وتحت كارت الفيديو:
  `▶ شاهد الآن` / `المصدر` / `تفاصيل الجسم`.
- المشاهدة جوه التطبيق بـ`youtube.com/embed/<id>` مع زرار احتياطي «افتح على يوتيوب».
- شاشة الجسم بقت فيها شريط فيديو فوق الحقائق: عنوان الفيديو + الموضوع + المصدر، ودوس عليه يشغّل الفيديو.
- أوفلاين: التطبيق بيستخدم `js/feed.js` المدمج (آخر نسخة وقت البناء)، وأول ما النت يرجع بيقرأ `feed.json`
  ويخزنه في `localStorage` ويحدّث الكروت.
- روابط مباشرة: `#channel` تفتح القناة، `#watch=<videoId>` تفتح فيديو معيّن على جسمه.

## ٥) اللي متأكد منه واللي لأ

- **متأكد**: كل الواجهة دي بتترسم وتشتغل في متصفح حقيقي (كروم) بمقاس 390×844، والبيانات حقيقية من القناة.
- **مش متأكد**: تشغيل `youtube.com/embed` جوه WebView على أندرويد. لو اتمنع، الزرار الاحتياطي «افتح على يوتيوب»
  موجود تحت المشغّل. لو عايز ضمانة كاملة، البديل هو مكتبة YouTube Player API (pierfrancescosoffritti/android-youtube-player)
  في الـgradle، وساعتها الـID بيتاخد من نفس الـfeed.
