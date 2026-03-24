import express, { type Express, Request } from "express";
import { createServer, type Server } from "http";
import multer from "multer";
import { storage } from "./storage";
import addressRoutes from "./routes-address.js";
import { setupAuth } from "./replitAuth";
import { requireHybridAdmin, requireStatePortalAccess } from './middleware-hybrid';
import { registerAttachmentRoutes } from "./routes-attachments";
import { registerAlertDetectionRoutes } from "./routes-alert-detection";
import { registerUserApiRoutes } from "./routes/user-api-routes";
import { registerDebugApiRoutes } from "./routes/debug-api-routes";
import { registerWebhookApiRoutes } from "./routes/webhook-api-routes";
import { registerAttachmentApiRoutes } from "./routes/attachment-api-routes";
import { registerReportApiRoutes } from "./routes/report-api-routes";
import { registerUserExportApiRoutes } from "./routes/user-export-api-routes";
import { registerAdminExportRedeterminationApiRoutes } from "./routes/admin-export-redetermination-api-routes";
import { registerAdminExportEnrolleeApiRoutes } from "./routes/admin-export-enrollee-api-routes";
import { registerBatchImportRoutes } from "./routes/batch-import-api-routes";
import { registerAuthApiRoutes } from "./routes/auth-api-routes";
import { registerMobileAuthRoutes } from "./routes/mobile-auth-routes";
import { registerMobileApiRoutes } from "./routes/mobile-api-routes";
import { registerAdminApiRoutes } from "./routes/admin-api-routes";
import { registerTemplateApiRoutes } from "./routes/template-api-routes";
import { setupUserRoutes } from "./routes/user-routes";
import { setupActivityRoutes } from "./routes/activity-routes";
import { setupExemptionRoutes } from "./routes/exemption-routes";
import { setupRedeterminationRoutes } from "./routes/redetermination-routes";
import { setupStateDashboardRoutes } from "./routes/state-dashboard-routes";
import { setupDashboardRoutes } from "./routes/dashboard-routes";
import { setupExemptionNotesRoutes } from "./routes/exemption-notes-routes";
import { setupCaseWorkerRoutes } from "./routes/case-worker-routes";
import { registerCMDocumentIntakeRoutes } from "./routes/cm-document-intake-routes";
import { registerExternalApiRoutes } from "./routes/external-api-routes";
import { registerVoiceRoutes } from "./routes/voice-routes";
import { registerStateAIConfigRoutes } from "./routes/state-ai-config-routes";
import { registerAnalyticsRoutes } from "./routes/analytics-routes";
import { registerRedeterminationAnalyticsRoutes } from "./routes/redetermination-analytics-routes";
import { registerUtilityRoutes } from "./routes/utility-routes";
import { registerSetupRoutes } from "./routes/setup-routes";

declare module 'express-session' {
  interface SessionData {
    userId?: string;
  }
}

const requireAuth = async (req: Request, res: any, next: any) => {
  if (!req.session.userId) {
    return res.status(401).json({ message: "Authentication required" });
  }

  try {
    const user = await storage.getUser(req.session.userId);
    if (!user) {
      return res.status(401).json({ message: "Authentication required" });
    }

    if (!user.emailVerified) {
      return res.status(403).json({
        message: "Your email address has not been verified. Please check your inbox and click the verification link to activate your account.",
        emailNotVerified: true,
        email: user.email
      });
    }

    next();
  } catch (error) {
    res.status(500).json({ message: "Authentication verification failed" });
  }
};

const requireAdmin = async (req: Request, res: any, next: any) => {
  if (!req.session.userId) {
    return res.status(401).json({ message: "Authentication required" });
  }

  try {
    const user = await storage.getUser(req.session.userId);
    if (!user || !user.isAdmin) {
      return res.status(403).json({ message: "Admin access required" });
    }
    next();
  } catch (error) {
    res.status(500).json({ message: "Failed to verify admin status" });
  }
};

const requireAdminOrStatePortal = async (req: Request, res: any, next: any) => {
  if (!req.session.userId) {
    return res.status(401).json({ message: "Authentication required" });
  }

  try {
    const user = await storage.getUser(req.session.userId);
    if (!user || (!user.isAdmin && user.userRole !== 'state_portal' && user.userRole !== 'case_worker')) {
      return res.status(403).json({ message: "Admin or state portal access required" });
    }
    next();
  } catch (error) {
    res.status(500).json({ message: "Failed to verify admin status" });
  }
};

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 10 * 1024 * 1024,
  }
});

export async function registerRoutes(app: Express): Promise<Server> {
  if (process.env.REPL_ID && process.env.REPLIT_DOMAINS) {
    await setupAuth(app);
  }

  app.use('/api/*', (req, res, next) => {
    next();
  });

  app.use('/uploads', express.static('uploads'));

  registerSetupRoutes(app, { requireAuth, requireAdmin });
  registerUtilityRoutes(app, { requireAuth, requireAdmin });

  setupUserRoutes(app, storage, requireAuth);
  setupActivityRoutes(app, storage, requireAuth, upload);
  setupDashboardRoutes(app, storage, requireAuth, requireStatePortalAccess);
  setupExemptionNotesRoutes(app, storage, requireAuth);
  setupCaseWorkerRoutes(app, storage, requireStatePortalAccess);
  registerCMDocumentIntakeRoutes(app, requireStatePortalAccess);

  app.use('/api/address', addressRoutes);

  registerAttachmentRoutes(app);
  registerVoiceRoutes(app);
  registerAlertDetectionRoutes(app);
  registerUserApiRoutes(app, storage, requireAuth);
  registerDebugApiRoutes(app, storage, requireAuth, requireAdmin, requireStatePortalAccess);
  registerWebhookApiRoutes(app, storage, requireAuth, requireHybridAdmin);
  registerAttachmentApiRoutes(app, storage, requireAuth);
  registerReportApiRoutes(app, storage, requireAuth);
  registerUserExportApiRoutes(app, storage, requireAuth);
  registerAdminExportRedeterminationApiRoutes(app, storage, requireStatePortalAccess);
  registerAdminExportEnrolleeApiRoutes(app, storage, requireStatePortalAccess);
  registerBatchImportRoutes(app, storage, requireStatePortalAccess, upload);
  registerAuthApiRoutes(app, storage, requireAuth);
  registerMobileAuthRoutes(app, storage);
  registerMobileApiRoutes(app, storage);
  registerAdminApiRoutes(app, storage, requireAuth, requireAdmin, requireAdminOrStatePortal, requireStatePortalAccess);
  registerTemplateApiRoutes(app, storage, requireAuth, requireAdminOrStatePortal);
  setupExemptionRoutes(app, storage, requireAuth, upload);
  registerAnalyticsRoutes(app, storage, requireAuth);
  registerRedeterminationAnalyticsRoutes(app, storage, requireAuth);
  setupRedeterminationRoutes(app, storage, requireAuth, requireAdmin, requireStatePortalAccess, upload);
  setupStateDashboardRoutes(app, storage, requireAuth, requireStatePortalAccess);
  registerExternalApiRoutes(app);
  registerStateAIConfigRoutes(app, requireAuth, requireStatePortalAccess);

  app.use('/api/*', (req, res) => {
    console.log(`Unmatched API route: ${req.method} ${req.path}`);
    res.status(404).json({
      error: 'API endpoint not found',
      path: req.path,
      method: req.method,
      timestamp: new Date().toISOString(),
      environment: process.env.NODE_ENV || 'unknown'
    });
  });

  const httpServer = createServer(app);
  return httpServer;
}
