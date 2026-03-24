import { type Express, Request } from "express";
import type { IStorage } from "../storage";

export function setupCaseWorkerRoutes(
  app: Express,
  storage: IStorage,
  requireStatePortalAccess: (req: Request, res: any, next: any) => Promise<void>
) {
  app.get("/api/case-workers/me", requireStatePortalAccess, async (req, res) => {
    try {
      if (!req.session.userId) {
        return res.status(401).json({ message: "Authentication required" });
      }

      const currentUser = await storage.getUser(req.session.userId);
      if (!currentUser || currentUser.userRole !== 'case_worker') {
        return res.status(403).json({ message: "Only case workers can access this endpoint" });
      }

      const caseManager = await storage.getCaseManager(req.session.userId);
      if (!caseManager) {
        return res.status(404).json({ message: "Case manager record not found" });
      }

      res.json({
        id: caseManager.id,
        userId: caseManager.userId,
        exemptionFilters: caseManager.exemptionFilters,
        isActive: caseManager.isActive,
        lastLogin: caseManager.lastLogin,
      });
    } catch (error) {
      console.error("Error fetching case manager details:", error);
      res.status(500).json({ message: "Failed to fetch case manager details" });
    }
  });

  app.get("/api/case-workers/validate-token/:token", async (req, res) => {
    try {
      const { token } = req.params;
      const caseManager = await storage.validateInvitationToken(token);
      
      if (!caseManager) {
        return res.status(404).json({ message: "Invalid or expired invitation token" });
      }
      
      const user = await storage.getUser(caseManager.userId);
      if (!user) {
        return res.status(404).json({ message: "User not found" });
      }
      
      res.json({
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
      });
    } catch (error) {
      console.error("Error validating invitation token:", error);
      res.status(500).json({ message: "Failed to validate invitation token" });
    }
  });

  app.post("/api/case-workers/accept-invitation", async (req, res) => {
    try {
      const { token, password } = req.body;
      
      if (!token || !password) {
        return res.status(400).json({ message: "Token and password are required" });
      }
      
      if (password.length < 6) {
        return res.status(400).json({ message: "Password must be at least 6 characters" });
      }
      
      const result = await storage.acceptInvitation(token, password);
      
      if (!result) {
        return res.status(404).json({ message: "Invalid or expired invitation token" });
      }
      
      res.json({ 
        message: "Invitation accepted successfully",
        user: {
          id: result.user.id,
          email: result.user.email,
          firstName: result.user.firstName,
          lastName: result.user.lastName,
          role: result.user.userRole,
        }
      });
    } catch (error) {
      console.error("Error accepting invitation:", error);
      res.status(500).json({ message: "Failed to accept invitation" });
    }
  });
}
