import { ChartPanel } from "@/components/dashboard/dashboard-ui";
import type { ProjectRecord } from "@/lib/projects";

export function ProjectProgressOverview({ projects, error }: { projects: ProjectRecord[] | null; error?: string | null }) {
  const milestoneRows = (projects ?? []).flatMap(project => project.project_milestones ?? []);
  const total = milestoneRows.length;
  const completed = milestoneRows.filter(milestone => milestone.status === "approved").length;
  const remaining = total - completed;
  const ratio = total > 0 ? completed / total : 0;
  const percent = Math.round(ratio * 100);
  const segments = total > 0
    ? `conic-gradient(#64bd88 0 ${ratio * 100}%, #a855f7 ${ratio * 100}% 100%)`
    : "conic-gradient(#a855f7 0 100%)";
  return <ChartPanel title="Project progress" description="Live approved milestone progress across recent projects" action={<span className="rounded-md border border-emerald-300/15 bg-emerald-300/[.06] px-2 py-1 text-[8px] text-emerald-200">LIVE PROJECT DATA</span>}>
    {error ? <div role="alert" className="grid min-h-[116px] place-items-center px-4 text-center text-[10px] leading-5 text-amber-100">{error}</div> : <div className="flex min-h-[116px] items-center justify-center gap-4 sm:gap-6">
      <div role="img" aria-label={`${percent}% of ${total} milestones approved`} className="relative grid size-[88px] shrink-0 place-items-center rounded-full" style={{ background: segments }}>
        <div className="grid size-[66px] place-items-center rounded-full bg-[#12111d] text-center"><div><p className="text-base font-semibold">{percent}%</p><p className="text-[8px] text-slate-400">approved</p></div></div>
      </div>
      <ul className="space-y-3 text-[10px]">
        {[{ label: "Approved", count: completed, color: "bg-emerald-300" }, { label: "Not approved", count: remaining, color: "bg-fuchsia-400" }, { label: "Projects", count: projects?.length ?? 0, color: "bg-blue-300" }].map(item => <li key={item.label} className="flex items-center gap-2"><span className={`size-2 rounded-full ${item.color}`} /><span className="min-w-[64px] text-slate-300">{item.label}</span><span className="font-medium text-white">{item.count}</span></li>)}
      </ul>
    </div>}
  </ChartPanel>;
}
