import { useLanguage } from "../context/patientLanguage";
import React from "react";

export default function DashboardSkeleton() {
  const { t } = useLanguage();
  return (
    <div role="status" className="min-h-screen bg-[#F5F7FA] dark:bg-[#101722] lg:pl-56">
      <span className="sr-only">{t("Loading your dashboard…")}</span>
      <div aria-hidden="true" className="fixed inset-y-0 left-0 hidden lg:block w-56 bg-white dark:bg-[#182231] p-5 space-y-6">
        {[1, 2, 3, 4, 5].map(i => <div key={i} className="skeleton h-6 w-3/4" />)}
      </div>
      <div className="px-4 sm:px-8 py-5 border-b border-slate-200 dark:border-slate-700">
        <div className="skeleton h-5 w-48 mb-2" />
        <div className="skeleton h-3 w-28" />
      </div>
      <div className="px-4 sm:px-8 py-6 max-w-6xl mx-auto space-y-5">
        <div className="skeleton h-32" />
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {[1, 2, 3].map(i => <div key={i} className="skeleton h-36" />)}
        </div>
      </div>
    </div>
  );
}
