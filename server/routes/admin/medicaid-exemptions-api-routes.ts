import { type Express } from "express";
import type { IStorage } from "../../storage";

export function setupMedicaidExemptionsRoutes(
  app: Express,
  storage: IStorage,
  requireStatePortalAccess: (req: any, res: any, next: any) => Promise<void>
) {
  // GET medicaid exemptions for a state
  app.get("/api/admin/medicaid-exemptions/:state", requireStatePortalAccess, async (req, res) => {
    try {
      const { state } = req.params;
      const exemptions = await storage.getExemptionsByState(state);
      res.json(exemptions);
    } catch (error) {
      console.error("Error fetching medicaid exemptions:", error);
      res.status(500).json({ message: "Failed to fetch medicaid exemptions" });
    }
  });

  // Provision medicaid exemptions for a state (copy from DEFAULT)
  app.post("/api/admin/medicaid-exemptions/:state/provision", requireStatePortalAccess, async (req, res) => {
    try {
      const { state } = req.params;
      await storage.ensureStateExemptionsExist(state);
      const exemptions = await storage.getExemptionsByState(state);
      res.json(exemptions);
    } catch (error) {
      console.error("Error provisioning medicaid exemptions:", error);
      res.status(500).json({ message: "Failed to provision medicaid exemptions" });
    }
  });

  // Update individual medicaid exemption
  app.patch("/api/admin/medicaid-exemptions/:exemptionId", requireStatePortalAccess, async (req, res) => {
    try {
      const { exemptionId } = req.params;
      const updates = req.body;
      
      // Validate that user can only update certain fields
      const allowedFields = ['exemptionName', 'abbreviation', 'description', 'minDurationMonths', 'maxDurationMonths', 'defaultDurationMonths', 'allowsPermanent', 'isRenewable', 'defaultAgeForExemption', 'isActive', 'sortOrder'];
      const hasInvalidFields = Object.keys(updates).some(key => !allowedFields.includes(key));
      
      if (hasInvalidFields) {
        return res.status(400).json({ 
          message: "Only exemption details can be modified" 
        });
      }
      
      const exemption = await storage.updateMedicaidExemption(exemptionId, updates);
      
      if (!exemption) {
        return res.status(404).json({ message: "Medicaid exemption not found" });
      }
      
      res.json(exemption);
    } catch (error) {
      console.error("Error updating medicaid exemption:", error);
      res.status(500).json({ message: "Failed to update medicaid exemption" });
    }
  });

  // Reset medicaid exemptions for a state to defaults
  app.post("/api/admin/medicaid-exemptions/:state/reset", requireStatePortalAccess, async (req, res) => {
    try {
      const { state } = req.params;
      await storage.resetStateExemptionsToDefaults(state);
      const exemptions = await storage.getExemptionsByState(state);
      res.json(exemptions);
    } catch (error) {
      console.error("Error resetting medicaid exemptions:", error);
      res.status(500).json({ message: "Failed to reset medicaid exemptions" });
    }
  });
}
