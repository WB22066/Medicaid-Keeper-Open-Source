import { type Express } from "express";
import type { IStorage } from "../storage";
import { getEnrolleeByUserId } from "../storage/user-storage";
import { requireJWTAuth, getUserIdFromJWT } from "../auth-jwt";

export function registerMobileApiRoutes(app: Express, storage: IStorage) {
  // Mobile Dashboard Summary - All dashboard data in one call
  app.get("/api/mobile/dashboard", requireJWTAuth, async (req, res) => {
    try {
      const userId = getUserIdFromJWT(req);
      if (!userId) {
        return res.status(401).json({ message: "User not found" });
      }

      // Get user data
      const user = await storage.getUser(userId);
      if (!user) {
        return res.status(404).json({ message: "User not found" });
      }
      const enrolleeData = await getEnrolleeByUserId(userId);

      // Get current month info
      const now = new Date();
      const currentYear = now.getFullYear();
      const currentMonth = now.getMonth() + 1;
      const daysInMonth = new Date(currentYear, currentMonth, 0).getDate();
      const currentDay = now.getDate();
      const daysRemaining = daysInMonth - currentDay;

      // Get activities for current month
      const activities = await storage.getActivitiesForMonth(userId, currentYear, currentMonth);
      const currentMonthHours = activities.reduce((sum, a) => sum + parseFloat(a.hours || "0"), 0);

      // Get user alerts
      const alerts = await storage.getUserAlertsWithActivities(userId);
      const unreadAlerts = alerts.filter((a) => !a.isCleared);

      // Get active exemptions
      const allExemptions = await storage.getUserExemptionHistory(userId);
      const exemptions = allExemptions.filter((e: any) => e.status === "approved");
      const pendingExemptions = allExemptions.filter((e: any) => e.status === "requested");

      // Get redetermination reviews
      const reviews = await storage.getRedeterminationReviewsByUser(userId);
      const openReviews = reviews.filter(
        (r: any) => r.currentState !== "approved" && r.currentState !== "suspended" && r.currentState !== "closed"
      );

      // Determine compliance status
      let complianceStatus = "Non-Compliant";
      const requiredHours = 80; // Default requirement
      
      if (exemptions.length > 0) {
        complianceStatus = "Exempt";
      } else if (currentMonthHours >= requiredHours) {
        complianceStatus = "Compliant";
      }

      // Build response
      const dashboardData = {
        user: {
          id: user.id,
          firstName: user.firstName,
          lastName: user.lastName,
          email: user.email,
          medicaidId: enrolleeData?.medicaidId || null,
          medicaidState: enrolleeData?.medicaidState || null,
          preferredLanguage: user.preferredLanguage,
        },
        compliance: {
          currentMonthHours: Math.round(currentMonthHours * 100) / 100,
          requiredHours,
          daysRemaining,
          currentMonth,
          currentYear,
          status: complianceStatus,
          isExempt: exemptions.length > 0,
        },
        alerts: {
          unreadCount: unreadAlerts.length,
          totalCount: alerts.length,
          recent: unreadAlerts.slice(0, 5).map((a) => ({
            id: a.id,
            alertType: a.alertType,
            message: a.message,
            severity: a.severity,
            createdAt: a.createdAt,
          })),
        },
        exemptions: {
          activeCount: exemptions.length,
          pendingCount: pendingExemptions.length,
          active: exemptions.slice(0, 3).map((e: any) => ({
            id: e.id,
            exemptionName: e.exemptionName,
            status: e.status,
            expirationDate: e.expirationDate,
          })),
        },
        redetermination: {
          nextDue: user.nextRedeterminationDue,
          openReviewCount: openReviews.length,
          openReviews: openReviews.slice(0, 3).map((r: any) => ({
            id: r.id,
            currentState: r.currentState,
            stateName: r.stateName,
            dueDate: r.dueDate,
          })),
        },
        recentActivities: activities.slice(0, 5).map((a) => ({
          id: a.id,
          type: a.type,
          description: a.description,
          hours: a.hours,
          activityStartDate: a.activityStartDate,
        })),
      };

      res.json(dashboardData);
    } catch (error) {
      console.error("Mobile dashboard error:", error);
      res.status(500).json({ message: "Failed to load dashboard" });
    }
  });
}
