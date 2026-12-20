-- Enforce factory AND department scope for machine records.
-- Physical machine deletion is disabled; inactive machines remain available for historical reports.
drop policy if exists "machines create by permission" on public.machines;
drop policy if exists "machines edit by permission" on public.machines;
drop policy if exists "machines read scoped" on public.machines;
drop policy if exists "machines delete by permission" on public.machines;

create policy "machines read by factory and department"
on public.machines for select to authenticated
using (
  private.has_department_access(factory_id, department_id)
  and private.has_permission(factory_id, 'machines', 'view')
  and private.module_is_enabled('machines')
);

create policy "machines create by factory and department permission"
on public.machines for insert to authenticated
with check (
  private.has_department_access(factory_id, department_id)
  and private.has_permission(factory_id, 'machines', 'create')
  and private.module_is_enabled('machines')
);

create policy "machines edit by factory and department permission"
on public.machines for update to authenticated
using (
  private.has_department_access(factory_id, department_id)
  and private.has_permission(factory_id, 'machines', 'edit')
  and private.module_is_enabled('machines')
)
with check (
  private.has_department_access(factory_id, department_id)
  and private.has_permission(factory_id, 'machines', 'edit')
  and private.module_is_enabled('machines')
);

revoke delete on table public.machines from anon, authenticated;
grant select, insert, update on table public.machines to authenticated;
create index if not exists machines_factory_department_scope_idx
  on public.machines (factory_id, department_id);
