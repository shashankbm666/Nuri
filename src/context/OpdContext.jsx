import React, { createContext, useContext, useState, useCallback, useRef, useEffect } from "react";
import { generatePatientId } from "../components/PatientOnboardingModal";
import { CONFIGURED_SEATS, normalizeSeat } from "../services/clinicalApi";
import { useDoctorAuth } from "../auth/DoctorAuthContext";

const BACKEND_URL = import.meta.env.VITE_BACKEND_URL || "http://localhost:5000";
const OpdContext = createContext(null);

export function OpdProvider({ children }) {
  const { token } = useDoctorAuth();
  const [snapshot, setSnapshot] = useState(null);
  const pending = useRef(null);

  const fetchSeats = useCallback(async (background = false) => {
    if (background && pending.current) return;
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    const { signal } = controller;
    const timeout = setTimeout(() => {
      controller.abort();
      if (pending.current === controller) setSnapshot({ seats: null, patients: [], queueError: true });
    }, 60000);
    try {
      const res = await fetch(BACKEND_URL + "/api/seats", {
        headers: { Authorization: "Bearer " + token }, signal, cache: "no-store",
      });
      if (!res.ok) throw new Error();
      const { data } = await res.json();
      const seats = CONFIGURED_SEATS.map(name => data.find(s => s.name === name))
        .filter(Boolean).map(normalizeSeat);
      if (!seats.length) throw new Error();
      const occupied = seats.filter(s => s.status === "occupied");
      // Older backends include priority for doctors but return profiles separately.
      let profiles = [];
      if (occupied.some(s => !s.auth0_sub && Object.hasOwn(s, "priority"))) {
        const response = await fetch(BACKEND_URL + "/api/patients", { signal, cache: "no-store" });
        if (!response.ok) throw new Error();
        profiles = (await response.json()).data;
      }
      const patients = occupied.map(seat => {
        const row = seat.auth0_sub ? seat : profiles.find(p => p.id === seat.patient_id);
        if (!row?.auth0_sub || !seat.patient_id) throw new Error();
        return {
          id: generatePatientId(row.auth0_sub), databaseId: seat.patient_id,
          auth0Sub: row.auth0_sub, registeredAt: row.created_at,
          name: seat.patient_name || row.full_name, age: row.age || "—",
          gender: row.gender || "Unknown", weight: row.weight_kg ? row.weight_kg + " kg" : null,
          height: row.height_cm ? row.height_cm + " cm" : null, inQueue: true,
        };
      });
      if (!signal.aborted) setSnapshot({ seats, patients, queueError: false });
    } catch {
      if (!signal.aborted) setSnapshot({ seats: null, patients: [], queueError: true });
    } finally {
      clearTimeout(timeout);
      if (pending.current === controller) pending.current = null;
    }
  }, [token]);

  useEffect(() => () => pending.current?.abort(), []);
  return (
    <OpdContext.Provider value={{ patients: [], ...snapshot, queueLoading: !snapshot, fetchSeats }}>
      {children}
    </OpdContext.Provider>
  );
}

export function useOpd() {
  return useContext(OpdContext);
}
