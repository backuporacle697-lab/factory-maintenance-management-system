create or replace view public.machine_maintenance_cost_report
with (security_invoker = true)
as
select
  wo.id as work_order_id,
  wo.factory_id,
  wo.machine_id,
  wo.complaint_no,
  wo.title,
  wo.work_type,
  wo.status,
  wo.priority,
  wo.created_at,
  wo.closed_at,
  coalesce(labour.total_labor_hours, 0)::numeric as labor_hours,
  coalesce(materials.actual_material_cost_pkr, 0)::numeric as actual_material_cost_pkr,
  coalesce(wo.estimated_cost_pkr, 0)::numeric as estimated_cost_pkr,
  coalesce(
    wo.downtime_hours,
    case when wo.downtime_started_at is not null
      then greatest(0, extract(epoch from (coalesce(wo.machine_restored_at, now()) - wo.downtime_started_at)) / 3600)
      else 0 end
  )::numeric as downtime_hours,
  wo.downtime_note
from public.work_orders wo
left join lateral (
  select sum(wol.labor_hours) as total_labor_hours
  from public.work_order_logs wol
  where wol.work_order_id = wo.id
) labour on true
left join lateral (
  select sum(abs(sl.quantity_delta) * sl.unit_cost_pkr) as actual_material_cost_pkr
  from public.stock_ledger sl
  where sl.work_order_id = wo.id
    and sl.transaction_type = 'ISSUE'
    and sl.quantity_delta < 0
) materials on true
where wo.machine_id is not null;

grant select on public.machine_maintenance_cost_report to authenticated;
comment on view public.machine_maintenance_cost_report is
'Per-work-order machine maintenance cost detail. Material cost uses issued stock ledger value; labour hours are reported separately because no configured hourly labour rate is assumed. Uses invoker RLS.';

create or replace function public.refresh_pm_due_notifications()
returns integer
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_uid uuid := (select auth.uid());
  v_count integer := 0;
begin
  if v_uid is null then raise exception 'Authentication required'; end if;
  if not private.module_is_enabled('pm') then raise exception 'Preventive maintenance module is disabled'; end if;

  insert into public.notifications(factory_id,user_id,title,body,metadata)
  select pm.factory_id, v_uid,
    case when pm.due_date < current_date then 'Preventive maintenance overdue'
         when pm.due_date = current_date then 'Preventive maintenance due today'
         else 'Preventive maintenance due soon' end,
    pm.title || ' — ' || m.machine_code || ' ' || m.name || ' is due ' || pm.due_date::text,
    jsonb_build_object('type','pm_due','schedule_id',pm.id,'machine_id',pm.machine_id,
      'due_date',pm.due_date,'dedupe_key','pm:' || pm.id::text || ':' || pm.due_date::text)
  from public.preventive_maintenance pm
  join public.machines m on m.id=pm.machine_id
  where pm.active and pm.assigned_to=v_uid
    and pm.due_date <= current_date + 7
    and private.has_factory_access(pm.factory_id)
    and private.has_permission(pm.factory_id,'pm','view')
  on conflict (user_id, (metadata->>'dedupe_key'))
    where (metadata ? 'dedupe_key') do nothing;

  get diagnostics v_count = row_count;
  return v_count;
end;
$function$;

revoke all on function public.refresh_pm_due_notifications() from public, anon;
grant execute on function public.refresh_pm_due_notifications() to authenticated;
