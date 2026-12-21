import { createClient } from "@/lib/supabase/server";

export type AdminDashboardSummary = {
  totalProjects: number;
  openProjects: number;
  activeProjects: number;
  completedProjects: number;
};

export async function loadAdminDashboardSummary(): Promise<{ data: AdminDashboardSummary | null; error: string | null }> {
  const supabase = await createClient();
  if (!supabase) return { data: null, error: "Admin project summaries are unavailable." };
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return { data: null, error: "Sign in to view the admin overview." };
  const { data: profile, error: profileError } = await supabase.from("profiles")
    .select("role,role_confirmed").eq("id", user.id).maybeSingle();
  if (profileError || profile?.role !== "admin" || !profile.role_confirmed) {
    return { data: null, error: "Confirmed admin access is required for the platform overview." };
  }

  const count = (status?: string) => {
    let query = supabase.from("projects").select("id", { count: "exact", head: true });
    if (status) query = query.eq("status", status);
    return query;
  };
  const [total, open, active, completed] = await Promise.all([
    count(), count("open"), count("in_progress"), count("completed"),
  ]);
  if ([total, open, active, completed].some(result => result.error)) {
    return { data: null, error: "Project summary data could not be loaded." };
  }
  return {
    data: {
      totalProjects: total.count ?? 0,
      openProjects: open.count ?? 0,
      activeProjects: active.count ?? 0,
      completedProjects: completed.count ?? 0,
    },
    error: null,
  };
}
