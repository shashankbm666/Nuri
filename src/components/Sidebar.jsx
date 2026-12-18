import { useLanguage } from "../context/patientLanguage";
import React from "react";
import {
  LayoutDashboard,
  FileText,
  CalendarDays,
  PhoneCall,
  Settings,
  X,
  HeartPulse,
  LogOut
} from "lucide-react";
import { Link } from "react-router-dom";

export default function Sidebar({
  activeTab = "dashboard",
  setActiveTab,
  mobileOpen,
  setMobileOpen,
  onLogout
}) {
  const { t } = useLanguage();
  const topNavItems = [
    { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
    { id: "survey", label: "Symptom Survey", icon: FileText },
    { id: "visits", label: "Visits & reports", icon: CalendarDays },
  ];

  const bottomNavItems = [
    { id: "contact", label: "Contact Us", icon: PhoneCall },
    { id: "settings", label: "Settings", icon: Settings },
  ];

  const navItems = [...topNavItems, ...bottomNavItems];

  const handleNavClick = (id) => {
    setActiveTab(id);
    if (setMobileOpen) setMobileOpen(false);
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white dark:bg-[#182231] border-r border-[#E2E8F0] dark:border-[#253247] text-[#172334] dark:text-[#F2F5FA] transition-colors">
      {/* Brand Header */}
      <div className="px-5 py-4 border-b border-[#E2E8F0] dark:border-[#253247] flex items-center justify-between">
        <Link to="/" className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-[#1854CF] dark:bg-[#8AB4FF] text-white dark:text-[#101722] flex items-center justify-center font-bold">
            <HeartPulse className="w-4 h-4" />
          </div>
          <div>
            <span className="font-semibold text-sm text-[#172334] dark:text-[#F2F5FA] tracking-tight block leading-tight">
              Nuri
            </span>
            <p className="text-[11px] text-[#465569] dark:text-[#AAB7C8]">
              {t("Vitals Station")}
            </p>
          </div>
        </Link>

        {/* Mobile close button */}
        <button
          onClick={() => setMobileOpen(false)}
          className="lg:hidden p-1 text-[#465569] hover:text-[#172334] dark:text-[#AAB7C8] dark:hover:text-[#F2F5FA] rounded-lg"
          aria-label={t("Close navigation")}
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Navigation List: Linear-style blue-tinted active row with label in both themes */}
      <nav aria-label={t("Primary navigation")} className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => handleNavClick(item.id)}
              aria-current={isActive ? "page" : undefined}
              className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs sm:text-sm font-medium transition-colors cursor-pointer ${
                isActive
                  ? "bg-[#1854CF]/10 text-[#1854CF] dark:bg-[#8AB4FF]/15 dark:text-[#8AB4FF] font-semibold"
                  : "text-[#465569] dark:text-[#AAB7C8] hover:bg-[#F5F7FA] dark:hover:bg-[#101722]/60 hover:text-[#172334] dark:hover:text-[#F2F5FA]"
              }`}
            >
              <Icon className={`w-4 h-4 shrink-0 ${isActive ? "text-[#1854CF] dark:text-[#8AB4FF]" : "text-[#465569] dark:text-[#AAB7C8]"}`} />
              <span>{t(item.label)}</span>
            </button>
          );
        })}
      </nav>

      {/* Bottom Area */}
      <div className="p-3 border-t border-[#E2E8F0] dark:border-[#253247] space-y-2">
        {onLogout ? (
          <button
            onClick={onLogout}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-[#465569] dark:text-[#AAB7C8] hover:text-[#172334] dark:hover:text-[#F2F5FA] hover:bg-[#F5F7FA] dark:hover:bg-[#101722]/60 transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>{t("Exit / Logout")}</span>
          </button>
        ) : (
          <Link
            to="/"
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-[#465569] dark:text-[#AAB7C8] hover:text-[#172334] dark:hover:text-[#F2F5FA] hover:bg-[#F5F7FA] dark:hover:bg-[#101722]/60 transition-colors"
          >
            <LogOut className="w-4 h-4" />
            <span>{t("Switch user")}</span>
          </Link>
        )}

        <div className="px-3 text-[11px] text-[#465569] dark:text-[#AAB7C8]">
          {t("Pre-Consultation Prototype")}
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Linear-style flat sidebar */}
      <aside className="hidden lg:block w-56 fixed inset-y-0 left-0 z-30">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer Backdrop */}
      {mobileOpen && (
        <div
          onClick={() => setMobileOpen(false)}
          className="scrim fixed inset-0 bg-slate-900/40 backdrop-blur-xs z-40 lg:hidden transition-opacity cursor-pointer"
          aria-hidden="true"
        />
      )}

      {/* Mobile Drawer */}
      <div
        className={`fixed inset-y-0 left-0 z-50 w-64 transform transition-transform duration-300 ease-in-out lg:hidden ${
          mobileOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        {sidebarContent}
      </div>
    </>
  );
}
