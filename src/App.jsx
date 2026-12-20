import React, { useState, useEffect, useMemo } from "react";
import { supabase } from "./lib/supabase";
import {
  LayoutDashboard,
  ClipboardList,
  Building2,
  Cpu,
  Users,
  CalendarClock,
  Package,
  FileSpreadsheet,
  ShoppingCart,
  Truck,
  ShieldCheck,
  Clock,
  BarChart3,
  Bell,
  UserCog,
  Sliders,
  Smartphone,
  Monitor,
  Plus,
  QrCode,
  Camera,
  CheckCircle2,
  AlertTriangle,
  X,
  Download,
  Printer,
  RotateCcw,
  Lock,
  Unlock,
  Search,
  ChevronRight,
  FileText,
  Wrench,
  Activity,
  CheckSquare,
  Square,
  ShieldAlert,
} from "lucide-react";

/**
 * FACTORY FACTORY MAINTENANCE MANAGEMENT SYSTEM (v1.0 Prototype)
 * Single-file React application with:
 * - Separate Module Activation (Super Admin) vs. RBAC Permissions
 * - Web Desktop & Android Field Mode switcher
 * - Per-factory complaint numbering (FA-MNT-000001, FB-MNT-000001, FC-MNT-000001)
 * - Emergency verbal authorization & Factory Manager verification gating
 * - Detailed engineer site activity logs + Safety Permit gating
 * - Store inventory (PKR) requiring approved Work Order for stock issues
 * - Material Requirements (China List) -> Purchase Orders -> Vendors
 * - Attendance (separate from WO labor hours), Reports + CSV/Print, 18-point QA checklist
 * - Audit logs, Factory/Department creator, Reset Demo Data
 */

const STORAGE_KEY = "fmms_v1_state";

const ROLES = [
  "Super Admin",
  "Central Management",
  "Factory Manager",
  "Department Manager",
  "Maintenance Manager",
  "Maintenance Engineer",
  "Store Incharge",
  "Purchase Officer",
  "Safety Officer",
  "Management Viewer",
];

const MODULES = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { id: "complaints", label: "Complaints & Work Orders", icon: ClipboardList },
  { id: "factories", label: "Factories & Departments", icon: Building2 },
  { id: "machines", label: "Machines & Equipment", icon: Cpu },
  { id: "engineers", label: "Engineers & Teams", icon: Users },
  { id: "pm", label: "Preventive Maintenance", icon: CalendarClock },
  { id: "store", label: "Maintenance Store", icon: Package },
  { id: "materials", label: "Material Requirements", icon: FileSpreadsheet },
  { id: "purchases", label: "Purchase Management", icon: ShoppingCart },
  { id: "vendors", label: "Vendor Management", icon: Truck },
  { id: "safety", label: "Safety & Work Permits", icon: ShieldCheck },
  { id: "attendance", label: "Attendance", icon: Clock },
  { id: "reports", label: "Reports", icon: BarChart3 },
  { id: "notifications", label: "Notifications", icon: Bell },
  { id: "users", label: "User Management", icon: UserCog },
  { id: "admin", label: "Super Admin Settings", icon: Sliders },
];

const ROLE_PERMISSIONS = {
  "Super Admin": MODULES.map((m) => m.id),
  "Central Management": ["dashboard", "complaints", "factories", "machines", "engineers", "pm", "store", "materials", "purchases", "vendors", "safety", "attendance", "reports", "notifications"],
  "Factory Manager": ["dashboard", "complaints", "factories", "machines", "engineers", "pm", "store", "materials", "safety", "attendance", "reports", "notifications"],
  "Department Manager": ["dashboard", "complaints", "machines", "notifications"],
  "Maintenance Manager": ["dashboard", "complaints", "machines", "engineers", "pm", "store", "materials", "safety", "attendance", "reports", "notifications"],
  "Maintenance Engineer": ["dashboard", "complaints", "machines", "pm", "safety", "attendance", "notifications"],
  "Store Incharge": ["dashboard", "store", "materials", "purchases", "vendors", "notifications"],
  "Purchase Officer": ["dashboard", "materials", "purchases", "vendors", "notifications"],
  "Safety Officer": ["dashboard", "complaints", "machines", "safety", "reports", "notifications"],
  "Management Viewer": ["dashboard", "reports", "notifications"],
};

const WORKFLOW_STATUSES = [
  "Draft",
  "Pending approval",
  "Approved",
  "Assigned",
  "In progress",
  "On hold",
  "Awaiting material",
  "Completed",
  "Awaiting factory manager verification",
  "Rejected for further work",
  "Closed",
  "Reopened",
  "Cancelled",
];

const PERMIT_TYPES = [
  "Electrical permit",
  "Mechanical permit",
  "Hot work",
  "Confined space",
  "Working at height",
  "LOTO",
  "General maintenance",
];

const CHECKLIST_18 = [
  "Super Admin can activate and deactivate every module.",
  "Other users cannot change module activation.",
  "Multiple factories operate independently.",
  "Factory users cannot access unauthorized factories.",
  "Complaint numbers are independent per factory.",
  "Normal jobs require prior approval.",
  "Emergency jobs support documented verbal authorization and subsequent system approval.",
  "Engineer progress reports retain complete history.",
  "Factory manager must verify before closure.",
  "Stock issues and returns are correctly recorded.",
  "Material requirements connect with purchasing.",
  "Machine QR codes open the correct machine.",
  "Preventive maintenance alerts work.",
  "Safety permits enforce required clearances.",
  "Attendance and working hours are recorded.",
  "Reports export correctly to PDF and Excel.",
  "Web and Android use the same backend.",
  "Audit logs retain important activities.",
];

const formatPKR = (val) =>
  new Intl.NumberFormat("en-PK", {
    style: "currency",
    currency: "PKR",
    maximumFractionDigits: 0,
  }).format(Number(val || 0));

const INITIAL_STATE = {
  factories: [
    { id: "FA", name: "Factory A (Lahore Textile)", prefix: "FA-MNT", seq: 2, active: true, departments: ["Spinning", "Weaving", "Utilities"] },
    { id: "FB", name: "Factory B (Faisalabad Processing)", prefix: "FB-MNT", seq: 1, active: true, departments: ["Dyeing", "Finishing", "Boiler"] },
    { id: "FC", name: "Factory C (Karachi Packaging)", prefix: "FC-MNT", seq: 1, active: true, departments: ["Corrugation", "Printing", "HVAC"] },
  ],
  moduleEnabled: MODULES.reduce((acc, m) => ({ ...acc, [m.id]: true }), {}),
  users: [
    { id: "U-1", name: "Tariq Mehmood", role: "Super Admin", factoryId: "ALL", dept: "HQ", email: "tariq@example.invalid", active: true },
    { id: "U-2", name: "Bilal Ahmed", role: "Factory Manager", factoryId: "FA", dept: "Operations", email: "bilal.fa@example.invalid", active: true },
    { id: "U-3", name: "Usman Ghani", role: "Maintenance Manager", factoryId: "FA", dept: "Maintenance", email: "usman.fa@example.invalid", active: true },
    { id: "U-4", name: "Hamza Raza", role: "Maintenance Engineer", factoryId: "FA", dept: "Spinning", email: "hamza.fa@example.invalid", active: true },
    { id: "U-5", name: "Kamran Siddiqui", role: "Store Incharge", factoryId: "FA", dept: "Store", email: "kamran.fa@example.invalid", active: true },
    { id: "U-6", name: "Ayesha Noor", role: "Purchase Officer", factoryId: "ALL", dept: "Procurement", email: "ayesha@example.invalid", active: true },
    { id: "U-7", name: "Zeeshan Ali", role: "Safety Officer", factoryId: "FB", dept: "HSE", email: "zeeshan.fb@example.invalid", active: true },
  ],
  machines: [
    { id: "M-FA-01", code: "FA-SPN-101", factoryId: "FA", dept: "Spinning", name: "Ring Frame #4", line: "Line 2", location: "Bay A-3", manufacturer: "Rieter", model: "G32", serial: "RT-88412", criticality: "Critical", condition: "Running", costMTD: 285000, breakdowns: 2, downtimeHrs: 6.5 },
    { id: "M-FA-02", code: "FA-UTL-204", factoryId: "FA", dept: "Utilities", name: "Air Compressor 500HP", line: "Utility", location: "Plant Room 1", manufacturer: "Atlas Copco", model: "GA315", serial: "AC-33910", criticality: "High", condition: "Degraded", costMTD: 410000, breakdowns: 1, downtimeHrs: 4.0 },
    { id: "M-FB-01", code: "FB-DYE-012", factoryId: "FB", dept: "Dyeing", name: "Jet Dyeing Machine #2", line: "Dye Line 1", location: "Hall B", manufacturer: "Thies", model: "Eco-Bloc", serial: "TH-9901", criticality: "Critical", condition: "Stopped", costMTD: 640000, breakdowns: 3, downtimeHrs: 14.2 },
    { id: "M-FC-01", code: "FC-PRN-005", factoryId: "FC", dept: "Printing", name: "Flexo Printer 6-Color", line: "Pack 1", location: "Zone C", manufacturer: "Bobst", model: "F600", serial: "BB-2204", criticality: "Medium", condition: "Running", costMTD: 145000, breakdowns: 1, downtimeHrs: 2.5 },
  ],
  complaints: [
    {
      id: "FA-MNT-000001",
      factoryId: "FA",
      dept: "Spinning",
      machineId: "M-FA-01",
      title: "Spindle drive VFD over-temperature trip",
      category: "Electrical",
      priority: "Emergency",
      status: "Awaiting factory manager verification",
      isEmergency: true,
      emergencyAuth: { authorizer: "Bilal Ahmed (FM)", time: "2026-12-20 08:15", reason: "Line 2 stoppage during export batch", postApproved: true },
      assignedEngineer: "Hamza Raza",
      targetDate: "2026-12-20",
      estimatedCost: 145000,
      downtimeHrs: 4.5,
      verifiedByFM: false,
      logs: [
        { ts: "2026-12-20 08:25", engineer: "Hamza Raza", arrival: "Bay A-3", inspection: "Cooling fan stalled", diagnosis: "Bearing seizure on VFD heatsink fan", work: "Replaced auxiliary fan & cleaned dust channels", parts: "Cooling Fan 24V x1", hours: 3.0, testing: "Temp stabilized at 46°C under load", completion: "Ready for FM verification" },
      ],
    },
    {
      id: "FB-MNT-000001",
      factoryId: "FB",
      dept: "Dyeing",
      machineId: "M-FB-01",
      title: "Main circulation pump mechanical seal leak",
      category: "Mechanical",
      priority: "High",
      status: "In progress",
      isEmergency: false,
      assignedEngineer: "Zeeshan Ali",
      targetDate: "2026-12-21",
      estimatedCost: 220000,
      downtimeHrs: 9.0,
      verifiedByFM: false,
      logs: [],
    },
    {
      id: "FC-MNT-000001",
      factoryId: "FC",
      dept: "Printing",
      machineId: "M-FC-01",
      title: "Doctor blade pneumatic cylinder pressure drop",
      category: "Pneumatic",
      priority: "Normal",
      status: "Approved",
      isEmergency: false,
      assignedEngineer: "Hamza Raza",
      targetDate: "2026-12-22",
      estimatedCost: 58000,
      downtimeHrs: 1.5,
      verifiedByFM: false,
      logs: [],
    },
  ],
  pmSchedules: [
    { id: "PM-101", factoryId: "FA", machineId: "M-FA-01", title: "Ring Frame Lubrication", frequency: "Weekly", dueDate: "2026-12-18", assigned: "Hamza Raza", readings: "Oil temp 42°C", completed: false },
    { id: "PM-102", factoryId: "FA", machineId: "M-FA-02", title: "Compressor Valve Inspection", frequency: "Monthly", dueDate: "2026-12-28", assigned: "Hamza Raza", readings: "110 PSI", completed: false },
    { id: "PM-103", factoryId: "FB", machineId: "M-FB-01", title: "Thermal & Electrical Megger Test", frequency: "Quarterly", dueDate: "2026-12-15", assigned: "Zeeshan Ali", readings: "480 MΩ", completed: false },
    { id: "PM-104", factoryId: "FC", machineId: "M-FC-01", title: "Daily Visual & Ink Roll Check", frequency: "Daily", dueDate: "2026-12-20", assigned: "Hamza Raza", readings: "OK", completed: true },
  ],
  stockItems: [
    { id: "STK-01", code: "BRG-6205", factoryId: "FA", name: "Deep Groove Ball Bearing 6205-2Z", category: "Bearings", uom: "pcs", qty: 42, minLevel: 15, reorderLevel: 25, unitCost: 2450 },
    { id: "STK-02", code: "VFD-FAN-24", factoryId: "FA", name: "VFD Cooling Fan 24V DC", category: "Electrical", uom: "pcs", qty: 6, minLevel: 5, reorderLevel: 10, unitCost: 14500 },
    { id: "STK-03", code: "SEAL-MECH-40", factoryId: "FB", name: "Mechanical Shaft Seal 40mm", category: "Seals", uom: "set", qty: 3, minLevel: 4, reorderLevel: 6, unitCost: 68000 },
    { id: "STK-04", code: "VLV-PNEU-12", factoryId: "FC", name: "Pneumatic Solenoid Valve 1/2\"", category: "Pneumatics", uom: "pcs", qty: 18, minLevel: 6, reorderLevel: 10, unitCost: 9200 },
  ],
  stockLedger: [
    { id: "TX-1", ts: "2026-12-19 14:20", factoryId: "FA", itemCode: "BRG-6205", type: "RECEIPT", qty: 50, ref: "GRN-402", actor: "Kamran Siddiqui" },
    { id: "TX-2", ts: "2026-12-20 09:05", factoryId: "FA", itemCode: "VFD-FAN-24", type: "ISSUE", qty: -1, ref: "WO:FA-MNT-000001", actor: "Kamran Siddiqui" },
  ],
  materialRequests: [
    { id: "MR-2026-01", factoryId: "FA", itemName: "Servo Drive Module 15kW (China List)", specs: "IP54, 400V 3-Phase", qty: 2, deliveredQty: 1, woRef: "FA-MNT-000001", estCostPKR: 480000, stage: "Partial Delivery" },
    { id: "MR-2026-02", factoryId: "FB", itemName: "Hastelloy Impeller Assembly", specs: "Drawing TH-9901-IMP", qty: 1, deliveredQty: 0, woRef: "FB-MNT-000001", estCostPKR: 390000, stage: "Purchase" },
  ],
  purchaseOrders: [
    { id: "PO-8801", mrId: "MR-2026-01", factoryId: "FA", vendorId: "V-01", amountPKR: 465000, status: "Partially Received", invoiceAttached: true },
    { id: "PO-8802", mrId: "MR-2026-02", factoryId: "FB", vendorId: "V-02", amountPKR: 382000, status: "Approved", invoiceAttached: false },
  ],
  vendors: [
    { id: "V-01", name: "Shenzhen Industrial Drives Ltd.", country: "China", rating: 4.8, onTimePct: 94, openPOs: 1, totalSpendPKR: 2450000 },
    { id: "V-02", name: "Lahore Precision Spares & Co.", country: "Pakistan", rating: 4.5, onTimePct: 91, openPOs: 1, totalSpendPKR: 1620000 },
    { id: "V-03", name: "Karachi Safety & Controls", country: "Pakistan", rating: 4.9, onTimePct: 98, openPOs: 0, totalSpendPKR: 890000 },
  ],
  permits: [
    { id: "PTW-001", factoryId: "FA", woRef: "FA-MNT-000001", type: "LOTO", hazards: "Arc flash & residual capacitor charge", precautions: "Lockout breaker, verify 0V with multimeter", approvedBy: "Zeeshan Ali", cleared: true },
    { id: "PTW-002", factoryId: "FB", woRef: "FB-MNT-000001", type: "Mechanical permit", hazards: "Hot brine discharge & confined access", precautions: "Cool down to <40°C, drain line, tag valve", approvedBy: "Pending", cleared: false },
  ],
  attendance: [
    { id: "ATT-1", factoryId: "FA", engineer: "Hamza Raza", shift: "Morning (08:00-16:00)", checkIn: "07:52", checkOut: "Active", otHrs: 1.5, leave: false, woHoursLogged: 6.5 },
    { id: "ATT-2", factoryId: "FB", engineer: "Zeeshan Ali", shift: "Morning (08:00-16:00)", checkIn: "08:01", checkOut: "Active", otHrs: 0.0, leave: false, woHoursLogged: 4.0 },
  ],
  notifications: [
    { id: "N-1", title: "Emergency Job Pending FM Verification", detail: "FA-MNT-000001 requires Factory Manager sign-off.", factoryId: "FA", read: false, ts: "10m ago" },
    { id: "N-2", title: "Overdue Preventive Maintenance", detail: "PM-103 (Dyeing Megger Test) is overdue in Factory B.", factoryId: "FB", read: false, ts: "1h ago" },
    { id: "N-3", title: "Low Stock Alert: SEAL-MECH-40", detail: "Factory B stock (3) is below minimum threshold (4).", factoryId: "FB", read: true, ts: "3h ago" },
  ],
  auditLogs: [
    { id: "AUD-1", ts: "2026-12-20 08:15", actor: "Bilal Ahmed", action: "EMERGENCY_AUTH", detail: "Recorded verbal emergency auth for FA-MNT-000001" },
    { id: "AUD-2", ts: "2026-12-20 09:05", actor: "Kamran Siddiqui", action: "STOCK_ISSUE", detail: "Issued 1x VFD-FAN-24 against WO FA-MNT-000001" },
  ],
  checklist: CHECKLIST_18.map(() => false),
};

function QRCodeSVG({ value }) {
  // Deterministic crisp SVG QR-style matrix for machine profile scanning
  const size = 9;
  const cells = [];
  let seed = 0;
  for (let i = 0; i < value.length; i++) seed = (seed * 31 + value.charCodeAt(i)) % 99991;
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const isFinder = (r < 3 && c < 3) || (r < 3 && c >= size - 3) || (r >= size - 3 && c < 3);
      const active = isFinder ? !(r === 1 && c === 1) && !(r === 1 && c === size - 2) && !(r === size - 2 && c === 1) : ((seed + r * 17 + c * 29) % 3 === 0);
      if (active) {
        cells.push(<rect key={`${r}-${c}`} x={c * 10} y={r * 10} width="9" height="9" rx="1.5" fill="#0f172a" />);
      }
    }
  }
  return (
    <svg viewBox="0 0 90 90" className="w-36 h-36 mx-auto bg-white p-2 rounded-lg border border-slate-200">
      {cells}
    </svg>
  );
}

export default function App({ userRole = "Management Viewer", userEmail = "", moduleEnabled: remoteModuleEnabled = {} }) {
  const [state, setState] = useState(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? { ...INITIAL_STATE, ...JSON.parse(raw) } : INITIAL_STATE;
    } catch {
      return INITIAL_STATE;
    }
  });

  const role = userRole;
  const [factoryScope, setFactoryScope] = useState("ALL");
  const [activeModule, setActiveModule] = useState("dashboard");
  const [deviceMode, setDeviceMode] = useState("web"); // 'web' | 'android'
  const [notifOpen, setNotifOpen] = useState(false);
  const [toast, setToast] = useState(null);

  // Modals & Drawers
  const [showNewComplaint, setShowNewComplaint] = useState(false);
  const [selectedWO, setSelectedWO] = useState(null);
  const [qrMachine, setQrMachine] = useState(null);
  const [androidScanNotice, setAndroidScanNotice] = useState(false);

  // New Complaint Form
  const [ncForm, setNcForm] = useState({
    factoryId: "FA",
    dept: "Spinning",
    machineId: "M-FA-01",
    title: "",
    category: "Mechanical",
    priority: "Normal",
    isEmergency: false,
    authorizer: "",
    authTime: "2026-12-20 14:15",
    authReason: "",
    estimatedCost: 45000,
    assignedEngineer: "Hamza Raza",
  });

  // Engineer Log Form
  const [logForm, setLogForm] = useState({
    arrival: "Site Bay",
    inspection: "",
    diagnosis: "",
    work: "",
    parts: "",
    hours: 2,
    testing: "",
    completion: "",
  });

  // Stock Issue Form
  const [issueForm, setIssueForm] = useState({ itemId: "STK-01", qty: 1, woId: "FA-MNT-000001" });

  // New Factory Form
  const [newFactory, setNewFactory] = useState({ id: "", name: "", prefix: "", dept: "Utilities" });

  // Report Filters
  const [reportType, setReportType] = useState("complaints");
  const [reportStatus, setReportStatus] = useState("ALL");

  useEffect(() => {
    if (remoteModuleEnabled && Object.keys(remoteModuleEnabled).length) {
      setState((prev) => ({ ...prev, moduleEnabled: { ...prev.moduleEnabled, ...remoteModuleEnabled } }));
    }
  }, [remoteModuleEnabled]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota errors in sandboxed frames
    }
  }, [state]);

  const notify = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3200);
  };

  const addAudit = (action, detail) => {
    setState((prev) => ({
      ...prev,
      auditLogs: [
        { id: `AUD-${Date.now()}`, ts: new Date().toISOString().slice(0, 16).replace("T", " "), actor: role, action, detail },
        ...prev.auditLogs,
      ],
    }));
  };

  // RBAC + Module activation gating
  const allowedModules = useMemo(() => {
    const rbac = ROLE_PERMISSIONS[role] || [];
    return MODULES.filter((m) => state.moduleEnabled[m.id] && rbac.includes(m.id));
  }, [role, state.moduleEnabled]);

  useEffect(() => {
    if (!allowedModules.some((m) => m.id === activeModule)) {
      setActiveModule(allowedModules[0]?.id || "dashboard");
    }
  }, [allowedModules, activeModule]);

  const filterByFactory = (items) =>
    factoryScope === "ALL" ? items : items.filter((i) => i.factoryId === factoryScope);

  const unreadCount = state.notifications.filter((n) => !n.read).length;

  // Derived KPIs (PKR)
  const kpis = useMemo(() => {
    const wos = filterByFactory(state.complaints);
    const machines = filterByFactory(state.machines);
    const stock = filterByFactory(state.stockItems);
    const pms = filterByFactory(state.pmSchedules);

    const spendMTD = machines.reduce((s, m) => s + m.costMTD, 0);
    const openComplaints = wos.filter((w) => !["Closed", "Cancelled"].includes(w.status)).length;
    const emergencyJobs = wos.filter((w) => w.isEmergency && w.status !== "Closed").length;
    const avgDowntime = wos.length ? (wos.reduce((s, w) => s + (w.downtimeHrs || 0), 0) / wos.length).toFixed(1) : "0.0";
    const pmCompliance = pms.length ? Math.round((pms.filter((p) => p.completed).length / pms.length) * 100) : 100;
    const stockValue = stock.reduce((s, i) => s + i.qty * i.unitCost, 0);

    return { spendMTD, openComplaints, emergencyJobs, avgDowntime, pmCompliance, stockValue };
  }, [state, factoryScope]);

  // Create Complaint with per-factory auto-incrementing numbering
  const handleCreateComplaint = (e) => {
    e.preventDefault();
    const f = state.factories.find((x) => x.id === ncForm.factoryId);
    if (!f) return;
    const seqStr = String(f.seq).padStart(6, "0");
    const woId = `${f.prefix}-${seqStr}`;
    const isEmerg = ncForm.priority === "Emergency" || ncForm.isEmergency;

    const newWO = {
      id: woId,
      factoryId: f.id,
      dept: ncForm.dept,
      machineId: ncForm.machineId,
      title: ncForm.title.trim() || "Unscheduled Equipment Fault",
      category: ncForm.category,
      priority: isEmerg ? "Emergency" : ncForm.priority,
      status: isEmerg ? "In progress" : "Pending approval",
      isEmergency: isEmerg,
      emergencyAuth: isEmerg
        ? { authorizer: ncForm.authorizer || "Duty Manager", time: ncForm.authTime, reason: ncForm.authReason || "Verbal emergency override", postApproved: false }
        : null,
      assignedEngineer: ncForm.assignedEngineer,
      targetDate: "2026-12-23",
      estimatedCost: Number(ncForm.estimatedCost) || 0,
      downtimeHrs: 0,
      verifiedByFM: false,
      logs: [],
    };

    setState((prev) => ({
      ...prev,
      factories: prev.factories.map((x) => (x.id === f.id ? { ...x, seq: x.seq + 1 } : x)),
      complaints: [newWO, ...prev.complaints],
      notifications: [
        { id: `N-${Date.now()}`, title: `${isEmerg ? "EMERGENCY " : ""}Complaint ${woId}`, detail: newWO.title, factoryId: f.id, read: false, ts: "Just now" },
        ...prev.notifications,
      ],
    }));
    addAudit("CREATE_COMPLAINT", `Created ${woId} (${newWO.status})`);
    setShowNewComplaint(false);
    setNcForm({ ...ncForm, title: "", authorizer: "", authReason: "", isEmergency: false });
    notify(`Complaint ${woId} created`);
  };

  // Workflow transition with Factory Manager verification gate before Closed
  const handleStatusChange = (woId, nextStatus) => {
    const target = state.complaints.find((c) => c.id === woId);
    if (!target) return;
    if (nextStatus === "Closed" && !target.verifiedByFM) {
      notify("Blocked: Factory Manager verification is required before Closing.");
      return;
    }
    setState((prev) => ({
      ...prev,
      complaints: prev.complaints.map((c) => (c.id === woId ? { ...c, status: nextStatus } : c)),
    }));
    if (selectedWO?.id === woId) setSelectedWO((prev) => ({ ...prev, status: nextStatus }));
    addAudit("STATUS_CHANGE", `${woId} -> ${nextStatus}`);
    notify(`${woId} moved to ${nextStatus}`);
  };

  const handleVerifyFM = (woId) => {
    if (!["Factory Manager", "Super Admin"].includes(role)) {
      notify("Only Factory Manager or Super Admin can verify work.");
      return;
    }
    setState((prev) => ({
      ...prev,
      complaints: prev.complaints.map((c) =>
        c.id === woId ? { ...c, verifiedByFM: true, status: "Awaiting factory manager verification" } : c
      ),
    }));
    if (selectedWO?.id === woId) setSelectedWO((prev) => ({ ...prev, verifiedByFM: true }));
    addAudit("FM_VERIFICATION", `Factory Manager verified ${woId}`);
    notify(`Verification recorded for ${woId}. Ready to Close.`);
  };

  const handleAddEngineerLog = (e) => {
    e.preventDefault();
    if (!selectedWO) return;
    const entry = {
      ts: new Date().toISOString().slice(0, 16).replace("T", " "),
      engineer: role === "Maintenance Engineer" ? "Hamza Raza" : role,
      ...logForm,
    };
    setState((prev) => ({
      ...prev,
      complaints: prev.complaints.map((c) =>
        c.id === selectedWO.id
          ? { ...c, downtimeHrs: Number(c.downtimeHrs || 0) + Number(logForm.hours || 0), logs: [...c.logs, entry] }
          : c
      ),
      attendance: prev.attendance.map((a) =>
        a.engineer === "Hamza Raza" ? { ...a, woHoursLogged: Number((a.woHoursLogged + Number(logForm.hours || 0)).toFixed(1)) } : a
      ),
    }));
    setSelectedWO((prev) => ({ ...prev, logs: [...prev.logs, entry] }));
    setLogForm({ arrival: "Site Bay", inspection: "", diagnosis: "", work: "", parts: "", hours: 2, testing: "", completion: "" });
    addAudit("ENGINEER_LOG", `Logged site activity on ${selectedWO.id}`);
    notify("Engineer site log appended");
  };

  // Stock Issue requires an Approved Work Order
  const handleIssueStock = (e) => {
    e.preventDefault();
    const wo = state.complaints.find((c) => c.id === issueForm.woId);
    const allowedWOStatuses = ["Approved", "Assigned", "In progress", "Awaiting material", "Awaiting factory manager verification"];
    if (!wo || !allowedWOStatuses.includes(wo.status)) {
      notify("Blocked: Stock issue requires an approved/active Work Order.");
      return;
    }
    const item = state.stockItems.find((s) => s.id === issueForm.itemId);
    if (!item || item.qty < Number(issueForm.qty)) {
      notify("Insufficient stock balance.");
      return;
    }
    const qtyNum = Number(issueForm.qty);
    setState((prev) => ({
      ...prev,
      stockItems: prev.stockItems.map((s) => (s.id === item.id ? { ...s, qty: s.qty - qtyNum } : s)),
      stockLedger: [
        { id: `TX-${Date.now()}`, ts: new Date().toISOString().slice(0, 16).replace("T", " "), factoryId: item.factoryId, itemCode: item.code, type: "ISSUE", qty: -qtyNum, ref: `WO:${wo.id}`, actor: role },
        ...prev.stockLedger,
      ],
    }));
    addAudit("STOCK_ISSUE", `Issued ${qtyNum}x ${item.code} against ${wo.id}`);
    notify(`Issued ${qtyNum} ${item.uom} of ${item.code} to ${wo.id}`);
  };

  // Super Admin module toggle with dependency check
  const handleToggleModule = async (modId) => {
    if (role !== "Super Admin") {
      notify("Access denied: Only Super Admin can toggle modules.");
      return;
    }
    if (modId === "admin" || modId === "dashboard") {
      notify("Core control modules cannot be disabled.");
      return;
    }
    const nextEnabled = !Boolean(state.moduleEnabled[modId]);
    const { data, error } = await supabase.from("modules").update({ enabled: nextEnabled }).eq("key", modId).select("key, enabled").single();
    if (error || !data) {
      notify(error?.message || "Module change was not saved.");
      return;
    }
    setState((prev) => ({ ...prev, moduleEnabled: { ...prev.moduleEnabled, [modId]: data.enabled } }));
    addAudit("MODULE_TOGGLE", `${data.enabled ? "Enabled" : "Disabled"} module: ${modId}`);
    notify(`Module ${modId} ${data.enabled ? "enabled" : "disabled"} and saved`);
  };

  const handleExportCSV = () => {
    const rows =
      reportType === "complaints"
        ? [["ID", "Factory", "Dept", "Title", "Priority", "Status", "Est Cost PKR"], ...filterByFactory(state.complaints).map((c) => [c.id, c.factoryId, c.dept, c.title, c.priority, c.status, c.estimatedCost])]
        : reportType === "stock"
        ? [["Code", "Factory", "Name", "Qty", "Unit Cost PKR", "Value PKR"], ...filterByFactory(state.stockItems).map((s) => [s.code, s.factoryId, s.name, s.qty, s.unitCost, s.qty * s.unitCost])]
        : [["Machine", "Factory", "Condition", "Breakdowns", "Downtime Hrs", "Cost MTD PKR"], ...filterByFactory(state.machines).map((m) => [m.code, m.factoryId, m.condition, m.breakdowns, m.downtimeHrs, m.costMTD])];

    const csv = rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `fmms-${reportType}-${factoryScope}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    notify("CSV exported");
  };

  const handleResetDemo = () => {
    localStorage.removeItem(STORAGE_KEY);
    setState(INITIAL_STATE);
    setFactoryScope("ALL");
    setActiveModule("dashboard");
    notify("Demo data reset to v1.0 baseline");
  };

  const statusBadge = (status) => {
    const map = {
      Closed: "bg-emerald-100 text-emerald-800 border-emerald-200",
      "In progress": "bg-blue-100 text-blue-800 border-blue-200",
      Approved: "bg-indigo-100 text-indigo-800 border-indigo-200",
      "Pending approval": "bg-amber-100 text-amber-800 border-amber-200",
      "Awaiting factory manager verification": "bg-purple-100 text-purple-800 border-purple-200",
      "Rejected for further work": "bg-rose-100 text-rose-800 border-rose-200",
    };
    return map[status] || "bg-slate-100 text-slate-700 border-slate-200";
  };

  const renderContent = () => {
    switch (activeModule) {
      case "dashboard": {
        const emergencies = filterByFactory(state.complaints).filter((c) => c.isEmergency && c.status !== "Closed");
        const overduePMs = filterByFactory(state.pmSchedules).filter((p) => !p.completed && p.dueDate < "2026-12-20");
        return (
          <div className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
              {[
                { label: "Maintenance Spend MTD", value: formatPKR(kpis.spendMTD), sub: "Consolidated PKR" },
                { label: "Open Complaints", value: kpis.openComplaints, sub: "Active work orders" },
                { label: "Emergency Jobs", value: kpis.emergencyJobs, sub: "Verbal auth tracked" },
                { label: "Avg Downtime", value: `${kpis.avgDowntime} hrs`, sub: "Per complaint" },
                { label: "PM Compliance", value: `${kpis.pmCompliance}%`, sub: "Scheduled vs done" },
                { label: "Stock Value", value: formatPKR(kpis.stockValue), sub: "Store valuation" },
              ].map((k) => (
                <div key={k.label} className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
                  <div className="text-xs font-medium text-slate-500 uppercase tracking-wider">{k.label}</div>
                  <div className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">{k.value}</div>
                  <div className="text-xs text-slate-400 mt-1">{k.sub}</div>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm">
                <h3 className="font-semibold text-slate-800 mb-4">Factory Maintenance Spend (PKR)</h3>
                <div className="space-y-3">
                  {state.factories.map((f) => {
                    const spend = state.machines.filter((m) => m.factoryId === f.id).reduce((s, m) => s + m.costMTD, 0);
                    const pct = Math.min(100, Math.round((spend / 700000) * 100));
                    return (
                      <div key={f.id}>
                        <div className="flex justify-between text-sm mb-1">
                          <span className="font-medium text-slate-700">{f.name}</span>
                          <span className="tabular-nums font-semibold text-slate-900">{formatPKR(spend)}</span>
                        </div>
                        <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden">
                          <div className="h-full bg-slate-900 rounded-full" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm">
                <h3 className="font-semibold text-slate-800 mb-3">Emergency & Overdue PM Alerts</h3>
                <div className="space-y-2.5">
                  {emergencies.map((e) => (
                    <div key={e.id} className="flex items-start gap-3 p-3 rounded-lg bg-rose-50 border border-rose-200 text-sm">
                      <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                      <div>
                        <div className="font-semibold text-rose-900 tabular-nums">{e.id} — {e.title}</div>
                        <div className="text-xs text-rose-700">Auth: {e.emergencyAuth?.authorizer} • Status: {e.status}</div>
                      </div>
                    </div>
                  ))}
                  {overduePMs.map((p) => (
                    <div key={p.id} className="flex items-start gap-3 p-3 rounded-lg bg-amber-50 border border-amber-200 text-sm">
                      <CalendarClock className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                      <div>
                        <div className="font-semibold text-amber-900 tabular-nums">{p.id} — {p.title}</div>
                        <div className="text-xs text-amber-700">Due {p.dueDate} • Assigned: {p.assigned}</div>
                      </div>
                    </div>
                  ))}
                  {emergencies.length === 0 && overduePMs.length === 0 && (
                    <div className="text-sm text-slate-500">No critical alerts in selected factory scope.</div>
                  )}
                </div>
              </div>
            </div>
          </div>
        );
      }

      case "complaints": {
        const list = filterByFactory(state.complaints);
        return (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900">Complaints & Work Orders</h2>
                <p className="text-xs text-slate-500">Per-factory sequences: FA-MNT-000001, FB-MNT-000001, FC-MNT-000001</p>
              </div>
              <button
                onClick={() => setShowNewComplaint(true)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800"
              >
                <Plus className="w-4 h-4" /> New Complaint
              </button>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto shadow-sm">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3">WO #</th>
                    <th className="px-4 py-3">Factory / Dept</th>
                    <th className="px-4 py-3">Complaint</th>
                    <th className="px-4 py-3">Priority</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Est. Cost</th>
                    <th className="px-4 py-3">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {list.map((wo) => (
                    <tr key={wo.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                        {wo.id}
                        {wo.isEmergency && <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded bg-rose-600 text-white font-sans">EMG</span>}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">{wo.factoryId} • {wo.dept}</td>
                      <td className="px-4 py-3 font-medium text-slate-800">{wo.title}</td>
                      <td className="px-4 py-3">{wo.priority}</td>
                      <td className="px-4 py-3">
                        <span className={`text-xs px-2.5 py-1 rounded-full border font-medium whitespace-nowrap ${statusBadge(wo.status)}`}>
                          {wo.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums font-medium">{formatPKR(wo.estimatedCost)}</td>
                      <td className="px-4 py-3">
                        <button
                          onClick={() => setSelectedWO(wo)}
                          className="text-xs font-semibold text-indigo-600 hover:underline inline-flex items-center gap-1"
                        >
                          Inspect <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        );
      }

      case "factories":
        return (
          <div className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {state.factories.map((f) => (
                <div key={f.id} className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-mono px-2 py-0.5 rounded bg-slate-100 text-slate-700">{f.prefix}</span>
                    <span className="text-xs font-semibold text-emerald-700">Active</span>
                  </div>
                  <h3 className="font-bold text-slate-900 mt-3">{f.name}</h3>
                  <p className="text-xs text-slate-500 mt-1">Next Sequence: {f.prefix}-{String(f.seq).padStart(6, "0")}</p>
                  <div className="flex flex-wrap gap-1.5 mt-3">
                    {f.departments.map((d) => (
                      <span key={d} className="text-xs px-2 py-0.5 rounded-md bg-slate-100 text-slate-700">{d}</span>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            {role === "Super Admin" && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!newFactory.id || !newFactory.name) return;
                  const code = newFactory.id.toUpperCase();
                  setState((prev) => ({
                    ...prev,
                    factories: [
                      ...prev.factories,
                      { id: code, name: newFactory.name, prefix: newFactory.prefix || `${code}-MNT`, seq: 1, active: true, departments: [newFactory.dept || "General"] },
                    ],
                  }));
                  addAudit("CREATE_FACTORY", `Added factory ${code}`);
                  setNewFactory({ id: "", name: "", prefix: "", dept: "Utilities" });
                  notify(`Factory ${code} added`);
                }}
                className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm grid grid-cols-1 sm:grid-cols-5 gap-3"
              >
                <input required placeholder="Code (e.g. FD)" value={newFactory.id} onChange={(e) => setNewFactory({ ...newFactory, id: e.target.value })} className="border rounded-lg px-3 py-2 text-sm" />
                <input required placeholder="Factory Name" value={newFactory.name} onChange={(e) => setNewFactory({ ...newFactory, name: e.target.value })} className="border rounded-lg px-3 py-2 text-sm sm:col-span-2" />
                <input placeholder="Prefix (FD-MNT)" value={newFactory.prefix} onChange={(e) => setNewFactory({ ...newFactory, prefix: e.target.value })} className="border rounded-lg px-3 py-2 text-sm" />
                <button className="bg-slate-900 text-white rounded-lg px-4 py-2 text-sm font-medium">Add Factory</button>
              </form>
            )}
          </div>
        );

      case "machines":
        return (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filterByFactory(state.machines).map((m) => (
              <div key={m.id} className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-semibold text-slate-600">{m.code} • {m.factoryId}</span>
                    <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${m.criticality === "Critical" ? "bg-rose-100 text-rose-800" : "bg-slate-100 text-slate-700"}`}>
                      {m.criticality}
                    </span>
                  </div>
                  <h3 className="text-base font-bold text-slate-900 mt-1">{m.name}</h3>
                  <p className="text-xs text-slate-500">{m.manufacturer} {m.model} • {m.dept} ({m.location})</p>
                  <div className="grid grid-cols-3 gap-2 mt-4 text-xs bg-slate-50 p-3 rounded-lg">
                    <div><span className="text-slate-400 block">Condition</span><strong className="text-slate-800">{m.condition}</strong></div>
                    <div><span className="text-slate-400 block">Breakdowns</span><strong className="text-slate-800 tabular-nums">{m.breakdowns} ({m.downtimeHrs}h)</strong></div>
                    <div><span className="text-slate-400 block">Cost MTD</span><strong className="text-slate-800 tabular-nums">{formatPKR(m.costMTD)}</strong></div>
                  </div>
                </div>
                <button
                  onClick={() => setQrMachine(m)}
                  className="inline-flex items-center justify-center gap-2 w-full py-2 rounded-lg border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  <QrCode className="w-4 h-4" /> View Machine QR Profile
                </button>
              </div>
            ))}
          </div>
        );

      case "engineers":
        return (
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 border-b text-xs uppercase text-slate-500">
                <tr><th className="px-4 py-3">Name</th><th className="px-4 py-3">Role</th><th className="px-4 py-3">Factory</th><th className="px-4 py-3">Department</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {state.users.filter((u) => u.role.includes("Engineer") || u.role.includes("Manager")).map((u) => (
                  <tr key={u.id}>
                    <td className="px-4 py-3 font-medium text-slate-900">{u.name}</td>
                    <td className="px-4 py-3">{u.role}</td>
                    <td className="px-4 py-3">{u.factoryId}</td>
                    <td className="px-4 py-3">{u.dept}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );

      case "pm":
        return (
          <div className="space-y-4">
            <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto shadow-sm">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 border-b text-xs uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3">PM ID</th><th className="px-4 py-3">Frequency</th><th className="px-4 py-3">Task</th>
                    <th className="px-4 py-3">Due Date</th><th className="px-4 py-3">Readings</th><th className="px-4 py-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filterByFactory(state.pmSchedules).map((p) => {
                    const overdue = !p.completed && p.dueDate < "2026-12-20";
                    return (
                      <tr key={p.id}>
                        <td className="px-4 py-3 font-mono tabular-nums">{p.id}</td>
                        <td className="px-4 py-3">{p.frequency}</td>
                        <td className="px-4 py-3 font-medium">{p.title}</td>
                        <td className={`px-4 py-3 tabular-nums ${overdue ? "text-rose-600 font-semibold" : ""}`}>{p.dueDate} {overdue && "(Overdue)"}</td>
                        <td className="px-4 py-3">{p.readings}</td>
                        <td className="px-4 py-3">
                          {p.completed ? (
                            <span className="inline-flex items-center gap-1 text-emerald-700 text-xs font-semibold"><CheckCircle2 className="w-4 h-4" /> Completed</span>
                          ) : (
                            <button
                              onClick={() => {
                                setState((prev) => ({
                                  ...prev,
                                  pmSchedules: prev.pmSchedules.map((x) => (x.id === p.id ? { ...x, completed: true, dueDate: "2026-12-27" } : x)),
                                }));
                                addAudit("PM_COMPLETE", `Completed ${p.id} and rolled next due date`);
                                notify(`${p.id} completed; next due date scheduled`);
                              }}
                              className="px-3 py-1 rounded bg-slate-900 text-white text-xs font-medium"
                            >
                              Complete & Roll
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        );

      case "store":
        return (
          <div className="space-y-6">
            <form onSubmit={handleIssueStock} className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm flex flex-wrap items-end gap-3">
              <div>
                <label className="block text-xs text-slate-500 mb-1">Item</label>
                <select value={issueForm.itemId} onChange={(e) => setIssueForm({ ...issueForm, itemId: e.target.value })} className="border rounded-lg px-3 py-2 text-sm">
                  {state.stockItems.map((s) => <option key={s.id} value={s.id}>{s.code} — {s.name} ({s.qty})</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Qty</label>
                <input type="number" min="1" value={issueForm.qty} onChange={(e) => setIssueForm({ ...issueForm, qty: e.target.value })} className="border rounded-lg px-3 py-2 text-sm w-24" />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Approved Work Order (Mandatory)</label>
                <select value={issueForm.woId} onChange={(e) => setIssueForm({ ...issueForm, woId: e.target.value })} className="border rounded-lg px-3 py-2 text-sm">
                  {state.complaints.map((c) => <option key={c.id} value={c.id}>{c.id} ({c.status})</option>)}
                </select>
              </div>
              <button className="px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium">Issue Stock</button>
            </form>

            <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto shadow-sm">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 border-b text-xs uppercase text-slate-500">
                  <tr><th className="px-4 py-3">Code</th><th className="px-4 py-3">Item</th><th className="px-4 py-3">Factory</th><th className="px-4 py-3 text-right">Qty</th><th className="px-4 py-3 text-right">Value (PKR)</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filterByFactory(state.stockItems).map((s) => (
                    <tr key={s.id}>
                      <td className="px-4 py-3 font-mono">{s.code}</td>
                      <td className="px-4 py-3 font-medium">{s.name}</td>
                      <td className="px-4 py-3">{s.factoryId}</td>
                      <td className={`px-4 py-3 text-right tabular-nums font-semibold ${s.qty < s.minLevel ? "text-rose-600" : ""}`}>{s.qty} {s.uom}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{formatPKR(s.qty * s.unitCost)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        );

      case "materials":
        return (
          <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto shadow-sm">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 border-b text-xs uppercase text-slate-500">
                <tr><th className="px-4 py-3">MR #</th><th className="px-4 py-3">Item (China List)</th><th className="px-4 py-3">WO Ref</th><th className="px-4 py-3">Delivery</th><th className="px-4 py-3">Stage</th><th className="px-4 py-3 text-right">Est. PKR</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filterByFactory(state.materialRequests).map((mr) => (
                  <tr key={mr.id}>
                    <td className="px-4 py-3 font-mono">{mr.id}</td>
                    <td className="px-4 py-3 font-medium">{mr.itemName}</td>
                    <td className="px-4 py-3 font-mono">{mr.woRef}</td>
                    <td className="px-4 py-3 tabular-nums">{mr.deliveredQty} / {mr.qty}</td>
                    <td className="px-4 py-3"><span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 text-xs font-medium">{mr.stage}</span></td>
                    <td className="px-4 py-3 text-right tabular-nums">{formatPKR(mr.estCostPKR)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );

      case "purchases":
        return (
          <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto shadow-sm">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 border-b text-xs uppercase text-slate-500">
                <tr><th className="px-4 py-3">PO #</th><th className="px-4 py-3">Linked MR</th><th className="px-4 py-3">Vendor</th><th className="px-4 py-3">Status</th><th className="px-4 py-3 text-right">Amount (PKR)</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filterByFactory(state.purchaseOrders).map((po) => (
                  <tr key={po.id}>
                    <td className="px-4 py-3 font-mono font-semibold">{po.id}</td>
                    <td className="px-4 py-3 font-mono">{po.mrId}</td>
                    <td className="px-4 py-3">{state.vendors.find((v) => v.id === po.vendorId)?.name || po.vendorId}</td>
                    <td className="px-4 py-3">{po.status}</td>
                    <td className="px-4 py-3 text-right tabular-nums font-semibold">{formatPKR(po.amountPKR)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );

      case "vendors":
        return (
          <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto shadow-sm">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 border-b text-xs uppercase text-slate-500">
                <tr><th className="px-4 py-3">Vendor</th><th className="px-4 py-3">Origin</th><th className="px-4 py-3">Rating</th><th className="px-4 py-3">On-Time</th><th className="px-4 py-3 text-right">Spend (PKR)</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {state.vendors.map((v) => (
                  <tr key={v.id}>
                    <td className="px-4 py-3 font-medium">{v.name}</td>
                    <td className="px-4 py-3">{v.country}</td>
                    <td className="px-4 py-3 tabular-nums">{v.rating} / 5.0</td>
                    <td className="px-4 py-3 tabular-nums">{v.onTimePct}%</td>
                    <td className="px-4 py-3 text-right tabular-nums">{formatPKR(v.totalSpendPKR)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );

      case "safety":
        return (
          <div className="space-y-4">
            <div className="text-xs text-slate-500">Permit types supported: {PERMIT_TYPES.join(" • ")}</div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filterByFactory(state.permits).map((ptw) => (
                <div key={ptw.id} className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-bold">{ptw.id} • {ptw.type}</span>
                    <span className={`text-xs px-2 py-0.5 rounded-full font-semibold ${ptw.cleared ? "bg-emerald-100 text-emerald-800" : "bg-rose-100 text-rose-800"}`}>
                      {ptw.cleared ? "Cleared" : "Gated / Pending"}
                    </span>
                  </div>
                  <div className="text-xs text-slate-600">WO: <span className="font-mono">{ptw.woRef}</span> • Hazards: {ptw.hazards}</div>
                  <div className="text-xs text-slate-500">Precautions: {ptw.precautions}</div>
                  <button
                    onClick={() => {
                      if (!["Safety Officer", "Super Admin"].includes(role)) {
                        notify("Only Safety Officer or Super Admin can toggle permit clearance.");
                        return;
                      }
                      setState((prev) => ({
                        ...prev,
                        permits: prev.permits.map((x) => (x.id === ptw.id ? { ...x, cleared: !x.cleared, approvedBy: role } : x)),
                      }));
                      addAudit("PTW_CLEARANCE", `${ptw.id} cleared=${!ptw.cleared}`);
                      notify(`${ptw.id} clearance updated`);
                    }}
                    className="mt-2 px-3 py-1.5 rounded-lg border text-xs font-medium hover:bg-slate-50"
                  >
                    Toggle Clearance Gate
                  </button>
                </div>
              ))}
            </div>
          </div>
        );

      case "attendance":
        return (
          <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto shadow-sm">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 border-b text-xs uppercase text-slate-500">
                <tr><th className="px-4 py-3">Engineer</th><th className="px-4 py-3">Shift</th><th className="px-4 py-3">Check-In</th><th className="px-4 py-3">OT (hrs)</th><th className="px-4 py-3">WO Labor Hrs (Separate)</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filterByFactory(state.attendance).map((a) => (
                  <tr key={a.id}>
                    <td className="px-4 py-3 font-medium">{a.engineer}</td>
                    <td className="px-4 py-3">{a.shift}</td>
                    <td className="px-4 py-3 font-mono">{a.checkIn}</td>
                    <td className="px-4 py-3 tabular-nums">{a.otHrs}h</td>
                    <td className="px-4 py-3 tabular-nums font-semibold text-indigo-700">{a.woHoursLogged}h</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );

      case "reports": {
        const checkedCount = state.checklist.filter(Boolean).length;
        return (
          <div className="space-y-6">
            <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <select value={reportType} onChange={(e) => setReportType(e.target.value)} className="border rounded-lg px-3 py-2 text-sm">
                    <option value="complaints">Complaint & Cost Register</option>
                    <option value="stock">Stock Balance (PKR)</option>
                    <option value="breakdown">Breakdown & Downtime Report</option>
                  </select>
                  {reportType === "complaints" && (
                    <select value={reportStatus} onChange={(e) => setReportStatus(e.target.value)} className="border rounded-lg px-3 py-2 text-sm">
                      <option value="ALL">All Statuses</option>
                      {WORKFLOW_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                    </select>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <button onClick={handleExportCSV} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium">
                    <Download className="w-3.5 h-3.5" /> Export CSV/Excel
                  </button>
                  <button onClick={() => window.print()} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-medium hover:bg-slate-50">
                    <Printer className="w-3.5 h-3.5" /> Print / PDF
                  </button>
                </div>
              </div>
              <div className="text-xs text-slate-500">
                Scope: <strong>{factoryScope}</strong> • Currency: <strong>PKR</strong> • Rows ready for export
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm">
              <div className="flex items-center justify-between mb-3">
                <div>
                  <h3 className="font-bold text-slate-900">18-Point Final Acceptance Checklist (Prototype QA Tracking)</h3>
                  <p className="text-xs text-slate-500">Stored locally for QA verification; checking items does not alter backend behavior.</p>
                </div>
                <span className="text-sm font-bold tabular-nums px-3 py-1 rounded-full bg-slate-100 text-slate-800">{checkedCount}/18 checked</span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {CHECKLIST_18.map((item, idx) => {
                  const done = state.checklist[idx];
                  return (
                    <button
                      key={item}
                      onClick={() =>
                        setState((prev) => ({
                          ...prev,
                          checklist: prev.checklist.map((v, i) => (i === idx ? !v : v)),
                        }))
                      }
                      className="flex items-start gap-2.5 text-left p-2.5 rounded-lg border border-slate-100 hover:bg-slate-50 text-xs"
                    >
                      {done ? <CheckSquare className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" /> : <Square className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />}
                      <span className={done ? "text-slate-500 line-through" : "text-slate-700"}>{item}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        );
      }

      case "notifications":
        return (
          <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100 shadow-sm">
            {state.notifications.map((n) => (
              <div key={n.id} className={`p-4 flex items-center justify-between ${n.read ? "opacity-60" : "bg-slate-50/70"}`}>
                <div>
                  <div className="font-semibold text-sm text-slate-900">{n.title}</div>
                  <div className="text-xs text-slate-500">{n.detail} • {n.factoryId} • {n.ts}</div>
                </div>
                {!n.read && (
                  <button
                    onClick={() =>
                      setState((prev) => ({
                        ...prev,
                        notifications: prev.notifications.map((x) => (x.id === n.id ? { ...x, read: true } : x)),
                      }))
                    }
                    className="text-xs font-medium text-indigo-600 hover:underline"
                  >
                    Mark read
                  </button>
                )}
              </div>
            ))}
          </div>
        );

      case "users":
        return (
          <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto shadow-sm">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 border-b text-xs uppercase text-slate-500">
                <tr><th className="px-4 py-3">User</th><th className="px-4 py-3">Role</th><th className="px-4 py-3">Factory Access</th><th className="px-4 py-3">Email</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {state.users.map((u) => (
                  <tr key={u.id}>
                    <td className="px-4 py-3 font-medium">{u.name}</td>
                    <td className="px-4 py-3">{u.role}</td>
                    <td className="px-4 py-3 font-mono">{u.factoryId}</td>
                    <td className="px-4 py-3 text-slate-500">{u.email}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );

      case "admin":
        return (
          <div className="space-y-6">
            <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-bold text-slate-900">Super Admin Module Activation Control</h3>
                  <p className="text-xs text-slate-500">Disabled modules disappear from navigation; historical data remains intact.</p>
                </div>
                <button
                  onClick={handleResetDemo}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-rose-200 text-rose-700 text-xs font-medium hover:bg-rose-50"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> Reset Demo Data
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                {MODULES.map((m) => {
                  const enabled = state.moduleEnabled[m.id];
                  return (
                    <button
                      key={m.id}
                      onClick={() => handleToggleModule(m.id)}
                      className={`flex items-center justify-between p-3 rounded-lg border text-xs font-medium ${enabled ? "bg-emerald-50/50 border-emerald-200 text-slate-900" : "bg-slate-50 border-slate-200 text-slate-400"}`}
                    >
                      <span className="truncate">{m.label}</span>
                      {enabled ? <Unlock className="w-3.5 h-3.5 text-emerald-600 shrink-0" /> : <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm">
              <h3 className="font-bold text-slate-900 mb-3">System Audit Logs</h3>
              <div className="space-y-2 max-h-72 overflow-y-auto text-xs font-mono">
                {state.auditLogs.map((a) => (
                  <div key={a.id} className="p-2.5 rounded bg-slate-50 border border-slate-100 flex flex-wrap gap-2">
                    <span className="text-slate-400">{a.ts}</span>
                    <span className="font-semibold text-indigo-700">{a.actor}</span>
                    <span className="px-1.5 py-0.5 rounded bg-slate-200 text-slate-800">{a.action}</span>
                    <span className="text-slate-700">{a.detail}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        );

      default:
        return null;
    }
  };

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900 flex flex-col">
      {/* Top Header */}
      <header className="sticky top-0 z-30 bg-white border-b border-slate-200 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-[#0f172a] text-white flex items-center justify-center font-bold text-sm">BF</div>
          <div>
            <div className="font-bold text-sm leading-tight">FACTORY FMMS <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 ml-1">v1.0</span></div>
            <div className="text-[11px] text-slate-500">Authenticated • PKR • Multi-Factory</div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Web / Android Toggle */}
          <div className="inline-flex rounded-lg border border-slate-200 p-0.5 bg-slate-50 text-xs">
            <button onClick={() => setDeviceMode("web")} className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md ${deviceMode === "web" ? "bg-slate-900 text-white" : "text-slate-600"}`}>
              <Monitor className="w-3.5 h-3.5" /> Web
            </button>
            <button onClick={() => setDeviceMode("android")} className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md ${deviceMode === "android" ? "bg-slate-900 text-white" : "text-slate-600"}`}>
              <Smartphone className="w-3.5 h-3.5" /> Android
            </button>
          </div>

          {/* Factory Scope */}
          <select value={factoryScope} onChange={(e) => setFactoryScope(e.target.value)} className="border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-medium bg-white">
            <option value="ALL">All Factories (Consolidated)</option>
            {state.factories.map((f) => <option key={f.id} value={f.id}>{f.name} ({f.id})</option>)}
          </select>

          <div className="text-xs text-slate-500 px-2 py-1.5 rounded-lg border border-slate-200 bg-slate-50">{userEmail} · {role}</div>

          {/* Notifications */}
          <button onClick={() => setNotifOpen((v) => !v)} className="relative p-2 rounded-lg border border-slate-200 hover:bg-slate-50">
            <Bell className="w-4 h-4 text-slate-700" />
            {unreadCount > 0 && (
              <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                {unreadCount}
              </span>
            )}
          </button>
        </div>
      </header>

      {/* Main Layout */}
      <div className="flex-1 flex min-h-0">
        {/* Sidebar */}
        {deviceMode === "web" && (
          <aside className="w-64 shrink-0 bg-[#0f172a] text-slate-300 p-3 space-y-1 hidden md:block">
            {allowedModules.map((m) => {
              const Icon = m.icon;
              const active = activeModule === m.id;
              return (
                <button
                  key={m.id}
                  onClick={() => setActiveModule(m.id)}
                  className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium transition ${active ? "bg-white/10 text-white" : "hover:bg-white/5 text-slate-400"}`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{m.label}</span>
                </button>
              );
            })}
          </aside>
        )}

        {/* Workspace */}
        <main className="flex-1 p-4 md:p-6 overflow-y-auto">
          <div className="max-w-7xl mx-auto mb-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-900">Authenticated preview: login, account role and module switches use Supabase. Operational records shown in the current screens are still sample/demo data and are not yet live database records.</div>
          <div className={deviceMode === "android" ? "max-w-md mx-auto bg-white rounded-3xl border-4 border-slate-900 shadow-xl p-4 space-y-4" : "max-w-7xl mx-auto"}>
            {deviceMode === "android" && (
              <div className="flex items-center justify-between bg-slate-900 text-white rounded-2xl px-3.5 py-2.5 text-xs">
                <span className="font-semibold">Android Field Mode</span>
                <div className="flex items-center gap-2">
                  <button onClick={() => setAndroidScanNotice(true)} className="inline-flex items-center gap-1 px-2 py-1 rounded bg-white/15">
                    <QrCode className="w-3.5 h-3.5" /> QR Scan
                  </button>
                  <button onClick={() => notify("Camera photo queued for offline sync")} className="inline-flex items-center gap-1 px-2 py-1 rounded bg-white/15">
                    <Camera className="w-3.5 h-3.5" /> Photo
                  </button>
                </div>
              </div>
            )}

            {deviceMode === "android" && (
              <div className="flex gap-1.5 overflow-x-auto pb-1">
                {allowedModules.map((m) => (
                  <button
                    key={m.id}
                    onClick={() => setActiveModule(m.id)}
                    className={`px-3 py-1.5 rounded-full text-xs whitespace-nowrap font-medium ${activeModule === m.id ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-600"}`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            )}

            {renderContent()}
          </div>
        </main>
      </div>

      {/* Notifications Drawer */}
      {notifOpen && (
        <div className="fixed inset-0 z-50 bg-black/30 flex justify-end" onClick={() => setNotifOpen(false)}>
          <div className="w-full max-w-sm bg-white h-full p-4 shadow-2xl space-y-3 overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b pb-2.5">
              <h3 className="font-bold text-sm">Notifications ({unreadCount} unread)</h3>
              <button onClick={() => setNotifOpen(false)}><X className="w-4 h-4" /></button>
            </div>
            {state.notifications.map((n) => (
              <div key={n.id} className="p-3 rounded-lg border border-slate-100 text-xs space-y-1">
                <div className="font-semibold text-slate-900">{n.title}</div>
                <div className="text-slate-500">{n.detail}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* New Complaint Modal */}
      {showNewComplaint && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <form onSubmit={handleCreateComplaint} className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-slate-900">Register New Complaint</h3>
              <button type="button" onClick={() => setShowNewComplaint(false)}><X className="w-4 h-4" /></button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div>
                <label className="block text-xs text-slate-500 mb-1">Factory</label>
                <select value={ncForm.factoryId} onChange={(e) => setNcForm({ ...ncForm, factoryId: e.target.value })} className="w-full border rounded-lg px-3 py-2">
                  {state.factories.map((f) => <option key={f.id} value={f.id}>{f.id} ({f.prefix})</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Priority</label>
                <select value={ncForm.priority} onChange={(e) => setNcForm({ ...ncForm, priority: e.target.value, isEmergency: e.target.value === "Emergency" })} className="w-full border rounded-lg px-3 py-2">
                  <option>Normal</option>
                  <option>High</option>
                  <option>Emergency</option>
                </select>
              </div>
            </div>
            <input required placeholder="Complaint description" value={ncForm.title} onChange={(e) => setNcForm({ ...ncForm, title: e.target.value })} className="w-full border rounded-lg px-3 py-2 text-sm" />
            <div className="grid grid-cols-2 gap-3 text-sm">
              <input type="number" placeholder="Estimated Cost (PKR)" value={ncForm.estimatedCost} onChange={(e) => setNcForm({ ...ncForm, estimatedCost: e.target.value })} className="border rounded-lg px-3 py-2" />
              <input placeholder="Assigned Engineer" value={ncForm.assignedEngineer} onChange={(e) => setNcForm({ ...ncForm, assignedEngineer: e.target.value })} className="border rounded-lg px-3 py-2" />
            </div>

            {(ncForm.priority === "Emergency" || ncForm.isEmergency) && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 space-y-2 text-xs">
                <div className="font-bold text-rose-800 flex items-center gap-1.5"><ShieldAlert className="w-4 h-4" /> Emergency Verbal Authorization</div>
                <input required placeholder="Authorizer name & title" value={ncForm.authorizer} onChange={(e) => setNcForm({ ...ncForm, authorizer: e.target.value })} className="w-full border rounded-lg px-2.5 py-1.5 bg-white" />
                <input required placeholder="Reason for emergency override" value={ncForm.authReason} onChange={(e) => setNcForm({ ...ncForm, authReason: e.target.value })} className="w-full border rounded-lg px-2.5 py-1.5 bg-white" />
              </div>
            )}

            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowNewComplaint(false)} className="px-4 py-2 rounded-lg border text-sm">Cancel</button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium">Submit Complaint</button>
            </div>
          </form>
        </div>
      )}

      {/* Work Order Detail & Engineer Site Log Modal */}
      {selectedWO && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-5 shadow-2xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="font-mono text-xs font-bold text-slate-500">{selectedWO.id} • {selectedWO.factoryId} / {selectedWO.dept}</div>
                <h3 className="text-lg font-bold text-slate-900">{selectedWO.title}</h3>
              </div>
              <button onClick={() => setSelectedWO(null)}><X className="w-5 h-5" /></button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select value={selectedWO.status} onChange={(e) => handleStatusChange(selectedWO.id, e.target.value)} className="border rounded-lg px-3 py-1.5 text-xs font-semibold">
                {WORKFLOW_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
              <button
                onClick={() => handleVerifyFM(selectedWO.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${selectedWO.verifiedByFM ? "bg-emerald-100 text-emerald-800" : "bg-indigo-600 text-white"}`}
              >
                {selectedWO.verifiedByFM ? "FM Verified ✓" : "Factory Manager Verify"}
              </button>
            </div>

            <div className="space-y-2">
              <h4 className="text-xs font-bold uppercase text-slate-500">Chronological Site Activity Log</h4>
              {selectedWO.logs.length === 0 && <div className="text-xs text-slate-400">No site logs recorded yet.</div>}
              {selectedWO.logs.map((l, i) => (
                <div key={i} className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs space-y-1">
                  <div className="font-semibold text-slate-800">{l.ts} • {l.engineer} • {l.hours}h labor</div>
                  <div>Inspection: {l.inspection} | Diagnosis: {l.diagnosis}</div>
                  <div>Work: {l.work} | Parts: {l.parts || "None"} | Test: {l.testing}</div>
                </div>
              ))}
            </div>

            <form onSubmit={handleAddEngineerLog} className="border-t pt-4 space-y-2.5 text-xs">
              <div className="font-bold text-slate-800 flex items-center gap-1.5"><Wrench className="w-4 h-4" /> Append Engineer Site Report</div>
              <div className="grid grid-cols-2 gap-2">
                <input required placeholder="Initial inspection" value={logForm.inspection} onChange={(e) => setLogForm({ ...logForm, inspection: e.target.value })} className="border rounded-lg px-2.5 py-1.5" />
                <input required placeholder="Diagnosis / Root cause" value={logForm.diagnosis} onChange={(e) => setLogForm({ ...logForm, diagnosis: e.target.value })} className="border rounded-lg px-2.5 py-1.5" />
                <input required placeholder="Work performed" value={logForm.work} onChange={(e) => setLogForm({ ...logForm, work: e.target.value })} className="border rounded-lg px-2.5 py-1.5" />
                <input type="number" step="0.5" min="0.5" placeholder="Labor hours" value={logForm.hours} onChange={(e) => setLogForm({ ...logForm, hours: e.target.value })} className="border rounded-lg px-2.5 py-1.5" />
                <input placeholder="Parts consumed" value={logForm.parts} onChange={(e) => setLogForm({ ...logForm, parts: e.target.value })} className="border rounded-lg px-2.5 py-1.5" />
                <input placeholder="Testing results" value={logForm.testing} onChange={(e) => setLogForm({ ...logForm, testing: e.target.value })} className="border rounded-lg px-2.5 py-1.5" />
              </div>
              <button className="px-4 py-2 rounded-lg bg-slate-900 text-white font-medium">Save Site Log</button>
            </form>
          </div>
        </div>
      )}

      {/* QR Machine Modal */}
      {qrMachine && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onClick={() => setQrMachine(null)}>
          <div className="bg-white rounded-2xl max-w-xs w-full p-6 text-center space-y-3 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="text-xs font-mono text-slate-500">{qrMachine.code}</div>
            <h3 className="font-bold text-slate-900">{qrMachine.name}</h3>
            <QRCodeSVG value={`${qrMachine.factoryId}:${qrMachine.code}`} />
            <div className="text-xs text-slate-500">Scan opens machine profile & history ({formatPKR(qrMachine.costMTD)} MTD)</div>
            <button onClick={() => setQrMachine(null)} className="w-full py-2 rounded-lg bg-slate-900 text-white text-xs font-medium">Close</button>
          </div>
        </div>
      )}

      {/* Android QR Scan Quick Picker */}
      {androidScanNotice && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onClick={() => setAndroidScanNotice(false)}>
          <div className="bg-white rounded-2xl max-w-sm w-full p-5 space-y-3 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-bold text-sm">Simulated Android QR Scanner</h3>
            <p className="text-xs text-slate-500">Select a machine tag to open its QR profile:</p>
            {state.machines.map((m) => (
              <button
                key={m.id}
                onClick={() => {
                  setAndroidScanNotice(false);
                  setQrMachine(m);
                }}
                className="w-full text-left px-3 py-2 rounded-lg border text-xs hover:bg-slate-50 flex justify-between"
              >
                <span className="font-mono font-semibold">{m.code}</span>
                <span>{m.name}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Toast */}
      {toast && (
        <div className="fixed bottom-4 right-4 z-50 bg-slate-900 text-white text-xs font-medium px-4 py-2.5 rounded-xl shadow-lg flex items-center gap-2">
          <Activity className="w-4 h-4 text-emerald-400" />
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
}