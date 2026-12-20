create or replace function public.complete_preventive_maintenance(
 p_schedule_id uuid,p_readings jsonb default '{}'::jsonb,p_notes text default null
) returns uuid language plpgsql security definer set search_path=''
as $function$
declare v_uid uuid; v_factory uuid; v_machine uuid; v_due date; v_frequency text; v_assigned uuid; v_history uuid; v_next date; v_completed date;
begin
 v_uid:=(select auth.uid());
 if v_uid is null then raise exception 'Authentication required'; end if;
 select factory_id,machine_id,due_date,frequency,assigned_to into v_factory,v_machine,v_due,v_frequency,v_assigned
 from public.preventive_maintenance where id=p_schedule_id for update;
 if v_factory is null then raise exception 'Preventive maintenance schedule not found'; end if;
 if not private.module_is_enabled('pm') or not private.has_factory_access(v_factory) then raise exception 'Preventive maintenance module or factory access is unavailable'; end if;
 if not (v_assigned=v_uid or private.has_permission(v_factory,'pm','edit')) then raise exception 'Only the assigned engineer or an authorized maintenance manager can complete this schedule'; end if;
 if v_due is null then raise exception 'Schedule has no due date'; end if;
 v_completed:=current_date;
 v_next:=case v_frequency when 'Daily' then v_completed+1 when 'Weekly' then v_completed+7 when 'Fortnightly' then v_completed+14 when 'Monthly' then (v_completed+interval '1 month')::date when 'Quarterly' then (v_completed+interval '3 months')::date when 'Half-yearly' then (v_completed+interval '6 months')::date when 'Yearly' then (v_completed+interval '1 year')::date else null end;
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