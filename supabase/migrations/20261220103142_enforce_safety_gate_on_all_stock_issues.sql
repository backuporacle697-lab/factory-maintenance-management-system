-- Apply department and safety clearance checks to every stock issue RPC path.
create or replace function public.post_stock_transaction(
 p_stock_item_id uuid,p_transaction_type text,p_quantity numeric,
 p_work_order_id uuid default null,p_reference text default null
)
returns public.stock_ledger
language plpgsql security definer set search_path = ''
as $function$
declare
 item public.stock_items; delta numeric; result public.stock_ledger;
 v_department uuid; v_status text; v_requires_permit boolean;
begin
 if (select auth.uid()) is null then raise exception 'Authentication required'; end if;
 if p_quantity is null or p_quantity<=0 then raise exception 'Quantity must be positive'; end if;
 if p_transaction_type not in ('RECEIPT','RETURN','ISSUE') then raise exception 'Invalid transaction type'; end if;
 select * into item from public.stock_items where id=p_stock_item_id for update;
 if not found then raise exception 'Stock item not found'; end if;
 if not private.has_permission(item.factory_id,'store','create') then raise exception 'Not authorized to post stock transactions'; end if;
 if not private.module_is_enabled('store') then raise exception 'Store module disabled'; end if;
 delta:=case p_transaction_type when 'RECEIPT' then p_quantity when 'RETURN' then p_quantity when 'ISSUE' then -p_quantity end;
 if p_transaction_type='ISSUE' and p_work_order_id is null then raise exception 'Work order required for stock issue'; end if;
 if p_work_order_id is not null then
   select department_id,status,requires_safety_permit into v_department,v_status,v_requires_permit
   from public.work_orders where id=p_work_order_id and factory_id=item.factory_id for update;
   if not found then raise exception 'Work order not found in this factory'; end if;
   if not private.has_department_access(item.factory_id,v_department) then raise exception 'Not authorized for this work order department'; end if;
   if p_transaction_type='ISSUE' and v_status not in ('Approved','Assigned','In progress','Reopened','Awaiting material','Rejected for further work') then
     raise exception 'Work order is not eligible for material issue';
   end if;
   if p_transaction_type='ISSUE' and v_requires_permit and (
     not exists(select 1 from public.safety_permits s where s.work_order_id=p_work_order_id)
     or exists(select 1 from public.safety_permits s where s.work_order_id=p_work_order_id and not s.cleared)
   ) then raise exception 'Cannot issue materials: required safety permits are not all cleared'; end if;
 end if;
 if item.quantity+delta<0 then raise exception 'Insufficient stock'; end if;
 update public.stock_items set quantity=quantity+delta where id=item.id;
 insert into public.stock_ledger(factory_id,stock_item_id,work_order_id,transaction_type,quantity_delta,unit_cost_pkr,reference,actor_id)
 values(item.factory_id,item.id,p_work_order_id,p_transaction_type,delta,item.unit_cost_pkr,p_reference,(select auth.uid()))
 returning * into result;
 return result;
end;
$function$;
revoke all on function public.post_stock_transaction(uuid,text,numeric,uuid,text) from public,anon;
grant execute on function public.post_stock_transaction(uuid,text,numeric,uuid,text) to authenticated;
