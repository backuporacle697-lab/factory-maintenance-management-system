drop policy if exists "departments insert by permission" on public.departments;
drop policy if exists "departments update by permission" on public.departments;
create policy "departments insert by permission" on public.departments for insert to authenticated
with check(private.module_is_enabled('factories') and private.has_factory_access(factory_id) and private.has_permission(factory_id,'factories','edit'));
create policy "departments update by permission" on public.departments for update to authenticated
using(private.module_is_enabled('factories') and private.has_factory_access(factory_id) and private.has_permission(factory_id,'factories','edit'))
with check(private.module_is_enabled('factories') and private.has_factory_access(factory_id) and private.has_permission(factory_id,'factories','edit'));