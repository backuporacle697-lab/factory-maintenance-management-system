import React, { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/supabase";

const EMPTY = {
  factory_id: "", department_id: "", machine_id: "", title: "", description: "",
  category: "", priority: "", work_type: "", estimated_cost_pkr: "0",
  target_date: "", is_emergency: false, emergency_authorizer: "", emergency_reason: "", requires_safety_permit: false,
};
const LOG_EMPTY = {
  arrival_location: "", inspection: "", diagnosis: "", work_performed: "",
  parts_used: "", labor_hours: "0", testing: "", completion_report: "",
};
const money = (value) => new Intl.NumberFormat("en-PK", {
  style: "currency", currency: "PKR", maximumFractionDigits: 0,
}).format(Number(value || 0));
const dateTime = (value) => value ? new Date(value).toLocaleString() : "—";

export default function WorkOrders({ role, factoryScope = "ALL" }) {
  const [factories, setFactories] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [machines, setMachines] = useState([]);
  const [engineers, setEngineers] = useState([]);
  const [options, setOptions] = useState({ category: [], priority: [], work_type: [] });
  const [orders, setOrders] = useState([]);
  const [canCreate, setCanCreate] = useState(false);
  const [canApprove, setCanApprove] = useState(false);
  const [canManage, setCanManage] = useState(false);
  const [canVerify, setCanVerify] = useState(false);
  const [currentUserId, setCurrentUserId] = useState("");
  const [form, setForm] = useState(EMPTY);
  const [showForm, setShowForm] = useState(false);
  const [selectedId, setSelectedId] = useState("");
  const [logs, setLogs] = useState([]);
  const [attachments, setAttachments] = useState([]);
  const [safetyPermits, setSafetyPermits] = useState([]);
  const [canCreatePermit, setCanCreatePermit] = useState(false);
  const [canApprovePermit, setCanApprovePermit] = useState(false);
  const [canViewPermit, setCanViewPermit] = useState(false);
  const [canIssueMaterial, setCanIssueMaterial] = useState(false);
  const [stockItems, setStockItems] = useState([]);
  const [materialForm, setMaterialForm] = useState({ stock_item_id: "", quantity: "1", reference: "" });
  const [returnForm, setReturnForm] = useState({ stock_item_id: "", quantity: "1", reference: "" });
  const [downtimeForm, setDowntimeForm] = useState({ started: "", restored: "", note: "" });
  const [permitForm, setPermitForm] = useState({ permit_type: "Electrical permit", hazards: "", precautions: "" });
  const [assignedEngineer, setAssignedEngineer] = useState("");
  const [logForm, setLogForm] = useState(LOG_EMPTY);
  const [verifyNote, setVerifyNote] = useState("");
  const [photoCaption, setPhotoCaption] = useState("");
  const [photoFile, setPhotoFile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    setLoading(true); setError("");
    const [user, f, d, m, o, w, p, a, e, er, sc, sa, sv, storeCreate] = await Promise.all([
      supabase.auth.getUser(),
      supabase.from("factories").select("id,code,name,complaint_prefix,active").eq("active", true).order("name"),
      supabase.from("departments").select("id,factory_id,name,can_raise_complaints,active").eq("active", true).order("name"),
      supabase.from("machines").select("id,factory_id,department_id,machine_code,name,active").eq("active", true).order("machine_code"),
      supabase.from("maintenance_master_options").select("option_type,option_value").eq("active", true).order("sort_order").order("option_value"),
      supabase.from("work_orders").select("id,factory_id,complaint_no,department_id,machine_id,title,description,category,priority,work_type,status,is_emergency,emergency_authorizer,emergency_authorized_at,emergency_reason,requested_by,assigned_engineer,target_date,estimated_cost_pkr,emergency_post_approved,approved_by,approved_at,verified_by,verified_at,created_at,downtime_started_at,machine_restored_at,downtime_hours,downtime_note").order("created_at", { ascending: false }).limit(300),
      role === "Super Admin" ? Promise.resolve({ data: [{ allowed: true }], error: null }) :
        supabase.from("role_permissions").select("allowed").eq("role", role).eq("module_key", "complaints").eq("action_key", "create").eq("allowed", true).limit(1),
      role === "Super Admin" ? Promise.resolve({ data: [{ allowed: true }], error: null }) :
        supabase.from("role_permissions").select("allowed").eq("role", role).eq("module_key", "complaints").eq("action_key", "approve").eq("allowed", true).limit(1),
      role === "Super Admin" ? Promise.resolve({ data: [{ allowed: true }], error: null }) :
        supabase.from("role_permissions").select("allowed").eq("role", role).eq("module_key", "complaints").eq("action_key", "edit").eq("allowed", true).limit(1),
      supabase.from("user_factory_roles").select("user_id,factory_id,department_id").eq("role", "Maintenance Engineer").eq("active", true),
      role === "Super Admin" ? Promise.resolve({ data: [{ allowed: true }], error: null }) :
        supabase.from("role_permissions").select("allowed").eq("role", role).eq("module_key", "safety").eq("action_key", "create").eq("allowed", true).limit(1),
      role === "Super Admin" ? Promise.resolve({ data: [{ allowed: true }], error: null }) :
        supabase.from("role_permissions").select("allowed").eq("role", role).eq("module_key", "safety").eq("action_key", "approve").eq("allowed", true).limit(1),
      role === "Super Admin" ? Promise.resolve({ data: [{ allowed: true }], error: null }) :
        supabase.from("role_permissions").select("allowed").eq("role", role).eq("module_key", "safety").eq("action_key", "view").eq("allowed", true).limit(1),
      role === "Super Admin" ? Promise.resolve({ data: [{ allowed: true }], error: null }) :
        supabase.from("role_permissions").select("allowed").eq("role", role).eq("module_key", "store").eq("action_key", "create").eq("allowed", true).limit(1),
    ]);
    const failed = [f,d,m,o,w,p,a,e,er,sc,sa,sv,storeCreate].find((x) => x.error);
    if (failed) setError(failed.error.message || "Unable to load work order data. Check your access permissions.");
    setCurrentUserId(user.data?.user?.id || "");
    setFactories(f.data || []);
    setDepartments(d.data || []);
    setMachines(m.data || []);
    const nextOptions = { category: [], priority: [], work_type: [] };
    (o.data || []).forEach((row) => { if (nextOptions[row.option_type]) nextOptions[row.option_type].push(row.option_value); });
    setOptions(nextOptions);
    setOrders(w.data || []);
    setCanCreate(role === "Super Admin" || Boolean(p.data?.length));
    setCanApprove(role === "Super Admin" || Boolean(a.data?.length));
    setCanManage(role === "Super Admin" || Boolean(e.data?.length));
    setCanVerify(role === "Super Admin" || role === "Factory Manager");
    setCanCreatePermit(role === "Super Admin" || Boolean(sc.data?.length));
    setCanApprovePermit(role === "Super Admin" || Boolean(sa.data?.length));
    setCanViewPermit(role === "Super Admin" || Boolean(sv.data?.length));
    const issueAllowed = role === "Super Admin" || Boolean(storeCreate.data?.length);
    setCanIssueMaterial(issueAllowed);
    if (issueAllowed) {
      const { data: items, error: stockError } = await supabase.from("stock_items")
        .select("id,factory_id,item_code,name,uom,quantity,unit_cost_pkr")
        .eq("active", true).gt("quantity", 0).order("name");
      if (stockError) setError(stockError.message);
      setStockItems(items || []);
    } else setStockItems([]);
    const roleRows = er.data || [];
    const ids = [...new Set(roleRows.map((row) => row.user_id))];
    if (ids.length) {
      const { data: people, error: peopleError } = await supabase.from("profiles")
        .select("id,full_name,email,active").in("id", ids).eq("active", true).order("full_name");
      if (peopleError) setError(peopleError.message);
      const roleByUser = roleRows.reduce((acc, row) => {
        (acc[row.user_id] ||= []).push({ factory_id: row.factory_id, department_id: row.department_id });
        return acc;
      }, {});
      setEngineers((people || []).map((person) => ({ ...person, scopes: roleByUser[person.id] || [] })));
    } else setEngineers([]);
    setLoading(false);
  }, [role]);

  useEffect(() => { load(); }, [load]);

  const visibleFactories = useMemo(() => factories.filter((f) => factoryScope === "ALL" || f.id === factoryScope), [factories, factoryScope]);
  const availableDepartments = useMemo(() => departments.filter((d) => d.factory_id === form.factory_id && d.can_raise_complaints), [departments, form.factory_id]);
  const availableMachines = useMemo(() => machines.filter((m) => m.factory_id === form.factory_id && (!m.department_id || m.department_id === form.department_id)), [machines, form.factory_id, form.department_id]);
  const visibleOrders = useMemo(() => orders.filter((wo) => factoryScope === "ALL" || wo.factory_id === factoryScope), [orders, factoryScope]);
  const selectedOrder = useMemo(() => orders.find((wo) => wo.id === selectedId) || null, [orders, selectedId]);
  useEffect(() => {
    if (!selectedOrder) return;
    setDowntimeForm({
      started: selectedOrder.downtime_started_at ? new Date(selectedOrder.downtime_started_at).toISOString().slice(0,16) : "",
      restored: selectedOrder.machine_restored_at ? new Date(selectedOrder.machine_restored_at).toISOString().slice(0,16) : "",
      note: selectedOrder.downtime_note || "",
    });
  }, [selectedOrder?.id]);
  const eligibleEngineers = useMemo(() => selectedOrder ? engineers.filter((person) => person.scopes.some((scope) =>
    scope.factory_id === selectedOrder.factory_id && (!scope.department_id || scope.department_id === selectedOrder.department_id)
  )) : [], [engineers, selectedOrder]);

  const loadDetails = useCallback(async (workOrderId) => {
    if (!workOrderId) return;
    setDetailsLoading(true); setError("");
    const [l, a, sp] = await Promise.all([
      supabase.from("work_order_logs").select("id,engineer_id,logged_at,arrival_location,inspection,diagnosis,work_performed,parts_used,labor_hours,testing,completion_report").eq("work_order_id", workOrderId).order("logged_at", { ascending: false }),
      supabase.from("work_order_attachments").select("id,storage_path,caption,uploaded_by,created_at").eq("work_order_id", workOrderId).order("created_at", { ascending: false }),
      canViewPermit ? supabase.from("safety_permits").select("id,permit_type,hazards,precautions,approved_by,approved_at,cleared,created_at").eq("work_order_id", workOrderId).order("created_at", { ascending: false }) : Promise.resolve({ data: [], error: null }),
    ]);
    if (l.error || a.error || sp.error) setError(l.error?.message || a.error?.message || sp.error?.message || "Unable to load work order history.");
    setLogs(l.data || []);
    setSafetyPermits(sp.data || []);
    const signed = await Promise.all((a.data || []).map(async (item) => {
      const { data } = await supabase.storage.from("fmms-workorder-photos").createSignedUrl(item.storage_path, 3600);
      return { ...item, signedUrl: data?.signedUrl || "" };
    }));
    setAttachments(signed);
    setDetailsLoading(false);
  }, [canViewPermit]);

  useEffect(() => { if (selectedId) loadDetails(selectedId); else { setLogs([]); setAttachments([]); setSafetyPermits([]); } }, [selectedId, loadDetails]);

  const openForm = () => {
    const factory = visibleFactories[0];
    const dept = departments.find((d) => d.factory_id === factory?.id && d.can_raise_complaints);
    setForm({ ...EMPTY, factory_id: factory?.id || "", department_id: dept?.id || "",
      category: options.category[0] || "", priority: options.priority[0] || "", work_type: options.work_type[0] || "" });
    setError(""); setNotice(""); setShowForm(true);
  };

  const submit = async (event) => {
    event.preventDefault();
    if (!canCreate || saving) return;
    setSaving(true); setError(""); setNotice("");
    const emergency = form.is_emergency || form.priority === "Emergency";
    const { data, error: rpcError } = await supabase.rpc("create_work_order_v3", {
      p_factory_id: form.factory_id, p_department_id: form.department_id,
      p_machine_id: form.machine_id || null, p_title: form.title.trim(),
      p_description: form.description.trim() || null, p_category: form.category,
      p_priority: form.priority, p_work_type: form.work_type,
      p_estimated_cost_pkr: Number(form.estimated_cost_pkr || 0),
      p_target_date: form.target_date || null, p_is_emergency: emergency,
      p_requires_safety_permit: form.requires_safety_permit,
      p_emergency_authorizer: emergency ? form.emergency_authorizer.trim() : null,
      p_emergency_reason: emergency ? form.emergency_reason.trim() : null,
    });
    if (rpcError) setError(rpcError.message);
    else {
      const row = Array.isArray(data) ? data[0] : data;
      const factory = factories.find((f) => f.id === row?.factory_id);
      setNotice(`${factory?.complaint_prefix || "WO"}-${String(row?.complaint_no || "").padStart(6, "0")} created successfully.`);
      setShowForm(false); setForm(EMPTY); await load();
    }
    setSaving(false);
  };

  const approveOrder = async (wo) => {
    if (!canApprove || saving) return;
    setSaving(true); setError(""); setNotice("");
    const action = wo.is_emergency ? "approve_emergency_work_order" : "approve_work_order";
    const { error: actionError } = await supabase.rpc(action, { p_work_order_id: wo.id });
    if (actionError) setError(actionError.message);
    else { setNotice(wo.is_emergency ? "Emergency post-approval recorded." : "Work order approved."); await load(); }
    setSaving(false);
  };

  const assignEngineer = async (event) => {
    event.preventDefault();
    if (!selectedOrder || !assignedEngineer || saving) return;
    setSaving(true); setError(""); setNotice("");
    const { error: actionError } = await supabase.rpc("assign_work_order_engineer", {
      p_work_order_id: selectedOrder.id, p_engineer_id: assignedEngineer,
    });
    if (actionError) setError(actionError.message);
    else { setNotice("Engineer assigned successfully."); await load(); }
    setSaving(false);
  };

  const submitLog = async (event, complete) => {
    event.preventDefault();
    if (!selectedOrder || saving) return;
    setSaving(true); setError(""); setNotice("");
    const { error: actionError } = await supabase.rpc("submit_engineer_work_log", {
      p_work_order_id: selectedOrder.id,
      p_arrival_location: logForm.arrival_location.trim() || null,
      p_inspection: logForm.inspection.trim() || null,
      p_diagnosis: logForm.diagnosis.trim() || null,
      p_work_performed: logForm.work_performed.trim() || null,
      p_parts_used: logForm.parts_used.trim() || null,
      p_labor_hours: Number(logForm.labor_hours || 0),
      p_testing: logForm.testing.trim() || null,
      p_completion_report: logForm.completion_report.trim() || null,
      p_submit_completion: complete,
    });
    if (actionError) setError(actionError.message);
    else { setNotice(complete ? "Completion report submitted to Factory Manager for verification." : "Progress log saved."); setLogForm(LOG_EMPTY); await load(); await loadDetails(selectedOrder.id); }
    setSaving(false);
  };

  const uploadPhoto = async (event) => {
    event.preventDefault();
    if (!selectedOrder || !photoFile || saving) return;
    const allowed = ["image/jpeg", "image/png", "image/webp"];
    if (!allowed.includes(photoFile.type)) { setError("Upload a JPG, PNG or WebP image."); return; }
    if (photoFile.size > 10 * 1024 * 1024) { setError("Each photo must be 10 MB or smaller."); return; }
    setSaving(true); setError(""); setNotice("");
    const safeName = photoFile.name.replace(/[^a-zA-Z0-9._-]/g, "_");
    const path = `${currentUserId}/${selectedOrder.id}/${crypto.randomUUID()}-${safeName}`;
    const { error: uploadError } = await supabase.storage.from("fmms-workorder-photos").upload(path, photoFile, { contentType: photoFile.type, upsert: false });
    if (uploadError) setError(uploadError.message);
    else {
      const { error: rowError } = await supabase.from("work_order_attachments").insert({
        work_order_id: selectedOrder.id, uploaded_by: currentUserId, storage_path: path,
        caption: photoCaption.trim() || null,
      });
      if (rowError) {
        await supabase.storage.from("fmms-workorder-photos").remove([path]);
        setError(rowError.message);
      } else {
        setNotice("Photo uploaded and linked to the work order.");
        setPhotoFile(null); setPhotoCaption(""); await loadDetails(selectedOrder.id);
      }
    }
    setSaving(false);
  };

  const issueMaterial = async (event) => {
    event.preventDefault();
    if (!selectedOrder || !materialForm.stock_item_id || saving) return;
    const quantity = Number(materialForm.quantity);
    if (!Number.isFinite(quantity) || quantity <= 0) { setError("Enter an issue quantity greater than zero."); return; }
    setSaving(true); setError(""); setNotice("");
    const { error: issueError } = await supabase.rpc("issue_work_order_material", {
      p_stock_item_id: materialForm.stock_item_id,
      p_work_order_id: selectedOrder.id,
      p_quantity: quantity,
      p_reference: materialForm.reference.trim() || null,
    });
    if (issueError) setError(issueError.message);
    else {
      setNotice("Material issued. Factory stock and work-order stock ledger have been updated.");
      setMaterialForm({ stock_item_id: "", quantity: "1", reference: "" });
      await load();
    }
    setSaving(false);
  };

  const returnMaterial = async (event) => {
    event.preventDefault();
    if (!selectedOrder || !returnForm.stock_item_id || saving) return;
    const quantity = Number(returnForm.quantity);
    if (!Number.isFinite(quantity) || quantity <= 0) { setError("Enter a return quantity greater than zero."); return; }
    setSaving(true); setError(""); setNotice("");
    const { error: returnError } = await supabase.rpc("post_stock_transaction", {
      p_stock_item_id: returnForm.stock_item_id,
      p_transaction_type: "RETURN",
      p_quantity: quantity,
      p_work_order_id: selectedOrder.id,
      p_reference: returnForm.reference.trim() || "Work order material return",
    });
    if (returnError) setError(returnError.message);
    else {
      setNotice("Material returned. Factory stock and return ledger updated.");
      setReturnForm({ stock_item_id: "", quantity: "1", reference: "" });
      await load();
    }
    setSaving(false);
  };

  const recordDowntime = async (event) => {
    event.preventDefault();
    if (!selectedOrder || !downtimeForm.started || saving) return;
    setSaving(true); setError(""); setNotice("");
    const { error: downtimeError } = await supabase.rpc("record_work_order_downtime", {
      p_work_order_id: selectedOrder.id,
      p_downtime_started_at: new Date(downtimeForm.started).toISOString(),
      p_machine_restored_at: downtimeForm.restored ? new Date(downtimeForm.restored).toISOString() : null,
      p_note: downtimeForm.note.trim() || null,
    });
    if (downtimeError) setError(downtimeError.message);
    else { setNotice("Machine downtime saved and included in the work-order history."); await load(); }
    setSaving(false);
  };

  const createSafetyPermit = async (event) => {
    event.preventDefault();
    if (!selectedOrder || saving) return;
    setSaving(true); setError(""); setNotice("");
    const { error: permitError } = await supabase.rpc("create_work_order_safety_permit", {
      p_work_order_id: selectedOrder.id, p_permit_type: permitForm.permit_type,
      p_hazards: permitForm.hazards.trim() || null, p_precautions: permitForm.precautions.trim() || null,
    });
    if (permitError) setError(permitError.message);
    else { setNotice("Safety permit request recorded. Work remains blocked until every permit is cleared."); await loadDetails(selectedOrder.id); }
    setSaving(false);
  };

  const approveSafetyPermit = async (permitId) => {
    if (saving) return;
    setSaving(true); setError(""); setNotice("");
    const { error: permitError } = await supabase.rpc("approve_work_order_safety_permit", { p_permit_id: permitId });
    if (permitError) setError(permitError.message);
    else { setNotice("Safety permit cleared by authorized safety approver."); await loadDetails(selectedOrder.id); }
    setSaving(false);
  };

  const verifyCompletion = async (accepted) => {
    if (!selectedOrder || saving) return;
    setSaving(true); setError(""); setNotice("");
    const { error: actionError } = await supabase.rpc("verify_work_order_completion", {
      p_work_order_id: selectedOrder.id, p_accepted: accepted, p_verification_note: verifyNote.trim() || null,
    });
    if (actionError) setError(actionError.message);
    else { setNotice(accepted ? "Work order verified and closed." : "Completion rejected. Engineer can continue further work."); setVerifyNote(""); await load(); }
    setSaving(false);
  };

  const factoryName = (id) => factories.find((f) => f.id === id)?.name || "Factory";
  const departmentName = (id) => departments.find((d) => d.id === id)?.name || "Department";
  const machineName = (id) => machines.find((m) => m.id === id)?.name || "—";
  const engineerName = (id) => engineers.find((e) => e.id === id)?.full_name || "Engineer";
  const displayNo = (wo) => `${factories.find((f) => f.id === wo.factory_id)?.complaint_prefix || "WO"}-${String(wo.complaint_no).padStart(6, "0")}`;
  const canWorkOnSelected = Boolean(selectedOrder && currentUserId && selectedOrder.assigned_engineer === currentUserId &&
    ["Approved","Assigned","In progress","Reopened","Awaiting material","Rejected for further work"].includes(selectedOrder.status));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h2 className="text-lg font-bold text-slate-900">Complaints & Work Orders</h2>
          <p className="text-xs text-slate-500">Live records · factory numbering, approvals, engineer logs and photos stored in Supabase</p></div>
        {canCreate && <button onClick={openForm} disabled={!visibleFactories.length || !options.category.length || !options.priority.length || !options.work_type.length} className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-40">+ New Complaint</button>}
      </div>
      {error && <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{error}</div>}
      {notice && <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</div>}

      {showForm && <form onSubmit={submit} className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex items-center justify-between"><h3 className="font-semibold">New Complaint</h3><button type="button" onClick={() => setShowForm(false)} className="text-xs text-slate-500">Close</button></div>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <label className="text-xs text-slate-600">Factory<select required value={form.factory_id} onChange={(e) => setForm({ ...form, factory_id: e.target.value, department_id: "", machine_id: "" })} className="mt-1 w-full rounded-lg border p-2 text-sm"><option value="">Select factory</option>{visibleFactories.map((f) => <option key={f.id} value={f.id}>{f.code} — {f.name}</option>)}</select></label>
          <label className="text-xs text-slate-600">Department<select required value={form.department_id} onChange={(e) => setForm({ ...form, department_id: e.target.value, machine_id: "" })} className="mt-1 w-full rounded-lg border p-2 text-sm"><option value="">Select department</option>{availableDepartments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
          <label className="text-xs text-slate-600">Machine (optional)<select value={form.machine_id} onChange={(e) => setForm({ ...form, machine_id: e.target.value })} className="mt-1 w-full rounded-lg border p-2 text-sm"><option value="">Not selected</option>{availableMachines.map((m) => <option key={m.id} value={m.id}>{m.machine_code} — {m.name}</option>)}</select></label>
          <label className="text-xs text-slate-600">Category<select required value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="mt-1 w-full rounded-lg border p-2 text-sm">{options.category.map((v) => <option key={v} value={v}>{v}</option>)}</select></label>
          <label className="text-xs text-slate-600">Work type<select required value={form.work_type} onChange={(e) => setForm({ ...form, work_type: e.target.value })} className="mt-1 w-full rounded-lg border p-2 text-sm">{options.work_type.map((v) => <option key={v} value={v}>{v}</option>)}</select></label>
          <label className="text-xs text-slate-600">Priority<select required value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })} className="mt-1 w-full rounded-lg border p-2 text-sm">{options.priority.map((v) => <option key={v} value={v}>{v}</option>)}</select></label>
          <label className="text-xs text-slate-600">Estimated cost (PKR)<input type="number" min="0" step="0.01" value={form.estimated_cost_pkr} onChange={(e) => setForm({ ...form, estimated_cost_pkr: e.target.value })} className="mt-1 w-full rounded-lg border p-2 text-sm" /></label>
          <label className="text-xs text-slate-600">Target date<input type="date" value={form.target_date} onChange={(e) => setForm({ ...form, target_date: e.target.value })} className="mt-1 w-full rounded-lg border p-2 text-sm" /></label>
        </div>
        <label className="block text-xs text-slate-600">Complaint title<input required maxLength={180} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="mt-1 w-full rounded-lg border p-2 text-sm" placeholder="Brief description of the fault or request" /></label>
        <label className="block text-xs text-slate-600">Detailed description<textarea rows="3" maxLength={5000} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="mt-1 w-full rounded-lg border p-2 text-sm" /></label>
        <label className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm"><input type="checkbox" checked={form.requires_safety_permit} onChange={(e) => setForm({ ...form, requires_safety_permit: e.target.checked })} /> This work requires safety permits / clearances before work starts</label>
        {(form.priority === "Emergency" || form.is_emergency) && <div className="space-y-2 rounded-lg border border-rose-200 bg-rose-50 p-3"><div className="text-xs font-semibold text-rose-800">Emergency verbal authorization</div><input required maxLength={160} value={form.emergency_authorizer} onChange={(e) => setForm({ ...form, emergency_authorizer: e.target.value })} placeholder="Authorizer name and title" className="w-full rounded-lg border p-2 text-sm" /><textarea required maxLength={1000} value={form.emergency_reason} onChange={(e) => setForm({ ...form, emergency_reason: e.target.value })} placeholder="Reason for emergency work" rows="2" className="w-full rounded-lg border p-2 text-sm" /><p className="text-xs text-rose-700">Emergency work starts in progress and requires separate post-approval.</p></div>}
        <div className="flex justify-end gap-2"><button type="button" onClick={() => setShowForm(false)} className="rounded-lg border px-4 py-2 text-sm">Cancel</button><button disabled={saving || !form.factory_id || !form.department_id} className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">{saving ? "Submitting…" : "Create work order"}</button></div>
      </form>}

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
        {loading ? <div className="p-6 text-sm text-slate-500">Loading work orders…</div> : <table className="w-full min-w-[1050px] text-left text-sm">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="p-3">Complaint no.</th><th className="p-3">Factory / Department</th><th className="p-3">Complaint / Machine</th><th className="p-3">Engineer</th><th className="p-3">Priority</th><th className="p-3">Status</th><th className="p-3 text-right">Est. cost</th><th className="p-3">Actions</th></tr></thead>
          <tbody className="divide-y divide-slate-100">
            {visibleOrders.map((wo) => <tr key={wo.id} className={selectedId === wo.id ? "bg-blue-50" : "hover:bg-slate-50"}>
              <td className="p-3 whitespace-nowrap font-mono font-semibold">{displayNo(wo)}{wo.is_emergency && <span className="ml-2 rounded bg-rose-100 px-1.5 py-0.5 text-[10px] text-rose-800">EMERGENCY</span>}</td>
              <td className="p-3">{factoryName(wo.factory_id)}<div className="text-xs text-slate-500">{departmentName(wo.department_id)}</div></td>
              <td className="p-3">{wo.title}<div className="text-xs text-slate-500">{machineName(wo.machine_id)} · {wo.work_type || "—"}</div></td>
              <td className="p-3">{wo.assigned_engineer ? engineerName(wo.assigned_engineer) : "Unassigned"}</td>
              <td className="p-3">{wo.priority}</td><td className="p-3">{wo.status}</td><td className="p-3 text-right tabular-nums">{money(wo.estimated_cost_pkr)}</td>
              <td className="p-3 whitespace-nowrap"><button onClick={() => { setSelectedId(selectedId === wo.id ? "" : wo.id); setAssignedEngineer(wo.assigned_engineer || ""); }} className="rounded border px-2.5 py-1 text-xs">Details</button>
                {canApprove && (!wo.is_emergency && wo.status === "Pending approval" || wo.is_emergency && !wo.emergency_post_approved) && <button disabled={saving} onClick={() => approveOrder(wo)} className="ml-1 rounded border border-blue-200 px-2.5 py-1 text-xs text-blue-700">{wo.is_emergency ? "Post-approve" : "Approve"}</button>}</td>
            </tr>)}
            {visibleOrders.length === 0 && <tr><td colSpan="8" className="p-8 text-center text-slate-500">No live work orders are available in this factory scope.</td></tr>}
          </tbody>
        </table>}
      </div>

      {selectedOrder && <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="font-semibold">{displayNo(selectedOrder)} — {selectedOrder.title}</h3><p className="text-xs text-slate-500">{factoryName(selectedOrder.factory_id)} / {departmentName(selectedOrder.department_id)} · {selectedOrder.status}</p></div><button onClick={() => setSelectedId("")} className="text-xs text-slate-500">Close details</button></div>

        <section className="rounded-lg border border-orange-200 bg-orange-50 p-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2"><div><div className="text-sm font-semibold">Machine downtime record</div><p className="text-xs text-orange-800">Record the actual machine stop and restoration times. Open downtime is counted up to the current time.</p></div><div className="text-sm font-semibold tabular-nums">{Number(selectedOrder.downtime_hours||0).toFixed(2)} hours</div></div>
          {selectedOrder.downtime_started_at && <div className="text-xs text-slate-600">Stopped: {dateTime(selectedOrder.downtime_started_at)} · Restored: {selectedOrder.machine_restored_at?dateTime(selectedOrder.machine_restored_at):"Not yet restored"} · {selectedOrder.downtime_note||""}</div>}
          {canManage && <form onSubmit={recordDowntime} className="grid grid-cols-1 gap-2 md:grid-cols-3">
            <label className="text-xs text-slate-600">Downtime started<input required type="datetime-local" value={downtimeForm.started || (selectedOrder.downtime_started_at?new Date(selectedOrder.downtime_started_at).toISOString().slice(0,16):"")} onChange={e=>setDowntimeForm({...downtimeForm,started:e.target.value})} className="mt-1 w-full rounded-lg border bg-white p-2 text-sm"/></label>
            <label className="text-xs text-slate-600">Machine restored (leave blank if still down)<input type="datetime-local" value={downtimeForm.restored || (selectedOrder.machine_restored_at?new Date(selectedOrder.machine_restored_at).toISOString().slice(0,16):"")} onChange={e=>setDowntimeForm({...downtimeForm,restored:e.target.value})} className="mt-1 w-full rounded-lg border bg-white p-2 text-sm"/></label>
            <label className="text-xs text-slate-600">Downtime remarks<input value={downtimeForm.note || selectedOrder.downtime_note || ""} onChange={e=>setDowntimeForm({...downtimeForm,note:e.target.value})} placeholder="Reason / impact" className="mt-1 w-full rounded-lg border bg-white p-2 text-sm"/></label>
            <button disabled={saving} className="justify-self-start rounded-lg bg-orange-700 px-3 py-2 text-sm text-white">Save downtime record</button>
          </form>}
        </section>

        {canManage && ["Approved","Assigned","In progress","Reopened","Awaiting material"].includes(selectedOrder.status) && <form onSubmit={assignEngineer} className="flex flex-wrap items-end gap-2 rounded-lg bg-slate-50 p-3">
          <label className="min-w-[220px] flex-1 text-xs text-slate-600">Assign Maintenance Engineer<select required value={assignedEngineer} onChange={(e) => setAssignedEngineer(e.target.value)} className="mt-1 w-full rounded-lg border bg-white p-2 text-sm"><option value="">Select engineer</option>{eligibleEngineers.map((person) => <option key={person.id} value={person.id}>{person.full_name} — {person.email}</option>)}</select></label>
          <button disabled={saving || !assignedEngineer} className="rounded-lg bg-slate-900 px-4 py-2 text-sm text-white disabled:opacity-50">Save assignment</button>
        </form>}

        {selectedOrder.requires_safety_permit && canViewPermit && <div className="space-y-3 rounded-lg border border-amber-200 bg-amber-50 p-3">
          <div><div className="text-sm font-semibold">Safety permit gate</div><p className="text-xs text-amber-800">Engineer work logs are blocked until at least one permit is recorded and every permit is cleared.</p></div>
          {safetyPermits.length ? <div className="space-y-2">{safetyPermits.map((permit) => <div key={permit.id} className="flex flex-wrap items-start justify-between gap-2 rounded-lg border bg-white p-3 text-sm">
            <div><strong>{permit.permit_type}</strong><div className="text-xs text-slate-600">Hazards: {permit.hazards || "—"}</div><div className="text-xs text-slate-600">Precautions: {permit.precautions || "—"}</div><div className="text-xs text-slate-500">{permit.cleared ? `Cleared ${dateTime(permit.approved_at)}` : "Awaiting safety clearance"}</div></div>
            {!permit.cleared && canApprovePermit && <button disabled={saving} onClick={() => approveSafetyPermit(permit.id)} className="rounded-lg border border-emerald-300 px-3 py-1.5 text-xs text-emerald-700">Clear permit</button>}
            {permit.cleared && <span className="rounded bg-emerald-100 px-2 py-1 text-xs text-emerald-800">Cleared</span>}
          </div>)}</div> : <p className="text-xs text-rose-700">No permit has been issued. Work is blocked.</p>}
          {canCreatePermit && selectedOrder.status !== "Closed" && selectedOrder.status !== "Cancelled" && <form onSubmit={createSafetyPermit} className="grid grid-cols-1 gap-2 border-t border-amber-200 pt-3 md:grid-cols-2">
            <select value={permitForm.permit_type} onChange={(e) => setPermitForm({ ...permitForm, permit_type: e.target.value })} className="rounded-lg border bg-white p-2 text-sm">{["Electrical permit","Mechanical permit","Hot work","Confined space","Working at height","LOTO","General maintenance"].map((v) => <option key={v}>{v}</option>)}</select>
            <input value={permitForm.hazards} onChange={(e) => setPermitForm({ ...permitForm, hazards: e.target.value })} placeholder="Hazards identified" className="rounded-lg border bg-white p-2 text-sm" />
            <textarea value={permitForm.precautions} onChange={(e) => setPermitForm({ ...permitForm, precautions: e.target.value })} placeholder="Required precautions / isolation / PPE" rows="2" className="rounded-lg border bg-white p-2 text-sm md:col-span-2" />
            <button disabled={saving} className="justify-self-start rounded-lg bg-amber-700 px-3 py-2 text-sm text-white">Request safety permit</button>
          </form>}
        </div>}

        {canIssueMaterial && ["Approved","Assigned","In progress","Reopened","Awaiting material","Rejected for further work"].includes(selectedOrder.status) && <form onSubmit={issueMaterial} className="space-y-2 rounded-lg border border-violet-200 bg-violet-50 p-3">
          <div><div className="text-sm font-semibold">Issue maintenance-store material</div><p className="text-xs text-violet-800">Only stock from this work order's factory is available. Issuing reduces on-hand stock and creates an auditable ledger entry.</p></div>
          <div className="grid grid-cols-1 gap-2 md:grid-cols-3">
            <select required value={materialForm.stock_item_id} onChange={(e) => setMaterialForm({ ...materialForm, stock_item_id: e.target.value })} className="rounded-lg border bg-white p-2 text-sm md:col-span-2">
              <option value="">Select factory stock item</option>
              {stockItems.filter((item) => item.factory_id === selectedOrder.factory_id).map((item) => <option key={item.id} value={item.id}>{item.item_code} — {item.name} (available {item.quantity} {item.uom})</option>)}
            </select>
            <input required type="number" min="0.001" step="0.001" value={materialForm.quantity} onChange={(e) => setMaterialForm({ ...materialForm, quantity: e.target.value })} placeholder="Quantity" className="rounded-lg border bg-white p-2 text-sm" />
            <input value={materialForm.reference} onChange={(e) => setMaterialForm({ ...materialForm, reference: e.target.value })} placeholder="Issue slip / reference (optional)" className="rounded-lg border bg-white p-2 text-sm md:col-span-2" />
            <button disabled={saving || !stockItems.some((item) => item.id === materialForm.stock_item_id && item.factory_id === selectedOrder.factory_id)} className="rounded-lg bg-violet-700 px-3 py-2 text-sm text-white disabled:opacity-50">Issue material</button>
          </div>
          {!stockItems.some((item) => item.factory_id === selectedOrder.factory_id) && <p className="text-xs text-amber-800">No active stock items with available quantity are registered for this factory.</p>}
        </form>}

        {canIssueMaterial && <form onSubmit={returnMaterial} className="space-y-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3">
          <div><div className="text-sm font-semibold">Return unused material to maintenance store</div><p className="text-xs text-emerald-800">Returns are limited by the quantity previously issued to this work order. Stock is increased and a RETURN ledger entry is recorded.</p></div>
          <div className="grid grid-cols-1 gap-2 md:grid-cols-3">
            <select required value={returnForm.stock_item_id} onChange={(e) => setReturnForm({ ...returnForm, stock_item_id: e.target.value })} className="rounded-lg border bg-white p-2 text-sm md:col-span-2">
              <option value="">Select item previously issued</option>
              {stockItems.filter((item) => item.factory_id === selectedOrder.factory_id).map((item) => <option key={item.id} value={item.id}>{item.item_code} — {item.name}</option>)}
            </select>
            <input required type="number" min="0.001" step="0.001" value={returnForm.quantity} onChange={(e) => setReturnForm({ ...returnForm, quantity: e.target.value })} placeholder="Return quantity" className="rounded-lg border bg-white p-2 text-sm" />
            <input value={returnForm.reference} onChange={(e) => setReturnForm({ ...returnForm, reference: e.target.value })} placeholder="Return note / slip (optional)" className="rounded-lg border bg-white p-2 text-sm md:col-span-2" />
            <button disabled={saving} className="rounded-lg bg-emerald-700 px-3 py-2 text-sm text-white disabled:opacity-50">Post material return</button>
          </div>
        </form>}

        {selectedOrder.status === "Awaiting factory manager verification" && canVerify && <div className="space-y-2 rounded-lg border border-amber-200 bg-amber-50 p-3">
          <div className="text-sm font-semibold">Factory Manager completion verification</div>
          <textarea rows="2" value={verifyNote} onChange={(e) => setVerifyNote(e.target.value)} placeholder="Verification note (required if rejecting)" className="w-full rounded-lg border bg-white p-2 text-sm" />
          <div className="flex flex-wrap gap-2"><button disabled={saving} onClick={() => verifyCompletion(true)} className="rounded-lg bg-emerald-700 px-3 py-2 text-sm text-white">Verify & close</button><button disabled={saving || !verifyNote.trim()} onClick={() => verifyCompletion(false)} className="rounded-lg border border-rose-300 px-3 py-2 text-sm text-rose-700">Reject for further work</button></div>
        </div>}

        {canWorkOnSelected && <div className="space-y-3 rounded-lg border border-blue-200 bg-blue-50/50 p-3">
          <div className="text-sm font-semibold">Engineer site report</div>
          <form onSubmit={(e) => submitLog(e, false)} className="space-y-2">
            <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
              <input value={logForm.arrival_location} onChange={(e) => setLogForm({ ...logForm, arrival_location: e.target.value })} placeholder="Arrival location / machine bay" className="rounded-lg border bg-white p-2 text-sm" />
              <input value={logForm.inspection} onChange={(e) => setLogForm({ ...logForm, inspection: e.target.value })} placeholder="Inspection findings" className="rounded-lg border bg-white p-2 text-sm" />
              <input value={logForm.diagnosis} onChange={(e) => setLogForm({ ...logForm, diagnosis: e.target.value })} placeholder="Diagnosis / root cause" className="rounded-lg border bg-white p-2 text-sm" />
              <input value={logForm.work_performed} onChange={(e) => setLogForm({ ...logForm, work_performed: e.target.value })} placeholder="Work performed" className="rounded-lg border bg-white p-2 text-sm" />
              <input value={logForm.parts_used} onChange={(e) => setLogForm({ ...logForm, parts_used: e.target.value })} placeholder="Parts / materials used (description)" className="rounded-lg border bg-white p-2 text-sm" />
              <input type="number" min="0" max="24" step="0.25" value={logForm.labor_hours} onChange={(e) => setLogForm({ ...logForm, labor_hours: e.target.value })} placeholder="Labor hours" className="rounded-lg border bg-white p-2 text-sm" />
            </div>
            <input value={logForm.testing} onChange={(e) => setLogForm({ ...logForm, testing: e.target.value })} placeholder="Testing / trial results" className="w-full rounded-lg border bg-white p-2 text-sm" />
            <div className="flex flex-wrap justify-end gap-2"><button disabled={saving} className="rounded-lg border bg-white px-3 py-2 text-sm">Save progress update</button><button type="button" disabled={saving || !logForm.completion_report.trim()} onClick={(e) => submitLog(e, true)} className="rounded-lg bg-blue-700 px-3 py-2 text-sm text-white disabled:opacity-50">Submit completion report</button></div>
            <textarea rows="3" value={logForm.completion_report} onChange={(e) => setLogForm({ ...logForm, completion_report: e.target.value })} placeholder="Detailed completion report — required to submit for Factory Manager verification" className="w-full rounded-lg border bg-white p-2 text-sm" />
          </form>
          <form onSubmit={uploadPhoto} className="flex flex-wrap items-end gap-2 border-t border-blue-100 pt-3">
            <label className="text-xs text-slate-600">Before / during / after photo<input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setPhotoFile(e.target.files?.[0] || null)} className="mt-1 block max-w-full text-xs" /></label>
            <input value={photoCaption} onChange={(e) => setPhotoCaption(e.target.value)} placeholder="Photo caption (e.g. before repair)" className="rounded-lg border bg-white p-2 text-sm" />
            <button disabled={saving || !photoFile} className="rounded-lg border bg-white px-3 py-2 text-sm disabled:opacity-50">Upload photo</button>
          </form>
        </div>}

        <div className="space-y-2"><h4 className="text-sm font-semibold">Work history</h4>{detailsLoading ? <p className="text-xs text-slate-500">Loading history…</p> : logs.length === 0 ? <p className="text-xs text-slate-500">No engineer updates recorded yet.</p> : logs.map((log) => <article key={log.id} className="rounded-lg border p-3 text-sm">
          <div className="flex flex-wrap justify-between gap-2"><strong>{engineerName(log.engineer_id)}</strong><span className="text-xs text-slate-500">{dateTime(log.logged_at)} · {log.labor_hours} hours</span></div>
          <div className="mt-2 grid grid-cols-1 gap-2 text-xs md:grid-cols-2">{[["Arrival",log.arrival_location],["Inspection",log.inspection],["Diagnosis",log.diagnosis],["Work performed",log.work_performed],["Parts used",log.parts_used],["Testing",log.testing],["Completion report",log.completion_report]].filter(([,v]) => v).map(([label,value]) => <div key={label}><span className="font-semibold text-slate-600">{label}: </span>{value}</div>)}</div>
        </article>)}</div>
        <div className="space-y-2"><h4 className="text-sm font-semibold">Work photos</h4>{attachments.length ? <div className="grid grid-cols-2 gap-3 md:grid-cols-4">{attachments.map((photo) => <a key={photo.id} href={photo.signedUrl || undefined} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-lg border">{photo.signedUrl ? <img src={photo.signedUrl} alt={photo.caption || "Work order photo"} className="h-32 w-full object-cover" /> : <div className="flex h-32 items-center justify-center text-xs text-slate-500">Preview unavailable</div>}<div className="p-2 text-xs">{photo.caption || "Work photo"}<div className="text-slate-500">{dateTime(photo.created_at)}</div></div></a>)}</div> : <p className="text-xs text-slate-500">No photos uploaded yet.</p>}</div>
      </section>}
      <p className="text-xs text-slate-500">Engineer assignment, progress reports, completion verification and photo access are validated by Supabase policies and database functions.</p>
    </div>
  );
}
