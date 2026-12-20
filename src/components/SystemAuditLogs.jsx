import React,{useCallback,useEffect,useState} from "react";
import {supabase} from "../lib/supabase";
export default function SystemAuditLogs(){
 const [rows,setRows]=useState([]),[modules,setModules]=useState([]),[people,setPeople]=useState({}),[loading,setLoading]=useState(true),[error,setError]=useState("");
 const load=useCallback(async()=>{
  setLoading(true);setError("");
  const [a,m]=await Promise.all([
   supabase.from("audit_logs").select("*").order("created_at",{ascending:false}).limit(500),
   supabase.from("module_audit").select("*").order("changed_at",{ascending:false}).limit(200)
  ]);
  const bad=[a,m].find(x=>x.error);if(bad)setError(bad.error.message);
  setRows(a.data||[]);setModules(m.data||[]);
  const ids=[...new Set((a.data||[]).map(x=>x.actor_id).concat((m.data||[]).map(x=>x.changed_by)).filter(Boolean))];
  if(ids.length){const {data:p,error:e}=await supabase.from("profiles").select("id,full_name,email").in("id",ids);if(e)setError(e.message);setPeople(Object.fromEntries((p||[]).map(x=>[x.id,x])));}
  setLoading(false);
 },[]);
 useEffect(()=>{load();},[load]);
 return <section className="rounded-xl border bg-white p-5 shadow-sm space-y-3"><div className="flex items-center justify-between"><div><h3 className="font-bold">Live System Audit Logs</h3><p className="text-xs text-slate-500">Database-recorded actions and Super Admin module changes.</p></div><button onClick={load} className="rounded-lg border px-3 py-2 text-xs">Refresh</button></div>{error&&<p className="rounded bg-rose-50 p-2 text-xs text-rose-800">{error}</p>}{loading?<p className="text-sm text-slate-500">Loading audit trail…</p>:<div className="max-h-96 space-y-2 overflow-y-auto text-xs">{modules.map(x=><div key={"m"+x.id} className="rounded border border-indigo-100 bg-indigo-50/50 p-3"><div className="flex flex-wrap gap-2"><b>MODULE SWITCH</b><span>{x.module_key}</span><span>{x.old_enabled?"Enabled":"Disabled"} → {x.new_enabled?"Enabled":"Disabled"}</span><span className="ml-auto text-slate-500">{new Date(x.changed_at).toLocaleString()}</span></div><div className="mt-1 text-slate-600">Changed by {people[x.changed_by]?.full_name||people[x.changed_by]?.email||"System"}</div></div>)}{rows.map(x=><div key={x.id} className="rounded border bg-slate-50 p-3"><div className="flex flex-wrap gap-2"><b>{x.action}</b><span>{x.entity_type}</span><span className="ml-auto text-slate-500">{new Date(x.created_at).toLocaleString()}</span></div><div className="mt-1 text-slate-600">By {people[x.actor_id]?.full_name||people[x.actor_id]?.email||"System"} · Factory {x.factory_id||"Global"}</div><pre className="mt-1 whitespace-pre-wrap break-words text-[11px] text-slate-500">{JSON.stringify(x.details||{},null,2)}</pre></div>)}{!rows.length&&!modules.length&&<p className="py-5 text-center text-slate-500">No audit records yet.</p>}</div>}</section>;
}
