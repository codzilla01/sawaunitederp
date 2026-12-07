"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { logClientError } from "@/server/ops-actions";
import { Icon, Logo } from "@/components/Icon";

export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const pathname = usePathname();

  useEffect(() => {
    void logClientError(error.message || "خطأ غير معروف", error.stack ?? "", pathname ?? "");
  }, [error, pathname]);

  return (
    <main className="grid min-h-screen place-items-center bg-sand-100 px-5 py-12">
      <div className="card w-full max-w-lg p-7 text-center">
        <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-danger-100 text-danger-500">
          <Icon name="alert" className="size-7" />
        </span>
        <h1 className="mt-4 text-[1.25rem] font-semibold text-ink-900">تعذّر إكمال عرض هذه الصفحة</h1>
        <p className="mt-2 text-[0.83rem] leading-relaxed text-stone-muted">
          تم تسجيل الخطأ في سجل أخطاء المنظومة ليراجعه مدير النظام. بياناتك وعقودك محفوظة ولم تتأثر.
        </p>
        <p dir="ltr" className="mx-auto mt-3 max-w-md truncate rounded-lg bg-sand-100 px-3 py-2 font-mono text-[0.7rem] text-stone-muted">
          {error.digest ? `digest: ${error.digest}` : error.message}
        </p>
        <div className="mt-5 flex items-center justify-center gap-2">
          <button type="button" onClick={reset} className="btn btn-primary">
            <Icon name="refresh" className="size-4" />
            إعادة المحاولة
          </button>
          <a href="/dashboard" className="btn btn-ghost">
            <Icon name="dashboard" className="size-4" />
            لوحة التحكم
          </a>
        </div>
        <p className="mt-5 flex items-center justify-center gap-2 text-[0.7rem] text-stone-muted">
          <Logo className="size-4 text-copper-500" />
          منظومة سوا يونايتد لإدارة النشاط والتعاقدات
        </p>
      </div>
    </main>
  );
}
