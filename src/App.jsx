import React, { useState, useEffect } from "react";
import { HashRouter, Routes, Route, Navigate } from "react-router-dom";
import { installMotion } from "./motion";
import LandingPage from "./pages/LandingPage";
import PatientDashboard from "./pages/PatientDashboard";
import DoctorDashboard from "./pages/DoctorDashboard";

import ProtectedRoute from "./components/ProtectedRoute";
import { AuthProvider } from "./auth/AuthProvider";
import { DoctorAuthProvider, useDoctorAuth } from "./auth/DoctorAuthContext";
import { OpdProvider } from "./context/OpdContext";


/** Redirects to landing page if doctor session is not active */
function DoctorProtectedRoute({ children }) {
  const { isAuthorized } = useDoctorAuth();
  if (!isAuthorized) return <Navigate to="/" replace />;
  return children;
}

export default function App() {
  useEffect(installMotion, []);
  const [darkMode, setDarkMode] = useState(() => {
    try {
      return localStorage.getItem("nuri_dark_mode") === "true";
    } catch {
      return false;
    }
  });

  useEffect(() => {
    if (darkMode) {
      document.documentElement.classList.add("dark");
    } else {
      document.documentElement.classList.remove("dark");
    }
    try {
      localStorage.setItem("nuri_dark_mode", String(darkMode));
    } catch {
      // Ignore storage errors in restricted contexts
    }
  }, [darkMode]);

  return (
    <AuthProvider>
      <DoctorAuthProvider>
        <OpdProvider>
          <HashRouter>
            <Routes>
              <Route
                path="/"
                element={<LandingPage darkMode={darkMode} setDarkMode={setDarkMode} />}
              />
              <Route
                path="/patient/dashboard"
                element={
                  <ProtectedRoute>
                    <PatientDashboard darkMode={darkMode} setDarkMode={setDarkMode} />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/doctor/dashboard"
                element={
                  <DoctorProtectedRoute>
                    <DoctorDashboard darkMode={darkMode} setDarkMode={setDarkMode} />
                  </DoctorProtectedRoute>
                }
              />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </HashRouter>
        </OpdProvider>
      </DoctorAuthProvider>
    </AuthProvider>
  );
}
