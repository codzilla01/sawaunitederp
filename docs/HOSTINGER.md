# النشر على Hostinger

## أي خطة تختار؟
المنظومة تحتاج **PostgreSQL** وعملية Node.js دائمة. لذلك:

| الخطة | مناسبة؟ |
|---|---|
| **VPS (KVM)** مع Docker | **نعم — الخيار الموصى به.** تحكم كامل، PostgreSQL، HTTPS تلقائي. |
| استضافة مشتركة / Cloud (Node.js) | **لا** — توفّر MySQL فقط، والمنظومة مبنية على PostgreSQL. |

الحد الأدنى: KVM 1 (1 vCPU / 4 جيجابايت) يكفي لتجربة وعميل صغير؛ يُفضَّل KVM 2 للإنتاج.

## الخطوات

### 1) تجهيز الخادم
- في hPanel: أنشئ VPS بقالب **Ubuntu 22.04/24.04 with Docker**.
- أضف مفتاح SSH الخاص بك من إعدادات الخادم، وفعّل جدار Hostinger إن أردت (افتح 22 و80 و443).

### 2) توجيه النطاق
- أنشئ سجل **A** للنطاق (مثل `erp.example.com`) يشير إلى عنوان IP للخادم.
- انتظر انتشار DNS (دقائق عادةً)؛ الشهادة تحتاجه.

### 3) رفع المشروع
من جهازك (PowerShell):

```powershell
scp sawa-united-erp-1.0.0-XXXX.zip root@SERVER_IP:/root/
ssh root@SERVER_IP
```

ثم على الخادم:

```bash
apt-get install -y unzip      # إن لزم
unzip sawa-united-erp-*.zip -d sawa && cd sawa
sudo bash scripts/vps-setup.sh erp.example.com
```

السكربت: يولّد `.env` بأسرار عشوائية، يفتح 22/80/443 فقط، يشغّل `docker compose --profile https`، وينتظر `/api/health`، ثم يطبع رابط الإعداد الأولي ورمز `SETUP_TOKEN`.

### 4) الإعداد الأولي
افتح `https://erp.example.com/setup`، أدخل رمز الإعداد وبيانات المدير. بعدها تُغلق الصفحة.

## بعد النشر
- [ ] `https://النطاق/api/health` يعيد 200 والقفل الأخضر ظاهر.
- [ ] أنشئ نسخة احتياطية من «النظام» وجرّب تنزيلها.
- [ ] انسخ `.env` إلى مكان آمن خارج الخادم.
- [ ] فعّل **Snapshots/Backups** للـVPS من hPanel (نسخ دورية للخادم كاملًا).
- [ ] احذف `SETUP_TOKEN` من `.env` بعد الإعداد (اختياري) ثم `docker compose up -d`.

## نسخ احتياطي إضافي لقاعدة البيانات (موصى به)
نسخة التطبيق JSON تُحفظ داخل volume الخادم نفسه. أضف نسخة `pg_dump` يومية خارجها:

```bash
# crontab -e
0 3 * * * cd /root/sawa && docker compose exec -T db pg_dump -U sawa sawa | gzip > /root/backups/sawa-$(date +\%F).sql.gz && find /root/backups -mtime +14 -delete
```
(أنشئ `/root/backups` أولًا، وانقل الملفات دوريًا إلى مخزن خارجي أو S3.)

## التحديث
```bash
cd /root/sawa && docker compose exec app true   # تأكد أنه يعمل
# خذ نسخة احتياطية من «النظام» أو pg_dump أولًا
# ارفع الأرشيف الجديد وفكّه فوق المجلد (لا تحذف .env)، ثم:
docker compose --profile https up -d --build
```
الترحيلات تُطبَّق تلقائيًا عند الإقلاع.

## مشكلات شائعة
| العَرَض | الحل |
|---|---|
| المتصفح يحذّر من الشهادة | تأكد أن سجل A يشير للخادم وأن 80/443 مفتوحان، ثم `docker compose logs caddy` |
| الصفحة تعيد 502 | `docker compose logs --tail=100 app` (غالبًا قاعدة لم تبدأ أو `.env` ناقص) |
| الدخول يفشل بعد HTTPS | تأكد `APP_URL=https://النطاق` و`TRUST_PROXY=true` |
| نسيت كلمة مرور المدير | `docker compose exec app node scripts/reset-admin-password.cjs البريد "كلمة-جديدة"` |
