import { type Express, Request } from "express";
import { type IStorage } from "../storage/interfaces";
import { getEnrolleeByUserId } from "../storage/user-storage";
import { db } from "../db";
import { redeterminationReviews, redeterminationStates, users, enrollees } from "@shared/schema";
import { eq, and, gte, lte, sql, count } from "drizzle-orm";
import { caseManagerStorage } from "../storage/case-manager-storage";

interface RedeterminationAnalytics {
  summary: {
    total: number;
    pending: number;
    approved: number;
    flagged: number;
  };
  monthlyTrend: { month: string; count: number }[];
  monthlyByStatus: { month: string; auto_approved: number; flagged_for_review: number; awaiting_enrollee: number; approved: number; denied: number; closed: number }[];
  byStatus: { status: string; count: number }[];
}

const REDETERMINATION_STATUS_CODES = [
  'auto_approved', 
  'flagged_for_review', 
  'awaiting_enrollee', 
  'approved', 
  'denied', 
  'closed'
] as const;

export function registerRedeterminationAnalyticsRoutes(app: Express, storage: IStorage, requireAuth: any) {
  app.get("/api/redetermination-analytics", requireAuth, async (req: Request, res: any) => {
    try {
      const user = await storage.getUser(req.session.userId!);
      
      if (!user || (user.userRole !== 'state_portal' && user.userRole !== 'case_worker' && !user.isAdmin)) {
        return res.status(403).json({ message: "Access denied - requires case manager or state admin role" });
      }

      const userState = await caseManagerStorage.getCaseManagerState(user.id);
      if (!userState) {
        return res.status(400).json({ message: "No state assigned to user" });
      }

      const startDate = req.query.startDate ? new Date(req.query.startDate as string) : new Date(new Date().setMonth(new Date().getMonth() - 12));
      const endDate = req.query.endDate ? new Date(req.query.endDate as string) : new Date();
      const statusFilter = req.query.status as string | undefined;

      const stateStates = await db.select()
        .from(redeterminationStates)
        .where(eq(redeterminationStates.medicaidState, userState));

      const stateStateIds = stateStates.map(s => s.id);
      const stateCodeToId: Record<string, string> = {};
      stateStates.forEach(s => { stateCodeToId[s.code] = s.id; });
      const stateIdToCode: Record<string, string> = {};
      stateStates.forEach(s => { stateIdToCode[s.id] = s.code; });

      let reviews = await db.select({
        id: redeterminationReviews.id,
        stateId: redeterminationReviews.stateId,
        reviewPeriodStart: redeterminationReviews.reviewPeriodStart,
        reviewPeriodEnd: redeterminationReviews.reviewPeriodEnd,
        createdAt: redeterminationReviews.createdAt,
        userId: redeterminationReviews.userId,
      })
      .from(redeterminationReviews)
      .innerJoin(users, eq(redeterminationReviews.userId, users.id))
      .innerJoin(enrollees, eq(redeterminationReviews.userId, enrollees.userId))
      .where(
        and(
          eq(enrollees.medicaidState, userState),
          gte(redeterminationReviews.createdAt, startDate),
          lte(redeterminationReviews.createdAt, endDate),
          statusFilter && stateCodeToId[statusFilter] 
            ? eq(redeterminationReviews.stateId, stateCodeToId[statusFilter]) 
            : undefined
        )
      );

      const total = reviews.length;
      const pending = reviews.filter(r => {
        const code = stateIdToCode[r.stateId];
        return code === 'flagged_for_review' || code === 'awaiting_enrollee';
      }).length;
      const approved = reviews.filter(r => {
        const code = stateIdToCode[r.stateId];
        return code === 'approved' || code === 'auto_approved';
      }).length;
      const flagged = reviews.filter(r => stateIdToCode[r.stateId] === 'flagged_for_review').length;

      const monthlyMap: Record<string, number> = {};
      const monthlyByStatusMap: Record<string, Record<string, number>> = {};
      
      reviews.forEach(r => {
        const month = r.createdAt ? new Date(r.createdAt).toISOString().slice(0, 7) : null;
        if (month) {
          monthlyMap[month] = (monthlyMap[month] || 0) + 1;
          
          if (!monthlyByStatusMap[month]) {
            monthlyByStatusMap[month] = {};
            REDETERMINATION_STATUS_CODES.forEach(code => {
              monthlyByStatusMap[month][code] = 0;
            });
          }
          const statusCode = stateIdToCode[r.stateId] || 'unknown';
          if (monthlyByStatusMap[month][statusCode] !== undefined) {
            monthlyByStatusMap[month][statusCode]++;
          }
        }
      });

      const months = Object.keys(monthlyMap).sort();
      const monthlyTrend = months.map(month => ({ month, count: monthlyMap[month] }));
      
      const monthlyByStatus = months.map(month => ({
        month,
        auto_approved: monthlyByStatusMap[month]?.auto_approved || 0,
        flagged_for_review: monthlyByStatusMap[month]?.flagged_for_review || 0,
        awaiting_enrollee: monthlyByStatusMap[month]?.awaiting_enrollee || 0,
        approved: monthlyByStatusMap[month]?.approved || 0,
        denied: monthlyByStatusMap[month]?.denied || 0,
        closed: monthlyByStatusMap[month]?.closed || 0,
      }));

      const statusCountMap: Record<string, number> = {};
      reviews.forEach(r => {
        const code = stateIdToCode[r.stateId];
        if (code) {
          statusCountMap[code] = (statusCountMap[code] || 0) + 1;
        }
      });
      const byStatus = REDETERMINATION_STATUS_CODES.map(code => ({
        status: code,
        count: statusCountMap[code] || 0
      }));

      const analytics: RedeterminationAnalytics = {
        summary: { total, pending, approved, flagged },
        monthlyTrend,
        monthlyByStatus,
        byStatus,
      };

      res.json(analytics);
    } catch (error) {
      console.error("Error fetching redetermination analytics:", error);
      res.status(500).json({ message: "Failed to fetch redetermination analytics" });
    }
  });

  app.get("/api/redetermination-analytics/drilldown", requireAuth, async (req: Request, res: any) => {
    try {
      const user = await storage.getUser(req.session.userId!);
      
      if (!user || (user.userRole !== 'state_portal' && user.userRole !== 'case_worker' && !user.isAdmin)) {
        return res.status(403).json({ message: "Access denied - requires case manager or state admin role" });
      }

      const userState = await caseManagerStorage.getCaseManagerState(user.id);
      if (!userState) {
        return res.status(400).json({ message: "No state assigned to user" });
      }

      const month = req.query.month as string | undefined;
      const status = req.query.status as string | undefined;
      const summaryType = req.query.summaryType as string | undefined;

      const stateStates = await db.select()
        .from(redeterminationStates)
        .where(eq(redeterminationStates.medicaidState, userState));

      const stateCodeToId: Record<string, string> = {};
      stateStates.forEach(s => { stateCodeToId[s.code] = s.id; });
      const stateIdToCode: Record<string, string> = {};
      stateStates.forEach(s => { stateIdToCode[s.id] = s.code; });

      let reviews = await db.select({
        id: redeterminationReviews.id,
        stateId: redeterminationReviews.stateId,
        reviewPeriodStart: redeterminationReviews.reviewPeriodStart,
        reviewPeriodEnd: redeterminationReviews.reviewPeriodEnd,
        createdAt: redeterminationReviews.createdAt,
        userId: redeterminationReviews.userId,
        compliancePercentage: redeterminationReviews.compliancePercentage,
        complianceSummary: redeterminationReviews.complianceSummary,
        firstName: users.firstName,
        lastName: users.lastName,
      })
      .from(redeterminationReviews)
      .innerJoin(users, eq(redeterminationReviews.userId, users.id))
      .innerJoin(enrollees, eq(redeterminationReviews.userId, enrollees.userId))
      .where(eq(enrollees.medicaidState, userState));

      if (month) {
        const startOfMonth = new Date(`${month}-01`);
        const endOfMonth = new Date(startOfMonth.getFullYear(), startOfMonth.getMonth() + 1, 0, 23, 59, 59);
        reviews = reviews.filter(r => {
          if (!r.createdAt) return false;
          const d = new Date(r.createdAt);
          return d >= startOfMonth && d <= endOfMonth;
        });
      }

      if (status && stateCodeToId[status]) {
        reviews = reviews.filter(r => r.stateId === stateCodeToId[status]);
      }

      if (summaryType) {
        reviews = reviews.filter(r => {
          const code = stateIdToCode[r.stateId];
          switch (summaryType) {
            case 'pending':
              return code === 'flagged_for_review' || code === 'awaiting_enrollee';
            case 'approved':
              return code === 'approved' || code === 'auto_approved';
            case 'flagged':
              return code === 'flagged_for_review';
            case 'total':
            default:
              return true;
          }
        });
      }

      const stateLabels: Record<string, string> = {};
      stateStates.forEach(s => { stateLabels[s.code] = s.label; });

      const result = reviews.map(r => {
        // Extract monthly compliance from complianceSummary.monthlyResults
        const summary = r.complianceSummary as any;
        const monthlyCompliance = summary?.monthlyResults || [];
        
        return {
          id: r.id,
          firstName: r.firstName,
          lastName: r.lastName,
          status: stateIdToCode[r.stateId] || 'unknown',
          statusLabel: stateLabels[stateIdToCode[r.stateId]] || 'Unknown',
          reviewPeriodStart: r.reviewPeriodStart?.toISOString().split('T')[0],
          reviewPeriodEnd: r.reviewPeriodEnd?.toISOString().split('T')[0],
          compliancePercentage: r.compliancePercentage,
          monthlyCompliance: monthlyCompliance,
          createdAt: r.createdAt?.toISOString().split('T')[0],
        };
      });

      res.json(result);
    } catch (error) {
      console.error("Error fetching redetermination drilldown:", error);
      res.status(500).json({ message: "Failed to fetch redetermination drilldown" });
    }
  });
}
