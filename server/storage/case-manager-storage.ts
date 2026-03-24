import { type User, type CaseManager, type InsertCaseManager, users, caseManagers, userExemptionHistory, enrollees } from "@shared/schema";
import { db } from "../db";
import { eq, and, desc, sql, inArray } from "drizzle-orm";
import bcrypt from "bcrypt";

export class CaseManagerStorage {
  async createCaseManager(caseManagerData: InsertCaseManager): Promise<CaseManager> {
    const [caseManager] = await db
      .insert(caseManagers)
      .values(caseManagerData)
      .returning();
    return caseManager;
  }
  
  async getCaseManager(userId: string): Promise<CaseManager | null> {
    const [caseManager] = await db
      .select()
      .from(caseManagers)
      .where(eq(caseManagers.userId, userId));
    return caseManager || null;
  }
  
  async getCaseManagerState(userId: string): Promise<string | null> {
    const [result] = await db
      .select({ state: caseManagers.state })
      .from(caseManagers)
      .where(eq(caseManagers.userId, userId));
    return result?.state || null;
  }
  
  async getCaseManagersByState(state: string): Promise<(CaseManager & { email?: string; firstName?: string; lastName?: string; role?: string; enrolleeCount?: number })[]> {
    const results = await db
      .select()
      .from(caseManagers)
      .innerJoin(users, eq(caseManagers.userId, users.id))
      .where(eq(caseManagers.state, state))
      .orderBy(desc(caseManagers.createdAt));
    
    const transformed = await Promise.all(
      results.map(async (row) => {
        const exemptionFilters = row.case_managers.exemptionFilters || [];
        let enrolleeCount = 0;
        
        if (exemptionFilters.length === 0) {
          const enrolleeCountResult = await db
            .select({ count: sql<number>`COUNT(*)::int` })
            .from(users)
            .leftJoin(enrollees, eq(enrollees.userId, users.id))
            .where(
              and(
                eq(enrollees.medicaidState, state),
                eq(users.userRole, 'enrollee')
              )
            );
          enrolleeCount = enrolleeCountResult[0]?.count || 0;
        } else {
          const enrolleeCountResult = await db
            .select({ count: sql<number>`COUNT(DISTINCT ${users.id})::int` })
            .from(users)
            .innerJoin(enrollees, eq(enrollees.userId, users.id))
            .innerJoin(userExemptionHistory, eq(userExemptionHistory.userId, users.id))
            .where(
              and(
                eq(enrollees.medicaidState, state),
                eq(users.userRole, 'enrollee'),
                inArray(userExemptionHistory.medicaidExemptionId, exemptionFilters),
                eq(userExemptionHistory.status, 'approved')
              )
            );
          enrolleeCount = enrolleeCountResult[0]?.count || 0;
        }

        return {
          ...row.case_managers,
          email: row.users.email,
          firstName: row.users.firstName,
          lastName: row.users.lastName,
          role: row.users.userRole,
          enrolleeCount,
        };
      })
    );
    
    return transformed;
  }
  
  async updateCaseManager(userId: string, updates: Partial<InsertCaseManager>): Promise<CaseManager | undefined> {
    const [updated] = await db
      .update(caseManagers)
      .set({
        ...updates,
        updatedAt: new Date(),
      })
      .where(eq(caseManagers.userId, userId))
      .returning();
    return updated || undefined;
  }
  
  async validateInvitationToken(token: string): Promise<CaseManager | null> {
    const [caseManager] = await db
      .select()
      .from(caseManagers)
      .where(
        and(
          eq(caseManagers.invitationToken, token),
          eq(caseManagers.invitationStatus, 'pending')
        )
      );
    return caseManager || null;
  }
  
  async acceptInvitation(token: string, password: string): Promise<{ user: User; caseManager: CaseManager } | null> {
    const caseManager = await this.validateInvitationToken(token);
    if (!caseManager) {
      return null;
    }
    
    const hashedPassword = await bcrypt.hash(password, 10);
    
    const [updatedUser] = await db
      .update(users)
      .set({
        password: hashedPassword,
        emailVerified: true,
        updatedAt: new Date(),
      })
      .where(eq(users.id, caseManager.userId))
      .returning();
    
    if (!updatedUser) {
      return null;
    }
    
    const [updatedCaseManager] = await db
      .update(caseManagers)
      .set({
        invitationStatus: 'accepted',
        isActive: true,
        updatedAt: new Date(),
      })
      .where(eq(caseManagers.id, caseManager.id))
      .returning();
    
    if (!updatedCaseManager) {
      return null;
    }
    
    return { user: updatedUser, caseManager: updatedCaseManager };
  }
  
  async resendInvitation(userId: string, newToken: string): Promise<boolean> {
    const [updated] = await db
      .update(caseManagers)
      .set({
        invitationToken: newToken,
        invitationStatus: 'pending',
        updatedAt: new Date(),
      })
      .where(eq(caseManagers.userId, userId))
      .returning();
    
    return !!updated;
  }
  
  async updateCaseManagerFilters(userId: string, exemptionFilters: string[]): Promise<CaseManager | undefined> {
    const [updated] = await db
      .update(caseManagers)
      .set({
        exemptionFilters,
        updatedAt: new Date(),
      })
      .where(eq(caseManagers.userId, userId))
      .returning();
    return updated || undefined;
  }
  
  async toggleCaseManagerActive(userId: string, isActive: boolean): Promise<boolean> {
    const [updated] = await db
      .update(caseManagers)
      .set({
        isActive,
        updatedAt: new Date(),
      })
      .where(eq(caseManagers.userId, userId))
      .returning();
    
    return !!updated;
  }
}

export const caseManagerStorage = new CaseManagerStorage();
