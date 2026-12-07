import { fmtCompact, fmtNumber } from "@/lib/format";

export type Column = { label: string; values: { v: number; color: string; name: string }[] };

/** رسم أعمدة CSS متجاوب — مقارنة مستحق/محصّل */
export function ColumnChart({ data, height = 168, unit = "EGP" }: { data: Column[]; height?: number; unit?: string }) {
  const max = Math.max(1, ...data.flatMap((d) => d.values.map((v) => v.v)));
  return (
    <div className="w-full">
      <div className="flex items-end gap-2 sm:gap-3" style={{ height }}>
        {data.map((d, i) => (
          <div key={d.label + i} className="flex h-full min-w-0 flex-1 items-end justify-center gap-1">
            {d.values.map((v, j) => (
              <div
                key={j}
                title={`${v.name}: ${fmtNumber(v.v)} ${unit}`}
                className="animate-bar w-full max-w-[26px] rounded-t-[5px] transition-all duration-300 hover:opacity-80"
                style={{
                  height: `${Math.max(2, (v.v / max) * 100)}%`,
                  background: v.color,
                  animationDelay: `${i * 45 + j * 60}ms`,
                  opacity: j === 1 ? 0.95 : 0.35,
                }}
              />
            ))}
          </div>
        ))}
      </div>
      <div className="mt-2 flex gap-2 border-t border-sand-200 pt-2 sm:gap-3">
        {data.map((d, i) => (
          <p key={d.label + i} className="min-w-0 flex-1 truncate text-center text-[0.68rem] font-medium text-stone-muted">
            {d.label}
          </p>
        ))}
      </div>
    </div>
  );
}

export function Legend({ items }: { items: { name: string; color: string; hint?: string }[] }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
      {items.map((it) => (
        <span key={it.name} className="flex items-center gap-1.5 text-[0.72rem] text-stone-muted">
          <span className="size-2 rounded-full" style={{ background: it.color }} />
          {it.name}
          {it.hint && <span className="tabular text-ink-800">{it.hint}</span>}
        </span>
      ))}
    </div>
  );
}

/** أشرطة أفقية — توزيع حسب القطاع/الحالة */
export function HBars({
  rows,
  total,
  unit = "EGP",
}: {
  rows: { label: string; value: number; color: string; sub?: string }[];
  total?: number;
  unit?: string;
}) {
  const sum = total ?? Math.max(1, ...rows.map((r) => r.value));
  return (
    <div className="flex flex-col gap-3">
      {rows.map((r) => (
        <div key={r.label}>
          <div className="mb-1 flex items-baseline justify-between gap-3 text-[0.78rem]">
            <span className="truncate font-medium text-ink-800">{r.label}</span>
            <span className="tabular shrink-0 text-stone-muted">
              {fmtCompact(r.value, unit)} {r.sub ? <span className="text-sand-400">· {r.sub}</span> : null}
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-sand-100">
            <div
              className="h-full rounded-full transition-[width] duration-700"
              style={{ width: `${Math.max(1.5, (r.value / sum) * 100)}%`, background: r.color }}
              title={`${fmtNumber(r.value)} ${unit}`}
            />
          </div>
        </div>
      ))}
    </div>
  );
}

/** دائري مجوف */
export function Donut({
  slices,
  centerLabel,
  centerValue,
  size = 168,
}: {
  slices: { label: string; value: number; color: string }[];
  centerLabel?: string;
  centerValue?: string;
  size?: number;
}) {
  const total = slices.reduce((s, x) => s + x.value, 0);
  const r = 42;
  const c = 2 * Math.PI * r;
  let offset = 0;
  return (
    <div className="flex flex-wrap items-center gap-5">
      <svg viewBox="0 0 100 100" style={{ width: size, height: size }} className="shrink-0 -rotate-90">
        <circle cx="50" cy="50" r={r} fill="none" stroke="#ECE8DD" strokeWidth="13" />
        {total > 0 &&
          slices.map((s) => {
            const len = (s.value / total) * c;
            const el = (
              <circle
                key={s.label}
                cx="50"
                cy="50"
                r={r}
                fill="none"
                stroke={s.color}
                strokeWidth="13"
                strokeDasharray={`${len} ${c - len}`}
                strokeDashoffset={-offset}
                strokeLinecap="butt"
              >
                <title>{`${s.label}: ${s.value}`}</title>
              </circle>
            );
            offset += len;
            return el;
          })}
      </svg>
      <div className="min-w-0 flex-1">
        {centerValue && (
          <div className="mb-3">
            <p className="text-[0.72rem] text-stone-muted">{centerLabel}</p>
            <p className="text-xl font-semibold tracking-tight tabular text-ink-900">{centerValue}</p>
          </div>
        )}
        <ul className="flex flex-col gap-1.5">
          {slices.map((s) => (
            <li key={s.label} className="flex items-center justify-between gap-3 text-[0.78rem]">
              <span className="flex min-w-0 items-center gap-2">
                <span className="size-2.5 shrink-0 rounded-[3px]" style={{ background: s.color }} />
                <span className="truncate text-ink-800">{s.label}</span>
              </span>
              <span className="tabular shrink-0 font-medium text-stone-muted">
                {s.value} <span className="text-sand-400">· {total ? Math.round((s.value / total) * 100) : 0}٪</span>
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

export function Sparkline({ values, color = "#1F6F4A", height = 34 }: { values: number[]; color?: string; height?: number }) {
  if (values.length < 2) return <div style={{ height }} />;
  const max = Math.max(...values, 1);
  const min = Math.min(...values, 0);
  const pts = values.map((v, i) => {
    const x = (i / (values.length - 1)) * 100;
    const y = 30 - ((v - min) / Math.max(1, max - min)) * 28;
    return `${x},${y}`;
  });
  return (
    <svg viewBox="0 0 100 30" preserveAspectRatio="none" style={{ height }} className="w-full">
      <polyline points={`0,30 ${pts.join(" ")} 100,30`} fill={color} opacity="0.1" stroke="none" />
      <polyline points={pts.join(" ")} fill="none" stroke={color} strokeWidth="1.6" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
    </svg>
  );
}
