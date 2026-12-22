import { useLanguage } from "../context/patientLanguage";
import ReportViewer from "./ReportViewer";
import React, { useState } from "react";
import { CalendarDays, ChevronDown, FileText } from "lucide-react";

function visitCount(visits, t) {
  const ready = visits.filter(v => v.reading_id).length;
  const pending = visits.length - ready;
  return [ready && `${ready} ${t(ready === 1 ? "report" : "reports")}`, pending === 1 ? t("1 pending") : pending && `${pending} ${t("pending")}`]
    .filter(Boolean).join(" · ");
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

// Demo visit slots stay selected when Shift+R replaces their readings.
const reportSelection = visit => visit.source === "demo" ? visit.id : visit.reading_id;

export default function VisitsAndReports({ visits = [], patient, readingsOnly, seat, loading, error, cardClass, onStartCheckin }) {
  const { language, t } = useLanguage();
  const [fullReportId, setFullReportId] = useState(null);
  const groupedDays = groupByDay(visits);
  const selectedReport = fullReportId == null ? null : visits.find(visit => reportSelection(visit) === fullReportId);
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
          <p className="text-[11px] font-semibold uppercase tracking-wide text-[#465569] dark:text-[#AAB7C8]">{t("Today’s visit")}</p>
          <h2 id="today-visit-heading" className="mt-1 text-base font-semibold text-[#172334] dark:text-[#F2F5FA]">
            {loading ? t("Checking your visit history…") : seat ? `${t("Assigned seat")} ${seat}` : error || readingsOnly ? t("Visit status unavailable") : todayVisit ? t("Your check-in is recorded") : t("You haven’t checked in today")}
          </h2>
          <p className="mt-1 text-xs text-[#465569] dark:text-[#AAB7C8]">
            {loading || error ? "" : readingsOnly ? t("Only recorded measurements are available. Visit details are unavailable.") : seat && !todayVisit ? t("Check the dashboard for your seat details.") : todayVisit ? `${[t(todayVisit.triage_data?.chiefComplaint), t(todayVisit.reading_id ? "Vitals report ready" : "Report pending")].filter(Boolean).join(" · ")}` : t("Complete the symptom survey to start check-in and seat assignment.")}
          </p>
        </div>
        {!loading && !error && !seat && !todayVisit && <button type="button" onClick={onStartCheckin} className="min-h-11 rounded-xl bg-[#1854CF] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#1446B0]">{t("Start check-in")}</button>}
      </section>

      <section className={`${cardClass} p-5 sm:p-6`} aria-labelledby="visit-history-heading">
        <div className="flex items-start gap-3 mb-5">
          <div className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 flex items-center justify-center">
            <CalendarDays className="w-4 h-4" />
          </div>
          <div>
            <h2 id="visit-history-heading" className="text-base font-semibold text-[#172334] dark:text-[#F2F5FA]">{t("My visits & reports")}</h2>
          </div>
        </div>

        {error && <p role="alert" className="mb-3 text-sm text-rose-700 dark:text-rose-300">{t(error)}</p>}
        {loading ? (
          <p className="py-8 text-center text-sm text-[#465569] dark:text-[#AAB7C8]">{t("Loading your visit history…")}</p>
        ) : visits.length === 0 ? (
          <div className="py-8 text-center">
            <CalendarDays className="w-7 h-7 mx-auto text-slate-400" />
            <p className="mt-2 text-sm font-medium text-[#172334] dark:text-[#F2F5FA]">{t("No visits recorded yet")}</p>
            <p className="mt-1 text-xs text-[#465569] dark:text-[#AAB7C8]">{t("After check-in, your visit and any available vitals report will appear here.")}</p>
          </div>
        ) : (
          <div className="divide-y divide-[#E2E8F0] dark:divide-[#253247]">
            {groupedDays.map((day) => (
              <details key={day.key} className="group py-3 first:pt-0 last:pb-0">
                <summary className="list-none cursor-pointer rounded-xl p-3 hover:bg-slate-50 dark:hover:bg-slate-800/50 focus-visible:outline-2 focus-visible:outline-blue-600">
                  <div className="flex items-center gap-3">
                    <time className="flex-1 text-sm font-semibold">
                      {Number.isNaN(day.date.getTime()) ? t("Date unavailable") : day.date.toLocaleDateString(language, { dateStyle: "medium" })}
                    </time>
                    <span className="text-xs text-slate-600 dark:text-slate-300">{visitCount(day.visits, t)}</span>
                    <ChevronDown aria-hidden="true" className="h-4 w-4 transition-transform group-open:rotate-180" />
                  </div>
                </summary>
                <ul className="mx-3 divide-y divide-slate-200 dark:divide-slate-700">
                  {day.visits.map(visit => {
                    const time = new Date(visit.occurred_at);
                    const source = visit.source === "manual" ? t("Manual entry") : visit.source === "nuri_robot" ? t("Nuri station") : "";
                    const title = visit.legacy_reading ? "Standalone reading" : visit.triage_data?.chiefComplaint || "Check-in";
                    return (
                      <li key={visit.id} className="flex flex-wrap items-center justify-between gap-x-4 py-2">
                        <div className="min-w-0 flex-1 basis-32">
                          <h3 className="text-sm font-medium break-words">{t(title)}</h3>
                          <p className="text-xs text-slate-600 dark:text-slate-300">
                            {[!Number.isNaN(time.getTime()) && time.toLocaleTimeString(language, { timeStyle: "short" }), source].filter(Boolean).join(" · ")}
                          </p>
                        </div>
                        {visit.reading_id ? (
                          <button type="button" onClick={() => setFullReportId(reportSelection(visit))}
                            className="inline-flex items-center gap-1.5 min-h-11 text-xs font-semibold text-blue-700 dark:text-blue-300 hover:underline">
                            <FileText className="size-4" aria-hidden="true" />{t("View full report")}
                          </button>
                        ) : <span className="text-xs text-slate-500 dark:text-slate-300">{t("Report pending")}</span>}
                      </li>
                    );
                  })}
                </ul>
              </details>
            ))}
          </div>
        )}
      </section>

      {selectedReport && <ReportViewer key={selectedReport.source === "demo" ? selectedReport.reading_at : selectedReport.reading_id} visit={selectedReport} patient={patient} onClose={() => setFullReportId(null)} />}
    </div>
  );
}
