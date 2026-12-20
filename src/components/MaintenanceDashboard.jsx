import React,{useCallback,useEffect,useMemo,useState} from "react";
import {supabase} from "../lib/supabase";
import BreakdownAnalytics from "./BreakdownAnalytics.jsx";
const money=v=>"PKR "+Number(v||0).toLocaleString("en-PK",{maximumFractionDigits:2});
export default function MaintenanceDashboard({factoryScope="ALL",onNavigate}){
 const [data,setData]=useState({work:[],pm:[],machines:[],stock:[],permits:[],requests:[],pos:[]}),[loading,setLoading]=useState(true),[error,setError]=useState("");
 const load=useCallback(async()=>{
  setLoading(true);setError("");
  const results=await Promise.all([
   supabase.from("work_orders").select("id,factory_id,status,priority,is_emergency,estimated_cost_pkr,created_at,closed_at,downtime_started_at,machine_restored_at,downtime_hours"),
   supabase.from("preventive_maintenance").select("id,factory_id,due_date,completed_at"),
   supabase.from("machines").select("id,factory_id,condition,active"),
   supabase.from("stock_items").select("id,factory_id,quantity,unit_cost_pkr,minimum_level,reorder_level,active"),
   supabase.from("safety_permits").select("id,work_order_id,cleared,created_at"),
   supabase.from("material_requests").select("id,factory_id,status"),
   supabase.from("purchase_orders").select("id,factory_id,status,amount_pkr")
  ]);
  const bad=results.find(x=>x.error);if(bad)setError(bad.error.message);
  const orderFactory=Object.fromEntries((results[0].data||[]).map(x=>[x.id,x.factory_id]));
  setData({work:results[0].data||[],pm:results[1].data||[],machines:results[2].data||[],stock:results[3].data||[],permits:(results[4].data||[]).map(x=>({...x,factory_id:orderFactory[x.work_order_id]})),requests:results[5].data||[],pos:results[6].data||[]});
  setLoading(false);
 },[]);
 useEffect(()=>{load();},[load]);
 const scoped=x=>x.filter(r=>factoryScope==="ALL"||r.factory_id===factoryScope);
 const w=scoped(data.work),pm=scoped(data.pm),machines=scoped(data.machines),stock=scoped(data.stock),requests=scoped(data.requests),pos=scoped(data.pos);
 const today=new Date().toISOString().slice(0,10);
 const stats=[
  ["Open work orders",w.filter(x=>!["Closed","Cancelled"].includes(x.status)).length],
  ["Emergency jobs",w.filter(x=>x.is_emergency&&!["Closed","Cancelled"].includes(x.status)).length],
  ["Overdue PM",pm.filter(x=>x.due_date<today).length],
  ["PM plans serviced",pm.length?pm.filter(x=>x.completed_at).length:"0"],
  ["Recorded downtime",w.reduce((s,x)=>s+(x.downtime_started_at&&!x.machine_restored_at?(Date.now()-new Date(x.downtime_started_at).getTime())/3600000:Number(x.downtime_hours||0)),0).toFixed(2)+" h"],
  ["Machines still down",w.filter(x=>x.downtime_started_at&&!x.machine_restored_at).length],
  ["Active machines",machines.filter(x=>x.active).length],
  ["Stock valuation",money(stock.reduce((s,x)=>s+Number(x.quantity)*Number(x.unit_cost_pkr),0))],
  ["Pending material requests",requests.filter(x=>["Pending","Submitted","Awaiting approval"].includes(x.status)).length],
  ["Open purchase orders",pos.filter(x=>!["Received","Cancelled","Rejected"].includes(x.status)).length]
 ];
 const spend=w.reduce((s,x)=>s+Number(x.estimated_cost_pkr||0),0);
 const permits=scoped(data.permits);
 const cleared=permits.filter(x=>x.cleared).length;
 return <div className="space-y-5">
  <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-lg font-bold">Maintenance Dashboard</h2><p className="text-xs text-slate-500">Live operational indicators from your permitted factories. Estimated work-order cost is not actual posted expenditure.</p></div><button onClick={load} disabled={loading} className="rounded-lg border px-3 py-2 text-sm">Refresh</button></div>
  {error&&<div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{error}</div>}
  {loading?<div className="rounded-xl border bg-white p-6 text-sm text-slate-500">Loading live dashboard…</div>:<>
   <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{stats.map(([label,value])=><div key={label} className="rounded-xl border bg-white p-4 shadow-sm"><div className="text-xs text-slate-500">{label}</div><div className="mt-1 text-2xl font-bold tabular-nums">{value}</div></div>)}</div>
   <div className="grid gap-4 lg:grid-cols-2">
    <section className="rounded-xl border bg-white p-4"><h3 className="font-semibold">Work order status</h3><div className="mt-3 space-y-2">{[...new Set(w.map(x=>x.status))].sort().map(s=><div key={s} className="flex justify-between border-b py-2 text-sm"><span>{s}</span><b>{w.filter(x=>x.status===s).length}</b></div>)}{!w.length&&<p className="text-sm text-slate-500">No work orders recorded.</p>}</div></section>
    <section className="rounded-xl border bg-white p-4"><h3 className="font-semibold">Operational alerts</h3><div className="mt-3 space-y-3 text-sm"><div className="flex justify-between"><span>Safety permits awaiting clearance</span><b className="text-rose-700">{permits.filter(x=>!x.cleared).length}</b></div><div className="flex justify-between"><span>Items at / below minimum stock</span><b className="text-amber-700">{stock.filter(x=>Number(x.quantity)<=Number(x.minimum_level)).length}</b></div><div className="flex justify-between"><span>Work-order estimated cost</span><b>{money(spend)}</b></div><div className="flex justify-between"><span>Safety permits cleared</span><b className="text-emerald-700">{cleared}</b></div></div></section>
   </div>
   <div className="flex flex-wrap gap-2">{[["complaints","Work Orders"],["pm","Preventive Maintenance"],["store","Maintenance Store"],["reports","Reports"]].map(([id,label])=><button key={id} onClick={()=>onNavigate?.(id)} className="rounded-lg bg-slate-900 px-3 py-2 text-xs font-medium text-white">{label}</button>)}</div>
  </>}
  <BreakdownAnalytics factoryScope={factoryScope}/>
 </div>;
}
