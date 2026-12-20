-- Supabase manages the storage.objects table ACL under supabase_storage_admin.
-- Client safety for FMMS private buckets is enforced by row-level security and the
-- per-bucket SELECT/INSERT policies created in 20261220113459_fix_photo_storage_department_scope.sql.
-- Keep RLS enabled; do not attempt to override the managed Storage service ACL here.
alter table storage.objects enable row level security;
