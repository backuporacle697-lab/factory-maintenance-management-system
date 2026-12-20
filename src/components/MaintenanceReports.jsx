import React,{useCallback,useEffect,useMemo,useState} from "react";
import {supabase} from "../lib/supabase";
const input="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm";
const asDate=v=>v?new Date(v).toLocaleString():"—";
const pkr=v=>"PKR "+Number(v||0).toLocaleString("en-PK",{maximumFractionDigits:2});
export default function MaintenanceReports({factoryScope="ALL"}){
 const [type,setType]=useState("work_orders"),[factory,setFactory]=useState(factoryScope),[status,setStatus]=useState("ALL"),[from,setFrom]=useState(""),[to,setTo]=useState(""),[rows,setRows]=useState([]),[factories,setFactories]=useState([]),[loading,setLoading]=useState(false),[error,setError]=useState("");
 useEffect(()=>{if(factoryScope!=="ALL")setFactory(factoryScope);},[factoryScope]);
 useEffect(()=>{supabase.from("factories").select("id,code,name").eq("active",true).order("name").then(({data})=>setFactories(data||[]));},[]);
 const load=useCallback(async()=>{
  setLoading(true);setError("");
  const tables={work_orders:"work_orders",downtime:"work_orders",stock:"stock_items",ledger:"stock_ledger",pm:"preventive_maintenance_history",safety:"safety_permits",purchases:"purchase_orders",receipts:"goods_receipts",materials:"material_requests"};
  const {data,error:e}=await supabase.from(tables[type]).select("*").limit(5000);
  if(e){setError(e.message);setRows([]);}else if(type==="safety"){
   const {data:orders,error:orderError}=await supabase.from("work_orders").select("id,factory_id,complaint_no,title").limit(5000);
   if(orderError){setError(orderError.message);setRows([]);}else{const byId=Object.fromEntries((orders||[]).map(x=>[x.id,x]));setRows((data||[]).map(x=>({...x,factory_id:byId[x.work_order_id]?.factory_id,complaint_no:byId[x.work_order_id]?.complaint_no,work_order_title:byId[x.work_order_id]?.title})));}
  }else setRows(data||[]);
  setLoading(false);
 },[type]);
 useEffect(()=>{load();},[load]);
 const filtered=useMemo(()=>rows.filter(r=>{
  if(factory!=="ALL"&&r.factory_id!==factory)return false;
  if(status!=="ALL"){
   if(type==="safety"){if(status==="Cleared"&&!r.cleared)return false;if(status==="Pending"&&r.cleared)return false;}
   else if(r.status!==status)return false;
  }
  const date=type==="downtime"?(r.downtime_started_at||r.created_at):(r.created_at||r.performed_at||r.received_at||r.check_in||r.due_date||r.created_on);
  if(from&&date&&String(date).slice(0,10)<from)return false;
  if(to&&date&&String(date).slice(0,10)>to)return false;
  return true;
 }),[rows,factory,status,from,to]);
 const columns=useMemo(()=>{
  const fields={
   work_orders:["complaint_no","title","status","priority","work_type","estimated_cost_pkr","created_at","closed_at"],
   downtime:["complaint_no","title","status","priority","downtime_started_at","machine_restored_at","downtime_hours","downtime_note"],
   stock:["item_code","name","category","quantity","uom","minimum_level","reorder_level","unit_cost_pkr"],
   ledger:["transaction_type","stock_item_id","work_order_id","quantity_delta","unit_cost_pkr","reference","created_at"],
   pm:["machine_id","schedule_id","scheduled_due_date","performed_at","next_due_date","readings","notes"],
   safety:["complaint_no","work_order_title","permit_type","hazards","precautions","cleared","approved_at","created_at"],
   purchases:["po_number","vendor_id","status","amount_pkr","expected_date","created_at"],
   receipts:["grn_number","purchase_order_id","received_by","received_at","notes"],
   materials:["item_name","specifications","quantity","uom","estimated_cost_pkr","status","created_at"]
  };
  return fields[type]||[];
 },[type]);
 const cellValue=(r,k)=>k==="downtime_hours"&&r.downtime_started_at&&!r.machine_restored_at
  ? ((Date.now()-new Date(r.downtime_started_at).getTime())/3600000).toFixed(2)
  : r[k];
 const csv=()=>{
  const text=[columns.join(","),...filtered.map(r=>columns.map(k=>'"'+String(typeof cellValue(r,k)==="object"?JSON.stringify(cellValue(r,k)):cellValue(r,k)??"").replaceAll('"','""')+'"').join(","))].join("\n");
  const url=URL.createObjectURL(new Blob([text],{type:"text/csv;charset=utf-8"}));const a=document.createElement("a");a.href=url;a.download="fmms-"+type+"-report.csv";a.click();URL.revokeObjectURL(url);
 };
 const statusOptions=[...new Set(rows.map(r=>r.status).filter(Boolean))];
 const total=type==="work_orders"?filtered.reduce((s,r)=>s+Number(r.estimated_cost_pkr||0),0):type==="stock"?filtered.reduce((s,r)=>s+Number(r.quantity||0)*Number(r.unit_cost_pkr||0),0):null;
 return <div className="space-y-4">
  <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-lg font-bold">Maintenance Reports</h2><p className="text-xs text-slate-500">Live database reports with factory, status and date filters. CSV opens in Excel; Print can save a PDF.</p></div><div className="flex gap-2"><button onClick={load} disabled={loading} className={input}>Refresh</button><button onClick={csv} disabled={loading||!filtered.length} className="rounded-lg bg-slate-900 px-3 py-2 text-sm text-white disabled:opacity-50">Export Excel / CSV</button><button onClick={()=>window.print()} className={input}>Print / Save PDF</button></div></div>
  <section className="rounded-xl border bg-white p-4 shadow-sm"><div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
   <label className="text-xs text-slate-500">Report type<select className={input+" mt-1 w-full"} value={type} onChange={e=>{setType(e.target.value);setStatus("ALL");}}><option value="work_orders">Work orders & cost estimate</option><option value="downtime">Breakdown & downtime history</option><option value="stock">Stock balance & valuation</option><option value="ledger">Stock transaction ledger</option><option value="pm">Preventive maintenance history</option><option value="safety">Safety permits</option><option value="purchases">Purchase orders</option><option value="receipts">Goods receipts</option><option value="materials">Material requirements</option></select></label>
   <label className="text-xs text-slate-500">Factory<select className={input+" mt-1 w-full"} value={factory} onChange={e=>setFactory(e.target.value)}><option value="ALL">All accessible factories</option>{factories.filter(f=>factoryScope==="ALL"||f.id===factoryScope).map(f=><option key={f.id} value={f.id}>{f.code} — {f.name}</option>)}</select></label>
   <label className="text-xs text-slate-500">Status<select className={input+" mt-1 w-full"} value={status} onChange={e=>setStatus(e.target.value)}><option value="ALL">All</option>{statusOptions.map(x=><option key={x}>{x}</option>)}{type==="safety"&&<><option value="Cleared">Cleared</option><option value="Pending">Pending clearance</option></>}</select></label>
   <label className="text-xs text-slate-500">From date<input type="date" className={input+" mt-1 w-full"} value={from} onChange={e=>setFrom(e.target.value)}/></label>
   <label className="text-xs text-slate-500">To date<input type="date" className={input+" mt-1 w-full"} value={to} onChange={e=>setTo(e.target.value)}/></label>
  </div><div className="mt-3 flex flex-wrap gap-4 text-xs text-slate-500"><span>Rows: <b className="text-slate-900">{filtered.length}</b></span>{total!==null&&<span>{type==="stock"?"Stock valuation":"Estimated work-order cost"}: <b className="text-slate-900">{pkr(total)}</b></span>}</div></section>
  {error&&<div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{error}</div>}
  <section className="overflow-x-auto rounded-xl border bg-white shadow-sm"><div className="border-b p-4"><h3 className="font-semibold">{type.replaceAll("_"," ").toUpperCase()} — {filtered.length} records</h3></div>{loading?<p className="p-5 text-sm text-slate-500">Loading report…</p>:<table className="w-full text-left text-xs"><thead className="bg-slate-50 uppercase text-slate-500"><tr>{columns.map(k=><th key={k} className="whitespace-nowrap p-3">{k.replaceAll("_"," ")}</th>)}</tr></thead><tbody className="divide-y">{filtered.map((r,i)=><tr key={r.id||i}>{columns.map(k=><td key={k} className="max-w-xs p-3">{typeof cellValue(r,k)==="object"?JSON.stringify(cellValue(r,k)):k==="downtime_hours"?String(cellValue(r,k))+" h":k.includes("cost")||k.includes("pkr")?pkr(r[k]):k.includes("_at")?asDate(r[k]):String(cellValue(r,k)??"—")}</td>)}</tr>)}{!filtered.length&&<tr><td colSpan={columns.length} className="p-8 text-center text-slate-500">No records match the selected filters.</td></tr>}</tbody></table>}</section>
 </div>;
}
