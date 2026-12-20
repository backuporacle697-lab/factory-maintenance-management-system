alter table public.work_orders
 add column if not exists downtime_started_at timestamptz,
 add column if not exists machine_restored_at timestamptz,
 add column if not exists downtime_hours numeric not null default 0,
 add column if not exists downtime_note text;
alter table public.work_orders add constraint work_orders_downtime_hours_nonnegative check (downtime_hours>=0);
create index if not exists work_orders_downtime_factory_idx on public.work_orders(factory_id,downtime_started_at desc) where downtime_started_at is not null;

create or replace function public.record_work_order_downtime(
 p_work_order_id uuid,p_downtime_started_at timestamptz,p_machine_restored_at timestamptz default null,p_note text default null
) returns numeric language plpgsql security definer set search_path=''
as $function$
declare v_uid uuid; v_factory uuid; v_department uuid; v_created timestamptz; v_hours numeric;
begin
 v_uid:=(select auth.uid()); if v_uid is null then raise exception 'Authentication required'; end if;
 select factory_id,department_id,created_at into v_factory,v_department,v_created from public.work_orders where id=p_work_order_id for update;
 if v_factory is null then raise exception 'Work order not found'; end if;
 if not private.module_is_enabled('complaints') or not private.has_department_access(v_factory,v_department) or not private.has_permission(v_factory,'complaints','edit') then raise exception 'Work order downtime edit permission required'; end if;
 if p_downtime_started_at is null or p_downtime_started_at<v_created or p_downtime_started_at>now() then raise exception 'Downtime start must be between work-order creation and now'; end if;
 if p_machine_restored_at is not null and (p_machine_restored_at<p_downtime_started_at or p_machine_restored_at>now()) then raise exception 'Restoration time must be after downtime start and not in the future'; end if;
 v_hours:=round((extract(epoch from (coalesce(p_machine_restored_at,now())-p_downtime_started_at))/3600)::numeric,2);
 update public.work_orders set downtime_started_at=p_downtime_started_at,machine_restored_at=p_machine_restored_at,downtime_hours=v_hours,downtime_note=nullif(trim(coalesce(p_note,'')),'') where id=p_work_order_id;
 insert into public.audit_logs(factory_id,actor_id,action,entity_type,entity_id,details)
 values(v_factory,v_uid,'WORK_ORDER_DOWNTIME_RECORDED','work_order',p_work_order_id,jsonb_build_object('downtime_started_at',p_downtime_started_at,'machine_restored_at',p_machine_restored_at,'downtime_hours',v_hours,'note',p_note));
 return v_hours;
end;$function$;
revoke all on function public.record_work_order_downtime(uuid,timestamptz,timestamptz,text) from public,anon;
grant execute on function public.record_work_order_downtime(uuid,timestamptz,timestamptz,text) to authenticated;
