import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { CHIEF_COMPLAINTS, ADDITIONAL_SYMPTOMS } from "../components/SymptomSurvey";

const ink = rgb(.07, .15, .25);
const blue = rgb(.07, .30, .76);
const muted = rgb(.30, .38, .48);
const pale = rgb(.93, .96, 1);
const missing = "Not recorded";

function date(value) {
  const d = new Date(value);
  if (!value || isNaN(d)) return missing;
  return d.toLocaleString("en-GB", {
    day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit",
    second: "2-digit", timeZoneName: "longOffset",
  }).replace(/[\u00a0\u202f]/g, " ");
}

// Only include structured survey choices. Never copy profile or arbitrary text into a PDF.
export async function reportPdf(visit) {
  const pdf = await PDFDocument.create();
  pdf.setTitle("Nuri | Outpatient vitals report");
  const page = pdf.addPage([595, 842]);
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const text = (value, x, top, size = 11, font = regular, color = ink) =>
    page.drawText(value, { x, y: 842 - top, size, font, color });
  const bar = (top, height = 1, color = pale) =>
    page.drawRectangle({ x: 42, y: 842 - top - height, width: 511, height, color });
  const row = (label, value, top) => {
    text(label, 43, top, 10, regular, muted);
    text(value, 211, top, 11, bold);
  };

  bar(32, 3, blue);
  text("Nuri", 42, 67, 21, bold, blue);
  text("OUTPATIENT SERVICES", 101, 65, 9, bold, muted);
  text("CONFIDENTIAL", 481, 65, 9, bold, muted);
  text("Vitals report", 42, 118, 28, bold);
  text(visit.legacy_reading ? "Standalone measurement" : "Pre-consultation record", 43, 141, 12, regular, muted);
  row("Measured", date(visit.reading_at), 181);
  row("Check-in", visit.legacy_reading ? "No linked visit" : date(visit.occurred_at), 206);
  row("Measurement source", visit.source === "nuri_robot" ? "Nuri station" : visit.source === "manual" ? "Manual entry" : missing, 231);

  text("Recorded vital signs", 42, 280, 16, bold);
  bar(298, 30);
  for (const [label, x] of [["MEASUREMENT", 54], ["RESULT", 318], ["UNIT", 430]])
    text(label, x, 318, 9, bold, blue);
  const metrics = [
    ["Heart rate", visit.heart_rate, "beats/min"],
    ["Oxygen saturation (SpO2)", visit.spo2, "%"],
    ["Temperature", visit.temperature, "°C"],
  ];
  metrics.forEach(([label, value, unit], i) => {
    const y = 356 + 42 * i;
    const present = value != null && /^\d{1,3}(\.\d{1,3})?$/.test(String(value));
    text(label, 54, y, 12);
    text(present ? String(value) : missing, 318, y, present ? 14 : 10, bold);
    text(unit, 430, y, 11, regular, muted);
    bar(y + 14);
  });

  text("Patient-reported information", 42, 501, 16, bold);
  const survey = !visit.legacy_reading && visit.triage_data;
  if (survey) {
    const symptoms = ADDITIONAL_SYMPTOMS.filter(s => Array.isArray(survey.additionalSymptoms) && survey.additionalSymptoms.includes(s));
    const flags = survey.redFlags || {};
    row("Main concern", CHIEF_COMPLAINTS.find(c => c.label === survey.chiefComplaint)?.label || (survey.chiefComplaint ? "Details omitted for privacy" : missing), 535);
    row("Symptom severity", [1,2,3,4,5].includes(survey.severityRating) ? survey.severityRating + " / 5" : missing, 561);
    row("Other symptoms", symptoms.join(", ") || missing, 587);
    const alerts = [
      flags.difficultyBreathing && "Severe difficulty breathing",
      flags.severePain && "Severe pain",
      flags.suddenOnset && "Sudden onset",
      flags.faintingOrSyncope && "Fainting or near fainting",
    ].filter(Boolean);
    row("Reported warning signs", alerts.slice(0, 2).join(", ") || "None recorded", 613);
    if (alerts.length > 2) text(alerts.slice(2).join(", "), 211, 631, 11, bold);
  } else {
    text("No symptom survey is linked to this measurement.", 43, 535, 11, regular, muted);
  }

  bar(690);
  text("For review with your care team", 43, 716, 11, bold);
  text("This record summarizes measurements and survey responses. It does not provide a diagnosis.", 43, 736, 10, regular, muted);
  text("Patient identifiers are omitted. Confirm the measurement time before using this report.", 43, 753, 10, regular, muted);
  bar(778);
  text("Generated " + date(Date.now()), 43, 798, 9, regular, muted);
  text("1 / 1", 532, 798, 9, bold, muted);
  return pdf.save();
}
