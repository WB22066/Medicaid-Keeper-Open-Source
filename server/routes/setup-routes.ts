import type { Express, Request, Response, NextFunction } from "express";
import { configService } from "../config/config-service";
import { storage } from "../storage";
import { db } from "../db";
import { users } from "@shared/schema";
import { eq } from "drizzle-orm";
import { z } from "zod";
import bcrypt from "bcrypt";

type AuthMiddleware = (req: Request, res: Response, next: NextFunction) => void;

const setupSchema = z.object({
  adminUsername: z.string().min(3).max(50),
  adminEmail: z.string().email(),
  adminPassword: z.string().min(8),
  appName: z.string().min(1).max(100).optional(),
  appUrl: z.string().optional().or(z.literal('')),
  appFromEmail: z.string().email().optional().or(z.literal('')),
  appAdminEmail: z.string().email().optional().or(z.literal('')),
});

const settingsUpdateSchema = z.record(z.string(), z.string());

export function registerSetupRoutes(
  app: Express,
  auth: { requireAuth: AuthMiddleware; requireAdmin: AuthMiddleware }
): void {

  app.get('/api/setup/status', async (_req: Request, res: Response) => {
    try {
      const isComplete = await configService.isSetupComplete();
      res.json({ setupComplete: isComplete });
    } catch (error) {
      res.json({ setupComplete: false });
    }
  });

  app.post('/api/setup/complete', async (req: Request, res: Response) => {
    try {
      const isComplete = await configService.isSetupComplete();
      if (isComplete) {
        return res.status(400).json({ message: "Setup has already been completed" });
      }

      const parsed = setupSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ message: "Invalid setup data", errors: parsed.error.errors });
      }

      const { adminUsername, adminEmail, adminPassword, appName, appUrl, appFromEmail, appAdminEmail } = parsed.data;

      const existingUser = await storage.getUserByUsername(adminUsername);
      if (existingUser) {
        return res.status(400).json({ message: "Username already exists" });
      }

      const existingEmail = await storage.getUserByEmail(adminEmail);
      if (existingEmail) {
        return res.status(400).json({ message: "Email already registered" });
      }

      const hashedPassword = await bcrypt.hash(adminPassword, 10);

      await db.insert(users).values({
        username: adminUsername,
        email: adminEmail,
        password: hashedPassword,
        isAdmin: true,
        userRole: 'admin',
        emailVerified: true,
        firstName: 'Admin',
        lastName: '',
      });

      const configEntries: Record<string, string> = {};
      if (appName) configEntries.app_name = appName;
      if (appUrl) configEntries.app_url = appUrl;
      if (appFromEmail) configEntries.app_from_email = appFromEmail;
      if (appAdminEmail) configEntries.app_admin_email = appAdminEmail;

      if (Object.keys(configEntries).length > 0) {
        await configService.setMultiple(configEntries);
      }

      await configService.markSetupComplete();

      res.json({ success: true, message: "Setup completed successfully" });
    } catch (error) {
      console.error('Setup error:', error);
      res.status(500).json({ message: "Failed to complete setup" });
    }
  });

  app.get('/api/admin/settings', auth.requireAuth, auth.requireAdmin, async (_req: Request, res: Response) => {
    try {
      const settings = await configService.getAll();
      const envOnlySecrets = configService.getEnvOnlySecrets();
      res.json({ settings, envOnlySecrets });
    } catch (error) {
      console.error('Error fetching settings:', error);
      res.status(500).json({ message: "Failed to fetch settings" });
    }
  });

  app.put('/api/admin/settings', auth.requireAuth, auth.requireAdmin, async (req: Request, res: Response) => {
    try {
      const parsed = settingsUpdateSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ message: "Invalid settings data" });
      }

      await configService.setMultiple(parsed.data);
      res.json({ success: true, message: "Settings updated successfully" });
    } catch (error) {
      console.error('Error updating settings:', error);
      res.status(500).json({ message: "Failed to update settings" });
    }
  });
}
