begin;
alter table public.machines add column if not exists photo_path text;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('fmms-machine-photos','fmms-machine-photos',false,10485760,array['image/jpeg','image/png','image/webp'])
on conflict(id) do update set public=false,file_size_limit=10485760,allowed_mime_types=array['image/jpeg','image/png','image/webp'];
drop policy if exists "machine photos scoped read" on storage.objects;
create policy "machine photos scoped read" on storage.objects for select to authenticated
using(bucket_id='fmms-machine-photos' and exists(
 select 1 from public.machines m where m.id=(storage.foldername(name))[1]::uuid
 and private.has_department_access(m.factory_id,m.department_id)
 and private.has_permission(m.factory_id,'machines','view')
 and private.module_is_enabled('machines')
));
drop policy if exists "machine photos upload by permission" on storage.objects;
create policy "machine photos upload by permission" on storage.objects for insert to authenticated
with check(bucket_id='fmms-machine-photos' and exists(
 select 1 from public.machines m where m.id=(storage.foldername(name))[1]::uuid
 and private.has_department_access(m.factory_id,m.department_id)
 and private.has_permission(m.factory_id,'machines','edit')
 and private.module_is_enabled('machines')
));
commit;