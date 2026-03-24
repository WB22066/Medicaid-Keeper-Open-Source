import express, { type Request, Response, NextFunction } from "express";
import session from "express-session";
import connectPg from "connect-pg-simple";
import multer from "multer";
import { registerRoutes } from "./routes";
import { setupVite, serveStatic, log } from "./vite";
import { smsService } from "./sms-service";
import { startScheduler } from "./scheduler";
import { sitemapRouter } from "./routes/sitemap";
import { storage } from "./storage";
import { validateRequiredEnv } from "./config-validation";

validateRequiredEnv();

// Production database safety check
if (process.env.NODE_ENV === 'production') {
  const dbUrl = process.env.DATABASE_URL_PROD || process.env.DATABASE_URL || '';
  if (dbUrl.includes('pooler.neon.tech') || dbUrl.includes('aws.neon.tech')) {
    console.warn('\n⚠️  PRODUCTION DATABASE DETECTED');
    console.warn('🔒 Safety reminders:');
    console.warn('   - NEVER run "npm run db:push" in production');
    console.warn('   - Use "npm run db:generate" to create migration files');
    console.warn('   - Always backup before structural changes');
    console.warn('   - Review all migrations before applying\n');
  }
}

const app = express();

// Add CORS headers to allow external testing tools
app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Origin, X-Requested-With, Content-Type, Accept, Authorization');
  
  // Handle preflight requests
  if (req.method === 'OPTIONS') {
    res.sendStatus(200);
  } else {
    next();
  }
});

app.use(express.json());
app.use(express.urlencoded({ extended: false }));

// Multer middleware for multipart/form-data (email webhooks)
const upload = multer();
app.use('/api/email', upload.none()); // Parse multipart data for email endpoints

// Session configuration with PostgreSQL store
const pgSession = connectPg(session);

// Use the same database selection logic as db.ts
function getSessionDatabaseUrl(): string {
  const nodeEnv = process.env.NODE_ENV || 'development';
  
  switch (nodeEnv) {
    case 'production':
      // Production requires explicit DATABASE_URL_PROD (no fallback)
      const prodUrl = process.env.DATABASE_URL_PROD;
      if (!prodUrl) {
        throw new Error(
          'DATABASE_URL_PROD must be explicitly set in production environment for session store.'
        );
      }
      return prodUrl;
    case 'test':
      return process.env.DATABASE_URL_TEST || process.env.DATABASE_URL!;
    default:
      return process.env.DATABASE_URL_DEV || process.env.DATABASE_URL!;
  }
}

app.use(session({
  store: new pgSession({
    conString: getSessionDatabaseUrl(),
    createTableIfMissing: true,
  }),
  secret: process.env.SESSION_SECRET || (() => { console.warn('⚠️  SESSION_SECRET not set - using random secret (sessions will not persist across restarts)'); return require('crypto').randomBytes(32).toString('hex'); })(),
  resave: false,
  saveUninitialized: false,
  cookie: {
    secure: process.env.NODE_ENV === 'production', // Enable secure cookies in production
    httpOnly: true,
    maxAge: 24 * 60 * 60 * 1000, // 24 hours
    sameSite: process.env.NODE_ENV === 'production' ? 'strict' : 'lax'
  }
}));

app.use((req, res, next) => {
  const start = Date.now();
  const path = req.path;
  let capturedJsonResponse: Record<string, any> | undefined = undefined;

  const originalResJson = res.json;
  res.json = function (bodyJson, ...args) {
    capturedJsonResponse = bodyJson;
    return originalResJson.apply(res, [bodyJson, ...args]);
  };

  res.on("finish", () => {
    const duration = Date.now() - start;
    if (path.startsWith("/api")) {
      let logLine = `${req.method} ${path} ${res.statusCode} in ${duration}ms`;
      if (capturedJsonResponse) {
        logLine += ` :: ${JSON.stringify(capturedJsonResponse)}`;
      }

      if (logLine.length > 80) {
        logLine = logLine.slice(0, 79) + "…";
      }

      log(logLine);
    }
  });

  next();
});

const SERVER_START_TIME = Date.now();
console.log(`\n🚀 [STARTUP TIMING] Server startup began at ${new Date().toISOString()}`);

(async () => {
  const asyncStartTime = Date.now();
  console.log(`⏱️  [TIMING] Async IIFE started (+${asyncStartTime - SERVER_START_TIME}ms from server start)`);
  
  // Register SEO routes first (before other routes)
  app.use(sitemapRouter);
  
  const routesStartTime = Date.now();
  const server = await registerRoutes(app);
  console.log(`⏱️  [TIMING] registerRoutes() completed in ${Date.now() - routesStartTime}ms`);

  app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
    const status = err.status || err.statusCode || 500;
    const message = err.message || "Internal Server Error";

    res.status(status).json({ message });
    throw err;
  });

  // importantly only setup vite in development and after
  // setting up all the other routes so the catch-all route
  // doesn't interfere with the other routes
  if (app.get("env") === "development") {
    const viteStartTime = Date.now();
    await setupVite(app, server);
    console.log(`⏱️  [TIMING] setupVite() completed in ${Date.now() - viteStartTime}ms`);
  } else {
    const staticStartTime = Date.now();
    serveStatic(app);
    console.log(`⏱️  [TIMING] serveStatic() completed in ${Date.now() - staticStartTime}ms`);
  }

  // ALWAYS serve the app on the port specified in the environment variable PORT
  // Other ports are firewalled. Default to 5000 if not specified.
  // this serves both the API and the client.
  // It is the only port that is not firewalled.
  const port = parseInt(process.env.PORT || '5000', 10);
  
  const preListenTime = Date.now();
  console.log(`⏱️  [TIMING] About to call server.listen() (+${preListenTime - SERVER_START_TIME}ms from server start)`);
  
  server.listen({
    port,
    host: "0.0.0.0",
    reusePort: true,
  }, async () => {
    const listenCallbackTime = Date.now();
    log(`serving on port ${port}`);
    console.log(`⏱️  [TIMING] server.listen() callback fired (+${listenCallbackTime - SERVER_START_TIME}ms from server start)`);
    console.log(`⏱️  [TIMING] Server is now accepting HTTP requests - health checks can now succeed`);
    
    // Initialize SMS service after server starts
    try {
      const smsStartTime = Date.now();
      await smsService.initializeProviders();
      const { initSmppProvider } = await import('./sms-service');
      await initSmppProvider();
      const providers = smsService.getAvailableProviders();
      console.log(`⏱️  [TIMING] SMS initialization completed in ${Date.now() - smsStartTime}ms`);
      if (providers.length > 0) {
        log(`📱 SMS providers initialized: ${providers.join(', ')}`);
      } else {
        log(`📱 No SMS providers configured`);
      }
    } catch (error) {
      log(`❌ SMS service initialization failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
    
    // Refresh monthly_compliance_history VIEW from latest SQL (for deployments)
    try {
      const viewStartTime = Date.now();
      await storage.ensureMonthlyComplianceViewExists();
      console.log(`⏱️  [TIMING] ensureMonthlyComplianceViewExists() total time: ${Date.now() - viewStartTime}ms`);
      log('✅ Monthly compliance VIEW initialized');
    } catch (error) {
      log(`❌ Monthly compliance VIEW initialization failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
    
    // Initialize DEFAULT alert rules if they don't exist
    try {
      const rulesStartTime = Date.now();
      await storage.ensureDefaultRulesExist();
      console.log(`⏱️  [TIMING] ensureDefaultRulesExist() completed in ${Date.now() - rulesStartTime}ms`);
      log('✅ Alert rules initialized');
    } catch (error) {
      log(`❌ Alert rules initialization failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
    
    // Initialize DEFAULT redetermination config if it doesn't exist
    try {
      const configStartTime = Date.now();
      await storage.ensureDefaultRedeterminationConfigExists();
      console.log(`⏱️  [TIMING] ensureDefaultRedeterminationConfigExists() completed in ${Date.now() - configStartTime}ms`);
      log('✅ Redetermination config initialized');
    } catch (error) {
      log(`❌ Redetermination config initialization failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
    
    // Ensure redetermination trigger exists (auto-sets next_redetermination_due on user insert)
    try {
      const triggerStartTime = Date.now();
      await storage.ensureRedeterminationTriggerExists();
      console.log(`⏱️  [TIMING] ensureRedeterminationTriggerExists() completed in ${Date.now() - triggerStartTime}ms`);
      log('✅ Redetermination trigger initialized');
    } catch (error) {
      log(`❌ Redetermination trigger initialization failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
    
    // Start the scheduler for daily status updates
    try {
      const schedulerStartTime = Date.now();
      startScheduler();
      console.log(`⏱️  [TIMING] startScheduler() completed in ${Date.now() - schedulerStartTime}ms`);
      log('⏰ Scheduler initialized for daily status updates');
    } catch (error) {
      log(`❌ Scheduler initialization failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
    
    const totalStartupTime = Date.now() - SERVER_START_TIME;
    console.log(`\n🎉 [STARTUP TIMING] TOTAL STARTUP TIME: ${totalStartupTime}ms (${(totalStartupTime/1000).toFixed(2)}s)`);
    console.log(`   Server ready at ${new Date().toISOString()}\n`);
  });
})();
