import { type Express, Request } from "express";
import { db } from "../db";
import { eq, sql } from "drizzle-orm";
import { type IStorage } from "../storage/interfaces";
import { getEnrolleeByUserId } from "../storage/user-storage";
import { buildMonthlyComplianceStatus } from "../utils/compliance-helpers";
import { generateProgressBarSvg, getComplianceColor } from "../utils/svg-progress-bar";
import { caseManagerStorage } from "../storage/case-manager-storage";

export function setupDashboardRoutes(
  app: Express,
  storage: IStorage,
  requireAuth: any,
  requireStatePortalAccess: any
) {
  app.get("/api/alert-rules", requireAuth, async (req: Request, res: any) => {
    try {
      const userId = req.session.userId;
      if (!userId) {
        return res.status(401).json({ message: "Authentication required" });
      }

      const user = await storage.getUser(userId);
      const userState = user?.state || 'DEFAULT';

      const rules = await storage.getAlertRulesByState(userState);
      
      const defaultRules = userState !== 'DEFAULT' 
        ? await storage.getAlertRulesByState('DEFAULT')
        : [];

      const ruleMap: { [key: string]: { name: string; description: string } } = {};
      
      defaultRules.forEach(rule => {
        ruleMap[rule.ruleCode] = {
          name: rule.ruleName,
          description: rule.description || ''
        };
      });
      
      rules.forEach(rule => {
        ruleMap[rule.ruleCode] = {
          name: rule.ruleName,
          description: rule.description || ''
        };
      });

      res.json(ruleMap);
    } catch (error) {
      console.error("Error getting alert rules:", error);
      res.status(500).json({ 
        message: "Failed to fetch alert rules"
      });
    }
  });

  app.get("/api/dashboard/stats", requireAuth, async (req: Request, res: any) => {
    try {
      let targetUserId = req.session.userId!;
      const viewAsUserId = req.query.viewAsUserId as string;
      
      if (viewAsUserId && viewAsUserId !== req.session.userId) {
        const currentUser = await storage.getUser(req.session.userId!);
        if (!currentUser || (!currentUser.isAdmin && currentUser.userRole !== 'state_portal' && currentUser.userRole !== 'case_worker')) {
          return res.status(403).json({ message: "Access denied" });
        }
        
        if (currentUser.userRole === 'state_portal' || currentUser.userRole === 'case_worker') {
          const targetEnrolleeData = await getEnrolleeByUserId(viewAsUserId);
          const portalUserState = await caseManagerStorage.getCaseManagerState(currentUser.id);
          if (!targetEnrolleeData || targetEnrolleeData.medicaidState !== portalUserState) {
            return res.status(403).json({ message: "Access denied: user not in your state" });
          }
        }
        
        targetUserId = viewAsUserId;
      }
      
      const userTimezone = req.query.timezone as string || 'UTC';
      const currentDate = new Date();
      const localDate = new Date(currentDate.toLocaleString("en-US", {timeZone: userTimezone}));
      const currentYear = localDate.getFullYear();
      const currentMonth = localDate.getMonth();
      
      console.log(`📊 Dashboard Stats Debug - UTC Date: ${currentDate.toISOString()}`);
      console.log(`📊 Local Date (${userTimezone}): ${localDate.toLocaleDateString()}`);
      console.log(`📊 Year: ${currentYear}, Month: ${currentMonth} (0-indexed)`);
      
      const userExemptions = await storage.getUserExemptionHistory(targetUserId);
      const hasActiveExemption = userExemptions.some(exemption => {
        if (exemption.status !== 'approved') {
          return false;
        }
        
        const now = new Date();
        const effectiveDate = exemption.effectiveDate ? new Date(exemption.effectiveDate) : null;
        const expirationDate = exemption.expirationDate ? new Date(exemption.expirationDate) : null;
        
        if (!expirationDate) {
          const isEffective = !effectiveDate || effectiveDate <= now;
          return isEffective;
        }
        
        const isEffective = !effectiveDate || effectiveDate <= now;
        const isNotExpired = expirationDate >= now;
        
        return isEffective && isNotExpired;
      });
      
      console.log(`📊 Active exemptions check: ${hasActiveExemption ? 'YES' : 'NO'} (${userExemptions.length} total exemptions)`);
      
      const user = await storage.getUser(targetUserId);
      const enrolleeData = await getEnrolleeByUserId(targetUserId);
      let isMinorExempt = false;
      if (enrolleeData?.birthdate) {
        const birthDate = new Date(enrolleeData.birthdate);
        const today = new Date();
        let age = today.getFullYear() - birthDate.getFullYear();
        const monthDiff = today.getMonth() - birthDate.getMonth();
        if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birthDate.getDate())) {
          age--;
        }
        isMinorExempt = age < 19;
        console.log(`📊 User age: ${age}, Minor exempt: ${isMinorExempt}`);
        if (isMinorExempt) {
          console.log(`📊 Minor exemption takes priority over other exemptions`);
        }
      }
      
      const currentMonthOneIndexed = currentMonth + 1;
      const complianceQuery = sql`
        SELECT 
          mch.total_hours,
          mch.required_hours,
          mch.base_required_hours,
          mch.compliance_status,
          mch.reason,
          mch.exemption_name,
          mch.days_in_month,
          mch.exempt_days,
          mch.eligible_days,
          mch.next_redetermination_due
        FROM monthly_compliance_history mch
        WHERE mch.user_id = ${targetUserId}
          AND mch.year = ${currentYear}
          AND mch.month = ${currentMonthOneIndexed}
      `;
      
      const complianceResult = await db.execute(complianceQuery);
      const complianceData = complianceResult.rows[0] as any;
      
      const monthlyActivities = await storage.getActivitiesByMonth(targetUserId, currentYear, currentMonthOneIndexed);
      
      const totalHours = complianceData ? parseFloat(complianceData.total_hours || '0') : 0;
      const requiredHours = complianceData ? parseFloat(complianceData.required_hours || '0') : 0;
      const viewComplianceStatus = complianceData?.compliance_status || 'Active';
      const exemptionName = complianceData?.exemption_name;
      const exemptDays = complianceData ? parseInt(complianceData.exempt_days || '0') : 0;
      const eligibleDays = complianceData ? parseInt(complianceData.eligible_days || '0') : 0;
      const daysInMonth = complianceData ? parseInt(complianceData.days_in_month || '30') : 30;
      
      const progressPercentage = requiredHours > 0 ? Math.min((totalHours / requiredHours) * 100, 100) : 100;
      const isCompliant = viewComplianceStatus === 'Compliant' || viewComplianceStatus === 'Exempt' || viewComplianceStatus === 'Not Required';
      
      const lastDayOfMonth = new Date(currentYear, currentMonth + 1, 0);
      const currentDay = localDate.getDate();
      const totalDaysInMonth = lastDayOfMonth.getDate();
      const daysUntilDeadline = Math.max(0, totalDaysInMonth - currentDay + 1);
      
      console.log(`📊 Last day of month: ${lastDayOfMonth.toDateString()}`);
      console.log(`📊 Current day: ${currentDay}, Total days in month: ${totalDaysInMonth}`);
      console.log(`📊 Days until deadline: ${daysUntilDeadline}`);
      console.log(`📊 VIEW Compliance Status: ${viewComplianceStatus}, Required Hours: ${requiredHours} (prorated)`);
      
      let complianceStatus: string;
      
      const hasPartialExemption = exemptionName && exemptDays > 0 && exemptDays < daysInMonth && requiredHours > 0;
      
      if (viewComplianceStatus === 'Not Required') {
        complianceStatus = 'Not Required';
      } else if (viewComplianceStatus === 'Exempt') {
        complianceStatus = 'Exempt';
      } else if (hasPartialExemption) {
        complianceStatus = viewComplianceStatus === 'Compliant' 
          ? `Compliant (${exemptDays} days exempt)` 
          : `Partial Exemption - ${exemptionName}`;
      } else if (viewComplianceStatus === 'Compliant') {
        complianceStatus = "Compliant";
      } else if (totalHours >= requiredHours * 0.75) {
        complianceStatus = "On Track";
      } else {
        complianceStatus = "Behind";
      }
      
      // Generate 12-month progress bar SVG (same logic as external API)
      const twelveMonthsQuery = sql`
        SELECT 
          mch.year,
          mch.month,
          mch.compliance_status,
          mch.alert_count
        FROM monthly_compliance_history mch
        WHERE mch.user_id = ${targetUserId}
        ORDER BY mch.year DESC, mch.month DESC
        LIMIT 12
      `;
      const twelveMonthsResult = await db.execute(twelveMonthsQuery);
      const monthsData = (twelveMonthsResult.rows as any[]).reverse();
      
      const months = monthsData.map(row => ({
        color: getComplianceColor(row.compliance_status || 'Active', (row.alert_count || 0) > 0)
      }));
      
      // Pad with gray if less than 12 months of data
      while (months.length < 12) {
        months.unshift({ color: 'gray' as const });
      }
      
      const progressBarSvg = generateProgressBarSvg(months);
      
      res.json({
        currentHours: totalHours,
        requiredHours,
        progressPercentage: Math.round(progressPercentage),
        isCompliant,
        daysUntilDeadline,
        totalActivities: monthlyActivities.length,
        complianceStatus,
        nextRedeterminationDue: complianceData?.next_redetermination_due || null,
        progressBarSvg
      });
    } catch (error) {
      res.status(500).json({ message: "Failed to fetch dashboard stats" });
    }
  });

  app.get("/api/dashboard/compliance-timeline", requireAuth, async (req: Request, res: any) => {
    try {
      let targetUserId = req.session.userId!;
      const viewAsUserId = req.query.viewAsUserId as string;
      
      if (viewAsUserId && viewAsUserId !== req.session.userId) {
        const currentUser = await storage.getUser(req.session.userId!);
        if (!currentUser || (!currentUser.isAdmin && currentUser.userRole !== 'state_portal' && currentUser.userRole !== 'case_worker')) {
          return res.status(403).json({ message: "Access denied" });
        }
        
        if (currentUser.userRole === 'state_portal' || currentUser.userRole === 'case_worker') {
          const targetEnrolleeData = await getEnrolleeByUserId(viewAsUserId);
          const portalUserState = await caseManagerStorage.getCaseManagerState(currentUser.id);
          if (!targetEnrolleeData || targetEnrolleeData.medicaidState !== portalUserState) {
            return res.status(403).json({ message: "Access denied: user not in your state" });
          }
        }
        
        targetUserId = viewAsUserId;
      }

      const user = await storage.getUser(targetUserId);
      if (!user) {
        return res.status(404).json({ message: "User not found" });
      }
      const enrolleeData = await getEnrolleeByUserId(targetUserId);

      const monthlyStatus = await buildMonthlyComplianceStatus(targetUserId);

      const now = new Date();
      const twelveMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 11, 1);
      
      const complianceData = await db
        .select({
          year: sql<number>`year`,
          month: sql<number>`month`,
          next_redetermination_due: sql<string | null>`next_redetermination_due`,
          last_redetermination_date: sql<string | null>`last_redetermination_date`,
        })
        .from(sql`monthly_compliance_history`)
        .where(sql`
          user_id = ${targetUserId}
          AND make_date(year, month, 1) >= ${twelveMonthsAgo.toISOString().split('T')[0]}
          AND make_date(year, month, 1) <= ${now.toISOString().split('T')[0]}
        `)
        .orderBy(sql`year, month`);

      const currentMonthData = complianceData.find((d: any) => d.year === now.getFullYear() && d.month === (now.getMonth() + 1));
      
      res.json({
        id: user.id,
        firstName: user.firstName,
        lastName: user.lastName,
        username: user.username,
        email: user.email,
        medicaidId: enrolleeData?.medicaidId || null,
        medicaidState: enrolleeData?.medicaidState || null,
        nextRedeterminationDue: currentMonthData?.next_redetermination_due || complianceData[complianceData.length - 1]?.next_redetermination_due || null,
        lastRedeterminationDate: currentMonthData?.last_redetermination_date || complianceData[complianceData.length - 1]?.last_redetermination_date || null,
        monthlyStatus,
      });
    } catch (error) {
      console.error("Error fetching compliance timeline:", error);
      res.status(500).json({ message: "Failed to fetch compliance timeline" });
    }
  });

  app.get("/api/dashboard/alert-alerts", requireAuth, async (req: Request, res: any) => {
    try {
      const userId = req.session.userId!;
      
      const alertScores = await db
        .select()
        .from(sql`monthly_alert_scores`)
        .where(sql`user_id = ${userId}`)
        .orderBy(sql`year DESC, month DESC`);
      
      const allActivities = await storage.getActivities(userId);
      
      const activitiesByMonth = new Map<string, any[]>();
      allActivities.forEach(activity => {
        const activityDate = new Date(activity.activityStartDate);
        const year = activityDate.getFullYear();
        const month = activityDate.getMonth() + 1;
        const key = `${year}-${month}`;
        
        if (activity.alertFlagDetails && activity.alertFlagDetails.length > 0) {
          if (!activitiesByMonth.has(key)) {
            activitiesByMonth.set(key, []);
          }
          activitiesByMonth.get(key)!.push({
            id: activity.id,
            description: activity.description,
            type: activity.type,
            hours: activity.hours,
            activityStartDate: activity.activityStartDate,
            alertFlagDetails: activity.alertFlagDetails
          });
        }
      });
      
      const allMonths = new Map<string, any>();
      
      (alertScores as any[]).forEach(score => {
        const key = `${score.year}-${score.month}`;
        allMonths.set(key, {
          year: score.year,
          month: score.month,
          monthlyFlags: score.flags,
          monthlyDetails: score.details,
          riskLevel: score.risk_level || score.riskLevel
        });
      });
      
      activitiesByMonth.forEach((activities, key) => {
        if (!allMonths.has(key)) {
          const [year, month] = key.split('-').map(Number);
          allMonths.set(key, {
            year,
            month,
            monthlyFlags: [],
            monthlyDetails: null,
            riskLevel: 'none'
          });
        }
      });
      
      const formattedAlerts = Array.from(allMonths.entries()).map(([key, monthData]) => {
        const monthName = new Date(monthData.year, monthData.month).toLocaleDateString('en-US', { 
          month: 'long', 
          year: 'numeric' 
        });
        
        const flaggedActivities = activitiesByMonth.get(key) || [];
        
        return {
          year: monthData.year,
          month: monthData.month,
          monthName,
          alertCount: (monthData.monthlyFlags?.length || 0) + flaggedActivities.length,
          monthlyFlags: monthData.monthlyFlags || [],
          monthlyDetails: monthData.monthlyDetails,
          riskLevel: monthData.riskLevel,
          activityFlags: flaggedActivities
        };
      }).sort((a, b) => {
        if (a.year !== b.year) return b.year - a.year;
        return b.month - a.month;
      });
      
      res.json(formattedAlerts);
    } catch (error) {
      console.error("Error fetching alert alerts:", error);
      res.status(500).json({ message: "Failed to fetch alert alerts" });
    }
  });

  app.get("/api/monthly-alert-scores/:userId", requireAuth, async (req: Request, res: any) => {
    try {
      const { userId } = req.params;
      const requestUserId = req.session.userId!;
      
      const user = await storage.getUser(requestUserId);
      if (userId !== requestUserId && !user?.isAdmin) {
        return res.status(403).json({ message: "Access denied" });
      }
      
      const scores = await db
        .select()
        .from(sql`monthly_alert_scores`)
        .where(sql`user_id = ${userId}`)
        .orderBy(sql`year DESC, month DESC`);
      
      res.json(scores);
    } catch (error) {
      console.error("Error fetching monthly alert scores:", error);
      res.status(500).json({ message: "Failed to fetch monthly alert scores" });
    }
  });
  
  app.get("/api/monthly-alert-scores/:userId/:year/:month", requireAuth, async (req: Request, res: any) => {
    try {
      const { userId, year, month } = req.params;
      const requestUserId = req.session.userId!;
      
      const user = await storage.getUser(requestUserId);
      if (userId !== requestUserId && !user?.isAdmin) {
        return res.status(403).json({ message: "Access denied" });
      }
      
      const scores = await db
        .select()
        .from(sql`monthly_alert_scores`)
        .where(sql`user_id = ${userId} AND year = ${parseInt(year)} AND month = ${parseInt(month)}`);
      
      const score = scores[0];
      if (!score) {
        return res.status(404).json({ message: "No fraud score found for this month" });
      }
      
      res.json(score);
    } catch (error) {
      console.error("Error fetching monthly alert score:", error);
      res.status(500).json({ message: "Failed to fetch monthly alert score" });
    }
  });
}
