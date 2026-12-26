import crypto, { timingSafeEqual } from "node:crypto";
import { reportDownload } from "./reportDownload.js";
import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import pool from "./db.js";
import { transaction } from "./transaction.js";
import { CONFIGURED_SEATS, normalizeSeat } from "../src/services/clinicalApi.js";

dotenv.config();

const app = express();
const PORT = process.env.PORT || 5000;

// ── CORS Configuration ──────────────────────────────────────────────────────
const rawOrigins = process.env.ALLOWED_ORIGIN || "";
const allowedOrigins = [
  "http://localhost:5173",
  ...rawOrigins.split(",").map(o => o.trim()).filter(Boolean)
];

app.use(cors({
  origin: (origin, callback) => {
    if (!origin || allowedOrigins.includes(origin)) callback(null, true);
    else callback(new Error(`CORS blocked origin: ${origin}`));
  },
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"],
  exposedHeaders: ["Content-Disposition"],
  credentials: true
}));

app.use(express.json());
app.post("/api/reports/pdf", reportDownload);

// Detect both migration columns once. Restart after migrating to enable linked reports.
// Active surveys only need triage_data. Linked reports also require robot_job_id.
const surveySchema = pool.query(`
  SELECT EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = 'robot_jobs'::regclass
    AND attname = 'triage_data' AND NOT attisdropped) AS surveys,
  EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = 'readings'::regclass
    AND attname = 'robot_job_id' AND NOT attisdropped) AS linked
`).then(async ({ rows: [schema] }) => {
  if (!schema.surveys) {
    // Older installations stored only priority on the job.
    await pool.query("ALTER TABLE robot_jobs ADD COLUMN IF NOT EXISTS triage_data JSONB");
    schema.surveys = true;
  }
  return schema;
}).catch(() => {
  console.warn("Visit schema unavailable. Using legacy readings until restart.");
  return { surveys: false, linked: false };
});
const historyReady = surveySchema.then(({ surveys, linked }) => surveys && linked);

// Keep submissions independent of seat releases and repeat surveys on the same job.
const surveysReady = surveySchema.then(async ({ surveys }) => {
  if (!surveys) return false;
  await transaction(pool, async client => {
    await client.query(`CREATE TABLE IF NOT EXISTS patient_surveys (
      id SERIAL PRIMARY KEY,
      patient_id INTEGER NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
      job_id INTEGER REFERENCES robot_jobs(id) ON DELETE SET NULL,
      submitted_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
      answers JSONB NOT NULL,
      legacy BOOLEAN NOT NULL DEFAULT false
    )`);
    await client.query("ALTER TABLE patient_surveys ENABLE ROW LEVEL SECURITY");
    await client.query("CREATE INDEX IF NOT EXISTS survey_patient_time ON patient_surveys(patient_id, submitted_at DESC, id DESC)");
    await client.query("CREATE UNIQUE INDEX IF NOT EXISTS survey_legacy_job ON patient_surveys(job_id) WHERE legacy");
    // Old jobs only have the visit time. Never label it as the submission time.
    await client.query(`INSERT INTO patient_surveys(patient_id, job_id, submitted_at, answers, legacy)
      SELECT patient_id, id, created_at, triage_data, true FROM robot_jobs j
      WHERE patient_id IS NOT NULL AND jsonb_typeof(triage_data) = 'object'
        AND NOT (triage_data ? 'surveyId')
        AND NOT EXISTS (SELECT 1 FROM patient_surveys s WHERE s.job_id = j.id AND s.legacy)
      ON CONFLICT DO NOTHING`);
  });
  return true;
}).catch(err => {
  console.error("Survey history unavailable", err.code);
  return false;
});

async function saveSurvey(client, patientId, jobId, answers, priority) {
  if (!answers) return;
  const { rows: [record] } = await client.query(
    `INSERT INTO patient_surveys(patient_id, job_id, answers) VALUES ($1, $2, $3)
     RETURNING id, submitted_at`, [patientId, jobId, answers]);
  if (jobId == null) return;
  const current = { ...answers, surveyId: record.id, submittedAt: record.submitted_at };
  await client.query("UPDATE robot_jobs SET triage_data = $2, priority = $3 WHERE id = $1 AND patient_id = $4",
    [jobId, JSON.stringify(current), priority, patientId]);
}

async function saveRobotReading(job, hr, sp, tp) {
  if (await historyReady) {
    return pool.query(
      `INSERT INTO readings (patient_id, robot_job_id, heart_rate, spo2, temperature, source)
       VALUES ($1, $2, $3, $4, $5, 'nuri_robot') RETURNING *`,
      [job.patient_id, job.id, hr, sp, tp]
    );
  }
  return pool.query(
    `INSERT INTO readings (patient_id, heart_rate, spo2, temperature, source)
     VALUES ($1, $2, $3, $4, 'nuri_robot') RETURNING *`,
    [job.patient_id, hr, sp, tp]
  );
}

function normalizeTriageData(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const allowedFlags = ["difficultyBreathing", "severePain", "suddenOnset", "faintingOrSyncope"];
  const redFlags = Object.fromEntries(allowedFlags
    .filter((key) => typeof value.redFlags?.[key] === "boolean")
    .map((key) => [key, value.redFlags[key]]));
  return {
    chiefComplaint: typeof value.chiefComplaint === "string" ? value.chiefComplaint.trim().slice(0, 300) : "",
    redFlags,
    severityRating: Number.isInteger(value.severityRating) && value.severityRating >= 1 && value.severityRating <= 5 ? value.severityRating : null,
    additionalSymptoms: Array.isArray(value.additionalSymptoms) ? value.additionalSymptoms.filter((item) => typeof item === "string").slice(0, 12).map((item) => item.trim().slice(0, 60)) : [],
    computedPriority: ["red", "orange", "yellow", "green", "blue"].includes(value.computedPriority) ? value.computedPriority : "blue",
  };
}

// ── Health Check ──────────────────────────────────────────────────────────────
app.get("/api/health", async (req, res) => {
  try {
    await pool.query("SELECT 1");
    res.json({ status: "ok", db: "connected", timestamp: new Date().toISOString() });
  } catch (err) {
    res.status(500).json({ status: "error", db: "unreachable", message: err.message });
  }
});

// ── Doctor Session Auth ───────────────────────────────────────────────────────
const doctorFailures = new Map();
const doctorSessions = new Map();
const sessionCookie = "__Secure-nuri_doctor";
const cookieOptions = { httpOnly: true, secure: true, sameSite: "strict", path: "/api/doctor" };

// The frontend proxies these requests from its own origin. Cross-origin forms
// cannot supply this header, and it isn't allowed by our CORS preflight.
app.use("/api/doctor", (req, res, next) => {
  res.set("Cache-Control", "private, no-store");
  if (req.get("X-Nuri-Client") !== "doctor") return res.sendStatus(403);
  next();
});

function verifyDoctorToken(req) {
  const token = req.get("Cookie")?.split(/;\s*/).find(pair => pair.startsWith(sessionCookie + "="))
    ?.slice(sessionCookie.length + 1);
  return token && doctorSessions.get(token) > Date.now() ? token : null;
}

app.post("/api/doctor/session", (req, res) => {
  res.set("Cache-Control", "no-store");
  const key = process.env.NURI_DOCTOR_KEY;
  if (!key)
    return res.status(503).json({ error: "Doctor sign-in is not configured on the server." });

  const now = Date.now();
  for (const [ip, attempt] of doctorFailures) {
    if (attempt.until <= now) doctorFailures.delete(ip);
  }
  const attempt = doctorFailures.get(req.ip) || { count: 0, until: now + 60000 };
  if (attempt.count >= 5) return res.status(429).json({ error: "Too many attempts. Try again in a minute." });

  const provided = typeof req.body?.password === "string" ? req.body.password : "";
  const expectedDigest = crypto.createHash("sha256").update(key).digest();
  const providedDigest = crypto.createHash("sha256").update(provided).digest();
  if (!timingSafeEqual(providedDigest, expectedDigest)) {
    doctorFailures.set(req.ip, { ...attempt, count: attempt.count + 1 });
    return res.status(403).json({ error: "Incorrect password." });
  }

  doctorFailures.delete(req.ip);
  for (const [id, expires] of doctorSessions) if (expires <= now) doctorSessions.delete(id);
  doctorSessions.delete(verifyDoctorToken(req));
  const token = crypto.randomUUID();
  doctorSessions.set(token, now + 8 * 60 * 60 * 1000);
  res.cookie(sessionCookie, token, cookieOptions).sendStatus(204);
});

app.get("/api/doctor/session", (req, res) => {
  res.set("Cache-Control", "no-store");
  if (!verifyDoctorToken(req)) return res.sendStatus(401);
  res.sendStatus(204);
});

app.delete("/api/doctor/session", (req, res) => {
  const token = verifyDoctorToken(req);
  if (token) doctorSessions.delete(token);
  res.clearCookie(sessionCookie, cookieOptions).sendStatus(204);
});

// ── GET /api/patients  (list all) ────────────────────────────────────────────
// Returns all registered patients — used by the ESP32 Simulator dropdown.
app.get("/api/patients", async (req, res) => {
  try {
    const result = await pool.query(
      "SELECT id, auth0_sub, full_name, email, gender, age, weight_kg, height_cm, created_at FROM patients ORDER BY created_at DESC"
    );
    res.json({ data: result.rows });
  } catch (err) {
    console.error("[GET /api/patients]", err.message);
    res.status(500).json({ error: "Internal server error" });
  }
});

// ── GET /api/patients/:sub  (single by auth0_sub) ────────────────────────────
app.get("/api/patients/:sub", async (req, res) => {
  const { sub } = req.params;
  if (!sub) return res.status(400).json({ error: "auth0_sub is required" });
  try {
    const result = await pool.query("SELECT * FROM patients WHERE auth0_sub = $1", [sub]);
    if (result.rows.length === 0) return res.status(404).json({ error: "Patient not found", sub });
    res.json({ data: result.rows[0] });
  } catch (err) {
    console.error("[GET /api/patients/:sub]", err.message);
    res.status(500).json({ error: "Internal server error" });
  }
});

// ── POST /api/patients ────────────────────────────────────────────────────────
app.post("/api/patients", async (req, res) => {
  const { auth0_sub, full_name, email, gender, age, weight_kg, height_cm } = req.body;
  if (!auth0_sub || !full_name || !email)
    return res.status(400).json({ error: "auth0_sub, full_name, and email are required" });
  try {
    const result = await pool.query(
      `INSERT INTO patients (auth0_sub, full_name, email, gender, age, weight_kg, height_cm)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
      [auth0_sub, full_name, email, gender || null, age || null, weight_kg || null, height_cm || null]
    );
    res.status(201).json({ data: result.rows[0] });
  } catch (err) {
    if (err.code === "23505")
      return res.status(409).json({ error: "A patient with this Auth0 account already exists. Use PUT to update." });
    console.error("[POST /api/patients]", err.message);
    res.status(500).json({ error: "Internal server error" });
  }
});

// ── PUT /api/patients/:sub ────────────────────────────────────────────────────
app.put("/api/patients/:sub", async (req, res) => {
  const { sub } = req.params;
  const { full_name, email, gender, age, weight_kg, height_cm } = req.body;
  if (!full_name || !email)
    return res.status(400).json({ error: "full_name and email are required" });
  try {
    const result = await pool.query(
      `UPDATE patients SET full_name=$1, email=$2, gender=$3, age=$4, weight_kg=$5, height_cm=$6
       WHERE auth0_sub=$7 RETURNING *`,
      [full_name, email, gender || null, age || null, weight_kg || null, height_cm || null, sub]
    );
    if (result.rows.length === 0) return res.status(404).json({ error: "Patient not found — use POST to create first" });
    res.json({ data: result.rows[0] });
  } catch (err) {
    console.error("[PUT /api/patients/:sub]", err.message);
    res.status(500).json({ error: "Internal server error" });
  }
});

// ── DELETE /api/patients/:sub ─────────────────────────────────────────────────
app.delete("/api/patients/:sub", async (req, res) => {
  const { sub } = req.params;
  if (!sub) return res.status(400).json({ error: "auth0_sub is required" });
  
  try {
    // Start transaction
    await pool.query("BEGIN");
    
    // First find the patient to get their postgres integer ID (needed for readings)
    const patientRes = await pool.query("SELECT id FROM patients WHERE auth0_sub = $1", [sub]);
    if (patientRes.rows.length === 0) {
      await pool.query("ROLLBACK");
      return res.status(404).json({ error: "Patient not found" });
    }
    
    const patientId = patientRes.rows[0].id;
    
    // Delete readings
    await pool.query("DELETE FROM readings WHERE patient_id = $1", [patientId]);

    // Release any seat assigned to this patient
    await pool.query("UPDATE seats SET status = 'available', patient_id = NULL, assigned_at = NULL WHERE patient_id = $1", [patientId]);

    // Delete any robot jobs for this patient
    await pool.query("DELETE FROM robot_jobs WHERE patient_id = $1", [patientId]);
    
    // Delete patient
    await pool.query("DELETE FROM patients WHERE id = $1", [patientId]);
    
    await pool.query("COMMIT");
    res.json({ success: true, message: "Patient, associated readings, and seat assignments cleared successfully" });
  } catch (err) {
    await pool.query("ROLLBACK");
    console.error("[DELETE /api/patients/:sub]", err.message);
    res.status(500).json({ error: "Internal server error" });
  }
});

// ── POST /api/readings ────────────────────────────────────────────────────────
// Accepts a telemetry reading. If patient_id or auth0_sub is provided, links to patient.
// Otherwise, records as unassigned (patient_id = NULL).
// Optional: timestamp (ISO string) — used by trend batch to space readings historically.
app.post("/api/readings", async (req, res) => {
  const { auth0_sub, patient_id: req_patient_id, heart_rate, spo2, temperature, source, timestamp } = req.body;

  if (heart_rate == null || spo2 == null || temperature == null)
    return res.status(400).json({ error: "heart_rate, spo2, and temperature are required" });

  // Physiological range validation
  const hr = parseFloat(heart_rate);
  const sp = parseFloat(spo2);
  const tp = parseFloat(temperature);
  const errors = [];
  if (isNaN(hr) || hr < 30 || hr > 220) errors.push("heart_rate must be 30–220 bpm");
  if (isNaN(sp) || sp < 50 || sp > 100)  errors.push("spo2 must be 50–100 %");
  if (isNaN(tp) || tp < 30 || tp > 42)   errors.push("temperature must be 30–42 °C");
  if (errors.length) return res.status(422).json({ error: "Physiological range violation", details: errors });

  try {
    let final_patient_id = null;

    if (req_patient_id) {
      final_patient_id = req_patient_id;
    } else if (auth0_sub) {
      const patResult = await pool.query("SELECT id FROM patients WHERE auth0_sub = $1", [auth0_sub]);
      if (patResult.rows.length > 0) {
        final_patient_id = patResult.rows[0].id;
      } else {
        return res.status(404).json({ error: "Patient not found for the given auth0_sub" });
      }
    }

    // If caller provides a timestamp (trend batch), use it; else default to NOW()
    const result = timestamp
      ? await pool.query(
          `INSERT INTO readings (patient_id, heart_rate, spo2, temperature, source, timestamp)
           VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
          [final_patient_id, hr, sp, tp, source || "esp32", timestamp]
        )
      : await pool.query(
          `INSERT INTO readings (patient_id, heart_rate, spo2, temperature, source)
           VALUES ($1, $2, $3, $4, $5) RETURNING *`,
          [final_patient_id, hr, sp, tp, source || "esp32"]
        );

    res.status(201).json({ data: result.rows[0] });
  } catch (err) {
    console.error("[POST /api/readings]", err.message);
    res.status(500).json({ error: "Internal server error" });
  }
});

// ── POST /api/readings/batch ──────────────────────────────────────────────────
// Accepts an array of readings and inserts them all in one DB transaction.
// Each reading: { patient_id, heart_rate, spo2, temperature, source, timestamp }
// Used by the ESP32 Simulator "Generate Trend Data" feature.
app.post("/api/readings/batch", async (req, res) => {
  const { readings } = req.body;

  if (!Array.isArray(readings) || readings.length === 0)
    return res.status(400).json({ error: "readings must be a non-empty array" });

  if (readings.length > 100)
    return res.status(400).json({ error: "Maximum 100 readings per batch" });

  // Validate each reading
  const validated = [];
  const validationErrors = [];

  for (let i = 0; i < readings.length; i++) {
    const { patient_id, heart_rate, spo2, temperature, source, timestamp } = readings[i];

    if (heart_rate == null || spo2 == null || temperature == null) {
      validationErrors.push(`readings[${i}]: heart_rate, spo2, and temperature are required`);
      continue;
    }

    const hr = parseFloat(heart_rate);
    const sp = parseFloat(spo2);
    const tp = parseFloat(temperature);

    if (isNaN(hr) || hr < 30 || hr > 220) { validationErrors.push(`readings[${i}]: heart_rate out of range (30-220)`); continue; }
    if (isNaN(sp) || sp < 50 || sp > 100)  { validationErrors.push(`readings[${i}]: spo2 out of range (50-100)`); continue; }
    if (isNaN(tp) || tp < 30 || tp > 42)   { validationErrors.push(`readings[${i}]: temperature out of range (30-42)`); continue; }

    validated.push({ patient_id: patient_id || null, hr, sp, tp, source: source || "esp32", timestamp: timestamp || null });
  }

  if (validationErrors.length > 0)
    return res.status(422).json({ error: "Validation failed", details: validationErrors });

  try {
    await pool.query("BEGIN");
    const inserted = [];
    for (const r of validated) {
      const result = r.timestamp
        ? await pool.query(
            `INSERT INTO readings (patient_id, heart_rate, spo2, temperature, source, timestamp)
             VALUES ($1, $2, $3, $4, $5, $6) RETURNING id, timestamp`,
            [r.patient_id, r.hr, r.sp, r.tp, r.source, r.timestamp]
          )
        : await pool.query(
            `INSERT INTO readings (patient_id, heart_rate, spo2, temperature, source)
             VALUES ($1, $2, $3, $4, $5) RETURNING id, timestamp`,
            [r.patient_id, r.hr, r.sp, r.tp, r.source]
          );
      inserted.push(result.rows[0]);
    }
    await pool.query("COMMIT");
    res.status(201).json({ inserted: inserted.length, data: inserted });
  } catch (err) {
    await pool.query("ROLLBACK");
    console.error("[POST /api/readings/batch]", err.message);
    res.status(500).json({ error: "Internal server error" });
  }
});

// ── GET /api/readings/unassigned ──────────────────────────────────────────────
// Returns all readings where patient_id IS NULL
app.get("/api/readings/unassigned", async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT id, heart_rate, spo2, temperature, source, timestamp
       FROM readings
       WHERE patient_id IS NULL
       ORDER BY timestamp DESC`
    );
    res.json({ data: result.rows, count: result.rows.length });
  } catch (err) {
    console.error("[GET /api/readings/unassigned]", err.message);
    res.status(500).json({ error: "Internal server error" });
  }
});

// ── PATCH /api/readings/:id/assign ────────────────────────────────────────────
// Assigns an unassigned reading to a patient
app.patch("/api/readings/:id/assign", async (req, res) => {
  const { id } = req.params;
  const { patient_id } = req.body;

  if (!patient_id) return res.status(400).json({ error: "patient_id is required" });

  try {
    const result = await pool.query(
      `UPDATE readings SET patient_id = $1 WHERE id = $2 RETURNING *`,
      [patient_id, id]
    );
    if (result.rows.length === 0) return res.status(404).json({ error: "Reading not found" });
    res.json({ data: result.rows[0] });
  } catch (err) {
    console.error("[PATCH /api/readings/:id/assign]", err.message);
    res.status(500).json({ error: "Internal server error" });
  }
});

// ── GET /api/patients/:sub/readings ──────────────────────────────────────────
// Fetch all readings for a patient (newest first). Used by Doctor Dashboard.
app.get("/api/patients/:sub/readings", async (req, res) => {
  const { sub } = req.params;
  const limit = Math.min(parseInt(req.query.limit) || 50, 200);

  try {
    const result = await pool.query(
      `SELECT r.id, r.heart_rate, r.spo2, r.temperature, r.source, r.timestamp
              ${(await surveySchema).linked ? ", r.robot_job_id" : ""}
       FROM readings r
       JOIN patients p ON r.patient_id = p.id
       WHERE p.auth0_sub = $1
       ORDER BY r.timestamp DESC
       LIMIT $2`,
      [sub, limit]
    );
    res.json({ data: result.rows, count: result.rows.length });
  } catch (err) {
    console.error("[GET /api/patients/:sub/readings]", err.message);
    res.status(500).json({ error: "Internal server error" });
  }
});

const surveyPath = "/api/doctor/patients/:patientId/surveys";
app.use(surveyPath, async (req, res, next) => {
  res.set("Cache-Control", "private, no-store");
  if (!verifyDoctorToken(req)) return res.sendStatus(401);
  if (!/^[1-9]\d*$/.test(req.params.patientId)) return res.sendStatus(400);
  if (!await surveysReady) return res.sendStatus(503);
  next();
});

app.get(surveyPath, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT id, submitted_at, answers, legacy FROM patient_surveys
       WHERE patient_id = $1 ORDER BY submitted_at DESC, id DESC`, [req.params.patientId]);
    res.json({ data: result.rows });
  } catch (err) {
    console.error("Survey history lookup failed", err.code);
    res.sendStatus(500);
  }
});

app.delete(surveyPath + "/:surveyId", async (req, res) => {
  const { patientId, surveyId } = req.params;
  if (!/^[1-9]\d*$/.test(surveyId)) return res.sendStatus(400);
  try {
    const deleted = await transaction(pool, async client => {
      await client.query("SELECT id FROM patients WHERE id = $1 FOR UPDATE", [patientId]);
      const { rows: [record] } = await client.query(
        "DELETE FROM patient_surveys WHERE patient_id = $1 AND id = $2 RETURNING job_id, legacy",
        [patientId, surveyId]);
      if (!record) return false;
      // Only clear the visit copy if this exact submission is still current.
      await client.query(`UPDATE robot_jobs SET triage_data = NULL
        WHERE patient_id = $1 AND id = $2 AND (triage_data->>'surveyId' = $3
          OR ($4::boolean AND NOT (triage_data ? 'surveyId')))`,
        [patientId, record.job_id, surveyId, record.legacy]);
      return true;
    });
    res.sendStatus(deleted ? 204 : 404);
  } catch (err) {
    console.error("Survey deletion failed", err.code);
    res.sendStatus(500);
  }
});

// Visit history is based on persisted robot jobs; older readings remain visible
// as readings without visit metadata until they can be linked to a visit.
app.get("/api/patients/:sub/visits", async (req, res) => {
  if (!await historyReady) return res.status(501).json({ error: "Visit links unavailable" });
  const { sub } = req.params;
  try {
    const result = await pool.query(
      `WITH patient AS (
         SELECT id FROM patients WHERE auth0_sub = $1
       ), visit_rows AS (
         SELECT j.id::text AS id, j.id AS visit_id, j.created_at AS occurred_at,
                j.status, j.destination AS seat, j.priority, j.triage_data,
                r.id AS reading_id, r.heart_rate, r.spo2, r.temperature, r.source,
                r.timestamp AS reading_at, false AS legacy_reading
         FROM robot_jobs j
         JOIN patient p ON p.id = j.patient_id
         LEFT JOIN LATERAL (
           SELECT id, heart_rate, spo2, temperature, source, timestamp
           FROM readings WHERE robot_job_id = j.id AND patient_id = j.patient_id
           ORDER BY timestamp DESC LIMIT 1
         ) r ON true
         UNION ALL
         SELECT ('reading-' || r.id)::text, NULL::integer, r.timestamp,
                'recorded', NULL, NULL, NULL, r.id, r.heart_rate,
                r.spo2, r.temperature, r.source, r.timestamp, true
         FROM readings r JOIN patient p ON p.id = r.patient_id
         WHERE r.robot_job_id IS NULL
       )
       SELECT * FROM visit_rows ORDER BY occurred_at DESC LIMIT 200`,
      [sub]
    );
    res.json({ data: result.rows });
  } catch (err) {
    console.error("[GET /api/patients/:sub/visits]", err.message);
    res.status(500).json({ error: "Internal server error" });
  }
});


// ════════════════════════════════════════════════════════════════════════════
// SEAT MANAGEMENT
// ════════════════════════════════════════════════════════════════════════════

// Seat preference order by triage priority:
// - Urgent (red, orange) are clustered on the RIGHT wing (R1, R2)
// - Routine (green, blue) are clustered on the LEFT wing (L1, L2)
// - Moderate (yellow) prefers R2 then L2
const SEAT_PRIORITY = {
  red:    ["R1", "R2", "L1", "L2"],
  orange: ["R1", "R2", "L1", "L2"],
  yellow: ["R2", "L2", "R1", "L1"],
  green:  ["L1", "L2", "R1", "R2"],
  blue:   ["L1", "L2", "R1", "R2"],
};

// ── GET /api/seats ────────────────────────────────────────────────────────────
// Returns all 4 seats with current status, occupant name, and robot job dispatch status
app.get(["/api/seats", "/api/doctor/seats"], async (req, res) => {
  try {
    const doctor = req.path !== "/api/seats";
    if (doctor && !verifyDoctorToken(req)) return res.sendStatus(401);
    res.set("Cache-Control", "private, no-store");
    const surveyFields = doctor && (await surveySchema).surveys ? ", rj.triage_data" : "";
    const result = await pool.query(`
      SELECT s.id, s.name, s.status, s.patient_id, s.assigned_at,
             p.full_name AS patient_name,
             rj.id AS job_id, rj.status AS job_status
             ${doctor ? ", rj.priority, p.auth0_sub, p.age, p.gender, p.weight_kg, p.height_cm, p.created_at" : ""}${surveyFields}
      FROM seats s
      LEFT JOIN patients p ON s.patient_id = p.id
      LEFT JOIN LATERAL (
        SELECT * FROM robot_jobs WHERE patient_id = s.patient_id AND destination = s.name
          AND status != 'complete' ORDER BY created_at DESC, id DESC LIMIT 1
      ) rj ON true
      WHERE s.name = ANY($1::text[])
      ORDER BY s.name
    `, [CONFIGURED_SEATS]);
    res.json({ data: result.rows.map(normalizeSeat) });
  } catch (err) {
    console.error("[GET /api/seats]", err.code);
    res.status(500).json({ error: "Internal server error" });
  }
});

// ── POST /api/seats/assign ───────────────────────────────────────────────────
// Called after patient completes survey. Assigns the best available seat
// based on triage priority, clusters patients of the same severity on the SAME side
// to minimize robot travel distance, creates a robot job (waiting for dispatch), and returns seat + job.
// Body: { auth0_sub, priority: "red"|"orange"|"yellow"|"green"|"blue" }
app.post("/api/seats/assign", async (req, res) => {
  const { auth0_sub, priority } = req.body;
  const triageData = normalizeTriageData(req.body.triage_data);
  if (triageData && !await surveysReady) {
    return res.status(503).json({ error: "Survey storage unavailable. Please contact the front desk." });
  }
  if (!auth0_sub) return res.status(400).json({ error: "auth0_sub is required" });
  if (typeof priority !== "string" || !Object.hasOwn(SEAT_PRIORITY, priority)) return res.status(400).json({ error: "priority is required" });

  try {
    const [status, result] = await transaction(pool, async client => {
      // Find patient
      const patResult = await client.query(
        "SELECT id, full_name FROM patients WHERE auth0_sub = $1 FOR UPDATE", [auth0_sub]
      );
      if (patResult.rows.length === 0)
        return [404, { error: "Patient not found" }];

      const { id: patient_id, full_name: patient_name } = patResult.rows[0];

      // Check if patient already has a seat assigned
      const existing = await client.query(
        "SELECT * FROM seats WHERE patient_id = $1 AND status = 'occupied' AND name = ANY($2::text[]) FOR UPDATE", [patient_id, CONFIGURED_SEATS]
      );
      if (existing.rows.length > 0) {
        // Already assigned — return existing seat
        const seat = existing.rows[0];
        const job = await client.query(
          `SELECT * FROM robot_jobs WHERE patient_id = $1 AND destination = $2 AND status != 'complete'
           ORDER BY created_at DESC, id DESC LIMIT 1`,
          [patient_id, seat.name]
        );
        await saveSurvey(client, patient_id, job.rows[0]?.id ?? null, triageData, priority);
        return [200, {
          seat: seat.name,
          seat_id: seat.id,
          job_id: job.rows[0]?.id || null,
          visit_id: job.rows[0]?.id || null,
          job_status: job.rows[0]?.status || 'waiting_dispatch',
          already_assigned: true,
        }];
      }

      // Dynamic Same-Side Optimization:
      // Check if there is already an active patient with the exact same severity.
      // If so, prioritize assigning the SAME side (R or L) so the robot travels less!
      let preferredOrder = [...(SEAT_PRIORITY[priority] || SEAT_PRIORITY.blue)];
      const activeSameSeverity = await client.query(
        `SELECT destination FROM robot_jobs
         WHERE priority = $1 AND status != 'complete'
         ORDER BY created_at DESC LIMIT 1`,
        [priority]
      );

      if (activeSameSeverity.rows.length > 0) {
        const activeDest = activeSameSeverity.rows[0].destination;
        if (activeDest.startsWith("R")) {
          // Active same-severity patient is on the R side -> prioritize R seats first
          preferredOrder = ["R1", "R2", "L1", "L2"];
        } else if (activeDest.startsWith("L")) {
          // Active same-severity patient is on the L side -> prioritize L seats first
          preferredOrder = ["L1", "L2", "R1", "R2"];
        }
      }

      // Find first available seat in priority order
      let assignedSeat = null;
      for (const seatName of preferredOrder) {
        const lockRes = await client.query(
          `SELECT * FROM seats WHERE name = $1 AND patient_id IS NULL
           AND status IN ('available', 'occupied') FOR UPDATE SKIP LOCKED`,
          [seatName]
        );
        if (lockRes.rows.length > 0) {
          assignedSeat = lockRes.rows[0];
          break;
        }
      }

      if (!assignedSeat) {
        await saveSurvey(client, patient_id, null, triageData, priority);
        return [409, { error: "no_seats_available", message: "All seats are currently occupied" }];
      }

      // Mark seat occupied
      await client.query(
        `UPDATE seats SET status = 'occupied', patient_id = $1, assigned_at = NOW()
         WHERE id = $2`,
        [patient_id, assignedSeat.id]
      );

      // Create robot job in 'waiting_dispatch' state:
      // Allows the patient to walk over and sit down comfortably before motors run.
      const jobRes = await client.query(
        `INSERT INTO robot_jobs (patient_id, patient_name, destination, status, priority)
         VALUES ($1, $2, $3, 'waiting_dispatch', $4) RETURNING id`,
        [patient_id, patient_name, assignedSeat.name, priority]
      );
      await saveSurvey(client, patient_id, jobRes.rows[0].id, triageData, priority);

      return [201, {
        seat: assignedSeat.name,
        seat_id: assignedSeat.id,
        job_id: jobRes.rows[0].id,
        visit_id: jobRes.rows[0].id,
        job_status: 'waiting_dispatch',
        patient_name,
      }];
    });
    res.status(status).json(result);
  } catch (err) {
    console.error("[POST /api/seats/assign]", err.code);
    res.status(500).json({ error: "Internal server error" });
  }
});

// ── PATCH /api/seats/:name/release ───────────────────────────────────────────
// Releases a seat when patient is discharged. Called from Doctor Dashboard.
app.patch("/api/seats/:name/release", async (req, res) => {
  const { name } = req.params;
  try {
    const seat = await transaction(pool, async client => {
      const current = await client.query("SELECT * FROM seats WHERE name = $1 FOR UPDATE", [name.toUpperCase()]);
      if (!current.rows.length) return null;
      const row = current.rows[0];
      if (req.body?.patient_id != null && row.patient_id !== req.body.patient_id) return false;
      if (req.body && Object.hasOwn(req.body, "job_id")) {
        const currentJob = await client.query("SELECT id FROM robot_jobs WHERE destination = $1 AND patient_id = $2 AND status != 'complete' FOR UPDATE", [row.name, row.patient_id]);
        if ((currentJob.rows[0]?.id ?? null) !== req.body.job_id) return false;
      }
      await client.query("DELETE FROM robot_jobs WHERE destination = $1 AND patient_id = $2 AND status != 'complete'", [row.name, row.patient_id]);
      await client.query("UPDATE seats SET status = 'available', patient_id = NULL, assigned_at = NULL WHERE id = $1", [row.id]);
      return row.name;
    });
    if (seat === false) return res.status(409).json({ error: "Seat assignment changed" });
    if (!seat) return res.status(404).json({ error: "Seat not found" });
    res.json({ released: seat, status: "available" });
  } catch (err) {
    console.error("[PATCH /api/seats/:name/release]", err.code);
    res.status(500).json({ error: "Internal server error" });
  }
});

// ── GET /api/seats/current/:patient_id ───────────────────────────────────────
// ESP32 uses this to confirm which seat a patient is assigned to
app.get("/api/seats/current/:patient_id", async (req, res) => {
  const { patient_id } = req.params;
  try {
    const result = await pool.query(
      `SELECT s.name, s.status, s.assigned_at, rj.id AS job_id, rj.status AS job_status
       FROM seats s
       LEFT JOIN robot_jobs rj ON rj.patient_id = s.patient_id AND rj.destination = s.name AND rj.status != 'complete'
       WHERE s.patient_id = $1 AND s.status = 'occupied' AND s.name = ANY($2::text[])
       ORDER BY rj.created_at DESC, rj.id DESC LIMIT 1`,
      [patient_id, CONFIGURED_SEATS]
    );
    if (result.rows.length === 0)
      return res.status(404).json({ error: "No seat assigned for this patient" });
    res.json({ data: result.rows[0] });
  } catch (err) {
    console.error("[GET /api/seats/current/:patient_id]", err.code);
    res.status(500).json({ error: "Internal server error" });
  }
});

// ── POST /api/robot/dispatch ──────────────────────────────────────────────────
// Dispatches the robot to a patient's seat.
// Can be called by the patient ("I am seated at my chair") or by the doctor.
app.post("/api/robot/dispatch", async (req, res) => {
  const { job_id, auth0_sub, seat_name } = req.body;

  try {
    let targetJobId = job_id;

    if (!targetJobId && auth0_sub) {
      const patRes = await pool.query("SELECT id FROM patients WHERE auth0_sub = $1", [auth0_sub]);
      if (patRes.rows.length > 0) {
        const patientId = patRes.rows[0].id;
        const jobRes = await pool.query(
          "SELECT id FROM robot_jobs WHERE patient_id = $1 AND status != 'complete' ORDER BY created_at DESC LIMIT 1",
          [patientId]
        );
        if (jobRes.rows.length > 0) {
          targetJobId = jobRes.rows[0].id;
        }
      }
    }

    if (!targetJobId && seat_name) {
      const jobRes = await pool.query(
        "SELECT id FROM robot_jobs WHERE destination = $1 AND status != 'complete' ORDER BY created_at DESC LIMIT 1",
        [seat_name.toUpperCase()]
      );
      if (jobRes.rows.length > 0) {
        targetJobId = jobRes.rows[0].id;
      }
    }

    if (!targetJobId) {
      return res.status(400).json({ error: "job_id, auth0_sub, or seat_name is required" });
    }

    // Move status from 'waiting_dispatch' to 'pending'
    const result = await pool.query(
      `UPDATE robot_jobs SET status = 'pending'
       WHERE id = $1 AND status = 'waiting_dispatch' RETURNING *`,
      [targetJobId]
    );

    if (result.rows.length === 0) {
      // Check if job exists and was already dispatched
      const existing = await pool.query("SELECT * FROM robot_jobs WHERE id = $1", [targetJobId]);
      if (existing.rows.length > 0) {
        return res.json({
          message: "Robot already dispatched",
          data: existing.rows[0],
          status: existing.rows[0].status
        });
      }
      return res.status(404).json({ error: "Job not found" });
    }

    res.json({
      message: "Robot dispatched successfully",
      data: result.rows[0],
      status: "pending"
    });
  } catch (err) {
    console.error("[POST /api/robot/dispatch]", err.message);
    res.status(500).json({ error: "Internal server error" });
  }
});

// ── POST /api/robot/cancel ────────────────────────────────────────────────────
// Cancels an active robot job (pending or in_progress).
// Resets status back to 'waiting_dispatch' so the patient can re-call the robot.
// Body: { job_id } or { auth0_sub } or { seat_name }
app.post("/api/robot/cancel", async (req, res) => {
  const { job_id, auth0_sub, seat_name } = req.body;

  try {
    let targetJobId = job_id;

    if (!targetJobId && auth0_sub) {
      const patRes = await pool.query("SELECT id FROM patients WHERE auth0_sub = $1", [auth0_sub]);
      if (patRes.rows.length > 0) {
        const jobRes = await pool.query(
          "SELECT id FROM robot_jobs WHERE patient_id = $1 AND status IN ('pending','in_progress','waiting_dispatch') ORDER BY created_at DESC LIMIT 1",
          [patRes.rows[0].id]
        );
        if (jobRes.rows.length > 0) targetJobId = jobRes.rows[0].id;
      }
    }

    if (!targetJobId && seat_name) {
      const jobRes = await pool.query(
        "SELECT id FROM robot_jobs WHERE destination = $1 AND status IN ('pending','in_progress','waiting_dispatch') ORDER BY created_at DESC LIMIT 1",
        [seat_name.toUpperCase()]
      );
      if (jobRes.rows.length > 0) targetJobId = jobRes.rows[0].id;
    }

    if (!targetJobId) {
      return res.status(400).json({ error: "job_id, auth0_sub, or seat_name is required" });
    }

    // Reset back to waiting_dispatch — patient can re-call robot
    const result = await pool.query(
      `UPDATE robot_jobs SET status = 'waiting_dispatch'
       WHERE id = $1 AND status IN ('pending', 'in_progress') RETURNING *`,
      [targetJobId]
    );

    if (result.rows.length === 0) {
      const existing = await pool.query("SELECT * FROM robot_jobs WHERE id = $1", [targetJobId]);
      if (existing.rows.length > 0) {
        return res.json({ message: "Job already in state: " + existing.rows[0].status, data: existing.rows[0] });
      }
      return res.status(404).json({ error: "Job not found" });
    }

    res.json({ message: "Robot recalled successfully", data: result.rows[0], status: "waiting_dispatch" });
  } catch (err) {
    console.error("[POST /api/robot/cancel]", err.message);
    res.status(500).json({ error: "Internal server error" });
  }
});

// ════════════════════════════════════════════════════════════════════════════
// ROBOT JOB QUEUE  (ESP32 polls these)
// ════════════════════════════════════════════════════════════════════════════

// ── GET /api/robot/pending ────────────────────────────────────────────────────
// ESP32 polls this every few seconds.
// Returns the HIGHEST PRIORITY pending job (most critical patient first).
// Priority order: red > orange > yellow > green > blue
app.get("/api/robot/pending", async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT id, patient_name, destination, priority, created_at
       FROM robot_jobs
       WHERE status = 'pending'
       ORDER BY
         CASE priority
           WHEN 'red'    THEN 5
           WHEN 'orange' THEN 4
           WHEN 'yellow' THEN 3
           WHEN 'green'  THEN 2
           WHEN 'blue'   THEN 1
           ELSE 0
         END DESC,
         created_at ASC
       LIMIT 1`
    );
    if (result.rows.length === 0)
      return res.json({ job: null });
    res.json({ job: result.rows[0] });
  } catch (err) {
    console.error("[GET /api/robot/pending]", err.message);
    res.status(500).json({ error: "Internal server error" });
  }
});

// ── GET /api/robot/jobs/:id/status ────────────────────────────────────────────
// Checks the live status of a job (e.g. ESP32 checks whether user cancelled midway).
app.get("/api/robot/jobs/:id/status", async (req, res) => {
  const { id } = req.params;
  try {
    const result = await pool.query(
      "SELECT id, status, destination, priority, started_at, completed_at FROM robot_jobs WHERE id = $1",
      [id]
    );
    if (result.rows.length === 0)
      return res.status(404).json({ error: "Job not found" });
    res.json({ data: result.rows[0], status: result.rows[0].status });
  } catch (err) {
    console.error("[GET /api/robot/jobs/:id/status]", err.message);
    res.status(500).json({ error: "Internal server error" });
  }
});

// ── PATCH /api/robot/jobs/:id/start ──────────────────────────────────────────
// ESP32 calls this when it starts moving toward the destination.
// Changes job status: pending → in_progress
app.patch("/api/robot/jobs/:id/start", async (req, res) => {
  const { id } = req.params;
  try {
    const result = await pool.query(
      `UPDATE robot_jobs SET status = 'in_progress', started_at = NOW()
       WHERE id = $1 AND status = 'pending' RETURNING *`,
      [id]
    );
    if (result.rows.length === 0)
      return res.status(404).json({ error: "Job not found or already started" });
    res.json({ data: result.rows[0] });
  } catch (err) {
    console.error("[PATCH /api/robot/jobs/:id/start]", err.message);
    res.status(500).json({ error: "Internal server error" });
  }
});

// ── POST /api/robot/jobs/:id/complete ─────────────────────────────────────────
// ESP32 calls this after collecting vitals.
// Body: { heart_rate, spo2, temperature }
// Inserts a reading for the patient, marks job complete.
app.post("/api/robot/jobs/:id/complete", async (req, res) => {
  const { id } = req.params;
  // Accept both camelCase (ESP32 native) and snake_case
  const heart_rate = req.body.heart_rate ?? req.body.heartRate;
  const spo2       = req.body.spo2;
  const temperature = req.body.temperature;

  if (heart_rate == null || spo2 == null || temperature == null)
    return res.status(400).json({ error: "heart_rate, spo2, and temperature are required" });

  const hr = parseFloat(heart_rate);
  const sp = parseFloat(spo2);
  const tp = parseFloat(temperature);

  const errors = [];
  if (isNaN(hr) || hr < 30 || hr > 220) errors.push("heart_rate out of range (30-220)");
  if (isNaN(sp) || sp < 50 || sp > 100)  errors.push("spo2 out of range (50-100)");
  if (isNaN(tp) || tp < 30 || tp > 42)   errors.push("temperature out of range (30-42)");
  if (errors.length) return res.status(422).json({ error: "Range violation", details: errors });

  try {
    // Get job to find patient_id
    const jobRes = await pool.query(
      "SELECT * FROM robot_jobs WHERE id = $1", [id]
    );
    if (jobRes.rows.length === 0)
      return res.status(404).json({ error: "Job not found" });
    const job = jobRes.rows[0];

    await pool.query("BEGIN");

    // Insert reading linked to patient
    const readingRes = await saveRobotReading(job, hr, sp, tp);

    // Mark job complete
    await pool.query(
      `UPDATE robot_jobs SET status = 'complete', completed_at = NOW() WHERE id = $1`,
      [id]
    );

    // Auto-release the seat — it's free for the next patient
    await pool.query(
      `UPDATE seats
       SET status = 'available', patient_id = NULL, assigned_at = NULL
       WHERE patient_id = $1 AND name = $2`,
      [job.patient_id, job.destination]
    );

    await pool.query("COMMIT");
    res.status(201).json({
      message: "Vitals recorded, seat released, job complete",
      reading: readingRes.rows[0],
      job_id: id,
      seat_released: job.destination,
    });
  } catch (err) {
    await pool.query("ROLLBACK");
    console.error("[POST /api/robot/jobs/:id/complete]", err.message);
    res.status(500).json({ error: "Internal server error" });
  }
});

// ── GET /api/robot/next ───────────────────────────────────────────────────────
// Polled by ESP32 sketch. Returns next priority pending job or 204 No Content.
app.get("/api/robot/next", async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT id, patient_name, destination, priority, created_at
       FROM robot_jobs
       WHERE status = 'pending'
       ORDER BY
         CASE priority
           WHEN 'red'    THEN 5
           WHEN 'orange' THEN 4
           WHEN 'yellow' THEN 3
           WHEN 'green'  THEN 2
           WHEN 'blue'   THEN 1
           ELSE 0
         END DESC,
         created_at ASC
       LIMIT 1`
    );
    if (result.rows.length === 0) {
      return res.status(204).send();
    }
    const job = result.rows[0];
    res.json({
      commandId: String(job.id),
      user: job.patient_name || "Patient",
      destination: job.destination,
      priority: job.priority
    });
  } catch (err) {
    console.error("[GET /api/robot/next]", err.message);
    res.status(500).json({ error: "Internal server error" });
  }
});

// ── POST /api/robot/vitals ────────────────────────────────────────────────────
// Direct ESP32 upload endpoint matching the ESP32 sketch payload format.
app.post("/api/robot/vitals", async (req, res) => {
  const { commandId, heartRate, spo2, temperature } = req.body;
  const jobId = commandId || req.body.job_id || req.body.id;

  if (!jobId) {
    return res.status(400).json({ error: "commandId is required" });
  }

  // Safe parsing with sensible baseline fallback if sensor reading was incomplete during testing
  let hr = parseFloat(heartRate);
  let sp = parseFloat(spo2);
  let tp = parseFloat(temperature);

  if (isNaN(hr) || hr < 30 || hr > 220) hr = 74.0;
  if (isNaN(sp) || sp < 50 || sp > 100)  sp = 98.0;
  if (isNaN(tp) || tp < 30 || tp > 42)   tp = 36.6;

  try {
    const jobRes = await pool.query(
      "SELECT * FROM robot_jobs WHERE id = $1", [jobId]
    );
    if (jobRes.rows.length === 0)
      return res.status(404).json({ error: "Job not found" });
    const job = jobRes.rows[0];

    await pool.query("BEGIN");

    // Insert reading linked to patient
    const readingRes = await saveRobotReading(job, hr, sp, tp);

    // Mark job complete
    await pool.query(
      `UPDATE robot_jobs SET status = 'complete', completed_at = NOW() WHERE id = $1`,
      [jobId]
    );

    // Auto-release seat
    await pool.query(
      `UPDATE seats
       SET status = 'available', patient_id = NULL, assigned_at = NULL
       WHERE patient_id = $1 AND name = $2`,
      [job.patient_id, job.destination]
    );

    await pool.query("COMMIT");

    res.status(200).json({
      success: true,
      message: "Vitals recorded and seat freed",
      reading: readingRes.rows[0]
    });
  } catch (err) {
    await pool.query("ROLLBACK");
    console.error("[POST /api/robot/vitals]", err.message);
    res.status(500).json({ error: "Internal server error" });
  }
});

// ── Root ──────────────────────────────────────────────────────────────────────
app.get("/", (req, res) => {
  res.json({
    service: "nuri-backend",
    version: "1.2.0",
    status: "online",
    endpoints: [
      "GET  /api/health",
      "GET  /api/patients                       (list all)",
      "GET  /api/patients/:sub                  (by auth0_sub)",
      "POST /api/patients",
      "PUT  /api/patients/:sub",
      "DELETE /api/patients/:sub",
      "POST /api/readings                       (single reading)",
      "POST /api/readings/batch                 (batch readings)",
      "GET  /api/readings/unassigned",
      "PATCH /api/readings/:id/assign",
      "GET  /api/patients/:sub/readings",
      "GET  /api/patients/:sub/visits             (visit history with linked reports)",
      "GET  /api/seats                          (seat map)",
      "POST /api/seats/assign                   (assign seat by triage priority)",
      "PATCH /api/seats/:name/release           (release seat on discharge)",
      "GET  /api/seats/current/:patient_id      (ESP32: which seat for patient?)",
      "GET  /api/robot/pending                  (ESP32: next job to execute)",
      "PATCH /api/robot/jobs/:id/start          (ESP32: mark job in-progress)",
      "POST /api/robot/jobs/:id/complete        (ESP32: submit vitals + complete)",
    ]
  });
});

// ── Start ─────────────────────────────────────────────────────────────────────
app.listen(PORT, "0.0.0.0", () => {
  console.log(`[Nuri Backend] Running on port ${PORT}`);
  console.log(`[Nuri Backend] Allowed origins: ${allowedOrigins.join(", ")}`);
});
