-- Role-based action permissions for FMMS.
-- Applied to Supabase as migration role_permissions_matrix (20261220100827).

create table if not exists public.role_permissions (
  id uuid primary key default gen_random_uuid(),
  role public.fmms_role not null,
  module_key text not null references public.modules(key) on update cascade on delete cascade,
  action_key text not null check (action_key in ('view','create','edit','delete','approve','close','export')),
  allowed boolean not null default false,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  unique(role,module_key,action_key)
);
create index if not exists role_permissions_lookup_idx on public.role_permissions(role,module_key,action_key) include (allowed);
alter table public.role_permissions enable row level security;
grant select, insert, update, delete on public.role_permissions to authenticated;
drop policy if exists "role permissions authenticated read" on public.role_permissions;
create policy "role permissions authenticated read" on public.role_permissions for select to authenticated using (true);
drop policy if exists "role permissions super admin manage" on public.role_permissions;
create policy "role permissions super admin manage" on public.role_permissions for all to authenticated using (private.is_super_admin()) with check (private.is_super_admin());

insert into public.role_permissions(role,module_key,action_key,allowed)
select r.role, m.key, a.action_key,
case
  when r.role = 'Super Admin' then true
  when a.action_key = 'view' then
    case r.role
      when 'Central Management' then m.key not in ('admin','users')
      when 'Factory Manager' then m.key in ('dashboard','complaints','factories','machines','engineers','pm','store','materials','safety','attendance','reports','notifications')
      when 'Department Manager' then m.key in ('dashboard','complaints','machines','notifications')
      when 'Maintenance Manager' then m.key in ('dashboard','complaints','machines','engineers','pm','store','materials','safety','attendance','reports','notifications')
      when 'Maintenance Engineer' then m.key in ('dashboard','complaints','machines','pm','safety','attendance','notifications')
      when 'Store Incharge' then m.key in ('dashboard','store','materials','purchases','vendors','notifications')
      when 'Purchase Officer' then m.key in ('dashboard','materials','purchases','vendors','notifications')
      when 'Safety Officer' then m.key in ('dashboard','complaints','machines','safety','reports','notifications')
      when 'Management Viewer' then m.key in ('dashboard','reports','notifications')
      else false end
  when a.action_key in ('create','edit','delete') then
    case m.key
      when 'factories' then r.role = 'Factory Manager'
      when 'complaints' then r.role in ('Factory Manager','Department Manager','Maintenance Manager')
      when 'machines' then r.role in ('Factory Manager','Maintenance Manager')
      when 'pm' then r.role in ('Factory Manager','Maintenance Manager')
      when 'store' then r.role in ('Factory Manager','Store Incharge')
      when 'materials' then r.role in ('Factory Manager','Maintenance Manager','Purchase Officer')
      when 'purchases' then r.role in ('Factory Manager','Central Management','Purchase Officer')
      when 'safety' then r.role in ('Factory Manager','Safety Officer')
      when 'attendance' then r.role in ('Factory Manager','Maintenance Manager')
      when 'vendors' then r.role in ('Central Management','Purchase Officer')
      when 'engineers' then r.role in ('Factory Manager','Maintenance Manager')
      else false end
  when a.action_key = 'approve' then
    case m.key
      when 'complaints' then r.role in ('Factory Manager','Maintenance Manager')
      when 'purchases' then r.role in ('Factory Manager','Central Management','Purchase Officer')
      when 'safety' then r.role in ('Factory Manager','Safety Officer')
      else false end
  when a.action_key = 'close' then m.key='complaints' and r.role in ('Factory Manager','Maintenance Manager')
  when a.action_key = 'export' then m.key='reports' and r.role in ('Central Management','Factory Manager','Maintenance Manager','Safety Officer','Management Viewer')
  else false end
from unnest(enum_range(null::public.fmms_role)) as r(role)
cross join public.modules m
cross join (values ('view'),('create'),('edit'),('delete'),('approve'),('close'),('export')) as a(action_key)
on conflict (role,module_key,action_key) do nothing;

create or replace function private.has_permission(target_factory uuid, target_module text, target_action text)
returns boolean language sql stable security definer set search_path = ''
as $$
  select (select auth.uid()) is not null and (
    private.is_super_admin()
    or exists (
      select 1 from public.user_factory_roles r
      join public.role_permissions p on p.role=r.role
      where r.user_id=(select auth.uid()) and r.active
        and p.module_key=target_module and p.action_key=target_action and p.allowed
        and ((target_factory is null and (r.factory_id is null or r.role='Central Management'))
          or (target_factory is not null and (r.factory_id=target_factory or r.role='Central Management')))
    )
  );
$$;
revoke all on function private.has_permission(uuid,text,text) from public;
grant execute on function private.has_permission(uuid,text,text) to authenticated;

drop policy if exists "machines managers write" on public.machines;
drop policy if exists "machines create by permission" on public.machines;
drop policy if exists "machines edit by permission" on public.machines;
drop policy if exists "machines delete by permission" on public.machines;
create policy "machines create by permission" on public.machines for insert to authenticated with check (private.has_permission(factory_id,'machines','create') and private.module_is_enabled('machines'));
create policy "machines edit by permission" on public.machines for update to authenticated using (private.has_permission(factory_id,'machines','edit') and private.module_is_enabled('machines')) with check (private.has_permission(factory_id,'machines','edit') and private.module_is_enabled('machines'));
create policy "machines delete by permission" on public.machines for delete to authenticated using (private.has_permission(factory_id,'machines','delete') and private.module_is_enabled('machines'));

drop policy if exists "material requests write" on public.material_requests;
drop policy if exists "material requests create by permission" on public.material_requests;
drop policy if exists "material requests edit by permission" on public.material_requests;
drop policy if exists "material requests delete by permission" on public.material_requests;
create policy "material requests create by permission" on public.material_requests for insert to authenticated with check (private.has_permission(factory_id,'materials','create') and private.module_is_enabled('materials'));
create policy "material requests edit by permission" on public.material_requests for update to authenticated using (private.has_permission(factory_id,'materials','edit') and private.module_is_enabled('materials')) with check (private.has_permission(factory_id,'materials','edit') and private.module_is_enabled('materials'));
create policy "material requests delete by permission" on public.material_requests for delete to authenticated using (private.has_permission(factory_id,'materials','delete') and private.module_is_enabled('materials'));

drop policy if exists "pm managers write" on public.preventive_maintenance;
drop policy if exists "pm create by permission" on public.preventive_maintenance;
drop policy if exists "pm edit by permission" on public.preventive_maintenance;
drop policy if exists "pm delete by permission" on public.preventive_maintenance;
create policy "pm create by permission" on public.preventive_maintenance for insert to authenticated with check (private.has_permission(factory_id,'pm','create') and private.module_is_enabled('pm'));
create policy "pm edit by permission" on public.preventive_maintenance for update to authenticated using (private.has_permission(factory_id,'pm','edit') and private.module_is_enabled('pm')) with check (private.has_permission(factory_id,'pm','edit') and private.module_is_enabled('pm'));
create policy "pm delete by permission" on public.preventive_maintenance for delete to authenticated using (private.has_permission(factory_id,'pm','delete') and private.module_is_enabled('pm'));

drop policy if exists "purchase orders write" on public.purchase_orders;
drop policy if exists "purchase orders create by permission" on public.purchase_orders;
drop policy if exists "purchase orders edit by permission" on public.purchase_orders;
drop policy if exists "purchase orders delete by permission" on public.purchase_orders;
create policy "purchase orders create by permission" on public.purchase_orders for insert to authenticated with check (private.has_permission(factory_id,'purchases','create') and private.module_is_enabled('purchases'));
create policy "purchase orders edit by permission" on public.purchase_orders for update to authenticated using (private.has_permission(factory_id,'purchases','edit') and private.module_is_enabled('purchases')) with check (private.has_permission(factory_id,'purchases','edit') and private.module_is_enabled('purchases'));
create policy "purchase orders delete by permission" on public.purchase_orders for delete to authenticated using (private.has_permission(factory_id,'purchases','delete') and private.module_is_enabled('purchases'));

drop policy if exists "safety officers manage permits" on public.safety_permits;
drop policy if exists "safety permits create by permission" on public.safety_permits;
drop policy if exists "safety permits edit by permission" on public.safety_permits;
drop policy if exists "safety permits delete by permission" on public.safety_permits;
create policy "safety permits create by permission" on public.safety_permits for insert to authenticated with check (exists(select 1 from public.work_orders w where w.id=safety_permits.work_order_id and private.has_permission(w.factory_id,'safety','create') and private.module_is_enabled('safety')));
create policy "safety permits edit by permission" on public.safety_permits for update to authenticated using (exists(select 1 from public.work_orders w where w.id=safety_permits.work_order_id and private.has_permission(w.factory_id,'safety','edit') and private.module_is_enabled('safety'))) with check (exists(select 1 from public.work_orders w where w.id=safety_permits.work_order_id and private.has_permission(w.factory_id,'safety','edit') and private.module_is_enabled('safety')));
create policy "safety permits delete by permission" on public.safety_permits for delete to authenticated using (exists(select 1 from public.work_orders w where w.id=safety_permits.work_order_id and private.has_permission(w.factory_id,'safety','delete') and private.module_is_enabled('safety')));

drop policy if exists "store manage stock" on public.stock_items;
drop policy if exists "stock items create by permission" on public.stock_items;
drop policy if exists "stock items edit by permission" on public.stock_items;
drop policy if exists "stock items delete by permission" on public.stock_items;
create policy "stock items create by permission" on public.stock_items for insert to authenticated with check (private.has_permission(factory_id,'store','create') and private.module_is_enabled('store'));
create policy "stock items edit by permission" on public.stock_items for update to authenticated using (private.has_permission(factory_id,'store','edit') and private.module_is_enabled('store')) with check (private.has_permission(factory_id,'store','edit') and private.module_is_enabled('store'));
create policy "stock items delete by permission" on public.stock_items for delete to authenticated using (private.has_permission(factory_id,'store','delete') and private.module_is_enabled('store'));

drop policy if exists "work orders create permitted" on public.work_orders;
drop policy if exists "work orders create by permission" on public.work_orders;
create policy "work orders create by permission" on public.work_orders for insert to authenticated with check (
  private.has_permission(factory_id,'complaints','create') and private.module_is_enabled('complaints')
  and (is_emergency or status='Pending approval')
  and exists(select 1 from public.departments d where d.id=work_orders.department_id and d.factory_id=work_orders.factory_id and d.active and d.can_raise_complaints)
);
drop policy if exists "work orders manager update" on public.work_orders;
drop policy if exists "work orders edit by permission" on public.work_orders;
create policy "work orders edit by permission" on public.work_orders for update to authenticated using (private.has_permission(factory_id,'complaints','edit') and private.module_is_enabled('complaints')) with check (private.has_permission(factory_id,'complaints','edit') and private.module_is_enabled('complaints'));

drop policy if exists "departments managers manage" on public.departments;
drop policy if exists "departments manage by permission" on public.departments;
create policy "departments manage by permission" on public.departments for all to authenticated using (private.has_permission(factory_id,'factories','edit')) with check (private.has_permission(factory_id,'factories','edit'));

drop policy if exists "ledger insert by store" on public.stock_ledger;
drop policy if exists "ledger insert by permission" on public.stock_ledger;
create policy "ledger insert by permission" on public.stock_ledger for insert to authenticated
with check (actor_id=(select auth.uid()) and private.has_permission(factory_id,'store','create') and private.module_is_enabled('store'));

create or replace function public.create_work_order(
 p_factory_id uuid,p_department_id uuid,p_machine_id uuid,p_title text,p_description text default null,
 p_category text default null,p_priority text default 'Normal',p_is_emergency boolean default false,
 p_emergency_authorizer text default null,p_emergency_reason text default null,p_target_date date default null
) returns public.work_orders language plpgsql security definer set search_path=''
as $function$
declare v_no bigint; v_row public.work_orders;
begin
 if auth.uid() is null then raise exception 'Authentication required'; end if;
 if not private.has_permission(p_factory_id,'complaints','create') then raise exception 'Not authorized to create work orders'; end if;
 if not private.module_is_enabled('complaints') then raise exception 'Complaints module disabled'; end if;
 if not exists(select 1 from public.departments d where d.id=p_department_id and d.factory_id=p_factory_id and d.active and d.can_raise_complaints) then raise exception 'This department is not permitted to raise complaints'; end if;
 if p_machine_id is not null and not exists(select 1 from public.machines m where m.id=p_machine_id and m.factory_id=p_factory_id) then raise exception 'Machine does not belong to selected factory'; end if;
 if p_is_emergency and (nullif(trim(coalesce(p_emergency_authorizer,'')),'') is null or nullif(trim(coalesce(p_emergency_reason,'')),'') is null) then raise exception 'Emergency authorizer and reason are required'; end if;
 v_no:=private.next_complaint_no(p_factory_id);
 insert into public.work_orders(factory_id,complaint_no,department_id,machine_id,title,description,category,priority,status,is_emergency,emergency_authorizer,emergency_authorized_at,emergency_reason,requested_by,target_date)
 values(p_factory_id,v_no,p_department_id,p_machine_id,p_title,p_description,p_category,p_priority,case when p_is_emergency then 'In progress' else 'Pending approval' end,p_is_emergency,p_emergency_authorizer,case when p_is_emergency then now() end,p_emergency_reason,auth.uid(),p_target_date)
 returning * into v_row;
 insert into public.audit_logs(factory_id,actor_id,action,entity_type,entity_id,details) values(p_factory_id,auth.uid(),'WORK_ORDER_CREATED','work_order',v_row.id,jsonb_build_object('complaint_no',v_no,'emergency',p_is_emergency));
 return v_row;
end;
$function$;

create or replace function public.approve_emergency_work_order(p_work_order_id uuid)
returns void language plpgsql security definer set search_path=''
as $function$
declare f uuid;
begin
 if auth.uid() is null then raise exception 'Authentication required'; end if;
 select factory_id into f from public.work_orders where id=p_work_order_id for update;
 if f is null then raise exception 'Work order not found'; end if;
 if not private.has_permission(f,'complaints','approve') then raise exception 'Not authorized to approve emergency work'; end if;
 update public.work_orders set emergency_post_approved=true,emergency_post_approved_by=auth.uid(),emergency_post_approved_at=now() where id=p_work_order_id and is_emergency;
 if not found then raise exception 'Work order is not an emergency'; end if;
 insert into public.audit_logs(factory_id,actor_id,action,entity_type,entity_id,details) values(f,auth.uid(),'EMERGENCY_POST_APPROVED','work_order',p_work_order_id,'{}'::jsonb);
end;
$function$;
