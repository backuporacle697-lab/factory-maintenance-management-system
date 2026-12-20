import React,{useCallback,useEffect,useMemo,useState} from "react";
import {supabase} from "../lib/supabase";
const input="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm";
const hours=(a,b)=>a&&b?Math.max(0,(new Date(b)-new Date(a))/3600000):0;
const pkr=v=>v===null?"Not available":"PKR "+Number(v||0).toLocaleString("en-PK",{maximumFractionDigits:2});

export default function BreakdownAnalytics({factoryScope="ALL"}){
 const [from,setFrom]=useState(""),[to,setTo]=useState("");
 const [work,setWork]=useState([]),[machines,setMachines]=useState([]),[ledger,setLedger]=useState([]),[logs,setLogs]=useState([]),[rates,setRates]=useState([]),[runtime,setRuntime]=useState([]);
 const [loading,setLoading]=useState(true),[error,setError]=useState("");
 const [costAvailable,setCostAvailable]=useState(true),[laborAvailable,setLaborAvailable]=useState(true),[runtimeAvailable,setRuntimeAvailable]=useState(true),[ratesAvailable,setRatesAvailable]=useState(true);
 const load=useCallback(async()=>{
  setLoading(true);setError("");
  const [w,m,l,g,rt,rr]=await Promise.all([
   supabase.from("work_orders").select("id,factory_id,machine_id,complaint_no,title,work_type,category,priority,status,created_at,closed_at,downtime_started_at,machine_restored_at,downtime_hours,downtime_note"),
   supabase.from("machines").select("id,factory_id,machine_code,name,criticality"),
   supabase.from("stock_ledger").select("work_order_id,transaction_type,quantity_delta,unit_cost_pkr,created_at").not("work_order_id","is",null),
   supabase.from("work_order_logs").select("work_order_id,engineer_id,labor_hours,logged_at"),
   supabase.from("machine_runtime_readings").select("machine_id,work_order_id,reading_at,cumulative_operating_hours").not("work_order_id","is",null).order("reading_at"),
   supabase.from("engineer_labor_rates").select("factory_id,engineer_id,hourly_rate_pkr,effective_from,effective_to,active").eq("active",true)
  ]);
  if(w.error||m.error){setError((w.error||m.error).message);setWork([]);setMachines([]);}
  else{setWork(w.data||[]);setMachines(m.data||[]);}
  setCostAvailable(!l.error);setLaborAvailable(!g.error);setRuntimeAvailable(!rt.error);setRatesAvailable(!rr.error);
  setLedger(l.error?[]:l.data||[]);setLogs(g.error?[]:g.data||[]);setRuntime(rt.error?[]:rt.data||[]);setRates(rr.error?[]:rr.data||[]);
  setLoading(false);
 },[]);
 useEffect(()=>{load();},[load]);
 const rows=useMemo(()=>{
  const machineById=Object.fromEntries(machines.map(m=>[m.id,m]));
  return work.filter(w=>{
   if(factoryScope!=="ALL"&&w.factory_id!==factoryScope)return false;
   if((w.work_type||"").toLowerCase()!=="breakdown")return false;
   const day=String(w.downtime_started_at||w.created_at||"").slice(0,10);
   return (!from||day>=from)&&(!to||day<=to);
  }).map(w=>{
   const machine=machineById[w.machine_id]||{};
   const duration=w.downtime_started_at?(w.machine_restored_at?hours(w.downtime_started_at,w.machine_restored_at):hours(w.downtime_started_at,new Date().toISOString())):Number(w.downtime_hours||0);
   const material=costAvailable?ledger.filter(x=>x.work_order_id===w.id&&["ISSUE","RETURN"].includes((x.transaction_type||"").toUpperCase())).reduce((s,x)=>s-Number(x.quantity_delta||0)*Number(x.unit_cost_pkr||0),0):null;
   const orderLogs=logs.filter(x=>x.work_order_id===w.id);
   const labor=laborAvailable?orderLogs.reduce((s,x)=>s+Number(x.labor_hours||0),0):null;
   let laborCost=null,rateMissing=false;
   if(laborAvailable&&ratesAvailable){
    let total=0,complete=true;
    for(const log of orderLogs){
     const day=String(log.logged_at||"").slice(0,10);
     const rate=rates.find(x=>x.factory_id===w.factory_id&&x.engineer_id===log.engineer_id&&x.effective_from<=day&&(!x.effective_to||x.effective_to>=day));
     if(!rate){complete=false;break;}
     total+=Number(log.labor_hours||0)*Number(rate.hourly_rate_pkr||0);
    }
    laborCost=complete?total:null;rateMissing=!complete&&orderLogs.length>0;
   } else if(orderLogs.length>0){ rateMissing=true; }
   return {...w,machine_code:machine.machine_code||"—",machine_name:machine.name||"Machine not linked",criticality:machine.criticality||"—",measured_hours:duration,material_cost:material,labor_hours:labor,labor_cost:laborCost,labor_rate_missing:rateMissing};
  });
 },[work,machines,ledger,logs,rates,factoryScope,from,to,costAvailable,laborAvailable,ratesAvailable]);
 const closed=rows.filter(r=>r.downtime_started_at&&r.machine_restored_at);
 const total=rows.reduce((s,r)=>s+r.measured_hours,0);
 const mttr=closed.length?closed.reduce((s,r)=>s+r.measured_hours,0)/closed.length:null;
 const open=rows.filter(r=>r.downtime_started_at&&!r.machine_restored_at).length;
 const mtbfByMachine=useMemo(()=>{
  const failureIds=new Set(rows.map(x=>x.id));const map=new Map();
  runtime.filter(x=>failureIds.has(x.work_order_id)).forEach(x=>{const a=map.get(x.machine_id)||[];a.push(Number(x.cumulative_operating_hours));map.set(x.machine_id,a);});
  const result=new Map();
  for(const [id,values] of map){values.sort((a,b)=>a-b);const gaps=[];for(let i=1;i<values.length;i++){const d=values[i]-values[i-1];if(d>0)gaps.push(d);}if(gaps.length)result.set(id,gaps.reduce((s,x)=>s+x,0)/gaps.length);}
  return result;
 },[runtime,rows]);
 const machineSummary=useMemo(()=>{
  const map=new Map();
  rows.forEach(r=>{const key=r.machine_id||r.id;const v=map.get(key)||{machine_id:r.machine_id,machine_code:r.machine_code,machine_name:r.machine_name,criticality:r.criticality,incidents:0,downtime:0,material:0,laborCost:0,laborCostComplete:true,open:0};
   v.incidents++;v.downtime+=r.measured_hours;v.material+=Number(r.material_cost||0);if(r.labor_cost===null&&r.labor_rate_missing)v.laborCostComplete=false;else v.laborCost+=Number(r.labor_cost||0);if(r.downtime_started_at&&!r.machine_restored_at)v.open++;map.set(key,v);
  });
  return [...map.values()].sort((a,b)=>b.downtime-a.downtime);
 },[rows]);
 const csv=()=>{
  const cols=["complaint_no","machine_code","machine_name","criticality","title","priority","status","downtime_started_at","machine_restored_at","measured_hours","material_cost","labor_hours","labor_cost"];
  const body=[cols.join(","),...rows.map(r=>cols.map(k=>'"'+String(r[k]??"").replaceAll('"','""')+'"').join(","))].join("\n");
  const url=URL.createObjectURL(new Blob([body],{type:"text/csv;charset=utf-8"}));const a=document.createElement("a");a.href=url;a.download="fmms-breakdown-analytics.csv";a.click();URL.revokeObjectURL(url);
 };
 const laborCostTotal=rows.every(r=>r.labor_cost!==null)?rows.reduce((s,r)=>s+Number(r.labor_cost||0),0):null;
 const mtbfValues=[...mtbfByMachine.values()];
 const mtbf=mtbfValues.length?mtbfValues.reduce((s,x)=>s+x,0)/mtbfValues.length:null;
 return <section className="space-y-4 rounded-xl border bg-white p-4 shadow-sm">
  <div className="flex flex-wrap items-center justify-between gap-3"><div><h3 className="font-semibold text-slate-900">Breakdown & Reliability Analytics</h3><p className="text-xs text-slate-500">Breakdown work orders only. Downtime uses actual stop and restoration timestamps.</p></div><div className="flex gap-2"><button onClick={load} disabled={loading} className={input}>Refresh</button><button onClick={csv} disabled={loading||!rows.length} className="rounded-lg bg-slate-900 px-3 py-2 text-sm text-white disabled:opacity-50">Export CSV</button></div></div>
  <div className="grid gap-3 sm:grid-cols-2"><label className="text-xs text-slate-500">Breakdown from<input type="date" value={from} onChange={e=>setFrom(e.target.value)} className={input+" mt-1 block w-full"}/></label><label className="text-xs text-slate-500">Breakdown to<input type="date" value={to} onChange={e=>setTo(e.target.value)} className={input+" mt-1 block w-full"}/></label></div>
  {error&&<p className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
  {loading?<p className="text-sm text-slate-500">Loading breakdown analytics…</p>:<>
   <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
    {[
     ["Breakdown incidents",rows.length],["Total downtime",total.toFixed(2)+" h"],["MTTR",mttr===null?"Not available":mttr.toFixed(2)+" h"],
     ["Meter-based MTBF",runtimeAvailable&&mtbf!==null?mtbf.toFixed(2)+" h":"Not available"],["Machines currently down",open],
     ["Net material cost",costAvailable?pkr(rows.reduce((s,r)=>s+Number(r.material_cost||0),0)):"Not authorized"]
    ].map(([k,v])=><div key={k} className="rounded-lg border bg-slate-50 p-3"><div className="text-xs text-slate-500">{k}</div><div className="mt-1 text-xl font-bold tabular-nums">{v}</div></div>)}
   </div>
   <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900"><b>Reliability and cost basis:</b> MTBF is calculated only from cumulative meter readings linked to consecutive breakdown work orders. If fewer than two linked failure readings exist, MTBF is unavailable. Labour cost is reported only when every engineer log in the selected set has an effective-dated hourly rate.</div>
   {!runtimeAvailable&&<p className="text-xs text-slate-500">Meter-based MTBF is hidden because runtime-reading access is unavailable.</p>}
   {!laborAvailable&&<p className="text-xs text-slate-500">Labour hours are hidden because your role cannot view work logs.</p>}
   {!ratesAvailable&&<p className="text-xs text-slate-500">Labour cost rates are unavailable to your role.</p>}
   <div className="grid gap-3 sm:grid-cols-2"><div className="rounded-lg border p-3"><div className="text-xs text-slate-500">Actual labour cost (rate coverage required)</div><div className="mt-1 text-lg font-bold">{laborCostTotal===null?"Incomplete rate coverage":pkr(laborCostTotal)}</div></div><div className="rounded-lg border p-3"><div className="text-xs text-slate-500">MTBF basis</div><div className="mt-1 text-lg font-bold">{mtbf===null?"Insufficient failure readings":mtbf.toFixed(2)+" operating hours"}</div></div></div>
   <div className="overflow-x-auto"><h4 className="mb-2 text-sm font-semibold">Machine-wise breakdown ranking</h4><table className="w-full min-w-[920px] text-left text-xs"><thead className="bg-slate-50 text-slate-500"><tr>{["Machine","Criticality","Incidents","Downtime (h)","MTBF (h)","Open","Material cost","Labour cost"].map(x=><th key={x} className="p-2">{x}</th>)}</tr></thead><tbody className="divide-y">{machineSummary.map((m,i)=><tr key={m.machine_code+"-"+i}><td className="p-2"><b>{m.machine_code}</b><div>{m.machine_name}</div></td><td className="p-2">{m.criticality}</td><td className="p-2">{m.incidents}</td><td className="p-2 tabular-nums">{m.downtime.toFixed(2)}</td><td className="p-2">{mtbfByMachine.has(m.machine_id)?mtbfByMachine.get(m.machine_id).toFixed(2):"—"}</td><td className="p-2">{m.open}</td><td className="p-2">{costAvailable?pkr(m.material):"—"}</td><td className="p-2">{m.laborCostComplete?pkr(m.laborCost):"Rate missing"}</td></tr>)}{!machineSummary.length&&<tr><td colSpan="8" className="p-5 text-center text-slate-500">No breakdown records match this period.</td></tr>}</tbody></table></div>
   <div className="overflow-x-auto"><h4 className="mb-2 text-sm font-semibold">Breakdown incident detail</h4><table className="w-full min-w-[1050px] text-left text-xs"><thead className="bg-slate-50 text-slate-500"><tr>{["Complaint","Machine","Fault","Status","Stopped","Restored","Downtime (h)","Labour (h)","Material cost","Labour cost"].map(x=><th key={x} className="p-2">{x}</th>)}</tr></thead><tbody className="divide-y">{rows.map(r=><tr key={r.id}><td className="p-2 font-mono">{r.complaint_no??"—"}</td><td className="p-2">{r.machine_code}</td><td className="p-2">{r.title}</td><td className="p-2">{r.status}</td><td className="p-2">{r.downtime_started_at?new Date(r.downtime_started_at).toLocaleString():"Not recorded"}</td><td className="p-2">{r.machine_restored_at?new Date(r.machine_restored_at).toLocaleString():"Still down / not recorded"}</td><td className="p-2">{r.measured_hours.toFixed(2)}</td><td className="p-2">{laborAvailable&&r.labor_hours!==null?r.labor_hours.toFixed(2):"—"}</td><td className="p-2">{costAvailable?pkr(r.material_cost):"—"}</td><td className="p-2">{pkr(r.labor_cost)}</td></tr>)}{!rows.length&&<tr><td colSpan="10" className="p-5 text-center text-slate-500">No breakdown incidents found.</td></tr>}</tbody></table></div>
  </>}
 </section>;
}
