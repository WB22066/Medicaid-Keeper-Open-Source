import { db } from "../db";
import { externalApiKeys, externalApiCallLogs, users } from "@shared/schema";
import type { ExternalApiKey, InsertExternalApiKey, InsertExternalApiCallLog, ExternalApiCallLog } from "@shared/schema";
import { eq, and, desc, isNull, sql, gte } from "drizzle-orm";
import { createHash, randomBytes, timingSafeEqual } from "crypto";

export interface IApiKeyStorage {
  createApiKey(data: InsertExternalApiKey & { createdBy: string }): Promise<{ apiKey: ExternalApiKey; plaintextKey: string }>;
  validateApiKey(plaintextKey: string): Promise<ExternalApiKey | null>;
  getApiKeyById(id: string): Promise<ExternalApiKey | undefined>;
  getApiKeysByState(state: string): Promise<ExternalApiKey[]>;
  getAllApiKeys(): Promise<ExternalApiKey[]>;
  revokeApiKey(id: string, revokedBy: string, reason?: string): Promise<ExternalApiKey | undefined>;
  updateApiKeyUsage(id: string): Promise<void>;
  deleteApiKey(id: string): Promise<boolean>;
  
  // API Call Logging
  logApiCall(data: InsertExternalApiCallLog): Promise<ExternalApiCallLog>;
  getApiCallLogs(filters?: { apiKeyId?: string; state?: string; startDate?: Date; endDate?: Date; limit?: number }): Promise<ExternalApiCallLog[]>;
  getApiCallLogsByApiKey(apiKeyId: string, limit?: number): Promise<ExternalApiCallLog[]>;
}

function generateApiKey(): string {
  const prefix = "mk_live_";
  const randomPart = randomBytes(32).toString("base64url");
  return `${prefix}${randomPart}`;
}

function hashApiKey(plaintextKey: string): string {
  return createHash("sha256").update(plaintextKey).digest("hex");
}

function getKeyPrefix(plaintextKey: string): string {
  return plaintextKey.substring(0, 12);
}

export class ApiKeyStorage implements IApiKeyStorage {
  async createApiKey(data: InsertExternalApiKey & { createdBy: string }): Promise<{ apiKey: ExternalApiKey; plaintextKey: string }> {
    const plaintextKey = generateApiKey();
    const keyHash = hashApiKey(plaintextKey);
    const keyPrefix = getKeyPrefix(plaintextKey);

    // Create a service user for this API key (used for audit tracking)
    const serviceEmail = `api-${keyPrefix.replace('mk_live_', '')}@service.internal`;
    const [serviceUser] = await db
      .insert(users)
      .values({
        email: serviceEmail,
        username: serviceEmail,
        firstName: "API",
        lastName: data.name,
        userRole: "state_portal",
        medicaidState: data.state,
        emailVerified: true,
      })
      .returning();

    const [apiKey] = await db
      .insert(externalApiKeys)
      .values({
        keyHash,
        keyPrefix,
        name: data.name,
        state: data.state,
        scopes: data.scopes || ["enrollees:read", "activities:read"],
        isActive: data.isActive ?? true,
        expiresAt: data.expiresAt ? new Date(data.expiresAt) : null,
        rateLimitPerMinute: data.rateLimitPerMinute || 60,
        createdBy: data.createdBy,
        userId: serviceUser.id,
      })
      .returning();

    return { apiKey, plaintextKey };
  }

  async validateApiKey(plaintextKey: string): Promise<ExternalApiKey | null> {
    if (!plaintextKey || !plaintextKey.startsWith("mk_live_")) {
      return null;
    }

    const keyHash = hashApiKey(plaintextKey);

    const [apiKey] = await db
      .select()
      .from(externalApiKeys)
      .where(
        and(
          eq(externalApiKeys.keyHash, keyHash),
          eq(externalApiKeys.isActive, true),
          isNull(externalApiKeys.revokedAt)
        )
      )
      .limit(1);

    if (!apiKey) {
      return null;
    }

    if (apiKey.expiresAt && new Date(apiKey.expiresAt) < new Date()) {
      return null;
    }

    return apiKey;
  }

  async getApiKeyById(id: string): Promise<ExternalApiKey | undefined> {
    const [apiKey] = await db
      .select()
      .from(externalApiKeys)
      .where(eq(externalApiKeys.id, id))
      .limit(1);

    return apiKey;
  }

  async getApiKeysByState(state: string): Promise<ExternalApiKey[]> {
    return await db
      .select()
      .from(externalApiKeys)
      .where(eq(externalApiKeys.state, state))
      .orderBy(desc(externalApiKeys.createdAt));
  }

  async getAllApiKeys(): Promise<ExternalApiKey[]> {
    return await db
      .select()
      .from(externalApiKeys)
      .orderBy(desc(externalApiKeys.createdAt));
  }

  async revokeApiKey(id: string, revokedBy: string, reason?: string): Promise<ExternalApiKey | undefined> {
    const [apiKey] = await db
      .update(externalApiKeys)
      .set({
        isActive: false,
        revokedAt: new Date(),
        revokedBy,
        revokeReason: reason || "Revoked by administrator",
      })
      .where(eq(externalApiKeys.id, id))
      .returning();

    return apiKey;
  }

  async updateApiKeyUsage(id: string): Promise<void> {
    await db
      .update(externalApiKeys)
      .set({
        lastUsedAt: new Date(),
        usageCount: sql`${externalApiKeys.usageCount} + 1`,
      })
      .where(eq(externalApiKeys.id, id));
  }

  async deleteApiKey(id: string): Promise<boolean> {
    // First, set api_key_id to null in call logs to avoid foreign key constraint violation
    await db
      .update(externalApiCallLogs)
      .set({ apiKeyId: null })
      .where(eq(externalApiCallLogs.apiKeyId, id));

    const result = await db
      .delete(externalApiKeys)
      .where(eq(externalApiKeys.id, id))
      .returning();

    return result.length > 0;
  }

  async logApiCall(data: InsertExternalApiCallLog): Promise<ExternalApiCallLog> {
    const [log] = await db
      .insert(externalApiCallLogs)
      .values(data)
      .returning();
    return log;
  }

  async getApiCallLogs(filters?: { 
    apiKeyId?: string; 
    state?: string; 
    startDate?: Date; 
    endDate?: Date; 
    limit?: number 
  }): Promise<ExternalApiCallLog[]> {
    const conditions = [];
    
    if (filters?.apiKeyId) {
      conditions.push(eq(externalApiCallLogs.apiKeyId, filters.apiKeyId));
    }
    if (filters?.state) {
      conditions.push(eq(externalApiCallLogs.state, filters.state));
    }
    if (filters?.startDate) {
      conditions.push(gte(externalApiCallLogs.createdAt, filters.startDate));
    }
    
    let query = db
      .select()
      .from(externalApiCallLogs)
      .orderBy(desc(externalApiCallLogs.createdAt));
    
    if (conditions.length > 0) {
      query = query.where(and(...conditions)) as typeof query;
    }
    
    if (filters?.limit) {
      query = query.limit(filters.limit) as typeof query;
    }
    
    return await query;
  }

  async getApiCallLogsByApiKey(apiKeyId: string, limit: number = 100): Promise<ExternalApiCallLog[]> {
    return await db
      .select()
      .from(externalApiCallLogs)
      .where(eq(externalApiCallLogs.apiKeyId, apiKeyId))
      .orderBy(desc(externalApiCallLogs.createdAt))
      .limit(limit);
  }
}

export const apiKeyStorage = new ApiKeyStorage();
