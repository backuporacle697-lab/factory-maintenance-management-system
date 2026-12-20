import React,{useCallback,useEffect,useState} from "react";
import {supabase} from "../lib/supabase";
export default function Notifications({factoryScope="ALL"}){
 const [rows,setRows]=useState([]),[loading,setLoading]=useState(true),[error,setError]=useState("");
 const load=useCallback(async()=>{
  setLoading(true);setError("");
  let query=supabase.from("notifications").select("id,factory_id,title,body,read_at,created_at").order("created_at",{ascending:false}).limit(300);
  if(factoryScope!=="ALL")query=query.or("factory_id.is.null,factory_id.eq."+factoryScope);
  const {data,error:e}=await query;if(e)setError(e.message);setRows(data||[]);setLoading(false);
 },[factoryScope]);
 useEffect(()=>{load();},[load]);
 const markRead=async id=>{const {error:e}=await supabase.from("notifications").update({read_at:new Date().toISOString()}).eq("id",id);if(e)setError(e.message);else setRows(old=>old.map(x=>x.id===id?{...x,read_at:new Date().toISOString()}:x));};
 const markAll=async()=>{const ids=rows.filter(x=>!x.read_at).map(x=>x.id);if(!ids.length)return;const {error:e}=await supabase.from("notifications").update({read_at:new Date().toISOString()}).in("id",ids);if(e)setError(e.message);else setRows(old=>old.map(x=>({...x,read_at:x.read_at||new Date().toISOString()})));};
 return <div className="space-y-4"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-lg font-bold">Notifications</h2><p className="text-xs text-slate-500">Your account's live notifications and workflow assignments.</p></div><div className="flex gap-2"><button onClick={load} className="rounded-lg border px-3 py-2 text-sm">Refresh</button><button onClick={markAll} className="rounded-lg bg-slate-900 px-3 py-2 text-sm text-white">Mark all read</button></div></div>{error&&<div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{error}</div>}<section className="overflow-hidden rounded-xl border bg-white shadow-sm">{loading?<p className="p-5 text-sm text-slate-500">Loading notifications…</p>:rows.map(n=><div key={n.id} className={"flex items-start justify-between gap-3 border-b p-4 "+(!n.read_at?"bg-indigo-50/50":"")}><div className="min-w-0"><div className="flex items-center gap-2"><span className="font-semibold text-sm">{n.title}</span>{!n.read_at&&<span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] text-indigo-800">New</span>}</div><p className="mt-1 text-sm text-slate-600">{n.body}</p><p className="mt-1 text-xs text-slate-400">{new Date(n.created_at).toLocaleString()}</p></div>{!n.read_at&&<button onClick={()=>markRead(n.id)} className="shrink-0 text-xs font-medium text-indigo-700">Mark read</button>}</div>)}{!loading&&!rows.length&&<p className="p-8 text-center text-sm text-slate-500">No notifications yet.</p>}</section></div>;
}
