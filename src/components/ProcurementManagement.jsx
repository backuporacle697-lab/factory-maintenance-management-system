import React, { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/supabase";

const money = (v) => Number(v || 0).toLocaleString("en-PK", { style: "currency", currency: "PKR", maximumFractionDigits: 2 });
const input = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm";

export default function ProcurementManagement({ role, factoryScope = "ALL", page = "materials" }) {
  const [factories,setFactories]=useState([]),[factoryId,setFactoryId]=useState(factoryScope==="ALL"?"":factoryScope);
  const [items,setItems]=useState([]),[vendors,setVendors]=useState([]),[requests,setRequests]=useState([]),[orders,setOrders]=useState([]),[lines,setLines]=useState([]),[receipts,setReceipts]=useState([]);
  const [perms,setPerms]=useState({}),[loading,setLoading]=useState(true),[saving,setSaving]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
  const [requestForm,setRequestForm]=useState({stock_item_id:"",item_name:"",specifications:"",quantity:"1",estimated_cost_pkr:"0",uom:"Nos",work_order_id:""});
  const [poForm,setPoForm]=useState({vendor_id:"",material_request_id:"",expected_date:"",notes:""});
  const [poLines,setPoLines]=useState([{stock_item_id:"",description:"",quantity:"1",unit_price_pkr:"0"}]);
  const [selectedPO,setSelectedPO]=useState(""),[received,setReceived]=useState({}),[grnNote,setGrnNote]=useState("");
  const [stockForm,setStockForm]=useState({item_code:"",name:"",category:"",uom:"Nos",initial_quantity:"0",minimum_level:"0",reorder_level:"0",unit_cost_pkr:"0"});
  const [editingStockId,setEditingStockId]=useState("");
  const [vendorForm,setVendorForm]=useState({name:"",country:"",contact_name:"",email:"",phone:""});
  const [editingVendorId,setEditingVendorId]=useState("");

  const check = useCallback(async (mod,action) => {
    if(role==="Super Admin") return true;
    const {data,error:e}=await supabase.from("role_permissions").select("allowed").eq("role",role).eq("module_key",mod).eq("action_key",action).eq("allowed",true).limit(1);
    if(e) throw e; return Boolean(data && data.length);
  },[role]);

  const load = useCallback(async () => {
    setLoading(true);setError("");
    try {
      const {data:fs,error:fe}=await supabase.from("factories").select("id,code,name").eq("active",true).order("name");
      if(fe) throw fe;
      const visible=(fs||[]).filter(f=>factoryScope==="ALL"||f.id===factoryScope);setFactories(visible);
      const fid=factoryId&&visible.some(f=>f.id===factoryId)?factoryId:(visible[0]?.id||"");
      if(fid!==factoryId) setFactoryId(fid);
      const checks=await Promise.all([check("materials","view"),check("materials","create"),check("materials","approve"),check("purchases","view"),check("purchases","create"),check("purchases","approve"),check("store","view"),check("store","create"),check("store","edit"),check("vendors","view"),check("vendors","create"),check("vendors","edit")]);
      const p={mv:checks[0],mc:checks[1],ma:checks[2],pv:checks[3],pc:checks[4],pa:checks[5],sv:checks[6],rc:checks[7],se:checks[8],vv:checks[9],vc:checks[10],ve:checks[11]};setPerms(p);
      const jobs=[];
      if(p.mv) jobs.push(supabase.from("material_requests").select("*").order("created_at",{ascending:false}).limit(500).then(r=>({k:"r",...r})));
      if(p.pv) jobs.push(supabase.from("purchase_orders").select("*").order("created_at",{ascending:false}).limit(500).then(r=>({k:"p",...r})));
      if(p.sv){jobs.push(supabase.from("stock_items").select("id,factory_id,item_code,name,uom,quantity,unit_cost_pkr,active").eq("active",true).order("name").limit(1000).then(r=>({k:"i",...r})));jobs.push(supabase.from("goods_receipts").select("*").order("received_at",{ascending:false}).limit(500).then(r=>({k:"g",...r})));}
      if(p.vv) jobs.push(supabase.from("vendors").select("id,name,country,active").order("name").then(r=>({k:"v",...r})));
      const results=await Promise.all(jobs);const failed=results.find(r=>r.error);if(failed) throw failed.error;
      const map=Object.fromEntries(results.map(r=>[r.k,r.data||[]]));
      setRequests(map.r||[]);setOrders(map.p||[]);setItems(map.i||[]);setReceipts(map.g||[]);setVendors(map.v||[]);
      if(p.pv){const {data:ls,error:le}=await supabase.from("purchase_order_lines").select("*").order("created_at");if(le) throw le;setLines(ls||[]);}else setLines([]);
    } catch(e){setError(e.message||"Unable to load procurement records.");}
    finally{setLoading(false);}
  },[factoryScope,factoryId,check]);

  useEffect(()=>{load();},[load]);
  const factoryItems=useMemo(()=>items.filter(i=>i.factory_id===factoryId),[items,factoryId]);
  const factoryRequests=useMemo(()=>requests.filter(r=>r.factory_id===factoryId),[requests,factoryId]);
  const factoryOrders=useMemo(()=>orders.filter(o=>o.factory_id===factoryId),[orders,factoryId]);
  const activePO=factoryOrders.find(o=>o.id===selectedPO);
  const activeLines=lines.filter(l=>l.purchase_order_id===selectedPO);
  const tab=page==="materials"?"requests":page==="purchases"?"orders":page==="vendors"?"vendors":"receipts";

  const submitRequest=async e=>{e.preventDefault();setSaving(true);setError("");setNotice("");const item=factoryItems.find(i=>i.id===requestForm.stock_item_id);
    const {error:e1}=await supabase.rpc("submit_material_request",{p_factory_id:factoryId,p_work_order_id:requestForm.work_order_id||null,p_stock_item_id:requestForm.stock_item_id||null,p_item_name:requestForm.item_name||item?.name||"",p_specifications:requestForm.specifications,p_quantity:Number(requestForm.quantity),p_estimated_cost_pkr:Number(requestForm.estimated_cost_pkr),p_uom:item?.uom||requestForm.uom});
    if(e1)setError(e1.message);else{setNotice("Material request submitted.");setRequestForm({stock_item_id:"",item_name:"",specifications:"",quantity:"1",estimated_cost_pkr:"0",uom:"Nos",work_order_id:""});await load();}setSaving(false);};

  const approveRequest=async(id,approve)=>{setSaving(true);setError("");const {error:e}=await supabase.rpc("approve_material_request",{p_request_id:id,p_approve:approve,p_note:null});if(e)setError(e.message);else{setNotice(approve?"Request approved.":"Request rejected.");await load();}setSaving(false);};

  const createPO=async e=>{e.preventDefault();setSaving(true);setError("");const clean=poLines.map(l=>({...l,quantity:Number(l.quantity),unit_price_pkr:Number(l.unit_price_pkr)}));
    const {error:e1}=await supabase.rpc("create_purchase_order",{p_factory_id:factoryId,p_vendor_id:poForm.vendor_id,p_material_request_id:poForm.material_request_id||null,p_expected_date:poForm.expected_date||null,p_notes:poForm.notes,p_lines:clean});
    if(e1)setError(e1.message);else{setNotice("Draft purchase order created. Approval is required before receiving.");setPoForm({vendor_id:"",material_request_id:"",expected_date:"",notes:""});setPoLines([{stock_item_id:"",description:"",quantity:"1",unit_price_pkr:"0"}]);await load();}setSaving(false);};

  const approvePO=async(id,approve)=>{setSaving(true);setError("");const {error:e}=await supabase.rpc("approve_purchase_order",{p_purchase_order_id:id,p_approve:approve,p_note:null});if(e)setError(e.message);else{setNotice(approve?"Purchase order approved.":"Purchase order rejected.");await load();}setSaving(false);};

  const saveStockItem=async e=>{e.preventDefault();setSaving(true);setError("");setNotice("");
    const args={p_factory_id:factoryId,p_item_code:stockForm.item_code,p_name:stockForm.name,p_category:stockForm.category,p_uom:stockForm.uom,p_initial_quantity:Number(stockForm.initial_quantity),p_minimum_level:Number(stockForm.minimum_level),p_reorder_level:Number(stockForm.reorder_level),p_unit_cost_pkr:Number(stockForm.unit_cost_pkr)};
    const {error:e1}=await supabase.rpc("create_stock_item",args);
    if(e1)setError(e1.message);else{setNotice("Stock item created. Opening quantity was posted to the stock ledger.");setStockForm({item_code:"",name:"",category:"",uom:"Nos",initial_quantity:"0",minimum_level:"0",reorder_level:"0",unit_cost_pkr:"0"});await load();}setSaving(false);};

  const updateStockItem=async e=>{e.preventDefault();setSaving(true);setError("");setNotice("");
    const {error:e1}=await supabase.rpc("update_stock_item_master",{p_stock_item_id:editingStockId,p_item_code:stockForm.item_code,p_name:stockForm.name,p_category:stockForm.category,p_uom:stockForm.uom,p_minimum_level:Number(stockForm.minimum_level),p_reorder_level:Number(stockForm.reorder_level),p_unit_cost_pkr:Number(stockForm.unit_cost_pkr)});
    if(e1)setError(e1.message);else{setNotice("Stock item master updated. Quantity remains controlled by stock transactions.");setEditingStockId("");setStockForm({item_code:"",name:"",category:"",uom:"Nos",initial_quantity:"0",minimum_level:"0",reorder_level:"0",unit_cost_pkr:"0"});await load();}setSaving(false);};

  const saveVendor=async e=>{e.preventDefault();setSaving(true);setError("");setNotice("");
    if(editingVendorId&&!perms.ve){setError("Vendor edit permission is required.");setSaving(false);return;}
    if(!editingVendorId&&!perms.vc){setError("Vendor create permission is required.");setSaving(false);return;}
    const result=editingVendorId
      ? await supabase.from("vendors").update(vendorForm).eq("id",editingVendorId).select("id").maybeSingle()
      : await supabase.from("vendors").insert({...vendorForm,active:true}).select("id").single();
    if(result.error)setError(result.error.message);else if(!result.data)setError("No vendor record was changed. Check your permission.");else{setNotice(editingVendorId?"Vendor details updated.":"Vendor created.");setEditingVendorId("");setVendorForm({name:"",country:"",contact_name:"",email:"",phone:""});await load();}setSaving(false);};

  const setVendorActive=async vendor=>{setSaving(true);setError("");setNotice("");const nextActive=!vendor.active;const {data,error:e}=await supabase.from("vendors").update({active:nextActive}).eq("id",vendor.id).select("id").maybeSingle();if(e)setError(e.message);else if(!data)setError("Vendor status was not changed. Check your edit permission.");else{setNotice(nextActive?"Vendor reactivated.":"Vendor deactivated; purchase history is retained.");await load();}setSaving(false);};

  const postGRN=async e=>{e.preventDefault();const receiptLines=activeLines.filter(l=>Number(received[l.id]||0)>0).map(l=>({purchase_order_line_id:l.id,quantity:Number(received[l.id])}));if(!receiptLines.length){setError("Enter a received quantity.");return;}setSaving(true);setError("");
    const {error:e1}=await supabase.rpc("receive_purchase_order",{p_purchase_order_id:selectedPO,p_notes:grnNote,p_lines:receiptLines});
    if(e1)setError(e1.message);else{setNotice("GRN posted. Factory stock and stock ledger updated.");setReceived({});setGrnNote("");await load();}setSaving(false);};

  return <div className="space-y-5">
    <div className="flex flex-wrap items-end justify-between gap-3"><div><h2 className="text-xl font-bold">Procurement & Materials</h2><p className="text-sm text-slate-500">Material requests → purchase orders → goods receipts · PKR</p></div>
      <select className={input+" max-w-xs"} value={factoryId} onChange={e=>setFactoryId(e.target.value)}><option value="">Select factory</option>{factories.map(f=><option key={f.id} value={f.id}>{f.code} — {f.name}</option>)}</select>
    </div>
    {error&&<div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{error}</div>}
    {notice&&<div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</div>}
    {!factoryId&&<div className="rounded-xl border bg-white p-6 text-sm text-slate-500">No active factory is available in your assigned scope.</div>}

    {factoryId&&tab==="requests"&&<div className="space-y-4">
      {perms.mc&&<form onSubmit={submitRequest} className="space-y-3 rounded-xl border bg-white p-4 shadow-sm"><h3 className="font-semibold">Submit material requirement</h3><div className="grid gap-3 md:grid-cols-2">
        <select className={input} value={requestForm.stock_item_id} onChange={e=>{const it=factoryItems.find(i=>i.id===e.target.value);setRequestForm({...requestForm,stock_item_id:e.target.value,item_name:it?.name||requestForm.item_name,uom:it?.uom||requestForm.uom});}}><option value="">New item / China list item</option>{factoryItems.map(i=><option key={i.id} value={i.id}>{i.item_code} — {i.name}</option>)}</select>
        <input className={input} placeholder="Item name" value={requestForm.item_name} onChange={e=>setRequestForm({...requestForm,item_name:e.target.value})}/>
        <input required className={input} type="number" min="0.001" step="0.001" placeholder="Quantity" value={requestForm.quantity} onChange={e=>setRequestForm({...requestForm,quantity:e.target.value})}/>
        <input className={input} placeholder="Unit (Nos, kg, litre)" value={requestForm.uom} onChange={e=>setRequestForm({...requestForm,uom:e.target.value})}/>
        <input className={input} type="number" min="0" step="0.01" placeholder="Estimated total PKR" value={requestForm.estimated_cost_pkr} onChange={e=>setRequestForm({...requestForm,estimated_cost_pkr:e.target.value})}/>
        <input className={input} placeholder="Work order UUID (optional)" value={requestForm.work_order_id} onChange={e=>setRequestForm({...requestForm,work_order_id:e.target.value})}/>
        <textarea className={input+" md:col-span-2"} rows="2" placeholder="Specifications / China list details" value={requestForm.specifications} onChange={e=>setRequestForm({...requestForm,specifications:e.target.value})}/>
      </div><button disabled={saving} className="rounded-lg bg-slate-900 px-4 py-2 text-sm text-white">Submit request</button></form>}
      <section className="overflow-x-auto rounded-xl border bg-white shadow-sm"><h3 className="border-b p-4 font-semibold">Material request register</h3><table className="w-full text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="p-3">Item</th><th className="p-3">Qty</th><th className="p-3">Estimated PKR</th><th className="p-3">Status</th><th className="p-3">Action</th></tr></thead><tbody className="divide-y">
      {factoryRequests.map(r=><tr key={r.id}><td className="p-3"><b>{r.item_name}</b><div className="text-xs text-slate-500">{r.specifications||"—"}</div></td><td className="p-3">{r.quantity} {r.uom||""}</td><td className="p-3">{money(r.estimated_cost_pkr)}</td><td className="p-3">{r.status}</td><td className="p-3">{perms.ma&&["Submitted","Pending approval"].includes(r.status)?<div className="flex gap-2"><button disabled={saving} onClick={()=>approveRequest(r.id,true)} className="rounded bg-emerald-700 px-2 py-1 text-xs text-white">Approve</button><button disabled={saving} onClick={()=>approveRequest(r.id,false)} className="rounded border px-2 py-1 text-xs">Reject</button></div>:"—"}</td></tr>)}
      {!factoryRequests.length&&<tr><td colSpan="5" className="p-6 text-center text-slate-500">No material requests.</td></tr>}</tbody></table></section>
    </div>}

    {factoryId&&tab==="orders"&&<div className="space-y-4">
      {perms.pc&&<form onSubmit={createPO} className="space-y-3 rounded-xl border bg-white p-4 shadow-sm"><h3 className="font-semibold">Create purchase order</h3><div className="grid gap-3 md:grid-cols-2">
        <select required className={input} value={poForm.vendor_id} onChange={e=>setPoForm({...poForm,vendor_id:e.target.value})}><option value="">Select vendor</option>{vendors.filter(v=>v.active).map(v=><option key={v.id} value={v.id}>{v.name}{v.country?" ("+v.country+")":""}</option>)}</select>
        <select className={input} value={poForm.material_request_id} onChange={e=>{const r=factoryRequests.find(x=>x.id===e.target.value);setPoForm({...poForm,material_request_id:e.target.value});if(r?.stock_item_id)setPoLines([{stock_item_id:r.stock_item_id,description:r.item_name,quantity:String(r.quantity),unit_price_pkr:"0"}]);}}><option value="">Direct PO (no request)</option>{factoryRequests.filter(r=>r.status==="Approved").map(r=><option key={r.id} value={r.id}>{r.item_name} — {r.quantity} {r.uom||""}</option>)}</select>
        <input className={input} type="date" value={poForm.expected_date} onChange={e=>setPoForm({...poForm,expected_date:e.target.value})}/>
        <input className={input} placeholder="Delivery terms / notes" value={poForm.notes} onChange={e=>setPoForm({...poForm,notes:e.target.value})}/>
      </div><div className="flex items-center justify-between"><b className="text-sm">Order lines</b><button type="button" onClick={()=>setPoLines([...poLines,{stock_item_id:"",description:"",quantity:"1",unit_price_pkr:"0"}])} className="rounded border px-3 py-1.5 text-xs">Add item</button></div>
      {poLines.map((l,i)=><div key={i} className="grid gap-2 rounded-lg bg-slate-50 p-2 md:grid-cols-4"><select required className={input} value={l.stock_item_id} onChange={e=>{const it=factoryItems.find(x=>x.id===e.target.value);setPoLines(poLines.map((x,j)=>j===i?{...x,stock_item_id:e.target.value,description:it?.name||x.description}:x));}}><option value="">Stock item</option>{factoryItems.map(it=><option key={it.id} value={it.id}>{it.item_code} — {it.name}</option>)}</select><input className={input} placeholder="Description" value={l.description} onChange={e=>setPoLines(poLines.map((x,j)=>j===i?{...x,description:e.target.value}:x))}/><input required className={input} type="number" min="0.001" step="0.001" placeholder="Qty" value={l.quantity} onChange={e=>setPoLines(poLines.map((x,j)=>j===i?{...x,quantity:e.target.value}:x))}/><div className="flex gap-2"><input required className={input} type="number" min="0" step="0.01" placeholder="Unit PKR" value={l.unit_price_pkr} onChange={e=>setPoLines(poLines.map((x,j)=>j===i?{...x,unit_price_pkr:e.target.value}:x))}/><button type="button" disabled={poLines.length===1} onClick={()=>setPoLines(poLines.filter((_,j)=>j!==i))} className="rounded border px-2 text-xs">×</button></div></div>)}
      <div className="text-right text-sm font-semibold">Total: {money(poLines.reduce((s,l)=>s+(Number(l.quantity)||0)*(Number(l.unit_price_pkr)||0),0))}</div><button disabled={saving||!vendors.length||!factoryItems.length} className="rounded-lg bg-slate-900 px-4 py-2 text-sm text-white">Create draft PO</button></form>}
      <section className="overflow-x-auto rounded-xl border bg-white shadow-sm"><h3 className="border-b p-4 font-semibold">Purchase orders</h3><table className="w-full text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="p-3">PO #</th><th className="p-3">Vendor</th><th className="p-3">Amount</th><th className="p-3">Status</th><th className="p-3">Action</th></tr></thead><tbody className="divide-y">
      {factoryOrders.map(po=><tr key={po.id}><td className="p-3 font-mono">{po.po_number}</td><td className="p-3">{vendors.find(v=>v.id===po.vendor_id)?.name||"Vendor"}</td><td className="p-3">{money(po.amount_pkr)}</td><td className="p-3">{po.status}</td><td className="p-3">{perms.pa&&po.status==="Draft"?<div className="flex gap-2"><button disabled={saving} onClick={()=>approvePO(po.id,true)} className="rounded bg-emerald-700 px-2 py-1 text-xs text-white">Approve</button><button disabled={saving} onClick={()=>approvePO(po.id,false)} className="rounded border px-2 py-1 text-xs">Reject</button></div>:<button onClick={()=>{setSelectedPO(po.id);setReceived({});}} className="rounded border px-2 py-1 text-xs">Details / receive</button>}</td></tr>)}
      {!factoryOrders.length&&<tr><td colSpan="5" className="p-6 text-center text-slate-500">No purchase orders.</td></tr>}</tbody></table></section>
    </div>}

    {factoryId&&tab==="receipts"&&<div className="space-y-4">
      {(perms.rc||perms.se)&&<form onSubmit={editingStockId?updateStockItem:saveStockItem} className="rounded-xl border bg-white p-4 shadow-sm space-y-3"><h3 className="font-semibold">{editingStockId?"Edit stock item master":"Add stock item to factory store"}</h3>
        <div className="grid gap-3 md:grid-cols-4"><input required className={input} placeholder="Item code" value={stockForm.item_code} onChange={e=>setStockForm({...stockForm,item_code:e.target.value})}/><input required className={input} placeholder="Item name" value={stockForm.name} onChange={e=>setStockForm({...stockForm,name:e.target.value})}/><input className={input} placeholder="Category" value={stockForm.category} onChange={e=>setStockForm({...stockForm,category:e.target.value})}/><input required className={input} placeholder="Unit" value={stockForm.uom} onChange={e=>setStockForm({...stockForm,uom:e.target.value})}/>
        { !editingStockId&&<input className={input} type="number" min="0" step="0.001" placeholder="Opening quantity" value={stockForm.initial_quantity} onChange={e=>setStockForm({...stockForm,initial_quantity:e.target.value})}/>}
        <input className={input} type="number" min="0" step="0.001" placeholder="Minimum level" value={stockForm.minimum_level} onChange={e=>setStockForm({...stockForm,minimum_level:e.target.value})}/><input className={input} type="number" min="0" step="0.001" placeholder="Reorder level" value={stockForm.reorder_level} onChange={e=>setStockForm({...stockForm,reorder_level:e.target.value})}/><input className={input} type="number" min="0" step="0.01" placeholder="Unit cost PKR" value={stockForm.unit_cost_pkr} onChange={e=>setStockForm({...stockForm,unit_cost_pkr:e.target.value})}/></div>
        <div className="flex gap-2">{!editingStockId&&perms.rc&&<button disabled={saving} className="rounded-lg bg-slate-900 px-4 py-2 text-sm text-white">Create stock item</button>}{editingStockId&&perms.se&&<button disabled={saving} className="rounded-lg bg-slate-900 px-4 py-2 text-sm text-white">Save changes</button>}{editingStockId&&<button type="button" onClick={()=>{setEditingStockId("");setStockForm({item_code:"",name:"",category:"",uom:"Nos",initial_quantity:"0",minimum_level:"0",reorder_level:"0",unit_cost_pkr:"0"});}} className="rounded-lg border px-4 py-2 text-sm">Cancel</button>}</div>
      </form>}
      <section className="overflow-x-auto rounded-xl border bg-white shadow-sm"><h3 className="border-b p-4 font-semibold">Factory stock register</h3><table className="w-full text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="p-3">Code</th><th className="p-3">Item</th><th className="p-3">On hand</th><th className="p-3">Minimum / reorder</th><th className="p-3">Unit cost</th><th className="p-3">Action</th></tr></thead><tbody className="divide-y">{factoryItems.map(it=><tr key={it.id}><td className="p-3 font-mono">{it.item_code}</td><td className="p-3">{it.name}</td><td className="p-3">{it.quantity} {it.uom}</td><td className="p-3">{it.minimum_level} / {it.reorder_level}</td><td className="p-3">{money(it.unit_cost_pkr)}</td><td className="p-3">{perms.se&&<button onClick={()=>{setEditingStockId(it.id);setStockForm({item_code:it.item_code,name:it.name,category:it.category||"",uom:it.uom,initial_quantity:"0",minimum_level:String(it.minimum_level),reorder_level:String(it.reorder_level),unit_cost_pkr:String(it.unit_cost_pkr)});}} className="rounded border px-2 py-1 text-xs">Edit</button>}</td></tr>)}</tbody></table></section><section className="space-y-3 rounded-xl border bg-white p-4 shadow-sm"><h3 className="font-semibold">Goods receipt (GRN)</h3><select className={input} value={selectedPO} onChange={e=>{setSelectedPO(e.target.value);setReceived({});}}><option value="">Select approved purchase order</option>{factoryOrders.filter(o=>["Approved","Partially Received"].includes(o.status)).map(o=><option key={o.id} value={o.id}>{o.po_number} — {o.status}</option>)}</select>
      {activePO&&<form onSubmit={postGRN} className="space-y-3">{activeLines.map(l=><div key={l.id} className="grid items-center gap-2 rounded-lg bg-slate-50 p-3 md:grid-cols-3"><div className="text-sm font-medium">{l.description}<div className="text-xs text-slate-500">Ordered {l.quantity} · Received {l.received_quantity} · Remaining {Number(l.quantity)-Number(l.received_quantity)}</div></div><div className="text-sm">{money(l.unit_price_pkr)} / unit</div><input className={input} type="number" min="0" max={Number(l.quantity)-Number(l.received_quantity)} step="0.001" placeholder="Received quantity" value={received[l.id]||""} onChange={e=>setReceived({...received,[l.id]:e.target.value})}/></div>)}<textarea className={input} rows="2" placeholder="Supplier challan / delivery note" value={grnNote} onChange={e=>setGrnNote(e.target.value)}/><button disabled={saving} className="rounded-lg bg-slate-900 px-4 py-2 text-sm text-white">Post GRN and update stock</button></form>}
    </section><section className="overflow-x-auto rounded-xl border bg-white shadow-sm"><h3 className="border-b p-4 font-semibold">Goods receipt register</h3><table className="w-full text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="p-3">GRN</th><th className="p-3">PO</th><th className="p-3">Received date</th><th className="p-3">Notes</th></tr></thead><tbody className="divide-y">{receipts.filter(r=>r.factory_id===factoryId).map(r=><tr key={r.id}><td className="p-3 font-mono">{r.grn_number}</td><td className="p-3">{factoryOrders.find(o=>o.id===r.purchase_order_id)?.po_number||"—"}</td><td className="p-3">{new Date(r.received_at).toLocaleDateString()}</td><td className="p-3">{r.notes||"—"}</td></tr>)}{!receipts.some(r=>r.factory_id===factoryId)&&<tr><td colSpan="4" className="p-6 text-center text-slate-500">No goods receipts.</td></tr>}</tbody></table></section></div>}

    {factoryId&&tab==="vendors"&&<div className="space-y-4">
      {(perms.vc||(editingVendorId&&perms.ve))&&<form onSubmit={saveVendor} className="rounded-xl border bg-white p-4 shadow-sm space-y-3"><h3 className="font-semibold">{editingVendorId?"Edit vendor":"Add vendor"}</h3>
        <div className="grid gap-3 md:grid-cols-2"><input required className={input} placeholder="Vendor name" value={vendorForm.name} onChange={e=>setVendorForm({...vendorForm,name:e.target.value})}/><input className={input} placeholder="Country" value={vendorForm.country} onChange={e=>setVendorForm({...vendorForm,country:e.target.value})}/><input className={input} placeholder="Contact person" value={vendorForm.contact_name} onChange={e=>setVendorForm({...vendorForm,contact_name:e.target.value})}/><input className={input} type="email" placeholder="Email" value={vendorForm.email} onChange={e=>setVendorForm({...vendorForm,email:e.target.value})}/><input className={input} placeholder="Phone" value={vendorForm.phone} onChange={e=>setVendorForm({...vendorForm,phone:e.target.value})}/></div>
        <div className="flex gap-2"><button disabled={saving} className="rounded-lg bg-slate-900 px-4 py-2 text-sm text-white">{editingVendorId?"Save vendor":"Create vendor"}</button>{editingVendorId&&<button type="button" onClick={()=>{setEditingVendorId("");setVendorForm({name:"",country:"",contact_name:"",email:"",phone:""});}} className="rounded-lg border px-4 py-2 text-sm">Cancel</button>}</div>
      </form>}
      <section className="overflow-x-auto rounded-xl border bg-white shadow-sm"><h3 className="border-b p-4 font-semibold">Vendor directory</h3><table className="w-full text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="p-3">Vendor</th><th className="p-3">Country</th><th className="p-3">Contact</th><th className="p-3">Phone / Email</th><th className="p-3">Status</th><th className="p-3">Action</th></tr></thead><tbody className="divide-y">{vendors.map(v=><tr key={v.id}><td className="p-3">{v.name}</td><td className="p-3">{v.country||"—"}</td><td className="p-3">{v.contact_name||"—"}</td><td className="p-3">{v.phone||v.email||"—"}</td><td className="p-3">{v.active?"Active":"Inactive"}</td><td className="p-3"><div className="flex gap-1">{perms.ve&&<><button onClick={()=>{setEditingVendorId(v.id);setVendorForm({name:v.name||"",country:v.country||"",contact_name:v.contact_name||"",email:v.email||"",phone:v.phone||""});}} className="rounded border px-2 py-1 text-xs">Edit</button><button disabled={saving} onClick={()=>setVendorActive(v)} className="rounded border px-2 py-1 text-xs">{v.active?"Deactivate":"Reactivate"}</button></>}</div></td></tr>)}</tbody></table></section>
    </div>}
    {loading&&<div className="text-xs text-slate-500">Refreshing records…</div>}
  </div>;
}
