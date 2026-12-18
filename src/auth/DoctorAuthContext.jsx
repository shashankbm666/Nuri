import React, { createContext, useContext, useState, useCallback, useEffect } from "react";

const sessionUrl = (import.meta.env.VITE_BACKEND_URL || "http://localhost:5000") + "/api/doctor/session";
const TOKEN_KEY = "nuri_doctor_token";
const DoctorAuthContext = createContext(null);

export function DoctorAuthProvider({ children }) {
  const [token, setToken] = useState(null);

  useEffect(() => {
    sessionStorage.removeItem("nuri_doctor_session");
    const saved = sessionStorage.getItem(TOKEN_KEY);
    if (!saved) return;
    let active = true;
    fetch(sessionUrl, {
      headers: { Authorization: "Bearer " + saved },
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
    })
      .then((res) => {
        if (!active || sessionStorage.getItem(TOKEN_KEY) !== saved) return;
        if (res.status === 204) setToken(saved);
        else sessionStorage.removeItem(TOKEN_KEY);
      })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  const attemptLogin = useCallback(async (password, signal) => {
    try {
      const response = await fetch(sessionUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
        signal,
      });
      if (response.status === 503) return "Doctor sign-in is not configured on the server.";
      if (response.status === 429) return "Too many attempts. Try again in a minute.";
      if (response.status === 403) return "Incorrect password. Please try again.";
      if (!response.ok) return "Doctor sign-in is unavailable.";
      const data = await response.json();
      if (!data.token || signal?.aborted) return "Sign-in cancelled.";
      sessionStorage.setItem(TOKEN_KEY, data.token);
      setToken(data.token);
      return null;
    } catch {
      return "Could not reach the server. Try again.";
    }
  }, []);

  const logout = useCallback(() => {
    const saved = sessionStorage.getItem(TOKEN_KEY);
    sessionStorage.removeItem(TOKEN_KEY);
    if (saved) {
      fetch(sessionUrl, {
        method: "DELETE",
        headers: { Authorization: "Bearer " + saved },
        keepalive: true,
      }).catch(() => {});
    }
    setToken(null);
  }, []);

  return (
    <DoctorAuthContext.Provider value={{ isAuthorized: !!token, attemptLogin, logout, token }}>
      {children}
    </DoctorAuthContext.Provider>
  );
}

export function useDoctorAuth() {
  const ctx = useContext(DoctorAuthContext);
  if (!ctx) throw new Error("useDoctorAuth must be used within DoctorAuthProvider");
  return ctx;
}
