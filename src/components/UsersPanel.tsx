"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { User } from "@/db/schema";
import { createUser, deleteUser, provisionTeamAccounts, resetUserPassword, updateUser } from "@/server/admin-actions";
import type { ProvisionedAccount } from "@/lib/provision";
import { ROLES, SECTORS, roleOf } from "@/lib/domain";
import { fmtShortDate } from "@/lib/format";
import { Icon } from "./Icon";
import { Card, Chip } from "./ui";
import { FormDialog, type Field } from "./FormDialog";
import { useToast } from "./Toast";

const roleOpts = ROLES.map((r) => ({ value: r.id, label: `${r.ar} — ${r.scope}` }));
const sectorOpts = [{ value: "", label: "كل القطاعات" }, ...SECTORS.map((s) => ({ value: s.id, label: s.ar }))];

const ROLE_TONE: Record<string, { color: string; tint: string }> = {
  admin: { color: "#9C2F2F", tint: "#F8E7E7" },
  manager: { color: "#1F6F4A", tint: "#E3F1E9" },
  accountant: { color: "#2F5D8C", tint: "#E7EEF6" },
  operator: { color: "#B4682F", tint: "#F7EDE2" },
  viewer: { color: "#6F6A5E", tint: "#EFEDE6" },
};

export function UsersPanel({ rows, currentUserId, isAdmin }: { rows: User[]; currentUserId: number; isAdmin: boolean }) {
  const [editing, setEditing] = useState<User | null>(null);
  const [adding, setAdding] = useState(false);
  const [pwdFor, setPwdFor] = useState<User | null>(null);
  const [issued, setIssued] = useState<ProvisionedAccount[] | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const { push } = useToast();

  const fields = (u?: User): Field[] => [
    { name: "name", label: "الاسم الكامل", required: true, span: 2 },
    { name: "email", label: "البريد الإلكتروني (اسم الدخول)", type: "email", required: true, span: 2 },
    { name: "phone", label: "الهاتف", type: "tel" },
    ...(u
      ? []
      : ([{ name: "password", label: "كلمة المرور", type: "text", required: true, span: 2, help: "8 أحرف على الأقل بحروف وأرقام ورموز — يمكن إعادة تعيينها لاحقًا" }] as Field[])),
    { name: "role", label: "الدور والصلاحية", type: "select", options: roleOpts, span: 2 },
    { name: "sector", label: "القطاع المسؤول عنه", type: "select", options: sectorOpts },
    ...(u ? ([{ name: "active", label: "حساب نشط", type: "checkbox" }] as Field[]) : []),
  ];

  const pwdFields: Field[] = [{ name: "password", label: "كلمة المرور الجديدة", type: "text", required: true, span: 3, help: "ستُبلَّغ للمستخدم ليغيّرها بعد أول دخول" }];

  return (
    <>
      <Card
        eyebrow="الهوية والصلاحيات"
        title="مستخدمو المنظومة"
        subtitle="حسابات الدخول وأدوار الفريق — الدخول بالبريد الإلكتروني وكلمة المرور"
        pad={false}
        action={
          isAdmin && (
            <>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                disabled={pending}
                title="ينشئ حسابات دخول لأعضاء فريق العمل المسجّلين بأدوار مشتقة من مسمياتهم الوظيفية"
                onClick={() =>
                  start(async () => {
                    const r = await provisionTeamAccounts();
                    if (r.ok) {
                      setIssued(r.accounts.length ? r.accounts : null);
                      push(r.message, "ok");
                      router.refresh();
                    } else push(r.error ?? "خطأ", "err");
                  })
                }
              >
                {pending ? <Icon name="refresh" className="size-3.5 animate-spin" /> : <Icon name="users" className="size-3.5" />}
                إنشاء حسابات الفريق
              </button>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => setAdding(true)}>
                <Icon name="plus" className="size-3.5" />
                مستخدم جديد
              </button>
            </>
          )
        }
      >
        <ul className="divide-y divide-sand-100">
          {rows.map((u) => {
            const tone = ROLE_TONE[u.role] ?? ROLE_TONE.viewer!;
            const isSelf = u.id === currentUserId;
            return (
              <li key={u.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <span className="grid size-9 shrink-0 place-items-center rounded-[10px] bg-ink-900 text-[0.7rem] font-semibold text-sand-50">
                  {u.name.replace(/^(م\.|أ\.)\s*/, "").slice(0, 2)}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-2 truncate text-[0.85rem] font-semibold text-ink-900">
                    {u.name}
                    {isSelf && <span className="chip bg-brand-50 text-brand-500">حسابك</span>}
                  </p>
                  <p className="truncate text-[0.7rem] text-stone-muted">
                    {u.email}
                    {u.phone ? ` · ${u.phone}` : ""} · آخر دخول {u.lastLoginAt ? fmtShortDate(u.lastLoginAt) : "لم يدخل بعد"}
                  </p>
                </div>
                <Chip color={tone!.color} tint={tone!.tint}>
                  <Icon name="users" className="size-3" />
                  {roleOf(u.role).ar}
                </Chip>
                {u.sector ? <span className="chip bg-sand-100 text-stone-muted">{SECTORS.find((x) => x.id === u.sector)?.ar ?? u.sector}</span> : null}
                <span className={`chip ${u.active ? "bg-brand-50 text-brand-500" : "bg-sand-100 text-stone-muted"}`}>
                  <span className="size-1.5 rounded-full" style={{ background: u.active ? "#1F6F4A" : "#9C2F2F" }} />
                  {u.active ? "نشط" : "موقوف"}
                </span>

                {isAdmin && !isSelf && (
                  <span className="flex items-center gap-1">
                    <button type="button" className="btn btn-quiet btn-sm size-7 p-0" title="إعادة تعيين كلمة المرور" onClick={() => setPwdFor(u)}>
                      <Icon name="settings" className="size-3.5" />
                    </button>
                    <button type="button" className="btn btn-quiet btn-sm size-7 p-0" title="تعديل" onClick={() => setEditing(u)}>
                      <Icon name="edit" className="size-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={pending}
                      className="btn btn-quiet btn-sm size-7 p-0"
                      title="حذف المستخدم"
                      onClick={() =>
                        start(async () => {
                          const r = await deleteUser(u.id);
                          push(r.ok ? (r.message ?? "تم") : (r.error ?? "خطأ"), r.ok ? "ok" : "err");
                          router.refresh();
                        })
                      }
                    >
                      <Icon name="trash" className="size-3.5 text-danger-500" />
                    </button>
                  </span>
                )}
              </li>
            );
          })}
          {rows.length === 0 && <li className="px-4 py-8 text-center text-xs text-stone-muted">لا مستخدمين — أنشئ أول حساب.</li>}
        </ul>
      </Card>

      {issued && issued.length > 0 && (
        <Card
          eyebrow="تُعرض مرة واحدة"
          title="كلمات المرور المؤقتة للحسابات الجديدة"
          subtitle="سلّم كل مستخدم بياناته واطلب تغييرها من صفحة حالة النظام — لا تُخزَّن هذه الكلمات إلا مجزّأة"
          action={
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setIssued(null)}>
              <Icon name="check" className="size-3.5" />
              حفظتها — إخفاء
            </button>
          }
          pad={false}
        >
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] border-collapse">
              <thead>
                <tr>{["الاسم", "البريد (اسم الدخول)", "كلمة المرور المؤقتة", "الدور", ""].map((h) => <th key={h} className="th">{h}</th>)}</tr>
              </thead>
              <tbody>
                {issued.map((a) => (
                  <tr key={a.email} className="row-hover border-b border-sand-100 last:border-0">
                    <td className="td text-[0.82rem] font-medium text-ink-900">{a.name}</td>
                    <td className="td" dir="ltr">
                      <span className="font-mono text-[0.76rem] text-ink-800">{a.email}</span>
                    </td>
                    <td className="td" dir="ltr">
                      <span className="font-mono text-[0.78rem] font-semibold text-copper-500">{a.password}</span>
                    </td>
                    <td className="td">
                      <Chip color={ROLE_TONE[a.role]!.color} tint={ROLE_TONE[a.role]!.tint}>
                        {a.roleAr}
                      </Chip>
                    </td>
                    <td className="td">
                      <button
                        type="button"
                        className="btn btn-quiet btn-sm"
                        onClick={() => {
                          navigator.clipboard?.writeText(`${a.email} | ${a.password}`).then(
                            () => push(`نُسخت بيانات ${a.name}`),
                            () => push("تعذّر النسخ — انسخها يدويًا", "err"),
                          );
                        }}
                      >
                        <Icon name="edit" className="size-3.5" />
                        نسخ
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <Card eyebrow="مصفوفة الصلاحيات" title="ما الذي يسمح به كل دور">
        <ul className="grid gap-2 sm:grid-cols-2">
          {ROLES.map((r) => {
            const tone = ROLE_TONE[r.id]!;
            const count = rows.filter((u) => u.role === r.id).length;
            return (
              <li key={r.id} className="rounded-xl border border-sand-200 p-3">
                <div className="flex items-center justify-between gap-2">
                  <Chip color={tone.color} tint={tone.tint}>
                    <Icon name="users" className="size-3" />
                    {r.ar}
                  </Chip>
                  <span className="tabular text-[0.7rem] text-stone-muted">{count} مستخدم</span>
                </div>
                <p className="mt-2 text-[0.74rem] leading-relaxed text-stone-muted">{r.scope}</p>
              </li>
            );
          })}
        </ul>
      </Card>

      <FormDialog
        open={adding}
        onClose={() => setAdding(false)}
        title="مستخدم جديد"
        subtitle="يُمنح الدخول بالبريد الإلكتروني وكلمة المرور وفق الدور المحدد"
        icon="users"
        fields={fields()}
        submitLabel="إنشاء المستخدم"
        action={createUser}
        initial={{ role: "operator", sector: "", active: true }}
      />

      {editing && (
        <FormDialog
          open
          onClose={() => setEditing(null)}
          title={`تعديل: ${editing.name}`}
          subtitle={editing.email}
          icon="edit"
          fields={fields(editing)}
          submitLabel="حفظ التعديلات"
          action={(fd) => updateUser(editing.id, fd)}
          initial={{ ...editing, sector: editing.sector ?? "", active: editing.active }}
        />
      )}

      {pwdFor && (
        <FormDialog
          open
          onClose={() => setPwdFor(null)}
          title={`كلمة مرور جديدة: ${pwdFor.name}`}
          subtitle={pwdFor.email}
          icon="settings"
          fields={pwdFields}
          submitLabel="تعيين كلمة المرور"
          action={(fd) => resetUserPassword(pwdFor.id, fd)}
          initial={{ password: "" }}
        />
      )}
    </>
  );
}
