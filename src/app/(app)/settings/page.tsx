import Link from "next/link";
import { countAll, ensureSettings, getTeam } from "@/lib/data";
import { SECTORS } from "@/lib/domain";
import { fmtNumber } from "@/lib/format";
import { Card, PageHead, sectorIcon } from "@/components/ui";
import { Icon } from "@/components/Icon";
import { SettingsForm, TeamPanel } from "@/components/report-tools";
import { UsersPanel } from "@/components/UsersPanel";
import { BackupPanel, ErrorLogPanel, RatesPanel, SelfTestPanel } from "@/components/finance-panels";
import { getCurrentUser } from "@/lib/auth";
import { canAdmin, hasLevel } from "@/lib/domain";
import { storageLabel } from "@/lib/storage";
import { db } from "@/db";
import { backups, errorLogs, exchangeRates, resetTokens, users } from "@/db/schema";
import { desc } from "drizzle-orm";

export const dynamic = "force-dynamic";
export const metadata = { title: "الإعدادات" };

export default async function SettingsPage() {
  const [settings, team, counts, allUsers, currentUser, rates, backupsRows, errors, resets] = await Promise.all([
    ensureSettings(),
    getTeam(),
    countAll(),
    db.select().from(users).orderBy(users.name),
    getCurrentUser(),
    db.select().from(exchangeRates),
    db.select().from(backups).orderBy(desc(backups.createdAt)).limit(12),
    db.select().from(errorLogs).orderBy(desc(errorLogs.createdAt)).limit(25),
    db.select().from(resetTokens).orderBy(desc(resetTokens.createdAt)).limit(6),
  ]);
  const isAdmin = canAdmin(currentUser?.role);
  const canFinance = hasLevel(currentUser?.role, "accountant");
  const resetOwner = (id: number) => allUsers.find((u) => u.id === id);
  const pendingResets = resets.filter((r) => !r.usedAt && r.expiresAt.getTime() > Date.now());
  const wa = settings.whatsapp.replace(/[^\d]/g, "");
  const domainList = settings.domains.split(",").map((d) => d.trim()).filter(Boolean);

  return (
    <div className="mx-auto max-w-[1400px]">
      <PageHead
        eyebrow="الإعدادات العامة"
        title="إعدادات المجموعة"
        description="بيانات الهوية والتواصل، هيكل الفريق، تعريف القطاعات الأربعة، وإدارة بيانات المنظومة."
      />

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="flex flex-col gap-4 lg:col-span-2">
          <SettingsForm settings={settings} />
          {isAdmin ? (
            <UsersPanel rows={allUsers} currentUserId={currentUser?.id ?? 0} isAdmin={isAdmin} />
          ) : (
            <Card eyebrow="الهوية والصلاحيات" title="مستخدمو المنظومة">
              <p className="text-[0.8rem] leading-relaxed text-stone-muted">
                إدارة الحسابات والأدوار متاحة لمدير المنظومة فقط. حسابك الحالي: {currentUser?.name ?? "—"} — للدخول إلى إدارة المستخدمين اطلب رفع الصلاحية من المدير.
              </p>
            </Card>
          )}
          <TeamPanel team={team} />
          <RatesPanel rates={rates} canEdit={canFinance} />
          <BackupPanel rows={backupsRows} storageLabel={storageLabel()} canManage={isAdmin} />
        </div>

        <div className="flex flex-col gap-4">
          <Card eyebrow="منظومة الأعمال" title="القطاعات الأربعة" subtitle="معيار واحد للأداء والثقة والنمو">
            <ul className="flex flex-col gap-2.5">
              {SECTORS.map((s) => (
                <li key={s.id} className="rounded-xl border border-sand-200 p-3">
                  <div className="flex items-center gap-2.5">
                    <span className="grid size-9 shrink-0 place-items-center rounded-[10px]" style={{ background: s.tint, color: s.color }}>
                      <Icon name={sectorIcon(s.id)} className="size-[18px]" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[0.85rem] font-semibold text-ink-900">{s.ar}</p>
                      <p className="truncate font-mono text-[0.66rem] text-stone-muted">{s.site}</p>
                    </div>
                    <Link href={`/dashboard?sector=${s.id}`} className="btn btn-quiet btn-sm">
                      اللوحة
                      <Icon name="chevron" className="size-3.5 rotate-180" />
                    </Link>
                  </div>
                  <p className="mt-2 text-[0.72rem] leading-relaxed text-stone-muted">{s.brand} — {s.en}</p>
                </li>
              ))}
            </ul>
          </Card>

          <Card eyebrow="قنوات التواصل" title="كيف يصل العملاء إلى المجموعة">
            <ul className="flex flex-col gap-2 text-[0.8rem]">
              {[
                { icon: "whatsapp" as const, label: "واتساب الأعمال", value: `+${wa}`, href: `https://wa.me/${wa}` },
                { icon: "phone" as const, label: "الهاتف", value: settings.phone, href: `tel:${settings.phone.replace(/\s/g, "")}` },
                { icon: "mail" as const, label: "البريد", value: settings.email, href: `mailto:${settings.email}` },
                { icon: "instagram" as const, label: "إنستجرام", value: settings.instagram, href: `https://instagram.com/${settings.instagram}` },
                { icon: "tiktok" as const, label: "تيك توك", value: settings.tiktok, href: `https://tiktok.com/@${settings.tiktok}` },
              ].map((c) => (
                <li key={c.label}>
                  <a href={c.href} target="_blank" rel="noreferrer" className="flex items-center gap-2.5 rounded-lg border border-sand-200 px-3 py-2 transition hover:border-brand-300 hover:bg-brand-50/40">
                    <Icon name={c.icon} className="size-4 shrink-0 text-brand-500" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[0.72rem] text-stone-muted">{c.label}</span>
                      <span className="block truncate font-medium text-ink-800">{c.value}</span>
                    </span>
                    <Icon name="chevron" className="size-3.5 shrink-0 rotate-180 text-sand-400" />
                  </a>
                </li>
              ))}
            </ul>
            <div className="mt-3 border-t border-sand-200 pt-3">
              <p className="mb-1.5 text-[0.72rem] text-stone-muted">النطاقات والمنصات</p>
              <div className="flex flex-wrap gap-1.5">
                {domainList.map((d) => (
                  <a key={d} href={`https://${d}`} target="_blank" rel="noreferrer" className="chip bg-sand-100 font-mono text-ink-800 hover:bg-brand-50 hover:text-brand-500">
                    <Icon name="globe" className="size-3" />
                    {d}
                  </a>
                ))}
              </div>
            </div>
          </Card>

          <Card eyebrow="بيانات المنظومة" title="حجم قاعدة البيانات" subtitle="إدارة البيانات التجريبية وإعادة التهيئة">
            <ul className="grid grid-cols-2 gap-2">
              {[
                { l: "العملاء", v: counts.clients, i: "clients" as const },
                { l: "العقود", v: counts.contracts, i: "contract" as const },
                { l: "الدفعات", v: counts.payments, i: "payments" as const },
                { l: "الطلبات", v: counts.leads, i: "leads" as const },
                { l: "الكتالوج", v: counts.items, i: "box" as const },
                { l: "المهام", v: counts.tasks, i: "tasks" as const },
              ].map((x) => (
                <li key={x.l} className="rounded-xl border border-sand-200 px-3 py-2.5">
                  <p className="flex items-center gap-1.5 text-[0.7rem] text-stone-muted">
                    <Icon name={x.i} className="size-3.5" />
                    {x.l}
                  </p>
                  <p className="tabular mt-0.5 text-lg font-semibold leading-none text-ink-900">{fmtNumber(x.v)}</p>
                </li>
              ))}
            </ul>
            <p className="mt-3 border-t border-sand-200 pt-3 text-[0.72rem] leading-relaxed text-stone-muted">
              إدارة البيانات (تفريغ، بيانات تجريبية، استعادة نسخة) من صفحة «النظام» لمدير المنظومة.
            </p>
          </Card>

          {isAdmin && pendingResets.length > 0 && (
            <Card eyebrow="استعادة الدخول" title="طلبات استعادة قيد الصلاحية" pad={false}>
              <ul className="divide-y divide-sand-100">
                {pendingResets.map((r) => (
                  <li key={r.id} className="px-4 py-2.5">
                    <p className="truncate text-[0.8rem] font-medium text-ink-800">{resetOwner(r.userId)?.name ?? "مستخدم"} — {resetOwner(r.userId)?.email}</p>
                    <p className="tabular mt-0.5 text-[0.64rem] text-stone-muted">
                      طلب {r.createdAt.toISOString().slice(11, 16)} · إن لم يصله البريد فعيّن له كلمة مرور جديدة من «مستخدمو المنظومة»
                    </p>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          <SelfTestPanel />
          <ErrorLogPanel rows={errors} canClear={isAdmin} />

          <Card className="bg-ink-900 text-sand-100" eyebrow="عن المنظومة" title={`${settings.companyName}`}>
            <p className="text-[0.82rem] leading-relaxed text-sand-200/85">{settings.tagline}</p>
            <ul className="mt-3 space-y-1.5 text-[0.74rem] text-sand-200/75">
              <li className="flex items-center gap-2">
                <Icon name="pin" className="size-3.5" />
                {settings.address}
              </li>
              <li className="flex items-center gap-2">
                <Icon name="globe" className="size-3.5" />
                {settings.markets}
              </li>
              <li className="flex items-center gap-2">
                <Icon name="layers" className="size-3.5" />
                نافذة تنبيه التجديد: {settings.renewalAlertDays} يومًا · ضريبة القيمة المضافة {settings.vatRate}٪
              </li>
            </ul>
          </Card>
        </div>
      </div>
    </div>
  );
}
