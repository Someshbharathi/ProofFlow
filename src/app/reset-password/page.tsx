import { ResetPasswordForm } from "@/components/auth/password-recovery-forms";
import { getSupabaseConfig } from "@/lib/supabase/config";

export const dynamic = "force-dynamic";

export default function ResetPasswordPage() {
  return <ResetPasswordForm configured={Boolean(getSupabaseConfig())} />;
}
