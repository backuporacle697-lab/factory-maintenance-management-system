create or replace function public.close_engineer_labor_rate(p_rate_id uuid,p_effective_to date)
returns void language plpgsql security definer set search_path=''
as $function$
declare v_uid uuid; v_factory uuid; v_start date;
begin
 v_uid:=(select auth.uid()); if v_uid is null then raise exception 'Authentication required'; end if;
 select factory_id,effective_from into v_factory,v_start from public.engineer_labor_rates where id=p_rate_id and active for update;
 if v_factory is null then raise exception 'Active labor rate not found'; end if;
 if not private.module_is_enabled('engineers') or not private.has_factory_access(v_factory) or not private.has_permission(v_factory,'engineers','edit') then raise exception 'Engineer rate edit permission required'; end if;
 if p_effective_to is null or p_effective_to<v_start then raise exception 'End date must not precede effective start'; end if;
 update public.engineer_labor_rates set effective_to=p_effective_to where id=p_rate_id;
 insert into public.audit_logs(factory_id,actor_id,action,entity_type,entity_id,details)
 values(v_factory,v_uid,'ENGINEER_LABOR_RATE_CLOSED','engineer_labor_rate',p_rate_id,jsonb_build_object('effective_to',p_effective_to,'historical_rate_retained',true));
end;$function$;
revoke all on function public.close_engineer_labor_rate(uuid,date) from public,anon;
grant execute on function public.close_engineer_labor_rate(uuid,date) to authenticated;