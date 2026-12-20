-- Workflow state changes and inventory balances must go through validated RPC transactions.
revoke insert,update,delete on public.material_requests from authenticated;
drop policy if exists "material requests create by permission" on public.material_requests;
drop policy if exists "material requests edit by permission" on public.material_requests;
drop policy if exists "material requests delete by permission" on public.material_requests;

revoke insert,update,delete on public.purchase_orders from authenticated;
drop policy if exists "purchase orders create by permission" on public.purchase_orders;
drop policy if exists "purchase orders edit by permission" on public.purchase_orders;
drop policy if exists "purchase orders delete by permission" on public.purchase_orders;

revoke insert,update,delete on public.stock_items from authenticated;
drop policy if exists "stock items create by permission" on public.stock_items;
drop policy if exists "stock items edit by permission" on public.stock_items;
drop policy if exists "stock items delete by permission" on public.stock_items;
