import { type Express } from "express";
import type { IStorage } from "../../storage";

export function setupEnrolleeBatchManagementRoutes(
  app: Express,
  storage: IStorage,
  requireStatePortalAccess: (req: any, res: any, next: any) => Promise<void>
) {
  // Get enrollees with 12-month compliance timeline (for new Enrollees card)
  app.get("/api/admin/enrollees", requireStatePortalAccess, async (req, res) => {
    try {
      const { db } = await import('../db');
      const { sql } = await import('drizzle-orm');
      
      const stateFilter = (req as any).stateFilter; // null for admins, state code for state portal users
      const { search, status, dateRange, startDate, endDate, page = '1', limit = '50', sortBy = 'name', outcome, viewTab } = req.query;
      
      console.log(`🔍 ADMIN ENROLLEES: viewTab = "${viewTab}"`);
      
      const pageNum = parseInt(page as string, 10);
      const limitNum = parseInt(limit as string, 10);
      
      // Build WHERE conditions
      const conditions = [sql`u.user_role = 'enrollee'`];
      
      if (stateFilter) {
        conditions.push(sql`COALESCE(e.medicaid_state, u.medicaid_state) = ${stateFilter}`);
      }
      
      if (search) {
        const searchPattern = `%${search}%`;
        conditions.push(sql`(
            u.id ILIKE ${searchPattern} OR
            u.first_name ILIKE ${searchPattern} OR
            u.last_name ILIKE ${searchPattern} OR
            COALESCE(e.medicaid_id, u.medicaid_id) ILIKE ${searchPattern} OR
            u.username ILIKE ${searchPattern} OR
            u.email ILIKE ${searchPattern}
          )`);
      }

      // Add redetermination outcome filter (using state_id instead of legacy outcome)
      if (outcome) {
        // Note: outcome parameter is legacy - ignoring for now since we use state-based workflow
        // TODO: Map legacy outcome values to state_id if needed
      }

      // Combine conditions
      const whereClause = conditions.length > 1 
        ? sql`${conditions[0]} AND ${sql.join(conditions.slice(1), sql` AND `)}`
        : conditions[0];

      // Determine sort order based on sortBy parameter
      let orderByClause;
      switch (sortBy) {
        case 'email':
          orderByClause = sql`u.email, u.last_name, u.first_name`;
          break;
        case 'username':
          orderByClause = sql`u.username, u.last_name, u.first_name`;
          break;
        case 'medicaidId':
          orderByClause = sql`COALESCE(e.medicaid_id, u.medicaid_id), u.last_name, u.first_name`;
          break;
        case 'name':
        default:
          orderByClause = sql`u.last_name, u.first_name`;
          break;
      }

      // Get ALL matching enrollees (no pagination yet - we need to filter first)
      // LEFT JOIN with most recent redetermination review for filtering
      const enrollees = await db.execute(sql`
          SELECT u.id, u.username, u.email, u.first_name, u.last_name, 
                 COALESCE(e.medicaid_id, u.medicaid_id) AS medicaid_id, 
                 COALESCE(e.medicaid_state, u.medicaid_state) AS medicaid_state,
                 u.created_at, u.email_verified,
                 mch.monthly_compliance_summary
          FROM users u
          LEFT JOIN enrollees e ON e.user_id = u.id
          LEFT JOIN monthly_compliance_history mch ON u.id = mch.user_id AND mch.month = EXTRACT(MONTH FROM CURRENT_DATE)::integer AND mch.year = EXTRACT(YEAR FROM CURRENT_DATE)::integer
          WHERE ${whereClause}
          ORDER BY ${orderByClause}
        `);

      if (!enrollees || !Array.isArray(enrollees)) {
        return res.json({
          enrollees: [],
          total: 0,
          page: pageNum,
          limit: limitNum,
          totalPages: 0
        });
      }

      // Apply pagination to the filtered results
      const startIdx = (pageNum - 1) * limitNum;
      const endIdx = startIdx + limitNum;
      const paginatedEnrollees = enrollees.slice(startIdx, endIdx);

      res.json({
        enrollees: paginatedEnrollees,
        total: enrollees.length,
        page: pageNum,
        limit: limitNum,
        totalPages: Math.ceil(enrollees.length / limitNum)
      });
    } catch (error: any) {
      console.error("Error fetching enrollees:", error);
      res.status(500).json({ 
        message: "Failed to fetch enrollees",
        error: error.message 
      });
    }
  });

  // Verify batch-loaded enrollees (mark as verified)
  app.post("/api/admin/enrollees/verify-batch", requireStatePortalAccess, async (req, res) => {
    try {
      const { enrolleeIds } = req.body;

      if (!Array.isArray(enrolleeIds) || enrolleeIds.length === 0) {
        return res.status(400).json({ message: "enrolleeIds must be a non-empty array" });
      }

      // Get all batch enrollees
      const batchEnrollees = await Promise.all(
        enrolleeIds.map(id => storage.getUser(id))
      );

      // Filter out null values (users not found)
      const validEnrollees = batchEnrollees.filter((u): u is any => u !== null && u !== undefined);

      if (validEnrollees.length === 0) {
        return res.status(400).json({ message: "No valid enrollees found" });
      }

      // Generate temporary password for batch enrollees
      const { hashPassword } = await import('../password-utils');
      const tempPassword = `TempPass-${Date.now()}`;
      const hashedPassword = await hashPassword(tempPassword);

      let successCount = 0;
      let errorCount = 0;
      const errors: string[] = [];
      
      for (const enrollee of batchEnrollees) {
        try {
          if ('updateUserPassword' in storage && typeof storage.updateUserPassword === 'function') {
            await storage.updateUserPassword(enrollee.id, hashedPassword);
          }
          
          // Update email verification status using SQL
          const { db } = await import('../db');
          const { users } = await import('@shared/schema');
          const { eq } = await import('drizzle-orm');
          
          await db
            .update(users)
            .set({ 
              emailVerified: true,
              password: hashedPassword
            })
            .where(eq(users.id, enrollee.id));
          
          successCount++;
          console.log(`✅ Updated: ${enrollee.username} (${enrollee.email})`);
        } catch (error: any) {
          errorCount++;
          const errorMsg = `Failed to update ${enrollee.username}: ${error.message}`;
          errors.push(errorMsg);
          console.error(`❌ ${errorMsg}`);
        }
      }
      
      console.log(`🎉 Batch verification complete: ${successCount} success, ${errorCount} errors`);
      
      res.json({
        success: true,
        message: `Verified ${successCount} batch-loaded enrollees`,
        total: batchEnrollees.length,
        successCount,
        errorCount,
        errors: errorCount > 0 ? errors : undefined
      });
    } catch (error: any) {
      console.error("Error verifying batch enrollees:", error);
      res.status(500).json({ 
        success: false,
        message: "Failed to verify batch enrollees",
        error: error.message 
      });
    }
  });
}
