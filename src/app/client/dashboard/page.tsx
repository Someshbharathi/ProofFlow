import Link from "next/link";
import { ArrowRight, Bell, ChevronRight } from "lucide-react";
import { ActivityPanel, EmptyState, TransactionList } from "@/components/dashboard/dashboard-ui";
import { DashboardLayout, type DashboardNavItem } from "@/components/dashboard/dashboard-layout";
import { ProjectProgressOverview } from "@/components/dashboard/charts";
import { ClientDashboardWorkflow } from "@/components/projects/workflow-lists";
import { ClientMilestoneReviewList } from "@/components/projects/milestone-execution";
import { formatLamports, loadParticipantFinance } from "@/lib/dashboard-finance";
import { loadClientDashboardProjects } from "@/lib/projects";
import { loadClientInvitations, loadClientMemberships, loadClientMilestoneReviews } from "@/lib/workflows";

const nav: DashboardNavItem[] = [
  { label: "Overview", href: "/client/dashboard", icon: "LayoutDashboard" },
  { label: "My Projects", href: "/client/dashboard/my-projects", icon: "FolderKanban" },
  { label: "Create Project", href: "/client/dashboard/create-project", icon: "Plus" },
  { label: "Applications", href: "/client/dashboard/applications", icon: "FileCheck2" },
  { label: "Invitations", href: "/client/dashboard/invitations", icon: "Bell" },
  { label: "Milestones", href: "/client/dashboard/milestones", icon: "Milestone" },
  { label: "Escrow Wallet", href: "/client/dashboard/escrow-wallet", icon: "Wallet" },
  { label: "Transactions", href: "/client/dashboard/transactions", icon: "ReceiptText" },
  { label: "AI Assistant", href: "/client/dashboard/ai-assistant", icon: "Bot" },
  { label: "Settings", href: "/client/dashboard/settings", icon: "Settings2" },
];

export const dynamic = "force-dynamic";

export default async function ClientDashboard() {
  const [projectData, invitationData, membershipData, reviewData, financeData] = await Promise.all([
    loadClientDashboardProjects(), loadClientInvitations(), loadClientMemberships(), loadClientMilestoneReviews(), loadParticipantFinance("client"),
  ]);
  const finance = financeData.data;
  const stats = [
    { label: "Finalized deposits", value: finance ? formatLamports(finance.deposited) : "—", unit: "SOL", delta: "Verified local escrow receipts", icon: "WalletCards" },
    { label: "Principal held", value: finance ? formatLamports(finance.held) : "—", unit: "SOL", delta: "Unsettled finalized principal", icon: "LockKeyhole" },
    { label: "Paid to freelancers", value: finance ? formatLamports(finance.paidToFreelancers) : "—", unit: "SOL", delta: "Finalized releases and settlements", icon: "Check", tone: "green" },
    { label: "Active projects", value: projectData.activeCount === null ? "—" : String(projectData.activeCount), unit: "projects", delta: "Live Supabase project count", icon: "Layers" },
  ];
  const workflowError = invitationData.error || membershipData.error;
  const approved = projectData.projects?.flatMap(project => project.project_milestones).filter(milestone => milestone.status === "approved").length ?? 0;
  const awaitingReviewProjects = new Set((reviewData.data ?? []).map(review => review.project_id)).size;
  return <DashboardLayout role="client" title="Welcome back, Somesh! 👋" description="Escrow totals include only participant-visible receipts reconciled from finalized local-chain state." nav={nav} name="Somesh" initials="S" stats={stats} dataLabel={financeData.error ? "RECEIPTS UNAVAILABLE" : "LIVE WORKFLOW + RECEIPTS"}
    middleLeft={<ProjectProgressOverview projects={projectData.projects} error={projectData.error} />}
    middleRight={<ActivityPanel title="Milestone reviews" description={`${awaitingReviewProjects} project(s) awaiting review · ${approved} milestone(s) approved`} action={<Link href="/client/dashboard/milestones" className="text-[9px] text-violet-200 hover:text-white">All reviews <ArrowRight aria-hidden="true" className="ml-1 inline" size={12} /></Link>}><ClientMilestoneReviewList reviews={reviewData.data ?? []} error={reviewData.error} /></ActivityPanel>}
    bottomLeft={<ActivityPanel title="Recent finalized transactions" description="Participant-visible, chain-reconciled events" action={<Link href="/client/dashboard/transactions" className="text-[9px] text-violet-200 hover:text-white">View all <ChevronRight aria-hidden="true" className="inline" size={12} /></Link>}>{financeData.error ? <p role="alert" className="p-4 text-[10px] text-amber-100">{financeData.error}</p> : finance?.events.length ? <TransactionList transactions={finance.events} /> : <EmptyState title="No finalized escrow activity" copy="Milestone approvals do not count as payments until finalized chain receipts are reconciled." />}</ActivityPanel>}
    bottomRight={<ActivityPanel title="Projects & relationships" description="Live project, invitation and assignment records" action={<Link href="/client/dashboard/invitations" className="inline-flex items-center gap-1 text-[9px] text-violet-200 hover:text-white">Invitations <Bell aria-hidden="true" size={11} /></Link>}><ClientDashboardWorkflow projects={projectData.projects ?? []} invitations={invitationData.data ?? []} assignments={membershipData.data ?? []} error={workflowError} /></ActivityPanel>}
  />;
}
