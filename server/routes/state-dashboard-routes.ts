import { type Express, Request } from "express";
import { db } from "../db";
import { eq, sql, and, desc } from "drizzle-orm";
import { userExemptionHistory, medicaidExemptions } from "@shared/schema";
import { type IStorage } from "../storage/interfaces";
import { getEnrolleeByUserId } from "../storage/user-storage";

export function setupStateDashboardRoutes(
  app: Express,
  storage: IStorage,
  requireAuth: any,
  requireStatePortalAccess: any
) {
  // Get enrollees for state dashboard (with state filtering and month filtering)
  app.get("/api/state-dashboard/enrollees", requireStatePortalAccess, async (req, res) => {
    try {
      const stateFilter = (req as any).stateFilter;
      const monthFilter = req.query.month as string;
      const adminStateFilter = req.query.adminStateFilter as string;
      
      const effectiveStateFilter = adminStateFilter || stateFilter;
      
      const requestingUserId = req.session.userId;
      
      const enrollees = await storage.getEnrollees(effectiveStateFilter, monthFilter, requestingUserId);
      res.json(enrollees);
    } catch (error) {
      console.error("Error fetching enrollees:", error);
      res.status(500).json({ message: "Failed to fetch enrollees" });
    }
  });

  // Get exemptions for state dashboard (with state filtering and case worker filtering)  
  app.get("/api/state-dashboard/exemptions", requireStatePortalAccess, async (req, res) => {
    try {
      const stateFilter = (req as any).stateFilter;
      const adminStateFilter = req.query.adminStateFilter as string;
      
      const effectiveStateFilter = adminStateFilter || stateFilter;
      
      const requestingUserId = req.session.userId;
      
      const page = Math.max(1, Number(req.query.page) || 1);
      const rawLimit = Number(req.query.limit) || 50;
      const limit = Math.min(Math.max(1, rawLimit), 250);
      
      const statusFilter = req.query.status as string;
      const exemptionTypeFilter = req.query.exemptionType as string;
      const searchFilter = req.query.search as string;
      const sortBy = req.query.sortBy as string;
      const sortDirection = req.query.sortDirection as string;
      
      const result = await storage.getStateFilteredExemptions(
        effectiveStateFilter, 
        requestingUserId, 
        page, 
        limit,
        statusFilter,
        exemptionTypeFilter,
        searchFilter,
        sortBy,
        sortDirection
      );
      res.json(result);
    } catch (error) {
      console.error("Error fetching state exemptions:", error);
      res.status(500).json({ message: "Failed to fetch exemptions" });
    }
  });

  // Get activities for a specific enrollee (with state filtering)
  app.get("/api/state-dashboard/enrollee/:userId/activities", requireStatePortalAccess, async (req, res) => {
    try {
      const { userId } = req.params;
      const stateFilter = (req as any).stateFilter;
      
      const user = await storage.getUser(userId);
      if (!user) {
        return res.status(404).json({ message: "User not found" });
      }
      
      const enrolleeData = await getEnrolleeByUserId(userId);
      if (stateFilter && enrolleeData?.medicaidState !== stateFilter) {
        return res.status(403).json({ message: "Access denied: User not in your assigned state" });
      }
      
      const activities = await storage.getActivities(userId);
      res.json(activities);
    } catch (error) {
      console.error("Error fetching enrollee activities:", error);
      res.status(500).json({ message: "Failed to fetch enrollee activities" });
    }
  });

  // Get exemptions for a specific enrollee (with state filtering)
  app.get("/api/state-dashboard/enrollee/:userId/exemptions", requireStatePortalAccess, async (req, res) => {
    try {
      const { userId } = req.params;
      const stateFilter = (req as any).stateFilter;
      
      const user = await storage.getUser(userId);
      if (!user) {
        return res.status(404).json({ message: "User not found" });
      }
      
      const enrolleeData = await getEnrolleeByUserId(userId);
      if (stateFilter && enrolleeData?.medicaidState !== stateFilter) {
        return res.status(403).json({ message: "Access denied: User not in your assigned state" });
      }
      
      const exemptions = await storage.getAllUserExemptions(userId);
      res.json(exemptions);
    } catch (error) {
      console.error("Error fetching enrollee exemptions:", error);
      res.status(500).json({ message: "Failed to fetch enrollee exemptions" });
    }
  });

  // Get profile for a specific enrollee (with state filtering)
  app.get("/api/state-dashboard/enrollee/:userId/profile", requireStatePortalAccess, async (req, res) => {
    try {
      const { userId } = req.params;
      const stateFilter = (req as any).stateFilter;
      
      const user = await storage.getUser(userId);
      if (!user) {
        return res.status(404).json({ message: "User not found" });
      }
      
      const enrolleeData = await getEnrolleeByUserId(userId);
      if (stateFilter && enrolleeData?.medicaidState !== stateFilter) {
        return res.status(403).json({ message: "Access denied: User not in your assigned state" });
      }
      
      // Get required hours from the compliance view
      const now = new Date();
      const currentYear = now.getFullYear();
      const currentMonth = now.getMonth() + 1;
      
      const complianceQuery = sql`
        SELECT required_hours, compliance_status, reason
        FROM monthly_compliance_history
        WHERE user_id = ${userId}
          AND year = ${currentYear}
          AND month = ${currentMonth}
        LIMIT 1
      `;
      const complianceResult = await db.execute(complianceQuery);
      const complianceData = complianceResult.rows[0] as any;
      
      const requiredHours = complianceData?.required_hours ? parseFloat(complianceData.required_hours) : 80;
      
      // Determine enrollment status from compliance data or derive from enrollee data
      let enrollmentStatus = 'active';
      if (complianceData?.compliance_status) {
        enrollmentStatus = complianceData.compliance_status;
      } else if (enrolleeData?.medicaidStartDate) {
        // User has enrollment date, consider them active
        enrollmentStatus = 'active';
      } else {
        // No enrollment date - pending enrollment
        enrollmentStatus = 'pending';
      }
      
      const userProfile = {
        id: user.id,
        username: user.username,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        address: enrolleeData?.address,
        city: enrolleeData?.city,
        state: enrolleeData?.state,
        zipCode: enrolleeData?.zipCode,
        medicaidState: enrolleeData?.medicaidState,
        medicaidId: enrolleeData?.medicaidId,
        cellNumber: enrolleeData?.cellNumber,
        enrollmentStatus: enrollmentStatus,
        requiredMonthlyHours: requiredHours.toString(),
        createdAt: user.createdAt,
        userRole: user.userRole
      };
      
      res.json(userProfile);
    } catch (error) {
      console.error("Error fetching enrollee profile:", error);
      res.status(500).json({ message: "Failed to fetch enrollee profile" });
    }
  });

  // Get available months with activity data for state dashboard (with state filtering)
  app.get("/api/state-dashboard/available-months", requireStatePortalAccess, async (req, res) => {
    try {
      const stateFilter = (req as any).stateFilter;
      const availableMonths = await storage.getStateFilteredAvailableMonths(stateFilter);
      res.json(availableMonths);
    } catch (error) {
      console.error("Error fetching state available months:", error);
      res.status(500).json({ message: "Failed to fetch available months" });
    }
  });

  // Get available states with users (admin only)
  app.get("/api/state-dashboard/available-states", requireStatePortalAccess, async (req, res) => {
    try {
      const user = (req as any).authenticatedUser;
      const jwtUser = (req as any).jwtUser;
      const isAdmin = jwtUser?.isAdmin || user?.isAdmin;
      
      if (!isAdmin) {
        return res.status(403).json({ message: "Admin access required" });
      }
      
      const states = await storage.getAvailableStates();
      res.json(states);
    } catch (error) {
      console.error("Error fetching available states:", error);
      res.status(500).json({ message: "Failed to fetch available states" });
    }
  });

  // ==================== State Portal - Compliance Tracking ====================
  
  // Alert types endpoint temporarily disabled (alerts removed from dashboard)
  app.get("/api/state/alert-types", requireStatePortalAccess, async (req, res) => {
    res.json([]);
  });
  
  // Get enrollees with compliance data for selected month
  app.get("/api/state/enrollees", requireStatePortalAccess, async (req, res) => {
    try {
      const stateFilter = (req as any).stateFilter;
      const { search, complianceStatus, month, alertSeverity, alertReviewStatus, viewTab } = req.query;
      
      const now = new Date();
      const defaultMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
      
      const filters = {
        state: stateFilter || (req.query.state as string),
        search: search as string,
        complianceStatus: complianceStatus as string,
        month: (month as string) || defaultMonth,
        alertSeverity: alertSeverity as string,
        alertReviewStatus: alertReviewStatus as string,
        viewTab: viewTab as string,
      };
      
      console.log(`🔍 FILTERS RECEIVED:`, JSON.stringify(filters, null, 2));
      
      const enrollees = await storage.getEnrolleesWithAlerts(filters);
      
      console.log(`📊 Enrollees query for ${filters.month} (viewTab: ${filters.viewTab}): Found ${enrollees.length} enrollees with compliance data`);
      
      if (enrollees.length > 0) {
        const sample = enrollees[0];
        console.log(`🔍 Sample enrollee redetermination fields:`, {
          id: sample.id,
          firstName: sample.firstName,
          nextRedeterminationDue: sample.nextRedeterminationDue,
          lastRedeterminationDate: sample.lastRedeterminationDate,
          hasNextDue: !!sample.nextRedeterminationDue,
          hasLastDate: !!sample.lastRedeterminationDate
        });
      }
      
      res.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
      res.set('Pragma', 'no-cache');
      res.set('Expires', '0');
      res.removeHeader('ETag');
      
      res.json(enrollees);
    } catch (error) {
      console.error("Error fetching enrollees with compliance:", error);
      res.status(500).json({ message: "Failed to fetch enrollees" });
    }
  });

  // Get enrollees with 12-month timeline (with viewTab filtering for compliance status)
  app.get("/api/state/enrollees-timeline", requireStatePortalAccess, async (req, res) => {
    try {
      const { nanoid } = await import('nanoid');
      
      const stateFilter = (req as any).stateFilter;
      const { search, viewTab, dateRange, startDate, endDate, page = '1', limit = '50', sortBy = 'name' } = req.query;
      
      const pageNum = Math.max(1, parseInt(page as string, 10) || 1);
      const rawLimit = parseInt(limit as string, 10) || 50;
      const limitNum = Math.min(Math.max(1, rawLimit), 250);
      const offset = (pageNum - 1) * limitNum;
      
      const queryId = nanoid(8);
      const startTime = Date.now();
      
      console.log(`[PAGINATION] ${queryId} - Request:`, {
        page: pageNum,
        limit: limitNum,
        offset,
        search,
        viewTab,
        dateRange,
        sortBy,
        stateFilter
      });
      
      const now = new Date();
      let monthsToCheck: Array<{year: number, month: number}> = [];
      
      if (dateRange === 'lastMonth') {
        const lastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
        monthsToCheck = [{ year: lastMonth.getFullYear(), month: lastMonth.getMonth() + 1 }];
      } else if (dateRange === 'last3Months') {
        for (let i = 0; i < 3; i++) {
          const targetDate = new Date(now.getFullYear(), now.getMonth() - i, 1);
          monthsToCheck.push({ year: targetDate.getFullYear(), month: targetDate.getMonth() + 1 });
        }
      } else if (dateRange === 'last6Months') {
        for (let i = 0; i < 6; i++) {
          const targetDate = new Date(now.getFullYear(), now.getMonth() - i, 1);
          monthsToCheck.push({ year: targetDate.getFullYear(), month: targetDate.getMonth() + 1 });
        }
      } else if (dateRange === 'last12Months') {
        for (let i = 0; i < 12; i++) {
          const targetDate = new Date(now.getFullYear(), now.getMonth() - i, 1);
          monthsToCheck.push({ year: targetDate.getFullYear(), month: targetDate.getMonth() + 1 });
        }
      } else if ((dateRange as string)?.match(/^\d{4}-\d{2}$/)) {
        const [yearStr, monthStr] = (dateRange as string).split('-');
        monthsToCheck = [{ year: parseInt(yearStr), month: parseInt(monthStr) }];
      } else {
        monthsToCheck = [{ year: now.getFullYear(), month: now.getMonth() + 1 }];
      }

      console.log(`[PAGINATION] ${queryId} - Checking months for viewTab "${viewTab}":`, monthsToCheck);

      const conditions = [sql`u.user_role = 'enrollee'`];
      
      if (stateFilter) {
        conditions.push(sql`e.medicaid_state = ${stateFilter}`);
      }
      
      if (search) {
        const searchPattern = `%${search}%`;
        conditions.push(sql`(
            u.id ILIKE ${searchPattern} OR
            u.first_name ILIKE ${searchPattern} OR
            u.last_name ILIKE ${searchPattern} OR
            e.medicaid_id ILIKE ${searchPattern} OR
            u.username ILIKE ${searchPattern} OR
            u.email ILIKE ${searchPattern}
          )`);
      }
      
      if (viewTab && viewTab !== 'all') {
        const viewTabLower = (viewTab as string).toLowerCase();
        
        const monthConditions = monthsToCheck.map(({year, month}) => {
          if (viewTabLower === 'compliant') {
            return sql`EXISTS (
              SELECT 1 FROM monthly_compliance_history mch
              WHERE mch.user_id = u.id
                AND mch.year = ${year}
                AND mch.month = ${month}
                AND (mch.compliance_status IN ('Compliant', 'Exempt'))
            )`;
          } else if (viewTabLower === 'non-compliant') {
            return sql`EXISTS (
              SELECT 1 FROM monthly_compliance_history mch
              WHERE mch.user_id = u.id
                AND mch.year = ${year}
                AND mch.month = ${month}
                AND mch.compliance_status = 'Non-Compliant'
            )`;
          } else if (viewTabLower === 'exempt') {
            return sql`EXISTS (
              SELECT 1 FROM monthly_compliance_history mch
              WHERE mch.user_id = u.id
                AND mch.year = ${year}
                AND mch.month = ${month}
                AND mch.compliance_status = 'Exempt'
            )`;
          } else if (viewTabLower === 'alerts') {
            return sql`EXISTS (
              SELECT 1 FROM monthly_compliance_history mch
              WHERE mch.user_id = u.id
                AND mch.year = ${year}
                AND mch.month = ${month}
                AND mch.alert_count > 0
            )`;
          }
          return sql`TRUE`;
        });
        
        if (monthConditions.length > 0) {
          conditions.push(sql`(${sql.join(monthConditions, sql` OR `)})`);
        }
      }

      const whereClause = conditions.length > 1 
        ? sql`${conditions[0]} AND ${sql.join(conditions.slice(1), sql` AND `)}`
        : conditions[0];

      let orderByClause;
      switch (sortBy) {
        case 'email':
          orderByClause = sql`u.email, u.last_name, u.first_name`;
          break;
        case 'username':
          orderByClause = sql`u.username, u.last_name, u.first_name`;
          break;
        case 'medicaidId':
          orderByClause = sql`e.medicaid_id, u.last_name, u.first_name`;
          break;
        case 'name':
        default:
          orderByClause = sql`u.last_name, u.first_name`;
          break;
      }

      const enrolleesResult = await db.execute(sql`
        SELECT
          u.id,
          u.first_name,
          u.last_name,
          u.username,
          e.medicaid_id,
          u.email,
          e.cell_number,
          e.medicaid_state,
          e.next_redetermination_due,
          rr.review_period_end AS last_redetermination_date,
          COUNT(*) OVER() AS total_count
        FROM users u
        LEFT JOIN enrollees e ON e.user_id = u.id
        LEFT JOIN LATERAL (
          SELECT state_id, completed_at, review_period_end
          FROM redetermination_reviews
          WHERE user_id = u.id
          ORDER BY created_at DESC
          LIMIT 1
        ) rr ON true
        WHERE ${whereClause}
        ORDER BY ${orderByClause}
        LIMIT ${limitNum} OFFSET ${offset}
      `);

      const total = enrolleesResult.rows.length ? Number(enrolleesResult.rows[0].total_count) : 0;
      const totalPages = Math.max(1, Math.ceil(total / limitNum));

      const { buildMonthlyComplianceStatusBatch } = await import('../utils/compliance-helpers');
      const enrolleeIds = enrolleesResult.rows.map((e: any) => e.id);
      const monthlyStatusMap = await buildMonthlyComplianceStatusBatch(enrolleeIds);
      
      const paginatedEnrollees = enrolleesResult.rows.map((row: any) => ({
        id: row.id,
        firstName: row.first_name,
        lastName: row.last_name,
        username: row.username,
        medicaidId: row.medicaid_id,
        email: row.email,
        cellNumber: row.cell_number,
        medicaidState: row.medicaid_state,
        nextRedeterminationDue: row.next_redetermination_due,
        lastRedeterminationDate: row.last_redetermination_date,
        monthlyStatus: monthlyStatusMap.get(row.id) || []
      }));

      const executionMs = Date.now() - startTime;

      console.log(`[PAGINATION] ${queryId} - Response:`, {
        totalRecords: total,
        pageRecords: paginatedEnrollees.length,
        page: pageNum,
        totalPages,
        executionMs,
        note: 'Using Pattern A: Window function with COUNT(*) OVER() for true server-side pagination'
      });

      res.json({
        enrollees: paginatedEnrollees,
        total,
        page: pageNum,
        limit: limitNum,
        totalPages
      });
    } catch (error) {
      console.error("Error fetching enrollees timeline:", error);
      res.status(500).json({ message: "Failed to fetch enrollees" });
    }
  });

  // Get monthly compliance data for a specific enrollee (lazy loading for drill-down)
  app.get("/api/state/enrollees/:id/months", requireStatePortalAccess, async (req, res) => {
    try {
      const { id } = req.params;
      const { month } = req.query;
      
      console.log(`📊 Fetching months for ${id} with filter: ${month || 'none'}`);
      
      const enrollee = await storage.getUser(id);
      if (!enrollee) {
        return res.status(404).json({ message: "Enrollee not found" });
      }
      
      const enrolleeData = await getEnrolleeByUserId(id);
      const stateFilter = (req as any).stateFilter;
      if (stateFilter && enrolleeData?.medicaidState !== stateFilter) {
        return res.status(403).json({ message: "Access denied to this enrollee" });
      }
      
      const months = await storage.getMonthlyComplianceHistory(id);
      
      console.log(`📊 Months data for ${id}:`, JSON.stringify(months, null, 2));
      
      let filteredMonths = months;
      if (month && month !== 'all' && month !== 'current') {
        const now = new Date();
        
        if (month === 'last-month') {
          const lastMonth = new Date();
          lastMonth.setMonth(lastMonth.getMonth() - 1);
          const targetYear = lastMonth.getFullYear();
          const targetMonth = lastMonth.getMonth() + 1;
          
          filteredMonths = months.filter(m => m.year === targetYear && m.month === targetMonth);
        } else if (month === 'last-3-months') {
          const threeMonthsAgo = new Date();
          threeMonthsAgo.setMonth(threeMonthsAgo.getMonth() - 2);
          threeMonthsAgo.setDate(1);
          threeMonthsAgo.setHours(0, 0, 0, 0);
          
          filteredMonths = months.filter(m => {
            const monthDate = new Date(m.year, m.month - 1, 1);
            return monthDate >= threeMonthsAgo && monthDate <= now;
          });
        } else if (month === 'last-12-months') {
          const twelveMonthsAgo = new Date();
          twelveMonthsAgo.setMonth(twelveMonthsAgo.getMonth() - 11);
          twelveMonthsAgo.setDate(1);
          twelveMonthsAgo.setHours(0, 0, 0, 0);
          
          filteredMonths = months.filter(m => {
            const monthDate = new Date(m.year, m.month - 1, 1);
            return monthDate >= twelveMonthsAgo && monthDate <= now;
          });
        } else if ((month as string).match(/^\d{4}-\d{2}$/)) {
          const [yearStr, monthStr] = (month as string).split('-');
          const targetYear = parseInt(yearStr);
          const targetMonth = parseInt(monthStr);
          
          filteredMonths = months.filter(m => m.year === targetYear && m.month === targetMonth);
        }
      }
      
      filteredMonths.sort((a, b) => {
        if (a.year !== b.year) return b.year - a.year;
        return b.month - a.month;
      });
      
      res.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
      res.set('Pragma', 'no-cache');
      res.set('Expires', '0');
      res.removeHeader('ETag');
      res.status(200).json(filteredMonths);
    } catch (error) {
      console.error("Error fetching enrollee months:", error);
      res.status(500).json({ message: "Failed to fetch monthly data" });
    }
  });
  
  // Get alerts for a specific enrollee with related activities (lazy loading for alert drill-down)
  app.get("/api/state/enrollees/:userId/alerts", requireStatePortalAccess, async (req, res) => {
    try {
      const { userId } = req.params;
      
      console.log(`📊 State Portal: Fetching alerts for user ${userId}`);
      
      const enrollee = await storage.getUser(userId);
      if (!enrollee) {
        return res.status(404).json({ message: "Enrollee not found" });
      }
      
      const stateFilter = (req as any).stateFilter;
      const enrolleeData = await getEnrolleeByUserId(userId);
      if (stateFilter && enrolleeData?.medicaidState !== stateFilter) {
        return res.status(403).json({ message: "Access denied to this enrollee" });
      }
      
      const alerts = await storage.getUserAlertsWithActivities(userId);
      
      console.log(`📊 State Portal: Found ${alerts.length} alerts for user ${userId}`);
      
      res.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
      res.set('Pragma', 'no-cache');
      res.set('Expires', '0');
      res.removeHeader('ETag');
      res.status(200).json(alerts);
    } catch (error) {
      console.error("Error fetching enrollee alerts:", error);
      res.status(500).json({ message: "Failed to fetch alerts" });
    }
  });
  
  // Get exemptions for a specific enrollee
  app.get("/api/state/enrollees/:userId/exemptions", requireStatePortalAccess, async (req, res) => {
    try {
      const { userId } = req.params;
      
      console.log(`📊 State Portal: Fetching exemptions for user ${userId}`);
      
      const enrollee = await storage.getUser(userId);
      if (!enrollee) {
        return res.status(404).json({ message: "Enrollee not found" });
      }
      
      const stateFilter = (req as any).stateFilter;
      const enrolleeData = await getEnrolleeByUserId(userId);
      if (stateFilter && enrolleeData?.medicaidState !== stateFilter) {
        return res.status(403).json({ message: "Access denied to this enrollee" });
      }
      
      const exemptions = await db
        .select({
          id: userExemptionHistory.id,
          userId: userExemptionHistory.userId,
          effectiveDate: userExemptionHistory.effectiveDate,
          expirationDate: userExemptionHistory.expirationDate,
          status: userExemptionHistory.status,
          exemptionName: medicaidExemptions.exemptionName,
          abbreviation: medicaidExemptions.abbreviation,
        })
        .from(userExemptionHistory)
        .leftJoin(
          medicaidExemptions,
          eq(userExemptionHistory.medicaidExemptionId, medicaidExemptions.id)
        )
        .where(
          and(
            eq(userExemptionHistory.userId, userId),
            eq(userExemptionHistory.status, 'approved')
          )
        )
        .orderBy(desc(userExemptionHistory.effectiveDate));
      
      console.log(`📊 State Portal: Found ${exemptions.length} exemptions for user ${userId}`);
      
      res.status(200).json(exemptions);
    } catch (error) {
      console.error("Error fetching enrollee exemptions:", error);
      res.status(500).json({ message: "Failed to fetch exemptions" });
    }
  });
  
  // Get activities for a specific enrollee and month (lazy loading for activity drill-down)
  app.get("/api/state/enrollees/:userId/months/:year/:month/activities", requireStatePortalAccess, async (req, res) => {
    try {
      const { userId, year, month } = req.params;
      
      console.log(`📊 State Portal: Fetching activities for user ${userId}, ${year}-${month}`);
      
      const enrollee = await storage.getUser(userId);
      if (!enrollee) {
        return res.status(404).json({ message: "Enrollee not found" });
      }
      
      const stateFilter = (req as any).stateFilter;
      const enrolleeData = await getEnrolleeByUserId(userId);
      if (stateFilter && enrolleeData?.medicaidState !== stateFilter) {
        return res.status(403).json({ message: "Access denied to this enrollee" });
      }
      
      const activities = await storage.getActivitiesForMonth(userId, parseInt(year), parseInt(month));
      
      console.log(`📊 State Portal: Found ${activities.length} activities for ${year}-${month}`);
      activities.forEach((act, idx) => {
        console.log(`   ${idx + 1}. ${act.description} - ${act.hours}hrs (${new Date(act.activityStartDate).toISOString().split('T')[0]})`);
      });
      
      res.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
      res.set('Pragma', 'no-cache');
      res.set('Expires', '0');
      res.removeHeader('ETag');
      res.status(200).json(activities);
    } catch (error) {
      console.error("Error fetching month activities:", error);
      res.status(500).json({ message: "Failed to fetch activities" });
    }
  });
  
  // Get enrollee detail with alerts and activities
  app.get("/api/state/enrollees/:id", requireStatePortalAccess, async (req, res) => {
    try {
      const { id } = req.params;
      const { yearMonth } = req.query;
      
      const enrollee = await storage.getUser(id);
      if (!enrollee) {
        return res.status(404).json({ message: "Enrollee not found" });
      }
      
      const stateFilter = (req as any).stateFilter;
      const enrolleeData = await getEnrolleeByUserId(id);
      if (stateFilter && enrolleeData?.medicaidState !== stateFilter) {
        return res.status(403).json({ message: "Access denied to this enrollee" });
      }
      
      const alerts = await storage.getEnrolleeAlertDetails(id, yearMonth as string);
      
      const activities = await storage.getActivitiesWithAttachments(id);
      
      const complianceHistory = await storage.getMonthlyComplianceHistory(id);
      
      res.json({
        enrollee,
        alerts,
        activities,
        complianceHistory,
      });
    } catch (error) {
      console.error("Error fetching enrollee details:", error);
      res.status(500).json({ message: "Failed to fetch enrollee details" });
    }
  });
  
  // Update alert review status
  app.patch("/api/state/alerts/:id/review", requireStatePortalAccess, async (req, res) => {
    try {
      const { id } = req.params;
      const { updateAlertReviewSchema } = await import("@shared/schema");
      
      const validated = updateAlertReviewSchema.parse(req.body);
      
      const user = (req as any).authenticatedUser;
      const jwtUser = (req as any).jwtUser;
      const currentUser = jwtUser || user;
      
      const updated = await storage.updateAlertReview(id, {
        reviewStatus: validated.reviewStatus,
        reviewNotes: validated.reviewNotes,
        reviewedBy: currentUser.id,
      });
      
      if (!updated) {
        return res.status(404).json({ message: "Alert not found" });
      }
      
      res.json(updated);
    } catch (error: any) {
      console.error("Error updating alert review:", error);
      if (error.name === 'ZodError') {
        return res.status(400).json({ message: "Invalid request data", errors: error.errors });
      }
      res.status(500).json({ message: "Failed to update alert review" });
    }
  });

  // Compliance export for state admins
  app.get("/api/state/compliance-export", requireStatePortalAccess, async (req, res) => {
    try {
      const { 
        startYear, 
        startMonth, 
        endYear, 
        endMonth, 
        complianceStatus,
        fields 
      } = req.query;
      
      const start = {
        year: parseInt(startYear as string),
        month: parseInt(startMonth as string)
      };
      const end = {
        year: parseInt(endYear as string),
        month: parseInt(endMonth as string)
      };
      
      if (isNaN(start.year) || isNaN(start.month) || isNaN(end.year) || isNaN(end.month)) {
        return res.status(400).json({ message: "Invalid date range parameters" });
      }
      
      if (start.month < 1 || start.month > 12 || end.month < 1 || end.month > 12) {
        return res.status(400).json({ message: "Month values must be between 1 and 12" });
      }
      
      const stateFilter = (req as any).stateFilter;
      
      let selectedFields: string[] = [];
      if (fields) {
        selectedFields = typeof fields === 'string' ? fields.split(',') : fields as string[];
      }
      
      const FIELD_WHITELIST: Record<string, string> = {
        'id': 'mch.id AS "id"',
        'username': 'u.username AS "username"',
        'firstName': 'u.first_name AS "firstName"',
        'lastName': 'u.last_name AS "lastName"',
        'medicaidId': 'u.medicaid_id AS "medicaidId"',
        'email': 'u.email AS "email"',
        'medicaidState': 'u.medicaid_state AS "medicaidState"',
        'year': 'mch.year',
        'month': 'mch.month',
        'total_hours': 'mch.total_hours',
        'required_hours': 'mch.required_hours',
        'base_required_hours': 'mch.base_required_hours',
        'compliance_status': 'mch.compliance_status',
        'reason': 'mch.reason',
        'exemption_name': 'mch.exemption_name',
        'exemption_effective_date': 'mch.exemption_effective_date',
        'exemption_expiration_date': 'mch.exemption_expiration_date',
        'alert_count': 'mch.alert_count',
        'total_alert_points': 'mch.total_alert_points',
        'high_severity_alerts': 'mch.high_severity_alerts',
        'medium_severity_alerts': 'mch.medium_severity_alerts',
        'low_severity_alerts': 'mch.low_severity_alerts',
        'days_in_month': 'mch.days_in_month',
        'eligible_days': 'mch.eligible_days',
        'exempt_days': 'mch.exempt_days',
        'non_enrolled_days': 'mch.non_enrolled_days',
        'last_redetermination_date': 'mch.last_redetermination_date',
        'next_redetermination_due': 'mch.next_redetermination_due',
        'redetermination_status': 'mch.redetermination_status',
      };
      
      if (!selectedFields.includes('id')) {
        selectedFields.unshift('id');
      }
      
      const mappedFields: string[] = [];
      if (selectedFields.length > 0) {
        for (const fieldId of selectedFields) {
          const sqlExpression = FIELD_WHITELIST[fieldId];
          if (!sqlExpression) {
            return res.status(400).json({ message: `Invalid field: ${fieldId}` });
          }
          mappedFields.push(sqlExpression);
        }
      } else {
        mappedFields.push(...Object.values(FIELD_WHITELIST));
      }
      
      const fieldSelection = mappedFields.join(', ');
      
      const statusFilter = complianceStatus && complianceStatus !== 'all'
        ? sql`AND mch.compliance_status = ${complianceStatus}`
        : sql``;
      
      const stateFilterSql = stateFilter
        ? sql`AND u.medicaid_state = ${stateFilter}`
        : sql``;
      
      const query = sql`
        SELECT ${sql.raw(fieldSelection)}
        FROM monthly_compliance_history mch
        JOIN users u ON u.id = mch.user_id
        WHERE (
          (mch.year > ${start.year} OR (mch.year = ${start.year} AND mch.month >= ${start.month}))
          AND (mch.year < ${end.year} OR (mch.year = ${end.year} AND mch.month <= ${end.month}))
        )
        ${statusFilter}
        ${stateFilterSql}
        ORDER BY u.last_name, u.first_name, mch.year, mch.month
      `;
      
      const result = await db.execute(query);
      
      res.json({
        data: result.rows,
        count: result.rows.length,
        filters: {
          dateRange: { start, end },
          complianceStatus: complianceStatus || 'all',
          fields: selectedFields.length > 0 ? selectedFields : 'all'
        }
      });
    } catch (error: any) {
      console.error("Error exporting compliance data:", error);
      res.status(500).json({ message: "Failed to export compliance data", error: error.message });
    }
  });
  
  // Email compliance export for state admins
  app.post("/api/state/compliance-export/email", requireStatePortalAccess, async (req, res) => {
    try {
      const { 
        startYear, 
        startMonth, 
        endYear, 
        endMonth, 
        complianceStatus,
        fields,
        exportFormat,
        recipients,
        subject,
        message 
      } = req.body;
      
      if (!Array.isArray(recipients) || recipients.length === 0) {
        return res.status(400).json({ message: "At least one recipient email is required" });
      }
      
      if (!Array.isArray(fields) || fields.length === 0) {
        return res.status(400).json({ message: "At least one field is required" });
      }
      
      if (!['csv', 'json', 'xlsx', 'sql'].includes(exportFormat)) {
        return res.status(400).json({ message: "Invalid export format" });
      }
      
      const start = {
        year: parseInt(startYear),
        month: parseInt(startMonth)
      };
      const end = {
        year: parseInt(endYear),
        month: parseInt(endMonth)
      };
      
      if (isNaN(start.year) || isNaN(start.month) || isNaN(end.year) || isNaN(end.month)) {
        return res.status(400).json({ message: "Invalid date range parameters" });
      }
      
      if (start.month < 1 || start.month > 12 || end.month < 1 || end.month > 12) {
        return res.status(400).json({ message: "Month values must be between 1 and 12" });
      }
      
      const stateFilter = (req as any).stateFilter;
      
      const FIELD_WHITELIST: Record<string, string> = {
        'id': 'mch.id AS "id"',
        'username': 'u.username AS "username"',
        'firstName': 'u.first_name AS "firstName"',
        'lastName': 'u.last_name AS "lastName"',
        'medicaidId': 'u.medicaid_id AS "medicaidId"',
        'email': 'u.email AS "email"',
        'medicaidState': 'u.medicaid_state AS "medicaidState"',
        'year': 'mch.year',
        'month': 'mch.month',
        'total_hours': 'mch.total_hours',
        'required_hours': 'mch.required_hours',
        'base_required_hours': 'mch.base_required_hours',
        'compliance_status': 'mch.compliance_status',
        'reason': 'mch.reason',
        'exemption_name': 'mch.exemption_name',
        'exemption_effective_date': 'mch.exemption_effective_date',
        'exemption_expiration_date': 'mch.exemption_expiration_date',
        'alert_count': 'mch.alert_count',
        'total_alert_points': 'mch.total_alert_points',
        'high_severity_alerts': 'mch.high_severity_alerts',
        'medium_severity_alerts': 'mch.medium_severity_alerts',
        'low_severity_alerts': 'mch.low_severity_alerts',
        'days_in_month': 'mch.days_in_month',
        'eligible_days': 'mch.eligible_days',
        'exempt_days': 'mch.exempt_days',
        'non_enrolled_days': 'mch.non_enrolled_days',
        'last_redetermination_date': 'mch.last_redetermination_date',
        'next_redetermination_due': 'mch.next_redetermination_due',
        'redetermination_status': 'mch.redetermination_status',
      };
      
      if (!fields.includes('id')) {
        fields.unshift('id');
      }
      
      const mappedFields: string[] = [];
      for (const fieldId of fields) {
        const sqlExpression = FIELD_WHITELIST[fieldId];
        if (!sqlExpression) {
          return res.status(400).json({ message: `Invalid field: ${fieldId}` });
        }
        mappedFields.push(sqlExpression);
      }
      
      const fieldSelection = mappedFields.join(', ');
      
      const statusFilter = complianceStatus && complianceStatus !== 'all'
        ? sql`AND mch.compliance_status = ${complianceStatus}`
        : sql``;
      
      const stateFilterSql = stateFilter
        ? sql`AND u.medicaid_state = ${stateFilter}`
        : sql``;
      
      const query = sql`
        SELECT ${sql.raw(fieldSelection)}
        FROM monthly_compliance_history mch
        JOIN users u ON u.id = mch.user_id
        WHERE (
          (mch.year > ${start.year} OR (mch.year = ${start.year} AND mch.month >= ${start.month}))
          AND (mch.year < ${end.year} OR (mch.year = ${end.year} AND mch.month <= ${end.month}))
        )
        ${statusFilter}
        ${stateFilterSql}
        ORDER BY u.last_name, u.first_name, mch.year, mch.month
      `;
      
      const result = await db.execute(query);
      
      const timestamp = new Date().toISOString().split('T')[0];
      const filename = `compliance_export_${timestamp}.${exportFormat}`;
      let fileContent: string;
      let mimeType: string;
      
      if (exportFormat === 'csv') {
        const headers = Object.keys(result.rows[0] || {});
        const rows = result.rows.map(row =>
          headers.map(header => {
            const value = (row as any)[header];
            if (value === null || value === undefined) return '';
            const str = String(value);
            if (str.includes(',') || str.includes('"') || str.includes('\n')) {
              return `"${str.replace(/"/g, '""')}"`;
            }
            return str;
          }).join(',')
        );
        fileContent = [headers.join(','), ...rows].join('\n');
        mimeType = 'text/csv';
      } else if (exportFormat === 'json') {
        fileContent = JSON.stringify(result.rows, null, 2);
        mimeType = 'application/json';
      } else if (exportFormat === 'sql') {
        const columns = Object.keys(result.rows[0] || {});
        const tableName = 'compliance_export';
        
        const escapeSQLValue = (value: any): string => {
          if (value === null || value === undefined) {
            return 'NULL';
          }
          if (typeof value === 'number' || typeof value === 'boolean') {
            return String(value);
          }
          const str = String(value).replace(/'/g, "''");
          return `'${str}'`;
        };
        
        const inserts = result.rows.map(row =>
          `INSERT INTO ${tableName} (${columns.join(', ')}) VALUES (${columns.map(col => escapeSQLValue((row as any)[col])).join(', ')});`
        );
        
        const columnDefs = columns.map(col => {
          if (col === 'id') {
            return `${col} TEXT PRIMARY KEY`;
          }
          return `${col} TEXT`;
        }).join(', ');
        const createTable = `-- Compliance Export Data\n-- Generated: ${new Date().toISOString()}\n\nCREATE TABLE IF NOT EXISTS ${tableName} (\n  ${columnDefs}\n);\n\n`;
        
        fileContent = createTable + inserts.join('\n');
        mimeType = 'application/sql';
      } else {
        const XLSX = await import('xlsx');
        const worksheet = XLSX.utils.json_to_sheet(result.rows);
        const workbook = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(workbook, worksheet, 'Compliance Data');
        const excelBuffer = XLSX.write(workbook, { bookType: 'xlsx', type: 'buffer' });
        fileContent = excelBuffer.toString('base64');
        mimeType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
      }
      
      const base64Content = exportFormat === 'xlsx' 
        ? fileContent 
        : Buffer.from(fileContent).toString('base64');
      
      const { sendEmailWithAttachment } = await import('../sendgrid');
      
      const emailSubject = subject || 'Compliance Data Export';
      const emailText = message 
        ? `${message}\n\nAttached is the compliance data export for the period ${start.month}/${start.year} to ${end.month}/${end.year}.\n\nTotal records: ${result.rows.length}`
        : `Attached is the compliance data export for the period ${start.month}/${start.year} to ${end.month}/${end.year}.\n\nTotal records: ${result.rows.length}`;
      
      const emailSent = await sendEmailWithAttachment({
        to: recipients,
        subject: emailSubject,
        text: emailText,
        html: `<p>${emailText.replace(/\n/g, '<br>')}</p>`,
        attachments: [
          {
            content: base64Content,
            filename: filename,
            type: mimeType,
            disposition: 'attachment'
          }
        ]
      });
      
      if (!emailSent) {
        return res.status(500).json({ message: "Failed to send email" });
      }
      
      res.json({
        success: true,
        recipientCount: recipients.length,
        recordCount: result.rows.length,
        filename
      });
    } catch (error: any) {
      console.error("Error emailing compliance export:", error);
      res.status(500).json({ message: "Failed to email compliance export", error: error.message });
    }
  });

  // Get audit logs for state dashboard (combined view across audit tables)
  app.get("/api/state-dashboard/audit-logs", requireStatePortalAccess, async (req, res) => {
    try {
      const stateFilter = (req as any).stateFilter;
      const adminStateFilter = req.query.adminStateFilter as string;
      const effectiveStateFilter = adminStateFilter || stateFilter;
      
      const page = Math.max(1, Number(req.query.page) || 1);
      const limit = Math.min(Math.max(1, Number(req.query.limit) || 50), 250);
      const offset = (page - 1) * limit;
      
      const logTypeParam = req.query.logType as string || 'all';
      const selectedTypes = logTypeParam === 'all' 
        ? ['logins', 'activities', 'batch_imports', 'exemptions', 'redeterminations']
        : logTypeParam.split(',').filter(t => t.trim());
      const startDate = req.query.startDate as string;
      const endDate = req.query.endDate as string;
      const search = req.query.search as string;
      
      // Build conditions for login logs
      const loginConditions = [sql`1=1`];
      if (startDate) loginConditions.push(sql`ul.created_at >= ${startDate}::timestamp`);
      if (endDate) loginConditions.push(sql`ul.created_at <= ${endDate + ' 23:59:59'}::timestamp`);
      if (effectiveStateFilter && effectiveStateFilter !== 'all') {
        loginConditions.push(sql`COALESCE(e.medicaid_state, u.medicaid_state) = ${effectiveStateFilter}`);
      }
      if (search) {
        loginConditions.push(sql`(
          u.email ILIKE ${'%' + search + '%'} OR 
          (u.first_name || ' ' || u.last_name) ILIKE ${'%' + search + '%'} OR
          COALESCE(ul.failure_reason, 'Login successful') ILIKE ${'%' + search + '%'}
        )`);
      }
      
      // Build conditions for activity logs (includes changed_by search)
      const activityConditions = [sql`1=1`];
      if (startDate) activityConditions.push(sql`aal.changed_at >= ${startDate}::timestamp`);
      if (endDate) activityConditions.push(sql`aal.changed_at <= ${endDate + ' 23:59:59'}::timestamp`);
      if (effectiveStateFilter && effectiveStateFilter !== 'all') {
        activityConditions.push(sql`COALESCE(e.medicaid_state, u.medicaid_state) = ${effectiveStateFilter}`);
      }
      if (search) {
        activityConditions.push(sql`(
          u.email ILIKE ${'%' + search + '%'} OR 
          (u.first_name || ' ' || u.last_name) ILIKE ${'%' + search + '%'} OR
          aal.operation ILIKE ${'%' + search + '%'} OR
          cb.email ILIKE ${'%' + search + '%'} OR
          (cb.first_name || ' ' || cb.last_name) ILIKE ${'%' + search + '%'}
        )`);
      }
      
      // Build conditions for batch import logs
      const batchConditions = [sql`1=1`];
      if (startDate) batchConditions.push(sql`bil.created_at >= ${startDate}::timestamp`);
      if (endDate) batchConditions.push(sql`bil.created_at <= ${endDate + ' 23:59:59'}::timestamp`);
      if (effectiveStateFilter && effectiveStateFilter !== 'all') {
        batchConditions.push(sql`COALESCE(e.medicaid_state, u.medicaid_state) = ${effectiveStateFilter}`);
      }
      if (search) {
        batchConditions.push(sql`(
          u.email ILIKE ${'%' + search + '%'} OR 
          (u.first_name || ' ' || u.last_name) ILIKE ${'%' + search + '%'} OR
          bil.file_name ILIKE ${'%' + search + '%'}
        )`);
      }
      
      const loginWhere = sql.join(loginConditions, sql` AND `);
      const activityWhere = sql.join(activityConditions, sql` AND `);
      const batchWhere = sql.join(batchConditions, sql` AND `);
      
      // Build conditions for exemption status changes (uses ewp alias from CTE, cb from main query)
      const exemptionConditions = [sql`1=1`];
      if (startDate) exemptionConditions.push(sql`ewp.updated_at >= ${startDate}::timestamp`);
      if (endDate) exemptionConditions.push(sql`ewp.updated_at <= ${endDate + ' 23:59:59'}::timestamp`);
      if (effectiveStateFilter && effectiveStateFilter !== 'all') {
        exemptionConditions.push(sql`COALESCE(e.medicaid_state, u.medicaid_state) = ${effectiveStateFilter}`);
      }
      if (search) {
        exemptionConditions.push(sql`(
          u.email ILIKE ${'%' + search + '%'} OR 
          (u.first_name || ' ' || u.last_name) ILIKE ${'%' + search + '%'} OR
          me.exemption_name ILIKE ${'%' + search + '%'} OR
          ewp.status ILIKE ${'%' + search + '%'} OR
          cb.email ILIKE ${'%' + search + '%'} OR
          (cb.first_name || ' ' || cb.last_name) ILIKE ${'%' + search + '%'}
        )`);
      }
      const exemptionWhere = sql.join(exemptionConditions, sql` AND `);
      
      // Build conditions for redetermination status changes (includes changed_by search)
      const redetermConditions = [sql`1=1`];
      if (startDate) redetermConditions.push(sql`rrh.changed_at >= ${startDate}::timestamp`);
      if (endDate) redetermConditions.push(sql`rrh.changed_at <= ${endDate + ' 23:59:59'}::timestamp`);
      if (effectiveStateFilter && effectiveStateFilter !== 'all') {
        redetermConditions.push(sql`COALESCE(e.medicaid_state, u.medicaid_state) = ${effectiveStateFilter}`);
      }
      if (search) {
        redetermConditions.push(sql`(
          u.email ILIKE ${'%' + search + '%'} OR 
          (u.first_name || ' ' || u.last_name) ILIKE ${'%' + search + '%'} OR
          old_state.label ILIKE ${'%' + search + '%'} OR
          new_state.label ILIKE ${'%' + search + '%'} OR
          cb.email ILIKE ${'%' + search + '%'} OR
          (cb.first_name || ' ' || cb.last_name) ILIKE ${'%' + search + '%'} OR
          rrh.changed_by_name ILIKE ${'%' + search + '%'}
        )`);
      }
      const redetermWhere = sql.join(redetermConditions, sql` AND `);
      
      let allRows: any[] = [];
      const debugId = Math.random().toString(36).substring(7);
      const queryErrors: string[] = [];
      
      console.log(`[AUDIT-LOGS ${debugId}] Starting fetch - selectedTypes: ${selectedTypes.join(',')}, state: ${effectiveStateFilter}, search: ${search || 'none'}`);
      
      // Fetch from selected log types and merge results
      if (selectedTypes.includes('logins')) {
        const startTime = Date.now();
        try {
          const loginResult = await db.execute(sql`
            SELECT 
              ul.id, 'login' as log_type, ul.user_id,
              COALESCE(u.email, '') as user_email,
              COALESCE(u.first_name || ' ' || u.last_name, u.username, '') as user_name,
              COALESCE(e.medicaid_state, u.medicaid_state, '') as user_state,
              CASE WHEN ul.successful THEN 'login_success' ELSE 'login_failed' END as action,
              COALESCE(ul.failure_reason, 'Login successful') as details,
              ul.ip_address, ul.browser, ul.operating_system, ul.device, ul.country, ul.city, ul.timezone, ul.created_at
            FROM user_logins ul
            LEFT JOIN users u ON u.id = ul.user_id
            LEFT JOIN enrollees e ON e.user_id = ul.user_id
            WHERE ${loginWhere}
            ORDER BY ul.created_at DESC LIMIT 200
          `);
          console.log(`[AUDIT-LOGS ${debugId}] ✅ logins: ${loginResult.rows.length} rows in ${Date.now() - startTime}ms`);
          allRows.push(...loginResult.rows);
        } catch (err: any) {
          console.error(`[AUDIT-LOGS ${debugId}] ❌ logins FAILED in ${Date.now() - startTime}ms:`, err.message);
          queryErrors.push(`logins: ${err.message}`);
        }
      }
      
      if (selectedTypes.includes('activities')) {
        const startTime = Date.now();
        try {
          const activityResult = await db.execute(sql`
            SELECT 
              aal.id, 'activity' as log_type, aal.user_id,
              COALESCE(u.first_name || ' ' || u.last_name, u.username, '') as enrollee_name,
              COALESCE(e.medicaid_id, '') as enrollee_medicaid_id,
              COALESCE(cb.first_name || ' ' || cb.last_name, cb.username, '') as changed_by_name,
              COALESCE(cb.email, '') as user_email,
              COALESCE(u.first_name || ' ' || u.last_name, u.username, '') as user_name,
              COALESCE(e.medicaid_state, u.medicaid_state, '') as user_state,
              aal.operation as action,
              CASE 
                WHEN aal.operation = 'INSERT' THEN 'Activity created: ' || COALESCE(aal.new_data->>'type', '') || ' - ' || COALESCE(aal.new_data->>'hours', '0') || ' hrs'
                WHEN aal.operation = 'DELETE' THEN 'Activity deleted: ' || COALESCE(aal.old_data->>'type', '') || ' - ' || COALESCE(aal.old_data->>'hours', '0') || ' hrs'
                WHEN aal.operation = 'UPDATE' THEN 'Activity updated: ' || COALESCE(aal.new_data->>'type', '')
                ELSE 'Activity ' || aal.operation
              END as details,
              NULL as ip_address, NULL as browser, NULL as operating_system, NULL as device,
              CASE 
                WHEN aal.operation = 'UPDATE' THEN COALESCE(aal.old_data->>'hours', '0') || ' hrs'
                ELSE NULL
              END as old_value,
              CASE 
                WHEN aal.operation = 'UPDATE' THEN COALESCE(aal.new_data->>'hours', '0') || ' hrs'
                ELSE NULL
              END as new_value,
              aal.changed_at as created_at
            FROM activity_audit_log aal
            LEFT JOIN users u ON u.id = aal.user_id
            LEFT JOIN enrollees e ON e.user_id = aal.user_id
            LEFT JOIN users cb ON cb.id = aal.changed_by_user_id
            WHERE ${activityWhere}
            ORDER BY aal.changed_at DESC LIMIT 200
          `);
          console.log(`[AUDIT-LOGS ${debugId}] ✅ activities: ${activityResult.rows.length} rows in ${Date.now() - startTime}ms`);
          allRows.push(...activityResult.rows);
        } catch (err: any) {
          console.error(`[AUDIT-LOGS ${debugId}] ❌ activities FAILED in ${Date.now() - startTime}ms:`, err.message);
          queryErrors.push(`activities: ${err.message}`);
        }
      }
      
      if (selectedTypes.includes('batch_imports')) {
        const startTime = Date.now();
        try {
          const batchResult = await db.execute(sql`
            SELECT 
              bil.id, 'batch_import' as log_type, bil.user_id,
              COALESCE(u.email, '') as user_email,
              COALESCE(u.first_name || ' ' || u.last_name, u.username, '') as user_name,
              COALESCE(e.medicaid_state, u.medicaid_state, '') as user_state,
              bil.status as action,
              bil.import_type || ' import: ' || bil.file_name as details,
              NULL as ip_address, NULL as browser, NULL as operating_system, NULL as device,
              NULL as old_value, NULL as new_value,
              bil.created_at
            FROM batch_import_logs bil
            LEFT JOIN users u ON u.id = bil.user_id
            LEFT JOIN enrollees e ON e.user_id = bil.user_id
            WHERE ${batchWhere}
            ORDER BY bil.created_at DESC LIMIT 200
          `);
          console.log(`[AUDIT-LOGS ${debugId}] ✅ batch_imports: ${batchResult.rows.length} rows in ${Date.now() - startTime}ms`);
          allRows.push(...batchResult.rows);
        } catch (err: any) {
          console.error(`[AUDIT-LOGS ${debugId}] ❌ batch_imports FAILED in ${Date.now() - startTime}ms:`, err.message);
          queryErrors.push(`batch_imports: ${err.message}`);
        }
      }
      
      if (selectedTypes.includes('exemptions')) {
        const startTime = Date.now();
        try {
          const exemptionResult = await db.execute(sql`
            WITH exemption_with_prev AS (
              SELECT 
                ueh.*,
                LAG(ueh.status) OVER (PARTITION BY ueh.user_id, ueh.medicaid_exemption_id ORDER BY ueh.updated_at) as previous_status
              FROM user_exemption_history ueh
            )
            SELECT 
              ewp.id, 'exemption' as log_type, ewp.user_id,
              COALESCE(u.first_name || ' ' || u.last_name, u.username, '') as enrollee_name,
              COALESCE(e.medicaid_id, '') as enrollee_medicaid_id,
              COALESCE(cb.first_name || ' ' || cb.last_name, cb.username, '') as changed_by_name,
              COALESCE(cb.email, '') as user_email,
              COALESCE(u.first_name || ' ' || u.last_name, u.username, '') as user_name,
              COALESCE(e.medicaid_state, u.medicaid_state, '') as user_state,
              ewp.status as action,
              'Exemption: ' || COALESCE(me.exemption_name, 'Unknown') || ' - Status: ' || ewp.status as details,
              NULL as ip_address, NULL as browser, NULL as operating_system, NULL as device,
              COALESCE(ewp.previous_status::text, 'Initial') as old_value,
              ewp.status::text as new_value,
              ewp.updated_at as created_at
            FROM exemption_with_prev ewp
            LEFT JOIN users u ON u.id = ewp.user_id
            LEFT JOIN enrollees e ON e.user_id = ewp.user_id
            LEFT JOIN medicaid_exemptions me ON me.id = ewp.medicaid_exemption_id
            LEFT JOIN users cb ON cb.id = ewp.last_modified_by
            WHERE ${exemptionWhere}
            ORDER BY ewp.updated_at DESC LIMIT 200
          `);
          console.log(`[AUDIT-LOGS ${debugId}] ✅ exemptions: ${exemptionResult.rows.length} rows in ${Date.now() - startTime}ms`);
          allRows.push(...exemptionResult.rows);
        } catch (err: any) {
          console.error(`[AUDIT-LOGS ${debugId}] ❌ exemptions FAILED in ${Date.now() - startTime}ms:`, err.message);
          queryErrors.push(`exemptions: ${err.message}`);
        }
      }
      
      if (selectedTypes.includes('redeterminations')) {
        const startTime = Date.now();
        try {
          const redetermResult = await db.execute(sql`
            SELECT 
              rrh.id, 'redetermination' as log_type, rr.user_id,
              COALESCE(u.first_name || ' ' || u.last_name, u.username, '') as enrollee_name,
              COALESCE(e.medicaid_id, '') as enrollee_medicaid_id,
              COALESCE(rrh.changed_by_name, cb.first_name || ' ' || cb.last_name, cb.username, '') as changed_by_name,
              COALESCE(cb.email, '') as user_email,
              COALESCE(u.first_name || ' ' || u.last_name, u.username, '') as user_name,
              COALESCE(e.medicaid_state, u.medicaid_state, '') as user_state,
              'status_change' as action,
              'Redetermination: ' || COALESCE(old_state.label, 'Initial') || ' → ' || COALESCE(new_state.label, 'Unknown') as details,
              NULL as ip_address, NULL as browser, NULL as operating_system, NULL as device,
              COALESCE(old_state.label, 'Initial') as old_value,
              COALESCE(new_state.label, 'Unknown') as new_value,
              rrh.changed_at as created_at
            FROM redetermination_review_history rrh
            LEFT JOIN redetermination_reviews rr ON rr.id = rrh.review_id
            LEFT JOIN users u ON u.id = rr.user_id
            LEFT JOIN enrollees e ON e.user_id = rr.user_id
            LEFT JOIN redetermination_states old_state ON old_state.id = rrh.previous_state_id
            LEFT JOIN redetermination_states new_state ON new_state.id = rrh.new_state_id
            LEFT JOIN users cb ON cb.id = rrh.changed_by
            WHERE ${redetermWhere}
            ORDER BY rrh.changed_at DESC LIMIT 200
          `);
          console.log(`[AUDIT-LOGS ${debugId}] ✅ redeterminations: ${redetermResult.rows.length} rows in ${Date.now() - startTime}ms`);
          allRows.push(...redetermResult.rows);
        } catch (err: any) {
          console.error(`[AUDIT-LOGS ${debugId}] ❌ redeterminations FAILED in ${Date.now() - startTime}ms:`, err.message);
          queryErrors.push(`redeterminations: ${err.message}`);
        }
      }
      
      if (queryErrors.length > 0) {
        console.warn(`[AUDIT-LOGS ${debugId}] ⚠️ ${queryErrors.length} queries failed:`, queryErrors);
      }
      
      console.log(`[AUDIT-LOGS ${debugId}] Total rows collected: ${allRows.length}`)
      
      // Sort all results by created_at and paginate
      allRows.sort((a: any, b: any) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
      const total = allRows.length;
      const paginatedRows = allRows.slice(offset, offset + limit);
      
      res.json({
        logs: paginatedRows,
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.ceil(total / limit)
        }
      });
    } catch (error: any) {
      console.error("Error fetching audit logs:", error);
      res.status(500).json({ message: "Failed to fetch audit logs", error: error.message });
    }
  });

  // Export audit logs
  app.get("/api/state-dashboard/audit-logs/export", requireStatePortalAccess, async (req, res) => {
    try {
      const stateFilter = (req as any).stateFilter;
      const adminStateFilter = req.query.adminStateFilter as string;
      const effectiveStateFilter = adminStateFilter || stateFilter;
      
      const format = req.query.format as string || 'csv';
      const logType = req.query.logType as string || 'all';
      const startDate = req.query.startDate as string;
      const endDate = req.query.endDate as string;
      const search = req.query.search as string;
      
      // Build conditions for each log type
      const loginConditions = [sql`1=1`];
      if (startDate) loginConditions.push(sql`ul.created_at >= ${startDate}::timestamp`);
      if (endDate) loginConditions.push(sql`ul.created_at <= ${endDate + ' 23:59:59'}::timestamp`);
      if (effectiveStateFilter && effectiveStateFilter !== 'all') {
        loginConditions.push(sql`COALESCE(e.medicaid_state, u.medicaid_state) = ${effectiveStateFilter}`);
      }
      if (search) {
        loginConditions.push(sql`(
          u.email ILIKE ${'%' + search + '%'} OR 
          (u.first_name || ' ' || u.last_name) ILIKE ${'%' + search + '%'} OR
          COALESCE(ul.failure_reason, 'Login successful') ILIKE ${'%' + search + '%'}
        )`);
      }
      const loginWhere = sql.join(loginConditions, sql` AND `);
      
      const activityConditions = [sql`1=1`];
      if (startDate) activityConditions.push(sql`aal.changed_at >= ${startDate}::timestamp`);
      if (endDate) activityConditions.push(sql`aal.changed_at <= ${endDate + ' 23:59:59'}::timestamp`);
      if (effectiveStateFilter && effectiveStateFilter !== 'all') {
        activityConditions.push(sql`COALESCE(e.medicaid_state, u.medicaid_state) = ${effectiveStateFilter}`);
      }
      if (search) {
        activityConditions.push(sql`(
          u.email ILIKE ${'%' + search + '%'} OR 
          (u.first_name || ' ' || u.last_name) ILIKE ${'%' + search + '%'} OR
          aal.operation ILIKE ${'%' + search + '%'}
        )`);
      }
      const activityWhere = sql.join(activityConditions, sql` AND `);
      
      const batchConditions = [sql`1=1`];
      if (startDate) batchConditions.push(sql`bil.created_at >= ${startDate}::timestamp`);
      if (endDate) batchConditions.push(sql`bil.created_at <= ${endDate + ' 23:59:59'}::timestamp`);
      if (effectiveStateFilter && effectiveStateFilter !== 'all') {
        batchConditions.push(sql`COALESCE(e.medicaid_state, u.medicaid_state) = ${effectiveStateFilter}`);
      }
      if (search) {
        batchConditions.push(sql`(
          u.email ILIKE ${'%' + search + '%'} OR 
          (u.first_name || ' ' || u.last_name) ILIKE ${'%' + search + '%'} OR
          bil.file_name ILIKE ${'%' + search + '%'}
        )`);
      }
      const batchWhere = sql.join(batchConditions, sql` AND `);
      
      let allRows: any[] = [];
      
      // Fetch based on log type
      if (logType === 'logins' || logType === 'all') {
        const loginResult = await db.execute(sql`
          SELECT 
            ul.id, 'login' as log_type,
            COALESCE(u.email, '') as user_email,
            COALESCE(u.first_name || ' ' || u.last_name, u.username, '') as user_name,
            COALESCE(e.medicaid_state, u.medicaid_state, '') as user_state,
            CASE WHEN ul.successful THEN 'login_success' ELSE 'login_failed' END as action,
            COALESCE(ul.failure_reason, 'Login successful') as details,
            ul.ip_address, ul.browser, ul.operating_system, ul.device, ul.country, ul.city, ul.timezone, ul.created_at
          FROM user_logins ul
          LEFT JOIN users u ON u.id = ul.user_id
          LEFT JOIN enrollees e ON e.user_id = ul.user_id
          WHERE ${loginWhere}
          ORDER BY ul.created_at DESC LIMIT 5000
        `);
        allRows.push(...loginResult.rows);
      }
      
      if (logType === 'activities' || logType === 'all') {
        const activityResult = await db.execute(sql`
          SELECT 
            aal.id, 'activity' as log_type,
            COALESCE(u.email, '') as user_email,
            COALESCE(u.first_name || ' ' || u.last_name, u.username, '') as user_name,
            COALESCE(e.medicaid_state, u.medicaid_state, '') as user_state,
            aal.operation as action,
            CASE 
              WHEN aal.operation = 'INSERT' THEN 'Activity created: ' || COALESCE(aal.new_data->>'type', '') || ' - ' || COALESCE(aal.new_data->>'hours', '0') || ' hrs'
              WHEN aal.operation = 'DELETE' THEN 'Activity deleted: ' || COALESCE(aal.old_data->>'type', '') || ' - ' || COALESCE(aal.old_data->>'hours', '0') || ' hrs'
              WHEN aal.operation = 'UPDATE' THEN 'Activity updated: ' || COALESCE(aal.new_data->>'type', '')
              ELSE 'Activity ' || aal.operation
            END as details,
            NULL as ip_address, NULL as browser, NULL as operating_system, NULL as device,
            CASE 
              WHEN aal.operation = 'UPDATE' THEN COALESCE(aal.old_data->>'hours', '0') || ' hrs'
              ELSE NULL
            END as old_value,
            CASE 
              WHEN aal.operation = 'UPDATE' THEN COALESCE(aal.new_data->>'hours', '0') || ' hrs'
              ELSE NULL
            END as new_value,
            aal.changed_at as created_at
          FROM activity_audit_log aal
          LEFT JOIN users u ON u.id = aal.user_id
          LEFT JOIN enrollees e ON e.user_id = aal.user_id
          WHERE ${activityWhere}
          ORDER BY aal.changed_at DESC LIMIT 5000
        `);
        allRows.push(...activityResult.rows);
      }
      
      if (logType === 'batch_imports' || logType === 'all') {
        const batchResult = await db.execute(sql`
          SELECT 
            bil.id, 'batch_import' as log_type,
            COALESCE(u.email, '') as user_email,
            COALESCE(u.first_name || ' ' || u.last_name, u.username, '') as user_name,
            COALESCE(e.medicaid_state, u.medicaid_state, '') as user_state,
            bil.status as action,
            bil.import_type || ' import: ' || bil.file_name || ' (' || bil.success_count || ' success, ' || bil.error_count || ' errors)' as details,
            NULL as ip_address, NULL as browser, NULL as operating_system, NULL as device,
            NULL as old_value, NULL as new_value,
            bil.created_at
          FROM batch_import_logs bil
          LEFT JOIN users u ON u.id = bil.user_id
          LEFT JOIN enrollees e ON e.user_id = bil.user_id
          WHERE ${batchWhere}
          ORDER BY bil.created_at DESC LIMIT 5000
        `);
        allRows.push(...batchResult.rows);
      }
      
      if (logType === 'exemptions' || logType === 'all') {
        const exemptionConditions = [sql`1=1`];
        if (startDate) exemptionConditions.push(sql`ueh.updated_at >= ${startDate}::timestamp`);
        if (endDate) exemptionConditions.push(sql`ueh.updated_at <= ${endDate + ' 23:59:59'}::timestamp`);
        if (effectiveStateFilter && effectiveStateFilter !== 'all') {
          exemptionConditions.push(sql`COALESCE(e.medicaid_state, u.medicaid_state) = ${effectiveStateFilter}`);
        }
        if (search) {
          exemptionConditions.push(sql`(
            u.email ILIKE ${'%' + search + '%'} OR 
            (u.first_name || ' ' || u.last_name) ILIKE ${'%' + search + '%'} OR
            me.exemption_name ILIKE ${'%' + search + '%'}
          )`);
        }
        const exemptionWhere = sql.join(exemptionConditions, sql` AND `);
        
        const exemptionResult = await db.execute(sql`
          WITH exemption_with_prev AS (
            SELECT 
              ueh.*,
              LAG(ueh.status) OVER (PARTITION BY ueh.user_id, ueh.medicaid_exemption_id ORDER BY ueh.updated_at) as previous_status
            FROM user_exemption_history ueh
          )
          SELECT 
            ewp.id, 'exemption' as log_type,
            COALESCE(u.first_name || ' ' || u.last_name, u.username, '') as enrollee_name,
            COALESCE(e.medicaid_id, '') as enrollee_medicaid_id,
            COALESCE(cb.first_name || ' ' || cb.last_name, cb.username, '') as changed_by_name,
            COALESCE(cb.email, '') as user_email,
            COALESCE(u.first_name || ' ' || u.last_name, u.username, '') as user_name,
            COALESCE(e.medicaid_state, u.medicaid_state, '') as user_state,
            ewp.status as action,
            'Exemption: ' || me.exemption_name || ' - Status: ' || ewp.status as details,
            NULL as ip_address, NULL as browser, NULL as operating_system, NULL as device,
            COALESCE(ewp.previous_status, 'Initial') as old_value,
            ewp.status as new_value,
            ewp.updated_at as created_at
          FROM exemption_with_prev ewp
          LEFT JOIN users u ON u.id = ewp.user_id
          LEFT JOIN enrollees e ON e.user_id = ewp.user_id
          LEFT JOIN medicaid_exemptions me ON me.id = ewp.medicaid_exemption_id
          LEFT JOIN users cb ON cb.id = ewp.last_modified_by
          WHERE ${exemptionWhere}
          ORDER BY ewp.updated_at DESC LIMIT 5000
        `);
        allRows.push(...exemptionResult.rows);
      }
      
      if (logType === 'redeterminations' || logType === 'all') {
        const redetermConditions = [sql`1=1`];
        if (startDate) redetermConditions.push(sql`rrh.changed_at >= ${startDate}::timestamp`);
        if (endDate) redetermConditions.push(sql`rrh.changed_at <= ${endDate + ' 23:59:59'}::timestamp`);
        if (effectiveStateFilter && effectiveStateFilter !== 'all') {
          redetermConditions.push(sql`COALESCE(e.medicaid_state, u.medicaid_state) = ${effectiveStateFilter}`);
        }
        if (search) {
          redetermConditions.push(sql`(
            u.email ILIKE ${'%' + search + '%'} OR 
            (u.first_name || ' ' || u.last_name) ILIKE ${'%' + search + '%'} OR
            old_state.label ILIKE ${'%' + search + '%'} OR
            new_state.label ILIKE ${'%' + search + '%'}
          )`);
        }
        const redetermWhere = sql.join(redetermConditions, sql` AND `);
        
        const redetermResult = await db.execute(sql`
          SELECT 
            rrh.id, 'redetermination' as log_type,
            COALESCE(u.first_name || ' ' || u.last_name, u.username, '') as enrollee_name,
            COALESCE(e.medicaid_id, '') as enrollee_medicaid_id,
            COALESCE(rrh.changed_by_name, cb.first_name || ' ' || cb.last_name, cb.username, '') as changed_by_name,
            COALESCE(cb.email, '') as user_email,
            COALESCE(u.first_name || ' ' || u.last_name, u.username, '') as user_name,
            COALESCE(e.medicaid_state, u.medicaid_state, '') as user_state,
            'status_change' as action,
            'Redetermination: ' || COALESCE(old_state.label, 'Initial') || ' → ' || new_state.label as details,
            NULL as ip_address, NULL as browser, NULL as operating_system, NULL as device,
            COALESCE(old_state.label, 'Initial') as old_value,
            new_state.label as new_value,
            rrh.changed_at as created_at
          FROM redetermination_review_history rrh
          LEFT JOIN redetermination_reviews rr ON rr.id = rrh.review_id
          LEFT JOIN users u ON u.id = rr.user_id
          LEFT JOIN enrollees e ON e.user_id = rr.user_id
          LEFT JOIN redetermination_states old_state ON old_state.id = rrh.previous_state_id
          LEFT JOIN redetermination_states new_state ON new_state.id = rrh.new_state_id
          LEFT JOIN users cb ON cb.id = rrh.changed_by
          WHERE ${redetermWhere}
          ORDER BY rrh.changed_at DESC LIMIT 5000
        `);
        allRows.push(...redetermResult.rows);
      }
      
      // Sort and limit all rows
      allRows = allRows
        .sort((a: any, b: any) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
        .slice(0, 10000);
      
      if (format === 'json') {
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Content-Disposition', 'attachment; filename="audit_logs.json"');
        res.json(allRows);
      } else {
        const headers = ['ID', 'Log Type', 'Enrollee Name', 'Enrollee Medicaid ID', 'Changed By', 'User Email', 'User Name', 'State', 'Action', 'Details', 'Old Value', 'New Value', 'IP Address', 'Browser', 'OS', 'Device', 'Timestamp'];
        const csvRows = [headers.join(',')];
        
        for (const row of allRows as any[]) {
          const values = [
            row.id,
            row.log_type,
            `"${(row.enrollee_name || '').replace(/"/g, '""')}"`,
            row.enrollee_medicaid_id || '',
            `"${(row.changed_by_name || '').replace(/"/g, '""')}"`,
            row.user_email,
            row.user_name,
            row.user_state,
            row.action,
            `"${(row.details || '').replace(/"/g, '""')}"`,
            `"${(row.old_value || '').replace(/"/g, '""')}"`,
            `"${(row.new_value || '').replace(/"/g, '""')}"`,
            row.ip_address || '',
            row.browser || '',
            row.operating_system || '',
            row.device || '',
            row.created_at
          ];
          csvRows.push(values.join(','));
        }
        
        res.setHeader('Content-Type', 'text/csv');
        res.setHeader('Content-Disposition', 'attachment; filename="audit_logs.csv"');
        res.send(csvRows.join('\n'));
      }
    } catch (error: any) {
      console.error("Error exporting audit logs:", error);
      res.status(500).json({ message: "Failed to export audit logs", error: error.message });
    }
  });
}
