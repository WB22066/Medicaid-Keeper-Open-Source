# Admin Setup and Configuration Wizard

## Objective

Build an admin-only setup and configuration wizard that supports first-run setup and later editing of runtime application settings and optional integrations, without exposing raw environment variables or deployment secrets in the UI.

## Outcome

A guided, secure, reusable setup flow that:
- Improves install and onboarding
- Separates app configuration from infrastructure secrets
- Supports optional integrations with masked secure inputs
- Can be reopened later from Admin Settings

## Core Principle

Do not build a generic env-variable editor. Instead:
- Keep true infrastructure secrets outside the UI
- Store normal runtime settings in the database
- Optionally store selected integration secrets securely, encrypted at rest, masked in the UI, and never revealed after save

## Implementation Notes / Assumptions

Before implementation:
- Review the current auth and admin authorization model (`server/replitAuth.ts`, session middleware, admin guards)
- Review existing settings/config tables (`setup_config` table, `server/config-service.ts`) and reuse where sensible
- Review current integration services for email (`server/email-service.ts`), SMS/voice (`server/sms-service.ts`, `server/voice/`), AI (`server/document-parser.ts`, `server/services/state-ai-config-service.ts`), and file storage (`server/aws-s3.ts`)
- Review existing admin navigation and route structure (`client/src/pages/admin-settings.tsx`)
- Prefer additive, modular changes over large refactors
- If encrypted DB storage is used for integration secrets, the encryption key (`ENCRYPTION_MASTER_KEY`) must remain deployment-managed and outside the wizard — it is never editable through the UI
- The existing `setup_config` table and `config-service.ts` already implement a key-value config store with env var fallback — evaluate extending this rather than creating a new `app_settings` table

## What Should Stay Out of the Wizard

These remain in env vars or a secrets manager:
- `DATABASE_URL`
- `SESSION_SECRET`
- `JWT_SECRET`
- `ENCRYPTION_MASTER_KEY`
- Raw cloud master credentials
- Other deployment-level secrets

## What the Wizard Should Manage

### 1. Welcome / System Status
- Detect whether setup is complete
- Detect DB connectivity
- Detect whether admin account exists
- Show current status
- Support first-run mode and edit/review mode
- Persist `setup_completed`

### 2. Organization / Branding
- Organization name
- App display name
- Support email
- Admin contact email
- Contact phone display value
- Default language
- Timezone
- Branding/logo reference
- Enabled channels: web, SMS, voice, email

### 3. Admin Security Check
- Confirm admin profile
- Require password change if defaults are still in use
- Strong password validation

### 4. Notifications
- Sender display name
- From email
- Reply-to email
- Support/contact email
- Enable/disable email notifications
- Provider choice if supported: SendGrid, Gmail, Outlook, custom SMTP

Sensitive values should be:
- Write-only
- Masked after save
- Replaceable, not revealable

### 5. Messaging / Voice
- SMS enabled
- Voice enabled
- Display phone number
- Twilio-related config if used
- Test configuration action if feasible

### 6. AI / Document Processing
- AI enabled
- Document parsing enabled
- Voice extraction enabled
- Provider selection if applicable
- API key as write-only masked secret

### 7. File Storage
- Uploads enabled
- Storage provider mode
- Bucket name
- Region
- Optional prefix/path
- Secure handling of any credentials

### 8. Review and Finish
- Summary of configured items
- Show configured vs missing integrations
- Do not display secrets
- Set `setup_completed`
- Redirect to dashboard or admin settings

## Security Requirements

- Admin-only access
- Never return saved secrets in full to the frontend
- Mask saved secrets with bullets (••••••••)
- Encrypt sensitive values at rest if stored in DB
- Include `updated_at` timestamps
- Avoid exposing auth internals
- Do not manage raw deployment secrets here

## Suggested Data Model

### `app_settings`
- `organization_name`
- `app_display_name`
- `support_email`
- `admin_contact_email`
- `contact_phone`
- `default_language`
- `timezone`
- `web_enabled`
- `sms_enabled`
- `voice_enabled`
- `email_enabled`
- `setup_completed`
- `created_at`
- `updated_at`

### `integration_settings`
- `provider_type`
- `provider_name`
- `config_json` — non-secret metadata
- `secret_json_encrypted` — secrets
- `is_enabled`
- `last_tested_at`
- `last_test_result`
- `created_at`
- `updated_at`

If there is already a suitable settings/config table, reuse or extend it instead of duplicating unnecessarily.

---

## Phase 1: Architecture and Data Model

### Ticket SW-001: Define configuration boundaries

**Goal:** Document which settings belong in env/deployment secrets, DB-backed app settings, or encrypted integration settings.

**Acceptance criteria:**
- Written config split exists in project docs
- `DATABASE_URL`, `SESSION_SECRET`, and `JWT_SECRET` are explicitly marked as out of scope for UI editing
- Integration secrets are classified as write-only and masked
- App/runtime settings are clearly listed for DB storage

### Ticket SW-002: Create settings schema

**Goal:** Add database schema for persistent app settings and secure integration settings.

**Acceptance criteria:**
- `app_settings` table exists
- `integration_settings` table exists, or equivalent existing tables are extended cleanly
- Tables include `created_at` and `updated_at`
- Schema supports `setup_completed`
- Schema supports encrypted secret storage for integration credentials
- Migration is created and applies successfully

### Ticket SW-003: Design setup status model

**Goal:** Define how the app determines whether setup is incomplete, in progress, or complete.

**Acceptance criteria:**
- System can determine first-run vs completed setup
- Setup completion logic is persisted in DB
- Logic supports reopening wizard later for edits
- Default behavior is documented

---

## Phase 2: Backend Services and Security

### Ticket SW-004: Build settings service layer

**Depends on:** SW-002

**Goal:** Create backend services for reading and updating app settings and integration settings.

**Acceptance criteria:**
- Service layer exists for app settings
- Service layer exists for integration settings
- Sensitive fields are never returned in plaintext
- Service layer supports create, update, and fetch flows
- Unit or integration coverage exists for core service methods where practical

### Ticket SW-005: Add secret masking and encrypted storage

**Depends on:** SW-002, SW-004

**Goal:** Ensure sensitive integration credentials are stored securely and never revealed after save.

**Acceptance criteria:**
- Secrets are encrypted at rest if stored in DB using `ENCRYPTION_MASTER_KEY` (deployment-managed, never editable via wizard)
- API responses for secret-backed settings return only masked placeholders (e.g., `••••••••`) and never the original submitted value
- Frontend can replace secrets without seeing existing values
- Code prevents accidental logging of secret values
- Storage and retrieval behavior is documented

### Ticket SW-006: Create admin-only setup API routes

**Depends on:** SW-004, SW-005

**Goal:** Expose setup endpoints under admin-only routes.

**Acceptance criteria:**
- Routes exist under a path like `/api/admin/setup/*`
- All routes require authenticated admin access
- Unauthorized users receive correct error responses
- Routes support loading step data, saving step data, and finalizing setup
- Routes do not expose raw secret values

### Ticket SW-007: Add integration test endpoints

**Depends on:** SW-004, SW-006

**Goal:** Support optional validation for configured integrations.

**Acceptance criteria:**
- API supports test actions for configured providers where feasible
- Results are stored or returned safely without exposing secrets
- Test results include success/failure and a short message
- `last_tested_at` and `last_test_result` are tracked if included in schema

---

## Phase 3: Wizard UI

### Ticket SW-008: Build stepper-based wizard shell

**Depends on:** SW-006

**Goal:** Create the reusable frontend shell for the wizard.

**Acceptance criteria:**
- Wizard uses existing UI patterns (shadcn/Tailwind)
- Admin can move forward/back between steps
- Incomplete required fields block continuation
- Wizard supports resume behavior
- Wizard can run in first-run mode and edit mode

### Ticket SW-009: Build Welcome / System Status step

**Goal:** Show current system setup state and start the flow.

**Acceptance criteria:**
- Step displays whether setup is complete
- Step displays admin/setup readiness indicators
- Step supports both first-run and review mode
- Step clearly explains the wizard purpose

### Ticket SW-010: Build Organization / Branding step

**Goal:** Capture non-secret app identity and channel settings.

**Acceptance criteria:**
- Fields exist for organization name, app display name, support email, admin contact email, contact phone, default language, timezone, and channel toggles
- Values are stored in DB-backed settings
- Validation exists for email and required fields
- Settings reload correctly on revisit

### Ticket SW-011: Build Admin Security Check step

**Goal:** Ensure admin credentials and profile are safe before completion.

**Acceptance criteria:**
- Wizard detects default or weak admin password conditions if feasible
- Admin can update password or is required to do so when defaults are in use
- Strong password validation is shown
- No sensitive auth internals are exposed in UI

### Ticket SW-012: Build Notifications step

**Goal:** Configure email sender behavior and optional provider setup.

**Acceptance criteria:**
- User can set sender name, from email, reply-to email, and support email
- Provider type can be selected where supported
- Provider secrets are write-only
- Saved secrets appear masked only
- Step gracefully handles "not configured" state

### Ticket SW-013: Build Messaging / Voice step

**Goal:** Configure SMS and voice-related settings.

**Acceptance criteria:**
- Admin can enable/disable SMS and voice
- Display phone number can be configured
- Twilio-related settings are supported if applicable
- Auth tokens are write-only and masked after save
- Optional connection test is available if feasible

### Ticket SW-014: Build AI / Document Processing step

**Goal:** Configure AI-related features and credentials.

**Acceptance criteria:**
- Admin can enable/disable AI features
- Document parsing and voice extraction toggles exist
- Provider selection is supported if architecture allows
- API key field is write-only and masked
- Missing config is shown clearly without breaking flow

### Ticket SW-015: Build File Storage step

**Goal:** Configure upload/storage behavior.

**Acceptance criteria:**
- Admin can enable/disable uploads
- Storage mode, bucket name, region, and optional prefix can be set
- Secret fields are masked and write-only
- UI supports incomplete configuration state safely

### Ticket SW-016: Build Review and Finish step

**Depends on:** SW-009 through SW-015

**Goal:** Summarize configuration and complete setup.

**Acceptance criteria:**
- Step shows configured vs missing items
- Secrets are never shown
- User can navigate back to edit prior steps
- Finishing sets `setup_completed`
- User is redirected appropriately after finish

---

## Phase 4: Integration with Existing App

### Ticket SW-017: Wire wizard into admin access flow

**Depends on:** SW-008, SW-016

**Goal:** Make the wizard discoverable and enforceable where appropriate.

**Acceptance criteria:**
- When `setup_completed` is false, first-run admins are redirected to the wizard until required setup steps are complete
- Completed systems can reopen wizard from Admin Settings
- Routing logic does not break existing navigation
- Non-admin users cannot access wizard screens

### Ticket SW-018: Connect runtime config readers

**Depends on:** SW-004, SW-017

**Goal:** Allow app features to consume DB-backed settings safely.

**Acceptance criteria:**
- Existing app features can read app settings from the new configuration source
- Integration readers handle unset/incomplete configs safely
- Any temporary env-var dependencies are clearly isolated
- Fallback behavior is documented

### Ticket SW-019: Add audit-friendly update tracking

**Goal:** Improve visibility into configuration changes.

**Acceptance criteria:**
- Config records include timestamps
- Code structure supports future audit logging
- No secret values are written to logs
- Updates are attributable to admin actions where feasible

---

## Phase 5: Documentation and Hardening

### Ticket SW-020: Write developer documentation

**Goal:** Document how the wizard works and what it does not manage.

**Acceptance criteria:**
- Docs explain config split between DB settings and deployment secrets
- Docs explain masked secret behavior
- Docs explain first-run and reopen flows
- Docs identify any runtime areas still dependent on env vars

### Ticket SW-021: Add QA checklist

**Goal:** Create a simple validation checklist for release readiness.

**Acceptance criteria:**
- Checklist covers first-run flow
- Checklist covers edit/reopen flow
- Checklist covers role protection
- Checklist covers secret masking
- Checklist covers incomplete integration states
- Checklist covers post-finish redirect behavior

---

## Out of Scope

### Ticket SW-OS-001: Do not build a raw env editor

**Acceptance criteria:**
- No screen shows all environment variables
- No screen reveals `DATABASE_URL`, `SESSION_SECRET`, `JWT_SECRET`, or similar deployment secrets
- Deployment secrets remain outside the wizard

---

## Suggested MVP Cut

If a smaller first release is preferred, MVP could be:

| Ticket | What it covers |
|--------|---------------|
| SW-001 | Config boundaries |
| SW-002 | Settings schema |
| SW-004 | Settings service layer |
| SW-006 | Admin-only API routes |
| SW-008 | Wizard shell |
| SW-009 | Welcome / System Status step |
| SW-010 | Organization / Branding step |
| SW-011 | Admin Security Check step |
| SW-016 | Review and Finish step |
| SW-017 | Wire into admin flow |
| SW-020 | Developer documentation |

That gives you:
- First-run flow
- Branding/basic settings
- Admin security check
- Finish logic
- Admin-only protection
- Docs

Then add notifications, voice, AI, and storage in phase 2 of the feature.

---

**One-line project summary:** Build an admin-only setup wizard for MedicaidKeeper that manages runtime app configuration and optional integrations securely, without exposing raw environment variables or deployment secrets.
