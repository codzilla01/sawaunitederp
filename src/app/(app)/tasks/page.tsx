import { getTeam, listTasks, taskStats } from "@/lib/data";
import { fmtNumber } from "@/lib/format";
import { PRIORITIES, SECTORS, TASK_STATUSES } from "@/lib/domain";
import { PageHead, Stat } from "@/components/ui";
import { Filters, type FilterDef } from "@/components/Filters";
import { TaskBoard } from "@/components/panels";
import { Icon } from "@/components/Icon";

export const dynamic = "force-dynamic";
export const metadata = { title: "المهام والمتابعة" };

export default async function TasksPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; sector?: string; status?: string; priority?: string }>;
}) {
  const sp = await searchParams;
  const sector = sp.sector ?? "all";
  const filters = { q: sp.q, sector, status: sp.status };
  // اللوحة تعرض أحدث 400 مهمة، والبطاقات تُحتسب في قاعدة البيانات على كل المطابق
  const boardLimit = 400;
  const [rows, team, stats] = await Promise.all([listTasks({ ...filters, limit: boardLimit }), getTeam(), taskStats(filters)]);
  const today = new Date().toISOString().slice(0, 10);
  const hidden = Math.max(0, stats.total - rows.length);

  const defs: FilterDef[] = [
    { name: "sector", label: "القطاع", options: [{ value: "all", label: "كل القطاعات" }, ...SECTORS.map((s) => ({ value: s.id, label: s.ar }))] },
    { name: "status", label: "الحالة", options: [{ value: "all", label: "كل الحالات" }, ...TASK_STATUSES.map((s) => ({ value: s.id, label: s.ar }))] },
  ];

  return (
    <div className="mx-auto max-w-[1500px]">
      <PageHead
        eyebrow="التنفيذ والمتابعة"
        title="المهام والمتابعة"
        description="متابعة ما يلتزم به فريق المجموعة: تحصيل، تجديد عقود، زيارات عملاء، تجهيز عروض، وصيانة أصول."
        meta={
          <>
            <span className="chip bg-white text-stone-muted">
              <Icon name="tasks" className="size-3.5" />
              {fmtNumber(stats.total)} مهمة{hidden > 0 ? ` · تُعرض ${fmtNumber(rows.length)} في اللوحة` : ""}
            </span>
            <span className="chip bg-white text-stone-muted">
              <Icon name="users" className="size-3.5" />
              {team.filter((t) => t.active).length} أعضاء بالفريق
            </span>
            {stats.overdue > 0 && (
              <span className="chip bg-danger-100 text-danger-500">
                <Icon name="alert" className="size-3.5" />
                {fmtNumber(stats.overdue)} متأخرة
              </span>
            )}
          </>
        }
      />

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat label="مهام مفتوحة" value={fmtNumber(stats.open)} icon="tasks" hint={`${fmtNumber(stats.total)} إجمالي`} />
        <Stat label="متأخرة" value={fmtNumber(stats.overdue)} icon="alert" tone="#9C2F2F" tint="#F8E7E7" hint="تجاوزت تاريخها" />
        <Stat label="أولوية عالية/عاجلة" value={fmtNumber(stats.highPriority)} icon="spark" tone="#B4682F" tint="#F7EDE2" />
        <Stat label="مكتملة" value={fmtNumber(stats.done)} icon="check" tone="#1F6F4A" tint="#E8F3EC" hint={`${stats.ratio}٪ إنجاز`} />
        <Stat label="قيد التنفيذ" value={fmtNumber(stats.inProgress)} icon="clock" tone="#2F5D8C" tint="#E7EEF6" />
      </div>

      {hidden > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-warn-100 bg-warn-100/50 px-3.5 py-2.5">
          <Icon name="layers" className="size-4 shrink-0 text-warn-500" />
          <p className="min-w-0 flex-1 text-[0.78rem] leading-relaxed text-ink-800">
            اللوحة تعرض {fmtNumber(rows.length)} مهمة من أصل {fmtNumber(stats.total)}. البطاقات أعلاه محسوبة في قاعدة البيانات على كل النتائج.
          </p>
          <span className="chip bg-white text-stone-muted">ضيّق التصفية بالقطاع أو الحالة لعرض الباقي</span>
        </div>
      )}

      <Filters defs={defs} placeholder="ابحث بعنوان المهمة أو المسؤول…" />

      <div className="mb-3 flex flex-wrap items-center gap-2">
        {PRIORITIES.map((p) => (
          <span key={p.id} className="chip" style={{ background: p.tint, color: p.color }}>
            {p.ar}
            <span className="tabular">{rows.filter((r) => r.priority === p.id).length}</span>
          </span>
        ))}
      </div>

      <TaskBoard rows={rows} team={team} defaultSector={sector} />
    </div>
  );
}
