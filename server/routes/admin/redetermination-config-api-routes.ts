import { type Express } from "express";
import type { IStorage } from "../../storage";

export function setupRedeterminationConfigRoutes(
  app: Express,
  storage: IStorage,
  requireStatePortalAccess: (req: any, res: any, next: any) => Promise<void>
) {
  // GET redetermination config for a state
  app.get("/api/admin/redetermination-config/:state", requireStatePortalAccess, async (req, res) => {
    try {
      const { state } = req.params;
      const config = await storage.getRedeterminationConfigByState(state);
      
      if (!config) {
        return res.status(404).json({ message: "Redetermination config not found" });
      }
      
      res.json(config);
    } catch (error) {
      console.error("Error fetching redetermination config:", error);
      res.status(500).json({ message: "Failed to fetch redetermination config" });
    }
  });

  // Update redetermination config for a state
  app.put("/api/admin/redetermination-config/:state", requireStatePortalAccess, async (req, res) => {
    try {
      const { state } = req.params;
      const updates = req.body;
      
      // Validate that user can only update certain fields
      const allowedFields = ['reviewFrequencyMonths', 'minCompliantMonthsToApprove', 'minCompliantMonthsToFlag', 'verificationMonthsRequired'];
      const hasInvalidFields = Object.keys(updates).some(key => !allowedFields.includes(key));
      
      if (hasInvalidFields) {
        return res.status(400).json({ 
          message: "Only reviewFrequencyMonths, minCompliantMonthsToApprove, minCompliantMonthsToFlag, and verificationMonthsRequired can be modified" 
        });
      }
      
      const config = await storage.updateRedeterminationConfig(state, updates);
      
      if (!config) {
        return res.status(404).json({ message: "Redetermination config not found" });
      }
      
      res.json(config);
    } catch (error) {
      console.error("Error updating redetermination config:", error);
      res.status(500).json({ message: "Failed to update redetermination config" });
    }
  });

  // Reset redetermination config for a state to defaults
  app.post("/api/admin/redetermination-config/:state/reset", requireStatePortalAccess, async (req, res) => {
    try {
      const { state } = req.params;
      await storage.resetStateRedeterminationConfigToDefaults(state);
      const config = await storage.getRedeterminationConfigByState(state);
      res.json(config);
    } catch (error) {
      console.error("Error resetting redetermination config:", error);
      res.status(500).json({ message: "Failed to reset redetermination config" });
    }
  });
}
