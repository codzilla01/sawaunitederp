"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { Icon } from "./Icon";

type Toast = { id: number; message: string; tone: "ok" | "err" };
type Ctx = { push: (message: string, tone?: "ok" | "err") => void };

const ToastCtx = createContext<Ctx>({ push: () => {} });

export function useToast() {
  return useContext(ToastCtx);
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);

  const push = useCallback((message: string, tone: "ok" | "err" = "ok") => {
    const id = Date.now() + Math.random();
    setItems((prev) => [...prev.slice(-2), { id, message, tone }]);
    setTimeout(() => setItems((prev) => prev.filter((t) => t.id !== id)), 4200);
  }, []);

  const value = useMemo(() => ({ push }), [push]);

  return (
    <ToastCtx.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed bottom-5 left-5 z-[80] flex w-[min(92vw,360px)] flex-col gap-2">
        {items.map((t) => (
          <div
            key={t.id}
            className="animate-slide-in pointer-events-auto flex items-start gap-2.5 rounded-xl border border-ink-700 bg-ink-900 px-3.5 py-3 text-[0.82rem] text-sand-50 shadow-[0_18px_40px_rgba(10,16,13,0.32)]"
          >
            <span
              className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full"
              style={{ background: t.tone === "ok" ? "#1F6F4A" : "#9C2F2F", color: "#fff" }}
            >
              <Icon name={t.tone === "ok" ? "check" : "alert"} className="size-3.5" strokeWidth={2} />
            </span>
            <p className="leading-relaxed">{t.message}</p>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

export function useLockBody(locked: boolean) {
  useEffect(() => {
    if (!locked) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [locked]);
}
