-- Atomic, factory-scoped issue of maintenance-store stock to a work order.
create index if not exists stock_items_factory_active_name_idx
  on public.stock_items(factory_id,active,name);
create index if not exists stock_ledger_work_order_created_idx
  on public.stock_ledger(work_order_id,created_at desc)
  where work_order_id is not null;

create or replace function public.issue_work_order_material(
 p_stock_item_id uuid,p_work_order_id uuid,p_quantity numeric,p_reference text default null
)
returns public.stock_ledger
language plpgsql security definer set search_path = ''
as $function$
declare
 v_factory uuid; v_department uuid; v_status text; v_requires_permit boolean;
 v_item public.stock_items; v_result public.stock_ledger; v_uid uuid;
begin
 v_uid:=(select auth.uid());
 if v_uid is null then raise exception 'Authentication required'; end if;
 if p_quantity is null or p_quantity<=0 then raise exception 'Issue quantity must be greater than zero'; end if;
 select factory_id,department_id,status,requires_safety_permit
 into v_factory,v_department,v_status,v_requires_permit
 from public.work_orders where id=p_work_order_id for update;
 if v_factory is null then raise exception 'Work order not found'; end if;
 if not private.has_department_access(v_factory,v_department) then raise exception 'Not authorized for this department'; end if;
 if v_status not in ('Approved','Assigned','In progress','Reopened','Awaiting material','Rejected for further work') then
   raise exception 'Materials can only be issued to an approved, active work order';
 end if;
 if not private.has_permission(v_factory,'store','create') then raise exception 'Only authorized store personnel can issue materials'; end if;
 if not private.module_is_enabled('store') or not private.module_is_enabled('complaints') then raise exception 'Store or Complaints module is disabled'; end if;
 if v_requires_permit and (
   not exists(select 1 from public.safety_permits s where s.work_order_id=p_work_order_id)
   or exists(select 1 from public.safety_permits s where s.work_order_id=p_work_order_id and not s.cleared)
 ) then raise exception 'Cannot issue materials: required safety permits are not all cleared';
 end if;
 select * into v_item from public.stock_items
 where id=p_stock_item_id and factory_id=v_factory and active for update;
 if not found then raise exception 'Stock item is inactive or belongs to another factory'; end if;
 if v_item.quantity<p_quantity then raise exception 'Insufficient stock. Available: % %',v_item.quantity,v_item.uom; end if;
 update public.stock_items set quantity=quantity-p_quantity where id=v_item.id;
 insert into public.stock_ledger(factory_id,stock_item_id,work_order_id,transaction_type,quantity_delta,unit_cost_pkr,reference,actor_id)
 values(v_factory,v_item.id,p_work_order_id,'ISSUE',-p_quantity,v_item.unit_cost_pkr,
   nullif(trim(coalesce(p_reference,'')),''),v_uid) returning * into v_result;
 insert into public.audit_logs(factory_id,actor_id,action,entity_type,entity_id,details)
 values(v_factory,v_uid,'WORK_ORDER_MATERIAL_ISSUED','work_order',p_work_order_id,
   jsonb_build_object('stock_item_id',v_item.id,'item_code',v_item.item_code,'item_name',v_item.name,
    'quantity',p_quantity,'uom',v_item.uom,'unit_cost_pkr',v_item.unit_cost_pkr,'ledger_id',v_result.id));
 return v_result;
end;
$function$;
revoke all on function public.issue_work_order_material(uuid,uuid,numeric,text) from public,anon;
grant execute on function public.issue_work_order_material(uuid,uuid,numeric,text) to authenticated;
