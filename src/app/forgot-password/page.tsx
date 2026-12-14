import { ForgotPasswordForm } from "@/components/auth/password-recovery-forms";
import { getSupabaseConfig } from "@/lib/supabase/config";

export const dynamic = "force-dynamic";

export default function ForgotPasswordPage() {
  return <ForgotPasswordForm configured={Boolean(getSupabaseConfig())} />;
}
