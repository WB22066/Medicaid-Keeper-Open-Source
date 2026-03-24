import { type Express, Request } from "express";
import { z } from "zod";
import { sql, eq } from "drizzle-orm";
import { db } from "../db";
import { updateUserSchema } from "@shared/schema";
import type { IStorage } from "../storage";
import { getEnrolleeByUserId } from "../storage/user-storage";
import { caseManagerStorage } from "../storage/case-manager-storage";

export function setupUserRoutes(
  app: Express,
  storage: IStorage,
  requireAuth: (req: Request, res: any, next: any) => Promise<void>
) {
  app.get("/api/user", requireAuth, async (req, res) => {
    try {
      const user = await storage.getUser(req.session.userId!);
      if (!user) {
        return res.status(404).json({ message: "User not found" });
      }
      
      // Fetch enrollee data to include with user response
      const enrolleeData = await getEnrolleeByUserId(req.session.userId!);
      
      const { password, ...userWithoutPassword } = user;
      
      // Populate assignedState from case_managers table for staff users
      let assignedStateFromCm = userWithoutPassword.assignedState;
      if (user.userRole === 'state_portal' || user.userRole === 'case_worker') {
        assignedStateFromCm = await caseManagerStorage.getCaseManagerState(user.id) || assignedStateFromCm;
      }
      
      // Merge enrollee data into user response for backward compatibility
      const userWithEnrolleeData = {
        ...userWithoutPassword,
        assignedState: assignedStateFromCm,
        medicaidId: enrolleeData?.medicaidId || null,
        medicaidState: enrolleeData?.medicaidState || null,
        medicaidStartDate: enrolleeData?.medicaidStartDate || null,
        medicaidEnrolledThroughDate: enrolleeData?.medicaidEnrolledThroughDate || null,
        cellNumber: enrolleeData?.cellNumber || null,
        birthdate: enrolleeData?.birthdate || null,
        address: enrolleeData?.address || null,
        city: enrolleeData?.city || null,
        state: enrolleeData?.state || null,
        zipCode: enrolleeData?.zipCode || null,
        nextRedeterminationDue: enrolleeData?.nextRedeterminationDue || null,
      };
      
      res.json(userWithEnrolleeData);
    } catch (error) {
      res.status(500).json({ message: "Failed to fetch user" });
    }
  });

  app.get("/api/users/:userId", requireAuth, async (req, res) => {
    try {
      const requestingUser = await storage.getUser(req.session.userId!);
      if (!requestingUser) {
        return res.status(401).json({ message: "Authentication required" });
      }
      
      if (requestingUser.userRole !== 'case_worker' && !requestingUser.isAdmin) {
        return res.status(403).json({ message: "Insufficient permissions" });
      }
      
      const targetUser = await storage.getUser(req.params.userId);
      if (!targetUser) {
        return res.status(404).json({ message: "User not found" });
      }
      
      const { password, ...userWithoutPassword } = targetUser;
      res.json(userWithoutPassword);
    } catch (error) {
      console.error("Error fetching user by ID:", error);
      res.status(500).json({ message: "Failed to fetch user" });
    }
  });

  app.get("/api/user/logins", requireAuth, async (req, res) => {
    try {
      const limit = parseInt(req.query.limit as string) || 20;
      const loginHistory = await storage.getUserLogins(req.session.userId!, limit);
      res.json(loginHistory);
    } catch (error) {
      console.error("Error fetching login history:", error);
      res.status(500).json({ message: "Failed to fetch login history" });
    }
  });

  app.get("/api/user/unread-count", requireAuth, async (req, res) => {
    try {
      const userId = req.session.userId!;
      const counts = await storage.getUnreadNotesCount(userId);
      res.json(counts);
    } catch (error) {
      console.error("Error fetching unread count:", error);
      res.status(500).json({ message: "Failed to fetch unread count" });
    }
  });

  app.patch("/api/user/medicaid-account", requireAuth, async (req, res) => {
    try {
      const userId = req.session.userId!;
      const { medicaidState, medicaidId, medicaidStartDate, medicaidEnrolledThroughDate } = req.body;
      
      const medicaidAccountSchema = z.object({
        medicaidState: z.string().max(2).optional(),
        medicaidId: z.string().max(50).optional(),
        medicaidStartDate: z.string().optional(),
        medicaidEnrolledThroughDate: z.string().optional(),
      });
      
      const validatedData = medicaidAccountSchema.parse({ medicaidState, medicaidId, medicaidStartDate, medicaidEnrolledThroughDate });
      
      if (validatedData.medicaidStartDate && validatedData.medicaidEnrolledThroughDate) {
        const startDate = new Date(validatedData.medicaidStartDate);
        const endDate = new Date(validatedData.medicaidEnrolledThroughDate);
        
        if (endDate <= startDate) {
          return res.status(400).json({ 
            message: "Enrolled through date must be after the start date" 
          });
        }
      }
      
      const updatedUser = await storage.updateMedicaidAccount(userId, {
        medicaidState: validatedData.medicaidState || null,
        medicaidId: validatedData.medicaidId || null,
        medicaidStartDate: validatedData.medicaidStartDate ? new Date(validatedData.medicaidStartDate) : null,
        medicaidEnrolledThroughDate: validatedData.medicaidEnrolledThroughDate ? new Date(validatedData.medicaidEnrolledThroughDate) : null,
      });
      
      if (!updatedUser) {
        return res.status(404).json({ message: "User not found" });
      }
      
      const { password, ...userWithoutPassword } = updatedUser;
      res.json(userWithoutPassword);
    } catch (error) {
      console.error("Error updating medicaid account:", error);
      res.status(500).json({ message: "Failed to update medicaid account" });
    }
  });

  app.patch("/api/profile", requireAuth, async (req, res) => {
    try {
      const userId = req.session.userId!;
      console.log('🔍 Profile update request body:', JSON.stringify(req.body, null, 2));
      const updateData = updateUserSchema.parse(req.body);
      
      const currentUser = await storage.getUser(userId);
      if (!currentUser) {
        return res.status(404).json({ message: "User not found" });
      }
      
      if (updateData.username && updateData.username !== currentUser.username) {
        const existingUser = await storage.getUserByUsername(updateData.username);
        if (existingUser) {
          return res.status(400).json({ message: "Username already in use" });
        }
      }
      
      if (updateData.email && updateData.email !== currentUser.email) {
        const existingEmail = await storage.getUserByEmail(updateData.email);
        if (existingEmail) {
          return res.status(400).json({ message: "Email address already in use" });
        }
      }
      
      if (updateData.cellNumber) {
        const currentEnrolleeData = await getEnrolleeByUserId(userId);
        if (updateData.cellNumber !== currentEnrolleeData?.cellNumber) {
          const existingPhone = await storage.getUserByPhoneNumber(updateData.cellNumber);
          if (existingPhone) {
            return res.status(400).json({ message: "Cell phone number already in use" });
          }
        }
      }
      
      const processedUpdateData = {
        ...updateData,
        birthdate: updateData.birthdate ? new Date(updateData.birthdate) : undefined
      };
      
      const updatedUser = await storage.updateUser(userId, processedUpdateData as any);
      if (!updatedUser) {
        return res.status(404).json({ message: "User not found" });
      }
      
      const { password, resetToken, resetTokenExpiry, ...userWithoutPassword } = updatedUser;
      res.json(userWithoutPassword);
    } catch (error: any) {
      if (error instanceof z.ZodError) {
        console.log('🚨 Zod validation error details:', JSON.stringify(error.errors, null, 2));
        return res.status(400).json({ 
          message: "Validation error", 
          errors: error.errors 
        });
      }
      res.status(400).json({ message: error.message || "Unable to update profile. Please check your information and try again." });
    }
  });

  app.get("/api/user/reporting-hours", requireAuth, async (req, res) => {
    try {
      const userId = req.session.userId;
      if (!userId) {
        return res.status(401).json({ message: "Authentication required" });
      }

      const now = new Date();
      const currentYear = now.getFullYear();
      const currentMonth = now.getMonth() + 1;
      
      const complianceQuery = sql`
        SELECT 
          mch.required_hours,
          mch.reason,
          mch.compliance_status,
          mch.exemption_name,
          mch.exempt_days,
          mch.eligible_days,
          mch.days_in_month
        FROM monthly_compliance_history mch
        WHERE mch.user_id = ${userId}
          AND mch.year = ${currentYear}
          AND mch.month = ${currentMonth}
      `;
      
      const complianceResult = await db.execute(complianceQuery);
      const complianceData = complianceResult.rows[0] as any;
      
      // Get days in current month for fallback calculation
      const daysInCurrentMonth = new Date(currentYear, currentMonth, 0).getDate();
      
      const reportingHours = complianceData ? {
        hours: parseFloat(complianceData.required_hours || '0'),
        reason: complianceData.reason || 'Active',
        complianceStatus: complianceData.compliance_status,
        exemptionName: complianceData.exemption_name,
        exemptDays: complianceData.exempt_days ? parseInt(complianceData.exempt_days) : 0,
        eligibleDays: complianceData.eligible_days ? parseInt(complianceData.eligible_days) : 0,
        daysInMonth: complianceData.days_in_month ? parseInt(complianceData.days_in_month) : daysInCurrentMonth
      } : {
        hours: 80,
        reason: 'Active - standard requirement',
        complianceStatus: 'pending',
        exemptionName: null,
        exemptDays: 0,
        eligibleDays: daysInCurrentMonth,
        daysInMonth: daysInCurrentMonth
      };
      
      const user = await storage.getUser(userId) as any;
      if (user) {
        const currentDbHours = user.requiredMonthlyHours ? parseFloat(user.requiredMonthlyHours.toString()) : 20;
        
        if (reportingHours.hours !== currentDbHours) {
          console.log(`📊 Updating user ${userId} required hours from ${currentDbHours} to ${reportingHours.hours} - Reason: ${reportingHours.reason}`);
          
          await storage.updateUser(userId, {
            requiredMonthlyHours: reportingHours.hours.toString()
          } as any);
        }
      }
      
      res.json(reportingHours);
    } catch (error) {
      console.error("Error getting user reporting hours:", error);
      res.status(500).json({ 
        message: "Failed to calculate reporting hours",
        hours: 20,
        reason: "Error calculating hours, using default"
      });
    }
  });

  app.get("/api/user/compliance-history", requireAuth, async (req, res) => {
    try {
      const userId = req.session.userId;
      if (!userId) {
        return res.status(401).json({ message: "Authentication required" });
      }

      const timeRange = req.query.range as string || 'last12';
      
      const now = new Date();
      const cutoffDate = new Date(now.getFullYear(), now.getMonth() - 11, 1);
      const cutoffYear = cutoffDate.getFullYear();
      const cutoffMonth = cutoffDate.getMonth() + 1;

      const query = sql`
        SELECT 
          mch.id,
          mch.user_id,
          mch.year,
          mch.month,
          mch.month_key,
          mch.total_hours,
          mch.required_hours,
          mch.base_required_hours,
          mch.compliance_status,
          mch.reason,
          mch.active_exemption_id,
          mch.exemption_name,
          mch.user_age_at_month,
          mch.days_in_month,
          mch.exempt_days,
          mch.eligible_days,
          mch.created_at,
          mch.updated_at
        FROM monthly_compliance_history mch
        WHERE mch.user_id = ${userId}
          ${timeRange === 'last12' ? sql`AND (mch.year > ${cutoffYear} OR (mch.year = ${cutoffYear} AND mch.month >= ${cutoffMonth}))` : sql``}
        ORDER BY mch.year DESC, mch.month DESC
      `;

      const result = await db.execute(query);
      
      res.json(result.rows);
    } catch (error) {
      console.error("Error getting compliance history:", error);
      res.status(500).json({ 
        message: "Failed to fetch compliance history"
      });
    }
  });

  app.get("/api/user/months", requireAuth, async (req, res) => {
    try {
      const userId = req.session.userId;
      if (!userId) {
        return res.status(401).json({ message: "Authentication required" });
      }

      const { month } = req.query;
      
      const months = await storage.getMonthlyComplianceHistory(userId);
      
      let filteredMonths = months;
      if (month && month !== 'all') {
        const now = new Date();
        if (month === 'last-12-months') {
          const twelveMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 11, 1);
          filteredMonths = months.filter(m => {
            const monthDate = new Date(m.year, m.month - 1, 1);
            return monthDate >= twelveMonthsAgo;
          });
        }
      }
      
      const monthsWithData = await Promise.all(filteredMonths.map(async (monthData) => {
        const activities = await storage.getActivitiesForMonth(userId, monthData.year, monthData.month);
        
        const allAlerts = await storage.getUserAlertsWithActivities(userId);
        const monthAlerts = allAlerts.filter(alert => 
          alert.year === monthData.year && alert.month === monthData.month
        );
        
        console.log(`📊 /api/user/months - ${monthData.year}-${monthData.month}: ${monthAlerts.length} alerts`);
        monthAlerts.forEach((alert, idx) => {
          console.log(`  Alert ${idx + 1}: ${alert.message}, activities: ${alert.activities?.length || 0}`);
        });
        
        return {
          month: monthData.month,
          year: monthData.year,
          complianceStatus: monthData.complianceStatus,
          reportedHours: monthData.reportedHours,
          requiredHours: monthData.requiredHours,
          reason: monthData.reason,
          exemptionName: monthData.exemptionName,
          activities: activities.map((act: any) => ({
            id: act.id,
            description: act.description,
            type: act.type,
            hours: act.hours,
            activityStartDate: act.activityStartDate,
            activityEndDate: act.activityEndDate,
            location: act.location,
            source: act.source,
            attachmentCount: act.attachmentCount,
            firstAttachmentName: act.firstAttachmentName
          })),
          alerts: monthAlerts.map((alert: any) => ({
            id: alert.id,
            severity: alert.severity,
            alertType: alert.alertType,
            message: alert.message,
            source: alert.source,
            year: alert.year,
            month: alert.month,
            activities: (alert.activities || []).map((act: any) => ({
              id: act.id,
              description: act.description,
              type: act.type,
              hours: act.hours,
              activityStartDate: act.activityStartDate,
              activityEndDate: act.activityEndDate,
              location: act.location,
              source: act.source,
              attachmentCount: act.attachmentCount,
              firstAttachmentName: act.firstAttachmentName
            }))
          }))
        };
      }));
      
      res.json(monthsWithData);
    } catch (error) {
      console.error("Error fetching user monthly data:", error);
      res.status(500).json({ message: "Failed to fetch monthly data" });
    }
  });

  app.get("/api/user/alerts", requireAuth, async (req, res) => {
    try {
      const userId = req.session.userId;
      if (!userId) {
        return res.status(401).json({ message: "Authentication required" });
      }

      const alerts = await storage.getUserAlertsWithActivities(userId);
      
      console.log(`📊 User: Found ${alerts.length} alerts for user ${userId}`);
      
      res.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
      res.set('Pragma', 'no-cache');
      res.set('Expires', '0');
      res.removeHeader('ETag');
      res.status(200).json(alerts);
    } catch (error) {
      console.error("Error fetching user alerts:", error);
      res.status(500).json({ message: "Failed to fetch alerts" });
    }
  });
}
