"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Icon } from "./Icon";

import type { PageMeta } from "@/lib/paging";

export function Pager({ meta, label = "سجلًا" }: { meta: PageMeta; label?: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  const go = (page: number, perPage?: number) => {
    const p = new URLSearchParams(params.toString());
    p.set("page", String(page));
    if (perPage) p.set("perPage", String(perPage));
    router.replace(`${pathname}?${p.toString()}`, { scroll: false });
  };

  const from = meta.total === 0 ? 0 : (meta.page - 1) * meta.perPage + 1;
  const to = Math.min(meta.total, meta.page * meta.perPage);
  const window: number[] = [];
  const start = Math.max(1, Math.min(meta.page - 2, meta.pages - 4));
  for (let i = start; i <= Math.min(meta.pages, start + 4); i++) window.push(i);

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-sand-200 px-4 py-3">
      <div className="flex items-center gap-2 text-[0.75rem] text-stone-muted">
        <span className="tabular">
          {from}–{to} من {meta.total.toLocaleString("ar-EG-u-nu-latn")} {label}
        </span>
        <label className="flex items-center gap-1.5 border-r border-sand-300 pr-2">
          لكل صفحة
          <select value={meta.perPage} onChange={(e) => go(1, Number(e.target.value))} className="input w-auto py-1 text-[0.74rem]">
            {[10, 25, 50, 100].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
      </div>

      {meta.pages > 1 && (
        <div className="flex items-center gap-1">
          <button type="button" className="btn btn-ghost btn-sm size-8 p-0" disabled={meta.page <= 1} onClick={() => go(1)} title="الأولى">
            <Icon name="chevron" className="size-3.5" />
          </button>
          <button type="button" className="btn btn-ghost btn-sm size-8 p-0" disabled={meta.page <= 1} onClick={() => go(meta.page - 1)} title="السابقة">
            <Icon name="chevron" className="size-3.5 rotate-180" />
          </button>
          {window.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => go(p)}
              className={`btn btn-sm tabular size-8 p-0 ${p === meta.page ? "btn-dark" : "btn-ghost"}`}
            >
              {p.toLocaleString("ar-EG-u-nu-latn")}
            </button>
          ))}
          <button
            type="button"
            className="btn btn-ghost btn-sm size-8 p-0"
            disabled={meta.page >= meta.pages}
            onClick={() => go(meta.page + 1)}
            title="التالية"
          >
            <Icon name="chevron" className="size-3.5 rotate-180" />
          </button>
          <button type="button" className="btn btn-ghost btn-sm size-8 p-0" disabled={meta.page >= meta.pages} onClick={() => go(meta.pages)} title="الأخيرة">
            <Icon name="chevron" className="size-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}


