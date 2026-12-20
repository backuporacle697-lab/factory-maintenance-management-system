begin;
revoke all on all tables in schema public from anon;
alter default privileges for role postgres in schema public revoke all on tables from anon;
delete from public.role_permissions where action_key='record_runtime' and module_key<>'machines';
commit;