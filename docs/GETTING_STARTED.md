# Getting Started

This guide walks you through setting up MedicaidKeeper from scratch on your local machine.

## Prerequisites

- **Node.js** 20 or later
- **PostgreSQL** 14 or later (local install, Docker, or a hosted service like [Neon](https://neon.tech), [Supabase](https://supabase.com), or [Railway](https://railway.app))
- **npm** (comes with Node.js)

## 1. Clone and Install

```bash
git clone https://github.com/your-org/medicaid-keeper.git
cd medicaid-keeper
npm install
```

## 2. Create Your Database

If using a hosted PostgreSQL provider, create a new database and copy the connection string. If running locally:

```bash
createdb medicaid_keeper
```

## 3. Configure Environment

```bash
cp .env.example .env
```

Open `.env` and set the minimum required values:

```env
DATABASE_URL="postgresql://user:password@localhost:5432/medicaid_keeper"
```

That's it for the minimum. The app will auto-generate `SESSION_SECRET` and `JWT_SECRET` on first startup (with console warnings). For production, set them explicitly:

```env
SESSION_SECRET="random-string-at-least-32-characters"
JWT_SECRET="another-random-string"
```

## 4. Start the Server

```bash
npm run dev
```

The server starts on `http://localhost:5000` and serves both the frontend and API.

On first startup, the server automatically:
1. Creates all database tables (via Drizzle schema push)
2. Runs idempotent SQL scripts for views, triggers, and seed data
3. Creates a default admin account

## 5. Log In

Open `http://localhost:5000` in your browser.

The default admin credentials are:

| Field | Default | Override with |
|-------|---------|---------------|
| Username | `admin` | `ADMIN_USERNAME` env var |
| Password | `admin` | `ADMIN_PASSWORD` env var |
| Email | `admin@localhost` | `ADMIN_EMAIL` env var |

**Change the admin password immediately** after first login via the profile page.

## 6. Initial Setup

After logging in as admin, you can:

1. **Admin Settings** (`/admin-settings`) — configure branding, email addresses, and feature settings
2. **Create case managers** — add users who will manage enrollees
3. **Add enrollees** — create the people who will be logging activities

## Optional Integrations

All integrations are optional. When not configured, the related features are hidden in the UI. Enable them by adding the relevant environment variables to your `.env` file:

### Email Notifications

Pick one provider. Without email configured, notification features are disabled.

| Provider | Variables |
|----------|-----------|
| SendGrid | `SENDGRID_API_KEY` |
| Gmail | `GMAIL_EMAIL`, `GMAIL_APP_PASSWORD` |
| Outlook | `OUTLOOK_EMAIL`, `OUTLOOK_PASSWORD` |
| Custom SMTP | `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` |

Set the sender addresses:
```env
APP_FROM_EMAIL="noreply@yourdomain.com"
APP_ADMIN_EMAIL="admin@yourdomain.com"
APP_CONTACT_EMAIL="support@yourdomain.com"
```

See [`docs/setup/EMAIL_SETUP.md`](setup/EMAIL_SETUP.md) for detailed instructions.

### SMS and Voice (Twilio)

Enables SMS activity logging and Talk-to-Comply voice AI.

```env
TWILIO_ACCOUNT_SID="ACxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"
TWILIO_AUTH_TOKEN="your_auth_token"
TWILIO_PHONE_NUMBER="+15551234567"
APP_PHONE_NUMBER="+15551234567"
```

See [`docs/setup/SMS_INTEGRATION.md`](setup/SMS_INTEGRATION.md) and [`docs/TALK_TO_COMPLY_ROADMAP.md`](TALK_TO_COMPLY_ROADMAP.md).

### File Attachments (AWS S3)

Enables file uploads on activities and documents.

```env
AWS_ACCESS_KEY_ID="AKIA..."
AWS_SECRET_ACCESS_KEY="your_secret_key"
AWS_REGION="us-east-2"
AWS_S3_BUCKET_DEV="your-dev-bucket"
```

### AI Features (OpenAI)

Enables voice NLU extraction and document parsing.

```env
OPENAI_API_KEY="sk-..."
```

### Google APIs

Enables address autocomplete, translation, and analytics.

```env
GOOGLE_API_KEY="your-api-key"
GOOGLE_TRANSLATION_API_KEY="your-translation-key"
VITE_GOOGLE_MAPS_API_KEY="your-maps-key"
```

See [`docs/setup/GOOGLE_ADDRESS_SETUP.md`](setup/GOOGLE_ADDRESS_SETUP.md).

## Production Deployment

### Build

```bash
npm run build
npm start
```

### Required for Production

```env
NODE_ENV="production"
DATABASE_URL_PROD="postgresql://user:password@host:5432/dbname_prod"
SESSION_SECRET="strong-random-secret"
JWT_SECRET="strong-random-secret"
ADMIN_PASSWORD="strong-admin-password"
```

### Fresh Database Setup

For a brand-new production database, use the setup script:

```bash
DATABASE_URL="your-connection-string" bash scripts/setup-fresh-db.sh
```

This creates the full schema, triggers, views, and seed data in one command. Run with `--dry-run` first to preview what it will do.

### Serverless Deployment

The app supports Vercel, Netlify, and AWS Lambda. See [`docs/setup/README-SERVERLESS.md`](setup/README-SERVERLESS.md).

## Project Structure

```
client/           Frontend (React + TypeScript)
  src/pages/      Page components (login, dashboard, admin, etc.)
  src/components/ Reusable UI components
  src/config/     Frontend configuration (app name, branding)
server/           Backend (Express + TypeScript)
  config/         App configuration and crypto
  routes/         API route handlers
  storage/        Database access layer (modularized)
  voice/          Talk-to-Comply voice AI
shared/           Shared types and Drizzle schema
SQL/              Database scripts (views, triggers, seeds)
scripts/          Utility scripts (DB setup, migrations)
docs/             Documentation and roadmap
tests/            Integration test suite
```

## Available Commands

| Command | Description |
|---------|-------------|
| `npm run dev` | Start development server (Express + Vite HMR) |
| `npm run build` | Build for production |
| `npm start` | Run production build |
| `npm run check` | TypeScript type checking |
| `npm run db:push` | Push Drizzle schema changes to database |

## Troubleshooting

**App won't start — database connection error**
- Verify your `DATABASE_URL` is correct and the database exists
- For Neon/serverless: ensure the connection string includes `?sslmode=require`

**"Redetermination trigger initialization failed"**
- This is a known warning on startup when the trigger already exists with dependencies. It does not affect functionality.

**Features are missing or hidden**
- Most features require their corresponding API keys. Check the console output on startup — it lists which optional services are configured and which are not.

**Session lost on restart**
- Set `SESSION_SECRET` in your `.env` to a fixed value. Without it, a random secret is generated each restart, invalidating existing sessions.

## Further Reading

- [Architecture Overview](ARCHITECTURE.md)
- [Security Policy](../SECURITY.md)
- [Database Setup Details](setup/DATABASE_SETUP.md)
- [Open Source Roadmap](OPEN_SOURCE_TODO.md)
- [HIPAA Compliance Notes](HIPAA_COMPLIANCE.md)

## Questions & Support

Have a question or ran into a problem? Open an issue on GitHub or email [info@medicaidkeeper.com](mailto:info@medicaidkeeper.com).
