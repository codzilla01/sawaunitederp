"use client";

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="ar" dir="rtl">
      <body style={{ margin: 0, fontFamily: "IBM Plex Sans Arabic, sans-serif", background: "#f5f3ed", color: "#0e1512" }}>
        <main style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: 24 }}>
          <div style={{ maxWidth: 520, background: "#fff", border: "1px solid #ece8dd", borderRadius: 16, padding: 28, textAlign: "center" }}>
            <h1 style={{ margin: 0, fontSize: "1.2rem" }}>خلل غير متوقع في المنظومة</h1>
            <p style={{ marginTop: 10, fontSize: "0.85rem", color: "#6f6a5e", lineHeight: 1.8 }}>
              حدث خطأ على مستوى التطبيق. أعد المحاولة، وإن تكرر الخلل راجع سجل الأخطاء في صفحة الإعدادات أو مدير النظام.
            </p>
            <p style={{ marginTop: 10, fontFamily: "monospace", fontSize: "0.72rem", color: "#6f6a5e", wordBreak: "break-word" }}>
              {error.digest ? `digest: ${error.digest}` : error.message}
            </p>
            <div style={{ marginTop: 20, display: "flex", gap: 8, justifyContent: "center" }}>
              <button onClick={reset} style={{ background: "#1f6f4a", color: "#fff", border: 0, borderRadius: 10, padding: "9px 16px", cursor: "pointer" }}>
                إعادة المحاولة
              </button>
              <a href="/dashboard" style={{ background: "#fff", color: "#0e1512", border: "1px solid #ded9c9", borderRadius: 10, padding: "9px 16px", textDecoration: "none" }}>
                لوحة التحكم
              </a>
            </div>
          </div>
        </main>
      </body>
    </html>
  );
}
