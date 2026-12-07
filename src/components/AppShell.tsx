"use client";

import { useEffect, useMemo, useRef, useState, useTransition, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

import { Icon, Logo, type IconName } from "./Icon";
import { SECTORS, sectorOf } from "@/lib/domain";
import { fmtMoney, fmtToday } from "@/lib/format";
import { ToastProvider } from "./Toast";
import { PwaInstall } from "./PwaInstall";

export type NavCounts = Record<string, number>;
export type AlertItem = { key: string; tone: "warn" | "danger" | "info"; title: string; meta: string; href: string };

const NAV: { href: string; label: string; icon: IconName; count?: keyof NavCounts; hint: string }[] = [
  { href: "/dashboard", label: "لوحة التحكم", icon: "dashboard", hint: "نظرة شاملة على أداء المجموعة" },
  { href: "/clients", label: "العملاء والشركاء", icon: "clients", count: "clients", hint: "قاعدة بيانات الجهات المتعاقد معها" },
  { href: "/contracts", label: "التعاقدات", icon: "contract", count: "contracts", hint: "دورة حياة العقود والتجديدات" },
  { href: "/payments", label: "الدفعات والتحصيل", icon: "payments", count: "payments", hint: "الاستحقاقات والتحصيل والمتأخرات" },
  { href: "/invoices", label: "الفواتير والضرائب", icon: "print", count: "invoices", hint: "فواتير ضريبية وتوحيد القيم بالعملات" },
  { href: "/notifications", label: "الإشعارات والمراسلات", icon: "bell", count: "notifications", hint: "تنبيهات الاستحقاق والتجديد للعملاء" },
  { href: "/leads", label: "الطلبات والفرص", icon: "leads", count: "leads", hint: "وارد إنستجرام وتيك توك وواتساب والمواقع" },
  { href: "/catalog", label: "المنتجات والأصول", icon: "box", count: "items", hint: "أغذية · سيارات · عقارات · مشتقات بترولية" },
  { href: "/tasks", label: "المهام والمتابعة", icon: "tasks", count: "tasks", hint: "متابعة فريق العمل والتنفيذ" },
  { href: "/reports", label: "التقارير والتحليلات", icon: "reports", hint: "أداء القطاعات والتحصيل والتصدير" },
  { href: "/system", label: "حالة النظام", icon: "spark", hint: "جاهزية الإنتاج، النسخ الاحتياطي، الاختبارات" },
  { href: "/settings", label: "الإعدادات", icon: "settings", hint: "بيانات المجموعة والفريق والمستخدمين" },
];

export type SettingsLite = {
  companyName: string;
  companyNameEn: string;
  tagline: string;
  phone: string;
  whatsapp: string;
  email: string;
  website: string;
  instagram: string;
  tiktok: string;
  markets: string;
  renewalAlertDays: number;
};

export default function AppShell({
  children,
  counts,
  alerts,
  settings,
  user,
}: {
  children: ReactNode;
  counts: NavCounts;
  alerts: AlertItem[];
  settings: SettingsLite;
  user?: { name: string; role: string } | null;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const sector = params.get("sector") ?? "all";
  const [open, setOpen] = useState(false);
  const [bell, setBell] = useState(false);

  useEffect(() => setOpen(false), [pathname]);

  const withSector = (href: string) => (sector === "all" ? href : `${href}?sector=${sector}`);

  const setSector = (next: string) => {
    const p = new URLSearchParams(params.toString());
    if (next === "all") p.delete("sector");
    else p.set("sector", next);
    router.replace(`${pathname}?${p.toString()}`, { scroll: false });
  };

  return (
    <ToastProvider>
      <div className="flex min-h-screen bg-sand-100">
        {/* ============ الشريط الجانبي ============ */}
        <aside
          className={`grain fixed inset-y-0 right-0 z-50 flex w-[262px] shrink-0 flex-col bg-ink-900 text-sand-100 transition-transform duration-300 lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 ${
            open ? "translate-x-0 shadow-[0_0_60px_rgba(10,16,13,0.6)]" : "translate-x-full lg:translate-x-0"
          }`}
        >
          <div className="flex items-center gap-3 border-b border-white/8 px-4 py-4">
            <Logo className="size-10 text-copper-300" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[0.95rem] font-semibold tracking-tight text-sand-50">سوا يونايتد</p>
              <p className="truncate font-mono text-[0.62rem] uppercase tracking-[0.22em] text-sand-400/70">{settings.companyNameEn}</p>
            </div>
            <button type="button" className="btn btn-quiet size-8 p-0 text-sand-300 lg:hidden" onClick={() => setOpen(false)} aria-label="إغلاق القائمة">
              <Icon name="x" className="size-4" />
            </button>
          </div>

          <nav className="flex-1 overflow-y-auto px-2.5 py-3">
            <p className="px-2 pb-2 text-[0.62rem] font-semibold uppercase tracking-[0.18em] text-sand-400/60">المنظومة</p>
            <ul className="flex flex-col gap-0.5">
              {NAV.map((item) => {
                const active = pathname === item.href || pathname.startsWith(item.href + "/");
                const count = item.count ? counts[item.count] ?? 0 : 0;
                return (
                  <li key={item.href}>
                    <Link
                      href={withSector(item.href)}
                      title={item.hint}
                      className={`group flex items-center gap-2.5 rounded-[10px] px-2.5 py-2 text-[0.83rem] transition ${
                        active ? "bg-white/10 font-semibold text-sand-50 shadow-[inset_2px_0_0_0_var(--color-copper-300)]" : "text-sand-200/75 hover:bg-white/6 hover:text-sand-50"
                      }`}
                    >
                      <Icon name={item.icon} className={`size-[17px] shrink-0 ${active ? "text-copper-300" : "text-sand-400/70 group-hover:text-copper-300"}`} />
                      <span className="min-w-0 flex-1 truncate">{item.label}</span>
                      {count > 0 && (
                        <span className={`tabular shrink-0 rounded-full px-1.5 py-0.5 text-[0.63rem] font-semibold ${active ? "bg-copper-300 text-ink-900" : "bg-white/10 text-sand-200"}`}>
                          {count}
                        </span>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>

            <p className="px-2 pb-2 pt-5 text-[0.62rem] font-semibold uppercase tracking-[0.18em] text-sand-400/60">القطاعات</p>
            <ul className="flex flex-col gap-0.5">
              {SECTORS.map((s) => {
                const active = sector === s.id;
                return (
                  <li key={s.id}>
                    <button
                      type="button"
                      onClick={() => setSector(active ? "all" : s.id)}
                      className={`flex w-full items-center gap-2.5 rounded-[10px] px-2.5 py-2 text-[0.8rem] transition ${
                        active ? "bg-white/10 font-semibold text-sand-50" : "text-sand-200/70 hover:bg-white/6 hover:text-sand-50"
                      }`}
                    >
                      <span className="grid size-6 shrink-0 place-items-center rounded-md" style={{ background: active ? s.color : "rgba(255,255,255,0.07)", color: active ? "#fff" : s.tint }}>
                        <Icon name={s.id === "food" ? "wheat" : s.id === "automotive" ? "car" : s.id === "real_estate" ? "building" : "fuel"} className="size-3.5" />
                      </span>
                      <span className="min-w-0 flex-1 truncate text-right">{s.ar}</span>
                      <span className="truncate font-mono text-[0.6rem] text-sand-400/60">{s.site}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </nav>

          <div className="border-t border-white/8 px-4 py-3.5">
            <div className="flex items-center gap-2">
              <a href={`https://wa.me/${settings.whatsapp}`} target="_blank" rel="noreferrer" className="btn btn-sm flex-1 bg-white/10 text-sand-100 hover:bg-white/16">
                <Icon name="whatsapp" className="size-4" />
                واتساب
              </a>
              <a href={`tel:${settings.phone.replace(/\s/g, "")}`} className="btn btn-sm flex-1 bg-white/10 text-sand-100 hover:bg-white/16">
                <Icon name="phone" className="size-4" />
                اتصال
              </a>
            </div>
            <a href="/api/logout" className="btn btn-sm mt-2 w-full bg-white/6 text-sand-200/80 hover:bg-white/12 hover:text-sand-50">
              <Icon name="logout" className="size-4" />
              تسجيل الخروج
            </a>
            <p className="mt-2.5 truncate text-center text-[0.66rem] text-sand-400/70">
              {settings.email} · {settings.markets}
            </p>
          </div>
        </aside>

        {open && <div className="fixed inset-0 z-40 bg-ink-950/50 lg:hidden" onClick={() => setOpen(false)} />}

        {/* ============ المحتوى ============ */}
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-30 border-b border-sand-200 bg-sand-50/92 backdrop-blur-md">
            <div className="flex items-center gap-2 px-3 py-2.5 sm:gap-3 sm:px-5 lg:px-7">
              <button type="button" className="btn btn-ghost size-9 p-0 lg:hidden" onClick={() => setOpen(true)} aria-label="فتح القائمة">
                <Icon name="menu" className="size-[18px]" />
              </button>

              <div className="hidden min-w-0 items-center gap-2 md:flex">
                <span className="grid size-9 shrink-0 place-items-center rounded-[11px] bg-ink-900 text-copper-300">
                  <Icon name={sector === "all" ? "layers" : sectorOf(sector).id === "food" ? "wheat" : sectorOf(sector).id === "automotive" ? "car" : sectorOf(sector).id === "real_estate" ? "building" : "fuel"} className="size-[18px]" />
                </span>
                <div className="min-w-0">
                  <p className="truncate text-[0.86rem] font-semibold leading-tight text-ink-900">
                    {sector === "all" ? "كل قطاعات المجموعة" : `${sectorOf(sector).ar} — ${sectorOf(sector).brand}`}
                  </p>
                  <p className="truncate text-[0.7rem] text-stone-muted">{fmtToday()}</p>
                </div>
              </div>

              <div className="mx-auto hidden w-full max-w-md xl:block">
                <GlobalSearch />
              </div>

              <div className="mr-auto flex items-center gap-1.5 xl:mr-0">
                <div className="hidden items-center gap-1 rounded-full border border-sand-300 bg-white p-1 lg:flex">
                  {[{ id: "all", ar: "الكل", color: "#0e1512" }, ...SECTORS].map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setSector(s.id)}
                      title={"id" in s && s.id !== "all" ? sectorOf(s.id).site : "عرض كل القطاعات"}
                      className={`rounded-full px-2.5 py-1 text-[0.72rem] font-medium transition ${
                        sector === s.id ? "text-white" : "text-stone-muted hover:bg-sand-100"
                      }`}
                      style={sector === s.id ? { background: s.color } : undefined}
                    >
                      {s.ar}
                    </button>
                  ))}
                </div>

                {user && (
                  <span className="hidden items-center gap-2 rounded-full border border-sand-300 bg-white py-1 pl-3 pr-1 sm:flex" title={`${user.name} — ${user.role}`}>
                    <span className="grid size-6 place-items-center rounded-full bg-ink-900 text-[0.6rem] font-semibold text-sand-50">
                      {user.name.replace(/^(م\.|أ\.)\s*/, "").slice(0, 2)}
                    </span>
                    <span className="max-w-[130px] truncate text-[0.72rem] font-medium text-ink-800">{user.name}</span>
                    <span className="text-[0.66rem] text-stone-muted">{user.role}</span>
                  </span>
                )}

                <div className="relative">
                  <button type="button" className="btn btn-ghost relative size-9 p-0" onClick={() => setBell((b) => !b)} aria-label="التنبيهات">
                    <Icon name="bell" className="size-[18px]" />
                    {alerts.length > 0 && (
                      <span className="tabular absolute -left-1 -top-1 grid min-w-[18px] place-items-center rounded-full bg-danger-500 px-1 text-[0.62rem] font-bold text-white">
                        {alerts.length}
                      </span>
                    )}
                  </button>
                  {bell && (
                    <>
                      <div className="fixed inset-0 z-10" onClick={() => setBell(false)} />
                      <div className="animate-rise absolute left-0 top-11 z-20 w-[min(92vw,380px)] overflow-hidden rounded-xl border border-sand-200 bg-white shadow-[0_24px_60px_rgba(14,21,18,0.18)]">
                        <div className="flex items-center justify-between border-b border-sand-200 px-3.5 py-2.5">
                          <p className="text-[0.82rem] font-semibold text-ink-900">تنبيهات المتابعة</p>
                          <span className="chip bg-sand-100 text-stone-muted">{alerts.length}</span>
                        </div>
                        <ul className="max-h-[340px] divide-y divide-sand-100 overflow-y-auto">
                          {alerts.length === 0 && <li className="px-3.5 py-6 text-center text-xs text-stone-muted">لا توجد تنبيهات — كل شيء تحت السيطرة.</li>}
                          {alerts.map((a) => (
                            <li key={a.key}>
                              <Link href={withSector(a.href)} onClick={() => setBell(false)} className="flex items-start gap-2.5 px-3.5 py-2.5 transition hover:bg-sand-50">
                                <span
                                  className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-lg"
                                  style={{
                                    background: a.tone === "danger" ? "#F8E7E7" : a.tone === "warn" ? "#FBF1DC" : "#E7EEF6",
                                    color: a.tone === "danger" ? "#9C2F2F" : a.tone === "warn" ? "#A9761B" : "#2F5D8C",
                                  }}
                                >
                                  <Icon name={a.tone === "info" ? "clock" : "alert"} className="size-3.5" />
                                </span>
                                <span className="min-w-0 flex-1">
                                  <span className="block truncate text-[0.8rem] font-medium text-ink-800">{a.title}</span>
                                  <span className="block truncate text-[0.7rem] text-stone-muted">{a.meta}</span>
                                </span>
                              </Link>
                            </li>
                          ))}
                        </ul>
                      </div>
                    </>
                  )}
                </div>

                <span className="hidden lg:block">
                  <PwaInstall />
                </span>
                <Link href={withSector("/settings")} className="btn btn-dark hidden size-9 p-0 sm:flex" title="الإعدادات">
                  <Icon name="settings" className="size-[18px]" />
                </Link>
              </div>
            </div>

            <div className="px-3 pb-2.5 xl:hidden">
              <GlobalSearch />
            </div>
          </header>

          <main className="min-w-0 flex-1 px-3 py-5 sm:px-5 lg:px-7">{children}</main>

          <footer className="border-t border-sand-200 px-5 py-4 text-[0.7rem] text-stone-muted">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p>
                {settings.companyName} — منظومة إدارة النشاط والتعاقدات · {settings.phone} · {settings.email}
              </p>
              <p className="flex items-center gap-3">
                <span className="font-mono">{settings.website}</span>
                <span className="font-mono">@{settings.instagram}</span>
                <span className="font-mono">tiktok/{settings.tiktok}</span>
              </p>
            </div>
          </footer>
        </div>
      </div>
    </ToastProvider>
  );
}

/* -------------------------------- البحث الشامل -------------------------------- */

type SearchRes = {
  clients: { id: number; name: string; sector: string; city: string | null }[];
  contracts: { id: number; code: string; title: string; sector: string; totalValue: string; currency: string }[];
  leads: { id: number; name: string; company: string | null; sector: string; status: string }[];
  items: { id: number; name: string; sector: string; category: string; price: string; currency: string }[];
};

function GlobalSearch() {
  const [q, setQ] = useState("");
  const [res, setRes] = useState<SearchRes | null>(null);
  const [focus, setFocus] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const router = useRouter();

  useEffect(() => {
    if (q.trim().length < 2) {
      setRes(null);
      return;
    }
    const t = setTimeout(async () => {
      try {
        const r = await fetch(`/api/search?q=${encodeURIComponent(q)}`);
        setRes((await r.json()) as SearchRes);
      } catch {
        setRes(null);
      }
    }, 220);
    return () => clearTimeout(t);
  }, [q]);

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setFocus(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  const total = useMemo(() => (res ? res.clients.length + res.contracts.length + res.leads.length + res.items.length : 0), [res]);

  const go = (href: string) => {
    router.push(href);
    setFocus(false);
    setQ("");
  };

  const groups = res
    ? [
        { title: "التعاقدات", rows: res.contracts.map((c) => ({ href: `/contracts/${c.id}`, name: c.title, meta: `${c.code} · ${sectorOf(c.sector).ar} · ${fmtMoney(c.totalValue, c.currency)}` })) },
        { title: "العملاء", rows: res.clients.map((c) => ({ href: `/clients/${c.id}`, name: c.name, meta: `${sectorOf(c.sector).ar}${c.city ? ` · ${c.city}` : ""}` })) },
        { title: "الطلبات", rows: res.leads.map((l) => ({ href: `/leads?focus=${l.id}`, name: l.company || l.name, meta: `${sectorOf(l.sector).ar} · ${l.status}` })) },
        { title: "المنتجات والأصول", rows: res.items.map((i) => ({ href: `/catalog?sector=${i.sector}`, name: i.name, meta: `${sectorOf(i.sector).ar} · ${fmtMoney(i.price, i.currency)}` })) },
      ].filter((g) => g.rows.length)
    : [];

  return (
    <div ref={box} className="relative w-full">
      <div className="relative">
        <Icon name="search" className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-sand-400" />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onFocus={() => setFocus(true)}
          placeholder="ابحث في العقود والعملاء والطلبات والمنتجات…"
          className="input pr-9 text-[0.82rem]"
        />
        {q && (
          <button type="button" onClick={() => setQ("")} className="absolute left-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-sand-400 hover:bg-sand-100">
            <Icon name="x" className="size-3.5" />
          </button>
        )}
      </div>
      {focus && q.trim().length >= 2 && (
        <div className="animate-rise absolute inset-x-0 top-11 z-40 max-h-[60vh] overflow-y-auto rounded-xl border border-sand-200 bg-white p-1.5 shadow-[0_24px_60px_rgba(14,21,18,0.18)]">
          {total === 0 ? (
            <p className="px-3 py-6 text-center text-xs text-stone-muted">لا نتائج مطابقة لـ «{q}»</p>
          ) : (
            groups.map((g) => (
              <div key={g.title} className="mb-1">
                <p className="px-2.5 py-1 text-[0.64rem] font-semibold uppercase tracking-[0.14em] text-sand-400">{g.title}</p>
                {g.rows.map((r, i) => (
                  <button key={i} type="button" onClick={() => go(r.href)} className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-right transition hover:bg-sand-50">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[0.82rem] font-medium text-ink-800">{r.name}</span>
                      <span className="block truncate text-[0.7rem] text-stone-muted">{r.meta}</span>
                    </span>
                    <Icon name="chevron" className="size-4 shrink-0 rotate-180 text-sand-400" />
                  </button>
                ))}
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
