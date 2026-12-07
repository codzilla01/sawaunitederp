# تحويل منظومة سوا يونايتد إلى تطبيق سطح مكتب

ثلاث طرق متدرجة، من الأسرع إلى الأكثر اكتمالًا. **الطريقتان الأولى والثانية منفَّذتان فعلًا في هذا المشروع وجاهزتان للاستخدام**، والثالثة دليل بديل أخف.

| الطريقة | ما تحصل عليه | الوقت | متى تختارها |
|---|---|---|---|
| **1) PWA — تثبيت من المتصفح** | نافذة مستقلة + أيقونة في شريط المهام وقائمة «ابدأ» + اختصارات | دقيقة واحدة | تشغيل فوري على أي جهاز بلا صلاحيات تثبيت برامج |
| **2) Electron — تطبيق أصلي بمثبّت** | ملف تنفيذي `.exe` / `.dmg` / `.AppImage` مع خادم مضمّن وبيانات محلية | 10–20 دقيقة | توزيع رسمي على أجهزة الموظفين، عمل دون متصفح |
| **3) Tauri — بديل أخف** | مثبّتات بحجم ~10 م.ب بدل ~90 م.ب | 30–60 دقيقة | حجم صغير وأداء أعلى، مقابل تثبيت Rust |

---

## ما تم تنفيذه في المشروع بالفعل

```
next.config.ts                  output: "standalone"      ← build مستقل قابل للتضمين
src/app/manifest.ts             بيان PWA عربي RTL + 5 اختصارات
src/app/icon.tsx                أيقونة 512×512 مولّدة برمجيًا
public/sw.js                    Service Worker (أصول ثابتة فقط، بلا تخزين للبيانات)
public/offline.html             شاشة «غير متصل» عند انقطاع الخادم
src/components/PwaInstall.tsx   زر «تثبيت التطبيق» + كشف وضع سطح المكتب
src/components/DesktopInfo.tsx  لوحة معلومات التطبيق داخل /system (تظهر في Electron فقط)
src/lib/storage.ts              SAWA_DATA_DIR لتوجيه الملفات خارج مجلد البرنامج
desktop/                        حاضن Electron كامل (package.json مستقل — لا يلمس جذر المشروع)
  electron/main.cjs             النافذة، القائمة العربية، الدرج، قفل النسخة الوحيدة، حفظ الأبعاد
  electron/server.cjs           تشغيل/إيقاف خادم Next + منفذ حر + انتظار health + سجل
  electron/preload.cjs          جسر آمن (contextIsolation + sandbox)
  scripts/check.mjs             فاحص المتطلبات قبل التشغيل والتعبئة
  scripts/smoke-server.mjs      اختبار الخادم المضمّن end-to-end بلا واجهة رسومية
  desktop.config.example.json   ملف إعدادات واحد للنشر لدى غير التقنيين
  buildResources/icon.png       أيقونة المثبّتات
```

---

## الطريقة 1 — PWA: تثبيت فوري من المتصفح

**متطلبات:** لا شيء. التطبيق جاهز الآن.

1. افتح المنظومة في **Chrome** أو **Edge** (سطح المكتب).
2. اضغط أيقونة التثبيت ⤵ في شريط العنوان، أو زر **«تثبيت التطبيق»** في الشريط العلوي للمنظومة.
3. اختر «تثبيت» — تظهر أيقونة **SU** في شريط المهام وقائمة «ابدأ»، وتعمل المنظومة في نافذة مستقلة بلا شريط متصفح.

**ما تحصل عليه:**
- نافذة مستقلة (`display: standalone`) و`dir="rtl"` ولغة عربية.
- اختصارات سريعة عند الضغط المطوّل على الأيقونة: التعاقدات، العملاء، الدفعات، الفواتير، حالة النظام.
- إقلاع أسرع (الأصول الثابتة من الكاش) وشاشة «غير متصل» مهذّبة عند انقطاع الخادم.
- تحديث تلقائي عند نشر نسخة جديدة من الخادم.

**حدود هذه الطريقة:** تحتاج خادمًا يعمل (محليًا أو مستضافًا)، ولا تُنتج ملف تثبيت قابلًا للتوزيع.

---

## الطريقة 2 — Electron: تطبيق أصلي بمثبّتات

### 2.1 المتطلبات
- Node.js ‏20 أو أحدث
- PostgreSQL يعمل (محلي أو Docker أو مستضاف)
- ‏6–8 دقائق للبناء الأول

### 2.2 الخطوات

```bash
# 1) من جذر المشروع: ابنِ تطبيق الويب المستقل
npm install
npm run build          # يُنتج .next/standalone/server.js

# 2) اضبط الإعدادات
cd desktop
cp desktop.config.example.json desktop.config.json
#   حرّر desktop.config.json: DATABASE_URL إلزامي،
#   (SESSION_SECRET يُولَّد تلقائيًا). عند أول تشغيل تُنشئ حساب المدير من صفحة /setup

# 3) ثبّت حزمة سطح المكتب (معزولة عن جذر المشروع)
npm install

# 4) فحص المتطلبات (يتحقق من البناء والمنافذ وقاعدة البيانات وينسخ static/public)
npm run check

# 5) اختبار الخادم المضمّن بلا واجهة رسومية (يوصى به قبل التعبئة)
npm run smoke

# 6) التشغيل التجريبي
npm start
```

### ماذا يثبت `npm run smoke`؟
يشغّل `.next/standalone/server.js` **بالطريقة نفسها التي يشغّله بها Electron** (منفذ حر، `HOSTNAME=127.0.0.1`، `SAWA_DATA_DIR` معزول، أسرار مولّدة)، ثم يتحقق من:
`api/health` · أصول PWA الأربعة عامة · حماية الصفحات بلا جلسة · تسجيل الدخول · الصفحات الـ12 · الفحوصات الداخلية 30 · الإيقاف النظيف.

نتيجة آخر تشغيل فعلي في هذا المشروع:
```
✓ /api/health استجاب في 609 مللي ثانية على المنفذ 33781
✓ /manifest.webmanifest → 200 (application/manifest+json)
✓ /sw.js → 200 · /offline.html → 200 · /icon → 200 (image/png)
✓ الحماية تعمل: /dashboard → /login بلا جلسة
✓ تسجيل الدخول نجح واستُلمت كوكي الجلسة
✓ كل الصفحات الـ12 أعادت 200 داخل الخادم المضمّن
✓ الفحوصات الداخلية 30/30
✓ توقّف الخادم (code=143)
```

عند الإقلاع: يشغّل الحاضن خادم Next على منفذ حرّ (127.0.0.1)، ينتظر `api/health`، ثم يفتح النافذة. أي رابط خارجي (واتساب، البريد، مواقع المجموعة) يُفتح في المتصفح الافتراضي لا داخل التطبيق.

### 2.3 التعبئة إلى مثبّتات

```bash
cd desktop
npm run dist:win      # NSIS installer + نسخة portable  → desktop/dist/
npm run dist:mac      # dmg + zip (arm64 و x64)
npm run dist:linux    # AppImage + deb
npm run dist:all      # كل الأنظمة (يتطلب تشغيله على كل نظام أو wine للويندوز)
```

**ملاحظة مهمة:** `electron-builder` يقرأ حقل `main` من `package.json`. حزمة `desktop/package.json` تحتويه بالفعل (`electron/main.cjs`)، لذلك **لا حاجة لتعديل `package.json` الجذر إطلاقًا**.

الناتج في `desktop/dist/`:
```
sawa-united-erp-1.0.0-windows-x64.exe      ← مثبّت (يطلب elevation اختياريًا)
sawa-united-erp-1.0.0-windows-x64-portable.exe
sawa-united-erp-1.0.0-macos-arm64.dmg
sawa-united-erp-1.0.0-linux-x64.AppImage
```

### 2.4 خيارات النشر للمستخدم النهائي

**أ) قاعدة بيانات محلية على جهاز المستخدم**
```bash
# Docker — الأبسط
docker run -d --name sawa-pg -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=app_db \
  -p 5432:5432 -v sawa_pgdata:/var/lib/postgresql/data postgres:16-alpine

# ثم في desktop.config.json
"DATABASE_URL": "postgresql://postgres:postgres@127.0.0.1:5432/app_db"
```
أو ثبّت PostgreSQL رسميًا من postgresql.org وأنشئ قاعدة `app_db`.

**ب) قاعدة بيانات مركزية (موصى به لعدة مستخدمين)**
```json
"DATABASE_URL": "postgresql://sawa:PASSWORD@db.sawaunited.net:5432/app_db"
```
كل جهاز يفتح التطبيق محليًا لكن البيانات مركزية — وهذا أنسب نموذج لمجموعة متعددة القطاعات.

**ج) وضع «قشرة عن بُعد» (بلا خادم محلي)**
إن كانت المنظومة مستضافة أصلًا، اجعل التطبيق يفتح الموقع مباشرة:
```bash
SAWA_REMOTE_URL=https://erp.sawaunited.net npm start
```

### 2.5 مجلد البيانات والمستندات
التطبيق يوجّه `SAWA_DATA_DIR` تلقائيًا إلى مجلد بيانات المستخدم:
- Windows: `%APPDATA%/sawa-united-desktop/data`
- macOS: `~/Library/Application Support/sawa-united-desktop/data`
- Linux: `~/.config/sawa-united-desktop/data`

في داخله: `uploads/` (المستندات) و`backups/` (النسخ الاحتياطية) و`server.log`.
يُفتح من القائمة: **ملف ← فتح مجلد البيانات**، أو من صفحة **حالة النظام**.

> إن ضبطت مفاتيح S3 تُحفظ الملفات في S3 مباشرة ويصبح مجلد البيانات احتياطيًا فقط.

### 2.6 مزايا الحاضن المنفَّذة
- **قفل نسخة وحيدة:** فتح التطبيق مرتين يُركّز النافذة القائمة بدل إنشاء ثانية.
- **حفظ أبعاد النافذة** وموضعها وحالة التكبير بين الجلسات.
- **قائمة عربية كاملة:** ملف / التنقل / تحرير / عرض / مساعدة، مع اختصارات `Ctrl+1..0` للتنقل بين الوحدات.
- **درج النظام (Tray):** فتح المنظومة، حالة النظام، خروج.
- **أمان:** `contextIsolation: true`، `sandbox: true`، `nodeIntegration: false`، ومنع التنقّل خارج النطاق الأصلي.
- **معالجة الانقطاع:** عند فشل التحميل تُعرض `offline.html` بدل صفحة خطأ بيضاء.
- **سجل الخادم** في `server.log` داخل مجلد بيانات المستخدم.

---

## الطريقة 3 — Tauri (بديل أخف)

حجم المثبّت ~10 م.ب بدل ~90 م.ب، واستهلاك ذاكرة أقل، مقابل تثبيت Rust.

```bash
# 1) ثبّت Rust: https://rustup.rs
# 2) من جذر المشروع
npm install
npm run build
npx tauri init
#   App name:        منظومة سوا يونايتد
#   Window title:    منظومة سوا يونايتد — إدارة النشاط والتعاقدات
#   Web assets:      .next/standalone/public
#   Dev server url:  http://127.0.0.1:3000
#   Frontend dist:   .next/standalone

npx tauri dev      # تشغيل تجريبي
npx tauri build    # إنتاج .msi/.exe أو .dmg أو .AppImage
```

**مهم:** Tauri لا يضمّن Node.js، لذا تحتاج أحد أمرين:
1. تشغيل خادم Next منفصلًا (`node .next/standalone/server.js`) كخدمة نظام (NSSM على ويندوز / launchd على ماك / systemd على لينكس)، وجعل Tauri يفتح `http://127.0.0.1:3000` — وهو ما يعادل الوضع (ج) أعلاه؛ أو
2. استخدام الوضع عن بُعد كليًا指向 خادم مستضاف.

**إعدادات `src-tauri/tauri.conf.json` الأساسية:**
```json
{
  "productName": "منظومة سوا يونايتد",
  "identifier": "net.sawaunited.erp",
  "app": {
    "windows": [{
      "title": "منظومة سوا يونايتد — إدارة النشاط والتعاقدات",
      "width": 1440, "height": 900, "minWidth": 1024, "minHeight": 680,
      "resizable": true, "fullscreen": false, "center": true
    }],
    "security": { "csp": "default-src 'self'; img-src 'self' data: https:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com" }
  },
  "bundle": {
    "active": true,
    "targets": ["nsis", "appimage", "dmg"],
    "icon": ["desktop/buildResources/icon.png"],
    "category": "Business",
    "shortDescription": "إدارة النشاط والتعاقدات",
    "windows": { "nsis": { "installMode": "currentUser", "languages": ["Arabic", "English"] } }
  }
}
```

---

## التحقق بعد التحويل

من داخل التطبيق (أو المتصفح) افتح **حالة النظام** `/system` وتأكد:

| البند | المتوقع |
|---|---|
| درجة الجاهزية | بلا بنود حرجة ناقصة |
| لوحة «تطبيق سطح المكتب» | تظهر إصدار Electron/Chromium/Node ومنفذ الخادم المحلي ومجلد البيانات |
| اختبار قاعدة البيانات | ناجح مع زمن استجابة |
| اختبار التخزين | كتابة وقراءة وحذف ناجحة |
| نسخة احتياطية | اضغط «نسخة احتياطية الآن» وتأكد الحفظ في مجلد البيانات |
| زر «تثبيت التطبيق» | يختفي داخل Electron (لأنه مثبّت أصلًا) |

ومن الطرفية:
```bash
curl -s http://127.0.0.1:<PORT>/api/health                  # {"ok":true}
curl -s http://127.0.0.1:<PORT>/manifest.webmanifest        # بيان PWA
curl -sI http://127.0.0.1:<PORT>/sw.js                      # 200
```

---

## مشاكل شائعة وحلولها

| العَرَض | السبب | الحل |
|---|---|---|
| «تعذّر العثور على تطبيق الويب» | لم يُنفَّذ `npm run build` أو `output:"standalone"` مفقود | ابنِ من الجذر ثم `cd desktop && npm run check` |
| «انتهت مهلة انتظار الخادم المحلي» | قاعدة البيانات غير متاحة | شغّل PostgreSQL وتحقق من `DATABASE_URL` |
| «DATABASE_URL غير مضبوطة» | لا ملف إعدادات ولا متغير بيئة | `cp desktop.config.example.json desktop.config.json` واعتمده |
| صفحة بيضاء أو أصول ناقصة (404 على `/_next/static`) | لم يُنسخ `static` و`public` داخل standalone | `npm run check` ينسخهما تلقائيًا |
| المنفذ محجوز | تطبيق آخر يستخدمه | اضبط `SAWA_DESKTOP_PORT` أو اتركه 0 لمنفذ حر |
| الملفات تختفي بعد التحديث | الحفظ داخل مجلد البرنامج | مضبوط تلقائيًا عبر `SAWA_DATA_DIR`؛ تحقق من `desktop.config.json` إن غيّرتَه |
| المثبّت يحذّر «ناشر غير معروف» | توقيع رقمي غير متوفر | اشترِ شهادة توقيع (EV/Code Signing) وفعّل `signtool` في electron-builder |
| ماك: «التطبيق تالف» | Gatekeeper بلا توقيع/توثيق | وقّع ووثّق (`hardenedRuntime` مفعّل) أو `xattr -cr` للاختبار الداخلي |

---

## توصية معمارية

**للاستخدام الفعلي للمجموعة:** انشر الخادم مركزيًا (خادم سحابي أو خادم المؤسسة) مع PostgreSQL وS3، ثم وزّع تطبيق سطح المكتب في **وضع القشرة عن بُعد** (`SAWA_REMOTE_URL`) أو PWA. هذا يمنحك:
- بيانات واحدة لكل القطاعات الأربعة وفريق العمل،
- تحديثًا فوريًا لكل المستخدمين دون إعادة توزيع مثبّتات،
- نسخًا احتياطيًا مركزيًا وصلاحيات موحّدة،
- تجربة سطح مكتب أصلية على كل جهاز.

استخدم الوضع المضمّن (خادم محلي) فقط لفرع واحد أو للعمل دون اتصال.

---

## أوامر سريعة

```bash
# PWA — لا شيء مطلوب، افتح المنظومة وثبّتها من المتصفح

# Electron — تشغيل
npm run build && cd desktop && npm install && npm run check && npm start

# Electron — تعبئة
cd desktop && npm run dist:win     # أو dist:mac / dist:linux

# Electron — وضع القشرة عن بُعد
SAWA_REMOTE_URL=https://erp.sawaunited.net npm start

# Tauri
npm run build && npx tauri init && npx tauri build
```
