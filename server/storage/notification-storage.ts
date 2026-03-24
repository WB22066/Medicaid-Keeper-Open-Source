import { type NotificationPreference, type InsertNotificationPreference, type NotificationTemplate, type InsertNotificationTemplate, notificationPreferences, notificationTemplates } from "@shared/schema";
import { extractTemplateVariables } from "../template-renderer";
import { db } from "../db";
import { eq, and } from "drizzle-orm";

const ALL_NOTIFICATION_TYPES = [
  "compliance_reminders",
  "activity_alerts",
  "exemption_updates",
  "redetermination_notices",
  "system_announcements"
] as const;

export class NotificationStorage {
  async getNotificationPreferences(userId: string): Promise<NotificationPreference[]> {
    const preferences = await db
      .select()
      .from(notificationPreferences)
      .where(eq(notificationPreferences.userId, userId))
      .orderBy(notificationPreferences.notificationType);
    
    const existingTypes = new Set(preferences.map(p => p.notificationType));
    const missingTypes = ALL_NOTIFICATION_TYPES.filter(type => !existingTypes.has(type));
    
    if (missingTypes.length > 0) {
      const defaultPreferences = missingTypes.map(type => ({
        userId,
        notificationType: type,
        emailEnabled: true,
        smsEnabled: false,
        thresholdValue: null,
        daysBefore: null,
      }));
      
      await db.insert(notificationPreferences).values(defaultPreferences);
      
      return await db
        .select()
        .from(notificationPreferences)
        .where(eq(notificationPreferences.userId, userId))
        .orderBy(notificationPreferences.notificationType);
    }
    
    return preferences;
  }

  async upsertNotificationPreferences(userId: string, preferences: InsertNotificationPreference[]): Promise<void> {
    const preferencesMap = new Map(
      preferences.map(pref => [pref.notificationType, pref])
    );
    
    const completePreferences = ALL_NOTIFICATION_TYPES.map(type => {
      const provided = preferencesMap.get(type);
      return provided ? {
        userId,
        notificationType: type,
        emailEnabled: provided.emailEnabled ?? true,
        smsEnabled: provided.smsEnabled ?? false,
        thresholdValue: provided.thresholdValue ?? null,
        daysBefore: provided.daysBefore ?? null,
      } : {
        userId,
        notificationType: type,
        emailEnabled: true,
        smsEnabled: false,
        thresholdValue: null,
        daysBefore: null,
      };
    });
    
    await db.delete(notificationPreferences).where(eq(notificationPreferences.userId, userId));
    await db.insert(notificationPreferences).values(completePreferences);
  }

  async provisionStateTemplates(stateCode: string): Promise<void> {
    const existingTemplates = await db
      .select()
      .from(notificationTemplates)
      .where(eq(notificationTemplates.stateCode, stateCode))
      .limit(1);
    
    if (existingTemplates.length > 0) {
      return;
    }
    
    const defaultTemplates = await db
      .select()
      .from(notificationTemplates)
      .where(eq(notificationTemplates.stateCode, 'Default'));
    
    if (defaultTemplates.length === 0) {
      console.warn(`⚠️  No Default templates found to provision for state ${stateCode}`);
      return;
    }
    
    const newTemplates = defaultTemplates.map(template => ({
      templateType: template.templateType,
      channel: template.channel,
      language: template.language,
      stateCode,
      subject: template.subject,
      bodyHtml: template.bodyHtml,
      bodyText: template.bodyText,
      bodyTextShort: template.bodyTextShort,
      bodyTextLong: template.bodyTextLong,
      isActive: template.isActive,
    }));
    
    await db.insert(notificationTemplates).values(newTemplates);
    console.log(`✅ Provisioned ${newTemplates.length} templates for state ${stateCode}`);
  }

  async getTemplateForSending(
    stateCode: string,
    templateType: string,
    channel: string,
    language: string
  ): Promise<NotificationTemplate | null> {
    let template = await db
      .select()
      .from(notificationTemplates)
      .where(
        and(
          eq(notificationTemplates.stateCode, stateCode),
          eq(notificationTemplates.templateType, templateType as any),
          eq(notificationTemplates.channel, channel as any),
          eq(notificationTemplates.language, language),
          eq(notificationTemplates.isActive, true)
        )
      )
      .limit(1);
    
    if (template.length > 0) {
      return template[0];
    }
    
    template = await db
      .select()
      .from(notificationTemplates)
      .where(
        and(
          eq(notificationTemplates.stateCode, 'Default'),
          eq(notificationTemplates.templateType, templateType as any),
          eq(notificationTemplates.channel, channel as any),
          eq(notificationTemplates.language, language),
          eq(notificationTemplates.isActive, true)
        )
      )
      .limit(1);
    
    if (template.length > 0) {
      return template[0];
    }
    
    if (language !== 'en') {
      template = await db
        .select()
        .from(notificationTemplates)
        .where(
          and(
            eq(notificationTemplates.stateCode, 'Default'),
            eq(notificationTemplates.templateType, templateType as any),
            eq(notificationTemplates.channel, channel as any),
            eq(notificationTemplates.language, 'en'),
            eq(notificationTemplates.isActive, true)
          )
        )
        .limit(1);
      
      if (template.length > 0) {
        return template[0];
      }
    }
    
    return null;
  }

  async resetTemplateToDefault(
    stateCode: string,
    templateType: string,
    channel: string,
    language: string
  ): Promise<NotificationTemplate | null> {
    if (stateCode === 'Default') {
      throw new Error('Cannot reset Default templates');
    }
    
    const defaultTemplate = await db
      .select()
      .from(notificationTemplates)
      .where(
        and(
          eq(notificationTemplates.stateCode, 'Default'),
          eq(notificationTemplates.templateType, templateType as any),
          eq(notificationTemplates.channel, channel as any),
          eq(notificationTemplates.language, language)
        )
      )
      .limit(1);
    
    if (defaultTemplate.length === 0) {
      throw new Error(`Default template not found for ${templateType} (${channel}, ${language})`);
    }
    
    const updated = await db
      .update(notificationTemplates)
      .set({
        subject: defaultTemplate[0].subject,
        bodyHtml: defaultTemplate[0].bodyHtml,
        bodyText: defaultTemplate[0].bodyText,
        bodyTextShort: defaultTemplate[0].bodyTextShort,
        bodyTextLong: defaultTemplate[0].bodyTextLong,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(notificationTemplates.stateCode, stateCode),
          eq(notificationTemplates.templateType, templateType as any),
          eq(notificationTemplates.channel, channel as any),
          eq(notificationTemplates.language, language)
        )
      )
      .returning();
    
    return updated[0] || null;
  }

  async getTemplate(
    stateCode: string,
    templateType: string,
    channel: string,
    language: string
  ): Promise<NotificationTemplate | null> {
    const template = await db
      .select()
      .from(notificationTemplates)
      .where(
        and(
          eq(notificationTemplates.stateCode, stateCode),
          eq(notificationTemplates.templateType, templateType as any),
          eq(notificationTemplates.channel, channel as any),
          eq(notificationTemplates.language, language)
        )
      )
      .limit(1);
    
    return template[0] || null;
  }

  async updateTemplate(
    id: string,
    updates: Partial<InsertNotificationTemplate>,
    lastModifiedBy: string
  ): Promise<NotificationTemplate | undefined> {
    console.log(`🔧 [STORAGE-UPDATE] Template ${id} - Received updates:`, {
      hasSubject: !!updates.subject,
      hasBodyHtml: !!updates.bodyHtml,
      hasBodyText: !!updates.bodyText,
      bodyHtmlLength: updates.bodyHtml?.length || 0,
      bodyTextLength: updates.bodyText?.length || 0
    });
    
    const allVariables = new Set<string>();
    
    if (updates.subject) {
      extractTemplateVariables(updates.subject).forEach(v => allVariables.add(v));
    }
    if (updates.bodyHtml) {
      extractTemplateVariables(updates.bodyHtml).forEach(v => allVariables.add(v));
    }
    if (updates.bodyText) {
      extractTemplateVariables(updates.bodyText).forEach(v => allVariables.add(v));
    }
    if (updates.bodyTextShort) {
      extractTemplateVariables(updates.bodyTextShort).forEach(v => allVariables.add(v));
    }
    if (updates.bodyTextLong) {
      extractTemplateVariables(updates.bodyTextLong).forEach(v => allVariables.add(v));
    }
    
    const variablesSchema = Array.from(allVariables).sort();
    
    console.log(`🔧 [STORAGE-UPDATE] Template ${id} - Extracted variables:`, variablesSchema);
    
    const updated = await db
      .update(notificationTemplates)
      .set({
        ...updates,
        variablesSchema: variablesSchema.length > 0 ? variablesSchema : null,
        lastModifiedBy,
        updatedAt: new Date(),
      })
      .where(eq(notificationTemplates.id, id))
      .returning();
    
    console.log(`✅ [STORAGE-UPDATE] Template ${id} - Update complete:`, {
      found: !!updated[0],
      id: updated[0]?.id,
      bodyHtmlLength: updated[0]?.bodyHtml?.length || 0,
      variablesCount: (updated[0]?.variablesSchema as string[] | null)?.length || 0
    });
    
    return updated[0];
  }

  async listTemplates(
    stateCode?: string,
    templateType?: string,
    channel?: string
  ): Promise<NotificationTemplate[]> {
    const conditions = [];
    
    if (stateCode) {
      conditions.push(eq(notificationTemplates.stateCode, stateCode));
    }
    if (templateType) {
      conditions.push(eq(notificationTemplates.templateType, templateType as any));
    }
    if (channel) {
      conditions.push(eq(notificationTemplates.channel, channel as any));
    }
    
    const query = conditions.length > 0
      ? db.select().from(notificationTemplates).where(and(...conditions))
      : db.select().from(notificationTemplates);
    
    return await query.orderBy(
      notificationTemplates.stateCode,
      notificationTemplates.templateType,
      notificationTemplates.channel,
      notificationTemplates.language
    );
  }

  async deleteTemplate(id: string): Promise<boolean> {
    const updated = await db
      .update(notificationTemplates)
      .set({ isActive: false, updatedAt: new Date() })
      .where(eq(notificationTemplates.id, id))
      .returning();
    
    return updated.length > 0;
  }
}

export const notificationStorage = new NotificationStorage();
