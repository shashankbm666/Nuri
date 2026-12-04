# V2 source and history security review

## Scope and limits

Reviewed reachable history from fetched Nuri remote branches and the fetched -Nuri/nuriv2-release history, plus the outgoing working tree. The initial scan covered 141 unique non-image/non-lockfile text blobs. Checks included credential assignments, database URLs, private-key/token patterns, environment-file inventory, firmware/Wi-Fi references, email indicators and historical patient-like fixtures. No credentials were used or verified against services. This is a targeted source review, not proof that all secrets or personal data are absent; unreachable objects, other repository branches, hosting logs, databases and binary image contents are outside this scan.

## Existing credential exposure

- verify.js:3 at base 983fff4 contained a non-placeholder database URL with a password. Introduced in commit 5131be9; blob 48e2c7fbec. The current helper now requires DATABASE_URL from the environment.
- Historical server/find-db.js:8,10,12,14,16 contained credential-bearing database URLs. Introduced in 7b5709d and removed in 5722a2b; blob c5e66a8650.
- Treat the database credentials as exposed and rotate them through the database provider. Current-file cleanup cannot revoke a credential or erase public history. No history rewrite or credential rotation was attempted in this task.
- The client-side doctor password is explicitly a demo placeholder and remains visible in source and bundles; it provides no server authorization.

## Environment and firmware checks

No tracked real .env file was found in fetched history; environment templates use placeholders. Historical README firmware Wi-Fi assignments at lines 236-237 in blob 672734905c use placeholder literals. No separate firmware source file was found in the fetched history inventory. No non-placeholder Wi-Fi credential was identified by this review.

The outgoing .gitignore also excludes .env.* while allowing .env.example, and excludes local browser review artifacts.

## Patient-data indicators

Historical src/data/mockData.js contains named patient-like fixtures (blobs dbaaafd921, 95ce346a7a, 1557053b4a). Historical src/auth/AuthProvider.jsx and src/App.jsx also contain identity/email examples. Most are in mock/demo-labelled code, but their real-world provenance cannot be certified from source alone. The repository owner should confirm they are synthetic; if any are real, handle their exposure and history cleanup separately. No database exports or confirmed live patient records were identified in the reviewed text inventory.

New regression fixtures use dummy-a/dummy-b identifiers. Local browser review uses Test Patient labels and an example.invalid email. No live patient records were fetched for testing.

## Outgoing changes

The old server is unchanged. No new credential is required for this UI port. The outgoing commit must be scanned for added credential literals before push; removed credential text remains present in existing history and in the sanitization diff. Secrets are intentionally omitted from this report.
