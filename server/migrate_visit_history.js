import dotenv from "dotenv";
import pool from "./db.js";

dotenv.config();

try {
  await pool.query(`
    ALTER TABLE robot_jobs ADD COLUMN IF NOT EXISTS triage_data JSONB;
    ALTER TABLE readings ADD COLUMN IF NOT EXISTS robot_job_id INTEGER REFERENCES robot_jobs(id) ON DELETE SET NULL;
    CREATE INDEX IF NOT EXISTS idx_readings_robot_job_id ON readings(robot_job_id);
  `);
  console.log("[migrate_visit_history] Visit history fields are ready.");
} catch (err) {
  console.error("[migrate_visit_history] Migration failed:", err.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
