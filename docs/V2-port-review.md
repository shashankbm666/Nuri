# V2 UI port review

Base: Nuri/V2 at 983fff4. Visual source: -Nuri/nuriv2-release at a65ffe3.

## Scope

Ported the landing page, shared navigation/theme, patient dashboard styling, and doctor workstation. The server directory, package manifests, environment template, Auth0 provider, patient route guard, and doctor authentication context are unchanged from the base. verify.js now reads DATABASE_URL from the environment instead of embedding a credential. It was not executed.

Operations retains dispatch and cancel/recall against the existing API. Requests show acceptance only after a successful HTTP response with the expected robot state; failed requests show an error. The misleading repeat-scan button was removed: the existing dispatch API does not create a new completed-visit scan job.

## API-dependent features left off

- Visit-scoped vitals: the old readings API returns no visit or robot-job identity. Current readings are explicitly labelled Latest patient reading and show full measurement timestamps; earlier records are patient reading history, not previous visits. No claim of visit association is made. A durable visit identifier and server-side association/filtering are needed before enabling visit-specific views.
- Visit Insight: no calls to the absent endpoint; no AI/fallback visit-summary feature. A future contract must explicitly include the required demographics and visit-scoped data.
- Shared priority confirmation, consultation status and manual vitals: the browser-only workflow override implementation was removed. These need authenticated shared persistence.
- Patient visit history and older reports: screens and navigation removed pending real history/report endpoints.
- The inherited OPD queue and triage storage are still limited: the queue seeds registered patients and triage is browser-local. The UI does not label all registrations as today's visits. Removing a patient from the queue remains the legacy local action, not a shared discharge.

## Validation

- Production build passed using the installed Vite tool.
- Lint completed without errors; existing hook/export/unused-parameter warnings and effect-state warnings remain.
- node --test tests/clinicalApi.test.js: four tests pass, covering delayed old-patient responses, out-of-order polls, empty/error responses, and mocked dispatch/recall including rejected HTTP and invalid returned states.
- Local browser fixture: two dummy patients, delayed first response, correct second-patient display, historical reading label, dispatch acceptance, recall failure without false success, then recall acceptance. All API requests intercepted in the fixture; no live robot/patient routes used.
- Local patient mock sign-in/logout passed; unsupported history/report navigation absent. This does not validate real Auth0.
- Landing reviewed at desktop and phone width; doctor workspace reviewed at desktop and phone width. Local screenshots are in ignored .review/.
- Design skill gate: GATE: OFF (no build active). No claim of full design-gate certification.

## Launch checks still pending

Real Auth0 login/logout on an approved preview origin requires VITE_AUTH0_DOMAIN, VITE_AUTH0_CLIENT_ID, Auth0 callback/logout/web-origin allowlists, and Render CORS configuration. No Vercel or Supabase changes were made.

The inherited client-side doctor gate and lack of server-side authorization on patient APIs remain launch blockers. The inherited patient auth fallback also simulates login if Auth0 configuration is absent. This port does not make the application production-authorized.

No main merge, deployment, live data access, database migration, or physical robot test was performed.
