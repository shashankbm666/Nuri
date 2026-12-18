export const reportId = id => "VR-" + String(id).padStart(6, "0");

export function reportName(visit, patient) {
  const day = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(new Date(visit.reading_at));
  if (!/^\d{1,16}$/.test(visit.reading_id) || !/^MED-\d{5}$/.test(patient.patientId))
    throw new Error("Invalid report identifiers");
  return `Nuri_${reportId(visit.reading_id)}_${patient.patientId}_${day}.pdf`;
}
