import type { Express, Request, Response } from "express";
import { externalApiAuth, wrapExternalResponse, wrapExternalError } from "../middleware/external-api-auth";
import { requireHybridAuth } from "../middleware-hybrid";
import { storage } from "../storage";
import { apiKeyStorage } from "../storage/api-key-storage";
import { documentIntakeStorage } from "../storage/document-intake-storage";
import { dashboardStorage } from "../storage/dashboard-storage";
import { generateProgressBarSvg, generateColorBoxSvg, getComplianceColor, formatHoursText } from "../utils/svg-progress-bar";
import { parseDateRange, buildStatusFilterCondition, buildOrderByClause } from "../utils/enrollee-filter-helper";
import { db } from "../db";
import { users, activities, activityAttachments, userAlerts, userAlertActivities, enrollees } from "@shared/schema";
import { eq, and, sql, ilike, or, desc } from "drizzle-orm";
import { GetObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import type { InsertExternalApiCallLog } from "@shared/schema";
import { parseDocumentWithStateConfig } from "../document-parser";
import { splitMultiMonthActivity } from "../activity-utils";
import { findBestNameMatches, EnrolleeCandidate, MatchContext } from "../utils/fuzzy-name-matcher";
import { createHash } from "crypto";
import { v4 as uuidv4 } from "uuid";
import multer from "multer";
import { getEnrolleeByUserId } from "../storage/user-storage";
import { caseManagerStorage } from "../storage/case-manager-storage";

const PRESIGNED_URL_EXPIRY = 15 * 60;

// Alias for backward compatibility
const getEnrolleeDataByUserId = getEnrolleeByUserId;

// Cache durations for external API responses
const CACHE_DURATION_HISTORICAL = 300; // 5 minutes for past months (rarely change)
const CACHE_DURATION_CURRENT = 60; // 1 minute for current month (may still be updated)
const CACHE_DURATION_SUMMARY = 60; // 1 minute for summaries

// Helper to determine cache duration based on whether the month is in the past
function getCacheDuration(year: number, month: number): number {
  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1; // 1-indexed
  
  // If it's a past month, cache longer
  if (year < currentYear || (year === currentYear && month < currentMonth)) {
    return CACHE_DURATION_HISTORICAL;
  }
  // Current or future month, shorter cache
  return CACHE_DURATION_CURRENT;
}

// Helper to set cache headers on response
function setCacheHeaders(res: Response, maxAge: number): void {
  res.set("Cache-Control", `public, max-age=${maxAge}`);
}

// Helper function to log API calls asynchronously (non-blocking)
async function logApiCall(
  req: Request, 
  statusCode: number, 
  responseTimeMs: number,
  options?: {
    enrolleeId?: string;
    activityId?: string;
    exemptionId?: string;
    reviewId?: string;
    attachmentId?: string;
    noteId?: string;
    count?: number;
    newStatus?: string;
    errorCode?: string;
    errorMessage?: string;
  }
): Promise<void> {
  try {
    const logData: InsertExternalApiCallLog = {
      apiKeyId: req.apiKeyId || null,
      keyPrefix: req.apiKeyPrefix || "unknown",
      endpoint: req.route?.path || req.path,
      method: req.method,
      path: req.originalUrl.split("?")[0],
      queryParams: Object.keys(req.query).length > 0 ? JSON.stringify(req.query) : null,
      enrolleeId: options?.enrolleeId || null,
      activityId: options?.activityId || null,
      statusCode,
      responseTimeMs,
      errorCode: options?.errorCode || null,
      errorMessage: options?.errorMessage || null,
      state: req.apiKeyState || "??",
      ipAddress: (req.headers["x-forwarded-for"] as string)?.split(",")[0]?.trim() || req.ip || null,
      userAgent: req.headers["user-agent"] || null,
      requestId: req.requestId || null,
    };
    
    await apiKeyStorage.logApiCall(logData);
  } catch (error) {
    console.error("[API-LOG] Failed to log API call:", error);
  }
}

export function registerExternalApiRoutes(app: Express) {
  console.log("🌐 Registering external API routes under /api/v1/external");

  app.get("/api/v1/external/enrollees", externalApiAuth(["enrollees:read"]), async (req: Request, res: Response) => {
    const startTime = Date.now();
    try {
      const state = req.apiKeyState;
      if (!state) {
        const error = wrapExternalError("INTERNAL_ERROR", "State not determined from API key", 500);
        logApiCall(req, error.status, Date.now() - startTime, { errorCode: "INTERNAL_ERROR", errorMessage: "State not determined" });
        return res.status(error.status).json(error.body);
      }

      const { 
        search, 
        name, 
        medicaidId, 
        email,
        status,
        dateRange = 'currentMonth',
        sortBy = 'name',
        page = '1',
        limit = '50'
      } = req.query;

      const pageNum = Math.max(1, parseInt(page as string, 10) || 1);
      const rawLimit = parseInt(limit as string, 10) || 50;
      const limitNum = Math.min(Math.max(1, rawLimit), 250);
      const offset = (pageNum - 1) * limitNum;

      const monthsToCheck = parseDateRange(dateRange as string);

      const conditions = [
        sql`u.user_role = 'enrollee'`, 
        sql`e.medicaid_state = ${state}`
      ];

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

      if (name) {
        const namePattern = `%${name}%`;
        conditions.push(sql`(u.first_name ILIKE ${namePattern} OR u.last_name ILIKE ${namePattern})`);
      }

      if (medicaidId) {
        conditions.push(sql`e.medicaid_id ILIKE ${`%${medicaidId}%`}`);
      }

      if (email) {
        conditions.push(sql`u.email ILIKE ${`%${email}%`}`);
      }

      const statusCondition = buildStatusFilterCondition(status as string, monthsToCheck);
      if (statusCondition) {
        conditions.push(statusCondition);
      }

      const whereClause = conditions.length > 1 
        ? sql`${conditions[0]} AND ${sql.join(conditions.slice(1), sql` AND `)}`
        : conditions[0];

      const orderByClause = buildOrderByClause(sortBy as string);

      const enrolleesResult = await db.execute(sql`
          SELECT
            u.id,
            u.username,
            u.first_name,
            u.last_name,
            u.email,
            e.medicaid_id,
            e.medicaid_state,
            e.cell_number,
            e.next_redetermination_due,
            COUNT(*) OVER() AS total_count
          FROM users u
          LEFT JOIN enrollees e ON e.user_id = u.id
          WHERE ${whereClause}
          ORDER BY ${orderByClause}
          LIMIT ${limitNum} OFFSET ${offset}
        `);

      const total = enrolleesResult.rows.length ? Number(enrolleesResult.rows[0].total_count) : 0;
      const totalPages = Math.max(1, Math.ceil(total / limitNum));

      const { buildMonthlyComplianceStatusBatch } = await import("../utils/compliance-helpers");
      const enrolleeIds = enrolleesResult.rows.map((e: any) => e.id);
      const monthlyStatusMap = await buildMonthlyComplianceStatusBatch(enrolleeIds);

      const enrichedEnrollees = enrolleesResult.rows.map((row: any) => {
        const monthlyStatus = monthlyStatusMap.get(row.id) || [];
        
        const months = monthlyStatus.slice(0, 12).map((m: any) => ({
          color: getComplianceColor(m.status, (m.alert_count ?? 0) > 0),
        }));

        while (months.length < 12) {
          months.unshift({ color: "gray" as const });
        }

        const compliantMonths = monthlyStatus.filter(
          (m: any) => m.status === "Compliant" || m.status === "Exempt"
        ).length;

        return {
          id: row.id,
          username: row.username,
          firstName: row.first_name,
          lastName: row.last_name,
          email: row.email,
          medicaidId: row.medicaid_id,
          state: row.medicaid_state,
          cellNumber: row.cell_number,
          nextRedeterminationDue: row.next_redetermination_due
            ? new Date(row.next_redetermination_due).toISOString().split("T")[0]
            : null,
          progressBar: generateProgressBarSvg(months),
          complianceSummary: {
            compliantMonths,
            totalMonths: 12,
            text: `${compliantMonths}/12 compliant`,
          },
        };
      });

      logApiCall(req, 200, Date.now() - startTime);
      res.json(wrapExternalResponse({ 
        enrollees: enrichedEnrollees, 
        count: enrichedEnrollees.length,
        total,
        page: pageNum,
        totalPages,
        limit: limitNum
      }, state));
    } catch (error) {
      console.error("External API - Get enrollees error:", error);
      const err = wrapExternalError("INTERNAL_ERROR", "Failed to fetch enrollees", 500);
      logApiCall(req, err.status, Date.now() - startTime, { errorCode: "INTERNAL_ERROR", errorMessage: "Failed to fetch enrollees" });
      res.status(err.status).json(err.body);
    }
  });

  app.get("/api/v1/external/enrollees/:id/compliance-summary", externalApiAuth(["enrollees:read"]), async (req: Request, res: Response) => {
    const startTime = Date.now();
    try {
      const state = req.apiKeyState;
      const { id } = req.params;

      if (!state) {
        const error = wrapExternalError("INTERNAL_ERROR", "State not determined from API key", 500);
        logApiCall(req, error.status, Date.now() - startTime, { enrolleeId: id, errorCode: "INTERNAL_ERROR" });
        return res.status(error.status).json(error.body);
      }

      const enrollee = await storage.getUser(id);
      if (!enrollee) {
        const error = wrapExternalError("RESOURCE_NOT_FOUND", "Enrollee not found", 404);
        logApiCall(req, error.status, Date.now() - startTime, { enrolleeId: id, errorCode: "RESOURCE_NOT_FOUND" });
        return res.status(error.status).json(error.body);
      }

      const enrolleeSpecificData = await getEnrolleeDataByUserId(id);
      if (enrolleeSpecificData?.medicaidState !== state) {
        const error = wrapExternalError("ACCESS_DENIED", "Enrollee belongs to a different state", 403);
        logApiCall(req, error.status, Date.now() - startTime, { enrolleeId: id, errorCode: "ACCESS_DENIED" });
        return res.status(error.status).json(error.body);
      }

      const complianceHistory = await storage.getMonthlyComplianceHistory(id);
      
      const alertsData = await storage.getEnrolleeAlertDetails(id);
      const alertsByMonth = new Map<string, number>();
      alertsData.forEach((alert: any) => {
        const key = `${alert.year}-${alert.month}`;
        alertsByMonth.set(key, (alertsByMonth.get(key) || 0) + 1);
      });

      const months = complianceHistory.slice(0, 12).map((m: any) => {
        const monthKey = `${m.year}-${m.month}`;
        const alertCount = alertsByMonth.get(monthKey) || 0;
        const hasAlerts = alertCount > 0;
        const color = getComplianceColor(m.complianceStatus, hasAlerts);
        
        const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
        const monthLabel = `${monthNames[m.month - 1]} ${m.year}`;

        let status: string;
        if (m.complianceStatus === "Exempt") status = "exempt";
        else if (m.complianceStatus === "Non-Compliant") status = "non-compliant";
        else if (m.complianceStatus === "Compliant" && hasAlerts) status = "compliant_with_alerts";
        else if (m.complianceStatus === "Compliant") status = "compliant";
        else status = "pending";

        const hoursReported = parseFloat(m.reportedHours) || 0;
        const hoursRequired = parseFloat(m.requiredHours) || 0;

        let comments = null;
        if (status === "non-compliant") {
          const missing = Math.max(0, hoursRequired - hoursReported);
          comments = `Missing ${Math.round(missing)} hours`;
        } else if (status === "compliant_with_alerts") {
          comments = `Hours met - ${alertCount} alert${alertCount > 1 ? "s" : ""} pending review`;
        }

        return {
          year: m.year,
          month: m.month,
          monthLabel,
          status,
          color,
          colorBox: generateColorBoxSvg(color),
          hoursReported: Math.round(hoursReported),
          hoursRequired: Math.round(hoursRequired),
          hoursText: formatHoursText(hoursReported, hoursRequired, m.complianceStatus),
          alertCount,
          exemption: m.exemptionName ? {
            name: m.exemptionName,
            abbreviation: m.exemptionName.split(" ").map((w: string) => w[0]).join("").toUpperCase().substring(0, 3),
          } : null,
          comments,
        };
      });

      const compliantMonths = months.filter((m: { status: string }) => m.status === "compliant" || m.status === "compliant_with_alerts" || m.status === "exempt").length;
      const nonCompliantMonths = months.filter((m: { status: string }) => m.status === "non-compliant").length;
      const exemptMonths = months.filter((m: { status: string }) => m.status === "exempt").length;
      const totalAlerts = months.reduce((sum: number, m: { alertCount: number }) => sum + (m.alertCount || 0), 0);

      logApiCall(req, 200, Date.now() - startTime, { enrolleeId: id });
      
      // Set cache headers for compliance summary
      setCacheHeaders(res, CACHE_DURATION_SUMMARY);
      
      res.json(wrapExternalResponse({
        enrolleeId: id,
        enrolleeName: `${enrollee.firstName} ${enrollee.lastName}`,
        months,
        summary: {
          compliantMonths,
          nonCompliantMonths,
          exemptMonths,
          totalMonths: 12,
          totalAlerts,
        },
      }, state));
    } catch (error) {
      console.error("External API - Get compliance summary error:", error);
      const err = wrapExternalError("INTERNAL_ERROR", "Failed to fetch compliance summary", 500);
      logApiCall(req, err.status, Date.now() - startTime, { enrolleeId: req.params.id, errorCode: "INTERNAL_ERROR" });
      res.status(err.status).json(err.body);
    }
  });

  app.get("/api/v1/external/enrollees/:id/alerts", externalApiAuth(["enrollees:read"]), async (req: Request, res: Response) => {
    const startTime = Date.now();
    try {
      const state = req.apiKeyState;
      const { id } = req.params;
      const { year, month } = req.query;

      if (!state) {
        const error = wrapExternalError("INTERNAL_ERROR", "State not determined from API key", 500);
        logApiCall(req, error.status, Date.now() - startTime, { enrolleeId: id, errorCode: "INTERNAL_ERROR" });
        return res.status(error.status).json(error.body);
      }

      const enrollee = await storage.getUser(id);
      if (!enrollee) {
        const error = wrapExternalError("RESOURCE_NOT_FOUND", "Enrollee not found", 404);
        logApiCall(req, error.status, Date.now() - startTime, { enrolleeId: id, errorCode: "RESOURCE_NOT_FOUND" });
        return res.status(error.status).json(error.body);
      }

      const enrolleeSpecificData = await getEnrolleeDataByUserId(id);
      if (enrolleeSpecificData?.medicaidState !== state) {
        const error = wrapExternalError("ACCESS_DENIED", "Enrollee belongs to a different state", 403);
        logApiCall(req, error.status, Date.now() - startTime, { enrolleeId: id, errorCode: "ACCESS_DENIED" });
        return res.status(error.status).json(error.body);
      }

      const complianceHistory = await storage.getMonthlyComplianceHistory(id);
      
      const alertsWithCounts = await db
        .select({
          id: userAlerts.id,
          year: userAlerts.year,
          month: userAlerts.month,
          alertType: userAlerts.alertType,
          severity: userAlerts.severity,
          points: userAlerts.points,
          message: userAlerts.message,
          metadata: userAlerts.metadata,
          reviewStatus: userAlerts.reviewStatus,
          reviewedAt: userAlerts.reviewedAt,
          reviewNotes: userAlerts.reviewNotes,
          createdAt: userAlerts.createdAt,
          activityCount: sql<number>`(
            SELECT COUNT(*) FROM user_alert_activities 
            WHERE user_alert_id = ${userAlerts.id}
          )`.as('activityCount'),
        })
        .from(userAlerts)
        .where(eq(userAlerts.userId, id))
        .orderBy(sql`${userAlerts.year} DESC, ${userAlerts.month} DESC, ${userAlerts.createdAt} DESC`);

      const alertsByMonth = new Map<string, any[]>();
      alertsWithCounts.forEach((alert: any) => {
        const key = `${alert.year}-${alert.month}`;
        if (!alertsByMonth.has(key)) {
          alertsByMonth.set(key, []);
        }
        alertsByMonth.get(key)!.push(alert);
      });

      const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
      const severityOrder: Record<string, number> = { critical: 4, high: 3, medium: 2, low: 1 };

      let months = complianceHistory.slice(0, 12).map((m: any) => {
        const monthKey = `${m.year}-${m.month}`;
        const monthAlerts = alertsByMonth.get(monthKey) || [];
        const alertCount = monthAlerts.length;
        const hasAlerts = alertCount > 0;
        const color = getComplianceColor(m.complianceStatus, hasAlerts);
        const monthLabel = `${monthNames[m.month - 1]}-${String(m.year).slice(-2)}`;

        const maxSeverity = monthAlerts.reduce((max: string | null, alert: any) => {
          if (!max) return alert.severity;
          return (severityOrder[alert.severity] || 0) > (severityOrder[max] || 0) ? alert.severity : max;
        }, null);

        const formattedAlerts = monthAlerts.map((alert: any) => ({
          id: alert.id,
          alertType: alert.alertType,
          message: alert.message,
          severity: alert.severity,
          points: alert.points || 0,
          activityCount: parseInt(alert.activityCount) || 0,
          reviewStatus: alert.reviewStatus,
          reviewedAt: alert.reviewedAt ? new Date(alert.reviewedAt).toISOString() : null,
          reviewNotes: alert.reviewNotes || null,
          createdAt: alert.createdAt ? new Date(alert.createdAt).toISOString() : null,
        }));

        return {
          year: m.year,
          month: m.month,
          monthLabel,
          color,
          colorBox: generateColorBoxSvg(color),
          alertCount,
          maxSeverity,
          alerts: formattedAlerts,
        };
      });

      if (year && month) {
        const yearNum = parseInt(year as string, 10);
        const monthNum = parseInt(month as string, 10);
        if (!isNaN(yearNum) && !isNaN(monthNum)) {
          months = months.filter((m: any) => m.year === yearNum && m.month === monthNum);
        }
      }

      const totalAlerts = months.reduce((sum: number, m: any) => sum + (m.alertCount || 0), 0);
      const monthsWithAlerts = months.filter((m: any) => m.alertCount > 0).length;

      logApiCall(req, 200, Date.now() - startTime, { enrolleeId: id });
      
      // Set cache headers for alerts
      setCacheHeaders(res, CACHE_DURATION_SUMMARY);
      
      res.json(wrapExternalResponse({
        enrolleeId: id,
        enrolleeName: `${enrollee.firstName} ${enrollee.lastName}`,
        months,
        summary: {
          totalAlerts,
          monthsWithAlerts,
          totalMonths: months.length,
        },
      }, state));
    } catch (error) {
      console.error("External API - Get alerts error:", error);
      const err = wrapExternalError("INTERNAL_ERROR", "Failed to fetch alerts", 500);
      logApiCall(req, err.status, Date.now() - startTime, { enrolleeId: req.params.id, errorCode: "INTERNAL_ERROR" });
      res.status(err.status).json(err.body);
    }
  });

  app.get("/api/v1/external/enrollees/:id/alerts/:alertId/activities", externalApiAuth(["enrollees:read", "activities:read"]), async (req: Request, res: Response) => {
    const startTime = Date.now();
    try {
      const state = req.apiKeyState;
      const { id, alertId } = req.params;

      if (!state) {
        const error = wrapExternalError("INTERNAL_ERROR", "State not determined from API key", 500);
        logApiCall(req, error.status, Date.now() - startTime, { enrolleeId: id, errorCode: "INTERNAL_ERROR" });
        return res.status(error.status).json(error.body);
      }

      const enrollee = await storage.getUser(id);
      if (!enrollee) {
        const error = wrapExternalError("RESOURCE_NOT_FOUND", "Enrollee not found", 404);
        logApiCall(req, error.status, Date.now() - startTime, { enrolleeId: id, errorCode: "RESOURCE_NOT_FOUND" });
        return res.status(error.status).json(error.body);
      }

      const enrolleeSpecificData = await getEnrolleeDataByUserId(id);
      if (enrolleeSpecificData?.medicaidState !== state) {
        const error = wrapExternalError("ACCESS_DENIED", "Enrollee belongs to a different state", 403);
        logApiCall(req, error.status, Date.now() - startTime, { enrolleeId: id, errorCode: "ACCESS_DENIED" });
        return res.status(error.status).json(error.body);
      }

      const alertResult = await db
        .select({
          id: userAlerts.id,
          userId: userAlerts.userId,
          alertType: userAlerts.alertType,
          message: userAlerts.message,
          severity: userAlerts.severity,
          year: userAlerts.year,
          month: userAlerts.month,
        })
        .from(userAlerts)
        .where(eq(userAlerts.id, alertId))
        .limit(1);

      if (alertResult.length === 0) {
        const error = wrapExternalError("RESOURCE_NOT_FOUND", "Alert not found", 404);
        logApiCall(req, error.status, Date.now() - startTime, { enrolleeId: id, errorCode: "RESOURCE_NOT_FOUND" });
        return res.status(error.status).json(error.body);
      }

      const alert = alertResult[0];

      if (alert.userId !== id) {
        const error = wrapExternalError("ACCESS_DENIED", "Alert does not belong to this enrollee", 403);
        logApiCall(req, error.status, Date.now() - startTime, { enrolleeId: id, errorCode: "ACCESS_DENIED" });
        return res.status(error.status).json(error.body);
      }

      const alertActivities = await db
        .select({
          id: activities.id,
          type: activities.type,
          description: activities.description,
          hours: activities.hours,
          activityStartDate: activities.activityStartDate,
          activityEndDate: activities.activityEndDate,
          source: activities.source,
          createdAt: activities.createdAt,
          role: userAlertActivities.role,
        })
        .from(userAlertActivities)
        .innerJoin(activities, eq(userAlertActivities.activityId, activities.id))
        .where(eq(userAlertActivities.userAlertId, alertId))
        .orderBy(desc(activities.activityStartDate));

      const typeLabels: Record<string, string> = {
        job_search: "Job Search",
        employment: "Employment",
        training: "Training",
        volunteer: "Community Service",
        education: "Education",
        "work-programs": "Work Programs",
        "community-service": "Community Service",
      };

      const formattedActivities = alertActivities.map((activity: any) => ({
        id: activity.id,
        type: activity.type,
        typeLabel: typeLabels[activity.type] || activity.type,
        description: activity.description,
        hours: parseFloat(activity.hours) || 0,
        activityDate: activity.activityStartDate ? new Date(activity.activityStartDate).toISOString().split("T")[0] : null,
        activityEndDate: activity.activityEndDate ? new Date(activity.activityEndDate).toISOString().split("T")[0] : null,
        source: activity.source,
        role: activity.role || "contributing",
        createdAt: activity.createdAt ? new Date(activity.createdAt).toISOString() : null,
      }));

      const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
      const monthLabel = `${monthNames[alert.month - 1]}-${String(alert.year).slice(-2)}`;

      logApiCall(req, 200, Date.now() - startTime, { enrolleeId: id });
      res.json(wrapExternalResponse({
        enrolleeId: id,
        enrolleeName: `${enrollee.firstName} ${enrollee.lastName}`,
        alert: {
          id: alert.id,
          alertType: alert.alertType,
          message: alert.message,
          severity: alert.severity,
          year: alert.year,
          month: alert.month,
          monthLabel,
        },
        activities: formattedActivities,
        count: formattedActivities.length,
      }, state));
    } catch (error) {
      console.error("External API - Get alert activities error:", error);
      const err = wrapExternalError("INTERNAL_ERROR", "Failed to fetch alert activities", 500);
      logApiCall(req, err.status, Date.now() - startTime, { enrolleeId: req.params.id, errorCode: "INTERNAL_ERROR" });
      res.status(err.status).json(err.body);
    }
  });

  app.get("/api/v1/external/enrollees/:id/activities", externalApiAuth(["activities:read"]), async (req: Request, res: Response) => {
    const startTime = Date.now();
    try {
      const state = req.apiKeyState;
      const { id } = req.params;
      const { year, month } = req.query;

      if (!state) {
        const error = wrapExternalError("INTERNAL_ERROR", "State not determined from API key", 500);
        logApiCall(req, error.status, Date.now() - startTime, { enrolleeId: id, errorCode: "INTERNAL_ERROR" });
        return res.status(error.status).json(error.body);
      }

      if (!year || !month) {
        const error = wrapExternalError("VALIDATION_ERROR", "year and month query parameters are required", 400);
        logApiCall(req, error.status, Date.now() - startTime, { enrolleeId: id, errorCode: "VALIDATION_ERROR" });
        return res.status(error.status).json(error.body);
      }

      const enrollee = await storage.getUser(id);
      if (!enrollee) {
        const error = wrapExternalError("RESOURCE_NOT_FOUND", "Enrollee not found", 404);
        logApiCall(req, error.status, Date.now() - startTime, { enrolleeId: id, errorCode: "RESOURCE_NOT_FOUND" });
        return res.status(error.status).json(error.body);
      }

      const enrolleeSpecificData = await getEnrolleeDataByUserId(id);
      if (enrolleeSpecificData?.medicaidState !== state) {
        const error = wrapExternalError("ACCESS_DENIED", "Enrollee belongs to a different state", 403);
        logApiCall(req, error.status, Date.now() - startTime, { enrolleeId: id, errorCode: "ACCESS_DENIED" });
        return res.status(error.status).json(error.body);
      }

      const yearNum = parseInt(year as string, 10);
      const monthNum = parseInt(month as string, 10);

      if (isNaN(yearNum) || isNaN(monthNum) || monthNum < 1 || monthNum > 12) {
        const error = wrapExternalError("VALIDATION_ERROR", "Invalid year or month", 400);
        logApiCall(req, error.status, Date.now() - startTime, { enrolleeId: id, errorCode: "VALIDATION_ERROR" });
        return res.status(error.status).json(error.body);
      }

      const activitiesData = await storage.getActivitiesForMonth(id, yearNum, monthNum);

      const typeLabels: Record<string, string> = {
        employment: "Employment",
        job_search: "Job Search",
        training: "Education/Training",
        volunteer: "Volunteer Work",
        "work-programs": "Work Programs",
        "educational-programs": "Educational Programs",
        "community-service": "Community Service",
      };

      const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

      const formattedActivities = activitiesData.map((act: any) => ({
        id: act.id,
        type: act.type,
        typeLabel: typeLabels[act.type] || act.type,
        description: act.description,
        hours: act.hours,
        activityStartDate: act.activityStartDate ? new Date(act.activityStartDate).toISOString().split("T")[0] : null,
        activityEndDate: act.activityEndDate ? new Date(act.activityEndDate).toISOString().split("T")[0] : null,
        employerName: act.organizationName || null,
        source: act.source || "web",
        hasAttachments: (act.attachmentCount || 0) > 0,
        attachmentCount: act.attachmentCount || 0,
        createdAt: act.createdAt ? new Date(act.createdAt).toISOString() : null,
      }));

      const totalHours = formattedActivities.reduce((sum: number, act: any) => sum + (act.hours || 0), 0);
      
      const complianceHistory = await storage.getMonthlyComplianceHistory(id);
      const monthData = complianceHistory.find((m: any) => m.year === yearNum && m.month === monthNum);
      const requiredHours = monthData ? parseFloat(monthData.requiredHours) || 80 : 80;

      logApiCall(req, 200, Date.now() - startTime, { enrolleeId: id });
      
      // Set cache headers - longer for historical months, shorter for current
      setCacheHeaders(res, getCacheDuration(yearNum, monthNum));
      
      res.json(wrapExternalResponse({
        enrolleeId: id,
        enrolleeName: `${enrollee.firstName} ${enrollee.lastName}`,
        year: yearNum,
        month: monthNum,
        monthLabel: `${monthNames[monthNum - 1]} ${yearNum}`,
        activities: formattedActivities,
        totalHours: Math.round(totalHours),
        requiredHours: Math.round(requiredHours),
        count: formattedActivities.length,
      }, state));
    } catch (error) {
      console.error("External API - Get activities error:", error);
      const err = wrapExternalError("INTERNAL_ERROR", "Failed to fetch activities", 500);
      logApiCall(req, err.status, Date.now() - startTime, { enrolleeId: req.params.id, errorCode: "INTERNAL_ERROR" });
      res.status(err.status).json(err.body);
    }
  });

  app.get("/api/v1/external/activities/:id", externalApiAuth(["activities:read"]), async (req: Request, res: Response) => {
    const startTime = Date.now();
    try {
      const state = req.apiKeyState;
      const { id } = req.params;

      if (!state) {
        const error = wrapExternalError("INTERNAL_ERROR", "State not determined from API key", 500);
        logApiCall(req, error.status, Date.now() - startTime, { activityId: id, errorCode: "INTERNAL_ERROR" });
        return res.status(error.status).json(error.body);
      }

      const activity = await storage.getActivityById(id);
      if (!activity) {
        const error = wrapExternalError("RESOURCE_NOT_FOUND", "Activity not found", 404);
        logApiCall(req, error.status, Date.now() - startTime, { activityId: id, errorCode: "RESOURCE_NOT_FOUND" });
        return res.status(error.status).json(error.body);
      }

      const enrollee = await storage.getUser(activity.userId);
      if (!enrollee) {
        const error = wrapExternalError("RESOURCE_NOT_FOUND", "Enrollee not found", 404);
        logApiCall(req, error.status, Date.now() - startTime, { activityId: id, enrolleeId: activity.userId, errorCode: "RESOURCE_NOT_FOUND" });
        return res.status(error.status).json(error.body);
      }

      const enrolleeSpecificData = await getEnrolleeDataByUserId(id);
      if (enrolleeSpecificData?.medicaidState !== state) {
        const error = wrapExternalError("ACCESS_DENIED", "Activity belongs to an enrollee in a different state", 403);
        logApiCall(req, error.status, Date.now() - startTime, { activityId: id, enrolleeId: activity.userId, errorCode: "ACCESS_DENIED" });
        return res.status(error.status).json(error.body);
      }

      const attachmentsData = await storage.getAttachmentsByActivity(id);

      let s3Client: any = null;
      let bucketName: string | undefined;
      
      try {
        const { S3Client } = await import("@aws-sdk/client-s3");
        const isProduction = process.env.NODE_ENV === "production";
        bucketName = isProduction ? process.env.AWS_S3_BUCKET_PROD : process.env.AWS_S3_BUCKET_DEV;
        const rawRegion = process.env.AWS_REGION || "us-east-1";
        const regionMatch = rawRegion.match(/([a-z]{2}-[a-z]+-\d+)/);
        const region = regionMatch ? regionMatch[1] : "us-east-1";
        if (bucketName && process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY) {
          s3Client = new S3Client({
            region,
            credentials: {
              accessKeyId: process.env.AWS_ACCESS_KEY_ID,
              secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
            },
          });
        }
      } catch (e) {
        console.warn("S3 client not available for presigned URLs");
      }

      const attachments = await Promise.all(
        attachmentsData.map(async (att: any) => {
          let downloadUrl = null;
          let downloadUrlExpiresAt = null;

          if (s3Client && bucketName && att.s3Key) {
            try {
              const command = new GetObjectCommand({
                Bucket: bucketName,
                Key: att.s3Key,
              });
              downloadUrl = await getSignedUrl(s3Client, command, { expiresIn: PRESIGNED_URL_EXPIRY });
              downloadUrlExpiresAt = new Date(Date.now() + PRESIGNED_URL_EXPIRY * 1000).toISOString();
            } catch (e) {
              console.error("Failed to generate presigned URL:", e);
            }
          }

          const fileSizeBytes = att.fileSize || 0;
          let fileSizeText = `${fileSizeBytes} B`;
          if (fileSizeBytes >= 1024 * 1024) {
            fileSizeText = `${(fileSizeBytes / (1024 * 1024)).toFixed(1)} MB`;
          } else if (fileSizeBytes >= 1024) {
            fileSizeText = `${Math.round(fileSizeBytes / 1024)} KB`;
          }

          return {
            id: att.id,
            fileName: att.fileName,
            fileType: att.fileType || "application/octet-stream",
            fileSize: fileSizeBytes,
            fileSizeText,
            description: att.description || null,
            uploadedAt: att.createdAt ? new Date(att.createdAt).toISOString() : null,
            downloadUrl,
            downloadUrlExpiresAt,
          };
        })
      );

      const typeLabels: Record<string, string> = {
        employment: "Employment",
        job_search: "Job Search",
        training: "Education/Training",
        volunteer: "Volunteer Work",
        "work-programs": "Work Programs",
        "educational-programs": "Educational Programs",
        "community-service": "Community Service",
      };

      logApiCall(req, 200, Date.now() - startTime, { activityId: id, enrolleeId: activity.userId });
      res.json(wrapExternalResponse({
        id: activity.id,
        enrolleeId: activity.userId,
        enrolleeName: `${enrollee.firstName} ${enrollee.lastName}`,
        type: activity.type,
        typeLabel: typeLabels[activity.type] || activity.type,
        description: activity.description,
        hours: activity.hours,
        activityStartDate: activity.activityStartDate ? new Date(activity.activityStartDate).toISOString().split("T")[0] : null,
        activityEndDate: activity.activityEndDate ? new Date(activity.activityEndDate).toISOString().split("T")[0] : null,
        employerName: activity.organizationName || null,
        employerAddress: activity.organizationAddress || null,
        employerPhone: activity.organizationPhone || null,
        supervisorName: activity.supervisorName || null,
        supervisorEmail: activity.supervisorEmail || null,
        wageRate: activity.payRate || null,
        source: activity.source || "web",
        createdAt: activity.createdAt ? new Date(activity.createdAt).toISOString() : null,
        updatedAt: activity.createdAt ? new Date(activity.createdAt).toISOString() : null,
        attachments,
      }, state));
    } catch (error) {
      console.error("External API - Get activity detail error:", error);
      const err = wrapExternalError("INTERNAL_ERROR", "Failed to fetch activity details", 500);
      logApiCall(req, err.status, Date.now() - startTime, { activityId: req.params.id, errorCode: "INTERNAL_ERROR" });
      res.status(err.status).json(err.body);
    }
  });

  // =============================================
  // REDETERMINATION ENDPOINTS
  // =============================================

  app.get("/api/v1/external/redetermination-reviews", externalApiAuth(["enrollees:read"]), async (req: Request, res: Response) => {
    const startTime = Date.now();
    try {
      const state = req.apiKeyState;
      if (!state) {
        const error = wrapExternalError("INTERNAL_ERROR", "State not determined from API key", 500);
        logApiCall(req, error.status, Date.now() - startTime, { errorCode: "INTERNAL_ERROR" });
        return res.status(error.status).json(error.body);
      }

      const { 
        search, 
        status,
        outcome,
        isFinal,
        dateFrom,
        dateTo,
        sortBy = 'name',
        sortDirection = 'asc',
        page = '1',
        limit = '50'
      } = req.query;

      const pageNum = Math.max(1, parseInt(page as string, 10) || 1);
      const rawLimit = parseInt(limit as string, 10) || 50;
      const limitNum = Math.min(Math.max(1, rawLimit), 250);
      const offset = (pageNum - 1) * limitNum;

      const filters: any = {
        medicaidState: state,
        page: pageNum,
        limit: limitNum,
        offset,
      };

      if (search) filters.search = String(search);
      if (status) filters.status = String(status);
      if (outcome) filters.outcome = String(outcome);
      if (isFinal) filters.isFinal = String(isFinal);
      if (dateFrom) filters.dateFrom = String(dateFrom);
      if (dateTo) filters.dateTo = String(dateTo);
      if (sortBy) filters.sortBy = String(sortBy);
      if (sortDirection) filters.sortDirection = String(sortDirection);

      const result = await storage.getRedeterminationReviewsList(filters);

      const enrichedReviews = result.reviews.map((review: any) => {
        // Only show months within the review period (no padding to 12)
        const months = (review.monthly_compliance || []).map((m: any) => ({
          color: m.color || 'gray',
        }));

        return {
          id: review.id,
          enrolleeId: review.user_id,
          enrolleeName: `${review.first_name} ${review.last_name}`,
          medicaidId: review.medicaid_id,
          email: review.email,
          reviewPeriodStart: review.review_period_start ? new Date(review.review_period_start).toISOString().split('T')[0] : null,
          reviewPeriodEnd: review.review_period_end ? new Date(review.review_period_end).toISOString().split('T')[0] : null,
          reviewDate: review.review_date ? new Date(review.review_date).toISOString().split('T')[0] : null,
          nextReviewDue: review.next_review_due ? new Date(review.next_review_due).toISOString().split('T')[0] : null,
          status: {
            id: review.state_id,
            code: review.state_code,
            label: review.state_label,
            color: review.state_color,
            icon: review.state_icon,
            isFinal: review.state_is_final,
          },
          compliance: {
            percentage: review.compliance_percentage,
            compliantMonths: review.compliant_months,
            eligibleMonths: review.eligible_months,
            text: `${review.compliant_months || 0}/${review.eligible_months || 6} compliant`,
          },
          progressBar: generateProgressBarSvg(months),
          reviewedBy: review.reviewed_by_first_name 
            ? `${review.reviewed_by_first_name} ${review.reviewed_by_last_name}`
            : null,
          reviewFrequencyMonths: review.review_frequency_months || 6,
        };
      });

      logApiCall(req, 200, Date.now() - startTime);
      res.json(wrapExternalResponse({
        reviews: enrichedReviews,
        count: enrichedReviews.length,
        total: result.total,
        page: pageNum,
        totalPages: result.totalPages,
        limit: limitNum,
      }, state));
    } catch (error) {
      console.error("External API - Get redetermination reviews error:", error);
      const err = wrapExternalError("INTERNAL_ERROR", "Failed to fetch redetermination reviews", 500);
      logApiCall(req, err.status, Date.now() - startTime, { errorCode: "INTERNAL_ERROR" });
      res.status(err.status).json(err.body);
    }
  });

  app.get("/api/v1/external/redetermination-detail/:reviewId", externalApiAuth(["enrollees:read"]), async (req: Request, res: Response) => {
    const startTime = Date.now();
    try {
      const state = req.apiKeyState;
      const { reviewId } = req.params;

      if (!state) {
        const error = wrapExternalError("INTERNAL_ERROR", "State not determined from API key", 500);
        logApiCall(req, error.status, Date.now() - startTime, { errorCode: "INTERNAL_ERROR" });
        return res.status(error.status).json(error.body);
      }

      const review = await storage.getRedeterminationReviewById(reviewId);
      if (!review) {
        const error = wrapExternalError("RESOURCE_NOT_FOUND", "Redetermination review not found", 404);
        logApiCall(req, error.status, Date.now() - startTime, { errorCode: "RESOURCE_NOT_FOUND" });
        return res.status(error.status).json(error.body);
      }

      const enrollee = await storage.getUser(review.userId);
      const enrolleeSpecificData = await getEnrolleeDataByUserId(enrollee?.id || '');
      if (!enrollee || enrolleeSpecificData?.medicaidState !== state) {
        const error = wrapExternalError("ACCESS_DENIED", "Review belongs to a different state", 403);
        logApiCall(req, error.status, Date.now() - startTime, { errorCode: "ACCESS_DENIED" });
        return res.status(error.status).json(error.body);
      }

      const notes = await storage.getRedeterminationReviewNotes(reviewId);
      const history = await storage.getRedeterminationReviewHistory(reviewId);
      const redetermStates = await storage.getRedeterminationStates(state);

      const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
      
      const monthlyCompliance = (review.complianceSummary?.monthlyData || []).map((m: any) => {
        const hasAlerts = false;
        const color = m.status === 'Compliant' ? 'green' : 
                      m.status === 'Non-Compliant' ? 'red' : 
                      m.status === 'Exempt' || m.status === 'Not Required' ? 'blue' : 'gray';
        
        return {
          year: m.year,
          month: m.month,
          monthLabel: `${monthNames[m.month - 1]} ${m.year}`,
          status: m.status?.toLowerCase().replace('-', '_') || 'pending',
          color,
          colorBox: generateColorBoxSvg(color),
          hoursReported: Math.round(parseFloat(m.reportedHours || m.totalHours) || 0),
          hoursRequired: Math.round(parseFloat(m.requiredHours) || 80),
          exemption: m.exemptionName ? {
            name: m.exemptionName,
            abbreviation: m.exemptionName.split(" ").map((w: string) => w[0]).join("").toUpperCase().substring(0, 3),
          } : null,
        };
      });

      const formattedNotes = notes.map((note: any) => ({
        id: note.id,
        content: note.content,
        createdAt: note.createdAt ? new Date(note.createdAt).toISOString() : null,
        author: note.authorFirstName 
          ? `${note.authorFirstName} ${note.authorLastName}`
          : note.authorUsername || 'System',
        isInternal: note.isInternal || false,
      }));

      const formattedHistory = history.map((h: any) => ({
        id: h.id,
        fromState: h.fromStateLabel || null,
        toState: h.toStateLabel,
        changedAt: h.createdAt ? new Date(h.createdAt).toISOString() : null,
        changedBy: h.changedByFirstName 
          ? `${h.changedByFirstName} ${h.changedByLastName}`
          : 'System',
        comment: h.comment || null,
      }));

      const currentState = redetermStates.find((s: any) => s.id === review.stateId);

      logApiCall(req, 200, Date.now() - startTime, { enrolleeId: review.userId });
      res.json(wrapExternalResponse({
        id: review.id,
        enrolleeId: review.userId,
        enrolleeName: `${enrollee.firstName} ${enrollee.lastName}`,
        medicaidId: enrolleeSpecificData?.medicaidId,
        reviewPeriodStart: review.reviewPeriodStart ? new Date(review.reviewPeriodStart).toISOString().split('T')[0] : null,
        reviewPeriodEnd: review.reviewPeriodEnd ? new Date(review.reviewPeriodEnd).toISOString().split('T')[0] : null,
        reviewDate: review.reviewDate ? new Date(review.reviewDate).toISOString().split('T')[0] : null,
        nextReviewDue: review.nextReviewDue ? new Date(review.nextReviewDue).toISOString().split('T')[0] : null,
        status: currentState ? {
          id: currentState.id,
          code: currentState.code,
          label: currentState.label,
          description: currentState.description,
          color: currentState.color,
          icon: currentState.icon,
          isFinal: currentState.isFinal,
        } : null,
        compliance: {
          percentage: review.compliancePercentage,
          compliantMonths: review.compliantMonths,
          eligibleMonths: review.eligibleMonths,
          text: `${review.compliantMonths || 0}/${review.eligibleMonths || 6} compliant`,
        },
        monthlyCompliance,
        notes: formattedNotes,
        history: formattedHistory,
        createdAt: review.createdAt ? new Date(review.createdAt).toISOString() : null,
      }, state));
    } catch (error) {
      console.error("External API - Get redetermination review detail error:", error);
      const err = wrapExternalError("INTERNAL_ERROR", "Failed to fetch review details", 500);
      logApiCall(req, err.status, Date.now() - startTime, { errorCode: "INTERNAL_ERROR" });
      res.status(err.status).json(err.body);
    }
  });

  app.get("/api/v1/external/enrollees/:id/redetermination-history", externalApiAuth(["enrollees:read"]), async (req: Request, res: Response) => {
    const startTime = Date.now();
    try {
      const state = req.apiKeyState;
      const { id } = req.params;

      if (!state) {
        const error = wrapExternalError("INTERNAL_ERROR", "State not determined from API key", 500);
        logApiCall(req, error.status, Date.now() - startTime, { enrolleeId: id, errorCode: "INTERNAL_ERROR" });
        return res.status(error.status).json(error.body);
      }

      const enrollee = await storage.getUser(id);
      if (!enrollee) {
        const error = wrapExternalError("RESOURCE_NOT_FOUND", "Enrollee not found", 404);
        logApiCall(req, error.status, Date.now() - startTime, { enrolleeId: id, errorCode: "RESOURCE_NOT_FOUND" });
        return res.status(error.status).json(error.body);
      }

      const enrolleeSpecificData = await getEnrolleeDataByUserId(id);
      if (enrolleeSpecificData?.medicaidState !== state) {
        const error = wrapExternalError("ACCESS_DENIED", "Enrollee belongs to a different state", 403);
        logApiCall(req, error.status, Date.now() - startTime, { enrolleeId: id, errorCode: "ACCESS_DENIED" });
        return res.status(error.status).json(error.body);
      }

      const reviews = await storage.getRedeterminationReviewsByUser(id);
      const config = await storage.getRedeterminationConfigByState(state);
      const redetermStates = await storage.getRedeterminationStates(state);

      const latestReview = reviews.length > 0 ? reviews[0] : null;
      const currentState = latestReview 
        ? redetermStates.find((s: any) => s.id === latestReview.stateId)
        : null;

      const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

      const formattedReviews = reviews.slice(0, 10).map((review: any) => {
        const reviewState = redetermStates.find((s: any) => s.id === review.stateId);
        
        return {
          id: review.id,
          reviewPeriodStart: review.reviewPeriodStart ? new Date(review.reviewPeriodStart).toISOString().split('T')[0] : null,
          reviewPeriodEnd: review.reviewPeriodEnd ? new Date(review.reviewPeriodEnd).toISOString().split('T')[0] : null,
          reviewDate: review.reviewDate ? new Date(review.reviewDate).toISOString().split('T')[0] : null,
          status: reviewState ? {
            code: reviewState.code,
            label: reviewState.label,
            color: reviewState.color,
            isFinal: reviewState.isFinal,
          } : null,
          compliance: {
            percentage: review.compliancePercentage,
            compliantMonths: review.compliantMonths,
            eligibleMonths: review.eligibleMonths,
          },
          createdAt: review.createdAt ? new Date(review.createdAt).toISOString() : null,
        };
      });

      let nextReviewDue = enrolleeSpecificData?.nextRedeterminationDue;
      if (!nextReviewDue && latestReview?.nextReviewDue) {
        nextReviewDue = latestReview.nextReviewDue;
      }

      const daysUntilReview = nextReviewDue 
        ? Math.ceil((new Date(nextReviewDue).getTime() - Date.now()) / (1000 * 60 * 60 * 24))
        : null;

      logApiCall(req, 200, Date.now() - startTime, { enrolleeId: id });
      res.json(wrapExternalResponse({
        enrolleeId: id,
        enrolleeName: `${enrollee.firstName} ${enrollee.lastName}`,
        medicaidId: enrolleeSpecificData?.medicaidId,
        nextReviewDue: nextReviewDue ? new Date(nextReviewDue).toISOString().split('T')[0] : null,
        daysUntilReview,
        reviewFrequencyMonths: config?.reviewFrequencyMonths || 6,
        currentStatus: currentState ? {
          code: currentState.code,
          label: currentState.label,
          color: currentState.color,
          colorBox: generateColorBoxSvg(currentState.color || 'gray'),
          isFinal: currentState.isFinal,
        } : null,
        latestReview: latestReview ? {
          id: latestReview.id,
          reviewPeriodEnd: latestReview.reviewPeriodEnd ? new Date(latestReview.reviewPeriodEnd).toISOString().split('T')[0] : null,
          compliance: {
            percentage: latestReview.compliancePercentage,
            compliantMonths: latestReview.compliantMonths,
            eligibleMonths: latestReview.eligibleMonths,
            text: `${latestReview.compliantMonths || 0}/${latestReview.eligibleMonths || 6} compliant`,
          },
        } : null,
        reviewHistory: formattedReviews,
        totalReviews: reviews.length,
      }, state));
    } catch (error) {
      console.error("External API - Get enrollee redetermination error:", error);
      const err = wrapExternalError("INTERNAL_ERROR", "Failed to fetch redetermination status", 500);
      logApiCall(req, err.status, Date.now() - startTime, { enrolleeId: req.params.id, errorCode: "INTERNAL_ERROR" });
      res.status(err.status).json(err.body);
    }
  });

  // =============================================
  // WRITE ENDPOINTS (requires enrollees:write scope)
  // =============================================

  // PATCH /api/v1/external/redetermination-detail/:reviewId/status
  // Updates the status of a redetermination review
  // Required fields: statusId, note, caseManagerName
  app.patch("/api/v1/external/redetermination-detail/:reviewId/status", externalApiAuth(["enrollees:write"]), async (req: Request, res: Response) => {
    const startTime = Date.now();
    try {
      const state = req.apiKeyState;
      const { reviewId } = req.params;
      const { statusId, note, caseManagerName } = req.body;

      if (!state) {
        const error = wrapExternalError("INTERNAL_ERROR", "State not determined from API key", 500);
        logApiCall(req, error.status, Date.now() - startTime, { errorCode: "INTERNAL_ERROR" });
        return res.status(error.status).json(error.body);
      }

      // Validate required fields
      if (!statusId || typeof statusId !== "string") {
        const error = wrapExternalError("VALIDATION_ERROR", "statusId is required and must be a string", 400);
        logApiCall(req, error.status, Date.now() - startTime, { errorCode: "VALIDATION_ERROR" });
        return res.status(error.status).json(error.body);
      }

      if (!note || typeof note !== "string" || note.trim().length === 0) {
        const error = wrapExternalError("VALIDATION_ERROR", "note is required and cannot be empty", 400);
        logApiCall(req, error.status, Date.now() - startTime, { errorCode: "VALIDATION_ERROR" });
        return res.status(error.status).json(error.body);
      }

      if (!caseManagerName || typeof caseManagerName !== "string" || caseManagerName.trim().length === 0) {
        const error = wrapExternalError("VALIDATION_ERROR", "caseManagerName is required and cannot be empty", 400);
        logApiCall(req, error.status, Date.now() - startTime, { errorCode: "VALIDATION_ERROR" });
        return res.status(error.status).json(error.body);
      }

      // Get the review
      const review = await storage.getRedeterminationReviewById(reviewId);
      if (!review) {
        const error = wrapExternalError("RESOURCE_NOT_FOUND", "Redetermination review not found", 404);
        logApiCall(req, error.status, Date.now() - startTime, { errorCode: "RESOURCE_NOT_FOUND" });
        return res.status(error.status).json(error.body);
      }

      // Verify state access
      const enrollee = await storage.getUser(review.userId);
      const enrolleeSpecificData = await getEnrolleeDataByUserId(enrollee?.id || '');
      if (!enrollee || enrolleeSpecificData?.medicaidState !== state) {
        const error = wrapExternalError("ACCESS_DENIED", "Review belongs to a different state", 403);
        logApiCall(req, error.status, Date.now() - startTime, { errorCode: "ACCESS_DENIED" });
        return res.status(error.status).json(error.body);
      }

      // Validate the new status exists for this state
      const redetermStates = await storage.getRedeterminationStates(state);
      const newStatus = redetermStates.find((s: any) => s.id === statusId);
      if (!newStatus) {
        const error = wrapExternalError("VALIDATION_ERROR", `Invalid statusId. Status not found for state ${state}`, 400);
        logApiCall(req, error.status, Date.now() - startTime, { errorCode: "VALIDATION_ERROR" });
        return res.status(error.status).json(error.body);
      }

      const previousStateId = review.stateId;

      // Get the API key's service user ID (required for audit trail)
      const apiKeyUserId = req.apiKey?.userId;
      if (!apiKeyUserId) {
        const error = wrapExternalError("INTERNAL_ERROR", "API key not properly configured with service user", 500);
        logApiCall(req, error.status, Date.now() - startTime, { errorCode: "INTERNAL_ERROR" });
        return res.status(error.status).json(error.body);
      }

      // Update the review status
      const updatedReview = await storage.updateRedeterminationReview(reviewId, {
        stateId: statusId,
      });

      // Create history record with the external case manager's name
      await storage.createRedeterminationReviewHistory({
        reviewId,
        changedBy: apiKeyUserId,
        changedByName: caseManagerName.trim(),
        previousStateId,
        newStateId: statusId,
        changeNotes: note.trim(),
      } as any);

      // Also create a note for the status change (always created for audit trail)
      await storage.createRedeterminationReviewNote({
        reviewId,
        authorUserId: apiKeyUserId,
        authorType: "state_admin",
        noteText: `[Status Change] ${caseManagerName}: ${note.trim()}`,
        isInternal: true,
      });

      const previousStatus = redetermStates.find((s: any) => s.id === previousStateId);

      logApiCall(req, 200, Date.now() - startTime, { enrolleeId: review.userId });
      res.json(wrapExternalResponse({
        reviewId,
        previousStatus: previousStatus ? {
          id: previousStatus.id,
          code: previousStatus.code,
          label: previousStatus.label,
        } : null,
        newStatus: {
          id: newStatus.id,
          code: newStatus.code,
          label: newStatus.label,
          color: newStatus.color,
          isFinal: newStatus.isFinal,
        },
        updatedAt: new Date().toISOString(),
        updatedBy: caseManagerName.trim(),
        message: `Status updated from '${previousStatus?.label || "unknown"}' to '${newStatus.label}'`,
      }, state));
    } catch (error) {
      console.error("External API - Update review status error:", error);
      const err = wrapExternalError("INTERNAL_ERROR", "Failed to update review status", 500);
      logApiCall(req, err.status, Date.now() - startTime, { errorCode: "INTERNAL_ERROR" });
      res.status(err.status).json(err.body);
    }
  });

  // POST /api/v1/external/redetermination-detail/:reviewId/notes
  // Adds a note to a redetermination review
  // Required fields: noteText, caseManagerName
  // Optional fields: isInternal (default: false)
  app.post("/api/v1/external/redetermination-detail/:reviewId/notes", externalApiAuth(["enrollees:write"]), async (req: Request, res: Response) => {
    const startTime = Date.now();
    try {
      const state = req.apiKeyState;
      const { reviewId } = req.params;
      const { noteText, caseManagerName, isInternal = false } = req.body;

      if (!state) {
        const error = wrapExternalError("INTERNAL_ERROR", "State not determined from API key", 500);
        logApiCall(req, error.status, Date.now() - startTime, { errorCode: "INTERNAL_ERROR" });
        return res.status(error.status).json(error.body);
      }

      // Validate required fields
      if (!noteText || typeof noteText !== "string" || noteText.trim().length === 0) {
        const error = wrapExternalError("VALIDATION_ERROR", "noteText is required and cannot be empty", 400);
        logApiCall(req, error.status, Date.now() - startTime, { errorCode: "VALIDATION_ERROR" });
        return res.status(error.status).json(error.body);
      }

      if (!caseManagerName || typeof caseManagerName !== "string" || caseManagerName.trim().length === 0) {
        const error = wrapExternalError("VALIDATION_ERROR", "caseManagerName is required and cannot be empty", 400);
        logApiCall(req, error.status, Date.now() - startTime, { errorCode: "VALIDATION_ERROR" });
        return res.status(error.status).json(error.body);
      }

      // Get the review
      const review = await storage.getRedeterminationReviewById(reviewId);
      if (!review) {
        const error = wrapExternalError("RESOURCE_NOT_FOUND", "Redetermination review not found", 404);
        logApiCall(req, error.status, Date.now() - startTime, { errorCode: "RESOURCE_NOT_FOUND" });
        return res.status(error.status).json(error.body);
      }

      // Verify state access
      const enrollee = await storage.getUser(review.userId);
      const enrolleeSpecificData = await getEnrolleeDataByUserId(enrollee?.id || '');
      if (!enrollee || enrolleeSpecificData?.medicaidState !== state) {
        const error = wrapExternalError("ACCESS_DENIED", "Review belongs to a different state", 403);
        logApiCall(req, error.status, Date.now() - startTime, { errorCode: "ACCESS_DENIED" });
        return res.status(error.status).json(error.body);
      }

      // Get the API key's service user ID
      const apiKeyUserId = req.apiKey?.userId;
      if (!apiKeyUserId) {
        const error = wrapExternalError("INTERNAL_ERROR", "API key not properly configured with service user", 500);
        logApiCall(req, error.status, Date.now() - startTime, { errorCode: "INTERNAL_ERROR" });
        return res.status(error.status).json(error.body);
      }

      // Create the note with the case manager name prefixed
      const formattedNoteText = `[${caseManagerName.trim()}] ${noteText.trim()}`;
      
      const note = await storage.createRedeterminationReviewNote({
        reviewId,
        authorUserId: apiKeyUserId,
        authorType: "state_admin",
        noteText: formattedNoteText,
        isInternal: Boolean(isInternal),
      });

      logApiCall(req, 201, Date.now() - startTime, { enrolleeId: review.userId });
      res.status(201).json(wrapExternalResponse({
        noteId: note.id,
        reviewId,
        content: formattedNoteText,
        author: caseManagerName.trim(),
        isInternal: Boolean(isInternal),
        createdAt: note.createdAt ? new Date(note.createdAt).toISOString() : new Date().toISOString(),
        message: "Note added successfully",
      }, state));
    } catch (error) {
      console.error("External API - Add review note error:", error);
      const err = wrapExternalError("INTERNAL_ERROR", "Failed to add note", 500);
      logApiCall(req, err.status, Date.now() - startTime, { errorCode: "INTERNAL_ERROR" });
      res.status(err.status).json(err.body);
    }
  });

  // =============================================
  // ADMIN ENDPOINTS
  // =============================================

  app.post("/api/admin/api-keys", requireHybridAuth, async (req: Request, res: Response) => {
    try {
      const user = (req as any).authenticatedUser;
      if (!user || (user.userRole !== "admin" && user.userRole !== "state_portal")) {
        return res.status(403).json({ message: "Admin access required" });
      }

      const { name, state, scopes, expiresAt, rateLimitPerMinute } = req.body;

      if (!name || !state) {
        return res.status(400).json({ message: "name and state are required" });
      }

      const result = await apiKeyStorage.createApiKey({
        name,
        state,
        scopes: scopes || ["enrollees:read", "activities:read"],
        expiresAt: expiresAt || null,
        rateLimitPerMinute: rateLimitPerMinute || 60,
        createdBy: user.id,
        isActive: true,
      });

      res.json({
        apiKey: {
          id: result.apiKey.id,
          name: result.apiKey.name,
          state: result.apiKey.state,
          keyPrefix: result.apiKey.keyPrefix,
          scopes: result.apiKey.scopes,
          expiresAt: result.apiKey.expiresAt,
          createdAt: result.apiKey.createdAt,
        },
        plaintextKey: result.plaintextKey,
        warning: "This is the only time you will see this key. Store it securely.",
      });
    } catch (error) {
      console.error("Create API key error:", error);
      res.status(500).json({ message: "Failed to create API key" });
    }
  });

  app.get("/api/admin/api-keys", requireHybridAuth, async (req: Request, res: Response) => {
    try {
      const user = (req as any).authenticatedUser;
      if (!user || (user.userRole !== "admin" && user.userRole !== "state_portal")) {
        return res.status(403).json({ message: "Admin access required" });
      }

      const keys = await apiKeyStorage.getAllApiKeys();
      
      const sanitizedKeys = keys.map(key => ({
        id: key.id,
        name: key.name,
        keyPrefix: key.keyPrefix,
        state: key.state,
        scopes: key.scopes,
        isActive: key.isActive,
        expiresAt: key.expiresAt,
        lastUsedAt: key.lastUsedAt,
        usageCount: key.usageCount,
        rateLimitPerMinute: key.rateLimitPerMinute,
        createdAt: key.createdAt,
        revokedAt: key.revokedAt,
      }));

      res.json(sanitizedKeys);
    } catch (error) {
      console.error("List API keys error:", error);
      res.status(500).json({ message: "Failed to list API keys" });
    }
  });

  app.post("/api/admin/api-keys/:id/revoke", requireHybridAuth, async (req: Request, res: Response) => {
    try {
      const user = (req as any).authenticatedUser;
      if (!user || (user.userRole !== "admin" && user.userRole !== "state_portal")) {
        return res.status(403).json({ message: "Admin access required" });
      }

      const { id } = req.params;
      const { reason } = req.body;

      const revokedKey = await apiKeyStorage.revokeApiKey(id, user.id, reason);
      
      if (!revokedKey) {
        return res.status(404).json({ message: "API key not found" });
      }

      res.json({
        id: revokedKey.id,
        name: revokedKey.name,
        isActive: revokedKey.isActive,
        revokedAt: revokedKey.revokedAt,
        message: "API key has been revoked",
      });
    } catch (error) {
      console.error("Revoke API key error:", error);
      res.status(500).json({ message: "Failed to revoke API key" });
    }
  });

  app.delete("/api/admin/api-keys/:id", requireHybridAuth, async (req: Request, res: Response) => {
    try {
      const user = (req as any).authenticatedUser;
      if (!user || user.userRole !== "admin") {
        return res.status(403).json({ message: "Admin access required" });
      }

      const { id } = req.params;
      const deleted = await apiKeyStorage.deleteApiKey(id);
      
      if (!deleted) {
        return res.status(404).json({ message: "API key not found" });
      }

      res.json({ message: "API key deleted successfully" });
    } catch (error) {
      console.error("Delete API key error:", error);
      res.status(500).json({ message: "Failed to delete API key" });
    }
  });

  app.get("/api/admin/api-keys/call-logs", requireHybridAuth, async (req: Request, res: Response) => {
    try {
      const user = (req as any).authenticatedUser;
      if (!user || (user.userRole !== "admin" && user.userRole !== "state_portal")) {
        return res.status(403).json({ message: "Admin access required" });
      }

      const { apiKeyId, state, startDate, endDate, limit = "100" } = req.query;
      
      const filters: { apiKeyId?: string; state?: string; startDate?: Date; endDate?: Date; limit?: number } = {
        limit: Math.min(parseInt(limit as string, 10) || 100, 500),
      };

      if (apiKeyId && typeof apiKeyId === "string") {
        filters.apiKeyId = apiKeyId;
      }

      const userAssignedState = await caseManagerStorage.getCaseManagerState(user.id);
      if (user.userRole === "state_portal" && userAssignedState) {
        filters.state = userAssignedState;
      } else if (state && typeof state === "string") {
        filters.state = state;
      }

      if (startDate && typeof startDate === "string") {
        filters.startDate = new Date(startDate);
      }
      if (endDate && typeof endDate === "string") {
        filters.endDate = new Date(endDate);
      }

      const logs = await apiKeyStorage.getApiCallLogs(filters);

      res.json({
        logs,
        total: logs.length,
        filters: {
          apiKeyId: filters.apiKeyId || null,
          state: filters.state || null,
          startDate: filters.startDate?.toISOString() || null,
          endDate: filters.endDate?.toISOString() || null,
          limit: filters.limit,
        },
      });
    } catch (error) {
      console.error("Get API call logs error:", error);
      res.status(500).json({ message: "Failed to fetch API call logs" });
    }
  });

  // ==================== CREATE ENDPOINTS ====================
  
  // POST /api/v1/external/enrollees - Create a new enrollee
  app.post("/api/v1/external/enrollees", externalApiAuth(["enrollees:write"]), async (req: Request, res: Response) => {
    const startTime = Date.now();
    try {
      const state = req.apiKeyState;
      if (!state) {
        const error = wrapExternalError("INTERNAL_ERROR", "State not determined from API key", 500);
        logApiCall(req, error.status, Date.now() - startTime, { errorCode: "INTERNAL_ERROR", errorMessage: "State not determined" });
        return res.status(error.status).json(error.body);
      }

      const {
        medicaidId,
        medicaidState,
        email,
        firstName,
        lastName,
        username,
        birthdate,
        cellNumber,
        address,
        city,
        state: addressState,
        zipCode,
        preferredLanguage,
        timezone,
        medicaidStartDate,
        medicaidEnrolledThroughDate,
      } = req.body;

      // Validate required fields
      if (!medicaidId || !medicaidState || !email || !firstName || !lastName) {
        const error = wrapExternalError(
          "VALIDATION_ERROR",
          "Missing required fields: medicaidId, medicaidState, email, firstName, lastName are required",
          400
        );
        logApiCall(req, error.status, Date.now() - startTime, { errorCode: "VALIDATION_ERROR" });
        return res.status(error.status).json(error.body);
      }

      // Verify state matches API key authorization
      if (medicaidState.toUpperCase() !== state) {
        const error = wrapExternalError(
          "AUTHORIZATION_ERROR",
          `API key is authorized for state ${state}, but enrollee is for state ${medicaidState}`,
          403
        );
        logApiCall(req, error.status, Date.now() - startTime, { errorCode: "AUTHORIZATION_ERROR" });
        return res.status(error.status).json(error.body);
      }

      // Get the service user linked to this API key for audit tracking
      const apiKey = req.apiKey;
      const performedByUser = apiKey?.userId 
        ? await storage.getUser(apiKey.userId)
        : { id: 'api-key-' + apiKey?.id, userRole: 'api_service', timezone: 'America/New_York' };

      if (!performedByUser) {
        const error = wrapExternalError("INTERNAL_ERROR", "Service user not found for API key", 500);
        logApiCall(req, error.status, Date.now() - startTime, { errorCode: "INTERNAL_ERROR" });
        return res.status(error.status).json(error.body);
      }

      // Build the row in batch import format
      const row: Record<string, any> = {
        medicaidId,
        medicaidState: medicaidState.toUpperCase(),
        email,
        firstName,
        lastName,
      };
      if (username) row.username = username;
      if (birthdate) row.birthdate = birthdate;
      if (cellNumber) row.cellNumber = cellNumber;
      if (address) row.address = address;
      if (city) row.city = city;
      if (addressState) row.state = addressState;
      if (zipCode) row.zipCode = zipCode;
      if (preferredLanguage) row.preferredLanguage = preferredLanguage;
      if (timezone) row.timezone = timezone;
      if (medicaidStartDate) row.medicaidStartDate = medicaidStartDate;
      if (medicaidEnrolledThroughDate) row.medicaidEnrolledThroughDate = medicaidEnrolledThroughDate;

      // Column mapping - maps request field names to import function expected names
      const columnMapping: Record<string, string> = {
        medicaidId: 'medicaidId',
        medicaidState: 'medicaidState',
        email: 'email',
        firstName: 'firstName',
        lastName: 'lastName',
        username: 'username',
        birthdate: 'birthdate',
        cellNumber: 'cellNumber',
        address: 'address',
        city: 'city',
        state: 'state',
        zipCode: 'zipCode',
        preferredLanguage: 'preferredLanguage',
        timezone: 'timezone',
        medicaidStartDate: 'medicaidStartDate',
        medicaidEnrolledThroughDate: 'medicaidEnrolledThroughDate',
      };

      // Call the existing import function
      const { importEnrollees } = await import('../batch-import');
      const result = await importEnrollees(storage, [row], columnMapping, performedByUser);

      if (result.errorCount > 0) {
        const errorMessage = result.importReport[0]?.message || "Failed to create enrollee";
        const error = wrapExternalError("VALIDATION_ERROR", errorMessage, 400);
        logApiCall(req, error.status, Date.now() - startTime, { errorCode: "VALIDATION_ERROR", errorMessage });
        return res.status(error.status).json(error.body);
      }

      const report = result.importReport[0];
      logApiCall(req, 201, Date.now() - startTime, { enrolleeId: medicaidId });
      
      res.status(201).json(wrapExternalResponse({
        message: report?.message || "Enrollee created successfully",
        status: report?.status || "added",
        enrollee: {
          medicaidId,
          medicaidState: medicaidState.toUpperCase(),
          email,
          firstName,
          lastName,
        }
      }, state));
    } catch (error: any) {
      console.error("External API - Create enrollee error:", error);
      const err = wrapExternalError("INTERNAL_ERROR", "Failed to create enrollee", 500);
      logApiCall(req, err.status, Date.now() - startTime, { errorCode: "INTERNAL_ERROR", errorMessage: error.message });
      res.status(err.status).json(err.body);
    }
  });

  // POST /api/v1/external/activities - Create a new activity
  app.post("/api/v1/external/activities", externalApiAuth(["activities:write"]), async (req: Request, res: Response) => {
    const startTime = Date.now();
    try {
      const state = req.apiKeyState;
      if (!state) {
        const error = wrapExternalError("INTERNAL_ERROR", "State not determined from API key", 500);
        logApiCall(req, error.status, Date.now() - startTime, { errorCode: "INTERNAL_ERROR", errorMessage: "State not determined" });
        return res.status(error.status).json(error.body);
      }

      const {
        enrolleeId,
        medicaidId,
        email,
        username,
        activityType,
        hours,
        description,
        activityDate,
        activityEndDate,
        source,
        organizationName,
        organizationType,
        organizationAddress,
        organizationPhone,
        recipientName,
        supervisorName,
        supervisorPhone,
        supervisorEmail,
        positionTitle,
        payRate,
      } = req.body;

      // Need at least one enrollee identifier
      if (!enrolleeId && !medicaidId && !email && !username) {
        const error = wrapExternalError(
          "VALIDATION_ERROR",
          "Missing enrollee identifier: provide enrolleeId, medicaidId, email, or username",
          400
        );
        logApiCall(req, error.status, Date.now() - startTime, { errorCode: "VALIDATION_ERROR" });
        return res.status(error.status).json(error.body);
      }

      // Validate required activity fields
      if (!activityType || hours === undefined || !activityDate) {
        const error = wrapExternalError(
          "VALIDATION_ERROR",
          "Missing required fields: activityType, hours, and activityDate are required",
          400
        );
        logApiCall(req, error.status, Date.now() - startTime, { errorCode: "VALIDATION_ERROR" });
        return res.status(error.status).json(error.body);
      }

      // Pre-validate enrollee exists and belongs to the authorized state
      let enrollee = null;
      if (enrolleeId) {
        enrollee = await storage.getUser(enrolleeId);
      }
      if (!enrollee && username) {
        enrollee = await storage.getUserByUsername(username);
      }
      if (!enrollee && email) {
        enrollee = await storage.getUserByEmail(email);
      }
      if (!enrollee && medicaidId) {
        const allUsers = await storage.getAllUsers();
        enrollee = allUsers.find((u: any) => u.medicaidId === medicaidId);
      }

      if (!enrollee) {
        const error = wrapExternalError(
          "NOT_FOUND",
          `Enrollee not found with provided identifier`,
          404
        );
        logApiCall(req, error.status, Date.now() - startTime, { errorCode: "NOT_FOUND" });
        return res.status(error.status).json(error.body);
      }

      const enrolleeSpecificData = await getEnrolleeDataByUserId(enrollee.id);
      if (enrolleeSpecificData?.medicaidState !== state) {
        const error = wrapExternalError(
          "AUTHORIZATION_ERROR",
          `API key is authorized for state ${state}, but enrollee belongs to state ${enrolleeSpecificData?.medicaidState}`,
          403
        );
        logApiCall(req, error.status, Date.now() - startTime, { errorCode: "AUTHORIZATION_ERROR" });
        return res.status(error.status).json(error.body);
      }

      // Get the service user for audit tracking
      const apiKey = req.apiKey;
      const performedByUserId = apiKey?.userId || 'api-key-' + apiKey?.id;

      // Build the row in batch import format - use enrollee's username for lookup
      const row: Record<string, any> = {
        type: activityType,
        hours: hours,
        activity_date: activityDate,
        description: description || '',
        username: enrollee.username, // Use validated enrollee's username
      };
      
      // Add optional fields
      if (activityEndDate) row.activity_end_date = activityEndDate;
      if (source) row.source = source;
      if (organizationName) row.organizationName = organizationName;
      if (organizationType) row.organizationType = organizationType;
      if (organizationAddress) row.organizationAddress = organizationAddress;
      if (organizationPhone) row.organizationPhone = organizationPhone;
      if (recipientName) row.recipientName = recipientName;
      if (supervisorName) row.supervisorName = supervisorName;
      if (supervisorPhone) row.supervisorPhone = supervisorPhone;
      if (supervisorEmail) row.supervisorEmail = supervisorEmail;
      if (positionTitle) row.positionTitle = positionTitle;
      if (payRate !== undefined) row.payRate = payRate;

      // Column mapping
      const columnMapping: Record<string, string> = {
        type: 'type',
        hours: 'hours',
        activity_date: 'activity_date',
        activity_end_date: 'activity_end_date',
        description: 'description',
        source: 'source',
        username: 'username',
        email: 'email',
        medicaid_id: 'medicaid_id',
        organizationName: 'organizationName',
        organizationType: 'organizationType',
        organizationAddress: 'organizationAddress',
        organizationPhone: 'organizationPhone',
        recipientName: 'recipientName',
        supervisorName: 'supervisorName',
        supervisorPhone: 'supervisorPhone',
        supervisorEmail: 'supervisorEmail',
        positionTitle: 'positionTitle',
        payRate: 'payRate',
      };

      // Call the existing import function
      const { importActivities } = await import('../batch-import');
      const result = await importActivities(storage, [row], columnMapping, performedByUserId, state);

      if (result.errorCount > 0) {
        const errorMessage = result.importReport[0]?.message || "Failed to create activity";
        const error = wrapExternalError("VALIDATION_ERROR", errorMessage, 400);
        logApiCall(req, error.status, Date.now() - startTime, { errorCode: "VALIDATION_ERROR", errorMessage });
        return res.status(error.status).json(error.body);
      }

      const report = result.importReport[0];
      const activityId = result.importedActivityIds?.[0];
      
      logApiCall(req, 201, Date.now() - startTime, { activityId });
      
      res.status(201).json(wrapExternalResponse({
        message: report?.message || "Activity created successfully",
        status: report?.status || "added",
        activityId,
        activity: {
          activityType,
          hours,
          activityDate,
          description: description || '',
        }
      }, state));
    } catch (error: any) {
      console.error("External API - Create activity error:", error);
      const err = wrapExternalError("INTERNAL_ERROR", "Failed to create activity", 500);
      logApiCall(req, err.status, Date.now() - startTime, { errorCode: "INTERNAL_ERROR", errorMessage: error.message });
      res.status(err.status).json(err.body);
    }
  });

  // POST /api/v1/external/exemptions - Create a new exemption
  app.post("/api/v1/external/exemptions", externalApiAuth(["exemptions:write"]), async (req: Request, res: Response) => {
    const startTime = Date.now();
    try {
      const state = req.apiKeyState;
      if (!state) {
        const error = wrapExternalError("INTERNAL_ERROR", "State not determined from API key", 500);
        logApiCall(req, error.status, Date.now() - startTime, { errorCode: "INTERNAL_ERROR", errorMessage: "State not determined" });
        return res.status(error.status).json(error.body);
      }

      const {
        enrolleeId,
        medicaidId,
        email,
        username,
        exemptionType,
        exemptionName,
        exemptionAbbreviation,
        effectiveDate,
        expirationDate,
        isPermanent,
        status,
        applicationNotes,
      } = req.body;

      // Need at least one enrollee identifier
      if (!enrolleeId && !medicaidId && !email && !username) {
        const error = wrapExternalError(
          "VALIDATION_ERROR",
          "Missing enrollee identifier: provide enrolleeId, medicaidId, email, or username",
          400
        );
        logApiCall(req, error.status, Date.now() - startTime, { errorCode: "VALIDATION_ERROR" });
        return res.status(error.status).json(error.body);
      }

      // Need exemption identifier
      const exemptionIdentifier = exemptionType || exemptionName || exemptionAbbreviation;
      if (!exemptionIdentifier) {
        const error = wrapExternalError(
          "VALIDATION_ERROR",
          "Missing exemption identifier: provide exemptionType, exemptionName, or exemptionAbbreviation",
          400
        );
        logApiCall(req, error.status, Date.now() - startTime, { errorCode: "VALIDATION_ERROR" });
        return res.status(error.status).json(error.body);
      }

      // Pre-validate enrollee exists and belongs to the authorized state
      let enrollee = null;
      if (enrolleeId) {
        enrollee = await storage.getUser(enrolleeId);
      }
      if (!enrollee && username) {
        enrollee = await storage.getUserByUsername(username);
      }
      if (!enrollee && email) {
        enrollee = await storage.getUserByEmail(email);
      }
      if (!enrollee && medicaidId) {
        const allUsers = await storage.getAllUsers();
        enrollee = allUsers.find((u: any) => u.medicaidId === medicaidId);
      }

      if (!enrollee) {
        const error = wrapExternalError(
          "NOT_FOUND",
          `Enrollee not found with provided identifier`,
          404
        );
        logApiCall(req, error.status, Date.now() - startTime, { errorCode: "NOT_FOUND" });
        return res.status(error.status).json(error.body);
      }

      const enrolleeSpecificData = await getEnrolleeDataByUserId(enrollee.id);
      if (enrolleeSpecificData?.medicaidState !== state) {
        const error = wrapExternalError(
          "AUTHORIZATION_ERROR",
          `API key is authorized for state ${state}, but enrollee belongs to state ${enrolleeSpecificData?.medicaidState}`,
          403
        );
        logApiCall(req, error.status, Date.now() - startTime, { errorCode: "AUTHORIZATION_ERROR" });
        return res.status(error.status).json(error.body);
      }

      // Get the service user for audit tracking
      const apiKey = req.apiKey;
      const performedByUserId = apiKey?.userId || 'api-key-' + apiKey?.id;

      // Build the row in batch import format - use enrollee's username for lookup
      const row: Record<string, any> = {
        username: enrollee.username, // Use validated enrollee's username
      };
      
      // Add exemption identifier
      if (exemptionName) row.exemptionName = exemptionName;
      else if (exemptionType) row.exemptionName = exemptionType;
      else if (exemptionAbbreviation) row.exemptionAbbreviation = exemptionAbbreviation;
      
      // Add optional fields
      if (effectiveDate) row.effectiveDate = effectiveDate;
      if (expirationDate) row.expirationDate = expirationDate;
      if (isPermanent !== undefined) row.isPermanent = isPermanent ? 'yes' : 'no';
      if (status) row.status = status;
      if (applicationNotes) row.applicationNotes = applicationNotes;

      // Column mapping
      const columnMapping: Record<string, string> = {
        username: 'username',
        email: 'email',
        medicaid_id: 'medicaid_id',
        exemptionName: 'exemptionName',
        exemptionAbbreviation: 'exemptionAbbreviation',
        effectiveDate: 'effectiveDate',
        expirationDate: 'expirationDate',
        isPermanent: 'isPermanent',
        status: 'status',
        applicationNotes: 'applicationNotes',
      };

      // Call the existing import function
      const { importExemptions } = await import('../batch-import');
      const result = await importExemptions(storage, [row], columnMapping, performedByUserId, state);

      if (result.errorCount > 0) {
        const errorMessage = result.importReport[0]?.message || "Failed to create exemption";
        const error = wrapExternalError("VALIDATION_ERROR", errorMessage, 400);
        logApiCall(req, error.status, Date.now() - startTime, { errorCode: "VALIDATION_ERROR", errorMessage });
        return res.status(error.status).json(error.body);
      }

      const report = result.importReport[0];
      
      logApiCall(req, 201, Date.now() - startTime);
      
      res.status(201).json(wrapExternalResponse({
        message: report?.message || "Exemption created successfully",
        status: report?.status || "added",
        exemption: {
          exemptionType: exemptionIdentifier,
          effectiveDate,
          expirationDate,
          isPermanent: isPermanent || false,
          status: status || 'approved',
        }
      }, state));
    } catch (error: any) {
      console.error("External API - Create exemption error:", error);
      const err = wrapExternalError("INTERNAL_ERROR", "Failed to create exemption", 500);
      logApiCall(req, err.status, Date.now() - startTime, { errorCode: "INTERNAL_ERROR", errorMessage: error.message });
      res.status(err.status).json(err.body);
    }
  });

  // ============================================================
  // EXEMPTIONS REVIEW APIs
  // ============================================================

  // GET /api/v1/external/exemptions - List exemptions with filters
  app.get("/api/v1/external/exemptions", externalApiAuth(["exemptions:read"]), async (req: Request, res: Response) => {
    const startTime = Date.now();
    try {
      const state = req.apiKeyState;
      if (!state) {
        const error = wrapExternalError("INTERNAL_ERROR", "State not determined from API key", 500);
        logApiCall(req, error.status, Date.now() - startTime, { errorCode: "INTERNAL_ERROR" });
        return res.status(error.status).json(error.body);
      }

      const { status, enrolleeId, search, page = "1", limit = "50" } = req.query;

      // Get all exemptions with user info
      const allExemptions = await storage.getAllUserExemptions();

      // Filter by state - only include exemptions for enrollees in the API key's state
      let filteredExemptions = [];
      for (const exemption of allExemptions) {
        if (exemption.userId) {
          const user = await storage.getUser(exemption.userId);
          const enrolleeData = await getEnrolleeDataByUserId(exemption.userId);
          if (user && enrolleeData?.medicaidState === state) {
            filteredExemptions.push({ ...exemption, medicaidState: enrolleeData.medicaidState, medicaidId: enrolleeData.medicaidId });
          }
        }
      }

      // Apply additional filters
      if (status && status !== 'all') {
        filteredExemptions = filteredExemptions.filter((e: any) => e.status === status);
      }
      if (enrolleeId) {
        filteredExemptions = filteredExemptions.filter((e: any) => e.userId === enrolleeId);
      }
      if (search) {
        const searchLower = String(search).toLowerCase();
        filteredExemptions = filteredExemptions.filter((e: any) => 
          (e.username && e.username.toLowerCase().includes(searchLower)) ||
          (e.firstName && e.firstName.toLowerCase().includes(searchLower)) ||
          (e.lastName && e.lastName.toLowerCase().includes(searchLower)) ||
          (e.medicaidId && e.medicaidId.toLowerCase().includes(searchLower)) ||
          (e.medicaidExemptionName && e.medicaidExemptionName.toLowerCase().includes(searchLower))
        );
      }

      // Pagination
      const pageNum = Math.max(1, parseInt(String(page), 10) || 1);
      const limitNum = Math.min(250, Math.max(1, parseInt(String(limit), 10) || 50));
      const total = filteredExemptions.length;
      const totalPages = Math.ceil(total / limitNum);
      const offset = (pageNum - 1) * limitNum;
      const paginatedExemptions = filteredExemptions.slice(offset, offset + limitNum);

      const formattedExemptions = paginatedExemptions.map((e: any) => ({
        id: e.id,
        enrolleeId: e.userId,
        enrolleeName: `${e.firstName || ''} ${e.lastName || ''}`.trim() || e.username,
        username: e.username,
        medicaidId: e.medicaidId,
        exemption: {
          id: e.medicaidExemptionId,
          name: e.medicaidExemptionName,
          allowsPermanent: e.allowsPermanent,
        },
        status: e.status,
        effectiveDate: e.effectiveDate ? new Date(e.effectiveDate).toISOString().split('T')[0] : null,
        expirationDate: e.expirationDate ? new Date(e.expirationDate).toISOString().split('T')[0] : null,
        isPermanent: e.isPermanent || false,
        requestDate: e.requestDate ? new Date(e.requestDate).toISOString().split('T')[0] : null,
        applicationNotes: e.applicationNotes,
      }));

      logApiCall(req, 200, Date.now() - startTime, { count: formattedExemptions.length });

      res.json(wrapExternalResponse({
        exemptions: formattedExemptions,
        pagination: { page: pageNum, limit: limitNum, total, totalPages }
      }, state));
    } catch (error: any) {
      console.error("External API - List exemptions error:", error);
      const err = wrapExternalError("INTERNAL_ERROR", "Failed to fetch exemptions", 500);
      logApiCall(req, err.status, Date.now() - startTime, { errorCode: "INTERNAL_ERROR", errorMessage: error.message });
      res.status(err.status).json(err.body);
    }
  });

  // GET /api/v1/external/exemptions/:id - Get exemption details
  app.get("/api/v1/external/exemptions/:id", externalApiAuth(["exemptions:read"]), async (req: Request, res: Response) => {
    const startTime = Date.now();
    try {
      const state = req.apiKeyState;
      if (!state) {
        const error = wrapExternalError("INTERNAL_ERROR", "State not determined from API key", 500);
        logApiCall(req, error.status, Date.now() - startTime, { errorCode: "INTERNAL_ERROR" });
        return res.status(error.status).json(error.body);
      }

      const { id } = req.params;
      const exemption = await storage.getExemptionById(id);

      if (!exemption) {
        const error = wrapExternalError("RESOURCE_NOT_FOUND", "Exemption not found", 404);
        logApiCall(req, error.status, Date.now() - startTime, { errorCode: "RESOURCE_NOT_FOUND" });
        return res.status(error.status).json(error.body);
      }

      // Verify enrollee belongs to API key's state
      const enrollee = await storage.getUser(exemption.userId);
      const enrolleeSpecificData = await getEnrolleeDataByUserId(enrollee?.id || '');
      if (!enrollee || enrolleeSpecificData?.medicaidState !== state) {
        const error = wrapExternalError("AUTHORIZATION_ERROR", "Exemption not found in your authorized state", 403);
        logApiCall(req, error.status, Date.now() - startTime, { errorCode: "AUTHORIZATION_ERROR" });
        return res.status(error.status).json(error.body);
      }

      // Get notes and attachments
      const notes = await storage.getExemptionNotes(id);
      const attachments = await storage.getExemptionAttachments(id);

      logApiCall(req, 200, Date.now() - startTime, { exemptionId: id });

      res.json(wrapExternalResponse({
        id: exemption.id,
        enrolleeId: exemption.userId,
        enrolleeName: `${enrollee.firstName || ''} ${enrollee.lastName || ''}`.trim() || enrollee.username,
        username: enrollee.username,
        medicaidId: enrolleeSpecificData?.medicaidId,
        exemption: {
          id: exemption.medicaidExemptionId,
          name: exemption.exemptionName,
        },
        status: exemption.status,
        effectiveDate: exemption.effectiveDate ? new Date(exemption.effectiveDate).toISOString().split('T')[0] : null,
        expirationDate: exemption.expirationDate ? new Date(exemption.expirationDate).toISOString().split('T')[0] : null,
        isPermanent: exemption.isPermanent || false,
        requestDate: exemption.requestDate ? new Date(exemption.requestDate).toISOString().split('T')[0] : null,
        approvalDate: exemption.approvalDate ? new Date(exemption.approvalDate).toISOString().split('T')[0] : null,
        applicationNotes: exemption.applicationNotes,
        denialReason: exemption.denialReason,
        notes: notes.map((n: any) => ({
          id: n.id,
          text: n.noteText,
          author: n.authorUsername || 'Unknown',
          authorType: n.authorType,
          isInternal: n.isInternal,
          createdAt: n.createdAt ? new Date(n.createdAt).toISOString() : null,
        })),
        attachments: attachments.map((a: any) => ({
          id: a.id,
          fileName: a.originalName || a.fileName,
          fileSize: a.fileSize,
          fileType: a.fileType,
          uploadedAt: a.createdAt ? new Date(a.createdAt).toISOString() : null,
        })),
      }, state));
    } catch (error: any) {
      console.error("External API - Get exemption detail error:", error);
      const err = wrapExternalError("INTERNAL_ERROR", "Failed to fetch exemption details", 500);
      logApiCall(req, err.status, Date.now() - startTime, { errorCode: "INTERNAL_ERROR", errorMessage: error.message });
      res.status(err.status).json(err.body);
    }
  });

  // PATCH /api/v1/external/exemptions/:id - Update exemption status
  app.patch("/api/v1/external/exemptions/:id", externalApiAuth(["exemptions:write"]), async (req: Request, res: Response) => {
    const startTime = Date.now();
    try {
      const state = req.apiKeyState;
      if (!state) {
        const error = wrapExternalError("INTERNAL_ERROR", "State not determined from API key", 500);
        logApiCall(req, error.status, Date.now() - startTime, { errorCode: "INTERNAL_ERROR" });
        return res.status(error.status).json(error.body);
      }

      const { id } = req.params;
      const { status, effectiveDate, expirationDate, isPermanent, denialReason, note, caseManagerName } = req.body;

      const exemption = await storage.getExemptionById(id);
      if (!exemption) {
        const error = wrapExternalError("RESOURCE_NOT_FOUND", "Exemption not found", 404);
        logApiCall(req, error.status, Date.now() - startTime, { errorCode: "RESOURCE_NOT_FOUND" });
        return res.status(error.status).json(error.body);
      }

      // Verify enrollee belongs to API key's state
      const enrollee = await storage.getUser(exemption.userId);
      const enrolleeSpecificData = await getEnrolleeDataByUserId(enrollee?.id || '');
      if (!enrollee || enrolleeSpecificData?.medicaidState !== state) {
        const error = wrapExternalError("AUTHORIZATION_ERROR", "Exemption not found in your authorized state", 403);
        logApiCall(req, error.status, Date.now() - startTime, { errorCode: "AUTHORIZATION_ERROR" });
        return res.status(error.status).json(error.body);
      }

      // Build updates
      const updates: any = {};
      if (status) {
        updates.status = status;
        if (status === 'approved') {
          updates.approvalDate = new Date();
        }
        updates.reviewedDate = new Date();
      }
      if (effectiveDate) updates.effectiveDate = new Date(effectiveDate);
      if (expirationDate) updates.expirationDate = new Date(expirationDate);
      if (isPermanent !== undefined) updates.isPermanent = isPermanent;
      if (denialReason) updates.denialReason = denialReason;

      const updated = await storage.updateUserExemptionHistory(id, updates);

      // Add a note if provided
      if (note && caseManagerName) {
        await storage.createExemptionNote({
          exemptionId: id,
          authorType: 'state_admin',
          noteText: `[${caseManagerName}] ${note}`,
          isInternal: true,
        });
      }

      logApiCall(req, 200, Date.now() - startTime, { exemptionId: id, newStatus: status });

      res.json(wrapExternalResponse({
        message: "Exemption updated successfully",
        exemption: {
          id: updated?.id,
          status: updated?.status,
          effectiveDate: updated?.effectiveDate ? new Date(updated.effectiveDate).toISOString().split('T')[0] : null,
          expirationDate: updated?.expirationDate ? new Date(updated.expirationDate).toISOString().split('T')[0] : null,
          isPermanent: updated?.isPermanent,
        }
      }, state));
    } catch (error: any) {
      console.error("External API - Update exemption error:", error);
      const err = wrapExternalError("INTERNAL_ERROR", "Failed to update exemption", 500);
      logApiCall(req, err.status, Date.now() - startTime, { errorCode: "INTERNAL_ERROR", errorMessage: error.message });
      res.status(err.status).json(err.body);
    }
  });

  // GET /api/v1/external/exemptions/:id/notes - List exemption notes
  app.get("/api/v1/external/exemptions/:id/notes", externalApiAuth(["exemptions:read"]), async (req: Request, res: Response) => {
    const startTime = Date.now();
    try {
      const state = req.apiKeyState;
      if (!state) {
        const error = wrapExternalError("INTERNAL_ERROR", "State not determined from API key", 500);
        logApiCall(req, error.status, Date.now() - startTime, { errorCode: "INTERNAL_ERROR" });
        return res.status(error.status).json(error.body);
      }

      const { id } = req.params;
      const exemption = await storage.getExemptionById(id);

      if (!exemption) {
        const error = wrapExternalError("RESOURCE_NOT_FOUND", "Exemption not found", 404);
        logApiCall(req, error.status, Date.now() - startTime, { errorCode: "RESOURCE_NOT_FOUND" });
        return res.status(error.status).json(error.body);
      }

      // Verify enrollee belongs to API key's state
      const enrollee = await storage.getUser(exemption.userId);
      const enrolleeSpecificData = await getEnrolleeDataByUserId(enrollee?.id || '');
      if (!enrollee || enrolleeSpecificData?.medicaidState !== state) {
        const error = wrapExternalError("AUTHORIZATION_ERROR", "Exemption not found in your authorized state", 403);
        logApiCall(req, error.status, Date.now() - startTime, { errorCode: "AUTHORIZATION_ERROR" });
        return res.status(error.status).json(error.body);
      }

      const notes = await storage.getExemptionNotes(id);

      logApiCall(req, 200, Date.now() - startTime, { exemptionId: id, count: notes.length });

      res.json(wrapExternalResponse({
        notes: notes.map((n: any) => ({
          id: n.id,
          text: n.noteText,
          author: n.authorUsername || 'Unknown',
          authorType: n.authorType,
          isInternal: n.isInternal,
          createdAt: n.createdAt ? new Date(n.createdAt).toISOString() : null,
        }))
      }, state));
    } catch (error: any) {
      console.error("External API - List exemption notes error:", error);
      const err = wrapExternalError("INTERNAL_ERROR", "Failed to fetch exemption notes", 500);
      logApiCall(req, err.status, Date.now() - startTime, { errorCode: "INTERNAL_ERROR", errorMessage: error.message });
      res.status(err.status).json(err.body);
    }
  });

  // POST /api/v1/external/exemptions/:id/notes - Add exemption note
  app.post("/api/v1/external/exemptions/:id/notes", externalApiAuth(["exemptions:write"]), async (req: Request, res: Response) => {
    const startTime = Date.now();
    try {
      const state = req.apiKeyState;
      if (!state) {
        const error = wrapExternalError("INTERNAL_ERROR", "State not determined from API key", 500);
        logApiCall(req, error.status, Date.now() - startTime, { errorCode: "INTERNAL_ERROR" });
        return res.status(error.status).json(error.body);
      }

      const { id } = req.params;
      const { noteText, caseManagerName, isInternal = true } = req.body;

      if (!noteText) {
        const error = wrapExternalError("VALIDATION_ERROR", "noteText is required", 400);
        logApiCall(req, error.status, Date.now() - startTime, { errorCode: "VALIDATION_ERROR" });
        return res.status(error.status).json(error.body);
      }

      const exemption = await storage.getExemptionById(id);
      if (!exemption) {
        const error = wrapExternalError("RESOURCE_NOT_FOUND", "Exemption not found", 404);
        logApiCall(req, error.status, Date.now() - startTime, { errorCode: "RESOURCE_NOT_FOUND" });
        return res.status(error.status).json(error.body);
      }

      // Verify enrollee belongs to API key's state
      const enrollee = await storage.getUser(exemption.userId);
      const enrolleeSpecificData = await getEnrolleeDataByUserId(enrollee?.id || '');
      if (!enrollee || enrolleeSpecificData?.medicaidState !== state) {
        const error = wrapExternalError("AUTHORIZATION_ERROR", "Exemption not found in your authorized state", 403);
        logApiCall(req, error.status, Date.now() - startTime, { errorCode: "AUTHORIZATION_ERROR" });
        return res.status(error.status).json(error.body);
      }

      const note = await storage.createExemptionNote({
        exemptionId: id,
        authorType: 'state_admin',
        noteText: caseManagerName ? `[${caseManagerName}] ${noteText}` : noteText,
        isInternal: isInternal,
      });

      logApiCall(req, 201, Date.now() - startTime, { exemptionId: id, noteId: note.id });

      res.status(201).json(wrapExternalResponse({
        message: "Note added successfully",
        note: {
          id: note.id,
          text: note.noteText,
          authorType: note.authorType,
          isInternal: note.isInternal,
          createdAt: note.createdAt ? new Date(note.createdAt).toISOString() : null,
        }
      }, state));
    } catch (error: any) {
      console.error("External API - Add exemption note error:", error);
      const err = wrapExternalError("INTERNAL_ERROR", "Failed to add note", 500);
      logApiCall(req, err.status, Date.now() - startTime, { errorCode: "INTERNAL_ERROR", errorMessage: error.message });
      res.status(err.status).json(err.body);
    }
  });

  // GET /api/v1/external/exemptions/:id/attachments - List exemption attachments
  app.get("/api/v1/external/exemptions/:id/attachments", externalApiAuth(["exemptions:read"]), async (req: Request, res: Response) => {
    const startTime = Date.now();
    try {
      const state = req.apiKeyState;
      if (!state) {
        const error = wrapExternalError("INTERNAL_ERROR", "State not determined from API key", 500);
        logApiCall(req, error.status, Date.now() - startTime, { errorCode: "INTERNAL_ERROR" });
        return res.status(error.status).json(error.body);
      }

      const { id } = req.params;
      const exemption = await storage.getExemptionById(id);

      if (!exemption) {
        const error = wrapExternalError("RESOURCE_NOT_FOUND", "Exemption not found", 404);
        logApiCall(req, error.status, Date.now() - startTime, { errorCode: "RESOURCE_NOT_FOUND" });
        return res.status(error.status).json(error.body);
      }

      // Verify enrollee belongs to API key's state
      const enrollee = await storage.getUser(exemption.userId);
      const enrolleeSpecificData = await getEnrolleeDataByUserId(enrollee?.id || '');
      if (!enrollee || enrolleeSpecificData?.medicaidState !== state) {
        const error = wrapExternalError("AUTHORIZATION_ERROR", "Exemption not found in your authorized state", 403);
        logApiCall(req, error.status, Date.now() - startTime, { errorCode: "AUTHORIZATION_ERROR" });
        return res.status(error.status).json(error.body);
      }

      const attachments = await storage.getExemptionAttachments(id);

      logApiCall(req, 200, Date.now() - startTime, { exemptionId: id, count: attachments.length });

      res.json(wrapExternalResponse({
        attachments: attachments.map((a: any) => ({
          id: a.id,
          fileName: a.originalName || a.fileName,
          fileSize: a.fileSize,
          fileType: a.fileType,
          description: a.description,
          uploadedAt: a.createdAt ? new Date(a.createdAt).toISOString() : null,
        }))
      }, state));
    } catch (error: any) {
      console.error("External API - List exemption attachments error:", error);
      const err = wrapExternalError("INTERNAL_ERROR", "Failed to fetch attachments", 500);
      logApiCall(req, err.status, Date.now() - startTime, { errorCode: "INTERNAL_ERROR", errorMessage: error.message });
      res.status(err.status).json(err.body);
    }
  });

  // DELETE /api/v1/external/exemptions/:id/attachments/:attachmentId - Delete exemption attachment
  app.delete("/api/v1/external/exemptions/:id/attachments/:attachmentId", externalApiAuth(["exemptions:write"]), async (req: Request, res: Response) => {
    const startTime = Date.now();
    try {
      const state = req.apiKeyState;
      if (!state) {
        const error = wrapExternalError("INTERNAL_ERROR", "State not determined from API key", 500);
        logApiCall(req, error.status, Date.now() - startTime, { errorCode: "INTERNAL_ERROR" });
        return res.status(error.status).json(error.body);
      }

      const { id, attachmentId } = req.params;
      const exemption = await storage.getExemptionById(id);

      if (!exemption) {
        const error = wrapExternalError("RESOURCE_NOT_FOUND", "Exemption not found", 404);
        logApiCall(req, error.status, Date.now() - startTime, { errorCode: "RESOURCE_NOT_FOUND" });
        return res.status(error.status).json(error.body);
      }

      // Verify enrollee belongs to API key's state
      const enrollee = await storage.getUser(exemption.userId);
      const enrolleeSpecificData = await getEnrolleeDataByUserId(enrollee?.id || '');
      if (!enrollee || enrolleeSpecificData?.medicaidState !== state) {
        const error = wrapExternalError("AUTHORIZATION_ERROR", "Exemption not found in your authorized state", 403);
        logApiCall(req, error.status, Date.now() - startTime, { errorCode: "AUTHORIZATION_ERROR" });
        return res.status(error.status).json(error.body);
      }

      const deleted = await storage.deleteExemptionAttachment(attachmentId);
      if (!deleted) {
        const error = wrapExternalError("RESOURCE_NOT_FOUND", "Attachment not found", 404);
        logApiCall(req, error.status, Date.now() - startTime, { errorCode: "RESOURCE_NOT_FOUND" });
        return res.status(error.status).json(error.body);
      }

      logApiCall(req, 200, Date.now() - startTime, { exemptionId: id, attachmentId });

      res.json(wrapExternalResponse({
        message: "Attachment deleted successfully"
      }, state));
    } catch (error: any) {
      console.error("External API - Delete exemption attachment error:", error);
      const err = wrapExternalError("INTERNAL_ERROR", "Failed to delete attachment", 500);
      logApiCall(req, err.status, Date.now() - startTime, { errorCode: "INTERNAL_ERROR", errorMessage: error.message });
      res.status(err.status).json(err.body);
    }
  });

  // ============================================================
  // REDETERMINATION ATTACHMENT APIs
  // ============================================================

  // GET /api/v1/external/redetermination-reviews/:id/attachments - List review attachments
  app.get("/api/v1/external/redetermination-reviews/:id/attachments", externalApiAuth(["enrollees:read"]), async (req: Request, res: Response) => {
    const startTime = Date.now();
    try {
      const state = req.apiKeyState;
      if (!state) {
        const error = wrapExternalError("INTERNAL_ERROR", "State not determined from API key", 500);
        logApiCall(req, error.status, Date.now() - startTime, { errorCode: "INTERNAL_ERROR" });
        return res.status(error.status).json(error.body);
      }

      const { id } = req.params;
      const review = await storage.getRedeterminationReviewById(id);

      if (!review) {
        const error = wrapExternalError("RESOURCE_NOT_FOUND", "Redetermination review not found", 404);
        logApiCall(req, error.status, Date.now() - startTime, { errorCode: "RESOURCE_NOT_FOUND" });
        return res.status(error.status).json(error.body);
      }

      // Verify enrollee belongs to API key's state
      const enrollee = await storage.getUser(review.userId);
      const enrolleeSpecificData = await getEnrolleeDataByUserId(enrollee?.id || '');
      if (!enrollee || enrolleeSpecificData?.medicaidState !== state) {
        const error = wrapExternalError("AUTHORIZATION_ERROR", "Review not found in your authorized state", 403);
        logApiCall(req, error.status, Date.now() - startTime, { errorCode: "AUTHORIZATION_ERROR" });
        return res.status(error.status).json(error.body);
      }

      const attachments = await storage.getGenericAttachmentsByParent('redetermination_review', id);

      logApiCall(req, 200, Date.now() - startTime, { reviewId: id, count: attachments.length });

      res.json(wrapExternalResponse({
        attachments: attachments.map((a: any) => ({
          id: a.id,
          fileName: a.originalName || a.fileName,
          fileSize: a.fileSize,
          fileType: a.fileType,
          description: a.description,
          uploadedAt: a.createdAt ? new Date(a.createdAt).toISOString() : null,
        }))
      }, state));
    } catch (error: any) {
      console.error("External API - List review attachments error:", error);
      const err = wrapExternalError("INTERNAL_ERROR", "Failed to fetch attachments", 500);
      logApiCall(req, err.status, Date.now() - startTime, { errorCode: "INTERNAL_ERROR", errorMessage: error.message });
      res.status(err.status).json(err.body);
    }
  });

  // DELETE /api/v1/external/redetermination-reviews/:id/attachments/:attachmentId - Delete review attachment
  app.delete("/api/v1/external/redetermination-reviews/:id/attachments/:attachmentId", externalApiAuth(["enrollees:write"]), async (req: Request, res: Response) => {
    const startTime = Date.now();
    try {
      const state = req.apiKeyState;
      if (!state) {
        const error = wrapExternalError("INTERNAL_ERROR", "State not determined from API key", 500);
        logApiCall(req, error.status, Date.now() - startTime, { errorCode: "INTERNAL_ERROR" });
        return res.status(error.status).json(error.body);
      }

      const { id, attachmentId } = req.params;
      const review = await storage.getRedeterminationReviewById(id);

      if (!review) {
        const error = wrapExternalError("RESOURCE_NOT_FOUND", "Redetermination review not found", 404);
        logApiCall(req, error.status, Date.now() - startTime, { errorCode: "RESOURCE_NOT_FOUND" });
        return res.status(error.status).json(error.body);
      }

      // Verify enrollee belongs to API key's state
      const enrollee = await storage.getUser(review.userId);
      const enrolleeSpecificData = await getEnrolleeDataByUserId(enrollee?.id || '');
      if (!enrollee || enrolleeSpecificData?.medicaidState !== state) {
        const error = wrapExternalError("AUTHORIZATION_ERROR", "Review not found in your authorized state", 403);
        logApiCall(req, error.status, Date.now() - startTime, { errorCode: "AUTHORIZATION_ERROR" });
        return res.status(error.status).json(error.body);
      }

      const deleted = await storage.deleteGenericAttachment(attachmentId);
      if (!deleted) {
        const error = wrapExternalError("RESOURCE_NOT_FOUND", "Attachment not found", 404);
        logApiCall(req, error.status, Date.now() - startTime, { errorCode: "RESOURCE_NOT_FOUND" });
        return res.status(error.status).json(error.body);
      }

      logApiCall(req, 200, Date.now() - startTime, { reviewId: id, attachmentId });

      res.json(wrapExternalResponse({
        message: "Attachment deleted successfully"
      }, state));
    } catch (error: any) {
      console.error("External API - Delete review attachment error:", error);
      const err = wrapExternalError("INTERNAL_ERROR", "Failed to delete attachment", 500);
      logApiCall(req, err.status, Date.now() - startTime, { errorCode: "INTERNAL_ERROR", errorMessage: error.message });
      res.status(err.status).json(err.body);
    }
  });

  // ============================================================
  // DOCUMENT INTAKE APIs (Async Document Processing)
  // ============================================================

  const documentUploadMiddleware = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 20 * 1024 * 1024 }, // 20MB max
    fileFilter: (req, file, cb) => {
      const allowedTypes = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/gif'];
      if (allowedTypes.includes(file.mimetype)) {
        cb(null, true);
      } else {
        cb(null, false);
        (req as any).fileRejectionReason = 'Unsupported file type. Allowed: PDF, JPEG, PNG, WebP, GIF';
        (req as any).rejectedFileMetadata = {
          originalName: file.originalname,
          mimeType: file.mimetype,
          size: file.size || 0,
        };
      }
    }
  });

  // POST /api/v1/external/documents/intake - Submit document for async processing
  app.post("/api/v1/external/documents/intake", 
    externalApiAuth(["activities:write"]), 
    documentUploadMiddleware.single('file'),
    async (req: Request, res: Response) => {
      const startTime = Date.now();
      try {
        const state = req.apiKeyState;
        const apiKeyId = req.apiKeyId;
        
        if (!state || !apiKeyId) {
          const error = wrapExternalError("INTERNAL_ERROR", "State not determined from API key", 500);
          logApiCall(req, error.status, Date.now() - startTime, { errorCode: "INTERNAL_ERROR" });
          return res.status(error.status).json(error.body);
        }

        const file = req.file;
        const fileRejectionReason = (req as any).fileRejectionReason;
        const rejectedFileMetadata = (req as any).rejectedFileMetadata;

        // Handle file rejection with job creation for pollability
        if (!file && fileRejectionReason) {
          const idempotencyKey = req.headers['idempotency-key'] as string | undefined;
          const jobId = uuidv4();
          
          const job = await documentIntakeStorage.createDocumentIntakeJob({
            jobId,
            apiKeyId,
            idempotencyKey: idempotencyKey || null,
            status: "failed",
            programState: state,
            fileName: rejectedFileMetadata?.originalName || "unknown",
            fileType: rejectedFileMetadata?.mimeType || "unknown",
            fileSize: rejectedFileMetadata?.size || 0,
            fileSha256: "",
            errorCode: "unsupported_file_type",
            errorMessage: fileRejectionReason,
            retryable: false,
            completedAt: new Date(),
            uploaderType: "external_api",
            uploaderUserId: null,
            uploaderDisplayName: (req as any).apiKey?.name || req.apiKeyPrefix || "External API",
          });

          logApiCall(req, 202, Date.now() - startTime, { errorCode: "unsupported_file_type" });
          return res.status(202).json(wrapExternalResponse({
            jobId: job.jobId,
            statusUrl: `/api/v1/external/documents/intake/${job.jobId}`,
            createdAt: job.createdAt.toISOString(),
            idempotency: "created"
          }, state));
        }

        if (!file) {
          const error = wrapExternalError("VALIDATION_ERROR", "No file provided", 400);
          logApiCall(req, error.status, Date.now() - startTime, { errorCode: "VALIDATION_ERROR" });
          return res.status(error.status).json(error.body);
        }

        // Check idempotency key
        const idempotencyKey = req.headers['idempotency-key'] as string | undefined;
        if (idempotencyKey) {
          const existingJob = await documentIntakeStorage.getDocumentIntakeJobByIdempotencyKey(apiKeyId, idempotencyKey);
          if (existingJob) {
            logApiCall(req, 202, Date.now() - startTime);
            return res.status(202).json(wrapExternalResponse({
              jobId: existingJob.jobId,
              statusUrl: `/api/v1/external/documents/intake/${existingJob.jobId}`,
              createdAt: existingJob.createdAt.toISOString(),
              idempotency: "replayed"
            }, state));
          }
        }

        // Parse request body
        const { enrolleeId, programState } = req.body;
        const matchInputs: Record<string, any> = {};
        if (req.body['match.medicaidId']) matchInputs.medicaidId = req.body['match.medicaidId'];
        if (req.body['match.name']) matchInputs.name = req.body['match.name'];
        if (req.body['match.dob']) matchInputs.dob = req.body['match.dob'];

        // Calculate file hash and copy buffer for async processing
        const fileSha256 = createHash('sha256').update(file.buffer).digest('hex');
        const fileBufferCopy = Buffer.from(file.buffer); // Explicit copy for async safety

        // Generate job ID
        const jobId = uuidv4();

        // Create job record
        const job = await documentIntakeStorage.createDocumentIntakeJob({
          jobId,
          apiKeyId,
          idempotencyKey: idempotencyKey || null,
          status: "processing",
          programState: programState || state,
          fileName: file.originalname,
          fileType: file.mimetype,
          fileSize: file.size,
          fileSha256,
          enrolleeIdInput: enrolleeId || null,
          matchInputs: Object.keys(matchInputs).length > 0 ? matchInputs : null,
          uploaderType: "external_api",
          uploaderUserId: null,
          uploaderDisplayName: (req as any).apiKey?.name || req.apiKeyPrefix || "External API",
        });

        // Start async processing (non-blocking) - use setImmediate to ensure response is sent first
        const mimeType = file.mimetype;
        setImmediate(() => {
          processDocumentIntakeJob(job.jobId, fileBufferCopy, mimeType, state, enrolleeId, matchInputs)
            .catch(err => console.error(`[INTAKE] Job ${job.jobId} processing error:`, err));
        });

        logApiCall(req, 202, Date.now() - startTime);

        res.status(202).json(wrapExternalResponse({
          jobId: job.jobId,
          statusUrl: `/api/v1/external/documents/intake/${job.jobId}`,
          createdAt: job.createdAt.toISOString(),
          idempotency: "created"
        }, state));

      } catch (error: any) {
        console.error("External API - Document intake error:", error);
        const err = wrapExternalError("INTERNAL_ERROR", "Failed to process document intake", 500);
        logApiCall(req, err.status, Date.now() - startTime, { errorCode: "INTERNAL_ERROR", errorMessage: error.message });
        res.status(err.status).json(err.body);
      }
    }
  );

  // GET /api/v1/external/documents/intake - List all jobs for API key
  app.get("/api/v1/external/documents/intake", externalApiAuth(["activities:read"]), async (req: Request, res: Response) => {
    const startTime = Date.now();
    try {
      const state = req.apiKeyState;
      const apiKeyId = req.apiKeyId;

      if (!state) {
        const error = wrapExternalError("INTERNAL_ERROR", "State not determined from API key", 500);
        logApiCall(req, error.status, Date.now() - startTime, { errorCode: "INTERNAL_ERROR" });
        return res.status(error.status).json(error.body);
      }

      // Parse query parameters
      const status = req.query.status as string | undefined;
      const since = req.query.since ? new Date(req.query.since as string) : undefined;
      const limit = Math.min(parseInt(req.query.limit as string) || 50, 100);
      const includeAcknowledged = req.query.include_acknowledged === "true";

      const { jobs, total } = await documentIntakeStorage.listDocumentIntakeJobs({
        apiKeyId,
        state,
        status,
        since,
        limit,
        includeAcknowledged,
      });

      // Mark terminal jobs as acknowledged after retrieval
      const terminalJobIds = jobs
        .filter(job => (job.status === "completed" || job.status === "failed") && !job.acknowledgedAt)
        .map(job => job.jobId);
      
      if (terminalJobIds.length > 0) {
        await documentIntakeStorage.acknowledgeDocumentIntakeJobs(terminalJobIds);
      }

      // Transform jobs for response
      const jobsResponse = jobs.map(job => ({
        jobId: job.jobId,
        status: job.status,
        fileName: job.fileName,
        fileType: job.fileType,
        fileSize: job.fileSize,
        createdAt: job.createdAt?.toISOString(),
        updatedAt: job.updatedAt?.toISOString(),
        completedAt: job.completedAt?.toISOString() || null,
        expiresAt: job.expiresAt?.toISOString() || null,
        error: job.status === "failed" || job.status === "action_required" ? job.errorCode : null,
        message: job.status === "failed" || job.status === "action_required" ? job.errorMessage : null,
        activityId: job.activityId || null,
        matchedEnrolleeId: job.matchedEnrolleeId || null,
      }));

      logApiCall(req, 200, Date.now() - startTime);

      res.json(wrapExternalResponse({
        jobs: jobsResponse,
        total,
        filters: {
          status: status || null,
          since: since?.toISOString() || null,
          limit,
          includeAcknowledged,
        },
      }, state));

    } catch (error: any) {
      console.error("External API - List intake jobs error:", error);
      const err = wrapExternalError("INTERNAL_ERROR", "Failed to list intake jobs", 500);
      logApiCall(req, err.status, Date.now() - startTime, { errorCode: "INTERNAL_ERROR", errorMessage: error.message });
      res.status(err.status).json(err.body);
    }
  });

  // GET /api/v1/external/documents/intake/:jobId - Get job status
  app.get("/api/v1/external/documents/intake/:jobId", externalApiAuth(["activities:read"]), async (req: Request, res: Response) => {
    const startTime = Date.now();
    try {
      const state = req.apiKeyState;
      const { jobId } = req.params;

      if (!state) {
        const error = wrapExternalError("INTERNAL_ERROR", "State not determined from API key", 500);
        logApiCall(req, error.status, Date.now() - startTime, { errorCode: "INTERNAL_ERROR" });
        return res.status(error.status).json(error.body);
      }

      const job = await documentIntakeStorage.getDocumentIntakeJobByJobId(jobId);

      if (!job) {
        const error = wrapExternalError("RESOURCE_NOT_FOUND", "Job not found", 404);
        logApiCall(req, error.status, Date.now() - startTime, { errorCode: "RESOURCE_NOT_FOUND" });
        return res.status(error.status).json(error.body);
      }

      // Check if job expired
      if (job.expiresAt && new Date() > job.expiresAt) {
        const error = wrapExternalError("RESOURCE_EXPIRED", "Job has expired", 410);
        logApiCall(req, error.status, Date.now() - startTime, { errorCode: "RESOURCE_EXPIRED" });
        return res.status(error.status).json(error.body);
      }

      // Verify job belongs to this API key's state
      if (job.programState !== state) {
        const error = wrapExternalError("ACCESS_DENIED", "Job belongs to a different state", 403);
        logApiCall(req, error.status, Date.now() - startTime, { errorCode: "ACCESS_DENIED" });
        return res.status(error.status).json(error.body);
      }

      // Build response based on status
      const baseResponse: any = {
        status: job.status,
        createdAt: job.createdAt.toISOString(),
        updatedAt: job.updatedAt.toISOString(),
        expiresAt: job.expiresAt?.toISOString() || null,
      };

      if (job.startedAt) baseResponse.startedAt = job.startedAt.toISOString();
      if (job.completedAt) baseResponse.completedAt = job.completedAt.toISOString();

      // Add file metadata
      baseResponse.file = {
        name: job.fileName,
        type: job.fileType,
        size: job.fileSize,
        sha256: job.fileSha256,
      };

      if (job.status === "completed") {
        // Get enrollee details
        let enrolleeInfo = null;
        if (job.matchedEnrolleeId) {
          const enrollee = await storage.getUser(job.matchedEnrolleeId);
          const enrolleeData = await getEnrolleeDataByUserId(job.matchedEnrolleeId);
          if (enrollee) {
            enrolleeInfo = {
              id: enrollee.id,
              name: `${enrollee.firstName} ${enrollee.lastName}`,
              medicaidId: enrolleeData?.medicaidId,
            };
          }
        }

        baseResponse.activityId = job.activityId;
        baseResponse.attachmentId = job.attachmentId;
        baseResponse.mode = "auto_created";
        baseResponse.enrollee = enrolleeInfo;
        baseResponse.match = job.matchResult;
        baseResponse.parsing = job.parsingResult;
        baseResponse.parsedData = job.parsedData;
      } else if (job.status === "action_required") {
        baseResponse.error = job.errorCode;
        baseResponse.message = job.errorMessage;
        if (job.matchResult) {
          baseResponse.candidates = (job.matchResult as any).candidates;
        }
        baseResponse.extractedIdentifiers = job.parsedData ? (job.parsedData as any).enrolleeIdentifiers : null;
      } else if (job.status === "failed") {
        baseResponse.error = job.errorCode;
        baseResponse.message = job.errorMessage;
        baseResponse.retryable = job.retryable;
        if (job.parsingResult) {
          baseResponse.parsing = job.parsingResult;
        }
      }

      // Acknowledge terminal jobs after retrieval
      if ((job.status === "completed" || job.status === "failed") && !job.acknowledgedAt) {
        await documentIntakeStorage.acknowledgeDocumentIntakeJobs([jobId]);
      }

      logApiCall(req, 200, Date.now() - startTime);
      res.json(wrapExternalResponse(baseResponse, state));

    } catch (error: any) {
      console.error("External API - Get intake job status error:", error);
      const err = wrapExternalError("INTERNAL_ERROR", "Failed to get job status", 500);
      logApiCall(req, err.status, Date.now() - startTime, { errorCode: "INTERNAL_ERROR", errorMessage: error.message });
      res.status(err.status).json(err.body);
    }
  });

  console.log("✅ External API routes registered");
}

// Async document processing function
async function processDocumentIntakeJob(
  jobId: string,
  fileBuffer: Buffer,
  mimeType: string,
  state: string,
  explicitEnrolleeId?: string,
  matchInputs?: Record<string, any>
): Promise<void> {
  console.log(`[INTAKE] Processing job ${jobId}`);
  
  try {
    // Mark job as started
    await documentIntakeStorage.updateDocumentIntakeJob(jobId, {
      startedAt: new Date(),
    });

    // Parse document using state AI config
    const parseResult = await parseDocumentWithStateConfig(fileBuffer, mimeType, state);

    if (parseResult.extractionStatus === 'failed') {
      await documentIntakeStorage.updateDocumentIntakeJob(jobId, {
        status: "failed",
        errorCode: "extraction_failed",
        errorMessage: parseResult.extractionError || "Failed to extract data from document",
        retryable: true,
        parsingResult: {
          enginesUsed: parseResult.enginesUsed,
          overallConfidence: parseResult.primaryConfidence,
        },
        completedAt: new Date(),
      });
      return;
    }

    const parsedData = parseResult.extractedData;
    const parsingResult = {
      overallConfidence: parseResult.primaryConfidence,
      enginesUsed: parseResult.enginesUsed,
      fallbackTriggered: parseResult.fallbackUsed || false,
      fallbackReason: parseResult.fallbackReason,
    };

    // Try to match enrollee
    let matchedEnrollee: any = null;
    let matchResult: any = { status: "not_found", method: null, confidence: 0 };

    // Priority 1: Explicit enrollee ID
    if (explicitEnrolleeId) {
      matchedEnrollee = await storage.getUser(explicitEnrolleeId);
      if (matchedEnrollee && matchedEnrollee.medicaidState === state) {
        matchResult = { status: "matched", method: "explicit_enrolleeId", confidence: 1.0 };
      } else {
        matchedEnrollee = null;
      }
    }

    // Priority 2: Match by Medicaid ID from input or parsed data
    if (!matchedEnrollee) {
      const medicaidIdToMatch = matchInputs?.medicaidId || parsedData?.enrolleeIdentifiers?.medicaidId?.value;
      if (medicaidIdToMatch) {
        const candidates = await findEnrolleesByMedicaidId(medicaidIdToMatch, state);
        if (candidates.length === 1) {
          matchedEnrollee = candidates[0];
          matchResult = { 
            status: "matched", 
            method: "medicaidId", 
            confidence: parsedData?.enrolleeIdentifiers?.medicaidId?.confidence || 0.9 
          };
        } else if (candidates.length > 1) {
          await documentIntakeStorage.updateDocumentIntakeJob(jobId, {
            status: "action_required",
            errorCode: "multiple_matches",
            errorMessage: "Multiple enrollees match the document. Please specify enrolleeId.",
            matchResult: {
              status: "ambiguous",
              method: "medicaidId",
              candidates: candidates.map(c => ({
                id: c.id,
                name: `${c.firstName} ${c.lastName}`,
                medicaidId: c.medicaidId,
              })),
            },
            parsingResult,
            parsedData: parsedData ? {
              activityType: parsedData.activityType,
              employerName: parsedData.organizationName,
              hoursWorked: parsedData.hours?.[0]?.value,
              activityDate: parsedData.dates?.[0]?.value,
              enrolleeIdentifiers: parsedData.enrolleeIdentifiers,
            } : null,
            completedAt: new Date(),
          });
          return;
        }
      }
    }

    // Priority 3: Match by name from input or parsed data using fuzzy matching
    if (!matchedEnrollee) {
      const nameToMatch = matchInputs?.name || parsedData?.enrolleeIdentifiers?.fullName?.value;
      if (nameToMatch) {
        // Build context from parsed document data for DOB/address matching
        const matchContext: MatchContext = {
          inputDob: parsedData?.enrolleeIdentifiers?.dateOfBirth?.value || null,
          inputAddress: parsedData?.enrolleeIdentifiers?.address?.value || null,
          inputCity: null,
          inputZipCode: null,
        };
        
        const allFuzzyMatches = await findEnrolleesByNameFuzzy(nameToMatch, state, matchContext);
        
        // Filter to only matches with boosted score >= 75 (possible match threshold)
        const fuzzyMatches = allFuzzyMatches.filter(m => (m.boostedScore ?? m.score) >= 75);
        
        // High confidence match (boosted score >= 90): auto-match
        const highConfidenceMatches = fuzzyMatches.filter(m => (m.boostedScore ?? m.score) >= 90);
        if (highConfidenceMatches.length === 1) {
          matchedEnrollee = highConfidenceMatches[0].enrollee;
          matchResult = { 
            status: "matched", 
            method: "name_fuzzy", 
            confidence: highConfidenceMatches[0].score / 100
          };
          console.log(`[INTAKE] Job ${jobId}: Fuzzy name match found with score ${highConfidenceMatches[0].score}`);
        } else if (fuzzyMatches.length > 0) {
          // Multiple high-confidence matches OR only lower-confidence matches (75-89) - require review
          await documentIntakeStorage.updateDocumentIntakeJob(jobId, {
            status: "action_required",
            errorCode: "multiple_matches",
            errorMessage: highConfidenceMatches.length > 1 
              ? "Multiple high-confidence matches found. Please specify enrolleeId or medicaidId."
              : "Possible name match found but confidence is below threshold. Please verify.",
            matchResult: {
              status: "ambiguous",
              method: "name_fuzzy",
              candidates: fuzzyMatches.map(m => ({
                id: m.enrollee.id,
                name: `${m.enrollee.firstName} ${m.enrollee.lastName}`,
                medicaidId: m.enrollee.medicaidId,
                score: m.score,
              })),
            },
            parsingResult,
            parsedData: parsedData ? {
              activityType: parsedData.activityType,
              employerName: parsedData.organizationName,
              hoursWorked: parsedData.hours?.[0]?.value,
              activityDate: parsedData.dates?.[0]?.value,
              enrolleeIdentifiers: parsedData.enrolleeIdentifiers,
            } : null,
            completedAt: new Date(),
          });
          console.log(`[INTAKE] Job ${jobId}: Fuzzy match found ${fuzzyMatches.length} candidates (${highConfidenceMatches.length} high confidence), requires review`);
          return;
        }
        // If fuzzyMatches is empty (all scores < 75), fall through to "no match found"
      }
    }

    // No match found
    if (!matchedEnrollee) {
      await documentIntakeStorage.updateDocumentIntakeJob(jobId, {
        status: "action_required",
        errorCode: "enrollee_not_found",
        errorMessage: "No enrollee found matching the document identifiers. Please specify enrolleeId.",
        matchResult: { status: "not_found", method: null, confidence: 0 },
        parsingResult,
        parsedData: parsedData ? {
          activityType: parsedData.activityType,
          employerName: parsedData.organizationName,
          hoursWorked: parsedData.hours?.[0]?.value,
          activityDate: parsedData.dates?.[0]?.value,
          enrolleeIdentifiers: parsedData.enrolleeIdentifiers,
        } : null,
        completedAt: new Date(),
      });
      return;
    }

    // Create activity - check for multi-month periods
    const totalHours = parsedData?.hours?.[0]?.value || 0;
    const activityType = parsedData?.activityType || 'employment';
    const baseDescription = parsedData?.description || `${parsedData?.organizationName || 'Activity'} (via API intake)`;
    
    // Extract start and end dates from parsed data
    const startDateValue = parsedData?.dates?.find(d => d.type === 'start_date')?.value;
    const endDateValue = parsedData?.dates?.find(d => d.type === 'end_date')?.value;
    const activityStartDate = startDateValue ? new Date(startDateValue) : new Date();
    const activityEndDate = endDateValue ? new Date(endDateValue) : null;
    
    // Split multi-month activities
    const activitiesToCreate = splitMultiMonthActivity(activityStartDate, activityEndDate, totalHours);
    const isMultiMonth = activitiesToCreate.length > 1;
    
    console.log(`[INTAKE] Job ${jobId}: Creating ${activitiesToCreate.length} activit${activitiesToCreate.length > 1 ? 'ies' : 'y'} (multi-month: ${isMultiMonth})`);
    
    // Create all activities
    const createdActivities: any[] = [];
    for (let i = 0; i < activitiesToCreate.length; i++) {
      const splitActivity = activitiesToCreate[i];
      const monthLabel = splitActivity.startDate.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
      const description = isMultiMonth 
        ? `${baseDescription} [${monthLabel} - ${splitActivity.hours}h of ${totalHours}h total]`
        : baseDescription;
      
      const activity = await storage.createActivity(matchedEnrollee.id, {
        type: activityType as "employment" | "work-programs" | "educational-programs" | "community-service",
        organizationName: parsedData?.organizationName || null,
        description,
        hours: splitActivity.hours,
        activityStartDate: splitActivity.startDate,
        activityEndDate: splitActivity.endDate || splitActivity.startDate,
        recipientName: parsedData?.recipientName || null,
        source: "external_api",
      } as any);
      
      createdActivities.push(activity);
    }
    
    // Use first activity for attachment and job tracking
    const activity = createdActivities[0];

    // Upload file to S3 and create attachment
    const isProduction = process.env.NODE_ENV === 'production';
    const s3Bucket = isProduction 
      ? (process.env.AWS_S3_BUCKET_PROD || process.env.AWS_S3_BUCKET || "medicaid-activity-attachments")
      : (process.env.AWS_S3_BUCKET_DEV || process.env.AWS_S3_BUCKET || "medicaid-activity-attachments-dev");
    const s3Key = `attachments/${matchedEnrollee.id}/${activity.id}/${jobId}-${Date.now()}`;
    
    const { S3Client, PutObjectCommand } = await import("@aws-sdk/client-s3");
    const s3Client = new S3Client({
      region: process.env.AWS_REGION || "us-east-2",
      credentials: {
        accessKeyId: process.env.AWS_ACCESS_KEY_ID || "",
        secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY || "",
      },
    });

    await s3Client.send(new PutObjectCommand({
      Bucket: s3Bucket,
      Key: s3Key,
      Body: fileBuffer,
      ContentType: mimeType,
    }));

    const job = await documentIntakeStorage.getDocumentIntakeJobByJobId(jobId);
    const attachment = await storage.createAttachment({
      activityId: activity.id,
      fileName: `intake-${jobId.substring(0, 8)}`,
      originalName: job?.fileName || `document-${jobId.substring(0, 8)}`,
      fileSize: job?.fileSize || fileBuffer.length,
      fileType: mimeType,
      s3Key,
      s3Bucket,
      extractionStatus: "completed",
      extractedData: parsedData,
    });

    // Update job as completed
    await documentIntakeStorage.updateDocumentIntakeJob(jobId, {
      status: "completed",
      matchedEnrolleeId: matchedEnrollee.id,
      matchResult,
      parsingResult,
      parsedData: {
        activityType,
        employerName: parsedData?.organizationName,
        hoursWorked: totalHours,
        activityDate: startDateValue || new Date().toISOString().split('T')[0],
        wageAmount: parsedData?.salaryAmount?.toString() || null,
        currency: "USD",
        activitiesCreated: createdActivities.length,
        multiMonthSplit: isMultiMonth,
      },
      activityId: activity.id,
      attachmentId: attachment.id,
      fileS3Key: s3Key,
      completedAt: new Date(),
    });

    console.log(`[INTAKE] Job ${jobId} completed: ${createdActivities.length} activit${createdActivities.length > 1 ? 'ies' : 'y'} created, enrollee=${matchedEnrollee.id}`);

  } catch (error: any) {
    console.error(`[INTAKE] Job ${jobId} failed:`, error);
    await documentIntakeStorage.updateDocumentIntakeJob(jobId, {
      status: "failed",
      errorCode: "internal_error",
      errorMessage: error.message || "An unexpected error occurred",
      retryable: true,
      completedAt: new Date(),
    });
  }
}

// Helper to find enrollees by Medicaid ID
async function findEnrolleesByMedicaidId(medicaidId: string, state: string): Promise<any[]> {
  const result = await db.execute(sql`
      SELECT u.id, u.first_name, u.last_name, COALESCE(e.medicaid_id, u.medicaid_id) as medicaid_id
      FROM users u
      LEFT JOIN enrollees e ON e.user_id = u.id
      WHERE u.user_role = 'enrollee'
        AND COALESCE(e.medicaid_state, u.medicaid_state) = ${state}
        AND LOWER(COALESCE(e.medicaid_id, u.medicaid_id)) = LOWER(${medicaidId})
      LIMIT 10
    `);
  
  return result.rows.map((r: any) => ({
    id: r.id,
    firstName: r.first_name,
    lastName: r.last_name,
    medicaidId: r.medicaid_id,
  }));
}

// Helper to find enrollees by name using fuzzy matching
async function findEnrolleesByNameFuzzy(
  name: string, 
  state: string,
  context?: MatchContext
): Promise<{ enrollee: any; score: number; boostedScore?: number; dobMatch?: boolean; addressMatch?: boolean; zipMatch?: boolean }[]> {
  const allEnrollees = await dashboardStorage.getAllEnrolleesForFuzzyMatch(state);
  
  const enrolleesForMatching: EnrolleeCandidate[] = allEnrollees.map(e => ({
    id: e.id,
    firstName: e.firstName,
    lastName: e.lastName,
    medicaidId: e.medicaidId,
    birthdate: e.birthdate,
    address: e.address,
    city: e.city,
    zipCode: e.zipCode,
  }));
  
  const matches = findBestNameMatches(name, enrolleesForMatching, { 
    maxResults: 10,
    possibleMatchThreshold: 75 // Only return matches with score >= 75
  }, context);
  
  return matches.map(m => ({
    enrollee: {
      id: m.candidate.id,
      firstName: m.candidate.firstName,
      lastName: m.candidate.lastName,
      medicaidId: m.candidate.medicaidId,
    },
    score: m.score,
    boostedScore: m.boostedScore,
    dobMatch: m.dobMatch,
    addressMatch: m.addressMatch,
    zipMatch: m.zipMatch,
  }));
}
