import { ActivityPanel } from "@/components/dashboard/dashboard-ui";
import { DashboardLayout, type DashboardNavItem } from "@/components/dashboard/dashboard-layout";
import { LocalLifecycleGovernance } from "@/components/escrow/local-lifecycle-governance";
import { adminDemo } from "@/lib/dashboard-data";

const nav: DashboardNavItem[] = [
  { label:"Overview",href:"/admin/dashboard",icon:"LayoutDashboard" },
  { label:"Lifecycle governance",href:"/admin/dashboard/lifecycle",icon:"Scale" },
];

export default function LocalLifecycleGovernancePage() {
  return <DashboardLayout role="admin" title="Lifecycle governance" description="Review local panel actions for a project." nav={nav} name="Governance" initials="G" stats={adminDemo.stats} pageContent={
    <ActivityPanel title="Local panel case" description="Panel membership and every available action are checked by the authenticated server route.">
      <div className="p-4 sm:p-6"><LocalLifecycleGovernance /></div>
    </ActivityPanel>
  } />;
}
