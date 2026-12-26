import { useLanguage } from "../context/patientLanguage";
﻿import React from "react";
import { Menu, LogOut } from "lucide-react";
import ThemeToggle from "./ThemeToggle";

export default function Header({
  patient,
  darkMode,
  setDarkMode,
  setMobileOpen,
  onSwitchRole,
  sensorConnected = true,
  lastSyncedText = "Sensor idle",
  devAction = null
}) {
  const { t } = useLanguage();
  const firstName = patient?.name?.split(" ")[0] || t("Patient");

  return (
    <header className="sticky top-0 z-20 flex items-center justify-between px-4 sm:px-8 py-4 lg:min-h-20 border-b border-[#E2E8F0] dark:border-[#253247] bg-[#F5F7FA] dark:bg-[#101722] transition-colors">
      <div className="flex min-w-0 items-center gap-3">
        <button
          onClick={() => setMobileOpen(true)}
          className="p-2 rounded-lg bg-white dark:bg-[#182231] border border-[#E2E8F0] dark:border-[#253247] text-[#465569] hover:text-[#172334] dark:text-[#AAB7C8] dark:hover:text-[#F2F5FA] lg:hidden cursor-pointer"
          aria-label={t("Open navigation menu")}
        >
          <Menu className="w-5 h-5" />
        </button>

        <div className="min-w-0 break-words">
          <h1 className="text-lg sm:text-xl font-semibold text-[#172334] dark:text-[#F2F5FA] tracking-tight leading-tight">
            {t("Welcome back")}, {firstName}
          </h1>
          <p className="hidden sm:block text-xs text-[#465569] dark:text-[#AAB7C8] mt-0.5">
            {lastSyncedText.replace(/^Recorded/, t("Recorded"))}
          </p>
        </div>
      </div>

      {/* Right flat toolbar */}
      <div className="flex items-center gap-2">
        {devAction}

        <div
          className="hidden sm:flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#182231] border border-[#E2E8F0] dark:border-[#253247] text-xs text-[#465569] dark:text-[#AAB7C8]"
          title={t(sensorConnected ? "Station connected" : "Station disconnected")}
        >
          <span className={`w-2 h-2 rounded-full ${
            sensorConnected ? "bg-emerald-500" : "bg-slate-400"
          }`} />
          <span>{patient?.status === "Demo" ? t("Demo") : sensorConnected ? t("Online") : t("Offline")}</span>
        </div>

        <ThemeToggle darkMode={darkMode} setDarkMode={setDarkMode} variant="button" />

        {onSwitchRole && (
          <button
            onClick={onSwitchRole}
            className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#182231] border border-[#E2E8F0] dark:border-[#253247] flex lg:hidden items-center gap-1.5 text-xs font-medium text-[#465569] hover:text-[#172334] dark:text-[#AAB7C8] dark:hover:text-[#F2F5FA] transition-colors cursor-pointer"
            title={t("Switch portal or log out")}
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{t("Exit")}</span>
          </button>
        )}

        {patient?.avatarUrl ? (
          <img
            src={patient.avatarUrl}
            alt={patient?.name || "Patient"}
            className="w-8 h-8 rounded-full object-cover border border-[#E2E8F0] dark:border-[#253247]"
          />
        ) : (
          <div className="w-8 h-8 rounded-full bg-[#1854CF]/10 dark:bg-[#8AB4FF]/15 text-[#1854CF] dark:text-[#8AB4FF] text-xs font-semibold flex items-center justify-center">
            {firstName[0]?.toUpperCase() || "P"}
          </div>
        )}
      </div>
    </header>
  );
}
