import { measures, readingValue, summarizeHistory, interpretHistory } from "../services/readingTrends";
import { useDemoQueue } from "../services/demoQueue";
import { createReadingLoader, CONFIGURED_SEATS, sendRobotCommand } from "../services/clinicalApi";
import React, { useState, useEffect, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import {
  Stethoscope,
  Users,
  ArrowLeft,
  Search,
  X,
  Inbox,
  UserCheck,
  MapPin,
  SlidersHorizontal,
  WifiOff,
  User,
  ChevronDown,
  Sparkles,
  Trash2, CalendarDays, Check, ChevronLeft, ChevronRight,
} from "lucide-react";
import ThemeToggle from "../components/ThemeToggle";
import { useOpd } from "../context/OpdContext";
import { useDoctorAuth } from "../auth/DoctorAuthContext";

const BACKEND_URL = import.meta.env.VITE_BACKEND_URL || "http://localhost:5000";
const READING_POLL_INTERVAL = 10000;

function PatientAssistant({ patient, readings, loaded }) {
  const [open, setOpen] = useState(false);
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

const priorities = {
  red: [5, "Immediate", "bg-rose-600 text-white"],
  orange: [4, "Very urgent", "bg-orange-400 text-slate-950"],
  yellow: [3, "Urgent", "bg-yellow-400 text-slate-950"],
  green: [2, "Standard", "bg-emerald-700 text-white"],
  blue: [1, "Non-urgent", "bg-blue-700 text-white"],
};
const unclassified = [0, "Unclassified", "bg-slate-500 text-white"];
const flags = {
  difficultyBreathing: "Severe difficulty breathing",
  severePain: "Severe pain",
  suddenOnset: "Sudden onset",
  faintingOrSyncope: "Fainting or near-fainting",
};

function elapsed(start, now, active) {
  const minutes = Math.floor((now - Date.parse(start)) / 60000);
  if (!Number.isFinite(minutes) || minutes < 0) return "";
  const duration = minutes < 1 ? "<1 min" : minutes < 60 ? minutes + " min"
    : minutes < 1440 ? Math.floor(minutes / 60) + "h " + minutes % 60 + "m"
    : Math.floor(minutes / 1440) + "d";
  return active ? "Wait ~" + duration : "Registered " + duration + " ago";
}

function surveyDate(value, detailed = false) {
  if (!value) return "Survey history";
  return new Date(value).toLocaleString("en-GB", {
    day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit",
    second: detailed ? "2-digit" : undefined,
  });
}

function PatientSurveys({ patient, refreshSeats, demo }) {
  const { doctorRequest } = useDoctorAuth();
  const dialog = React.useRef(null);
  const pending = React.useRef(null);
  const [records, setRecords] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [expanded, setExpanded] = useState(false);
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState("");
  const [deleting, setDeleting] = useState(null);
  const current = patient.triage;
  const canBrowse = !demo && patient.databaseId != null;
  const url = "patients/" + patient.databaseId + "/surveys";

  useEffect(() => {
    if (!canBrowse || deleting !== null) return;
    const controller = new AbortController();
    pending.current = controller;
    const load = async () => {
      try {
        const res = await doctorRequest(url, { signal: controller.signal });
        if (!res.ok) throw new Error();
        const { data } = await res.json();
        if (controller.signal.aborted) return;
        setRecords(data);
        setSelectedId(id => data.some(row => row.id === id) ? id : null);
      } catch {
        if (!controller.signal.aborted) setError("Could not load survey history.");
      }
    };
    load();
    return () => controller.abort();
  }, [canBrowse, url, doctorRequest, current?.surveyId, revision, deleting]);

  // A missing current survey must never make a previous visit look current.
  const past = (records ?? []).filter(row => row.id !== current?.surveyId);
  const index = past.findIndex(row => row.id === selectedId);
  const chosen = past[index];
  const survey = chosen ? chosen.answers : current;
  const warnings = Object.entries(flags).filter(([key]) => survey?.redFlags?.[key] === true);
  const additional = survey?.additionalSymptoms?.join(", ");
  const date = chosen?.submitted_at ?? current?.submittedAt;

  const select = record => {
    setSelectedId(record?.id === current?.surveyId ? null : record?.id ?? null);
    dialog.current?.close();
  };

  const remove = async (record, label) => {
    if (!window.confirm(`Permanently delete this survey for ${patient.name}?\n${label}\n${record.answers.chiefComplaint || "Symptom survey"}`)) return;
    pending.current?.abort();
    setDeleting(record.id);
    setError("");
    try {
      const res = await doctorRequest(url + "/" + record.id, { method: "DELETE" });
      if (!res.ok && res.status !== 404) throw new Error();
      setRecords(items => items.filter(item => item.id !== record.id));
      if (selectedId === record.id) setSelectedId(null);
      await refreshSeats();
    } catch {
      setError("Could not verify deletion. Refresh history to check.");
    } finally {
      setDeleting(null);
    }
  };

  const control = "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg text-xs font-medium transition-colors hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-blue-600 disabled:pointer-events-none disabled:opacity-30 dark:hover:bg-slate-800";
  const link = "text-blue-700 dark:text-blue-300 hover:underline underline-offset-4";
  return (
    <section aria-label="Symptom survey" className="mt-4 border-t border-slate-200 pt-4 dark:border-slate-700">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div aria-live="polite" className="min-w-0 flex-[1_1_14rem] text-sm">
          {chosen && <div className="mb-1 flex flex-wrap items-center gap-x-3 text-xs font-medium">
            <span className="text-amber-800 dark:text-amber-300">{chosen.legacy ? "Visit survey" : "Past survey"}</span>
            <button type="button" className={link} onClick={() => select(null)}>Back to current</button>
          </div>}
          {survey ? <>
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <strong className="min-w-0 whitespace-pre-wrap [overflow-wrap:anywhere]">{survey.chiefComplaint || "Symptom survey"}</strong>
              {survey.severityRating && <span className="text-xs text-slate-600 dark:text-slate-300">Reported severity {survey.severityRating}/5</span>}
            </div>
            {warnings.length > 0 && <p className="mt-1 font-medium text-rose-700 dark:text-rose-300">{warnings.map(([, label]) => label).join(" · ")}</p>}
            {additional && <p className="mt-1 text-xs text-slate-600 [overflow-wrap:anywhere] dark:text-slate-300">{additional}</p>}
          </> : <p className="text-slate-500 dark:text-slate-400">No survey for this visit.</p>}
        </div>
        {canBrowse && <div className="flex w-full max-w-full items-center rounded-xl sm:w-auto border border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
          {past.length > 0 && <button type="button" className={control + " w-11"} aria-label="Older survey"
            disabled={!past[index + 1]} onClick={() => select(past[index + 1])}><ChevronLeft size={16} /></button>}
          <button type="button" className={control + " min-w-0 flex-1 px-1.5 tabular-nums sm:px-3"} title="Survey history" aria-haspopup="dialog"
            aria-label={"Survey history" + (date ? ", " + surveyDate(date) : "")}
            onClick={() => { setError(""); setRevision(n => n + 1); dialog.current.showModal(); }}>
            <CalendarDays size={15} className="hidden shrink-0 text-slate-500 min-[360px]:block dark:text-slate-400" />
            {chosen?.legacy ? "Visit · " : ""}{surveyDate(date)}<ChevronDown size={14} />
          </button>
          {past.length > 0 && <button type="button" className={control + " w-11"} aria-label="Newer survey"
            disabled={!chosen} onClick={() => select(past[index - 1])}><ChevronRight size={16} /></button>}
        </div>}
      </div>
      {survey && <>
        <button type="button" className={"mt-1 inline-flex min-h-11 sm:min-h-8 items-center gap-1 text-xs font-medium " + link}
          aria-expanded={expanded} onClick={() => setExpanded(value => !value)}>
          {expanded ? "Hide answers" : "Full survey"}<ChevronDown size={14} className={expanded ? "rotate-180" : ""} />
        </button>
        {expanded && <dl className="grid gap-x-8 gap-y-2 pt-1 text-xs sm:grid-cols-2">
          {Object.entries(flags).map(([key, label]) => {
            const answer = survey.redFlags?.[key];
            return <div key={key} className="flex justify-between gap-3">
              <dt className="text-slate-600 dark:text-slate-300">{label}</dt>
              <dd className={answer ? "font-semibold text-rose-700 dark:text-rose-300" : ""}>{answer === true ? "Yes" : answer === false ? "No" : "—"}</dd>
            </div>;
          })}
        </dl>}
      </>}
      {canBrowse && <dialog ref={dialog} aria-labelledby="survey-history-title"
        onClick={e => { if (e.target === e.currentTarget) e.currentTarget.close(); }}
        className="m-auto w-[min(28rem,92vw)] max-h-[80dvh] rounded-2xl bg-white text-slate-900 shadow-xl backdrop:bg-slate-950/35 dark:bg-[#182231] dark:text-white">
        <div className="flex max-h-[80dvh] flex-col">
          <header className="flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-4 dark:border-slate-700">
            <div className="min-w-0">
              <h3 id="survey-history-title" className="font-semibold">Survey history</h3>
              <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">{patient.name} · {patient.id}</p>
            </div>
            <button type="button" className={control + " w-11 shrink-0"} aria-label="Close survey history" onClick={() => dialog.current.close()}><X size={18} /></button>
          </header>
          {error && <p role="alert" className="px-5 py-3 text-sm">{error} <button type="button" className={link} onClick={() => { setError(""); setRevision(n => n + 1); }}>Refresh</button></p>}
          {!error && !records?.length && <p className="p-5 text-sm">{records ? "No saved surveys." : "Loading surveys…"}</p>}
          <ul className="divide-y divide-slate-100 overflow-y-auto overscroll-contain dark:divide-slate-700">
            {records?.map(record => {
              const label = (record.legacy ? "Visit · " : "") + surveyDate(record.submitted_at, true);
              const active = record.id === (chosen?.id ?? current?.surveyId);
              return <li key={record.id} className={"flex items-center pr-2 " + (active ? "bg-blue-50 dark:bg-blue-950/40" : "")}>
                <button type="button" aria-current={active} onClick={() => select(record)}
                  className="flex min-w-0 flex-1 items-center gap-3 py-3 pl-5 pr-2 text-left hover:bg-blue-500/5 focus-visible:outline-offset-[-2px]">
                  <span className="min-w-0 flex-1">
                    <span className="block text-xs tabular-nums text-slate-600 dark:text-slate-300">{label}{record.id === current?.surveyId && " · Current"}</span>
                    <span className="mt-1 line-clamp-2 text-sm font-medium [overflow-wrap:anywhere]">{record.answers.chiefComplaint || "Symptom survey"}</span>
                  </span>
                  {active && <Check size={16} className="shrink-0 text-blue-600 dark:text-blue-300" />}
                </button>
                <button type="button" aria-label={"Delete survey " + label} title="Delete survey" disabled={deleting !== null}
                  className={control + " w-11 shrink-0 text-slate-500 hover:text-rose-700 dark:text-slate-400 dark:hover:text-rose-300"}
                  onClick={() => remove(record, label)}><Trash2 size={15} /></button>
              </li>;
            })}
          </ul>
        </div>
      </dialog>}
    </section>
  );
}

export default function DoctorDashboard(props) {
  const cases = useDemoQueue();
  return <DoctorWorkspace key={cases ? "demo" : "queue"} {...props} cases={cases} />;
}

function DoctorWorkspace({ darkMode, setDarkMode, cases }) {
  const demo = Boolean(cases);
  const navigate = useNavigate();
  const { patients: allPatients, queueLoading: loading, queueError, seats, fetchSeats } = useOpd();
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
  const [unassignedReadings, setUnassignedReadings] = useState([]);
  const [queueOnline, setQueueOnline] = useState(true);
  const [lastUpdated, setLastUpdated] = useState(null);

  const [signingOut, setSigningOut] = useState(false);
  const [logoutFailed, setLogoutFailed] = useState(false);
  const handleSwitchRole = async () => {
    setSigningOut(true);
    setLogoutFailed(false);
    if (await doctorLogout()) navigate("/", { replace: true });
    else {
      setSigningOut(false);
      setLogoutFailed(true);
    }
  };

  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);

  const sortedQueue = (cases ?? allPatients).filter(p => p.inQueue).map(p => {
    const seat = p.databaseId != null && seats?.find(s => s.patient_id === p.databaseId && s.status === "occupied");
    const start = seat?.assigned_at || p.registeredAt;
    const triage = seat?.triage_data ?? p.triage;
    return {
      ...p, triage, seat: seat?.name ?? p.seat, jobId: seat?.job_id,
      marker: priorities[seat?.priority ?? triage?.computedPriority] ?? unclassified,
      started: Date.parse(start) || Infinity,
      elapsed: elapsed(start, now, demo || !!seat?.assigned_at),
    };
  }).sort((a, b) => b.marker[0] - a.marker[0] || a.started - b.started)
    .map((p, i) => ({ ...p, rank: i + 1 }));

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
    ? sortedQueue.find((p) => p.id === selectedPatientId) || null
    : null;

  const backendReadings = demo ? selectedPatient?.demoReadings ?? [] : readingResult && readingResult.auth0Sub === selectedPatient?.auth0Sub ? readingResult.data : [];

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

  const releaseSeat = async (seat) => {
    if (robotBusy) return;
    setRobotBusy(true);
    try {
      const res = await fetch(`${BACKEND_URL}/api/seats/${seat.name}/release`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ patient_id: seat.patient_id, job_id: seat.job_id }),
      });
      if (!res.ok) throw new Error();
      setRobotMessage("Seat released.");
    } catch {
      setRobotMessage("Seat release failed. Check the current assignment.");
    } finally {
      await fetchSeats();
      setRobotBusy(false);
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
    const interval = setInterval(() => { fetchUnassignedReadings(); fetchSeats(true); }, READING_POLL_INTERVAL);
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
    }, () => { setReadingResult({ auth0Sub, data: [], failed: true }); setQueueOnline(false); });
    const refresh = () => loader.load(BACKEND_URL, auth0Sub);
    refresh();
    const interval = setInterval(refresh, READING_POLL_INTERVAL);
    return () => { clearInterval(interval); loader.dispose(); };
  }, [selectedPatient?.auth0Sub, selectedPatientId, readingRefresh]);

  // Effective connection state (allows testing offline state in demo mode)
  const isEffectiveOnline = demo || (queueOnline && !queueError);

  const latest = demo ? backendReadings[0] : backendReadings.find(reading =>
    reading.robot_job_id != null
      ? reading.robot_job_id === selectedPatient?.jobId
      : Date.parse(reading.timestamp) >= selectedPatient?.started
  );
  const previous = backendReadings.filter(reading => reading !== latest);
  const readingTime = latest && Number.isFinite(Date.parse(latest.timestamp))
    ? new Date(latest.timestamp).toLocaleString() : null;

  const handleRobotAction = async (action, seat) => {
    if (robotBusy) return;
    setRobotBusy(true);
    setRobotMessage("");
    try {
      await sendRobotCommand(fetch, BACKEND_URL, action, seat.name, seat.job_id);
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
          loaded={demo || (!!readingResult && !readingResult.failed && readingResult.auth0Sub === selectedPatient?.auth0Sub)} />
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
              {demo ? "Demo mode · Synthetic data only" : "Survey priorities · Unconfirmed"}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {!demo && (
          <button
            type="button"
            onClick={() => { setOpsOpen(true); fetchSeats(true); }}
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
              aria-label="Account" aria-expanded={accountMenuOpen}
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
                  disabled={signingOut}
                  className="w-full text-left px-3 py-1.5 rounded-lg text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5 text-slate-500" />
                  <span>{signingOut ? "Signing out…" : "Switch Role"}</span>
                </button>
                {logoutFailed && <p role="alert" className="p-2 text-xs text-rose-600">Sign-out failed. Please retry.</p>}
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
                data-queue-search=""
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
                  const [, urgency, band] = pat.marker;
                  return (
                    <button
                      key={pat.id}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => setSelectedPatientId(pat.id)}
                      className={`relative w-full text-left py-3 px-3 rounded-xl border transition-colors cursor-pointer ${
                        isSelected
                          ? "bg-[#1854CF]/8 dark:bg-[#8AB4FF]/12 border-[#1854CF] dark:border-[#8AB4FF]"
                          : "bg-[#F5F7FA] dark:bg-[#101722]/60 border-[#E2E8F0] dark:border-[#253247] hover:bg-slate-100/80 dark:hover:bg-[#101722]"
                      }`}
                    >
                      <div className="flex items-baseline gap-1.5 sm:gap-2">
                        <span className={`-mt-3 self-start min-w-6 shrink-0 px-1 pt-3 pb-3 text-center text-sm font-bold tabular-nums ${band}`}
                          style={{ clipPath: "polygon(0 0, 100% 0, 100% 82%, 50% 100%, 0 82%)" }}>
                          <span className="sr-only">Queue position </span>{pat.rank}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold">{pat.name}</p>
                          <p className="mt-1 truncate text-xs text-slate-600 dark:text-slate-300">{pat.seat && pat.seat + " · "}{pat.triage?.chiefComplaint || pat.id}</p>
                        </div>
                        <div className="w-20 sm:w-24 shrink-0 text-right text-xs">
                          <p className="font-semibold">{urgency}</p>
                          {pat.elapsed && <p className="mt-1 tabular-nums text-slate-600 dark:text-slate-300">{pat.elapsed}</p>}
                        </div>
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
                    <dl className="mt-4 flex flex-wrap gap-x-8 gap-y-3">
                      {[
                        ["Age", selectedPatient.age !== "—" && selectedPatient.age ? selectedPatient.age + " yrs" : null],
                        ["Gender", selectedPatient.gender !== "Unknown" && selectedPatient.gender],
                        ["Height", selectedPatient.height],
                        ["Weight", selectedPatient.weight],
                      ].map(([label, value]) => value ? (
                        <div key={label}>
                          <dt className="text-xs text-slate-500 dark:text-slate-400">{label}</dt>
                          <dd className="mt-1 text-sm font-semibold">{String(value).replace(/\.00(?= )/, "")}</dd>
                        </div>
                      ) : null)}
                    </dl>
                  </div>
                </div>
                <PatientSurveys key={selectedPatient.databaseId ?? selectedPatient.id} patient={selectedPatient} refreshSeats={fetchSeats} demo={demo} />
              </div>

              <div className="rounded-2xl p-5 border space-y-4 bg-white border-[#E2E8F0] dark:bg-[#182231] dark:border-[#253247]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold">Latest vitals</h3>
                  {previous.length > 0 && <button type="button" aria-expanded={showPreviousReadings}
                    onClick={() => setShowPreviousReadings(v => !v)}
                    className="text-xs font-semibold text-blue-700 dark:text-blue-300 hover:underline cursor-pointer">
                    {showPreviousReadings ? "Hide previous readings" : "Previous readings"}
                  </button>}
                </div>
                {latest ? <>
                  <dl key={demo ? latest.timestamp : "live"} aria-live={demo ? "polite" : undefined}
                    className={`grid grid-cols-3 gap-2 ${demo ? "handoff" : ""}`}>
                    {[["Heart rate", "heart_rate", "bpm"], ["SpO₂", "spo2", "%"], ["Temperature", "temperature", "°C"]].map(([label, key, unit]) => {
                      const value = readingValue(latest[key], key);
                      return <div key={key}>
                        <dt className="text-xs text-slate-600 dark:text-slate-300">{label}</dt>
                        <dd className="mt-1 font-semibold text-xl tabular-nums">{value ?? "—"} {value != null && <span className="text-xs font-normal">{unit}</span>}</dd>
                      </div>;
                    })}
                  </dl>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{[demo ? "Simulated" : latest.source === "nuri_robot" ? "Nuri station" : latest.source === "manual" ? "Manual entry" : null, readingTime].filter(Boolean).join(" · ")}</p>
                </> : readingResult?.auth0Sub === selectedPatient.auth0Sub && !readingResult.failed ? (
                  <div role="status" className="flex items-center gap-3 py-2 text-sm text-slate-600 dark:text-slate-300">
                    <span aria-hidden="true" className="relative mx-1 flex size-2.5">
                      <span className="absolute inset-0 rounded-full bg-blue-400 opacity-60 motion-safe:animate-ping" />
                      <span className="relative size-full rounded-full bg-blue-600 dark:bg-blue-400" />
                    </span>
                    Waiting for vitals
                  </div>
                ) : <p className="text-sm text-slate-500">{readingResult?.failed ? "Readings unavailable" : "Checking vitals…"}</p>}

                {/* Previous Readings Panel (1-3 dated past visits, clearly separated from today) */}
                {showPreviousReadings && (() => {
                  const prevList = previous.slice(0, demo ? 4 : 3).map((r) => ({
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
                        {occupied ? seat.patient_name || "Occupied" : seat?.status === "available" ? "Free" : "Unavailable"}
                      </div>
                      {occupied && seat.job_id && (
                        <button type="button" disabled={robotBusy} onClick={() => handleRobotAction(["pending", "in_progress"].includes(seat.job_status) ? "cancel" : "dispatch", seat)} className="block w-full min-h-11 mt-2 text-xs underline disabled:opacity-50">
                          {["pending", "in_progress"].includes(seat.job_status) ? "Recall robot" : "Dispatch robot"}
                        </button>
                      )}
                      {occupied && (
                        <button
                          type="button"
                          disabled={robotBusy}
                          onClick={() => window.confirm(`Release seat ${name} and remove its patient from the queue?`) && releaseSeat(seat)}
                          className="mt-1.5 text-[10px] underline cursor-pointer"
                        >
                          Release seat and remove from queue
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

          </aside>
        </div>
      )}
    </div>
  );
}
