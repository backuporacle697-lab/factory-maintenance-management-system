-- Transactional Super Admin CRUD test for factories, departments, machines and vendors.
-- Confirms create/edit/archive writes pass RLS and audit triggers. All data rolls back.
begin;
do $test$
declare
  v_user uuid:=gen_random_uuid();
  v_factory uuid:=gen_random_uuid();
  v_dept uuid;
  v_machine uuid;
  v_vendor uuid;
  v_changed uuid;
  v_audits integer;
begin
  insert into auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
  values(v_user,'authenticated','authenticated','fmms-super-crud-test-'||v_user::text||'@example.invalid','',now(),'{}'::jsonb,'{}'::jsonb,now(),now());
  insert into public.user_factory_roles(user_id,factory_id,department_id,role,active)
  values(v_user,null,null,'Super Admin'::public.fmms_role,true);
  perform set_config('request.jwt.claim.sub',v_user::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',v_user::text,'role','authenticated')::text,true);
  execute 'set local role authenticated';

  insert into public.factories(code,name,complaint_prefix,active)
  values('S'||left(replace(v_factory::text,'-',''),6),'Super CRUD factory','SCRUD-MNT',true)
  returning id into v_factory;
  update public.factories set name='Super CRUD factory edited' where id=v_factory returning id into v_changed;
  if v_changed is null then raise exception 'Factory edit failed'; end if;

  insert into public.departments(factory_id,name,can_raise_complaints,active)
  values(v_factory,'Super CRUD department',true,true) returning id into v_dept;
  update public.departments set name='Super CRUD department edited' where id=v_dept returning id into v_changed;
  if v_changed is null then raise exception 'Department edit failed'; end if;

  insert into public.machines(factory_id,department_id,machine_code,name,criticality,condition,active)
  values(v_factory,v_dept,'SCRUD-01','Super CRUD machine','Low','Running',true) returning id into v_machine;
  update public.machines set name='Super CRUD machine edited' where id=v_machine returning id into v_changed;
  if v_changed is null then raise exception 'Machine edit failed'; end if;

  insert into public.vendors(name,country,contact_name,email,phone,active)
  values('Super CRUD vendor','Pakistan','Test contact','crud-test@example.invalid','000',true) returning id into v_vendor;
  update public.vendors set name='Super CRUD vendor edited',active=false where id=v_vendor returning id into v_changed;
  if v_changed is null then raise exception 'Vendor edit/archive failed'; end if;

  execute 'reset role';
  select count(*) into v_audits from public.audit_logs
  where entity_id in (v_factory,v_dept,v_machine,v_vendor)
    and entity_type in ('factories','departments','machines','vendors')
    and action like '%UPDATE';
  if v_audits < 4 then raise exception 'Expected factory/department/machine/vendor audit events, found %',v_audits; end if;
end;
$test$;
rollback;
