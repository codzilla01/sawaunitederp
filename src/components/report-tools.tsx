"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { CompanySettings, TeamMember } from "@/db/schema";
import { addTeamMember, removeTeamMember, saveSettings } from "@/server/guarded-actions";
import { CURRENCIES, SECTORS } from "@/lib/domain";
import { Icon } from "./Icon";
import { Card, OptChip } from "./ui";
import { FormDialog, type Field } from "./FormDialog";
import { TeamToggle } from "./row-actions";
import { useToast } from "./Toast";
import { sectorOf } from "@/lib/domain";

/* ------------------------------- تصدير CSV ------------------------------- */

export function ExportButton({ filename, header, rows }: { filename: string; header: string[]; rows: (string | number)[][] }) {
  const { push } = useToast();
  const download = () => {
    const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
    const csv = "\uFEFF" + [header, ...rows].map((r) => r.map(esc).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
    push(`تم تصدير ${rows.length} صفًا إلى ${filename}`);
  };
  return (
    <button type="button" className="btn btn-dark btn-sm" onClick={download} disabled={rows.length === 0}>
      <Icon name="download" className="size-3.5" />
      تصدير CSV
    </button>
  );
}

/* ------------------------------- نموذج الإعدادات ------------------------------- */

export function SettingsForm({ settings }: { settings: CompanySettings }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  const { push } = useToast();
  const [form, setForm] = useState<Record<string, string>>({
    companyName: settings.companyName,
    companyNameEn: settings.companyNameEn,
    tagline: settings.tagline,
    phone: settings.phone,
    whatsapp: settings.whatsapp,
    email: settings.email,
    website: settings.website,
    instagram: settings.instagram,
    tiktok: settings.tiktok,
    domains: settings.domains,
    address: settings.address,
    markets: settings.markets,
    defaultCurrency: settings.defaultCurrency,
    vatRate: settings.vatRate,
    renewalAlertDays: String(settings.renewalAlertDays),
  });

  const set = (k: string, v: string) => setForm((f) => ({ ...f, [k]: v }));
  const input = (k: string, label: string, type = "text", span = false) => (
    <div className={span ? "col-span-2 sm:col-span-3" : "col-span-2 sm:col-span-1"}>
      <label className="label" htmlFor={`s-${k}`}>
        {label}
      </label>
      <input id={`s-${k}`} type={type} className="input" value={form[k] ?? ""} onChange={(e) => set(k, e.target.value)} />
    </div>
  );

  return (
    <Card
      eyebrow="الهوية والتواصل"
      title="بيانات المجموعة"
      subtitle="تُستخدم في الترويسة، التنبيهات، وأزرار التواصل السريع"
      action={
        <button
          type="button"
          disabled={pending}
          className="btn btn-primary btn-sm"
          onClick={() => {
            const fd = new FormData();
            for (const [k, v] of Object.entries(form)) fd.append(k, v);
            start(async () => {
              const r = await saveSettings(fd);
              push(r.ok ? (r.message ?? "تم الحفظ") : (r.error ?? "خطأ"), r.ok ? "ok" : "err");
              router.refresh();
            });
          }}
        >
          {pending ? <Icon name="refresh" className="size-3.5 animate-spin" /> : <Icon name="check" className="size-3.5" />}
          حفظ الإعدادات
        </button>
      }
    >
      <div className="grid grid-cols-2 gap-x-3.5 gap-y-3.5 sm:grid-cols-3">
        {input("companyName", "اسم المجموعة (عربي)")}
        {input("companyNameEn", "اسم المجموعة (إنجليزي)")}
        {input("tagline", "الشعار اللفظي")}
        {input("phone", "الهاتف", "tel")}
        {input("whatsapp", "رقم واتساب (دولي بدون +)")}
        {input("email", "البريد الإلكتروني", "email")}
        {input("website", "الموقع الرئيسي")}
        {input("instagram", "إنستجرام")}
        {input("tiktok", "تيك توك")}
        {input("domains", "نطاقات ومنصات المجموعة", "text", true)}
        <div className="col-span-2 sm:col-span-1">
          <label className="label" htmlFor="s-markets">
            الأسواق المخدومة
          </label>
          <input id="s-markets" className="input" value={form.markets ?? ""} onChange={(e) => set("markets", e.target.value)} />
        </div>
        {input("address", "العنوان", "text", true)}
        <div className="col-span-2 sm:col-span-1">
          <label className="label" htmlFor="s-defaultCurrency">
            العملة الافتراضية
          </label>
          <select id="s-defaultCurrency" className="input" value={form.defaultCurrency} onChange={(e) => set("defaultCurrency", e.target.value)}>
            {CURRENCIES.map((c) => (
              <option key={c.id} value={c.id}>
                {c.ar} ({c.id})
              </option>
            ))}
          </select>
        </div>
        <div className="col-span-2 sm:col-span-1">
          <label className="label" htmlFor="s-vatRate">
            نسبة ضريبة القيمة المضافة ٪
          </label>
          <input id="s-vatRate" type="number" step="0.01" className="input" value={form.vatRate} onChange={(e) => set("vatRate", e.target.value)} />
        </div>
        <div className="col-span-2 sm:col-span-1">
          <label className="label" htmlFor="s-renewalAlertDays">
            نافذة تنبيه تجديد العقود (يوم)
          </label>
          <input
            id="s-renewalAlertDays"
            type="number"
            min={1}
            className="input"
            value={form.renewalAlertDays}
            onChange={(e) => set("renewalAlertDays", e.target.value)}
          />
        </div>
      </div>
    </Card>
  );
}

/* --------------------------------- الفريق --------------------------------- */

export function TeamPanel({ team }: { team: TeamMember[] }) {
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const router = useRouter();
  const { push } = useToast();
  const fields: Field[] = [
    { name: "name", label: "الاسم", required: true, span: 2 },
    { name: "role", label: "المسمى الوظيفي", span: 2 },
    { name: "phone", label: "الهاتف", type: "tel" },
    { name: "email", label: "البريد الإلكتروني", type: "email" },
    { name: "sector", label: "القطاع المسؤول عنه", type: "select", options: [{ value: "", label: "عام / كل القطاعات" }, ...SECTORS.map((s) => ({ value: s.id, label: s.ar }))] },
  ];

  return (
    <>
      <Card
        eyebrow="الهيكل"
        title="فريق العمل والمسؤوليات"
        subtitle="يُسند إليهم العملاء والعقود والطلبات"
        action={
          <button type="button" className="btn btn-dark btn-sm" onClick={() => setOpen(true)}>
            <Icon name="plus" className="size-3.5" />
            عضو جديد
          </button>
        }
        pad={false}
      >
        <ul className="divide-y divide-sand-100">
          {team.map((m) => (
            <li key={m.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <span className="grid size-9 shrink-0 place-items-center rounded-[10px] bg-ink-900 text-[0.7rem] font-semibold text-sand-50">
                {m.name.replace(/^(م\.|أ\.)\s*/, "").slice(0, 2)}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[0.85rem] font-semibold text-ink-900">{m.name}</p>
                <p className="truncate text-[0.7rem] text-stone-muted">{m.role}</p>
              </div>
              <div className="hidden min-w-0 flex-col text-[0.72rem] text-stone-muted sm:flex">
                {m.phone && <span className="tabular truncate">{m.phone}</span>}
                {m.email && <span className="truncate">{m.email}</span>}
              </div>
              {m.sector ? <OptChip opt={{ ar: sectorOf(m.sector).ar, color: sectorOf(m.sector).color, tint: sectorOf(m.sector).tint }} /> : <span className="chip bg-sand-100 text-stone-muted">عام</span>}
              <TeamToggle member={m} />
              <button
                type="button"
                disabled={pending}
                className="btn btn-quiet btn-sm size-7 p-0"
                title="حذف العضو"
                onClick={() =>
                  start(async () => {
                    const r = await removeTeamMember(m.id);
                    push(r.ok ? (r.message ?? "تم") : (r.error ?? "خطأ"), r.ok ? "ok" : "err");
                    router.refresh();
                  })
                }
              >
                <Icon name="trash" className="size-3.5 text-danger-500" />
              </button>
            </li>
          ))}
        </ul>
      </Card>
      <FormDialog
        open={open}
        onClose={() => setOpen(false)}
        title="عضو جديد في الفريق"
        subtitle="يظهر فورًا في قوائم الإسناد بالعقود والعملاء والطلبات"
        icon="users"
        fields={fields}
        submitLabel="إضافة"
        action={addTeamMember}
        initial={{ sector: "", role: "" }}
      />
    </>
  );
}
