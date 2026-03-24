# MedicaidKeeper

MedicaidKeeper is an open source platform for Medicaid activity reporting, exemption handling, and case support. Enrollees can submit activities such as job searches, employment, training, or volunteer work, while case managers review submissions, manage exemptions, and communicate with enrollees.

Optional integrations include SMS and voice-based activity logging (Talk-to-Comply), AI-assisted document intake, file attachments, email notifications, and multi-language support (English, Spanish, Chinese, Vietnamese).

## Project Status

This repository is the open source release of MedicaidKeeper, adapted for independent local and cloud deployment. It is intended as a reference implementation and starting point for developers, integrators, and agencies exploring enrollee reporting and compliance workflow solutions.

## Prerequisites

- Node.js 20+
- npm 10+
- PostgreSQL 15+ compatible database

[Neon](https://neon.tech) is supported, but any PostgreSQL-compatible deployment should work.

## Minimal Setup

With only `DATABASE_URL_DEV` and `SESSION_SECRET` configured, the core web application can run locally. Optional integrations such as SMS, voice, AI document parsing, file storage, and email notifications remain disabled until their corresponding environment variables are provided.

## Deployment

This project is not dependent on any specific hosting platform. It can be run locally or deployed in any environment that supports Node.js and PostgreSQL.

## Tech Stack

| Layer | Technologies |
|---|---|
| Frontend | React, TypeScript, Vite, Tailwind CSS, shadcn/ui |
| Backend | Express.js, TypeScript, Drizzle ORM |
| Database | PostgreSQL (Neon serverless compatible) |
| Optional services | Twilio (SMS/Voice), OpenAI (NLU/Vision), AWS S3 (attachments), SendGrid/SMTP (email), Google APIs (address validation, translation) |

## Quickstart

**1. Clone the repository and install dependencies:**

```bash
git clone https://github.com/WB22066/Medicaid-Keeper-Open-Source.git
cd Medicaid-Keeper-Open-Source
npm install
```

**2. Copy the environment template:**

```bash
cp .env.example .env
```

**3. Set the required variables in `.env`:**

```env
DATABASE_URL_DEV="postgresql://user:password@host:5432/dbname"
SESSION_SECRET="a-random-string-at-least-32-characters"
```

`DATABASE_URL` is also accepted as a fallback alias for `DATABASE_URL_DEV`.

**4. Start the development server:**

```bash
npm run dev
```

The app starts on port `5000` and serves both the frontend and backend API from the same process.

## Configuration

All configuration is provided via environment variables. Secrets should never be committed to the repository. Use your host's secret manager or a `.env` file, which is gitignored by default.

### Required

| Environment | Variable | Description |
|---|---|---|
| Development | `DATABASE_URL_DEV` | PostgreSQL connection string |
| Production | `DATABASE_URL_PROD` | PostgreSQL connection string |
| Both | `SESSION_SECRET` | Express session signing secret (32+ random characters) |

`DATABASE_URL` is supported as a fallback alias for `DATABASE_URL_DEV` in development.

### Optional

All other services are optional. When not configured, the related features are hidden or gracefully disabled:

| Service | Variables | What it enables |
|---|---|---|
| Twilio | `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_PHONE_NUMBER` | SMS activity logging, Talk-to-Comply voice AI |
| OpenAI | `OPENAI_API_KEY` | Voice NLU extraction, document parsing |
| AWS S3 | `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_REGION` | File attachments |
| SendGrid | `SENDGRID_API_KEY` | Email notifications |
| SMTP | `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` | Email notifications (alternative to SendGrid) |
| Google | `GOOGLE_API_KEY`, `GOOGLE_TRANSLATION_API_KEY` | Address validation, voice message translation |

### Email Addresses

Email addresses used throughout the app are configurable via environment variables or the Admin Settings UI:

| Variable | Description |
|---|---|
| `APP_FROM_EMAIL` | Default sender for outgoing emails |
| `APP_ADMIN_EMAIL` | Admin notification recipient |
| `APP_NOREPLY_EMAIL` | No-reply sender address |
| `APP_CONTACT_EMAIL` | Public contact email shown on login page |
| `APP_ACTIVITY_EMAIL` | Inbound email address for activity logging |

Non-secret settings can also be managed through the Admin Settings UI at `/admin-settings`. Database values take priority over environment variables.

See [`.env.example`](.env.example) for the complete variable list with descriptions.

## Available Scripts

| Command | Description |
|---|---|
| `npm run dev` | Start development server (Express + Vite HMR) |
| `npm run build` | Build for production |
| `npm start` | Run production build |
| `npm run check` | TypeScript type checking |
| `npm run db:push` | Push Drizzle schema changes to database |

## Database

On first startup, the server can initialize the database schema, apply idempotent SQL scripts (views, triggers, seed data), and create a default admin account when the `ADMIN_USERNAME`, `ADMIN_PASSWORD`, and `ADMIN_EMAIL` environment variables are provided.

## Project Structure

```text
client/           Frontend (React + TypeScript)
server/           Backend (Express + TypeScript)
shared/           Shared types and schemas
SQL/              Database scripts (views, triggers, seeds)
docs/             Documentation and roadmap
tests/            Integration test suite
```

## Getting Started

See [`docs/GETTING_STARTED.md`](docs/GETTING_STARTED.md) for a detailed walkthrough covering database setup, first login, optional integrations, production deployment, and troubleshooting.

## Architecture

See [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) for an overview of the system components, data flows, and bootstrapping process.

## Security

See [`SECURITY.md`](SECURITY.md) for secrets management policy and responsible disclosure contact.

## Roadmap

See [`docs/OPEN_SOURCE_PLAN.md`](docs/OPEN_SOURCE_PLAN.md) for implementation notes, roadmap items, and future enhancements.

## Questions & Support

Have a question, found a bug, or want to contribute? Open an issue or start a discussion on GitHub.

## License

MIT. See [LICENSE](LICENSE).
