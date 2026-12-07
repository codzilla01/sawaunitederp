# syntax=docker/dockerfile:1
# صورة إنتاج: بناء متعدد المراحل → خادم Next.js مستقل (standalone) بمستخدم غير جذري.

ARG NODE_VERSION=22

# ---------- 1) الاعتماديات ----------
FROM node:${NODE_VERSION}-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

# ---------- 2) البناء ----------
FROM node:${NODE_VERSION}-alpine AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
# يلزم وجود قيمة لـ DATABASE_URL وقت البناء فقط (لا اتصال فعلي يحدث) — القيمة الحقيقية تأتي وقت التشغيل
ENV DATABASE_URL=postgresql://build:build@localhost:5432/build
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

# ---------- 3) التشغيل ----------
FROM node:${NODE_VERSION}-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0 \
    SAWA_DATA_DIR=/data

RUN addgroup -S sawa && adduser -S sawa -G sawa && mkdir -p /data && chown sawa:sawa /data

COPY --from=build --chown=sawa:sawa /app/.next/standalone ./
COPY --from=build --chown=sawa:sawa /app/.next/static ./.next/static
COPY --from=build --chown=sawa:sawa /app/public ./public
COPY --from=build --chown=sawa:sawa /app/drizzle ./drizzle
# أداة استرداد الوصول (تُشغَّل بـ docker compose exec app node scripts/reset-admin-password.cjs …)
COPY --from=build --chown=sawa:sawa /app/scripts/reset-admin-password.cjs ./scripts/reset-admin-password.cjs

USER sawa
VOLUME ["/data"]
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "server.js"]
