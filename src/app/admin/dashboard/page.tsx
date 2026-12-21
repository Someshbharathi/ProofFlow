import Link from "next/link";
import { ActivityPanel } from "@/components/dashboard/dashboard-ui";
import { DashboardLayout, type DashboardNavItem } from "@/components/dashboard/dashboard-layout";
import { loadAdminDashboardSummary } from "@/lib/admin-dashboard";

const nav: DashboardNavItem[] = [
  { label: "Overview", href: "/admin/dashboard", icon: "LayoutDashboard" },
  { label: "Users", href: "/admin/dashboard/users", icon: "Users" },
  { label: "Projects", href: "/admin/dashboard/projects", icon: "FolderKanban" },
  { label: "Escrow Monitoring", href: "/admin/dashboard/escrow-monitoring", icon: "Shield" },
  { label: "Transactions", href: "/admin/dashboard/transactions", icon: "ReceiptText" },
  { label: "Disputes", href: "/admin/dashboard/disputes", icon: "Scale" },
  { label: "Lifecycle governance", href: "/admin/dashboard/lifecycle", icon: "Shield" },
  { label: "Analytics", href: "/admin/dashboard/analytics", icon: "ChartNoAxesCombined" },
  { label: "Settings", href: "/admin/dashboard/settings", icon: "Settings2" },
];

export default async function AdminDashboard() {
  const summary = await loadAdminDashboardSummary();
  const data = summary.data;
  const stats = [
    { label: "Projects", value: data ? String(data.totalProjects) : "—", unit: "projects", delta: "RLS-visible project records", icon: "Layers" },
    { label: "Open", value: data ? String(data.openProjects) : "—", unit: "projects", delta: "Projects accepting applications", icon: "FolderKanban" },
    { label: "In progress", value: data ? String(data.activeProjects) : "—", unit: "projects", delta: "Assigned active projects", icon: "Activity" },
    { label: "Completed", value: data ? String(data.completedProjects) : "—", unit: "projects", delta: "Completed project records", icon: "Check", tone: "green" },
  ];

  return <DashboardLayout role="admin" title="Platform Overview" description="Live project counts are available to confirmed admins. Participant receipts and payout details remain private." nav={nav} name="Admin" initials="A" stats={stats} dataLabel={summary.error ? "PROJECT DATA UNAVAILABLE" : "LIVE PROJECT DATA"}
    middleLeft={<ActivityPanel title="Project workflow" description="RLS-visible project counts by status">{summary.error ? <p role="alert" className="p-4 text-[10px] text-amber-100">{summary.error}</p> : <ul className="divide-y divide-white/[.055] p-4 text-[10px]">{[
      ["Open", data?.openProjects ?? 0], ["In progress", data?.activeProjects ?? 0], ["Completed", data?.completedProjects ?? 0],
    ].map(([label, count]) => <li key={String(label)} className="flex justify-between gap-3 py-2 first:pt-0 last:pb-0"><span className="text-slate-400">{label}</span><span className="font-medium text-slate-100">{count}</span></li>)}</ul>}</ActivityPanel>}
    middleRight={<ActivityPanel title="Financial visibility" description="Financial records are restricted to escrow participants"><div className="p-4 text-[10px] leading-5 text-slate-400"><p>There are no platform-wide balance or payout totals in this view. Escrow receipts remain visible to their recorded Client and Freelancer, and only finalized chain state is counted as settlement.</p><p className="mt-2 text-slate-300">Administrator access does not authorize transfers, refunds, arbitration decisions or account recovery.</p></div></ActivityPanel>}
    bottomLeft={<ActivityPanel title="Transaction access" description="Participant-only finalized receipt history"><div className="p-4 text-[10px] leading-5 text-slate-400">Transaction details are available in each participant’s own dashboard. This admin view does not read or aggregate private receipt rows.</div></ActivityPanel>}
    bottomRight={<ActivityPanel title="Arbitration authority" description="On-chain panel members decide cases under agreement terms"><div className="p-4 text-[10px] leading-5 text-slate-400"><p>Disputes and awards are resolved by the registered arbitration panel. An admin cannot override quorum or move escrow principal.</p><Link href="/admin/dashboard/lifecycle" className="mt-3 inline-flex min-h-10 items-center rounded-lg border border-violet-300/15 bg-violet-300/[.06] px-3 text-violet-200 transition hover:bg-violet-300/[.12]">Open lifecycle governance</Link></div></ActivityPanel>}
  />;
}
