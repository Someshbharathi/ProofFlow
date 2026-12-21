import { redirect } from "next/navigation";
import { dashboardPath } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function DashboardRedirect() {
  const supabase = await createClient();
  if (!supabase) redirect("/login?error=auth_not_configured");
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: profile } = await supabase.from("profiles").select("role,role_confirmed").eq("id", user.id).maybeSingle();
  if (!profile?.role_confirmed) redirect("/login?error=profile_unavailable");
  redirect(dashboardPath(profile.role));
}
