import { Pool } from '@neondatabase/serverless';
import { drizzle } from 'drizzle-orm/neon-serverless';
import * as schema from '@shared/schema';

// Serverless-compatible database connection
let globalPool: Pool | undefined;
let globalDb: ReturnType<typeof drizzle> | undefined;

export function getServerlessDb() {
  if (!process.env.DATABASE_URL) {
    throw new Error('DATABASE_URL is required for serverless deployment');
  }

  // Reuse existing connection in serverless environments
  if (globalDb && globalPool) {
    return globalDb;
  }

  // Create new connection pool for serverless
  globalPool = new Pool({ 
    connectionString: process.env.DATABASE_URL,
    // Optimize for serverless - shorter timeouts, fewer connections
    connectionTimeoutMillis: 5000,
    idleTimeoutMillis: 30000,
    max: 1, // Single connection for serverless
  });

  globalDb = drizzle(globalPool, { schema });
  return globalDb;
}

// Serverless-compatible session configuration
export const serverlessSessionConfig = {
  secret: process.env.SESSION_SECRET || 'medicaid-keeper-serverless-secret',
  resave: false,
  saveUninitialized: false,
  cookie: {
    secure: process.env.NODE_ENV === 'production',
    httpOnly: true,
    maxAge: 24 * 60 * 60 * 1000, // 24 hours
    sameSite: 'lax' as const,
  },
};

// JWT-based authentication for serverless (alternative to sessions)
export interface JWTPayload {
  userId: string;
  email: string;
  isAdmin: boolean;
  iat: number;
  exp: number;
}

// Environment detection
export const isServerless = () => {
  return !!(
    process.env.VERCEL ||
    process.env.NETLIFY ||
    process.env.AWS_LAMBDA_FUNCTION_NAME ||
    process.env.SERVERLESS
  );
};

// Connection cleanup for serverless
export async function cleanupServerlessConnections() {
  if (globalPool) {
    try {
      await globalPool.end();
      globalPool = undefined;
      globalDb = undefined;
    } catch (error) {
      console.warn('Error cleaning up database connections:', error);
    }
  }
}