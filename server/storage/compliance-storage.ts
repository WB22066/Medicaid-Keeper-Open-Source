import { monthlyComplianceHistory } from "@shared/schema";
import { db } from "../db";
import { eq, and, desc, sql } from "drizzle-orm";
import type { IComplianceStorage } from "./interfaces";

export class ComplianceStorage implements IComplianceStorage {
  async getMonthlyComplianceHistory(userId: string, year?: number, month?: number): Promise<any[]> {
    const predicates = [eq(monthlyComplianceHistory.userId, userId)];
    
    if (year !== undefined) {
      predicates.push(eq(monthlyComplianceHistory.year, year));
    }
    
    if (month !== undefined) {
      predicates.push(eq(monthlyComplianceHistory.month, month));
    }
    
    const query = db
      .select({
        id: monthlyComplianceHistory.id,
        userId: monthlyComplianceHistory.userId,
        year: monthlyComplianceHistory.year,
        month: monthlyComplianceHistory.month,
        complianceStatus: monthlyComplianceHistory.complianceStatus,
        reportedHours: monthlyComplianceHistory.totalHours,
        requiredHours: monthlyComplianceHistory.requiredHours,
        exemptionName: monthlyComplianceHistory.exemptionName,
        reason: monthlyComplianceHistory.reason,
        createdAt: monthlyComplianceHistory.createdAt,
        updatedAt: monthlyComplianceHistory.updatedAt,
        daysInMonth: monthlyComplianceHistory.daysInMonth,
        exemptDays: monthlyComplianceHistory.exemptDays,
        eligibleDays: monthlyComplianceHistory.eligibleDays,
        baseRequiredHours: monthlyComplianceHistory.baseRequiredHours,
        exemptionEffectiveDate: monthlyComplianceHistory.exemptionEffectiveDate,
        exemptionExpirationDate: monthlyComplianceHistory.exemptionExpirationDate,
        activityCount: sql<number>`(
          SELECT COUNT(*)::int
          FROM activities
          WHERE activities.user_id = monthly_compliance_history.user_id
            AND EXTRACT(YEAR FROM activities.activity_start_date) = monthly_compliance_history.year
            AND EXTRACT(MONTH FROM activities.activity_start_date) = monthly_compliance_history.month
        )`.as('activity_count'),
      })
      .from(monthlyComplianceHistory)
      .where(and(...predicates))
      .orderBy(
        desc(monthlyComplianceHistory.year),
        desc(monthlyComplianceHistory.month)
      );
    
    const results = await query;
    console.log(`📊 getMonthlyComplianceHistory for ${userId}:`, JSON.stringify(results.map(r => ({ year: r.year, month: r.month, activityCount: r.activityCount })), null, 2));
    
    return results;
  }
  
  async createRequiredHoursHistory(data: { userId: string; requiredHours: number; effectiveDate: Date; reason?: string; createdBy?: string }): Promise<void> {
    console.log(`⚠️ createRequiredHoursHistory not yet implemented - data:`, data);
  }
  
  async getRequiredHoursHistory(userId: string): Promise<any[]> {
    console.log(`⚠️ getRequiredHoursHistory not yet implemented for userId: ${userId}`);
    return [];
  }
}

export const complianceStorage = new ComplianceStorage();
