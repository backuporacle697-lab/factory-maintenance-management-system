-- Transactional SECURITY DEFINER RPC test: PM create, edit, and completion succeed only
-- for machines in the caller's assigned department. All fixture rows roll back.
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
  v_new_pm uuid;
  v_denied boolean;
begin
  insert into auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
  values(v_user,'authenticated','authenticated','fmms-pm-rpc-test-'||v_user::text||'@example.invalid','',now(),'{}'::jsonb,'{}'::jsonb,now(),now());
  insert into public.factories(id,code,name,complaint_prefix,active)
  values(v_factory,'P'||left(replace(v_factory::text,'-',''),6),'PM RPC test factory','PMR-MNT',true);
  insert into public.departments(id,factory_id,name,can_raise_complaints,active)
  values(v_dept_a,v_factory,'PM RPC department A',true,true),(v_dept_b,v_factory,'PM RPC department B',true,true);
  insert into public.machines(id,factory_id,department_id,machine_code,name,criticality,condition,active)
  values(v_machine_a,v_factory,v_dept_a,'PMR-A','PM RPC machine A','Low','Running',true),
        (v_machine_b,v_factory,v_dept_b,'PMR-B','PM RPC machine B','Low','Running',true);
  insert into public.preventive_maintenance(factory_id,machine_id,title,frequency,due_date)
  values(v_factory,v_machine_a,'PM RPC schedule A','Monthly',current_date+30) returning id into v_pm_a;
  insert into public.preventive_maintenance(factory_id,machine_id,title,frequency,due_date)
  values(v_factory,v_machine_b,'PM RPC schedule B','Monthly',current_date+30) returning id into v_pm_b;
  insert into public.user_factory_roles(user_id,factory_id,department_id,role,active)
  values(v_user,v_factory,v_dept_a,'Factory Manager'::public.fmms_role,true);
  perform set_config('request.jwt.claim.sub',v_user::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',v_user::text,'role','authenticated')::text,true);
  execute 'set local role authenticated';

  v_new_pm:=public.create_preventive_maintenance_v2(v_factory,v_machine_a,'New PM authorized','Monthly',current_date+45,null,false);
  v_denied:=false;
  begin
    perform public.create_preventive_maintenance_v2(v_factory,v_machine_b,'New PM unauthorized','Monthly',current_date+45,null,false);
  exception when others then v_denied:=true;
  end;
  if not v_denied then raise exception 'PM create RPC allowed a machine in another department'; end if;

  perform public.update_preventive_maintenance_v2(v_pm_a,'PM schedule edited','Monthly',current_date+60,null,false);
  v_denied:=false;
  begin
    perform public.update_preventive_maintenance_v2(v_pm_b,'Unauthorized edit','Monthly',current_date+60,null,false);
  exception when others then v_denied:=true;
  end;
  if not v_denied then raise exception 'PM update RPC allowed a schedule in another department'; end if;

  perform public.complete_preventive_maintenance(v_pm_a,'{}'::jsonb,'Department-scoped completion test');
  v_denied:=false;
  begin
    perform public.complete_preventive_maintenance(v_pm_b,'{}'::jsonb,'Unauthorized completion');
  exception when others then v_denied:=true;
  end;
  if not v_denied then raise exception 'PM completion RPC allowed a schedule in another department'; end if;
end;
$test$;
rollback;
