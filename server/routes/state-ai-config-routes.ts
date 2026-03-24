import { type Express, Request, Response } from "express";
import { z } from "zod";
import * as aiConfigStorage from "../storage/ai-config-storage";
import { storage, getEnrolleeByUserId } from "../storage";
import { getStateAIConfig, invalidateConfigCache, AI_ENGINE_DISPLAY_NAMES, AI_ENGINES, getDefaultConfig, getSystemCredentials } from "../services/state-ai-config-service";
import { encryptApiKey, getKeyFingerprint } from "../config/crypto";
import { type AIEngine } from "@shared/schema";
import { caseManagerStorage } from "../storage/case-manager-storage";

const updateConfigSchema = z.object({
  primaryEngine: z.enum(['openai_gpt4o', 'openai_gpt4o_mini', 'google_gemini_1_5_pro', 'google_gemini_1_5_flash', 'anthropic_claude_3_5_sonnet']),
  secondaryEngine: z.enum(['openai_gpt4o', 'openai_gpt4o_mini', 'google_gemini_1_5_pro', 'google_gemini_1_5_flash', 'anthropic_claude_3_5_sonnet']),
  fallbackThreshold: z.number().min(0).max(1),
  missingFieldsFallbackCount: z.number().min(1).max(5),
  highConfidenceThreshold: z.number().min(0).max(1),
  mediumConfidenceThreshold: z.number().min(0).max(1),
  lowConfidenceThreshold: z.number().min(0).max(1),
  useSystemCredentials: z.boolean(),
});

const addCredentialSchema = z.object({
  engine: z.enum(['openai_gpt4o', 'openai_gpt4o_mini', 'google_gemini_1_5_pro', 'google_gemini_1_5_flash', 'anthropic_claude_3_5_sonnet']),
  apiKey: z.string().min(10, "API key must be at least 10 characters"),
});

export function registerStateAIConfigRoutes(
  app: Express,
  requireAuth: (req: Request, res: any, next: any) => Promise<void>,
  requireStatePortalAccess: (req: Request, res: any, next: any) => Promise<void>
): void {
  app.get("/api/state-config/ai", requireAuth, async (req: Request, res: Response) => {
    try {
      const userId = (req.session as any).userId;
      const user = await storage.getUser(userId);
      
      if (!user || (user.userRole !== 'state_portal' && user.userRole !== 'admin')) {
        return res.status(403).json({ message: "Access denied" });
      }

      const stateCode = user.userRole === 'admin' ? req.query.stateCode as string : await caseManagerStorage.getCaseManagerState(userId);
      
      if (!stateCode) {
        return res.status(400).json({ message: "State code is required" });
      }

      const config = await getStateAIConfig(stateCode);
      const credentials = await aiConfigStorage.getStateCredentials(stateCode);
      const defaultConfig = getDefaultConfig();

      const credentialSummary = credentials.map(c => ({
        engine: c.engine,
        fingerprint: c.keyFingerprint,
        isActive: c.isActive,
        lastUsedAt: c.lastUsedAt,
        usageCount: c.usageCount,
        rotatedAt: c.rotatedAt,
      }));

      const systemCredentialsAvailable: Record<string, boolean> = {};
      for (const engine of AI_ENGINES) {
        systemCredentialsAvailable[engine] = !!getSystemCredentials(engine);
      }

      res.json({
        config,
        defaultConfig,
        credentials: credentialSummary,
        engines: AI_ENGINES,
        engineDisplayNames: AI_ENGINE_DISPLAY_NAMES,
        systemCredentialsAvailable,
        stateCode,
      });
    } catch (error) {
      console.error("Error fetching AI config:", error);
      res.status(500).json({ message: "Failed to fetch AI configuration" });
    }
  });

  app.put("/api/state-config/ai", requireAuth, async (req: Request, res: Response) => {
    try {
      const userId = (req.session as any).userId;
      const user = await storage.getUser(userId);
      
      if (!user || (user.userRole !== 'state_portal' && user.userRole !== 'admin')) {
        return res.status(403).json({ message: "Access denied" });
      }

      const stateCode = user.userRole === 'admin' ? req.body.stateCode : await caseManagerStorage.getCaseManagerState(userId);
      
      if (!stateCode) {
        return res.status(400).json({ message: "State code is required" });
      }

      const validation = updateConfigSchema.safeParse(req.body);
      if (!validation.success) {
        return res.status(400).json({ message: validation.error.errors.map(e => e.message).join(", ") });
      }

      const data = validation.data;

      if (data.highConfidenceThreshold <= data.mediumConfidenceThreshold) {
        return res.status(400).json({ message: "High threshold must be greater than medium threshold" });
      }
      if (data.mediumConfidenceThreshold <= data.lowConfidenceThreshold) {
        return res.status(400).json({ message: "Medium threshold must be greater than low threshold" });
      }

      const updated = await aiConfigStorage.upsertStateConfig({
        stateCode,
        primaryEngine: data.primaryEngine,
        secondaryEngine: data.secondaryEngine,
        fallbackThreshold: data.fallbackThreshold.toFixed(2),
        missingFieldsFallbackCount: data.missingFieldsFallbackCount,
        highConfidenceThreshold: data.highConfidenceThreshold.toFixed(2),
        mediumConfidenceThreshold: data.mediumConfidenceThreshold.toFixed(2),
        lowConfidenceThreshold: data.lowConfidenceThreshold.toFixed(2),
        useSystemCredentials: data.useSystemCredentials,
        updatedBy: user.id,
      });

      invalidateConfigCache(stateCode);

      res.json({ success: true, config: updated });
    } catch (error) {
      console.error("Error updating AI config:", error);
      res.status(500).json({ message: "Failed to update AI configuration" });
    }
  });

  app.post("/api/state-config/ai/credentials", requireAuth, async (req: Request, res: Response) => {
    try {
      const userId = (req.session as any).userId;
      const user = await storage.getUser(userId);
      
      if (!user || (user.userRole !== 'state_portal' && user.userRole !== 'admin')) {
        return res.status(403).json({ message: "Access denied" });
      }

      const stateCode = user.userRole === 'admin' ? req.body.stateCode : await caseManagerStorage.getCaseManagerState(userId);
      
      if (!stateCode) {
        return res.status(400).json({ message: "State code is required" });
      }

      const validation = addCredentialSchema.safeParse(req.body);
      if (!validation.success) {
        return res.status(400).json({ message: validation.error.errors.map(e => e.message).join(", ") });
      }

      const { engine, apiKey } = validation.data;

      const encryptedKey = encryptApiKey(apiKey);
      const fingerprint = getKeyFingerprint(apiKey);

      const credential = await aiConfigStorage.upsertStateCredential({
        stateCode,
        engine: engine as AIEngine,
        encryptedApiKey: encryptedKey,
        keyFingerprint: fingerprint,
        providedByUserId: user.id,
      });

      res.json({
        success: true,
        credential: {
          engine: credential.engine,
          fingerprint: credential.keyFingerprint,
          isActive: credential.isActive,
          createdAt: credential.createdAt,
        },
      });
    } catch (error) {
      console.error("Error adding AI credential:", error);
      res.status(500).json({ message: "Failed to add API key" });
    }
  });

  app.delete("/api/state-config/ai/credentials/:engine", requireAuth, async (req: Request, res: Response) => {
    try {
      const userId = (req.session as any).userId;
      const user = await storage.getUser(userId);
      
      if (!user || (user.userRole !== 'state_portal' && user.userRole !== 'admin')) {
        return res.status(403).json({ message: "Access denied" });
      }

      const stateCode = user.userRole === 'admin' ? req.query.stateCode as string : await caseManagerStorage.getCaseManagerState(userId);
      
      if (!stateCode) {
        return res.status(400).json({ message: "State code is required" });
      }

      const engine = req.params.engine as AIEngine;
      if (!AI_ENGINES.includes(engine)) {
        return res.status(400).json({ message: "Invalid engine" });
      }

      await aiConfigStorage.deleteStateCredential(stateCode, engine);

      res.json({ success: true });
    } catch (error) {
      console.error("Error deleting AI credential:", error);
      res.status(500).json({ message: "Failed to remove API key" });
    }
  });

  app.post("/api/state-config/ai/reset", requireAuth, async (req: Request, res: Response) => {
    try {
      const userId = (req.session as any).userId;
      const user = await storage.getUser(userId);
      
      if (!user || (user.userRole !== 'state_portal' && user.userRole !== 'admin')) {
        return res.status(403).json({ message: "Access denied" });
      }

      const stateCode = user.userRole === 'admin' ? req.body.stateCode : await caseManagerStorage.getCaseManagerState(userId);
      
      if (!stateCode) {
        return res.status(400).json({ message: "State code is required" });
      }

      await aiConfigStorage.deleteStateConfig(stateCode);
      invalidateConfigCache(stateCode);

      const defaultConfig = getDefaultConfig();
      res.json({ success: true, config: defaultConfig });
    } catch (error) {
      console.error("Error resetting AI config:", error);
      res.status(500).json({ message: "Failed to reset AI configuration" });
    }
  });
}
