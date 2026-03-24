import { type Express } from "express";
import type { IStorage } from "../../storage";
import { sendEmail, generatePasswordResetEmail } from "../../sendgrid";
import crypto from "crypto";
import { appConfig } from '../../config/app-config';

export function setupLoginPasswordManagementRoutes(
  app: Express,
  storage: IStorage,
  requireAdmin: (req: any, res: any, next: any) => Promise<void>
) {
  // Admin endpoint to get user login history
  app.get("/api/admin/user-logins/:userId", requireAdmin, async (req, res) => {
    try {
      const { userId } = req.params;
      const limit = parseInt(req.query.limit as string) || 50;
      
      const user = await storage.getUser(userId);
      if (!user) {
        return res.status(404).json({ message: "User not found" });
      }
      
      const loginHistory = await storage.getUserLogins(userId, limit);
      res.json(loginHistory);
    } catch (error) {
      console.error("Error fetching user login history:", error);
      res.status(500).json({ message: "Failed to fetch user login history" });
    }
  });

  // Admin endpoint to get last login for all users
  app.get("/api/admin/last-logins", requireAdmin, async (req, res) => {
    try {
      const users = await storage.getAllUsers();
      const lastLogins: Record<string, string> = {};
      
      // Get the most recent successful login for each user
      for (const user of users) {
        const loginHistory = await storage.getUserLogins(user.id, 1);
        const lastSuccessfulLogin = loginHistory.find(login => login.successful);
        
        if (lastSuccessfulLogin) {
          lastLogins[user.id] = lastSuccessfulLogin.createdAt.toISOString();
        }
      }
      
      res.json(lastLogins);
    } catch (error) {
      console.error("Error fetching last logins:", error);
      res.status(500).json({ message: "Failed to fetch last logins" });
    }
  });

  // Admin endpoint to send password reset to any user
  app.post("/api/admin/send-password-reset/:userId", requireAdmin, async (req, res) => {
    try {
      const { userId } = req.params;
      const adminUserId = req.session.userId!;
      
      // Get the admin user for logging
      const adminUser = await storage.getUser(adminUserId);
      if (!adminUser) {
        return res.status(401).json({ message: "Admin user not found" });
      }
      
      // Get the target user
      const user = await storage.getUser(userId);
      if (!user) {
        return res.status(404).json({ message: "User not found" });
      }
      
      // Verify user has an email address
      if (!user.email) {
        return res.status(400).json({ message: "User does not have an email address on file" });
      }
      
      console.log(`🔐 Admin ${adminUser.username} triggering password reset for user ${user.username} (${user.email})`);
      
      // Generate reset token
      const resetToken = crypto.randomBytes(32).toString('hex');
      const resetTokenExpiry = new Date(Date.now() + 3600000); // 1 hour from now
      
      // Save reset token to database
      const tokenSaved = await storage.setPasswordResetToken(user.email, resetToken, resetTokenExpiry);
      
      if (!tokenSaved) {
        return res.status(500).json({ message: "Failed to generate reset token" });
      }
      
      // Generate reset URL (uses current request host to ensure correct domain)
      const resetUrl = `${req.protocol}://${req.get('host')}/reset-password?token=${resetToken}`;
      
      // Generate email content
      const emailContent = generatePasswordResetEmail(resetUrl, user.firstName);
      
      // Send email
      console.log(`📧 Sending admin-triggered password reset email to: ${user.email}`);
      
      const emailSent = await sendEmail({
        to: user.email,
        from: appConfig.fromEmail,
        subject: emailContent.subject,
        html: emailContent.html,
        text: emailContent.text,
      });
      
      if (!emailSent) {
        console.error(`❌ Failed to send admin-triggered password reset email to: ${user.email}`);
        return res.status(500).json({ message: "Failed to send reset email" });
      }
      
      console.log(`✅ Admin-triggered password reset email sent successfully to: ${user.email} (triggered by ${adminUser.username})`);
      
      res.json({ 
        message: "Password reset email sent successfully",
        sentTo: user.email 
      });
    } catch (error) {
      console.error("Error sending admin-triggered password reset:", error);
      res.status(500).json({ message: "Failed to send password reset" });
    }
  });
}
