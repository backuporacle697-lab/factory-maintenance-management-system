import React,{useCallback,useEffect,useMemo,useState} from "react";
import * as XLSX from "xlsx";
import {supabase} from "../lib/supabase";
const input="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm";
const asDate=v=>v?new Date(v).toLocaleString():"—";
const pkr=v=>"PKR "+Number(v||0).toLocaleString("en-PK",{maximumFractionDigits:2});
const REPORTS=[
 {id:"work_orders",label:"Work orders & cost estimates",module:"complaints",table:"work_orders",fields:["complaint_no","title","work_type","category","priority","status","machine_code","department_name","estimated_cost_pkr","created_at","closed_at"]},
 {id:"downtime",label:"Breakdown & downtime history",module:"complaints",table:"work_orders",fields:["complaint_no","title","priority","status","machine_code","downtime_started_at","machine_restored_at","downtime_hours","downtime_note"]},
 {id:"machines",label:"Machine register & warranty",module:"machines",table:"machines",fields:["machine_code","name","manufacturer","model","serial_number","location","criticality","condition","purchase_date","installation_date","warranty_expiry","rated_capacity"]},
 {id:"stock",label:"Stock balance & valuation",module:"store",table:"stock_items",fields:["item_code","name","category","quantity","uom","minimum_level","reorder_level","unit_cost_pkr"]},
 {id:"ledger",label:"Stock transaction ledger",module:"store",table:"stock_ledger",fields:["transaction_type","stock_item_id","work_order_id","quantity_delta","unit_cost_pkr","reference","created_at"]},
 {id:"pm",label:"Preventive maintenance history",module:"pm",table:"preventive_maintenance_history",fields:["machine_id","schedule_id","scheduled_due_date","performed_at","next_due_date","readings","notes"]},
 {id:"safety",label:"Safety permits",module:"safety",table:"safety_permits",fields:["complaint_no","work_order_title","permit_type","hazards","precautions","cleared","approved_at","created_at"]},
 {id:"purchases",label:"Purchase orders",module:"purchases",table:"purchase_orders",fields:["po_number","vendor_id","status","amount_pkr","expected_date","created_at"]},
 {id:"receipts",label:"Goods receipts",module:"purchases",table:"goods_receipts",fields:["grn_number","purchase_order_id","received_by","received_at","notes"]},
 {id:"materials",label:"Material requirements",module:"materials",table:"material_requests",fields:["item_name","specifications","quantity","uom","estimated_cost_pkr","status","created_at"]},
 {id:"attendance",label:"Engineer attendance",module:"attendance",table:"engineer_attendance",fields:["engineer_id","check_in","check_out","note"]},
 {id:"vendors",label:"Vendor directory",module:"vendors",table:"vendors",fields:["name","country","contact_name","email","phone","active"]}
];
export default function MaintenanceReports({role="Management Viewer",factoryScope="ALL"}){
 const [type,setType]=useState("work_orders"),[allowedReports,setAllowedReports]=useState([]),[factory,setFactory]=useState(factoryScope),[status,setStatus]=useState("ALL"),[from,setFrom]=useState(""),[to,setTo]=useState(""),[priority,setPriority]=useState("ALL"),[machineId,setMachineId]=useState("ALL"),[departmentId,setDepartmentId]=useState("ALL");
 const [rows,setRows]=useState([]),[factories,setFactories]=useState([]),[machines,setMachines]=useState([]),[departments,setDepartments]=useState([]),[loading,setLoading]=useState(false),[error,setError]=useState(""),[accessLoading,setAccessLoading]=useState(true);
 useEffect(()=>{if(factoryScope!=="ALL")setFactory(factoryScope);},[factoryScope]);
 useEffect(()=>{
  let alive=true;
  (async()=>{
   setAccessLoading(true);
   const [p,m,f,ma,d]=await Promise.all([
    role==="Super Admin"?Promise.resolve({data:[],error:null}):supabase.from("role_permissions").select("module_key").eq("role",role).eq("action_key","view").eq("allowed",true),
    supabase.from("modules").select("key,enabled"),
    supabase.from("factories").select("id,code,name").eq("active",true).order("name"),
    supabase.from("machines").select("id,factory_id,machine_code,name,criticality").order("machine_code"),
    supabase.from("departments").select("id,factory_id,name").eq("active",true).order("name")
   ]);
   if(!alive)return;
   if(p.error||m.error){setError((p.error||m.error).message);setAllowedReports([]);setAccessLoading(false);return;}
   const perms=role==="Super Admin"?new Set(REPORTS.map(x=>x.module)) : new Set((p.data||[]).map(x=>x.module_key));
   const enabled=Object.fromEntries((m.data||[]).map(x=>[x.key,x.enabled]));
   const allowed=REPORTS.filter(x=>perms.has(x.module)&&enabled[x.module]===true);
   setAllowedReports(allowed);setType(current=>allowed.some(x=>x.id===current)?current:(allowed[0]?.id||""));
   setFactories(f.data||[]);setMachines(ma.data||[]);setDepartments(d.data||[]);
   setAccessLoading(false);
  })();
  return()=>{alive=false;};
 },[role]);
 const report=allowedReports.find(x=>x.id===type);
 const load=useCallback(async()=>{
  if(!report){setRows([]);return;}
  setLoading(true);setError("");
  const {data,error:e}=await supabase.from(report.table).select("*").limit(5000);
  if(e){setError(e.message);setRows([]);setLoading(false);return;}
  let result=data||[];
  if(type==="safety"){
   const {data:orders,error:oe}=await supabase.from("work_orders").select("id,factory_id,complaint_no,title,machine_id,department_id").limit(5000);
   if(oe){setError(oe.message);setRows([]);setLoading(false);return;}
   const byId=Object.fromEntries((orders||[]).map(x=>[x.id,x]));
   result=result.map(x=>({...x,factory_id:byId[x.work_order_id]?.factory_id,complaint_no:byId[x.work_order_id]?.complaint_no,work_order_title:byId[x.work_order_id]?.title}));
  }else if(type==="work_orders"||type==="downtime"){
   const machineMap=Object.fromEntries(machines.map(x=>[x.id,x.machine_code]));
   const deptMap=Object.fromEntries(departments.map(x=>[x.id,x.name]));
   result=result.map(x=>({...x,machine_code:machineMap[x.machine_id]||"—",department_name:deptMap[x.department_id]||"—"}));
  }
  setRows(result);setLoading(false);
 },[report,type,machines,departments]);
 useEffect(()=>{if(!accessLoading)load();},[load,accessLoading]);
 const filtered=useMemo(()=>rows.filter(r=>{
  if(factory!=="ALL"&&r.factory_id!==factory)return false;
  if(status!=="ALL"){
   if(type==="safety"){if(status==="Cleared"&&!r.cleared)return false;if(status==="Pending"&&r.cleared)return false;}
   else if(type==="machines"||type==="vendors"){if(status==="Active"&&!r.active)return false;if(status==="Inactive"&&r.active)return false;}
   else if(r.status!==status)return false;
  }
  if(priority!=="ALL"&&r.priority!==priority)return false;
  if(machineId!=="ALL"&&r.machine_id!==machineId)return false;
  if(departmentId!=="ALL"&&r.department_id!==departmentId)return false;
  const date=type==="downtime"?(r.downtime_started_at||r.created_at):(r.created_at||r.performed_at||r.received_at||r.check_in||r.due_date||r.created_on);
  if(from&&date&&String(date).slice(0,10)<from)return false;
  if(to&&date&&String(date).slice(0,10)>to)return false;
  return true;
 }),[rows,factory,status,from,to,priority,machineId,departmentId,type]);
 const columns=report?.fields||[];
 const cellValue=(r,k)=>k==="downtime_hours"&&r.downtime_started_at&&!r.machine_restored_at
  ? ((Date.now()-new Date(r.downtime_started_at).getTime())/3600000).toFixed(2)
  : r[k];
 const exportRows=()=>filtered.map(r=>Object.fromEntries(columns.map(k=>[k,typeof cellValue(r,k)==="object"?JSON.stringify(cellValue(r,k)):cellValue(r,k)??""])));
 const csv=()=>{
  const text=[columns.join(","),...exportRows().map(r=>columns.map(k=>'"'+String(r[k]??"").replaceAll('"','""')+'"').join(","))].join("\n");
  const url=URL.createObjectURL(new Blob([text],{type:"text/csv;charset=utf-8"}));const a=document.createElement("a");a.href=url;a.download="fmms-"+type+"-report.csv";a.click();URL.revokeObjectURL(url);
 };
 const excel=()=>{
  const sheet=XLSX.utils.json_to_sheet(exportRows(),{header:columns});
  const book=XLSX.utils.book_new();XLSX.utils.book_append_sheet(book,sheet,"FMMS Report");
  XLSX.writeFile(book,"fmms-"+type+"-report.xlsx");
 };
 const statusOptions=type==="safety"?["Cleared","Pending"]:type==="machines"||type==="vendors"?["Active","Inactive"]:[...new Set(rows.map(r=>r.status).filter(Boolean))];
 const total=type==="work_orders"?filtered.reduce((s,r)=>s+Number(r.estimated_cost_pkr||0),0):type==="stock"?filtered.reduce((s,r)=>s+Number(r.quantity||0)*Number(r.unit_cost_pkr||0),0):null;
 if(accessLoading)return <div className="rounded-xl border bg-white p-6 text-sm text-slate-500">Loading report permissions…</div>;
 return <div className="space-y-4">
  <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-lg font-bold">Maintenance Reports</h2><p className="text-xs text-slate-500">Live Supabase reports. Excel workbook, CSV and print-to-PDF exports respect your database access.</p></div><div className="flex flex-wrap gap-2"><button onClick={load} disabled={loading||!report} className={input}>Refresh</button><button onClick={excel} disabled={loading||!filtered.length} className="rounded-lg bg-slate-900 px-3 py-2 text-sm text-white disabled:opacity-50">Export Excel (.xlsx)</button><button onClick={csv} disabled={loading||!filtered.length} className={input}>Export CSV</button><button onClick={()=>window.print()} className={input}>Print / Save PDF</button></div></div>
  {error&&<div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{error}</div>}
  {!allowedReports.length?<div className="rounded-xl border bg-white p-8 text-center text-sm text-slate-500">No report modules are enabled for your role.</div>:<>
   <section className="rounded-xl border bg-white p-4 shadow-sm"><div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
    <label className="text-xs text-slate-500">Report type<select className={input+" mt-1 w-full"} value={type} onChange={e=>{setType(e.target.value);setStatus("ALL");setPriority("ALL");setMachineId("ALL");setDepartmentId("ALL");}}>{allowedReports.map(x=><option key={x.id} value={x.id}>{x.label}</option>)}</select></label>
    <label className="text-xs text-slate-500">Factory<select className={input+" mt-1 w-full"} value={factory} onChange={e=>setFactory(e.target.value)}><option value="ALL">All accessible factories</option>{factories.filter(f=>factoryScope==="ALL"||f.id===factoryScope).map(f=><option key={f.id} value={f.id}>{f.code} — {f.name}</option>)}</select></label>
    <label className="text-xs text-slate-500">Status<select className={input+" mt-1 w-full"} value={status} onChange={e=>setStatus(e.target.value)}><option value="ALL">All</option>{statusOptions.map(x=><option key={x} value={x}>{x}</option>)}</select></label>
    <label className="text-xs text-slate-500">Priority<select className={input+" mt-1 w-full"} value={priority} onChange={e=>setPriority(e.target.value)}><option value="ALL">All priorities</option>{["Low","Normal","High","Emergency"].map(x=><option key={x}>{x}</option>)}</select></label>
    <label className="text-xs text-slate-500">Machine<select className={input+" mt-1 w-full"} value={machineId} onChange={e=>setMachineId(e.target.value)}><option value="ALL">All machines</option>{machines.filter(m=>factory==="ALL"||m.factory_id===factory).map(m=><option key={m.id} value={m.id}>{m.machine_code} — {m.name}</option>)}</select></label>
    <label className="text-xs text-slate-500">Department<select className={input+" mt-1 w-full"} value={departmentId} onChange={e=>setDepartmentId(e.target.value)}><option value="ALL">All departments</option>{departments.filter(d=>factory==="ALL"||d.factory_id===factory).map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
    <label className="text-xs text-slate-500">From date<input type="date" className={input+" mt-1 w-full"} value={from} onChange={e=>setFrom(e.target.value)}/></label>
    <label className="text-xs text-slate-500">To date<input type="date" className={input+" mt-1 w-full"} value={to} onChange={e=>setTo(e.target.value)}/></label>
   </div><div className="mt-3 flex flex-wrap gap-4 text-xs text-slate-500"><span>Rows: <b className="text-slate-900">{filtered.length}</b></span>{total!==null&&<span>{type==="stock"?"Stock valuation":"Estimated work-order cost"}: <b className="text-slate-900">{pkr(total)}</b></span>}</div></section>
   <section className="overflow-x-auto rounded-xl border bg-white shadow-sm"><div className="border-b p-4"><h3 className="font-semibold">{report?.label} — {filtered.length} records</h3></div>{loading?<p className="p-5 text-sm text-slate-500">Loading report…</p>:<table className="w-full text-left text-xs"><thead className="bg-slate-50 uppercase text-slate-500"><tr>{columns.map(k=><th key={k} className="whitespace-nowrap p-3">{k.replaceAll("_"," ")}</th>)}</tr></thead><tbody className="divide-y">{filtered.map((r,i)=><tr key={r.id||i}>{columns.map(k=><td key={k} className="max-w-xs p-3">{typeof cellValue(r,k)==="object"?JSON.stringify(cellValue(r,k)):k==="downtime_hours"?String(cellValue(r,k))+" h":k.includes("cost")||k.includes("pkr")?pkr(r[k]):k.includes("_at")?asDate(r[k]):String(cellValue(r,k)??"—")}</td>)}</tr>)}{!filtered.length&&<tr><td colSpan={columns.length} className="p-8 text-center text-slate-500">No records match the selected filters.</td></tr>}</tbody></table>}</section>
  </>}
 </div>;
}
