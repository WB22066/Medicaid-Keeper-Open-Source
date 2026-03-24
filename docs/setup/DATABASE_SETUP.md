# Database Environment Configuration

This guide explains how to set up separate databases for development, testing, and production environments.

## Environment Database Configuration

The application now supports environment-specific database URLs:

- **Development**: `DATABASE_URL_DEV` (fallback: `DATABASE_URL`)
- **Testing**: `DATABASE_URL_TEST` (fallback: `DATABASE_URL`)
- **Production**: `DATABASE_URL_PROD` (fallback: `DATABASE_URL`)

## How It Works

1. The database connection logic checks `NODE_ENV` environment variable
2. Uses environment-specific database URL if available
3. Falls back to default `DATABASE_URL` if specific URL not set
4. Logs which database is being used for transparency

## Setting Up Your Databases

### Option 1: Using Neon Database (Recommended)

1. **Create separate Neon projects**:
   - Go to [Neon Console](https://console.neon.tech)
   - Create 3 projects: `medicaid-keeper-dev`, `medicaid-keeper-test`, `medicaid-keeper-prod`
   - Get connection strings for each

2. **Set environment variables** (via Replit Secrets):
   ```
   DATABASE_URL_DEV=postgresql://username:password@dev-host/medicaid_keeper_dev
   DATABASE_URL_TEST=postgresql://username:password@test-host/medicaid_keeper_test
   DATABASE_URL_PROD=postgresql://username:password@prod-host/medicaid_keeper_prod
   ```

### Option 2: Using Single Database with Different Schemas

1. **Create schemas in your existing database**:
   ```sql
   CREATE SCHEMA IF NOT EXISTS medicaid_keeper_dev;
   CREATE SCHEMA IF NOT EXISTS medicaid_keeper_test;
   CREATE SCHEMA IF NOT EXISTS medicaid_keeper_prod;
   ```

2. **Set environment variables with schema parameters**:
   ```
   DATABASE_URL_DEV=postgresql://username:password@host/database?schema=medicaid_keeper_dev
   DATABASE_URL_TEST=postgresql://username:password@host/database?schema=medicaid_keeper_test
   DATABASE_URL_PROD=postgresql://username:password@host/database?schema=medicaid_keeper_prod
   ```

## Running Migrations

### Development Environment
```bash
NODE_ENV=development npm run db:push
```

### Test Environment
```bash
NODE_ENV=test npm run db:push
```

### Production Environment
```bash
NODE_ENV=production npm run db:push
```

## Running the Application

### Development Mode (default)
```bash
npm run dev
# Uses DATABASE_URL_DEV or DATABASE_URL
```

### Test Mode
```bash
NODE_ENV=test npm run dev
# Uses DATABASE_URL_TEST or DATABASE_URL
```

### Production Mode
```bash
NODE_ENV=production npm start
# Uses DATABASE_URL_PROD or DATABASE_URL
```

## Testing Strategy

1. **Development Database**: For daily development work
2. **Test Database**: For automated testing (should be wiped/reset regularly)
3. **Production Database**: For live application data

## Security Best Practices

1. **Never commit database URLs to code**
2. **Use different credentials for each environment**
3. **Restrict network access for production database**
4. **Regular backups of production data**
5. **Use connection pooling for production**

## Environment Variables Required

Add these secrets via the Replit Secrets panel:

```
# Development (optional - falls back to DATABASE_URL)
DATABASE_URL_DEV=your_dev_database_url

# Testing (recommended for isolation)
DATABASE_URL_TEST=your_test_database_url

# Production (recommended for security)
DATABASE_URL_PROD=your_production_database_url

# Fallback (current database)
DATABASE_URL=your_current_database_url
```

## Troubleshooting

### Database Connection Issues

1. Check environment variable names are correct
2. Verify database URLs are valid
3. Ensure database exists and is accessible
4. Check firewall/network settings

### Migration Issues

1. Run migrations for correct environment
2. Ensure database schema exists
3. Check user permissions
4. Verify connection string format

### Data Isolation

1. Each environment should have completely separate data
2. Test database can be reset without affecting development
3. Production data should never be used for testing