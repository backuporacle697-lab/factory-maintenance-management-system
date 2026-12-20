-- Procurement lifecycle: material requests -> purchase orders -> GRN -> stock ledger.
alter table public.material_requests
 add column if not exists department_id uuid references public.departments(id),
 add column if not exists stock_item_id uuid,
 add column if not exists uom text;
create index if not exists material_requests_factory_status_idx on public.material_requests(factory_id,status,created_at desc);
alter table public.purchase_orders
 add column if not exists created_by uuid references public.profiles(id),
 add column if not exists approved_by uuid references public.profiles(id),
 add column if not exists approved_at timestamptz,
 add column if not exists expected_date date,
 add column if not exists notes text;
create unique index if not exists purchase_orders_id_factory_uidx on public.purchase_orders(id,factory_id);

create table if not exists public.purchase_order_lines(
 id uuid primary key default gen_random_uuid(), purchase_order_id uuid not null, factory_id uuid not null references public.factories(id) on delete restrict,
 stock_item_id uuid not null, description text not null, quantity numeric not null check(quantity>0),
 unit_price_pkr numeric not null check(unit_price_pkr>=0), received_quantity numeric not null default 0 check(received_quantity>=0 and received_quantity<=quantity),
 created_at timestamptz not null default now(),
 constraint purchase_order_lines_po_factory_fk foreign key(purchase_order_id,factory_id) references public.purchase_orders(id,factory_id) on delete restrict,
 constraint purchase_order_lines_stock_item_factory_fk foreign key(stock_item_id,factory_id) references public.stock_items(id,factory_id) on delete restrict
);
create index if not exists purchase_order_lines_po_idx on public.purchase_order_lines(purchase_order_id);
create index if not exists purchase_order_lines_stock_idx on public.purchase_order_lines(factory_id,stock_item_id);

create table if not exists public.goods_receipts(
 id uuid primary key default gen_random_uuid(), factory_id uuid not null references public.factories(id) on delete restrict,
 purchase_order_id uuid not null, grn_number text not null, received_by uuid not null references public.profiles(id),
 received_at timestamptz not null default now(), notes text,
 constraint goods_receipts_po_factory_fk foreign key(purchase_order_id,factory_id) references public.purchase_orders(id,factory_id) on delete restrict,
 constraint goods_receipts_factory_grn_unique unique(factory_id,grn_number),
 constraint goods_receipts_id_factory_unique unique(id,factory_id)
);
create index if not exists goods_receipts_factory_date_idx on public.goods_receipts(factory_id,received_at desc);

create table if not exists public.goods_receipt_lines(
 id uuid primary key default gen_random_uuid(), goods_receipt_id uuid not null, factory_id uuid not null,
 purchase_order_line_id uuid not null, stock_item_id uuid not null, quantity numeric not null check(quantity>0),
 unit_cost_pkr numeric not null check(unit_cost_pkr>=0), created_at timestamptz not null default now(),
 constraint goods_receipt_lines_grn_factory_fk foreign key(goods_receipt_id,factory_id) references public.goods_receipts(id,factory_id) on delete restrict,
 constraint goods_receipt_lines_po_line_fk foreign key(purchase_order_line_id) references public.purchase_order_lines(id) on delete restrict,
 constraint goods_receipt_lines_stock_factory_fk foreign key(stock_item_id,factory_id) references public.stock_items(id,factory_id) on delete restrict
);
create index if not exists goods_receipt_lines_grn_idx on public.goods_receipt_lines(goods_receipt_id);

alter table public.purchase_order_lines enable row level security;
alter table public.goods_receipts enable row level security;
alter table public.goods_receipt_lines enable row level security;
drop policy if exists "purchase order lines scoped read" on public.purchase_order_lines;
create policy "purchase order lines scoped read" on public.purchase_order_lines for select to authenticated using(private.has_factory_access(factory_id) and private.has_permission(factory_id,'purchases','view') and private.module_is_enabled('purchases'));
drop policy if exists "goods receipts scoped read" on public.goods_receipts;
create policy "goods receipts scoped read" on public.goods_receipts for select to authenticated using(private.has_factory_access(factory_id) and private.has_permission(factory_id,'store','view') and private.module_is_enabled('store'));
drop policy if exists "goods receipt lines scoped read" on public.goods_receipt_lines;
create policy "goods receipt lines scoped read" on public.goods_receipt_lines for select to authenticated using(private.has_factory_access(factory_id) and private.has_permission(factory_id,'store','view') and private.module_is_enabled('store'));
revoke all on public.purchase_order_lines,public.goods_receipts,public.goods_receipt_lines from anon,authenticated;
grant select on public.purchase_order_lines,public.goods_receipts,public.goods_receipt_lines to authenticated;

create or replace function public.submit_material_request(p_factory_id uuid,p_work_order_id uuid,p_stock_item_id uuid,p_item_name text,p_specifications text,p_quantity numeric,p_estimated_cost_pkr numeric,p_uom text)
returns uuid language plpgsql security definer set search_path=''
as $function$
declare v_uid uuid; v_department uuid; v_item public.stock_items; v_id uuid;
begin
 v_uid:=(select auth.uid()); if v_uid is null then raise exception 'Authentication required'; end if;
 if not private.module_is_enabled('materials') or not private.has_factory_access(p_factory_id) or not private.has_permission(p_factory_id,'materials','create') then raise exception 'Not authorized to submit material requests for this factory'; end if;
 if p_quantity is null or p_quantity<=0 or coalesce(p_estimated_cost_pkr,0)<0 then raise exception 'Enter a positive quantity and non-negative estimated cost'; end if;
 if p_work_order_id is not null then select department_id into v_department from public.work_orders where id=p_work_order_id and factory_id=p_factory_id; if not found then raise exception 'Work order does not belong to this factory'; end if; if not private.has_department_access(p_factory_id,v_department) then raise exception 'Not authorized for this work order department'; end if; end if;
 if p_stock_item_id is not null then select * into v_item from public.stock_items where id=p_stock_item_id and factory_id=p_factory_id and active; if not found then raise exception 'Stock item is not active in the selected factory'; end if; end if;
 if coalesce(nullif(trim(p_item_name),''),case when p_stock_item_id is not null then v_item.name end) is null then raise exception 'Item name is required'; end if;
 insert into public.material_requests(factory_id,work_order_id,department_id,stock_item_id,item_name,specifications,quantity,estimated_cost_pkr,uom,status,created_by)
 values(p_factory_id,p_work_order_id,v_department,p_stock_item_id,coalesce(nullif(trim(p_item_name),''),v_item.name),nullif(trim(coalesce(p_specifications,'')),''),p_quantity,coalesce(p_estimated_cost_pkr,0),coalesce(nullif(trim(p_uom),''),v_item.uom),'Submitted',v_uid) returning id into v_id;
 insert into public.audit_logs(factory_id,actor_id,action,entity_type,entity_id,details) values(p_factory_id,v_uid,'MATERIAL_REQUEST_SUBMITTED','material_request',v_id,jsonb_build_object('item_name',coalesce(nullif(trim(p_item_name),''),v_item.name),'quantity',p_quantity,'uom',coalesce(nullif(trim(p_uom),''),v_item.uom)));
 return v_id;
end;$function$;
revoke all on function public.submit_material_request(uuid,uuid,uuid,text,text,numeric,numeric,text) from public,anon;
grant execute on function public.submit_material_request(uuid,uuid,uuid,text,text,numeric,numeric,text) to authenticated;

create or replace function public.approve_material_request(p_request_id uuid,p_approve boolean,p_note text default null)
returns void language plpgsql security definer set search_path=''
as $function$
declare v_request public.material_requests; v_uid uuid;
begin
 v_uid:=(select auth.uid()); if v_uid is null then raise exception 'Authentication required'; end if;
 select * into v_request from public.material_requests where id=p_request_id for update; if not found then raise exception 'Material request not found'; end if;
 if not private.has_factory_access(v_request.factory_id) or not private.has_department_access(v_request.factory_id,v_request.department_id) then raise exception 'Not authorized for this request'; end if;
 if not private.module_is_enabled('materials') or not private.has_permission(v_request.factory_id,'materials','approve') then raise exception 'Material request approval permission required'; end if;
 if v_request.status not in ('Submitted','Pending approval') then raise exception 'Only submitted material requests can be approved or rejected'; end if;
 update public.material_requests set status=case when p_approve then 'Approved' else 'Rejected' end where id=p_request_id;
 insert into public.audit_logs(factory_id,actor_id,action,entity_type,entity_id,details) values(v_request.factory_id,v_uid,case when p_approve then 'MATERIAL_REQUEST_APPROVED' else 'MATERIAL_REQUEST_REJECTED' end,'material_request',p_request_id,jsonb_build_object('note',p_note));
end;$function$;
revoke all on function public.approve_material_request(uuid,boolean,text) from public,anon;
grant execute on function public.approve_material_request(uuid,boolean,text) to authenticated;

create or replace function public.create_purchase_order(p_factory_id uuid,p_vendor_id uuid,p_material_request_id uuid,p_expected_date date,p_notes text,p_lines jsonb)
returns uuid language plpgsql security definer set search_path=''
as $function$
declare v_uid uuid; v_vendor public.vendors; v_request public.material_requests; v_line jsonb; v_stock public.stock_items; v_po_id uuid; v_po_number text; v_total numeric:=0; v_year integer:=extract(year from now())::int; v_qty numeric; v_price numeric; v_count integer;
begin
 v_uid:=(select auth.uid()); if v_uid is null then raise exception 'Authentication required'; end if;
 if not private.has_factory_access(p_factory_id) or not private.has_permission(p_factory_id,'purchases','create') or not private.module_is_enabled('purchases') then raise exception 'Purchase order creation is not permitted for this factory'; end if;
 if jsonb_typeof(p_lines)<>'array' or jsonb_array_length(p_lines)<1 or jsonb_array_length(p_lines)>100 then raise exception 'Add between 1 and 100 purchase order lines'; end if;
 select * into v_vendor from public.vendors where id=p_vendor_id and active; if not found then raise exception 'Select an active vendor'; end if;
 if p_material_request_id is not null then select * into v_request from public.material_requests where id=p_material_request_id and factory_id=p_factory_id for update; if not found or v_request.status<>'Approved' then raise exception 'Purchase orders can only be linked to an approved material request'; end if; end if;
 for v_line in select value from jsonb_array_elements(p_lines) loop
  v_qty:=nullif(v_line->>'quantity','')::numeric; v_price:=nullif(v_line->>'unit_price_pkr','')::numeric;
  if v_qty is null or v_qty<=0 or v_price is null or v_price<0 then raise exception 'Each PO line needs a positive quantity and non-negative unit price'; end if;
  select * into v_stock from public.stock_items where id=(v_line->>'stock_item_id')::uuid and factory_id=p_factory_id and active; if not found then raise exception 'Every PO item must be an active stock item in the selected factory'; end if;
  if p_material_request_id is not null and v_request.stock_item_id is not null and v_request.stock_item_id<>v_stock.id then raise exception 'PO item does not match the approved material request'; end if;
  v_total:=v_total+(v_qty*v_price);
 end loop;
 perform pg_advisory_xact_lock(hashtext(p_factory_id::text||'-PO-'||v_year::text));
 select count(*)+1 into v_count from public.purchase_orders where factory_id=p_factory_id and po_number like 'PO-'||(select code from public.factories where id=p_factory_id)||'-'||v_year||'-%';
 v_po_number:='PO-'||(select code from public.factories where id=p_factory_id)||'-'||v_year||'-'||lpad(v_count::text,5,'0');
 insert into public.purchase_orders(factory_id,material_request_id,vendor_id,po_number,amount_pkr,status,created_by,expected_date,notes) values(p_factory_id,p_material_request_id,p_vendor_id,v_po_number,v_total,'Draft',v_uid,p_expected_date,nullif(trim(coalesce(p_notes,'')),'')) returning id into v_po_id;
 for v_line in select value from jsonb_array_elements(p_lines) loop
  v_qty:=(v_line->>'quantity')::numeric; v_price:=(v_line->>'unit_price_pkr')::numeric;
  select * into v_stock from public.stock_items where id=(v_line->>'stock_item_id')::uuid and factory_id=p_factory_id;
  insert into public.purchase_order_lines(purchase_order_id,factory_id,stock_item_id,description,quantity,unit_price_pkr) values(v_po_id,p_factory_id,v_stock.id,coalesce(nullif(trim(v_line->>'description'),''),v_stock.name),v_qty,v_price);
 end loop;
 if p_material_request_id is not null then update public.material_requests set status='Ordered' where id=p_material_request_id; end if;
 insert into public.audit_logs(factory_id,actor_id,action,entity_type,entity_id,details) values(p_factory_id,v_uid,'PURCHASE_ORDER_CREATED','purchase_order',v_po_id,jsonb_build_object('po_number',v_po_number,'vendor_id',p_vendor_id,'amount_pkr',v_total,'line_count',jsonb_array_length(p_lines)));
 return v_po_id;
end;$function$;
revoke all on function public.create_purchase_order(uuid,uuid,uuid,date,text,jsonb) from public,anon;
grant execute on function public.create_purchase_order(uuid,uuid,uuid,date,text,jsonb) to authenticated;

create or replace function public.approve_purchase_order(p_purchase_order_id uuid,p_approve boolean,p_note text default null)
returns void language plpgsql security definer set search_path=''
as $function$
declare v_po public.purchase_orders; v_uid uuid;
begin
 v_uid:=(select auth.uid()); if v_uid is null then raise exception 'Authentication required'; end if;
 select * into v_po from public.purchase_orders where id=p_purchase_order_id for update; if not found then raise exception 'Purchase order not found'; end if;
 if not private.has_factory_access(v_po.factory_id) or not private.has_permission(v_po.factory_id,'purchases','approve') or not private.module_is_enabled('purchases') then raise exception 'Purchase order approval permission required'; end if;
 if v_po.status<>'Draft' then raise exception 'Only draft purchase orders can be approved or rejected'; end if;
 update public.purchase_orders set status=case when p_approve then 'Approved' else 'Rejected' end,approved_by=case when p_approve then v_uid else null end,approved_at=case when p_approve then now() else null end where id=p_purchase_order_id;
 insert into public.audit_logs(factory_id,actor_id,action,entity_type,entity_id,details) values(v_po.factory_id,v_uid,case when p_approve then 'PURCHASE_ORDER_APPROVED' else 'PURCHASE_ORDER_REJECTED' end,'purchase_order',p_purchase_order_id,jsonb_build_object('note',p_note));
end;$function$;
revoke all on function public.approve_purchase_order(uuid,boolean,text) from public,anon;
grant execute on function public.approve_purchase_order(uuid,boolean,text) to authenticated;

create or replace function public.receive_purchase_order(p_purchase_order_id uuid,p_notes text,p_lines jsonb)
returns uuid language plpgsql security definer set search_path=''
as $function$
declare v_uid uuid; v_po public.purchase_orders; v_grn_id uuid; v_grn_number text; v_line jsonb; v_po_line public.purchase_order_lines; v_stock public.stock_items; v_qty numeric; v_count integer; v_all_received boolean; v_any_received boolean;
begin
 v_uid:=(select auth.uid()); if v_uid is null then raise exception 'Authentication required'; end if;
 select * into v_po from public.purchase_orders where id=p_purchase_order_id for update; if not found then raise exception 'Purchase order not found'; end if;
 if not private.has_factory_access(v_po.factory_id) or not private.has_permission(v_po.factory_id,'store','create') or not private.module_is_enabled('store') or not private.module_is_enabled('purchases') then raise exception 'Goods receipt permission required'; end if;
 if v_po.status not in ('Approved','Partially Received') then raise exception 'Only approved purchase orders can be received'; end if;
 if jsonb_typeof(p_lines)<>'array' or jsonb_array_length(p_lines)<1 then raise exception 'Add at least one receipt line'; end if;
 perform pg_advisory_xact_lock(hashtext(v_po.factory_id::text||'-GRN-'||extract(year from now())::int::text));
 select count(*)+1 into v_count from public.goods_receipts where factory_id=v_po.factory_id and grn_number like 'GRN-'||(select code from public.factories where id=v_po.factory_id)||'-'||extract(year from now())::int||'-%';
 v_grn_number:='GRN-'||(select code from public.factories where id=v_po.factory_id)||'-'||extract(year from now())::int||'-'||lpad(v_count::text,5,'0');
 insert into public.goods_receipts(factory_id,purchase_order_id,grn_number,received_by,notes) values(v_po.factory_id,v_po.id,v_grn_number,v_uid,nullif(trim(coalesce(p_notes,'')),'')) returning id into v_grn_id;
 for v_line in select value from jsonb_array_elements(p_lines) loop
  v_qty:=nullif(v_line->>'quantity','')::numeric; if v_qty is null or v_qty<=0 then raise exception 'Receipt quantities must be positive'; end if;
  select * into v_po_line from public.purchase_order_lines where id=(v_line->>'purchase_order_line_id')::uuid and purchase_order_id=v_po.id and factory_id=v_po.factory_id for update; if not found then raise exception 'Receipt line does not belong to this purchase order'; end if;
  if v_po_line.received_quantity+v_qty>v_po_line.quantity then raise exception 'Receipt exceeds the outstanding PO quantity for %',v_po_line.description; end if;
  select * into v_stock from public.stock_items where id=v_po_line.stock_item_id and factory_id=v_po.factory_id for update;
  update public.stock_items set quantity=quantity+v_qty,unit_cost_pkr=v_po_line.unit_price_pkr where id=v_stock.id;
  update public.purchase_order_lines set received_quantity=received_quantity+v_qty where id=v_po_line.id;
  insert into public.goods_receipt_lines(goods_receipt_id,factory_id,purchase_order_line_id,stock_item_id,quantity,unit_cost_pkr) values(v_grn_id,v_po.factory_id,v_po_line.id,v_stock.id,v_qty,v_po_line.unit_price_pkr);
  insert into public.stock_ledger(factory_id,stock_item_id,transaction_type,quantity_delta,unit_cost_pkr,reference,actor_id) values(v_po.factory_id,v_stock.id,'RECEIPT',v_qty,v_po_line.unit_price_pkr,v_grn_number,v_uid);
 end loop;
 select bool_and(received_quantity>=quantity),bool_or(received_quantity>0) into v_all_received,v_any_received from public.purchase_order_lines where purchase_order_id=v_po.id;
 update public.purchase_orders set status=case when v_all_received then 'Received' when v_any_received then 'Partially Received' else status end where id=v_po.id;
 insert into public.audit_logs(factory_id,actor_id,action,entity_type,entity_id,details) values(v_po.factory_id,v_uid,'GOODS_RECEIPT_POSTED','goods_receipt',v_grn_id,jsonb_build_object('grn_number',v_grn_number,'purchase_order_id',v_po.id,'line_count',jsonb_array_length(p_lines)));
 return v_grn_id;
end;$function$;
revoke all on function public.receive_purchase_order(uuid,text,jsonb) from public,anon;
grant execute on function public.receive_purchase_order(uuid,text,jsonb) to authenticated;

create or replace function public.post_stock_transaction(p_stock_item_id uuid,p_transaction_type text,p_quantity numeric,p_work_order_id uuid default null,p_reference text default null)
returns public.stock_ledger language plpgsql security definer set search_path=''
as $function$
declare item public.stock_items; delta numeric; result public.stock_ledger; v_department uuid; v_status text; v_requires_permit boolean; v_issued numeric;
begin
 if (select auth.uid()) is null then raise exception 'Authentication required'; end if;
 if p_quantity is null or p_quantity<=0 then raise exception 'Quantity must be positive'; end if;
 if p_transaction_type not in ('RECEIPT','RETURN','ISSUE') then raise exception 'Invalid transaction type'; end if;
 select * into item from public.stock_items where id=p_stock_item_id for update; if not found then raise exception 'Stock item not found'; end if;
 if not private.has_permission(item.factory_id,'store','create') or not private.module_is_enabled('store') then raise exception 'Not authorized to post stock transactions'; end if;
 delta:=case p_transaction_type when 'RECEIPT' then p_quantity when 'RETURN' then p_quantity when 'ISSUE' then -p_quantity end;
 if p_transaction_type in ('ISSUE','RETURN') and p_work_order_id is null then raise exception 'Work order required for issue or return'; end if;
 if p_work_order_id is not null then
  select department_id,status,requires_safety_permit into v_department,v_status,v_requires_permit from public.work_orders where id=p_work_order_id and factory_id=item.factory_id for update;
  if not found then raise exception 'Work order not found in this factory'; end if;
  if not private.has_department_access(item.factory_id,v_department) then raise exception 'Not authorized for this work order department'; end if;
  if p_transaction_type='ISSUE' and v_status not in ('Approved','Assigned','In progress','Reopened','Awaiting material','Rejected for further work') then raise exception 'Work order is not eligible for material issue'; end if;
  if p_transaction_type='ISSUE' and v_requires_permit and (not exists(select 1 from public.safety_permits s where s.work_order_id=p_work_order_id) or exists(select 1 from public.safety_permits s where s.work_order_id=p_work_order_id and not s.cleared)) then raise exception 'Cannot issue materials: required safety permits are not all cleared'; end if;
  if p_transaction_type='RETURN' then
   select coalesce(sum(case when transaction_type='ISSUE' then -quantity_delta when transaction_type='RETURN' then -quantity_delta else 0 end),0) into v_issued from public.stock_ledger where work_order_id=p_work_order_id and stock_item_id=p_stock_item_id;
   if p_quantity>v_issued then raise exception 'Return quantity exceeds unreturned issued quantity'; end if;
  end if;
 end if;
 if item.quantity+delta<0 then raise exception 'Insufficient stock'; end if;
 update public.stock_items set quantity=quantity+delta where id=item.id;
 insert into public.stock_ledger(factory_id,stock_item_id,work_order_id,transaction_type,quantity_delta,unit_cost_pkr,reference,actor_id) values(item.factory_id,item.id,p_work_order_id,p_transaction_type,delta,item.unit_cost_pkr,p_reference,(select auth.uid())) returning * into result;
 insert into public.audit_logs(factory_id,actor_id,action,entity_type,entity_id,details) values(item.factory_id,(select auth.uid()),case when p_transaction_type='RETURN' then 'WORK_ORDER_MATERIAL_RETURNED' when p_transaction_type='ISSUE' then 'WORK_ORDER_MATERIAL_ISSUED' else 'STOCK_TRANSACTION_POSTED' end,case when p_work_order_id is null then 'stock_item' else 'work_order' end,coalesce(p_work_order_id,p_stock_item_id),jsonb_build_object('stock_item_id',p_stock_item_id,'quantity',p_quantity,'transaction_type',p_transaction_type,'reference',p_reference));
 return result;
end;$function$;
revoke all on function public.post_stock_transaction(uuid,text,numeric,uuid,text) from public,anon;
grant execute on function public.post_stock_transaction(uuid,text,numeric,uuid,text) to authenticated;
