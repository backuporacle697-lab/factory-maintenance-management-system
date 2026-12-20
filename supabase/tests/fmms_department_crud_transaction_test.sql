-- Transactional CRUD test: own-department edit/archive succeeds, cross-department edits are hidden,
-- hard deletes are denied, and edits are audit-logged. All fixtures roll back.
begin;
do $test$
declare
  v_user uuid := gen_random_uuid();
  v_factory uuid := gen_random_uuid();
  v_dept_a uuid := gen_random_uuid();
  v_dept_b uuid := gen_random_uuid();
  v_machine_a uuid := gen_random_uuid();
  v_machine_b uuid := gen_random_uuid();
  v_pm_a uuid;
  v_pm_b uuid;
  v_changed uuid;
  v_audits integer;
begin
  insert into auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
  values(v_user,'authenticated','authenticated','fmms-crud-test-'||v_user::text||'@example.invalid','',now(),'{}'::jsonb,'{}'::jsonb,now(),now());
  insert into public.factories(id,code,name,complaint_prefix,active)
  values(v_factory,'C'||left(replace(v_factory::text,'-',''),6),'CRUD test factory','CRUD-MNT',true);
  insert into public.departments(id,factory_id,name,can_raise_complaints,active)
  values(v_dept_a,v_factory,'CRUD department A',true,true),(v_dept_b,v_factory,'CRUD department B',true,true);
  insert into public.machines(id,factory_id,department_id,machine_code,name,criticality,condition,active)
  values(v_machine_a,v_factory,v_dept_a,'CRUD-A','CRUD machine A','Low','Running',true),
        (v_machine_b,v_factory,v_dept_b,'CRUD-B','CRUD machine B','Low','Running',true);
  insert into public.preventive_maintenance(factory_id,machine_id,title,frequency,due_date)
  values(v_factory,v_machine_a,'CRUD PM A','Monthly',current_date+30) returning id into v_pm_a;
  insert into public.preventive_maintenance(factory_id,machine_id,title,frequency,due_date)
  values(v_factory,v_machine_b,'CRUD PM B','Monthly',current_date+30) returning id into v_pm_b;
  insert into public.user_factory_roles(user_id,factory_id,department_id,role,active)
  values(v_user,v_factory,v_dept_a,'Factory Manager'::public.fmms_role,true);
  perform set_config('request.jwt.claim.sub',v_user::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',v_user::text,'role','authenticated')::text,true);
  execute 'set local role authenticated';

  update public.machines set active=false where id=v_machine_a returning id into v_changed;
  if v_changed is null then raise exception 'Authorized machine archive failed'; end if;
  v_changed:=null;
  update public.machines set active=false where id=v_machine_b returning id into v_changed;
  if v_changed is not null then raise exception 'Machine in another department was editable'; end if;

  update public.departments set name='CRUD department A edited' where id=v_dept_a returning id into v_changed;
  if v_changed is null then raise exception 'Authorized department edit failed'; end if;
  v_changed:=null;
  update public.departments set name='CRUD department B edited' where id=v_dept_b returning id into v_changed;
  if v_changed is not null then raise exception 'Department in another department scope was editable'; end if;

  update public.preventive_maintenance set active=false where id=v_pm_a returning id into v_changed;
  if v_changed is null then raise exception 'Authorized PM archive failed'; end if;
  v_changed:=null;
  update public.preventive_maintenance set active=false where id=v_pm_b returning id into v_changed;
  if v_changed is not null then raise exception 'PM schedule for another department was editable'; end if;

  begin
    delete from public.machines where id=v_machine_a;
    raise exception 'Machine hard delete unexpectedly succeeded';
  exception when insufficient_privilege then null;
  end;
  begin
    delete from public.preventive_maintenance where id=v_pm_a;
    raise exception 'PM hard delete unexpectedly succeeded';
  exception when insufficient_privilege then null;
  end;

  execute 'reset role';
  select count(*) into v_audits from public.audit_logs
  where entity_id in (v_machine_a,v_dept_a,v_pm_a)
    and entity_type in ('machines','departments','preventive_maintenance')
    and action like '%UPDATE';
  if v_audits < 3 then raise exception 'Expected audit records were not created for archive/edit changes'; end if;
end;
$test$;
rollback;
