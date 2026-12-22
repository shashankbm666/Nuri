import { reportName } from "./reportName";

export async function getReport(visit, patient, signal) {
  const name = reportName(visit, patient);
  if (visit.source === "demo") return renderLocal(visit, patient, signal, "DEMO_" + name);
  const base = import.meta.env.VITE_BACKEND_URL || "http://localhost:5000";
  const { name: displayName, patientId, age, sex, gender } = patient;
  const { reading_id, reading_at, heart_rate, spo2, temperature, source, legacy_reading,
    station_id, temperature_site, signal_quality, status, triage_data } = visit;
  const response = await fetch(base + "/api/reports/pdf", {
    method: "POST", signal,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      patient: { name: displayName, patientId, age, sex, gender },
      visit: { reading_id, reading_at, heart_rate, spo2, temperature, source, legacy_reading,
        station_id, temperature_site, signal_quality, status, triage_data },
    }),
  });
  if (response.ok && response.headers.get("content-type")?.startsWith("application/pdf")) {
    const suggested = response.headers.get("content-disposition")?.match(/filename="([^"]+)"/)?.[1];
    if (suggested && suggested !== name) throw new Error("Report ID mismatch");
    return { bytes: new Uint8Array(await response.arrayBuffer()), name: suggested || name };
  }
  if (![404, 405, 501].includes(response.status)) throw new Error("Report unavailable");

  return renderLocal(visit, patient, signal, name);
}

async function renderLocal(visit, patient, signal, name) {
  const [{ reportPdf }, regular, bold] = await Promise.all([
    import("./reportPdf"),
    import("@fontsource/source-sans-3/files/source-sans-3-latin-400-normal.woff?url"),
    import("@fontsource/source-sans-3/files/source-sans-3-latin-600-normal.woff?url"),
  ]);
  const fonts = await Promise.all([regular, bold].map(async font =>
    (await fetch(font.default, { signal })).arrayBuffer()));
  return { name, bytes: await reportPdf(visit, patient, fonts, import.meta.env) };
}
