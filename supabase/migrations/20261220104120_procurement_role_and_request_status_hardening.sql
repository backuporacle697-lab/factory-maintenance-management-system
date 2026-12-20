-- Purchasing officers need read-only visibility of stock catalogue to prepare accurate PO lines.
update public.role_permissions
set allowed=true
where role='Purchase Officer'::public.fmms_role and module_key='store' and action_key='view';

-- Keep purchase orders as durable financial records; status changes replace deletion.
drop policy if exists "purchase orders delete by permission" on public.purchase_orders;
revoke delete on public.purchase_orders from authenticated;

-- Tie a requested stock item to the same factory as the material request.
do $$
begin
 if not exists(select 1 from pg_constraint where conname='material_requests_stock_item_factory_fk') then
  alter table public.material_requests add constraint material_requests_stock_item_factory_fk
  foreign key(stock_item_id,factory_id) references public.stock_items(id,factory_id) on delete restrict;
 end if;
end $$;

create or replace function private.sync_material_request_po_status()
returns trigger language plpgsql security definer set search_path=''
as $function$
begin
 if tg_op='DELETE' then
  if old.material_request_id is not null then
   update public.material_requests set status='Approved' where id=old.material_request_id and status='Ordered';
  end if;
  return old;
 end if;
 if new.material_request_id is not null and new.status is distinct from old.status then
  if new.status='Rejected' then
   update public.material_requests set status='Approved' where id=new.material_request_id and status='Ordered';
  elsif new.status in ('Approved','Partially Received','Received') then
   update public.material_requests set status='Ordered' where id=new.material_request_id and status in ('Approved','Ordered');
  end if;
 end if;
 return new;
end;
$function$;
drop trigger if exists purchase_order_request_status_sync on public.purchase_orders;
create trigger purchase_order_request_status_sync
after update of status or delete on public.purchase_orders
for each row execute function private.sync_material_request_po_status();
