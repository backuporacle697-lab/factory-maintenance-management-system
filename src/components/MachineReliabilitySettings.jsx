import React,{useCallback,useEffect,useMemo,useState} from "react";
import {supabase} from "../lib/supabase";
const input="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm";
const btn="rounded-lg bg-slate-900 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50";
const today=()=>new Date().toISOString().slice(0,10);
const localNow=()=>{const d=new Date();d.setMinutes(d.getMinutes()-d.getTimezoneOffset());return d.toISOString().slice(0,16);};
const pkr=v=>"PKR "+Number(v||0).toLocaleString("en-PK",{maximumFractionDigits:2});

export default function MachineReliabilitySettings({role="Management Viewer",factoryScope="ALL"}){
 const [factories,setFactories]=useState([]),[machines,setMachines]=useState([]),[orders,setOrders]=useState([]),[engineers,setEngineers]=useState([]),[rates,setRates]=useState([]),[readings,setReadings]=useState([]);
 const [canRecord,setCanRecord]=useState(false),[canManageRates,setCanManageRates]=useState(false);
 const [loading,setLoading]=useState(true),[saving,setSaving]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const [meter,setMeter]=useState({machine_id:"",work_order_id:"",reading_at:localNow(),cumulative_operating_hours:"",reading_source:"hour_meter",note:""});
 const [rate,setRate]=useState({factory_id:"",engineer_id:"",hourly_rate_pkr:"",effective_from:today(),effective_to:""});
 const [closeRate,setCloseRate]=useState({id:"",effective_to:today()});
 const load=useCallback(async()=>{
  setLoading(true);setError("");
  const [f,m,rr,rt,logs,perms]=await Promise.all([
   supabase.from("factories").select("id,code,name").eq("active",true).order("name"),
   supabase.from("machines").select("id,factory_id,department_id,machine_code,name,active").eq("active",true).order("machine_code"),
   supabase.from("user_factory_roles").select("user_id,factory_id,role,active").eq("role","Maintenance Engineer").eq("active",true),
   supabase.from("machine_runtime_readings").select("id,factory_id,machine_id,work_order_id,reading_at,cumulative_operating_hours,reading_source,note").order("reading_at",{ascending:false}).limit(1000),
   supabase.from("engineer_labor_rates").select("id,factory_id,engineer_id,hourly_rate_pkr,effective_from,effective_to,active,created_at").order("effective_from",{ascending:false}).limit(1000),
   role==="Super Admin"?Promise.resolve({data:[],error:null}):supabase.from("role_permissions").select("module_key,action_key,allowed").in("module_key",["machines","engineers"])
  ]);
  if(f.error||m.error||rr.error){setError((f.error||m.error||rr.error).message);setLoading(false);return;}
  const grants=Object.fromEntries((perms.data||[]).filter(x=>x.allowed).map(x=>[x.module_key+":"+x.action_key,true]));
  const editMachines=role==="Super Admin"||!!grants["machines:record_runtime"];
  const editEngineers=role==="Super Admin"||!!grants["engineers:edit"];
  setCanRecord(editMachines);setCanManageRates(editEngineers);
  setFactories(f.data||[]);setMachines(m.data||[]);
  const ids=(rr.data||[]).map(x=>x.user_id);
  let profileRows=[];
  if(ids.length){const p=await supabase.from("profiles").select("id,full_name,email,active").in("id",ids);if(!p.error)profileRows=p.data||[];}
  const byId=Object.fromEntries(profileRows.map(x=>[x.id,x]));
  setEngineers((rr.data||[]).map(x=>({...x,person:byId[x.user_id]})).filter(x=>x.person?.active!==false));
  setReadings(rt.error?[]:rt.data||[]);
  setRates(logs.error?[]:logs.data||[]);
  const orderQuery=await supabase.from("work_orders").select("id,factory_id,machine_id,complaint_no,title,work_type,downtime_started_at").eq("work_type","Breakdown").not("downtime_started_at","is",null).order("created_at",{ascending:false}).limit(1000);
  setOrders(orderQuery.error?[]:orderQuery.data||[]);
  setLoading(false);
 },[role]);
 useEffect(()=>{load();},[load]);
 const scopedFactories=factories.filter(f=>factoryScope==="ALL"||f.id===factoryScope);
 const scopedMachines=machines.filter(m=>factoryScope==="ALL"||m.factory_id===factoryScope);
 const scopedRates=rates.filter(x=>factoryScope==="ALL"||x.factory_id===factoryScope);
 const scopedReadings=readings.filter(x=>factoryScope==="ALL"||x.factory_id===factoryScope);
 const scopedEngineers=engineers.filter(x=>factoryScope==="ALL"||x.factory_id===factoryScope);
 const selectedMachine=machines.find(x=>x.id===meter.machine_id);
 const eligibleOrders=useMemo(()=>orders.filter(x=>x.machine_id===meter.machine_id),[orders,meter.machine_id]);
 async function saveMeter(e){
  e.preventDefault();if(!canRecord||saving)return;setSaving(true);setError("");setNotice("");
  const {error:e1}=await supabase.rpc("record_machine_runtime_reading",{p_machine_id:meter.machine_id,p_reading_at:new Date(meter.reading_at).toISOString(),p_cumulative_operating_hours:Number(meter.cumulative_operating_hours),p_reading_source:meter.reading_source,p_work_order_id:meter.work_order_id||null,p_note:meter.note||null});
  if(e1)setError(e1.message);else{setNotice("Machine operating-hour reading saved and audit logged.");setMeter(v=>({...v,cumulative_operating_hours:"",work_order_id:"",note:""}));await load();}
  setSaving(false);
 }
 async function saveRate(e){
  e.preventDefault();if(!canManageRates||saving)return;setSaving(true);setError("");setNotice("");
  const {error:e1}=await supabase.rpc("create_engineer_labor_rate",{p_factory_id:rate.factory_id,p_engineer_id:rate.engineer_id,p_hourly_rate_pkr:Number(rate.hourly_rate_pkr),p_effective_from:rate.effective_from,p_effective_to:rate.effective_to||null});
  if(e1)setError(e1.message);else{setNotice("Engineer hourly rate saved with effective dates and audit log.");setRate(v=>({...v,hourly_rate_pkr:"",effective_from:today(),effective_to:""}));await load();}
  setSaving(false);
 }
 async function endRate(e){
  e.preventDefault();if(!closeRate.id||saving)return;setSaving(true);setError("");setNotice("");
  const {error:e1}=await supabase.rpc("close_engineer_labor_rate",{p_rate_id:closeRate.id,p_effective_to:closeRate.effective_to});
  if(e1)setError(e1.message);else{setNotice("Rate period closed. Existing historical rates retained.");setCloseRate({id:"",effective_to:today()});await load();}
  setSaving(false);
 }
 if(loading)return <div className="rounded-xl border bg-white p-5 text-sm text-slate-500">Loading machine reliability controls…</div>;
 return <div className="mt-5 space-y-4">
  <div><h3 className="text-lg font-bold text-slate-900">Machine Runtime & Labour Cost Controls</h3><p className="text-xs text-slate-500">Record cumulative machine meter readings and effective-dated engineer rates. Historical values are retained and audited.</p></div>
  {error&&<div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{error}</div>}
  {notice&&<div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</div>}
  {canRecord&&<section className="space-y-3 rounded-xl border bg-white p-4"><h4 className="font-semibold">Record machine operating-hour meter</h4><form onSubmit={saveMeter} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
   <label className="text-xs text-slate-500">Machine<select required className={input+" mt-1"} value={meter.machine_id} onChange={e=>setMeter(v=>({...v,machine_id:e.target.value,work_order_id:""}))}><option value="">Select machine</option>{scopedMachines.map(m=><option key={m.id} value={m.id}>{m.machine_code} — {m.name}</option>)}</select></label>
   <label className="text-xs text-slate-500">Cumulative operating hours<input required min="0" step="0.01" type="number" className={input+" mt-1"} value={meter.cumulative_operating_hours} onChange={e=>setMeter(v=>({...v,cumulative_operating_hours:e.target.value}))}/></label>
   <label className="text-xs text-slate-500">Reading date / time<input required type="datetime-local" className={input+" mt-1"} value={meter.reading_at} onChange={e=>setMeter(v=>({...v,reading_at:e.target.value}))}/></label>
   <label className="text-xs text-slate-500">Source<select className={input+" mt-1"} value={meter.reading_source} onChange={e=>setMeter(v=>({...v,reading_source:e.target.value}))}><option value="hour_meter">Hour meter</option><option value="plc">PLC / SCADA</option><option value="manual">Manual reading</option><option value="maintenance_record">Maintenance record</option></select></label>
   <label className="text-xs text-slate-500">Link breakdown failure (for MTBF)<select className={input+" mt-1"} value={meter.work_order_id} onChange={e=>setMeter(v=>({...v,work_order_id:e.target.value}))}><option value="">General runtime reading</option>{eligibleOrders.map(o=><option key={o.id} value={o.id}>WO {o.complaint_no} — {o.title}</option>)}</select></label>
   <label className="text-xs text-slate-500">Note<input className={input+" mt-1"} value={meter.note} onChange={e=>setMeter(v=>({...v,note:e.target.value}))} placeholder="Meter photo / verification note"/></label>
   <div className="sm:col-span-2 lg:col-span-3 flex items-center justify-between gap-3"><p className="text-xs text-slate-500">{selectedMachine?selectedMachine.machine_code+" selected. Readings must not decrease over time.": "Link a reading to a breakdown at the failure point to calculate meter-based MTBF."}</p><button disabled={saving||!meter.machine_id||meter.cumulative_operating_hours===""} className={btn}>{saving?"Saving…":"Save meter reading"}</button></div>
  </form></section>}
  {!canRecord&&<p className="rounded-lg border bg-white p-4 text-sm text-slate-500">Your role does not have machine edit permission to record operating-hour readings.</p>}
  {canManageRates&&<section className="space-y-3 rounded-xl border bg-white p-4"><h4 className="font-semibold">Engineer hourly labour rates</h4><p className="text-xs text-slate-500">Rates are effective-dated; no labour cost is calculated for a period without a matching rate.</p><form onSubmit={saveRate} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
   <label className="text-xs text-slate-500">Factory<select required className={input+" mt-1"} value={rate.factory_id} onChange={e=>setRate(v=>({...v,factory_id:e.target.value,engineer_id:""}))}><option value="">Select factory</option>{scopedFactories.map(f=><option key={f.id} value={f.id}>{f.name}</option>)}</select></label>
   <label className="text-xs text-slate-500">Maintenance Engineer<select required className={input+" mt-1"} value={rate.engineer_id} onChange={e=>setRate(v=>({...v,engineer_id:e.target.value}))}><option value="">Select engineer</option>{scopedEngineers.filter(x=>x.factory_id===rate.factory_id).map(x=><option key={x.user_id} value={x.user_id}>{x.person?.full_name||x.person?.email}</option>)}</select></label>
   <label className="text-xs text-slate-500">Hourly rate (PKR)<input required min="0.01" step="0.01" type="number" className={input+" mt-1"} value={rate.hourly_rate_pkr} onChange={e=>setRate(v=>({...v,hourly_rate_pkr:e.target.value}))}/></label>
   <label className="text-xs text-slate-500">Effective from<input required type="date" className={input+" mt-1"} value={rate.effective_from} onChange={e=>setRate(v=>({...v,effective_from:e.target.value}))}/></label>
   <label className="text-xs text-slate-500">Effective to (optional)<input type="date" className={input+" mt-1"} value={rate.effective_to} onChange={e=>setRate(v=>({...v,effective_to:e.target.value}))}/></label>
   <div className="sm:col-span-2 lg:col-span-5 flex justify-end"><button disabled={saving||!rate.factory_id||!rate.engineer_id||!rate.hourly_rate_pkr} className={btn}>{saving?"Saving…":"Save engineer rate"}</button></div>
  </form>
  <div className="overflow-x-auto"><table className="w-full min-w-[650px] text-left text-xs"><thead className="bg-slate-50 text-slate-500"><tr>{["Factory","Engineer","Hourly rate","Effective period","Status"].map(x=><th key={x} className="p-2">{x}</th>)}</tr></thead><tbody className="divide-y">{scopedRates.map(x=><tr key={x.id}><td className="p-2">{factories.find(f=>f.id===x.factory_id)?.name||"—"}</td><td className="p-2">{engineers.find(e=>e.user_id===x.engineer_id)?.person?.full_name||"—"}</td><td className="p-2">{pkr(x.hourly_rate_pkr)}/h</td><td className="p-2">{x.effective_from} – {x.effective_to||"Open"}</td><td className="p-2">{x.active&&(!x.effective_to||x.effective_to>=today())?"Active":"Closed"}</td></tr>)}{!scopedRates.length&&<tr><td colSpan="5" className="p-4 text-center text-slate-500">No labour rates configured.</td></tr>}</tbody></table></div>
  <form onSubmit={endRate} className="grid gap-2 rounded-lg bg-slate-50 p-3 sm:grid-cols-[1fr_180px_auto]"><select required className={input} value={closeRate.id} onChange={e=>setCloseRate(v=>({...v,id:e.target.value}))}><option value="">Select active rate to close</option>{scopedRates.filter(x=>x.active&&(!x.effective_to||x.effective_to>=today())).map(x=><option key={x.id} value={x.id}>{engineers.find(e=>e.user_id===x.engineer_id)?.person?.full_name||"Engineer"} · {pkr(x.hourly_rate_pkr)}/h from {x.effective_from}</option>)}</select><input required type="date" className={input} value={closeRate.effective_to} onChange={e=>setCloseRate(v=>({...v,effective_to:e.target.value}))}/><button disabled={saving||!closeRate.id} className="rounded-lg border px-3 py-2 text-sm font-semibold">Close rate period</button></form>
  </section>}
  {!canManageRates&&<p className="rounded-lg border bg-white p-4 text-sm text-slate-500">Your role does not have engineer edit permission to configure labour rates.</p>}
  <section className="overflow-x-auto rounded-xl border bg-white"><div className="border-b p-3 font-semibold text-sm">Latest machine runtime readings</div><table className="w-full min-w-[650px] text-left text-xs"><thead className="bg-slate-50 text-slate-500"><tr>{["Machine","Date / time","Meter hours","Source","Breakdown WO"].map(x=><th key={x} className="p-2">{x}</th>)}</tr></thead><tbody className="divide-y">{scopedReadings.map(x=><tr key={x.id}><td className="p-2">{machines.find(m=>m.id===x.machine_id)?.machine_code||"—"}</td><td className="p-2">{new Date(x.reading_at).toLocaleString()}</td><td className="p-2 tabular-nums">{Number(x.cumulative_operating_hours).toFixed(2)}</td><td className="p-2">{x.reading_source}</td><td className="p-2">{x.work_order_id?orders.find(o=>o.id===x.work_order_id)?.complaint_no||"Linked": "—"}</td></tr>)}{!scopedReadings.length&&<tr><td colSpan="5" className="p-4 text-center text-slate-500">No runtime readings recorded.</td></tr>}</tbody></table></section>
 </div>;
}
