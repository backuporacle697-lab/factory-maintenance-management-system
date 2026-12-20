import React,{useCallback,useEffect,useState} from "react";
import {supabase} from "../lib/supabase";
export default function EngineerDirectory({factoryScope="ALL"}){
 const [rows,setRows]=useState([]),[loading,setLoading]=useState(true),[error,setError]=useState("");
 const load=useCallback(async()=>{
  setLoading(true);setError("");
  const [r,p,f,d]=await Promise.all([
   supabase.from("user_factory_roles").select("user_id,role,factory_id,department_id,active").eq("active",true).order("role"),
   supabase.from("profiles").select("id,full_name,email,active"),
   supabase.from("factories").select("id,code,name"),
   supabase.from("departments").select("id,factory_id,name")
  ]);
  const bad=[r,p,f,d].find(x=>x.error);if(bad)setError(bad.error.message);
  const profiles=Object.fromEntries((p.data||[]).map(x=>[x.id,x])),factories=Object.fromEntries((f.data||[]).map(x=>[x.id,x])),departments=Object.fromEntries((d.data||[]).map(x=>[x.id,x]));
  setRows((r.data||[]).filter(x=>["Maintenance Engineer","Maintenance Manager","Factory Manager","Department Manager"].includes(x.role)&&(factoryScope==="ALL"||x.factory_id===factoryScope)).map(x=>({...x,person:profiles[x.user_id],factory:factories[x.factory_id],department:departments[x.department_id]})).filter(x=>x.person?.active!==false));
  setLoading(false);
 },[factoryScope]);
 useEffect(()=>{load();},[load]);
 return <div className="space-y-4"><div className="flex items-center justify-between"><div><h2 className="text-lg font-bold">Engineers & Teams</h2><p className="text-xs text-slate-500">Live user assignments by factory and department. Manage accounts and roles in User Management.</p></div><button onClick={load} className="rounded-lg border px-3 py-2 text-sm">Refresh</button></div>{error&&<div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{error}</div>}<section className="overflow-x-auto rounded-xl border bg-white shadow-sm">{loading?<p className="p-4 text-sm text-slate-500">Loading team…</p>:<table className="w-full text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="p-3">Name / Email</th><th className="p-3">Role</th><th className="p-3">Factory</th><th className="p-3">Department</th><th className="p-3">Status</th></tr></thead><tbody className="divide-y">{rows.map((x,i)=><tr key={x.user_id+"-"+x.factory_id+"-"+i}><td className="p-3"><div className="font-medium">{x.person?.full_name||"—"}</div><div className="text-xs text-slate-500">{x.person?.email}</div></td><td className="p-3">{x.role}</td><td className="p-3">{x.factory?.code} — {x.factory?.name}</td><td className="p-3">{x.department?.name||"Factory-wide"}</td><td className="p-3"><span className="rounded-full bg-emerald-100 px-2 py-1 text-xs text-emerald-800">Active</span></td></tr>)}{!rows.length&&<tr><td colSpan="5" className="p-8 text-center text-slate-500">No active maintenance team assignments found.</td></tr>}</tbody></table>}</section></div>;
}
