-- Engineer assignment, site work logs, photo audit and completion verification.
-- This migration is applied to the hosted Supabase project.

create index if not exists work_order_logs_work_order_logged_idx
  on public.work_order_logs(work_order_id, logged_at desc);
create index if not exists work_order_attachments_work_order_created_idx
  on public.work_order_attachments(work_order_id, created_at desc);
create index if not exists user_factory_roles_active_engineer_idx
  on public.user_factory_roles(factory_id, department_id, user_id)
  where active and role = 'Maintenance Engineer'::public.fmms_role;

create or replace function public.assign_work_order_engineer(p_work_order_id uuid,p_engineer_id uuid)
returns void language plpgsql security definer set search_path = ''
as $function$
declare v_factory uuid; v_department uuid; v_status text;
begin
  if (select auth.uid()) is null then raise exception 'Authentication required'; end if;
  select factory_id,department_id,status into v_factory,v_department,v_status
  from public.work_orders where id=p_work_order_id for update;
  if v_factory is null then raise exception 'Work order not found'; end if;
  if not private.has_department_access(v_factory,v_department) then raise exception 'Not authorized for this department'; end if;
  if not private.has_permission(v_factory,'complaints','edit') then raise exception 'Not authorized to assign engineers'; end if;
  if not private.module_is_enabled('complaints') then raise exception 'Complaints module disabled'; end if;
  if v_status not in ('Approved','Assigned','In progress','Reopened','Awaiting material') then raise exception 'Work order must be approved before engineer assignment'; end if;
  if not exists (
    select 1 from public.profiles p join public.user_factory_roles r on r.user_id=p.id
    where p.id=p_engineer_id and p.active and r.active
      and r.role='Maintenance Engineer'::public.fmms_role
      and r.factory_id=v_factory
      and (r.department_id is null or r.department_id=v_department)
  ) then raise exception 'Select an active Maintenance Engineer assigned to this factory and department'; end if;
  update public.work_orders set assigned_engineer=p_engineer_id,
    status=case when status='Approved' then 'Assigned' else status end
  where id=p_work_order_id;
  insert into public.audit_logs(factory_id,actor_id,action,entity_type,entity_id,details)
  values(v_factory,(select auth.uid()),'WORK_ORDER_ENGINEER_ASSIGNED','work_order',p_work_order_id,
    jsonb_build_object('assigned_engineer',p_engineer_id));
end;
$function$;
revoke all on function public.assign_work_order_engineer(uuid,uuid) from public,anon;
grant execute on function public.assign_work_order_engineer(uuid,uuid) to authenticated;

create or replace function public.submit_engineer_work_log(
 p_work_order_id uuid,p_arrival_location text default null,p_inspection text default null,
 p_diagnosis text default null,p_work_performed text default null,p_parts_used text default null,
 p_labor_hours numeric default 0,p_testing text default null,p_completion_report text default null,
 p_submit_completion boolean default false
)
returns uuid language plpgsql security definer set search_path = ''
as $function$
declare v_factory uuid; v_department uuid; v_status text; v_assigned uuid; v_log_id uuid;
begin
 if (select auth.uid()) is null then raise exception 'Authentication required'; end if;
 if p_labor_hours is null or p_labor_hours<0 or p_labor_hours>24 then raise exception 'Labor hours must be between 0 and 24'; end if;
 select factory_id,department_id,status,assigned_engineer into v_factory,v_department,v_status,v_assigned
 from public.work_orders where id=p_work_order_id for update;
 if v_factory is null then raise exception 'Work order not found'; end if;
 if v_assigned is distinct from (select auth.uid()) then raise exception 'Only the assigned engineer can submit work logs'; end if;
 if not private.has_department_access(v_factory,v_department) then raise exception 'Not authorized for this department'; end if;
 if not private.module_is_enabled('complaints') then raise exception 'Complaints module disabled'; end if;
 if v_status not in ('Approved','Assigned','In progress','Reopened','Awaiting material','Rejected for further work') then raise exception 'This work order does not accept engineer updates'; end if;
 if p_submit_completion and nullif(trim(coalesce(p_completion_report,'')),'') is null then raise exception 'A detailed completion report is required'; end if;
 insert into public.work_order_logs(work_order_id,engineer_id,arrival_location,inspection,diagnosis,work_performed,parts_used,labor_hours,testing,completion_report)
 values(p_work_order_id,(select auth.uid()),p_arrival_location,p_inspection,p_diagnosis,p_work_performed,p_parts_used,p_labor_hours,p_testing,p_completion_report)
 returning id into v_log_id;
 update public.work_orders set status=case when p_submit_completion then 'Awaiting factory manager verification' else 'In progress' end
 where id=p_work_order_id;
 insert into public.audit_logs(factory_id,actor_id,action,entity_type,entity_id,details)
 values(v_factory,(select auth.uid()),case when p_submit_completion then 'ENGINEER_COMPLETION_SUBMITTED' else 'ENGINEER_PROGRESS_RECORDED' end,
 'work_order',p_work_order_id,jsonb_build_object('log_id',v_log_id,'labor_hours',p_labor_hours));
 return v_log_id;
end;
$function$;
revoke all on function public.submit_engineer_work_log(uuid,text,text,text,text,text,numeric,text,text,boolean) from public,anon;
grant execute on function public.submit_engineer_work_log(uuid,text,text,text,text,text,numeric,text,text,boolean) to authenticated;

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
 if not private.has_permission(v_factory,'complaints','edit') then raise exception 'Not authorized to verify completion'; end if;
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

create or replace function private.audit_work_order_attachment()
returns trigger language plpgsql security definer set search_path = ''
as $function$
declare v_factory uuid;
begin
 select factory_id into v_factory from public.work_orders where id=new.work_order_id;
 insert into public.audit_logs(factory_id,actor_id,action,entity_type,entity_id,details)
 values(v_factory,new.uploaded_by,'WORK_ORDER_PHOTO_UPLOADED','work_order',new.work_order_id,
   jsonb_build_object('attachment_id',new.id,'caption',new.caption));
 return new;
end;
$function$;
revoke all on function private.audit_work_order_attachment() from public,anon,authenticated;
drop trigger if exists work_order_attachment_audit on public.work_order_attachments;
create trigger work_order_attachment_audit after insert on public.work_order_attachments
for each row execute function private.audit_work_order_attachment();
