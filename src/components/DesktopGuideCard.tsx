import { Icon } from "./Icon";
import { Card } from "./ui";

/**
 * دليل مختصر لتحويل المنظومة إلى تطبيق سطح مكتب — التفاصيل الكاملة في DESKTOP.md.
 */

const ROUTES = [
  {
    key: "pwa",
    title: "1) تثبيت من المتصفح (PWA)",
    tone: "#1F6F4A",
    tint: "#E3F1E9",
    icon: "download" as const,
    time: "دقيقة واحدة",
    body: "جاهز الآن بلا أي إعداد: افتح المنظومة في Chrome أو Edge واضغط زر «تثبيت التطبيق» في الشريط العلوي أو أيقونة التثبيت في شريط العنوان.",
    gains: ["نافذة مستقلة بلا شريط متصفح", "أيقونة في شريط المهام وقائمة ابدأ", "اختصارات للتعاقدات والعملاء والدفعات", "إقلاع أسرع وشاشة «غير متصل»"],
    cmd: "لا أوامر مطلوبة — ثبّت من المتصفح",
  },
  {
    key: "electron",
    title: "2) تطبيق أصلي بمثبّت (Electron)",
    tone: "#2F5D8C",
    tint: "#E7EEF6",
    icon: "box" as const,
    time: "10–20 دقيقة",
    body: "حاضن منفَّذ في مجلد desktop/ يشغّل خادم Next المستقل محليًا ويفتحه في نافذة أصلية، مع قائمة عربية ودرج نظام وقفل نسخة وحيدة ومجلد بيانات دائم.",
    gains: ["ملفات .exe / .dmg / .AppImage قابلة للتوزيع", "خادم مضمّن بلا متصفح", "بيانات ومستندات في مجلد المستخدم", "أسرار تُولَّد تلقائيًا إن لم تُضبط"],
    cmd: "npm run build && cd desktop && npm install && npm run check && npm start\nnpm run dist:win   # أو dist:mac / dist:linux",
  },
  {
    key: "tauri",
    title: "3) بديل أخف (Tauri)",
    tone: "#B4682F",
    tint: "#F7EDE2",
    icon: "layers" as const,
    time: "30–60 دقيقة",
    body: "مثبّتات بحجم ~10 م.ب بدل ~90 م.ب واستهلاك ذاكرة أقل، مقابل تثبيت Rust. لا يضمّن Node.js فيشغَّل خادم Next كخدمة نظام أو يوجَّه لخادم مستضاف.",
    gains: ["حجم صغير جدًا", "أداء وذاكرة أفضل", "أمان افتراضي أعلى"],
    cmd: "npm run build && npx tauri init && npx tauri build",
  },
];

export function DesktopGuideCard() {
  return (
    <Card
      eyebrow="التوزيع على الأجهزة"
      title="تحويل المنظومة إلى تطبيق سطح مكتب"
      subtitle="ثلاث طرق متدرجة — الأولى تعمل الآن، والثانية منفَّذة في مجلد desktop/، والثالثة دليل بديل. التفاصيل الكاملة في DESKTOP.md"
      pad={false}
    >
      <ul className="divide-y divide-sand-100">
        {ROUTES.map((r) => (
          <li key={r.key} className="p-4">
            <div className="flex flex-wrap items-start gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl" style={{ background: r.tint, color: r.tone }}>
                <Icon name={r.icon} className="size-5" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-[0.9rem] font-semibold text-ink-900">{r.title}</h3>
                  <span className="chip bg-sand-100 text-stone-muted">
                    <Icon name="clock" className="size-3" />
                    {r.time}
                  </span>
                </div>
                <p className="mt-1.5 text-[0.78rem] leading-relaxed text-stone-muted">{r.body}</p>

                <ul className="mt-2 flex flex-wrap gap-1.5">
                  {r.gains.map((g) => (
                    <li key={g} className="chip" style={{ background: r.tint, color: r.tone }}>
                      <Icon name="check" className="size-3" />
                      {g}
                    </li>
                  ))}
                </ul>

                <pre
                  dir="ltr"
                  className="mt-2.5 overflow-x-auto rounded-lg bg-ink-900 px-3 py-2.5 font-mono text-[0.7rem] leading-relaxed text-sand-100"
                >
                  {r.cmd}
                </pre>
              </div>
            </div>
          </li>
        ))}
      </ul>

      <div className="border-t border-sand-200 bg-sand-50 p-4">
        <p className="text-[0.78rem] font-semibold text-ink-900">التوصية المعمارية للمجموعة</p>
        <p className="mt-1 text-[0.75rem] leading-relaxed text-stone-muted">
          انشر الخادم مركزيًا مع PostgreSQL وS3، ثم وزّع تطبيق سطح المكتب في وضع «القشرة عن بُعد» عبر{" "}
          <code dir="ltr" className="rounded bg-white px-1.5 py-0.5 font-mono text-[0.7rem] text-ink-800">
            SAWA_REMOTE_URL
          </code>{" "}
          أو ثبّته PWA. تحصل بذلك على بيانات موحّدة للقطاعات الأربعة، وتحديث فوري لكل الموظفين دون إعادة توزيع مثبّتات، ونسخ احتياطي مركزي — مع تجربة سطح مكتب أصلية على كل جهاز.
        </p>
        <p className="mt-2 text-[0.75rem] leading-relaxed text-stone-muted">
          استخدم الوضع المضمّن (خادم محلي داخل التطبيق) لفرع واحد أو للعمل دون اتصال، مع قاعدة بيانات محلية عبر Docker:
        </p>
        <pre dir="ltr" className="mt-1.5 overflow-x-auto rounded-lg bg-white px-3 py-2 font-mono text-[0.68rem] leading-relaxed text-ink-800">
          {`docker run -d --name sawa-pg -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=app_db \\
  -p 5432:5432 -v sawa_pgdata:/var/lib/postgresql/data postgres:16-alpine`}
        </pre>
      </div>
    </Card>
  );
}
