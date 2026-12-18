import { PDFDocument, rgb } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import regularUrl from "@fontsource/source-sans-3/files/source-sans-3-latin-400-normal.woff?url";
import semiboldUrl from "@fontsource/source-sans-3/files/source-sans-3-latin-600-normal.woff?url";

const ink = rgb(.16, .16, .16);
const muted = rgb(.34, .34, .34);
const line = rgb(.79, .79, .79);
const blue = rgb(.08, .31, .79);
const clinic = import.meta.env.VITE_CLINIC_NAME?.trim();
const clean = value => String(value ?? "").replace(/\s+/g, " ").trim().replace(/^(—|Not recorded|Details omitted|Prefer not to say)$/i, "");

function date(value) {
  if (!value || isNaN(new Date(value))) return "";
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata", day: "2-digit", month: "short", year: "numeric",
    hour: "numeric", minute: "2-digit", hour12: true,
  }).formatToParts(new Date(value));
  const p = Object.fromEntries(parts.map(({type, value}) => [type, value]));
  return `${p.day} ${p.month} ${p.year}, ${Number(p.hour)}:${p.minute} ${p.dayPeriod.toUpperCase()} IST`;
}

// Only add clinician-approved, applicable limits in the displayed units.
function referenceFor(key, visit) {
  const range = visit.approved_references?.[key];
  if (range?.doctor_confirmed !== true ||
      !Number.isFinite(range.low) || !Number.isFinite(range.high) || range.low >= range.high) return null;
  return range;
}

export async function reportPdf(visit, patient) {
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  const [regular, bold] = await Promise.all([regularUrl, semiboldUrl].map(async url =>
    pdf.embedFont(await (await fetch(url)).arrayBuffer(), { subset: true })));
  const page = pdf.addPage([595.28, 841.89]);
  const id = "VR-" + String(visit.reading_id).padStart(6, "0");
  pdf.setTitle("Vitals report " + id);
  const station = visit.source === "nuri_robot";
  const device = station && clean(visit.station_id || import.meta.env.VITE_NURI_STATION_ID);
  const site = station && clean(visit.temperature_site || import.meta.env.VITE_NURI_TEMPERATURE_SITE);
  const width = (s, font, size) => font.widthOfTextAtSize(s, size);
  const text = (s, x, y, size = 10, font = regular, color = ink, right = false) => {
    if (!s) return;
    page.drawText(s, { x: right ? x - width(s, font, size) : x, y: 842 - y, size, font, color });
  };
  const end = (s, x, y, size, font, color) => text(s, x, y, size, font, color, true);
  const rule = (y, color = line, thickness = .6) =>
    page.drawLine({ start: { x: 54, y: 842-y }, end: { x: 541, y: 842-y }, thickness, color });
  function lines(value, max, font = regular, size = 10) {
    const result = [];
    let current = "";
    for (const char of clean(value)) {
      if (width(current + char, font, size) > max) {
        const split = current.lastIndexOf(" ") + 1 || current.length;
        result.push(current.slice(0, split).trim());
        current = current.slice(split);
      }
      current += char;
    }
    if (current.trim()) result.push(current.trim());
    return result;
  }

  text(clinic || "Nuri", 54, 68, clinic ? 13 : 21, bold, clinic ? ink : blue);
  text("Outpatient Services", 54, 85, 10, regular, muted);
  end("Report ID   " + id, 541, 65, 10, bold);
  end("Confidential", 541, 84, 10, regular, muted);
  rule(98, blue, 1.3);
  text("Vitals report", 54, 134, 21, bold);
  text("Pre-consultation record", 54, 153, 10, regular, muted);

  const sex = clean(patient.sex);
  const gender = clean(patient.gender);
  const demographics = [clean(patient.age) && clean(patient.age) + " years", sex || gender].filter(Boolean);
  const labels = [clean(patient.age) && "Age", sex ? "Sex" : gender && "Gender"].filter(Boolean);
  const columns = [
    [["Patient", patient.name], ["Patient ID", patient.patientId]],
    [[labels.join(" / "), demographics.join(" / ")]],
    [["Measured", date(visit.reading_at)], ["Station ID", device || ""]],
  ];
  rule(172);
  let bottom = 0;
  columns.forEach((items, i) => {
    let y = 190;
    const x = [54, 246, 387][i];
    for (const [label, value] of items) {
      if (!clean(value)) continue;
      text(label, x, y, 10, regular, muted);
      for (const part of lines(value, [182, 130, 154][i], bold)) {
        y += 14;
        text(part, x, y, 10, bold);
      }
      y += 19;
    }
    bottom = Math.max(bottom, y);
  });
  rule(bottom - 4);
  let y = bottom + 24;
  text("Vital signs", 54, y, 13, bold);
  y += 25;
  text("Parameter", 54, y, 10, bold, muted);
  end("Result", 303, y, 10, bold, muted);
  text("Unit", 326, y, 10, bold, muted);
  text("Reference", 402, y, 10, bold, muted);
  end("Flag", 541, y, 10, bold, muted);
  rule(y + 8);
  const pulse = station ? "Finger pulse oximetry" : "";
  const temp = station ? ["Contact thermometer", site].filter(Boolean).join(" / ") : "";
  for (const [key, label, unit, method, digits] of [
    ["heart_rate", "Heart rate", "bpm", pulse, 0],
    ["spo2", "Oxygen saturation (SpO2)", "%", pulse, 0],
    ["temperature", "Temperature", "°C", temp, 1],
  ]) {
    if (!clean(visit[key]) || !Number.isFinite(Number(visit[key]))) continue;
    const value = Number(visit[key]);
    const range = referenceFor(key, visit);
    y += 37;
    text(label, 54, y, 13, bold);
    end(value.toFixed(digits), 303, y + 4, 21, bold);
    text(unit, 326, y, 10);
    if (range) {
      text(range.low + " – " + range.high, 402, y);
      end(value < range.low ? "L" : value > range.high ? "H" : "", 541, y, 13, bold);
    }
    if (method) text(method, 54, y + 15, 10, regular, muted);
    y += method ? 19 : 8;
    rule(y + 8);
  }
  const notes = [station ? "Self-service measurement at a Nuri station." : visit.source === "manual" && "Manual entry.",
    station && visit.status === "complete" && "Measurement completed.",
    station && clean(visit.signal_quality) && "Signal quality: " + clean(visit.signal_quality)];
  text(notes.filter(Boolean).join("   "), 54, y + 28, 10, regular, muted);

  const survey = !visit.legacy_reading && visit.triage_data;
  if (survey) {
    const flags = survey.redFlags || {};
    const warnings = [
      ["Severe difficulty breathing", flags.difficultyBreathing],
      ["Severe pain", flags.severePain],
      ["Sudden onset", flags.suddenOnset],
      ["Fainting or near fainting", flags.faintingOrSyncope],
    ].filter(([,v]) => typeof v === "boolean").map(([label,v]) => label + ": " + (v ? "Yes" : "No"));
    const rows = [
      ["Chief complaint", survey.chiefComplaint],
      ["Severity", survey.severityRating && survey.severityRating + " / 5"],
      ["Additional symptoms", survey.additionalSymptoms?.map(clean).filter(Boolean).join(", ")],
    ].filter(([,v]) => clean(v));
    if (rows.length || warnings.length) {
      y += 60;
      text("Self-reported at check-in", 54, y, 13, bold);
      y += 9;
      for (const [label, value] of rows) {
        y += 17;
        text(label, 54, y, 10, bold);
        const parts = lines(value, 361);
        parts.forEach((part, i) => text(part, 180, y + i * 13));
        y += (parts.length - 1) * 13;
      }
      if (warnings.length) {
        y += 17;
        text("Warning signs", 54, y, 10, bold);
        warnings.forEach((answer, i) => text(answer, 180 + (i % 2) * 184, y + Math.floor(i / 2) * 15));
        y += Math.floor((warnings.length - 1) / 2) * 15;
      }
    }
  }
  if (y > 685) throw new Error("Report exceeds one page");
  rule(691);
  text("End of report", 54, 711, 10, bold);
  end("Electronically generated", 541, 711, 10, regular, muted);
  text("These measurements and self-reported symptoms do not constitute a diagnosis.", 54, 729, 10, regular, muted);
  rule(749);
  text(station ? "Recorded using Nuri vitals station" : "Nuri", 54, 768, 10, bold);
  text("Generated " + date(Date.now()), 54, 787, 10, regular, muted);
  end("Report ID   " + id, 541, 768, 10, bold);
  end("Page 1 of 1", 541, 787, 10, regular, muted);
  return pdf.save();
}
