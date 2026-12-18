import { useLanguage } from "../context/patientLanguage";
import React, { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Headset, HeartPulse, MapPin, Phone, Stethoscope } from "lucide-react";

const contacts = [
  {
    title: "OPD helpline", icon: Headset, number: import.meta.env.VITE_OPD_HELPLINE,
    color: "bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300",
    help: "Get help with check-in, your seat or the vitals station.",
    desk: "Reception in the waiting area",
  },
  {
    title: "Nursing team", icon: HeartPulse, number: import.meta.env.VITE_NURSE_PHONE,
    color: "bg-teal-100 text-teal-800 dark:bg-teal-950 dark:text-teal-300",
    help: "Ask a nurse for help with your symptoms or taking a reading.",
    desk: "Nursing desk in the waiting area",
  },
  {
    title: "Doctor", icon: Stethoscope, number: import.meta.env.VITE_DOCTOR_PHONE,
    color: "bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300",
    help: "Discuss your report or ask about your consultation.",
    desk: "Ask reception for your doctor",
  },
];

const directory = [
  ["Anaya Rao", "Ravi Das", "Meera Shah", "Arjun Paul", "Sara Khan"],
  ["Nisha Kumar", "Anil Roy", "Leena Thomas", "Priya Bhat", "Asha Jain"],
  ["Dr. Neha Sen", "Dr. Kiran Rao", "Dr. Riya Bose", "Dr. Aman Shah", "Dr. Maya Nair"],
];

export default function ContactCarousel({ onBack }) {
  const { t } = useLanguage();
  const [active, setActive] = useState(0);
  const [team, setTeam] = useState(null);
  const start = useRef(null);
  const browsing = team !== null;
  const heading = useRef(null);
  useEffect(() => {
    heading.current.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [team]);
  const cards = browsing ? directory[team].map((title, i) => ({
    ...contacts[team], title, number: null, demo: "+1 202-555-01" + (10 + team * 5 + i),
  })) : contacts;
  function select(i) {
    if (browsing) setActive(i);
    else { setTeam(i); setActive(0); }
  }
  function back() { setActive(team); setTeam(null); }
  const move = step => setActive(i => (i + step + cards.length) % cards.length);
  const arrow = "grid size-11 place-items-center rounded-full border border-slate-200 bg-white hover:border-blue-500 dark:bg-[#182231] dark:border-slate-600 cursor-pointer";

  return (
    <section className="mx-auto max-w-4xl pt-4 sm:pt-10 text-center" aria-roledescription="carousel"
      aria-label={t("Care team contacts")} onKeyDown={e => {
        if (browsing && e.key === "Escape") { back(); return; }
        if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
        e.preventDefault();
        move(e.key === "ArrowLeft" ? -1 : 1);
      }}>
      <h2 ref={heading} tabIndex={-1} className="outline-none text-2xl font-semibold tracking-tight">{browsing ? t(contacts[team].title) : t("Contact your care team")}</h2>
      {browsing && <button type="button" onClick={back} className="mt-2 inline-flex items-center gap-1 min-h-11 text-sm text-blue-700 dark:text-blue-300"><ChevronLeft size={16} />{t("All teams")}</button>}
      <div key={team ?? "directory"} className="contact-deck my-7 grid touch-pan-y touch-pinch-zoom select-none cursor-grab active:cursor-grabbing"
        onPointerDown={e => {
          if (!e.isPrimary || e.button !== 0 || e.target.closest("a, button")) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          start.current = { x: e.clientX, y: e.clientY, index: e.target.closest("[data-contact]")?.dataset.contact };
        }}
        onPointerCancel={() => { start.current = null; }}
        onPointerUp={e => {
          const origin = start.current;
          if (!origin || !e.isPrimary) return;
          start.current = null;
          const dx = e.clientX - origin.x;
          const dy = e.clientY - origin.y;
          if (Math.abs(dx) > 36 && Math.abs(dx) > Math.abs(dy)) move(dx < 0 ? 1 : -1);
          else if (origin.index != null && Math.hypot(dx, dy) < 10) select(Number(origin.index));
        }}>
        {cards.map(({ title, icon: Icon, color, help, desk, number, demo }, i) => {
          const offset = (i - active + cards.length) % cards.length;
          if (offset > 1 && offset !== cards.length - 1) return null;
          const side = offset === 1 ? 1 : offset === 0 ? 0 : -1;
          const phone = number?.replace(/[ ()-]/g, "");
          return (
            <article key={title} data-contact={i} aria-hidden={!!side}
              style={{ "--side": side }}
              className={`contact-slide col-start-1 row-start-1 flex flex-col items-center justify-center justify-self-center rounded-3xl border border-slate-200 bg-white px-5 py-8 dark:border-slate-700 dark:bg-[#182231] ${side ? "cursor-pointer shadow-sm" : "z-10 shadow-xl shadow-slate-900/10"}`}>
              <div className={`grid size-16 place-items-center rounded-full ${color}`}><Icon size={30} strokeWidth={1.7} /></div>
              <h3 className="mt-4 text-xl font-semibold">{t(title)}</h3>
              {browsing ? (
                <div className="mt-5">
                  <p className="text-sm text-slate-600 dark:text-slate-300">{t("Work phone")}</p>
                  <p dir="ltr" className="mt-1 font-semibold tabular-nums text-lg">{demo}</p>
                  <p className="mt-5 text-xs text-slate-500 dark:text-slate-300">{t("Demo contacts")} · {i + 1} / {cards.length}</p>
                </div>
              ) : <>
              <p className="mt-2 max-w-64 text-sm leading-6 text-slate-600 dark:text-slate-300">{t(help)}</p>
              <div className="mt-6 flex items-center justify-center gap-2 border-t border-slate-200 pt-4 text-sm font-medium dark:border-slate-700">
                <MapPin className="size-4 shrink-0" />{t(desk)}
              </div>
              {/^\+?\d{5,15}$/.test(phone) && <a href={"tel:" + phone} tabIndex={side ? -1 : 0}
                className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-xl bg-blue-700 px-5 text-sm font-semibold text-white">
                <Phone size={16} />{number}
              </a>}
              <button type="button" tabIndex={side ? -1 : 0} onClick={() => select(i)}
                className="mt-4 min-h-11 rounded-xl bg-blue-700 px-5 text-sm font-semibold text-white">{t("View contacts")}</button>
              </>}
            </article>
          );
        })}
      </div>
      <div className="flex items-center justify-center gap-1 sm:gap-2">
        <button type="button" aria-label={t("Previous contact")} className={arrow} onClick={() => move(-1)}><ChevronLeft size={20} /></button>
        {cards.map(({ title }, i) => (
          <button type="button" key={title} aria-label={t(title)} aria-pressed={i === active}
            className="grid h-11 w-6 sm:w-8 place-items-center cursor-pointer" onClick={() => setActive(i)}>
            <span className={`h-2 rounded-full transition-all ${i === active ? "w-6 bg-blue-600 dark:bg-blue-400" : "w-2 bg-slate-300 dark:bg-slate-600"}`} />
          </button>
        ))}
        <button type="button" aria-label={t("Next contact")} className={arrow} onClick={() => move(1)}><ChevronRight size={20} /></button>
      </div>
      <p className="sr-only" aria-live="polite">{t(cards[active].title)}, {active + 1} / {cards.length}</p>
      <p className="mx-auto mt-7 max-w-md text-sm leading-6 text-slate-600 dark:text-slate-300">
        {t("For urgent or worsening symptoms, notify OPD staff immediately or call local emergency services.")}
      </p>
      <button type="button" onClick={onBack} className="mt-3 min-h-11 text-sm font-medium text-blue-700 dark:text-blue-300 hover:underline">{t("Return to dashboard")}</button>
    </section>
  );
}
