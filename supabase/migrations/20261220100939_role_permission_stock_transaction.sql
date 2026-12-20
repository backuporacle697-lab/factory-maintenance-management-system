-- Make the privileged stock transaction RPC honor configurable role permissions.
-- Applied to Supabase as migration role_permission_stock_transaction (20261220100939).

create or replace function public.post_stock_transaction(
  p_stock_item_id uuid,
  p_transaction_type text,
  p_quantity numeric,
  p_work_order_id uuid default null,
  p_reference text default null
)
returns public.stock_ledger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  item public.stock_items;
  delta numeric;
  result public.stock_ledger;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  select * into item from public.stock_items where id=p_stock_item_id for update;
  if not found then raise exception 'Stock item not found'; end if;
  if not private.has_permission(item.factory_id,'store','create') then raise exception 'Not authorized to post stock transactions'; end if;
  if not private.module_is_enabled('store') then raise exception 'Store module disabled'; end if;
  if p_quantity<=0 then raise exception 'Quantity must be positive'; end if;
  delta := case p_transaction_type when 'RECEIPT' then p_quantity when 'RETURN' then p_quantity when 'ISSUE' then -p_quantity else null end;
  if delta is null then raise exception 'Invalid transaction type'; end if;
  if p_transaction_type='ISSUE' and p_work_order_id is null then raise exception 'Work order required for stock issue'; end if;
  if p_work_order_id is not null and not exists(
    select 1 from public.work_orders w where w.id=p_work_order_id and w.factory_id=item.factory_id
      and w.status in ('Approved','Assigned','In progress','Reopened')
  ) then raise exception 'Work order not eligible for stock transaction'; end if;
  if item.quantity+delta<0 then raise exception 'Insufficient stock'; end if;
  update public.stock_items set quantity=quantity+delta where id=item.id;
  insert into public.stock_ledger(factory_id,stock_item_id,work_order_id,transaction_type,quantity_delta,unit_cost_pkr,reference,actor_id)
  values(item.factory_id,item.id,p_work_order_id,p_transaction_type,delta,item.unit_cost_pkr,p_reference,auth.uid())
  returning * into result;
  return result;
end;
$function$;
