-- Manual regression checks for department scope and soft-delete protection.
-- Run with the Supabase SQL editor after applying migrations; raises on any regression.
do $test$
declare v_enabled boolean; v_def text;
begin
  select relrowsecurity into v_enabled from pg_class where oid='public.machines'::regclass;
  if not coalesce(v_enabled,false) then raise exception 'machines RLS is not enabled'; end if;
  if has_table_privilege('authenticated','public.machines','DELETE') then raise exception 'authenticated can hard-delete machines'; end if;
  if has_table_privilege('authenticated','public.preventive_maintenance','DELETE') then raise exception 'authenticated can hard-delete PM schedules'; end if;
  if has_table_privilege('authenticated','public.vendors','DELETE') then raise exception 'authenticated can hard-delete vendors'; end if;
  if has_table_privilege('authenticated','public.safety_permits','DELETE') then raise exception 'authenticated can hard-delete safety permits'; end if;
  if has_table_privilege('authenticated','public.maintenance_master_options','DELETE') then raise exception 'authenticated can hard-delete maintenance options'; end if;
  if not exists(select 1 from pg_policies where schemaname='public' and tablename='machines' and cmd='SELECT' and qual like '%has_department_access%') then raise exception 'machine SELECT is not department-scoped'; end if;
  if not exists(select 1 from pg_policies where schemaname='public' and tablename='departments' and cmd='SELECT' and qual like '%has_department_access%') then raise exception 'department SELECT is not department-scoped'; end if;
  if not exists(select 1 from pg_policies where schemaname='public' and tablename='preventive_maintenance' and cmd='SELECT' and qual like '%has_machine_department_access%') then raise exception 'PM SELECT is not machine-department-scoped'; end if;
  if not exists(select 1 from pg_policies where schemaname='storage' and tablename='objects' and policyname='machine photos scoped read' and qual like '%objects.name%') then raise exception 'machine photo object path policy is not using objects.name'; end if;
  select pg_get_functiondef('public.create_preventive_maintenance_v2(uuid,uuid,text,text,date,uuid,boolean)'::regprocedure) into v_def;
  if v_def not like '%has_department_access%' then raise exception 'PM create RPC missing department check'; end if;
  select pg_get_functiondef('public.update_preventive_maintenance_v2(uuid,text,text,date,uuid,boolean)'::regprocedure) into v_def;
  if v_def not like '%has_machine_department_access%' then raise exception 'PM update RPC missing department check'; end if;
  select pg_get_functiondef('public.complete_preventive_maintenance(uuid,jsonb,text)'::regprocedure) into v_def;
  if v_def not like '%has_machine_department_access%' then raise exception 'PM completion RPC missing department check'; end if;
  select pg_get_functiondef('public.generate_due_pm_work_orders(date)'::regprocedure) into v_def;
  if v_def not like '%has_department_access%' then raise exception 'PM generation RPC missing department check'; end if;
end;
$test$;
select 'FMMS department-scope and archive regression checks passed' as result;
