import React,{useCallback,useEffect,useMemo,useState} from "react";
import {supabase} from "./lib/supabase";
import FactoryManagement from "./components/FactoryManagement.jsx";
import MachineRegister from "./components/MachineRegister.jsx";
import MachineReliabilitySettings from "./components/MachineReliabilitySettings.jsx";
import MaintenanceMasterSettings from "./components/MaintenanceMasterSettings.jsx";
import WorkOrders from "./components/WorkOrders.jsx";
import EngineerAttendance from "./components/EngineerAttendance.jsx";
import ProcurementManagement from "./components/ProcurementManagement.jsx";
import PreventiveMaintenance from "./components/PreventiveMaintenance.jsx";
import MaintenanceDashboard from "./components/MaintenanceDashboard.jsx";
import MaintenanceReports from "./components/MaintenanceReports.jsx";
import Notifications from "./components/Notifications.jsx";
import SafetyPermits from "./components/SafetyPermits.jsx";
import EngineerDirectory from "./components/EngineerDirectory.jsx";
import SystemAuditLogs from "./components/SystemAuditLogs.jsx";
import UserManagement from "./components/UserManagement.jsx";
import RolePermissions from "./components/RolePermissions.jsx";
import AccountSettings from "./components/AccountSettings.jsx";
import {LayoutDashboard,ClipboardList,Building2,Cpu,Users,CalendarClock,Package,FileSpreadsheet,ShoppingCart,Truck,ShieldCheck,Clock,BarChart3,Bell,UserCog,Sliders,Smartphone,Monitor,Lock,Unlock,RefreshCw,AlertTriangle,ChevronDown,ChevronRight,Database} from "lucide-react";

const MODULES=[
 {id:"dashboard",label:"Dashboard",icon:LayoutDashboard},
 {id:"complaints",label:"Complaints & Work Orders",icon:ClipboardList},
 {id:"factories",label:"Factories & Departments",icon:Building2},
 {id:"machines",label:"Machines & Equipment",icon:Cpu},
 {id:"engineers",label:"Engineers & Teams",icon:Users},
 {id:"pm",label:"Preventive Maintenance",icon:CalendarClock},
 {id:"store",label:"Maintenance Store",icon:Package},
 {id:"materials",label:"Material Requirements",icon:FileSpreadsheet},
 {id:"purchases",label:"Purchase Management",icon:ShoppingCart},
 {id:"vendors",label:"Vendor Management",icon:Truck},
 {id:"safety",label:"Safety & Work Permits",icon:ShieldCheck},
 {id:"attendance",label:"Attendance",icon:Clock},
 {id:"reports",label:"Reports",icon:BarChart3},
 {id:"notifications",label:"Notifications",icon:Bell},
 {id:"users",label:"User Management",icon:UserCog},
 {id:"admin",label:"Super Admin Settings",icon:Sliders}
];

export default function App({userRole="Management Viewer",availableRoles=[],onRoleChange,userEmail="",moduleEnabled:initialModuleEnabled={}}){
 const role=userRole;
 const [activeModule,setActiveModule]=useState("dashboard");\n const [masterExpanded,setMasterExpanded]=useState(true);
 const [machineToken]=useState(()=>new URLSearchParams(window.location.search).get("machine")||"");
 const [deviceMode,setDeviceMode]=useState("web");
 const [factoryScope,setFactoryScope]=useState("ALL");
 const [factories,setFactories]=useState([]);
 const [modules,setModules]=useState(initialModuleEnabled||{});
 const [roleModules,setRoleModules]=useState([]);
 const [permissionLoading,setPermissionLoading]=useState(true);
 const [permissionError,setPermissionError]=useState("");
 const [toast,setToast]=useState("");
 const [savingModule,setSavingModule]=useState("");
 const [refreshKey,setRefreshKey]=useState(0);
 const [showAccountSettings,setShowAccountSettings]=useState(false);

 const loadAccess=useCallback(async()=>{
  setPermissionLoading(true);setPermissionError("");
  const [m,f,p]=await Promise.all([
   supabase.from("modules").select("key,enabled"),
   supabase.from("factories").select("id,code,name,active").eq("active",true).order("name"),
   role==="Super Admin"?Promise.resolve({data:[],error:null}):supabase.from("role_permissions").select("module_key").eq("role",role).eq("action_key","view").eq("allowed",true)
  ]);
  const failed=m.error||f.error||p.error;
  if(failed){setPermissionError("Access permissions or application settings could not be verified. Access is blocked until the connection is restored. "+failed.message);setRoleModules([]);setPermissionLoading(false);return;}
  setModules(Object.fromEntries((m.data||[]).map(x=>[x.key,x.enabled])));
  setFactories(f.data||[]);
  setRoleModules(role==="Super Admin"?MODULES.map(x=>x.id):(p.data||[]).map(x=>x.module_key));
  setPermissionLoading(false);
 },[role]);
 useEffect(()=>{loadAccess();},[loadAccess,refreshKey]);
 useEffect(()=>{if(factoryScope!=="ALL"&&!factories.some(f=>f.id===factoryScope))setFactoryScope("ALL");},[factories,factoryScope]);
 useEffect(()=>{if(machineToken)setActiveModule("machines");},[machineToken]);
 const allowedModules=useMemo(()=>MODULES.filter(m=>modules[m.id]===true&&roleModules.includes(m.id)),[modules,roleModules]);
 useEffect(()=>{if(!allowedModules.some(m=>m.id===activeModule))setActiveModule(allowedModules[0]?.id||"dashboard");},[allowedModules,activeModule]);
 const notify=message=>{setToast(message);window.clearTimeout(notify.timer);notify.timer=window.setTimeout(()=>setToast(""),3500);};

 async function toggleModule(module){
  if(role!=="Super Admin"||savingModule)return;
  if(["dashboard","admin"].includes(module.id)){notify("Core administration and dashboard modules cannot be disabled.");return;}
  const next=!modules[module.id];setSavingModule(module.id);
  const {error}=await supabase.rpc("set_module_enabled",{p_module_key:module.id,p_enabled:next});
  if(error){notify("Module change failed: "+error.message);setSavingModule("");return;}
  await loadAccess();setSavingModule("");notify(module.label+" "+(next?"enabled":"disabled")+". Change audit logged.");
 }

 const renderContent=()=>{
  switch(activeModule){
   case "dashboard":return <MaintenanceDashboard role={role} factoryScope={factoryScope} onNavigate={setActiveModule}/>;
   case "complaints":return <WorkOrders role={role} factoryScope={factoryScope}/>;
   case "factories":return <FactoryManagement role={role}/>;
   case "machines":return <div className="space-y-5"><MachineRegister role={role} factoryScope={factoryScope} machineToken={machineToken}/><MachineReliabilitySettings role={role} factoryScope={factoryScope}/></div>;
   case "engineers":return <EngineerDirectory factoryScope={factoryScope}/>;
   case "pm":return <PreventiveMaintenance role={role} factoryScope={factoryScope}/>;
   case "store":case "materials":case "purchases":case "vendors":return <ProcurementManagement role={role} factoryScope={factoryScope} page={activeModule}/>;
   case "safety":return <SafetyPermits role={role} factoryScope={factoryScope}/>;
   case "attendance":return <EngineerAttendance role={role} factoryScope={factoryScope}/>;
   case "reports":return <MaintenanceReports role={role} factoryScope={factoryScope}/>;
   case "notifications":return <Notifications factoryScope={factoryScope}/>;
   case "users":return <UserManagement role={role}/>;
   case "admin":return <div className="space-y-6"><MaintenanceMasterSettings role={role}/><section className="space-y-4 rounded-xl border bg-white p-5 shadow-sm"><div className="flex items-center justify-between gap-3"><div><h3 className="font-bold">Super Admin Module Activation</h3><p className="text-xs text-slate-500">Only Super Admin can enable or disable modules. Changes are audit logged; existing records are retained.</p></div><button onClick={()=>setRefreshKey(x=>x+1)} className="rounded-lg border px-3 py-2 text-xs">Refresh</button></div><div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">{MODULES.map(m=>{const Icon=m.icon,enabled=modules[m.id]===true;return <button key={m.id} disabled={role!=="Super Admin"||savingModule===m.id||["dashboard","admin"].includes(m.id)} onClick={()=>toggleModule(m)} className="flex items-center justify-between gap-2 rounded-lg border p-3 text-left text-xs disabled:cursor-not-allowed disabled:opacity-60"><span className="flex min-w-0 items-center gap-2"><Icon className="h-4 w-4 shrink-0"/><span className="truncate">{m.label}</span></span>{savingModule===m.id?<RefreshCw className="h-4 w-4 animate-spin"/>:enabled?<Unlock className="h-4 w-4 text-emerald-600"/>:<Lock className="h-4 w-4 text-slate-400"/>}</button>})}</div></section><RolePermissions/><SystemAuditLogs/></div>;
   default:return <div className="rounded-xl border bg-white p-6 text-sm text-slate-500">This module is not available.</div>;
  }
 };

 if(permissionLoading)return <div className="grid min-h-screen place-items-center bg-slate-100 text-sm text-slate-600">Loading secure FMMS workspace…</div>;
 if(permissionError)return <div className="grid min-h-screen place-items-center bg-slate-100 p-6"><div className="max-w-xl rounded-xl border border-rose-200 bg-white p-6"><div className="flex items-center gap-2 font-semibold text-rose-800"><AlertTriangle className="h-5 w-5"/> Workspace access could not be verified</div><p className="mt-3 text-sm text-slate-600">{permissionError}</p><button onClick={()=>setRefreshKey(x=>x+1)} className="mt-4 rounded-lg bg-slate-900 px-4 py-2 text-sm text-white">Retry</button></div></div>;

 return <div className="flex min-h-screen flex-col bg-slate-100 text-slate-900">
  <header className="sticky top-0 z-30 flex flex-wrap items-center justify-between gap-3 border-b bg-white px-4 py-3">
   <div className="flex items-center gap-3"><div className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-900 text-sm font-bold text-white">SE</div><div><div className="text-sm font-bold">SINOPAK EXTRUSIONS (PVT) LTD. <span className="ml-1 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600">FMMS</span></div><div className="text-[11px] text-slate-500">Live Supabase data · PKR · Multi-Factory</div></div></div>
   <div className="flex flex-wrap items-center gap-2">
    <div className="inline-flex rounded-lg border bg-slate-50 p-0.5 text-xs"><button onClick={()=>setDeviceMode("web")} className={"inline-flex items-center gap-1 rounded px-2.5 py-1 "+(deviceMode==="web"?"bg-slate-900 text-white":"text-slate-600")}><Monitor className="h-3.5 w-3.5"/>Web</button><button onClick={()=>setDeviceMode("android")} className={"inline-flex items-center gap-1 rounded px-2.5 py-1 "+(deviceMode==="android"?"bg-slate-900 text-white":"text-slate-600")}><Smartphone className="h-3.5 w-3.5"/>Android</button></div>
    <select aria-label="Factory scope" value={factoryScope} onChange={e=>setFactoryScope(e.target.value)} className="rounded-lg border px-2.5 py-1.5 text-xs"><option value="ALL">All accessible factories</option>{factories.map(f=><option key={f.id} value={f.id}>{f.code} — {f.name}</option>)}</select>
    <button onClick={()=>setShowAccountSettings(true)} className="rounded-lg border bg-slate-50 px-2 py-1.5 text-xs text-slate-700">My Account · {userEmail}</button>{availableRoles.length>1&&<select aria-label="Active role" value={role} onChange={e=>onRoleChange?.(e.target.value)} className="rounded-lg border bg-white px-2 py-1.5 text-xs"><option value="" disabled>Choose role</option>{availableRoles.map(x=><option key={x} value={x}>{x}</option>)}</select>}
   </div>
  </header>
  <div className="flex min-h-0 flex-1">
   {deviceMode==="web"&&<aside className="hidden w-64 shrink-0 space-y-1 bg-slate-900 p-3 text-slate-300 md:block">{allowedModules.filter(m=>!["factories","machines","engineers"].includes(m.id)).map(m=>{const Icon=m.icon;return <button key={m.id} onClick={()=>setActiveModule(m.id)} className={"flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium "+(activeModule===m.id?"bg-white/10 text-white":"text-slate-400 hover:bg-white/5")}><Icon className="h-4 w-4 shrink-0"/><span className="truncate">{m.label}</span></button>})}{allowedModules.some(m=>["factories","machines","engineers"].includes(m.id))&&<div className="pt-1"><button onClick={()=>setMasterExpanded(x=>!x)} aria-expanded={masterExpanded} className={"flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs font-semibold "+(["factories","machines","engineers"].includes(activeModule)?"bg-white/10 text-white":"text-slate-300 hover:bg-white/5")}><span className="flex items-center gap-2.5"><Database className="h-4 w-4"/>Master</span>{masterExpanded?<ChevronDown className="h-4 w-4"/>:<ChevronRight className="h-4 w-4"/>}</button>{masterExpanded&&<div className="ml-3 mt-1 space-y-1 border-l border-slate-700 pl-2">{allowedModules.filter(m=>["factories","machines","engineers"].includes(m.id)).map(m=>{const Icon=m.icon;return <button key={m.id} onClick={()=>setActiveModule(m.id)} className={"flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium "+(activeModule===m.id?"bg-white/10 text-white":"text-slate-400 hover:bg-white/5")}><Icon className="h-4 w-4 shrink-0"/><span className="truncate">{m.label}</span></button>})}</div>}</div>}</aside>}
   <main className="min-w-0 flex-1 overflow-y-auto p-4 md:p-6"><div className="mx-auto max-w-7xl"><div className="mb-4 flex items-center justify-between gap-3"><div><p className="text-xs text-slate-500">Workspace</p><h1 className="text-xl font-bold">{MODULES.find(m=>m.id===activeModule)?.label||"FMMS"}</h1></div><button onClick={()=>setRefreshKey(x=>x+1)} className="rounded-lg border bg-white px-3 py-2 text-xs font-medium">Refresh access</button></div>{deviceMode==="android"&&<div className="mb-4 flex gap-1.5 overflow-x-auto rounded-xl bg-slate-900 p-2">{allowedModules.filter(m=>!["factories","machines","engineers"].includes(m.id)).map(m=><button key={m.id} onClick={()=>setActiveModule(m.id)} className={"whitespace-nowrap rounded-full px-3 py-1.5 text-xs "+(activeModule===m.id?"bg-white text-slate-900":"text-slate-300")}>{m.label}</button>)}{allowedModules.some(m=>["factories","machines","engineers"].includes(m.id))&&<div className="relative flex shrink-0 items-center gap-1 rounded-full border border-slate-600 px-2 py-1"><Database className="h-3.5 w-3.5 text-slate-300"/><span className="text-xs text-slate-200">Master</span>{allowedModules.filter(m=>["factories","machines","engineers"].includes(m.id)).map(m=><button key={m.id} onClick={()=>setActiveModule(m.id)} className={"whitespace-nowrap rounded-full px-2 py-1 text-xs "+(activeModule===m.id?"bg-white text-slate-900":"text-slate-300")}>{m.label}</button>)}</div>}</div>}{renderContent()}</div></main>
  </div>
  {showAccountSettings&&<AccountSettings onClose={()=>setShowAccountSettings(false)}/>}
  {toast&&<div role="status" className="fixed bottom-4 right-4 z-50 rounded-xl bg-slate-900 px-4 py-3 text-xs font-medium text-white shadow-xl">{toast}</div>}
 </div>;
}
