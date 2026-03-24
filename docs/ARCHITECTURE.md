# Architecture Overview

## Overview

MedicaidKeeper is a monolithic full-stack web application for Medicaid compliance tracking. Enrollees log required activities (job searches, employment, training, volunteer work) to maintain eligibility. Case managers review submissions, manage exemptions, and communicate with enrollees. The system supports multiple input channels: web UI, SMS, voice calls, and document intake.

The frontend and backend run in a single Node.js process. In development, Vite serves the React frontend with hot module replacement. In production, the frontend is pre-built and served as static files by Express.

## Components

### Frontend
- **Framework:** React with TypeScript
- **Build tool:** Vite
- **Routing:** wouter
- **Styling:** Tailwind CSS + shadcn/ui (Radix UI primitives)
- **State:** TanStack React Query for server state, React Hook Form for forms
- **Validation:** Zod schemas shared with backend

### Backend API
- **Framework:** Express.js with TypeScript
- **ORM:** Drizzle ORM (PostgreSQL)
- **Auth:** Session-based (express-session with PostgreSQL store) + JWT for mobile API
- **Runtime:** tsx in development, esbuild bundle in production

### Database
- **Engine:** PostgreSQL (Neon serverless compatible)
- **Schema:** Defined in `shared/schema.ts` via Drizzle, pushed with `drizzle-kit`
- **Views:** `monthly_compliance_view` for real-time compliance calculations
- **Triggers:** Audit logging, business logic, notification preferences, modified date tracking
- **Seeds:** Idempotent SQL scripts for exemptions, alert rules, redetermination config, admin user

### Optional Services

| Service | Purpose | Env vars |
|---------|---------|----------|
| Twilio | SMS activity logging, Talk-to-Comply voice AI, phone verification | `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_PHONE_NUMBER` |
| OpenAI | Voice NLU extraction (GPT-4o-mini), document parsing (Vision API) | `OPENAI_API_KEY` |
| AWS S3 | File attachments on activities and documents | `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_REGION` |
| SendGrid / SMTP | Email notifications, verification emails, alerts | `SENDGRID_API_KEY` or `SMTP_HOST` + credentials |
| Google APIs | Address validation, real-time voice message translation, analytics export | `GOOGLE_API_KEY`, `GOOGLE_TRANSLATION_API_KEY`, `TRACKING_SPREADSHEET_ID` |

All optional services degrade gracefully when not configured.

## Data Flows

### Web Activity Logging
```
Browser → POST /api/activities → Drizzle → PostgreSQL
                                         → monthly_compliance_view (auto-updated)
```

### SMS Activity Logging
```
Enrollee SMS → Twilio webhook → /api/sms/incoming → parse activity
                                                   → Drizzle → PostgreSQL
                                                   → reply SMS via Twilio
```

### Voice Activity Logging (Talk-to-Comply)
```
Enrollee call → Twilio → /api/voice/twilio/incoming → session management
             → Speech-to-text (Twilio)
             → NLU extraction (OpenAI GPT-4o-mini)
             → Confirmation flow (TwiML gather)
             → Drizzle → PostgreSQL (activities + voice_activities)
             → Follow-up SMS with ATTACH support
```

### Document Intake
```
Upload/MMS → S3 storage → OpenAI Vision API → parsed fields
                                             → activity record created
```

## Secrets and Configuration

All configuration is supplied via environment variables. No secrets are stored in the database.

- **Development:** `DATABASE_URL_DEV`, `SESSION_SECRET`
- **Production:** `DATABASE_URL_PROD`, `SESSION_SECRET`
- **Optional integrations:** Twilio, OpenAI, AWS, email, Google (see `.env.example`)

The `server/config-validation.ts` module logs missing required vars at dev startup (never in production, never prints values).

## What is Persisted in the Database

**Persisted:**
- User accounts and sessions
- Enrollee profiles and case manager assignments
- Activities, exemptions, attachments (S3 references)
- Voice call records and voice activity logs
- Compliance status (calculated via PostgreSQL view)
- Redetermination reviews and schedules
- Notification preferences and alert rules
- Audit trail (trigger-based)

**Not persisted (in-memory or ephemeral):**
- Voice call session state (in-memory map, lost on restart)
- Translation cache (in-memory, 500 entries max)
- ATTACH keyword pending sessions (in-memory, 2-hour expiry)
- Config validation results

## Bootstrapping and Environments

On startup, the server:
1. Runs `validateRequiredEnv()` in dev/test (logs warnings, never throws)
2. Connects to PostgreSQL using `DATABASE_URL_DEV` (dev) or `DATABASE_URL_PROD` (prod)
3. Runs idempotent SQL scripts: views, triggers, seeds (skips if already present)
4. Creates a default admin account if none exists
5. Initializes SMS providers, schedulers, and optional services

The `NODE_ENV` variable controls:
- Which database URL is used (`_DEV` vs `_PROD`)
- Whether config validation warnings are logged
- Session cookie security settings
- Vite dev server vs static file serving
