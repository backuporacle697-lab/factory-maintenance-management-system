-- Transactional RLS test: a department-assigned Factory Manager can see only their own
-- department, its machines, and PM schedules linked to those machines. All fixture rows roll back.
begin;
do $test$
declare
  v_user uuid := gen_random_uuid();
  v_factory uuid := gen_random_uuid();
  v_dept_a uuid := gen_random_uuid();
  v_dept_b uuid := gen_random_uuid();
  v_machine_a uuid := gen_random_uuid();
  v_machine_b uuid := gen_random_uuid();
begin
  insert into auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
  values(v_user,'authenticated','authenticated','fmms-rls-test-'||v_user::text||'@example.invalid','',now(),'{}'::jsonb,'{}'::jsonb,now(),now());
  insert into public.factories(id,code,name,complaint_prefix,active)
  values(v_factory,'R'||left(replace(v_factory::text,'-',''),6),'RLS test factory','RLS-MNT',true);
  insert into public.departments(id,factory_id,name,can_raise_complaints,active)
  values(v_dept_a,v_factory,'RLS department A',true,true),(v_dept_b,v_factory,'RLS department B',true,true);
  insert into public.machines(id,factory_id,department_id,machine_code,name,criticality,condition,active)
  values(v_machine_a,v_factory,v_dept_a,'RLS-A','RLS machine A','Low','Running',true),
        (v_machine_b,v_factory,v_dept_b,'RLS-B','RLS machine B','Low','Running',true);
  insert into public.preventive_maintenance(factory_id,machine_id,title,frequency,due_date)
  values(v_factory,v_machine_a,'RLS PM A','Monthly',current_date+30),
        (v_factory,v_machine_b,'RLS PM B','Monthly',current_date+30);
  insert into public.user_factory_roles(user_id,factory_id,department_id,role,active)
  values(v_user,v_factory,v_dept_a,'Factory Manager'::public.fmms_role,true);
  perform set_config('request.jwt.claim.sub',v_user::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',v_user::text,'role','authenticated')::text,true);
  execute 'set local role authenticated';
  if (select count(*) from public.machines) <> 1 then raise exception 'Machine RLS did not isolate to one department'; end if;
  if (select count(*) from public.departments) <> 1 then raise exception 'Department RLS did not isolate to one department'; end if;
  if (select count(*) from public.preventive_maintenance) <> 1 then raise exception 'PM RLS did not isolate by linked machine department'; end if;
end;
$test$;
rollback;
