import { type Express, Request } from "express";
import { type IStorage } from "../storage/interfaces";
import { getEnrolleeByUserId } from "../storage/user-storage";
import { caseManagerStorage } from "../storage/case-manager-storage";

export function registerAnalyticsRoutes(app: Express, storage: IStorage, requireAuth: any) {
  // Exemption Drill-down API - get individual exemptions filtered by month or type
  app.get("/api/exemption-analytics/drilldown", requireAuth, async (req: Request, res: any) => {
    try {
      const user = await storage.getUser(req.session.userId!);
      
      if (!user || (user.userRole !== 'state_portal' && user.userRole !== 'case_worker' && !user.isAdmin)) {
        return res.status(403).json({ message: "Access denied - requires case manager or state admin role" });
      }

      const userState = await caseManagerStorage.getCaseManagerState(user.id);
      if (!userState) {
        return res.status(400).json({ message: "No state assigned to user" });
      }

      const month = req.query.month as string | undefined; // Format: YYYY-MM
      const exemptionType = req.query.exemptionType as string | undefined;
      const status = req.query.status as string | undefined;
      const summaryType = req.query.summaryType as string | undefined; // 'active', 'expired', 'newThisMonth', 'total'

      console.log('[DRILLDOWN] Params:', { month, exemptionType, status, summaryType });

      const exemptions = await storage.getExemptionDrilldown(userState, month, exemptionType, status, summaryType);
      console.log('[DRILLDOWN] Results count:', exemptions.length);
      res.json(exemptions);
    } catch (error) {
      console.error("Error fetching exemption drilldown:", error);
      res.status(500).json({ message: "Failed to fetch exemption drilldown" });
    }
  });

  // Exemption Analytics API - aggregated exemption data for CM/State Admin dashboards
  app.get("/api/exemption-analytics", requireAuth, async (req: Request, res: any) => {
    try {
      const user = await storage.getUser(req.session.userId!);
      
      // Only case managers and state admins can access analytics
      if (!user || (user.userRole !== 'state_portal' && user.userRole !== 'case_worker' && !user.isAdmin)) {
        return res.status(403).json({ message: "Access denied - requires case manager or state admin role" });
      }

      const userState = await caseManagerStorage.getCaseManagerState(user.id);
      if (!userState) {
        return res.status(400).json({ message: "No state assigned to user" });
      }

      // Parse query parameters
      const startDate = req.query.startDate ? new Date(req.query.startDate as string) : new Date(new Date().setMonth(new Date().getMonth() - 12));
      const endDate = req.query.endDate ? new Date(req.query.endDate as string) : new Date();
      const exemptionType = req.query.exemptionType as string | undefined;
      const status = req.query.status as string | undefined;

      // Get all exemption history for users in this state
      const analytics = await storage.getExemptionAnalytics(userState, startDate, endDate, exemptionType, status);
      
      res.json(analytics);
    } catch (error) {
      console.error("Error fetching exemption analytics:", error);
      res.status(500).json({ message: "Failed to fetch exemption analytics" });
    }
  });
}
