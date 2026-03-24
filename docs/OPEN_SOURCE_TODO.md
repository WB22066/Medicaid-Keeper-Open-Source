# Open Source Roadmap

This document tracks the status of open-source readiness. The goal: a new user clones the repo, runs it, and sees a **setup wizard** — no pre-configured secrets, env vars, or hardcoded personal data.

---

## 1. Setup Wizard (First-Run Experience)

When the app starts and detects no admin account exists, it displays a setup wizard at `/setup`.

### Required Services
| Service | Variables | Notes |
|---|---|---|
| **PostgreSQL Database** | `DATABASE_URL` | Required to run. Schema is pushed automatically via Drizzle on first connect. |
| **Admin Account** | Set in wizard | User sets email, username, password in the setup wizard. |

### Optional Services (Graceful Degradation)
| Service | Variables | What Happens If Skipped |
|---|---|---|
| **OpenAI** | `OPENAI_API_KEY` | Document parsing (Vision) and voice NLU extraction disabled. |
| **Twilio (SMS + Voice)** | `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_PHONE_NUMBER` | Talk-to-Comply voice system disabled. SMS login and activity logging via text disabled. |
| **AWS S3** | `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_S3_BUCKET`, `AWS_REGION` | File attachments disabled. Upload buttons hidden. |
| **Email (SendGrid)** | `SENDGRID_API_KEY` | Email notifications disabled. Verification emails skipped. |
| **Email (SMTP alternative)** | `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` | Alternative to SendGrid. Same features. |
| **Google Address Validation** | `GOOGLE_API_KEY` | Address validation disabled. Address fields still accept input but skip validation. |

### Wizard Flow
1. User launches the app for the first time
2. Setup wizard page appears (no login screen)
3. Step 1: Create admin account (email, username, password)
4. Step 2: Configure app branding (name, URL, from-email) — optional
5. Step 3: Review and confirm
6. App redirects to login page

**Status: DONE** — Setup wizard implemented at `/setup` with `GET /api/setup/status` and `POST /api/setup/complete`.

---

## 2. Database Bootstrap (First-Run)

On first startup, the app automatically:

1. **Schema push** — Drizzle pushes all tables (36 tables in the schema)
2. **SQL scripts** — Runs startup scripts from `SQL/startup/`:
   - Views: `create_monthly_compliance_view.sql`
   - Triggers: `deploy_audit_triggers.sql`, `deploy_business_triggers.sql`, `create_notification_preferences_trigger.sql`, `create_modified_date_triggers.sql`
   - Functions: `batch_create_redetermination_reviews.sql`
3. **Seed data** — Conditional seeds (only run if data doesn't exist):
   - Redetermination states, exemption types, config defaults, alert rules, notification templates
4. **Admin account** — Created via setup wizard (not hardcoded)

**Status: DONE** — All scripts run conditionally on startup.

---

## 3. Hardcoded Values — Cleanup Status

### 3.1 Personal Email Addresses
All personal email addresses have been removed from the codebase.

**Status: DONE**

### 3.2 Brand-Specific Email Addresses
All branded email addresses replaced with configurable env vars.

| Category | Replacement | Status |
|---|---|---|
| Info/contact email | `APP_FROM_EMAIL` / `APP_CONTACT_EMAIL` | **DONE** |
| Alert sender email | `appConfig.fromEmail` | **DONE** |
| Batch import no-reply | `appConfig.noReplyEmail` | **DONE** |
| Activity logging email | `APP_ACTIVITY_EMAIL` via `/api/app-info` | **DONE** |
| Support email | `support@example.com` placeholder | **DONE** |
| Activities email | Configurable value | **DONE** |
| Internal service emails | `@service.internal` | **DONE** |
| Admin seed email | Setup wizard / env vars | **DONE** |

### 3.3 Hardcoded URLs
All `https://medicaidkeeper.com` URLs replaced with `appConfig.url` or generic placeholders.

**Status: DONE** — Server-side files use `appConfig.url`. Template metadata examples use `https://your-domain.com/...`.

### 3.4 Phone Numbers
Hardcoded phone numbers removed from UI. Phone number now comes from `APP_PHONE_NUMBER` env var via `/api/app-info`. Hidden when not configured.

**Status: DONE**

### 3.5 Default Admin Credentials
Hardcoded admin credentials removed from `SQL/startup/seed_admin_user.sql`. On first startup, if no admin user exists, one is auto-created with: username=`ADMIN_USERNAME` or `admin`, password=`ADMIN_PASSWORD` or `admin`, email=`ADMIN_EMAIL` or `APP_ADMIN_EMAIL` or `admin@localhost`. A console warning is shown when using the default password.

**Status: DONE**

### 3.6 Brand Name "MedicaidKeeper"
All hardcoded brand name references replaced with configurable `APP_NAME` (env var or Admin Settings UI). Default value: `"MedicaidKeeper"`.

**Frontend:** All pages, components, hooks, and locale files use `APP_NAME` from `client/src/config/app-config.ts`.

**Backend:** All server files use `appConfig.name` from `server/config/app-config.ts`.

**Status: DONE**

### 3.7 Booking/Demo Links
Calendly links removed from deleted public pages. Header no longer contains booking links.

**Status: DONE**

### 3.8 Test Email Domains
Test files use `@test.example.com` (RFC-reserved domain) instead of branded domains.

**Status: DONE**

---

## 4. Environment Variables

All configurable values are documented in `.env.example`. Key additions:

| Variable | Default | Description |
|---|---|---|
| `APP_NAME` | `"MedicaidKeeper"` | Displayed throughout the UI and emails |
| `APP_URL` | Auto-detected | Base URL for links in emails and SMS |
| `APP_FROM_EMAIL` | `"noreply@localhost"` | Default sender email |
| `APP_CONTACT_EMAIL` | (none) | Public contact email shown on login page |
| `APP_ACTIVITY_EMAIL` | (none) | Email address for activity logging |
| `APP_PHONE_NUMBER` | (none) | Voice/SMS phone number displayed in UI; hidden if empty |
| `APP_DEMO_BOOKING_URL` | (none) | Optional booking link; hidden if empty |
| `ADMIN_EMAIL` | (set in wizard) | Initial admin account email |
| `ADMIN_USERNAME` | (set in wizard) | Initial admin account username |
| `ADMIN_PASSWORD` | (set in wizard) | Initial admin account password |

**Status: DONE**

---

## 5. Graceful Degradation

When optional services are not configured, the app hides or disables related features:

| Feature | Required Service | Behavior When Missing |
|---|---|---|
| Voice calls (Talk-to-Comply) | Twilio + OpenAI | Voice routes return 503. Phone number hidden from UI. |
| SMS login / magic links | Twilio | Phone login tab hidden. Only email/password login available. |
| SMS activity logging | Twilio | SMS logging instructions hidden from dashboard. |
| File attachments | AWS S3 | Upload buttons hidden or show "File storage not configured." |
| Document parsing | OpenAI | "Scan document" option hidden from attachment upload. |
| Email notifications | SendGrid or SMTP | Notification preferences show "Email not configured." Emails silently skipped. |
| Email verification | SendGrid or SMTP | Skip email verification step during registration. |
| Address validation | Google API | Skip validation, accept address input as-is. |
| Demo booking links | `APP_DEMO_BOOKING_URL` | "Schedule Demo" buttons hidden if empty. |
| Phone contact info | `APP_PHONE_NUMBER` | Phone section hidden from activity card if empty. |

---

## 6. Files Excluded from Open-Source Repo

Add to `.gitignore` or remove before publishing:

- `REPLIT_EXPORT.env` — contains actual secrets
- Any `.env` files with real credentials
- `dist/` — build artifacts (regenerated on deploy)

---

## 7. Summary

### Completed
- Google Sheets integration removed
- Resource tracking removed
- All personal email addresses removed
- All branded email addresses replaced with configurable env vars
- All branded URLs replaced with `appConfig.url`
- All hardcoded phone numbers replaced with configurable `APP_PHONE_NUMBER`
- All "MedicaidKeeper" brand references use configurable `APP_NAME` (default: "MedicaidKeeper")
- Hardcoded admin credentials removed from seed SQL
- Public-facing marketing pages deleted (home, contact, privacy, FAQ, terms, SMS terms)
- Test/script data files cleaned
- Setup wizard implemented
- Booking/Calendly links removed
- Test email domains use RFC-reserved `@test.example.com`
- `.env.example` fully documented

### Future Work
- **PHI audit logging** — comprehensive audit trail for all PHI access
- **Fraud analytics dashboard** — admin dashboard for compliance fraud detection
- **API key access levels** — granular permissions for external API keys
- **Zod validation** — request body validation on all API routes
- **ADA compliance** — full accessibility audit and remediation
