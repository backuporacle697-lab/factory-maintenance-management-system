import React, { useCallback, useEffect, useState } from "react";
import { supabase } from "../lib/supabase";

const TYPES = [
  { key: "category", label: "Complaint categories", hint: "Electrical, Mechanical, Pneumatic…" },
  { key: "priority", label: "Complaint priorities", hint: "Low, Normal, High, Emergency…" },
  { key: "work_type", label: "Maintenance work types", hint: "Breakdown, Corrective, Preventive…" },
];

export default function MaintenanceMasterSettings({ role }) {
  const [rows, setRows] = useState([]);
  const [type, setType] = useState("category");
  const [value, setValue] = useState("");
  const [editingId, setEditingId] = useState(null);
  const [editingValue, setEditingValue] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const isAdmin = role === "Super Admin";

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    const { data, error: queryError } = await supabase
      .from("maintenance_master_options")
      .select("id,option_type,option_value,sort_order,active,created_at")
      .order("option_type").order("sort_order").order("option_value");
    if (queryError) setError(queryError.message);
    setRows(data || []);
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const addOption = async (event) => {
    event.preventDefault();
    if (!isAdmin || !value.trim()) return;
    setSaving(true); setError(""); setMessage("");
    const { data: userData } = await supabase.auth.getUser();
    const { error: insertError } = await supabase.from("maintenance_master_options").insert({
      option_type: type, option_value: value.trim(),
      sort_order: rows.filter((r) => r.option_type === type).length * 10 + 10,
      created_by: userData.user?.id,
    });
    if (insertError) setError(insertError.message);
    else { setValue(""); setMessage("Master option added."); await load(); }
    setSaving(false);
  };

  const saveEdit = async (id) => {
    if (!isAdmin || !editingValue.trim()) return;
    setSaving(true); setError(""); setMessage("");
    const { error: updateError } = await supabase.from("maintenance_master_options")
      .update({ option_value: editingValue.trim(), updated_at: new Date().toISOString() }).eq("id", id);
    if (updateError) setError(updateError.message);
    else { setEditingId(null); setEditingValue(""); setMessage("Master option updated."); await load(); }
    setSaving(false);
  };

  const toggleActive = async (row) => {
    if (!isAdmin) return;
    setSaving(true); setError(""); setMessage("");
    const { error: updateError } = await supabase.from("maintenance_master_options")
      .update({ active: !row.active, updated_at: new Date().toISOString() }).eq("id", row.id);
    if (updateError) setError(updateError.message);
    else { setMessage(row.active ? "Option deactivated. Existing work-order text is unchanged." : "Option activated."); await load(); }
    setSaving(false);
  };

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
      <div>
        <h3 className="font-bold text-slate-900">Maintenance Master Settings</h3>
        <p className="mt-1 text-xs text-slate-500">Configure complaint categories, priorities and maintenance work types. Changes are stored in Supabase and audit-logged.</p>
      </div>
      {error && <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{error}</div>}
      {message && <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{message}</div>}
      {isAdmin ? (
        <form onSubmit={addOption} className="grid grid-cols-1 gap-2 md:grid-cols-[1fr_2fr_auto]">
          <select value={type} onChange={(e) => setType(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm">
            {TYPES.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
          </select>
          <input value={value} onChange={(e) => setValue(e.target.value)} maxLength={80} required placeholder={TYPES.find((t) => t.key === type)?.hint} className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          <button disabled={saving || !value.trim()} className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">{saving ? "Saving…" : "Add option"}</button>
        </form>
      ) : <p className="rounded-lg bg-slate-50 p-3 text-xs text-slate-600">View only. Only the Super Admin can change these global master settings.</p>}
      {loading ? <p className="text-sm text-slate-500">Loading master settings…</p> : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          {TYPES.map((group) => {
            const items = rows.filter((r) => r.option_type === group.key);
            return <div key={group.key} className="rounded-lg border border-slate-200 p-3">
              <div className="mb-2 flex items-center justify-between"><h4 className="text-sm font-semibold text-slate-800">{group.label}</h4><span className="text-xs text-slate-400">{items.filter((r) => r.active).length} active</span></div>
              <div className="space-y-2">
                {items.map((item) => <div key={item.id} className={`flex items-center gap-2 rounded-lg border p-2 ${item.active ? "border-slate-100" : "border-dashed border-slate-200 bg-slate-50 opacity-70"}`}>
                  {editingId === item.id ? <input autoFocus value={editingValue} onChange={(e) => setEditingValue(e.target.value)} maxLength={80} className="min-w-0 flex-1 rounded border px-2 py-1 text-sm" /> : <span className="min-w-0 flex-1 truncate text-sm">{item.option_value}</span>}
                  {isAdmin && (editingId === item.id ? <>
                    <button type="button" disabled={saving} onClick={() => saveEdit(item.id)} className="text-xs font-medium text-blue-700">Save</button>
                    <button type="button" onClick={() => setEditingId(null)} className="text-xs text-slate-500">Cancel</button>
                  </> : <>
                    <button type="button" disabled={saving} onClick={() => { setEditingId(item.id); setEditingValue(item.option_value); }} className="text-xs text-blue-700">Edit</button>
                    <button type="button" disabled={saving} onClick={() => toggleActive(item)} className={`text-xs ${item.active ? "text-rose-700" : "text-emerald-700"}`}>{item.active ? "Disable" : "Enable"}</button>
                  </>)}
                  {!item.active && <span className="text-[10px] text-slate-400">Inactive</span>}
                </div>)}
                {items.length === 0 && <p className="py-3 text-xs text-slate-400">No options configured.</p>}
              </div>
            </div>;
          })}
        </div>
      )}
      <p className="text-[11px] text-slate-500">Options are deactivated rather than deleted, preserving historical work-order values. Duplicate values within the same list are prevented by the database.</p>
    </section>
  );
}
