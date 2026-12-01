-- Milestone execution and private deliverables. No escrow or payment operations.

alter table public.project_milestones
  drop constraint if exists project_milestones_status_check;
alter table public.project_milestones
  add constraint project_milestones_status_check
  check (status in ('pending', 'in_progress', 'submitted', 'revision_requested', 'approved'));
alter table public.project_milestones
  add column if not exists started_at timestamptz,
  add column if not exists approved_at timestamptz,
  add column if not exists approved_by uuid references auth.users(id) on delete set null;

create table if not exists public.milestone_submissions (
  id uuid primary key default gen_random_uuid(),
  milestone_id uuid not null references public.project_milestones(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  freelancer_id uuid not null references auth.users(id) on delete cascade,
  note text not null check (char_length(trim(note)) between 1 and 5000),
  external_url text check (external_url is null or (char_length(external_url) <= 2048 and external_url ~ '^https?://')),
  version_number integer not null check (version_number > 0),
  status text not null default 'submitted' check (status in ('submitted', 'revision_requested', 'approved')),
  review_feedback text check (review_feedback is null or char_length(review_feedback) <= 5000),
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  submitted_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint milestone_submissions_version_unique unique (milestone_id, version_number)
);

create table if not exists public.milestone_submission_files (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid not null references public.milestone_submissions(id) on delete cascade,
  object_path text not null unique,
  file_name text not null check (char_length(file_name) between 1 and 255),
  content_type text not null,
  file_size bigint not null check (file_size > 0 and file_size <= 20971520),
  created_at timestamptz not null default now()
);

create index if not exists milestone_submissions_milestone_version_idx
  on public.milestone_submissions (milestone_id, version_number desc);
create index if not exists milestone_submissions_project_recent_idx
  on public.milestone_submissions (project_id, submitted_at desc);
create index if not exists milestone_submission_files_submission_idx
  on public.milestone_submission_files (submission_id);

alter table public.milestone_submissions enable row level security;
alter table public.milestone_submission_files enable row level security;
revoke all on public.milestone_submissions, public.milestone_submission_files from anon, authenticated;
grant select on public.milestone_submissions, public.milestone_submission_files to authenticated;

drop policy if exists "Project participants read milestone submissions" on public.milestone_submissions;
create policy "Project participants read milestone submissions"
  on public.milestone_submissions for select to authenticated using (
    exists (
      select 1 from public.projects project
      join public.profiles profile on profile.id = (select auth.uid())
      where project.id = milestone_submissions.project_id and profile.role_confirmed
        and ((project.client_id = (select auth.uid()) and profile.role = 'client')
          or (milestone_submissions.freelancer_id = (select auth.uid()) and profile.role = 'freelancer' and exists (
            select 1 from public.project_memberships membership where membership.project_id = project.id
              and membership.freelancer_id = (select auth.uid()) and membership.status in ('active', 'completed')
          )))
    ) or exists (
      select 1 from public.profiles profile where profile.id = (select auth.uid()) and profile.role = 'admin' and profile.role_confirmed
    )
  );

drop policy if exists "Participants read milestone submission files" on public.milestone_submission_files;
create policy "Participants read milestone submission files"
  on public.milestone_submission_files for select to authenticated using (exists (
    select 1 from public.milestone_submissions submission
    where submission.id = milestone_submission_files.submission_id
  ));

-- Keep notifications private while adding milestone workflow events.
alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind in (
  'application_received', 'application_accepted', 'application_rejected',
  'invitation_received', 'invitation_accepted', 'invitation_declined',
  'milestone_started', 'deliverable_submitted', 'revision_requested',
  'deliverable_resubmitted', 'milestone_approved'
));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('milestone-deliverables', 'milestone-deliverables', false, 20971520,
  array['application/pdf','image/jpeg','image/png','image/gif','image/webp','application/zip','application/x-zip-compressed'])
on conflict (id) do update set public = false, file_size_limit = 20971520,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Participants read private milestone deliverables" on storage.objects;
create policy "Participants read private milestone deliverables" on storage.objects for select to authenticated using (
  bucket_id = 'milestone-deliverables' and exists (
    select 1 from public.project_milestones milestone
    join public.projects project on project.id = milestone.project_id
    join public.profiles profile on profile.id = (select auth.uid())
    where project.id::text = split_part(name, '/', 1)
      and milestone.id::text = split_part(name, '/', 2)
      and profile.role_confirmed
      and ((project.client_id = (select auth.uid()) and profile.role = 'client')
        or (split_part(name, '/', 3) = (select auth.uid())::text and profile.role = 'freelancer' and exists (
          select 1 from public.project_memberships membership where membership.project_id = project.id
            and membership.freelancer_id = (select auth.uid()) and membership.status in ('active', 'completed')
        )))
  )
);

drop policy if exists "Assigned freelancers upload milestone deliverables" on storage.objects;
create policy "Assigned freelancers upload milestone deliverables" on storage.objects for insert to authenticated with check (
  bucket_id = 'milestone-deliverables' and split_part(name, '/', 3) = (select auth.uid())::text and exists (
    select 1 from public.project_milestones milestone
    join public.projects project on project.id = milestone.project_id
    join public.project_memberships membership on membership.project_id = project.id
    join public.profiles profile on profile.id = (select auth.uid())
    where project.id::text = split_part(name, '/', 1)
      and milestone.id::text = split_part(name, '/', 2)
      and milestone.status in ('in_progress', 'revision_requested')
      and membership.freelancer_id = (select auth.uid()) and membership.status = 'active'
      and profile.role = 'freelancer' and profile.role_confirmed
  )
);

drop policy if exists "Freelancers clean up unsubmitted deliverables" on storage.objects;
create policy "Freelancers clean up unsubmitted deliverables" on storage.objects for delete to authenticated using (
  bucket_id = 'milestone-deliverables' and split_part(name, '/', 3) = (select auth.uid())::text
  and not exists (select 1 from public.milestone_submission_files file where file.object_path = name)
  and exists (
    select 1 from public.project_milestones milestone
    join public.project_memberships membership on membership.project_id = milestone.project_id
    join public.profiles profile on profile.id = (select auth.uid())
    where milestone.id::text = split_part(name, '/', 2)
      and membership.freelancer_id = (select auth.uid()) and membership.status = 'active'
      and milestone.status in ('in_progress', 'revision_requested')
      and profile.role = 'freelancer' and profile.role_confirmed
  )
);

create or replace function public.start_project_milestone(p_milestone_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare current_user_id uuid := auth.uid(); project_id_value uuid; project_client_id uuid; milestone_title text;
begin
  if current_user_id is null or not exists (select 1 from public.profiles profile where profile.id = current_user_id and profile.role = 'freelancer' and profile.role_confirmed) then
    raise exception 'A confirmed Freelancer profile is required';
  end if;
  select milestone.project_id, project.client_id, milestone.title into project_id_value, project_client_id, milestone_title
  from public.project_milestones milestone join public.projects project on project.id = milestone.project_id
  join public.project_memberships membership on membership.project_id = project.id
  where milestone.id = p_milestone_id and membership.freelancer_id = current_user_id and membership.status = 'active'
    and project.status = 'in_progress' for update of milestone;
  if not found then raise exception 'Milestone is not assigned to your active project'; end if;
  update public.project_milestones set status = 'in_progress', started_at = coalesce(started_at, now())
    where id = p_milestone_id and status = 'pending';
  if not found then raise exception 'Only pending milestones can be started'; end if;
  insert into public.notifications (user_id, actor_id, project_id, kind, title, body)
    values (project_client_id, current_user_id, project_id_value, 'milestone_started', 'Milestone started', 'The assigned Freelancer started a project milestone.');
end $$;

create or replace function public.submit_milestone_deliverable(
  p_milestone_id uuid, p_note text, p_external_url text, p_files jsonb
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  current_user_id uuid := auth.uid(); project_id_value uuid; project_client_id uuid;
  milestone_status text; new_submission_id uuid; next_version integer; file_item jsonb; file_path text;
begin
  if current_user_id is null or not exists (select 1 from public.profiles profile where profile.id = current_user_id and profile.role = 'freelancer' and profile.role_confirmed) then
    raise exception 'A confirmed Freelancer profile is required';
  end if;
  if p_note is null or char_length(trim(p_note)) not between 1 and 5000 then raise exception 'A completion note is required (up to 5000 characters)'; end if;
  if p_external_url is not null and (char_length(p_external_url) > 2048 or p_external_url !~ '^https?://') then raise exception 'Use a valid http or https deliverable link'; end if;
  if p_files is null or jsonb_typeof(p_files) <> 'array' or jsonb_array_length(p_files) > 10 then raise exception 'Attach up to 10 valid deliverable files'; end if;
  select milestone.project_id, project.client_id, milestone.status into project_id_value, project_client_id, milestone_status
    from public.project_milestones milestone join public.projects project on project.id = milestone.project_id
    join public.project_memberships membership on membership.project_id = project.id
    where milestone.id = p_milestone_id and membership.freelancer_id = current_user_id and membership.status = 'active'
      and project.status = 'in_progress' for update of milestone;
  if not found then raise exception 'Milestone is not assigned to your active project'; end if;
  if milestone_status not in ('in_progress', 'revision_requested') then raise exception 'Only work in progress or requested revisions can be submitted'; end if;
  select coalesce(max(version_number), 0) + 1 into next_version from public.milestone_submissions where milestone_id = p_milestone_id;
  insert into public.milestone_submissions (milestone_id, project_id, freelancer_id, note, external_url, version_number)
    values (p_milestone_id, project_id_value, current_user_id, trim(p_note), nullif(trim(p_external_url), ''), next_version)
    returning id into new_submission_id;
  for file_item in select value from jsonb_array_elements(p_files) as files(value) loop
    file_path := file_item ->> 'path';
    if jsonb_typeof(file_item) <> 'object' or file_path is null
      or split_part(file_path, '/', 1) <> project_id_value::text
      or split_part(file_path, '/', 2) <> p_milestone_id::text
      or split_part(file_path, '/', 3) <> current_user_id::text
      or char_length(coalesce(file_item ->> 'file_name', '')) not between 1 and 255
      or char_length(coalesce(file_item ->> 'content_type', '')) > 100
      or coalesce(file_item ->> 'content_type', '') not in ('application/pdf','image/jpeg','image/png','image/gif','image/webp','application/zip','application/x-zip-compressed')
      or coalesce((file_item ->> 'file_size')::bigint, 0) not between 1 and 20971520
      or not exists (select 1 from storage.objects object where object.bucket_id = 'milestone-deliverables' and object.name = file_path)
    then raise exception 'Deliverable file metadata or uploaded object is invalid'; end if;
    insert into public.milestone_submission_files (submission_id, object_path, file_name, content_type, file_size)
      values (new_submission_id, file_path, file_item ->> 'file_name', file_item ->> 'content_type', (file_item ->> 'file_size')::bigint);
  end loop;
  update public.project_milestones set status = 'submitted' where id = p_milestone_id;
  insert into public.notifications (user_id, actor_id, project_id, kind, title, body)
    values (project_client_id, current_user_id, project_id_value,
      case when next_version > 1 then 'deliverable_resubmitted' else 'deliverable_submitted' end,
      case when next_version > 1 then 'Deliverable resubmitted' else 'Deliverable submitted' end,
      'A milestone deliverable is ready for review.');
  return new_submission_id;
end $$;

create or replace function public.review_milestone_submission(p_submission_id uuid, p_decision text, p_feedback text)
returns void language plpgsql security definer set search_path = '' as $$
declare current_user_id uuid := auth.uid(); project_id_value uuid; client_id_value uuid; freelancer_id_value uuid; milestone_id_value uuid;
begin
  if current_user_id is null or not exists (select 1 from public.profiles profile where profile.id = current_user_id and profile.role = 'client' and profile.role_confirmed) then
    raise exception 'A confirmed Client profile is required';
  end if;
  if p_decision is null or p_decision not in ('approve', 'request_revision') then raise exception 'Choose approve or request_revision'; end if;
  if p_decision = 'request_revision' and (p_feedback is null or char_length(trim(p_feedback)) not between 1 and 5000) then raise exception 'Revision feedback is required'; end if;
  select submission.project_id, project.client_id, submission.freelancer_id, submission.milestone_id
    into project_id_value, client_id_value, freelancer_id_value, milestone_id_value
    from public.milestone_submissions submission join public.projects project on project.id = submission.project_id
    where submission.id = p_submission_id for update of submission;
  if not found or client_id_value <> current_user_id then raise exception 'Submission was not found on a project you own'; end if;
  perform 1 from public.project_memberships membership where membership.project_id = project_id_value
    and membership.freelancer_id = freelancer_id_value and membership.status = 'active' for update;
  if not found then raise exception 'The submitting Freelancer is no longer assigned to this project'; end if;
  update public.milestone_submissions set status = case when p_decision = 'approve' then 'approved' else 'revision_requested' end,
    review_feedback = nullif(trim(p_feedback), ''), reviewed_by = current_user_id, reviewed_at = now(), updated_at = now()
    where id = p_submission_id and status = 'submitted';
  if not found then raise exception 'Only a submitted deliverable can be reviewed'; end if;
  update public.project_milestones set status = case when p_decision = 'approve' then 'approved' else 'revision_requested' end,
    approved_by = case when p_decision = 'approve' then current_user_id else null end,
    approved_at = case when p_decision = 'approve' then now() else null end
    where id = milestone_id_value and status = 'submitted';
  if not found then raise exception 'Milestone is no longer awaiting review'; end if;
  insert into public.notifications (user_id, actor_id, project_id, kind, title, body)
    values (freelancer_id_value, current_user_id, project_id_value,
      case when p_decision = 'approve' then 'milestone_approved' else 'revision_requested' end,
      case when p_decision = 'approve' then 'Milestone approved' else 'Revision requested' end,
      case when p_decision = 'approve' then 'The Client approved your milestone submission.' else 'The Client requested changes to your milestone submission.' end);
end $$;

revoke all on function public.start_project_milestone(uuid) from public, anon;
revoke all on function public.submit_milestone_deliverable(uuid, text, text, jsonb) from public, anon;
revoke all on function public.review_milestone_submission(uuid, text, text) from public, anon;
grant execute on function public.start_project_milestone(uuid) to authenticated;
grant execute on function public.submit_milestone_deliverable(uuid, text, text, jsonb) to authenticated;
grant execute on function public.review_milestone_submission(uuid, text, text) to authenticated;

notify pgrst, 'reload schema';
