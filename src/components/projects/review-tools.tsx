"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { DeliverableEvaluation } from "@/lib/ai/deliverable-evaluation";

type HistoryItem = {
  id: string;
  created_at: string;
  outcome: "local" | "fallback" | "evaluated";
  covered_count: number;
  requirement_count: number;
};

const labels = { local: "Local checklist", fallback: "Local fallback", evaluated: "AI advisory" };
const action = "min-h-10 rounded-lg border border-violet-200/20 px-3 text-xs text-violet-100 hover:bg-violet-200/10 disabled:opacity-60";

export function ReviewTools({ submissionId }: { submissionId: string }) {
  const [result, setResult] = useState<DeliverableEvaluation | null>(null);
  const [history, setHistory] = useState<HistoryItem[] | null>(null);
  const [error, setError] = useState("");
  const [historyError, setHistoryError] = useState(false);
  const [busy, setBusy] = useState(false);
  const refresh = useCallback(async () => {
    try {
      const { data, error } = await createClient().from("evaluation_history")
        .select("id,created_at,outcome,covered_count,requirement_count")
        .eq("submission_id", submissionId).order("created_at", { ascending: false }).limit(5);
      if (error) throw error;
      setHistory((data ?? []) as HistoryItem[]);
      setHistoryError(false);
    } catch { setHistoryError(true); }
  }, [submissionId]);
  useEffect(() => { void refresh(); }, [refresh]);

  async function evaluate() {
    if (busy) return;
    setBusy(true);
    setError("");
    setResult(null);
    try {
      const response = await fetch("/api/ai/evaluate-deliverable", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ submissionId }),
      });
      if (response.status === 429) {
        setError("Checklist limit reached. Wait a minute or continue your review.");
        return;
      }
      const payload = await response.json();
      if (!response.ok || payload.submissionId !== submissionId ||
          payload.evaluation?.provider !== "deterministic-test" || payload.evaluation.advisoryOnly !== true) {
        throw new Error("Unavailable");
      }
      setResult(payload.evaluation);
      await refresh();
    } catch { setError("Checklist unavailable. You can still review this submission manually."); }
    finally { setBusy(false); }
  }

  if (process.env.NODE_ENV === "production") return null;
  return <div className="mt-3 space-y-3 text-xs leading-5 text-slate-300">
    <section className="rounded-xl border border-violet-300/15 bg-violet-300/[.025] p-3" aria-label="Local advisory checklist">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div><h3 className="font-medium text-violet-100">Local requirement checklist</h3>
          <p>Compares words in the note with the written requirements. Files stay private.</p></div>
        <button type="button" disabled={busy} onClick={evaluate} className={action}>
          {busy ? "Checking…" : result ? "Run again" : "Run checklist"}
        </button>
      </div>
      {error && <p role="alert" className="mt-2 text-rose-200">{error}</p>}
      <div role="status" aria-live="polite">{result?.summary}</div>
      {result && <div className="mt-3 space-y-2">
        {result.requirements.map((item, index) => <div key={index} className="flex flex-wrap justify-between gap-2">
          <span>{item.requirement}</span>
          <span className={item.status === "covered" ? "text-emerald-200" : "text-amber-200"}>{item.status} · {Math.round(item.coverage * 100)}%</span>
        </div>)}
        {result.qualityConcerns.map(item => <p key={item} className="text-amber-200">{item}</p>)}
        <p>Local deterministic test provider. This does not approve the submission or authorize payment.</p>
      </div>}
      <details className="mt-2 border-t border-white/10">
        <summary className="cursor-pointer py-2 text-violet-100">Your last five checks</summary>
        {historyError ? <button type="button" className={action} onClick={refresh}>History unavailable. Retry</button>
          : !history ? <p>Loading checks…</p> : !history.length ? <p>No checks yet.</p>
          : <ol>{history.map(item => <li key={item.id} className="py-1">
            <time dateTime={item.created_at}>{new Date(item.created_at).toLocaleString()}</time>
            {" · "}{labels[item.outcome]} · {item.covered_count}/{item.requirement_count} covered
          </li>)}</ol>}
      </details>
    </section>
    <ReviewDraft />
  </div>;
}

function ReviewDraft() {
  const [draft, setDraft] = useState("");
  return <details className="rounded-xl border border-white/10 px-3">
    <summary className="cursor-pointer py-3 font-medium text-slate-200">Prepare a dispute note · draft only</summary>
    <p>This private scratchpad clears when you leave. It sends nothing, opens no dispute and cannot freeze funds.</p>
    <label className="my-2 block">Which requirement is in question, and what evidence would resolve it?
      <textarea className="mt-2 block min-h-24 w-full rounded-lg border border-white/15 bg-black/20 p-2 text-sm"
        maxLength={1000} value={draft} autoComplete="off" spellCheck={false}
        onChange={event => setDraft(event.target.value)} />
    </label>
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
      <span>{draft.length}/1000 characters</span>
      <button type="button" className={action} disabled={!draft} onClick={() => setDraft("")}>Clear draft</button>
    </div>
  </details>;
}
