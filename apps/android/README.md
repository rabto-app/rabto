# تطبيق RABTO للأندرويد — غلاف Capacitor

التطبيق هنا **غلاف أندرويد** (Capacitor) بيفتح نفس واجهة الويب اللي في `apps/api/public/app`
جوه WebView، فمفيش نسختين من الشاشات: أي تعديل في الواجهة بيظهر في الموبايل بعد `npm run sync`.

> **مهم:** الـ APK مش مبني هنا. بيئة البناء اللي اشتغلنا فيها مفيهاش Android SDK ولا Gradle ولا محاكي،
> فاللي اتجرّب فعلياً هو الواجهة والـ API (بمتصفح حقيقي بمقاس موبايل). بناء الـ APK وتشغيله على موبايل
> حقيقي بيحصل على لابتوبك بالخطوات اللي تحت.

## اللي محتاجه على اللابتوب

1. **Node.js 18+** — https://nodejs.org
2. **Android Studio** (فيه Android SDK + محاكي) — https://developer.android.com/studio
   - بعد التسطيب: `Settings → Languages & Frameworks → Android SDK` وسطّب **Android 14 (API 34)** + **Build-Tools**.
3. **JDK 17** — بييجي مع Android Studio (JBR). لو عندك Java قديمة، خلّي `JAVA_HOME` على JDK 17.
4. **السيرفر شغّال** على اللابتوب (شوف `docs/run.md`)، والموبايل على نفس شبكة الواي فاي.

## الخطوات

```bash
# 1) من جوه مجلد المشروع
cd apps/android

# 2) حط عنوان السيرفر بتاعك (IP اللابتوب على الواي فاي، أو الدومين بعد النشر)
cp rabto-config.example.js rabto-config.js
#    بعدين افتح rabto-config.js وغيّر العنوان، مثال:
#    window.RABTO_API_BASE = 'http://192.168.1.20:3000/api/v1';

# 3) نزّل مكتبات Capacitor
npm install

# 4) ننسخ الواجهة + نضيف مشروع أندرويد (مرة واحدة بس)
npm run copy:web
npx cap add android
npx cap sync android

# 5) افتح المشروع في Android Studio
npx cap open android
```

جوه Android Studio:

- وصّل موبايل أندرويد بكابل USB وفعّل **USB debugging** (أو شغّل محاكي).
- من فوق اختار الجهاز، وبعدين **Run ▶**.

من غير Android Studio (لو الـ SDK متسطّب والـ `adb` في الـ PATH):

```bash
npm run sync
npx cap run android --target <device-id>
```

## إصدار APK للتجربة (Debug)

```bash
cd apps/android
npm run sync
cd android && ./gradlew assembleDebug
# الملف: android/app/build/outputs/apk/debug/app-debug.apk
```

انسخ الملف على الموبايل وسطّبه (لازم تسمح بـ "تثبيت من مصادر غير معروفة").

## إعدادات مهمة

- **عنوان السيرفر**: بيتحدد في `rabto-config.js` بس. لو شغّلت السيرفر على بورت تاني أو دومين، غيّره هنا وأعد `npm run sync`.
- **HTTP مش HTTPS**: للتجربة المحلية `http://` شغال لأن `server.cleartext` مش مقفول في نسخة الديبج.
  **قبل النشر** لازم HTTPS، ولازم ترجع `"cleartext": false` في `capacitor.config.json`.
- **التخزين**: الجلسة (access/refresh token) بتتخزن في `localStorage` بتاع الـ WebView — يعني بتفضل بعد قفل التطبيق.
- **الإشعارات (Push)**: **مش مفعّلة**. محتاجة مشروع Firebase + حساب خدمة (google-services.json) وموافقتك قبل إنشاء أي حساب جوجل.
  الواجهة فيها سطر واضح في "حسابي" بتقول إن الإشعارات لسه مش مفعّلة.
- **الصلاحيات**: الغلاف حالياً مش بيطلب أي صلاحية (كاميرا/موقع/ملفات) لأن مفيش حاجة في الشاشات بتستخدمها.

## لو البناء وقف

| المشكلة | الحل |
| --- | --- |
| `SDK location not found` | افتح المشروع من Android Studio مرة، أو اعمل `android/local.properties` فيه `sdk.dir=/path/to/Android/Sdk` |
| `Unsupported class file major version` | الـ Gradle بيشتغل بـ Java غلط — خلّي `JAVA_HOME` على JDK 17 |
| التطبيق بيفتح شاشة بيضا | عنوان السيرفر غلط في `rabto-config.js` أو الموبايل مش على نفس الشبكة. جرّب تفتح `http://IP:3000/api/v1/health` من متصفح الموبايل |
| `Network request failed` في الشاشات | نفس السبب فوق، أو السيرفر مش شغال |
| `npm run sync` بيقول مش لاقي www | شغّل `npm run copy:web` الأول |

## هيكل المجلد

```
apps/android/
├── capacitor.config.json     إعدادات الغلاف (appId: com.rabto.app)
├── copy-web.mjs              بينسخ apps/api/public/app → www ويحط rabto-config.js
├── rabto-config.example.js   نموذج عنوان السيرفر
├── package.json              مكتبات Capacitor
└── README.md                 الملف ده
```

مجلد `android/` بيتولد بأمر `npx cap add android` على لابتوبك، ومش بنحتفظ بيه في الريبو
(مفيش Android SDK هنا عشان يتولّد صح)، وبيتحط في `.gitignore`.
