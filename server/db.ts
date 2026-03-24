import { Pool, neonConfig } from '@neondatabase/serverless';
import { drizzle } from 'drizzle-orm/neon-serverless';
import ws from "ws";
import * as schema from "@shared/schema";
import { isServerless } from './serverless';

// Configure WebSocket for non-serverless environments only
if (!isServerless()) {
  neonConfig.webSocketConstructor = ws;
}

// Determine which database URL to use based on environment
function getDatabaseUrl(): string {
  const nodeEnv = process.env.NODE_ENV || 'development';
  
  // Priority order for database selection:
  // 1. Environment-specific DATABASE_URL (e.g., DATABASE_URL_TEST, DATABASE_URL_PROD)
  // 2. Default DATABASE_URL
  let databaseUrl: string | undefined;
  
  switch (nodeEnv) {
    case 'test':
      databaseUrl = process.env.DATABASE_URL_TEST || process.env.DATABASE_URL;
      break;
    case 'production':
      // Production requires explicit DATABASE_URL_PROD (no fallback to DATABASE_URL)
      databaseUrl = process.env.DATABASE_URL_PROD;
      if (!databaseUrl) {
        throw new Error(
          'DATABASE_URL_PROD must be explicitly set in production environment. ' +
          'This prevents accidentally using development database in production.'
        );
      }
      break;
    case 'development':
    default:
      databaseUrl = process.env.DATABASE_URL_DEV || process.env.DATABASE_URL;
      break;
  }

  if (!databaseUrl) {
    throw new Error(
      `DATABASE_URL must be set for environment: ${nodeEnv}. ` +
      `Please set DATABASE_URL_${nodeEnv.toUpperCase()} or DATABASE_URL.`
    );
  }

  console.log(`🗄️  Using ${nodeEnv} database: ${databaseUrl.split('@')[1]?.split('/')[0] || 'database'}`);
  
  return databaseUrl;
}

// Create optimized connection for serverless or traditional deployment
export const pool = new Pool({ 
  connectionString: getDatabaseUrl(),
  // Serverless optimizations
  ...(isServerless() && {
    connectionTimeoutMillis: 5000,
    idleTimeoutMillis: 30000,
    max: 1, // Single connection for serverless
  })
});

// Ensure search_path is set on every new connection from the pool.
// Neon's pooler (PgBouncer) does not support startup-parameter overrides,
// so we set it here at the client level instead.
pool.on('connect', (client) => {
  client.query('SET search_path TO public').catch(() => {});
});

export const db = drizzle({ client: pool, schema });