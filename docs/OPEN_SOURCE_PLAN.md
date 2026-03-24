# Open Source Plan — Medicaid Keeper

## Statement of Intent

Medicaid Keeper is being prepared for open-source release. The goal is to make the
full application available for anyone to deploy, configure, and use — with no
features hidden, removed, or paywalled. All capabilities present in the private
repository will ship in the public one. Configuration that currently relies on
hardcoded values or Replit Secrets will move to environment variables with a
first-run setup wizard. Optional services (Twilio, OpenAI, AWS S3, email) degrade
gracefully when not configured.

---

## Baseline Safety Snapshot

- **Commit:** `b552a8457c1a5a6eb90cd1a0739a30aefff9f597`
- **Date:** 2026-02-11 14:26:16 UTC
- **Note:** This commit represents the pre-open-source baseline. All Phase 0
  artifacts were added on top of this snapshot. If git tags are available, the
  tag `pre-oss-phase0` should point here.

---

## Phase Roadmap

### Phase 0 — Baseline Safety Snapshot ✅
- Harden `.gitignore` (env files, build artifacts, secrets exports)
- Add `.env.example` with all environment variable placeholders
- Run secret leak check and document findings
- Create this roadmap document

### Phase 1 — Environment Variable Extraction
- Replace ~200+ hardcoded values (emails, URLs, phone numbers, brand name) with env vars
- Add `APP_NAME`, `APP_URL`, `APP_FROM_EMAIL`, `APP_PHONE_NUMBER`, etc.

### Phase 2 — Graceful Degradation
- Feature-flag optional services (Twilio, OpenAI, S3, email, Google)
- Hide UI elements and skip backend calls when services are not configured

### Phase 3 — Setup Wizard
- First-run setup page when required env vars are missing
- Grouped form for required (DB, admin) and optional (Twilio, S3, etc.) services
- Save configuration and bootstrap the database

### Phase 4 — Database Bootstrapping
- Automatic Drizzle schema push on first startup
- Run idempotent SQL scripts (views, triggers, seeds)
- Create admin account from wizard-provided credentials

### Phase 5 — Test Data Cleanup
- Remove or genericize personal test data in scripts and batch files
- Exclude `batch-load-data/` and personal scripts from the public repo
- Create sample/demo data files with synthetic data

### Phase 6 — Documentation
- README with setup instructions, architecture overview, deployment guide
- Contributing guide and code of conduct
- API documentation for mobile/external integrations

### Phase 7 — CI / Testing
- GitHub Actions or equivalent CI pipeline
- Automated integration test suite with synthetic test data
- Linting and type-checking in CI

### Phase 8 — License & Legal
- Choose and apply open-source license
- Add license headers where required
- Review third-party dependency licenses for compatibility

### Phase 9 — Public Release
- Final review of all committed files for secrets or personal data
- Create public GitHub repository
- Publish release announcement and deployment guide

---

## Phase 0 Completed Checklist

- [x] `.gitignore` hardened (env files, build artifacts, REPLIT_EXPORT.env, test logs, data/uploads)
- [x] `.env.example` created with all known environment variable placeholders
- [x] `/docs/OPEN_SOURCE_PLAN.md` created (this file)
- [x] Baseline commit hash recorded
- [x] Secret leak check completed (results below)
- [x] No runtime behavior changed — app runs identically

---

## Secret Leak Check Results

Patterns searched: `sk-` (OpenAI), `xox` (Slack), `AKIA` (AWS), `BEGIN PRIVATE KEY`

| Pattern | Result |
|---------|--------|
| `sk-` (OpenAI key) | No matches in source code |
| `xox` (Slack token) | No matches |
| `AKIA` (AWS access key) | FOUND potential secret in `REPLIT_EXPORT.env` (redacted) |
| `BEGIN PRIVATE KEY` | No matches in source code (only in attached plan text) |

**Action items:**
- `REPLIT_EXPORT.env` is now gitignored and should never be committed
- All secrets are properly stored in Replit Secrets (not in source code)
- `ENCRYPTION_MASTER_KEY` is currently a plain env var — should be moved to secrets

---

## Creating a Public Release Artifact

Use `git archive` to create a zip that contains only tracked (committed) files.
This ensures `.env`, `REPLIT_EXPORT.env`, `batch-load-data/`, `node_modules`, and
any untracked or ignored files are excluded:

```bash
bash scripts/export-public.sh
```

This creates `medicaidkeeper-public.zip` in the repo root. Always verify the
contents before distributing.

---

## ⚠️ Important Reminders

- **Never commit `.env` files** with real values. Always use Replit Secrets, your
  host's secret manager, or deployment environment variables.
- **Do not generate or keep `REPLIT_EXPORT.env`** in the repo directory. It
  contains exported secrets and must never be committed or included in release
  artifacts.
- **Rotate any secrets** that may have been exposed before `.gitignore` hardening.
- See `docs/OPEN_SOURCE_TODO.md` for the detailed inventory of 200+ hardcoded
  values that need replacement in later phases.
