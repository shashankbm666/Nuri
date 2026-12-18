import React, { useState, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import Sidebar from "../components/Sidebar";
import Header from "../components/Header";
import PatientProfile from "../components/PatientProfile";
import SymptomSurvey from "../components/SymptomSurvey";
import PatientOnboardingModal, { generatePatientId } from "../components/PatientOnboardingModal";
import VisitsAndReports from "../components/VisitsAndReports";
import { getLatestVitalsForPatient } from "../services/vitalsService";
import { useAuth } from "../auth/AuthProvider";
import { useOpd } from "../context/OpdContext";
import { ChevronRight, Loader2, MapPin, AlertCircle, Bot } from "lucide-react";

const BACKEND_URL = import.meta.env.VITE_BACKEND_URL || "http://localhost:5000";

export default function PatientDashboard({ darkMode, setDarkMode }) {
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const { registerOrUpdatePatientInQueue } = useOpd();
  const hasFetchedRef = useRef(false);

  const [activeTab, setActiveTab] = useState("dashboard");
  const [mobileOpen, setMobileOpen] = useState(false);
  // shortcut: dev-only mock reading toggle for UI preview without hardware/DB; remove before prod
  const [mockReadingOn, setMockReadingOn] = useState(false);

  // Patient profile — null until backend check resolves
  const [patient, setPatient] = useState(null);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [profileLoading, setProfileLoading] = useState(true);

  /**
   * On mount: check backend for an existing patient record keyed to Auth0 sub.
   * - Found (200)  → load their real saved profile, skip onboarding.
   * - Not found (404) → show the onboarding modal so they register once.
   * This prevents duplicate registrations on every login.
   */
  useEffect(() => {
    if (!user?.sub || hasFetchedRef.current) return;
    hasFetchedRef.current = true;

    const checkBackend = async () => {
      setProfileLoading(true);
      try {
        const res = await fetch(`${BACKEND_URL}/api/patients/${encodeURIComponent(user.sub)}`);

        if (res.ok) {
          // ── Returning user — load their persisted DB profile ──────────────
          const { data } = await res.json();
          const profile = {
            patientId: generatePatientId(user.sub),
            auth0Sub: user.sub,
            dbId: data.id,
            name: data.full_name,
            email: data.email,
            avatarUrl: user.picture || null,
            sex: data.sex,
            gender: data.gender || "—",
            age: data.age || "—",
            weight: data.weight_kg ? `${data.weight_kg} kg` : "—",
            height: data.height_cm ? `${data.height_cm} cm` : "—",
            status: "Pre-Consultation",
            registeredAt: data.created_at,
          };
          setPatient(profile);
          setShowOnboarding(false);

          // Sync into doctor queue
          registerOrUpdatePatientInQueue({ profile, triageRecord: null, vitals: null });

          // ── Check for existing seat (persists across refresh) ──────────────
          try {
            const seatRes = await fetch(`${BACKEND_URL}/api/seats/current/${data.id}`);
            if (seatRes.ok) {
              const seatJson = await seatRes.json();
              setSeatInfo({
                seat: seatJson.data.name,
                already_assigned: true,
                job_id: seatJson.data.job_id,
                job_status: seatJson.data.job_status || "waiting_dispatch",
              });
              // Has a seat → go straight to dashboard to show it
              setActiveTab("dashboard");
            } else {
              // No seat yet → go to survey so they get one
              setActiveTab("survey");
            }
          } catch {
            // Seat lookup failed silently — still go to survey
            setActiveTab("survey");
          }

        } else if (res.status === 404) {
          // ── Brand new user — show onboarding to collect height/weight ──────
          setPatient({
            patientId: generatePatientId(user.sub),
            auth0Sub: user.sub,
            name: user.name || "",
            email: user.email || "",
            avatarUrl: user.picture || null,
            gender: "—", age: "—", weight: "—", height: "—",
            status: "Pre-Consultation",
            registeredAt: null,
          });
          setShowOnboarding(true);

        } else {
          // ── Backend error (500 etc.) — DO NOT show onboarding ─────────────
          // Profile likely exists in DB but backend is temporarily broken.
          // Load from Auth0 data so user can still use the app.
          console.warn("[PatientDashboard] Backend error:", res.status, "— loading from Auth0");
          setPatient({
            patientId: generatePatientId(user.sub),
            auth0Sub: user.sub,
            dbId: null,
            name: user.name || user.nickname || "Patient",
            email: user.email || "",
            avatarUrl: user.picture || null,
            gender: "—", age: "—", weight: "—", height: "—",
            status: "Pre-Consultation",
            registeredAt: null,
          });
          setShowOnboarding(false); // ← KEY FIX: no re-registration on 500
          setActiveTab("survey");
        }
      } catch (err) {
        // ── Network error (backend unreachable) — same as above, no onboarding
        console.warn("[PatientDashboard] Cannot reach backend:", err.message);
        setPatient({
          patientId: generatePatientId(user.sub),
          auth0Sub: user.sub,
          dbId: null,
          name: user.name || user.nickname || "Patient",
          email: user.email || "",
          avatarUrl: user.picture || null,
          gender: "—", age: "—", weight: "—", height: "—",
          status: "Pre-Consultation",
          registeredAt: null,
        });
        setShowOnboarding(false); // ← KEY FIX: no re-registration on network error
        setActiveTab("survey");
      } finally {
        setProfileLoading(false);
      }
    };

    checkBackend();
  }, [user?.sub]);

  const [triageRecord, setTriageRecord] = useState(null);
  const [seatInfo, setSeatInfo] = useState(null);
  const [seatLoading, setSeatLoading] = useState(false);
  const [seatError, setSeatError] = useState(null);
  const [visitRecordResult, setVisitRecordResult] = useState(null);
  const [visitsLoading, setVisitsLoading] = useState(false);
  const [visitsError, setVisitsError] = useState(null);

  useEffect(() => {
    const auth0Sub = patient?.auth0Sub;
    if (!auth0Sub || activeTab !== "visits") return;
    const controller = new AbortController();
    const { signal } = controller;
    const base = BACKEND_URL + "/api/patients/" + encodeURIComponent(auth0Sub);
    let timer;
    let legacy = false;
    setVisitsLoading(true);
    setVisitsError(null);
    setVisitRecordResult(null);

    async function loadVisits() {
      try {
        let response;
        if (!legacy) {
          response = await fetch(base + "/visits", { signal });
          legacy = [404, 501].includes(response.status);
        }
        if (legacy) response = await fetch(base + "/readings?limit=200", { signal });
        if (!response.ok) throw new Error("History unavailable");
        const { data } = await response.json();
        if (!Array.isArray(data)) throw new Error("Invalid history");
        if (signal.aborted) return;
        const records = legacy ? data.map(row => ({
          ...row, id: "reading-" + row.id, reading_id: row.id,
          occurred_at: row.timestamp, reading_at: row.timestamp, legacy_reading: true,
        })) : data;
        setVisitRecordResult({ auth0Sub, data: records, legacy });
        setVisitsError(null);
      } catch {
        if (!signal.aborted) setVisitsError("Visit history is temporarily unavailable. Please try again shortly.");
      } finally {
        if (!signal.aborted) {
          setVisitsLoading(false);
          timer = setTimeout(loadVisits, 15000);
        }
      }
    }

    loadVisits();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [patient?.auth0Sub, activeTab]);

  const history = patient?.auth0Sub && visitRecordResult?.auth0Sub === patient.auth0Sub
    ? visitRecordResult : null;

  // Survey is always cleared on login — fresh survey every visit.
  // Profile (height/weight) is asked only once (onboarding).
  useEffect(() => {
    if (patient?.patientId) {
      // Clear any previous triage so user must fill it again this session
      localStorage.removeItem(`nuri_patient_triage_${patient.patientId}`);
      setTriageRecord(null);
    }
  }, [patient?.patientId]);

  /**
   * Onboarding complete: persist new profile to backend (POST /api/patients),
   * then enter the app. Backend enforces unique auth0_sub — no duplicates possible.
   */
  const handleOnboardingComplete = async (newProfile) => {
    setPatient(newProfile);
    setShowOnboarding(false);

    // Persist to PostgreSQL
    try {
      const res = await fetch(`${BACKEND_URL}/api/patients`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          auth0_sub: newProfile.auth0Sub,
          full_name: newProfile.name,
          email: newProfile.email,
          gender: newProfile.gender,
          age: parseInt(newProfile.age) || null,
          weight_kg: parseFloat(newProfile.weight) || null,
          height_cm: parseFloat(newProfile.height) || null,
        }),
      });

      if (!res.ok && res.status !== 409) {
        // 409 = duplicate (shouldn't happen given the GET check above, but safe to ignore)
        console.warn("[PatientDashboard] POST /api/patients returned:", res.status);
      }
    } catch (err) {
      console.error("[PatientDashboard] Failed to persist profile:", err.message);
    }

    // Register into Doctor OPD queue
    registerOrUpdatePatientInQueue({
      profile: newProfile,
      triageRecord: null,
      vitals: null,
    });

    setActiveTab("survey");
  };

  const handleSurveyComplete = async (record) => {
    setTriageRecord(record);
    registerOrUpdatePatientInQueue({
      profile: patient,
      triageRecord: record,
      vitals: getLatestVitalsForPatient(patient.patientId),
    });

    // Auto-assign a seat based on computed triage priority
    setSeatLoading(true);
    setSeatError(null);
    try {
      const res = await fetch(`${BACKEND_URL}/api/seats/assign`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          auth0_sub: patient.auth0Sub,
          priority: record.computedPriority,
          triage_data: record,
        }),
      });
      const json = await res.json();
      if (res.ok) {
        setSeatInfo({ seat: json.seat, job_id: json.job_id, job_status: json.job_status || "waiting_dispatch", already_assigned: json.already_assigned });
      } else if (res.status === 409) {
        setSeatError("All seats are currently occupied. Please wait and inform the front desk.");
      } else {
        setSeatError("Could not assign a seat right now. Please inform the front desk.");
      }
    } catch {
      setSeatError("Could not reach server. Please inform the front desk.");
    } finally {
      setSeatLoading(false);
    }

    setActiveTab("dashboard");
  };

  const [dispatching, setDispatching] = useState(false);

  const handleDispatchRobot = async () => {
    if (dispatching) return;
    setDispatching(true);
    try {
      const res = await fetch(`${BACKEND_URL}/api/robot/dispatch`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          job_id: seatInfo?.job_id,
          auth0_sub: patient?.auth0Sub,
          seat_name: seatInfo?.seat,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok) {
        setSeatInfo(prev => ({
          ...prev,
          job_id: json.data?.id || prev?.job_id,
          job_status: json.status || "pending",
        }));
      } else {
        console.error("[PatientDashboard] Dispatch failed:", res.status, json);
      }
    } catch (err) {
      console.error("[PatientDashboard] Dispatch network error:", err.message);
    } finally {
      setDispatching(false);
    }
  };

  const [cancelling, setCancelling] = useState(false);

  const handleCancelRobot = async () => {
    if (cancelling) return;
    setCancelling(true);
    try {
      const res = await fetch(`${BACKEND_URL}/api/robot/cancel`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          job_id: seatInfo?.job_id,
          auth0_sub: patient?.auth0Sub,
          seat_name: seatInfo?.seat,
        }),
      });
      if (res.ok) {
        setSeatInfo(prev => ({ ...prev, job_status: "waiting_dispatch" }));
      }
    } catch (err) {
      console.error("[PatientDashboard] Cancel failed:", err.message);
    } finally {
      setCancelling(false);
    }
  };

  const [dbReading, setDbReading] = useState(null);

  // Poll database for live vitals readings recorded by ESP32 / Robot
  useEffect(() => {
    let active = true;
    let sequence = 0;
    setDbReading(null);
    if (!patient?.auth0Sub) return;

    const fetchPatientReadings = async () => {
      const request = ++sequence;
      try {
        const res = await fetch(`${BACKEND_URL}/api/patients/${encodeURIComponent(patient.auth0Sub)}/readings?limit=1`);
        if (res.ok) {
          const json = await res.json();
          if (!active || request !== sequence) return;
          setDbReading(null);
          if (json.data && json.data.length > 0) {
            const r = json.data[0];
            const date = new Date(r.timestamp);
            setDbReading({
              auth0Sub: patient.auth0Sub,
              heartRate: Math.round(r.heart_rate),
              spO2: Math.round(r.spo2),
              temperature: parseFloat(r.temperature).toFixed(1),
              syncedAgoText: "Recorded " + date.toLocaleString(),
              timestamp: date.toISOString(),
            });
          }
        }
      } catch {
        // Silent fail
      }
    };

    fetchPatientReadings();
    const interval = setInterval(fetchPatientReadings, 5000);
    return () => { active = false; clearInterval(interval); };
  }, [patient?.auth0Sub]);

  const mockReading = mockReadingOn
    ? {
        hr: 78,
        spo2: 98,
        temp: "36.8",
        syncedAgoText: "Mock reading • Just now",
      }
    : null;

  const latestReading = mockReading || (dbReading?.auth0Sub === patient?.auth0Sub ? dbReading : null);

  const handleLogout = () => {
    if (logout) logout();
    else navigate("/");
  };

  // Loading state while backend check runs
  if (profileLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#fbfbfd] dark:bg-black">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="w-8 h-8 animate-spin text-indigo-500" />
          <p className="text-sm text-slate-500 dark:text-zinc-400">Loading your profile…</p>
        </div>
      </div>
    );
  }

  const cardClass = darkMode
    ? "rounded-2xl bg-[#182231] border border-[#253247]"
    : "rounded-2xl bg-white border border-[#E2E8F0] shadow-2xs";

  const primaryBtnClass =
    "px-4 py-2.5 rounded-xl bg-[#1854CF] hover:bg-[#1446B0] text-white dark:bg-[#8AB4FF] dark:hover:bg-[#76A5FB] dark:text-[#101722] text-xs font-semibold transition-colors cursor-pointer";

  const hrValue = latestReading?.hr ?? latestReading?.heartRate ?? "--";
  const spo2Value = latestReading?.spo2 ?? latestReading?.spO2 ?? "--";
  const tempValue = latestReading?.temp ?? latestReading?.temperature ?? "--";

  return (
    <div className={`min-h-screen transition-colors flex ${
      darkMode
        ? "dark bg-[#101722] text-[#F2F5FA]"
        : "bg-[#F5F7FA] text-[#172334]"
    }`}>
      {/* Onboarding Modal — shown only on first login */}
      {showOnboarding && (
        <PatientOnboardingModal
          user={user}
          onComplete={handleOnboardingComplete}
        />
      )}

      <Sidebar
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        mobileOpen={mobileOpen}
        setMobileOpen={setMobileOpen}
        onLogout={handleLogout}
      />

      <div className="flex-1 flex flex-col min-w-0 lg:pl-56">
        <Header
          patient={patient}
          darkMode={darkMode}
          setDarkMode={setDarkMode}
          setMobileOpen={setMobileOpen}
          onSwitchRole={handleLogout}
          sensorConnected={true}
          lastSyncedText={latestReading ? latestReading.syncedAgoText : "No reading on file"}
          devAction={
            import.meta.env.DEV ? (
              <button
                type="button"
                onClick={() => setMockReadingOn((v) => !v)}
                className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                  mockReadingOn
                    ? "bg-[#1854CF] text-white border-[#1854CF] dark:bg-[#8AB4FF] dark:text-[#101722] dark:border-[#8AB4FF]"
                    : "bg-white dark:bg-[#182231] border-[#E2E8F0] dark:border-[#253247] text-[#465569] dark:text-[#AAB7C8] hover:text-[#172334] dark:hover:text-[#F2F5FA]"
                }`}
              >
                {mockReadingOn ? "Dev: Mock On" : "Dev: Mock Reading"}
              </button>
            ) : null
          }
        />

        <main className="px-4 sm:px-8 py-6 max-w-6xl w-full mx-auto space-y-5 flex-1">
          {activeTab === "dashboard" ? (
            <div className="space-y-5">
              {/* 1. First Card: Clear Next Step (Survey / Seat & Robot Dispatch) */}
              <div className={`${cardClass} p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4`}>
                {seatLoading ? (
                  <div className="flex items-center gap-3">
                    <Loader2 className="w-5 h-5 animate-spin text-[#1854CF] dark:text-[#8AB4FF] shrink-0" />
                    <p className="text-sm font-medium">Assigning your waiting seat…</p>
                  </div>
                ) : seatInfo ? (
                  <>
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold uppercase tracking-wide text-[#465569] dark:text-[#AAB7C8]">
                          Next Step
                        </span>
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#1854CF]/10 text-[#1854CF] dark:bg-[#8AB4FF]/15 dark:text-[#8AB4FF] text-xs font-semibold">
                          <MapPin className="w-3 h-3" /> Seat {seatInfo.seat}
                        </span>
                      </div>
                      <h2 className="text-base sm:text-lg font-semibold text-[#172334] dark:text-[#F2F5FA]">
                        {seatInfo.job_status === "complete"
                          ? "Vitals collected"
                          : seatInfo.job_status === "pending" || seatInfo.job_status === "in_progress"
                            ? `NURI is on its way to Seat ${seatInfo.seat}`
                            : `Take Seat ${seatInfo.seat} and call NURI`}
                      </h2>
                      <p className="text-xs text-[#465569] dark:text-[#AAB7C8]">
                        {seatInfo.job_status === "complete"
                          ? "Your doctor can now review your readings."
                          : seatInfo.job_status === "pending" || seatInfo.job_status === "in_progress"
                            ? "Please stay seated while the station arrives to take your vitals."
                            : "Once seated, tap the button to start your pre-consultation vitals scan."}
                      </p>
                    </div>

                    <div className="shrink-0">
                      {(!seatInfo.job_status || seatInfo.job_status === "waiting_dispatch") && (
                        <button
                          onClick={handleDispatchRobot}
                          disabled={dispatching}
                          className={`${primaryBtnClass} inline-flex items-center gap-2 disabled:opacity-60`}
                        >
                          {dispatching ? <Loader2 className="w-4 h-4 animate-spin" /> : <Bot className="w-4 h-4" />}
                          <span>{dispatching ? "Calling NURI…" : "Call NURI to Take Reading"}</span>
                        </button>
                      )}

                      {(seatInfo.job_status === "pending" || seatInfo.job_status === "in_progress") && (
                        <button
                          onClick={handleCancelRobot}
                          disabled={cancelling}
                          className="px-4 py-2.5 rounded-xl border border-[#E2E8F0] dark:border-[#253247] text-xs font-semibold text-[#172334] dark:text-[#F2F5FA] hover:bg-[#F5F7FA] dark:hover:bg-[#101722] transition-colors cursor-pointer disabled:opacity-60"
                        >
                          {cancelling ? "Recalling…" : "Cancel / Recall Robot"}
                        </button>
                      )}
                    </div>
                  </>
                ) : (
                  <>
                    <div className="space-y-1">
                      <span className="text-xs font-semibold uppercase tracking-wide text-[#465569] dark:text-[#AAB7C8]">
                        Next Step
                      </span>
                      <h2 className="text-base sm:text-lg font-semibold text-[#172334] dark:text-[#F2F5FA]">
                        {triageRecord ? "Symptom Survey Recorded" : "Complete Symptom Survey"}
                      </h2>
                      <p className="text-xs text-[#465569] dark:text-[#AAB7C8]">
                        {triageRecord
                          ? `Reported concern: ${triageRecord.chiefComplaint}`
                          : "Tell us how you’re feeling to receive your seat assignment and vitals check."}
                      </p>
                    </div>

                    <button
                      onClick={() => setActiveTab("survey")}
                      className={`${primaryBtnClass} inline-flex items-center gap-1.5 shrink-0`}
                    >
                      <span>{triageRecord ? "Review / Update Survey" : "Start Symptom Survey"}</span>
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </>
                )}
              </div>

              {/* Seat Error Banner if any */}
              {seatError && (
                <div className={`rounded-xl p-4 border flex items-start gap-3 ${
                  darkMode ? "bg-[#182231] border-amber-800/50" : "bg-amber-50 border-amber-200"
                }`}>
                  <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                  <div>
                    <p className="text-xs font-semibold text-amber-800 dark:text-amber-300">Seat Assignment Unavailable</p>
                    <p className="text-xs text-amber-700 dark:text-amber-400 mt-0.5">{seatError}</p>
                  </div>
                </div>
              )}

              {/* 2. Vitals Cards (neutral "Not measured yet" when no data; no decorative traces) */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {[
                  { label: "Heart Rate", value: hrValue, unit: "bpm", range: "Normal: 60–100 bpm" },
                  { label: "Blood Oxygen", value: spo2Value, unit: "%", range: "Normal: ≥ 95%" },
                  { label: "Temperature", value: tempValue, unit: "°C", range: "Normal: 36.1–37.2 °C" },
                ].map((vital) => (
                  <div key={vital.label} className={`${cardClass} p-5 flex flex-col justify-between`}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-medium text-[#172334] dark:text-[#F2F5FA]">{vital.label}</span>
                      <span className={`px-2 py-0.5 rounded-md text-[11px] font-medium ${
                        latestReading
                          ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                          : "bg-[#F5F7FA] text-[#465569] dark:bg-[#101722] dark:text-[#AAB7C8]"
                      }`}>
                        {latestReading ? "Recorded" : "Not measured yet"}
                      </span>
                    </div>

                    <div className="mt-4 flex items-baseline gap-1.5">
                      <span className="text-3xl font-semibold tracking-tight text-[#172334] dark:text-[#F2F5FA]">
                        {vital.value}
                      </span>
                      <span className="text-xs font-medium text-[#465569] dark:text-[#AAB7C8]">{vital.unit}</span>
                    </div>

                    <p className="text-xs text-[#465569] dark:text-[#AAB7C8] mt-3">{vital.range}</p>
                  </div>
                ))}
              </div>

              {/* 3. Bottom Row: Patient Profile + Quiet Empty State or Recent Readings */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
                <div className="lg:col-span-7">
                  <PatientProfile patient={patient} />
                </div>

                <div className={`${cardClass} p-5 lg:col-span-5 flex flex-col justify-between`}>
                  {latestReading ? (
                    <>
                      <div className="flex items-center justify-between mb-3">
                        <h3 className="text-sm font-semibold text-[#172334] dark:text-[#F2F5FA]">
                          Recent Readings
                        </h3>
                        <span className="text-xs text-[#465569] dark:text-[#AAB7C8]">
                          {latestReading.syncedAgoText || "Synced"}
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-2.5 text-center my-auto">
                        <div className="p-3 rounded-xl bg-[#F5F7FA] dark:bg-[#101722] border border-[#E2E8F0] dark:border-[#253247]">
                          <div className="text-[11px] text-[#465569] dark:text-[#AAB7C8]">HR</div>
                          <div className="text-sm font-semibold text-[#172334] dark:text-[#F2F5FA] mt-0.5">{hrValue} bpm</div>
                        </div>
                        <div className="p-3 rounded-xl bg-[#F5F7FA] dark:bg-[#101722] border border-[#E2E8F0] dark:border-[#253247]">
                          <div className="text-[11px] text-[#465569] dark:text-[#AAB7C8]">SpO₂</div>
                          <div className="text-sm font-semibold text-[#172334] dark:text-[#F2F5FA] mt-0.5">{spo2Value}%</div>
                        </div>
                        <div className="p-3 rounded-xl bg-[#F5F7FA] dark:bg-[#101722] border border-[#E2E8F0] dark:border-[#253247]">
                          <div className="text-[11px] text-[#465569] dark:text-[#AAB7C8]">Temp</div>
                          <div className="text-sm font-semibold text-[#172334] dark:text-[#F2F5FA] mt-0.5">{tempValue}°C</div>
                        </div>
                      </div>
                    </>
                  ) : (
                    <div className="my-auto text-center py-6 px-3 space-y-1.5">
                      <h3 className="text-sm font-semibold text-[#172334] dark:text-[#F2F5FA]">
                        No readings yet
                      </h3>
                      <p className="text-xs text-[#465569] dark:text-[#AAB7C8] leading-relaxed">
                        Your latest recorded vitals will appear here after a Nuri scan.
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </div>
          ) : activeTab === "survey" ? (
            <SymptomSurvey
              patientId={patient?.patientId}
              onComplete={handleSurveyComplete}
              onCancel={() => setActiveTab("dashboard")}
            />
          ) : activeTab === "visits" ? (
            <VisitsAndReports
              patient={patient}
              visits={history?.data ?? []}
              readingsOnly={history?.legacy}
              seat={seatInfo?.seat}
              loading={visitsLoading || (!history && !visitsError)}
              error={visitsError}
              cardClass={cardClass}
              onStartCheckin={() => setActiveTab("survey")}
            />
          ) : activeTab === "contact" ? (
            <div className={`rounded-2xl p-8 sm:p-10 border max-w-xl mx-auto ${
              darkMode ? "bg-zinc-900 border-zinc-800 text-zinc-300" : "bg-white border-slate-200 text-slate-600"
            }`}>
              <h3 className="text-lg font-semibold text-slate-900 dark:text-white mb-2">
                Contact OPD Support
              </h3>
              <p className="text-xs text-slate-500 dark:text-zinc-400 leading-relaxed mb-5">
                Use this channel for help with check-in, seat assignment, or the vitals station.
              </p>
              <div className="space-y-3 text-xs">
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-zinc-800/70 border border-slate-200/70 dark:border-zinc-700/60">
                  <p className="font-semibold text-slate-900 dark:text-white">OPD Front Desk & Triage Station</p>
                  <p className="text-slate-500 dark:text-zinc-400 mt-1">Ask the on-duty nursing or reception desk in the waiting area for immediate assistance.</p>
                </div>
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-zinc-800/70 border border-slate-200/70 dark:border-zinc-700/60">
                  <p className="font-semibold text-slate-900 dark:text-white">Technical Support</p>
                  <p className="text-slate-500 dark:text-zinc-400 mt-1">Email: <span className="font-medium text-slate-700 dark:text-zinc-200">support@nuri-station.local</span> (prototype support placeholder)</p>
                </div>
                <p className="text-[11px] text-amber-700 dark:text-amber-300 pt-1">
                  For urgent or worsening symptoms, notify OPD staff immediately or call local emergency services.
                </p>
              </div>
              <button
                onClick={() => setActiveTab("dashboard")}
                className="mt-6 px-4 py-2 bg-slate-900 text-white dark:bg-white dark:text-zinc-900 rounded-xl text-xs font-medium cursor-pointer"
              >
                Return to Dashboard
              </button>
            </div>
          ) : (
            <div className={`rounded-2xl p-8 sm:p-10 border max-w-xl mx-auto ${
              darkMode ? "bg-zinc-900 border-zinc-800 text-zinc-300" : "bg-white border-slate-200 text-slate-600"
            }`}>
              <h3 className="text-lg font-semibold text-slate-900 dark:text-white mb-2">
                Settings
              </h3>
              <p className="text-xs text-slate-500 dark:text-zinc-400 mb-5">
                Manage your display preferences for this station.
              </p>
              <div className="flex items-center justify-between p-4 rounded-xl bg-slate-50 dark:bg-zinc-800/70 border border-slate-200/70 dark:border-zinc-700/60">
                <div>
                  <p className="text-sm font-medium text-slate-900 dark:text-white">Dark Mode</p>
                  <p className="text-xs text-slate-500 dark:text-zinc-400">Saved automatically on this device</p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={darkMode}
                  onClick={() => setDarkMode((prev) => !prev)}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    darkMode
                      ? "bg-white text-zinc-900"
                      : "bg-slate-900 text-white"
                  }`}
                >
                  {darkMode ? "On" : "Off"}
                </button>
              </div>
              <button
                onClick={() => setActiveTab("dashboard")}
                className="mt-6 px-4 py-2 bg-slate-900 text-white dark:bg-white dark:text-zinc-900 rounded-xl text-xs font-medium cursor-pointer"
              >
                Return to Dashboard
              </button>
            </div>
          )}
        </main>

        <footer className="px-6 py-4 text-center text-xs text-[#465569] dark:text-[#AAB7C8] border-t border-[#E2E8F0] dark:border-[#253247]">
          Nuri • Pre-Consultation Prototype
        </footer>
      </div>
    </div>
  );
}
