import { type Express, Request } from "express";
import type { IStorage } from "../storage";
import { z } from "zod";
import { UAParser } from "ua-parser-js";
import { loginSchema } from "@shared/schema";
import {
  generateMobileAccessToken,
  generateRefreshToken,
  getRefreshTokenExpiry,
  requireJWTAuth,
  getUserIdFromJWT,
} from "../auth-jwt";

const mobileLoginSchema = loginSchema;

const refreshTokenSchema = z.object({
  refreshToken: z.string().min(1, "Refresh token is required"),
});

const pushTokenSchema = z.object({
  token: z.string().min(1, "Push token is required"),
  platform: z.enum(["ios", "android", "expo"]),
});

export function registerMobileAuthRoutes(
  app: Express,
  storage: IStorage
) {
  // Mobile Login - Returns JWT tokens instead of session
  app.post("/api/auth/mobile/login", async (req, res) => {
    try {
      const credentials = mobileLoginSchema.parse(req.body);

      // Parse user agent for device information
      const parser = new UAParser(req.headers["user-agent"]);
      const deviceInfo = parser.getResult();
      const deviceDescription = `${deviceInfo.device.vendor || "Unknown"} ${deviceInfo.device.model || "Device"} - ${deviceInfo.os.name || "Unknown OS"}`;

      // Authenticate user
      const user = await storage.authenticateUser(credentials);

      if (!user) {
        // Check if email not verified
        let unverifiedUser = await storage.getUserByUsername(credentials.username);
        if (!unverifiedUser) {
          unverifiedUser = await storage.getUserByEmail(credentials.username);
        }

        if (unverifiedUser && !unverifiedUser.emailVerified) {
          return res.status(403).json({
            message: "Your email address has not been verified. Please check your inbox and click the verification link.",
            emailNotVerified: true,
            email: unverifiedUser.email,
          });
        }

        return res.status(401).json({ message: "Invalid username or password" });
      }

      // Check if case worker account is disabled
      if (user.userRole === "case_worker" || user.userRole === "state_portal") {
        const caseManager = await storage.getCaseManager(user.id);
        if (caseManager && !caseManager.isActive) {
          return res.status(403).json({
            message: "Your account has been disabled. Please contact your state administrator.",
          });
        }
      }

      // Generate tokens
      const accessToken = generateMobileAccessToken(user);
      const refreshToken = generateRefreshToken();
      const refreshTokenExpiry = getRefreshTokenExpiry();

      // Store refresh token in database
      await storage.createMobileRefreshToken({
        userId: user.id,
        token: refreshToken,
        deviceInfo: deviceDescription,
        expiresAt: refreshTokenExpiry,
        isRevoked: false,
      });

      // Log successful login
      await storage.createUserLogin({
        userId: user.id,
        ipAddress: req.ip || req.connection.remoteAddress || "unknown",
        userAgent: req.headers["user-agent"] || "",
        browser: "Mobile App",
        browserVersion: deviceInfo.browser.version || "Unknown",
        operatingSystem: deviceInfo.os.name || "Unknown",
        device: deviceInfo.device.type || "mobile",
        loginMethod: "mobile-jwt",
        sessionId: refreshToken.substring(0, 32),
        successful: true,
      });

      // Return user data without sensitive fields
      const { password, resetToken, emailVerificationToken, ...safeUser } = user;

      res.json({
        accessToken,
        refreshToken,
        expiresIn: 3600, // 1 hour in seconds
        user: safeUser,
      });
    } catch (error) {
      console.error("Mobile login error:", error);
      if (error instanceof z.ZodError) {
        return res.status(400).json({
          message: "Please enter both username/email and password.",
          errors: error.errors,
        });
      }
      res.status(500).json({ message: "Login failed. Please try again." });
    }
  });

  // Refresh Token - Get new access token with token rotation for security
  app.post("/api/auth/mobile/refresh", async (req, res) => {
    try {
      const { refreshToken } = refreshTokenSchema.parse(req.body);

      // Find refresh token in database
      const storedToken = await storage.getMobileRefreshToken(refreshToken);

      if (!storedToken) {
        return res.status(401).json({ message: "Invalid refresh token" });
      }

      // Check if token is revoked
      if (storedToken.isRevoked) {
        return res.status(401).json({ message: "Refresh token has been revoked" });
      }

      // Check if token is expired
      if (new Date() > storedToken.expiresAt) {
        return res.status(401).json({ message: "Refresh token has expired" });
      }

      // Get user
      const user = await storage.getUser(storedToken.userId);
      if (!user) {
        return res.status(401).json({ message: "User not found" });
      }

      // Generate new access token
      const accessToken = generateMobileAccessToken(user);

      // Token rotation: Revoke old refresh token and issue new one
      await storage.revokeMobileRefreshToken(refreshToken);
      
      const newRefreshToken = generateRefreshToken();
      const refreshTokenExpiry = getRefreshTokenExpiry();
      
      await storage.createMobileRefreshToken({
        userId: user.id,
        token: newRefreshToken,
        deviceInfo: storedToken.deviceInfo,
        expiresAt: refreshTokenExpiry,
        isRevoked: false,
      });

      res.json({
        accessToken,
        refreshToken: newRefreshToken,
        expiresIn: 3600, // 1 hour in seconds
      });
    } catch (error) {
      console.error("Token refresh error:", error);
      if (error instanceof z.ZodError) {
        return res.status(400).json({
          message: "Refresh token is required",
          errors: error.errors,
        });
      }
      res.status(500).json({ message: "Failed to refresh token" });
    }
  });

  // Logout - Revoke refresh token
  app.post("/api/auth/mobile/logout", requireJWTAuth, async (req, res) => {
    try {
      const { refreshToken } = req.body;

      if (refreshToken) {
        // Revoke specific refresh token
        await storage.revokeMobileRefreshToken(refreshToken);
      } else {
        // Revoke all refresh tokens for user
        const userId = getUserIdFromJWT(req);
        if (userId) {
          await storage.revokeAllMobileRefreshTokens(userId);
        }
      }

      res.json({ message: "Logged out successfully" });
    } catch (error) {
      console.error("Mobile logout error:", error);
      res.status(500).json({ message: "Logout failed" });
    }
  });

  // Register Push Notification Token
  app.post("/api/user/push-token", requireJWTAuth, async (req, res) => {
    try {
      const userId = getUserIdFromJWT(req);
      if (!userId) {
        return res.status(401).json({ message: "User not found" });
      }

      const { token, platform } = pushTokenSchema.parse(req.body);

      // Update user with push token
      await storage.updateUser(userId, {
        pushNotificationToken: token,
        pushNotificationPlatform: platform,
      } as any);

      console.log(`📱 Push token registered for user ${userId} (${platform})`);

      res.json({ success: true, message: "Push token registered" });
    } catch (error) {
      console.error("Push token registration error:", error);
      if (error instanceof z.ZodError) {
        return res.status(400).json({
          message: "Invalid push token data",
          errors: error.errors,
        });
      }
      res.status(500).json({ message: "Failed to register push token" });
    }
  });

  // Remove Push Notification Token
  app.delete("/api/user/push-token", requireJWTAuth, async (req, res) => {
    try {
      const userId = getUserIdFromJWT(req);
      if (!userId) {
        return res.status(401).json({ message: "User not found" });
      }

      // Clear push token
      await storage.updateUser(userId, {
        pushNotificationToken: null,
        pushNotificationPlatform: null,
      } as any);

      console.log(`📱 Push token removed for user ${userId}`);

      res.json({ success: true, message: "Push token removed" });
    } catch (error) {
      console.error("Push token removal error:", error);
      res.status(500).json({ message: "Failed to remove push token" });
    }
  });
}
