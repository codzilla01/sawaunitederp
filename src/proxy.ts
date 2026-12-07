import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/session";

// مسارات عامة: الإعداد الأولي والدخول والاستعادة، والفحص الصحي، ونقاط التشغيل الآلي (تتحقق بنفسها من الجلسة أو من CRON_SECRET)
const PUBLIC_PATHS = [
  "/setup",
  "/login",
  "/reset",
  // أصول PWA بلا امتداد ملف — يجب أن تبقى عامة وإلا فشل التثبيت كتطبيق سطح مكتب
  "/icon",
  "/apple-icon",
  "/manifest",
  "/api/health",
  "/api/setup",
  "/api/login",
  "/api/logout",
  "/api/password-reset",
  "/api/backup",
  "/api/notifications/run",
  "/api/eta/callback",
  "/api/system/diagnostics",
  "/api/system/tests",
];

// أصول ثابتة في public/ فقط — لا نستثني أي مسار يحوي نقطة (كان يتيح تجاوز الحماية بـ /api/x.png)
const STATIC_FILE = /^\/(?!api\/)[^?]*\.(?:png|jpg|jpeg|svg|ico|webp|gif|css|js|json|txt|webmanifest|woff2?|html)$/i;

export async function proxy(req: NextRequest) {
  const { pathname, search } = req.nextUrl;

  if (PUBLIC_PATHS.includes(pathname) || pathname.startsWith("/_next") || STATIC_FILE.test(pathname)) {
    return NextResponse.next();
  }

  const authed = await verifySessionToken(req.cookies.get(SESSION_COOKIE)?.value);

  if (authed) {
    if (pathname === "/") return NextResponse.redirect(new URL("/dashboard", req.url));
    return NextResponse.next();
  }

  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }

  return NextResponse.redirect(new URL(`/login?next=${encodeURIComponent(`${pathname}${search}`)}`, req.url));
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
