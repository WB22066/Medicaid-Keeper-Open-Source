import { type Express, Request } from "express";
import type { IStorage } from "../storage";
import crypto from "crypto";
import { z } from "zod";
import bcrypt from "bcrypt";
import { 
  updateUserRoleSchema,
  insertMedicaidExemptionSchema,
  enrollees
} from "@shared/schema";
import { db } from "../db";
import { eq } from "drizzle-orm";
import { getEnrolleeByUserId } from "../storage/user-storage";
import { 
  sendEmail, 
  generatePasswordResetEmail, 
  generateEmailVerificationEmail,
  generateCaseWorkerInvitationEmail
} from "../sendgrid";
import { format } from "date-fns";
import { setupMedicaidExemptionsRoutes } from "./admin/medicaid-exemptions-api-routes";
import { setupAlertRulesRoutes } from "./admin/alert-rules-api-routes";
import { setupRedeterminationConfigRoutes } from "./admin/redetermination-config-api-routes";
import { setupExemptionManagementRoutes } from "./admin/exemption-management-api-routes";
import { setupUserManagementRoutes } from "./admin/user-management-api-routes";
import { setupCaseWorkerManagementRoutes } from "./admin/case-worker-management-api-routes";
import { setupLoginPasswordManagementRoutes } from "./admin/login-password-management-api-routes";
import { setupEnrolleeBatchManagementRoutes } from "./admin/enrollee-batch-management-api-routes";
import { caseManagerStorage } from "../storage/case-manager-storage";

// Helper function to get user's enrollment date (medicaid_start_date or created_at)
async function getUserEnrollmentDate(storage: IStorage, userId: string): Promise<Date | null> {
  try {
    const user = await storage.getUser(userId);
    if (!user) return null;
    
    const enrolleeData = await getEnrolleeByUserId(userId);
    const enrollmentDate = enrolleeData?.medicaidStartDate || user.createdAt;
    return enrollmentDate ? new Date(enrollmentDate) : null;
  } catch (error) {
    console.error('Error getting user enrollment date:', error);
    return null;
  }
}

// Helper function to format date for error messages
function formatDate(date: Date): string {
  return date.toLocaleDateString('en-US', { month: 'numeric', day: 'numeric', year: 'numeric' });
}

export function registerAdminApiRoutes(
  app: Express,
  storage: IStorage,
  requireAuth: (req: Request, res: any, next: any) => Promise<void>,
  requireAdmin: (req: Request, res: any, next: any) => Promise<void>,
  requireAdminOrStatePortal: (req: Request, res: any, next: any) => Promise<void>,
  requireStatePortalAccess: (req: Request, res: any, next: any) => Promise<void>
) {
  // Admin endpoint to get recent logins across all users
  app.get("/api/admin/recent-logins", requireAuth, async (req, res) => {
    try {
      const user = await storage.getUser(req.session.userId!);
      if (!user || !user.isAdmin) {
        return res.status(403).json({ message: "Admin access required" });
      }
      
      const limit = parseInt(req.query.limit as string) || 50;
      const recentLogins = await storage.getRecentLogins(limit);
      res.json(recentLogins);
    } catch (error) {
      console.error("Error fetching recent logins:", error);
      res.status(500).json({ message: "Failed to fetch recent logins" });
    }
  });

  // Get all users (with server-side pagination)
  app.get("/api/admin/users", requireAdmin, async (req, res) => {
    try {
      const { db } = await import('../db');
      const { sql } = await import('drizzle-orm');
      const { nanoid } = await import('nanoid');
      
      const { search, role, state, page = '1', limit = '50', sortBy = 'name', sortDirection = 'asc' } = req.query;
      
      // Validate and cap pagination params
      const pageNum = Math.max(1, parseInt(page as string, 10) || 1);
      const rawLimit = parseInt(limit as string, 10) || 50;
      const limitNum = Math.min(Math.max(1, rawLimit), 250); // Cap at 250
      const offset = (pageNum - 1) * limitNum;
      
      // Validate sort direction
      const direction = (sortDirection as string).toLowerCase() === 'desc' ? 'DESC' : 'ASC';
      
      // Generate unique query ID for debugging
      const queryId = nanoid(8);
      const startTime = Date.now();
      
      console.log(`[ADMIN-USERS] ${queryId} - Request:`, {
        page: pageNum,
        limit: limitNum,
        offset,
        search,
        role,
        state,
        sortBy,
        sortDirection: direction
      });
      
      // Build WHERE conditions
      const conditions = [];
      
      if (search) {
        const searchPattern = `%${search}%`;
        conditions.push(sql`(
          u.id ILIKE ${searchPattern} OR
          u.first_name ILIKE ${searchPattern} OR
          u.last_name ILIKE ${searchPattern} OR
          u.email ILIKE ${searchPattern} OR
          u.username ILIKE ${searchPattern}
        )`);
      }
      
      if (role && role !== 'all') {
        conditions.push(sql`u.user_role = ${role}`);
      }
      
      if (state && state !== 'all') {
        conditions.push(sql`e.medicaid_state = ${state}`);
      }
      
      // Combine conditions
      const whereClause = conditions.length > 0
        ? sql`WHERE ${sql.join(conditions, sql` AND `)}`
        : sql``;
      
      // Determine sort order based on sortBy parameter (whitelist) with direction
      let orderByClause;
      switch (sortBy) {
        case 'firstName':
          orderByClause = direction === 'ASC'
            ? sql`u.first_name ASC, u.last_name ASC, u.id ASC`
            : sql`u.first_name DESC, u.last_name DESC, u.id DESC`;
          break;
        case 'lastName':
          orderByClause = direction === 'ASC'
            ? sql`u.last_name ASC, u.first_name ASC, u.id ASC`
            : sql`u.last_name DESC, u.first_name DESC, u.id DESC`;
          break;
        case 'email':
          orderByClause = direction === 'ASC' 
            ? sql`u.email ASC, u.last_name ASC, u.first_name ASC, u.id ASC`
            : sql`u.email DESC, u.last_name DESC, u.first_name DESC, u.id DESC`;
          break;
        case 'createdAt':
          orderByClause = direction === 'ASC'
            ? sql`u.created_at ASC, u.id ASC`
            : sql`u.created_at DESC, u.id DESC`;
          break;
        case 'name':
        default:
          // Default to lastName for backward compatibility
          orderByClause = direction === 'ASC'
            ? sql`u.last_name ASC, u.first_name ASC, u.id ASC`
            : sql`u.last_name DESC, u.first_name DESC, u.id DESC`;
          break;
      }
      
      // Use Pattern A: Window function with COUNT(*) OVER() for true server-side pagination
      const usersResult = await db.execute(sql`
        SELECT
          u.id,
          u.username,
          u.first_name,
          u.last_name,
          u.email,
          e.cell_number,
          u.user_role,
          e.medicaid_state,
          e.medicaid_id,
          e.city,
          e.state,
          cm.state AS assigned_state,
          u.is_admin,
          u.email_verified,
          u.created_at,
          COUNT(*) OVER() AS total_count
        FROM users u
        LEFT JOIN enrollees e ON e.user_id = u.id
        LEFT JOIN case_managers cm ON cm.user_id = u.id
        ${whereClause}
        ORDER BY ${orderByClause}
        LIMIT ${limitNum} OFFSET ${offset}
      `);
      
      const total = usersResult.rows.length ? Number(usersResult.rows[0].total_count) : 0;
      const totalPages = Math.max(1, Math.ceil(total / limitNum));
      
      console.log(`[ADMIN-USERS] ${queryId} - Raw query result:`, {
        rowCount: usersResult.rows.length,
        firstRow: usersResult.rows[0] ? {
          id: usersResult.rows[0].id,
          username: usersResult.rows[0].username,
          first_name: usersResult.rows[0].first_name,
          last_name: usersResult.rows[0].last_name,
          total_count: usersResult.rows[0].total_count
        } : null
      });
      
      // Map to camelCase and exclude password field
      const paginatedUsers = usersResult.rows.map((row: any) => ({
        id: row.id,
        username: row.username,
        firstName: row.first_name,
        lastName: row.last_name,
        email: row.email,
        cellNumber: row.cell_number,
        userRole: row.user_role,
        medicaidState: row.medicaid_state,
        medicaidId: row.medicaid_id,
        city: row.city,
        state: row.state,
        assignedState: row.assigned_state,
        isAdmin: row.is_admin,
        emailVerified: row.email_verified,
        createdAt: row.created_at
      }));
      
      const executionMs = Date.now() - startTime;
      
      console.log(`[ADMIN-USERS] ${queryId} - Response:`, {
        totalRecords: total,
        pageRecords: paginatedUsers.length,
        page: pageNum,
        totalPages,
        executionMs,
        note: 'Using Pattern A: Window function with COUNT(*) OVER() for true server-side pagination'
      });
      
      res.json({
        users: paginatedUsers,
        total,
        page: pageNum,
        limit: limitNum,
        totalPages
      });
    } catch (error) {
      console.error("[ADMIN-USERS] Error fetching users:", error);
      res.status(500).json({ message: "Failed to fetch users" });
    }
  });

  // Get specific user profile for admin view
  app.get("/api/admin/user/:userId", requireAdminOrStatePortal, async (req, res) => {
    try {
      const { userId } = req.params;
      const user = await storage.getUser(userId);
      
      if (!user) {
        return res.status(404).json({ message: "User not found" });
      }

      // For state portal users, verify the user belongs to their state
      if (!req.session.userId) {
        return res.status(401).json({ message: "Authentication required" });
      }
      const currentUser = await storage.getUser(req.session.userId);
      if (currentUser && currentUser.userRole === 'state_portal') {
        const currentUserEnrollee = await getEnrolleeByUserId(req.session.userId);
        const portalUserState = await caseManagerStorage.getCaseManagerState(currentUser.id);
        const userEnrolleeData = await getEnrolleeByUserId(userId);
        if (userEnrolleeData?.medicaidState !== portalUserState) {
          return res.status(403).json({ message: "Access denied: user not in your state" });
        }
      }
      
      const { password, ...userWithoutPassword } = user;
      res.json(userWithoutPassword);
    } catch (error) {
      res.status(500).json({ message: "Failed to fetch user profile" });
    }
  });

  // Get user dashboard stats for admin view
  app.get("/api/admin/user/:userId/dashboard-stats", requireAdminOrStatePortal, async (req, res) => {
    try {
      const { userId } = req.params;
      const user = await storage.getUser(userId);
      
      if (!user) {
        return res.status(404).json({ message: "User not found" });
      }

      // For state portal users, verify the user belongs to their state
      if (!req.session.userId) {
        return res.status(401).json({ message: "Authentication required" });
      }
      const currentUser = await storage.getUser(req.session.userId);
      if (currentUser && currentUser.userRole === 'state_portal') {
        const currentUserEnrollee = await getEnrolleeByUserId(req.session.userId);
        const portalUserState = await caseManagerStorage.getCaseManagerState(currentUser.id);
        const userEnrolleeData = await getEnrolleeByUserId(userId);
        if (userEnrolleeData?.medicaidState !== portalUserState) {
          return res.status(403).json({ message: "Access denied: user not in your state" });
        }
      }

      // Get current month activities
      const now = new Date();
      const firstDay = new Date(now.getFullYear(), now.getMonth(), 1);
      const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0);
      const activities = await storage.getActivitiesByDateRange(userId, firstDay, lastDay);
      
      const totalHours = activities.reduce((sum, activity) => sum + parseFloat(activity.hours), 0);
      const requiredHours = 80; // Default required monthly hours for Medicaid work requirements
      const goalProgress = Math.round((totalHours / requiredHours) * 100);
      const remainingHours = Math.max(0, requiredHours - totalHours);
      
      // Calculate days until deadline (last day of month)
      const today = new Date();
      const endOfMonth = new Date(today.getFullYear(), today.getMonth() + 1, 0);
      const daysUntilDeadline = Math.ceil((endOfMonth.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));

      // Get active exemptions count
      const exemptions = await storage.getUserExemptionHistory(userId);
      const activeExemptions = exemptions.filter(ex => ex.status === 'approved').length;

      // Hours breakdown by activity type
      const hoursBreakdown: { [key: string]: number } = {};
      activities.forEach(activity => {
        const type = activity.type.toLowerCase().replace(/\s+/g, '_');
        hoursBreakdown[type] = (hoursBreakdown[type] || 0) + parseFloat(activity.hours);
      });

      res.json({
        currentHours: totalHours,
        requiredHours,
        goalProgress,
        remainingHours,
        daysUntilDeadline,
        activitiesThisMonth: activities.length,
        exemptionsActive: activeExemptions,
        hoursBreakdown
      });
    } catch (error) {
      res.status(500).json({ message: "Failed to fetch user dashboard stats" });
    }
  });

  // Get user recent activities for admin view
  app.get("/api/admin/user/:userId/recent-activities", requireAdminOrStatePortal, async (req, res) => {
    try {
      const { userId } = req.params;
      const user = await storage.getUser(userId);
      
      if (!user) {
        return res.status(404).json({ message: "User not found" });
      }

      // For state portal users, verify the user belongs to their state
      if (!req.session.userId) {
        return res.status(401).json({ message: "Authentication required" });
      }
      const currentUser = await storage.getUser(req.session.userId);
      if (currentUser && currentUser.userRole === 'state_portal') {
        const currentUserEnrollee = await getEnrolleeByUserId(req.session.userId);
        const portalUserState = await caseManagerStorage.getCaseManagerState(currentUser.id);
        const userEnrolleeData = await getEnrolleeByUserId(userId);
        if (userEnrolleeData?.medicaidState !== portalUserState) {
          return res.status(403).json({ message: "Access denied: user not in your state" });
        }
      }

      const activities = await storage.getActivities(userId);
      // Sort by date descending and take last 10
      const recentActivities = activities
        .sort((a, b) => new Date(b.activityStartDate).getTime() - new Date(a.activityStartDate).getTime())
        .slice(0, 10);
      
      res.json(recentActivities);
    } catch (error) {
      res.status(500).json({ message: "Failed to fetch user activities" });
    }
  });

  // Get all user activities for admin view (for activities page)
  app.get("/api/admin/user/:userId/activities", requireAdmin, async (req, res) => {
    try {
      const { userId } = req.params;
      const user = await storage.getUser(userId);
      
      if (!user) {
        return res.status(404).json({ message: "User not found" });
      }

      const activities = await storage.getActivities(userId);
      res.json(activities);
    } catch (error) {
      res.status(500).json({ message: "Failed to fetch user activities" });
    }
  });

  // Make user admin
  app.post("/api/admin/make-admin/:userId", requireAdmin, async (req, res) => {
    try {
      const { userId } = req.params;
      const updatedUser = await storage.makeAdmin(userId);
      
      if (!updatedUser) {
        return res.status(404).json({ message: "User not found" });
      }
      
      const { password, ...userWithoutPassword } = updatedUser;
      res.json(userWithoutPassword);
    } catch (error) {
      res.status(500).json({ message: "Failed to make user admin" });
    }
  });

  // Remove admin privileges
  app.post("/api/admin/remove-admin/:userId", requireAdmin, async (req, res) => {
    try {
      const { userId } = req.params;
      const updatedUser = await storage.removeAdmin(userId);
      
      if (!updatedUser) {
        return res.status(404).json({ message: "User not found" });
      }
      
      const { password, ...userWithoutPassword } = updatedUser;
      res.json(userWithoutPassword);
    } catch (error) {
      res.status(500).json({ message: "Failed to remove admin privileges" });
    }
  });

  // Update user role (enrollee, admin, state_portal)
  app.patch("/api/admin/user/:userId/role", requireAdmin, async (req, res) => {
    try {
      const { userId } = req.params;
      const validatedData = updateUserRoleSchema.parse(req.body);
      
      const updatedUser = await storage.updateUserRole(
        userId, 
        validatedData.userRole
      );
      
      if (!updatedUser) {
        return res.status(404).json({ message: "User not found" });
      }
      
      if ((validatedData.userRole === 'state_portal' || validatedData.userRole === 'case_worker') && validatedData.assignedState) {
        const existingCm = await caseManagerStorage.getCaseManager(userId);
        if (existingCm) {
          await caseManagerStorage.updateCaseManager(userId, { state: validatedData.assignedState });
        } else {
          await caseManagerStorage.createCaseManager({
            userId,
            state: validatedData.assignedState,
            invitedBy: req.session.userId!,
            invitedAt: new Date(),
            invitationStatus: 'accepted',
            isActive: true,
          });
        }
      }
      
      const { password, ...userWithoutPassword } = updatedUser;
      res.json(userWithoutPassword);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ 
          message: "Validation error", 
          errors: error.errors 
        });
      }
      console.error("Error updating user role:", error);
      res.status(500).json({ message: "Failed to update user role" });
    }
  });

  // Medicaid exemptions - Admin and State Portal routes
  app.get("/api/admin/medicaid-exemptions", requireAdminOrStatePortal, async (req, res) => {
    try {
      const exemptions = await storage.getAllMedicaidExemptions();
      res.json(exemptions);
    } catch (error) {
      console.error("Error fetching all medicaid exemptions:", error);
      res.status(500).json({ message: "Failed to fetch medicaid exemptions" });
    }
  });

  app.post("/api/admin/medicaid-exemptions", requireAdminOrStatePortal, async (req, res) => {
    try {
      const validatedData = insertMedicaidExemptionSchema.parse(req.body);
      const exemption = await storage.createMedicaidExemption(validatedData);
      res.status(201).json(exemption);
    } catch (error) {
      console.error("Error creating medicaid exemption:", error);
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: "Validation error", errors: error.errors });
      }
      res.status(500).json({ message: "Failed to create medicaid exemption" });
    }
  });

  // State-specific exemptions endpoint - GET exemptions for a specific state with auto-provisioning on first access
  app.get("/api/admin/medicaid-exemptions/:state", requireAdminOrStatePortal, async (req, res) => {
    try {
      const { state } = req.params;
      
      // Auto-provision: ensure the state has exemptions (copy from DEFAULT if needed)
      if (state !== 'DEFAULT') {
        await storage.ensureStateExemptionsExist(state);
      }
      
      // Fetch exemptions for the state
      const exemptions = await storage.getExemptionsByState(state);
      res.json(exemptions);
    } catch (error) {
      console.error(`Error fetching medicaid exemptions for state ${req.params.state}:`, error);
      res.status(500).json({ message: "Failed to fetch medicaid exemptions" });
    }
  });

  // Reset state exemptions to defaults
  app.post("/api/admin/medicaid-exemptions/:state/reset", requireAdminOrStatePortal, async (req, res) => {
    try {
      const { state } = req.params;
      
      if (!state) {
        return res.status(400).json({ message: "State parameter is required" });
      }
      
      // Reset to defaults
      await storage.resetStateExemptionsToDefaults(state);
      
      // Return the reset exemptions
      const exemptions = await storage.getExemptionsByState(state);
      res.json(exemptions);
    } catch (error) {
      console.error(`Error resetting medicaid exemptions for state ${req.params.state}:`, error);
      res.status(500).json({ message: "Failed to reset medicaid exemptions" });
    }
  });

  // Move reorder route before the :id route to avoid conflicts
  app.patch("/api/admin/medicaid-exemptions/reorder", requireAdminOrStatePortal, async (req, res) => {
    console.log("🚀 REORDER ROUTE HIT - Processing exemption reorder");
    try {
      console.log("🔄 Reorder request received:", JSON.stringify(req.body));
      const { items } = req.body;
      
      if (!Array.isArray(items)) {
        console.error("❌ Items is not an array:", items);
        return res.status(400).json({ message: "Items must be an array" });
      }
      
      // Validate each item has id and sortOrder
      for (const item of items) {
        if (!item.id || typeof item.sortOrder !== 'number') {
          console.error("❌ Invalid item:", item);
          return res.status(400).json({ message: "Each item must have id and sortOrder" });
        }
      }
      
      console.log("✅ Validation passed, calling storage.reorderMedicaidExemptions");
      
      // Update sort orders in batch
      await storage.reorderMedicaidExemptions(items);
      
      console.log("✅ Reorder completed successfully");
      res.json({ message: "Exemption order updated successfully" });
    } catch (error) {
      console.error("❌ Error reordering medicaid exemptions:", error);
      res.status(500).json({ message: "Failed to reorder medicaid exemptions" });
    }
  });

  app.patch("/api/admin/medicaid-exemptions/:id", requireAdminOrStatePortal, async (req, res) => {
    try {
      const { id } = req.params;
      const validatedData = insertMedicaidExemptionSchema.partial().parse(req.body);
      const exemption = await storage.updateMedicaidExemption(id, validatedData);
      
      if (!exemption) {
        return res.status(404).json({ message: "Medicaid exemption not found" });
      }
      
      res.json(exemption);
    } catch (error) {
      console.error("Error updating medicaid exemption:", error);
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: "Validation error", errors: error.errors });
      }
      res.status(500).json({ message: "Failed to update medicaid exemption" });
    }
  });

  app.delete("/api/admin/medicaid-exemptions/:id", requireAdminOrStatePortal, async (req, res) => {
    try {
      const { id } = req.params;
      const { getAWSStorageService } = await import('../aws-s3');
      
      // First, find all user exemptions that reference this medicaid exemption
      // and clean up their S3 attachments
      const userExemptions = await storage.getUserExemptionsByMedicaidExemptionId(id);
      console.log(`🗑️ Found ${userExemptions.length} user exemptions to clean up for medicaid exemption ${id}`);
      
      const awsStorage = getAWSStorageService();
      let totalAttachmentsDeleted = 0;
      
      if (awsStorage && userExemptions.length > 0) {
        for (const userExemption of userExemptions) {
          // Get attachments for each user exemption
          const attachments = await storage.getExemptionAttachments(userExemption.id);
          
          // Delete all S3 files for this user exemption
          for (const attachment of attachments) {
            try {
              await awsStorage.deleteFile(attachment.s3Key);
              console.log(`✅ Deleted S3 file: ${attachment.s3Key}`);
              totalAttachmentsDeleted++;
            } catch (error) {
              console.error(`❌ Error deleting S3 file ${attachment.s3Key}:`, error);
              // Continue with other deletions even if one fails
            }
          }
        }
      }
      
      // Now delete the medicaid exemption (this will cascade delete user exemptions and attachments from DB)
      const success = await storage.deleteMedicaidExemption(id);
      
      if (!success) {
        return res.status(404).json({ message: "Medicaid exemption not found" });
      }
      
      console.log(`✅ Medicaid exemption ${id} deleted successfully with ${totalAttachmentsDeleted} S3 files cleaned up from ${userExemptions.length} user exemptions`);
      
      res.json({ message: "Medicaid exemption deleted successfully" });
    } catch (error) {
      console.error("Error deleting medicaid exemption:", error);
      res.status(500).json({ message: "Failed to delete medicaid exemption" });
    }
  });

  // Test route to verify routing is working
  app.get("/api/admin/medicaid-exemptions/reorder-test", (req, res) => {
    console.log("🧪 TEST ROUTE HIT");
    res.json({ message: "Test route working" });
  });

  // Setup alert rules routes (extracted to sub-file)
  setupAlertRulesRoutes(app, storage, requireStatePortalAccess);

  // Setup medicaid exemptions routes (extracted to sub-file)
  setupMedicaidExemptionsRoutes(app, storage, requireStatePortalAccess);

  // Recalculate all alerts for a state using current fraud rules
  app.post("/api/admin/recalculate-all-alerts", requireStatePortalAccess, async (req, res) => {
    try {
      const { state, monthsBack } = req.body;
      const user = (req as any).authenticatedUser;
      const jwtUser = (req as any).jwtUser;
      const currentUser = jwtUser || user;
      
      // Determine which state to recalculate
      const currentUserEnrollee = currentUser ? await getEnrolleeByUserId(currentUser.id) : null;
      const targetState = state || (req as any).stateFilter || currentUserEnrollee?.medicaidState;
      
      if (!targetState) {
        return res.status(400).json({ message: "State parameter is required" });
      }
      
      // Get all enrollees for the target state using raw query
      const stateUsersQuery = await db.select()
        .from(enrollees)
        .where(eq(enrollees.medicaidState, targetState));
      const stateUserIds = stateUsersQuery.map(e => e.userId);
      
      // Determine month range (default: last 3 months)
      const monthsToRecalculate = monthsBack || 3;
      const now = new Date();
      const months: Array<{ year: number; month: number }> = [];
      
      for (let i = 0; i < monthsToRecalculate; i++) {
        const targetDate = new Date(now.getFullYear(), now.getMonth() - i, 1);
        months.push({
          year: targetDate.getFullYear(),
          month: targetDate.getMonth() + 1 // 1-12
        });
      }
      
      // Import the monthly alert trigger
      const { triggerMonthlyAlertAnalysis } = await import('../monthly-alert-trigger');
      
      // Recalculate alerts for each user/month combination
      let processedCount = 0;
      let errorCount = 0;
      
      for (const userId of stateUserIds) {
        for (const { year, month } of months) {
          try {
            await triggerMonthlyAlertAnalysis(userId, year, month);
            processedCount++;
          } catch (error) {
            console.error(`Failed to recalculate alerts for user ${userId}, ${year}-${month}:`, error);
            errorCount++;
          }
        }
      }
      
      res.json({
        success: true,
        message: `Recalculated alerts for ${stateUserIds.length} enrollees across ${months.length} months`,
        state: targetState,
        enrolleesProcessed: stateUserIds.length,
        monthsProcessed: months.length,
        totalRecalculations: processedCount,
        errors: errorCount
      });
    } catch (error) {
      console.error("Error recalculating all alerts:", error);
      res.status(500).json({ message: "Failed to recalculate alerts" });
    }
  });

  // Setup redetermination config routes (extracted to sub-file)
  setupRedeterminationConfigRoutes(app, storage, requireStatePortalAccess);

  // Admin exemption management routes for state portal
  setupExemptionManagementRoutes(app, storage, requireAdmin, requireAdminOrStatePortal);

  // Setup user management routes (extracted to sub-file)
  setupUserManagementRoutes(app, storage, requireAdmin);

  // Setup case worker management routes (extracted to sub-file)
  setupCaseWorkerManagementRoutes(app, storage, requireAdminOrStatePortal);

  // Setup login and password management routes (extracted to sub-file)
  setupLoginPasswordManagementRoutes(app, storage, requireAdmin);

  // Setup enrollee and batch management routes (extracted to sub-file)
  setupEnrolleeBatchManagementRoutes(app, storage, requireStatePortalAccess);

}
