import { type Express, Request, Response } from "express";
import type { IStorage } from "../storage";
import { db } from "../db";
import { sql } from "drizzle-orm";

export function registerAdminExportEnrolleeApiRoutes(
  app: Express,
  storage: IStorage,
  requireStatePortalAccess: (req: Request, res: any, next: any) => Promise<void>
) {
  
  // Export enrollees data (all activities/alerts for matching enrollees)
  app.get("/api/admin/enrollees/export", requireStatePortalAccess, async (req, res) => {
    try {
      const startTime = Date.now();
      const exportId = Math.random().toString(36).substring(7);
      
      const stateFilter = (req as any).stateFilter;
      const { search, status, dateRange, startDate, endDate, sortBy = 'name', exportType = 'activities' } = req.query;
      
      console.log(`[EXPORT-${exportId}] Starting export:`, {
        stateFilter,
        search,
        status,
        dateRange,
        sortBy,
        exportType
      });
      
      // Build WHERE conditions (same as /api/admin/enrollees)
      const conditions = [sql`u.user_role = 'enrollee'`];
      
      if (stateFilter) {
        conditions.push(sql`COALESCE(e.medicaid_state, u.medicaid_state) = ${stateFilter}`);
      }
      
      if (search) {
        const searchPattern = `%${search}%`;
        conditions.push(sql`(
            u.first_name ILIKE ${searchPattern} OR
            u.last_name ILIKE ${searchPattern} OR
            COALESCE(e.medicaid_id, u.medicaid_id) ILIKE ${searchPattern} OR
            u.username ILIKE ${searchPattern} OR
            u.email ILIKE ${searchPattern}
          )`);
      }

      const whereClause = conditions.length > 1 
        ? sql`${conditions[0]} AND ${sql.join(conditions.slice(1), sql` AND `)}`
        : conditions[0];

      // Determine sort order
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

      // Get ALL matching enrollees (no pagination for export)
      const enrolleesBase = await db
          .select({
            id: sql<string>`u.id`,
            firstName: sql<string>`u.first_name`,
            lastName: sql<string>`u.last_name`,
            username: sql<string>`u.username`,
            medicaidId: sql<string>`COALESCE(e.medicaid_id, u.medicaid_id)`,
            email: sql<string>`u.email`,
            cellNumber: sql<string>`COALESCE(e.cell_number, u.cell_number)`,
            medicaidState: sql<string>`COALESCE(e.medicaid_state, u.medicaid_state)`,
          })
          .from(sql`users u LEFT JOIN enrollees e ON e.user_id = u.id`)
          .where(whereClause)
          .orderBy(orderByClause);

      if (enrolleesBase.length === 0) {
        return res.json({ data: [], exportType });
      }

      // Determine months to check for status filtering
      const now = new Date();
      let monthsToCheck: Array<{year: number, month: number}> = [];
      
      if (dateRange) {
        const today = new Date();
        const currentYear = today.getFullYear();
        const currentMonth = today.getMonth();
        
        switch (dateRange) {
          case 'currentMonth':
            monthsToCheck = [{ year: currentYear, month: currentMonth + 1 }];
            break;
          case 'lastMonth':
            const lastMonth = new Date(currentYear, currentMonth - 1, 1);
            monthsToCheck = [{ year: lastMonth.getFullYear(), month: lastMonth.getMonth() + 1 }];
            break;
          case 'last3Months':
            for (let i = 0; i < 3; i++) {
              const targetDate = new Date(currentYear, currentMonth - i, 1);
              monthsToCheck.push({ year: targetDate.getFullYear(), month: targetDate.getMonth() + 1 });
            }
            break;
          case 'last6Months':
            for (let i = 0; i < 6; i++) {
              const targetDate = new Date(currentYear, currentMonth - i, 1);
              monthsToCheck.push({ year: targetDate.getFullYear(), month: targetDate.getMonth() + 1 });
            }
            break;
          case 'last12Months':
            for (let i = 0; i < 12; i++) {
              const targetDate = new Date(currentYear, currentMonth - i, 1);
              monthsToCheck.push({ year: targetDate.getFullYear(), month: targetDate.getMonth() + 1 });
            }
            break;
          case 'custom':
            if (startDate && endDate) {
              const start = new Date(startDate as string);
              const end = new Date(endDate as string);
              let current = new Date(start.getFullYear(), start.getMonth(), 1);
              const endMonth = new Date(end.getFullYear(), end.getMonth(), 1);
              
              while (current <= endMonth) {
                monthsToCheck.push({ year: current.getFullYear(), month: current.getMonth() + 1 });
                current = new Date(current.getFullYear(), current.getMonth() + 1, 1);
              }
            }
            break;
        }
      } else {
        // Default to current month
        monthsToCheck = [{ year: now.getFullYear(), month: now.getMonth() + 1 }];
      }

      console.log(`[EXPORT-${exportId}] Checking months for status filter:`, monthsToCheck);
      console.log(`[EXPORT-${exportId}] Base enrollees fetched:`, enrolleesBase.length);
      
      // Note: For export, we intentionally fetch ALL matching enrollees (no pagination limit)
      // The status filter is applied after fetching base enrollees to match the timeline view
      let filteredEnrolleeIds = enrolleesBase.map(e => e.id);
      
      console.log(`[EXPORT-${exportId}] Status filter value:`, status, `(type: ${typeof status})`);
      console.log(`[EXPORT-${exportId}] Will apply status filter:`, status && status !== 'all' && monthsToCheck.length > 0);
      
      if (status && status !== 'all' && monthsToCheck.length > 0) {
        // Build status filter using monthly_compliance_history (same pattern as pagination)
        const statusLower = (status as string).toLowerCase();
        const userIds = enrolleesBase.map(e => e.id);
        
        // Fetch compliance data for all months to check
        const allComplianceData = await db
          .select({
            userId: sql<string>`user_id`,
            year: sql<number>`year`,
            month: sql<number>`month`,
            complianceStatus: sql<string>`compliance_status`,
            alertCount: sql<number>`alert_count`,
          })
          .from(sql`monthly_compliance_history`)
          .where(sql`
            user_id IN (${sql.join(userIds.map(id => sql`${id}`), sql`, `)})
            AND (${sql.join(monthsToCheck.map(({year, month}) => 
              sql`(year = ${year} AND month = ${month})`
            ), sql` OR `)})
          `);
        
        const complianceByUser = new Map<string, any[]>();
        allComplianceData.forEach((c: any) => {
          if (!complianceByUser.has(c.userId)) {
            complianceByUser.set(c.userId, []);
          }
          complianceByUser.get(c.userId)!.push(c);
        });
        
        // Filter enrollees based on status (ANY month matches)
        filteredEnrolleeIds = enrolleesBase
          .filter(enrollee => {
            const complianceData = complianceByUser.get(enrollee.id) || [];
            if (complianceData.length === 0) return false;
            
            return complianceData.some((c: any) => {
              if (statusLower === 'compliant') {
                // Compliant includes both "Compliant" AND "Exempt"
                return c.complianceStatus === 'Compliant' || c.complianceStatus === 'Exempt';
              } else if (statusLower === 'non-compliant') {
                return c.complianceStatus === 'Non-Compliant';
              } else if (statusLower === 'exempt') {
                return c.complianceStatus === 'Exempt';
              } else if (statusLower === 'alerts') {
                return (c.alertCount || 0) > 0;
              }
              return false;
            });
          })
          .map(e => e.id);
        
        console.log(`[EXPORT-${exportId}] After status filter "${status}": ${filteredEnrolleeIds.length} enrollees`);
      }

      // Fetch data based on export type
      let exportData: any[] = [];
      
      // If no enrollees match the filter, return empty data
      if (filteredEnrolleeIds.length === 0) {
        return res.json({ data: [], exportType });
      }
      
      if (exportType === 'activities') {
        // Fetch all activities for filtered enrollees
        const activities = await db
          .select({
            activityId: sql<string>`a.id`,
            userId: sql<string>`a.user_id`,
            firstName: sql<string>`u.first_name`,
            lastName: sql<string>`u.last_name`,
            medicaidId: sql<string>`e.medicaid_id`,
            medicaidState: sql<string>`e.medicaid_state`,
            activityType: sql<string>`a.type`,
            activityDate: sql<string>`a.activity_start_date`,
            hoursWorked: sql<number>`a.hours`,
            description: sql<string | null>`a.description`,
            organizationName: sql<string | null>`a.organization_name`,
            organizationType: sql<string | null>`a.organization_type`,
            organizationAddress: sql<string | null>`a.organization_address`,
            organizationPhone: sql<string | null>`a.organization_phone`,
            supervisorName: sql<string | null>`a.supervisor_name`,
            supervisorEmail: sql<string | null>`a.supervisor_email`,
            supervisorPhone: sql<string | null>`a.supervisor_phone`,
            positionTitle: sql<string | null>`a.position_title`,
            payRate: sql<string | null>`a.pay_rate`,
            verificationStatus: sql<string | null>`a.verification_status`,
            verificationDate: sql<string | null>`a.verification_date`,
            verificationBy: sql<string | null>`a.verified_by`,
            enrolleeComments: sql<string | null>`a.enrollee_comments`,
            reviewComments: sql<string | null>`a.review_comments`,
            createdAt: sql<string>`a.created_at`,
          })
          .from(sql`activities a`)
          .innerJoin(sql`users u`, sql`a.user_id = u.id`)
          .leftJoin(sql`enrollees e`, sql`e.user_id = u.id`)
          .where(sql`a.user_id IN (${sql.join(filteredEnrolleeIds.map(id => sql`${id}`), sql`, `)})`)
          .orderBy(sql`u.last_name, u.first_name, a.activity_start_date DESC`);
        
        exportData = activities;
        
      } else if (exportType === 'alerts') {
        // Fetch all alerts for filtered enrollees
        const alerts = await db
          .select({
            alertId: sql<string>`ua.id`,
            userId: sql<string>`u.id`,
            firstName: sql<string>`u.first_name`,
            lastName: sql<string>`u.last_name`,
            medicaidId: sql<string>`e.medicaid_id`,
            medicaidState: sql<string>`e.medicaid_state`,
            severity: sql<string>`ua.severity`,
            alertType: sql<string>`ua.alert_type`,
            message: sql<string>`ua.message`,
            createdAt: sql<string>`ua.created_at`,
            year: sql<number>`ua.year`,
            month: sql<number>`ua.month`,
            reviewStatus: sql<string | null>`ua.review_status`,
            reviewedAt: sql<string | null>`ua.reviewed_at`,
            reviewedBy: sql<string | null>`ua.reviewed_by`,
            reviewNotes: sql<string | null>`ua.review_notes`,
            enrolleeComment: sql<string | null>`ua.enrollee_comment`,
          })
          .from(sql`user_alerts ua`)
          .innerJoin(sql`users u`, sql`ua.user_id = u.id`)
          .leftJoin(sql`enrollees e`, sql`e.user_id = u.id`)
          .where(sql`ua.user_id IN (${sql.join(filteredEnrolleeIds.map(id => sql`${id}`), sql`, `)})`)
          .orderBy(sql`u.last_name, u.first_name, ua.created_at DESC`);
        
        exportData = alerts;
        
      } else if (exportType === 'alerts-with-activities') {
        // Fetch denormalized data: activities with their associated alerts
        const activitiesWithAlerts = await db
          .select({
            activityId: sql<string>`a.id`,
            userId: sql<string>`a.user_id`,
            firstName: sql<string>`u.first_name`,
            lastName: sql<string>`u.last_name`,
            medicaidId: sql<string>`e.medicaid_id`,
            medicaidState: sql<string>`e.medicaid_state`,
            activityType: sql<string>`a.type`,
            activityDate: sql<string>`a.activity_start_date`,
            hoursWorked: sql<number>`a.hours`,
            description: sql<string | null>`a.description`,
            organizationName: sql<string | null>`a.organization_name`,
            organizationType: sql<string | null>`a.organization_type`,
            verificationStatus: sql<string | null>`a.verification_status`,
            verificationDate: sql<string | null>`a.verification_date`,
            verificationBy: sql<string | null>`a.verified_by`,
            enrolleeComments: sql<string | null>`a.enrollee_comments`,
            reviewComments: sql<string | null>`a.review_comments`,
            createdAt: sql<string>`a.created_at`,
            alertId: sql<string | null>`ua.id`,
            severity: sql<string | null>`ua.severity`,
            alertType: sql<string | null>`ua.alert_type`,
            alertMessage: sql<string | null>`ua.message`,
            alertCreatedAt: sql<string | null>`ua.created_at`,
            alertYear: sql<number | null>`ua.year`,
            alertMonth: sql<number | null>`ua.month`,
            reviewStatus: sql<string | null>`ua.review_status`,
            reviewedAt: sql<string | null>`ua.reviewed_at`,
            reviewedBy: sql<string | null>`ua.reviewed_by`,
            reviewNotes: sql<string | null>`ua.review_notes`,
            enrolleeComment: sql<string | null>`ua.enrollee_comment`,
          })
          .from(sql`activities a`)
          .innerJoin(sql`users u`, sql`a.user_id = u.id`)
          .leftJoin(sql`enrollees e`, sql`e.user_id = u.id`)
          .leftJoin(sql`user_alert_activities uaa`, sql`a.id = uaa.activity_id`)
          .leftJoin(sql`user_alerts ua`, sql`uaa.user_alert_id = ua.id`)
          .where(sql`a.user_id IN (${sql.join(filteredEnrolleeIds.map(id => sql`${id}`), sql`, `)})`)
          .orderBy(sql`u.last_name, u.first_name, a.activity_start_date DESC`);
        
        exportData = activitiesWithAlerts;
      }

      const executionMs = Date.now() - startTime;
      
      console.log(`[EXPORT-${exportId}] Export complete:`, {
        exportType,
        totalRecords: exportData.length,
        enrolleeCount: filteredEnrolleeIds.length,
        executionMs,
        note: 'Export fetches ALL matching records (no pagination limit)'
      });

      console.log(`[EXPORT-${exportId}] Final export data:`, {
        exportType,
        recordCount: exportData.length,
        filteredEnrolleeCount: filteredEnrolleeIds.length,
        executionMs: Date.now() - startTime
      });

      res.json({ data: exportData, exportType });
    } catch (error) {
      console.error('Error exporting enrollees data:', error);
      res.status(500).json({ message: 'Failed to export enrollees data' });
    }
  });
  
  // Export compliance data as CSV or JSON
  app.get("/api/state/export/compliance", requireStatePortalAccess, async (req, res) => {
    try {
      const { arrayToCSV, formatDateForCSV, escapeCsvField } = await import("../csv-utils");
      const stateFilter = (req as any).stateFilter;
      const { search, complianceStatus, month, format = 'csv', includeActivities = 'false' } = req.query;
      
      const exportFormat = (format as string).toLowerCase();
      const shouldIncludeActivities = includeActivities === 'true';
      
      // Default to current month if not specified
      const now = new Date();
      const defaultMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
      
      const filters = {
        state: stateFilter || (req.query.state as string),
        search: search as string,
        complianceStatus: complianceStatus as string,
        month: (month as string) || defaultMonth,
      };
      
      const enrollees = await storage.getEnrolleesWithAlerts(filters);
      
      // Build export data
      const exportData = enrollees.flatMap((enrollee: any) => {
        // Get monthly compliance data
        return storage.getMonthlyComplianceHistory(enrollee.id).then(async (months) => {
          // Apply same filtering as the UI
          let filteredMonths = months;
          if (month && month !== 'all') {
            // Apply month filter logic (same as in the months endpoint)
            const now = new Date();
            if (month === 'current') {
              const currentMonthStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
              filteredMonths = months.filter(m => `${m.year}-${String(m.month).padStart(2, '0')}` === currentMonthStr);
            } else if (month === 'last-month') {
              const lastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
              const lastMonthStr = `${lastMonth.getFullYear()}-${String(lastMonth.getMonth() + 1).padStart(2, '0')}`;
              filteredMonths = months.filter(m => `${m.year}-${String(m.month).padStart(2, '0')}` === lastMonthStr);
            } else if (month === 'last-3-months') {
              const threeMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 2, 1);
              filteredMonths = months.filter(m => {
                const monthDate = new Date(m.year, m.month - 1, 1);
                return monthDate >= threeMonthsAgo;
              });
            } else if (month === 'last-12-months') {
              const twelveMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 11, 1);
              filteredMonths = months.filter(m => {
                const monthDate = new Date(m.year, m.month - 1, 1);
                return monthDate >= twelveMonthsAgo;
              });
            } else if (typeof month === 'string' && month.match(/^\d{4}-\d{2}$/)) {
              filteredMonths = months.filter(m => `${m.year}-${String(m.month).padStart(2, '0')}` === month);
            }
          }
          
          // Get active exemption if any
          const exemptions = await storage.getUserExemptionHistory(enrollee.id);
          const activeExemption = exemptions.find((ex: any) => ex.status === 'approved');
          
          // If includeActivities is true, fetch activities for each month
          if (shouldIncludeActivities) {
            const monthsWithActivities = await Promise.all(filteredMonths.map(async (monthData) => {
              const firstDay = new Date(monthData.year, monthData.month - 1, 1);
              const lastDay = new Date(monthData.year, monthData.month, 0);
              const activities = await storage.getActivitiesByDateRange(enrollee.id, firstDay, lastDay);
              
              // Create one row per activity
              if (activities.length === 0) {
                // If no activities, return one row with null activity fields
                return [{
                  'Enrollee First Name': enrollee.firstName || '',
                  'Enrollee Last Name': enrollee.lastName || '',
                  'Medicaid ID': enrollee.medicaidId || '',
                  'State': enrollee.medicaidState || '',
                  'Email': enrollee.email || '',
                  'Phone': enrollee.phoneNumber || '',
                  'Month': monthData.month,
                  'Year': monthData.year,
                  'Compliance Status': monthData.complianceStatus || '',
                  'Reported Hours': monthData.reportedHours || '0',
                  'Required Hours': monthData.requiredHours || '0',
                  'Days in Month': monthData.daysInMonth || '',
                  'Exempt Days': monthData.exemptDays || '0',
                  'Eligible Days': monthData.eligibleDays || '',
                  'Base Required Hours': monthData.baseRequiredHours || '80',
                  'Reason': monthData.reason || '',
                  'Exemption Name': monthData.exemptionName || '',
                  'Exemption Status': activeExemption?.status || '',
                  'Exemption Start Date': activeExemption ? formatDateForCSV(activeExemption.effectiveDate) : '',
                  'Exemption End Date': activeExemption ? formatDateForCSV(activeExemption.expirationDate) : '',
                  'Activity Date': '',
                  'Activity Type': '',
                  'Activity Description': '',
                  'Activity Hours': '',
                  'Activity Location': ''
                }];
              }
              
              return activities.map((activity: any) => ({
                'Enrollee First Name': enrollee.firstName || '',
                'Enrollee Last Name': enrollee.lastName || '',
                'Medicaid ID': enrollee.medicaidId || '',
                'State': enrollee.medicaidState || '',
                'Email': enrollee.email || '',
                'Phone': enrollee.phoneNumber || '',
                'Month': monthData.month,
                'Year': monthData.year,
                'Compliance Status': monthData.complianceStatus || '',
                'Reported Hours': monthData.reportedHours || '0',
                'Required Hours': monthData.requiredHours || '0',
                'Days in Month': monthData.daysInMonth || '',
                'Exempt Days': monthData.exemptDays || '0',
                'Eligible Days': monthData.eligibleDays || '',
                'Base Required Hours': monthData.baseRequiredHours || '80',
                'Reason': monthData.reason || '',
                'Exemption Name': monthData.exemptionName || '',
                'Exemption Status': activeExemption?.status || '',
                'Exemption Start Date': activeExemption ? formatDateForCSV(activeExemption.effectiveDate) : '',
                'Exemption End Date': activeExemption ? formatDateForCSV(activeExemption.expirationDate) : '',
                'Activity Date': formatDateForCSV(activity.activityStartDate),
                'Activity Type': activity.type || '',
                'Activity Description': activity.description || '',
                'Activity Hours': activity.hours || '',
                'Activity Location': activity.location || ''
              }));
            }));
            
            return monthsWithActivities.flat();
          } else {
            // Standard export without activities
            return filteredMonths.map(monthData => ({
              'Enrollee First Name': enrollee.firstName || '',
              'Enrollee Last Name': enrollee.lastName || '',
              'Medicaid ID': enrollee.medicaidId || '',
              'State': enrollee.medicaidState || '',
              'Email': enrollee.email || '',
              'Phone': enrollee.phoneNumber || '',
              'Month': monthData.month,
              'Year': monthData.year,
              'Compliance Status': monthData.complianceStatus || '',
              'Reported Hours': monthData.reportedHours || '0',
              'Required Hours': monthData.requiredHours || '0',
              'Days in Month': monthData.daysInMonth || '',
              'Exempt Days': monthData.exemptDays || '0',
              'Eligible Days': monthData.eligibleDays || '',
              'Base Required Hours': monthData.baseRequiredHours || '80',
              'Reason': monthData.reason || '',
              'Exemption Name': monthData.exemptionName || '',
              'Exemption Status': activeExemption?.status || '',
              'Exemption Start Date': activeExemption ? formatDateForCSV(activeExemption.effectiveDate) : '',
              'Exemption End Date': activeExemption ? formatDateForCSV(activeExemption.expirationDate) : ''
            }));
          }
        });
      });
      
      const rows = (await Promise.all(exportData)).flat();
      
      const timestamp = new Date().toISOString().split('T')[0];
      const state = stateFilter || 'All';
      
      if (exportFormat === 'json') {
        const filename = `compliance_export_${state}_${timestamp}.json`;
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
        res.json(rows);
      } else {
        const headers = shouldIncludeActivities 
          ? [
              'Enrollee First Name', 'Enrollee Last Name', 'Medicaid ID', 'State', 'Email', 'Phone',
              'Month', 'Year', 'Compliance Status', 'Reported Hours', 'Required Hours',
              'Days in Month', 'Exempt Days', 'Eligible Days', 'Base Required Hours', 'Reason',
              'Exemption Name', 'Exemption Status', 'Exemption Start Date', 'Exemption End Date',
              'Activity Date', 'Activity Type', 'Activity Description', 'Activity Hours', 'Activity Location'
            ]
          : [
              'Enrollee First Name', 'Enrollee Last Name', 'Medicaid ID', 'State', 'Email', 'Phone',
              'Month', 'Year', 'Compliance Status', 'Reported Hours', 'Required Hours',
              'Days in Month', 'Exempt Days', 'Eligible Days', 'Base Required Hours', 'Reason',
              'Exemption Name', 'Exemption Status', 'Exemption Start Date', 'Exemption End Date'
            ];
        
        const csv = arrayToCSV(rows, headers);
        const filename = `compliance_export_${state}_${timestamp}.csv`;
        
        res.setHeader('Content-Type', 'text/csv');
        res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
        res.send(csv);
      }
    } catch (error) {
      console.error("Error exporting compliance data:", error);
      res.status(500).json({ message: "Failed to export compliance data" });
    }
  });
  
  // Export alerts data as CSV or JSON
  app.get("/api/state/export/alerts", requireStatePortalAccess, async (req, res) => {
    try {
      const { arrayToCSV, formatDateForCSV } = await import("../csv-utils");
      const stateFilter = (req as any).stateFilter;
      const { search, complianceStatus, month, format = 'csv', includeActivities = 'false' } = req.query;
      
      const exportFormat = (format as string).toLowerCase();
      const shouldIncludeActivities = includeActivities === 'true';
      
      // Default to current month if not specified
      const now = new Date();
      const defaultMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
      
      const filters = {
        state: stateFilter || (req.query.state as string),
        search: search as string,
        complianceStatus: complianceStatus as string,
        month: (month as string) || defaultMonth,
      };
      
      const enrollees = await storage.getEnrolleesWithAlerts(filters);
      
      // Build export data
      const exportData = enrollees.flatMap((enrollee: any) => {
        return storage.getUserAlertsWithActivities(enrollee.id).then((alerts) => {
          // Apply same filtering logic as compliance export
          let filteredAlerts = alerts;
          if (month && month !== 'all') {
            const now = new Date();
            if (month === 'current') {
              const currentMonthStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
              filteredAlerts = alerts.filter(a => `${a.year}-${String(a.month).padStart(2, '0')}` === currentMonthStr);
            } else if (month === 'last-month') {
              const lastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
              const lastMonthStr = `${lastMonth.getFullYear()}-${String(lastMonth.getMonth() + 1).padStart(2, '0')}`;
              filteredAlerts = alerts.filter(a => `${a.year}-${String(a.month).padStart(2, '0')}` === lastMonthStr);
            } else if (month === 'last-3-months') {
              const threeMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 2, 1);
              filteredAlerts = alerts.filter(a => {
                const alertDate = new Date(a.year, a.month - 1, 1);
                return alertDate >= threeMonthsAgo;
              });
            } else if (month === 'last-12-months') {
              const twelveMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 11, 1);
              filteredAlerts = alerts.filter(a => {
                const alertDate = new Date(a.year, a.month - 1, 1);
                return alertDate >= twelveMonthsAgo;
              });
            } else if (typeof month === 'string' && month.match(/^\d{4}-\d{2}$/)) {
              filteredAlerts = alerts.filter(a => `${a.year}-${String(a.month).padStart(2, '0')}` === month);
            }
          }
          
          // If includeActivities is true, create one row per activity
          if (shouldIncludeActivities) {
            return filteredAlerts.flatMap(alert => {
              const activities = alert.activities || [];
              
              // If no activities, return one row with empty activity fields
              if (activities.length === 0) {
                return [{
                  'Enrollee First Name': enrollee.firstName || '',
                  'Enrollee Last Name': enrollee.lastName || '',
                  'Medicaid ID': enrollee.medicaidId || '',
                  'State': enrollee.medicaidState || '',
                  'Email': enrollee.email || '',
                  'Phone': enrollee.phoneNumber || '',
                  'Month': alert.month,
                  'Year': alert.year,
                  'Alert Severity': alert.severity || '',
                  'Alert Type': alert.alertType || '',
                  'Alert Message': alert.message || '',
                  'Alert Source': alert.source || '',
                  'Activity Date': '',
                  'Activity Type': '',
                  'Activity Description': '',
                  'Activity Hours': '',
                  'Activity Location': ''
                }];
              }
              
              // Create one row per activity
              return activities.map((activity: any) => ({
                'Enrollee First Name': enrollee.firstName || '',
                'Enrollee Last Name': enrollee.lastName || '',
                'Medicaid ID': enrollee.medicaidId || '',
                'State': enrollee.medicaidState || '',
                'Email': enrollee.email || '',
                'Phone': enrollee.phoneNumber || '',
                'Month': alert.month,
                'Year': alert.year,
                'Alert Severity': alert.severity || '',
                'Alert Type': alert.alertType || '',
                'Alert Message': alert.message || '',
                'Alert Source': alert.source || '',
                'Activity Date': activity.activityDate ? formatDateForCSV(activity.activityDate) : '',
                'Activity Type': activity.activityType || '',
                'Activity Description': activity.description || '',
                'Activity Hours': activity.hours || '',
                'Activity Location': activity.location || ''
              }));
            });
          } else {
            // Standard export: one row per alert without activity details
            return filteredAlerts.map(alert => {
              return {
                'Enrollee First Name': enrollee.firstName || '',
                'Enrollee Last Name': enrollee.lastName || '',
                'Medicaid ID': enrollee.medicaidId || '',
                'State': enrollee.medicaidState || '',
                'Email': enrollee.email || '',
                'Phone': enrollee.phoneNumber || '',
                'Month': alert.month,
                'Year': alert.year,
                'Alert Severity': alert.severity || '',
                'Alert Type': alert.alertType || '',
                'Alert Message': alert.message || '',
                'Alert Source': alert.source || ''
              };
            });
          }
        });
      });
      
      const rows = (await Promise.all(exportData)).flat();
      
      const timestamp = new Date().toISOString().split('T')[0];
      const state = stateFilter || 'All';
      
      if (exportFormat === 'json') {
        const filename = `alerts_export_${state}_${timestamp}.json`;
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
        res.json(rows);
      } else {
        const headers = shouldIncludeActivities
          ? [
              'Enrollee First Name', 'Enrollee Last Name', 'Medicaid ID', 'State', 'Email', 'Phone',
              'Month', 'Year', 'Alert Severity', 'Alert Type', 'Alert Message', 'Alert Source',
              'Activity Date', 'Activity Type', 'Activity Description', 'Activity Hours', 'Activity Location'
            ]
          : [
              'Enrollee First Name', 'Enrollee Last Name', 'Medicaid ID', 'State', 'Email', 'Phone',
              'Month', 'Year', 'Alert Severity', 'Alert Type', 'Alert Message', 'Alert Source'
            ];
        
        const csv = arrayToCSV(rows, headers);
        const filename = `alerts_export_${state}_${timestamp}.csv`;
        
        res.setHeader('Content-Type', 'text/csv');
        res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
        res.send(csv);
      }
    } catch (error) {
      console.error("Error exporting alerts data:", error);
      res.status(500).json({ message: "Failed to export alerts data" });
    }
  });
  
}
