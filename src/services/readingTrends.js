export const measures = [
  ["heart_rate", "Heart rate", "bpm"],
  ["spo2", "SpO₂", "percentage points"],
  ["temperature", "Temperature", "°C"],
];

export function readingValue(raw, key) {
  if (typeof raw !== "number" && (typeof raw !== "string" || !/^\d+(\.\d+)?$/.test(raw.trim()))) return null;
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0 || (key === "spo2" && value > 100)) return null;
  return Number(value.toFixed(2)) || null;
}

export function summarizeHistory(readings) {
  const recent = readings.slice(0, 5);
  const lines = [];
  // Compare only consecutive measurements ending at the latest reading.
  for (const [key, label, unit] of measures) {
    const values = [];
    let previousTime = Infinity;
    for (const row of recent) {
      const time = typeof row?.timestamp === "string" && /^\d{4}-\d{2}-\d{2}/.test(row.timestamp)
        ? Date.parse(row.timestamp) : NaN;
      if (!Number.isFinite(time) || time >= previousTime || time > Date.now()) break;
      if (row.source !== recent[0].source) break;
      const value = readingValue(row[key], key);
      if (value === null) break;
      values.push(value);
      previousTime = time;
    }
    if (values.length < 2) continue;
    const delta = Number((values[0] - values[1]).toFixed(2));
    const amount = Math.abs(delta);
    const suffix = unit === "percentage points" && amount === 1 ? "percentage point" : unit;
    let change = delta === 0 ? "was unchanged" :
      (delta > 0 ? "rose " : "fell ") + amount + " " + suffix;
    if (values.length >= 3) {
      const steps = values.slice(1).map((value, i) => Math.sign(values[i] - value));
      if (steps.every(step => step === 0)) {
        change = "was unchanged across " + values.length + " readings";
      } else if (steps.every(step => step === steps[0])) {
        change += ", continuing a " + values.length + "-reading " + (delta > 0 ? "rise" : "decline");
      } else if (steps[0] * steps[1] < 0) {
        change += delta > 0 ? " after a drop" : " after a rise";
      } else {
        const range = unit === "percentage points" ? "%" : " " + unit;
        change += ". Last " + values.length + " readings ranged from " + Math.min(...values) + " to " + Math.max(...values) + range;
      }
    }
    lines.push({ key, label, change, values, delta });
  }
  return lines;
}

export function interpretHistory(lines) {
  if (!lines.length) return null;
  const pulse = lines.find(line => line.key === "heart_rate");
  const oxygen = lines.find(line => line.key === "spo2");
  const fallingOxygen = oxygen?.delta < 0;
  const paired = pulse?.delta > 0 && fallingOxygen;
  const sustained = lines.filter(({ values: v, delta }) =>
    v.length >= 3 && delta * (v[1] - v[2]) > 0);
  const outside = lines.find(({ values: [now, ...past] }) =>
    past.length >= 3 && (now < Math.min(...past) || now > Math.max(...past)));
  const returned = lines.find(({ values: [now, last, earlier] }) =>
    now === earlier && now !== last);
  let takeaway;
  if (paired && sustained.includes(pulse) && sustained.includes(oxygen)) {
    takeaway = "Across the last three readings, heart rate rose each time while recorded SpO₂ fell each time.";
  } else if (sustained.length) {
    const lead = sustained.includes(oxygen) ? oxygen : sustained[0];
    const other = lead === pulse ? oxygen : pulse;
    takeaway = lead.label + (lead.delta > 0 ? " rose" : " fell") + " twice in a row.";
    if (paired && (lead === oxygen || lead === pulse) && other.values.length >= 3) {
      takeaway += " A rising pulse and falling SpO₂ coincided only in the latest of those two intervals.";
    }
  } else if (returned) {
    takeaway = returned.label + " returned to its value from two readings ago. The previous change did not persist.";
  } else if (lines.every(line => line.delta === 0)) {
    takeaway = "The comparable values repeated exactly. These readings alone cannot establish clinical stability.";
  } else if (lines.every(line => line.values.length === 2)) {
    takeaway = (paired ? "Pulse rose while SpO₂ fell. " : "") +
      "One comparison cannot distinguish a lasting trend from a one-off change.";
  } else {
    takeaway = "The last three records show no consistent direction for measures available in all three.";
  }
  if (outside) {
    takeaway += " " + outside.label + " is " + (outside.delta > 0 ? "above" : "below") +
      " all " + (outside.values.length - 1) + " preceding values in this sample.";
  }
  if (fallingOxygen) return {
    takeaway,
    question: "SpO₂ is an estimate. Check symptoms and whether the reading settled while the patient was still. A lower value alone cannot confirm deterioration.",
    reference: "FDA · Pulse oximetry",
    url: "https://www.fda.gov/consumers/consumer-updates/pulse-oximeter-basics",
  };
  if (pulse?.delta) return {
    takeaway,
    question: "Activity and stress can affect heart rate. Was the patient at rest for both measurements?",
    reference: "American Heart Association · Pulse",
    url: "https://www.heart.org/en/health-topics/high-blood-pressure/the-facts-about-high-blood-pressure/all-about-heart-rate-pulse",
  };
  return { takeaway, question: "Were the measurements taken under similar conditions, and have symptoms changed?" };
}
