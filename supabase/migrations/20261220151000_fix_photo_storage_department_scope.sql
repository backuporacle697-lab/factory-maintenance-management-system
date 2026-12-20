-- Fix object-path references and enforce department scope on all FMMS photo buckets.
drop policy if exists "machine photos scoped read" on storage.objects;
create policy "machine photos scoped read" on storage.objects for select to authenticated
using (bucket_id='fmms-machine-photos' and exists (
  select 1 from public.machines m
  where m.id=((storage.foldername(objects.name))[1])::uuid
    and private.has_department_access(m.factory_id,m.department_id)
    and private.has_permission(m.factory_id,'machines','view')
    and private.module_is_enabled('machines')
));
drop policy if exists "machine photos upload by permission" on storage.objects;
create policy "machine photos upload by permission" on storage.objects for insert to authenticated
with check (bucket_id='fmms-machine-photos' and exists (
  select 1 from public.machines m
  where m.id=((storage.foldername(objects.name))[1])::uuid
    and private.has_department_access(m.factory_id,m.department_id)
    and private.has_permission(m.factory_id,'machines','edit')
    and private.module_is_enabled('machines')
));
drop policy if exists "work order photos read scoped" on storage.objects;
create policy "work order photos read scoped" on storage.objects for select to authenticated
using (bucket_id='fmms-workorder-photos' and exists (
  select 1 from public.work_orders w
  where w.id::text=(storage.foldername(objects.name))[2]
    and private.has_department_access(w.factory_id,w.department_id)
    and private.has_permission(w.factory_id,'complaints','view')
    and private.module_is_enabled('complaints')
));
drop policy if exists "work order photos upload scoped" on storage.objects;
create policy "work order photos upload scoped" on storage.objects for insert to authenticated
with check (bucket_id='fmms-workorder-photos'
  and (storage.foldername(objects.name))[1]=(select auth.uid())::text
  and exists (
    select 1 from public.work_orders w
    where w.id::text=(storage.foldername(objects.name))[2]
      and private.has_department_access(w.factory_id,w.department_id)
      and private.module_is_enabled('complaints')
  )
);
drop policy if exists "FMMS attachments read scoped" on storage.objects;
create policy "FMMS attachments read scoped" on storage.objects for select to authenticated
using (bucket_id='fmms-work-orders' and exists (
  select 1 from public.work_order_attachments a
  join public.work_orders w on w.id=a.work_order_id
  where a.storage_path=objects.name
    and private.has_department_access(w.factory_id,w.department_id)
    and private.has_permission(w.factory_id,'complaints','view')
    and private.module_is_enabled('complaints')
));
drop policy if exists "FMMS attachments upload scoped" on storage.objects;
create policy "FMMS attachments upload scoped" on storage.objects for insert to authenticated
with check (bucket_id='fmms-work-orders'
  and (storage.foldername(objects.name))[1]=(select auth.uid())::text
  and exists (
    select 1 from public.work_orders w
    where w.id::text=(storage.foldername(objects.name))[2]
      and private.has_department_access(w.factory_id,w.department_id)
      and private.module_is_enabled('complaints')
  )
);
drop policy if exists "maintenance master options super admin delete" on public.maintenance_master_options;
revoke delete on table public.maintenance_master_options from anon, authenticated;
