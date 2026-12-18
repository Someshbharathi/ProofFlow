-- Local v2 index. Only the finalized verifier may write immutable receipts.
create table public.lifecycle_receipts (
  project_id uuid not null references public.projects(id) on delete restrict,
  client_id uuid not null references auth.users(id) on delete restrict,
  freelancer_id uuid not null references auth.users(id) on delete restrict,
  revision bigint not null check (revision > 0),
  signature text not null unique check (signature ~ '^[1-9A-HJ-NP-Za-km-z]{64,88}$'),
  finalized_slot bigint not null check (finalized_slot > 0),
  indexed_at timestamptz not null default now(),
  operation text not null check (operation in ('open','accept','deposit','release','propose','confirm',
    'dispute','respond','voteRefund','voteRelease','appeal','execute','challenge','escalate','close','withdrawProposal')),
  allocations jsonb not null check (jsonb_typeof(allocations)='array' and jsonb_array_length(allocations) between 1 and 32),
  total numeric not null check (total > 0 and total <= 18446744073709551615 and total=trunc(total)),
  deposited numeric not null check (deposited between 0 and total and deposited=trunc(deposited)),
  released numeric not null check (released>=0 and released=trunc(released)),
  refunded numeric not null check (refunded>=0 and refunded=trunc(refunded)),
  rent_reserved bigint not null check (rent_reserved>0),
  rent_returned bigint not null check (rent_returned>=0),
  primary key (project_id, revision),
  check (client_id<>freelancer_id and released+refunded<=deposited),
  check ((operation='close' and rent_returned=rent_reserved and released+refunded=deposited)
      or (operation<>'close' and rent_returned=0))
);
alter table public.lifecycle_receipts enable row level security;
revoke all on public.lifecycle_receipts from public, anon, authenticated, service_role;
grant select on public.lifecycle_receipts to authenticated,service_role;
create policy "Recorded participants read finalized receipts" on public.lifecycle_receipts
for select to authenticated using ((select auth.uid()) in (client_id, freelancer_id));

alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind in (
  'application_received','application_accepted','application_rejected','invitation_received',
  'invitation_accepted','invitation_declined','milestone_started','deliverable_submitted',
  'revision_requested','deliverable_resubmitted','milestone_approved','lifecycle_finalized'));

create function public.index_local_lifecycle(
 p_project uuid,p_revision bigint,p_signature text,p_slot bigint,p_operation text,
 p_items jsonb,p_rent bigint
) returns void language plpgsql security definer set search_path='' as $$
declare
 prev public.lifecycle_receipts%rowtype;
 c uuid; f uuid; item jsonb; old_item jsonb; idx int:=0;
 expected numeric[]; v numeric; d numeric; status text;
 total numeric:=0; deposits numeric:=0; payments numeric:=0; returns numeric:=0;
begin
 select client_id into strict c from public.projects where id=p_project and status='in_progress' for update;
 select freelancer_id into strict f from public.project_memberships
   where project_id=p_project and client_id=c and status='active';
 if exists (select 1 from public.project_escrows where project_id=p_project) then
   raise exception 'Existing v1 project';
 end if;
 if exists (select 1 from public.lifecycle_receipts where project_id=p_project and revision=p_revision
      and signature=p_signature and finalized_slot=p_slot and operation=p_operation and allocations=p_items and rent_reserved=p_rent)
   then return; end if;
 select * into prev from public.lifecycle_receipts where project_id=p_project order by revision desc limit 1;
 if p_revision<>coalesce(prev.revision,0)+1 or prev.operation='close' or p_slot<prev.finalized_slot
    or (p_revision=1)<>(p_operation='open') or prev.client_id<>c or prev.freelancer_id<>f or p_rent<>prev.rent_reserved then
   raise exception 'Conflicting, terminal or missing revision';
 end if;
 select array_agg(amount*1000000000 order by sequence_number) into expected from public.project_milestones where project_id=p_project;
 if expected is null or cardinality(expected)<>jsonb_array_length(p_items) then raise exception 'Incorrect schedule'; end if;
 for item in select * from jsonb_array_elements(p_items) loop
   old_item:=prev.allocations->idx;
   idx:=idx+1;
   v:=(item->>'amount')::numeric;
   d:=(item->>'deposited')::numeric;
   status:=item->>'phase';
   if v is distinct from expected[idx] or d is null or d<>trunc(d) or d<0 or d>v or status is null
     or status not in ('pending','released','refunded','disputed','proposed','appealed','inactive','review')
     or item<>jsonb_build_object('amount',item->>'amount','deposited',item->>'deposited','phase',status)
     or (p_revision=1 and (d<>0 or status<>'pending'))
     or (old_item->>'phase' in ('refunded','released') and item<>old_item)
     or d<(old_item->>'deposited')::numeric
     or (d>(old_item->>'deposited')::numeric and (p_operation<>'deposit' or old_item->>'phase'<>'pending'))
     or (status='released' and d<>v)
     or (p_operation in ('close','confirm') and status not in ('released','refunded')) then
      raise exception 'Allocation conservation violation';
   end if;
   total:=total+v; deposits:=deposits+d;
   if status='released' then payments:=payments+d; end if;
   if status='refunded' then returns:=returns+d; end if;
 end loop;
 if (payments>coalesce(prev.released,0) and p_operation not in ('release','execute'))
   or (returns>coalesce(prev.refunded,0) and p_operation not in ('confirm','execute'))
   or (p_operation='deposit' and deposits<=prev.deposited)
   or (payments>prev.released and returns>prev.refunded) then raise exception 'Invalid accounting transition'; end if;
 insert into public.lifecycle_receipts(project_id,client_id,freelancer_id,revision,signature,finalized_slot,
   operation,allocations,total,deposited,released,refunded,rent_reserved,rent_returned)
 values (p_project,c,f,p_revision,p_signature,p_slot,p_operation,p_items,total,deposits,payments,returns,p_rent,
   case when p_operation='close' then p_rent else 0 end);
 insert into public.notifications(user_id,project_id,kind,title,body)
 select recipient,p_project,'lifecycle_finalized','Local escrow update',
   case when p_operation in ('appeal','escalate') then 'Supervisor review required. The affected allocation stays locked.'
   else 'Verified local action ' || p_operation || ' at revision ' || p_revision::text || '.' end
 from unnest(array[c,f]) as recipient;
end;
$$;
revoke all on function public.index_local_lifecycle(uuid,bigint,text,bigint,text,jsonb,bigint) from public,anon,authenticated;
grant execute on function public.index_local_lifecycle(uuid,bigint,text,bigint,text,jsonb,bigint) to service_role;

create function public.guard_lifecycle_schedule() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if exists (select 1 from public.lifecycle_receipts
     where project_id=case when tg_op='DELETE' then old.project_id else new.project_id end)
    or (tg_op='UPDATE' and exists(select 1 from public.lifecycle_receipts where project_id=old.project_id)) then
   raise exception 'Local escrow terms already locked';
 end if;
 if tg_op='DELETE' then return old; end if;
 return new;
end;
$$;
revoke all on function public.guard_lifecycle_schedule() from public,anon,authenticated,service_role;
create trigger guard_v2_milestones before insert or delete or update of project_id,sequence_number,amount,currency
 on public.project_milestones for each row execute function public.guard_lifecycle_schedule();
create trigger guard_v2_duplicate before insert or update of project_id on public.project_escrows
 for each row execute function public.guard_lifecycle_schedule();
notify pgrst, 'reload schema';
