import React, { useState } from "react";
import { Languages, Type } from "lucide-react";
import { languages, PatientLanguage, useLanguage } from "../context/patientLanguage";

const defaults = { language: "en", size: 100 };
const sizes = { 100: "Standard", 112: "Large", 125: "Extra large" };
const key = "nuri_display";

export function PatientDisplay({ children }) {
  const [prefs, setPrefs] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(key));
      if (Object.hasOwn(languages, saved?.language) && Object.hasOwn(sizes, saved?.size)) return saved;
    } catch { /* Storage may be disabled. */ }
    return defaults;
  });
  const [saved, setSaved] = useState(true);
  function update(changes) {
    const next = { ...prefs, ...changes };
    setPrefs(next);
    try { localStorage.setItem(key, JSON.stringify(next)); setSaved(true); }
    catch { setSaved(false); }
  }
  return (
    <PatientLanguage.Provider value={prefs.language}>
      <div lang={prefs.language} data-patient-size={prefs.size}>
        {children({ prefs, saved, update })}
      </div>
    </PatientLanguage.Provider>
  );
}

export default function PatientSettings({ prefs, saved, update, onBack }) {
  const { t } = useLanguage();
  return (
    <section className="mx-auto max-w-xl rounded-2xl border border-slate-200 bg-white p-5 sm:p-8 dark:border-slate-700 dark:bg-[#182231]">
      <h2 className="text-xl font-semibold">{t("Settings")}</h2>
      {saved && <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{t("Saved automatically on this device")}</p>}
      <label className="mt-7 block">
        <span className="flex items-center gap-2 text-sm font-semibold"><Languages size={18} />{t("Language")}</span>
        <select className="mt-3 min-h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-base dark:border-slate-600 dark:bg-slate-900"
          value={prefs.language} onChange={e => update({ language: e.target.value })}>
          {Object.entries(languages).map(([code, name]) => <option key={code} lang={code} value={code}>{name}</option>)}
        </select>
      </label>
      <fieldset className="my-7 min-w-0">
        <legend className="flex items-center gap-2 text-sm font-semibold"><Type size={18} />{t("Text size")}</legend>
        <div className="mt-3 grid grid-cols-3 gap-2">
          {Object.entries(sizes).map(([size, label]) => (
            <label key={size} className="min-w-0 cursor-pointer">
              <input type="radio" className="peer sr-only" name="textSize" checked={Number(size) === prefs.size} onChange={() => update({ size: Number(size) })} />
              <span className="flex h-full flex-col items-center justify-center gap-1 rounded-xl border border-slate-300 px-1 py-3 text-center text-xs dark:border-slate-600 peer-checked:border-blue-600 peer-checked:bg-blue-50 peer-checked:text-blue-800 dark:peer-checked:bg-blue-950 dark:peer-checked:text-blue-200 peer-focus-visible:outline-2">
                <span aria-hidden="true" style={{ fontSize: Number(size) / 5, lineHeight: 1.4 }}>Aa</span>{t(label)}
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-5 text-sm font-medium dark:border-slate-700">
        <button onClick={() => update(defaults)} className="min-h-11 text-blue-700 dark:text-blue-300">{t("Reset to defaults")}</button>
        <button onClick={onBack} className="min-h-11 rounded-xl bg-blue-700 px-4 text-white">{t("Return to dashboard")}</button>
      </div>
    </section>
  );
}
