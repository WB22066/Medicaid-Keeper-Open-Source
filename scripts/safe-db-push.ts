#!/usr/bin/env tsx
/**
 * Safe Database Push Wrapper
 * 
 * Prevents destructive db:push commands in production environments.
 * Checks both NODE_ENV and actual DATABASE_URL patterns.
 * Use db:generate for production migrations instead.
 */

const isProduction = process.env.NODE_ENV === 'production';
const allowDangerous = process.env.ALLOW_DANGEROUS_DB_PUSH === 'true';

// Check database URL for production patterns (defense in depth)
const dbUrl = process.env.DATABASE_URL_PROD || process.env.DATABASE_URL || '';
const isProdDatabase = dbUrl.includes('pooler.neon.tech') || 
                       dbUrl.includes('aws.neon.tech') ||
                       dbUrl.toLowerCase().includes('prod');

function blockWithError(reason: string) {
  console.error('\n❌ BLOCKED: drizzle-kit push detected', reason, '\n');
  console.error('⚠️  This command can cause DATA LOSS by dropping and recreating tables.\n');
  console.error('📋 Safe workflow for production schema changes:');
  console.error('   1. Run: bash scripts/db-generate.sh');
  console.error('   2. Review the generated SQL migration in ./migrations/');
  console.error('   3. Test the migration in a staging environment');
  console.error('   4. Apply migrations manually during a maintenance window\n');
  console.error('💡 If you absolutely must push (NOT RECOMMENDED):');
  console.error('   ALLOW_DANGEROUS_DB_PUSH=true tsx scripts/safe-db-push.ts\n');
  process.exit(1);
}

// Block if NODE_ENV=production
if (isProduction && !allowDangerous) {
  blockWithError('production NODE_ENV');
}

// Block if database URL looks like production (even if NODE_ENV is not set correctly)
if (isProdDatabase && !allowDangerous) {
  blockWithError('production database URL detected');
}

if (!isProduction && !isProdDatabase) {
  console.warn('\n⚠️  WARNING: Running db:push in', process.env.NODE_ENV || 'development');
  console.warn('This may DROP tables and DELETE data if schema changes are detected.');
  console.warn('All S3 files will remain but database records will be lost.\n');
}

// If we get here, run the actual drizzle-kit push
import { execSync } from 'child_process';

try {
  execSync('drizzle-kit push', { stdio: 'inherit' });
} catch (error) {
  process.exit(1);
}
