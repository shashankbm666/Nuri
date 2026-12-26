import { useEffect, useState } from "react";

export function buildDemoQueue() {
  const now = Date.now();
  return [
    ["Rising pulse", [72, 76, 81, 88, 94], [100, 99, 98, 97, 96], [36.5, 36.6, 36.7, 36.9, 37.1]],
    ["Falling temperature", [80, 82, 79, 80, 78], [98, 98, 98, 98, 98], [38.3, 38.1, 37.8, 37.4, 37]],
    ["Brief change", [72, 74, 73, 89, 73], [98, 99, 98, 97, 98], [36.5, 36.6, 36.5, 36.6, 36.5]],
    ["Repeated values", [72, 72, 72, 72, 72], [98, 98, 98, 98, 98], [36.6, 36.6, 36.6, 36.6, 36.6]],
  ].map(([pattern, pulse, oxygen, temperature], index) => ({
    id: "DEMO-" + (index + 1), name: "Demo · " + pattern, inQueue: true,
    gender: index % 2 ? "Male" : "Female", age: 30 + index * 5,
    weight: [62, 76, 58, 81][index] + " kg", height: [165, 178, 162, 181][index] + " cm",
    registeredAt: new Date(now - [8, 14, 23, 32][index] * 60000).toISOString(),
    triage: {
      chiefComplaint: ["Chest pain", "Fever", "Headache", "Sore throat"][index],
      computedPriority: ["red", "orange", "yellow", "green"][index],
      severityRating: [5, 4, 3, 2][index],
      additionalSymptoms: [["Fatigue"], ["Chills"], ["Nausea"], ["Cough"]][index],
      redFlags: { difficultyBreathing: index === 0, severePain: false, suddenOnset: false, faintingOrSyncope: false },
    },
    demoReadings: pulse.map((heart_rate, i) => ({
      heart_rate, spo2: oxygen[i], temperature: temperature[i], source: "demo",
      timestamp: new Date(now - (pulse.length - 1 - i) * 86400000).toISOString(),
    })).reverse(),
  }));
}

const randomInt = (min, max) => min + Math.floor(Math.random() * (max - min + 1));

export function randomDemoQueue(previous) {
  const names = {
    Female: ["Asha Rao", "Meera Sen", "Isha Nair", "Tara Joshi", "Nila Shah", "Riya Das", "Kavya Jain", "Anika Roy"],
    Male: ["Arjun Rao", "Rohan Sen", "Neil Nair", "Kabir Joshi", "Dev Shah", "Vikram Das", "Aditya Jain", "Kiran Roy"],
  };
  const priorNames = new Set(previous?.map(patient => patient.name));
  for (const gender of Object.keys(names)) {
    names[gender] = names[gender].filter(name => !priorNames.has(name));
  }
  return buildDemoQueue().map(sample => {
    const prior = previous?.find(patient => patient.id === sample.id) ?? sample;
    const available = names[sample.gender];
    const [name] = available.splice(randomInt(0, available.length - 1), 1);
    // Shift each series from its baseline, preserving the case's trend without drift.
    function shift(key, min, max, scale = 1) {
      const last = prior.demoReadings[0][key];
      const offsets = Array.from({ length: max - min + 1 }, (_, i) => min + i)
        .filter(n => Math.round(sample.demoReadings[0][key] * scale) + n !== Math.round(last * scale));
      return offsets[randomInt(0, offsets.length - 1)] / scale;
    }
    const pulseShift = shift("heart_rate", -10, 12);
    const oxygenShift = shift("spo2", -2, 100 - Math.max(...sample.demoReadings.map(row => row.spo2)));
    const tempShift = shift("temperature", -4, 5, 10);
    const reportBase = randomInt(10000, 179999) * 5;
    const complaints = ["Headache", "Fatigue", "Cough", "Sore throat", "Fever"];
    return {
      ...prior,
      name,
      demoReadings: sample.demoReadings.map((row, i) => ({
        reading_id: reportBase - i,
        ...row,
        heart_rate: row.heart_rate + pulseShift,
        spo2: row.spo2 + oxygenShift,
        temperature: Number((row.temperature + tempShift).toFixed(1)),
        triage_data: {
          chiefComplaint: complaints.splice(randomInt(0, complaints.length - 1), 1)[0],
          severityRating: randomInt(1, 4), additionalSymptoms: [],
          redFlags: { difficultyBreathing: false, severePain: false, suddenOnset: false, faintingOrSyncope: false },
        },
      })),
    };
  });
}

// Keep the doctor's repeated-value test case out of patient reports.
export function randomPatientHistory(previous) {
  const [patient] = randomDemoQueue(previous);
  patient.age = randomInt(20, 65);
  const used = new Set();
  function draw(key, min, max, prior, scale = 1) {
    const options = Array.from({ length: max - min + 1 }, (_, i) => (min + i) / scale)
      .filter(value => value !== prior && !used.has(key + value));
    const value = options[randomInt(0, options.length - 1)];
    used.add(key + value);
    return value;
  }
  patient.demoReadings.forEach((row, index) => {
    const prior = previous?.[0].demoReadings[index];
    row.heart_rate = draw("pulse", 66, 98, prior?.heart_rate);
    row.spo2 = draw("oxygen", 95, 100, prior?.spo2);
    row.temperature = draw("temp", 361, 378, prior?.temperature, 10);
  });
  return [patient];
}

export function useDemoQueue(patientMode = false) {
  const [cases, setCases] = useState(null);
  useEffect(() => {
    function toggle(event) {
      const key = event.code === "KeyR" ? "r" : event.key?.toLowerCase();
      const doctorRefresh = !patientMode && cases && key === "r";
      const demoSearch = doctorRefresh && event.shiftKey && event.target?.matches?.("[data-queue-search]");
      if ((!event.shiftKey && !doctorRefresh) || !["a", "r"].includes(key) || event.repeat ||
          event.ctrlKey || event.metaKey || event.altKey || event.isComposing ||
          (!demoSearch && event.target?.closest?.("input, textarea, select, [contenteditable]"))) return;
      event.preventDefault();
      if (key === "r") setCases(patientMode ? randomPatientHistory(cases) : randomDemoQueue(cases));
      else setCases(cases ? null : patientMode ? buildDemoQueue() : randomDemoQueue());
    }
    window.addEventListener("keydown", toggle, true);
    return () => window.removeEventListener("keydown", toggle, true);
  }, [cases, patientMode]);
  return cases;
}

export function patientDemo(cases) {
  const visits = cases[0].demoReadings.map((row, index) => ({
    ...row, id: "demo-" + index, reading_id: row.reading_id ?? 900005 - index,
    occurred_at: row.timestamp, reading_at: row.timestamp, status: "complete",
    triage_data: row.triage_data ?? {
      chiefComplaint: ["Headache", "Fatigue", "Cough", "Sore throat", "Fever"][index],
      severityRating: [2, 2, 3, 3, 4][index],
      additionalSymptoms: index === 0 ? ["Fatigue"] : [],
      redFlags: { difficultyBreathing: false, severePain: false, suddenOnset: false, faintingOrSyncope: false },
    },
  }));
  return {
    profile: { patientId: "MED-00001", name: "Demo Patient", gender: "Female", age: cases[0].age,
      height: "165 cm", weight: "62 kg", status: "Demo" },
    visits,
  };
}
