import React, { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/supabase";

const fmt = (value) => value ? new Date(value).toLocaleString() : "—";
const duration = (start, end) => {
  if (!start) return "—";
  const hours = Math.max(0, (new Date(end || Date.now()).getTime() - new Date(start).getTime()) / 3600000);
  return `${hours.toFixed(2)} h`;
};

export default function EngineerAttendance({ role, factoryScope = "ALL" }) {
  const [userId, setUserId] = useState("");
  const [factories, setFactories] = useState([]);
  const [rows, setRows] = useState([]);
  const [profiles, setProfiles] = useState({});
  const [engineerFactories, setEngineerFactories] = useState([]);
  const [selectedFactory, setSelectedFactory] = useState("");
  const [note, setNote] = useState("");
  const [canView, setCanView] = useState(role === "Super Admin");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    const { data: authData, error: authError } = await supabase.auth.getUser();
    if (authError || !authData?.user) {
      setError(authError?.message || "Please sign in to view attendance.");
      setLoading(false);
      return;
    }
    const uid = authData.user.id;
    setUserId(uid);
    const permission = role === "Super Admin"
      ? { data: [{ allowed: true }], error: null }
      : await supabase.from("role_permissions").select("allowed")
          .eq("role", role).eq("module_key", "attendance").eq("action_key", "view").eq("allowed", true).limit(1);
    if (permission.error || !permission.data?.length) {
      setCanView(false);
      setRows([]);
      setError(permission.error?.message || "You do not have permission to view attendance.");
      setLoading(false);
      return;
    }
    setCanView(true);
    const [factoryResult, attendanceResult, roleResult] = await Promise.all([
      supabase.from("factories").select("id,code,name").eq("active", true).order("name"),
      supabase.from("engineer_attendance").select("id,factory_id,engineer_id,check_in,check_out,note").order("check_in", { ascending: false }).limit(500),
      role === "Maintenance Engineer"
        ? supabase.from("user_factory_roles").select("factory_id").eq("user_id", uid).eq("role", "Maintenance Engineer").eq("active", true)
        : Promise.resolve({ data: [], error: null }),
    ]);
    const failed = [factoryResult, attendanceResult, roleResult].find((result) => result.error);
    if (failed) setError(failed.error.message);
    const factoryRows = factoryResult.data || [];
    setFactories(factoryRows);
    const assigned = [...new Set((roleResult.data || []).map((item) => item.factory_id).filter(Boolean))];
    setEngineerFactories(assigned);
    const eligible = factoryRows.filter((factory) => assigned.includes(factory.id) && (factoryScope === "ALL" || factory.id === factoryScope));
    if (!selectedFactory || !eligible.some((factory) => factory.id === selectedFactory)) {
      setSelectedFactory(eligible[0]?.id || "");
    }
    const attendanceRows = attendanceResult.data || [];
    setRows(attendanceRows);
    const ids = [...new Set(attendanceRows.map((item) => item.engineer_id))];
    if (ids.length) {
      const { data: people, error: peopleError } = await supabase.from("profiles")
        .select("id,full_name,email").in("id", ids);
      if (peopleError) setError(peopleError.message);
      setProfiles(Object.fromEntries((people || []).map((person) => [person.id, person])));
    } else setProfiles({});
    setLoading(false);
  }, [role, factoryScope, selectedFactory]);

  useEffect(() => { load(); }, [load]);

  const visibleFactories = useMemo(() => factories.filter((factory) => factoryScope === "ALL" || factory.id === factoryScope), [factories, factoryScope]);
  const visibleRows = useMemo(() => rows.filter((row) => factoryScope === "ALL" || row.factory_id === factoryScope), [rows, factoryScope]);
  const openShift = rows.find((row) => row.engineer_id === userId && !row.check_out);
  const factoryName = (id) => factories.find((factory) => factory.id === id)?.name || "Factory";

  const checkIn = async (event) => {
    event.preventDefault();
    if (!selectedFactory || saving) return;
    setSaving(true); setError(""); setNotice("");
    const { error: actionError } = await supabase.rpc("engineer_attendance_check_in", {
      p_factory_id: selectedFactory, p_note: note.trim() || null,
    });
    if (actionError) setError(actionError.message);
    else { setNotice("Attendance check-in recorded."); setNote(""); await load(); }
    setSaving(false);
  };

  const checkOut = async () => {
    if (!openShift || saving) return;
    setSaving(true); setError(""); setNotice("");
    const { error: actionError } = await supabase.rpc("engineer_attendance_check_out", {
      p_attendance_id: openShift.id, p_note: note.trim() || null,
    });
    if (actionError) setError(actionError.message);
    else { setNotice("Attendance check-out recorded."); setNote(""); await load(); }
    setSaving(false);
  };

  if (!canView && !loading) return <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">{error || "Attendance access is not enabled for your role."}</div>;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h2 className="text-lg font-bold text-slate-900">Engineer Attendance</h2><p className="text-xs text-slate-500">Live check-in / check-out records. Attendance hours are separate from work-order labour hours.</p></div>
        <button onClick={load} disabled={loading} className="rounded-lg border px-3 py-2 text-sm">Refresh</button>
      </div>
      {error && <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{error}</div>}
      {notice && <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</div>}

      {role === "Maintenance Engineer" && <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <h3 className="font-semibold">My shift</h3>
        {openShift ? <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
          <div><div className="text-sm font-medium text-emerald-700">Checked in · {factoryName(openShift.factory_id)}</div><div className="text-xs text-slate-500">Since {fmt(openShift.check_in)} · {duration(openShift.check_in, null)}</div></div>
          <button onClick={checkOut} disabled={saving} className="rounded-lg bg-slate-900 px-4 py-2 text-sm text-white disabled:opacity-50">Check out</button>
        </div> : <form onSubmit={checkIn} className="mt-3 grid grid-cols-1 gap-2 md:grid-cols-[1fr_2fr_auto]">
          <select required value={selectedFactory} onChange={(event) => setSelectedFactory(event.target.value)} className="rounded-lg border p-2 text-sm">
            <option value="">Select assigned factory</option>
            {visibleFactories.filter((factory) => engineerFactories.includes(factory.id)).map((factory) => <option key={factory.id} value={factory.id}>{factory.code} — {factory.name}</option>)}
          </select>
          <input value={note} onChange={(event) => setNote(event.target.value)} placeholder="Shift note (optional)" className="rounded-lg border p-2 text-sm" />
          <button disabled={saving || !selectedFactory} className="rounded-lg bg-slate-900 px-4 py-2 text-sm text-white disabled:opacity-50">Check in</button>
        </form>}
        {openShift && <input value={note} onChange={(event) => setNote(event.target.value)} placeholder="Check-out note (optional)" className="mt-3 w-full rounded-lg border p-2 text-sm" />}
      </section>}

      <section className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b p-4"><h3 className="font-semibold">Attendance register</h3><p className="text-xs text-slate-500">Factory scope: {factoryScope === "ALL" ? "All permitted factories" : factoryName(factoryScope)}</p></div>
        {loading ? <p className="p-4 text-sm text-slate-500">Loading attendance…</p> : <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-4 py-3">Engineer</th><th className="px-4 py-3">Factory</th><th className="px-4 py-3">Check-in</th><th className="px-4 py-3">Check-out</th><th className="px-4 py-3">Hours</th><th className="px-4 py-3">Note</th></tr></thead>
          <tbody className="divide-y divide-slate-100">
            {visibleRows.map((row) => <tr key={row.id}>
              <td className="px-4 py-3 font-medium">{profiles[row.engineer_id]?.full_name || profiles[row.engineer_id]?.email || "Engineer"}</td>
              <td className="px-4 py-3">{factoryName(row.factory_id)}</td>
              <td className="px-4 py-3 whitespace-nowrap">{fmt(row.check_in)}</td>
              <td className="px-4 py-3 whitespace-nowrap">{fmt(row.check_out)}</td>
              <td className="px-4 py-3 tabular-nums">{duration(row.check_in,row.check_out)}</td>
              <td className="px-4 py-3">{row.note || "—"}</td>
            </tr>)}
            {!visibleRows.length && <tr><td colSpan="6" className="px-4 py-8 text-center text-slate-500">No attendance records found.</td></tr>}
          </tbody>
        </table>}
      </section>
    </div>
  );
}
