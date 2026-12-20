import React, { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/supabase";

const FREQUENCIES = ["Daily","Weekly","Fortnightly","Monthly","Quarterly","Half-yearly","Yearly"];
const dateText = (v) => v ? new Date(v + "T00:00:00").toLocaleDateString() : "—";
const input = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm";
const button = "rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50";

export default function PreventiveMaintenance({ role, factoryScope = "ALL" }) {
  const [factories,setFactories]=useState([]),[machines,setMachines]=useState([]),[rows,setRows]=useState([]),[engineers,setEngineers]=useState([]),[history,setHistory]=useState([]),[costRows,setCostRows]=useState([]);
  const [permissions,setPermissions]=useState({view:false,create:false,edit:false,export:false}),[userId,setUserId]=useState("");
  const [factoryId,setFactoryId]=useState(factoryScope==="ALL"?"":factoryScope),[loading,setLoading]=useState(true),[saving,setSaving]=useState(false);
  const [error,setError]=useState(""),[notice,setNotice]=useState(""),[showHistory,setShowHistory]=useState(false),[showCosts,setShowCosts]=useState(false),[costFrom,setCostFrom]=useState(""),[costTo,setCostTo]=useState("");
  const [editing,setEditing]=useState(null),[completing,setCompleting]=useState(null);
  const empty={machine_id:"",title:"",frequency:"Monthly",due_date:new Date().toISOString().slice(0,10),assigned_to:"",requires_safety_permit:false};
  const [form,setForm]=useState(empty),[completion,setCompletion]=useState({summary:"",readings:"",notes:""});

  const load=useCallback(async()=>{
    setLoading(true);setError("");
    const {data:auth}=await supabase.auth.getUser();setUserId(auth.user?.id||"");
    if(auth.user){const dueResult=await supabase.rpc("refresh_pm_due_notifications");if(dueResult.error)setError(dueResult.error.message);else if(Number(dueResult.data||0)>0)setNotice(`${dueResult.data} new preventive-maintenance due alert(s) added to your notifications.`);const generation=await supabase.rpc("generate_due_pm_work_orders");if(generation.error)setError(generation.error.message);else if(Number(generation.data?.created||0)>0)setNotice(`${generation.data.created} due PM work order(s) generated and sent into Pending approval.`);}
    const [f,m,p,pm,h,roles,costs]=await Promise.all([
      supabase.from("factories").select("id,code,name").eq("active",true).order("name"),
      supabase.from("machines").select("id,factory_id,machine_code,name,active").eq("active",true).order("machine_code"),
      supabase.from("role_permissions").select("action_key,allowed").eq("role",role).eq("module_key","pm"),
      supabase.from("preventive_maintenance").select("*").order("due_date"),
      supabase.from("preventive_maintenance_history").select("*").order("performed_at",{ascending:false}).limit(500),
      supabase.from("user_factory_roles").select("user_id,factory_id").eq("role","Maintenance Engineer").eq("active",true),
      supabase.from("machine_maintenance_cost_report").select("*").order("created_at",{ascending:false}).limit(5000),
    ]);
    const failed=[f,m,p,pm,h,roles,costs].find(x=>x.error);
    if(failed)setError(failed.error.message);
    setFactories(f.data||[]);setMachines(m.data||[]);setRows(pm.data||[]);setHistory(h.data||[]);setCostRows(costs.data||[]);
    const perms=Object.fromEntries((p.data||[]).map(x=>[x.action_key,x.allowed]));
    setPermissions({view:role==="Super Admin"||!!perms.view,create:role==="Super Admin"||!!perms.create,edit:role==="Super Admin"||!!perms.edit,export:role==="Super Admin"||!!perms.export});
    const activeFactoryIds=new Set((f.data||[]).map(x=>x.id));
    const assignments=(roles.data||[]).filter(x=>activeFactoryIds.has(x.factory_id));
    const ids=[...new Set(assignments.map(x=>x.user_id))];
    if(ids.length){
      const {data:people,error:peopleError}=await supabase.from("profiles").select("id,full_name,email").in("id",ids);
      if(peopleError)setError(peopleError.message);
      const byId=Object.fromEntries((people||[]).map(x=>[x.id,x]));
      setEngineers(assignments.map(x=>({...x,...byId[x.user_id]})).filter(x=>x.full_name||x.email));
    } else setEngineers([]);
    setLoading(false);
  },[role]);

  useEffect(()=>{load();},[load]);
  useEffect(()=>{if(factoryScope!=="ALL")setFactoryId(factoryScope);},[factoryScope]);
  const scopedFactories=factories.filter(x=>factoryScope==="ALL"||x.id===factoryScope);
  const scopedRows=useMemo(()=>rows.filter(x=>(factoryScope==="ALL"||x.factory_id===factoryScope)&&(!factoryId||x.factory_id===factoryId)),[rows,factoryScope,factoryId]);
  const machineById=useMemo(()=>Object.fromEntries(machines.map(x=>[x.id,x])),[machines]);
  const engineerById=useMemo(()=>Object.fromEntries(engineers.map(x=>[x.user_id,x])),[engineers]);
  const factoryById=useMemo(()=>Object.fromEntries(factories.map(x=>[x.id,x])),[factories]);
  const today=new Date().toISOString().slice(0,10);
  const overdue=scopedRows.filter(x=>x.active&&x.due_date<today).length;
  const dueSoon=scopedRows.filter(x=>x.active&&x.due_date>=today&&x.due_date<new Date(Date.now()+7*86400000).toISOString().slice(0,10)).length;
  const openForm=(row=null)=>{
    setEditing(row);
    setForm(row?{machine_id:row.machine_id,title:row.title,frequency:row.frequency,due_date:row.due_date,assigned_to:row.assigned_to||"",requires_safety_permit:!!row.requires_safety_permit}:{...empty,machine_id:machines.find(x=>x.factory_id===factoryId)?.id||""});
  };
  const save=async e=>{
    e.preventDefault();if(saving)return;
    setSaving(true);setError("");setNotice("");
    const args={p_title:form.title,p_frequency:form.frequency,p_due_date:form.due_date,p_assigned_to:form.assigned_to||null,p_requires_safety_permit:!!form.requires_safety_permit};
    const result=editing
      ? await supabase.rpc("update_preventive_maintenance_v2",{p_schedule_id:editing.id,...args})
      : await supabase.rpc("create_preventive_maintenance_v2",{p_factory_id:factoryId,p_machine_id:form.machine_id,...args});
    if(result.error)setError(result.error.message);
    else{setNotice(editing?"PM schedule updated.":"PM schedule created and assignment notification sent.");setEditing(null);setForm(empty);await load();}
    setSaving(false);
  };
  const toggleSchedule=async row=>{if(saving)return;setSaving(true);setError("");setNotice("");const nextActive=!row.active;const {data,error:toggleError}=await supabase.from("preventive_maintenance").update({active:nextActive}).eq("id",row.id).select("id").maybeSingle();if(toggleError)setError(toggleError.message);else if(!data)setError("Schedule status was not changed. Check your edit permission.");else{setNotice(nextActive?"PM schedule reactivated.":"PM schedule deactivated; completion history is retained.");await load();}setSaving(false);};
  const complete=async e=>{
    e.preventDefault();if(!completing||saving)return;
    setSaving(true);setError("");setNotice("");
    const readings={summary:completion.summary.trim(),readings:completion.readings.trim()};
    const {error:actionError}=await supabase.rpc("complete_preventive_maintenance",{p_schedule_id:completing.id,p_readings:readings,p_notes:completion.notes.trim()||null});
    if(actionError)setError(actionError.message);
    else{setNotice("Maintenance completion recorded. A permanent history entry was saved and the next due date was calculated.");setCompleting(null);setCompletion({summary:"",readings:"",notes:""});await load();}
    setSaving(false);
  };
  const scopedCosts=useMemo(()=>costRows.filter(x=>(factoryScope==="ALL"||x.factory_id===factoryScope)&&(!factoryId||x.factory_id===factoryId)&&(!costFrom||String(x.created_at).slice(0,10)>=costFrom)&&(!costTo||String(x.created_at).slice(0,10)<=costTo)),[costRows,factoryScope,factoryId,costFrom,costTo]);
  const totalMaterialCost=scopedCosts.reduce((sum,x)=>sum+Number(x.actual_material_cost_pkr||0),0);
  const totalLaborHours=scopedCosts.reduce((sum,x)=>sum+Number(x.labor_hours||0),0);
  const totalDowntime=scopedCosts.reduce((sum,x)=>sum+Number(x.downtime_hours||0),0);
  const exportCostCSV=()=>{
    const data=scopedCosts.map(x=>({Factory:factoryById[x.factory_id]?.name||"",Machine:machineById[x.machine_id]?.machine_code||"",MachineName:machineById[x.machine_id]?.name||"",WorkOrder:x.complaint_no,Title:x.title,WorkType:x.work_type,Status:x.status,Date:x.created_at,MaterialCostPKR:x.actual_material_cost_pkr,LaborHours:x.labor_hours,DowntimeHours:x.downtime_hours,EstimatedCostPKR:x.estimated_cost_pkr}));
    const keys=Object.keys(data[0]||{Factory:"",Machine:"",WorkOrder:"",MaterialCostPKR:"",LaborHours:"",DowntimeHours:""});
    const csv=[keys.join(","),...data.map(row=>keys.map(k=>'"'+String(row[k]??"").replaceAll('"','""')+'"').join(","))].join("\n");
    const url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));const a=document.createElement("a");a.href=url;a.download="machine-maintenance-cost-report.csv";a.click();URL.revokeObjectURL(url);
  };
  const exportCSV=()=>{
    const data=scopedRows.map(x=>({Factory:factoryById[x.factory_id]?.name||"",Machine:machineById[x.machine_id]?.machine_code||"",MachineName:machineById[x.machine_id]?.name||"",Task:x.title,Frequency:x.frequency,DueDate:x.due_date,AssignedEngineer:engineerById[x.assigned_to]?.full_name||"",LastCompleted:x.completed_at||""}));
    const keys=Object.keys(data[0]||{Factory:"",Machine:"",Task:"",Frequency:"",DueDate:""});
    const csv=[keys.join(","),...data.map(row=>keys.map(k=>'"'+String(row[k]??"").replaceAll('"','""')+'"').join(","))].join("\n");
    const url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));const a=document.createElement("a");a.href=url;a.download="preventive-maintenance-register.csv";a.click();URL.revokeObjectURL(url);
  };

  if(!permissions.view&&!loading)return <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">Preventive maintenance view permission is not enabled for your role.</div>;
  return <div className="space-y-4">
    <header className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-lg font-bold">Preventive Maintenance</h2><p className="text-xs text-slate-500">Recurring machine service plans, assignments, completion readings and permanent history.</p></div><div className="flex gap-2"><button onClick={load} className="rounded-lg border px-3 py-2 text-sm">Refresh</button>{permissions.create&&<button onClick={async()=>{setSaving(true);const r=await supabase.rpc("generate_due_pm_work_orders");if(r.error)setError(r.error.message);else setNotice(`${r.data?.created||0} due PM work order(s) generated. ${r.data?.already_generated||0} already existed; ${r.data?.skipped||0} skipped. ${r.data?.message||""}`);await load();setSaving(false);}} disabled={saving} className="rounded-lg bg-indigo-700 px-3 py-2 text-sm text-white">{saving?"Generating…":"Generate due work orders"}</button>}{permissions.export&&<button onClick={exportCSV} className="rounded-lg border px-3 py-2 text-sm">Export CSV / Excel</button>}</div></header>
    {error&&<div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{error}</div>}{notice&&<div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</div>}
    <div className="grid gap-3 sm:grid-cols-3"><div className="rounded-xl border bg-white p-4"><div className="text-xs text-slate-500">Active schedules</div><div className="text-2xl font-bold">{scopedRows.filter(x=>x.active).length}</div></div><div className="rounded-xl border bg-white p-4"><div className="text-xs text-slate-500">Overdue</div><div className="text-2xl font-bold text-rose-700">{overdue}</div></div><div className="rounded-xl border bg-white p-4"><div className="text-xs text-slate-500">Due within 7 days</div><div className="text-2xl font-bold text-amber-700">{dueSoon}</div></div></div>
    <div className="flex flex-wrap items-center gap-2"><select className={input+" max-w-xs"} value={factoryId} onChange={e=>setFactoryId(e.target.value)}><option value="">All accessible factories</option>{scopedFactories.map(f=><option key={f.id} value={f.id}>{f.code} — {f.name}</option>)}</select><button onClick={()=>setShowHistory(x=>!x)} className="rounded-lg border px-3 py-2 text-sm">{showHistory?"Hide":"Show"} completion history ({history.filter(x=>factoryScope==="ALL"||x.factory_id===factoryScope).filter(x=>!factoryId||x.factory_id===factoryId).length})</button><button onClick={()=>setShowCosts(x=>!x)} className="rounded-lg border px-3 py-2 text-sm">{showCosts?"Hide":"Show"} machine cost report</button></div>
    {(permissions.create || (editing && permissions.edit))&&<form onSubmit={save} className="rounded-xl border bg-white p-4 shadow-sm space-y-3"><h3 className="font-semibold">{editing?"Edit PM schedule":"Create PM schedule"}</h3><div className="grid gap-3 md:grid-cols-2 xl:grid-cols-5">
      <select required className={input} value={form.machine_id} onChange={e=>setForm({...form,machine_id:e.target.value})} disabled={!!editing}><option value="">Select machine</option>{machines.filter(m=>m.factory_id===factoryId).map(m=><option key={m.id} value={m.id}>{m.machine_code} — {m.name}</option>)}</select>
      <input required className={input} placeholder="Maintenance task / checklist title" value={form.title} onChange={e=>setForm({...form,title:e.target.value})}/>
      <select className={input} value={form.frequency} onChange={e=>setForm({...form,frequency:e.target.value})}>{FREQUENCIES.map(x=><option key={x}>{x}</option>)}</select>
      <input required type="date" className={input} value={form.due_date} onChange={e=>setForm({...form,due_date:e.target.value})}/>
      <select className={input} value={form.assigned_to} onChange={e=>setForm({...form,assigned_to:e.target.value})}><option value="">Unassigned</option>{engineers.filter(x=>x.factory_id===factoryId).map(x=><option key={x.user_id} value={x.user_id}>{x.full_name||x.email}</option>)}</select>
    </div><label className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900"><input type="checkbox" checked={!!form.requires_safety_permit} onChange={e=>setForm({...form,requires_safety_permit:e.target.checked})}/> This PM task requires a safety permit / clearance before work starts</label><div className="flex gap-2"><button disabled={saving||!factoryId||!form.machine_id} className={button}>{editing?"Save schedule":"Create schedule"}</button>{editing&&<button type="button" onClick={()=>{setEditing(null);setForm(empty);}} className="rounded-lg border px-4 py-2 text-sm">Cancel</button>}</div></form>}
    <section className="overflow-x-auto rounded-xl border bg-white shadow-sm"><div className="border-b p-4"><h3 className="font-semibold">Maintenance calendar / due register</h3></div>{loading?<p className="p-4 text-sm text-slate-500">Loading schedules…</p>:<table className="w-full text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="p-3">Factory / Machine</th><th className="p-3">Task</th><th className="p-3">Frequency</th><th className="p-3">Due date</th><th className="p-3">Assigned</th><th className="p-3">Status</th><th className="p-3">Actions</th></tr></thead><tbody className="divide-y">{scopedRows.map(row=>{const m=machineById[row.machine_id],late=row.due_date<today;return <tr key={row.id}><td className="p-3"><div className="font-medium">{factoryById[row.factory_id]?.name||"Factory"}</div><div className="text-xs text-slate-500">{m?.machine_code} — {m?.name}</div></td><td className="p-3">{row.title}</td><td className="p-3">{row.frequency}</td><td className="p-3 whitespace-nowrap">{dateText(row.due_date)}</td><td className="p-3">{engineerById[row.assigned_to]?.full_name||"Unassigned"}</td><td className="p-3"><span className={"rounded-full px-2 py-1 text-xs "+(late?"bg-rose-100 text-rose-800":"bg-emerald-100 text-emerald-800")}>{!row.active?"Inactive":late?"Overdue":row.due_date===today?"Due today":"Scheduled"}</span></td><td className="p-3"><div className="flex flex-wrap gap-1">{permissions.edit&&<><button onClick={()=>openForm(row)} className="rounded border px-2 py-1 text-xs">Edit</button><button disabled={saving} onClick={()=>toggleSchedule(row)} className="rounded border px-2 py-1 text-xs">{row.active?"Deactivate":"Reactivate"}</button></>}{row.active&&(row.assigned_to===userId||permissions.edit)&&<button onClick={()=>{setCompleting(row);setCompletion({summary:"",readings:"",notes:""});}} className="rounded bg-slate-900 px-2 py-1 text-xs text-white">Complete</button>}</div></td></tr>})}{!scopedRows.length&&<tr><td colSpan="7" className="p-8 text-center text-slate-500">No preventive maintenance schedules yet.</td></tr>}</tbody></table>}</section>
    {showCosts&&<section className="rounded-xl border bg-white shadow-sm space-y-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2"><div><h3 className="font-semibold">Machine-wise maintenance cost & downtime</h3><p className="text-xs text-slate-500">Actual material cost is calculated from issued stock ledger entries. Labour is shown as hours; no hourly rate is assumed.</p></div><button onClick={exportCostCSV} className="rounded-lg bg-slate-900 px-3 py-2 text-xs text-white">Export cost report CSV</button></div>
      <div className="flex flex-wrap gap-2"><label className="text-xs text-slate-500">From <input type="date" className={input+" ml-1"} value={costFrom} onChange={e=>setCostFrom(e.target.value)}/></label><label className="text-xs text-slate-500">To <input type="date" className={input+" ml-1"} value={costTo} onChange={e=>setCostTo(e.target.value)}/></label><button onClick={()=>{setCostFrom("");setCostTo("");}} className="rounded-lg border px-3 py-2 text-xs">Clear dates</button></div>
      <div className="grid gap-3 sm:grid-cols-3"><div className="rounded-lg border p-3"><div className="text-xs text-slate-500">Actual material cost</div><div className="text-lg font-bold">PKR {totalMaterialCost.toLocaleString("en-PK",{maximumFractionDigits:2})}</div></div><div className="rounded-lg border p-3"><div className="text-xs text-slate-500">Engineer labour hours</div><div className="text-lg font-bold">{totalLaborHours.toFixed(2)} h</div></div><div className="rounded-lg border p-3"><div className="text-xs text-slate-500">Recorded downtime</div><div className="text-lg font-bold">{totalDowntime.toFixed(2)} h</div></div></div>
      <div className="overflow-x-auto"><table className="w-full text-left text-xs"><thead className="bg-slate-50 uppercase text-slate-500"><tr><th className="p-2">Machine</th><th className="p-2">Work order</th><th className="p-2">Type / Status</th><th className="p-2">Material PKR</th><th className="p-2">Labour h</th><th className="p-2">Downtime h</th><th className="p-2">Date</th></tr></thead><tbody className="divide-y">{scopedCosts.map(x=><tr key={x.work_order_id}><td className="p-2">{machineById[x.machine_id]?.machine_code||"—"}<div className="text-slate-500">{machineById[x.machine_id]?.name||""}</div></td><td className="p-2">#{x.complaint_no} — {x.title}</td><td className="p-2">{x.work_type||"—"} / {x.status}</td><td className="p-2">{Number(x.actual_material_cost_pkr||0).toLocaleString("en-PK",{maximumFractionDigits:2})}</td><td className="p-2">{Number(x.labor_hours||0).toFixed(2)}</td><td className="p-2">{Number(x.downtime_hours||0).toFixed(2)}</td><td className="p-2">{dateText(String(x.created_at||"").slice(0,10))}</td></tr>)}{!scopedCosts.length&&<tr><td colSpan="7" className="p-6 text-center text-slate-500">No machine maintenance cost records match the selected filters.</td></tr>}</tbody></table></div>
    </section>}
    {completing&&<form onSubmit={complete} className="rounded-xl border border-indigo-200 bg-indigo-50 p-4 space-y-3"><div className="flex items-center justify-between"><h3 className="font-semibold">Complete: {completing.title}</h3><button type="button" onClick={()=>setCompleting(null)} className="text-sm">Close</button></div><input required className={input} placeholder="Completion summary" value={completion.summary} onChange={e=>setCompletion({...completion,summary:e.target.value})}/><textarea className={input} rows="2" placeholder="Machine readings / checklist observations" value={completion.readings} onChange={e=>setCompletion({...completion,readings:e.target.value})}/><textarea className={input} rows="2" placeholder="Work performed / remarks" value={completion.notes} onChange={e=>setCompletion({...completion,notes:e.target.value})}/><button disabled={saving} className={button}>Save completion and schedule next due date</button></form>}
    {showHistory&&<section className="overflow-x-auto rounded-xl border bg-white shadow-sm"><div className="border-b p-4"><h3 className="font-semibold">Permanent PM completion history</h3></div><table className="w-full text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="p-3">Completed</th><th className="p-3">Factory / Machine</th><th className="p-3">Scheduled due</th><th className="p-3">Next due</th><th className="p-3">Readings / notes</th></tr></thead><tbody className="divide-y">{history.filter(x=>(factoryScope==="ALL"||x.factory_id===factoryScope)&&(!factoryId||x.factory_id===factoryId)).map(x=><tr key={x.id}><td className="p-3 whitespace-nowrap">{new Date(x.performed_at).toLocaleString()}</td><td className="p-3">{factoryById[x.factory_id]?.name||"Factory"}<div className="text-xs text-slate-500">{machineById[x.machine_id]?.machine_code} — {machineById[x.machine_id]?.name}</div></td><td className="p-3">{dateText(x.scheduled_due_date)}</td><td className="p-3">{dateText(x.next_due_date)}</td><td className="p-3">{x.readings?.summary||""} {x.readings?.readings||""} {x.notes||""}</td></tr>)}{!history.length&&<tr><td colSpan="5" className="p-6 text-center text-slate-500">No PM completion history.</td></tr>}</tbody></table></section>}
  </div>;
}
