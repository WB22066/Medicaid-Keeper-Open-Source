import { db } from "../db";
import { stateAiParsingConfigs, stateAiEngineCredentials, type StateAiParsingConfig, type StateAiEngineCredential, type AIEngine } from "@shared/schema";
import { eq, and, sql } from "drizzle-orm";

export interface AIConfigStorage {
  getStateConfig(stateCode: string): Promise<StateAiParsingConfig | null>;
  upsertStateConfig(config: Partial<StateAiParsingConfig> & { stateCode: string }): Promise<StateAiParsingConfig>;
  deleteStateConfig(stateCode: string): Promise<boolean>;
  getStateCredential(stateCode: string, engine: AIEngine): Promise<StateAiEngineCredential | null>;
  getStateCredentials(stateCode: string): Promise<StateAiEngineCredential[]>;
  upsertStateCredential(credential: { stateCode: string; engine: AIEngine; encryptedApiKey: string; keyFingerprint?: string; providedByUserId?: string }): Promise<StateAiEngineCredential>;
  deleteStateCredential(stateCode: string, engine: AIEngine): Promise<boolean>;
  incrementCredentialUsage(stateCode: string, engine: AIEngine): Promise<void>;
}

export async function getStateConfig(stateCode: string): Promise<StateAiParsingConfig | null> {
  const [config] = await db
    .select()
    .from(stateAiParsingConfigs)
    .where(eq(stateAiParsingConfigs.stateCode, stateCode))
    .limit(1);
  return config || null;
}

export async function upsertStateConfig(
  config: Partial<StateAiParsingConfig> & { stateCode: string }
): Promise<StateAiParsingConfig> {
  const existing = await getStateConfig(config.stateCode);
  
  if (existing) {
    const [updated] = await db
      .update(stateAiParsingConfigs)
      .set({
        ...config,
        updatedAt: new Date(),
      })
      .where(eq(stateAiParsingConfigs.stateCode, config.stateCode))
      .returning();
    return updated;
  } else {
    const [created] = await db
      .insert(stateAiParsingConfigs)
      .values({
        stateCode: config.stateCode,
        primaryEngine: config.primaryEngine || 'openai_gpt4o',
        secondaryEngine: config.secondaryEngine || 'google_gemini_1_5_pro',
        highConfidenceThreshold: config.highConfidenceThreshold || '0.85',
        mediumConfidenceThreshold: config.mediumConfidenceThreshold || '0.70',
        lowConfidenceThreshold: config.lowConfidenceThreshold || '0.50',
        fallbackThreshold: config.fallbackThreshold || '0.75',
        missingFieldsFallbackCount: config.missingFieldsFallbackCount || 2,
        useSystemCredentials: config.useSystemCredentials ?? true,
        updatedBy: config.updatedBy,
      })
      .returning();
    return created;
  }
}

export async function deleteStateConfig(stateCode: string): Promise<boolean> {
  const result = await db
    .delete(stateAiParsingConfigs)
    .where(eq(stateAiParsingConfigs.stateCode, stateCode));
  return true;
}

export async function getStateCredential(stateCode: string, engine: AIEngine): Promise<StateAiEngineCredential | null> {
  const [credential] = await db
    .select()
    .from(stateAiEngineCredentials)
    .where(and(
      eq(stateAiEngineCredentials.stateCode, stateCode),
      eq(stateAiEngineCredentials.engine, engine),
      eq(stateAiEngineCredentials.isActive, true)
    ))
    .limit(1);
  return credential || null;
}

export async function getStateCredentials(stateCode: string): Promise<StateAiEngineCredential[]> {
  return await db
    .select()
    .from(stateAiEngineCredentials)
    .where(eq(stateAiEngineCredentials.stateCode, stateCode));
}

export async function upsertStateCredential(credential: {
  stateCode: string;
  engine: AIEngine;
  encryptedApiKey: string;
  keyFingerprint?: string;
  providedByUserId?: string;
}): Promise<StateAiEngineCredential> {
  const existing = await getStateCredential(credential.stateCode, credential.engine);
  
  if (existing) {
    const [updated] = await db
      .update(stateAiEngineCredentials)
      .set({
        encryptedApiKey: credential.encryptedApiKey,
        keyFingerprint: credential.keyFingerprint,
        providedByUserId: credential.providedByUserId,
        rotatedAt: new Date(),
        isActive: true,
      })
      .where(and(
        eq(stateAiEngineCredentials.stateCode, credential.stateCode),
        eq(stateAiEngineCredentials.engine, credential.engine)
      ))
      .returning();
    return updated;
  } else {
    const [created] = await db
      .insert(stateAiEngineCredentials)
      .values({
        stateCode: credential.stateCode,
        engine: credential.engine,
        encryptedApiKey: credential.encryptedApiKey,
        keyFingerprint: credential.keyFingerprint,
        providedByUserId: credential.providedByUserId,
        isActive: true,
      })
      .returning();
    return created;
  }
}

export async function deleteStateCredential(stateCode: string, engine: AIEngine): Promise<boolean> {
  await db
    .update(stateAiEngineCredentials)
    .set({ isActive: false })
    .where(and(
      eq(stateAiEngineCredentials.stateCode, stateCode),
      eq(stateAiEngineCredentials.engine, engine)
    ));
  return true;
}

export async function incrementCredentialUsage(stateCode: string, engine: AIEngine): Promise<void> {
  await db.execute(sql`
    UPDATE state_ai_engine_credentials 
    SET usage_count = usage_count + 1, last_used_at = NOW()
    WHERE state_code = ${stateCode} AND engine = ${engine}
  `);
}
