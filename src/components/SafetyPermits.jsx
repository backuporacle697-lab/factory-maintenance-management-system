import React,{useCallback,useEffect,useState} from "react";
import {supabase} from "../lib/supabase";
const TYPES=["Electrical permit","Mechanical permit","Hot work","Confined space","Working at height","LOTO","General maintenance"];
export default function SafetyPermits({role,factoryScope="ALL"}){
 const [permits,setPermits]=useState([]),[orders,setOrders]=useState([]),[factories,setFactories]=useState([]),[factory,setFactory]=useState(factoryScope==="ALL"?"":factoryScope),[permissions,setPermissions]=useState({view:false,create:false,approve:false}),[form,setForm]=useState({work_order_id:"",permit_type:TYPES[0],hazards:"",precautions:""}),[loading,setLoading]=useState(true),[saving,setSaving]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const load=useCallback(async()=>{
  setLoading(true);setError("");
  const [p,w,r,f]=await Promise.all([
   supabase.from("safety_permits").select("*").order("created_at",{ascending:false}).limit(1000),
   supabase.from("work_orders").select("id,factory_id,complaint_no,title,status,requires_safety_permit").order("created_at",{ascending:false}).limit(1000),
   supabase.from("role_permissions").select("action_key,allowed").eq("role",role).eq("module_key","safety"),
   supabase.from("factories").select("id,code,name").eq("active",true).order("name")
  ]);
  const bad=[p,w,r,f].find(x=>x.error);if(bad)setError(bad.error.message);
  setPermits(p.data||[]);setOrders(w.data||[]);setFactories(f.data||[]);
  const perms=Object.fromEntries((r.data||[]).map(x=>[x.action_key,x.allowed]));
  setPermissions({view:role==="Super Admin"||!!perms.view,create:role==="Super Admin"||!!perms.create,approve:role==="Super Admin"||!!perms.approve});
  setLoading(false);
 },[role]);
 useEffect(()=>{load();},[load]);
 useEffect(()=>{if(factoryScope!=="ALL")setFactory(factoryScope);},[factoryScope]);
 const scopedOrders=orders.filter(x=>(factoryScope==="ALL"||x.factory_id===factoryScope)&&(!factory||x.factory_id===factory));
 const scopedPermits=permits.filter(p=>{const wo=orders.find(x=>x.id===p.work_order_id);return wo&&(factoryScope==="ALL"||wo.factory_id===factoryScope)&&(!factory||wo.factory_id===factory);});
 const create=async e=>{e.preventDefault();if(saving)return;setSaving(true);setError("");setNotice("");
  const {error:e1}=await supabase.rpc("create_work_order_safety_permit",{p_work_order_id:form.work_order_id,p_permit_type:form.permit_type,p_hazards:form.hazards,p_precautions:form.precautions});
  if(e1)setError(e1.message);else{setNotice("Safety permit created. Work remains blocked until clearance.");setForm({work_order_id:"",permit_type:TYPES[0],hazards:"",precautions:""});await load();}setSaving(false);
 };
 const approve=async id=>{if(saving)return;setSaving(true);setError("");setNotice("");const {error:e1}=await supabase.rpc("approve_work_order_safety_permit",{p_permit_id:id});if(e1)setError(e1.message);else{setNotice("Permit clearance recorded.");await load();}setSaving(false);};
 if(!permissions.view&&!loading)return <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">Safety permit view permission is not enabled for your role.</div>;
 return <div className="space-y-4"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-lg font-bold">Safety & Work Permits</h2><p className="text-xs text-slate-500">Risk controls and permit clearance before maintenance work begins.</p></div><button onClick={load} className="rounded-lg border px-3 py-2 text-sm">Refresh</button></div>
 {error&&<div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{error}</div>}{notice&&<div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</div>}
 <select value={factory} onChange={e=>setFactory(e.target.value)} className="w-full max-w-sm rounded-lg border p-2 text-sm"><option value="">All accessible factories</option>{factories.filter(x=>factoryScope==="ALL"||x.id===factoryScope).map(x=><option key={x.id} value={x.id}>{x.code} — {x.name}</option>)}</select>
 {permissions.create&&<form onSubmit={create} className="rounded-xl border bg-white p-4 shadow-sm space-y-3"><h3 className="font-semibold">Issue safety permit</h3><div className="grid gap-3 md:grid-cols-2"><select required className="rounded-lg border p-2 text-sm" value={form.work_order_id} onChange={e=>setForm({...form,work_order_id:e.target.value})}><option value="">Select open work order</option>{scopedOrders.filter(x=>!["Closed","Cancelled"].includes(x.status)).map(x=><option key={x.id} value={x.id}>WO-{x.complaint_no} — {x.title}</option>)}</select><select className="rounded-lg border p-2 text-sm" value={form.permit_type} onChange={e=>setForm({...form,permit_type:e.target.value})}>{TYPES.map(x=><option key={x}>{x}</option>)}</select><textarea required rows="2" className="rounded-lg border p-2 text-sm" placeholder="Hazards identified" value={form.hazards} onChange={e=>setForm({...form,hazards:e.target.value})}/><textarea required rows="2" className="rounded-lg border p-2 text-sm" placeholder="Precautions / isolation / PPE" value={form.precautions} onChange={e=>setForm({...form,precautions:e.target.value})}/></div><button disabled={saving||!form.work_order_id} className="rounded-lg bg-slate-900 px-4 py-2 text-sm text-white">Create permit</button></form>}
 <section className="overflow-x-auto rounded-xl border bg-white shadow-sm"><div className="border-b p-4"><h3 className="font-semibold">Permit register</h3></div>{loading?<p className="p-4 text-sm text-slate-500">Loading permits…</p>:<table className="w-full text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="p-3">Work order</th><th className="p-3">Permit type</th><th className="p-3">Hazards</th><th className="p-3">Precautions</th><th className="p-3">Status</th><th className="p-3">Action</th></tr></thead><tbody className="divide-y">{scopedPermits.map(p=>{const wo=orders.find(x=>x.id===p.work_order_id);return <tr key={p.id}><td className="p-3">WO-{wo?.complaint_no}<div className="text-xs text-slate-500">{wo?.title}</div></td><td className="p-3">{p.permit_type}</td><td className="p-3">{p.hazards||"—"}</td><td className="p-3">{p.precautions||"—"}</td><td className="p-3"><span className={"rounded-full px-2 py-1 text-xs "+(p.cleared?"bg-emerald-100 text-emerald-800":"bg-rose-100 text-rose-800")}>{p.cleared?"Cleared":"Pending clearance"}</span></td><td className="p-3">{!p.cleared&&permissions.approve&&<button disabled={saving} onClick={()=>approve(p.id)} className="rounded bg-emerald-700 px-3 py-1.5 text-xs text-white">Clear permit</button>}</td></tr>})}{!scopedPermits.length&&<tr><td colSpan="6" className="p-8 text-center text-slate-500">No safety permits found.</td></tr>}</tbody></table>}</section></div>;
}
