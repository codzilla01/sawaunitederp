#!/usr/bin/env node
/**
 * استرداد الوصول: يعيّن كلمة مرور جديدة لمستخدم موجود ويُبطل كل جلساته.
 * يُشغَّل على الخادم فقط (يحتاج DATABASE_URL). لا توجد كلمات مرور افتراضية في المنظومة.
 *
 *   $env:DATABASE_URL="postgresql://..."
 *   node scripts/reset-admin-password.cjs admin@company.com "كلمة-مرور-جديدة-قوية"
 *
 * الحد الأدنى 10 محارف. يعمل مع تنسيق التطبيق نفسه (scrypt: "salt:hash").
 */
const { scryptSync, randomBytes } = require("node:crypto");
const { Client } = require("pg");

const [email, password] = process.argv.slice(2);
if (!email || !password) {
  console.error("الاستخدام: node scripts/reset-admin-password.cjs <البريد> <كلمة-المرور-الجديدة>");
  process.exit(2);
}
if (password.length < 10) {
  console.error("كلمة المرور قصيرة: 10 محارف على الأقل.");
  process.exit(2);
}
if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL غير مضبوط.");
  process.exit(2);
}

(async () => {
  const salt = randomBytes(16).toString("hex");
  const hash = `${salt}:${scryptSync(password, salt, 32).toString("hex")}`;
  const c = new Client({ connectionString: process.env.DATABASE_URL });
  await c.connect();
  try {
    const r = await c.query(
      "UPDATE users SET password_hash = $1, sessions_valid_after = now(), active = true WHERE lower(email) = lower($2) RETURNING id",
      [hash, email.trim()],
    );
    if (r.rowCount === 0) {
      console.error("لا يوجد مستخدم بهذا البريد.");
      process.exitCode = 1;
    } else {
      console.log("تم تعيين كلمة المرور وإبطال الجلسات القديمة.");
    }
  } finally {
    await c.end();
  }
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
