#!/usr/bin/env bash
# إعداد المنظومة على خادم Hostinger VPS (Ubuntu/Debian + Docker) بأمر واحد.
#   sudo bash scripts/vps-setup.sh erp.example.com
# المتطلبات: Docker + Docker Compose مثبّتان (قالب "Ubuntu with Docker" في Hostinger)،
# وسجل DNS من نوع A للنطاق يشير إلى عنوان الخادم قبل التشغيل (لإصدار شهادة HTTPS).
# يُشغَّل من داخل مجلد المشروع. آمن لإعادة التشغيل: لا يستبدل .env الموجود.
set -euo pipefail

DOMAIN="${1:-}"
NO_FIREWALL="${2:-}"
if [ -z "$DOMAIN" ]; then
  echo "الاستخدام: sudo bash scripts/vps-setup.sh <النطاق> [--no-firewall]" >&2
  exit 2
fi
if ! command -v docker >/dev/null 2>&1 || ! docker compose version >/dev/null 2>&1; then
  echo "Docker/Compose غير مثبّت. أعد تثبيت الخادم بقالب 'Ubuntu with Docker' من hPanel أو ثبّته من التوثيق الرسمي: https://docs.docker.com/engine/install/" >&2
  exit 1
fi
cd "$(dirname "$0")/.."

rand() { openssl rand -hex "$1"; }

if [ -f .env ]; then
  echo "ملف .env موجود — سيُستخدم كما هو."
else
  umask 077
  SETUP_TOKEN="$(rand 12)"
  cat > .env <<EOF
POSTGRES_PASSWORD=$(rand 24)
APP_URL=https://${DOMAIN}
DOMAIN=${DOMAIN}
SESSION_SECRET=$(rand 48)
SETUP_TOKEN=${SETUP_TOKEN}
TRUST_PROXY=true
CRON_SECRET=$(rand 24)
BACKUP_RETENTION_COUNT=30
EOF
  echo "أُنشئ ملف .env بأسرار عشوائية (صلاحيات 600)."
fi

# جدار ناري: SSH + HTTP + HTTPS فقط (إن وُجد ufw)
if [ "$NO_FIREWALL" != "--no-firewall" ] && command -v ufw >/dev/null 2>&1; then
  ufw allow 22/tcp >/dev/null
  ufw allow 80/tcp >/dev/null
  ufw allow 443/tcp >/dev/null
  ufw --force enable >/dev/null
  echo "الجدار الناري: مفتوح 22 و80 و443 فقط."
fi

docker compose --profile https up -d --build

echo "بانتظار جاهزية التطبيق…"
for i in $(seq 1 60); do
  if curl -fsS http://127.0.0.1:3000/api/health >/dev/null 2>&1; then
    echo "التطبيق يعمل."
    TOKEN="$(grep '^SETUP_TOKEN=' .env | cut -d= -f2-)"
    echo
    echo "افتح:  https://${DOMAIN}/setup   (قد تستغرق شهادة HTTPS دقيقة عند أول تشغيل)"
    [ -n "$TOKEN" ] && echo "رمز الإعداد الأولي (SETUP_TOKEN): ${TOKEN}"
    echo "احفظ ملف .env في مكان آمن خارج الخادم."
    exit 0
  fi
  sleep 3
done
echo "لم يصبح التطبيق جاهزًا. راجع:  docker compose logs --tail=100 app" >&2
exit 1
