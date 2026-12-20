-- Safety permit workflow and mandatory permit gate for work orders.
create or replace function public.create_work_order_v3(
 p_factory_id uuid,p_department_id uuid,p_machine_id uuid,p_title text,
 p_description text default null,p_category text default null,p_priority text default 'Normal',
 p_work_type text default 'Breakdown',p_estimated_cost_pkr numeric default 0,
 p_target_date date default null,p_is_emergency boolean default false,
 p_emergency_authorizer text default null,p_emergency_reason text default null,
 p_requires_safety_permit boolean default false
)
returns public.work_orders language plpgsql security definer set search_path = ''
as $function$
declare v_row public.work_orders;
begin
 if (select auth.uid()) is null then raise exception 'Authentication required'; end if;
 if p_estimated_cost_pkr is null or p_estimated_cost_pkr<0 then raise exception 'Estimated cost must be zero or greater'; end if;
 if not exists(select 1 from public.maintenance_master_options where option_type='category' and option_value=p_category and active) then raise exception 'Select an active complaint category'; end if;
 if not exists(select 1 from public.maintenance_master_options where option_type='priority' and option_value=p_priority and active) then raise exception 'Select an active complaint priority'; end if;
 if not exists(select 1 from public.maintenance_master_options where option_type='work_type' and option_value=p_work_type and active) then raise exception 'Select an active maintenance work type'; end if;
 if p_machine_id is not null and not exists(select 1 from public.machines where id=p_machine_id and factory_id=p_factory_id and (department_id is null or department_id=p_department_id) and active) then
   raise exception 'Machine must be active and belong to the selected factory and department';
 end if;
 v_row:=public.create_work_order(p_factory_id,p_department_id,p_machine_id,p_title,p_description,p_category,p_priority,p_is_emergency,p_emergency_authorizer,p_emergency_reason,p_target_date);
 update public.work_orders set work_type=p_work_type,estimated_cost_pkr=p_estimated_cost_pkr,requires_safety_permit=p_requires_safety_permit
 where id=v_row.id returning * into v_row;
 insert into public.audit_logs(factory_id,actor_id,action,entity_type,entity_id,details)
 values(p_factory_id,(select auth.uid()),'WORK_ORDER_DETAILS_RECORDED','work_order',v_row.id,
   jsonb_build_object('work_type',p_work_type,'estimated_cost_pkr',p_estimated_cost_pkr,'requires_safety_permit',p_requires_safety_permit));
 return v_row;
end;
$function$;
revoke all on function public.create_work_order_v3(uuid,uuid,uuid,text,text,text,text,text,numeric,date,boolean,text,text,boolean) from public,anon;
grant execute on function public.create_work_order_v3(uuid,uuid,uuid,text,text,text,text,text,numeric,date,boolean,text,text,boolean) to authenticated;

create or replace function public.create_work_order_safety_permit(p_work_order_id uuid,p_permit_type text,p_hazards text default null,p_precautions text default null)
returns uuid language plpgsql security definer set search_path = ''
as $function$
declare v_factory uuid; v_department uuid; v_status text; v_permit_id uuid;
begin
 if (select auth.uid()) is null then raise exception 'Authentication required'; end if;
 select factory_id,department_id,status into v_factory,v_department,v_status from public.work_orders where id=p_work_order_id for update;
 if v_factory is null then raise exception 'Work order not found'; end if;
 if not private.has_department_access(v_factory,v_department) then raise exception 'Not authorized for this department'; end if;
 if not private.has_permission(v_factory,'safety','create') then raise exception 'Not authorized to create safety permits'; end if;
 if not private.module_is_enabled('safety') then raise exception 'Safety module disabled'; end if;
 if v_status in ('Closed','Cancelled') then raise exception 'Cannot add a permit to a closed or cancelled work order'; end if;
 if p_permit_type not in ('Electrical permit','Mechanical permit','Hot work','Confined space','Working at height','LOTO','General maintenance') then raise exception 'Invalid permit type'; end if;
 insert into public.safety_permits(work_order_id,permit_type,hazards,precautions,cleared) values(p_work_order_id,p_permit_type,p_hazards,p_precautions,false) returning id into v_permit_id;
 insert into public.audit_logs(factory_id,actor_id,action,entity_type,entity_id,details)
 values(v_factory,(select auth.uid()),'SAFETY_PERMIT_CREATED','work_order',p_work_order_id,jsonb_build_object('permit_id',v_permit_id,'permit_type',p_permit_type));
 return v_permit_id;
end;
$function$;
revoke all on function public.create_work_order_safety_permit(uuid,text,text,text) from public,anon;
grant execute on function public.create_work_order_safety_permit(uuid,text,text,text) to authenticated;

create or replace function public.approve_work_order_safety_permit(p_permit_id uuid)
returns void language plpgsql security definer set search_path = ''
as $function$
declare v_factory uuid; v_department uuid; v_work_order_id uuid; v_cleared boolean;
begin
 if (select auth.uid()) is null then raise exception 'Authentication required'; end if;
 select w.factory_id,w.department_id,s.work_order_id,s.cleared into v_factory,v_department,v_work_order_id,v_cleared
 from public.safety_permits s join public.work_orders w on w.id=s.work_order_id where s.id=p_permit_id for update of s;
 if v_factory is null then raise exception 'Safety permit not found'; end if;
 if not private.has_department_access(v_factory,v_department) then raise exception 'Not authorized for this department'; end if;
 if not private.has_permission(v_factory,'safety','approve') then raise exception 'Not authorized to clear safety permits'; end if;
 if not private.module_is_enabled('safety') then raise exception 'Safety module disabled'; end if;
 if v_cleared then raise exception 'Safety permit is already cleared'; end if;
 update public.safety_permits set cleared=true,approved_by=(select auth.uid()),approved_at=now() where id=p_permit_id;
 insert into public.audit_logs(factory_id,actor_id,action,entity_type,entity_id,details)
 values(v_factory,(select auth.uid()),'SAFETY_PERMIT_CLEARED','work_order',v_work_order_id,jsonb_build_object('permit_id',p_permit_id));
end;
$function$;
revoke all on function public.approve_work_order_safety_permit(uuid) from public,anon;
grant execute on function public.approve_work_order_safety_permit(uuid) to authenticated;

create or replace function public.submit_engineer_work_log(
 p_work_order_id uuid,p_arrival_location text default null,p_inspection text default null,
 p_diagnosis text default null,p_work_performed text default null,p_parts_used text default null,
 p_labor_hours numeric default 0,p_testing text default null,p_completion_report text default null,
 p_submit_completion boolean default false
)
returns uuid language plpgsql security definer set search_path = ''
as $function$
declare v_factory uuid; v_department uuid; v_status text; v_assigned uuid; v_log_id uuid; v_requires_permit boolean;
begin
 if (select auth.uid()) is null then raise exception 'Authentication required'; end if;
 if p_labor_hours is null or p_labor_hours<0 or p_labor_hours>24 then raise exception 'Labor hours must be between 0 and 24'; end if;
 select factory_id,department_id,status,assigned_engineer,requires_safety_permit into v_factory,v_department,v_status,v_assigned,v_requires_permit
 from public.work_orders where id=p_work_order_id for update;
 if v_factory is null then raise exception 'Work order not found'; end if;
 if v_assigned is distinct from (select auth.uid()) then raise exception 'Only the assigned engineer can submit work logs'; end if;
 if not private.has_department_access(v_factory,v_department) then raise exception 'Not authorized for this department'; end if;
 if not private.module_is_enabled('complaints') then raise exception 'Complaints module disabled'; end if;
 if v_status not in ('Approved','Assigned','In progress','Reopened','Awaiting material','Rejected for further work') then raise exception 'This work order does not accept engineer updates'; end if;
 if v_requires_permit and (
   not exists(select 1 from public.safety_permits s where s.work_order_id=p_work_order_id)
   or exists(select 1 from public.safety_permits s where s.work_order_id=p_work_order_id and not s.cleared)
 ) then raise exception 'Work cannot start: all required safety permits must be issued and cleared'; end if;
 if p_submit_completion and nullif(trim(coalesce(p_completion_report,'')),'') is null then raise exception 'A detailed completion report is required'; end if;
 insert into public.work_order_logs(work_order_id,engineer_id,arrival_location,inspection,diagnosis,work_performed,parts_used,labor_hours,testing,completion_report)
 values(p_work_order_id,(select auth.uid()),p_arrival_location,p_inspection,p_diagnosis,p_work_performed,p_parts_used,p_labor_hours,p_testing,p_completion_report)
 returning id into v_log_id;
 update public.work_orders set status=case when p_submit_completion then 'Awaiting factory manager verification' else 'In progress' end where id=p_work_order_id;
 insert into public.audit_logs(factory_id,actor_id,action,entity_type,entity_id,details)
 values(v_factory,(select auth.uid()),case when p_submit_completion then 'ENGINEER_COMPLETION_SUBMITTED' else 'ENGINEER_PROGRESS_RECORDED' end,
 'work_order',p_work_order_id,jsonb_build_object('log_id',v_log_id,'labor_hours',p_labor_hours));
 return v_log_id;
end;
$function$;
revoke all on function public.submit_engineer_work_log(uuid,text,text,text,text,text,numeric,text,text,boolean) from public,anon;
grant execute on function public.submit_engineer_work_log(uuid,text,text,text,text,text,numeric,text,text,boolean) to authenticated;
