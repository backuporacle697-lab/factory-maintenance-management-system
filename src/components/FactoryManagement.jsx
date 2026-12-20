import React, { useCallback, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';

const inputClass = 'w-full rounded-lg border border-slate-300 px-3 py-2 text-sm';
const buttonClass = 'rounded-lg bg-slate-900 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50';

export default function FactoryManagement({ role = 'Management Viewer' }) {
  const isSuperAdmin = role === 'Super Admin';
  const canManageDepartments = isSuperAdmin || role === 'Factory Manager';
  const [factories, setFactories] = useState([]);
  const [departments, setDepartments] = useState({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [expanded, setExpanded] = useState({});
  const [factoryForm, setFactoryForm] = useState({ code: '', name: '', complaint_prefix: '' });
  const [departmentForms, setDepartmentForms] = useState({});
  const [editingFactory, setEditingFactory] = useState(null);
  const [editingDepartment, setEditingDepartment] = useState(null);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    const { data: factoryRows, error: factoryError } = await supabase.from('factories').select('id,code,name,complaint_prefix,active,created_at').order('name');
    if (factoryError) { setError(factoryError.message); setLoading(false); return; }
    const { data: departmentRows, error: departmentError } = await supabase.from('departments').select('id,factory_id,name,can_raise_complaints,active').order('name');
    if (departmentError) { setError(departmentError.message); setLoading(false); return; }
    setFactories(factoryRows || []);
    setDepartments((departmentRows || []).reduce((acc, row) => { (acc[row.factory_id] ||= []).push(row); return acc; }, {}));
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  async function createFactory(e) {
    e.preventDefault(); if (!isSuperAdmin) return;
    setSaving(true); setError(''); setNotice('');
    const code = factoryForm.code.trim().toUpperCase();
    const { data: created, error: saveError } = await supabase.from('factories').insert({
      code, name: factoryForm.name.trim(),
      complaint_prefix: (factoryForm.complaint_prefix.trim() || code + '-MNT').toUpperCase(),
    }).select('id').single();
    setSaving(false);
    if (saveError) { setError(saveError.message); return; }
    setFactoryForm({ code: '', name: '', complaint_prefix: '' });
    setNotice('Factory created. Add its departments below.'); await load();
  }

  async function saveFactory(e) {
    e.preventDefault(); if (!isSuperAdmin || !editingFactory) return;
    setSaving(true); setError('');
    const { data: updated, error: saveError } = await supabase.from('factories').update({
      code: editingFactory.code.trim().toUpperCase(), name: editingFactory.name.trim(),
      complaint_prefix: editingFactory.complaint_prefix.trim().toUpperCase(), active: editingFactory.active,
    }).eq('id', editingFactory.id).select('id').maybeSingle();
    setSaving(false);
    if (saveError) { setError(saveError.message); return; }
    if (!updated) { setError('No factory record was changed. Check your access permissions.'); return; }
    setEditingFactory(null); setNotice('Factory details updated.'); await load();
  }

  async function addDepartment(factoryId) {
    const form = departmentForms[factoryId] || {};
    if (!form.name?.trim()) return;
    setSaving(true); setError(''); setNotice('');
    const { data: created, error: saveError } = await supabase.from('departments').insert({
      factory_id: factoryId, name: form.name.trim(), can_raise_complaints: Boolean(form.can_raise_complaints),
    }).select('id').single();
    setSaving(false);
    if (saveError) { setError(saveError.message); return; }
    setDepartmentForms(p => ({ ...p, [factoryId]: { name: '', can_raise_complaints: false } }));
    setNotice('Department added.'); await load();
  }

  async function saveDepartment(e) {
    e.preventDefault(); if (!editingDepartment) return;
    setSaving(true); setError('');
    const { data: updated, error: saveError } = await supabase.from('departments').update({
      name: editingDepartment.name.trim(), can_raise_complaints: editingDepartment.can_raise_complaints,
      active: editingDepartment.active,
    }).eq('id', editingDepartment.id).select('id').maybeSingle();
    setSaving(false);
    if (saveError) { setError(saveError.message); return; }
    if (!updated) { setError('No department record was changed. Check your department access.'); return; }
    setEditingDepartment(null); setNotice('Department updated.'); await load();
  }

  async function toggleFactory(factory) {
    if (!isSuperAdmin) return;
    const { data: updated, error: saveError } = await supabase.from('factories').update({ active: !factory.active }).eq('id', factory.id).select('id').maybeSingle();
    if (saveError) { setError(saveError.message); return; }
    if (!updated) { setError('Factory status was not changed.'); return; }
    setNotice(factory.active ? 'Factory deactivated. Historical records are retained.' : 'Factory reactivated.'); await load();
  }

  async function toggleDepartment(department) {
    const { data: updated, error: saveError } = await supabase.from('departments').update({ active: !department.active }).eq('id', department.id).select('id').maybeSingle();
    if (saveError) { setError(saveError.message); return; }
    if (!updated) { setError('Department status was not changed. Check your department access.'); return; }
    setNotice(department.active ? 'Department deactivated. Historical records are retained.' : 'Department reactivated.'); await load();
  }

  if (loading) return <div className="rounded-xl border bg-white p-6 text-sm text-slate-500">Loading factories and departments…</div>;

  return <div className="space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h2 className="text-lg font-bold text-slate-900">Factories & Departments</h2><p className="text-sm text-slate-500">Departments are managed inside their parent factory. Changes are saved in Supabase.</p></div>
      <button onClick={load} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium">Refresh</button>
    </div>
    {error && <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{error}</div>}
    {notice && <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</div>}
    {isSuperAdmin && <form onSubmit={createFactory} className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-4">
      <div className="sm:col-span-4"><h3 className="font-semibold text-slate-900">Add Factory</h3></div>
      <input className={inputClass} required maxLength={12} placeholder="Factory code (e.g. FA)" value={factoryForm.code} onChange={e=>setFactoryForm(p=>({...p,code:e.target.value}))}/>
      <input className={inputClass} required placeholder="Factory name" value={factoryForm.name} onChange={e=>setFactoryForm(p=>({...p,name:e.target.value}))}/>
      <input className={inputClass} placeholder="Complaint prefix (auto if blank)" value={factoryForm.complaint_prefix} onChange={e=>setFactoryForm(p=>({...p,complaint_prefix:e.target.value}))}/>
      <button disabled={saving} className={buttonClass}>Add Factory</button>
    </form>}
    {factories.length === 0 && <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">No factories are assigned or created yet. Super Admin can add the first factory above.</div>}
    <div className="space-y-3">
      {factories.map(factory => <section key={factory.id} className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 p-4">
          <button onClick={()=>setExpanded(p=>({...p,[factory.id]:!p[factory.id]}))} className="flex min-w-0 flex-1 items-center gap-3 text-left">
            <span className="rounded-lg bg-indigo-50 p-2 text-indigo-700">🏭</span>
            <span className="min-w-0"><span className="block font-semibold text-slate-900">{factory.name}</span><span className="block text-xs text-slate-500">{factory.code} · Complaint prefix: {factory.complaint_prefix} · {(departments[factory.id] || []).length} departments</span></span>
            <span className={factory.active ? 'rounded-full bg-emerald-50 px-2 py-1 text-xs text-emerald-700' : 'rounded-full bg-slate-100 px-2 py-1 text-xs text-slate-500'}>{factory.active ? 'Active' : 'Inactive'}</span>
          </button>
          <div className="flex flex-wrap gap-2">
            {isSuperAdmin && <button onClick={()=>setEditingFactory({...factory})} className="rounded-lg border px-3 py-1.5 text-xs font-semibold">Edit</button>}
            {isSuperAdmin && <button onClick={()=>toggleFactory(factory)} className="rounded-lg border px-3 py-1.5 text-xs font-semibold">{factory.active ? 'Deactivate' : 'Reactivate'}</button>}
          </div>
        </div>
        {editingFactory?.id === factory.id && <form onSubmit={saveFactory} className="grid grid-cols-1 gap-2 border-t bg-slate-50 p-4 sm:grid-cols-4">
          <input className={inputClass} required value={editingFactory.code} onChange={e=>setEditingFactory(p=>({...p,code:e.target.value}))} aria-label="Factory code"/>
          <input className={inputClass} required value={editingFactory.name} onChange={e=>setEditingFactory(p=>({...p,name:e.target.value}))} aria-label="Factory name"/>
          <input className={inputClass} required value={editingFactory.complaint_prefix} onChange={e=>setEditingFactory(p=>({...p,complaint_prefix:e.target.value}))} aria-label="Complaint prefix"/>
          <div className="flex gap-2"><button className={buttonClass} disabled={saving}>Save</button><button type="button" onClick={()=>setEditingFactory(null)} className="rounded-lg border px-3 py-2 text-sm">Cancel</button></div>
        </form>}
        {expanded[factory.id] && <div className="space-y-3 border-t bg-slate-50/70 p-4">
          <div className="flex items-center justify-between"><h4 className="font-semibold text-slate-800">Departments in {factory.name}</h4><span className="text-xs text-slate-500">Manage each department here</span></div>
          {(departments[factory.id] || []).length === 0 && <p className="text-sm text-slate-500">No departments added to this factory yet.</p>}
          {(departments[factory.id] || []).map(department => <div key={department.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white p-3">
            {canManageDepartments && editingDepartment?.id === department.id ? <form onSubmit={saveDepartment} className="flex w-full flex-wrap items-center gap-2">
              <input className={inputClass + ' min-w-40 flex-1'} required value={editingDepartment.name} onChange={e=>setEditingDepartment(p=>({...p,name:e.target.value}))}/>
              <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={editingDepartment.can_raise_complaints} onChange={e=>setEditingDepartment(p=>({...p,can_raise_complaints:e.target.checked}))}/> Can raise complaints</label>
              <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={editingDepartment.active} onChange={e=>setEditingDepartment(p=>({...p,active:e.target.checked}))}/> Active</label>
              <button className={buttonClass} disabled={saving}>Save</button><button type="button" onClick={()=>setEditingDepartment(null)} className="rounded-lg border px-3 py-2 text-sm">Cancel</button>
            </form> : <>
              <div><p className="font-medium text-slate-800">{department.name}</p><p className="text-xs text-slate-500">{department.can_raise_complaints ? 'Can initiate maintenance complaints' : 'Cannot initiate maintenance complaints'} · {department.active ? 'Active' : 'Inactive'}</p></div>
              {canManageDepartments && <div className="flex gap-2"><button onClick={()=>setEditingDepartment({...department})} className="rounded-lg border px-3 py-1.5 text-xs font-semibold">Edit</button><button onClick={()=>toggleDepartment(department)} className="rounded-lg border px-3 py-1.5 text-xs font-semibold">{department.active ? 'Deactivate' : 'Reactivate'}</button></div>}
            </>}
          </div>)}
          {canManageDepartments && <form onSubmit={e=>{e.preventDefault();addDepartment(factory.id)}} className="grid grid-cols-1 gap-2 rounded-lg border border-dashed border-slate-300 bg-white p-3 sm:grid-cols-[1fr_auto_auto]">
            <input className={inputClass} placeholder="New department name" value={departmentForms[factory.id]?.name || ''} onChange={e=>setDepartmentForms(p=>({...p,[factory.id]:{...p[factory.id],name:e.target.value}}))}/>
            <label className="flex items-center gap-2 text-xs text-slate-600"><input type="checkbox" checked={Boolean(departmentForms[factory.id]?.can_raise_complaints)} onChange={e=>setDepartmentForms(p=>({...p,[factory.id]:{...p[factory.id],can_raise_complaints:e.target.checked}}))}/> Can raise complaints</label>
            <button className={buttonClass} disabled={saving}>Add Department</button>
          </form>}
        </div>}
      </section>)}
    </div>
  </div>;
}
