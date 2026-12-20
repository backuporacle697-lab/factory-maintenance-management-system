begin;
create table if not exists public.machine_runtime_readings (
 id uuid primary key default gen_random_uuid(), factory_id uuid not null references public.factories(id),
 machine_id uuid not null references public.machines(id), work_order_id uuid references public.work_orders(id),
 recorded_by uuid not null references public.profiles(id), reading_at timestamptz not null,
 cumulative_operating_hours numeric(14,2) not null check(cumulative_operating_hours>=0),
 reading_source text not null default 'manual' check(reading_source in ('hour_meter','plc','manual','maintenance_record')),
 note text, created_at timestamptz not null default now(), unique(machine_id,reading_at));
create index if not exists machine_runtime_machine_time_idx on public.machine_runtime_readings(machine_id,reading_at desc);
create unique index if not exists machine_runtime_work_order_uidx on public.machine_runtime_readings(work_order_id) where work_order_id is not null;
alter table public.machine_runtime_readings enable row level security;
revoke all on public.machine_runtime_readings from anon,authenticated; grant select on public.machine_runtime_readings to authenticated;
drop policy if exists "runtime readings scoped read" on public.machine_runtime_readings;
create policy "runtime readings scoped read" on public.machine_runtime_readings for select to authenticated
using(private.has_factory_access(factory_id) and private.has_department_access(factory_id,(select m.department_id from public.machines m where m.id=machine_id)) and private.has_permission(factory_id,'machines','view') and private.module_is_enabled('machines'));

create table if not exists public.engineer_labor_rates (
 id uuid primary key default gen_random_uuid(), factory_id uuid not null references public.factories(id),
 engineer_id uuid not null references public.profiles(id), hourly_rate_pkr numeric(14,2) not null check(hourly_rate_pkr>0),
 effective_from date not null, effective_to date, active boolean not null default true,
 created_by uuid not null references public.profiles(id), created_at timestamptz not null default now(),
 check(effective_to is null or effective_to>=effective_from));
create index if not exists engineer_labor_rates_lookup_idx on public.engineer_labor_rates(factory_id,engineer_id,effective_from desc) where active;
alter table public.engineer_labor_rates enable row level security;
revoke all on public.engineer_labor_rates from anon,authenticated; grant select on public.engineer_labor_rates to authenticated;
drop policy if exists "labor rates scoped read" on public.engineer_labor_rates;
create policy "labor rates scoped read" on public.engineer_labor_rates for select to authenticated
using(private.has_factory_access(factory_id) and private.has_permission(factory_id,'engineers','view') and private.module_is_enabled('engineers'));

create or replace function public.record_machine_runtime_reading(p_machine_id uuid,p_reading_at timestamptz,p_cumulative_operating_hours numeric,p_reading_source text default 'manual',p_work_order_id uuid default null,p_note text default null)
returns uuid language plpgsql security definer set search_path=''
as $function$
declare v_uid uuid; v_factory uuid; v_department uuid; v_prev numeric; v_next numeric; v_id uuid; v_work_factory uuid; v_work_machine uuid; v_work_type text; v_downtime timestamptz;
begin
 v_uid:=(select auth.uid()); if v_uid is null then raise exception 'Authentication required'; end if;
 select factory_id,department_id into v_factory,v_department from public.machines where id=p_machine_id and active for update;
 if v_factory is null then raise exception 'Active machine not found'; end if;
 if not private.module_is_enabled('machines') or not private.has_department_access(v_factory,v_department) or not private.has_permission(v_factory,'machines','edit') then raise exception 'Machine runtime edit permission required'; end if;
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

create or replace function public.create_engineer_labor_rate(p_factory_id uuid,p_engineer_id uuid,p_hourly_rate_pkr numeric,p_effective_from date,p_effective_to date default null)
returns uuid language plpgsql security definer set search_path=''
as $function$
declare v_uid uuid; v_id uuid;
begin
 v_uid:=(select auth.uid()); if v_uid is null then raise exception 'Authentication required'; end if;
 if not private.module_is_enabled('engineers') or not private.has_factory_access(p_factory_id) or not private.has_permission(p_factory_id,'engineers','edit') then raise exception 'Engineer rate configuration permission required'; end if;
 if p_hourly_rate_pkr is null or p_hourly_rate_pkr<=0 or p_effective_from is null or (p_effective_to is not null and p_effective_to<p_effective_from) then raise exception 'Invalid hourly rate or effective dates'; end if;
 if not exists(select 1 from public.user_factory_roles r where r.user_id=p_engineer_id and r.factory_id=p_factory_id and r.role='Maintenance Engineer' and r.active) then raise exception 'Engineer must have an active Maintenance Engineer assignment in this factory'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_factory_id::text||':'||p_engineer_id::text,0));
 if exists(select 1 from public.engineer_labor_rates x where x.factory_id=p_factory_id and x.engineer_id=p_engineer_id and x.active and daterange(x.effective_from,coalesce(x.effective_to,'infinity'::date),'[]') && daterange(p_effective_from,coalesce(p_effective_to,'infinity'::date),'[]')) then raise exception 'An active rate already covers part of this effective period. Close the previous rate first.'; end if;
 insert into public.engineer_labor_rates(factory_id,engineer_id,hourly_rate_pkr,effective_from,effective_to,created_by) values(p_factory_id,p_engineer_id,p_hourly_rate_pkr,p_effective_from,p_effective_to,v_uid) returning id into v_id;
 insert into public.audit_logs(factory_id,actor_id,action,entity_type,entity_id,details) values(p_factory_id,v_uid,'ENGINEER_LABOR_RATE_CREATED','engineer_labor_rate',v_id,jsonb_build_object('engineer_id',p_engineer_id,'hourly_rate_pkr',p_hourly_rate_pkr,'effective_from',p_effective_from,'effective_to',p_effective_to));
 return v_id;
end;$function$;
revoke all on function public.create_engineer_labor_rate(uuid,uuid,numeric,date,date) from public,anon;
grant execute on function public.create_engineer_labor_rate(uuid,uuid,numeric,date,date) to authenticated;

create or replace function public.close_engineer_labor_rate(p_rate_id uuid,p_effective_to date)
returns void language plpgsql security definer set search_path=''
as $function$
declare v_uid uuid; v_factory uuid; v_start date;
begin
 v_uid:=(select auth.uid()); if v_uid is null then raise exception 'Authentication required'; end if;
 select factory_id,effective_from into v_factory,v_start from public.engineer_labor_rates where id=p_rate_id and active for update;
 if v_factory is null then raise exception 'Active labor rate not found'; end if;
 if not private.has_factory_access(v_factory) or not private.has_permission(v_factory,'engineers','edit') then raise exception 'Engineer rate edit permission required'; end if;
 if p_effective_to is null or p_effective_to<v_start then raise exception 'End date must not precede effective start'; end if;
 update public.engineer_labor_rates set effective_to=p_effective_to,active=false where id=p_rate_id;
 insert into public.audit_logs(factory_id,actor_id,action,entity_type,entity_id,details) values(v_factory,v_uid,'ENGINEER_LABOR_RATE_CLOSED','engineer_labor_rate',p_rate_id,jsonb_build_object('effective_to',p_effective_to));
end;$function$;
revoke all on function public.close_engineer_labor_rate(uuid,date) from public,anon;
grant execute on function public.close_engineer_labor_rate(uuid,date) to authenticated;
commit;