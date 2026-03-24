import { type Express, Request, Response } from "express";
import type { IStorage } from "../storage";
import { db } from "../db";
import { sql } from "drizzle-orm";

export function registerUserExportApiRoutes(
  app: Express,
  storage: IStorage,
  requireAuth: (req: Request, res: any, next: any) => Promise<void>
) {
  
  app.get("/api/user/export/compliance", requireAuth, async (req: Request, res: Response) => {
    try {
      const { arrayToCSV, formatDateForCSV } = await import("../csv-utils");
      const userId = req.session.userId;
      if (!userId) {
        return res.status(401).json({ message: "Authentication required" });
      }

      const { month = 'last-12-months', format = 'csv', includeActivities = 'false' } = req.query;
      
      const exportFormat = (format as string).toLowerCase();
      const shouldIncludeActivities = includeActivities === 'true';
      
      const user = await storage.getUser(userId);
      if (!user) {
        return res.status(404).json({ message: "User not found" });
      }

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
        } else if (typeof month === 'string' && month.match(/^\d{4}-\d{2}$/)) {
          filteredMonths = months.filter(m => `${m.year}-${String(m.month).padStart(2, '0')}` === month);
        }
      }
      
      const exemptions = await storage.getUserExemptionHistory(userId);
      const activeExemption = exemptions.find((ex: any) => ex.status === 'approved');
      
      let rows: any[] = [];
      
      if (shouldIncludeActivities) {
        const monthsWithActivities = await Promise.all(filteredMonths.map(async (monthData) => {
          const firstDay = new Date(monthData.year, monthData.month - 1, 1);
          const lastDay = new Date(monthData.year, monthData.month, 0);
          const activities = await storage.getActivitiesByDateRange(userId, firstDay, lastDay);
          
          if (activities.length === 0) {
            return [{
              'First Name': user.firstName || '',
              'Last Name': user.lastName || '',
              'Email': user.email || '',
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
              'Activity Date': '',
              'Activity Type': '',
              'Activity Description': '',
              'Activity Hours': '',
              'Activity Location': ''
            }];
          }
          
          return activities.map((activity: any) => ({
            'First Name': user.firstName || '',
            'Last Name': user.lastName || '',
            'Email': user.email || '',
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
            'Activity Date': formatDateForCSV(activity.activityStartDate),
            'Activity Type': activity.type || '',
            'Activity Description': activity.description || '',
            'Activity Hours': activity.hours || '',
            'Activity Location': activity.location || ''
          }));
        }));
        
        rows = monthsWithActivities.flat();
      } else {
        rows = filteredMonths.map(monthData => ({
          'First Name': user.firstName || '',
          'Last Name': user.lastName || '',
          'Email': user.email || '',
          'Month': monthData.month,
          'Year': monthData.year,
          'Compliance Status': monthData.complianceStatus || '',
          'Reported Hours': monthData.reportedHours || '0',
          'Required Hours': monthData.requiredHours || '0',
          'Days in Month': monthData.daysInMonth || '',
          'Exempt Days': monthData.exemptDays || '0',
          'Eligible Days': monthData.eligibleDays || '',
          'Base Required Hours': monthData.baseRequiredHours || '80',
          'Reason': monthData.reason || ''
        }));
      }
      
      const timestamp = new Date().toISOString().split('T')[0];
      
      if (exportFormat === 'json') {
        const filename = `compliance_export_${timestamp}.json`;
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
        res.json(rows);
      } else {
        const headers = shouldIncludeActivities 
          ? [
              'First Name', 'Last Name', 'Email',
              'Month', 'Year', 'Compliance Status', 'Reported Hours', 'Required Hours',
              'Days in Month', 'Exempt Days', 'Eligible Days', 'Base Required Hours', 'Reason',
              'Activity Date', 'Activity Type', 'Activity Description', 'Activity Hours', 'Activity Location'
            ]
          : [
              'First Name', 'Last Name', 'Email',
              'Month', 'Year', 'Compliance Status', 'Reported Hours', 'Required Hours',
              'Days in Month', 'Exempt Days', 'Eligible Days', 'Base Required Hours', 'Reason'
            ];
        
        const csv = arrayToCSV(rows, headers);
        const filename = `compliance_export_${timestamp}.csv`;
        
        res.setHeader('Content-Type', 'text/csv');
        res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
        res.send(csv);
      }
    } catch (error) {
      console.error("Error exporting user compliance data:", error);
      res.status(500).json({ message: "Failed to export compliance data" });
    }
  });

  app.get("/api/user/export/alerts", requireAuth, async (req: Request, res: Response) => {
    try {
      const { arrayToCSV, formatDateForCSV } = await import("../csv-utils");
      const userId = req.session.userId;
      if (!userId) {
        return res.status(401).json({ message: "Authentication required" });
      }

      const { month = 'last-12-months', format = 'csv', includeActivities = 'false' } = req.query;
      
      const exportFormat = (format as string).toLowerCase();
      const shouldIncludeActivities = includeActivities === 'true';
      
      const user = await storage.getUser(userId);
      if (!user) {
        return res.status(404).json({ message: "User not found" });
      }

      const alerts = await storage.getUserAlertsWithActivities(userId);
      
      let filteredAlerts = alerts;
      if (month && month !== 'all') {
        const now = new Date();
        if (month === 'last-12-months') {
          const twelveMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 11, 1);
          filteredAlerts = alerts.filter(a => {
            const alertDate = new Date(a.year, a.month - 1, 1);
            return alertDate >= twelveMonthsAgo;
          });
        } else if (typeof month === 'string' && month.match(/^\d{4}-\d{2}$/)) {
          filteredAlerts = alerts.filter(a => `${a.year}-${String(a.month).padStart(2, '0')}` === month);
        }
      }
      
      let rows: any[] = [];
      
      if (shouldIncludeActivities) {
        rows = filteredAlerts.flatMap(alert => {
          const activities = alert.activities || [];
          
          if (activities.length === 0) {
            return [{
              'First Name': user.firstName || '',
              'Last Name': user.lastName || '',
              'Email': user.email || '',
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
          
          return activities.map((activity: any) => ({
            'First Name': user.firstName || '',
            'Last Name': user.lastName || '',
            'Email': user.email || '',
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
        rows = filteredAlerts.map(alert => ({
          'First Name': user.firstName || '',
          'Last Name': user.lastName || '',
          'Email': user.email || '',
          'Month': alert.month,
          'Year': alert.year,
          'Alert Severity': alert.severity || '',
          'Alert Type': alert.alertType || '',
          'Alert Message': alert.message || '',
          'Alert Source': alert.source || ''
        }));
      }
      
      const timestamp = new Date().toISOString().split('T')[0];
      
      if (exportFormat === 'json') {
        const filename = `alerts_export_${timestamp}.json`;
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
        res.json(rows);
      } else {
        const headers = shouldIncludeActivities
          ? [
              'First Name', 'Last Name', 'Email',
              'Month', 'Year', 'Alert Severity', 'Alert Type', 'Alert Message', 'Alert Source',
              'Activity Date', 'Activity Type', 'Activity Description', 'Activity Hours', 'Activity Location'
            ]
          : [
              'First Name', 'Last Name', 'Email',
              'Month', 'Year', 'Alert Severity', 'Alert Type', 'Alert Message', 'Alert Source'
            ];
        
        const csv = arrayToCSV(rows, headers);
        const filename = `alerts_export_${timestamp}.csv`;
        
        res.setHeader('Content-Type', 'text/csv');
        res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
        res.send(csv);
      }
    } catch (error) {
      console.error("Error exporting user alerts data:", error);
      res.status(500).json({ message: "Failed to export alerts data" });
    }
  });

  app.get("/api/user/export", requireAuth, async (req: Request, res: Response) => {
    try {
      const userId = req.session.userId;
      if (!userId) {
        return res.status(401).json({ message: "Authentication required" });
      }

      const { exportType = 'activities' } = req.query;
      
      const user = await storage.getUser(userId);
      if (!user) {
        return res.status(404).json({ message: "User not found" });
      }

      let exportData: any[] = [];
      
      if (exportType === 'activities') {
        const activities = await db
            .select({
              activityId: sql<string>`a.id`,
              userId: sql<string>`a.user_id`,
              firstName: sql<string>`u.first_name`,
              lastName: sql<string>`u.last_name`,
              medicaidId: sql<string>`COALESCE(e.medicaid_id, u.medicaid_id)`,
              medicaidState: sql<string>`COALESCE(e.medicaid_state, u.medicaid_state)`,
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
              fileName: sql<string | null>`aat.original_name`,
              fileType: sql<string | null>`aat.file_type`,
              createdAt: sql<string>`a.created_at`,
            })
            .from(sql`activities a`)
            .innerJoin(sql`users u`, sql`a.user_id = u.id`)
            .leftJoin(sql`enrollees e`, sql`e.user_id = u.id`)
            .leftJoin(sql`activity_attachments aat`, sql`a.id = aat.activity_id`)
            .where(sql`a.user_id = ${userId}`)
            .orderBy(sql`a.activity_start_date DESC`);
        
        exportData = activities;
        
      } else if (exportType === 'alerts') {
        const alerts = await db
            .select({
              alertId: sql<string>`ua.id`,
              userId: sql<string>`u.id`,
              firstName: sql<string>`u.first_name`,
              lastName: sql<string>`u.last_name`,
              medicaidId: sql<string>`COALESCE(e.medicaid_id, u.medicaid_id)`,
              medicaidState: sql<string>`COALESCE(e.medicaid_state, u.medicaid_state)`,
              severity: sql<string>`ua.severity`,
              alertType: sql<string>`ua.alert_type`,
              message: sql<string>`ua.message`,
              detectedAt: sql<string>`ua.created_at`,
              year: sql<number>`ua.year`,
              month: sql<number>`ua.month`,
              reviewed: sql<boolean>`CASE WHEN ua.review_status = 'reviewed' THEN true ELSE false END`,
              reviewedAt: sql<string | null>`ua.reviewed_at`,
              reviewedBy: sql<string | null>`ua.reviewed_by`,
              reviewNotes: sql<string | null>`ua.review_notes`,
              enrolleeResponse: sql<string | null>`ua.enrollee_comment`,
            })
            .from(sql`user_alerts ua`)
            .innerJoin(sql`users u`, sql`ua.user_id = u.id`)
            .leftJoin(sql`enrollees e`, sql`e.user_id = u.id`)
            .where(sql`ua.user_id = ${userId}`)
            .orderBy(sql`ua.created_at DESC`);
        
        exportData = alerts;
        
      } else if (exportType === 'alerts-with-activities') {
        const activitiesWithAlerts = await db
            .select({
              activityId: sql<string>`a.id`,
              userId: sql<string>`a.user_id`,
              firstName: sql<string>`u.first_name`,
              lastName: sql<string>`u.last_name`,
              medicaidId: sql<string>`COALESCE(e.medicaid_id, u.medicaid_id)`,
              medicaidState: sql<string>`COALESCE(e.medicaid_state, u.medicaid_state)`,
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
              detectedAt: sql<string | null>`ua.created_at`,
              alertYear: sql<number | null>`ua.year`,
              alertMonth: sql<number | null>`ua.month`,
              reviewed: sql<boolean | null>`CASE WHEN ua.review_status = 'reviewed' THEN true WHEN ua.id IS NOT NULL THEN false ELSE NULL END`,
              reviewedAt: sql<string | null>`ua.reviewed_at`,
              reviewedBy: sql<string | null>`ua.reviewed_by`,
              reviewNotes: sql<string | null>`ua.review_notes`,
              enrolleeResponse: sql<string | null>`ua.enrollee_comment`,
            })
            .from(sql`activities a`)
            .innerJoin(sql`users u`, sql`a.user_id = u.id`)
            .leftJoin(sql`enrollees e`, sql`e.user_id = u.id`)
            .leftJoin(sql`user_alert_activities uaa`, sql`a.id = uaa.activity_id`)
            .leftJoin(sql`user_alerts ua`, sql`uaa.user_alert_id = ua.id`)
            .where(sql`a.user_id = ${userId}`)
            .orderBy(sql`a.activity_start_date DESC`);
        
        exportData = activitiesWithAlerts;
      }

      res.json({ data: exportData, exportType });
    } catch (error) {
      console.error('Error exporting user data:', error);
      res.status(500).json({ message: 'Failed to export user data' });
    }
  });
}
