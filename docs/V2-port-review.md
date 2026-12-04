# V2 UI port review

Base: Nuri/V2 at 983fff4. Visual source: -Nuri/nuriv2-release at a65ffe3.

## Scope

Ported the landing page, shared navigation/theme, patient dashboard styling, and doctor workstation. The existing server behavior, package manifests, environment template, Auth0 provider, patient route guard, and doctor authentication context remain based on the V2 base. The visit-history work adds one read route, persists the submitted triage snapshot, links robot readings to their job, and includes an additive migration. verify.js now reads DATABASE_URL from the environment instead of embedding a credential. It was not executed.

Operations retains dispatch and cancel/recall against the existing API. Requests show acceptance only after a successful HTTP response with the expected robot state; failed requests show an error. The misleading repeat-scan button was removed: the existing dispatch API does not create a new completed-visit scan job.

## Visit and report behavior

- The new additive migration adds triage JSON to robot jobs and links robot readings to their job. The visits API returns persisted visits and their linked report; older readings without a job link remain separately labeled as earlier readings.
- Patient visit history and reports share one chronological tab with one overview disclosure per row and a full-report section at the bottom. The report can be printed or saved as PDF.
- Doctor patient summaries are deterministic restatements of the saved triage and visit-linked measurements. They do not call the new repository's AI endpoint or diagnose/recommend treatment.
- Shared priority confirmation, consultation status and manual vitals: the browser-only workflow override implementation was removed. These need authenticated shared persistence.
- The inherited OPD queue still seeds registered patients, and removing a patient from the queue remains the legacy local action, not a shared discharge. Persisted visit history is sourced separately from robot jobs.

## Validation

- Existing tests for patient-switch race protection and robot command payloads passed before this feature change. No new test suite was added for this feature.
- The existing patient mock sign-in/logout check does not validate real Auth0.
- The new migration and API route have not been run against a database; apply `node server/migrate_visit_history.js` before the backend deployment.
- Design skill gate: GATE: OFF (no build active). No claim of full design-gate certification.

## Launch checks still pending

Real Auth0 login/logout on an approved preview origin requires VITE_AUTH0_DOMAIN, VITE_AUTH0_CLIENT_ID, Auth0 callback/logout/web-origin allowlists, and Render CORS configuration. No Vercel or Supabase changes were made.

The inherited client-side doctor gate and lack of server-side authorization on patient APIs remain launch blockers. The inherited patient auth fallback also simulates login if Auth0 configuration is absent. This port does not make the application production-authorized.

No merge, deployment, live data access, database migration, or physical robot test was performed for this feature.
