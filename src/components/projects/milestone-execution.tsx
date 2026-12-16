"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Clock3, ExternalLink, FileUp, LoaderCircle, RotateCcw, ShieldCheck, Play } from "lucide-react";
import { EmptyState, StatusBadge } from "@/components/dashboard/dashboard-ui";
import { formatProjectDate, formatSol } from "@/components/projects/project-widgets";
import { createClient } from "@/lib/supabase/client";
import type { ClientMilestoneReview, MilestoneWork } from "@/lib/workflows";

const bucket = "milestone-deliverables";
const maxFileSize = 20 * 1024 * 1024;
const allowedTypes = new Set(["application/pdf", "image/jpeg", "image/png", "image/gif", "image/webp", "application/zip", "application/x-zip-compressed"]);

function ErrorText({ children }: { children: string }) { return <p role="alert" className="rounded-lg border border-rose-300/15 bg-rose-300/[.06] px-3 py-2 text-[9px] leading-4 text-rose-100">{children}</p>; }
function Panel({ children }: { children: React.ReactNode }) { return <article className="rounded-xl border border-white/[.075] bg-gradient-to-br from-[#12111d] to-[#0e0f17] p-4 transition duration-200 hover:border-violet-300/20 sm:p-5">{children}</article>; }
function workflowErrorMessage(code: string, fallback: string) {
  if (code === "42501") return "You do not have permission for this milestone action. Confirm your project assignment and refresh the page.";
  if (code === "23505") return "This action was already recorded. Refresh the page to see the current milestone status.";
  if (code === "23503") return "The project or milestone is no longer available. Refresh the page and try again.";
  if (code === "23514") return "The milestone is not in a state that allows this action. Refresh the page and check its status.";
  return fallback;
}

function SignedFileLink({ path, name }: { path: string; name: string }) {
  const [error, setError] = useState("");
  async function openFile() {
    setError("");
    const { data, error: signError } = await createClient().storage.from(bucket).createSignedUrl(path, 60);
    if (signError || !data?.signedUrl) { setError("File could not be opened. Check your project access and try again."); return; }
    window.open(data.signedUrl, "_blank", "noopener,noreferrer");
  }
  return <span className="inline-flex flex-col"><button type="button" onClick={() => void openFile()} className="inline-flex items-center gap-1.5 rounded-lg border border-white/[.08] px-2.5 py-1.5 text-[9px] text-slate-300 transition hover:border-violet-300/25 hover:text-white"><ExternalLink size={11} />{name}</button>{error && <span role="alert" className="mt-1 text-[8px] text-rose-200">{error}</span>}</span>;
}

function SubmissionHistory({ submissions }: { submissions: MilestoneWork["submissions"] }) {
  if (!submissions?.length) return null;
  return <details className="mt-3 rounded-lg border border-white/[.06] bg-black/10"><summary className="cursor-pointer px-3 py-2 text-[9px] text-slate-400 transition hover:text-violet-200">Submission history ({submissions.length})</summary><div className="space-y-3 border-t border-white/[.06] p-3">{[...submissions].sort((a, b) => b.version_number - a.version_number).map(sub => <div key={sub.id} className="rounded-lg border border-white/[.05] p-3"><div className="flex flex-wrap items-center gap-2"><span className="text-[9px] font-medium text-slate-200">Version {sub.version_number}</span><StatusBadge status={sub.status.replaceAll("_", " ")} /><span className="ml-auto text-[8px] text-slate-500">{formatProjectDate(sub.submitted_at.slice(0, 10))}</span></div><p className="mt-2 whitespace-pre-wrap text-[9px] leading-4 text-slate-400">{sub.note}</p>{sub.review_feedback && <p className="mt-2 rounded-md border border-amber-300/10 bg-amber-300/[.035] p-2 text-[9px] text-amber-100">Client feedback: {sub.review_feedback}</p>}<div className="mt-2 flex flex-wrap gap-2">{sub.external_url && <a href={sub.external_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-lg border border-white/[.08] px-2.5 py-1.5 text-[9px] text-violet-200 hover:text-white">External link <ExternalLink size={10} /></a>}{sub.files?.map(file => <SignedFileLink key={file.id} path={file.object_path} name={file.file_name} />)}</div></div>)}</div></details>;
}

function FreelancerMilestoneActions({ milestone }: { milestone: MilestoneWork }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false); const [error, setError] = useState(""); const [note, setNote] = useState(""); const [url, setUrl] = useState(""); const [files, setFiles] = useState<File[]>([]);
  async function start() {
    setBusy(true); setError("");
    const { error: rpcError } = await createClient().rpc("start_project_milestone", { p_milestone_id: milestone.id });
    if (rpcError) setError(workflowErrorMessage(rpcError.code, "The milestone could not be started. Refresh the page and try again.")); else router.refresh();
    setBusy(false);
  }
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError("");
    if (!note.trim()) { setError("Add a completion note before submitting."); setBusy(false); return; }
    if (url && !/^https?:\/\//i.test(url)) { setError("Use a valid http or https link."); setBusy(false); return; }
    if (files.length > 10 || files.some(file => !allowedTypes.has(file.type) || file.size > maxFileSize || !file.size)) { setError("Choose up to 10 PDF, image or ZIP files, each no larger than 20 MB."); setBusy(false); return; }
    const supabase = createClient();
    const { data: { user }, error: userError } = await supabase.auth.getUser();
    if (userError || !user) { setError("Your session could not be verified. Sign in again."); setBusy(false); return; }
    const uploaded: string[] = []; const metadata: Array<{ path: string; file_name: string; content_type: string; file_size: number }> = [];
    try {
      for (const file of files) {
        const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-180) || "deliverable";
        const path = `${milestone.project_id}/${milestone.id}/${user.id}/${crypto.randomUUID()}-${safeName}`;
        const { error: uploadError } = await supabase.storage.from(bucket).upload(path, file, { upsert: false, contentType: file.type });
        if (uploadError) throw uploadError;
        uploaded.push(path); metadata.push({ path, file_name: file.name.slice(0, 255), content_type: file.type, file_size: file.size });
      }
      const { error: rpcError } = await supabase.rpc("submit_milestone_deliverable", {
        p_milestone_id: milestone.id, p_note: note.trim(), p_external_url: url.trim() || null, p_files: metadata,
      });
      if (rpcError) throw rpcError;
      setNote(""); setUrl(""); setFiles([]); router.refresh();
    } catch (cause) {
      await supabase.storage.from(bucket).remove(uploaded);
      const failure = cause as { code?: string };
      setError(workflowErrorMessage(failure.code ?? "", "The deliverable could not be submitted. Check your connection and try again."));
    } finally { setBusy(false); }
  }
  if (milestone.status === "pending") return <div className="mt-3"><button type="button" onClick={() => void start()} disabled={busy} className="inline-flex items-center gap-1.5 rounded-lg border border-violet-300/15 bg-violet-300/[.08] px-3 py-2 text-[9px] text-violet-100 transition hover:bg-violet-300/[.14] disabled:opacity-50">{busy ? <LoaderCircle size={12} className="animate-spin" /> : <Play size={12} />}Start milestone</button>{error && <div className="mt-2"><ErrorText>{error}</ErrorText></div>}</div>;
  if (milestone.status !== "in_progress" && milestone.status !== "revision_requested") return null;
  return <form onSubmit={event => void submit(event)} className="mt-3 space-y-2.5 rounded-lg border border-white/[.06] bg-black/15 p-3">
    <label className="block text-[9px] text-slate-400">{milestone.status === "revision_requested" ? "Update your work and resubmit" : "Completion note"}<textarea required maxLength={5000} value={note} onChange={event => setNote(event.target.value)} rows={3} className="auth-input mt-1.5 h-auto min-h-20 resize-y py-2.5 text-[10px]" placeholder="Summarize the completed work for the Client." /></label>
    <label className="block text-[9px] text-slate-400">External deliverable link · optional<input type="url" maxLength={2048} value={url} onChange={event => setUrl(event.target.value)} className="auth-input mt-1.5 h-9 text-[10px]" placeholder="https://..." /></label>
    <label className="block text-[9px] text-slate-400">Files · PDF, image or ZIP · max 10 files, 20 MB each<input type="file" multiple accept="application/pdf,image/jpeg,image/png,image/gif,image/webp,application/zip,application/x-zip-compressed" onChange={event => setFiles(Array.from(event.target.files ?? []))} className="mt-1.5 block w-full text-[9px] text-slate-400 file:mr-3 file:rounded-lg file:border-0 file:bg-violet-300/10 file:px-3 file:py-2 file:text-[9px] file:text-violet-100" />{files.length > 0 && <span className="mt-1 block text-[8px] text-slate-500">{files.length} file(s) selected</span>}</label>
    {error && <ErrorText>{error}</ErrorText>}
    <button type="submit" disabled={busy} className="metro-button-primary inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-[9px] font-medium text-[#140c20] disabled:opacity-50">{busy ? <LoaderCircle size={12} className="animate-spin" /> : milestone.status === "revision_requested" ? <RotateCcw size={12} /> : <FileUp size={12} />}{milestone.status === "revision_requested" ? "Resubmit deliverable" : "Submit for review"}</button>
  </form>;
}

export function FreelancerMilestoneList({ milestones, error }: { milestones: MilestoneWork[]; error: string | null }) {
  if (error) return <div className="p-4"><ErrorText>{error}</ErrorText></div>;
  if (!milestones.length) return <EmptyState title="No assigned milestones yet" copy="Milestones appear here after a Client assigns you to a project." />;
  return <div className="space-y-3">{milestones.sort((a, b) => a.due_date.localeCompare(b.due_date) || a.sequence_number - b.sequence_number).map(milestone => <Panel key={milestone.id}><div className="flex flex-wrap items-start gap-3"><span className="grid size-8 shrink-0 place-items-center rounded-xl border border-violet-300/10 bg-violet-300/[.08] text-violet-200"><ShieldCheck size={15} /></span><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><h2 className="text-[11px] font-medium">{milestone.title}</h2><StatusBadge status={milestone.status.replaceAll("_", " ")} /></div><p className="mt-1 text-[9px] text-slate-500">{milestone.project_title} · Due {formatProjectDate(milestone.due_date)}</p></div><p className="text-[10px] font-medium text-slate-200">{formatSol(milestone.amount)}<span className="ml-1 block text-right text-[8px] font-normal text-slate-600">planned allocation Â· funding tracked separately</span></p></div>{milestone.description && <p className="mt-3 text-[9px] leading-4 text-slate-400">{milestone.description}</p>}{milestone.status === "submitted" && <p className="mt-3 flex items-center gap-1.5 text-[9px] text-amber-200"><Clock3 size={12} /> Submitted · awaiting Client review</p>}{milestone.status === "approved" && <p className="mt-3 flex items-center gap-1.5 text-[9px] text-emerald-200"><Check size={12} /> Approved by the Client · no payment is triggered</p>}<FreelancerMilestoneActions milestone={milestone} /><SubmissionHistory submissions={milestone.submissions} /></Panel>)}</div>;
}

export function FreelancerMilestoneDeadlines({ milestones, error }: { milestones: MilestoneWork[]; error: string | null }) {
  if (error) return <div className="p-4"><ErrorText>{error}</ErrorText></div>;
  const items = milestones.filter(item => item.status !== "approved").sort((a, b) => a.due_date.localeCompare(b.due_date)).slice(0, 4);
  return <><div className="grid grid-cols-3 gap-2 border-b border-white/[.055] p-3">{[{ label: "Revision needed", count: milestones.filter(item => item.status === "revision_requested").length, color: "text-amber-200" }, { label: "Awaiting review", count: milestones.filter(item => item.status === "submitted").length, color: "text-blue-200" }, { label: "Approved", count: milestones.filter(item => item.status === "approved").length, color: "text-emerald-200" }].map(item => <div key={item.label} className="rounded-lg border border-white/[.05] bg-white/[.02] px-2 py-2 text-center"><p className={`text-sm font-semibold ${item.color}`}>{item.count}</p><p className="mt-1 text-[8px] leading-3 text-slate-500">{item.label}</p></div>)}</div>{items.length ? <div className="divide-y divide-white/[.055]">{items.map(item => <article key={item.id} className="flex items-center gap-3 px-4 py-3.5 transition hover:bg-white/[.025] sm:px-5"><span className="grid size-8 shrink-0 place-items-center rounded-xl bg-violet-300/[.08] text-violet-200"><Clock3 size={14} /></span><div className="min-w-0 flex-1"><h3 className="truncate text-[10px] font-medium">{item.title}</h3><p className="mt-1 truncate text-[9px] text-slate-500">{item.project_title} · Due {formatProjectDate(item.due_date)}</p></div><StatusBadge status={item.status.replaceAll("_", " ")} /></article>)}</div> : <EmptyState title="No upcoming milestone deadlines" copy="Assigned, unapproved milestones will appear here." />}</>;
}

export function ClientMilestoneReviewList({ reviews, error }: { reviews: ClientMilestoneReview[]; error: string | null }) {
  if (error) return <div className="p-4"><ErrorText>{error}</ErrorText></div>;
  if (!reviews.length) return <EmptyState title="Nothing awaiting review" copy="Submitted milestone deliverables from your assigned Freelancers will appear here." />;
  return <div className="space-y-3">{reviews.map(review => <ClientReviewCard key={review.id} review={review} />)}</div>;
}

type LocalChecklistResult = { provider: "deterministic-test"; advisoryOnly: true; requirements: Array<{ requirement: string; coverage: number; status: "covered" | "partial" | "missing" }>; missingRequirements: string[]; qualityConcerns: string[]; summary: string };

function LocalEvaluation({ submissionId }: { submissionId: string }) {
  const [result, setResult] = useState<LocalChecklistResult | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function evaluate() {
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/ai/evaluate-deliverable", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ submissionId }),
      });
      const payload = await response.json() as { evaluation?: LocalChecklistResult; error?: string };
      if (!response.ok || !payload.evaluation) throw new Error(payload.error ?? "The local checklist could not run.");
      setResult(payload.evaluation);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The local checklist could not run.");
    } finally { setBusy(false); }
  }
  return <section className="mt-3 rounded-xl border border-violet-300/10 bg-violet-300/[.025] p-3" aria-label="Local advisory checklist">
    <div className="flex flex-wrap items-center justify-between gap-2"><div><p className="text-[9px] font-medium text-violet-100">Local requirement checklist</p><p className="mt-1 text-[8px] text-slate-500">Deterministic text matching; advisory only.</p></div><button type="button" disabled={busy} onClick={() => void evaluate()} className="rounded-lg border border-violet-200/15 px-2.5 py-1.5 text-[8px] text-violet-100 hover:bg-violet-200/[.06] disabled:opacity-50">{busy ? "Checking…" : result ? "Run again" : "Run checklist"}</button></div>
    {error && <p role="alert" className="mt-2 text-[9px] text-rose-200">{error}</p>}
    {result && <div className="mt-3 space-y-2"><p className="text-[9px] text-slate-300">{result.summary}</p>{result.requirements.map(item => <div key={item.requirement} className="flex items-start justify-between gap-3 text-[8px]"><span className="text-slate-400">{item.requirement}</span><span className={item.status === "covered" ? "text-emerald-200" : "text-amber-200"}>{item.status} · {Math.round(item.coverage * 100)}%</span></div>)}{result.qualityConcerns.map(item => <p key={item} className="text-[8px] text-amber-200">{item}</p>)}<p className="text-[8px] text-slate-500">Local deterministic test provider. This does not approve the submission or authorize payment.</p></div>}
  </section>;
}

function ClientReviewCard({ review }: { review: ClientMilestoneReview }) {
  const router = useRouter(); const [feedback, setFeedback] = useState(""); const [error, setError] = useState(""); const [busy, setBusy] = useState(false);
  async function decide(decision: "approve" | "request_revision") {
    setError("");
    if (decision === "request_revision" && !feedback.trim()) { setError("Add clear feedback before requesting a revision."); return; }
    setBusy(true);
    const { error: rpcError } = await createClient().rpc("review_milestone_submission", { p_submission_id: review.id, p_decision: decision, p_feedback: feedback.trim() || null });
    if (rpcError) setError(workflowErrorMessage(rpcError.code, "The review could not be saved. Refresh the page and try again.")); else router.refresh();
    setBusy(false);
  }
  return <Panel><div className="flex flex-wrap items-start gap-3"><span className="grid size-8 shrink-0 place-items-center rounded-xl bg-amber-300/[.08] text-amber-200"><FileUp size={15} /></span><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><h2 className="text-[11px] font-medium">{review.milestone.title}</h2><StatusBadge status="submitted" /></div><p className="mt-1 text-[9px] text-slate-500">{review.project.title} · Version {review.version_number} · {formatProjectDate(review.submitted_at.slice(0, 10))}</p></div><p className="text-[10px] font-medium text-slate-200">{formatSol(review.milestone.amount)}<span className="ml-1 block text-right text-[8px] font-normal text-slate-600">planned allocation Â· funding tracked separately</span></p></div><p className="mt-3 whitespace-pre-wrap text-[10px] leading-5 text-slate-300">{review.note}</p><div className="mt-3 flex flex-wrap gap-2">{review.external_url && <a href={review.external_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-lg border border-white/[.08] px-2.5 py-1.5 text-[9px] text-violet-200 hover:text-white">Open link <ExternalLink size={10} /></a>}{review.files.map(file => <SignedFileLink key={file.id} path={file.object_path} name={file.file_name} />)}</div><SubmissionHistory submissions={(review.history ?? []).filter(version => version.id !== review.id)} /><LocalEvaluation submissionId={review.id} /><label className="mt-3 block text-[9px] text-slate-400">Feedback · required for revision requests<textarea maxLength={5000} value={feedback} onChange={event => setFeedback(event.target.value)} rows={3} className="auth-input mt-1.5 h-auto min-h-20 resize-y py-2.5 text-[10px]" placeholder="Explain what needs changing." /></label>{error && <div className="mt-3"><ErrorText>{error}</ErrorText></div>}<div className="mt-3 flex flex-wrap justify-end gap-2"><button type="button" disabled={busy} onClick={() => void decide("request_revision")} className="inline-flex items-center gap-1.5 rounded-lg border border-white/[.09] px-3 py-2 text-[9px] text-slate-300 transition hover:border-amber-300/20 hover:text-amber-100 disabled:opacity-50"><RotateCcw size={12} />Request revision</button><button type="button" disabled={busy} onClick={() => void decide("approve")} className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-300/[.1] px-3 py-2 text-[9px] text-emerald-100 transition hover:bg-emerald-300/[.16] disabled:opacity-50"><Check size={12} />Approve milestone</button></div><p className="mt-2 text-right text-[8px] text-slate-600">Approval records review only; no SOL is released.</p></Panel>;
}
