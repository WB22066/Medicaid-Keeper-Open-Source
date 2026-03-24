import { type Express } from "express";
import type { IStorage } from "../../storage";

export function setupAlertRulesRoutes(
  app: Express,
  storage: IStorage,
  requireStatePortalAccess: (req: any, res: any, next: any) => Promise<void>
) {
  // GET alert rules for a state
  app.get("/api/admin/alert-rules/:state", requireStatePortalAccess, async (req, res) => {
    try {
      const { state } = req.params;
      const rules = await storage.getAlertRulesByState(state);
      res.json(rules);
    } catch (error) {
      console.error("Error fetching alert rules:", error);
      res.status(500).json({ message: "Failed to fetch alert rules" });
    }
  });

  // Update individual alert rule
  app.patch("/api/admin/alert-rules/:ruleId", requireStatePortalAccess, async (req, res) => {
    try {
      const { ruleId } = req.params;
      const updates = req.body;
      
      // Validate that user can only update certain fields
      const allowedFields = ['thresholds', 'points', 'active'];
      const hasInvalidFields = Object.keys(updates).some(key => !allowedFields.includes(key));
      
      if (hasInvalidFields) {
        return res.status(400).json({ 
          message: "Only thresholds, points, and active status can be modified" 
        });
      }
      
      const rule = await storage.updateAlertRule(ruleId, updates);
      
      if (!rule) {
        return res.status(404).json({ message: "Alert rule not found" });
      }
      
      res.json(rule);
    } catch (error) {
      console.error("Error updating alert rule:", error);
      res.status(500).json({ message: "Failed to update alert rule" });
    }
  });

  // Reset alert rules for a state to defaults
  app.post("/api/admin/alert-rules/:state/reset", requireStatePortalAccess, async (req, res) => {
    try {
      const { state } = req.params;
      await storage.resetStateRulesToDefaults(state);
      const rules = await storage.getAlertRulesByState(state);
      res.json(rules);
    } catch (error) {
      console.error("Error resetting alert rules:", error);
      res.status(500).json({ message: "Failed to reset alert rules" });
    }
  });
}
