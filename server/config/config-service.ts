import { db } from '../db';
import { setupConfig } from '@shared/schema';
import { eq } from 'drizzle-orm';

interface ConfigDefinition {
  envVar?: string;
  defaultValue: string;
  category: string;
  description: string;
}

const CONFIG_DEFINITIONS: Record<string, ConfigDefinition> = {
  // Branding
  app_name: { envVar: 'APP_NAME', defaultValue: 'MedicaidKeeper', category: 'branding', description: 'Application display name' },
  app_url: { envVar: 'APP_URL', defaultValue: '', category: 'branding', description: 'Base URL for links in emails and SMS' },
  app_phone_number: { envVar: 'APP_PHONE_NUMBER', defaultValue: '', category: 'branding', description: 'Phone number displayed in UI' },
  app_demo_booking_url: { envVar: 'APP_DEMO_BOOKING_URL', defaultValue: '', category: 'branding', description: 'Demo booking/Calendly link' },

  // Email Addresses
  app_from_email: { envVar: 'APP_FROM_EMAIL', defaultValue: '', category: 'email', description: 'Default "From" email address' },
  app_admin_email: { envVar: 'APP_ADMIN_EMAIL', defaultValue: '', category: 'email', description: 'Admin notification recipient email' },
  app_noreply_email: { envVar: 'APP_NOREPLY_EMAIL', defaultValue: '', category: 'email', description: '"From" address for automated batch emails' },
  app_contact_email: { envVar: 'APP_CONTACT_EMAIL', defaultValue: '', category: 'email', description: 'Public contact email shown on site and login page' },
  app_default_admin_email: { envVar: 'APP_DEFAULT_ADMIN_EMAIL', defaultValue: '', category: 'email', description: 'Default admin account email' },
  app_activity_email: { envVar: 'APP_ACTIVITY_EMAIL', defaultValue: '', category: 'email', description: 'Email address for logging activities via email' },

  // SMTP / Gmail (non-sensitive fields only)
  gmail_email: { envVar: 'GMAIL_EMAIL', defaultValue: '', category: 'smtp', description: 'Gmail address for sending emails' },
  outlook_email: { envVar: 'OUTLOOK_EMAIL', defaultValue: '', category: 'smtp', description: 'Outlook email address for sending' },
  smtp_host: { envVar: 'SMTP_HOST', defaultValue: '', category: 'smtp', description: 'Custom SMTP server hostname' },
  smtp_port: { envVar: 'SMTP_PORT', defaultValue: '587', category: 'smtp', description: 'Custom SMTP server port' },
  smtp_secure: { envVar: 'SMTP_SECURE', defaultValue: 'false', category: 'smtp', description: 'Use TLS for SMTP (true/false)' },
  smtp_user: { envVar: 'SMTP_USER', defaultValue: '', category: 'smtp', description: 'Custom SMTP username' },

  // Twilio (SMS & Voice) — non-sensitive only
  twilio_phone_number: { envVar: 'TWILIO_PHONE_NUMBER', defaultValue: '', category: 'twilio', description: 'Twilio phone number for SMS/Voice' },

  // VoIP.ms — non-sensitive only
  voipms_username: { envVar: 'VOIPMS_USERNAME', defaultValue: '', category: 'twilio', description: 'VoIP.ms API username' },
  voipms_did: { envVar: 'VOIPMS_DID', defaultValue: '', category: 'twilio', description: 'VoIP.ms DID number' },

  // AWS S3 — non-sensitive only
  aws_region: { envVar: 'AWS_REGION', defaultValue: 'us-east-2', category: 'aws', description: 'AWS region for S3 and other services' },
  aws_s3_bucket: { envVar: 'AWS_S3_BUCKET', defaultValue: '', category: 'aws', description: 'Default S3 bucket name' },
  aws_s3_bucket_dev: { envVar: 'AWS_S3_BUCKET_DEV', defaultValue: '', category: 'aws', description: 'S3 bucket for development environment' },
  aws_s3_bucket_prod: { envVar: 'AWS_S3_BUCKET_PROD', defaultValue: '', category: 'aws', description: 'S3 bucket for production environment' },
  aws_s3_bucket_test: { envVar: 'AWS_S3_BUCKET_TEST', defaultValue: '', category: 'aws', description: 'S3 bucket for test environment' },

  // Auth / Security — non-sensitive only
  jwt_expiry: { envVar: 'JWT_EXPIRY', defaultValue: '7d', category: 'security', description: 'JWT token expiration (e.g., 7d, 24h)' },

  // SMPP Enterprise Messaging — non-sensitive only
  smpp_host: { envVar: 'SMPP_HOST', defaultValue: '', category: 'smpp', description: 'SMPP gateway hostname' },
  smpp_port: { envVar: 'SMPP_PORT', defaultValue: '2775', category: 'smpp', description: 'SMPP gateway port' },
  smpp_system_id: { envVar: 'SMPP_SYSTEM_ID', defaultValue: '', category: 'smpp', description: 'SMPP system ID (username)' },
  smpp_system_type: { envVar: 'SMPP_SYSTEM_TYPE', defaultValue: '', category: 'smpp', description: 'SMPP system type' },
  smpp_interface_version: { envVar: 'SMPP_INTERFACE_VERSION', defaultValue: '52', category: 'smpp', description: 'SMPP interface version (default: 52)' },
  smpp_addr_ton: { envVar: 'SMPP_ADDR_TON', defaultValue: '1', category: 'smpp', description: 'SMPP address type of number (default: 1)' },
  smpp_addr_npi: { envVar: 'SMPP_ADDR_NPI', defaultValue: '1', category: 'smpp', description: 'SMPP address numbering plan (default: 1)' },
  smpp_address_range: { envVar: 'SMPP_ADDRESS_RANGE', defaultValue: '', category: 'smpp', description: 'SMPP address range filter' },
  smpp_default_from: { envVar: 'SMPP_DEFAULT_FROM', defaultValue: '', category: 'smpp', description: 'SMPP default sender number' },

  // System
  setup_complete: { defaultValue: 'false', category: 'system', description: 'Whether initial setup has been completed' },
};

const ENV_ONLY_SECRETS: Record<string, { envVar: string; category: string; description: string }> = {
  gmail_app_password: { envVar: 'GMAIL_APP_PASSWORD', category: 'smtp', description: 'Gmail app-specific password' },
  sendgrid_api_key: { envVar: 'SENDGRID_API_KEY', category: 'smtp', description: 'SendGrid API key for email delivery' },
  outlook_password: { envVar: 'OUTLOOK_PASSWORD', category: 'smtp', description: 'Outlook email password' },
  smtp_pass: { envVar: 'SMTP_PASS', category: 'smtp', description: 'Custom SMTP password' },
  twilio_account_sid: { envVar: 'TWILIO_ACCOUNT_SID', category: 'twilio', description: 'Twilio Account SID' },
  twilio_auth_token: { envVar: 'TWILIO_AUTH_TOKEN', category: 'twilio', description: 'Twilio Auth Token' },
  voipms_password: { envVar: 'VOIPMS_PASSWORD', category: 'twilio', description: 'VoIP.ms API password' },
  aws_access_key_id: { envVar: 'AWS_ACCESS_KEY_ID', category: 'aws', description: 'AWS access key ID' },
  aws_secret_access_key: { envVar: 'AWS_SECRET_ACCESS_KEY', category: 'aws', description: 'AWS secret access key' },
  openai_api_key: { envVar: 'OPENAI_API_KEY', category: 'ai', description: 'OpenAI API key for GPT and Vision' },
  google_api_key: { envVar: 'GOOGLE_API_KEY', category: 'google', description: 'Google API key (address validation, Gemini)' },
  google_gemini_api_key: { envVar: 'GOOGLE_GEMINI_API_KEY', category: 'google', description: 'Google Gemini API key (if separate from main)' },
  google_translation_api_key: { envVar: 'GOOGLE_TRANSLATION_API_KEY', category: 'google', description: 'Google Cloud Translation API key' },
  anthropic_api_key: { envVar: 'ANTHROPIC_API_KEY', category: 'ai', description: 'Anthropic API key for Claude models' },
  session_secret: { envVar: 'SESSION_SECRET', category: 'security', description: 'Session encryption secret (auto-generated if empty)' },
  jwt_secret: { envVar: 'JWT_SECRET', category: 'security', description: 'JWT signing secret (auto-generated if empty)' },
  encryption_master_key: { envVar: 'ENCRYPTION_MASTER_KEY', category: 'security', description: 'Master key for data encryption' },
  smpp_password: { envVar: 'SMPP_PASSWORD', category: 'smpp', description: 'SMPP password' },
};

class ConfigService {
  private cache: Map<string, string> = new Map();
  private cacheTimestamp: number = 0;
  private readonly CACHE_TTL_MS = 30000; // 30 seconds
  private loading: Promise<void> | null = null;

  private isCacheValid(): boolean {
    return this.cache.size > 0 && (Date.now() - this.cacheTimestamp) < this.CACHE_TTL_MS;
  }

  private async loadFromDb(): Promise<Map<string, string>> {
    try {
      const rows = await db.select().from(setupConfig);
      const map = new Map<string, string>();
      for (const row of rows) {
        map.set(row.key, row.value);
      }
      return map;
    } catch (error) {
      console.warn('⚠️  Could not read setup_config table:', (error as Error).message);
      return new Map();
    }
  }

  private async ensureCache(): Promise<void> {
    if (this.isCacheValid()) return;
    if (this.loading) {
      await this.loading;
      return;
    }
    this.loading = this.loadFromDb().then(map => {
      this.cache = map;
      this.cacheTimestamp = Date.now();
      this.loading = null;
    }).catch(() => {
      this.loading = null;
    });
    await this.loading;
  }

  async get(key: string): Promise<string> {
    const envOnly = ENV_ONLY_SECRETS[key];
    if (envOnly) {
      return process.env[envOnly.envVar] || '';
    }

    await this.ensureCache();

    const dbValue = this.cache.get(key);
    if (dbValue !== undefined && dbValue !== '') {
      return dbValue;
    }

    const def = CONFIG_DEFINITIONS[key];
    if (def?.envVar) {
      const envValue = process.env[def.envVar];
      if (envValue !== undefined && envValue !== '') {
        return envValue;
      }
    }

    return def?.defaultValue ?? '';
  }

  async getAll(): Promise<Record<string, { value: string; source: 'database' | 'environment' | 'default'; description: string; category: string }>> {
    await this.ensureCache();
    const result: Record<string, { value: string; source: 'database' | 'environment' | 'default'; description: string; category: string }> = {};

    for (const [key, def] of Object.entries(CONFIG_DEFINITIONS)) {
      if (key === 'setup_complete') continue;

      const dbValue = this.cache.get(key);
      if (dbValue !== undefined && dbValue !== '') {
        result[key] = {
          value: dbValue,
          source: 'database',
          description: def.description,
          category: def.category,
        };
        continue;
      }

      if (def.envVar) {
        const envValue = process.env[def.envVar];
        if (envValue !== undefined && envValue !== '') {
          result[key] = {
            value: envValue,
            source: 'environment',
            description: def.description,
            category: def.category,
          };
          continue;
        }
      }

      result[key] = {
        value: def.defaultValue,
        source: 'default',
        description: def.description,
        category: def.category,
      };
    }

    return result;
  }

  getEnvOnlySecrets(): Record<string, { envVar: string; category: string; description: string; isSet: boolean }> {
    const result: Record<string, { envVar: string; category: string; description: string; isSet: boolean }> = {};
    for (const [key, def] of Object.entries(ENV_ONLY_SECRETS)) {
      result[key] = {
        ...def,
        isSet: !!(process.env[def.envVar]),
      };
    }
    return result;
  }

  async set(key: string, value: string): Promise<void> {
    if (ENV_ONLY_SECRETS[key]) {
      throw new Error(`"${key}" is a sensitive secret and cannot be stored in the database. Configure it via environment variables.`);
    }

    const def = CONFIG_DEFINITIONS[key];
    const category = def?.category ?? 'general';
    const description = def?.description ?? '';

    await db.insert(setupConfig).values({
      key,
      value,
      category,
      description,
      updatedAt: new Date(),
    }).onConflictDoUpdate({
      target: setupConfig.key,
      set: { value, category, updatedAt: new Date() },
    });

    this.invalidateCache();
  }

  async setMultiple(entries: Record<string, string>): Promise<void> {
    for (const [key, value] of Object.entries(entries)) {
      await this.set(key, value);
    }
  }

  async isSetupComplete(): Promise<boolean> {
    await this.ensureCache();
    if (this.cache.get('setup_complete') === 'true') {
      return true;
    }
    try {
      const { users } = await import('@shared/schema');
      const { eq } = await import('drizzle-orm');
      const adminUsers = await db.select({ id: users.id }).from(users).where(eq(users.isAdmin, true)).limit(1);
      if (adminUsers.length > 0) {
        await this.set('setup_complete', 'true');
        return true;
      }
    } catch {
    }
    return false;
  }

  async markSetupComplete(): Promise<void> {
    await this.set('setup_complete', 'true');
  }

  invalidateCache(): void {
    this.cache.clear();
    this.cacheTimestamp = 0;
  }

  getDefinitions(): Record<string, ConfigDefinition> {
    return { ...CONFIG_DEFINITIONS };
  }
}

export const configService = new ConfigService();
