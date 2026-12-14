"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AlertCircle, Check, Eye, EyeOff, KeyRound, LoaderCircle, Mail } from "lucide-react";
import { Brand } from "@/components/brand";
import { createClient } from "@/lib/supabase/client";

function AuthShell({ title, description, children }: { title: string; description: string; children: React.ReactNode }) {
  return <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#090911] px-4 py-10 text-slate-100">
    <div aria-hidden="true" className="dashboard-dots pointer-events-none absolute inset-0 opacity-70" />
    <div className="relative z-10 w-full max-w-[440px]">
      <div className="mx-auto mb-7 w-fit"><Brand /></div>
      <section className="rounded-2xl border border-white/[.09] bg-[#10101a] p-6 shadow-[0_22px_80px_rgba(0,0,0,.45)] sm:p-8">
        <div className="mb-6 text-center"><span className="mx-auto grid size-11 place-items-center rounded-xl border border-violet-300/15 bg-violet-300/[.08] text-violet-200"><KeyRound size={18} /></span><h1 className="mt-4 text-2xl font-semibold tracking-tight">{title}</h1><p className="mt-2 text-sm text-slate-400">{description}</p></div>
        {children}
      </section>
    </div>
  </main>;
}

export function ForgotPasswordForm({ configured }: { configured: boolean }) {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSent(false);
    const normalizedEmail = email.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(normalizedEmail)) {
      setError("Enter a valid email address.");
      return;
    }
    if (!configured) {
      setError("Password recovery is not configured right now. Please contact support.");
      return;
    }

    setLoading(true);
    try {
      const redirectTo = `${window.location.origin}/auth/callback?flow=recovery`;
      const { error: requestError } = await createClient().auth.resetPasswordForEmail(normalizedEmail, { redirectTo });
      if (requestError) throw requestError;
      // Keep the response generic so the page does not disclose whether an account exists.
      setSent(true);
    } catch {
      setError("We couldn’t send a reset link right now. Check the address and try again shortly.");
    } finally {
      setLoading(false);
    }
  }

  return <AuthShell title="Reset your password" description="Enter the email address on your ProofFlow account.">
    {error && <p role="alert" className="mb-4 flex items-start gap-2 rounded-xl border border-rose-300/15 bg-rose-300/[.06] p-3 text-xs leading-5 text-rose-100"><AlertCircle size={15} className="mt-0.5 shrink-0" />{error}</p>}
    {sent && <p role="status" className="mb-4 rounded-xl border border-emerald-300/15 bg-emerald-300/[.05] p-3 text-xs leading-5 text-emerald-100">If an account matches that email, a password reset link is on its way. Check your inbox.</p>}
    <form onSubmit={submit} className="space-y-4" noValidate>
      <label className="block text-xs font-medium text-slate-300">Email address<input autoComplete="email" type="email" value={email} onChange={event => setEmail(event.target.value)} className="auth-input mt-2" placeholder="you@example.com" maxLength={254} /></label>
      <button type="submit" disabled={!configured || loading} className="metro-button-primary flex h-11 w-full items-center justify-center gap-2 rounded-xl text-sm font-semibold text-[#140c20] transition disabled:cursor-not-allowed disabled:opacity-50">{loading ? <LoaderCircle size={15} className="animate-spin" /> : <Mail size={15} />}Send reset link</button>
    </form>
    <p className="mt-6 text-center text-xs text-slate-500"><Link href="/login" className="font-medium text-violet-300 transition hover:text-violet-200">Back to sign in</Link></p>
  </AuthShell>;
}

export function ResetPasswordForm({ configured }: { configured: boolean }) {
  const [status, setStatus] = useState<"checking" | "ready" | "invalid" | "success">("checking");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    async function verifyRecoverySession() {
      if (!configured || new URLSearchParams(window.location.search).get("recovery") !== "1") {
        setStatus("invalid");
        return;
      }
      try {
        const { data, error: sessionError } = await createClient().auth.getUser();
        if (active) setStatus(!sessionError && data.user ? "ready" : "invalid");
      } catch {
        if (active) setStatus("invalid");
      }
    }
    void verifyRecoverySession();
    return () => { active = false; };
  }, [configured]);

  const strength = [password.length >= 8, /[a-z]/.test(password) && /[A-Z]/.test(password), /\d/.test(password), /[^A-Za-z0-9]/.test(password)].filter(Boolean).length;
  const strengthLabel = strength < 2 ? "Weak" : strength < 4 ? "Good" : "Strong";

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (password.length < 8) { setError("Use a password with at least 8 characters."); return; }
    if (password !== confirmation) { setError("The passwords do not match."); return; }
    setLoading(true);
    try {
      const supabase = createClient();
      const { error: updateError } = await supabase.auth.updateUser({ password });
      if (updateError) throw updateError;
      setStatus("success");
      await supabase.auth.signOut({ scope: "local" }).catch(() => undefined);
    } catch {
      setError("We couldn’t update your password. This reset link may have expired; request a new one and try again.");
    } finally {
      setLoading(false);
    }
  }

  if (status === "checking") return <AuthShell title="Checking reset link" description="Verifying your secure password reset session."><div className="flex justify-center py-3 text-violet-200"><LoaderCircle size={19} className="animate-spin" /></div></AuthShell>;
  if (status === "invalid") return <AuthShell title="Reset link unavailable" description="This password reset link is missing, expired, or has already been used."><p className="text-center text-sm text-slate-400">Request a fresh link to continue.</p><Link href="/forgot-password" className="metro-button-primary mt-5 flex h-11 w-full items-center justify-center rounded-xl text-sm font-semibold text-[#140c20]">Request a new link</Link><p className="mt-4 text-center text-xs"><Link href="/login" className="text-violet-300 hover:text-violet-200">Back to sign in</Link></p></AuthShell>;
  if (status === "success") return <AuthShell title="Password updated" description="Your ProofFlow password has been changed."><p role="status" className="flex items-center justify-center gap-2 rounded-xl border border-emerald-300/15 bg-emerald-300/[.05] p-3 text-sm text-emerald-100"><Check size={16} />You can now sign in with your new password.</p><Link href="/login" className="metro-button-primary mt-5 flex h-11 w-full items-center justify-center rounded-xl text-sm font-semibold text-[#140c20]">Continue to sign in</Link></AuthShell>;

  return <AuthShell title="Choose a new password" description="Use at least 8 characters for your ProofFlow account.">
    {error && <p role="alert" className="mb-4 flex items-start gap-2 rounded-xl border border-rose-300/15 bg-rose-300/[.06] p-3 text-xs leading-5 text-rose-100"><AlertCircle size={15} className="mt-0.5 shrink-0" />{error}</p>}
    <form onSubmit={submit} className="space-y-4" noValidate>
      <div><label htmlFor="new-password" className="block text-xs font-medium text-slate-300">New password</label><div className="relative mt-2"><input id="new-password" autoComplete="new-password" type={showPassword ? "text" : "password"} value={password} onChange={event => setPassword(event.target.value)} className="auth-input pr-11" minLength={8} /><button type="button" aria-label={showPassword ? "Hide password" : "Show password"} onClick={() => setShowPassword(value => !value)} className="absolute inset-y-0 right-0 grid w-11 place-items-center text-slate-500 hover:text-violet-200">{showPassword ? <EyeOff size={15} /> : <Eye size={15} />}</button></div></div>
      <div aria-live="polite"><div className="mb-1 flex justify-between text-[11px] text-slate-500"><span>Password strength</span><span className={strength >= 3 ? "text-emerald-300" : ""}>{password ? strengthLabel : "Add a password"}</span></div><div className="grid grid-cols-4 gap-1" aria-hidden="true">{[0, 1, 2, 3].map(index => <span key={index} className={`h-1 rounded-full ${strength > index ? strength >= 3 ? "bg-emerald-400" : "bg-violet-400" : "bg-white/10"}`} />)}</div><p className="mt-1 text-[10px] text-slate-600">Use at least 8 characters. A mix of cases, numbers, and symbols makes it stronger.</p></div>
      <label className="block text-xs font-medium text-slate-300">Confirm new password<input autoComplete="new-password" type={showPassword ? "text" : "password"} value={confirmation} onChange={event => setConfirmation(event.target.value)} className="auth-input mt-2" /></label>
      <button type="submit" disabled={loading} className="metro-button-primary flex h-11 w-full items-center justify-center gap-2 rounded-xl text-sm font-semibold text-[#140c20] transition disabled:cursor-not-allowed disabled:opacity-50">{loading && <LoaderCircle size={15} className="animate-spin" />}Update password</button>
    </form>
  </AuthShell>;
}
