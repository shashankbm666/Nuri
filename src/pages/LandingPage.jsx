import React, { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { HeartPulse, User, Stethoscope, ArrowRight, CheckCircle2 } from "lucide-react";
import ThemeToggle from "../components/ThemeToggle";
import DoctorPasswordModal from "../components/DoctorPasswordModal";
import { useAuth } from "../auth/AuthProvider";

function DotWave({ darkMode }) {
  const ref = useRef(null);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    let frame, width, height, last = 0;

    function draw(now) {
      const t = reduced.matches ? 0 : now / 1000;
      const step = width < 600 ? 18 : 24;
      ctx.clearRect(0, 0, width, height);
      ctx.fillStyle = darkMode ? "#8AB4FF" : "#1854CF";
      for (let x = step / 2; x < width; x += step) {
        const crest = height * (0.5 + 0.19 * Math.sin(x / 230 - t * 0.9));
        for (let y = step / 2; y < height; y += step) {
          const distance = (y - crest) / (height * 0.17);
          const wave = Math.exp(-distance * distance);
          ctx.globalAlpha = 0.12 + wave * 0.22;
          ctx.beginPath();
          ctx.arc(x, y, 1 + wave * 0.65, 0, 2 * Math.PI);
          ctx.fill();
        }
      }
    }

    function animate(now) {
      if (now - last >= 1000 / 24) {
        draw(now);
        last = now;
      }
      frame = requestAnimationFrame(animate);
    }

    function refresh() {
      cancelAnimationFrame(frame);
      if (document.hidden) return;
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      const scale = Math.min(window.devicePixelRatio, 2);
      canvas.width = Math.round(width * scale);
      canvas.height = Math.round(height * scale);
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      draw(performance.now());
      if (!reduced.matches) frame = requestAnimationFrame(animate);
    }

    const observer = new ResizeObserver(refresh);
    observer.observe(canvas);
    reduced.addEventListener("change", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      reduced.removeEventListener("change", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [darkMode]);

  return <canvas ref={ref} aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 h-full w-full" />;
}

export default function LandingPage({ darkMode, setDarkMode }) {
  const navigate = useNavigate();
  const { isAuthenticated, user, loginWithRedirect } = useAuth();
  const [showDoctorModal, setShowDoctorModal] = useState(false);

  const handlePatientClick = () => {
    if (isAuthenticated) {
      navigate("/patient/dashboard");
    } else {
      loginWithRedirect();
    }
  };

  return (
    <div
      className={`relative isolate min-h-screen transition-colors flex flex-col justify-between p-4 sm:p-6 md:p-10 ${
        darkMode
          ? "dark bg-[#101722] text-[#F2F5FA]"
          : "bg-[#F5F7FA] text-[#172334]"
      }`}
      style={{
        backgroundImage: darkMode
          ? "radial-gradient(circle at 50% 0%, rgba(138, 180, 255, 0.08), transparent 60%)"
          : "radial-gradient(circle at 50% 0%, rgba(24, 84, 207, 0.06), transparent 60%)",
      }}
    >
      <DotWave darkMode={darkMode} />
      {/* Doctor password gate modal */}
      {showDoctorModal && (
        <DoctorPasswordModal
          darkMode={darkMode}
          onSuccess={() => {
            setShowDoctorModal(false);
            navigate("/doctor/dashboard");
          }}
          onClose={() => setShowDoctorModal(false)}
        />
      )}

      {/* Top Header */}
      <div className="w-full max-w-4xl mx-auto flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-[#1854CF] dark:bg-[#8AB4FF] text-white dark:text-[#101722] flex items-center justify-center">
            <HeartPulse className="w-4 h-4" />
          </div>
          <span className="font-semibold text-base text-[#172334] dark:text-[#F2F5FA] tracking-tight">
            Nuri
          </span>
        </div>
        <ThemeToggle darkMode={darkMode} setDarkMode={setDarkMode} variant="button" />
      </div>

      {/* Centered flat card */}
      <div data-page-content className="w-full max-w-[420px] mx-auto my-auto py-8">
        <div className={`rounded-2xl p-7 sm:p-8 border transition-colors ${
          darkMode
            ? "bg-[#182231] border-[#253247]"
            : "bg-white border-[#E2E8F0] shadow-xs"
        }`}>
          <div className="text-center mb-6">
            <h1 className="text-2xl font-semibold tracking-tight text-[#172334] dark:text-[#F2F5FA]">
              Nuri
            </h1>
            <p className="text-xs sm:text-sm text-[#465569] dark:text-[#AAB7C8] mt-2 leading-relaxed">
              Check in for your visit, tell us how you’re feeling, and get your seat assignment.
            </p>
          </div>

          <div className="space-y-3">
            {/* Primary Action: Patient check-in */}
            <div>
              <button
                onClick={handlePatientClick}
                className="w-full group text-left rounded-xl px-4 py-3.5 bg-[#1854CF] hover:bg-[#1446B0] text-white dark:bg-[#8AB4FF] dark:hover:bg-[#76A5FB] dark:text-[#101722] transition-colors cursor-pointer flex items-center gap-3.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1854CF] dark:focus-visible:ring-[#8AB4FF] focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#182231]"
              >
                <div className="w-9 h-9 rounded-lg bg-white/15 dark:bg-[#101722]/10 flex items-center justify-center shrink-0">
                  {isAuthenticated && user?.picture ? (
                    <img src={user.picture} alt="Profile" className="w-full h-full rounded-lg object-cover" />
                  ) : (
                    <User className="w-4 h-4" />
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold">Patient check-in</span>
                    {isAuthenticated && (
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    )}
                  </div>
                  <p className="text-xs opacity-90 truncate">
                    {isAuthenticated ? `Continue as ${user?.name || "Patient"}` : "Start check-in"}
                  </p>
                </div>
                <ArrowRight className="w-4 h-4 opacity-90 group-hover:translate-x-0.5 transition-transform shrink-0" />
              </button>
              {!isAuthenticated && (
                <p className="text-[11px] text-[#465569] dark:text-[#AAB7C8] text-center mt-1.5">
                  Sign-in required to start your visit
                </p>
              )}
            </div>

            {/* Quieter Secondary Action: Doctor sign-in */}
            <button
              onClick={() => setShowDoctorModal(true)}
              className={`w-full group text-left rounded-xl px-4 py-3 border transition-colors cursor-pointer flex items-center gap-3.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1854CF] dark:focus-visible:ring-[#8AB4FF] focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#182231] ${
                darkMode
                  ? "bg-transparent border-[#253247] hover:bg-[#101722]/50 text-[#F2F5FA]"
                  : "bg-transparent border-[#E2E8F0] hover:bg-[#F5F7FA] text-[#172334]"
              }`}
            >
              <div className="w-8 h-8 rounded-lg bg-[#F5F7FA] dark:bg-[#101722] text-[#465569] dark:text-[#AAB7C8] flex items-center justify-center shrink-0">
                <Stethoscope className="w-4 h-4" />
              </div>
              <div className="flex-1 min-w-0">
                <span className="text-sm font-medium block">Doctor sign-in</span>
                <p className="text-xs text-[#465569] dark:text-[#AAB7C8] truncate">
                  Staff workstation
                </p>
              </div>
              <ArrowRight className="w-4 h-4 text-[#465569] dark:text-[#AAB7C8] group-hover:translate-x-0.5 transition-transform shrink-0" />
            </button>
          </div>

          <p className="mt-6 pt-4 border-t border-[#E2E8F0] dark:border-[#253247] text-center text-xs text-[#465569] dark:text-[#AAB7C8]">
            Need help? Ask reception
          </p>
        </div>
      </div>

      <footer className="w-full max-w-4xl mx-auto text-center text-xs font-medium text-[#465569] dark:text-[#AAB7C8] py-2">
        Prototype
      </footer>
    </div>
  );
}
