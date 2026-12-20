begin;
drop policy if exists "departments manage by permission" on public.departments;
drop policy if exists "departments insert by permission" on public.departments;
create policy "departments insert by permission" on public.departments for insert to authenticated
with check(private.module_is_enabled('factories') and private.has_department_access(factory_id,null) and private.has_permission(factory_id,'factories','edit'));
drop policy if exists "departments update by permission" on public.departments;
create policy "departments update by permission" on public.departments for update to authenticated
using(private.module_is_enabled('factories') and private.has_department_access(factory_id,null) and private.has_permission(factory_id,'factories','edit'))
with check(private.module_is_enabled('factories') and private.has_department_access(factory_id,null) and private.has_permission(factory_id,'factories','edit'));

drop policy if exists "factories super admin manage" on public.factories;
drop policy if exists "factories insert super admin" on public.factories;
create policy "factories insert super admin" on public.factories for insert to authenticated
with check(private.is_super_admin() and private.module_is_enabled('factories'));
drop policy if exists "factories update super admin" on public.factories;
create policy "factories update super admin" on public.factories for update to authenticated
using(private.is_super_admin() and private.module_is_enabled('factories'))
with check(private.is_super_admin() and private.module_is_enabled('factories'));

drop policy if exists "role permissions super admin manage" on public.role_permissions;
drop policy if exists "role permissions insert super admin" on public.role_permissions;
create policy "role permissions insert super admin" on public.role_permissions for insert to authenticated
with check(private.is_super_admin());
drop policy if exists "role permissions update super admin" on public.role_permissions;
create policy "role permissions update super admin" on public.role_permissions for update to authenticated
using(private.is_super_admin()) with check(private.is_super_admin());

drop policy if exists "roles super admin manage" on public.user_factory_roles;
commit;