import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase';

const ROLES = ['Super Admin','Central Management','Factory Manager','Department Manager','Maintenance Manager','Maintenance Engineer','Store Incharge','Purchase Officer','Safety Officer','Management Viewer'];
const ACTIONS = [
  { key: 'view', label: 'View' }, { key: 'create', label: 'Create' },
  { key: 'edit', label: 'Edit' }, { key: 'delete', label: 'Delete' },
  { key: 'approve', label: 'Approve' }, { key: 'close', label: 'Close' },
  { key: 'export', label: 'Export' }, { key: 'record_runtime', label: 'Record runtime' },
];

export default function RolePermissions() {
  const [role,setRole]=useState('Maintenance Engineer');
  const [modules,setModules]=useState([]);
  const [permissions,setPermissions]=useState([]);
  const [loading,setLoading]=useState(true);
  const [saving,setSaving]=useState('');
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');

  const load=useCallback(async()=>{
    setLoading(true);setError('');
    const [m,p]=await Promise.all([
      supabase.from('modules').select('key,label,enabled').order('label'),
      supabase.from('role_permissions').select('id,role,module_key,action_key,allowed').order('module_key')
    ]);
    const failed=[m,p].find(x=>x.error);
    if(failed){setError(failed.error.message);setLoading(false);return;}
    setModules(m.data||[]);setPermissions(p.data||[]);setLoading(false);
  },[]);
  useEffect(()=>{load();},[load]);

  const current = useMemo(()=>permissions.filter(p=>p.role===role),[permissions,role]);
  const valueFor=(moduleKey,actionKey)=>current.find(p=>p.module_key===moduleKey&&p.action_key===actionKey)?.allowed ?? false;

  async function change(moduleKey,actionKey,allowed){
    const key=moduleKey+':'+actionKey;setSaving(key);setError('');setNotice('');
    const {data:{user}}=await supabase.auth.getUser();
    const {error:saveError}=await supabase.from('role_permissions').upsert({
      role,module_key:moduleKey,action_key:actionKey,allowed,updated_by:user?.id||null,updated_at:new Date().toISOString()
    },{onConflict:'role,module_key,action_key'});
    if(saveError){setError(saveError.message);setSaving('');return;}
    const {error:auditError}=await supabase.from('audit_logs').insert({
      actor_id:user?.id,action:'ROLE_PERMISSION_CHANGED',entity_type:'role_permission',
      details:{role,module_key:moduleKey,action_key:actionKey,allowed}
    });
    if(auditError){setError('Permission saved, but audit log could not be written: '+auditError.message);}
    else setNotice('Permission updated and audit logged.');
    await load();setSaving('');
  }

  if(loading)return <div className="rounded-xl border bg-white p-5 text-sm text-slate-500">Loading role permissions…</div>;
  return <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h3 className="font-bold text-slate-900">Role Permission Matrix</h3><p className="text-xs text-slate-500">Configure actions by role. Changes are stored in Supabase and enforced by database policies for supported operations.</p></div>
      <button onClick={load} className="rounded-lg border px-3 py-2 text-xs font-semibold">Refresh</button>
    </div>
    {error&&<div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{error}</div>}
    {notice&&<div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</div>}
    <div className="max-w-sm"><label className="mb-1 block text-xs font-semibold text-slate-600">Select role</label><select value={role} onChange={e=>setRole(e.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">{ROLES.map(r=><option key={r}>{r}</option>)}</select></div>
    {role==='Super Admin'&&<p className="rounded-lg bg-amber-50 p-3 text-xs text-amber-800">Super Admin retains unrestricted system access. These settings do not remove the Super Admin's mandatory administrative rights.</p>}
    <div className="overflow-x-auto rounded-lg border border-slate-200">
      <table className="w-full min-w-[760px] text-left text-xs">
        <thead className="bg-slate-50 text-slate-600"><tr><th className="p-3 font-semibold">Module</th>{ACTIONS.map(a=><th key={a.key} className="p-3 text-center font-semibold">{a.label}</th>)}</tr></thead>
        <tbody>{modules.filter(m=>m.key!=='admin'&&m.key!=='users').map(m=><tr key={m.key} className="border-t border-slate-100">
          <td className="p-3"><span className="font-semibold text-slate-800">{m.label}</span><span className={m.enabled?'ml-2 text-emerald-700':'ml-2 text-slate-400'}>{m.enabled?'Enabled':'Disabled'}</span></td>
          {ACTIONS.map(a=>{const checked=valueFor(m.key,a.key);const key=m.key+':'+a.key;return <td key={a.key} className="p-3 text-center"><input aria-label={role+' '+m.label+' '+a.label} type="checkbox" checked={checked} disabled={saving===key||role==='Super Admin'} onChange={e=>change(m.key,a.key,e.target.checked)} className="h-4 w-4 accent-slate-900"/></td>;})}
        </tr>)}</tbody>
      </table>
    </div>
    <p className="text-xs text-slate-500">Factory and department scope is still applied separately to each user's assignment. Module activation remains controlled only by Super Admin.</p>
  </section>;
}
