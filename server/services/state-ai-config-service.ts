import { type AIEngine, type StateAiParsingConfig } from "@shared/schema";
import * as aiConfigStorage from "../storage/ai-config-storage";
import { decryptApiKey } from "../config/crypto";

export interface ResolvedAIConfig {
  primaryEngine: AIEngine;
  secondaryEngine: AIEngine;
  fallbackThreshold: number;
  missingFieldsFallbackCount: number;
  highConfidenceThreshold: number;
  mediumConfidenceThreshold: number;
  lowConfidenceThreshold: number;
  useSystemCredentials: boolean;
}

export interface EngineCredentials {
  apiKey: string;
  isStateProvided: boolean;
}

const DEFAULT_CONFIG: ResolvedAIConfig = {
  primaryEngine: 'openai_gpt4o',
  secondaryEngine: 'google_gemini_1_5_pro',
  fallbackThreshold: 0.75,
  missingFieldsFallbackCount: 2,
  highConfidenceThreshold: 0.85,
  mediumConfidenceThreshold: 0.70,
  lowConfidenceThreshold: 0.50,
  useSystemCredentials: true,
};

const configCache = new Map<string, { config: ResolvedAIConfig; expiresAt: number }>();
const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes

export async function getStateAIConfig(stateCode: string): Promise<ResolvedAIConfig> {
  const cached = configCache.get(stateCode);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.config;
  }

  const dbConfig = await aiConfigStorage.getStateConfig(stateCode);
  
  if (!dbConfig) {
    return DEFAULT_CONFIG;
  }

  const resolved: ResolvedAIConfig = {
    primaryEngine: dbConfig.primaryEngine as AIEngine,
    secondaryEngine: dbConfig.secondaryEngine as AIEngine,
    fallbackThreshold: parseFloat(dbConfig.fallbackThreshold as string) || DEFAULT_CONFIG.fallbackThreshold,
    missingFieldsFallbackCount: dbConfig.missingFieldsFallbackCount || DEFAULT_CONFIG.missingFieldsFallbackCount,
    highConfidenceThreshold: parseFloat(dbConfig.highConfidenceThreshold as string) || DEFAULT_CONFIG.highConfidenceThreshold,
    mediumConfidenceThreshold: parseFloat(dbConfig.mediumConfidenceThreshold as string) || DEFAULT_CONFIG.mediumConfidenceThreshold,
    lowConfidenceThreshold: parseFloat(dbConfig.lowConfidenceThreshold as string) || DEFAULT_CONFIG.lowConfidenceThreshold,
    useSystemCredentials: dbConfig.useSystemCredentials,
  };

  configCache.set(stateCode, { config: resolved, expiresAt: Date.now() + CACHE_TTL_MS });
  return resolved;
}

export function invalidateConfigCache(stateCode: string): void {
  configCache.delete(stateCode);
}

export function getSystemCredentials(engine: AIEngine): string | null {
  switch (engine) {
    case 'openai_gpt4o':
    case 'openai_gpt4o_mini':
      return process.env.OPENAI_API_KEY || null;
    case 'google_gemini_1_5_pro':
    case 'google_gemini_1_5_flash':
      return process.env.GOOGLE_GEMINI_API_KEY || null;
    case 'anthropic_claude_3_5_sonnet':
      return process.env.ANTHROPIC_API_KEY || null;
    default:
      return null;
  }
}

export async function getEngineCredentials(
  stateCode: string,
  engine: AIEngine
): Promise<EngineCredentials | null> {
  const config = await getStateAIConfig(stateCode);
  
  if (config.useSystemCredentials) {
    const systemKey = getSystemCredentials(engine);
    if (systemKey) {
      return { apiKey: systemKey, isStateProvided: false };
    }
    return null;
  }

  const stateCredential = await aiConfigStorage.getStateCredential(stateCode, engine);
  if (stateCredential && stateCredential.isActive) {
    try {
      const decryptedKey = decryptApiKey(stateCredential.encryptedApiKey);
      await aiConfigStorage.incrementCredentialUsage(stateCode, engine);
      return { apiKey: decryptedKey, isStateProvided: true };
    } catch (error) {
      console.error(`Failed to decrypt API key for ${stateCode}/${engine}:`, error);
    }
  }

  const systemKey = getSystemCredentials(engine);
  if (systemKey) {
    return { apiKey: systemKey, isStateProvided: false };
  }
  
  return null;
}

export function getDefaultConfig(): ResolvedAIConfig {
  return { ...DEFAULT_CONFIG };
}

export const AI_ENGINE_DISPLAY_NAMES: Record<AIEngine, string> = {
  'openai_gpt4o': 'OpenAI GPT-4o',
  'openai_gpt4o_mini': 'OpenAI GPT-4o Mini',
  'google_gemini_1_5_pro': 'Google Gemini 1.5 Pro',
  'google_gemini_1_5_flash': 'Google Gemini 1.5 Flash',
  'anthropic_claude_3_5_sonnet': 'Anthropic Claude 3.5 Sonnet',
};

export const AI_ENGINES: AIEngine[] = [
  'openai_gpt4o',
  'openai_gpt4o_mini',
  'google_gemini_1_5_pro',
  'google_gemini_1_5_flash',
  'anthropic_claude_3_5_sonnet',
];
