# Patient visits and reports

`GET /api/patients/:sub/visits` returns persisted robot jobs as check-in visits, with the triage survey saved on check-in and the latest reading linked to that robot job. Earlier readings without a robot-job link are included as standalone readings so the history remains visible without pretending they belong to a visit.

The old API works without changes. On a missing visits route (404) or unavailable schema (501), the patient tab uses up to 200 standalone readings. The doctor keeps the original survey and readings panels. To enable linked history, run the optional migration and restart the server to repeat its startup schema check:

```sh
node server/migrate_visit_history.js
```

The migration adds `robot_jobs.triage_data`, `readings.robot_job_id`, and an index. `server/setup-db.js` also creates these fields on fresh/rebuilt schemas. Robot dispatch, cancel/recall, seat assignment, and robot completion routes remain in place; completion now stores the robot job ID on its reading.

The viewer posts the selected measurements, survey and displayed patient fields to POST /api/reports/pdf. This stateless renderer does not query the database or verify the submitted data. It sends a private, no-store PDF with an attachment filename like Nuri_VR-000001_MED-26544_2026-12-18.pdf. The date uses the reading timestamp in IST. Old servers without the endpoint fall back to the browser renderer. The filename contains identifiers and should be handled as confidential.

The patient navigation combines visits and reports in one chronological tab. Each row has one expandable overview. “View full report” opens a zoomable PDF in the browser. The same file can be downloaded. The confidential PDF includes the current patient profile and ID, the reading ID prefixed with VR-, the measurement time in IST, and any linked survey answers. It omits missing fields. Gender is labeled separately when sex is unavailable. A clinic can supply VITE_CLINIC_NAME. Set VITE_NURI_STATION_ID and VITE_NURI_TEMPERATURE_SITE only if they apply to all station readings, including historical records. Per-reading metadata takes precedence. The Reference and Flag columns are hidden until clinician-approved limits are available. The PDF route ignores browser-supplied approvals. The doctor dashboard shows a concise, deterministic summary from the recorded triage response and readings. These summaries restate recorded information; they do not diagnose or recommend treatment.

Existing database records cannot be assigned to visits reliably after the fact. They appear as earlier readings with their original timestamps. New check-ins and robot readings are linked when both columns are present. No database migration or deployment was run as part of this source change.
