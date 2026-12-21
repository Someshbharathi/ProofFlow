import { ActivityPanel, TransactionList } from "@/components/dashboard/dashboard-ui";
import { DashboardLayout, type DashboardNavItem } from "@/components/dashboard/dashboard-layout";
import { loadParticipantFinance, type FinanceRole } from "@/lib/dashboard-finance";

const baseNav: Record<FinanceRole, DashboardNavItem[]> = {
  client: [
    { label: "Overview", href: "/client/dashboard", icon: "LayoutDashboard" },
    { label: "My Projects", href: "/client/dashboard/my-projects", icon: "FolderKanban" },
    { label: "Applications", href: "/client/dashboard/applications", icon: "FileCheck2" },
    { label: "Invitations", href: "/client/dashboard/invitations", icon: "Bell" },
    { label: "Milestones", href: "/client/dashboard/milestones", icon: "Milestone" },
    { label: "Transactions", href: "/client/dashboard/transactions", icon: "ReceiptText" },
    { label: "Settings", href: "/client/dashboard/settings", icon: "Settings2" },
  ],
  freelancer: [
    { label: "Overview", href: "/freelancer/dashboard", icon: "LayoutDashboard" },
    { label: "Explore Projects", href: "/freelancer/dashboard/explore-projects", icon: "Compass" },
    { label: "My Projects", href: "/freelancer/dashboard/my-projects", icon: "FolderKanban" },
    { label: "Applications", href: "/freelancer/dashboard/applications", icon: "FileCheck2" },
    { label: "Invitations", href: "/freelancer/dashboard/invitations", icon: "Bell" },
    { label: "Milestones", href: "/freelancer/dashboard/milestones", icon: "Milestone" },
    { label: "Transactions", href: "/freelancer/dashboard/transactions", icon: "ReceiptText" },
    { label: "Settings", href: "/freelancer/dashboard/settings", icon: "Settings2" },
  ],
};

export async function ParticipantTransactionsPage({ role }: { role: FinanceRole }) {
  const result = await loadParticipantFinance(role);
  const title = role === "client" ? "Finalized escrow transactions" : "Finalized payments";
  return <DashboardLayout
    role={role}
    title={title}
    description="Only receipts reconciled from finalized local-chain state are shown."
    nav={baseNav[role]}
    name="Member"
    initials="M"
    dataLabel={result.error ? "RECEIPTS UNAVAILABLE" : "FINALIZED LOCAL RECEIPTS"}
    pageContent={<ActivityPanel title={title} description="Participant-visible verified receipt events">
      {result.error ? <p role="alert" className="p-4 text-[10px] leading-5 text-amber-100">{result.error}</p> : <TransactionList transactions={result.data?.events ?? []} />}
    </ActivityPanel>}
  />;
}
