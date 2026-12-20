import React, { useCallback, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';

const input = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm';
const primary = 'rounded-lg bg-slate-900 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50';
const roles = ['Central Management','Factory Manager','Department Manager','Maintenance Manager','Maintenance Engineer','Store Incharge','Purchase Officer','Safety Officer','Management Viewer'];

export default function UserManagement({ role = 'Management Viewer' }) {
  const allowed = role === 'Super Admin';
  const [users,setUsers]=useState([]),[assignments,setAssignments]=useState([]),[factories,setFactories]=useState([]),[departments,setDepartments]=useState([]);
  const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
  const [form,setForm]=useState({email:'',username:'',full_name:'',role:'Maintenance Engineer',factory_id:'',department_id:''});
  const [edit,setEdit]=useState(null),[assign,setAssign]=useState(null),[passwordEdit,setPasswordEdit]=useState(null);

  const load=useCallback(async()=>{
    setLoading(true);setError('');
    const [p,r,f,d]=await Promise.all([
      supabase.from('profiles').select('id,full_name,email,username,active,created_at').order('full_name'),
      supabase.from('user_factory_roles').select('id,user_id,role,factory_id,department_id,active,created_at').order('created_at'),
      supabase.from('factories').select('id,code,name,active').order('name'),
      supabase.from('departments').select('id,factory_id,name,active').order('name')
    ]);
    const failed=[p,r,f,d].find(x=>x.error);
    if(failed){setError(failed.error.message);setLoading(false);return;}
    setUsers(p.data||[]);setAssignments(r.data||[]);setFactories(f.data||[]);setDepartments(d.data||[]);setLoading(false);
  },[]);
  useEffect(()=>{load();},[load]);

  async function invoke(body){
    const {data,error:fnError}=await supabase.functions.invoke('fmms-user-admin',{body});
    if(fnError){
      let detail=fnError.message||'The server rejected the request.';
      try{
        const response=fnError.context;
        if(response&&typeof response.clone==='function'){
          const payload=await response.clone().json();
          detail=payload?.error||payload?.message||detail;
        }else if(response&&typeof response==='object'){
          detail=response.error||response.message||detail;
        }
      }catch{
        try{
          const response=fnError.context;
          if(response&&typeof response.clone==='function'){
            const raw=await response.clone().text();
            if(raw)detail=raw.slice(0,1000);
          }
        }catch{}
      }
      throw new Error(detail);
    }
    if(data?.error) throw new Error(data.error);
    return data;
  }
  async function invite(e){
    e.preventDefault();setBusy(true);setError('');setNotice('');
    try{const result=await invoke({action:'invite',...form,username:form.username.trim()});setNotice(result.message||'Invitation sent.');setForm({email:'',username:'',full_name:'',role:'Maintenance Engineer',factory_id:'',department_id:''});await load();}
    catch(err){setError(err.message||'Could not invite user.');}finally{setBusy(false);}
  }
  async function saveUser(e){
    e.preventDefault();if(!edit)return;setBusy(true);setError('');
    try{const result=await invoke({action:'update_user',user_id:edit.id,full_name:edit.full_name,username:edit.username,active:edit.active});setNotice(result.message);setEdit(null);await load();}
    catch(err){setError(err.message||'Could not update user.');}finally{setBusy(false);}
  }
  async function savePassword(e){
    e.preventDefault();if(!passwordEdit)return;setBusy(true);setError("");setNotice("");
    try{const result=await invoke({action:"set_password",user_id:passwordEdit.id,password:passwordEdit.password});setNotice(result.message);setPasswordEdit(null);}
    catch(err){setError(err.message||"Could not change user password.");}finally{setBusy(false);}
  }
  async function addAssignment(e){
    e.preventDefault();if(!assign)return;setBusy(true);setError('');
    try{const result=await invoke({action:'assign_role',...assign});setNotice(result.message);setAssign(null);await load();}
    catch(err){setError(err.message||'Could not add role.');}finally{setBusy(false);}
  }
  async function toggleAssignment(a){
    setBusy(true);setError('');
    try{const result=await invoke({action:'set_assignment_active',assignment_id:a.id,active:!a.active});setNotice(result.message);await load();}
    catch(err){setError(err.message||'Could not update assignment.');}finally{setBusy(false);}
  }
  if(!allowed)return <div className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">Only the Super Admin can manage application users and role assignments.</div>;
  if(loading)return <div className="rounded-xl border bg-white p-6 text-sm text-slate-500">Loading user directory…</div>;

  return <div className="space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-lg font-bold text-slate-900">User Management</h2><p className="text-sm text-slate-500">Invite users and assign their application role, factory and department.</p></div><button onClick={load} className="rounded-lg border px-3 py-2 text-sm">Refresh</button></div>
    {error&&<div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{error}</div>}
    {notice&&<div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</div>}
    <form onSubmit={invite} className="space-y-3 rounded-xl border bg-white p-4">
      <h3 className="font-semibold">Invite New User</h3>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <input className={input} required type="text" placeholder="Full name" value={form.full_name} onChange={e=>setForm(p=>({...p,full_name:e.target.value}))}/>
        <input className={input} required type="text" minLength={3} maxLength={32} pattern="[A-Za-z0-9._-]+" placeholder="Username (3–32 characters)" value={form.username} onChange={e=>setForm(p=>({...p,username:e.target.value}))}/>
        <input className={input} required type="email" placeholder="Email address" value={form.email} onChange={e=>setForm(p=>({...p,email:e.target.value}))}/>
        <select className={input} value={form.role} onChange={e=>setForm(p=>({...p,role:e.target.value}))}>{roles.map(x=><option key={x}>{x}</option>)}</select>
        <select className={input} required={form.role!=='Central Management'} value={form.factory_id} onChange={e=>setForm(p=>({...p,factory_id:e.target.value,department_id:''}))}><option value="">Select factory{form.role==='Central Management'?' (optional)':''}</option>{factories.filter(f=>f.active).map(f=><option key={f.id} value={f.id}>{f.name} ({f.code})</option>)}</select>
        <select className={input+' md:col-span-2'} value={form.department_id} onChange={e=>setForm(p=>({...p,department_id:e.target.value}))} disabled={!form.factory_id}><option value="">All departments / no department restriction</option>{departments.filter(d=>d.active&&d.factory_id===form.factory_id).map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select>
      </div>
      <p className="text-xs text-slate-500">An invitation email is sent through Supabase Auth. Super Admin assignment is reserved and cannot be granted from this form.</p>
      <button disabled={busy} className={primary}>{busy?'Processing…':'Send Invitation & Assign Access'}</button>
    </form>

    <div className="space-y-3">
      <h3 className="font-semibold text-slate-900">Registered Users ({users.length})</h3>
      {users.length===0&&<div className="rounded-xl border bg-white p-6 text-sm text-slate-500">No user profiles found.</div>}
      {users.map(u=>{
        const own=assignments.filter(a=>a.user_id===u.id);
        return <section key={u.id} className="rounded-xl border bg-white p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div><p className="font-semibold text-slate-900">{u.full_name}</p><p className="text-sm text-slate-500">{u.email} · Username: {u.username||"Not set"}</p><span className={u.active?'mt-1 inline-block rounded-full bg-emerald-50 px-2 py-0.5 text-xs text-emerald-700':'mt-1 inline-block rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-500'}>{u.active?'Active':'Inactive'}</span></div>
            <div className="flex gap-2"><button onClick={()=>setEdit({...u})} className="rounded-lg border px-3 py-1.5 text-xs font-semibold">Edit profile</button><button onClick={()=>setPasswordEdit({id:u.id,name:u.full_name,password:""})} className="rounded-lg border px-3 py-1.5 text-xs font-semibold">Change password</button><button onClick={()=>setAssign({user_id:u.id,role:'Maintenance Engineer',factory_id:'',department_id:''})} className="rounded-lg border px-3 py-1.5 text-xs font-semibold">Add role</button></div>
          </div>
          {passwordEdit?.id===u.id&&<form onSubmit={savePassword} className="mt-3 flex flex-wrap items-center gap-2 rounded-lg bg-amber-50 p-3"><span className="text-xs font-semibold">Set new password for {u.full_name}</span><input className={input+" min-w-48 flex-1"} type="password" required minLength={10} autoComplete="new-password" placeholder="New password (min. 10 characters)" value={passwordEdit.password} onChange={e=>setPasswordEdit(p=>({...p,password:e.target.value}))}/><button className={primary} disabled={busy}>Update password</button><button type="button" onClick={()=>setPasswordEdit(null)} className="rounded-lg border bg-white px-3 py-2 text-sm">Cancel</button></form>}
          {edit?.id===u.id&&<form onSubmit={saveUser} className="mt-3 flex flex-wrap items-center gap-2 rounded-lg bg-slate-50 p-3"><input className={input+' min-w-48 flex-1'} required value={edit.full_name} onChange={e=>setEdit(p=>({...p,full_name:e.target.value}))}/><input className={input+" min-w-40 flex-1"} required minLength={3} maxLength={32} pattern="[A-Za-z0-9._-]+" placeholder="Username" value={edit.username||""} onChange={e=>setEdit(p=>({...p,username:e.target.value}))}/><label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={edit.active} onChange={e=>setEdit(p=>({...p,active:e.target.checked}))}/> Active</label><button className={primary} disabled={busy}>Save</button><button type="button" onClick={()=>setEdit(null)} className="rounded-lg border px-3 py-2 text-sm">Cancel</button></form>}
          {assign?.user_id===u.id&&<form onSubmit={addAssignment} className="mt-3 grid grid-cols-1 gap-2 rounded-lg bg-slate-50 p-3 md:grid-cols-4">
            <select className={input} value={assign.role} onChange={e=>setAssign(p=>({...p,role:e.target.value}))}>{roles.map(x=><option key={x}>{x}</option>)}</select>
            <select className={input} required={assign.role!=='Central Management'} value={assign.factory_id} onChange={e=>setAssign(p=>({...p,factory_id:e.target.value,department_id:''}))}><option value="">Select factory</option>{factories.filter(f=>f.active).map(f=><option key={f.id} value={f.id}>{f.name}</option>)}</select>
            <select className={input} value={assign.department_id} disabled={!assign.factory_id} onChange={e=>setAssign(p=>({...p,department_id:e.target.value}))}><option value="">All departments</option>{departments.filter(d=>d.active&&d.factory_id===assign.factory_id).map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select>
            <div className="flex gap-2"><button className={primary} disabled={busy}>Assign</button><button type="button" onClick={()=>setAssign(null)} className="rounded-lg border px-3 py-2 text-sm">Cancel</button></div>
          </form>}
          <div className="mt-3 space-y-2">{own.length===0?<p className="text-xs text-amber-700">No role assignment recorded.</p>:own.map(a=><div key={a.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-100 p-2.5 text-xs">
            <div><span className="font-semibold text-slate-800">{a.role}</span><span className="text-slate-500"> · {factories.find(f=>f.id===a.factory_id)?.name|| (a.role==='Super Admin'?'All factories':'Unassigned factory')} · {departments.find(d=>d.id===a.department_id)?.name||'All departments'}</span><span className={a.active?'ml-2 text-emerald-700':'ml-2 text-slate-400'}>{a.active?'Active':'Inactive'}</span></div>
            {a.role!=='Super Admin'&&<button disabled={busy} onClick={()=>toggleAssignment(a)} className="rounded border px-2 py-1 font-semibold">{a.active?'Deactivate':'Reactivate'}</button>}
          </div>)}</div>
        </section>;
      })}
    </div>
  </div>;
}
