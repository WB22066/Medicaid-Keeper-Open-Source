# Security Policy

## Secrets Management

Production secrets and credentials should be supplied through environment variables or a secure secrets manager. Secrets must never be committed to source code.

Required secrets include:

- `DATABASE_URL_DEV` / `DATABASE_URL_PROD` for the PostgreSQL connection string
- `SESSION_SECRET` for the Express session signing key

Optional secrets for integrations include:

- `TWILIO_AUTH_TOKEN` for Twilio authentication
- `OPENAI_API_KEY` for OpenAI access
- `AWS_SECRET_ACCESS_KEY` for AWS S3 file storage
- `SENDGRID_API_KEY` for SendGrid email
- SMTP credentials for an alternative email provider

See [`.env.example`](.env.example) for the full list of environment variables.

## If a Secret Is Accidentally Committed

1. Rotate the compromised key immediately through the provider.
2. Remove the secret from git history using a tool such as `git filter-repo` or BFG Repo-Cleaner.
3. Force-push the cleaned history to affected remotes if appropriate.
4. Verify that the old key no longer works.
5. Review logs and notify affected parties when needed.

Do not rely on `.gitignore` alone. It helps prevent future commits, but it does not protect secrets that were already committed.

## Files That Must Never Be Committed

- `.env`
- Any `.env.*` files containing real values, except safe templates such as `.env.example` or `.env.sample`

These files should be ignored by git and excluded from release artifacts.

## Responsible Disclosure

If you discover a security vulnerability, please report it privately to:

**Email:** `info@medicaidkeeper.com`

Please do not open a public issue for security vulnerabilities.
