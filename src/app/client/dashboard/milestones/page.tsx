import { ActivityPanel } from "@/components/dashboard/dashboard-ui";
import { ClientMilestoneReviewList } from "@/components/projects/milestone-execution";
import { ProjectWorkspace } from "@/components/projects/project-workspace";
import { loadClientMilestoneReviews } from "@/lib/workflows";

export const dynamic = "force-dynamic";

export default async function ClientMilestonesPage() {
  const result = await loadClientMilestoneReviews();
  return <ProjectWorkspace role="client" title="Milestone review" description="Review assigned Freelancer deliverables and record approval or revision feedback." backHref="/client/dashboard" dataLabel="LIVE MILESTONE DATA">
    <ActivityPanel title="Submitted deliverables" description="Live submissions on your assigned projects"><ClientMilestoneReviewList reviews={result.data ?? []} error={result.error} /></ActivityPanel>
  </ProjectWorkspace>;
}
