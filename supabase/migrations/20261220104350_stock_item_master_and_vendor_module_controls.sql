create or replace function public.create_stock_item(
 p_factory_id uuid,p_item_code text,p_name text,p_category text,p_uom text,
 p_initial_quantity numeric,p_minimum_level numeric,p_reorder_level numeric,p_unit_cost_pkr numeric
) returns uuid language plpgsql security definer set search_path=''
as $function$
declare v_uid uuid; v_item_id uuid;
begin
 v_uid:=(select auth.uid()); if v_uid is null then raise exception 'Authentication required'; end if;
 if not private.has_factory_access(p_factory_id) or not private.has_permission(p_factory_id,'store','create') or not private.module_is_enabled('store') then raise exception 'Stock item creation is not permitted for this factory'; end if;
 if nullif(trim(p_item_code),'') is null or nullif(trim(p_name),'') is null or nullif(trim(p_uom),'') is null then raise exception 'Item code, name and unit are required'; end if;
 if coalesce(p_initial_quantity,0)<0 or coalesce(p_minimum_level,0)<0 or coalesce(p_reorder_level,0)<0 or coalesce(p_unit_cost_pkr,0)<0 then raise exception 'Stock quantities and costs cannot be negative'; end if;
 insert into public.stock_items(factory_id,item_code,name,category,uom,quantity,minimum_level,reorder_level,unit_cost_pkr,active)
 values(p_factory_id,trim(p_item_code),trim(p_name),nullif(trim(coalesce(p_category,'')),''),trim(p_uom),coalesce(p_initial_quantity,0),coalesce(p_minimum_level,0),coalesce(p_reorder_level,0),coalesce(p_unit_cost_pkr,0),true)
 returning id into v_item_id;
 if coalesce(p_initial_quantity,0)>0 then
  insert into public.stock_ledger(factory_id,stock_item_id,transaction_type,quantity_delta,unit_cost_pkr,reference,actor_id)
  values(p_factory_id,v_item_id,'RECEIPT',p_initial_quantity,p_unit_cost_pkr,'Opening balance',v_uid);
 end if;
 insert into public.audit_logs(factory_id,actor_id,action,entity_type,entity_id,details)
 values(p_factory_id,v_uid,'STOCK_ITEM_CREATED','stock_item',v_item_id,jsonb_build_object('item_code',p_item_code,'name',p_name,'initial_quantity',p_initial_quantity));
 return v_item_id;
end;$function$;
revoke all on function public.create_stock_item(uuid,text,text,text,text,numeric,numeric,numeric,numeric) from public,anon;
grant execute on function public.create_stock_item(uuid,text,text,text,text,numeric,numeric,numeric,numeric) to authenticated;

create or replace function public.update_stock_item_master(
 p_stock_item_id uuid,p_item_code text,p_name text,p_category text,p_uom text,
 p_minimum_level numeric,p_reorder_level numeric,p_unit_cost_pkr numeric
) returns void language plpgsql security definer set search_path=''
as $function$
declare v_uid uuid; v_factory uuid;
begin
 v_uid:=(select auth.uid()); if v_uid is null then raise exception 'Authentication required'; end if;
 select factory_id into v_factory from public.stock_items where id=p_stock_item_id for update;
 if v_factory is null then raise exception 'Stock item not found'; end if;
 if not private.has_factory_access(v_factory) or not private.has_permission(v_factory,'store','edit') or not private.module_is_enabled('store') then raise exception 'Stock item edit permission required'; end if;
 if nullif(trim(p_item_code),'') is null or nullif(trim(p_name),'') is null or nullif(trim(p_uom),'') is null then raise exception 'Item code, name and unit are required'; end if;
 if coalesce(p_minimum_level,0)<0 or coalesce(p_reorder_level,0)<0 or coalesce(p_unit_cost_pkr,0)<0 then raise exception 'Minimum, reorder and cost values cannot be negative'; end if;
 update public.stock_items set item_code=trim(p_item_code),name=trim(p_name),category=nullif(trim(coalesce(p_category,'')),''),uom=trim(p_uom),
 minimum_level=coalesce(p_minimum_level,0),reorder_level=coalesce(p_reorder_level,0),unit_cost_pkr=coalesce(p_unit_cost_pkr,0)
 where id=p_stock_item_id;
 insert into public.audit_logs(factory_id,actor_id,action,entity_type,entity_id,details)
 values(v_factory,v_uid,'STOCK_ITEM_MASTER_UPDATED','stock_item',p_stock_item_id,jsonb_build_object('item_code',p_item_code,'name',p_name));
end;$function$;
revoke all on function public.update_stock_item_master(uuid,text,text,text,text,numeric,numeric,numeric) from public,anon;
grant execute on function public.update_stock_item_master(uuid,text,text,text,text,numeric,numeric,numeric) to authenticated;

drop policy if exists "vendors read authenticated" on public.vendors;
create policy "vendors read authenticated" on public.vendors for select to authenticated
using(private.has_permission(null::uuid,'vendors','view') and private.module_is_enabled('vendors'));
drop policy if exists "vendors purchasing manage" on public.vendors;
create policy "vendors create by permission" on public.vendors for insert to authenticated
with check(private.has_permission(null::uuid,'vendors','create') and private.module_is_enabled('vendors'));
create policy "vendors edit by permission" on public.vendors for update to authenticated
using(private.has_permission(null::uuid,'vendors','edit') and private.module_is_enabled('vendors'))
with check(private.has_permission(null::uuid,'vendors','edit') and private.module_is_enabled('vendors'));
create policy "vendors delete by permission" on public.vendors for delete to authenticated
using(private.has_permission(null::uuid,'vendors','delete') and private.module_is_enabled('vendors'));
