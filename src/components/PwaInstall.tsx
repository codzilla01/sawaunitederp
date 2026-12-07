"use client";

import { useCallback, useEffect, useState } from "react";
import { Icon } from "./Icon";

type BIPEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

/**
 * تثبيت التطبيق كتطبيق سطح مكتب (PWA):
 *  - يسجّل Service Worker لعرض شاشة «غير متصل» وإقلاع أسرع.
 *  - يلتقط beforeinstallprompt ويعرض زر «تثبيت التطبيق».
 *  - يكشف إن كان يعمل أصلًا كتطبيق مثبت (standalone) أو داخل Electron.
 */
export function PwaInstall() {
  const [deferred, setDeferred] = useState<BIPEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  const [desktop, setDesktop] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      // @ts-expect-error خاصية iOS
      Boolean(window.navigator.standalone) ||
      Boolean((window as unknown as { sawaDesktop?: boolean }).sawaDesktop);
    setInstalled(standalone);
    setDesktop(Boolean((window as unknown as { sawaDesktop?: boolean }).sawaDesktop));

    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") {
      navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    }

    const onPrompt = (e: Event) => {
      e.preventDefault();
      setDeferred(e as BIPEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setDeferred(null);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  const install = useCallback(async () => {
    if (!deferred) return;
    setBusy(true);
    try {
      await deferred.prompt();
      await deferred.userChoice;
    } finally {
      setBusy(false);
      setDeferred(null);
    }
  }, [deferred]);

  if (desktop) return null;
  if (installed && !deferred) return null;

  return (
    <button
      type="button"
      onClick={install}
      disabled={!deferred || busy}
      title={
        deferred
          ? "ثبّت المنظومة كتطبيق سطح مكتب: نافذة مستقلة وأيقونة في شريط المهام"
          : "التثبيت متاح من شريط عنوان المتصفح (أيقونة التثبيت) — Chrome أو Edge"
      }
      className="btn btn-ghost btn-sm"
    >
      <Icon name="download" className="size-3.5 rotate-180" />
      {installed ? "مثبَّت كتطبيق" : busy ? "جارٍ التثبيت…" : "تثبيت التطبيق"}
    </button>
  );
}
