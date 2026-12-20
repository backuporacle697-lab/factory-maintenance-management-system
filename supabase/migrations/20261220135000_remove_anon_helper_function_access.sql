revoke all on public.machine_maintenance_cost_report from anon;
revoke execute on function public.is_super_admin() from anon;
revoke execute on function public.has_factory_access(uuid) from anon;
revoke execute on function public.has_role(uuid,public.fmms_role[]) from anon;
revoke execute on function public.module_is_enabled(text) from anon;