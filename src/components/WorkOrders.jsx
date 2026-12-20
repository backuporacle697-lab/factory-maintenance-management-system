import React, { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/supabase";

const EMPTY = {
  factory_id: "", department_id: "", machine_id: "", title: "", description: "",
  category: "", priority: "", work_type: "", estimated_cost_pkr: "0",
  target_date: "", is_emergency: false, emergency_authorizer: "", emergency_reason: "",
};

const money = (value) => new Intl.NumberFormat("en-PK", {
  style: "currency", currency: "PKR", maximumFractionDigits: 0,
}).format(Number(value || 0));

export default function WorkOrders({ role, factoryScope = "ALL" }) {
  const [factories, setFactories] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [machines, setMachines] = useState([]);
  const [options, setOptions] = useState({ category: [], priority: [], work_type: [] });
  const [orders, setOrders] = useState([]);
  const [canCreate, setCanCreate] = useState(false);
  const [canApprove, setCanApprove] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [showForm, setShowForm] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    const [f, d, m, o, w, p, a] = await Promise.all([
      supabase.from("factories").select("id,code,name,complaint_prefix,active").eq("active", true).order("name"),
      supabase.from("departments").select("id,factory_id,name,can_raise_complaints,active").eq("active", true).eq("can_raise_complaints", true).order("name"),
      supabase.from("machines").select("id,factory_id,department_id,machine_code,name,active").eq("active", true).order("machine_code"),
      supabase.from("maintenance_master_options").select("option_type,option_value").eq("active", true).order("sort_order").order("option_value"),
      supabase.from("work_orders").select("id,factory_id,complaint_no,department_id,machine_id,title,description,category,priority,work_type,status,is_emergency,emergency_authorizer,emergency_authorized_at,emergency_reason,requested_by,target_date,estimated_cost_pkr,emergency_post_approved,created_at").order("created_at", { ascending: false }).limit(300),
      role === "Super Admin"
        ? Promise.resolve({ data: [{ allowed: true }], error: null })
        : supabase.from("role_permissions").select("allowed").eq("role", role).eq("module_key", "complaints").eq("action_key", "create").eq("allowed", true).limit(1),
      role === "Super Admin"
        ? Promise.resolve({ data: [{ allowed: true }], error: null })
        : supabase.from("role_permissions").select("allowed").eq("role", role).eq("module_key", "complaints").eq("action_key", "approve").eq("allowed", true).limit(1),
    ]);
    const failed = [f, d, m, o, w, p, a].find((x) => x.error);
    if (failed) setError(failed.error.message || "Unable to load work orders. Check your factory and department access.");
    setFactories(f.data || []);
    setDepartments(d.data || []);
    setMachines(m.data || []);
    const nextOptions = { category: [], priority: [], work_type: [] };
    (o.data || []).forEach((row) => { if (nextOptions[row.option_type]) nextOptions[row.option_type].push(row.option_value); });
    setOptions(nextOptions);
    setOrders(w.data || []);
    setCanCreate(role === "Super Admin" || Boolean(p.data?.length));
    setCanApprove(role === "Super Admin" || Boolean(a.data?.length));
    setLoading(false);
  }, [role]);

  useEffect(() => { load(); }, [load]);

  const visibleFactories = useMemo(
    () => factories.filter((f) => factoryScope === "ALL" || f.id === factoryScope),
    [factories, factoryScope]
  );
  const availableDepartments = useMemo(
    () => departments.filter((d) => d.factory_id === form.factory_id),
    [departments, form.factory_id]
  );
  const availableMachines = useMemo(
    () => machines.filter((m) => m.factory_id === form.factory_id &&
      (!m.department_id || m.department_id === form.department_id)),
    [machines, form.factory_id, form.department_id]
  );
  const visibleOrders = useMemo(
    () => orders.filter((wo) => factoryScope === "ALL" || wo.factory_id === factoryScope),
    [orders, factoryScope]
  );

  const openForm = () => {
    const factory = visibleFactories[0];
    const dept = departments.find((d) => d.factory_id === factory?.id);
    setForm({
      ...EMPTY,
      factory_id: factory?.id || "",
      department_id: dept?.id || "",
      category: options.category[0] || "",
      priority: options.priority[0] || "",
      work_type: options.work_type[0] || "",
    });
    setError("");
    setNotice("");
    setShowForm(true);
  };

  const submit = async (event) => {
    event.preventDefault();
    if (!canCreate || saving) return;
    setSaving(true); setError(""); setNotice("");
    const args = {
      p_factory_id: form.factory_id,
      p_department_id: form.department_id,
      p_machine_id: form.machine_id || null,
      p_title: form.title.trim(),
      p_description: form.description.trim() || null,
      p_category: form.category,
      p_priority: form.priority,
      p_work_type: form.work_type,
      p_estimated_cost_pkr: Number(form.estimated_cost_pkr || 0),
      p_target_date: form.target_date || null,
      p_is_emergency: form.is_emergency || form.priority === "Emergency",
      p_emergency_authorizer: form.is_emergency || form.priority === "Emergency" ? form.emergency_authorizer.trim() : null,
      p_emergency_reason: form.is_emergency || form.priority === "Emergency" ? form.emergency_reason.trim() : null,
    };
    const { data, error: rpcError } = await supabase.rpc("create_work_order_v2", args);
    if (rpcError) {
      setError(rpcError.message);
    } else {
      const row = Array.isArray(data) ? data[0] : data;
      const factory = factories.find((f) => f.id === row?.factory_id);
      const number = row && factory ? `${factory.complaint_prefix}-${String(row.complaint_no).padStart(6, "0")}` : "New work order";
      setNotice(`${number} created successfully.`);
      setShowForm(false);
      setForm(EMPTY);
      await load();
    }
    setSaving(false);
  };

  const approveOrder = async (workOrder) => {
    if (!canApprove || saving) return;
    setSaving(true); setError(""); setNotice("");
    const action = workOrder.is_emergency ? "approve_emergency_work_order" : "approve_work_order";
    const { error: actionError } = await supabase.rpc(action, { p_work_order_id: workOrder.id });
    if (actionError) setError(actionError.message);
    else {
      setNotice(workOrder.is_emergency ? "Emergency post-approval recorded." : "Work order approved. It may now proceed to maintenance.");
      await load();
    }
    setSaving(false);
  };

  const factoryName = (id) => factories.find((f) => f.id === id)?.name || "Factory";
  const departmentName = (id) => departments.find((d) => d.id === id)?.name || "Department";
  const machineName = (id) => machines.find((m) => m.id === id)?.name || "—";
  const displayNo = (wo) => {
    const f = factories.find((x) => x.id === wo.factory_id);
    return `${f?.complaint_prefix || "WO"}-${String(wo.complaint_no).padStart(6, "0")}`;
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Complaints & Work Orders</h2>
          <p className="text-xs text-slate-500">Live Supabase records · numbering and department authorization enforced by the database</p>
        </div>
        {canCreate && <button onClick={openForm} disabled={!visibleFactories.length || !options.category.length || !options.priority.length || !options.work_type.length} className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-40">+ New Complaint</button>}
      </div>

      {error && <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{error}</div>}
      {notice && <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</div>}

      {showForm && <form onSubmit={submit} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
        <div className="flex items-center justify-between"><h3 className="font-semibold">New Complaint</h3><button type="button" onClick={() => setShowForm(false)} className="text-xs text-slate-500">Close</button></div>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <label className="text-xs text-slate-600">Factory
            <select required value={form.factory_id} onChange={(e) => setForm({ ...form, factory_id: e.target.value, department_id: "", machine_id: "" })} className="mt-1 w-full rounded-lg border p-2 text-sm">
              <option value="">Select factory</option>{visibleFactories.map((f) => <option key={f.id} value={f.id}>{f.code} — {f.name}</option>)}
            </select>
          </label>
          <label className="text-xs text-slate-600">Department
            <select required value={form.department_id} onChange={(e) => setForm({ ...form, department_id: e.target.value, machine_id: "" })} className="mt-1 w-full rounded-lg border p-2 text-sm">
              <option value="">Select department</option>{availableDepartments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
          </label>
          <label className="text-xs text-slate-600">Machine (optional)
            <select value={form.machine_id} onChange={(e) => setForm({ ...form, machine_id: e.target.value })} className="mt-1 w-full rounded-lg border p-2 text-sm">
              <option value="">Not selected</option>{availableMachines.map((m) => <option key={m.id} value={m.id}>{m.machine_code} — {m.name}</option>)}
            </select>
          </label>
          <label className="text-xs text-slate-600">Complaint category
            <select required value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="mt-1 w-full rounded-lg border p-2 text-sm">
              {options.category.map((v) => <option key={v} value={v}>{v}</option>)}
            </select>
          </label>
          <label className="text-xs text-slate-600">Maintenance work type
            <select required value={form.work_type} onChange={(e) => setForm({ ...form, work_type: e.target.value })} className="mt-1 w-full rounded-lg border p-2 text-sm">
              {options.work_type.map((v) => <option key={v} value={v}>{v}</option>)}
            </select>
          </label>
          <label className="text-xs text-slate-600">Priority
            <select required value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })} className="mt-1 w-full rounded-lg border p-2 text-sm">
              {options.priority.map((v) => <option key={v} value={v}>{v}</option>)}
            </select>
          </label>
          <label className="text-xs text-slate-600">Estimated cost (PKR)
            <input type="number" min="0" step="0.01" value={form.estimated_cost_pkr} onChange={(e) => setForm({ ...form, estimated_cost_pkr: e.target.value })} className="mt-1 w-full rounded-lg border p-2 text-sm" />
          </label>
          <label className="text-xs text-slate-600">Target date
            <input type="date" value={form.target_date} onChange={(e) => setForm({ ...form, target_date: e.target.value })} className="mt-1 w-full rounded-lg border p-2 text-sm" />
          </label>
        </div>
        <label className="block text-xs text-slate-600">Complaint title
          <input required maxLength={180} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="mt-1 w-full rounded-lg border p-2 text-sm" placeholder="Brief description of the fault or request" />
        </label>
        <label className="block text-xs text-slate-600">Detailed description
          <textarea rows="3" maxLength={5000} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="mt-1 w-full rounded-lg border p-2 text-sm" />
        </label>
        {(form.priority === "Emergency" || form.is_emergency) && <div className="space-y-2 rounded-lg border border-rose-200 bg-rose-50 p-3">
          <div className="text-xs font-semibold text-rose-800">Emergency verbal authorization</div>
          <input required maxLength={160} value={form.emergency_authorizer} onChange={(e) => setForm({ ...form, emergency_authorizer: e.target.value })} placeholder="Authorizer name and title" className="w-full rounded-lg border p-2 text-sm" />
          <textarea required maxLength={1000} value={form.emergency_reason} onChange={(e) => setForm({ ...form, emergency_reason: e.target.value })} placeholder="Reason for emergency work" rows="2" className="w-full rounded-lg border p-2 text-sm" />
          <p className="text-xs text-rose-700">Emergency work starts in progress and must receive post-approval through the authorized workflow.</p>
        </div>}
        <div className="flex justify-end gap-2"><button type="button" onClick={() => setShowForm(false)} className="rounded-lg border px-4 py-2 text-sm">Cancel</button><button disabled={saving || !form.factory_id || !form.department_id} className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">{saving ? "Submitting…" : "Create work order"}</button></div>
      </form>}

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
        {loading ? <div className="p-6 text-sm text-slate-500">Loading work orders…</div> : <table className="w-full min-w-[900px] text-left text-sm">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="p-3">Complaint no.</th><th className="p-3">Factory / Department</th><th className="p-3">Complaint / Machine</th><th className="p-3">Category / Work type</th><th className="p-3">Priority</th><th className="p-3">Status</th><th className="p-3 text-right">Est. cost</th>{canApprove && <th className="p-3">Approval</th>}</tr></thead>
          <tbody className="divide-y divide-slate-100">
            {visibleOrders.map((wo) => <tr key={wo.id} className="hover:bg-slate-50">
              <td className="p-3 whitespace-nowrap font-mono font-semibold">{displayNo(wo)}{wo.is_emergency && <span className="ml-2 rounded bg-rose-100 px-1.5 py-0.5 text-[10px] text-rose-800">EMERGENCY</span>}</td>
              <td className="p-3">{factoryName(wo.factory_id)}<div className="text-xs text-slate-500">{departmentName(wo.department_id)}</div></td>
              <td className="p-3">{wo.title}<div className="text-xs text-slate-500">{machineName(wo.machine_id)}</div></td>
              <td className="p-3">{wo.category || "—"}<div className="text-xs text-slate-500">{wo.work_type || "—"}</div></td>
              <td className="p-3">{wo.priority}</td><td className="p-3">{wo.status}</td><td className="p-3 text-right tabular-nums">{money(wo.estimated_cost_pkr)}</td>
              {canApprove && <td className="p-3">{!wo.is_emergency && wo.status === "Pending approval" ? <button disabled={saving} onClick={() => approveOrder(wo)} className="rounded border border-blue-200 px-2.5 py-1 text-xs font-medium text-blue-700 disabled:opacity-50">Approve</button> : wo.is_emergency && !wo.emergency_post_approved ? <button disabled={saving} onClick={() => approveOrder(wo)} className="rounded border border-rose-200 px-2.5 py-1 text-xs font-medium text-rose-700 disabled:opacity-50">Post-approve</button> : <span className="text-xs text-slate-400">—</span>}</td>}
            </tr>)}
            {visibleOrders.length === 0 && <tr><td colSpan={canApprove ? 8 : 7} className="p-8 text-center text-slate-500">No live work orders are available in this factory scope.</td></tr>}
          </tbody>
        </table>}
      </div>
      <p className="text-xs text-slate-500">Complaint numbers are generated atomically per factory by Supabase. Department complaint eligibility and user access are validated again on the server.</p>
    </div>
  );
}
