-- Audit direct archive/status changes that are not made through a workflow RPC.
drop trigger if exists preventive_maintenance_audit_change on public.preventive_maintenance;
create trigger preventive_maintenance_audit_change
after insert or update on public.preventive_maintenance
for each row execute function private.audit_fmms_master_change();
drop trigger if exists maintenance_master_options_audit_change on public.maintenance_master_options;
create trigger maintenance_master_options_audit_change
after insert or update on public.maintenance_master_options
for each row execute function private.audit_fmms_master_change();
