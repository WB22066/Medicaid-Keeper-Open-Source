import { z } from "zod";

function getRequiredDbVar(): "DATABASE_URL_DEV" | "DATABASE_URL_PROD" {
  const nodeEnv = process.env.NODE_ENV || "development";
  return nodeEnv === "production" ? "DATABASE_URL_PROD" : "DATABASE_URL_DEV";
}

const OPTIONAL_SERVICES: Record<string, { vars: string[]; requireAll: boolean }> = {
  Twilio: {
    vars: ["TWILIO_ACCOUNT_SID", "TWILIO_AUTH_TOKEN", "TWILIO_PHONE_NUMBER"],
    requireAll: true,
  },
  OpenAI: { vars: ["OPENAI_API_KEY"], requireAll: true },
  "AWS S3": {
    vars: ["AWS_ACCESS_KEY_ID", "AWS_SECRET_ACCESS_KEY"],
    requireAll: true,
  },
  SendGrid: { vars: ["SENDGRID_API_KEY"], requireAll: true },
  SMTP: { vars: ["SMTP_HOST"], requireAll: true },
  Google: {
    vars: ["GOOGLE_API_KEY", "GOOGLE_TRANSLATION_API_KEY"],
    requireAll: false,
  },
};

export function getConfigStatus(): {
  missingRequired: string[];
  requiredDbVar: "DATABASE_URL_DEV" | "DATABASE_URL_PROD";
  configuredOptional: Record<string, boolean>;
} {
  const requiredDbVar = getRequiredDbVar();
  const requiredVars = [requiredDbVar, "SESSION_SECRET"] as const;

  const missingRequired: string[] = [];
  for (const key of requiredVars) {
    if (!process.env[key] || process.env[key]!.trim() === "") {
      missingRequired.push(key);
    }
  }

  const configuredOptional: Record<string, boolean> = {};
  for (const [service, { vars, requireAll }] of Object.entries(OPTIONAL_SERVICES)) {
    const check = (v: string) => !!process.env[v] && process.env[v]!.trim() !== "";
    configuredOptional[service] = requireAll ? vars.every(check) : vars.some(check);
  }

  return { missingRequired, requiredDbVar, configuredOptional };
}

export function validateRequiredEnv(): void {
  const nodeEnv = process.env.NODE_ENV || "development";
  if (nodeEnv === "production") {
    return;
  }

  const { missingRequired, configuredOptional } = getConfigStatus();

  if (missingRequired.length > 0) {
    console.warn("\n⚠️  Missing required env vars:");
    for (const key of missingRequired) {
      console.warn(`   - ${key}`);
    }
    console.warn("   See .env.example for the full list.\n");
  }

  const configured = Object.entries(configuredOptional)
    .filter(([, v]) => v)
    .map(([k]) => k);
  const notConfigured = Object.entries(configuredOptional)
    .filter(([, v]) => !v)
    .map(([k]) => k);

  if (configured.length > 0) {
    console.log(`✅ Optional services configured: ${configured.join(", ")}`);
  }
  if (notConfigured.length > 0) {
    console.log(
      `ℹ️  Optional services not configured (features disabled): ${notConfigured.join(", ")}`
    );
  }
}
