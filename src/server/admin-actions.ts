"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { and, count, eq, ne } from "drizzle-orm";
import { db } from "@/db";
import { clients, contracts, documents, leads, teamMembers, users } from "@/db/schema";
import { log } from "@/lib/data";
import { isUniqueViolation } from "@/lib/db-errors";
import { canAdmin, canDelete, ROLES, roleOf } from "@/lib/domain";
import { passwordPolicyIssues } from "@/lib/ops";
import { deriveRole, tempPassword, type ProvisionedAccount } from "@/lib/provision";
import { isValidEmail } from "@/lib/security";
import { checkUpload } from "@/lib/upload-policy";
import { putObject, removeObject } from "@/lib/storage";
import { getCurrentUser, hashPassword, requireUser } from "@/lib/auth";
import type { ActionResult } from "./actions";

const s = (fd: FormData, key: string) => {
  const v = fd.get(key);
  return typeof v === "string" ? v.trim() : "";
};

const policyError = (pw: string) => {
  const issues = passwordPolicyIssues(pw);
  return issues.length ? `كلمة المرور ضعيفة: ${issues.join("، ")}` : null;
};

/** عدد المديرين الفعّالين عدا المستخدم المحدد — لمنع ترك المنظومة بلا مدير */
async function otherActiveAdmins(exceptId: number) {
  const [row] = await db
    .select({ n: count() })
    .from(users)
    .where(and(eq(users.role, "admin"), eq(users.active, true), ne(users.id, exceptId)));
  return Number(row?.n ?? 0);
}

/* ================================= المستخدمون ================================= */

export async function createUser(fd: FormData): Promise<ActionResult> {
  const guard = await requireUser();
  if (!guard.ok) return { ok: false, error: guard.error };
  if (!canAdmin(guard.user.role)) return { ok: false, error: "إدارة المستخدمين متاحة لمدير المنظومة فقط" };

  const name = s(fd, "name").slice(0, 120);
  const email = s(fd, "email").toLowerCase();
  const password = s(fd, "password");
  if (!name || !email) return { ok: false, error: "الاسم والبريد الإلكتروني مطلوبان" };
  if (!isValidEmail(email)) return { ok: false, error: "صيغة البريد الإلكتروني غير صحيحة" };
  const weak = policyError(password);
  if (weak) return { ok: false, error: weak };

  let row;
  try {
    [row] = await db
      .insert(users)
      .values({
        name,
        email,
        passwordHash: hashPassword(password),
        role: ROLES.some((r) => r.id === s(fd, "role")) ? s(fd, "role") : "viewer",
        sector: s(fd, "sector") || null,
        phone: s(fd, "phone") || null,
        active: true,
      })
      .returning();
  } catch (e) {
    if (isUniqueViolation(e)) return { ok: false, error: "يوجد مستخدم بهذا البريد بالفعل" };
    throw e;
  }
  await log("user", row!.id, "create", `إنشاء مستخدم: ${name} (${roleOf(row!.role).ar})`, guard.user.name);
  revalidatePath("/settings");
  return { ok: true, id: row!.id, message: `تم إنشاء المستخدم «${name}»` };
}

export async function updateUser(id: number, fd: FormData): Promise<ActionResult> {
  const guard = await requireUser();
  if (!guard.ok) return { ok: false, error: guard.error };
  if (!canAdmin(guard.user.role)) return { ok: false, error: "إدارة المستخدمين متاحة لمدير المنظومة فقط" };

  const [target] = await db.select().from(users).where(eq(users.id, id));
  if (!target) return { ok: false, error: "المستخدم غير موجود" };
  const role = ROLES.some((r) => r.id === s(fd, "role")) ? s(fd, "role") : target.role;
  const active = s(fd, "active") === "on" || s(fd, "active") === "true";
  if (target.id === guard.user.id && (!active || role !== "admin"))
    return { ok: false, error: "لا يمكنك إلغاء صلاحية حسابك الحالي" };
  if (target.role === "admin" && target.active && (!active || role !== "admin") && (await otherActiveAdmins(id)) === 0)
    return { ok: false, error: "لا يمكن إلغاء آخر مدير فعّال في المنظومة" };

  const email = s(fd, "email").toLowerCase() || target.email;
  if (!isValidEmail(email)) return { ok: false, error: "صيغة البريد الإلكتروني غير صحيحة" };

  // خفض الدور أو التعطيل أو تغيير البريد يُنهي جلسات المستخدم القائمة فورًا
  const sessionAffected = !active || role !== target.role || email !== target.email;
  try {
    await db
      .update(users)
      .set({
        name: (s(fd, "name") || target.name).slice(0, 120),
        email,
        role,
        sector: s(fd, "sector") || null,
        phone: s(fd, "phone") || null,
        active,
        ...(sessionAffected ? { sessionsValidAfter: new Date() } : {}),
      })
      .where(eq(users.id, id));
  } catch (e) {
    if (isUniqueViolation(e)) return { ok: false, error: "يوجد مستخدم آخر بنفس البريد" };
    throw e;
  }
  await log("user", id, "update", `تحديث المستخدم ${target.name} → ${roleOf(role).ar}${active ? "" : " (معطّل)"}`, guard.user.name);
  revalidatePath("/settings");
  return { ok: true, message: "تم تحديث المستخدم" };
}

export async function resetUserPassword(id: number, fd: FormData): Promise<ActionResult> {
  const guard = await requireUser();
  if (!guard.ok) return { ok: false, error: guard.error };
  if (!canAdmin(guard.user.role)) return { ok: false, error: "إعادة تعيين كلمة المرور لمدير المنظومة فقط" };
  const password = s(fd, "password");
  const weak = policyError(password);
  if (weak) return { ok: false, error: weak };
  const [target] = await db.select().from(users).where(eq(users.id, id));
  if (!target) return { ok: false, error: "المستخدم غير موجود" };
  await db.update(users).set({ passwordHash: hashPassword(password), sessionsValidAfter: new Date() }).where(eq(users.id, id));
  await log("user", id, "password", `إعادة تعيين كلمة مرور ${target.name}`, guard.user.name);
  revalidatePath("/settings");
  return { ok: true, message: `تم تعيين كلمة مرور جديدة لـ ${target.name}` };
}

export async function deleteUser(id: number): Promise<ActionResult> {
  const guard = await requireUser();
  if (!guard.ok) return { ok: false, error: guard.error };
  if (!canAdmin(guard.user.role)) return { ok: false, error: "حذف المستخدمين لمدير المنظومة فقط" };
  if (id === guard.user.id) return { ok: false, error: "لا يمكنك حذف حسابك الحالي" };
  const [target] = await db.select().from(users).where(eq(users.id, id));
  if (!target) return { ok: false, error: "المستخدم غير موجود" };
  if (target.role === "admin" && target.active && (await otherActiveAdmins(id)) === 0)
    return { ok: false, error: "لا يمكن حذف آخر مدير فعّال في المنظومة" };
  await db.delete(users).where(eq(users.id, id));
  await log("user", id, "delete", `حذف المستخدم ${target.name}`, guard.user.name);
  revalidatePath("/settings");
  return { ok: true, message: `تم حذف المستخدم ${target.name}` };
}

/**
 * إنشاء حسابات دخول دفعة واحدة من أعضاء فريق العمل المسجّلين.
 * تُعرض كلمات المرور المؤقتة مرة واحدة فقط — لا تُخزَّن إلا مجزّأة.
 */
export async function provisionTeamAccounts(): Promise<
  { ok: true; accounts: ProvisionedAccount[]; skipped: number; message: string } | { ok: false; error: string }
> {
  const guard = await requireUser();
  if (!guard.ok) return { ok: false, error: guard.error };
  if (!canAdmin(guard.user.role)) return { ok: false, error: "إنشاء الحسابات الجماعي لمدير المنظومة فقط" };

  const members = await db.select().from(teamMembers).where(eq(teamMembers.active, true));
  const existing = await db.select().from(users);
  const usedEmails = new Set(existing.map((u) => u.email.toLowerCase()));

  const accounts: ProvisionedAccount[] = [];
  let skipped = 0;

  for (const m of members) {
    const email = (m.email ?? "").trim().toLowerCase();
    if (!email || !isValidEmail(email) || usedEmails.has(email)) {
      skipped++;
      continue;
    }
    const password = tempPassword();
    const role = deriveRole(m.role, m.sector);
    try {
      const [row] = await db
        .insert(users)
        .values({ name: m.name, email, passwordHash: hashPassword(password), role, sector: m.sector, phone: m.phone, active: true })
        .returning();
      if (!row) {
        skipped++;
        continue;
      }
    } catch (e) {
      if (isUniqueViolation(e)) {
        skipped++;
        continue;
      }
      throw e;
    }
    usedEmails.add(email);
    accounts.push({ name: m.name, email, password, role, roleAr: roleOf(role).ar });
  }

  if (accounts.length)
    await log("user", 0, "provision", `إنشاء ${accounts.length} حساب دخول من فريق العمل (${accounts.map((a) => a.roleAr).join("، ")})`, guard.user.name);

  revalidatePath("/settings");
  revalidatePath("/system");
  return {
    ok: true,
    accounts,
    skipped,
    message: accounts.length
      ? `تم إنشاء ${accounts.length} حسابًا — احفظ كلمات المرور المؤقتة الآن، فهي تُعرض مرة واحدة`
      : "لا حسابات جديدة: كل أعضاء الفريق لديهم حسابات أو بلا بريد إلكتروني صالح",
  };
}

/** قائمة المستخدمين للمدير — دون تجزئات كلمات المرور */
export async function listUsers() {
  const user = await getCurrentUser();
  if (!user || !canAdmin(user.role)) return [];
  const rows = await db.select().from(users).orderBy(users.name);
  return rows.map(({ passwordHash: _omit, ...rest }) => {
    void _omit;
    return rest;
  });
}

/* ================================== المستندات ================================== */

const DOC_ENTITIES = {
  contract: contracts,
  client: clients,
  lead: leads,
} as const;
type DocEntity = keyof typeof DOC_ENTITIES;

async function entityExists(type: DocEntity, id: number) {
  const table = DOC_ENTITIES[type];
  const [row] = await db.select({ id: table.id }).from(table).where(eq(table.id, id)).limit(1);
  return Boolean(row);
}

const docPath = (type: string, id: number) => (type === "contract" ? `/contracts/${id}` : type === "client" ? `/clients/${id}` : "/leads");

export async function uploadDocument(entityType: string, entityId: number, fd: FormData): Promise<ActionResult> {
  const guard = await requireUser();
  if (!guard.ok) return { ok: false, error: guard.error };

  if (!(entityType in DOC_ENTITIES) || !Number.isInteger(entityId) || entityId <= 0)
    return { ok: false, error: "جهة الإرفاق غير صالحة" };
  if (!(await entityExists(entityType as DocEntity, entityId))) return { ok: false, error: "السجل المراد الإرفاق به غير موجود" };

  const file = fd.get("file");
  if (!file || typeof file === "string" || !(file instanceof File)) return { ok: false, error: "اختر ملفًا للرفع" };

  const bytes = new Uint8Array(await file.arrayBuffer());
  const check = checkUpload(file.name, bytes.byteLength, bytes.subarray(0, 1024));
  if (!check.ok) return { ok: false, error: check.error };

  // اسم التخزين مولَّد بالكامل (لا يدخل فيه شيء من اسم الملف سوى امتداد من قائمة بيضاء)
  const key = `uploads/${new Date().toISOString().slice(0, 10)}/${Date.now()}-${randomUUID()}.${check.ext}`;
  const stored = await putObject(key, bytes, check.mime);

  const displayName = file.name.split(/[\\/]/).pop()!.slice(0, 180);
  const [row] = await db
    .insert(documents)
    .values({
      entityType,
      entityId,
      name: displayName,
      mime: check.mime,
      size: bytes.byteLength,
      path: stored.path,
      storage: stored.storage,
      uploadedBy: guard.user.name,
    })
    .returning();

  await log(entityType, entityId, "document", `رفع مستند: ${displayName} (${Math.round(bytes.byteLength / 1024)} ك.ب)`, guard.user.name);
  revalidatePath(docPath(entityType, entityId));
  return { ok: true, id: row?.id, message: `تم رفع «${displayName}»` };
}

export async function deleteDocument(id: number): Promise<ActionResult> {
  const guard = await requireUser();
  if (!guard.ok) return { ok: false, error: guard.error };
  if (!canDelete(guard.user.role)) return { ok: false, error: "حذف المستندات يتطلب صلاحية مدير قطاع على الأقل" };

  const [doc] = await db.select().from(documents).where(eq(documents.id, id));
  if (!doc) return { ok: false, error: "المستند غير موجود" };
  await removeObject(doc.storage === "s3" ? "s3" : "local", doc.path);
  await db.delete(documents).where(eq(documents.id, id));
  await log(doc.entityType, doc.entityId, "document_delete", `حذف مستند: ${doc.name}`, guard.user.name);
  revalidatePath(docPath(doc.entityType, doc.entityId));
  return { ok: true, message: `تم حذف «${doc.name}»` };
}

export async function listDocuments(entityType: string, entityId: number) {
  // كانت متاحة بلا أي تحقق من الجلسة
  const user = await getCurrentUser();
  if (!user) return [];
  return db
    .select()
    .from(documents)
    .where(and(eq(documents.entityType, entityType), eq(documents.entityId, entityId)))
    .orderBy(documents.createdAt);
}
