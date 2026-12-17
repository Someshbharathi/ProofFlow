-- Content-free, reviewer-private history. No project or payment writes.
create table public.evaluation_history (
  id uuid primary key default gen_random_uuid(),
  reviewer_id uuid not null references auth.users(id) on delete cascade,
  submission_id uuid not null references public.milestone_submissions(id) on delete cascade,
  provider text not null check (provider in ('deterministic-test', 'gpt-6-luna')),
  outcome text not null check (outcome in ('local', 'fallback', 'evaluated')),
  requirement_count smallint not null check (requirement_count between 0 and 16),
  covered_count smallint not null check (covered_count between 0 and requirement_count),
  created_at timestamptz not null default now(),
  constraint evaluation_source_matches_outcome check (
    (provider = 'deterministic-test' and outcome in ('local', 'fallback')) or
    (provider = 'gpt-6-luna' and outcome = 'evaluated')
  )
);
create index evaluation_history_by_submission
  on public.evaluation_history (reviewer_id, submission_id, created_at desc);
create index evaluation_history_by_reviewer
  on public.evaluation_history (reviewer_id, created_at desc);

alter table public.evaluation_history enable row level security;
revoke all on public.evaluation_history from public, anon, authenticated, service_role;
grant select on public.evaluation_history to authenticated;
create policy "Reviewers see their own accessible submission history"
  on public.evaluation_history for select to authenticated using (
    reviewer_id = (select auth.uid()) and exists (
      select 1 from public.milestone_submissions s where s.id = evaluation_history.submission_id
    )
  );

-- Only the authenticated server route can attest which evaluator actually ran.
create function public.record_advisory_evaluation(
  p_reviewer uuid, p_submission uuid, p_provider text, p_outcome text,
  p_requirements integer, p_covered integer
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  event_id uuid;
begin
  if not exists (
    select 1 from public.milestone_submissions s
    join public.projects p on p.id = s.project_id
    join public.profiles u on u.id = p_reviewer and u.role_confirmed
    where s.id = p_submission and (
      (u.role = 'client' and p.client_id = p_reviewer)
      or (u.role = 'freelancer' and s.freelancer_id = p_reviewer and exists (
        select 1 from public.project_memberships m
        where m.project_id = p.id and m.freelancer_id = p_reviewer and m.status in ('active','completed')
      ))
    )
  ) then
    raise exception 'Participant access required' using errcode = '42501';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_reviewer::text, 17));
  if (select count(*) from public.evaluation_history
      where reviewer_id = p_reviewer and created_at > pg_catalog.clock_timestamp() - interval '1 minute') >= 5 then
    raise exception 'Evaluation rate limit reached' using errcode = 'P0429';
  end if;

  insert into public.evaluation_history
    (reviewer_id, submission_id, provider, outcome, requirement_count, covered_count)
  values (p_reviewer, p_submission, p_provider, p_outcome, p_requirements, p_covered)
  returning id into event_id;
  return event_id;
end;
$$;
revoke all on function public.record_advisory_evaluation(uuid, uuid, text, text, integer, integer)
  from public, anon, authenticated;
grant execute on function public.record_advisory_evaluation(uuid, uuid, text, text, integer, integer)
  to service_role;
notify pgrst, 'reload schema';
