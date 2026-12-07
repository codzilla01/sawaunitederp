"use client";

import { useEffect, useState } from "react";
import { Icon } from "./Icon";
import { Card } from "./ui";

type DesktopBridge = {
  isDesktop: true;
  platform: string;
  getInfo: () => Promise<{
    version: string;
    platform: string;
    arch: string;
    electron: string;
    chrome: string;
    node: string;
    dataDir: string;
    locale: string;
    server: { running: boolean; url: string | null; port: number | null; remote: boolean; pid: number | null; appDir?: string | null };
  }>;
  openDataDir: () => Promise<string>;
  openExternal: (url: string) => Promise<boolean>;
};

const PLATFORM_AR: Record<string, string> = { win32: "ويندوز", darwin: "ماك", linux: "لينكس" };

/** يظهر فقط عند تشغيل المنظومة كتطبيق سطح مكتب (Electron) */
export function DesktopInfo() {
  const [info, setInfo] = useState<Awaited<ReturnType<DesktopBridge["getInfo"]>> | null>(null);
  const [bridge, setBridge] = useState<DesktopBridge | null>(null);

  useEffect(() => {
    const b = (window as unknown as { sawaDesktop?: DesktopBridge }).sawaDesktop;
    if (!b?.isDesktop) return;
    setBridge(b);
    b.getInfo()
      .then(setInfo)
      .catch(() => setInfo(null));
  }, []);

  if (!info) return null;

  const rows = [
    { l: "إصدار التطبيق", v: info.version },
    { l: "نظام التشغيل", v: `${PLATFORM_AR[info.platform] ?? info.platform} · ${info.arch}` },
    { l: "Electron / Chromium", v: `${info.electron} / ${info.chrome}` },
    { l: "Node المضمّن", v: info.node },
    { l: "الخادم المحلي", v: info.server.running ? (info.server.remote ? `عن بُعد — ${info.server.url}` : `${info.server.url} (منفذ ${info.server.port})`) : "متوقف" },
    { l: "معرّف العملية", v: info.server.pid ? String(info.server.pid) : "—" },
    { l: "لغة النظام", v: info.locale },
  ];

  return (
    <Card
      eyebrow="وضع سطح المكتب"
      title="تطبيق سطح المكتب"
      subtitle="يعمل النظام الآن داخل حاضن Electron بخادم محلي مضمّن"
      action={
        <span className="chip bg-brand-50 text-brand-500">
          <Icon name="check" className="size-3" />
          متصل
        </span>
      }
      pad={false}
    >
      <ul className="divide-y divide-sand-100">
        {rows.map((r) => (
          <li key={r.l} className="flex items-center justify-between gap-3 px-4 py-2">
            <span className="text-[0.76rem] text-stone-muted">{r.l}</span>
            <span dir="ltr" className="max-w-[62%] truncate text-right font-mono text-[0.74rem] text-ink-800">
              {r.v}
            </span>
          </li>
        ))}
        <li className="px-4 py-2.5">
          <p className="text-[0.72rem] text-stone-muted">مجلد البيانات (المستندات والنسخ الاحتياطية)</p>
          <p dir="ltr" className="mt-0.5 truncate text-right font-mono text-[0.72rem] text-ink-800">
            {info.dataDir}
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => bridge?.openDataDir()}>
              <Icon name="download" className="size-3.5" />
              فتح مجلد البيانات
            </button>
            <button type="button" className="btn btn-quiet btn-sm" onClick={() => bridge?.openExternal("https://sawaunited.net")}>
              <Icon name="globe" className="size-3.5" />
              موقع المجموعة
            </button>
          </div>
        </li>
      </ul>
    </Card>
  );
}
