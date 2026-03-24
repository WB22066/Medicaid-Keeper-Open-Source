import { type Express } from "express";
import type { IStorage } from "../../storage";
import { sendEmail, generateCaseWorkerInvitationEmail } from "../../sendgrid";
import { caseManagerStorage } from "../../storage/case-manager-storage";

export function setupCaseWorkerManagementRoutes(
  app: Express,
  storage: IStorage,
  requireAdminOrStatePortal: (req: any, res: any, next: any) => Promise<void>
) {
  // Get all case workers for a state (state admin only)
  app.get("/api/admin/case-workers", requireAdminOrStatePortal, async (req, res) => {
    try {
      if (!req.session.userId) {
        return res.status(401).json({ message: "Authentication required" });
      }
      
      const currentUser = await storage.getUser(req.session.userId);
      if (!currentUser) {
        return res.status(401).json({ message: "User not found" });
      }
      
      // Determine the state to filter by
      const stateFilter = await caseManagerStorage.getCaseManagerState(currentUser.id);
      if (!stateFilter) {
        return res.status(400).json({ message: "No state assigned to your account" });
      }
      
      const caseWorkers = await storage.getCaseManagersByState(stateFilter);
      res.json(caseWorkers);
    } catch (error) {
      console.error("Error fetching case workers:", error);
      res.status(500).json({ message: "Failed to fetch case workers" });
    }
  });

  // Invite a new case worker (state admin only)
  app.post("/api/admin/case-workers/invite", requireAdminOrStatePortal, async (req, res) => {
    try {
      if (!req.session.userId) {
        return res.status(401).json({ message: "Authentication required" });
      }
      
      const currentUser = await storage.getUser(req.session.userId);
      if (!currentUser) {
        return res.status(401).json({ message: "User not found" });
      }
      
      const stateFilter = await caseManagerStorage.getCaseManagerState(currentUser.id);
      if (!stateFilter) {
        return res.status(400).json({ message: "No state assigned to your account" });
      }
      
      const { email, firstName, lastName, exemptionFilters } = req.body;
      
      if (!email || !firstName || !lastName) {
        return res.status(400).json({ message: "Email, first name, and last name are required" });
      }
      
      // Check if email already exists
      const existingUser = await storage.getUserByEmail(email);
      if (existingUser) {
        return res.status(400).json({ message: "A user with this email already exists" });
      }
      
      // Generate secure invitation token
      const { randomBytes } = await import('crypto');
      const invitationToken = randomBytes(32).toString('hex');
      
      // Create the user account (no password yet)
      const newUser = await storage.createUser({
        email: email.trim(),
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        username: email.trim(), // Use email as username initially
      });
      
      // Set user role
      await storage.updateUserRole(newUser.id, 'case_worker');
      
      // Create case manager record with state
      await storage.createCaseManager({
        userId: newUser.id,
        state: stateFilter,
        exemptionFilters: exemptionFilters || [],
        invitationStatus: 'pending',
        invitedBy: currentUser.id,
        invitedAt: new Date(),
        isActive: false, // Will be activated when they accept invitation
      });
      
      // Set invitation token using the resendInvitation method
      await storage.resendInvitation(newUser.id, invitationToken);
      
      // Send invitation email
      const baseUrl = process.env.REPLIT_DOMAINS 
        ? `https://${process.env.REPLIT_DOMAINS.split(',')[0]}`
        : (process.env.REPLIT_DEV_DOMAIN || 'http://localhost:5000');
      const invitationLink = `${baseUrl}/accept-invitation/${invitationToken}`;
      
      const emailTemplate = generateCaseWorkerInvitationEmail(invitationLink, firstName.trim(), stateFilter);
      const emailSent = await sendEmail({
        to: email.trim(),
        subject: emailTemplate.subject,
        text: emailTemplate.text,
        html: emailTemplate.html,
      });
      
      console.log(`📧 Case worker invitation sent to ${email}: ${invitationLink}`);
      
      res.json({ 
        message: "Invitation sent successfully",
        invitationToken // For development/testing purposes
      });
    } catch (error) {
      console.error("Error inviting case worker:", error);
      res.status(500).json({ message: "Failed to send invitation" });
    }
  });

  // Update case worker exemption filters (state admin only)
  app.put("/api/admin/case-workers/:userId/filters", requireAdminOrStatePortal, async (req, res) => {
    try {
      if (!req.session.userId) {
        return res.status(401).json({ message: "Authentication required" });
      }
      
      const currentUser = await storage.getUser(req.session.userId);
      if (!currentUser) {
        return res.status(401).json({ message: "User not found" });
      }
      
      const { userId } = req.params;
      const { exemptionFilters } = req.body;
      
      if (!Array.isArray(exemptionFilters)) {
        return res.status(400).json({ message: "exemptionFilters must be an array" });
      }
      
      // Verify the case worker belongs to the same state
      const targetUser = await storage.getUser(userId);
      if (!targetUser) {
        return res.status(404).json({ message: "User not found" });
      }
      
      const stateFilter = await caseManagerStorage.getCaseManagerState(currentUser.id);
      const targetState = await caseManagerStorage.getCaseManagerState(userId);
      if (targetState !== stateFilter) {
        return res.status(403).json({ message: "Access denied: user not in your state" });
      }
      
      const updated = await storage.updateCaseManagerFilters(userId, exemptionFilters);
      
      if (!updated) {
        return res.status(404).json({ message: "Case manager not found" });
      }
      
      res.json(updated);
    } catch (error) {
      console.error("Error updating case worker filters:", error);
      res.status(500).json({ message: "Failed to update exemption filters" });
    }
  });

  // Toggle case worker role (promote to state_portal or demote to case_worker)
  app.put("/api/admin/case-workers/:userId/role", requireAdminOrStatePortal, async (req, res) => {
    try {
      if (!req.session.userId) {
        return res.status(401).json({ message: "Authentication required" });
      }
      
      const currentUser = await storage.getUser(req.session.userId);
      if (!currentUser) {
        return res.status(401).json({ message: "User not found" });
      }
      
      const { userId } = req.params;
      const { newRole } = req.body;
      
      if (newRole !== 'case_worker' && newRole !== 'state_portal') {
        return res.status(400).json({ message: "Invalid role. Must be 'case_worker' or 'state_portal'" });
      }
      
      // Verify the user belongs to the same state
      const targetUser = await storage.getUser(userId);
      if (!targetUser) {
        return res.status(404).json({ message: "User not found" });
      }
      
      const stateFilter = await caseManagerStorage.getCaseManagerState(currentUser.id);
      const targetState = await caseManagerStorage.getCaseManagerState(userId);
      if (targetState !== stateFilter) {
        return res.status(403).json({ message: "Access denied: user not in your state" });
      }
      
      // Update the user's role
      const updatedUser = await storage.updateUserRole(userId, newRole, stateFilter);
      
      if (!updatedUser) {
        return res.status(404).json({ message: "Failed to update role" });
      }
      
      const { password, ...userWithoutPassword } = updatedUser;
      res.json(userWithoutPassword);
    } catch (error) {
      console.error("Error toggling case worker role:", error);
      res.status(500).json({ message: "Failed to toggle role" });
    }
  });

  // Toggle case worker active status (enable/disable)
  app.put("/api/admin/case-workers/:userId/active", requireAdminOrStatePortal, async (req, res) => {
    try {
      if (!req.session.userId) {
        return res.status(401).json({ message: "Authentication required" });
      }
      
      const currentUser = await storage.getUser(req.session.userId);
      if (!currentUser) {
        return res.status(401).json({ message: "User not found" });
      }
      
      const { userId } = req.params;
      const { isActive } = req.body;
      
      if (typeof isActive !== 'boolean') {
        return res.status(400).json({ message: "isActive must be a boolean" });
      }
      
      // Verify the user belongs to the same state
      const targetUser = await storage.getUser(userId);
      if (!targetUser) {
        return res.status(404).json({ message: "User not found" });
      }
      
      const stateFilter = await caseManagerStorage.getCaseManagerState(currentUser.id);
      const targetState = await caseManagerStorage.getCaseManagerState(userId);
      if (targetState !== stateFilter) {
        return res.status(403).json({ message: "Access denied: user not in your state" });
      }
      
      const success = await storage.toggleCaseManagerActive(userId, isActive);
      
      if (!success) {
        return res.status(404).json({ message: "Case manager not found" });
      }
      
      res.json({ message: `Case worker ${isActive ? 'enabled' : 'disabled'} successfully` });
    } catch (error) {
      console.error("Error toggling case worker active status:", error);
      res.status(500).json({ message: "Failed to toggle active status" });
    }
  });

  // Resend invitation email (state admin only)
  app.post("/api/admin/case-workers/:userId/resend-invitation", requireAdminOrStatePortal, async (req, res) => {
    try {
      console.log("📧 Resend invitation endpoint hit for userId:", req.params.userId);
      if (!req.session.userId) {
        return res.status(401).json({ message: "Authentication required" });
      }
      
      const currentUser = await storage.getUser(req.session.userId);
      if (!currentUser) {
        return res.status(401).json({ message: "User not found" });
      }
      
      const { userId } = req.params;
      
      // Verify the user belongs to the same state
      const targetUser = await storage.getUser(userId);
      if (!targetUser) {
        return res.status(404).json({ message: "User not found" });
      }
      
      const stateFilter = await caseManagerStorage.getCaseManagerState(currentUser.id);
      const targetState = await caseManagerStorage.getCaseManagerState(userId);
      if (targetState !== stateFilter) {
        return res.status(403).json({ message: "Access denied: user not in your state" });
      }
      
      // Generate new invitation token
      const { randomBytes } = await import('crypto');
      const newToken = randomBytes(32).toString('hex');
      
      const success = await storage.resendInvitation(userId, newToken);
      
      if (!success) {
        return res.status(404).json({ message: "Case manager not found" });
      }
      
      // Send invitation email
      const baseUrl = process.env.REPLIT_DOMAINS 
        ? `https://${process.env.REPLIT_DOMAINS.split(',')[0]}`
        : (process.env.REPLIT_DEV_DOMAIN || 'http://localhost:5000');
      const invitationLink = `${baseUrl}/accept-invitation/${newToken}`;
      
      const emailTemplate = generateCaseWorkerInvitationEmail(invitationLink, targetUser.firstName, stateFilter || 'your state');
      await sendEmail({
        to: targetUser.email,
        subject: emailTemplate.subject,
        text: emailTemplate.text,
        html: emailTemplate.html,
      });
      
      console.log(`📧 Case worker invitation resent to ${targetUser.email}: ${invitationLink}`);
      
      res.json({ 
        message: "Invitation resent successfully",
        invitationToken: newToken // For development/testing purposes
      });
    } catch (error) {
      console.error("Error resending invitation:", error);
      res.status(500).json({ message: "Failed to resend invitation" });
    }
  });
}
