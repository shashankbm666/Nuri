import { measures, readingValue, summarizeHistory, interpretHistory } from "../services/readingTrends";
import { useDemoQueue } from "../services/demoQueue";
import { createReadingLoader, sendRobotCommand } from "../services/clinicalApi";
import React, { useState, useEffect, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import {
  Stethoscope,
  Users,
  Heart,
  Activity,
  Thermometer,
  ArrowLeft,
  Search,
  X,
  AlertTriangle,
  Inbox,
  UserCheck,
  MapPin,
  SlidersHorizontal,
  WifiOff,
  User,
  ChevronDown,
  Sparkles,
} from "lucide-react";
import ThemeToggle from "../components/ThemeToggle";
import PatientTriageDetailCard from "../components/PatientTriageDetailCard";
import { useOpd } from "../context/OpdContext";
import { useDoctorAuth } from "../auth/DoctorAuthContext";

const BACKEND_URL = import.meta.env.VITE_BACKEND_URL || "http://localhost:5000";
const READING_POLL_INTERVAL = 10000;

function PatientAssistant({ patient, readings, loaded }) {
  const [open, setOpen] = useState(Boolean(patient.demoReadings));
  const trigger = React.useRef(null);
  useEffect(() => {
    if (!open) return;
    function closeOnEscape(event) {
      if (event.key !== "Escape") return;
      setOpen(false);
      trigger.current?.focus({ preventScroll: true });
    }
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [open]);
  const lines = open ? summarizeHistory(readings) : [];
  const insight = interpretHistory(lines);
  const formatTime = row => new Date(row.timestamp).toLocaleString(undefined, {
    day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit",
  });
  return (
    <div className="fixed bottom-4 right-4 sm:bottom-6 sm:right-6 z-40 flex flex-col items-end gap-3 text-sm"
      >
      <button ref={trigger} type="button" aria-expanded={open} aria-controls={open ? "patient-assistant" : undefined}
        onClick={() => setOpen(!open)}
        className="order-last flex items-center gap-2 rounded-full bg-blue-700 hover:bg-blue-800 text-white px-4 py-3 font-semibold shadow-lg">
        {open ? <X size={18} /> : <Sparkles size={18} />}{open ? "Close assistant" : "Nuri assistant"}
      </button>
      {open && <section id="patient-assistant" aria-label="Reading changes" aria-live="polite"
        className="w-[min(22rem,calc(100vw-2rem))] max-h-[calc(100dvh-7rem)] overflow-y-auto p-5 rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-xl dark:border-slate-700 dark:bg-slate-900 dark:text-white">
        <h2 className="font-semibold text-base">What stands out</h2>
        <p className="mt-1 mb-3 text-slate-600 dark:text-slate-300 break-words">{patient.name} · {patient.id}</p>
        {!loaded ? <p>Reading history is unavailable.</p> :
          !lines.length ? <p>{readings.length < 2 ? "No comparison yet. Two readings are needed." :
            readings[0]?.source !== readings[1]?.source ? "Recording sources differ. Review the original readings before comparing them." :
            "No reliable comparison. Check measurement values and timestamps."}</p> :
          <>
            <p className="mb-2 text-xs text-slate-500 dark:text-slate-400">
              {formatTime(readings[Math.max(...lines.map(line => line.values.length)) - 1])} → {formatTime(readings[0])}
            </p>
            <p className="leading-relaxed">{insight.takeaway}</p>
            {lines.length < measures.length && <p className="mt-2 text-xs">Incomplete data. Compared only {lines.map(line => line.label).join(", ")}.</p>}
            <div className="mt-4 border-l-2 border-blue-500 pl-3">
              <h3 className="font-semibold">Worth checking</h3>
              <p className="mt-1 leading-relaxed">{insight.question}</p>
              {insight.url && <a className="text-xs underline" href={insight.url} target="_blank" rel="noreferrer">{insight.reference}</a>}
            </div>
            <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">For clinician review. Clinical accuracy has not been validated.</p>
            <details className="mt-4 pt-3 border-t border-slate-200 dark:border-slate-700 space-y-2">
              <summary className="cursor-pointer font-semibold text-blue-700 dark:text-blue-300">See supporting readings</summary>
              <p className="text-xs">Latest comparison · {formatTime(readings[1])} → {formatTime(readings[0])}</p>
              {lines.map(({ label, change, values }) => <p key={label}><strong>{label}</strong> {change}.
                <span className="block text-xs tabular-nums">{values.slice().reverse().join(" → ")}</span></p>)}
            </details>
          </>}
      </section>}
    </div>
  );
}
const CONFIGURED_SEATS = ["R2", "R1", "L1", "L2"];

const PRIORITY_WEIGHTS = { red: 5, orange: 4, yellow: 3, green: 2, blue: 1 };
const PRIORITY_MARKER = {
  red: { label: "RED · Immediate", dot: "bg-rose-600", pill: "bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800" },
  orange: { label: "ORANGE · Very Urgent", dot: "bg-amber-500", pill: "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800" },
  yellow: { label: "YELLOW · Urgent", dot: "bg-yellow-500", pill: "bg-yellow-50 text-yellow-800 border-yellow-200 dark:bg-yellow-950/50 dark:text-yellow-300 dark:border-yellow-800" },
  green: { label: "GREEN · Standard", dot: "bg-emerald-600", pill: "bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800" },
  blue: { label: "BLUE · Non-urgent", dot: "bg-slate-500", pill: "bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700" },
};
const STATUS_BADGE = {
  "Waiting for vitals": "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300",
  "Ready to see": "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300",
  "In consultation": "bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300",
  "Complete": "bg-slate-200 text-slate-700 dark:bg-zinc-800 dark:text-zinc-300",
};

export default function DoctorDashboard(props) {
  const cases = useDemoQueue();
  return <DoctorWorkspace key={cases ? "demo" : "queue"} {...props} cases={cases} />;
}

function DoctorWorkspace({ darkMode, setDarkMode, cases }) {
  const demo = Boolean(cases);
  const navigate = useNavigate();
  const { patients: allPatients, queueLoading: loading, dischargePatient } = useOpd();
  const queueLoading = !demo && loading;
  const { logout: doctorLogout } = useDoctorAuth();

  const [searchQuery, setSearchQuery] = useState("");
  const [selectedPatientId, setSelectedPatientId] = useState(cases?.[0].id ?? null);
  const [opsOpen, setOpsOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);

  const [showPreviousReadings, setShowPreviousReadings] = useState(false);
  const [readingRefresh, setReadingRefresh] = useState(0);
  const [robotBusy, setRobotBusy] = useState(false);
  const [robotMessage, setRobotMessage] = useState("");
  // Backend polling & connection state
  const [readingResult, setReadingResult] = useState(null);
  const [patientVisitResult, setPatientVisitResult] = useState(null);
  const [unassignedReadings, setUnassignedReadings] = useState([]);
  const [seats, setSeats] = useState(null);
  const [queueOnline, setQueueOnline] = useState(true);
  const [lastUpdated, setLastUpdated] = useState(null);

  const handleSwitchRole = () => {
    doctorLogout();
    navigate("/");
  };

  const normalizedVisits = cases ?? allPatients.map((p) => ({ ...p, visitStatus: "Status unavailable", priorityConfirmed: false }));

  // The legacy API does not identify visits; do not infer that patients arrived today.
  const todaysQueue = normalizedVisits.filter((p) => p.inQueue);
  const sortedQueue = [...todaysQueue].sort((a, b) => {
    const weightDiff =
      (PRIORITY_WEIGHTS[b.triage?.computedPriority || "blue"] || 1) -
      (PRIORITY_WEIGHTS[a.triage?.computedPriority || "blue"] || 1);
    if (weightDiff !== 0) return weightDiff;
    return (b.timeWaitingMinutes ?? -1) - (a.timeWaitingMinutes ?? -1);
  });

  // Compact search inside queue
  const visibleQueue = searchQuery.trim()
    ? sortedQueue.filter(
        (p) =>
          p.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
          p.id.toLowerCase().includes(searchQuery.toLowerCase()) ||
          (p.triage?.chiefComplaint || "").toLowerCase().includes(searchQuery.toLowerCase())
      )
    : sortedQueue;

  const selectedPatient = selectedPatientId
    ? normalizedVisits.find((p) => p.id === selectedPatientId) || null
    : null;

  useEffect(() => {
    let active = true;
    const auth0Sub = selectedPatient?.auth0Sub;
    setPatientVisitResult(null);
    if (!auth0Sub) return undefined;
    const controller = new AbortController();
    const load = async () => {
      try {
        const response = await fetch(`${BACKEND_URL}/api/patients/${encodeURIComponent(auth0Sub)}/visits`, { signal: controller.signal });
        if (!response.ok) return;
        const json = await response.json();
        if (active) setPatientVisitResult({ auth0Sub, visits: Array.isArray(json.data) ? json.data : [] });
      } catch {
        // The existing patient and reading panels remain available if history is offline.
      }
    };
    load();
    return () => { active = false; controller.abort(); };
  }, [selectedPatient?.auth0Sub]);

  const backendReadings = demo ? selectedPatient?.demoReadings ?? [] : readingResult && readingResult.auth0Sub === selectedPatient?.auth0Sub ? readingResult.data : [];
  const patientVisits = selectedPatient?.auth0Sub && patientVisitResult?.auth0Sub === selectedPatient.auth0Sub ? patientVisitResult.visits : [];
  const latestPatientVisit = patientVisits.find((visit) => !visit.legacy_reading) || null;

  const fetchUnassignedReadings = useCallback(async () => {
    try {
      const res = await fetch(`${BACKEND_URL}/api/readings/unassigned`);
      if (res.ok) {
        const json = await res.json();
        setUnassignedReadings(json.data || []);
        setQueueOnline(true);
        setLastUpdated(new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }));
      } else {
        setQueueOnline(false);
      }
    } catch {
      setQueueOnline(false);
    }
  }, []);

  const fetchSeats = useCallback(async () => {
    try {
      const res = await fetch(`${BACKEND_URL}/api/seats`);
      if (res.ok) {
        const json = await res.json();
        setSeats(Array.isArray(json.data) ? json.data : null);
      } else {
        setSeats(null);
      }
    } catch {
      setSeats(null);
    }
  }, []);

  const releaseSeat = async (seatName) => {
    try {
      const res = await fetch(`${BACKEND_URL}/api/seats/${seatName}/release`, { method: "PATCH" });
      if (res.ok) fetchSeats();
    } catch (err) {
      console.error("Failed to release seat", err);
    }
  };

  const assignReading = async (readingId, auth0Sub) => {
    try {
      const patRes = await fetch(`${BACKEND_URL}/api/patients/${encodeURIComponent(auth0Sub)}`);
      if (!patRes.ok) return;
      const patJson = await patRes.json();
      const postgresPatientId = patJson.data?.id;
      if (!postgresPatientId) return;

      const res = await fetch(`${BACKEND_URL}/api/readings/${readingId}/assign`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ patient_id: postgresPatientId }),
      });
      if (res.ok) {
        setUnassignedReadings((prev) => prev.filter((r) => r.id !== readingId));
        if (selectedPatient?.auth0Sub === auth0Sub) setReadingRefresh((value) => value + 1);
      }
    } catch (err) {
      console.error("Failed to assign reading", err);
    }
  };

  useEffect(() => {
    if (demo) return;
    fetchUnassignedReadings();
    fetchSeats();
    const interval = setInterval(() => { fetchUnassignedReadings(); fetchSeats(); }, READING_POLL_INTERVAL);
    return () => clearInterval(interval);
  }, [demo, fetchUnassignedReadings, fetchSeats]);

  useEffect(() => {
    const auth0Sub = selectedPatient?.auth0Sub;
    setReadingResult(null);
    setShowPreviousReadings(false);
    if (!auth0Sub) return;
    const loader = createReadingLoader(fetch, (data) => {
      setReadingResult({ auth0Sub, data });
      setQueueOnline(true);
      setLastUpdated(new Date().toLocaleTimeString());
    }, () => { setReadingResult(null); setQueueOnline(false); });
    const refresh = () => loader.load(BACKEND_URL, auth0Sub);
    refresh();
    const interval = setInterval(refresh, READING_POLL_INTERVAL);
    return () => { clearInterval(interval); loader.dispose(); };
  }, [selectedPatient?.auth0Sub, selectedPatientId, readingRefresh]);

  // Effective connection state (allows testing offline state in demo mode)
  const isEffectiveOnline = queueOnline;

  // Build normalized reading slots for the selected patient (never show missing as 0)
  const resolveVitals = () => {
    if (!selectedPatient) return null;

    const latest = backendReadings[0];
    if (latest) {
      const takenAt = latest.timestamp && Number.isFinite(Date.parse(latest.timestamp))
        ? new Date(latest.timestamp).toLocaleString() : null;
      const source = demo ? "Simulated" : latest.source === "nuri_robot" ? "Measured by Nuri" : "Recorded reading";
      const measurement = (key, unit) => {
        const value = readingValue(latest[key], key);
        return value === null
          ? { value, unit, state: "not_measured", source: "Not recorded", takenAt: null }
          : { value, unit, state: "measured", source, takenAt };
      };
      return {
        hr: measurement("heart_rate", "bpm"),
        spo2: measurement("spo2", "%"),
        temp: measurement("temperature", "°C"),
        bp: { value: null, unit: "mmHg", state: "not_measured", source: "Manual entry only", takenAt: null },
      };
    }

    return {
      hr: { value: null, unit: "bpm", state: "not_measured", source: "Not recorded", takenAt: null },
      spo2: { value: null, unit: "%", state: "not_measured", source: "Not recorded", takenAt: null },
      temp: { value: null, unit: "°C", state: "not_measured", source: "Not recorded", takenAt: null },
      bp: { value: null, unit: "mmHg", state: "not_measured", source: "Manual entry only", takenAt: null },
    };
  };

  const vitals = resolveVitals();
  const handleRobotAction = async (action, seatName) => {
    if (robotBusy) return;
    setRobotBusy(true);
    setRobotMessage("");
    try {
      await sendRobotCommand(fetch, BACKEND_URL, action, seatName);
      setRobotMessage(action === "dispatch" ? "Dispatch accepted." : "Recall accepted.");
      await fetchSeats();
    } catch {
      setRobotMessage("Robot request failed. Refresh seat status before retrying.");
    } finally { setRobotBusy(false); }
  };

  // Seat status summary for Operations Drawer
  const seatDataAvailable = Array.isArray(seats) && seats.length > 0;
  const occupiedCount = seatDataAvailable ? seats.filter((s) => s.status === "occupied").length : 0;

  return (
    <div className={`min-h-screen transition-colors flex flex-col ${
      darkMode ? "dark bg-[#101722] text-[#F2F5FA]" : "bg-[#F5F7FA] text-[#172334]"
    }`}>
      {!opsOpen && selectedPatient && (
        <PatientAssistant key={selectedPatient?.auth0Sub ?? selectedPatient?.id}
          patient={selectedPatient} readings={backendReadings}
          loaded={demo || (!!readingResult && readingResult.auth0Sub === selectedPatient?.auth0Sub)} />
      )}
      {/* Header */}
      <header className={`sticky top-0 z-30 flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-3.5 border-b ${
        darkMode ? "bg-[#101722] border-[#253247]" : "bg-[#F5F7FA] border-[#E2E8F0]"
      }`}>
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-[#1854CF] dark:bg-[#8AB4FF] text-white dark:text-[#101722] flex items-center justify-center">
            <Stethoscope className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-sm sm:text-base font-bold text-[#172334] dark:text-[#F2F5FA] leading-tight">
                Doctor Queue
              </h1>
            </div>
            <p className="text-xs text-[#465569] dark:text-[#AAB7C8]">
              {demo ? "Demo mode · Synthetic data only" : "Registered patients & recorded vitals"}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {!demo && (
          <button
            type="button"
            onClick={() => setOpsOpen(true)}
            className={`px-3 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
              darkMode
                ? "border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800"
                : "border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Operations</span>
          </button>
          )}

          {/* Account Menu (Theme & Switch Role) */}
          <div className="relative" onKeyDown={e => { if (e.key === "Escape") setAccountMenuOpen(false); }}>
            {accountMenuOpen && <div aria-hidden="true" className="scrim fixed inset-0 bg-slate-950/30" onClick={() => setAccountMenuOpen(false)} />}
            <button
              type="button"
              onClick={() => {
                setAccountMenuOpen((v) => !v);
              }}
              aria-expanded={accountMenuOpen}
              className={`relative px-3 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
                darkMode
                  ? "border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800"
                  : "border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
              }`}
            >
              <User className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Account</span>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
            </button>

            {accountMenuOpen && (
              <div className={`menu-pop absolute right-0 mt-1.5 w-44 rounded-xl border shadow-lg p-1.5 z-40 space-y-1 ${
                darkMode ? "bg-slate-900 border-slate-700 text-slate-200" : "bg-white border-slate-200 text-slate-700"
              }`}>
                <button
                  type="button"
                  onClick={handleSwitchRole}
                  className="w-full text-left px-3 py-1.5 rounded-lg text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5 text-slate-500" />
                  <span>Switch Role</span>
                </button>
              </div>
            )}
          </div>

          <ThemeToggle darkMode={darkMode} setDarkMode={setDarkMode} variant="button" />
        </div>
      </header>

      {/* Queue Connection Warning Banner */}
      {!isEffectiveOnline && (
        <div className="bg-amber-50 dark:bg-amber-950/50 border-b border-amber-200 dark:border-amber-800/60 px-6 py-2.5 flex items-center justify-between gap-3 text-xs text-amber-900 dark:text-amber-200">
          <div className="flex items-center gap-2 font-medium">
            <WifiOff className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
            <span>Queue not updating — live connection lost.</span>
            <span className="text-amber-700 dark:text-amber-300">
              {lastUpdated ? `Last successful update: ${lastUpdated}` : "Last successful update: unavailable"}
            </span>
          </div>
        </div>
      )}

      {/* Main 2-Column Doctor Workspace */}
      <main className="p-4 sm:p-6 max-w-7xl w-full mx-auto grid grid-cols-1 lg:grid-cols-12 gap-6 flex-1 items-start">
        {/* Left Column: Today's Queue + Compact Search Inside */}
        <section className="lg:col-span-5">
          <div className={`rounded-2xl p-4 sm:p-5 border ${
            darkMode ? "bg-[#182231] border-[#253247]" : "bg-white border-[#E2E8F0] shadow-2xs"
          }`}>
            <div className="flex items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-slate-700 dark:text-slate-300" />
                <h2 className="font-bold text-sm sm:text-base text-slate-900 dark:text-white">
                  Patient Queue
                </h2>
              </div>
              <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                {visibleQueue.length} {visibleQueue.length === 1 ? "patient" : "patients"}
              </span>
            </div>

            {/* Compact search inside queue */}
            <div className="relative mb-4">
              <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search patients by name, ID, or symptom"
                aria-label="Search patients"
                className={`w-full pl-9 pr-8 py-2 text-xs rounded-xl border outline-none transition-colors ${
                  darkMode
                    ? "bg-slate-800 border-slate-700 text-slate-100 placeholder-slate-400 focus:border-blue-500"
                    : "bg-slate-50 border-slate-200 text-slate-800 placeholder-slate-500 focus:border-blue-500"
                }`}
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-800 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {queueLoading ? (
              <div role="status" className="space-y-2.5">
                <span className="sr-only">Loading patients…</span>
                {[1, 2, 3].map(i => <div key={i} className="skeleton h-28" />)}
              </div>
            ) : !isEffectiveOnline && visibleQueue.length === 0 ? (
              <div className="py-10 px-4 text-center space-y-1.5 rounded-xl border border-dashed border-amber-300 dark:border-amber-800">
                <WifiOff className="w-5 h-5 text-amber-600 mx-auto" />
                <h3 className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Queue not updating
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  {lastUpdated ? `Last successful update: ${lastUpdated}` : "Unable to reach the OPD server."}
                </p>
              </div>
            ) : visibleQueue.length === 0 ? (
              <div className="py-10 px-4 text-center space-y-1.5 rounded-xl border border-dashed border-slate-200 dark:border-slate-800">
                <Inbox className="w-5 h-5 text-slate-500 mx-auto" />
                <h3 className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  {searchQuery ? "No matching patients" : "No patients waiting"}
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  {searchQuery ? "Try another name or patient ID." : "The queue is connected and empty."}
                </p>
              </div>
            ) : (
              <div className="handoff space-y-2.5">
                {visibleQueue.map((pat) => {
                  const isSelected = selectedPatient?.id === pat.id;
                  const priority = (pat.triage?.computedPriority || "blue").toUpperCase();
                  return (
                    <button
                      key={pat.id}
                      type="button"
                      onClick={() => setSelectedPatientId(pat.id)}
                      className={`w-full text-left p-3.5 rounded-xl border transition-all cursor-pointer ${
                        isSelected
                          ? "bg-[#1854CF]/8 dark:bg-[#8AB4FF]/12 border-[#1854CF] dark:border-[#8AB4FF]"
                          : "bg-[#F5F7FA] dark:bg-[#101722]/60 border-[#E2E8F0] dark:border-[#253247] hover:bg-slate-100/80 dark:hover:bg-[#101722]"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-sm text-slate-900 dark:text-white truncate">
                              {pat.name}
                            </span>
                            <span className="text-[11px] font-mono text-slate-600 dark:text-slate-400 shrink-0">
                              {pat.id}
                            </span>
                          </div>
                          <p className="text-xs text-slate-700 dark:text-slate-300 truncate mt-0.5">
                            {pat.triage?.chiefComplaint || "No complaint recorded"}
                          </p>
                        </div>
                        <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold shrink-0 ${
                          STATUS_BADGE[pat.visitStatus] || STATUS_BADGE["Waiting for vitals"]
                        }`}>
                          {pat.visitStatus}
                        </span>
                      </div>

                      <div className="mt-2.5 pt-2 border-t border-slate-200/70 dark:border-slate-700/60 flex items-center justify-between gap-2 text-[11px]">
                        <span className="text-slate-600 dark:text-slate-400">
                          {pat.timeWaiting ? (
                            <>Waiting: <strong className="text-slate-800 dark:text-slate-200">{pat.timeWaiting}</strong></>
                          ) : (
                            "Wait time unavailable"
                          )}
                        </span>
                        <span className="text-slate-700 dark:text-slate-300 truncate">
                          {priority} • {pat.priorityConfirmed ? "Staff confirmed" : "Survey flag (unconfirmed)"}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* Right Column: One-Screen Patient Summary */}
        <section className="lg:col-span-7 space-y-4">
          {queueLoading ? <div className="skeleton h-56" /> : selectedPatient ? (
            <>
              {/* Pinned Patient Identity + Visit ID + Primary Step Action */}
              <div className={`rounded-2xl p-5 border ${
                darkMode ? "bg-[#182231] border-[#253247]" : "bg-white border-[#E2E8F0] shadow-2xs"
              }`}>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                        {selectedPatient.name}
                      </h2>
                      <span className="text-xs font-mono px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                        {selectedPatient.id}
                      </span>
                      {selectedPatient.seat && (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-md bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300">
                          <MapPin className="w-3 h-3" /> Seat {selectedPatient.seat}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                      {selectedPatient.gender} • {selectedPatient.age} yrs • {selectedPatient.visitStatus}
                    </p>
                  </div>

                </div>

                {/* Priority Marker & Review (separate from status and Start consultation) */}
                {(() => {
                  const priorityKey = selectedPatient.triage?.computedPriority || "blue";
                  const marker = PRIORITY_MARKER[priorityKey] || PRIORITY_MARKER.blue;
                  return (
                    <div className="mt-4 pt-3.5 border-t border-slate-100 dark:border-slate-800 space-y-2.5 text-xs">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md border text-[11px] font-semibold ${marker.pill}`}>
                          <span className={`w-2 h-2 rounded-full ${marker.dot}`} aria-hidden="true" />
                          Priority: {marker.label}
                        </span>
                        <span className="text-slate-600 dark:text-slate-400">
                          {selectedPatient.priorityReason || selectedPatient.triage?.chiefComplaint || "Reported symptoms"}
                        </span>
                        <span className={`px-2 py-0.5 rounded-full text-[11px] font-medium ${
                          selectedPatient.priorityConfirmed
                            ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                            : "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                        }`}>
                          {selectedPatient.priorityConfirmed ? "Staff confirmed" : "Survey flag (unconfirmed)"}
                        </span>
                      </div>

                    </div>
                  );
                })()}
              </div>

              {/* Reported Symptoms (priority shown once in header above) */}
              <PatientTriageDetailCard surveyData={selectedPatient.triage} darkMode={darkMode} hidePriority />

              {latestPatientVisit && (
                <section className={`rounded-2xl p-4 border ${
                  darkMode ? "bg-[#182231] border-[#253247]" : "bg-white border-[#E2E8F0] shadow-2xs"
                }`} aria-labelledby="patient-summary-heading">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 id="patient-summary-heading" className="text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300">Patient visit summary</h3>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">{new Date(latestPatientVisit.occurred_at).toLocaleString()}</span>
                  </div>
                  <p className="mt-2 text-sm font-semibold text-slate-900 dark:text-white">Reported concern: {latestPatientVisit.triage_data?.chiefComplaint || "Concern not recorded"}</p>
                  {latestPatientVisit.triage_data?.additionalSymptoms?.length > 0 && <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">Additional symptoms: {latestPatientVisit.triage_data.additionalSymptoms.join(", ")}</p>}
                  {latestPatientVisit.reading_id ? (
                    <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">Latest readings for this visit: HR {latestPatientVisit.heart_rate ?? "—"} bpm · SpO₂ {latestPatientVisit.spo2 ?? "—"}% · Temp {latestPatientVisit.temperature ?? "—"} °C</p>
                  ) : <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">No vitals report is linked to this visit yet.</p>}
                  <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">Recorded information only; use clinical judgment.</p>
                </section>
              )}

              {/* This visit's vitals + Previous readings link */}
              <div className={`rounded-2xl p-5 border space-y-4 ${
                darkMode ? "bg-[#182231] border-[#253247]" : "bg-white border-[#E2E8F0] shadow-2xs"
              }`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">Latest patient reading</h3>
                    <button
                      type="button"
                      onClick={() => setShowPreviousReadings((v) => !v)}
                      className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                    >
                      {showPreviousReadings ? "Hide previous readings" : "Previous readings"}
                    </button>
                  </div>
                </div>

                {selectedPatient.scanIssue && (
                  <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <span>{selectedPatient.scanIssue}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                  {[
                    { key: "hr", label: "Heart Rate", icon: Heart, color: "text-rose-500" },
                    { key: "spo2", label: "Oxygen saturation (SpO₂)", icon: Activity, color: "text-sky-500" },
                    { key: "temp", label: "Temperature", icon: Thermometer, color: "text-amber-500" },
                    { key: "bp", label: "Blood Pressure", icon: Activity, color: "text-indigo-500" },
                  ].map(({ key, label, icon: Icon, color }) => {
                    const item = vitals[key] || { value: null, unit: "mmHg", state: "not_measured", source: "Manual entry only", takenAt: null };
                    const isFailed = item.state === "failed";
                    const isPrev = item.state === "previous_visit";
                    const isMissing = item.state === "not_measured";
                    return (
                      <div
                        key={key}
                        className={`rounded-xl p-4 border ${
                          isFailed
                            ? "border-rose-200 dark:border-rose-800/60 bg-rose-50/40 dark:bg-rose-950/20"
                            : "border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40"
                        }`}
                      >
                        <div className="flex items-center justify-between mb-2">
                          <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">{label}</span>
                          <Icon className={`w-4 h-4 ${color}`} />
                        </div>

                        {item.value !== null && item.value !== undefined ? (
                          <div className="flex items-baseline gap-1.5">
                            <span className="text-2xl font-bold text-slate-900 dark:text-white">
                              {item.value}
                            </span>
                            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                              {item.unit}
                            </span>
                          </div>
                        ) : (
                          <div className="flex flex-wrap items-baseline justify-between gap-2 py-1">
                            <span className={`text-sm font-semibold ${
                              isFailed ? "text-rose-700 dark:text-rose-300" : "text-slate-600 dark:text-slate-400"
                            }`}>
                              {isFailed ? "Measurement failed" : "Not recorded"}
                            </span>
                          </div>
                        )}

                        <div className="mt-2 space-y-0.5 text-[11px] text-slate-600 dark:text-slate-400">
                          <p className={isPrev ? "font-semibold text-amber-700 dark:text-amber-300" : ""}>
                            {isPrev ? "Previous visit" : item.source}
                          </p>
                          <p>{item.takenAt || (isMissing ? "—" : "—")}</p>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Previous Readings Panel (1-3 dated past visits, clearly separated from today) */}
                {showPreviousReadings && (() => {
                  const prevList = backendReadings.slice(1, demo ? 5 : 4).map((r) => ({
                      date: new Date(r.timestamp).toLocaleString(),
                      hr: r.heart_rate != null ? `${r.heart_rate} bpm` : "Not recorded",
                      spo2: r.spo2 != null ? `${r.spo2}%` : "Not recorded",
                      temp: r.temperature != null ? `${r.temperature} °C` : "Not recorded",
                      bp: null,
                      source: demo ? "Simulated" : r.source === "nuri_robot" ? "Measured by Nuri" : "Recorded reading",
                    }));

                  return (
                    <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <h4 className="text-xs font-bold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                          Earlier patient readings
                        </h4>
                      </div>
                      {prevList.length === 0 ? (
                        <p className="text-xs text-slate-600 dark:text-slate-400">
                          No earlier readings on file.
                        </p>
                      ) : (
                        <div className="space-y-2">
                          {prevList.slice(0, 3).map((pv, idx) => (
                            <div
                              key={`${pv.date}-${idx}`}
                              className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/70 flex flex-wrap items-center justify-between gap-2 text-xs"
                            >
                              <div>
                                <span className="font-semibold text-slate-900 dark:text-white">{pv.date}</span>
                                <span className="text-slate-500 dark:text-slate-400 ml-2 text-[11px]">{pv.source}</span>
                              </div>
                              <div className="flex flex-wrap gap-3 font-medium text-slate-700 dark:text-slate-200">
                                <span>HR: {pv.hr || "Not recorded"}</span>
                                <span>SpO₂: {pv.spo2 || "Not recorded"}</span>
                                <span>Temp: {pv.temp || "Not recorded"}</span>
                                {pv.bp && <span>BP: {pv.bp}</span>}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })()}

              </div>
            </>
          ) : (
            <div className={`rounded-2xl p-12 border text-center space-y-2 ${
              darkMode ? "bg-[#182231] border-[#253247]" : "bg-white border-[#E2E8F0] shadow-2xs"
            }`}>
              <UserCheck className="w-8 h-8 text-slate-500 mx-auto" />
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Select a patient to review their readings
              </h3>
            </div>
          )}
        </section>
      </main>

      {/* Staff Operations Drawer (closed by default) */}
      {!demo && opsOpen && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div
            className="scrim fixed inset-0 bg-slate-900/40 backdrop-blur-xs"
            onClick={() => setOpsOpen(false)}
            aria-hidden="true"
          />
          <aside
            role="dialog"
            aria-modal="true"
            aria-label="Staff Operations"
            className={`relative z-10 w-full max-w-sm h-full overflow-y-auto p-6 border-l space-y-6 ${
              darkMode ? "bg-slate-900 border-slate-800 text-slate-100" : "bg-white border-slate-200 text-slate-800"
            }`}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">Staff Operations</h2>
              <button
                type="button"
                onClick={() => setOpsOpen(false)}
                aria-label="Close operations drawer"
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Seat Map */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                  Seat Map
                </h3>
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {seatDataAvailable
                    ? `${occupiedCount} of ${seats.length} occupied`
                    : "Seat status unavailable"}
                </span>
              </div>

              <div className="text-center text-[11px] font-medium py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                Robot Base
              </div>

              <p role="status" className="text-sm">{robotMessage}</p>
              <div className="grid grid-cols-2 gap-2.5">
                {CONFIGURED_SEATS.map((name) => {
                  const seat = seatDataAvailable ? seats.find((s) => s.name === name) : null;
                  const occupied = seat?.status === "occupied";
                  return (
                    <div
                      key={name}
                      className={`p-3 rounded-xl border text-center ${
                        occupied
                          ? "bg-blue-600 border-blue-600 text-white"
                          : "bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700"
                      }`}
                    >
                      <div className="text-sm font-bold">{name}</div>
                      <div className="text-[11px] mt-0.5">
                        {!seatDataAvailable ? "Unavailable" : occupied ? seat.patient_name || "Occupied" : "Free"}
                      </div>
                      {occupied && seat.job_id && (
                        <button type="button" disabled={robotBusy} onClick={() => handleRobotAction(["pending", "in_progress"].includes(seat.job_status) ? "cancel" : "dispatch", name)} className="block w-full min-h-11 mt-2 text-xs underline disabled:opacity-50">
                          {["pending", "in_progress"].includes(seat.job_status) ? "Recall robot" : "Dispatch robot"}
                        </button>
                      )}
                      {occupied && (
                        <button
                          type="button"
                          onClick={() => window.confirm(`Force-release seat ${name}?`) && releaseSeat(name)}
                          className="mt-1.5 text-[10px] underline cursor-pointer"
                        >
                          Release seat
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Unassigned Readings */}
            {unassignedReadings.length > 0 && (
              <div className="space-y-2.5 pt-4 border-t border-slate-200 dark:border-slate-800">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                  Unassigned Readings ({unassignedReadings.length})
                </h3>
                {unassignedReadings.map((r) => (
                  <div key={r.id} className="p-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs space-y-2">
                    <div className="font-semibold">
                      HR {r.heart_rate} bpm • SpO₂ {r.spo2}% • {r.temperature}°C
                    </div>
                    <select
                      defaultValue=""
                      onChange={(e) => e.target.value && assignReading(r.id, e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                    >
                      <option value="">Assign to patient…</option>
                      {allPatients.map((p) => (
                        <option key={p.id} value={p.auth0Sub}>{p.name} ({p.id})</option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
            )}

            {/* Quick Discharge if patient selected */}
            {selectedPatient && (
              <div className="pt-4 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    dischargePatient(selectedPatient.id);
                    setSelectedPatientId(null);
                    setOpsOpen(false);
                  }}
                  className="w-full py-2 rounded-xl border border-rose-300 dark:border-rose-800 text-xs font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                >
                  Remove {selectedPatient.name} from queue
                </button>
              </div>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}
