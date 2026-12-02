# EBusinessLab Private Digital Vault

Next.js 16 · TypeScript · Tailwind CSS · PostgreSQL · Argon2id · AES-256-GCM · Zod · Lucide. Light mode only.

## Setup
Requirements: Node.js 20.9 or newer, and PostgreSQL 15+ (tested on 16). `docker compose up -d` gives you a local one.

```bash
npm install
npm run init            # creates .env with random keys
# edit DATABASE_URL in .env if needed
npm run db:migrate
npm run setup           # starter passphrases: admin / viewer (INITIAL_ADMIN_PASSPHRASE, INITIAL_VIEWER_PASSPHRASE)
npm run build
npm start               # http://localhost:3000
```

### First sign-in
Two separate passphrases, set in `.env` before `npm run setup`: `INITIAL_ADMIN_PASSPHRASE` (default `admin`) and `INITIAL_VIEWER_PASSPHRASE` (default `viewer`). They must differ.
1. **Administrator:** click the logo, type the admin passphrase, click **Confirm** with the mouse.
2. Open **Change passphrase** and replace both starter passphrases with long ones (12+ characters). The viewer passphrase is the one you give to your team.
3. In `.env`, delete the two `INITIAL_…` lines.

**Viewers:** **Access the Vault**, then the viewer passphrase. The admin passphrase does not open the viewer door, and the viewer passphrase never opens the admin one.

**Upgrading an older vault** (one shared passphrase): `git pull`/copy the new files, run `npm run build` and `npm run db:migrate`. Both roles keep the old passphrase until you sign in as admin and change the viewer one. Everyone is signed out once by the upgrade. Admin browser authorization (`admin:enroll`) no longer exists.

## Your logo
Replace `public/brand/logo.png` with the official file, keeping that name. The app never stretches or recolours it (it only scales it proportionally).
If your file is SVG or JPG, save it in `public/brand/` and update the two `<img src>` paths in `src/components/access.tsx` and `shell.tsx`.

## Deploying
- Serve over **HTTPS only** and set `APP_URL` to the exact public address. This turns on Secure cookies and HSTS, and drives the origin check.
- A starter passphrase (under 12 characters) is **refused on any non-localhost `APP_URL`**, for both roles. Before going online, set long values in `INITIAL_ADMIN_PASSPHRASE` and `INITIAL_VIEWER_PASSPHRASE`, or change them while running locally.
- Behind a proxy that overwrites `X-Forwarded-For`, set `TRUST_PROXY=true` for per-visitor rate limiting.
- Keep `.env` values in your host's secret manager, not in the repository.
- **Supabase** (database only; its Auth is not used): put the Session pooler or direct connection string in `DATABASE_URL`, set `DATABASE_SSL=require`, and point `NODE_EXTRA_CA_CERTS` to the Supabase CA certificate. Do not add the `vault` schema to the API's exposed schemas. This path has not been tested against a live Supabase project.

## Backups
`npm run backup` writes an AES-256-GCM encrypted dump to `backups/` (needs `pg_dump`). Schedule it and copy the files off the server.
Restore: `npm run backup -- --decrypt backups/<file>.enc restore.sql`, then load it into an **empty** database. The `ebl_admin` and `ebl_viewer` roles must exist first:
```bash
psql "$NEW_DB" -c "CREATE ROLE ebl_admin NOLOGIN" -c "CREATE ROLE ebl_viewer NOLOGIN" -c "GRANT ebl_admin, ebl_viewer TO CURRENT_USER" -c "DROP SCHEMA public CASCADE"
psql "$NEW_DB" -v ON_ERROR_STOP=1 -f restore.sql && rm restore.sql
```
A backup is useless without the same `VAULT_MASTER_KEY` and `PASSWORD_PEPPER`. Store those separately from the backups.

## Tests
`npm run build && npm run test:security` runs end-to-end security checks against a temporary database (`ebl_vault_test`). The database user needs permission to create databases.

## Layout
```
db/migrations/           schema, database roles, row-level security
scripts/                 setup, backup
src/proxy.ts             CSP and security headers
src/lib/server/          crypto, sessions, database
src/lib/server/routes/   auth, brands, accounts (fields, links), browse (search, notifications, dashboard), admin (updates, audit, settings)
src/app/api/             single guarded entry point for every API route
src/components/          UI (small shadcn-style primitives in ui.tsx)
```
See [SECURITY.md](SECURITY.md).
