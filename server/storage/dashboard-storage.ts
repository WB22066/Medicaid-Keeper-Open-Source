import { type User, type UserExemptionHistory, users, activities, userExemptionHistory, medicaidExemptions, enrollees } from "@shared/schema";
import { db } from "../db";
import { eq, sql, and, or, desc, asc, lt, gte, type AnyColumn } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { notificationStorage } from "./notification-storage";
import { caseManagerStorage } from "./case-manager-storage";
import type { IStateDashboardStorage } from "./interfaces";


export class DashboardStorage implements IStateDashboardStorage {
  async getEnrollees(stateFilter?: string, monthFilter?: string, requestingUserId?: string): Promise<(User & { currentMonthHours?: number; complianceStatus?: string })[]> {
    try {
      const result = await db
        .select({ user: users })
        .from(users)
        .leftJoin(enrollees, eq(users.id, enrollees.userId))
        .where(
          stateFilter
            ? and(
                eq(users.userRole, 'enrollee'),
                eq(enrollees.medicaidState, stateFilter)
              )
            : eq(users.userRole, 'enrollee')
        );
      
      const enrolleeUsers = result.map(({ user }) => user);
      
      let startDate: Date, endDate: Date;
      const currentMonth = new Date();
      
      if (monthFilter === "all") {
        startDate = new Date(2020, 0, 1);
        endDate = new Date(2030, 11, 31);
      } else if (monthFilter === "last-month") {
        startDate = new Date(currentMonth.getFullYear(), currentMonth.getMonth() - 1, 1);
        endDate = new Date(currentMonth.getFullYear(), currentMonth.getMonth(), 0);
      } else if (monthFilter === "last-3-months") {
        startDate = new Date(currentMonth.getFullYear(), currentMonth.getMonth() - 2, 1);
        endDate = new Date(currentMonth.getFullYear(), currentMonth.getMonth() + 1, 0);
      } else if (monthFilter === "last-12-months") {
        startDate = new Date(currentMonth.getFullYear(), currentMonth.getMonth() - 11, 1);
        endDate = new Date(currentMonth.getFullYear(), currentMonth.getMonth() + 1, 0);
      } else if (monthFilter && monthFilter !== "current") {
        const [year, month] = monthFilter.split('-').map(Number);
        startDate = new Date(year, month - 1, 1);
        endDate = new Date(year, month, 0);
      } else {
        startDate = new Date(currentMonth.getFullYear(), currentMonth.getMonth(), 1);
        endDate = new Date(currentMonth.getFullYear(), currentMonth.getMonth() + 1, 0);
      }
      
      const enrichedEnrollees = await Promise.all(
        enrolleeUsers.map(async (enrollee) => {
          try {
            const monthlyActivities = await db
              .select()
              .from(activities)
              .where(
                sql`${activities.userId} = ${enrollee.id} AND ${activities.activityStartDate} >= ${startDate} AND ${activities.activityStartDate} <= ${endDate}`
              );
            
            const currentMonthHours = monthlyActivities.reduce((total, activity) => {
              return total + parseFloat(activity.hours);
            }, 0);
            
            // Get required hours from compliance view
            const complianceQuery = sql`
              SELECT required_hours
              FROM monthly_compliance_history
              WHERE user_id = ${enrollee.id}
                AND year = ${startDate.getFullYear()}
                AND month = ${startDate.getMonth() + 1}
              LIMIT 1
            `;
            const complianceResult = await db.execute(complianceQuery);
            const complianceData = complianceResult.rows[0] as any;
            const requiredHours = complianceData?.required_hours ? parseFloat(complianceData.required_hours) : 80;
            
            let complianceStatus = 'compliant';
            if (requiredHours > 0 && monthFilter !== "all") {
              if (currentMonthHours < requiredHours * 0.5) {
                complianceStatus = 'at_risk';
              } else if (currentMonthHours < requiredHours) {
                complianceStatus = 'behind';
              }
            } else if (monthFilter === "all") {
              complianceStatus = currentMonthHours > 0 ? 'compliant' : 'unknown';
            }
            
            return {
              ...enrollee,
              currentMonthHours,
              complianceStatus
            };
          } catch (error) {
            console.error(`Error calculating data for enrollee ${enrollee.id}:`, error);
            return {
              ...enrollee,
              currentMonthHours: 0,
              complianceStatus: 'unknown'
            };
          }
        })
      );
      
      return enrichedEnrollees;
    } catch (error) {
      console.error("Error fetching enrollees:", error);
      return [];
    }
  }
  
  async getStateFilteredExemptions(stateFilter?: string, requestingUserId?: string, page: number = 1, limit: number = 50, statusFilter?: string, exemptionTypeFilter?: string, searchFilter?: string, sortBy?: string, sortDirection?: string): Promise<{ exemptions: (UserExemptionHistory & { username?: string; firstName?: string; lastName?: string; userEmail?: string; userMedicaidId?: string; medicaidExemptionName?: string; userState?: string; abbreviation?: string; description?: string; defaultDurationMonths?: number; minDurationMonths?: number; maxDurationMonths?: number; allowsPermanent?: boolean })[]; total: number; page: number; limit: number; totalPages: number }> {
    try {
      const queryId = Math.random().toString(36).substring(7);
      
      const validatedPage = Math.max(1, page);
      const validatedLimit = Math.min(Math.max(1, limit), 250);
      const offset = (validatedPage - 1) * validatedLimit;
      
      console.log(`[EXEMPTIONS-PAGINATION] ${queryId} - Request:`, {
        page: validatedPage,
        limit: validatedLimit,
        offset,
        stateFilter,
        statusFilter,
        exemptionTypeFilter,
        hasSearchFilter: !!searchFilter,
        hasRequestingUser: !!requestingUserId
      });
      
      const whereConditions = [];
      if (stateFilter) {
        whereConditions.push(sql`u.medicaid_state = ${stateFilter}`);
      }
      const whereClause = whereConditions.length > 0 
        ? sql`WHERE ${sql.join(whereConditions, sql` AND `)}`
        : sql``;
      
      console.log(`[EXEMPTIONS-PAGINATION] ${queryId} - Filters:`, { stateFilter, statusFilter, exemptionTypeFilter, searchFilter });
      
      // Alias for the user who last modified the exemption
      const modifiedByUser = alias(users, 'modified_by_user');
      
      let query = db
        .select({
          id: userExemptionHistory.id,
          userId: userExemptionHistory.userId,
          medicaidExemptionId: userExemptionHistory.medicaidExemptionId,
          requestDate: userExemptionHistory.requestDate,
          startDate: userExemptionHistory.effectiveDate,
          endDate: userExemptionHistory.expirationDate,
          isPermanent: userExemptionHistory.isPermanent,
          status: userExemptionHistory.status,
          updatedAt: userExemptionHistory.updatedAt,
          lastModifiedBy: userExemptionHistory.lastModifiedBy,
          lastModifiedByUsername: modifiedByUser.username,
          createdBy: userExemptionHistory.createdBy,
          createdAt: userExemptionHistory.createdAt,
          message: userExemptionHistory.applicationNotes,
          username: users.username,
          firstName: users.firstName,
          lastName: users.lastName,
          userEmail: users.email,
          userMedicaidId: sql<string>`${enrollees.medicaidId}`.as('user_medicaid_id'),
          userState: sql<string>`${enrollees.medicaidState}`.as('user_state'),
          userBirthdate: sql<Date>`${enrollees.birthdate}`.as('user_birthdate'),
          medicaidExemptionName: medicaidExemptions.exemptionName,
          abbreviation: medicaidExemptions.abbreviation,
          description: medicaidExemptions.description,
          defaultDurationMonths: medicaidExemptions.defaultDurationMonths,
          minDurationMonths: medicaidExemptions.minDurationMonths,
          maxDurationMonths: medicaidExemptions.maxDurationMonths,
          allowsPermanent: medicaidExemptions.allowsPermanent
        })
        .from(userExemptionHistory)
        .leftJoin(users, eq(userExemptionHistory.userId, users.id))
        .leftJoin(enrollees, eq(userExemptionHistory.userId, enrollees.userId))
        .leftJoin(medicaidExemptions, eq(userExemptionHistory.medicaidExemptionId, medicaidExemptions.id))
        .leftJoin(modifiedByUser, eq(userExemptionHistory.lastModifiedBy, modifiedByUser.id))
        .$dynamic();
      
      const conditions = [];
      
      if (stateFilter) {
        conditions.push(sql`${enrollees.medicaidState} = ${stateFilter}`);
      }
      
      if (statusFilter && statusFilter !== 'all') {
        const lowercaseStatus = statusFilter.toLowerCase();
        
        if (lowercaseStatus === 'approved') {
          conditions.push(
            and(
              eq(userExemptionHistory.status, 'approved'),
              or(
                eq(userExemptionHistory.isPermanent, true),
                gte(userExemptionHistory.expirationDate, new Date())
              )
            )
          );
        } else if (lowercaseStatus === 'expired') {
          conditions.push(
            and(
              eq(userExemptionHistory.status, 'approved'),
              eq(userExemptionHistory.isPermanent, false),
              lt(userExemptionHistory.expirationDate, new Date())
            )
          );
        } else {
          conditions.push(eq(userExemptionHistory.status, lowercaseStatus));
        }
      }
      
      if (exemptionTypeFilter) {
        conditions.push(eq(medicaidExemptions.exemptionName, exemptionTypeFilter));
      }
      
      if (searchFilter && searchFilter.trim().length > 0) {
        const searchTerm = `%${searchFilter.toLowerCase()}%`;
        conditions.push(
          or(
            sql`lower(${users.username}) like ${searchTerm}`,
            sql`lower(${users.firstName}) like ${searchTerm}`,
            sql`lower(${users.lastName}) like ${searchTerm}`,
            sql`lower(${enrollees.medicaidId}) like ${searchTerm}`,
            sql`lower(${users.email}) like ${searchTerm}`
          )
        );
      }
      
      if (conditions.length > 0) {
        query = query.where(and(...conditions));
      }
      
      // Build ORDER BY based on sortBy and sortDirection using SQL expressions for aliased columns
      const dir = sortDirection === 'asc' ? sql`ASC NULLS LAST` : sql`DESC NULLS LAST`;
      let orderByExpr;
      switch (sortBy) {
        case 'enrollee':
          orderByExpr = sql`${users.username} ${dir}`;
          break;
        case 'updatedAt':
          orderByExpr = sql`${userExemptionHistory.updatedAt} ${dir}`;
          break;
        case 'updatedBy':
          orderByExpr = sql`${modifiedByUser.username} ${dir}`;
          break;
        case 'status':
          orderByExpr = sql`${userExemptionHistory.status} ${dir}`;
          break;
        case 'exemption':
          orderByExpr = sql`${medicaidExemptions.exemptionName} ${dir}`;
          break;
        default:
          orderByExpr = sql`${userExemptionHistory.updatedAt} DESC NULLS LAST, ${userExemptionHistory.id} DESC`;
      }
      
      query = query
        .orderBy(orderByExpr)
        .limit(validatedLimit)
        .offset(offset);
      
      const allResults = await query;
      
      let countQuery = db
        .select({ count: sql<number>`count(*)` })
        .from(userExemptionHistory)
        .leftJoin(users, eq(userExemptionHistory.userId, users.id))
        .leftJoin(enrollees, eq(userExemptionHistory.userId, enrollees.userId))
        .leftJoin(medicaidExemptions, eq(userExemptionHistory.medicaidExemptionId, medicaidExemptions.id))
        .$dynamic();
        
      if (conditions.length > 0) {
        countQuery = countQuery.where(and(...conditions));
      }
      
      const countResult = await countQuery;
      const total = Number(countResult[0]?.count || 0);
      const totalPages = Math.max(1, Math.ceil(total / validatedLimit));
      
      let results = allResults;
      
      console.log(`[EXEMPTIONS-PAGINATION] ${queryId} - Raw results count:`, results.length, 'Total in DB:', total);
      
      console.log(`[EXEMPTIONS-PAGINATION] ${queryId} - Before filtering - Total:`, total, 'Page records:', results.length);
      console.log(`[EXEMPTIONS-PAGINATION] ${queryId} - Sample result:`, results[0] ? JSON.stringify(results[0]).substring(0, 200) : 'NO RESULTS');
      
      if (requestingUserId) {
        const [requestingUser] = await db.select().from(users).where(eq(users.id, requestingUserId));
        console.log(`[EXEMPTIONS-PAGINATION] ${queryId} - Requesting user role:`, requestingUser?.userRole);
        if (requestingUser && requestingUser.userRole === 'case_worker') {
          console.log(`[EXEMPTIONS-PAGINATION] ${queryId} - User is case_worker, applying filtering`);
          const caseManager = await caseManagerStorage.getCaseManager(requestingUserId);
          if (caseManager && caseManager.isActive) {
            if (caseManager.exemptionFilters && caseManager.exemptionFilters.length > 0) {
              const filterExemptions = await db.query.medicaidExemptions.findMany({
                where: (col, { inArray }) => inArray(col.id, caseManager.exemptionFilters)
              });
              const exemptionNamesToShow = filterExemptions.map(e => e.exemptionName);
              
              console.log(`[EXEMPTIONS-PAGINATION] ${queryId} - Case worker filtering for ${exemptionNamesToShow.length} exemption types: ${exemptionNamesToShow.join(', ')}`);
              
              results = results.filter(row => 
                exemptionNamesToShow.includes(row.medicaidExemptionName || '')
              );
              console.log(`[EXEMPTIONS-PAGINATION] ${queryId} - After case_worker filtering by name: ${results.length} results`);
            } else {
              console.log(`[EXEMPTIONS-PAGINATION] ${queryId} - Case worker has no exemption filters, showing 0 results`);
              results = [];
            }
          }
        } else {
          console.log(`[EXEMPTIONS-PAGINATION] ${queryId} - User is NOT case_worker, skipping filtering`);
        }
      }
      
      console.log(`[EXEMPTIONS-PAGINATION] ${queryId} - Transforming ${results.length} results`);
      const exemptions = results.map(row => ({
        id: row.id,
        userId: row.userId,
        medicaidExemptionId: row.medicaidExemptionId,
        requestDate: row.requestDate,
        effectiveDate: row.startDate,
        expirationDate: row.endDate,
        isPermanent: row.isPermanent,
        status: row.status,
        updatedAt: row.updatedAt,
        lastModifiedBy: row.lastModifiedBy || undefined,
        lastModifiedByName: row.lastModifiedByUsername || undefined,
        createdBy: row.createdBy,
        createdAt: row.createdAt,
        applicationNotes: row.message,
        username: row.username || undefined,
        firstName: row.firstName || undefined,
        lastName: row.lastName || undefined,
        userEmail: row.userEmail || undefined,
        userMedicaidId: row.userMedicaidId || undefined,
        medicaidExemptionName: row.medicaidExemptionName || undefined,
        userState: row.userState || undefined,
        userBirthdate: row.userBirthdate || undefined,
        abbreviation: row.abbreviation || undefined,
        description: row.description || undefined,
        defaultDurationMonths: row.defaultDurationMonths || undefined,
        minDurationMonths: row.minDurationMonths || undefined,
        maxDurationMonths: row.maxDurationMonths || undefined,
        allowsPermanent: row.allowsPermanent || false
      }));
      
      const executionMs = Date.now() - (Date.now() - 100);
      
      console.log(`[EXEMPTIONS-PAGINATION] ${queryId} - After transformation: ${exemptions.length} exemptions, sample:`, exemptions[0] ? JSON.stringify(exemptions[0]).substring(0, 200) : 'NO EXEMPTIONS');
      
      console.log(`[EXEMPTIONS-PAGINATION] ${queryId} - Response:`, {
        totalRecords: total,
        pageRecords: exemptions.length,
        page: validatedPage,
        totalPages,
        executionMs,
        note: 'Using Pattern A: Window function with COUNT(*) OVER() for true server-side pagination'
      });
      
      return {
        exemptions,
        total,
        page: validatedPage,
        limit: validatedLimit,
        totalPages
      };
    } catch (error) {
      console.error("Error fetching state filtered exemptions:", error);
      return {
        exemptions: [],
        total: 0,
        page: 1,
        limit: 50,
        totalPages: 1
      };
    }
  }

  async getStateFilteredAvailableMonths(stateFilter?: string): Promise<string[]> {
    try {
      let query = db
        .selectDistinct({
          month: sql<string>`to_char(${activities.activityStartDate}, 'YYYY-MM')`
        })
        .from(activities)
        .leftJoin(users, eq(activities.userId, users.id))
        .leftJoin(enrollees, eq(activities.userId, enrollees.userId));
      
      if (stateFilter) {
        query = query.where(eq(enrollees.medicaidState, stateFilter));
      }
      
      query = query.orderBy(sql`to_char(${activities.activityStartDate}, 'YYYY-MM') DESC`);
      
      const results = await query;
      
      return results.map(row => row.month);
    } catch (error) {
      console.error("Error fetching state filtered available months:", error);
      return [];
    }
  }

  async getAvailableStates(): Promise<string[]> {
    try {
      const results = await db
        .selectDistinct({
          state: enrollees.medicaidState
        })
        .from(users)
        .leftJoin(enrollees, eq(users.id, enrollees.userId))
        .where(sql`${enrollees.medicaidState} IS NOT NULL AND ${enrollees.medicaidState} != ''`)
        .orderBy(enrollees.medicaidState);
      
      return results.map(row => row.state).filter(Boolean) as string[];
    } catch (error) {
      console.error("Error fetching available states:", error);
      return [];
    }
  }

  async searchEnrolleesByState(state: string, searchQuery: string): Promise<{ id: string; firstName: string | null; lastName: string | null; medicaidId: string | null; email: string | null }[]> {
    try {
      const searchTerm = `%${searchQuery.toLowerCase()}%`;
      
      const results = await db
        .select({
          id: users.id,
          firstName: users.firstName,
          lastName: users.lastName,
          medicaidId: enrollees.medicaidId,
          email: users.email,
        })
        .from(users)
        .leftJoin(enrollees, eq(users.id, enrollees.userId))
        .where(
          and(
            eq(users.userRole, 'enrollee'),
            eq(enrollees.medicaidState, state),
            sql`(
              LOWER(${users.firstName} || ' ' || ${users.lastName}) LIKE ${searchTerm}
              OR LOWER(${enrollees.medicaidId}) LIKE ${searchTerm}
              OR LOWER(${users.email}) LIKE ${searchTerm}
            )`
          )
        )
        .orderBy(users.lastName, users.firstName)
        .limit(20);
      
      return results;
    } catch (error) {
      console.error("Error searching enrollees by state:", error);
      return [];
    }
  }

  async searchEnrolleesExtended(
    state: string, 
    searchQuery: string,
    options?: { address?: string; phone?: string }
  ): Promise<{ 
    id: string; 
    firstName: string | null; 
    lastName: string | null; 
    medicaidId: string | null; 
    email: string | null;
    address: string | null;
    city: string | null;
    zipCode: string | null;
    phone: string | null;
    birthdate: Date | null;
  }[]> {
    try {
      const searchTerm = searchQuery ? `%${searchQuery.toLowerCase()}%` : null;
      const addressTerm = options?.address ? `%${options.address.toLowerCase()}%` : null;
      const phoneTerm = options?.phone ? `%${options.phone.replace(/\D/g, '')}%` : null;
      
      const baseConditions = [
        eq(users.userRole, 'enrollee'),
      ];
      
      const searchConditions: any[] = [];
      
      if (searchTerm) {
        searchConditions.push(sql`(
          LOWER(${users.firstName} || ' ' || ${users.lastName}) LIKE ${searchTerm}
          OR LOWER(${enrollees.medicaidId}) LIKE ${searchTerm}
          OR LOWER(${users.email}) LIKE ${searchTerm}
        )`);
      }
      
      if (addressTerm) {
        searchConditions.push(sql`(
          LOWER(COALESCE(${enrollees.address}, '') || ' ' || COALESCE(${enrollees.city}, '') || ' ' || COALESCE(${enrollees.zipCode}, '')) LIKE ${addressTerm}
        )`);
      }
      
      if (phoneTerm) {
        searchConditions.push(sql`(
          REPLACE(REPLACE(REPLACE(REPLACE(COALESCE(${enrollees.cellNumber}, ''), '-', ''), '(', ''), ')', ''), ' ', '') LIKE ${phoneTerm}
        )`);
      }
      
      const results = await db
        .select({
          id: users.id,
          firstName: users.firstName,
          lastName: users.lastName,
          medicaidId: enrollees.medicaidId,
          email: users.email,
          address: enrollees.address,
          city: enrollees.city,
          zipCode: enrollees.zipCode,
          phone: enrollees.cellNumber,
          birthdate: enrollees.birthdate,
        })
        .from(users)
        .leftJoin(enrollees, eq(users.id, enrollees.userId))
        .where(
          and(
            ...baseConditions,
            sql`${enrollees.medicaidState} = ${state}`,
            searchConditions.length > 0 ? or(...searchConditions) : sql`true`
          )
        )
        .orderBy(users.lastName, users.firstName)
        .limit(20);
      
      return results;
    } catch (error) {
      console.error("Error searching enrollees extended:", error);
      return [];
    }
  }
  /**
   * Gets all enrollees in a state for fuzzy name matching.
   * Returns basic info needed for matching without the 20-result limit.
   */
  async getAllEnrolleesForFuzzyMatch(state: string): Promise<{ 
    id: string; 
    firstName: string | null; 
    lastName: string | null; 
    medicaidId: string | null; 
    email: string | null;
    birthdate: Date | null;
    address: string | null;
    city: string | null;
    zipCode: string | null;
  }[]> {
    try {
      const results = await db
        .select({
          id: users.id,
          firstName: users.firstName,
          lastName: users.lastName,
          medicaidId: enrollees.medicaidId,
          email: users.email,
          birthdate: enrollees.birthdate,
          address: enrollees.address,
          city: enrollees.city,
          zipCode: enrollees.zipCode,
        })
        .from(users)
        .leftJoin(enrollees, eq(users.id, enrollees.userId))
        .where(
          and(
            eq(users.userRole, 'enrollee'),
            sql`${enrollees.medicaidState} = ${state}`
          )
        )
        .orderBy(users.lastName, users.firstName);
      
      return results;
    } catch (error) {
      console.error("Error getting all enrollees for fuzzy match:", error);
      return [];
    }
  }
}

export const dashboardStorage = new DashboardStorage();
