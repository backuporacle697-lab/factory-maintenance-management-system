-- Secure engineer attendance check-in and check-out; independent of work-order labour.
create unique index if not exists engineer_attendance_one_open_shift_uidx
  on public.engineer_attendance(engineer_id) where check_out is null;
create index if not exists engineer_attendance_factory_checkin_idx
  on public.engineer_attendance(factory_id,check_in desc);

create or replace function public.engineer_attendance_check_in(p_factory_id uuid,p_note text default null)
returns uuid language plpgsql security definer set search_path = ''
as $function$
declare v_uid uuid; v_id uuid;
begin
 v_uid:=(select auth.uid());
 if v_uid is null then raise exception 'Authentication required'; end if;
 if not private.module_is_enabled('attendance') then raise exception 'Attendance module disabled'; end if;
 if not private.has_factory_access(p_factory_id) then raise exception 'Not authorized for this factory'; end if;
 if not exists(select 1 from public.user_factory_roles r where r.user_id=v_uid and r.factory_id=p_factory_id and r.active and r.role='Maintenance Engineer'::public.fmms_role) then
   raise exception 'Only an active Maintenance Engineer assigned to this factory can check in';
 end if;
 if exists(select 1 from public.engineer_attendance a where a.engineer_id=v_uid and a.check_out is null) then
   raise exception 'You already have an open attendance record. Check out before starting another shift';
 end if;
 insert into public.engineer_attendance(factory_id,engineer_id,note)
 values(p_factory_id,v_uid,nullif(trim(coalesce(p_note,'')),'')) returning id into v_id;
 insert into public.audit_logs(factory_id,actor_id,action,entity_type,entity_id,details)
 values(p_factory_id,v_uid,'ENGINEER_ATTENDANCE_CHECK_IN','engineer_attendance',v_id,jsonb_build_object('note',p_note));
 return v_id;
end;
$function$;
revoke all on function public.engineer_attendance_check_in(uuid,text) from public,anon;
grant execute on function public.engineer_attendance_check_in(uuid,text) to authenticated;

create or replace function public.engineer_attendance_check_out(p_attendance_id uuid,p_note text default null)
returns void language plpgsql security definer set search_path = ''
as $function$
declare v_uid uuid; v_factory uuid;
begin
 v_uid:=(select auth.uid());
 if v_uid is null then raise exception 'Authentication required'; end if;
 select factory_id into v_factory from public.engineer_attendance
 where id=p_attendance_id and engineer_id=v_uid and check_out is null for update;
 if v_factory is null then raise exception 'Open attendance record not found for your account'; end if;
 if not private.module_is_enabled('attendance') then raise exception 'Attendance module disabled'; end if;
 if not private.has_factory_access(v_factory) then raise exception 'Not authorized for this factory'; end if;
 if not exists(select 1 from public.user_factory_roles r where r.user_id=v_uid and r.factory_id=v_factory and r.active and r.role='Maintenance Engineer'::public.fmms_role) then
   raise exception 'Active Maintenance Engineer factory assignment is required to check out';
 end if;
 update public.engineer_attendance set check_out=now(),
   note=coalesce(nullif(trim(coalesce(note,'')||case when nullif(trim(coalesce(p_note,'')),'') is not null then E'\n'||trim(p_note) else '' end),''),null)
 where id=p_attendance_id;
 insert into public.audit_logs(factory_id,actor_id,action,entity_type,entity_id,details)
 values(v_factory,v_uid,'ENGINEER_ATTENDANCE_CHECK_OUT','engineer_attendance',p_attendance_id,jsonb_build_object('note',p_note));
end;
$function$;
revoke all on function public.engineer_attendance_check_out(uuid,text) from public,anon;
grant execute on function public.engineer_attendance_check_out(uuid,text) to authenticated;
