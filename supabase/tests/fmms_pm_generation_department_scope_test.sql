-- Transactional PM generation test: only due schedules in the caller's department create work orders.
-- Both test departments have complaint-enabled flags; all rows roll back.
begin;
do $test$
declare
  v_user uuid := gen_random_uuid();
  v_factory uuid := gen_random_uuid();
  v_dept_a uuid := gen_random_uuid();
  v_dept_b uuid := gen_random_uuid();
  v_machine_a uuid := gen_random_uuid();
  v_machine_b uuid := gen_random_uuid();
  v_created integer;
  v_visible integer;
  v_wrong integer;
begin
  insert into auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
  values(v_user,'authenticated','authenticated','fmms-pm-generation-test-'||v_user::text||'@example.invalid','',now(),'{}'::jsonb,'{}'::jsonb,now(),now());
  insert into public.factories(id,code,name,complaint_prefix,active)
  values(v_factory,'G'||left(replace(v_factory::text,'-',''),6),'PM generation test factory','PMGEN-MNT',true);
  insert into public.departments(id,factory_id,name,can_raise_complaints,active)
  values(v_dept_a,v_factory,'PM generation department A',true,true),(v_dept_b,v_factory,'PM generation department B',true,true);
  insert into public.machines(id,factory_id,department_id,machine_code,name,criticality,condition,active)
  values(v_machine_a,v_factory,v_dept_a,'PMG-A','PM generation machine A','Low','Running',true),
        (v_machine_b,v_factory,v_dept_b,'PMG-B','PM generation machine B','Low','Running',true);
  insert into public.preventive_maintenance(factory_id,machine_id,title,frequency,due_date)
  values(v_factory,v_machine_a,'PM due A','Monthly',current_date-1),
        (v_factory,v_machine_b,'PM due B','Monthly',current_date-1);
  insert into public.user_factory_roles(user_id,factory_id,department_id,role,active)
  values(v_user,v_factory,v_dept_a,'Factory Manager'::public.fmms_role,true);
  perform set_config('request.jwt.claim.sub',v_user::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',v_user::text,'role','authenticated')::text,true);
  execute 'set local role authenticated';
  v_created:=coalesce((public.generate_due_pm_work_orders(current_date)->>'created')::integer,0);
  if v_created<>1 then raise exception 'Expected one PM work order for own department, created %',v_created; end if;
  select count(*) into v_visible from public.work_orders where factory_id=v_factory and department_id=v_dept_a;
  select count(*) into v_wrong from public.work_orders where factory_id=v_factory and department_id=v_dept_b;
  if v_visible<>1 then raise exception 'Expected one generated work order in assigned department'; end if;
  if v_wrong<>0 then raise exception 'PM generation created a work order in another department'; end if;
end;
$test$;
rollback;
