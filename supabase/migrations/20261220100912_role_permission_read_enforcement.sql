-- Enforce role view permissions on module data reads.
-- Applied to Supabase as migration role_permission_read_enforcement (20261220100912).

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
        and (target_factory is null or r.factory_id=target_factory or r.role='Central Management')
    )
  );
$$;
revoke all on function private.has_permission(uuid,text,text) from public;
grant execute on function private.has_permission(uuid,text,text) to authenticated;

drop policy if exists "factories read scoped" on public.factories;
create policy "factories read scoped" on public.factories for select to authenticated
using (private.has_factory_access(id) and private.has_permission(id,'factories','view'));
drop policy if exists "departments read scoped" on public.departments;
create policy "departments read scoped" on public.departments for select to authenticated
using (private.has_factory_access(factory_id) and private.has_permission(factory_id,'factories','view'));
drop policy if exists "machines read scoped" on public.machines;
create policy "machines read scoped" on public.machines for select to authenticated
using (private.has_factory_access(factory_id) and private.has_permission(factory_id,'machines','view') and private.module_is_enabled('machines'));
drop policy if exists "material requests scoped read" on public.material_requests;
create policy "material requests scoped read" on public.material_requests for select to authenticated
using (private.has_factory_access(factory_id) and private.has_permission(factory_id,'materials','view') and private.module_is_enabled('materials'));
drop policy if exists "pm scoped read" on public.preventive_maintenance;
create policy "pm scoped read" on public.preventive_maintenance for select to authenticated
using (private.has_factory_access(factory_id) and private.has_permission(factory_id,'pm','view') and private.module_is_enabled('pm'));
drop policy if exists "purchase orders scoped read" on public.purchase_orders;
create policy "purchase orders scoped read" on public.purchase_orders for select to authenticated
using (private.has_factory_access(factory_id) and private.has_permission(factory_id,'purchases','view') and private.module_is_enabled('purchases'));
drop policy if exists "permits scoped read" on public.safety_permits;
create policy "permits scoped read" on public.safety_permits for select to authenticated
using (exists(select 1 from public.work_orders w where w.id=safety_permits.work_order_id and private.has_factory_access(w.factory_id) and private.has_permission(w.factory_id,'safety','view') and private.module_is_enabled('safety')));
drop policy if exists "stock items scoped read" on public.stock_items;
create policy "stock items scoped read" on public.stock_items for select to authenticated
using (private.has_factory_access(factory_id) and private.has_permission(factory_id,'store','view') and private.module_is_enabled('store'));
drop policy if exists "ledger scoped read" on public.stock_ledger;
create policy "ledger scoped read" on public.stock_ledger for select to authenticated
using (private.has_factory_access(factory_id) and private.has_permission(factory_id,'store','view') and private.module_is_enabled('store'));
drop policy if exists "work orders read scoped" on public.work_orders;
create policy "work orders read scoped" on public.work_orders for select to authenticated
using (private.has_factory_access(factory_id) and private.has_permission(factory_id,'complaints','view') and private.module_is_enabled('complaints'));
drop policy if exists "attendance scoped read" on public.engineer_attendance;
create policy "attendance scoped read" on public.engineer_attendance for select to authenticated
using (private.has_factory_access(factory_id) and private.has_permission(factory_id,'attendance','view') and private.module_is_enabled('attendance'));
drop policy if exists "attachments scoped read" on public.work_order_attachments;
create policy "attachments scoped read" on public.work_order_attachments for select to authenticated
using (exists(select 1 from public.work_orders w where w.id=work_order_attachments.work_order_id and private.has_factory_access(w.factory_id) and private.has_permission(w.factory_id,'complaints','view')));
drop policy if exists "work logs read" on public.work_order_logs;
create policy "work logs read" on public.work_order_logs for select to authenticated
using (exists(select 1 from public.work_orders w where w.id=work_order_logs.work_order_id and private.has_factory_access(w.factory_id) and private.has_permission(w.factory_id,'complaints','view')));
drop policy if exists "vendors read authenticated" on public.vendors;
create policy "vendors read authenticated" on public.vendors for select to authenticated
using (private.has_permission(null,'vendors','view'));
