import { type Express, Request } from "express";
import type { IStorage } from "../storage";
import { getEnrolleeByUserId } from "../storage/user-storage";
import crypto from "crypto";
import { UAParser } from "ua-parser-js";
import { z } from "zod";
import { eq, and, gt } from "drizzle-orm";
import { 
  registerSchema, 
  loginSchema, 
  changePasswordSchema, 
  forgotPasswordSchema, 
  resetPasswordSchema,
  verifyEmailSchema,
  resendVerificationSchema,
  magicLinkTokens
} from "@shared/schema";
import { validateAndNormalizePhone } from "@shared/phoneUtils";
import { db } from "../db";
import { 
  sendEmail, 
  generatePasswordResetEmail, 
  generateAdminNotificationEmail, 
  generateEmailVerificationEmail,
  generateMagicLinkEmail
} from "../sendgrid";
import { getIPGeolocation } from "../ip-geolocation";
import { smsService } from "../sms-service";
import { appConfig } from '../config/app-config';

function isPhoneInput(input: string): boolean {
  const digitsOnly = input.replace(/\D/g, '');
  return digitsOnly.length >= 10 && !input.includes('@');
}

function generateSixDigitCode(): string {
  return Math.floor(100000 + Math.random() * 900000).toString();
}

export function registerAuthApiRoutes(
  app: Express,
  storage: IStorage,
  requireAuth: (req: Request, res: any, next: any) => Promise<void>
) {
  // Registration
  app.post("/api/register", async (req, res) => {
    try {
      const validatedData = registerSchema.parse(req.body);
      
      // Check for existing email
      const existingEmail = await storage.getUserByEmail(validatedData.email);
      if (existingEmail) {
        return res.status(400).json({ 
          message: "This email address is already registered. Please use a different email or try logging in instead.",
          field: "email"
        });
      }
      
      // Check for existing cell number (only if provided)
      if (validatedData.cellNumber) {
        const existingPhone = await storage.getUserByPhoneNumber(validatedData.cellNumber);
        if (existingPhone) {
          return res.status(400).json({ 
            message: "This phone number is already registered. Please use a different phone number or try logging in instead.",
            field: "cellNumber"
          });
        }
      }
      
      const user = await storage.registerUser(validatedData);
      
      // Generate email verification token
      const verificationToken = crypto.randomBytes(32).toString('hex');
      const verificationExpiry = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 hours
      
      await storage.setEmailVerificationToken(user.email, verificationToken, verificationExpiry);
      
      // Send email verification email
      try {
        const baseUrl = process.env.NODE_ENV === 'production' 
          ? `https://${req.get('host')}` 
          : `http://${req.get('host')}`;
        const verificationUrl = `${baseUrl}/verify-email?token=${verificationToken}`;
        
        const emailContent = generateEmailVerificationEmail(user.firstName, verificationUrl);
        
        console.log('📧 Sending email verification for new user:', user.username);
        const emailSent = await sendEmail({
          to: user.email,
          from: appConfig.fromEmail,
          subject: emailContent.subject,
          html: emailContent.html,
          text: emailContent.text,
        });
        
        if (emailSent) {
          console.log('✅ Email verification sent successfully for new user:', user.username);
        } else {
          console.error('❌ Failed to send email verification for new user:', user.username);
        }
      } catch (emailError) {
        console.error('Error sending email verification:', emailError);
        // Continue with registration even if email fails
      }
      
      // Send admin notification email about new registration
      try {
        const emailContent = generateAdminNotificationEmail(user.username || user.email, user.email, user.createdAt || new Date());
        
        console.log('📧 Sending admin notification for new user registration:', user.username);
        const emailSent = await sendEmail({
          to: appConfig.adminEmail,
          from: appConfig.fromEmail,
          subject: emailContent.subject,
          html: emailContent.html,
          text: emailContent.text,
        });
        
        if (emailSent) {
          console.log('✅ Admin notification email sent successfully for new user:', user.username);
        } else {
          console.error('❌ Failed to send admin notification email for new user:', user.username);
        }
      } catch (emailError) {
        console.error('Error sending admin notification email:', emailError);
      }
      
      res.status(201).json({ 
        message: "Registration successful! Please check your email to verify your account before logging in. If you don't see the email in a few minutes, please check your spam or junk folder.",
        emailSent: true
      });
    } catch (error: any) {
      if (error instanceof z.ZodError) {
        // Create user-friendly validation error messages
        const fieldErrors: { [key: string]: string } = {};
        const generalErrors: string[] = [];
        
        error.errors.forEach((err) => {
          const field = err.path[0] as string;
          if (field) {
            switch (field) {
              case 'username':
                fieldErrors[field] = 'Username is required and must be at least 3 characters long.';
                break;
              case 'email':
                fieldErrors[field] = 'Please enter a valid email address.';
                break;
              case 'password':
                fieldErrors[field] = 'Password must be at least 8 characters long.';
                break;
              case 'confirmPassword':
                fieldErrors[field] = 'Passwords do not match.';
                break;
              case 'firstName':
                fieldErrors[field] = 'First name is required.';
                break;
              case 'lastName':
                fieldErrors[field] = 'Last name is required.';
                break;
              case 'cellNumber':
                fieldErrors[field] = 'Please enter a valid phone number.';
                break;
              case 'address':
                fieldErrors[field] = 'Address is required.';
                break;
              case 'city':
                fieldErrors[field] = 'City is required.';
                break;
              case 'zipCode':
                fieldErrors[field] = 'ZIP code is required.';
                break;
              default:
                generalErrors.push(err.message);
            }
          } else {
            generalErrors.push(err.message);
          }
        });
        
        const message = Object.keys(fieldErrors).length > 0 
          ? 'Please fix the following errors:'
          : generalErrors.join(', ') || 'Please check your information and try again.';
          
        return res.status(400).json({ 
          message,
          fieldErrors,
          generalErrors
        });
      }
      
      // Handle specific known errors
      if (error.message && error.message.includes("Username already exists")) {
        return res.status(400).json({ 
          message: "This username is already taken. Please choose a different username.",
          field: "username"
        });
      }
      
      res.status(400).json({ 
        message: error.message || "We couldn't create your account. Please check your information and try again." 
      });
    }
  });

  // Login
  app.post("/api/login", async (req, res) => {
    try {
      const credentials = loginSchema.parse(req.body);
      
      // Parse user agent for browser information
      const parser = new UAParser(req.headers['user-agent']);
      const browserInfo = parser.getResult();
      
      // Get IP address
      const ipAddress = req.ip || req.connection.remoteAddress || req.socket.remoteAddress || 'unknown';
      
      // Get geolocation data (non-blocking, with fallback)
      const geoData = await getIPGeolocation(ipAddress);
      
      // Determine login method (username, email, or phone)
      const inputDigitsOnly = credentials.username.replace(/\D/g, '');
      const loginMethod = credentials.username.includes('@') ? 'email' : (inputDigitsOnly.length >= 10 ? 'phone' : 'username');
      
      const user = await storage.authenticateUser(credentials);
      
      if (!user) {
        // Log failed login attempt
        let unverifiedUser = await storage.getUserByUsername(credentials.username);
        if (!unverifiedUser) {
          unverifiedUser = await storage.getUserByEmail(credentials.username);
        }
        if (!unverifiedUser && inputDigitsOnly.length >= 10) {
          unverifiedUser = await storage.getUserByPhoneNumber(credentials.username);
        }
        
        if (unverifiedUser) {
          // Log failed login for existing user
          await storage.createUserLogin({
            userId: unverifiedUser.id,
            ipAddress,
            userAgent: req.headers['user-agent'] || '',
            browser: browserInfo.browser.name || 'Unknown',
            browserVersion: browserInfo.browser.version || 'Unknown',
            operatingSystem: browserInfo.os.name || 'Unknown',
            device: browserInfo.device.type || 'desktop',
            country: geoData.success ? `${geoData.city || ''}, ${geoData.regionName || ''}, ${geoData.country || ''}`.replace(/^, |, $/g, '') : undefined,
            city: geoData.city,
            timezone: geoData.timezone,
            loginMethod,
            sessionId: req.sessionID,
            successful: false,
            failureReason: unverifiedUser.emailVerified ? 'Invalid password' : 'Email not verified'
          });
          
          if (!unverifiedUser.emailVerified) {
            return res.status(403).json({ 
              message: "Your email address has not been verified. Please check your inbox and click the verification link to activate your account.",
              emailNotVerified: true,
              email: unverifiedUser.email
            });
          }
        }
        
        return res.status(401).json({ message: "Invalid username or password" });
      }
      
      // Check if case worker account is disabled
      if (user.userRole === 'case_worker' || user.userRole === 'state_portal') {
        const caseManager = await storage.getCaseManager(user.id);
        if (caseManager && !caseManager.isActive) {
          // Log failed login attempt
          await storage.createUserLogin({
            userId: user.id,
            ipAddress,
            userAgent: req.headers['user-agent'] || '',
            browser: browserInfo.browser.name || 'Unknown',
            browserVersion: browserInfo.browser.version || 'Unknown',
            operatingSystem: browserInfo.os.name || 'Unknown',
            device: browserInfo.device.type || 'desktop',
            country: geoData.success ? `${geoData.city || ''}, ${geoData.regionName || ''}, ${geoData.country || ''}`.replace(/^, |, $/g, '') : undefined,
            city: geoData.city,
            timezone: geoData.timezone,
            loginMethod,
            sessionId: req.sessionID,
            successful: false,
            failureReason: 'Account disabled'
          });
          
          return res.status(403).json({ 
            message: "Your account has been disabled. Please contact your state administrator for assistance."
          });
        }
        
        // Update last login for case workers
        if (caseManager) {
          await storage.updateCaseManager(user.id, { lastLogin: new Date() });
        }
      }
      
      // Log successful login
      await storage.createUserLogin({
        userId: user.id,
        ipAddress,
        userAgent: req.headers['user-agent'] || '',
        browser: browserInfo.browser.name || 'Unknown',
        browserVersion: browserInfo.browser.version || 'Unknown',
        operatingSystem: browserInfo.os.name || 'Unknown',
        device: browserInfo.device.type || 'desktop',
        country: geoData.success ? `${geoData.city || ''}, ${geoData.regionName || ''}, ${geoData.country || ''}`.replace(/^, |, $/g, '') : undefined,
        city: geoData.city,
        timezone: geoData.timezone,
        loginMethod,
        sessionId: req.sessionID,
        successful: true
      });
      
      req.session.userId = user.id;
      
      // Ensure alert rules exist for user's state
      const enrolleeData = await getEnrolleeByUserId(user.id);
      const medicaidState = enrolleeData?.medicaidState;
      if (medicaidState) {
        try {
          await storage.ensureStateRulesExist(medicaidState);
        } catch (error) {
          console.error(`Failed to initialize alert rules for state ${medicaidState}:`, error);
        }
        
        // Ensure redetermination config exists for user's state
        try {
          await storage.ensureStateRedeterminationConfigExists(medicaidState);
        } catch (error) {
          console.error(`Failed to initialize redetermination config for state ${medicaidState}:`, error);
        }
      }
      
      res.json({ 
        id: user.id, 
        username: user.username,
        firstName: user.firstName,
        lastName: user.lastName
      });
    } catch (error) {
      console.error('Login error:', error);
      if (error instanceof z.ZodError) {
        return res.status(400).json({ 
          message: "Please enter both username/email and password.", 
          errors: error.errors 
        });
      }
      res.status(500).json({ message: "Login failed. Please try again." });
    }
  });

  // Logout (POST)
  app.post("/api/logout", (req, res) => {
    req.session.destroy((err) => {
      if (err) {
        return res.status(500).json({ message: "Logout failed" });
      }
      res.json({ message: "Logged out successfully" });
    });
  });

  // Logout (GET) - Support GET logout as well for compatibility
  app.get("/api/logout", (req, res) => {
    req.session.destroy((err) => {
      if (err) {
        return res.status(500).json({ message: "Logout failed" });
      }
      res.json({ message: "Logged out successfully" });
    });
  });

  // Change password
  app.patch("/api/change-password", requireAuth, async (req, res) => {
    try {
      const userId = req.session.userId!;
      const validatedData = changePasswordSchema.parse(req.body);
      
      const success = await storage.changePassword(
        userId,
        validatedData.currentPassword,
        validatedData.newPassword
      );
      
      if (!success) {
        return res.status(400).json({ message: "Current password is incorrect" });
      }
      
      res.json({ message: "Password changed successfully" });
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ 
          message: "Invalid input",
          errors: error.errors
        });
      }
      console.error("Error changing password:", error);
      res.status(500).json({ message: "Failed to change password" });
    }
  });

  // Forgot password
  app.post("/api/forgot-password", async (req, res) => {
    try {
      const validatedData = forgotPasswordSchema.parse(req.body);
      const input = validatedData.email.trim();
      const isPhone = isPhoneInput(input);
      
      console.log(`🔍 Looking up user by ${isPhone ? 'phone' : 'email'}:`, input);
      let user: any = null;
      
      if (isPhone) {
        user = await storage.getUserByPhoneNumber(input);
      } else {
        user = await storage.getUserByEmail(input);
        if (!user) {
          user = await storage.getUserByUsername(input);
        }
      }
      
      if (!user) {
        console.log('❌ No user found with:', input);
        return res.json({ 
          message: isPhone 
            ? "If an account with that phone number exists, a reset code has been sent via text." 
            : "If an account with that email exists, a reset link has been sent.",
          method: isPhone ? 'sms' : 'email'
        });
      }
      
      console.log('✅ User found:', user.username);
      
      if (isPhone) {
        const resetCode = generateSixDigitCode();
        const resetTokenExpiry = new Date(Date.now() + 900000); // 15 minutes
        
        await storage.setPasswordResetToken(user.email || user.username, resetCode, resetTokenExpiry);
        
        try {
          const { normalized } = validateAndNormalizePhone(input);
          if (normalized) {
            await smsService.send(
              normalized,
              `Your ${appConfig.name} password reset code is: ${resetCode}\n\nThis code expires in 15 minutes. If you didn't request this, please ignore this message.`
            );
            console.log('📱 Password reset code sent via SMS to:', normalized);
          }
        } catch (smsError) {
          console.error('❌ Failed to send SMS reset code:', smsError);
          return res.status(500).json({ message: "Failed to send reset code via text" });
        }
        
        res.json({ 
          message: "If an account with that phone number exists, a reset code has been sent via text.",
          method: 'sms'
        });
      } else {
        const resetToken = crypto.randomBytes(32).toString('hex');
        const resetTokenExpiry = new Date(Date.now() + 3600000); // 1 hour
        
        const tokenSaved = await storage.setPasswordResetToken(input, resetToken, resetTokenExpiry);
        
        if (!tokenSaved) {
          return res.status(500).json({ message: "Failed to generate reset token" });
        }
        
        const resetUrl = `${req.protocol}://${req.get('host')}/reset-password?token=${resetToken}`;
        const emailContent = generatePasswordResetEmail(resetUrl, user.firstName);
        
        const emailSent = await sendEmail({
          to: input,
          from: appConfig.fromEmail,
          subject: emailContent.subject,
          html: emailContent.html,
          text: emailContent.text,
        });
        
        if (!emailSent) {
          console.error("❌ Failed to send password reset email to:", input);
          return res.status(500).json({ message: "Failed to send reset email" });
        }
        
        console.log('✅ Password reset email sent successfully to:', input);
        
        res.json({ 
          message: "If an account with that email exists, a reset link has been sent.",
          method: 'email'
        });
      }
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ 
          message: "Invalid input",
          errors: error.errors
        });
      }
      console.error("Error in forgot password:", error);
      res.status(500).json({ message: "Failed to process password reset request" });
    }
  });

  // Reset password
  app.post("/api/reset-password", async (req, res) => {
    try {
      const validatedData = resetPasswordSchema.parse(req.body);
      
      console.log('🔐 Password reset attempt with token:', validatedData.token.substring(0, 8) + '...');
      
      const success = await storage.resetPasswordWithToken(
        validatedData.token,
        validatedData.newPassword
      );
      
      if (!success) {
        console.log('❌ Password reset failed - invalid or expired token');
        return res.status(400).json({ message: "Invalid or expired reset token" });
      }
      
      console.log('✅ Password reset successful - token has been invalidated');
      res.json({ message: "Password reset successfully" });
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ 
          message: "Invalid input",
          errors: error.errors
        });
      }
      console.error("Error resetting password:", error);
      res.status(500).json({ message: "Failed to reset password" });
    }
  });

  // Delete user account
  app.delete("/api/account", requireAuth, async (req, res) => {
    try {
      const userId = req.session.userId!;
      
      const user = await storage.getUser(userId);
      
      const success = await storage.deleteUser(userId);
      
      if (!success) {
        return res.status(500).json({ message: "Failed to delete account" });
      }
      
      // Clear session
      req.session.destroy((err) => {
        if (err) {
          console.error("Error destroying session:", err);
        }
      });
      
      res.json({ message: "Account deleted successfully" });
    } catch (error) {
      console.error("Error deleting account:", error);
      res.status(500).json({ message: "Failed to delete account" });
    }
  });

  // Test email endpoint
  app.post("/api/test-email", async (req, res) => {
    try {
      const { to, subject, text } = req.body;
      
      if (!to || !subject) {
        return res.status(400).json({ error: "Missing required fields: to, subject" });
      }
      
      // Debug: Check environment variables
      console.log('📧 EMAIL DEBUG:');
      console.log('GMAIL_EMAIL:', process.env.GMAIL_EMAIL ? 'Set' : 'Not set');
      console.log('GMAIL_APP_PASSWORD:', process.env.GMAIL_APP_PASSWORD ? 'Set' : 'Not set');
      console.log('SENDGRID_API_KEY:', process.env.SENDGRID_API_KEY ? 'Set' : 'Not set');
      
      const emailSent = await sendEmail({
        to,
        from: appConfig.fromEmail,
        subject,
        text: text || `This is a test email from ${appConfig.name}`,
        html: `<p>${text || `This is a test email from ${appConfig.name}`}</p>`
      });
      
      if (emailSent) {
        res.json({ success: true, message: "Test email sent successfully" });
      } else {
        res.status(500).json({ success: false, message: "Failed to send test email" });
      }
    } catch (error) {
      console.error("Test email error:", error);
      res.status(500).json({ 
        success: false, 
        error: error instanceof Error ? error.message : "Unknown error" 
      });
    }
  });

  // Email verification routes
  app.get("/api/verify-email", async (req, res) => {
    try {
      console.log('🔍 Email verification attempt:', {
        query: req.query,
        userAgent: req.get('User-Agent'),
        ip: req.ip
      });
      
      const { token } = verifyEmailSchema.parse(req.query);
      
      console.log('🎫 Verifying token:', {
        tokenLength: token?.length,
        tokenPreview: token?.substring(0, 8) + '...',
        tokenType: typeof token
      });
      
      const user = await storage.verifyEmail(token);
      if (!user) {
        console.log('❌ Email verification failed - invalid/expired token:', {
          token: token?.substring(0, 8) + '...',
          tokenLength: token?.length
        });
        return res.status(400).json({ 
          message: "Invalid or expired verification token. Please request a new verification email." 
        });
      }
      
      console.log('✅ Email verified successfully for user:', {
        username: user.username,
        email: user.email,
        userId: user.id
      });
      
      res.json({ 
        message: "Email verified successfully! You can now log in to your account.",
        verified: true
      });
    } catch (error) {
      if (error instanceof z.ZodError) {
        console.log('❌ Email verification - invalid token format:', {
          errors: error.errors,
          query: req.query
        });
        return res.status(400).json({ 
          message: "Invalid verification token format", 
          errors: error.errors 
        });
      }
      console.error('❌ Email verification unexpected error:', {
        error: error instanceof Error ? error.message : String(error),
        stack: error instanceof Error ? error.stack : undefined,
        query: req.query
      });
      res.status(500).json({ message: "Email verification failed" });
    }
  });

  // Resend verification email
  app.post("/api/resend-verification", async (req, res) => {
    try {
      const { email } = resendVerificationSchema.parse(req.body);
      
      const user = await storage.getUserByEmail(email);
      if (!user) {
        return res.status(404).json({ message: "No account found with this email address" });
      }
      
      if (user.emailVerified) {
        return res.status(400).json({ message: "Email is already verified" });
      }
      
      // Generate new verification token
      const verificationToken = crypto.randomBytes(32).toString('hex');
      const verificationExpiry = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 hours
      
      await storage.setEmailVerificationToken(email, verificationToken, verificationExpiry);
      
      // Send verification email
      try {
        const baseUrl = process.env.NODE_ENV === 'production' 
          ? `https://${req.get('host')}` 
          : `http://${req.get('host')}`;
        const verificationUrl = `${baseUrl}/verify-email?token=${verificationToken}`;
        
        const emailContent = generateEmailVerificationEmail(user.firstName, verificationUrl);
        
        console.log('📧 Resending email verification for user:', user.username);
        const emailSent = await sendEmail({
          to: email,
          from: appConfig.fromEmail,
          subject: emailContent.subject,
          html: emailContent.html,
          text: emailContent.text,
        });
        
        if (emailSent) {
          console.log('✅ Verification email resent successfully for user:', user.username);
          res.json({ 
            message: "Verification email sent successfully! Please check your inbox.",
            emailSent: true 
          });
        } else {
          console.error('❌ Failed to resend verification email for user:', user.username);
          res.status(500).json({ message: "Failed to send verification email. Please try again." });
        }
      } catch (emailError) {
        console.error('Error resending verification email:', emailError);
        res.status(500).json({ message: "Failed to send verification email. Please try again." });
      }
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ 
          message: "Validation error", 
          errors: error.errors 
        });
      }
      console.error('Resend verification error:', error);
      res.status(500).json({ message: "Failed to resend verification email" });
    }
  });

  // Magic Link - Request (supports email or phone number)
  app.post("/api/magic-link/request", async (req, res) => {
    try {
      const { email } = req.body;
      
      if (!email) {
        return res.status(400).json({ message: "Email or phone number is required" });
      }

      const input = email.trim();
      const isPhone = isPhoneInput(input);
      
      let user: any = null;
      if (isPhone) {
        user = await storage.getUserByPhoneNumber(input);
      } else {
        user = await storage.getUserByEmail(input);
      }
      
      if (!user) {
        console.log(`🔮 Magic link requested for non-existent ${isPhone ? 'phone' : 'email'}:`, input);
        return res.json({ 
          message: isPhone 
            ? "If an account exists with this phone number, you'll receive a login code via text."
            : "If an account exists with this email, you'll receive a login link shortly.",
          method: isPhone ? 'sms' : 'email'
        });
      }

      if (isPhone) {
        const { normalized } = validateAndNormalizePhone(input);
        if (!normalized) {
          return res.status(400).json({ message: "Invalid phone number format" });
        }

        const code = generateSixDigitCode();
        const linkToken = crypto.randomBytes(32).toString('hex');
        const expiresAt = new Date(Date.now() + 15 * 60 * 1000); // 15 minutes
        const phoneKey = `phone:${normalized}`;

        await db.insert(magicLinkTokens).values([
          {
            id: crypto.randomUUID(),
            email: phoneKey,
            token: code,
            expiresAt,
            used: false,
          },
          {
            id: crypto.randomUUID(),
            email: phoneKey,
            token: linkToken,
            expiresAt,
            used: false,
          },
        ]);

        try {
          const host = req.get('host') || '';
          const isLocalhost = host.includes('localhost') || host.includes('127.0.0.1');
          const baseUrl = isLocalhost && process.env.REPLIT_DEV_DOMAIN
            ? `https://${process.env.REPLIT_DEV_DOMAIN}`
            : `https://${host}`;
          const magicLinkUrl = `${baseUrl}/auth/magic?token=${linkToken}`;

          await smsService.send(
            normalized,
            `Your ${appConfig.name} login code is: ${code}\n\nOr tap this link to log in instantly:\n${magicLinkUrl}\n\nExpires in 15 minutes.`
          );
          console.log('📱 Magic login code + link sent via SMS to:', normalized);
        } catch (smsError) {
          console.error('❌ Failed to send magic login SMS:', smsError);
        }

        res.json({ 
          message: "If an account exists with this phone number, you'll receive a login code and link via text.",
          method: 'sms'
        });
      } else {
        const token = crypto.randomBytes(32).toString('hex');
        const expiresAt = new Date(Date.now() + 15 * 60 * 1000); // 15 minutes

        await db.insert(magicLinkTokens).values({
          id: crypto.randomUUID(),
          email: user.email,
          token,
          expiresAt,
          used: false,
        });

        const host = req.get('host') || '';
        const isLocalhost = host.includes('localhost') || host.includes('127.0.0.1');
        const baseUrl = isLocalhost && process.env.REPLIT_DEV_DOMAIN
          ? `https://${process.env.REPLIT_DEV_DOMAIN}`
          : `https://${host}`;
        const magicLinkUrl = `${baseUrl}/auth/magic?token=${token}`;

        const emailContent = generateMagicLinkEmail(magicLinkUrl, user.firstName);
        const emailSent = await sendEmail({
          to: user.email,
          from: appConfig.fromEmail,
          subject: emailContent.subject,
          html: emailContent.html,
          text: emailContent.text,
        });

        if (emailSent) {
          console.log('🔮 Magic link email sent to:', user.email);
        } else {
          console.error('❌ Failed to send magic link email to:', user.email);
        }

        res.json({ 
          message: "If an account exists with this email, you'll receive a login link shortly.",
          method: 'email'
        });
      }
    } catch (error) {
      console.error('Magic link request error:', error);
      res.status(500).json({ message: "Failed to send magic link" });
    }
  });

  // Magic Link - Verify
  app.post("/api/magic-link/verify", async (req, res) => {
    try {
      const { token } = req.body;
      
      if (!token) {
        return res.status(400).json({ message: "Token is required" });
      }

      // Find the token
      const [magicToken] = await db.select()
        .from(magicLinkTokens)
        .where(
          and(
            eq(magicLinkTokens.token, token),
            eq(magicLinkTokens.used, false),
            gt(magicLinkTokens.expiresAt, new Date())
          )
        );

      if (!magicToken) {
        return res.status(400).json({ 
          message: "Invalid or expired magic link. Please request a new one." 
        });
      }

      // Mark token as used — also invalidate any sibling tokens for the same email/phone
      // (phone-based magic links generate both a code and a link token)
      await db.update(magicLinkTokens)
        .set({ used: true })
        .where(
          and(
            eq(magicLinkTokens.email, magicToken.email),
            eq(magicLinkTokens.used, false)
          )
        );

      // Get the user - handle phone-based tokens (stored as "phone:XXXXXXXXXX")
      let user;
      if (magicToken.email.startsWith('phone:')) {
        const phoneNumber = magicToken.email.replace('phone:', '');
        user = await storage.getUserByPhoneNumber(phoneNumber);
      } else {
        user = await storage.getUserByEmail(magicToken.email);
      }
      
      if (!user) {
        return res.status(400).json({ message: "User not found" });
      }

      // Create session
      req.session.userId = user.id;
      
      // Also mark email as verified if it wasn't already (skip for phone-only users)
      if (user.email && !user.emailVerified) {
        await storage.verifyEmail(user.email);
      }

      console.log('🔮 Magic login successful for:', user.email || user.username);

      res.json({ 
        success: true,
        user: {
          id: user.id,
          username: user.username,
          email: user.email,
          firstName: user.firstName,
          lastName: user.lastName,
          isAdmin: user.isAdmin,
          userRole: user.userRole,
        }
      });
    } catch (error) {
      console.error('Magic link verify error:', error);
      res.status(500).json({ message: "Failed to verify magic link" });
    }
  });
}
