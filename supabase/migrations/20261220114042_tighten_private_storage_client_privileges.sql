-- All FMMS buckets are private; allow authenticated SELECT/INSERT through RLS only.
revoke select, insert, update, delete, truncate, references, trigger
  on table storage.objects from public, anon;
revoke update, delete, truncate, references, trigger
  on table storage.objects from authenticated;
