# Security Remediation and Secret Rotation Plan

Last checked: 1 December 2026

## Applied Controls

- Browsers cannot insert/delete orders, write payment records, or update prices/payment status directly.
- Order updates require a database-verified admin and allow workflow fields only.
- Guest tracking returns status and dates only; task/personal details require owner session or admin role.
- Tracked `.env` was removed from the active tree; `.env.example` contains placeholders only.
- `.assetsignore` excludes server code, config, SQL, and secret files from Cloudflare static assets.

## Historical Secret Verification (1 December 2026)

- Git commits `f8469c0` through `c4f0194` (19-20 September 2026) previously tracked `.env`.
  - `MAYAR_API_KEY`: empty (length 0) in `c4f0194`.
  - `MAYAR_WEBHOOK_SECRET`: populated (128 characters) in `c4f0194`.
- Cloudflare `wrangler secret list` returns secret names and types only (no rotation timestamps or values).
  - `jokiin-payment-api` holds: `GOOGLE_DRIVE_CLIENT_ID`, `GOOGLE_DRIVE_CLIENT_SECRET`, `GOOGLE_SERVICE_ACCOUNT_JSON`, `MAYAR_API_KEY`, `MAYAR_WEBHOOK_SECRET`, `SUPABASE_SERVICE_ROLE_KEY`.
  - `joktugasbykay-github-io` also still holds: `MAYAR_API_KEY`, `MAYAR_WEBHOOK_SECRET`, `SUPABASE_SERVICE_ROLE_KEY`.
  - `jokiin-task-attachments-api` holds: `SUPABASE_SERVICE_ROLE_KEY`, `TASK_WORKPLACE_ADMIN_IDS`.
- Conclusion: rotation of the historical `MAYAR_WEBHOOK_SECRET` **cannot be verified** from Cloudflare metadata alone and must be treated as unverified/compromised until rotated with confirmation from Mayar Dashboard.

## Safe Secret Rotation Plan (Zero Downtime, Requires Owner Approval)

Do not execute while Payment Worker changes are frozen. When authorized by the owner:

1. Generate a new cryptographically random `MAYAR_WEBHOOK_SECRET` (at least 64 hex chars) locally outside the repo.
2. Schedule a low-traffic window (e.g., 02.00-04.00 WIB).
3. Update `MAYAR_WEBHOOK_SECRET` in Cloudflare `jokiin-payment-api` via `wrangler secret put MAYAR_WEBHOOK_SECRET --name jokiin-payment-api`, then immediately update the matching webhook secret in the Mayar Dashboard.
4. Remove unused duplicate `MAYAR_WEBHOOK_SECRET` and `MAYAR_API_KEY` from `joktugasbykay-github-io` only after confirming no live `/api/*` traffic hits that Worker directly.
5. Verify with Mayar's test webhook ping (or a controlled Rp1 test check) and confirm `200` delivery logs without touching Supabase schema or R2.
6. Record rotation date (never the secret value) in this file.
