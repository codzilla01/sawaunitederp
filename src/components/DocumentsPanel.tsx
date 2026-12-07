"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { DocumentRow } from "@/db/schema";
import { deleteDocument, uploadDocument } from "@/server/admin-actions";
import { useToast } from "./Toast";
import { Icon } from "./Icon";
import { Card, Empty } from "./ui";
import { fmtShortDate } from "@/lib/format";
import { ACCEPT_ATTR } from "@/lib/upload-policy";

export function fmtSize(bytes: number) {
  if (bytes < 1024) return `${bytes} بايت`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} ك.ب`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} م.ب`;
}

function iconFor(mime: string, name: string) {
  if (mime.startsWith("image/")) return "spark" as const;
  if (mime.includes("pdf") || name.toLowerCase().endsWith(".pdf")) return "contract" as const;
  if (mime.includes("sheet") || name.toLowerCase().endsWith(".xlsx") || name.toLowerCase().endsWith(".csv")) return "reports" as const;
  if (mime.includes("word") || name.toLowerCase().endsWith(".docx")) return "edit" as const;
  return "box" as const;
}

export function DocumentsPanel({
  entityType,
  entityId,
  docs,
  canUpload,
  canRemove,
  title = "المستندات والملفات",
  subtitle = "نسخ العقود الموقّعة، العروض، السجلات التجارية، وأي مرفقات",
}: {
  entityType: string;
  entityId: number;
  docs: DocumentRow[];
  canUpload: boolean;
  canRemove: boolean;
  title?: string;
  subtitle?: string;
}) {
  const [pending, start] = useTransition();
  const [picked, setPicked] = useState<string>("");
  const input = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const { push } = useToast();

  const doUpload = () => {
    const file = input.current?.files?.[0];
    if (!file) {
      push("اختر ملفًا أولًا", "err");
      return;
    }
    const fd = new FormData();
    fd.append("file", file);
    start(async () => {
      const r = await uploadDocument(entityType, entityId, fd);
      push(r.ok ? (r.message ?? "تم الرفع") : (r.error ?? "تعذّر الرفع"), r.ok ? "ok" : "err");
      if (r.ok) {
        if (input.current) input.current.value = "";
        setPicked("");
        router.refresh();
      }
    });
  };

  return (
    <Card eyebrow="التوثيق" title={title} subtitle={subtitle} pad={false}>
      {canUpload && (
        <div className="flex flex-wrap items-center gap-2 border-b border-sand-200 bg-sand-50 px-4 py-3">
          <label className="btn btn-ghost btn-sm cursor-pointer">
            <Icon name="download" className="size-3.5 rotate-180" />
            اختيار ملف
            <input
              ref={input}
              type="file"
              className="hidden"
              accept={ACCEPT_ATTR}
              onChange={(e) => setPicked(e.target.files?.[0]?.name ?? "")}
            />
          </label>
          <span className="min-w-0 flex-1 truncate text-[0.75rem] text-stone-muted">
            {picked || "PDF · Word · Excel · صور — بحد أقصى 15 م.ب"}
          </span>
          <button type="button" className="btn btn-primary btn-sm" disabled={pending || !picked} onClick={doUpload}>
            {pending ? <Icon name="refresh" className="size-3.5 animate-spin" /> : <Icon name="plus" className="size-3.5" />}
            رفع
          </button>
        </div>
      )}

      {docs.length === 0 ? (
        <Empty title="لا مستندات مرفوعة" hint={canUpload ? "ارفع نسخة العقد الموقّعة أو أي مرفق ليكون متاحًا لكل الفريق." : "الرفع متاح لمن يملك صلاحية التعديل."} icon="contract" />
      ) : (
        <ul className="divide-y divide-sand-100">
          {docs.map((d) => (
            <li key={d.id} className="flex items-center gap-3 px-4 py-2.5">
              <span className="grid size-9 shrink-0 place-items-center rounded-[10px] bg-sand-100 text-brand-500">
                <Icon name={iconFor(d.mime, d.name)} className="size-4" />
              </span>
              <div className="min-w-0 flex-1">
                <a href={`/api/documents/${d.id}`} target="_blank" rel="noreferrer" className="block truncate text-[0.82rem] font-medium text-ink-900 hover:text-brand-500 hover:underline">
                  {d.name}
                </a>
                <p className="tabular mt-0.5 truncate text-[0.68rem] text-stone-muted">
                  {fmtSize(d.size)} · {d.uploadedBy ?? "—"} · {fmtShortDate(d.createdAt)}
                </p>
              </div>
              {canRemove && (
                <button
                  type="button"
                  disabled={pending}
                  className="btn btn-quiet btn-sm size-7 p-0"
                  title="حذف المستند"
                  onClick={() =>
                    start(async () => {
                      const r = await deleteDocument(d.id);
                      push(r.ok ? (r.message ?? "تم الحذف") : (r.error ?? "خطأ"), r.ok ? "ok" : "err");
                      router.refresh();
                    })
                  }
                >
                  <Icon name="trash" className="size-3.5 text-danger-500" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
