-- Enforce department scope across departments and preventive maintenance.
create or replace function private.has_factory_wide_access(target_factory uuid)
returns boolean language sql stable security definer set search_path=''
as $function$
  select private.is_super_admin() or exists (
    select 1 from public.user_factory_roles r
    where r.user_id=(select auth.uid()) and r.active
      and (r.factory_id=target_factory or r.role='Central Management')
      and r.department_id is null
  );
$function$;

create or replace function private.has_machine_department_access(target_machine uuid,target_factory uuid)
returns boolean language sql stable security definer set search_path=''
as $function$
  select (select auth.uid()) is not null and exists (
    select 1 from public.machines m
    where m.id=target_machine and m.factory_id=target_factory
      and private.has_department_access(m.factory_id,m.department_id)
  );
$function$;
revoke all on function private.has_factory_wide_access(uuid) from public,anon;
revoke all on function private.has_machine_department_access(uuid,uuid) from public,anon;
grant usage on schema private to authenticated;
grant execute on function private.has_factory_wide_access(uuid) to authenticated;
grant execute on function private.has_machine_department_access(uuid,uuid) to authenticated;

drop policy if exists "departments read scoped" on public.departments;
drop policy if exists "departments insert by permission" on public.departments;
drop policy if exists "departments update by permission" on public.departments;
create policy "departments read by department scope" on public.departments for select to authenticated
using (private.has_department_access(factory_id,id) and private.has_permission(factory_id,'factories','view'));
create policy "departments create by factory wide permission" on public.departments for insert to authenticated
with check (private.has_factory_wide_access(factory_id) and private.has_permission(factory_id,'factories','edit') and private.module_is_enabled('factories'));
create policy "departments edit by department permission" on public.departments for update to authenticated
using (private.has_department_access(factory_id,id) and private.has_permission(factory_id,'factories','edit') and private.module_is_enabled('factories'))
with check (private.has_department_access(factory_id,id) and private.has_permission(factory_id,'factories','edit') and private.module_is_enabled('factories'));

drop policy if exists "pm scoped read" on public.preventive_maintenance;
drop policy if exists "pm create by permission" on public.preventive_maintenance;
drop policy if exists "pm edit by permission" on public.preventive_maintenance;
drop policy if exists "pm delete by permission" on public.preventive_maintenance;
create policy "pm read by machine department scope" on public.preventive_maintenance for select to authenticated
using (private.has_machine_department_access(machine_id,factory_id) and private.has_permission(factory_id,'pm','view') and private.module_is_enabled('pm'));
create policy "pm create by machine department permission" on public.preventive_maintenance for insert to authenticated
with check (private.has_machine_department_access(machine_id,factory_id) and private.has_permission(factory_id,'pm','create') and private.module_is_enabled('pm'));
create policy "pm edit by machine department permission" on public.preventive_maintenance for update to authenticated
using (private.has_machine_department_access(machine_id,factory_id) and private.has_permission(factory_id,'pm','edit') and private.module_is_enabled('pm'))
with check (private.has_machine_department_access(machine_id,factory_id) and private.has_permission(factory_id,'pm','edit') and private.module_is_enabled('pm'));

drop policy if exists "vendors delete by permission" on public.vendors;
revoke delete on table public.vendors from anon,authenticated;
revoke delete on table public.preventive_maintenance from anon,authenticated;

-- SECURITY DEFINER PM functions must repeat the department check because they bypass RLS.
do $migration$
declare v_def text; v_old text; v_new text;
begin
 select pg_get_functiondef('public.create_preventive_maintenance_v2(uuid,uuid,text,text,date,uuid,boolean)'::regprocedure) into v_def;
 v_old := $old$if not exists(select 1 from public.machines m where m.id=p_machine_id and m.factory_id=p_factory_id and m.active) then raise exception 'Select an active machine in this factory'; end if;$old$;
 v_new := $new$if not exists(select 1 from public.machines m where m.id=p_machine_id and m.factory_id=p_factory_id and m.active and private.has_department_access(m.factory_id,m.department_id)) then raise exception 'Select an active machine in a department you are authorized to access'; end if;$new$;
 if position(v_old in v_def)=0 then raise exception 'Could not safely patch PM create authorization'; end if;
 execute replace(v_def,v_old,v_new);

 select pg_get_functiondef('public.update_preventive_maintenance_v2(uuid,text,text,date,uuid,boolean)'::regprocedure) into v_def;
 v_old := $old$declare v_uid uuid; v_factory uuid;$old$;
 v_new := $new$declare v_uid uuid; v_factory uuid; v_machine uuid;$new$;
 if position(v_old in v_def)=0 then raise exception 'Could not safely patch PM update declaration'; end if;
 v_def:=replace(v_def,v_old,v_new);
 v_old := $old$select factory_id into v_factory from public.preventive_maintenance where id=p_schedule_id for update;$old$;
 v_new := $new$select factory_id,machine_id into v_factory,v_machine from public.preventive_maintenance where id=p_schedule_id for update;$new$;
 if position(v_old in v_def)=0 then raise exception 'Could not safely patch PM update lookup'; end if;
 v_def:=replace(v_def,v_old,v_new);
 v_old := $old$if not private.module_is_enabled('pm') or not private.has_factory_access(v_factory) or not private.has_permission(v_factory,'pm','edit') then raise exception 'Preventive maintenance edit permission required'; end if;$old$;
 v_new := $new$if not private.module_is_enabled('pm') or not private.has_factory_access(v_factory) or not private.has_permission(v_factory,'pm','edit') or not private.has_machine_department_access(v_machine,v_factory) then raise exception 'Preventive maintenance edit permission and machine department access required'; end if;$new$;
 if position(v_old in v_def)=0 then raise exception 'Could not safely patch PM update authorization'; end if;
 execute replace(v_def,v_old,v_new);

 select pg_get_functiondef('public.complete_preventive_maintenance(uuid,jsonb,text)'::regprocedure) into v_def;
 v_old := $old$if not private.module_is_enabled('pm') or not private.has_factory_access(v_factory) then raise exception 'Preventive maintenance module or factory access is unavailable'; end if;$old$;
 v_new := $new$if not private.module_is_enabled('pm') or not private.has_factory_access(v_factory) or not private.has_machine_department_access(v_machine,v_factory) then raise exception 'Preventive maintenance module, factory, or machine department access is unavailable'; end if;$new$;
 if position(v_old in v_def)=0 then raise exception 'Could not safely patch PM completion authorization'; end if;
 execute replace(v_def,v_old,v_new);

 select pg_get_functiondef('public.generate_due_pm_work_orders(date)'::regprocedure) into v_def;
 v_old := $old$where pm.active and pm.due_date<=p_through_date and private.has_factory_access(pm.factory_id) and private.has_permission(pm.factory_id,'pm','view')$old$;
 v_new := $new$where pm.active and pm.due_date<=p_through_date and private.has_factory_access(pm.factory_id) and private.has_permission(pm.factory_id,'pm','view') and private.has_department_access(pm.factory_id,m.department_id)$new$;
 if position(v_old in v_def)=0 then raise exception 'Could not safely patch PM generation scope'; end if;
 execute replace(v_def,v_old,v_new);
end;
$migration$;
