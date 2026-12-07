"use client";

import { useEffect, useState, type ReactNode } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Icon } from "./Icon";

export type FilterDef = { name: string; label: string; options: { value: string; label: string }[] };

export function Filters({
  defs,
  placeholder = "بحث…",
  actions,
  summary,
}: {
  defs: FilterDef[];
  placeholder?: string;
  actions?: ReactNode;
  summary?: ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [q, setQ] = useState(params.get("q") ?? "");

  useEffect(() => setQ(params.get("q") ?? ""), [params]);

  const apply = (key: string, value: string) => {
    const p = new URLSearchParams(params.toString());
    if (!value || value === "all") p.delete(key);
    else p.set(key, value);
    router.replace(`${pathname}?${p.toString()}`, { scroll: false });
  };

  useEffect(() => {
    const t = setTimeout(() => apply("q", q.trim()), 260);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  const activeCount = defs.filter((d) => {
    const v = params.get(d.name);
    return v && v !== "all";
  }).length + (params.get("q") ? 1 : 0);

  return (
    <div className="card mb-4 flex flex-col gap-3 p-3 sm:flex-row sm:items-center">
      <div className="relative min-w-0 flex-1">
        <Icon name="search" className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-sand-400" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder} className="input pr-9" />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {defs.map((d) => (
          <label key={d.name} className="relative">
            <span className="sr-only">{d.label}</span>
            <select
              value={params.get(d.name) ?? "all"}
              onChange={(e) => apply(d.name, e.target.value)}
              className="input min-w-[132px] appearance-none pl-7 text-[0.8rem]"
              title={d.label}
            >
              {d.options.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
            <Icon name="chevronDown" className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-sand-400" />
          </label>
        ))}
        {activeCount > 0 && (
          <button
            type="button"
            className="btn btn-quiet btn-sm"
            onClick={() => {
              const p = new URLSearchParams();
              const sector = params.get("sector");
              if (sector) p.set("sector", sector);
              router.replace(`${pathname}?${p.toString()}`, { scroll: false });
            }}
          >
            <Icon name="x" className="size-3.5" />
            مسح ({activeCount})
          </button>
        )}
        {summary}
        {actions}
      </div>
    </div>
  );
}

export function SortButton({ label, param }: { label: string; param: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const active = params.get("sort") === param;
  const dir = params.get("dir") === "asc" ? "desc" : "asc";
  return (
    <button
      type="button"
      onClick={() => {
        const p = new URLSearchParams(params.toString());
        p.set("sort", param);
        p.set("dir", active ? dir : "desc");
        router.replace(`${pathname}?${p.toString()}`, { scroll: false });
      }}
      className={`flex items-center gap-1 rounded-md px-1.5 py-0.5 transition hover:bg-sand-200 ${active ? "font-semibold text-ink-900" : "text-stone-muted"}`}
    >
      {label}
      {active && <Icon name={params.get("dir") === "asc" ? "chevronDown" : "chevron"} className="size-3 -rotate-90" />}
    </button>
  );
}
