-- Restrict final completion verification to the Factory Manager or Super Admin.
create or replace function public.verify_work_order_completion(p_work_order_id uuid,p_accepted boolean,p_verification_note text default null)
returns void language plpgsql security definer set search_path = ''
as $function$
declare v_factory uuid; v_department uuid; v_status text;
begin
 if (select auth.uid()) is null then raise exception 'Authentication required'; end if;
 select factory_id,department_id,status into v_factory,v_department,v_status
 from public.work_orders where id=p_work_order_id for update;
 if v_factory is null then raise exception 'Work order not found'; end if;
 if not private.has_department_access(v_factory,v_department) then raise exception 'Not authorized for this department'; end if;
 if not exists (
   select 1 from public.user_factory_roles r
   where r.user_id=(select auth.uid()) and r.active
     and r.role='Factory Manager'::public.fmms_role
     and r.factory_id=v_factory
     and (r.department_id is null or r.department_id=v_department)
 ) and not private.is_super_admin() then
   raise exception 'Only the Factory Manager or Super Admin can verify completion';
 end if;
 if not private.module_is_enabled('complaints') then raise exception 'Complaints module disabled'; end if;
 if v_status<>'Awaiting factory manager verification' then raise exception 'Work order is not awaiting completion verification'; end if;
 if not p_accepted and nullif(trim(coalesce(p_verification_note,'')),'') is null then raise exception 'A reason is required when rejecting completion'; end if;
 if p_accepted then
   update public.work_orders set status='Closed',verified_by=(select auth.uid()),verified_at=now(),closed_at=now() where id=p_work_order_id;
 else
   update public.work_orders set status='Rejected for further work',verified_by=(select auth.uid()),verified_at=now() where id=p_work_order_id;
 end if;
 insert into public.audit_logs(factory_id,actor_id,action,entity_type,entity_id,details)
 values(v_factory,(select auth.uid()),case when p_accepted then 'WORK_ORDER_COMPLETION_ACCEPTED' else 'WORK_ORDER_COMPLETION_REJECTED' end,
 'work_order',p_work_order_id,jsonb_build_object('note',p_verification_note));
end;
$function$;
revoke all on function public.verify_work_order_completion(uuid,boolean,text) from public,anon;
grant execute on function public.verify_work_order_completion(uuid,boolean,text) to authenticated;
