import { type Express, Request } from "express";
import type { IStorage } from "../storage";
import { z } from "zod";
import { translateText } from "../google-translate";
import { validateTemplateSyntax } from "../template-renderer";
import { caseManagerStorage } from "../storage/case-manager-storage";

// Validation schemas
const updateTemplateSchema = z.object({
  subject: z.string().optional(),
  bodyHtml: z.string().optional(),
  bodyText: z.string().optional(),
  bodyTextShort: z.string().max(500).optional(),
  bodyTextLong: z.string().optional(),
});

const translateTemplateSchema = z.object({
  text: z.string(),
  sourceLanguage: z.string().default('en'),
  targetLanguage: z.string(),
});

export function registerTemplateApiRoutes(
  app: Express,
  storage: IStorage,
  requireAuth: (req: Request, res: any, next: any) => Promise<void>,
  requireAdminOrStatePortal: (req: Request, res: any, next: any) => Promise<void>
) {
  
  // GET /api/templates - List templates with optional filters
  app.get("/api/templates", requireAuth, async (req, res) => {
    try {
      const user = await storage.getUser(req.session.userId!);
      if (!user) {
        return res.status(401).json({ message: "User not found" });
      }
      
      // Permission check: Super admin can see Default, State admin can see their state
      const { stateCode, templateType, channel } = req.query;
      
      // Determine which state to query
      let queryStateCode: string | undefined;
      if (user.isAdmin) {
        // Super admins can query any state, default to Default
        queryStateCode = (stateCode as string) || 'Default';
      } else if (user.userRole === 'state_portal') {
        // State portal users can only see their own state
        queryStateCode = await caseManagerStorage.getCaseManagerState(user.id) || undefined;
        if (!queryStateCode) {
          return res.status(403).json({ message: "No state assigned to this user" });
        }
        
        // Auto-provision templates for state on first access
        await storage.provisionStateTemplates(queryStateCode);
      } else {
        return res.status(403).json({ message: "Admin access required" });
      }
      
      const templates = await storage.listTemplates(
        queryStateCode,
        templateType as string | undefined,
        channel as string | undefined
      );
      
      res.json(templates);
    } catch (error) {
      console.error("Error listing templates:", error);
      res.status(500).json({ message: "Failed to list templates" });
    }
  });
  
  // GET /api/templates/:id - Get single template by ID
  app.get("/api/templates/:id", requireAuth, async (req, res) => {
    try {
      const user = await storage.getUser(req.session.userId!);
      if (!user || (!user.isAdmin && user.userRole !== 'state_portal')) {
        return res.status(403).json({ message: "Admin access required" });
      }
      
      const { id } = req.params;
      
      // Get the template
      const { db } = await import('../db');
      const { notificationTemplates } = await import('@shared/schema');
      const { eq } = await import('drizzle-orm');
      
      const result = await db
        .select()
        .from(notificationTemplates)
        .where(eq(notificationTemplates.id, id))
        .limit(1);
      
      if (result.length === 0) {
        return res.status(404).json({ message: "Template not found" });
      }
      
      const template = result[0];
      
      // Permission check: State portal users can only access their own state's templates
      const userAssignedState = await caseManagerStorage.getCaseManagerState(user.id);
      if (user.userRole === 'state_portal' && template.stateCode !== userAssignedState) {
        return res.status(403).json({ message: "Access denied to this template" });
      }
      
      res.json(template);
    } catch (error) {
      console.error("Error fetching template:", error);
      res.status(500).json({ message: "Failed to fetch template" });
    }
  });
  
  // PATCH /api/templates/:id - Update template
  app.patch("/api/templates/:id", requireAdminOrStatePortal, async (req, res) => {
    try {
      const user = await storage.getUser(req.session.userId!);
      if (!user) {
        return res.status(401).json({ message: "User not found" });
      }
      
      const { id } = req.params;
      
      // Get the template first to check permissions
      const { db } = await import('../db');
      const { notificationTemplates } = await import('@shared/schema');
      const { eq } = await import('drizzle-orm');
      
      const existingTemplates = await db
        .select()
        .from(notificationTemplates)
        .where(eq(notificationTemplates.id, id))
        .limit(1);
      
      if (existingTemplates.length === 0) {
        return res.status(404).json({ message: "Template not found" });
      }
      
      const existingTemplate = existingTemplates[0];
      
      // Permission check
      if (user.isAdmin) {
        // Super admins can only edit Default templates
        if (existingTemplate.stateCode !== 'Default') {
          return res.status(403).json({ message: "Super admins can only edit Default templates" });
        }
      } else if (user.userRole === 'state_portal') {
        // State portal users can only edit their state's templates
        const userAssignedState = await caseManagerStorage.getCaseManagerState(user.id);
        if (existingTemplate.stateCode !== userAssignedState) {
          return res.status(403).json({ message: "You can only edit templates for your assigned state" });
        }
      } else {
        return res.status(403).json({ message: "Admin access required" });
      }
      
      // Validate request body
      const parseResult = updateTemplateSchema.safeParse(req.body);
      if (!parseResult.success) {
        return res.status(400).json({ 
          message: "Invalid template data", 
          errors: parseResult.error.errors 
        });
      }
      
      const updates = parseResult.data;
      
      console.log(`📝 [TEMPLATE-PATCH] Received update for template ${id}:`, {
        hasSubject: !!updates.subject,
        hasBodyHtml: !!updates.bodyHtml,
        hasBodyText: !!updates.bodyText,
        bodyHtmlLength: updates.bodyHtml?.length || 0,
        bodyTextLength: updates.bodyText?.length || 0
      });
      
      // Validate template syntax for each field
      const errors: string[] = [];
      
      if (updates.subject) {
        const validation = validateTemplateSyntax(updates.subject);
        if (!validation.valid) {
          errors.push(`Subject: ${validation.error}`);
        }
      }
      
      if (updates.bodyHtml) {
        const validation = validateTemplateSyntax(updates.bodyHtml);
        if (!validation.valid) {
          errors.push(`HTML Body: ${validation.error}`);
        }
      }
      
      if (updates.bodyText) {
        const validation = validateTemplateSyntax(updates.bodyText);
        if (!validation.valid) {
          errors.push(`Text Body: ${validation.error}`);
        }
      }
      
      if (updates.bodyTextShort) {
        const validation = validateTemplateSyntax(updates.bodyTextShort);
        if (!validation.valid) {
          errors.push(`SMS Short: ${validation.error}`);
        }
        
        // Check length (rough estimate - actual rendering happens later)
        if (updates.bodyTextShort.length > 160) {
          errors.push(`SMS Short: Exceeds 160 characters (${updates.bodyTextShort.length} chars). Use variables carefully or move content to Long SMS.`);
        }
      }
      
      if (updates.bodyTextLong) {
        const validation = validateTemplateSyntax(updates.bodyTextLong);
        if (!validation.valid) {
          errors.push(`SMS Long: ${validation.error}`);
        }
      }
      
      if (errors.length > 0) {
        console.log(`❌ [TEMPLATE-PATCH] Validation failed for ${id}:`, errors);
        return res.status(400).json({ 
          message: "Template validation failed", 
          errors 
        });
      }
      
      // Update the template
      console.log(`💾 [TEMPLATE-PATCH] Calling storage.updateTemplate for ${id} with updates:`, Object.keys(updates));
      const updatedTemplate = await storage.updateTemplate(
        id,
        updates,
        user.id
      );
      
      console.log(`✅ [TEMPLATE-PATCH] Update result for ${id}:`, {
        found: !!updatedTemplate,
        id: updatedTemplate?.id,
        subject: updatedTemplate?.subject?.substring(0, 50) || 'N/A',
        bodyHtmlLength: updatedTemplate?.bodyHtml?.length || 0
      });
      
      if (!updatedTemplate) {
        console.log(`⚠️ [TEMPLATE-PATCH] Template not found after update: ${id}`);
        return res.status(404).json({ message: "Template not found" });
      }
      
      res.json(updatedTemplate);
    } catch (error) {
      console.error("Error updating template:", error);
      res.status(500).json({ message: "Failed to update template" });
    }
  });
  
  // POST /api/templates/translate - Translate text using Google Translate
  app.post("/api/templates/translate", requireAdminOrStatePortal, async (req, res) => {
    try {
      const parseResult = translateTemplateSchema.safeParse(req.body);
      if (!parseResult.success) {
        return res.status(400).json({ 
          message: "Invalid translation request", 
          errors: parseResult.error.errors 
        });
      }
      
      const { text, sourceLanguage, targetLanguage } = parseResult.data;
      
      // Translate the text
      const result = await translateText({
        text,
        sourceLanguage,
        targetLanguage
      });
      
      if (!result.success) {
        return res.status(500).json({ 
          message: "Translation failed", 
          error: result.error,
          usedFallback: result.usedFallback
        });
      }
      
      res.json({ 
        translatedText: result.translatedText,
        success: result.success,
        usedFallback: result.usedFallback
      });
    } catch (error: any) {
      console.error("Error translating text:", error);
      res.status(500).json({ 
        message: "Translation failed", 
        error: error.message 
      });
    }
  });
  
  // POST /api/templates/:id/reset - Reset template to Default
  app.post("/api/templates/:id/reset", requireAdminOrStatePortal, async (req, res) => {
    try {
      const user = await storage.getUser(req.session.userId!);
      if (!user) {
        return res.status(401).json({ message: "User not found" });
      }
      
      // Only state portal users can reset (super admins work directly on Default)
      if (user.userRole !== 'state_portal') {
        return res.status(403).json({ message: "Only state admins can reset templates" });
      }
      
      const { id } = req.params;
      
      // Get the template to find its type/channel/language
      const { db } = await import('../db');
      const { notificationTemplates } = await import('@shared/schema');
      const { eq } = await import('drizzle-orm');
      
      const existingTemplates = await db
        .select()
        .from(notificationTemplates)
        .where(eq(notificationTemplates.id, id))
        .limit(1);
      
      if (existingTemplates.length === 0) {
        return res.status(404).json({ message: "Template not found" });
      }
      
      const template = existingTemplates[0];
      
      // Permission check
      const userAssignedState = await caseManagerStorage.getCaseManagerState(user.id);
      if (user.userRole === 'state_portal' && template.stateCode !== userAssignedState) {
        return res.status(403).json({ message: "You can only reset templates for your assigned state" });
      }
      
      if (template.stateCode === 'Default') {
        return res.status(400).json({ message: "Cannot reset Default templates" });
      }
      
      // Reset to Default
      const resetTemplate = await storage.resetTemplateToDefault(
        template.stateCode,
        template.templateType,
        template.channel,
        template.language
      );
      
      if (!resetTemplate) {
        return res.status(404).json({ message: "Failed to reset template" });
      }
      
      res.json({ 
        message: "Template reset to default successfully",
        template: resetTemplate 
      });
    } catch (error) {
      console.error("Error resetting template:", error);
      res.status(500).json({ message: "Failed to reset template" });
    }
  });
  
  // POST /api/templates - Create a new template for a language
  app.post("/api/templates", requireAdminOrStatePortal, async (req, res) => {
    try {
      const user = await storage.getUser(req.session.userId!);
      if (!user) {
        return res.status(401).json({ message: "User not found" });
      }
      
      const createSchema = z.object({
        templateType: z.string(),
        channel: z.enum(['email', 'sms']),
        language: z.string(),
        stateCode: z.string().optional(),
        subject: z.string().optional(),
        bodyHtml: z.string().optional(),
        bodyText: z.string().optional(),
      });
      
      const parseResult = createSchema.safeParse(req.body);
      if (!parseResult.success) {
        return res.status(400).json({ 
          message: "Invalid request body", 
          errors: parseResult.error.errors 
        });
      }
      
      const { templateType, channel, language, subject, bodyHtml, bodyText } = parseResult.data;
      
      // Determine state code based on user role
      let stateCode = parseResult.data.stateCode;
      if (user.isAdmin) {
        stateCode = stateCode || 'Default';
      } else if (user.userRole === 'state_portal') {
        stateCode = await caseManagerStorage.getCaseManagerState(user.id) || undefined;
        if (!stateCode) {
          return res.status(403).json({ message: "No state assigned to this user" });
        }
      } else {
        return res.status(403).json({ message: "Admin access required" });
      }
      
      // Check if template already exists
      const { db } = await import('../db');
      const { notificationTemplates } = await import('@shared/schema');
      const { and, eq } = await import('drizzle-orm');
      
      const existingTemplates = await db
        .select()
        .from(notificationTemplates)
        .where(
          and(
            eq(notificationTemplates.stateCode, stateCode),
            eq(notificationTemplates.templateType, templateType),
            eq(notificationTemplates.channel, channel),
            eq(notificationTemplates.language, language)
          )
        )
        .limit(1);
      
      if (existingTemplates.length > 0) {
        return res.status(409).json({ 
          message: "Template already exists",
          template: existingTemplates[0]
        });
      }
      
      // Get English template to copy variables_schema
      const englishTemplate = await db
        .select()
        .from(notificationTemplates)
        .where(
          and(
            eq(notificationTemplates.stateCode, stateCode),
            eq(notificationTemplates.templateType, templateType),
            eq(notificationTemplates.channel, channel),
            eq(notificationTemplates.language, 'en')
          )
        )
        .limit(1);
      
      // Create new template
      const { randomUUID } = await import('crypto');
      const newId = randomUUID();
      const now = new Date();
      
      const newTemplate = await db
        .insert(notificationTemplates)
        .values({
          id: newId,
          templateType,
          channel,
          language,
          stateCode,
          subject: subject || '',
          bodyHtml: bodyHtml || '',
          bodyText: bodyText || '',
          variablesSchema: englishTemplate[0]?.variablesSchema || [],
          isActive: true,
          lastModifiedBy: user.id,
          createdAt: now,
          updatedAt: now,
        })
        .returning();
      
      res.status(201).json(newTemplate[0]);
    } catch (error) {
      console.error("Error creating template:", error);
      res.status(500).json({ message: "Failed to create template" });
    }
  });
  
  // POST /api/templates/provision/:stateCode - Provision templates for a state
  app.post("/api/templates/provision/:stateCode", requireAdminOrStatePortal, async (req, res) => {
    try {
      const user = await storage.getUser(req.session.userId!);
      if (!user) {
        return res.status(401).json({ message: "User not found" });
      }
      
      const { stateCode } = req.params;
      
      // Permission check
      const userAssignedState = await caseManagerStorage.getCaseManagerState(user.id);
      if (user.userRole === 'state_portal' && userAssignedState !== stateCode) {
        return res.status(403).json({ message: "You can only provision templates for your assigned state" });
      }
      
      // Validate state code format (2-letter)
      if (!/^[A-Z]{2}$/.test(stateCode)) {
        return res.status(400).json({ message: "Invalid state code. Must be 2 letters (e.g., CA, TX)" });
      }
      
      if (stateCode === 'Default') {
        return res.status(400).json({ message: "Cannot provision Default templates" });
      }
      
      // Provision templates
      await storage.provisionStateTemplates(stateCode);
      
      res.json({ message: `Templates provisioned for ${stateCode} successfully` });
    } catch (error) {
      console.error("Error provisioning templates:", error);
      res.status(500).json({ message: "Failed to provision templates" });
    }
  });
}
