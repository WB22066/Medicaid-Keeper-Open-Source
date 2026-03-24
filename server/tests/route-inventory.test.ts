import { describe, it, expect, vi, beforeAll } from "vitest";

vi.mock("../db", () => ({
  db: {},
  pool: { query: vi.fn(), end: vi.fn() },
}));

vi.mock("../storage", () => {
  const handler: ProxyHandler<object> = {
    get: () => vi.fn().mockResolvedValue(null),
  };
  return { storage: new Proxy({}, handler) };
});

vi.mock("../storage/case-manager-storage", () => {
  const handler: ProxyHandler<object> = {
    get: () => vi.fn().mockResolvedValue(null),
  };
  return { caseManagerStorage: new Proxy({}, handler) };
});

vi.mock("../replitAuth", () => ({
  setupAuth: vi.fn(),
  isAuthenticated: vi.fn((_req: any, _res: any, next: any) => next()),
}));

vi.mock("../middleware-hybrid", () => ({
  requireHybridAuth: vi.fn((_req: any, _res: any, next: any) => next()),
  requireHybridAdmin: vi.fn((_req: any, _res: any, next: any) => next()),
  requireStatePortalAccess: vi.fn((_req: any, _res: any, next: any) => next()),
}));

vi.mock("../auth-jwt", () => ({
  verifyToken: vi.fn(),
  generateToken: vi.fn(),
  generateRefreshToken: vi.fn().mockReturnValue("mock-refresh-token"),
  requireJWTAuth: vi.fn((_req: any, _res: any, next: any) => next()),
  revokeRefreshToken: vi.fn(),
}));

vi.mock("../sendgrid", () => ({
  sendEmail: vi.fn(),
  generatePasswordResetEmail: vi.fn(),
  generateAdminNotificationEmail: vi.fn(),
  generateEmailVerificationEmail: vi.fn(),
  generateExemptionStatusEmail: vi.fn(),
  generateExemptionNoteEmail: vi.fn(),
  generateCaseWorkerInvitationEmail: vi.fn(),
}));

vi.mock("../sms-service", () => ({
  smsService: { send: vi.fn(), sendSms: vi.fn() },
}));

vi.mock("../email-service", () => ({
  handleEmailWebhook: vi.fn(),
  processInboundEmail: vi.fn(),
}));

vi.mock("../aws-s3", () => ({
  getAWSStorageService: vi.fn().mockReturnValue(null),
  AWSStorageService: vi.fn(),
}));

vi.mock("../document-parser", () => ({
  parseDocument: vi.fn(),
  getAWSRegion: vi.fn().mockReturnValue("us-east-1"),
}));

vi.mock("../mms-processor", () => ({
  mmsProcessor: { processMedia: vi.fn() },
}));

vi.mock("../fraud-detector", () => ({
  analyzeFraudRisk: vi.fn(),
}));

vi.mock("../alert-job-processor", () => ({
  processAlertJobs: vi.fn(),
}));

vi.mock("../alert-detector", () => ({
  analyzeAlertRisk: vi.fn(),
}));

vi.mock("../google-address-validation.js", () => ({
  createGoogleValidator: vi.fn().mockReturnValue({
    validate: vi.fn(),
  }),
  default: vi.fn().mockReturnValue({
    validate: vi.fn(),
  }),
}));

vi.mock("../serverless", () => ({
  isServerless: vi.fn().mockReturnValue(false),
}));

vi.mock("@aws-sdk/client-s3", () => ({
  S3Client: vi.fn(),
  PutObjectCommand: vi.fn(),
  GetObjectCommand: vi.fn(),
}));

vi.mock("@aws-sdk/s3-request-presigner", () => ({
  getSignedUrl: vi.fn(),
}));

vi.mock("twilio", () => {
  const MessagingResponse = vi.fn().mockImplementation(() => ({
    message: vi.fn(),
    toString: vi.fn().mockReturnValue("<Response></Response>"),
  }));
  const VoiceResponse = vi.fn().mockImplementation(() => ({
    say: vi.fn(),
    gather: vi.fn(),
    toString: vi.fn().mockReturnValue("<Response></Response>"),
  }));
  const fn = vi.fn().mockReturnValue({
    messages: { create: vi.fn() },
    calls: { create: vi.fn() },
  });
  (fn as any).twiml = { MessagingResponse, VoiceResponse };
  return { default: fn };
});

vi.mock("nodemailer", () => ({
  default: { createTransport: vi.fn().mockReturnValue({ sendMail: vi.fn() }) },
  createTransport: vi.fn().mockReturnValue({ sendMail: vi.fn() }),
}));

vi.mock("pdfkit", () => {
  return {
    default: vi.fn().mockImplementation(() => ({
      pipe: vi.fn(),
      fontSize: vi.fn().mockReturnThis(),
      text: vi.fn().mockReturnThis(),
      moveDown: vi.fn().mockReturnThis(),
      end: vi.fn(),
      on: vi.fn(),
    })),
  };
});

import express from "express";
import { extractRouteInventory } from "./helpers/route-inventory";

describe("Route Inventory Snapshot", () => {
  let routeInventory: string[];

  beforeAll(async () => {
    const app = express();
    app.use(express.json());

    const { registerRoutes } = await import("../routes");
    await registerRoutes(app);

    routeInventory = extractRouteInventory(app);
  }, 30000);

  it("should match the known route inventory snapshot", () => {
    expect(routeInventory.length).toBeGreaterThan(0);
    expect(routeInventory).toMatchSnapshot();
  });

  it("should include critical API routes", () => {
    const routes = new Set(routeInventory);

    const criticalRoutes = [
      "POST /api/register",
      "POST /api/login",
      "GET /api/user",
    ];

    for (const route of criticalRoutes) {
      expect(routes.has(route)).toBe(true);
    }
  });

  it("should have a known number of duplicate routes", () => {
    const seen = new Map<string, number>();
    for (const route of routeInventory) {
      seen.set(route, (seen.get(route) || 0) + 1);
    }
    const duplicates = [...seen.entries()]
      .filter(([, count]) => count > 1)
      .map(([route, count]) => `${route} (x${count})`);

    expect(duplicates).toMatchSnapshot();
  });
});
