"use client";

import { useEffect, useMemo, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Icon, type IconName } from "./Icon";
import { useLockBody, useToast } from "./Toast";

export type Field = {
  name: string;
  label: string;
  type?: "text" | "number" | "date" | "select" | "textarea" | "checkbox" | "tel" | "email" | "url" | "password";
  options?: { value: string; label: string; disabled?: boolean }[];
  required?: boolean;
  span?: 1 | 2 | 3;
  help?: string;
  placeholder?: string;
  step?: string;
  min?: number;
  max?: number;
  readOnly?: boolean;
};

export type FormState = Record<string, string | boolean>;

export function FormDialog({
  open,
  onClose,
  title,
  subtitle,
  icon = "edit",
  fields,
  initial = {},
  action,
  submitLabel = "حفظ",
  dangerAction,
  dangerLabel = "حذف",
  wide,
  footer,
  aside,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  icon?: IconName;
  fields: Field[] | ((state: FormState) => Field[]);
  initial?: Record<string, unknown>;
  action: (fd: FormData) => Promise<{ ok: boolean; message?: string; error?: string; id?: number }>;
  submitLabel?: string;
  dangerAction?: () => Promise<{ ok: boolean; message?: string; error?: string }>;
  dangerLabel?: string;
  wide?: boolean;
  footer?: (state: FormState) => ReactNode;
  aside?: (state: FormState) => ReactNode;
}) {
  const router = useRouter();
  const { push } = useToast();
  const [pending, start] = useTransition();
  const [state, setState] = useState<FormState>({});

  useEffect(() => {
    if (!open) return;
    const next: FormState = {};
    for (const [k, v] of Object.entries(initial)) {
      if (typeof v === "boolean") next[k] = v;
      else if (v === null || v === undefined) next[k] = "";
      else if (v instanceof Date) next[k] = v.toISOString().slice(0, 10);
      else next[k] = String(v);
    }
    setState(next);
  }, [open, JSON.stringify(initial)]);

  useLockBody(open);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const resolvedFields = useMemo(() => (typeof fields === "function" ? fields(state) : fields), [fields, state]);

  if (!open) return null;

  const set = (name: string, value: string | boolean) => setState((prev) => ({ ...prev, [name]: value }));

  const submit = () => {
    const fd = new FormData();
    for (const f of resolvedFields) {
      const v = state[f.name];
      if (f.type === "checkbox") {
        if (v) fd.append(f.name, "on");
        continue;
      }
      fd.append(f.name, typeof v === "string" ? v : v ? "on" : "");
    }
    start(async () => {
      const res = await action(fd);
      if (res.ok) {
        push(res.message ?? "تم الحفظ");
        onClose();
        router.refresh();
      } else {
        push(res.error ?? "حدث خطأ غير متوقع", "err");
      }
    });
  };

  const remove = () => {
    if (!dangerAction) return;
    start(async () => {
      const res = await dangerAction();
      if (res.ok) {
        push(res.message ?? "تم الحذف");
        onClose();
        router.refresh();
      } else push(res.error ?? "تعذّر الحذف", "err");
    });
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-start justify-center overflow-y-auto bg-ink-950/45 p-3 backdrop-blur-[2px] sm:p-6" onMouseDown={onClose}>
      <div
        className={`animate-rise my-auto w-full ${wide ? "max-w-4xl" : "max-w-2xl"} overflow-hidden rounded-2xl border border-sand-200 bg-white shadow-[0_30px_80px_rgba(10,16,13,0.35)]`}
        onMouseDown={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
      >
        <header className="flex items-start justify-between gap-3 border-b border-sand-200 bg-sand-50 px-5 py-4">
          <div className="flex min-w-0 items-start gap-3">
            <span className="grid size-9 shrink-0 place-items-center rounded-[11px] bg-ink-900 text-sand-50">
              <Icon name={icon} className="size-[18px]" />
            </span>
            <div className="min-w-0">
              <h3 className="truncate text-[0.98rem] font-semibold text-ink-900">{title}</h3>
              {subtitle && <p className="mt-0.5 truncate text-xs text-stone-muted">{subtitle}</p>}
            </div>
          </div>
          <button type="button" onClick={onClose} className="btn btn-quiet btn-sm -mt-1 size-8 p-0" aria-label="إغلاق">
            <Icon name="x" className="size-4" />
          </button>
        </header>

        <div className={`grid max-h-[70vh] gap-5 overflow-y-auto p-5 ${aside ? "lg:grid-cols-[1.5fr_1fr]" : ""}`}>
          <div className="grid grid-cols-2 gap-x-3.5 gap-y-3.5 sm:grid-cols-3">
            {resolvedFields.map((f) => {
              const span = f.type === "textarea" ? 2 : (f.span ?? 1);
              const cls = span >= 3 || f.type === "textarea" ? "col-span-2 sm:col-span-3" : span === 2 ? "col-span-2" : "col-span-2 sm:col-span-1";
              const value = typeof state[f.name] === "boolean" ? "" : (state[f.name] as string) ?? "";
              return (
                <div key={f.name} className={cls}>
                  {f.type === "checkbox" ? (
                    <label className="mt-5 flex cursor-pointer items-center gap-2.5 rounded-xl border border-sand-200 bg-sand-50 px-3 py-2.5">
                      <input
                        type="checkbox"
                        checked={Boolean(state[f.name])}
                        onChange={(e) => set(f.name, e.target.checked)}
                        className="size-4 accent-[#1F6F4A]"
                      />
                      <span className="text-[0.82rem] font-medium text-ink-800">{f.label}</span>
                    </label>
                  ) : (
                    <>
                      <label className="label" htmlFor={`f-${f.name}`}>
                        {f.label}
                        {f.required && <span className="text-danger-500"> *</span>}
                      </label>
                      {f.type === "select" ? (
                        <select
                          id={`f-${f.name}`}
                          className="input"
                          value={value}
                          onChange={(e) => set(f.name, e.target.value)}
                          required={f.required}
                        >
                          {f.options?.map((o, i) => (
                            <option key={`${o.value}-${i}`} value={o.value} disabled={o.disabled}>
                              {o.label}
                            </option>
                          ))}
                        </select>
                      ) : f.type === "textarea" ? (
                        <textarea
                          id={`f-${f.name}`}
                          className="input min-h-[86px] resize-y leading-relaxed"
                          value={value}
                          placeholder={f.placeholder}
                          onChange={(e) => set(f.name, e.target.value)}
                        />
                      ) : (
                        <input
                          id={`f-${f.name}`}
                          type={f.type}
                          className="input"
                          value={value}
                          step={f.step}
                          min={f.min}
                          max={f.max}
                          readOnly={f.readOnly}
                          placeholder={f.placeholder}
                          required={f.required}
                          onChange={(e) => set(f.name, e.target.value)}
                        />
                      )}
                      {f.help && <p className="field-help">{f.help}</p>}
                    </>
                  )}
                </div>
              );
            })}
          </div>

          {aside && <div className="min-w-0">{aside(state)}</div>}
        </div>

        {footer && <div className="border-t border-sand-200 px-5 py-3">{footer(state)}</div>}

        <footer className="flex items-center justify-between gap-3 border-t border-sand-200 bg-sand-50 px-5 py-3.5">
          <div>{dangerAction && (
            <button type="button" onClick={remove} disabled={pending} className="btn btn-danger btn-sm">
              <Icon name="trash" className="size-4" />
              {dangerLabel}
            </button>
          )}</div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={onClose} className="btn btn-ghost" disabled={pending}>
              إلغاء
            </button>
            <button type="button" onClick={submit} className="btn btn-primary" disabled={pending}>
              {pending ? <Icon name="refresh" className="size-4 animate-spin" /> : <Icon name="check" className="size-4" />}
              {submitLabel}
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
