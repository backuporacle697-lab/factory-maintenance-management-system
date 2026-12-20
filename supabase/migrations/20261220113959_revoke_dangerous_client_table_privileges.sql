-- Remove client-side hard-delete, truncate, trigger, and foreign-key privileges.
do $revoke$
declare r record;
begin
  for r in
    select n.nspname, c.relname
    from pg_class c join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public' and c.relkind in ('r','p')
  loop
    execute format(
      'revoke delete, truncate, references, trigger on table %I.%I from public, anon, authenticated',
      r.nspname, r.relname
    );
  end loop;
end;
$revoke$;
alter default privileges for role postgres in schema public
  revoke delete, truncate, references, trigger on tables from public, anon, authenticated;
