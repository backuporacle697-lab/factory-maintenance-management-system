import React, { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/supabase";
import { QRCodeSVG } from "qrcode.react";

const emptyForm = {
  id: null, factory_id: "", department_id: "", machine_code: "", name: "",
  manufacturer: "", model: "", serial_number: "", location: "",
  criticality: "Medium", condition: "Running", active: true, description: "", purchase_date: "", installation_date: "", warranty_expiry: "", rated_capacity: "", technical_specs: "{}",
};

export default function MachineRegister({ role, factoryScope = "ALL", machineToken = "" }) {
  const [factories, setFactories] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [machines, setMachines] = useState([]);
  const [permissions, setPermissions] = useState([]);
  const [form, setForm] = useState(emptyForm);
  const [editing, setEditing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [qrMachine, setQrMachine] = useState(null);
  const [historyMachine, setHistoryMachine] = useState(null);
  const [historyRows, setHistoryRows] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [photoFile,setPhotoFile]=useState(null);
  const [photoUrls,setPhotoUrls]=useState({});
  const [canViewHistory,setCanViewHistory]=useState(role==="Super Admin");

  const canCreate = role === "Super Admin" || permissions.includes("create");
  const canEdit = role === "Super Admin" || permissions.includes("edit");
  const visibleFactories = useMemo(
    () => factoryScope === "ALL" ? factories : factories.filter((f) => f.id === factoryScope),
    [factories, factoryScope]
  );
  const formDepartments = useMemo(
    () => departments.filter((d) => d.factory_id === form.factory_id),
    [departments, form.factory_id]
  );

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    const [f, d, m, p, h] = await Promise.all([
      supabase.from("factories").select("id,code,name,active").eq("active", true).order("name"),
      supabase.from("departments").select("id,factory_id,name,active").eq("active", true).order("name"),
      supabase.from("machines").select("id,factory_id,department_id,machine_code,name,manufacturer,model,serial_number,location,criticality,condition,active,qr_token,created_at,description,purchase_date,installation_date,warranty_expiry,rated_capacity,technical_specs,photo_path").order("machine_code"),
      role === "Super Admin"
        ? Promise.resolve({ data: [{ action_key: "create" }, { action_key: "edit" }], error: null })
        : supabase.from("role_permissions").select("action_key").eq("role", role).eq("module_key", "machines").in("action_key", ["create", "edit"]).eq("allowed", true),
      role === "Super Admin" ? Promise.resolve({data:[{allowed:true}],error:null}) : supabase.from("role_permissions").select("allowed").eq("role",role).eq("module_key","complaints").eq("action_key","view").eq("allowed",true).limit(1),
    ]);
    const firstError = f.error || d.error || m.error || p.error || h.error;
    if (firstError) setError(firstError.message || "Could not load machine register. Check your access permissions.");
    setFactories(f.data || []);
    setDepartments(d.data || []);
    setMachines(m.data || []);
    const photoPaths=(m.data||[]).map(x=>x.photo_path).filter(Boolean);
    if(photoPaths.length){const {data:urls}=await supabase.storage.from("fmms-machine-photos").createSignedUrls(photoPaths,3600);setPhotoUrls(Object.fromEntries((urls||[]).map(x=>[x.path,x.signedUrl])));}else setPhotoUrls({});
    setPermissions((p.data || []).map((x) => x.action_key));
    setCanViewHistory(!!h.data?.length);
    setLoading(false);
  }, [role]);

  useEffect(() => { load(); }, [load]);

  const startNew = () => {
    const defaultFactory = visibleFactories[0]?.id || "";
    setForm({ ...emptyForm, factory_id: defaultFactory });
    setEditing(false);
    setNotice("");
  };

  const startEdit = (machine) => {
    setForm({
      id: machine.id, factory_id: machine.factory_id, department_id: machine.department_id || "",
      machine_code: machine.machine_code || "", name: machine.name || "",
      manufacturer: machine.manufacturer || "", model: machine.model || "",
      serial_number: machine.serial_number || "", location: machine.location || "",
      criticality: machine.criticality || "Medium", condition: machine.condition || "Running",
      active: machine.active !== false, description: machine.description || "", purchase_date: machine.purchase_date || "", installation_date: machine.installation_date || "", warranty_expiry: machine.warranty_expiry || "", rated_capacity: machine.rated_capacity || "", technical_specs: JSON.stringify(machine.technical_specs || {}, null, 2),
    });
    setEditing(true);
    setNotice("");
  };

  const setMachineActive = async (machine) => {
    const nextActive = !machine.active;
    setSaving(true); setError(""); setNotice("");
    const { data, error: updateError } = await supabase.from("machines").update({ active: nextActive }).eq("id", machine.id).select("id").maybeSingle();
    if (updateError) setError(updateError.message);
    else if (!data) setError("No machine status was changed. Check your department and edit permissions.");
    else { setNotice(nextActive ? "Machine reactivated. Historical records retained." : "Machine deactivated. Historical records retained."); await load(); }
    setSaving(false);
  };

  const save = async (event) => {
    event.preventDefault();
    setSaving(true); setError(""); setNotice("");
    if (photoFile && (!["image/jpeg", "image/png", "image/webp"].includes(photoFile.type) || photoFile.size > 10 * 1024 * 1024)) { setError("Machine photo must be JPG, PNG or WebP and no larger than 10 MB."); setSaving(false); return; }
    let technicalSpecs;
    try { technicalSpecs = JSON.parse(form.technical_specs || "{}"); if (!technicalSpecs || Array.isArray(technicalSpecs) || typeof technicalSpecs !== "object") throw new Error("Technical specs must be a JSON object."); } catch (parseError) { setError("Technical specifications must be valid JSON: " + parseError.message); setSaving(false); return; }
    const payload = {
      factory_id: form.factory_id,
      department_id: form.department_id || null,
      machine_code: form.machine_code.trim(),
      name: form.name.trim(),
      manufacturer: form.manufacturer.trim() || null,
      model: form.model.trim() || null,
      serial_number: form.serial_number.trim() || null,
      location: form.location.trim() || null,
      criticality: form.criticality,
      condition: form.condition,
      active: form.active, description: form.description.trim() || null, purchase_date: form.purchase_date || null, installation_date: form.installation_date || null, warranty_expiry: form.warranty_expiry || null, rated_capacity: form.rated_capacity.trim() || null, technical_specs: technicalSpecs,
    };
    const result = editing
      ? await supabase.from("machines").update(payload).eq("id", form.id).select("id").maybeSingle()
      : await supabase.from("machines").insert(payload).select("id").single();
    if (result.error) {
      setError(result.error.message);
    } else if (!result.data) {
      setError("No record was changed. Your factory or department permissions may not allow this action.");
    } else {
      let photoProblem = "";
      if(photoFile && canEdit){
        const safeName=photoFile.name.replace(/[^a-zA-Z0-9._-]/g,"_");
        const path=result.data.id+"/"+Date.now()+"-"+safeName;
        const {error:uploadError}=await supabase.storage.from("fmms-machine-photos").upload(path,photoFile,{contentType:photoFile.type,upsert:false});
        if(uploadError){photoProblem="Machine saved, but photo upload failed: "+uploadError.message;}
        else{const {data:pathRow,error:pathError}=await supabase.from("machines").update({photo_path:path}).eq("id",result.data.id).select("id").maybeSingle();if(pathError)photoProblem="Photo uploaded, but machine photo link failed: "+pathError.message;else if(!pathRow)photoProblem="Photo uploaded, but machine photo link was not saved. Check machine edit permission."; }
      }
      if(photoProblem)setError(photoProblem);else setNotice(editing ? "Machine record updated." : "Machine registered.");
      setForm(emptyForm);setPhotoFile(null);
      await load();
    }
    setSaving(false);
  };

  const scopedMachines = machines.filter((m) => factoryScope === "ALL" || m.factory_id === factoryScope);
  const openHistory = async (machine) => { setHistoryMachine(machine); setHistoryRows([]); setHistoryLoading(true); const {data,error:historyError}=await supabase.from("work_orders").select("id,complaint_no,title,work_type,status,priority,created_at,closed_at,downtime_started_at,machine_restored_at,downtime_hours").eq("machine_id",machine.id).order("created_at",{ascending:false}).limit(500); if(historyError)setError(historyError.message);else setHistoryRows(data||[]); setHistoryLoading(false); };
  const machineUrl = (machine) => (import.meta.env.VITE_APP_URL || "https://factory-maintenance-management-system.backuporacle697.workers.dev") + "/?machine=" + encodeURIComponent(machine.qr_token);
  useEffect(() => { if (machineToken && machines.length) { const match=machines.find(m=>m.qr_token===machineToken); if(match) { setQrMachine(match); setNotice("Machine QR link opened: "+match.machine_code); } } }, [machineToken,machines]);
  const factoryName = (id) => factories.find((f) => f.id === id)?.name || "Unknown factory";
  const departmentName = (id) => departments.find((d) => d.id === id)?.name || "—";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Machine Register</h2>
          <p className="text-xs text-slate-500">Live Supabase records · factory and department access enforced by database policies</p>
        </div>
        {canCreate && <button onClick={startNew} className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white">+ Register Machine</button>}
      </div>

      {(error || notice) && <div className={error ? "rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800" : "rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800"}>{error || notice}</div>}

      {form.factory_id && (canCreate || canEdit) && (
        <form onSubmit={save} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-slate-900">{editing ? "Edit Machine" : "New Machine"}</h3>
            <button type="button" onClick={() => setForm(emptyForm)} className="text-xs text-slate-500">Clear form</button>
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <label className="text-xs text-slate-600">Factory
              <select required value={form.factory_id} onChange={(e) => setForm({ ...form, factory_id: e.target.value, department_id: "" })} className="mt-1 w-full rounded-lg border p-2 text-sm">
                <option value="">Select factory</option>{visibleFactories.map((f) => <option key={f.id} value={f.id}>{f.code} — {f.name}</option>)}
              </select>
            </label>
            <label className="text-xs text-slate-600">Department
              <select value={form.department_id} onChange={(e) => setForm({ ...form, department_id: e.target.value })} className="mt-1 w-full rounded-lg border p-2 text-sm">
                <option value="">Not assigned</option>{formDepartments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            </label>
            <label className="text-xs text-slate-600">Machine code
              <input required value={form.machine_code} onChange={(e) => setForm({ ...form, machine_code: e.target.value })} className="mt-1 w-full rounded-lg border p-2 text-sm" />
            </label>
            <label className="text-xs text-slate-600">Machine name
              <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="mt-1 w-full rounded-lg border p-2 text-sm" />
            </label>
            <label className="text-xs text-slate-600">Manufacturer
              <input value={form.manufacturer} onChange={(e) => setForm({ ...form, manufacturer: e.target.value })} className="mt-1 w-full rounded-lg border p-2 text-sm" />
            </label>
            <label className="text-xs text-slate-600">Model
              <input value={form.model} onChange={(e) => setForm({ ...form, model: e.target.value })} className="mt-1 w-full rounded-lg border p-2 text-sm" />
            </label>
            <label className="text-xs text-slate-600">Serial number
              <input value={form.serial_number} onChange={(e) => setForm({ ...form, serial_number: e.target.value })} className="mt-1 w-full rounded-lg border p-2 text-sm" />
            </label>
            <label className="text-xs text-slate-600">Location
              <input value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} className="mt-1 w-full rounded-lg border p-2 text-sm" />
            </label>
            <label className="text-xs text-slate-600">Criticality
              <select value={form.criticality} onChange={(e) => setForm({ ...form, criticality: e.target.value })} className="mt-1 w-full rounded-lg border p-2 text-sm"><option>Low</option><option>Medium</option><option>High</option><option>Critical</option></select>
            </label>
            <label className="text-xs text-slate-600">Condition
              <select value={form.condition} onChange={(e) => setForm({ ...form, condition: e.target.value })} className="mt-1 w-full rounded-lg border p-2 text-sm"><option>Running</option><option>Degraded</option><option>Stopped</option><option>Under maintenance</option></select>
            </label>
            <label className="text-xs text-slate-600">Purchase date<input type="date" value={form.purchase_date} onChange={e=>setForm({...form,purchase_date:e.target.value})} className="mt-1 w-full rounded-lg border p-2 text-sm"/></label>
            <label className="text-xs text-slate-600">Installation date<input type="date" value={form.installation_date} onChange={e=>setForm({...form,installation_date:e.target.value})} className="mt-1 w-full rounded-lg border p-2 text-sm"/></label>
            <label className="text-xs text-slate-600">Warranty expiry<input type="date" value={form.warranty_expiry} onChange={e=>setForm({...form,warranty_expiry:e.target.value})} className="mt-1 w-full rounded-lg border p-2 text-sm"/></label>
            <label className="text-xs text-slate-600">Rated capacity<input value={form.rated_capacity} onChange={e=>setForm({...form,rated_capacity:e.target.value})} placeholder="e.g. 500 HP / 2.5 tonnes" className="mt-1 w-full rounded-lg border p-2 text-sm"/></label>
            <label className="text-xs text-slate-600 md:col-span-3">Description<input value={form.description} onChange={e=>setForm({...form,description:e.target.value})} className="mt-1 w-full rounded-lg border p-2 text-sm"/></label>
            <label className="text-xs text-slate-600 md:col-span-3">Technical specifications (JSON)<textarea rows="3" value={form.technical_specs} onChange={e=>setForm({...form,technical_specs:e.target.value})} className="mt-1 w-full rounded-lg border p-2 font-mono text-xs" placeholder='{"voltage":"400V","power_kw":315}'/></label>
            {canEdit&&<label className="text-xs text-slate-600 md:col-span-3">Machine photo (JPG, PNG or WebP; max 10 MB)<input type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>setPhotoFile(e.target.files?.[0]||null)} className="mt-1 block w-full rounded-lg border p-2 text-sm"/>{photoFile&&<span className="mt-1 block text-xs text-slate-500">Selected: {photoFile.name}</span>}</label>}
            <label className="flex items-center gap-2 self-end pb-2 text-sm text-slate-700"><input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} /> Active machine</label>
          </div>
          <div className="flex gap-2"><button disabled={saving || !form.factory_id} className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">{saving ? "Saving…" : editing ? "Save changes" : "Create machine"}</button><button type="button" onClick={() => setForm(emptyForm)} className="rounded-lg border px-4 py-2 text-sm">Cancel</button></div>
        </form>
      )}

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
        {loading ? <div className="p-6 text-sm text-slate-500">Loading machine register…</div> : (
          <table className="w-full min-w-[900px] text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="p-3">Code / Machine</th><th className="p-3">Factory / Department</th><th className="p-3">Manufacturer / Model</th><th className="p-3">Serial / Location</th><th className="p-3">Criticality</th><th className="p-3">Condition</th><th className="p-3">Status</th><th className="p-3">Warranty</th><th className="p-3">Actions</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {scopedMachines.map((m) => <tr key={m.id} className="hover:bg-slate-50"><td className="p-3"><div className="flex items-center gap-2">{photoUrls[m.photo_path]&&<img src={photoUrls[m.photo_path]} alt={m.name} className="h-10 w-10 rounded border object-cover"/>}<div><div className="font-mono font-semibold">{m.machine_code}</div><div className="text-slate-700">{m.name}</div></div></div></td><td className="p-3"><div>{factoryName(m.factory_id)}</div><div className="text-xs text-slate-500">{departmentName(m.department_id)}</div></td><td className="p-3">{m.manufacturer || "—"}<div className="text-xs text-slate-500">{m.model || "—"}</div></td><td className="p-3">{m.serial_number || "—"}<div className="text-xs text-slate-500">{m.location || "—"}</div></td><td className="p-3">{m.criticality}</td><td className="p-3">{m.condition}</td><td className="p-3">{m.active ? "Active" : "Inactive"}</td><td className="p-3">{m.warranty_expiry || "—"}</td><td className="p-3"><div className="flex gap-1"><button onClick={() => setQrMachine(m)} className="rounded border px-2 py-1 text-xs">QR</button>{canViewHistory && <button onClick={() => openHistory(m)} className="rounded border px-2 py-1 text-xs">History</button>}{canEdit && <><button onClick={() => startEdit(m)} className="rounded border px-2 py-1 text-xs">Edit</button><button disabled={saving} onClick={() => setMachineActive(m)} className="rounded border px-2 py-1 text-xs">{m.active ? "Deactivate" : "Reactivate"}</button></>}</div></td></tr>)}
              {scopedMachines.length === 0 && <tr><td colSpan={9} className="p-8 text-center text-slate-500">No machine records found in this factory scope.</td></tr>}
            </tbody>
          </table>
        )}
      </div>
      {qrMachine && <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4" onClick={()=>setQrMachine(null)}><div className="w-full max-w-sm space-y-3 rounded-2xl bg-white p-6 text-center shadow-xl" onClick={e=>e.stopPropagation()}><h3 className="font-bold">{qrMachine.machine_code} — {qrMachine.name}</h3><p className="text-xs text-slate-500">Scan this asset QR to open the machine profile in FMMS.</p><QRCodeSVG value={machineUrl(qrMachine)} size={220} level="H" includeMargin/><p className="break-all text-[10px] text-slate-500">{machineUrl(qrMachine)}</p><div className="flex justify-center gap-2"><button onClick={()=>window.print()} className="rounded-lg border px-3 py-2 text-sm">Print QR</button><button onClick={()=>setQrMachine(null)} className="rounded-lg bg-slate-900 px-3 py-2 text-sm text-white">Close</button></div></div></div>}
      {historyMachine && <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4" onClick={()=>setHistoryMachine(null)}><div className="max-h-[85vh] w-full max-w-3xl space-y-3 overflow-y-auto rounded-2xl bg-white p-5 shadow-xl" onClick={e=>e.stopPropagation()}><div className="flex items-center justify-between"><div><h3 className="font-bold">{historyMachine.machine_code} — Maintenance History</h3><p className="text-xs text-slate-500">{historyMachine.name}</p></div><button onClick={()=>setHistoryMachine(null)} className="rounded border px-3 py-1 text-sm">Close</button></div>{historyLoading?<p className="text-sm text-slate-500">Loading history…</p>:<div className="overflow-x-auto"><table className="w-full min-w-[650px] text-left text-xs"><thead className="bg-slate-50"><tr>{["Complaint","Work type","Description","Status","Opened","Closed","Downtime (h)"].map(x=><th key={x} className="p-2">{x}</th>)}</tr></thead><tbody className="divide-y">{historyRows.map(w=><tr key={w.id}><td className="p-2 font-mono">{w.complaint_no}</td><td className="p-2">{w.work_type}</td><td className="p-2">{w.title}</td><td className="p-2">{w.status}</td><td className="p-2">{w.created_at?new Date(w.created_at).toLocaleDateString():"—"}</td><td className="p-2">{w.closed_at?new Date(w.closed_at).toLocaleDateString():"—"}</td><td className="p-2">{Number(w.downtime_hours||0).toFixed(2)}</td></tr>)}{!historyRows.length&&<tr><td colSpan="7" className="p-4 text-center text-slate-500">No maintenance history for this machine.</td></tr>}</tbody></table></div>}</div></div>}
      <p className="text-xs text-slate-500">Inactive records are retained for maintenance history; use the Active toggle instead of deleting machines.</p>
    </div>
  );
}
