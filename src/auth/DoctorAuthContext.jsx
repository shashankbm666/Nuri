import React, { createContext, useContext, useState, useCallback, useEffect } from "react";

const DoctorAuthContext = createContext(null);

function request(path, options = {}) {
  return fetch("/api/doctor/" + path, {
    ...options,
    mode: "same-origin",
    credentials: "same-origin",
    cache: "no-store",
    headers: { ...options.headers, "X-Nuri-Client": "doctor" },
  });
}

export function DoctorAuthProvider({ children }) {
  const [isAuthorized, setAuthorized] = useState(false);
  const [checkingSession, setCheckingSession] = useState(() => window.location.hash.startsWith("#/doctor/"));
  const channel = React.useRef(null);

  // Cookies are shared by tabs. A logout must also hide any other open queue.
  useEffect(() => {
    if (!("BroadcastChannel" in window)) return;
    const events = new BroadcastChannel("nuri-doctor-session");
    channel.current = events;
    events.onmessage = event => {
      if (event.data === "logout") {
        setCheckingSession(false);
        setAuthorized(false);
      }
    };
    return () => {
      channel.current = null;
      events.close();
    };
  }, []);

  useEffect(() => {
    if (!checkingSession) return;
    let active = true;
    request("session", { signal: AbortSignal.timeout(30000) })
      .then(res => { if (active) setAuthorized(res.status === 204); })
      .catch(() => {})
      .finally(() => { if (active) setCheckingSession(false); });
    return () => { active = false; };
  }, [checkingSession]);

  const doctorRequest = useCallback(async (path, options) => {
    const res = await request(path, options);
    if (res.status === 401) setAuthorized(false);
    return res;
  }, []);

  const attemptLogin = useCallback(async (password, signal) => {
    try {
      const response = await request("session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
        signal,
      });
      if (response.status === 503) return "Doctor sign-in is not configured on the server.";
      if (response.status === 429) return "Too many attempts. Try again in a minute.";
      if (response.status === 403) return "Incorrect password. Please try again.";
      if (response.status !== 204) return "Doctor sign-in is unavailable.";
      const check = await request("session", { signal });
      if (signal?.aborted) return "Sign-in cancelled.";
      if (check.status !== 204) return "Could not verify the doctor session. Check your cookie settings.";
      setAuthorized(true);
      return null;
    } catch {
      return "Could not reach the server. Try again.";
    }
  }, []);

  const logout = useCallback(async () => {
    try {
      const res = await request("session", { method: "DELETE", keepalive: true, signal: AbortSignal.timeout(15000) });
      if (res.status !== 204) return false;
      setAuthorized(false);
      channel.current?.postMessage("logout");
      return true;
    } catch {
      return false;
    }
  }, []);

  return (
    <DoctorAuthContext.Provider value={{ isAuthorized, checkingSession, attemptLogin, logout, doctorRequest }}>
      {children}
    </DoctorAuthContext.Provider>
  );
}

export function useDoctorAuth() {
  const ctx = useContext(DoctorAuthContext);
  if (!ctx) throw new Error("useDoctorAuth must be used within DoctorAuthProvider");
  return ctx;
}
