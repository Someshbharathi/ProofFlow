import { createClient } from "@/lib/supabase/server";
import type { ProjectRecord } from "@/lib/projects";

export type ClientApplication = {
  application_id: string; project_id: string; project_title: string; freelancer_id: string;
  freelancer_name: string; freelancer_avatar_url: string | null; proposal: string;
  proposed_budget: number | string | null; estimated_completion_date: string | null;
  application_status: "pending" | "accepted" | "rejected" | "withdrawn";
  project_status: string; applied_at: string; assigned: boolean;
};

export type ClientInvitation = {
  invitation_id: string; project_id: string; project_title: string; freelancer_id: string;
  freelancer_name: string; freelancer_avatar_url: string | null; message: string | null;
  invitation_status: "pending" | "accepted" | "declined" | "cancelled"; invited_at: string;
};

export type ClientMembership = {
  membership_id: string; project_id: string; project_title: string; freelancer_id: string;
  freelancer_name: string; freelancer_avatar_url: string | null;
  membership_status: "active" | "completed" | "cancelled"; assigned_at: string;
};

export type EligibleFreelancer = {
  freelancer_id: string; full_name: string; avatar_url: string | null;
  has_pending_application: boolean; has_pending_invitation: boolean; assigned_to_project: boolean;
};

export type FreelancerApplication = {
  application_id: string; project_id: string; project_title: string; proposal: string;
  proposed_budget: number | string | null; estimated_completion_date: string | null;
  application_status: "pending" | "accepted" | "rejected" | "withdrawn"; applied_at: string;
};

export type FreelancerInvitation = {
  invitation_id: string; project_id: string; project_title: string; project_description: string;
  project_budget: number | string; project_deadline: string; project_skills: string[];
  client_name: string; invitation_message: string | null;
  invitation_status: "pending" | "accepted" | "declined" | "cancelled"; invited_at: string;
};

export type FreelancerMembership = {
  id: string; project_id: string; status: "active" | "completed" | "cancelled";
  created_at: string; project: ProjectRecord;
};

export type MilestoneFile = { id: string; object_path: string; file_name: string; content_type: string; file_size: number };
export type MilestoneSubmission = {
  id: string; milestone_id: string; project_id: string; freelancer_id: string; note: string;
  external_url: string | null; version_number: number; status: "submitted" | "revision_requested" | "approved";
  review_feedback: string | null; reviewed_at: string | null; submitted_at: string; files: MilestoneFile[];
};
export type MilestoneWork = {
  id: string; project_id: string; title: string; description: string; amount: number | string;
  due_date: string; sequence_number: number; status: "pending" | "in_progress" | "submitted" | "revision_requested" | "approved";
  started_at: string | null; project_title: string; submissions: MilestoneSubmission[];
};
export type ClientMilestoneReview = MilestoneSubmission & {
  milestone: { id: string; title: string; due_date: string; amount: number | string; sequence_number: number; status: string };
  project: { id: string; title: string };
  history?: MilestoneSubmission[];
};

export async function loadMyMilestoneWork() {
  const supabase = await createClient();
  if (!supabase) return { data: null as MilestoneWork[] | null, error: "Supabase is not configured." };
  const { data, error } = await supabase.from("project_memberships")
    .select("project_id,project:projects!inner(id,title,project_milestones(id,project_id,title,description,amount,due_date,sequence_number,status,started_at,milestone_submissions(id,milestone_id,project_id,freelancer_id,note,external_url,version_number,status,review_feedback,reviewed_at,submitted_at,files:milestone_submission_files(id,object_path,file_name,content_type,file_size))))")
    .eq("status", "active").order("created_at", { ascending: false }).limit(200);
  if (error) return { data: null, error: `Milestone work could not be loaded (${error.code}): ${error.message}` };
  const work: MilestoneWork[] = [];
  for (const row of (data ?? []) as unknown as Array<{ project: { id: string; title: string; project_milestones: Array<Omit<MilestoneWork, "project_title">> } }>) {
    for (const milestone of row.project.project_milestones ?? []) work.push({ ...milestone, project_title: row.project.title, submissions: milestone.submissions ?? [] });
  }
  return { data: work, error: null };
}

export async function loadClientMilestoneReviews() {
  const supabase = await createClient();
  if (!supabase) return { data: null as ClientMilestoneReview[] | null, error: "Supabase is not configured." };
  const { data, error } = await supabase.from("milestone_submissions")
    .select("id,milestone_id,project_id,freelancer_id,note,external_url,version_number,status,review_feedback,reviewed_at,submitted_at,files:milestone_submission_files(id,object_path,file_name,content_type,file_size),milestone:project_milestones!inner(id,title,due_date,amount,sequence_number,status),project:projects!inner(id,title)")
    .eq("status", "submitted").order("submitted_at", { ascending: false }).limit(200);
  if (error) return { data: null, error: `Milestone reviews could not be loaded (${error.code}): ${error.message}` };
  const reviews = (data ?? []) as unknown as ClientMilestoneReview[];
  if (!reviews.length) return { data: reviews, error: null };
  const milestoneIds = [...new Set(reviews.map(review => review.milestone_id))];
  const historyResult = await supabase.from("milestone_submissions")
    .select("id,milestone_id,project_id,freelancer_id,note,external_url,version_number,status,review_feedback,reviewed_at,submitted_at,files:milestone_submission_files(id,object_path,file_name,content_type,file_size)")
    .in("milestone_id", milestoneIds).order("version_number", { ascending: false }).limit(1000);
  if (historyResult.error) return { data: null, error: `Submission history could not be loaded (${historyResult.error.code}): ${historyResult.error.message}` };
  const history = (historyResult.data ?? []) as unknown as MilestoneSubmission[];
  return { data: reviews.map(review => ({ ...review, history: history.filter(version => version.milestone_id === review.milestone_id) })), error: null };
}

async function runRpc<T>(name: string) {
  const supabase = await createClient();
  if (!supabase) return { data: null as T | null, error: "Supabase is not configured." };
  const { data, error } = await supabase.rpc(name);
  if (error) return { data: null as T | null, error: `Could not load workflow data (${error.code}): ${error.message}` };
  return { data: data as T, error: null };
}

export async function loadClientApplications() {
  return runRpc<ClientApplication[]>("list_client_applications");
}

export async function loadClientInvitations() {
  return runRpc<ClientInvitation[]>("list_client_invitations");
}

export async function loadClientMemberships() {
  return runRpc<ClientMembership[]>("list_client_memberships");
}

export async function loadEligibleFreelancers(projectId: string) {
  const supabase = await createClient();
  if (!supabase) return { data: null as EligibleFreelancer[] | null, error: "Supabase is not configured." };
  const { data, error } = await supabase.rpc("list_eligible_freelancers", { p_project_id: projectId });
  if (error) return { data: null, error: `Eligible freelancers could not be loaded (${error.code}): ${error.message}` };
  return { data: data as EligibleFreelancer[], error: null };
}

export async function loadMyApplications() {
  return runRpc<FreelancerApplication[]>("list_my_applications");
}

export async function loadMyInvitations() {
  return runRpc<FreelancerInvitation[]>("list_my_invitations");
}

export async function loadMyMemberships() {
  const supabase = await createClient();
  if (!supabase) return { data: null as FreelancerMembership[] | null, error: "Supabase is not configured." };
  const projectSelection = "id,title,description,budget_amount,budget_currency,deadline,required_skills,status,created_at,updated_at,project_milestones(id,title,description,amount,currency,due_date,sequence_number,status)";
  const { data, error } = await supabase.from("project_memberships")
    .select(`id,project_id,status,created_at,project:projects(${projectSelection})`)
    .in("status", ["active", "completed"])
    .order("created_at", { ascending: false }).limit(200);
  if (error) return { data: null, error: `Assigned projects could not be loaded (${error.code}): ${error.message}` };
  return { data: (data ?? []) as unknown as FreelancerMembership[], error: null };
}
