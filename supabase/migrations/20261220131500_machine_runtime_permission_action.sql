begin;
alter table public.role_permissions drop constraint if exists role_permissions_action_key_check;
alter table public.role_permissions add constraint role_permissions_action_key_check check(action_key=any(array['view','create','edit','delete','approve','close','export','record_runtime']));
insert into public.role_permissions(role,module_key,action_key,allowed,updated_at)
select r.enumlabel::public.fmms_role,m.key,'record_runtime',
 case when r.enumlabel='Super Admin' then true when r.enumlabel in ('Maintenance Engineer','Maintenance Manager','Factory Manager') and m.key='machines' then true else false end,now()
from pg_enum r join pg_type t on t.oid=r.enumtypid cross join public.modules m where t.typname='fmms_role'
on conflict(role,module_key,action_key) do update set allowed=excluded.allowed,updated_at=now();
create or replace function public.record_machine_runtime_reading(p_machine_id uuid,p_reading_at timestamptz,p_cumulative_operating_hours numeric,p_reading_source text default 'manual',p_work_order_id uuid default null,p_note text default null)
returns uuid language plpgsql security definer set search_path=''
as $function$
declare v_uid uuid; v_factory uuid; v_department uuid; v_prev numeric; v_next numeric; v_id uuid; v_work_factory uuid; v_work_machine uuid; v_work_type text; v_downtime timestamptz;
begin
 v_uid:=(select auth.uid()); if v_uid is null then raise exception 'Authentication required'; end if;
 select factory_id,department_id into v_factory,v_department from public.machines where id=p_machine_id and active for update;
 if v_factory is null then raise exception 'Active machine not found'; end if;
 if not private.module_is_enabled('machines') or not private.has_department_access(v_factory,v_department) or not private.has_permission(v_factory,'machines','record_runtime') then raise exception 'Machine runtime recording permission required'; end if;
 if p_reading_at is null or p_reading_at>now() then raise exception 'Reading timestamp cannot be in the future'; end if;
 if p_cumulative_operating_hours is null or p_cumulative_operating_hours<0 then raise exception 'Operating-hour reading must be zero or greater'; end if;
 if lower(coalesce(p_reading_source,'')) not in ('hour_meter','plc','manual','maintenance_record') then raise exception 'Invalid reading source'; end if;
 select cumulative_operating_hours into v_prev from public.machine_runtime_readings where machine_id=p_machine_id and reading_at<p_reading_at order by reading_at desc limit 1;
 select cumulative_operating_hours into v_next from public.machine_runtime_readings where machine_id=p_machine_id and reading_at>p_reading_at order by reading_at limit 1;
 if v_prev is not null and p_cumulative_operating_hours<v_prev then raise exception 'Meter reading cannot be lower than the previous reading'; end if;
 if v_next is not null and p_cumulative_operating_hours>v_next then raise exception 'Historical reading cannot exceed the next recorded meter reading'; end if;
 if p_work_order_id is not null then
  select factory_id,machine_id,work_type,downtime_started_at into v_work_factory,v_work_machine,v_work_type,v_downtime from public.work_orders where id=p_work_order_id;
  if v_work_factory is distinct from v_factory or v_work_machine is distinct from p_machine_id or lower(coalesce(v_work_type,''))<>'breakdown' or v_downtime is null then raise exception 'Failure meter reading must link to a Breakdown work order with recorded downtime start'; end if;
  if not private.has_department_access(v_factory,v_department) or not private.has_permission(v_factory,'complaints','view') then raise exception 'Work order access denied'; end if;
 end if;
 insert into public.machine_runtime_readings(factory_id,machine_id,work_order_id,recorded_by,reading_at,cumulative_operating_hours,reading_source,note)
 values(v_factory,p_machine_id,p_work_order_id,v_uid,p_reading_at,p_cumulative_operating_hours,p_reading_source,nullif(trim(coalesce(p_note,'')),''))
 returning id into v_id;
 insert into public.audit_logs(factory_id,actor_id,action,entity_type,entity_id,details) values(v_factory,v_uid,'MACHINE_RUNTIME_RECORDED','machine_runtime_reading',v_id,jsonb_build_object('machine_id',p_machine_id,'work_order_id',p_work_order_id,'reading_at',p_reading_at,'cumulative_operating_hours',p_cumulative_operating_hours,'source',p_reading_source));
 return v_id;
end;$function$;
revoke all on function public.record_machine_runtime_reading(uuid,timestamptz,numeric,text,uuid,text) from public,anon;
grant execute on function public.record_machine_runtime_reading(uuid,timestamptz,numeric,text,uuid,text) to authenticated;
commit;