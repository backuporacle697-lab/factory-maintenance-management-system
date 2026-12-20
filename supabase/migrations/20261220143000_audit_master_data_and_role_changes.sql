create or replace function private.audit_fmms_master_change()
returns trigger language plpgsql security definer set search_path=''
as $function$
declare
 v_row jsonb;
 v_before jsonb;
 v_after jsonb;
 v_factory_id uuid;
 v_entity_id uuid;
begin
 v_before:=case when tg_op in ('UPDATE','DELETE') then to_jsonb(old) else null end;
 v_after:=case when tg_op in ('INSERT','UPDATE') then to_jsonb(new) else null end;
 v_row:=coalesce(v_after,v_before);
 v_entity_id:=nullif(v_row->>'id','')::uuid;
 if tg_table_name='factories' then
  v_factory_id:=v_entity_id;
 else
  v_factory_id:=nullif(v_row->>'factory_id','')::uuid;
 end if;
 insert into public.audit_logs(factory_id,actor_id,action,entity_type,entity_id,details)
 values(v_factory_id,(select auth.uid()),upper(tg_table_name)||'_'||tg_op,tg_table_name,v_entity_id,
 jsonb_build_object('before',v_before,'after',v_after));
 if tg_op='DELETE' then return old; end if;
 return new;
end;
$function$;
revoke all on function private.audit_fmms_master_change() from public,anon,authenticated;

drop trigger if exists factories_audit_change on public.factories;
create trigger factories_audit_change after insert or update on public.factories for each row execute function private.audit_fmms_master_change();
drop trigger if exists departments_audit_change on public.departments;
create trigger departments_audit_change after insert or update on public.departments for each row execute function private.audit_fmms_master_change();
drop trigger if exists machines_audit_change on public.machines;
create trigger machines_audit_change after insert or update on public.machines for each row execute function private.audit_fmms_master_change();
drop trigger if exists vendors_audit_change on public.vendors;
create trigger vendors_audit_change after insert or update on public.vendors for each row execute function private.audit_fmms_master_change();
drop trigger if exists role_permissions_audit_change on public.role_permissions;
create trigger role_permissions_audit_change after insert or update on public.role_permissions for each row execute function private.audit_fmms_master_change();