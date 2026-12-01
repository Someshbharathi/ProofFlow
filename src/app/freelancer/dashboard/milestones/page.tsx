import { ActivityPanel } from "@/components/dashboard/dashboard-ui";
import { FreelancerMilestoneList } from "@/components/projects/milestone-execution";
import { ProjectWorkspace } from "@/components/projects/project-workspace";
import { loadMyMilestoneWork } from "@/lib/workflows";

export const dynamic = "force-dynamic";

export default async function FreelancerMilestonesPage() {
  const result = await loadMyMilestoneWork();
  return <ProjectWorkspace role="freelancer" title="Milestone work" description="Track assigned milestones, submit deliverables and respond to Client feedback." backHref="/freelancer/dashboard/my-projects" dataLabel="LIVE MILESTONE DATA">
    <ActivityPanel title="Your assigned milestones" description="Live milestone status · allocations are not funded"><FreelancerMilestoneList milestones={result.data ?? []} error={result.error} /></ActivityPanel>
  </ProjectWorkspace>;
}
