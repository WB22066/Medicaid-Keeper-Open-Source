import { Router } from 'express';
import type { IStorage } from '../storage';
import { insertNotificationPreferenceSchema } from '@shared/schema';
import { z } from 'zod';
import { caseManagerStorage } from "../storage/case-manager-storage";
import { getEnrolleeByUserId } from "../storage/user-storage";

export function registerUserApiRoutes(router: Router, storage: IStorage, requireAuth: any) {
  // Alias for /api/user-exemptions (used by dashboard-stats component)
  router.get("/api/exemptions", requireAuth, async (req, res) => {
    try {
      const exemptions = await storage.getUserExemptionHistory(req.session.userId!);
      res.json(exemptions);
    } catch (error) {
      console.error("Error fetching user exemptions:", error);
      res.status(500).json({ message: "Failed to fetch user exemptions" });
    }
  });

  // Get user's redetermination reviews
  router.get("/api/user/redetermination-reviews", requireAuth, async (req, res) => {
    try {
      const sessionUserId = req.session.userId!;
      const viewAsUserId = req.query.viewAsUserId as string | undefined;
      
      let targetUserId = sessionUserId;
      
      // If viewAsUserId is provided, verify the requester has permission
      if (viewAsUserId && viewAsUserId !== sessionUserId) {
        const requestingUser = await storage.getUser(sessionUserId);
        
        // Only admins, state portal users, and case workers can view other users' data
        if (!requestingUser || !['admin', 'state_portal', 'case_worker'].includes(requestingUser.userRole)) {
          return res.status(403).json({ message: "Not authorized to view this user's data" });
        }
        
        // Verify the target user exists
        const targetUser = await storage.getUser(viewAsUserId);
        if (!targetUser) {
          return res.status(404).json({ message: "User not found" });
        }
        
        // State portal users can only view users in their assigned state
        if (requestingUser.userRole === 'state_portal') {
          const requesterState = await caseManagerStorage.getCaseManagerState(requestingUser.id);
          const targetEnrollee = await getEnrolleeByUserId(viewAsUserId);
          if (requesterState && (!targetEnrollee || targetEnrollee.medicaidState !== requesterState)) {
            return res.status(403).json({ message: "Not authorized to view users from other states" });
          }
        }
        
        targetUserId = viewAsUserId;
      }
      
      const reviews = await storage.getRedeterminationReviewsByUser(targetUserId);
      res.json(reviews);
    } catch (error) {
      console.error("Error fetching user redetermination reviews:", error);
      res.status(500).json({ message: "Failed to fetch redetermination reviews" });
    }
  });

  // Get monthly alerts for last 12 months
  router.get("/api/user/months/last-12-months", requireAuth, async (req, res) => {
    try {
      const userId = req.session.userId!;
      const now = new Date();
      const currentYear = now.getFullYear();
      const currentMonth = now.getMonth();
      
      const monthsData = [];
      
      // Get alerts for the last 12 months
      for (let i = 0; i < 12; i++) {
        const monthDate = new Date(currentYear, currentMonth - i, 1);
        const year = monthDate.getFullYear();
        const month = monthDate.getMonth() + 1;
        
        const alerts = await storage.getUserAlertsForMonth(userId, year, month);
        
        monthsData.push({
          month,
          year,
          alerts: alerts.map((alert: any) => ({
            id: alert.id,
            message: alert.message,
            severity: alert.severity
          }))
        });
      }
      
      res.json(monthsData);
    } catch (error) {
      console.error("Error fetching monthly alerts:", error);
      res.status(500).json({ message: "Failed to fetch monthly alerts" });
    }
  });

  // Get user's notification preferences
  router.get("/api/notification-preferences", requireAuth, async (req, res) => {
    try {
      const userId = req.session.userId!;
      const preferences = await storage.getNotificationPreferences(userId);
      res.json(preferences);
    } catch (error) {
      console.error("Error fetching notification preferences:", error);
      res.status(500).json({ message: "Failed to fetch notification preferences" });
    }
  });

  // Update user's notification preferences
  router.patch("/api/notification-preferences", requireAuth, async (req, res) => {
    try {
      const userId = req.session.userId!;
      
      // Validate the request body - expect array of preferences
      const preferencesSchema = z.array(insertNotificationPreferenceSchema.omit({ userId: true }));
      const validatedPreferences = preferencesSchema.parse(req.body);
      
      // Add userId to each preference
      const preferencesWithUserId = validatedPreferences.map(pref => ({
        ...pref,
        userId,
      }));
      
      await storage.upsertNotificationPreferences(userId, preferencesWithUserId);
      
      // Return updated preferences
      const updatedPreferences = await storage.getNotificationPreferences(userId);
      res.json(updatedPreferences);
    } catch (error) {
      console.error("Error updating notification preferences:", error);
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: "Invalid preferences data", errors: error.errors });
      }
      res.status(500).json({ message: "Failed to update notification preferences" });
    }
  });
}
