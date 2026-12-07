import type { ReactNode } from "react";
import AppShell, { type AlertItem, type NavCounts } from "@/components/AppShell";
import { ensureSettings, getAlerts } from "@/lib/data";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/db";
import { catalogItems, clients, contractPayments, contracts, invoices, leads, notifications, tasks } from "@/db/schema";
import { inArray, sql } from "drizzle-orm";
import { fmtMoney, fmtShortDate, n } from "@/lib/format";
import { roleOf, sectorOf } from "@/lib/domain";

export const dynamic = "force-dynamic";

// النسخ الاحتياطي التلقائي يتولاه المُجدوِل في lib/scheduler.ts عند الإقلاع (لا عند كل طلب صفحة).
// ولا تُحمَّل بيانات تجريبية تلقائيًا أبدًا: المنظومة تبدأ فارغة وتُعدّ عبر /setup.

export default async function AppLayout({ children, params }: { children: ReactNode; params: Promise<Record<string, never>> }) {
  await params;
  const settings = await ensureSettings();

  const counts = await (async (): Promise<NavCounts> => {
    const [c, ct, p, l, it, t, inv, notif] = await Promise.all([
      db.select({ v: sql<number>`count(*)::int` }).from(clients),
      db.select({ v: sql<number>`count(*)::int` }).from(contracts).where(inArray(contracts.status, ["active", "on_hold", "pending_approval"])),
      db.select({ v: sql<number>`count(*)::int` }).from(contractPayments).where(inArray(contractPayments.status, ["pending", "overdue", "partial"])),
      db.select({ v: sql<number>`count(*)::int` }).from(leads).where(sql`${leads.status} not in ('won','lost')`),
      db.select({ v: sql<number>`count(*)::int` }).from(catalogItems),
      db.select({ v: sql<number>`count(*)::int` }).from(tasks).where(inArray(tasks.status, ["todo", "in_progress"])),
      db.select({ v: sql<number>`count(*)::int` }).from(invoices),
      db.select({ v: sql<number>`count(*)::int` }).from(notifications).where(sql`${notifications.status} <> 'sent'`),
    ]);
    return {
      clients: c[0]!.v,
      contracts: ct[0]!.v,
      payments: p[0]!.v,
      leads: l[0]!.v,
      items: it[0]!.v,
      tasks: t[0]!.v,
      invoices: inv[0]!.v,
      notifications: notif[0]!.v,
    };
  })();
  const currentUser = await getCurrentUser();

  const alertsData = await getAlerts("all");
  const alerts: AlertItem[] = [
    ...alertsData.expired.slice(0, 4).map((c) => ({
      key: `exp-${c.id}`,
      tone: "danger" as const,
      title: `عقد انتهى ولم يُجدَّد: ${c.code}`,
      meta: `${c.title} — انتهى ${fmtShortDate(c.endDate)}`,
      href: `/contracts/${c.id}`,
    })),
    ...alertsData.expiring.slice(0, 5).map((c) => ({
      key: `soon-${c.id}`,
      tone: "warn" as const,
      title: `تجديد قريب (${alertsData.alertDays} يومًا): ${c.code}`,
      meta: `${c.title} — ينتهي ${fmtShortDate(c.endDate)}`,
      href: `/contracts/${c.id}`,
    })),
    ...alertsData.overdue.slice(0, 5).map((p) => ({
      key: `od-${p.id}`,
      tone: "danger" as const,
      title: `دفعة متأخرة: ${fmtMoney(Math.max(0, n(p.amount) - n(p.paidAmount)), p.currency)}`,
      meta: `${p.clientName} · ${p.contractCode} · استحق ${fmtShortDate(p.dueDate)}`,
      href: `/contracts/${p.contractId}`,
    })),
    ...alertsData.staleLeads.slice(0, 4).map((l) => ({
      key: `lead-${l.id}`,
      tone: "info" as const,
      title: `طلب جديد لم يُتابَع: ${l.company || l.name}`,
      meta: `${sectorOf(l.sector).ar} · وارد منذ ${fmtShortDate(l.createdAt)}`,
      href: `/leads`,
    })),
  ];

  return (
    <AppShell
      counts={counts}
      alerts={alerts}
      user={currentUser ? { name: currentUser.name, role: roleOf(currentUser.role).ar } : null}
      settings={{
        companyName: settings.companyName,
        companyNameEn: settings.companyNameEn,
        tagline: settings.tagline,
        phone: settings.phone,
        whatsapp: settings.whatsapp,
        email: settings.email,
        website: settings.website,
        instagram: settings.instagram,
        tiktok: settings.tiktok,
        markets: settings.markets,
        renewalAlertDays: settings.renewalAlertDays,
      }}
    >
      {children}
    </AppShell>
  );
}
