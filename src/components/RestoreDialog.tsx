"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { Backup } from "@/db/schema";
import { restoreBackupAction } from "@/server/system-actions";
import { RESTORE_CONFIRM_TEXT } from "@/lib/ops";
import { useToast } from "./Toast";
import { Icon } from "./Icon";

/** استعادة كاملة من نسخة محفوظة أو من ملف JSON — تستبدل كل البيانات الحالية بعد تأكيد مكتوب */
export function RestoreButton({ rows }: { rows: Backup[] }) {
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const router = useRouter();
  const { push } = useToast();

  const submit = (fd: FormData) =>
    start(async () => {
      const r = await restoreBackupAction(fd);
      push(r.ok ? (r.message ?? "تمت الاستعادة") : (r.error ?? "فشلت الاستعادة"), r.ok ? "ok" : "err");
      if (r.ok) {
        setOpen(false);
        // الجلسات أُبطلت — إلى صفحة الدخول
        router.replace("/login");
        router.refresh();
      } else router.refresh();
    });

  return (
    <>
      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(true)}>
        <Icon name="refresh" className="size-3.5" />
        استعادة نسخة
      </button>
      {open && (
        <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-ink-900/55 p-4" role="dialog" aria-modal="true">
          <form
            action={submit}
            className="w-full max-w-lg overflow-hidden rounded-2xl border border-sand-200 bg-white shadow-[0_30px_80px_rgba(10,16,13,0.35)]"
          >
            <div className="border-b border-sand-200 px-5 py-4">
              <p className="eyebrow text-danger-500">إجراء خطير</p>
              <h2 className="mt-1 text-[1.05rem] font-semibold text-ink-900">استعادة نسخة احتياطية</h2>
              <p className="mt-1 text-[0.76rem] leading-relaxed text-stone-muted">
                تُستبدل كل البيانات الحالية (العملاء والعقود والدفعات والمستخدمين…) ببيانات النسخة. تُؤخذ نسخة أمان تلقائية قبل البدء، ويُطلب منك تسجيل الدخول من جديد بعدها بحسابات النسخة.
              </p>
            </div>
            <div className="flex flex-col gap-3.5 px-5 py-4">
              <div>
                <label className="label" htmlFor="backupId">
                  نسخة محفوظة
                </label>
                <select id="backupId" name="backupId" className="input py-2" defaultValue="">
                  <option value="">— اختر نسخة —</option>
                  {rows.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} ({b.rows} سجلًا)
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label" htmlFor="file">
                  أو ملف نسخة (JSON)
                </label>
                <input id="file" name="file" type="file" accept=".json,application/json" className="input py-2" />
                <p className="field-help">إن رفعت ملفًا فهو المعتمد بدل النسخة المحفوظة.</p>
              </div>
              <div>
                <label className="label" htmlFor="confirm">
                  اكتب «{RESTORE_CONFIRM_TEXT}» للتأكيد
                </label>
                <input id="confirm" name="confirm" required autoComplete="off" className="input py-2" />
              </div>
            </div>
            <div className="flex justify-end gap-2 border-t border-sand-200 bg-sand-50 px-5 py-3">
              <button type="button" className="btn btn-ghost" onClick={() => setOpen(false)} disabled={pending}>
                إلغاء
              </button>
              <button type="submit" className="btn btn-danger" disabled={pending}>
                {pending ? <Icon name="refresh" className="size-4 animate-spin" /> : <Icon name="alert" className="size-4" />}
                استعادة الآن
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
