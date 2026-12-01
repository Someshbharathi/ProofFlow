import Link from "next/link";
import { ArrowRight, Bell, FileCheck2 } from "lucide-react";
import { ActivityPanel } from "@/components/dashboard/dashboard-ui";
import { DashboardLayout, type DashboardNavItem } from "@/components/dashboard/dashboard-layout";
import { EarningsChart } from "@/components/dashboard/charts";
import { FreelancerDashboardWorkflow, FreelancerMembershipsList } from "@/components/projects/workflow-lists";
import { FreelancerMilestoneDeadlines } from "@/components/projects/milestone-execution";
import { freelancerDemo } from "@/lib/dashboard-data";
import { loadMyApplications, loadMyInvitations, loadMyMemberships, loadMyMilestoneWork } from "@/lib/workflows";

const nav: DashboardNavItem[] = [
  { label: "Overview", href: "/freelancer/dashboard", icon: "LayoutDashboard" },
  { label: "Explore Projects", href: "/freelancer/dashboard/explore-projects", icon: "Compass" },
  { label: "My Projects", href: "/freelancer/dashboard/my-projects", icon: "FolderKanban" },
  { label: "Applications", href: "/freelancer/dashboard/applications", icon: "FileCheck2" },
  { label: "Invitations", href: "/freelancer/dashboard/invitations", icon: "Bell" },
  { label: "Milestones", href: "/freelancer/dashboard/milestones", icon: "Milestone" },
  { label: "Submissions", href: "/freelancer/dashboard/submissions", icon: "FileCheck2" },
  { label: "Earnings", href: "/freelancer/dashboard/earnings", icon: "Wallet" },
  { label: "Transactions", href: "/freelancer/dashboard/transactions", icon: "ReceiptText" },
  { label: "AI Assistant", href: "/freelancer/dashboard/ai-assistant", icon: "Bot" },
  { label: "Settings", href: "/freelancer/dashboard/settings", icon: "Settings2" },
];

export const dynamic = "force-dynamic";

export default async function FreelancerDashboard() {
  const [membershipData, applicationData, invitationData, milestoneData] = await Promise.all([
    loadMyMemberships(), loadMyApplications(), loadMyInvitations(), loadMyMilestoneWork(),
  ]);
  const completedMilestones = milestoneData.data?.filter(item => item.status === "approved").length;
  const stats = freelancerDemo.stats.map(stat => stat.label === "Active Projects"
    ? { ...stat, value: membershipData.data ? String(membershipData.data.filter(item => item.status === "active").length) : "—", delta: "Live assigned memberships" }
    : stat.label === "Completed Milestones" && completedMilestones !== undefined
      ? { ...stat, value: String(completedMilestones), delta: "Live Client-approved milestones" }
      : stat);
  const workflowError = applicationData.error || invitationData.error;
  return <DashboardLayout role="freelancer" title="Welcome back, Somesh! 👋" description="Assignments and application workflows are live; earnings and deadline examples are demo data." nav={nav} name="Somesh" initials="S" stats={stats} dataLabel="LIVE WORKFLOW · DEMO EARNINGS"
    middleLeft={<EarningsChart />}
    middleRight={<ActivityPanel title="Upcoming deadlines" description="Live assigned milestone deadlines" action={<Link href="/freelancer/dashboard/milestones" className="text-[9px] text-violet-200 hover:text-white">Milestones <ArrowRight aria-hidden="true" className="ml-1 inline" size={12} /></Link>}><FreelancerMilestoneDeadlines milestones={milestoneData.data ?? []} error={milestoneData.error} /></ActivityPanel>}
    bottomLeft={<ActivityPanel title="My projects" description="Only active or completed membership assignments" action={<Link href="/freelancer/dashboard/my-projects" className="text-[9px] text-violet-200 hover:text-white">All projects <ArrowRight aria-hidden="true" className="ml-1 inline" size={11} /></Link>}><FreelancerMembershipsList memberships={membershipData.data ?? []} error={membershipData.error} /></ActivityPanel>}
    bottomRight={<ActivityPanel title="Applications & invitations" description="Live account-specific workflow status" action={<div className="flex gap-2"><Link href="/freelancer/dashboard/applications" aria-label="Applications" className="text-violet-200 hover:text-white"><FileCheck2 size={12} /></Link><Link href="/freelancer/dashboard/invitations" aria-label="Invitations" className="text-violet-200 hover:text-white"><Bell size={12} /></Link></div>}><FreelancerDashboardWorkflow applications={applicationData.data ?? []} invitations={invitationData.data ?? []} error={workflowError} /></ActivityPanel>}
  />;
}
