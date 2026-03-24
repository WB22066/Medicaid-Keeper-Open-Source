import { type Express } from "express";
import type { IStorage } from "../../storage";
import crypto from "crypto";
import { sendEmail, generateEmailVerificationEmail } from "../../sendgrid";

export function setupUserManagementRoutes(
  app: Express,
  storage: IStorage,
  requireAdmin: (req: any, res: any, next: any) => Promise<void>
) {
  // Delete user account
  app.delete("/api/admin/delete-user/:userId", requireAdmin, async (req, res) => {
    try {
      const { userId } = req.params;
      
      const user = await storage.getUser(userId);
      if (!user) {
        return res.status(404).json({ message: "User not found" });
      }
      
      if (userId === req.session.userId) {
        return res.status(403).json({ message: "Cannot delete your own account" });
      }
      
      console.log(`🗑️ Admin ${req.session.userId} attempting to delete user: ${user.username} (verified: ${user.emailVerified})`);
      
      if (!user.emailVerified) {
        console.log(`⚠️ Deleting unverified user account: ${user.username} (${user.email})`);
      }
      
      const success = await storage.deleteUser(userId);
      
      if (!success) {
        return res.status(500).json({ message: "Failed to delete user" });
      }
      
      const userType = user.emailVerified ? "verified user" : "unverified user";
      console.log(`✅ Successfully deleted ${userType}: ${user.username}`);
      res.json({ 
        message: "User deleted successfully",
        deletedUser: {
          username: user.username,
          email: user.email,
          wasVerified: user.emailVerified
        }
      });
    } catch (error) {
      console.error("Error deleting user:", error);
      res.status(500).json({ message: "Failed to delete user" });
    }
  });

  // Resend verification email
  app.post("/api/admin/resend-verification/:userId", requireAdmin, async (req, res) => {
    try {
      const { userId } = req.params;
      const user = await storage.getUser(userId);
      
      if (!user) {
        return res.status(404).json({ error: "User not found" });
      }
      
      if (user.emailVerified) {
        return res.status(400).json({ error: "User is already verified" });
      }
      
      const verificationToken = crypto.randomBytes(32).toString('hex');
      const verificationExpiry = new Date(Date.now() + 24 * 60 * 60 * 1000);
      
      await storage.setEmailVerificationToken(user.email, verificationToken, verificationExpiry);
      
      try {
        const emailContent = generateEmailVerificationEmail(
          user.firstName,
          `${process.env.VITE_APP_URL || 'http://localhost:5000'}/verify-email?token=${verificationToken}`
        );
        
        await sendEmail({
          to: user.email,
          subject: emailContent.subject,
          html: emailContent.html,
          text: emailContent.text
        });
        
        res.json({ 
          message: "Verification email sent successfully",
          email: user.email
        });
      } catch (emailError) {
        console.error("Error sending verification email:", emailError);
        return res.status(500).json({ error: "Failed to send verification email" });
      }
    } catch (error) {
      console.error("Error resending verification:", error);
      res.status(500).json({ error: "Failed to resend verification" });
    }
  });
}
