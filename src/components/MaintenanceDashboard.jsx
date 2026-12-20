import React,{useCallback,useEffect,useState} from "react";
import {supabase} from "../lib/supabase";
import BreakdownAnalytics from "./BreakdownAnalytics.jsx";
const money=v=>"PKR "+Number(v||0).toLocaleString("en-PK",{maximumFractionDigits:2});
const empty={work:[],pm:[],machines:[],stock:[],permits:[],requests:[],pos:[]};
export default function MaintenanceDashboard({factoryScope="ALL",onNavigate,role="Management Viewer"}){
 const [data,setData]=useState(empty),[loading,setLoading]=useState(true),[error,setError]=useState(""),[capabilities,setCapabilities]=useState({});
 const load=useCallback(async()=>{
  setLoading(true);setError("");
  const [pr,mr]=await Promise.all([
   role==="Super Admin"?Promise.resolve({data:[],error:null}):supabase.from("role_permissions").select("module_key").eq("role",role).eq("action_key","view").eq("allowed",true),
   supabase.from("modules").select("key,enabled")
  ]);
  if(pr.error||mr.error){setError((pr.error||mr.error).message);setData(empty);setLoading(false);return;}
  const permissionKeys=role==="Super Admin"?["complaints","pm","machines","store","safety","materials","purchases"]:((pr.data||[]).map(x=>x.module_key));
  const enabled=Object.fromEntries((mr.data||[]).map(x=>[x.key,x.enabled]));
  const can=key=>enabled[key]===true&&permissionKeys.includes(key);
  const access={complaints:can("complaints"),pm:can("pm"),machines:can("machines"),store:can("store"),safety:can("safety"),materials:can("materials"),purchases:can("purchases")};
  setCapabilities(access);
  const skip={data:[],error:null};
  const [w,p,m,s,pt,req,po]=await Promise.all([
   access.complaints?supabase.from("work_orders").select("id,factory_id,status,priority,is_emergency,estimated_cost_pkr,created_at,closed_at,downtime_started_at,machine_restored_at,downtime_hours"):Promise.resolve(skip),
   access.pm?supabase.from("preventive_maintenance").select("id,factory_id,due_date,completed_at"):Promise.resolve(skip),
   access.machines?supabase.from("machines").select("id,factory_id,condition,active"):Promise.resolve(skip),
   access.store?supabase.from("stock_items").select("id,factory_id,quantity,unit_cost_pkr,minimum_level,reorder_level,active"):Promise.resolve(skip),
   access.safety?supabase.from("safety_permits").select("id,work_order_id,cleared,created_at"):Promise.resolve(skip),
   access.materials?supabase.from("material_requests").select("id,factory_id,status"):Promise.resolve(skip),
   access.purchases?supabase.from("purchase_orders").select("id,factory_id,status,amount_pkr"):Promise.resolve(skip)
  ]);
  const bad=[w,p,m,s,pt,req,po].find(x=>x.error);if(bad)setError(bad.error.message);
  const orderFactory=Object.fromEntries((w.data||[]).map(x=>[x.id,x.factory_id]));
  setData({work:w.data||[],pm:p.data||[],machines:m.data||[],stock:s.data||[],permits:(pt.data||[]).map(x=>({...x,factory_id:orderFactory[x.work_order_id]})),requests:req.data||[],pos:po.data||[]});
  setLoading(false);
 },[role]);
 useEffect(()=>{load();},[load]);
 const scoped=x=>x.filter(r=>factoryScope==="ALL"||r.factory_id===factoryScope);
 const w=scoped(data.work),pm=scoped(data.pm),machines=scoped(data.machines),stock=scoped(data.stock),requests=scoped(data.requests),pos=scoped(data.pos),permits=scoped(data.permits);
 const today=new Date().toISOString().slice(0,10);
 const stats=[
  ["Open work orders",capabilities.complaints?w.filter(x=>!["Closed","Cancelled"].includes(x.status)).length:"—"],
  ["Emergency jobs",capabilities.complaints?w.filter(x=>x.is_emergency&&!["Closed","Cancelled"].includes(x.status)).length:"—"],
  ["Overdue PM",capabilities.pm?pm.filter(x=>x.due_date<today).length:"—"],
  ["PM plans serviced",capabilities.pm?(pm.length?pm.filter(x=>x.completed_at).length:"0"):"—"],
  ["Recorded downtime",capabilities.complaints?w.reduce((s,x)=>s+(x.downtime_started_at&&!x.machine_restored_at?(Date.now()-new Date(x.downtime_started_at).getTime())/3600000:Number(x.downtime_hours||0)),0).toFixed(2)+" h":"—"],
  ["Machines still down",capabilities.complaints?w.filter(x=>x.downtime_started_at&&!x.machine_restored_at).length:"—"],
  ["Active machines",capabilities.machines?machines.filter(x=>x.active).length:"—"],
  ["Stock valuation",capabilities.store?money(stock.reduce((s,x)=>s+Number(x.quantity)*Number(x.unit_cost_pkr),0)):"—"],
  ["Pending material requests",capabilities.materials?requests.filter(x=>["Pending","Submitted","Awaiting approval"].includes(x.status)).length:"—"],
  ["Open purchase orders",capabilities.purchases?pos.filter(x=>!["Received","Cancelled","Rejected"].includes(x.status)).length:"—"]
 ];
 const spend=w.reduce((s,x)=>s+Number(x.estimated_cost_pkr||0),0);
 const statusRows=[...new Set(w.map(x=>x.status))].sort();
 return <div className="space-y-5">
  <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-lg font-bold">Maintenance Dashboard</h2><p className="text-xs text-slate-500">Live indicators are shown only for modules your role can access and that Super Admin has enabled.</p></div><button onClick={load} disabled={loading} className="rounded-lg border px-3 py-2 text-sm">Refresh</button></div>
  {error&&<div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{error}</div>}
  {loading?<div className="rounded-xl border bg-white p-6 text-sm text-slate-500">Loading live dashboard…</div>:<>
   <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{stats.map(([label,value])=><div key={label} className="rounded-xl border bg-white p-4 shadow-sm"><div className="text-xs text-slate-500">{label}</div><div className="mt-1 text-2xl font-bold tabular-nums">{value}</div></div>)}</div>
   <div className="grid gap-4 lg:grid-cols-2">
    {capabilities.complaints&&<section className="rounded-xl border bg-white p-4"><h3 className="font-semibold">Work order status</h3><div className="mt-3 space-y-2">{statusRows.map(s=><div key={s} className="flex justify-between border-b py-2 text-sm"><span>{s}</span><b>{w.filter(x=>x.status===s).length}</b></div>)}{!w.length&&<p className="text-sm text-slate-500">No work orders recorded.</p>}</div></section>}
    <section className="rounded-xl border bg-white p-4"><h3 className="font-semibold">Operational alerts</h3><div className="mt-3 space-y-3 text-sm">
     {capabilities.safety&&<div className="flex justify-between"><span>Safety permits awaiting clearance</span><b className="text-rose-700">{permits.filter(x=>!x.cleared).length}</b></div>}
     {capabilities.store&&<div className="flex justify-between"><span>Items at / below minimum stock</span><b className="text-amber-700">{stock.filter(x=>Number(x.quantity)<=Number(x.minimum_level)).length}</b></div>}
     {capabilities.complaints&&<div className="flex justify-between"><span>Work-order estimated cost</span><b>{money(spend)}</b></div>}
     {capabilities.safety&&<div className="flex justify-between"><span>Safety permits cleared</span><b className="text-emerald-700">{permits.filter(x=>x.cleared).length}</b></div>}
     {!Object.values(capabilities).some(Boolean)&&<p className="text-sm text-slate-500">No operational modules are enabled for dashboard data under this role.</p>}
    </div></section>
   </div>
   <div className="flex flex-wrap gap-2">{[["complaints","Work Orders"],["pm","Preventive Maintenance"],["store","Maintenance Store"],["reports","Reports"]].map(([id,label])=><button key={id} onClick={()=>onNavigate?.(id)} className="rounded-lg bg-slate-900 px-3 py-2 text-xs font-medium text-white">{label}</button>)}</div>
  </>}
  {capabilities.complaints&&capabilities.machines&&<BreakdownAnalytics factoryScope={factoryScope}/>}
 </div>;
}
