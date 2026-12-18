import React, { useState } from "react";
import { Activity, CalendarDays, ChevronDown, FileText } from "lucide-react";

function formatDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Date unavailable" : date.toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
}

function overview(visit) {
  const reading = visit.reading_id ? `HR ${visit.heart_rate ?? "—"} bpm · SpO₂ ${visit.spo2 ?? "—"}% · Temp ${visit.temperature ?? "—"} °C` : "No vitals report recorded";
  const complaint = visit.triage_data?.chiefComplaint;
  return complaint ? `${complaint} · ${reading}` : reading;
}

function groupByDay(visits) {
  const days = new Map();
  for (const visit of visits) {
    const date = new Date(visit.occurred_at);
    const key = Number.isNaN(date.getTime()) ? "unknown" : `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
    if (!days.has(key)) days.set(key, { key, date, visits: [] });
    days.get(key).visits.push(visit);
  }
  return [...days.values()].sort((a, b) => (b.date?.getTime() || 0) - (a.date?.getTime() || 0));
}

function flaggedAnswers(visit) {
  const labels = {
    difficultyBreathing: "Severe difficulty breathing",
    severePain: "Severe pain",
    suddenOnset: "Sudden onset",
    faintingOrSyncope: "Fainting or syncope",
  };
  return Object.entries(visit.triage_data?.redFlags || {}).filter(([, value]) => value === true).map(([key]) => labels[key] || key);
}

function printReport() {
  document.body.classList.add("print-report-mode");
  window.addEventListener("afterprint", () => document.body.classList.remove("print-report-mode"), { once: true });
  window.print();
}

export default function VisitsAndReports({ visits = [], readingsOnly, seat, loading, error, cardClass, patient, onStartCheckin }) {
  const [fullReportId, setFullReportId] = useState(null);
  const groupedDays = groupByDay(visits);
  const hasReports = visits.some((visit) => visit.reading_id);
  const selectedReport = visits.find((visit) => visit.id === fullReportId && visit.reading_id);
  const todayVisit = visits.find((visit) => {
    if (visit.legacy_reading) return false;
    const date = new Date(visit.occurred_at);
    const now = new Date();
    return date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth() && date.getDate() === now.getDate();
  });

  return (
    <div className="space-y-5">
      <section className={`${cardClass} p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4`} aria-labelledby="today-visit-heading">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wide text-[#465569] dark:text-[#AAB7C8]">Today’s visit</p>
          <h2 id="today-visit-heading" className="mt-1 text-base font-semibold text-[#172334] dark:text-[#F2F5FA]">
            {loading ? "Checking your visit history…" : seat ? `Assigned seat ${seat}` : error || readingsOnly ? "Visit status unavailable" : todayVisit ? "Your check-in is recorded" : "You haven’t checked in today"}
          </h2>
          <p className="mt-1 text-xs text-[#465569] dark:text-[#AAB7C8]">
            {loading || error ? "" : readingsOnly ? "Only recorded measurements are available. Visit details are unavailable." : seat && !todayVisit ? "Check the dashboard for your seat details." : todayVisit ? `${todayVisit.triage_data?.chiefComplaint || "Symptom details saved"}${todayVisit.reading_id ? " · Vitals report ready" : " · Vitals report pending"}` : "Complete the symptom survey to start check-in and seat assignment."}
          </p>
        </div>
        {!loading && !error && !seat && !todayVisit && <button type="button" onClick={onStartCheckin} className="min-h-11 rounded-xl bg-[#1854CF] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#1446B0]">Start check-in</button>}
      </section>

      <section className={`${cardClass} p-5 sm:p-6`} aria-labelledby="visit-history-heading">
        <div className="flex items-start gap-3 mb-5">
          <div className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 flex items-center justify-center">
            <CalendarDays className="w-4 h-4" />
          </div>
          <div>
            <h2 id="visit-history-heading" className="text-base font-semibold text-[#172334] dark:text-[#F2F5FA]">My visits &amp; reports</h2>
            <p className="text-xs text-[#465569] dark:text-[#AAB7C8] mt-1">{readingsOnly ? "Measurements by date, without visit links." : "Each check-in and its recorded vitals stay together by date."}</p>
          </div>
        </div>

        {error && <p role="alert" className="mb-3 text-sm text-rose-700 dark:text-rose-300">{error}</p>}
        {loading ? (
          <p className="py-8 text-center text-sm text-[#465569] dark:text-[#AAB7C8]">Loading your visit history…</p>
        ) : visits.length === 0 ? (
          <div className="py-8 text-center">
            <CalendarDays className="w-7 h-7 mx-auto text-slate-400" />
            <p className="mt-2 text-sm font-medium text-[#172334] dark:text-[#F2F5FA]">No visits recorded yet</p>
            <p className="mt-1 text-xs text-[#465569] dark:text-[#AAB7C8]">After check-in, your visit and any available vitals report will appear here.</p>
          </div>
        ) : (
          <div className="divide-y divide-[#E2E8F0] dark:divide-[#253247]">
            {groupedDays.map((day) => (
              <details key={day.key} className="group py-3 first:pt-0 last:pb-0">
                <summary className="list-none cursor-pointer rounded-xl p-3 hover:bg-slate-50 dark:hover:bg-slate-800/50 focus-visible:outline-2 focus-visible:outline-blue-600">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <time className="text-sm font-semibold text-[#172334] dark:text-[#F2F5FA]">{day.date && !Number.isNaN(day.date.getTime()) ? day.date.toLocaleDateString([], { dateStyle: "full" }) : "Date unavailable"}</time>
                        <span className="rounded-full bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:text-slate-300">
                          {day.visits.filter((visit) => !visit.legacy_reading).length > 0
                            ? `${day.visits.filter((visit) => !visit.legacy_reading).length} ${day.visits.filter((visit) => !visit.legacy_reading).length === 1 ? "visit" : "visits"}`
                            : `${day.visits.length} ${day.visits.length === 1 ? "reading" : "readings"}`}
                        </span>
                      </div>
                      <p className="mt-1 truncate text-xs text-[#465569] dark:text-[#AAB7C8]">{day.visits.map(overview).join(" · ")}</p>
                    </div>
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 dark:text-blue-300">
                      Overview <ChevronDown className="w-4 h-4 transition-transform group-open:rotate-180" />
                    </span>
                  </div>
                </summary>

                <div className="mx-3 mb-2 space-y-3">
                  {day.visits.map((visit) => (
                    <article key={visit.id} className="rounded-xl border border-[#E2E8F0] dark:border-[#253247] bg-slate-50/70 dark:bg-slate-900/40 p-4">
                      <div className="flex flex-wrap justify-between gap-2">
                        <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300">{visit.legacy_reading ? "Earlier reading · visit details unavailable" : "Check-in summary"}</h3>
                        <time className="text-[11px] text-[#465569] dark:text-[#AAB7C8]">{formatDate(visit.occurred_at)}</time>
                      </div>
                      <p className="mt-1 text-sm text-[#172334] dark:text-[#F2F5FA]">{visit.triage_data?.chiefComplaint || (visit.legacy_reading ? "This older reading was not linked to a visit." : "Symptom summary unavailable.")}</p>
                      {visit.triage_data?.additionalSymptoms?.length > 0 && <p className="mt-1 text-xs text-[#465569] dark:text-[#AAB7C8]">Reported symptoms: {visit.triage_data.additionalSymptoms.join(", ")}</p>}
                      {flaggedAnswers(visit).length > 0 && <p className="mt-1 text-xs font-medium text-rose-700 dark:text-rose-300">Patient-reported safety flags: {flaggedAnswers(visit).join(", ")}</p>}
                      {visit.triage_data?.severityRating && <p className="mt-1 text-xs text-[#465569] dark:text-[#AAB7C8]">Reported severity: {visit.triage_data.severityRating} of 5</p>}
                      {visit.reading_id ? (
                        <div className="mt-3 grid grid-cols-1 sm:grid-cols-3 gap-2">
                          {[["Heart rate", visit.heart_rate, "bpm"], ["Blood oxygen", visit.spo2, "%"], ["Temperature", visit.temperature, "°C"]].map(([label, value, unit]) => (
                            <div key={label} className="rounded-lg bg-white dark:bg-slate-900 border border-[#E2E8F0] dark:border-[#253247] px-3 py-2">
                              <p className="text-[11px] text-[#465569] dark:text-[#AAB7C8]">{label}</p>
                              <p className="mt-0.5 text-sm font-semibold text-[#172334] dark:text-[#F2F5FA]">{value ?? "Not recorded"}{value != null && <span className="ml-1 text-xs font-normal">{unit}</span>}</p>
                            </div>
                          ))}
                        </div>
                      ) : <p className="mt-2 text-xs text-[#465569] dark:text-[#AAB7C8]">Vitals report not available for this visit yet.</p>}
                      {visit.reading_id && <p className="mt-2 text-[11px] text-[#465569] dark:text-[#AAB7C8]">Measured {formatDate(visit.reading_at)}</p>}
                      {visit.reading_id && <a href="#full-visit-report" onClick={(event) => {
                        event.preventDefault();
                        setFullReportId(visit.id);
                        document.getElementById("full-visit-report")?.scrollIntoView();
                      }} className="mt-3 inline-flex min-h-11 items-center gap-2 text-xs font-semibold text-blue-700 dark:text-blue-300 underline underline-offset-2"><FileText className="w-4 h-4" />View full report</a>}
                    </article>
                  ))}
                </div>
              </details>
            ))}
          </div>
        )}
      </section>

      <section id="full-visit-report" className={`${cardClass} p-5 sm:p-6`} aria-labelledby="full-report-heading">
        <div className="flex items-center gap-2">
          <Activity className="w-4 h-4 text-blue-700 dark:text-blue-300" />
          <h2 id="full-report-heading" className="text-sm font-semibold text-[#172334] dark:text-[#F2F5FA]">Full report</h2>
        </div>
        {!hasReports ? (
          <p className="mt-2 text-xs text-[#465569] dark:text-[#AAB7C8]">Your full vitals report will appear here after a scan is recorded.</p>
        ) : selectedReport ? (
          <article id="full-report-print" className="mt-4 border-t border-[#E2E8F0] dark:border-[#253247] pt-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="text-sm font-semibold text-[#172334] dark:text-[#F2F5FA]">{selectedReport.legacy_reading ? "Reading recorded" : "Visit"} on {formatDate(selectedReport.occurred_at)}</p>
                <p className="mt-1 text-xs text-[#465569] dark:text-[#AAB7C8]">Current profile: {patient?.name || "Patient"}{patient?.age ? ` · ${patient.age} years` : ""}{patient?.gender ? ` · ${patient.gender}` : ""}</p>
              </div>
              <button type="button" onClick={printReport} className="min-h-11 rounded-lg border border-[#E2E8F0] dark:border-[#253247] px-3 text-xs font-semibold">Print / Save PDF</button>
            </div>
            <p className="mt-3 text-[11px] text-[#465569] dark:text-[#AAB7C8]">Source: {selectedReport.source === "nuri_robot" ? "Nuri station" : selectedReport.source || "Recorded reading"}</p>
            <p className="mt-4 text-xs text-[#465569] dark:text-[#AAB7C8]">Patient-reported concern: {selectedReport.triage_data?.chiefComplaint || "Not recorded"}</p>
            {selectedReport.triage_data?.additionalSymptoms?.length > 0 && <p className="mt-2 text-xs text-[#465569] dark:text-[#AAB7C8]">Patient-reported symptoms: {selectedReport.triage_data.additionalSymptoms.join(", ")}</p>}
            {selectedReport.triage_data?.severityRating && <p className="mt-2 text-xs text-[#465569] dark:text-[#AAB7C8]">Patient-reported severity: {selectedReport.triage_data.severityRating} of 5</p>}
            {flaggedAnswers(selectedReport).length > 0 && <p className="mt-2 text-xs font-medium text-rose-700 dark:text-rose-300">Patient-reported safety flags: {flaggedAnswers(selectedReport).join(", ")}</p>}
            <div className="mt-3 divide-y divide-[#E2E8F0] dark:divide-[#253247] rounded-xl border border-[#E2E8F0] dark:border-[#253247] px-4">
              {[["Heart rate", selectedReport.heart_rate, "bpm"], ["Blood oxygen", selectedReport.spo2, "%"], ["Temperature", selectedReport.temperature, "°C"]].map(([label, value, unit]) => (
                <div key={label} className="flex justify-between gap-3 py-2.5 text-sm">
                  <span className="text-[#465569] dark:text-[#AAB7C8]">{label}</span>
                  <span className="font-semibold text-[#172334] dark:text-[#F2F5FA]">{value == null ? "Not recorded" : `${value} ${unit}`}</span>
                </div>
              ))}
              <div className="flex justify-between gap-3 py-2.5 text-xs">
                <span className="text-[#465569] dark:text-[#AAB7C8]">Measured</span>
                <span className="font-medium text-[#172334] dark:text-[#F2F5FA]">{formatDate(selectedReport.reading_at)}</span>
              </div>
            </div>
            <p className="mt-3 text-[11px] text-[#465569] dark:text-[#AAB7C8]">This report contains recorded measurements and patient-reported information. It is not a diagnosis.</p>
          </article>
        ) : (
          <p className="mt-2 text-xs text-[#465569] dark:text-[#AAB7C8]">Choose “View full report” in a visit overview to read or print its report.</p>
        )}
      </section>
    </div>
  );
}
