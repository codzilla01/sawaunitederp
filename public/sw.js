/* Service Worker — منظومة سوا يونايتد
 * استراتيجية محافظة: تخزين الأصول الثابتة فقط، وكل طلبات البيانات/API من الشبكة مباشرة.
 * الهدف: إقلاع فوري وشاشة «غير متصل» مهذّبة، دون أي خطر لعرض بيانات قديمة.
 */
const CACHE = "sawa-shell-v1";
const SHELL = ["/", "/manifest.webmanifest", "/icon", "/offline.html"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(SHELL).catch(() => undefined))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // طلبات البيانات والـ API: شبكة فقط — لا تخزين إطلاقًا
  if (url.pathname.startsWith("/api/")) return;

  // الأصول الثابتة: خزّن وقدّم من الكاش
  if (url.pathname.startsWith("/_next/static/") || url.pathname === "/icon" || url.pathname === "/manifest.webmanifest") {
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req)
            .then((res) => {
              if (res && res.status === 200 && res.type === "basic") {
                const copy = res.clone();
                caches.open(CACHE).then((c) => c.put(req, copy));
              }
              return res;
            })
            .catch(() => hit || Response.error()),
      ),
    );
    return;
  }

  // التنقل بين الصفحات: شبكة أولًا، وعند الانقطاع شاشة «غير متصل»
  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put("/__last", copy).catch(() => undefined));
          return res;
        })
        .catch(() => caches.match("/offline.html").then((p) => p || caches.match("/__last") || Response.error())),
    );
  }
});
