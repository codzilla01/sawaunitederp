import { and, desc, eq, ilike, inArray, ne, or, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  activityLogs,
  catalogItems,
  clients,
  companySettings,
  contractPayments,
  contracts,
  leads,
  tasks,
  teamMembers,
  type ActivityLog,
  type CatalogItem,
  type Client,
  type CompanySettings,
  type Contract,
  type ContractPayment,
  type Lead,
  type Task,
  type TeamMember,
} from "@/db/schema";
import { SECTORS } from "./domain";
import { isoDate, n, toDate } from "./format";
import { nextSequentialCode, yearPrefix } from "./numbering";

export const TODAY = () => isoDate(new Date());

export type ContractRow = Contract & { clientName: string; clientSector: string; ownerName: string | null };
export type PaymentRow = ContractPayment & {
  contractCode: string;
  contractTitle: string;
  clientName: string;
  sector: string;
};
export type LeadRow = Lead & { ownerName: string | null };

/* ---------------------------------- settings --------------------------------- */

/**
 * سجل إعدادات واحد فقط للمجموعة (singleton).
 * محصّن ضد الاستدعاءات المتوازية: إدراج بمعرّف صريح + onConflictDoNothing + إعادة قراءة،
 * مع تنظيف أي تكرارات سابقة تلقائيًا.
 */
export async function ensureSettings(): Promise<CompanySettings> {
  const rows = await db.select().from(companySettings).orderBy(companySettings.id);
  if (rows.length > 1 && rows[0]) {
    await db.delete(companySettings).where(ne(companySettings.id, rows[0].id));
  }
  if (rows[0]) return rows[0];

  const inserted = await db
    .insert(companySettings)
    .values({ id: 1 })
    .onConflictDoNothing({ target: companySettings.id })
    .returning();
  if (inserted[0]) return inserted[0];

  const [existing] = await db.select().from(companySettings).orderBy(companySettings.id).limit(1);
  if (!existing) throw new Error("تعذّر تهيئة سجل إعدادات المجموعة");
  return existing;
}

export async function getTeam(): Promise<TeamMember[]> {
  return db.select().from(teamMembers).orderBy(desc(teamMembers.active), teamMembers.name);
}

/* ---------------------------------- clients ---------------------------------- */

export type ClientFilters = { q?: string; sector?: string; status?: string; kind?: string; country?: string } & PageArgs;

function clientConditions(f: ClientFilters) {
  const conds = [];
  if (f.sector && f.sector !== "all") conds.push(eq(clients.sector, f.sector));
  if (f.status && f.status !== "all") conds.push(eq(clients.status, f.status));
  if (f.kind && f.kind !== "all") conds.push(eq(clients.kind, f.kind));
  if (f.country && f.country !== "all") conds.push(eq(clients.country, f.country));
  if (f.q) {
    const q = `%${f.q}%`;
    conds.push(or(ilike(clients.name, q), ilike(clients.email, q), ilike(clients.phone, q), ilike(clients.city, q), ilike(clients.legalName, q))!);
  }
  return conds.length ? and(...conds) : undefined;
}

export async function countClients(f: ClientFilters = {}): Promise<number> {
  const rows = await db.select({ v: sql<number>`count(*)::int` }).from(clients).where(clientConditions(f));
  return rows[0]?.v ?? 0;
}

export async function listClients(f: ClientFilters = {}): Promise<Client[]> {
  const { perPage, offset } = pageArgs(f);
  const unlimited = f.perPage === undefined && f.page === undefined;
  return db
    .select()
    .from(clients)
    .where(clientConditions(f))
    .orderBy(desc(clients.createdAt))
    .limit(unlimited ? 1000 : perPage)
    .offset(unlimited ? 0 : offset);
}

export async function getClientCountries(): Promise<string[]> {
  const rows = await db.selectDistinct({ country: clients.country }).from(clients);
  return rows.map((r) => r.country).filter(Boolean).sort();
}

export async function getClientBundle(id: number) {
  const [client] = await db.select().from(clients).where(eq(clients.id, id));
  if (!client) return null;
  const [owner] = await db.select().from(teamMembers).where(eq(teamMembers.id, client.ownerId ?? 0));
  const cts = await db.select().from(contracts).where(eq(contracts.clientId, id)).orderBy(desc(contracts.startDate));
  const pays = cts.length
    ? await db
        .select()
        .from(contractPayments)
        .where(inArray(contractPayments.contractId, cts.map((c) => c.id)))
        .orderBy(contractPayments.dueDate)
    : [];
  const lds = await db.select().from(leads).where(eq(leads.convertedClientId, id)).orderBy(desc(leads.createdAt));
  const tks = await db.select().from(tasks).where(eq(tasks.entityId, id)).orderBy(desc(tasks.dueDate));
  const logs = await db
    .select()
    .from(activityLogs)
    .where(and(eq(activityLogs.entityType, "client"), eq(activityLogs.entityId, id)))
    .orderBy(desc(activityLogs.createdAt))
    .limit(40);
  return { client, owner: owner ?? null, contracts: cts, payments: pays, leads: lds, tasks: tks, logs };
}

/* --------------------------------- contracts --------------------------------- */

export type PageArgs = { page?: number; perPage?: number };

export function pageArgs(f: PageArgs) {
  const perPage = Math.min(200, Math.max(5, f.perPage ?? 25));
  const page = Math.max(1, f.page ?? 1);
  return { perPage, page, offset: (page - 1) * perPage };
}

export type ContractFilters = { q?: string; sector?: string; status?: string; kind?: string; clientId?: number; scope?: string } & PageArgs;

function contractConditions(f: ContractFilters) {
  const conds = [];
  if (f.sector && f.sector !== "all") conds.push(eq(contracts.sector, f.sector));
  if (f.status && f.status !== "all") conds.push(eq(contracts.status, f.status));
  if (f.kind && f.kind !== "all") conds.push(eq(contracts.kind, f.kind));
  if (f.clientId) conds.push(eq(contracts.clientId, f.clientId));
  if (f.scope === "active") conds.push(inArray(contracts.status, ["active", "on_hold"]));
  if (f.q) {
    const q = `%${f.q}%`;
    conds.push(or(ilike(contracts.code, q), ilike(contracts.title, q), ilike(clients.name, q))!);
  }
  return conds.length ? and(...conds) : undefined;
}

export async function countContracts(f: ContractFilters = {}): Promise<number> {
  const rows = await db
    .select({ v: sql<number>`count(*)::int` })
    .from(contracts)
    .leftJoin(clients, eq(contracts.clientId, clients.id))
    .where(contractConditions(f));
  return rows[0]?.v ?? 0;
}

export async function listContracts(f: ContractFilters = {}): Promise<ContractRow[]> {
  const { perPage, offset } = pageArgs(f);
  const rows = await db
    .select({
      c: contracts,
      clientName: clients.name,
      clientSector: clients.sector,
      ownerName: teamMembers.name,
    })
    .from(contracts)
    .leftJoin(clients, eq(contracts.clientId, clients.id))
    .leftJoin(teamMembers, eq(contracts.ownerId, teamMembers.id))
    .where(contractConditions(f))
    .orderBy(desc(contracts.startDate), desc(contracts.id))
    .limit(f.perPage === undefined && f.page === undefined ? 1000 : perPage)
    .offset(f.perPage === undefined && f.page === undefined ? 0 : offset);
  return rows.map((r) => ({
    ...r.c,
    clientName: r.clientName ?? "—",
    clientSector: r.clientSector ?? r.c.sector,
    ownerName: r.ownerName ?? null,
  }));
}

export async function getContractBundle(id: number) {
  const [row] = await db
    .select({ c: contracts, client: clients, owner: teamMembers })
    .from(contracts)
    .leftJoin(clients, eq(contracts.clientId, clients.id))
    .leftJoin(teamMembers, eq(contracts.ownerId, teamMembers.id))
    .where(eq(contracts.id, id));
  if (!row?.c) return null;
  const pays = await db
    .select()
    .from(contractPayments)
    .where(eq(contractPayments.contractId, id))
    .orderBy(contractPayments.dueDate, contractPayments.id);
  const tks = await db.select().from(tasks).where(eq(tasks.entityId, id)).orderBy(tasks.dueDate);
  const logs = await db
    .select()
    .from(activityLogs)
    .where(and(eq(activityLogs.entityType, "contract"), eq(activityLogs.entityId, id)))
    .orderBy(desc(activityLogs.createdAt))
    .limit(50);
  return { contract: row.c, client: row.client ?? null, owner: row.owner ?? null, payments: pays, tasks: tks, logs };
}

export async function nextContractCode(): Promise<string> {
  // أكبر رقم تسلسلي موجود + 1 — «العدد + 1» كان يعيد رقمًا مستخدمًا بعد أي حذف فيفشل إنشاء العقد
  const prefix = yearPrefix("SU");
  const rows = await db.select({ code: contracts.code }).from(contracts).where(sql`${contracts.code} like ${`${prefix}%`}`);
  return nextSequentialCode(prefix, rows.map((r) => r.code));
}

export type PaymentFilters = { sector?: string; status?: string; scope?: string; clientId?: number } & PageArgs;

function paymentConditions(f: PaymentFilters) {
  const conds = [];
  if (f.sector && f.sector !== "all") conds.push(eq(contracts.sector, f.sector));
  if (f.status && f.status !== "all") conds.push(eq(contractPayments.status, f.status));
  if (f.clientId) conds.push(eq(contracts.clientId, f.clientId));
  if (f.scope === "open" || f.scope === "overdue") conds.push(inArray(contractPayments.status, ["pending", "overdue", "partial"]));
  if (f.scope === "overdue") conds.push(sql`${contractPayments.dueDate} < ${TODAY()}`);
  return conds.length ? and(...conds) : undefined;
}

export async function countPayments(f: PaymentFilters = {}): Promise<number> {
  const rows = await db
    .select({ v: sql<number>`count(*)::int` })
    .from(contractPayments)
    .innerJoin(contracts, eq(contractPayments.contractId, contracts.id))
    .leftJoin(clients, eq(contracts.clientId, clients.id))
    .where(paymentConditions(f));
  return rows[0]?.v ?? 0;
}

export async function listPayments(f: PaymentFilters = {}): Promise<PaymentRow[]> {
  const { perPage, offset } = pageArgs(f);
  const unlimited = f.perPage === undefined && f.page === undefined;
  const rows = await db
    .select({
      p: contractPayments,
      contractCode: contracts.code,
      contractTitle: contracts.title,
      clientName: clients.name,
      sector: contracts.sector,
    })
    .from(contractPayments)
    .innerJoin(contracts, eq(contractPayments.contractId, contracts.id))
    .leftJoin(clients, eq(contracts.clientId, clients.id))
    .where(paymentConditions(f))
    .orderBy(contractPayments.dueDate, contractPayments.id)
    .limit(unlimited ? 2000 : perPage)
    .offset(unlimited ? 0 : offset);
  return rows.map((r) => ({
    ...r.p,
    contractCode: r.contractCode,
    contractTitle: r.contractTitle,
    clientName: r.clientName ?? "—",
    sector: r.sector,
  }));
}

import { isOverdue, paymentState } from "./payments";

export { isOverdue, paymentState };

/* ----------------------------------- leads ----------------------------------- */

export type LeadFilters = { q?: string; sector?: string; status?: string; source?: string };

function leadConditions(f: LeadFilters) {
  const conds = [];
  if (f.sector && f.sector !== "all") conds.push(eq(leads.sector, f.sector));
  if (f.status && f.status !== "all") conds.push(eq(leads.status, f.status));
  if (f.source && f.source !== "all") conds.push(eq(leads.source, f.source));
  if (f.q) {
    const q = `%${f.q}%`;
    conds.push(or(ilike(leads.name, q), ilike(leads.company, q), ilike(leads.phone, q), ilike(leads.message, q))!);
  }
  return conds.length ? and(...conds) : undefined;
}

/** إحصاءات الطلبات من قاعدة البيانات — تبقى دقيقة حتى مع تحديد اللوحة */
export async function leadStats(f: LeadFilters = {}) {
  const rows = await db
    .select({
      total: sql<number>`count(*)::int`,
      open: sql<number>`count(*) filter (where ${leads.status} not in ('won','lost'))::int`,
      won: sql<number>`count(*) filter (where ${leads.status} = 'won')::int`,
      lost: sql<number>`count(*) filter (where ${leads.status} = 'lost')::int`,
      stale: sql<number>`count(*) filter (where ${leads.status} not in ('won','lost') and ${leads.createdAt} < now() - interval '3 days')::int`,
      openValue: sql<number>`coalesce(sum(case when ${leads.status} not in ('won','lost') then ${leads.estimatedValue}::numeric else 0 end),0)::float`,
      wonValue: sql<number>`coalesce(sum(case when ${leads.status} = 'won' then ${leads.estimatedValue}::numeric else 0 end),0)::float`,
    })
    .from(leads)
    .where(leadConditions(f));
  const s = rows[0]!;
  return { ...s, conversion: s.won + s.lost > 0 ? Math.round((s.won / (s.won + s.lost)) * 100) : 0 };
}

export async function listLeads(f: LeadFilters & { limit?: number } = {}): Promise<LeadRow[]> {
  const rows = await db
    .select({ l: leads, ownerName: teamMembers.name })
    .from(leads)
    .leftJoin(teamMembers, eq(leads.ownerId, teamMembers.id))
    .where(leadConditions(f))
    .orderBy(desc(leads.createdAt))
    .limit(f.limit ?? 300);
  return rows.map((r) => ({ ...r.l, ownerName: r.ownerName ?? null }));
}

/* ---------------------------------- catalog ---------------------------------- */

export type CatalogFilters = { q?: string; sector?: string; category?: string; status?: string } & PageArgs;

function catalogConditions(f: CatalogFilters) {
  const conds = [];
  if (f.sector && f.sector !== "all") conds.push(eq(catalogItems.sector, f.sector));
  if (f.category && f.category !== "all") conds.push(eq(catalogItems.category, f.category));
  if (f.status && f.status !== "all") conds.push(eq(catalogItems.status, f.status));
  if (f.q) {
    const q = `%${f.q}%`;
    conds.push(or(ilike(catalogItems.name, q), ilike(catalogItems.brand, q), ilike(catalogItems.code, q), ilike(catalogItems.location, q))!);
  }
  return conds.length ? and(...conds) : undefined;
}

export async function countCatalog(f: CatalogFilters = {}): Promise<number> {
  const rows = await db.select({ v: sql<number>`count(*)::int` }).from(catalogItems).where(catalogConditions(f));
  return rows[0]?.v ?? 0;
}

export async function sumCatalog(f: CatalogFilters = {}) {
  const rows = await db
    .select({
      count: sql<number>`count(*)::int`,
      stockValue: sql<number>`coalesce(sum(${catalogItems.price}::numeric * greatest(${catalogItems.quantity},1)),0)::float`,
      rented: sql<number>`count(*) filter (where ${catalogItems.status} in ('rented','reserved'))::int`,
      attention: sql<number>`count(*) filter (where ${catalogItems.status} in ('low','maintenance','inactive'))::int`,
    })
    .from(catalogItems)
    .where(catalogConditions(f));
  return rows[0] ?? { count: 0, stockValue: 0, rented: 0, attention: 0 };
}

export async function listCatalog(f: CatalogFilters = {}): Promise<CatalogItem[]> {
  const { perPage, offset } = pageArgs(f);
  const unlimited = f.perPage === undefined && f.page === undefined;
  return db
    .select()
    .from(catalogItems)
    .where(catalogConditions(f))
    .orderBy(catalogItems.sector, catalogItems.name, catalogItems.id)
    .limit(unlimited ? 1000 : perPage)
    .offset(unlimited ? 0 : offset);
}

/* ----------------------------------- tasks ----------------------------------- */

export type TaskFilters = { status?: string; sector?: string; q?: string; entityType?: string; entityId?: number };

function taskConditions(f: TaskFilters) {
  const conds = [];
  if (f.status && f.status !== "all") conds.push(eq(tasks.status, f.status));
  if (f.sector && f.sector !== "all") conds.push(eq(tasks.sector, f.sector));
  if (f.entityType && f.entityType !== "all") conds.push(eq(tasks.entityType, f.entityType));
  if (f.entityId) conds.push(eq(tasks.entityId, f.entityId));
  if (f.q) {
    const q = `%${f.q}%`;
    conds.push(or(ilike(tasks.title, q), ilike(tasks.assignee, q))!);
  }
  return conds.length ? and(...conds) : undefined;
}

/** إحصاءات المهام من قاعدة البيانات — دقيقة حتى مع تحديد اللوحة */
export async function taskStats(f: TaskFilters = {}) {
  const rows = await db
    .select({
      total: sql<number>`count(*)::int`,
      todo: sql<number>`count(*) filter (where ${tasks.status} = 'todo')::int`,
      inProgress: sql<number>`count(*) filter (where ${tasks.status} = 'in_progress')::int`,
      done: sql<number>`count(*) filter (where ${tasks.status} = 'done')::int`,
      cancelled: sql<number>`count(*) filter (where ${tasks.status} = 'cancelled')::int`,
      overdue: sql<number>`count(*) filter (where ${tasks.status} in ('todo','in_progress') and ${tasks.dueDate} is not null and ${tasks.dueDate} < ${TODAY()})::int`,
      highPriority: sql<number>`count(*) filter (where ${tasks.status} in ('todo','in_progress') and ${tasks.priority} in ('high','urgent'))::int`,
    })
    .from(tasks)
    .where(taskConditions(f));
  const s = rows[0]!;
  return { ...s, open: s.todo + s.inProgress, ratio: s.total ? Math.round((s.done / s.total) * 100) : 0 };
}

export async function listTasks(f: TaskFilters & { limit?: number } = {}): Promise<Task[]> {
  return db
    .select()
    .from(tasks)
    .where(taskConditions(f))
    .orderBy(sql`case when ${tasks.status} = 'done' then 1 else 0 end`, tasks.dueDate, tasks.id)
    .limit(f.limit ?? 400);
}

export async function getLogs(entityType: string, entityId: number): Promise<ActivityLog[]> {
  return db
    .select()
    .from(activityLogs)
    .where(and(eq(activityLogs.entityType, entityType), eq(activityLogs.entityId, entityId)))
    .orderBy(desc(activityLogs.createdAt))
    .limit(50);
}

export async function recentLogs(limit = 14): Promise<ActivityLog[]> {
  return db.select().from(activityLogs).orderBy(desc(activityLogs.createdAt)).limit(limit);
}

/* --------------------------------- dashboard --------------------------------- */

export type SectorStat = { sector: string; contracts: number; clients: number; value: number; collected: number; outstanding: number; leads: number; items: number };

export async function getDashboard(sectorFilter = "all") {
  const sector = sectorFilter && sectorFilter !== "all" ? sectorFilter : null;
  const allContracts = await listContracts(sector ? { sector } : {});
  const allClients = await listClients(sector ? { sector } : {});
  const allLeads = await listLeads(sector ? { sector } : {});
  const allTasks = await listTasks(sector ? { sector } : {});
  const allItems = await listCatalog(sector ? { sector } : {});
  const payments = await listPayments(sector ? { sector } : {});
  const activeStatuses = ["active", "on_hold"];

  const activeContracts = allContracts.filter((c) => activeStatuses.includes(c.status));
  const totalValue = allContracts.reduce((s, c) => s + n(c.totalValue), 0);
  const activeValue = activeContracts.reduce((s, c) => s + n(c.totalValue), 0);
  const collected = payments.reduce((s, p) => s + n(p.paidAmount), 0);
  const scheduled = payments.filter((p) => p.status !== "cancelled").reduce((s, p) => s + n(p.amount), 0);
  const outstanding = payments.reduce((s, p) => s + (p.status === "cancelled" ? 0 : Math.max(0, n(p.amount) - n(p.paidAmount))), 0);
  const overdueRows = payments.filter((p) => isOverdue(p));
  const overdueValue = overdueRows.reduce((s, p) => s + Math.max(0, n(p.amount) - n(p.paidAmount)), 0);

  const now = new Date();
  const monthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const monthCollected = payments
    .filter((p) => p.paidDate && p.paidDate.startsWith(monthKey))
    .reduce((s, p) => s + n(p.paidAmount), 0);

  // تحصيل آخر 6 شهور مقابل المستحق
  const months: { key: string; label: string; collected: number; due: number }[] = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    months.push({
      key,
      label: new Intl.DateTimeFormat("ar-EG-u-nu-latn", { month: "short" }).format(d),
      collected: payments.filter((p) => p.paidDate?.startsWith(key)).reduce((s, p) => s + n(p.paidAmount), 0),
      due: payments.filter((p) => p.dueDate.startsWith(key) && p.status !== "cancelled").reduce((s, p) => s + n(p.amount), 0),
    });
  }

  const in30 = isoDate(new Date(now.getTime() + 30 * 86_400_000));
  const expiring = activeContracts
    .filter((c) => c.endDate >= TODAY() && c.endDate <= in30)
    .sort((a, b) => a.endDate.localeCompare(b.endDate));
  const expiredActive = allContracts.filter((c) => c.status === "active" && c.endDate < TODAY());

  const byStatus = ["draft", "pending_approval", "active", "on_hold", "expired", "terminated"].map((s) => {
    const rows = allContracts.filter((c) => c.status === s);
    return { status: s, count: rows.length, value: rows.reduce((a, c) => a + n(c.totalValue), 0) };
  });

  const bySector: SectorStat[] = SECTORS.map((s) => {
    const cs = allContracts.filter((c) => c.sector === s.id);
    const ids = new Set(cs.map((c) => c.id));
    const ps = payments.filter((p) => ids.has(p.contractId));
    return {
      sector: s.id,
      contracts: cs.filter((c) => activeStatuses.includes(c.status)).length,
      clients: allClients.filter((c) => c.sector === s.id).length,
      value: cs.reduce((a, c) => a + n(c.totalValue), 0),
      collected: ps.reduce((a, p) => a + n(p.paidAmount), 0),
      outstanding: ps.reduce((a, p) => a + (p.status === "cancelled" ? 0 : Math.max(0, n(p.amount) - n(p.paidAmount))), 0),
      leads: allLeads.filter((l) => l.sector === s.id && !["won", "lost"].includes(l.status)).length,
      items: allItems.filter((i) => i.sector === s.id).length,
    };
  });

  const clientAgg = new Map<number, { value: number; count: number }>();
  for (const c of allContracts) {
    const cur = clientAgg.get(c.clientId) ?? { value: 0, count: 0 };
    clientAgg.set(c.clientId, { value: cur.value + n(c.totalValue), count: cur.count + 1 });
  }
  const topClients = allClients
    .map((cl) => ({ client: cl, ...(clientAgg.get(cl.id) ?? { value: 0, count: 0 }) }))
    .sort((a, b) => b.value - a.value)
    .slice(0, 6);

  const openTasks = allTasks.filter((t) => t.status !== "done" && t.status !== "cancelled");
  const dueSoonTasks = openTasks
    .filter((t) => t.dueDate && t.dueDate <= isoDate(new Date(now.getTime() + 7 * 86_400_000)))
    .sort((a, b) => (a.dueDate ?? "").localeCompare(b.dueDate ?? ""));

  const openLeads = allLeads.filter((l) => !["won", "lost"].includes(l.status));
  const leadPipeline = ["new", "contacted", "qualified", "proposal", "won", "lost"].map((s) => {
    const rows = allLeads.filter((l) => l.status === s);
    return { status: s, count: rows.length, value: rows.reduce((a, l) => a + n(l.estimatedValue), 0) };
  });

  const dueSoon = payments
    .filter((p) => p.status !== "cancelled" && n(p.amount) - n(p.paidAmount) > 0)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
    .slice(0, 8);

  return {
    currency: "EGP",
    counts: {
      clients: allClients.length,
      activeClients: allClients.filter((c) => c.status === "active").length,
      contracts: allContracts.length,
      activeContracts: activeContracts.length,
      leads: allLeads.length,
      openLeads: openLeads.length,
      tasks: allTasks.length,
      openTasks: openTasks.length,
      items: allItems.length,
    },
    money: { totalValue, activeValue, collected, scheduled, outstanding, overdueValue, monthCollected },
    months,
    byStatus,
    bySector,
    expiring,
    expiredActive,
    overdueRows: overdueRows.sort((a, b) => a.dueDate.localeCompare(b.dueDate)).slice(0, 8),
    dueSoon,
    topClients,
    dueSoonTasks,
    leadPipeline,
    recentLeads: allLeads.slice(0, 6),
  };
}

export async function getAlerts(sectorFilter = "all") {
  const sector = sectorFilter && sectorFilter !== "all" ? sectorFilter : null;
  const settings = await ensureSettings();
  const window = isoDate(new Date(Date.now() + settings.renewalAlertDays * 86_400_000));
  const cs = await listContracts(sector ? { sector } : {});
  const expiring = cs
    .filter((c) => c.status === "active" && c.endDate >= TODAY() && c.endDate <= window)
    .sort((a, b) => a.endDate.localeCompare(b.endDate));
  const expired = cs.filter((c) => c.status === "active" && c.endDate < TODAY());
  const pays = await listPayments(sector ? { sector } : {});
  const overdue = pays.filter((p) => isOverdue(p)).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const openLeads = (await listLeads(sector ? { sector } : {})).filter(
    (l) => l.status === "new" && Date.now() - (toDate(l.createdAt)?.getTime() ?? 0) > 2 * 86_400_000,
  );
  return { expiring, expired, overdue, staleLeads: openLeads, alertDays: settings.renewalAlertDays };
}

/* -------------------------------- global search ------------------------------- */

export async function globalSearch(q: string) {
  const term = `%${q.trim()}%`;
  const [c, ct, l, it] = await Promise.all([
    db.select().from(clients).where(or(ilike(clients.name, term), ilike(clients.phone, term), ilike(clients.email, term))).limit(5),
    db.select().from(contracts).where(or(ilike(contracts.code, term), ilike(contracts.title, term))).limit(5),
    db.select().from(leads).where(or(ilike(leads.name, term), ilike(leads.company, term), ilike(leads.phone, term))).limit(4),
    db.select().from(catalogItems).where(or(ilike(catalogItems.name, term), ilike(catalogItems.brand, term))).limit(4),
  ]);
  return { clients: c, contracts: ct, leads: l, items: it };
}

/* --------------------------------- activity log ------------------------------- */

export async function log(entityType: string, entityId: number, action: string, description: string, actor = "فريق سوا") {
  await db.insert(activityLogs).values({ entityType, entityId, action, description, actor });
}

/* ------------------------- تجميعات SQL (للإحصاءات مع الترقيم) ------------------------- */

export async function sumContracts(f: ContractFilters = {}) {
  const in45 = isoDate(new Date(Date.now() + 45 * 86_400_000));
  const rows = await db
    .select({
      count: sql<number>`count(*)::int`,
      value: sql<number>`coalesce(sum(${contracts.totalValue}::numeric),0)::float`,
      active: sql<number>`count(*) filter (where ${contracts.status} in ('active','on_hold'))::int`,
      pipeline: sql<number>`count(*) filter (where ${contracts.status} in ('draft','pending_approval'))::int`,
      expiring: sql<number>`count(*) filter (where ${contracts.status} = 'active' and ${contracts.endDate} >= ${TODAY()} and ${contracts.endDate} <= ${in45})::int`,
    })
    .from(contracts)
    .leftJoin(clients, eq(contracts.clientId, clients.id))
    .where(contractConditions(f));
  return rows[0] ?? { count: 0, value: 0, active: 0, pipeline: 0, expiring: 0 };
}

export async function sumPayments(f: PaymentFilters = {}) {
  const rows = await db
    .select({
      count: sql<number>`count(*)::int`,
      scheduled: sql<number>`coalesce(sum(case when ${contractPayments.status} <> 'cancelled' then ${contractPayments.amount}::numeric else 0 end),0)::float`,
      collected: sql<number>`coalesce(sum(${contractPayments.paidAmount}::numeric),0)::float`,
      openCount: sql<number>`count(*) filter (where ${contractPayments.status} <> 'cancelled' and ${contractPayments.amount}::numeric > ${contractPayments.paidAmount}::numeric)::int`,
      overdue: sql<number>`coalesce(sum(case when ${contractPayments.status} in ('pending','overdue','partial') and ${contractPayments.dueDate} < ${TODAY()} then greatest(${contractPayments.amount}::numeric - ${contractPayments.paidAmount}::numeric, 0) else 0 end),0)::float`,
      monthCollected: sql<number>`coalesce(sum(case when ${contractPayments.paidDate}::text like ${`${isoDate(new Date()).slice(0, 7)}%`} then ${contractPayments.paidAmount}::numeric else 0 end),0)::float`,
    })
    .from(contractPayments)
    .innerJoin(contracts, eq(contractPayments.contractId, contracts.id))
    .leftJoin(clients, eq(contracts.clientId, clients.id))
    .where(paymentConditions(f));
  return rows[0] ?? { count: 0, scheduled: 0, collected: 0, openCount: 0, overdue: 0, monthCollected: 0 };
}

export async function contractAggByClient(clientIds: number[]) {
  if (!clientIds.length) return new Map<number, { count: number; value: number; active: number }>();
  const rows = await db
    .select({
      clientId: contracts.clientId,
      count: sql<number>`count(*)::int`,
      value: sql<number>`coalesce(sum(${contracts.totalValue}::numeric),0)::float`,
      active: sql<number>`count(*) filter (where ${contracts.status} in ('active','on_hold'))::int`,
    })
    .from(contracts)
    .where(inArray(contracts.clientId, clientIds))
    .groupBy(contracts.clientId);
  return new Map(rows.map((r) => [r.clientId, { count: r.count, value: r.value, active: r.active }]));
}

export async function getClientOptions() {
  return db.select({ id: clients.id, name: clients.name, sector: clients.sector }).from(clients).orderBy(clients.name);
}

export async function countAll() {
  const [c, ct, p, l, it, t] = await Promise.all([
    db.select({ v: sql<number>`count(*)::int` }).from(clients),
    db.select({ v: sql<number>`count(*)::int` }).from(contracts),
    db.select({ v: sql<number>`count(*)::int` }).from(contractPayments),
    db.select({ v: sql<number>`count(*)::int` }).from(leads),
    db.select({ v: sql<number>`count(*)::int` }).from(catalogItems),
    db.select({ v: sql<number>`count(*)::int` }).from(tasks),
  ]);
  return { clients: c[0]!.v, contracts: ct[0]!.v, payments: p[0]!.v, leads: l[0]!.v, items: it[0]!.v, tasks: t[0]!.v };
}
