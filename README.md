# JOKI.IN Website

Storefront: https://jokiin.my.id
Repository: Jokitugasbykay/joktugasbykay.github.io

## Runtime

- `index.html`: customer storefront, catalogue, cart, checkout, reviews, and tracking.
- `login/index.html`: Supabase email and Google authentication.
- `privacy/index.html` and `terms/index.html`: public legal pages for Google OAuth verification.
- `src/worker.js` and `wrangler.jsonc`: Cloudflare Worker entry point and static asset configuration.
- `supabase/functions/jokiin-api/index.ts`: verified-user checkout, reviews, and privacy-limited tracking.
- `database/`: setup and migration SQL. Do not rerun seed or migration scripts blindly.
- `invoice/` and `assets/invoice-*.js`: read-only printable invoice.
- `api/*.php`, `.htaccess`, `database/schema.sql`, and `admin/`: retained legacy Apache/PHP files (kept until deployment dependencies are verified safe).

Business prices come from Supabase. Secrets belong only in server environment settings.
The publishable configuration in `config.js` is intentionally public and protected by RLS.

## Verification

Use Node.js 24+, install dependencies with `npm ci`, then run `npm test`.
Browser checks use installed Google Chrome through Playwright's `chrome` channel.
No test in `npm test` creates a real payment.

## Active Documentation

- [Security remediation and secret rotation plan](SECURITY-REMEDIATION.md)
- [Catalog architecture](README_CATALOG.md)
- [Task attachments guide](README_TASK_ATTACHMENTS.md)
- [Commit 3 backend/frontend audit](docs/audit-commit-3.md)

## Archived Historical Docs

Redundant historical deployment and rollout notes were moved without deletion to `docs/archive/`:
- `docs/archive/README_CLOUDFLARE.md`
- `docs/archive/README_DEPLOY.md`
- `docs/archive/README_PRODUCT_UPDATE.md`
- `docs/archive/README_PROMO_WEEKLY.md`
- `docs/archive/README_SECURITY_SETUP.md`
