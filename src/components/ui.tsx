import type { ReactNode } from "react";
import { Icon, type IconName } from "./Icon";

export function Card({
  title,
  subtitle,
  action,
  children,
  className = "",
  pad = true,
  eyebrow,
}: {
  title?: ReactNode;
  subtitle?: ReactNode;
  action?: ReactNode;
  children?: ReactNode;
  className?: string;
  pad?: boolean;
  eyebrow?: string;
}) {
  return (
    <section className={`card overflow-hidden ${className}`}>
      {(title || action || eyebrow) && (
        <header className="card-head">
          <div className="min-w-0">
            {eyebrow && <p className="eyebrow mb-1">{eyebrow}</p>}
            {title && <h2 className="card-title truncate">{title}</h2>}
            {subtitle && <p className="mt-0.5 truncate text-xs text-stone-muted">{subtitle}</p>}
          </div>
          {action && <div className="flex shrink-0 items-center gap-2">{action}</div>}
        </header>
      )}
      <div className={pad ? "p-4 sm:p-[18px]" : ""}>{children}</div>
    </section>
  );
}

export function Chip({
  color,
  tint,
  children,
  dot = true,
  className = "",
}: {
  color: string;
  tint: string;
  children: ReactNode;
  dot?: boolean;
  className?: string;
}) {
  return (
    <span className={`chip ${className}`} style={{ background: tint, color }}>
      {dot && <span className="size-1.5 rounded-full" style={{ background: color }} />}
      {children}
    </span>
  );
}

export function OptChip({ opt, className }: { opt: { ar: string; color?: string; tint?: string }; className?: string }) {
  return (
    <Chip color={opt.color ?? "#6F6A5E"} tint={opt.tint ?? "#EFEDE6"} className={className}>
      {opt.ar}
    </Chip>
  );
}

export function SectorTag({ sector, withName = true }: { sector: { ar: string; color: string; tint: string; id: string }; withName?: boolean }) {
  return (
    <span className="chip" style={{ background: sector.tint, color: sector.color }}>
      <Icon name={sectorIcon(sector.id)} className="size-3.5" />
      {withName && sector.ar}
    </span>
  );
}

export function sectorIcon(sector: string): IconName {
  return sector === "food" ? "wheat" : sector === "automotive" ? "car" : sector === "real_estate" ? "building" : sector === "petroleum" ? "fuel" : "layers";
}

export function Stat({
  label,
  value,
  hint,
  icon,
  tone = "#1F6F4A",
  tint = "#E8F3EC",
  trend,
  onClick,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  icon: IconName;
  tone?: string;
  tint?: string;
  trend?: { dir: "up" | "down" | "flat"; text: string };
  onClick?: () => void;
}) {
  const Inner = (
    <>
      <div className="flex items-start justify-between gap-3">
        <p className="text-[0.78rem] font-medium text-stone-muted">{label}</p>
        <span className="grid size-8 place-items-center rounded-[10px]" style={{ background: tint, color: tone }}>
          <Icon name={icon} className="size-[17px]" />
        </span>
      </div>
      <p className="mt-2 text-[1.55rem] font-semibold leading-none tracking-[-0.02em] tabular">{value}</p>
      <div className="mt-2 flex items-center gap-2 text-[0.72rem] text-stone-muted">
        {trend && (
          <span
            className="chip"
            style={{
              background: trend.dir === "up" ? "#E3F1E9" : trend.dir === "down" ? "#F8E7E7" : "#EFEDE6",
              color: trend.dir === "up" ? "#1F6F4A" : trend.dir === "down" ? "#9C2F2F" : "#6F6A5E",
            }}
          >
            <Icon name={trend.dir === "down" ? "chevronDown" : "spark"} className="size-3" />
            {trend.text}
          </span>
        )}
        {hint && <span className="truncate">{hint}</span>}
      </div>
    </>
  );
  if (onClick)
    return (
      <button type="button" onClick={onClick} className="card block w-full p-4 text-right transition hover:-translate-y-0.5 hover:shadow-[0_10px_26px_rgba(14,21,18,0.09)]">
        {Inner}
      </button>
    );
  return <div className="card p-4">{Inner}</div>;
}

export function Progress({ value, color = "#1F6F4A", track = "#ECE8DD", height = 6 }: { value: number; color?: string; track?: string; height?: number }) {
  return (
    <div className="w-full overflow-hidden rounded-full" style={{ background: track, height }}>
      <div className="h-full rounded-full transition-all duration-700" style={{ width: `${Math.max(0, Math.min(100, value))}%`, background: color }} />
    </div>
  );
}

export function Empty({ title, hint, action, icon = "box" }: { title: string; hint?: string; action?: ReactNode; icon?: IconName }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 px-6 py-14 text-center">
      <span className="grid size-14 place-items-center rounded-2xl bg-sand-100 text-sand-400">
        <Icon name={icon} className="size-7" />
      </span>
      <div>
        <p className="text-sm font-semibold text-ink-800">{title}</p>
        {hint && <p className="mx-auto mt-1 max-w-sm text-xs leading-relaxed text-stone-muted">{hint}</p>}
      </div>
      {action}
    </div>
  );
}

export function PageHead({
  eyebrow,
  title,
  description,
  actions,
  meta,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: ReactNode;
  meta?: ReactNode;
}) {
  return (
    <header className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {eyebrow && <p className="eyebrow">{eyebrow}</p>}
        <h1 className="mt-1 text-[1.6rem] font-semibold leading-tight tracking-[-0.02em] text-ink-900">{title}</h1>
        {description && <p className="mt-1.5 max-w-2xl text-[0.83rem] leading-relaxed text-stone-muted">{description}</p>}
        {meta && <div className="mt-3 flex flex-wrap items-center gap-2">{meta}</div>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

export function KeyValue({ label, children, mono }: { label: string; children: ReactNode; mono?: boolean }) {
  return (
    <div className="min-w-0">
      <p className="text-[0.7rem] font-medium text-stone-muted">{label}</p>
      <p className={`mt-0.5 truncate text-[0.855rem] font-medium text-ink-800 ${mono ? "tabular" : ""}`}>{children}</p>
    </div>
  );
}

export function TableShell({ head, children, className = "" }: { head: ReactNode[]; children: ReactNode; className?: string }) {
  return (
    <div className={`overflow-x-auto ${className}`}>
      <table className="w-full min-w-[720px] border-collapse">
        <thead>
          <tr>{head.map((h, i) => <th key={i} className="th">{h}</th>)}</tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}
