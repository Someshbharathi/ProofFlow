import { NextRequest, NextResponse } from "next/server";
import { readBoundedJson } from "@/lib/http/bounded-json";
import { evaluateAdvisory } from "@/lib/ai/advisory";
import { createAdminClient } from "@/lib/supabase/admin";
import { extractEvaluationRequirements } from "@/lib/ai/deliverable-evaluation";
import { InMemoryEvaluationRateLimiter } from "@/lib/ai/evaluation-architecture";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const evaluationRateLimiter = new InMemoryEvaluationRateLimiter(5, 60_000);
const localSupabase = (value?: string) => {
  try { const url = new URL(value ?? ""); return url.protocol === "http:" &&
    ["localhost","127.0.0.1","::1"].includes(url.hostname) && !url.username && !url.password &&
    url.pathname === "/" && !url.search && !url.hash; } catch { return false; }
};

function sameOrigin(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try { return new URL(origin).origin === request.nextUrl.origin; } catch { return false; }
}

export async function POST(request: NextRequest) {
  if (process.env.NODE_ENV === "production" || !localSupabase(process.env.NEXT_PUBLIC_SUPABASE_URL)) return NextResponse.json({ error: "The local evaluation provider is disabled in production." }, { status: 404 });
  if (!sameOrigin(request)) return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  if (request.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase() !== "application/json") {
    return NextResponse.json({ error: "Content-Type must be application/json." }, { status: 415 });
  }
  const parsed = await readBoundedJson(request, 1024);
  if (!parsed.ok) return NextResponse.json({ error: parsed.tooLarge ? "Request body exceeds the 1024-byte limit." : "Malformed JSON request body." }, { status: parsed.tooLarge ? 413 : 400 });
  const body = parsed.body;
  if (typeof body !== "object" || body === null || Array.isArray(body) || Object.keys(body).length !== 1 ||
      typeof (body as { submissionId?: unknown }).submissionId !== "string" || !UUID_PATTERN.test((body as { submissionId: string }).submissionId)) {
    return NextResponse.json({ error: "Request body must contain only a valid submissionId." }, { status: 400 });
  }

  const supabase = await createClient();
  if (!supabase) return NextResponse.json({ error: "Authentication service is unavailable." }, { status: 503 });
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  const rateLimit = evaluationRateLimiter.consume(user.id);
  if (!rateLimit.allowed) {
    return NextResponse.json({ error: "Too many evaluation requests. Wait briefly and try again." }, {
      status: 429,
      headers: { "retry-after": String(rateLimit.retryAfterSeconds) },
    });
  }

  // Read project text only through the authenticated participant's RLS policies.
  const { data: submission, error: submissionError } = await supabase.from("milestone_submissions")
    .select("id,project_id,milestone_id,note,freelancer_id")
    .eq("id", (body as { submissionId: string }).submissionId)
    .maybeSingle();
  if (submissionError || !submission) return NextResponse.json({ error: "Submission was not found or is not available to this account." }, { status: 404 });
  const { data: project } = await supabase.from("projects").select("client_id").eq("id", submission.project_id).maybeSingle();
  if (!project || ![project.client_id, submission.freelancer_id].includes(user.id)) {
    return NextResponse.json({ error: "Only project participants can evaluate this submission." }, { status: 403 });
  }
  const { data: milestone, error: milestoneError } = await supabase.from("project_milestones")
    .select("title,description")
    .eq("id", submission.milestone_id)
    .eq("project_id", submission.project_id)
    .maybeSingle();
  if (milestoneError || !milestone) return NextResponse.json({ error: "Milestone requirements are not available." }, { status: 404 });

  // Project text is never eligible for the synthetic provider pilot.
  try {
    const { outcome, evaluation } = await evaluateAdvisory({
      requirements: extractEvaluationRequirements(milestone.description),
      submissionNote: submission.note,
    }, undefined, request.signal);

    const { error } = await createAdminClient().rpc("record_advisory_evaluation", {
      p_reviewer: user.id, p_submission: submission.id, p_provider: evaluation.provider,
      p_outcome: outcome, p_requirements: evaluation.requirements.length,
      p_covered: evaluation.requirements.filter(item => item.status === "covered").length,
    });
    if (error?.code === "P0429") {
      return NextResponse.json({ error: "Evaluation limit reached. Wait a minute." }, {
        status: 429, headers: { "Retry-After": "60" },
      });
    }
    if (error) throw new Error("History unavailable");
    return NextResponse.json({
      submissionId: submission.id, milestoneTitle: milestone.title, evaluation, outcome,
      notice: "Local deterministic checklist. Only the Client can approve work and authorize payments.",
    }, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return NextResponse.json({ error: "Checklist or history unavailable. Human review is still available." }, { status: 503 });
  }
}
