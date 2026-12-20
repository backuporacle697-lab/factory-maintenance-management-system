create extension if not exists pg_cron;

create table if not exists public.preventive_maintenance_work_orders (
  id uuid primary key default gen_random_uuid(),
  schedule_id uuid not null references public.preventive_maintenance(id) on delete restrict,
  scheduled_due_date date not null,
  work_order_id uuid not null unique references public.work_orders(id) on delete restrict,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  constraint preventive_maintenance_work_orders_schedule_occurrence_uk unique(schedule_id,scheduled_due_date)
);
create index if not exists preventive_maintenance_work_orders_schedule_idx
  on public.preventive_maintenance_work_orders(schedule_id,scheduled_due_date desc);
alter table public.preventive_maintenance_work_orders enable row level security;
revoke all on public.preventive_maintenance_work_orders from anon,authenticated;
drop policy if exists "deny direct access to PM work order mapping" on public.preventive_maintenance_work_orders;
create policy "deny direct access to PM work order mapping"
on public.preventive_maintenance_work_orders
for all to authenticated
using (false)
with check (false);

create or replace function public.generate_due_pm_work_orders(p_through_date date default current_date)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_uid uuid := (select auth.uid());
  v_pm record;
  v_department uuid;
  v_category text;
  v_order public.work_orders;
  v_created integer := 0;
  v_skipped integer := 0;
  v_existing integer := 0;
begin
  if v_uid is null then raise exception 'Authentication required'; end if;
  if p_through_date is null or p_through_date > current_date + 90 then raise exception 'Generation date must be within the next 90 days'; end if;
  if not private.module_is_enabled('pm') then raise exception 'Preventive maintenance module is disabled'; end if;
  if not private.module_is_enabled('complaints') then
    return jsonb_build_object('created',0,'skipped',0,'message','Complaints module is disabled; PM work orders cannot enter the approval workflow.');
  end if;
  select mo.option_value into v_category from public.maintenance_master_options mo
  where mo.option_type='category' and mo.active
  order by case when mo.option_value='Mechanical' then 0 else 1 end,mo.option_value limit 1;
  if v_category is null then return jsonb_build_object('created',0,'skipped',0,'message','No active maintenance category is configured.'); end if;
  if not exists(select 1 from public.maintenance_master_options where option_type='work_type' and option_value='Preventive Maintenance' and active)
     or not exists(select 1 from public.maintenance_master_options where option_type='priority' and option_value='Normal' and active) then
    return jsonb_build_object('created',0,'skipped',0,'message','Activate Preventive Maintenance work type and Normal priority in Maintenance Master Settings.');
  end if;
  for v_pm in
    select pm.*,m.department_id as machine_department_id,m.name as machine_name,m.machine_code
    from public.preventive_maintenance pm
    join public.machines m on m.id=pm.machine_id and m.factory_id=pm.factory_id and m.active
    where pm.active and pm.due_date <= p_through_date
      and private.has_factory_access(pm.factory_id)
      and private.has_permission(pm.factory_id,'pm','view')
    order by pm.due_date,pm.factory_id,pm.id
  loop
    if exists(select 1 from public.preventive_maintenance_work_orders x where x.schedule_id=v_pm.id and x.scheduled_due_date=v_pm.due_date) then
      v_existing:=v_existing+1; continue;
    end if;
    if not private.has_permission(v_pm.factory_id,'complaints','create') then v_skipped:=v_skipped+1; continue; end if;
    v_department:=v_pm.machine_department_id;
    if v_department is null or not exists(select 1 from public.departments d where d.id=v_department and d.factory_id=v_pm.factory_id and d.active and d.can_raise_complaints) then
      select d.id into v_department from public.departments d
      where d.factory_id=v_pm.factory_id and d.active and d.can_raise_complaints order by d.name limit 1;
    end if;
    if v_department is null or not private.has_department_access(v_pm.factory_id,v_department) then v_skipped:=v_skipped+1; continue; end if;
    begin
      v_order:=public.create_work_order_v3(
        v_pm.factory_id,v_department,v_pm.machine_id,'PM: '||v_pm.title,
        'Preventive maintenance due '||v_pm.due_date::text||E'\nMachine: '||v_pm.machine_code||' — '||v_pm.machine_name||
        E'\nFrequency: '||v_pm.frequency||E'\nSchedule ID: '||v_pm.id::text,
        v_category,'Normal','Preventive Maintenance',0,v_pm.due_date,false,null,null,false
      );
      if v_pm.assigned_to is not null and exists(select 1 from public.user_factory_roles r
        where r.user_id=v_pm.assigned_to and r.factory_id=v_pm.factory_id and r.role='Maintenance Engineer'::public.fmms_role and r.active) then
        update public.work_orders set assigned_engineer=v_pm.assigned_to where id=v_order.id;
      end if;
      insert into public.preventive_maintenance_work_orders(schedule_id,scheduled_due_date,work_order_id,created_by)
      values(v_pm.id,v_pm.due_date,v_order.id,v_uid);
      insert into public.audit_logs(factory_id,actor_id,action,entity_type,entity_id,details)
      values(v_pm.factory_id,v_uid,'PM_WORK_ORDER_GENERATED','preventive_maintenance',v_pm.id,
        jsonb_build_object('work_order_id',v_order.id,'complaint_no',v_order.complaint_no,'scheduled_due_date',v_pm.due_date));
      v_created:=v_created+1;
    exception when unique_violation then v_existing:=v_existing+1;
    end;
  end loop;
  return jsonb_build_object('created',v_created,'skipped',v_skipped,'already_generated',v_existing,'through_date',p_through_date,
    'message',case when v_created>0 then 'PM work orders created in Pending approval status.' else 'No new due PM work orders required.' end);
end;
$function$;
revoke all on function public.generate_due_pm_work_orders(date) from public,anon;
grant execute on function public.generate_due_pm_work_orders(date) to authenticated;

create or replace function private.refresh_pm_due_notifications_system()
returns integer
language plpgsql
security definer
set search_path = ''
as $function$
declare v_count integer := 0;
begin
  if not private.module_is_enabled('pm') then return 0; end if;
  insert into public.notifications(factory_id,user_id,title,body,metadata)
  select pm.factory_id,recipients.user_id,
    case when pm.due_date<current_date then 'Preventive maintenance overdue'
         when pm.due_date=current_date then 'Preventive maintenance due today'
         else 'Preventive maintenance due soon' end,
    pm.title||' — '||m.machine_code||' '||m.name||' is due '||pm.due_date::text,
    jsonb_build_object('type','pm_due','schedule_id',pm.id,'machine_id',pm.machine_id,'due_date',pm.due_date,
      'dedupe_key','pm:'||pm.id::text||':'||pm.due_date::text)
  from public.preventive_maintenance pm
  join public.machines m on m.id=pm.machine_id and m.factory_id=pm.factory_id and m.active
  cross join lateral (
    select pm.assigned_to as user_id where pm.assigned_to is not null
    union
    select r.user_id from public.user_factory_roles r
    where r.factory_id=pm.factory_id and r.active and r.role::text in ('Factory Manager','Maintenance Manager')
  ) recipients
  where pm.active and pm.due_date<=current_date+7
    and exists(select 1 from public.factories f where f.id=pm.factory_id and f.active)
  on conflict (user_id,(metadata->>'dedupe_key')) where (metadata ? 'dedupe_key') do nothing;
  get diagnostics v_count=row_count;
  return v_count;
end;
$function$;
revoke all on function private.refresh_pm_due_notifications_system() from public,anon,authenticated;

do $block$
begin
  if not exists(select 1 from cron.job where jobname='fmms-pm-due-notifications-daily') then
    perform cron.schedule('fmms-pm-due-notifications-daily','15 0 * * *','select private.refresh_pm_due_notifications_system();');
  end if;
end;
$block$;
