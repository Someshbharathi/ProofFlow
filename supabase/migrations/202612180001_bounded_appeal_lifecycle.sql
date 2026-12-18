-- Appeal review is final after one bounded, unanimous panel round.
alter table public.lifecycle_receipts
  drop constraint lifecycle_receipts_operation_check;
alter table public.lifecycle_receipts
  add constraint lifecycle_receipts_operation_check check (operation in (
    'open','accept','deposit','release','propose','confirm','dispute','respond','voteRefund',
    'voteRelease','appeal','execute','challenge','escalate','close','withdrawProposal','finalizeNoQuorum'
  ));

create or replace function public.index_local_lifecycle(
 p_project uuid,p_revision bigint,p_signature text,p_slot bigint,p_operation text,
 p_items jsonb,p_rent bigint
) returns void language plpgsql security definer set search_path='' as $$
declare
 prev public.lifecycle_receipts%rowtype;
 c uuid; f uuid; item jsonb; old_item jsonb; idx int:=0;
 expected numeric[]; v numeric; d numeric; status text;
 total numeric:=0; deposits numeric:=0; payments numeric:=0; returns numeric:=0;
begin
 select client_id into strict c from public.projects where id=p_project and projects.status='in_progress' for update;
 select freelancer_id into strict f from public.project_memberships
   where project_id=p_project and client_id=c and project_memberships.status='active';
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
     or status not in ('pending','released','refunded','disputed','proposed','appealed','inactive','review','unresolved')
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
   case when p_operation='finalizeNoQuorum' then 'Appeal review ended without unanimous arbiter agreement. Principal remains held; no transfer occurred.'
     when p_operation in ('appeal','escalate') then 'Supervisor review required. The affected allocation stays locked.'
     else 'Verified local action ' || p_operation || ' at revision ' || p_revision::text || '.' end
 from unnest(array[c,f]) as recipient;
end;
$$;
revoke all on function public.index_local_lifecycle(uuid,bigint,text,bigint,text,jsonb,bigint) from public,anon,authenticated;
grant execute on function public.index_local_lifecycle(uuid,bigint,text,bigint,text,jsonb,bigint) to service_role;

notify pgrst, 'reload schema';
