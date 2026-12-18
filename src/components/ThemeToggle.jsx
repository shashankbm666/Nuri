import { useLanguage } from "../context/patientLanguage";
import React from 'react';
import { Sun, Moon } from 'lucide-react';

/**
 * Dedicated Animated ThemeToggle Component
 * Supports:
 * - Smooth rotation, scaling, and opacity transition between Sun and Moon
 * - Ambient dynamic glow (amber for light mode, cyan/indigo for dark mode)
 * - Tactile hover and active scales with smooth transition durations
 * - 'sidebar' and 'button' (header) display variants
 */
export default function ThemeToggle({
  darkMode,
  setDarkMode,
  variant = 'button',
  className = ''
}) {
  const { t } = useLanguage();
  const toggleTheme = () => setDarkMode(!darkMode);

  if (variant === 'sidebar') {
    return (
      <div
        className={`rounded-xl p-3 border transition-colors ${
          darkMode
            ? 'bg-[#182231] border-[#253247]'
            : 'bg-white border-[#E2E8F0]'
        } ${className}`}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div
              className={`w-8 h-8 rounded-lg flex items-center justify-center ${
                darkMode
                  ? 'bg-[#101722] text-[#8AB4FF]'
                  : 'bg-[#F5F7FA] text-[#172334]'
              }`}
            >
              {darkMode ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
            </div>

            <div>
              <span className="block text-xs font-semibold text-[#172334] dark:text-[#F2F5FA]">
                {darkMode ? 'Dark Theme' : 'Light Theme'}
              </span>
              <span className="block text-[11px] text-[#465569] dark:text-[#AAB7C8]">
                {darkMode ? 'Night mode' : 'Day mode'}
              </span>
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={darkMode}
            aria-label="Toggle theme mode"
            onClick={toggleTheme}
            className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full p-0.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1854CF] dark:focus-visible:ring-[#8AB4FF] focus-visible:ring-offset-2 ${
              darkMode
                ? 'bg-[#8AB4FF]'
                : 'bg-[#CBD5E1]'
            }`}
          >
            <span
              className={`pointer-events-none flex h-5 w-5 items-center justify-center rounded-full transition-transform ${
                darkMode
                  ? 'translate-x-5 bg-[#101722] text-[#8AB4FF]'
                  : 'translate-x-0 bg-white text-[#172334]'
              }`}
            />
          </button>
        </div>
      </div>
    );
  }

  // Header / standalone icon button variant (flat, no glow)
  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={t(darkMode ? "Switch to light mode" : "Switch to dark mode")}
      title={t(darkMode ? "Switch to light mode" : "Switch to dark mode")}
      className={`flex items-center justify-center w-9 h-9 rounded-lg border cursor-pointer transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1854CF] dark:focus-visible:ring-[#8AB4FF] focus-visible:ring-offset-2 ${
        darkMode
          ? 'bg-[#182231] text-[#F2F5FA] border-[#253247] hover:bg-[#1E2B3E]'
          : 'bg-white text-[#172334] border-[#E2E8F0] hover:bg-[#F5F7FA]'
      } ${className}`}
    >
      {darkMode ? <Moon className="w-4 h-4 text-[#8AB4FF]" /> : <Sun className="w-4 h-4 text-[#465569]" />}
    </button>
  );
}
