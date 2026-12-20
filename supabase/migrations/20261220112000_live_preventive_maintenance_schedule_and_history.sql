create table if not exists public.preventive_maintenance_history (
 id uuid primary key default gen_random_uuid(),
 schedule_id uuid not null references public.preventive_maintenance(id) on delete restrict,
 factory_id uuid not null references public.factories(id) on delete restrict,
 machine_id uuid not null references public.machines(id) on delete restrict,
 performed_by uuid not null references public.profiles(id) on delete restrict,
 scheduled_due_date date not null,
 performed_at timestamptz not null default now(),
 readings jsonb not null default '{}'::jsonb,
 notes text,
 next_due_date date not null,
 created_at timestamptz not null default now()
);
create index if not exists pm_history_factory_date_idx on public.preventive_maintenance_history(factory_id,performed_at desc);
create index if not exists pm_history_schedule_date_idx on public.preventive_maintenance_history(schedule_id,performed_at desc);
alter table public.preventive_maintenance_history enable row level security;
drop policy if exists "pm history scoped read" on public.preventive_maintenance_history;
create policy "pm history scoped read" on public.preventive_maintenance_history for select to authenticated
using(private.has_factory_access(factory_id) and private.has_permission(factory_id,'pm','view') and private.module_is_enabled('pm'));
revoke insert,update,delete on public.preventive_maintenance_history from anon,authenticated;
grant select on public.preventive_maintenance_history to authenticated;

create or replace function public.create_preventive_maintenance(
 p_factory_id uuid,p_machine_id uuid,p_title text,p_frequency text,p_due_date date,p_assigned_to uuid default null
) returns uuid language plpgsql security definer set search_path=''
as $function$
declare v_uid uuid; v_id uuid;
begin
 v_uid:=(select auth.uid());
 if v_uid is null then raise exception 'Authentication required'; end if;
 if not private.module_is_enabled('pm') or not private.has_factory_access(p_factory_id) or not private.has_permission(p_factory_id,'pm','create') then raise exception 'Preventive maintenance creation is not permitted'; end if;
 if nullif(trim(p_title),'') is null or p_due_date is null then raise exception 'Title and due date are required'; end if;
 if p_frequency not in ('Daily','Weekly','Fortnightly','Monthly','Quarterly','Half-yearly','Yearly') then raise exception 'Unsupported maintenance frequency'; end if;
 if not exists(select 1 from public.machines m where m.id=p_machine_id and m.factory_id=p_factory_id and m.active) then raise exception 'Select an active machine in this factory'; end if;
 if p_assigned_to is not null and not exists(select 1 from public.user_factory_roles r where r.user_id=p_assigned_to and r.factory_id=p_factory_id and r.role='Maintenance Engineer'::public.fmms_role and r.active) then raise exception 'Assigned engineer must be active in the same factory'; end if;
 insert into public.preventive_maintenance(factory_id,machine_id,title,frequency,due_date,assigned_to)
 values(p_factory_id,p_machine_id,trim(p_title),p_frequency,p_due_date,p_assigned_to) returning id into v_id;
 if p_assigned_to is not null then insert into public.notifications(factory_id,user_id,title,body) values(p_factory_id,p_assigned_to,'Preventive maintenance assigned',trim(p_title)||' is due on '||p_due_date::text); end if;
 insert into public.audit_logs(factory_id,actor_id,action,entity_type,entity_id,details)
 values(p_factory_id,v_uid,'PM_SCHEDULE_CREATED','preventive_maintenance',v_id,jsonb_build_object('machine_id',p_machine_id,'frequency',p_frequency,'due_date',p_due_date,'assigned_to',p_assigned_to));
 return v_id;
end;$function$;
revoke all on function public.create_preventive_maintenance(uuid,uuid,text,text,date,uuid) from public,anon;
grant execute on function public.create_preventive_maintenance(uuid,uuid,text,text,date,uuid) to authenticated;

create or replace function public.update_preventive_maintenance(
 p_schedule_id uuid,p_title text,p_frequency text,p_due_date date,p_assigned_to uuid
) returns void language plpgsql security definer set search_path=''
as $function$
declare v_uid uuid; v_factory uuid;
begin
 v_uid:=(select auth.uid());
 if v_uid is null then raise exception 'Authentication required'; end if;
 select factory_id into v_factory from public.preventive_maintenance where id=p_schedule_id for update;
 if v_factory is null then raise exception 'Schedule not found'; end if;
 if not private.module_is_enabled('pm') or not private.has_factory_access(v_factory) or not private.has_permission(v_factory,'pm','edit') then raise exception 'Preventive maintenance edit permission required'; end if;
 if nullif(trim(p_title),'') is null or p_due_date is null or p_frequency not in ('Daily','Weekly','Fortnightly','Monthly','Quarterly','Half-yearly','Yearly') then raise exception 'Valid title, frequency and due date are required'; end if;
 if p_assigned_to is not null and not exists(select 1 from public.user_factory_roles r where r.user_id=p_assigned_to and r.factory_id=v_factory and r.role='Maintenance Engineer'::public.fmms_role and r.active) then raise exception 'Assigned engineer must be active in the same factory'; end if;
 update public.preventive_maintenance set title=trim(p_title),frequency=p_frequency,due_date=p_due_date,assigned_to=p_assigned_to,completed_at=null where id=p_schedule_id;
 if p_assigned_to is not null then insert into public.notifications(factory_id,user_id,title,body) values(v_factory,p_assigned_to,'Preventive maintenance schedule updated',trim(p_title)||' is scheduled for '||p_due_date::text); end if;
 insert into public.audit_logs(factory_id,actor_id,action,entity_type,entity_id,details)
 values(v_factory,v_uid,'PM_SCHEDULE_UPDATED','preventive_maintenance',p_schedule_id,jsonb_build_object('frequency',p_frequency,'due_date',p_due_date,'assigned_to',p_assigned_to));
end;$function$;
revoke all on function public.update_preventive_maintenance(uuid,text,text,date,uuid) from public,anon;
grant execute on function public.update_preventive_maintenance(uuid,text,text,date,uuid) to authenticated;

create or replace function public.complete_preventive_maintenance(
 p_schedule_id uuid,p_readings jsonb default '{}'::jsonb,p_notes text default null
) returns uuid language plpgsql security definer set search_path=''
as $function$
declare v_uid uuid; v_factory uuid; v_machine uuid; v_due date; v_frequency text; v_assigned uuid; v_history uuid; v_next date;
begin
 v_uid:=(select auth.uid());
 if v_uid is null then raise exception 'Authentication required'; end if;
 select factory_id,machine_id,due_date,frequency,assigned_to into v_factory,v_machine,v_due,v_frequency,v_assigned from public.preventive_maintenance where id=p_schedule_id for update;
 if v_factory is null then raise exception 'Preventive maintenance schedule not found'; end if;
 if not private.module_is_enabled('pm') or not private.has_factory_access(v_factory) then raise exception 'Preventive maintenance module or factory access is unavailable'; end if;
 if not (v_assigned=v_uid or private.has_permission(v_factory,'pm','edit')) then raise exception 'Only the assigned engineer or an authorized maintenance manager can complete this schedule'; end if;
 if v_due is null then raise exception 'Schedule has no due date'; end if;
 v_next:=case v_frequency when 'Daily' then v_due+1 when 'Weekly' then v_due+7 when 'Fortnightly' then v_due+14 when 'Monthly' then (v_due+interval '1 month')::date when 'Quarterly' then (v_due+interval '3 months')::date when 'Half-yearly' then (v_due+interval '6 months')::date when 'Yearly' then (v_due+interval '1 year')::date else null end;
 if v_next is null then raise exception 'Unsupported maintenance frequency'; end if;
 insert into public.preventive_maintenance_history(schedule_id,factory_id,machine_id,performed_by,scheduled_due_date,readings,notes,next_due_date)
 values(p_schedule_id,v_factory,v_machine,v_uid,v_due,coalesce(p_readings,'{}'::jsonb),nullif(trim(coalesce(p_notes,'')),''),v_next) returning id into v_history;
 update public.preventive_maintenance set completed_at=now(),readings=coalesce(p_readings,'{}'::jsonb),due_date=v_next where id=p_schedule_id;
 insert into public.audit_logs(factory_id,actor_id,action,entity_type,entity_id,details)
 values(v_factory,v_uid,'PM_COMPLETED','preventive_maintenance',p_schedule_id,jsonb_build_object('history_id',v_history,'scheduled_due_date',v_due,'next_due_date',v_next,'readings',coalesce(p_readings,'{}'::jsonb)));
 if v_assigned is not null then insert into public.notifications(factory_id,user_id,title,body) values(v_factory,v_assigned,'Preventive maintenance completed','Next service due '||v_next::text); end if;
 return v_history;
end;$function$;
revoke all on function public.complete_preventive_maintenance(uuid,jsonb,text) from public,anon;
grant execute on function public.complete_preventive_maintenance(uuid,jsonb,text) to authenticated;
