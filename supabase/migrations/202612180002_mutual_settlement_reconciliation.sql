-- Mutual participant settlement is a finalized, conserved disposition of unresolved principal.
alter table public.lifecycle_receipts
  add column settled_client numeric not null default 0 check (settled_client>=0 and settled_client=trunc(settled_client)),
  add column settled_freelancer numeric not null default 0 check (settled_freelancer>=0 and settled_freelancer=trunc(settled_freelancer));
alter table public.lifecycle_receipts drop constraint lifecycle_receipts_check;
alter table public.lifecycle_receipts drop constraint lifecycle_receipts_check1;
alter table public.lifecycle_receipts add constraint lifecycle_receipts_conservation_check
  check (client_id<>freelancer_id and released+refunded+settled_client+settled_freelancer<=deposited);
alter table public.lifecycle_receipts add constraint lifecycle_receipts_close_check
  check ((operation='close' and rent_returned=rent_reserved and released+refunded+settled_client+settled_freelancer=deposited)
      or (operation<>'close' and rent_returned=0));
alter table public.lifecycle_receipts drop constraint lifecycle_receipts_operation_check;
alter table public.lifecycle_receipts add constraint lifecycle_receipts_operation_check check (operation in (
  'open','accept','deposit','release','propose','confirm','dispute','respond','voteRefund','voteRelease','appeal',
  'execute','challenge','escalate','close','withdrawProposal','finalizeNoQuorum','offerSettlement','confirmSettlement'));

create or replace function public.index_local_lifecycle(
 p_project uuid,p_revision bigint,p_signature text,p_slot bigint,p_operation text,
 p_items jsonb,p_rent bigint
) returns void language plpgsql security definer set search_path='' as $$
declare
 prev public.lifecycle_receipts%rowtype;
 c uuid; f uuid; item jsonb; old_item jsonb; idx int:=0;
 expected numeric[]; v numeric; d numeric; status text; offered boolean;
 share_client numeric; share_freelancer numeric;
 total numeric:=0; deposits numeric:=0; payments numeric:=0; returns numeric:=0;
 settled_c numeric:=0; settled_f numeric:=0; changed_settlements int:=0;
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
    or (p_revision=1)<>(p_operation='open') or (p_revision>1 and (prev.client_id<>c or prev.freelancer_id<>f))
    or p_rent<>coalesce(prev.rent_reserved,p_rent) then
   raise exception 'Conflicting, terminal or missing revision';
 end if;
 select array_agg(amount*1000000000 order by sequence_number) into expected
   from public.project_milestones where project_id=p_project;
 if expected is null or cardinality(expected)<>jsonb_array_length(p_items) then raise exception 'Incorrect schedule'; end if;
 for item in select * from jsonb_array_elements(p_items) loop
   old_item:=prev.allocations->idx;
   idx:=idx+1;
   v:=(item->>'amount')::numeric;
   d:=(item->>'deposited')::numeric;
   status:=item->>'phase';
   offered:=coalesce((item->>'settlementOffered')::boolean,false);
   share_client:=coalesce((item->>'settlementClientAmount')::numeric,0);
   share_freelancer:=coalesce((item->>'settlementFreelancerAmount')::numeric,0);
   if v is distinct from expected[idx] or d is null or d<>trunc(d) or d<0 or d>v or status is null
     or status not in ('pending','released','refunded','disputed','proposed','appealed','inactive','review','unresolved','settled')
     or (offered and (jsonb_object_length(item)<>6 or item<>jsonb_build_object(
       'amount',item->>'amount','deposited',item->>'deposited','phase',status,'settlementOffered',offered,
       'settlementClientAmount',item->>'settlementClientAmount','settlementFreelancerAmount',item->>'settlementFreelancerAmount')))
     or (not offered and (jsonb_object_length(item)<>3 or item<>jsonb_build_object(
       'amount',item->>'amount','deposited',item->>'deposited','phase',status)))
     or (p_revision=1 and (d<>0 or status<>'pending' or offered or share_client<>0 or share_freelancer<>0))
     or (old_item->>'phase' in ('refunded','released','settled') and item<>old_item)
     or d<(old_item->>'deposited')::numeric
     or (d>(old_item->>'deposited')::numeric and (p_operation<>'deposit' or old_item->>'phase'<>'pending'))
     or (status='released' and d<>v)
     or (status='settled' and (not offered or share_client+share_freelancer<>d))
     or (offered and (status not in ('unresolved','settled') or share_client+share_freelancer<>d))
     or (not offered and (share_client<>0 or share_freelancer<>0))
     or (p_operation in ('close','confirm') and status not in ('released','refunded','settled')) then
      raise exception 'Allocation conservation violation';
   end if;
   if p_revision>1 and status='settled' and old_item->>'phase'<>'settled' then
     if p_operation<>'confirmSettlement' or old_item->>'phase'<>'unresolved'
        or (old_item->>'settlementOffered')::boolean is distinct from true
        or item->>'settlementClientAmount'<>old_item->>'settlementClientAmount'
        or item->>'settlementFreelancerAmount'<>old_item->>'settlementFreelancerAmount' then
       raise exception 'Settlement confirmation mismatch';
     end if;
     changed_settlements:=changed_settlements+1;
   elsif p_revision>1 and status='unresolved' and offered and item<>old_item then
     if p_operation<>'offerSettlement' or old_item->>'phase'<>'unresolved' then
       raise exception 'Settlement offer mismatch';
     end if;
     changed_settlements:=changed_settlements+1;
   elsif p_revision>1 and (share_client<>(old_item->>'settlementClientAmount')::numeric
       or share_freelancer<>(old_item->>'settlementFreelancerAmount')::numeric
       or offered<>(old_item->>'settlementOffered')::boolean) then
     if p_operation<>'offerSettlement' or status<>'unresolved' then raise exception 'Settlement terms changed'; end if;
     changed_settlements:=changed_settlements+1;
   end if;
   total:=total+v; deposits:=deposits+d;
   if status='released' then payments:=payments+d; end if;
   if status='refunded' then returns:=returns+d; end if;
   if status='settled' then settled_c:=settled_c+share_client; settled_f:=settled_f+share_freelancer; end if;
 end loop;
 if p_operation='offerSettlement' and changed_settlements=0 and exists(
      select 1 from jsonb_array_elements(p_items) with ordinality a(value,ordinality)
      join jsonb_array_elements(prev.allocations) with ordinality b(value,ordinality) using (ordinality)
      where a.value->>'phase'='unresolved' and (a.value->>'settlementOffered')::boolean is true
        and b.value->>'phase'='unresolved' and (b.value->>'settlementOffered')::boolean is true) then
   changed_settlements:=1;
 end if;
 if changed_settlements>1 or (p_operation in ('offerSettlement','confirmSettlement') and changed_settlements<>1)
   or (p_operation not in ('offerSettlement','confirmSettlement') and changed_settlements<>0)
   or (payments>coalesce(prev.released,0) and p_operation not in ('release','execute'))
   or (returns>coalesce(prev.refunded,0) and p_operation not in ('confirm','execute'))
   or (settled_c>coalesce(prev.settled_client,0) or settled_f>coalesce(prev.settled_freelancer,0))
      and p_operation<>'confirmSettlement'
   or (p_operation='deposit' and deposits<=prev.deposited)
   or (payments>coalesce(prev.released,0) and returns>coalesce(prev.refunded,0))
   or payments+returns+settled_c+settled_f>deposits then raise exception 'Invalid accounting transition'; end if;
 insert into public.lifecycle_receipts(project_id,client_id,freelancer_id,revision,signature,finalized_slot,
   operation,allocations,total,deposited,released,refunded,settled_client,settled_freelancer,rent_reserved,rent_returned)
 values (p_project,c,f,p_revision,p_signature,p_slot,p_operation,p_items,total,deposits,payments,returns,settled_c,settled_f,p_rent,
   case when p_operation='close' then p_rent else 0 end);
 insert into public.notifications(user_id,project_id,kind,title,body)
 select recipient,p_project,'lifecycle_finalized','Local escrow update',
   case when p_operation in ('appeal','escalate','finalizeNoQuorum') then 'The affected allocation remains held pending participant agreement.'
   else 'Verified local action ' || p_operation || ' at revision ' || p_revision::text || '.' end
 from unnest(array[c,f]) as recipient;
end;
$$;
revoke all on function public.index_local_lifecycle(uuid,bigint,text,bigint,text,jsonb,bigint) from public,anon,authenticated;
grant execute on function public.index_local_lifecycle(uuid,bigint,text,bigint,text,jsonb,bigint) to service_role;
notify pgrst, 'reload schema';
