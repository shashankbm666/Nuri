import React, { useRef, useState } from "react";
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

export default function ContactCarousel({ onBack }) {
  const [active, setActive] = useState(0);
  const start = useRef(null);
  const move = step => setActive(i => (i + step + contacts.length) % contacts.length);
  const arrow = "grid size-11 place-items-center rounded-full border border-slate-200 bg-white hover:border-blue-500 dark:bg-[#182231] dark:border-slate-600 cursor-pointer";

  return (
    <section className="mx-auto max-w-4xl pt-4 sm:pt-10 text-center" aria-roledescription="carousel"
      aria-label="Care team contacts" onKeyDown={e => {
        if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
        e.preventDefault();
        move(e.key === "ArrowLeft" ? -1 : 1);
      }}>
      <h2 className="text-2xl font-semibold tracking-tight">Contact your care team</h2>
      <div className="my-7 grid touch-pan-y touch-pinch-zoom select-none cursor-grab active:cursor-grabbing"
        onPointerDown={e => {
          if (!e.isPrimary || e.button !== 0 || e.target.closest("a")) return;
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
          else if (origin.index != null && Math.hypot(dx, dy) < 10) setActive(Number(origin.index));
        }}>
        {contacts.map(({ title, icon: Icon, color, help, desk, number }, i) => {
          const side = i === active ? 0 : i === (active + 1) % contacts.length ? 1 : -1;
          const phone = number?.replace(/[ ()-]/g, "");
          return (
            <article key={title} data-contact={i} aria-hidden={!!side}
              style={{ "--side": side }}
              className={`contact-slide col-start-1 row-start-1 flex flex-col items-center justify-center justify-self-center rounded-3xl border border-slate-200 bg-white px-5 py-8 dark:border-slate-700 dark:bg-[#182231] ${side ? "cursor-pointer shadow-sm" : "z-10 shadow-xl shadow-slate-900/10"}`}>
              <div className={`grid size-16 place-items-center rounded-full ${color}`}><Icon size={30} strokeWidth={1.7} /></div>
              <h3 className="mt-4 text-xl font-semibold">{title}</h3>
              <p className="mt-2 max-w-64 text-sm leading-6 text-slate-600 dark:text-slate-300">{help}</p>
              <div className="mt-6 flex items-center justify-center gap-2 border-t border-slate-200 pt-4 text-sm font-medium dark:border-slate-700">
                <MapPin className="size-4 shrink-0" />{desk}
              </div>
              {/^\+?\d{5,15}$/.test(phone) && <a href={"tel:" + phone} tabIndex={side ? -1 : 0}
                className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-xl bg-blue-700 px-5 text-sm font-semibold text-white">
                <Phone size={16} />{number}
              </a>}
            </article>
          );
        })}
      </div>
      <div className="flex items-center justify-center gap-2">
        <button type="button" aria-label="Previous contact" className={arrow} onClick={() => move(-1)}><ChevronLeft size={20} /></button>
        {contacts.map(({ title }, i) => (
          <button type="button" key={title} aria-label={title} aria-pressed={i === active}
            className="grid h-11 w-8 place-items-center cursor-pointer" onClick={() => setActive(i)}>
            <span className={`h-2 rounded-full transition-all ${i === active ? "w-6 bg-blue-600 dark:bg-blue-400" : "w-2 bg-slate-300 dark:bg-slate-600"}`} />
          </button>
        ))}
        <button type="button" aria-label="Next contact" className={arrow} onClick={() => move(1)}><ChevronRight size={20} /></button>
      </div>
      <p className="sr-only" aria-live="polite">{contacts[active].title}, {active + 1} of {contacts.length}</p>
      <p className="mx-auto mt-7 max-w-md text-sm leading-6 text-slate-600 dark:text-slate-300">
        For urgent or worsening symptoms, notify OPD staff immediately or call local emergency services.
      </p>
      <button type="button" onClick={onBack} className="mt-3 min-h-11 text-sm font-medium text-blue-700 dark:text-blue-300 hover:underline">Return to dashboard</button>
    </section>
  );
}
