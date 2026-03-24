import type { Express, Request, Response } from "express";
import { storage } from "../storage";
import { getEnrolleeByUserId } from "../storage/user-storage";
import { dashboardStorage } from "../storage/dashboard-storage";
import { documentIntakeStorage } from "../storage/document-intake-storage";
import { activityStorage } from "../storage/activity-storage";
import { parseDocumentWithStateConfig } from "../document-parser";
import { splitMultiMonthActivity } from "../activity-utils";
import { findBestNameMatches, findSingleBestMatch, type EnrolleeCandidate, type MatchContext } from "../utils/fuzzy-name-matcher";
import type { InsertActivity, ActivityType } from "@shared/schema";
import { v4 as uuidv4 } from "uuid";
import multer from "multer";
import { S3Client, PutObjectCommand, GetObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import crypto from "crypto";
import { caseManagerStorage } from "../storage/case-manager-storage";

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 },
});

const ALLOWED_MIME_TYPES = [
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/zip",
  "application/x-zip-compressed",
];

function getS3Client() {
  return new S3Client({
    region: process.env.AWS_REGION || "us-east-2",
    credentials: {
      accessKeyId: process.env.AWS_ACCESS_KEY_ID || "",
      secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY || "",
    },
  });
}

function getS3Bucket(): string {
  const isProduction = process.env.NODE_ENV === "production";
  return isProduction
    ? (process.env.AWS_S3_BUCKET_PROD || process.env.AWS_S3_BUCKET || "medicaid-activity-attachments")
    : (process.env.AWS_S3_BUCKET_DEV || process.env.AWS_S3_BUCKET || "medicaid-activity-attachments-dev");
}

export function registerCMDocumentIntakeRoutes(
  app: Express,
  requireStatePortalAccess: (req: Request, res: Response, next: () => void) => void
) {
  console.log("📄 Registering case manager document intake routes");

  app.post(
    "/api/case-manager/document-intake/upload",
    requireStatePortalAccess,
    upload.array("files", 10),
    async (req: any, res: Response) => {
      try {
        const currentUser = await storage.getUser(req.session.userId);
        if (!currentUser || (currentUser.userRole !== "case_worker" && currentUser.userRole !== "state_portal")) {
          return res.status(403).json({ message: "State portal or case manager access required" });
        }

        const state = await caseManagerStorage.getCaseManagerState(currentUser.id);
        if (!state) {
          return res.status(400).json({ message: "State not configured for case manager" });
        }

        const files = req.files as Express.Multer.File[];
        if (!files || files.length === 0) {
          return res.status(400).json({ message: "No files uploaded" });
        }

        const createdJobs = [];
        const s3Client = getS3Client();
        const s3Bucket = getS3Bucket();

        for (const file of files) {
          if (!ALLOWED_MIME_TYPES.includes(file.mimetype)) {
            console.log(`[CM-INTAKE] Skipping unsupported file type: ${file.mimetype}`);
            continue;
          }

          const jobId = uuidv4();
          const s3Key = `document-intake/${state}/${jobId}/${file.originalname}`;
          const fileSha256 = crypto.createHash("sha256").update(file.buffer).digest("hex");

          await s3Client.send(new PutObjectCommand({
            Bucket: s3Bucket,
            Key: s3Key,
            Body: file.buffer,
            ContentType: file.mimetype,
          }));

          const job = await documentIntakeStorage.createDocumentIntakeJob({
            jobId,
            status: "pending",
            programState: state,
            fileName: file.originalname,
            fileType: file.mimetype,
            fileSize: file.size,
            fileS3Key: s3Key,
            fileSha256,
            expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
            uploaderType: currentUser.userRole === "case_worker" ? "case_manager" : "state_admin",
            uploaderUserId: currentUser.id,
            uploaderDisplayName: `${currentUser.firstName || ""} ${currentUser.lastName || ""}`.trim() || currentUser.email || "Unknown",
          });

          createdJobs.push({
            jobId: job.jobId,
            fileName: job.fileName,
            status: job.status,
          });

          processDocumentAsync(job.jobId, file.buffer, file.mimetype, state);
        }

        res.status(201).json({
          message: `${createdJobs.length} document(s) uploaded for processing`,
          jobs: createdJobs,
        });
      } catch (error: any) {
        console.error("[CM-INTAKE] Upload error:", error);
        res.status(500).json({ message: "Failed to upload documents" });
      }
    }
  );

  app.get("/api/case-manager/document-intake/uploaders", requireStatePortalAccess, async (req: any, res: Response) => {
    try {
      const currentUser = await storage.getUser(req.session.userId);
      if (!currentUser || (currentUser.userRole !== "case_worker" && currentUser.userRole !== "state_portal")) {
        return res.status(403).json({ message: "State portal or case manager access required" });
      }

      const state = await caseManagerStorage.getCaseManagerState(currentUser.id);
      if (!state) {
        return res.status(400).json({ message: "State not configured" });
      }

      const uploaders = await documentIntakeStorage.getDistinctUploaders(state);
      
      // Current user info for prioritization on frontend
      const currentUserName = `${currentUser.firstName || ""} ${currentUser.lastName || ""}`.trim() || currentUser.email || "Unknown";
      
      res.json({
        uploaders,
        currentUser: {
          userId: currentUser.id,
          displayName: currentUserName,
        },
      });
    } catch (error: any) {
      console.error("[CM-INTAKE] Get uploaders error:", error);
      res.status(500).json({ message: "Failed to get uploaders" });
    }
  });

  app.get("/api/case-manager/document-intake/jobs", requireStatePortalAccess, async (req: any, res: Response) => {
    try {
      const currentUser = await storage.getUser(req.session.userId);
      if (!currentUser || (currentUser.userRole !== "case_worker" && currentUser.userRole !== "state_portal")) {
        return res.status(403).json({ message: "State portal or case manager access required" });
      }

      const state = await caseManagerStorage.getCaseManagerState(currentUser.id);
      if (!state) {
        return res.status(400).json({ message: "State not configured" });
      }

      const { status, includeArchived, uploaderType, uploaderUserId } = req.query;

      // Parse status - can be comma-separated for multiple values
      // Handle "archived" specially since it's based on acknowledgedAt, not a real DB status
      // 
      // Filtering logic:
      // - "Show Archived" toggle (includeArchived=true) is ADDITIVE - it includes archived in results
      // - Status dropdown filters by actual DB status
      // - "archived" in status dropdown means we want archived jobs
      // - Combining gives: show jobs matching status filter PLUS archived if toggle/dropdown enabled
      
      let statusFilter: string | string[] | undefined;
      const showArchivedToggle = includeArchived === "true";
      let includeArchivedJobs = showArchivedToggle;
      let wantOnlyArchived = false;
      let hasStatusFilter = false;
      
      if (status) {
        const statusStr = status as string;
        const statuses = statusStr.includes(",") ? statusStr.split(",").map(s => s.trim()) : [statusStr];
        
        // Check if archived is in the filter
        if (statuses.includes("archived")) {
          includeArchivedJobs = true;
          
          // If ONLY archived is selected, show only archived
          if (statuses.length === 1) {
            wantOnlyArchived = true;
          }
        }
        
        // Remove "archived" from DB filter since it's not a real status
        const dbStatuses = statuses.filter(s => s !== "archived");
        if (dbStatuses.length > 0) {
          hasStatusFilter = true;
          statusFilter = dbStatuses.length === 1 ? dbStatuses[0] : dbStatuses;
        }
      }
      
      // If "Show Archived" toggle is on without any specific status filter, show ONLY archived
      if (showArchivedToggle && !hasStatusFilter && !status) {
        wantOnlyArchived = true;
      }

      const result = await documentIntakeStorage.listDocumentIntakeJobs({
        state,
        status: wantOnlyArchived ? undefined : statusFilter,
        limit: 100,
        includeAcknowledged: includeArchivedJobs,
        uploaderType: uploaderType as string | undefined,
        uploaderUserId: uploaderUserId as string | undefined,
        includeArchived: includeArchivedJobs,
        includeArchivedWithStatusFilter: hasStatusFilter && includeArchivedJobs,
      });

      // Filter results based on archived/status logic
      let filteredJobs = result.jobs;
      if (wantOnlyArchived) {
        // Only show acknowledged/archived jobs
        filteredJobs = result.jobs.filter(job => job.acknowledgedAt !== null);
      } else if (hasStatusFilter && includeArchivedJobs) {
        // Mixed: show jobs matching status filter (regardless of archived) + all archived jobs
        // DB already returns status-filtered jobs + acknowledged jobs
        // No additional filtering needed - let all through
      } else if (!includeArchivedJobs) {
        // Exclude archived jobs - only show active ones
        filteredJobs = result.jobs.filter(job => job.acknowledgedAt === null);
      }

      const jobsWithEnrolleeNames = await Promise.all(
        filteredJobs.map(async (job) => {
          let matchedEnrolleeName = null;
          if (job.matchedEnrolleeId) {
            const enrollee = await storage.getUser(job.matchedEnrolleeId);
            if (enrollee) {
              matchedEnrolleeName = `${enrollee.firstName || ""} ${enrollee.lastName || ""}`.trim() || null;
            }
          }
          return {
            id: job.jobId,
            originalFilename: job.fileName,
            contentType: job.fileType,
            fileSize: job.fileSize,
            status: job.acknowledgedAt ? "archived" : job.status,
            errorCode: job.errorCode,
            errorMessage: job.errorMessage,
            matchedEnrolleeId: job.matchedEnrolleeId,
            matchedEnrolleeName,
            enrolleeMatch: job.matchResult,
            parsedData: job.parsedData,
            activityId: job.activityId,
            createdAt: job.createdAt,
            processedAt: job.completedAt,
            archivedAt: job.acknowledgedAt,
            uploaderType: job.uploaderType,
            uploaderDisplayName: job.uploaderDisplayName,
          };
        })
      );

      res.json({
        jobs: jobsWithEnrolleeNames,
        total: filteredJobs.length,
      });
    } catch (error: any) {
      console.error("[CM-INTAKE] List jobs error:", error);
      res.status(500).json({ message: "Failed to list jobs" });
    }
  });

  app.get("/api/case-manager/document-intake/jobs/:jobId", requireStatePortalAccess, async (req: any, res: Response) => {
    try {
      const currentUser = await storage.getUser(req.session.userId);
      if (!currentUser || (currentUser.userRole !== "case_worker" && currentUser.userRole !== "state_portal")) {
        return res.status(403).json({ message: "State portal or case manager access required" });
      }

      const state = await caseManagerStorage.getCaseManagerState(currentUser.id);
      const { jobId } = req.params;
      const job = await documentIntakeStorage.getDocumentIntakeJobByJobId(jobId);

      if (!job) {
        return res.status(404).json({ message: "Job not found" });
      }

      if (job.programState !== state) {
        return res.status(403).json({ message: "Access denied - job belongs to different state" });
      }

      let enrollee = null;
      if (job.matchedEnrolleeId) {
        enrollee = await storage.getUser(job.matchedEnrolleeId);
      }

      res.json({
        ...job,
        enrollee: enrollee ? {
          id: enrollee.id,
          firstName: enrollee.firstName,
          lastName: enrollee.lastName,
          medicaidId: enrollee.medicaidId,
        } : null,
      });
    } catch (error: any) {
      console.error("[CM-INTAKE] Get job error:", error);
      res.status(500).json({ message: "Failed to get job details" });
    }
  });

  app.get("/api/case-manager/document-intake/jobs/:jobId/preview", requireStatePortalAccess, async (req: any, res: Response) => {
    try {
      const currentUser = await storage.getUser(req.session.userId);
      if (!currentUser || (currentUser.userRole !== "case_worker" && currentUser.userRole !== "state_portal")) {
        return res.status(403).json({ message: "State portal or case manager access required" });
      }

      const state = await caseManagerStorage.getCaseManagerState(currentUser.id);
      const { jobId } = req.params;
      const job = await documentIntakeStorage.getDocumentIntakeJobByJobId(jobId);

      if (!job) {
        return res.status(404).json({ message: "Job not found" });
      }

      if (job.programState !== state) {
        return res.status(403).json({ message: "Access denied" });
      }

      if (!job.fileS3Key) {
        return res.status(404).json({ message: "No file associated with this job" });
      }

      const s3Client = getS3Client();
      const command = new GetObjectCommand({
        Bucket: getS3Bucket(),
        Key: job.fileS3Key,
      });

      const presignedUrl = await getSignedUrl(s3Client, command, { expiresIn: 300 });

      res.json({
        url: presignedUrl,
        contentType: job.fileType,
        fileName: job.fileName,
      });
    } catch (error: any) {
      console.error("[CM-INTAKE] Preview error:", error);
      res.status(500).json({ message: "Failed to generate preview URL" });
    }
  });

  app.patch("/api/case-manager/document-intake/jobs/:jobId", requireStatePortalAccess, async (req: any, res: Response) => {
    try {
      const currentUser = await storage.getUser(req.session.userId);
      if (!currentUser || (currentUser.userRole !== "case_worker" && currentUser.userRole !== "state_portal")) {
        return res.status(403).json({ message: "State portal or case manager access required" });
      }

      const state = await caseManagerStorage.getCaseManagerState(currentUser.id);
      const { jobId } = req.params;
      const job = await documentIntakeStorage.getDocumentIntakeJobByJobId(jobId);

      if (!job) {
        return res.status(404).json({ message: "Job not found" });
      }

      if (job.programState !== state) {
        return res.status(403).json({ message: "Access denied" });
      }

      const { extractedData } = req.body;
      if (!extractedData) {
        return res.status(400).json({ message: "extractedData is required" });
      }

      await documentIntakeStorage.updateDocumentIntakeJob(jobId, {
        parsedData: extractedData,
      });

      res.json({ message: "Job updated successfully" });
    } catch (error: any) {
      console.error("[CM-INTAKE] Update job error:", error);
      res.status(500).json({ message: "Failed to update job" });
    }
  });

  app.post("/api/case-manager/document-intake/jobs/:jobId/match", requireStatePortalAccess, async (req: any, res: Response) => {
    try {
      const currentUser = await storage.getUser(req.session.userId);
      if (!currentUser || (currentUser.userRole !== "case_worker" && currentUser.userRole !== "state_portal")) {
        return res.status(403).json({ message: "State portal or case manager access required" });
      }

      const state = await caseManagerStorage.getCaseManagerState(currentUser.id);
      const { jobId } = req.params;
      const { enrolleeId } = req.body;

      if (!enrolleeId) {
        return res.status(400).json({ message: "enrolleeId is required" });
      }

      const job = await documentIntakeStorage.getDocumentIntakeJobByJobId(jobId);
      if (!job) {
        return res.status(404).json({ message: "Job not found" });
      }

      if (job.programState !== state) {
        return res.status(403).json({ message: "Access denied" });
      }

      const enrollee = await getEnrolleeByUserId(enrolleeId);
      if (!enrollee || enrollee.medicaidState !== state) {
        return res.status(404).json({ message: "Enrollee not found in your state" });
      }

      await documentIntakeStorage.updateDocumentIntakeJob(jobId, {
        matchedEnrolleeId: enrolleeId,
        matchResult: { status: "matched", method: "manual", confidence: 1.0 },
        status: job.parsedData ? "completed" : "action_required",
      });

      res.json({ message: "Enrollee matched successfully" });
    } catch (error: any) {
      console.error("[CM-INTAKE] Match error:", error);
      res.status(500).json({ message: "Failed to match enrollee" });
    }
  });

  app.post("/api/case-manager/document-intake/jobs/:jobId/approve", requireStatePortalAccess, async (req: any, res: Response) => {
    try {
      const currentUser = await storage.getUser(req.session.userId);
      if (!currentUser || (currentUser.userRole !== "case_worker" && currentUser.userRole !== "state_portal")) {
        return res.status(403).json({ message: "State portal or case manager access required" });
      }

      const state = await caseManagerStorage.getCaseManagerState(currentUser.id);
      const { jobId } = req.params;
      const job = await documentIntakeStorage.getDocumentIntakeJobByJobId(jobId);

      if (!job) {
        return res.status(404).json({ message: "Job not found" });
      }

      if (job.programState !== state) {
        return res.status(403).json({ message: "Access denied" });
      }

      if (!job.matchedEnrolleeId) {
        return res.status(400).json({ message: "Job must be matched to an enrollee first" });
      }

      if (job.activityId) {
        return res.status(400).json({ message: "Activity already created for this job" });
      }

      const parsedData = job.parsedData as any;
      if (!parsedData) {
        return res.status(400).json({ message: "No parsed data available" });
      }

      const totalHours = parsedData.hoursWorked || parsedData.hours?.[0]?.value || 0;
      const activityType = parsedData.activityType || "employment";
      const baseDescription = parsedData.description || parsedData.employerName || "Activity from document intake";

      // dates can be an object with named properties OR an array (allDates)
      // Object format: { payPeriodStart: { value, type }, payPeriodEnd: { value, type }, ... }
      // Array format (allDates): [{ type: "start_date", value }, { type: "end_date", value }, ...]
      const datesObj = parsedData.dates;
      const datesArray = parsedData.allDates;
      
      let startDateValue = parsedData.activityDate;
      let endDateValue = null;
      
      if (!startDateValue) {
        // Try object format first (newer format)
        if (datesObj && typeof datesObj === 'object' && !Array.isArray(datesObj)) {
          startDateValue = datesObj.payPeriodStart?.value;
          endDateValue = datesObj.payPeriodEnd?.value;
        }
        // Fall back to array format (allDates or legacy dates array)
        if (!startDateValue && Array.isArray(datesArray)) {
          startDateValue = datesArray.find((d: any) => d.type === "start_date")?.value;
          endDateValue = datesArray.find((d: any) => d.type === "end_date")?.value;
        }
        // Legacy: if dates itself is an array
        if (!startDateValue && Array.isArray(datesObj)) {
          startDateValue = datesObj.find((d: any) => d.type === "start_date")?.value;
          endDateValue = datesObj.find((d: any) => d.type === "end_date")?.value;
        }
      }
      const activityStartDate = startDateValue ? new Date(startDateValue) : new Date();
      const activityEndDate = endDateValue ? new Date(endDateValue) : null;

      const activitiesToCreate = splitMultiMonthActivity(activityStartDate, activityEndDate, totalHours);
      const isMultiMonth = activitiesToCreate.length > 1;

      const createdActivities: any[] = [];
      for (let i = 0; i < activitiesToCreate.length; i++) {
        const splitActivity = activitiesToCreate[i];
        const monthLabel = splitActivity.startDate.toLocaleDateString("en-US", { month: "short", year: "numeric" });
        const description = isMultiMonth
          ? `${baseDescription} [${monthLabel} - ${splitActivity.hours}h of ${totalHours}h total]`
          : baseDescription;

        const activity = await storage.createActivity(job.matchedEnrolleeId, {
          type: activityType as "employment" | "work-programs" | "educational-programs" | "community-service",
          organizationName: parsedData.employerName || parsedData.organizationName || null,
          description,
          hours: splitActivity.hours,
          activityStartDate: splitActivity.startDate,
          activityEndDate: splitActivity.endDate || splitActivity.startDate,
          source: "case_manager_intake",
        } as any);

        createdActivities.push(activity);
      }

      const primaryActivity = createdActivities[0];

      if (job.fileS3Key) {
        const s3Bucket = getS3Bucket();
        for (const activity of createdActivities) {
          await storage.createAttachment({
            activityId: activity.id,
            fileName: `intake-${jobId.substring(0, 8)}`,
            originalName: job.fileName || `document-${jobId.substring(0, 8)}`,
            fileSize: job.fileSize || 0,
            fileType: job.fileType || "application/octet-stream",
            s3Key: job.fileS3Key,
            s3Bucket,
            extractionStatus: "completed",
            extractedData: parsedData,
          });
        }
      }

      const createdActivityIds = createdActivities.map((a) => a.id);
      const existingMatchResult = job.matchResult || {};
      await documentIntakeStorage.updateDocumentIntakeJob(jobId, {
        status: "completed",
        activityId: primaryActivity.id,
        matchResult: { ...existingMatchResult, activityIds: createdActivityIds },
        completedAt: new Date(),
      });

      res.json({
        message: `${createdActivities.length} activity/activities created successfully`,
        activityIds: createdActivityIds,
      });
    } catch (error: any) {
      console.error("[CM-INTAKE] Approve error:", error);
      res.status(500).json({ message: "Failed to approve and create activity" });
    }
  });

  app.post("/api/case-manager/document-intake/jobs/:jobId/archive", requireStatePortalAccess, async (req: any, res: Response) => {
    try {
      const currentUser = await storage.getUser(req.session.userId);
      if (!currentUser || (currentUser.userRole !== "case_worker" && currentUser.userRole !== "state_portal")) {
        return res.status(403).json({ message: "State portal or case manager access required" });
      }

      const state = await caseManagerStorage.getCaseManagerState(currentUser.id);
      const { jobId } = req.params;
      const job = await documentIntakeStorage.getDocumentIntakeJobByJobId(jobId);

      if (!job) {
        return res.status(404).json({ message: "Job not found" });
      }

      if (job.programState !== state) {
        return res.status(403).json({ message: "Access denied" });
      }

      await documentIntakeStorage.acknowledgeDocumentIntakeJobs([jobId]);

      res.json({ message: "Job archived successfully" });
    } catch (error: any) {
      console.error("[CM-INTAKE] Archive error:", error);
      res.status(500).json({ message: "Failed to archive job" });
    }
  });

  app.get("/api/case-manager/document-intake/enrollee-search", requireStatePortalAccess, async (req: any, res: Response) => {
    try {
      const currentUser = await storage.getUser(req.session.userId);
      if (!currentUser || (currentUser.userRole !== "case_worker" && currentUser.userRole !== "state_portal")) {
        return res.status(403).json({ message: "State portal or case manager access required" });
      }

      const state = await caseManagerStorage.getCaseManagerState(currentUser.id);
      if (!state) {
        return res.status(400).json({ message: "State not configured" });
      }

      const { q, address, phone } = req.query;
      const hasSearchCriteria = (q && (q as string).length >= 2) || 
                                (address && (address as string).length >= 2) || 
                                (phone && (phone as string).length >= 3);
      
      if (!hasSearchCriteria) {
        return res.status(400).json({ message: "At least one search field must have 2+ characters (3+ for phone)" });
      }

      const enrollees = await dashboardStorage.searchEnrolleesExtended(
        state, 
        q as string || '',
        { 
          address: address as string,
          phone: phone as string
        }
      );

      res.json({
        enrollees: enrollees.slice(0, 20).map((e: any) => ({
          id: e.id,
          firstName: e.firstName,
          lastName: e.lastName,
          medicaidId: e.medicaidId,
          email: e.email,
          address: e.address,
          city: e.city,
          zipCode: e.zipCode,
          phone: e.phone,
          birthdate: e.birthdate,
        })),
      });
    } catch (error: any) {
      console.error("[CM-INTAKE] Enrollee search error:", error);
      res.status(500).json({ message: "Failed to search enrollees" });
    }
  });

  app.get("/api/case-manager/document-intake/enrollee/:enrolleeId/preview", requireStatePortalAccess, async (req: any, res: Response) => {
    try {
      const currentUser = await storage.getUser(req.session.userId);
      if (!currentUser || (currentUser.userRole !== "case_worker" && currentUser.userRole !== "state_portal")) {
        return res.status(403).json({ message: "State portal or case manager access required" });
      }

      const state = await caseManagerStorage.getCaseManagerState(currentUser.id);
      if (!state) {
        return res.status(400).json({ message: "State not configured" });
      }

      const { enrolleeId } = req.params;
      
      const enrollee = await storage.getUser(enrolleeId);
      if (!enrollee) {
        return res.status(404).json({ message: "Enrollee not found" });
      }

      if (enrollee.medicaidState !== state) {
        return res.status(403).json({ message: "Access denied - enrollee not in your state" });
      }

      const now = new Date();
      const currentYear = now.getFullYear();
      const currentMonth = now.getMonth() + 1;

      const [recentActivities, alerts, exemptions, complianceData] = await Promise.all([
        activityStorage.getUserActivities(enrolleeId).then(acts => acts.slice(0, 5)),
        storage.getUserAlerts(enrolleeId).then(alerts => alerts.slice(0, 5)),
        storage.getExemptions(enrolleeId).then(exempts => exempts.filter((e: any) => e.status === 'approved').slice(0, 3)),
        dashboardStorage.getEnrolleeMonthlyData(enrolleeId, currentYear, currentMonth),
      ]);

      const preview = {
        enrollee: {
          id: enrollee.id,
          firstName: enrollee.firstName,
          lastName: enrollee.lastName,
          medicaidId: enrollee.medicaidId,
          email: enrollee.email,
          phone: enrollee.phone,
          birthdate: enrollee.birthdate,
          address: enrollee.address,
          city: enrollee.city,
          state: enrollee.state,
          zipCode: enrollee.zipCode,
        },
        compliance: complianceData ? {
          status: complianceData.complianceStatus,
          reportedHours: complianceData.reportedHours,
          requiredHours: complianceData.requiredHours,
          year: currentYear,
          month: currentMonth,
        } : null,
        recentActivities: recentActivities.map((a: any) => ({
          id: a.id,
          type: a.activityType,
          date: a.activityDate,
          hours: a.hoursWorked,
          organization: a.employerName,
          status: a.status,
        })),
        activeAlerts: alerts.filter((a: any) => !a.resolvedAt).map((a: any) => ({
          id: a.id,
          severity: a.severity,
          title: a.title,
          createdAt: a.createdAt,
        })),
        activeExemptions: exemptions.map((e: any) => ({
          id: e.id,
          type: e.exemptionType,
          startDate: e.startDate,
          endDate: e.endDate,
        })),
      };

      res.json(preview);
    } catch (error: any) {
      console.error("[CM-INTAKE] Enrollee preview error:", error);
      res.status(500).json({ message: "Failed to fetch enrollee preview" });
    }
  });
}

async function processDocumentAsync(jobId: string, fileBuffer: Buffer, mimeType: string, state: string) {
  try {
    console.log(`[CM-INTAKE] Processing job ${jobId}`);

    await documentIntakeStorage.updateDocumentIntakeJob(jobId, {
      status: "processing",
      startedAt: new Date(),
    });

    const parseResult = await parseDocumentWithStateConfig(fileBuffer, mimeType, state);

    if (parseResult.extractionStatus === "failed") {
      await documentIntakeStorage.updateDocumentIntakeJob(jobId, {
        status: "failed",
        errorCode: "parse_failed",
        errorMessage: parseResult.extractionError || "Document parsing failed",
        retryable: true,
        completedAt: new Date(),
      });
      return;
    }

    const parsedData = parseResult.extractedData as any;
    const enrolleeIdentifiers = parsedData?.enrolleeIdentifiers;

    let matchedEnrollee = null;
    let matchResult: {
      status: string;
      method: string | null;
      confidence: number;
      fuzzyScore?: number;
      candidateMatches?: Array<{ id: string; name: string; score: number; confidence: string }>;
      autoCreated?: boolean;
      autoCreateError?: string | null;
      activityIds?: string[];
    } = { status: "not_found", method: null, confidence: 0 };

    // Step 1: Try exact Medicaid ID match (highest confidence)
    if (enrolleeIdentifiers?.medicaidId?.value) {
      const results = await dashboardStorage.searchEnrolleesByState(state, enrolleeIdentifiers.medicaidId.value);
      if (results.length === 1) {
        matchedEnrollee = results[0];
        matchResult = { status: "matched", method: "medicaid_id", confidence: 0.95 };
      }
    }

    // Step 2: Try fuzzy name matching if no Medicaid ID match
    if (!matchedEnrollee && enrolleeIdentifiers?.fullName?.value) {
      // Get all enrollees for this state to run fuzzy matching
      const allEnrollees = await dashboardStorage.getAllEnrolleesForFuzzyMatch(state);
      
      if (allEnrollees.length > 0) {
        const candidates: EnrolleeCandidate[] = allEnrollees.map(e => ({
          id: e.id,
          firstName: e.firstName,
          lastName: e.lastName,
          medicaidId: e.medicaidId,
          email: e.email,
          birthdate: e.birthdate,
          address: e.address,
          city: e.city,
          zipCode: e.zipCode,
        }));

        // Build context from parsed document data for DOB/address matching
        const matchContext: MatchContext = {
          inputDob: enrolleeIdentifiers?.dateOfBirth?.value || null,
          inputAddress: enrolleeIdentifiers?.address?.value || null,
          inputCity: enrolleeIdentifiers?.city?.value || null,
          inputZipCode: enrolleeIdentifiers?.zipCode?.value || null,
        };

        // Try to find a single high-confidence match
        const bestMatch = findSingleBestMatch(enrolleeIdentifiers.fullName.value, candidates, undefined, matchContext);
        
        if (bestMatch && bestMatch.confidence === 'high') {
          // High confidence (≥90): Auto-match
          matchedEnrollee = allEnrollees.find(e => e.id === bestMatch.candidate.id) || null;
          matchResult = {
            status: "matched",
            method: "fuzzy_name",
            confidence: bestMatch.score / 100,
            fuzzyScore: bestMatch.score,
          };
          console.log(`[CM-INTAKE] Fuzzy match found: score=${bestMatch.score}, confidence=high`);
        } else {
          // Get top candidates for manual review
          const topMatches = findBestNameMatches(enrolleeIdentifiers.fullName.value, candidates, {
            maxResults: 5,
            possibleMatchThreshold: 50,
          }, matchContext);

          const possibleMatches = topMatches.filter(m => m.score >= 50);
          
          if (possibleMatches.length > 0) {
            matchResult = {
              status: "needs_review",
              method: "fuzzy_name",
              confidence: 0,
              fuzzyScore: possibleMatches[0]?.score || 0,
              candidateMatches: possibleMatches.map(m => ({
                id: m.candidate.id,
                name: `${m.candidate.firstName || ''} ${m.candidate.lastName || ''}`.trim(),
                score: m.score,
                confidence: m.confidence,
              })),
            };
            console.log(`[CM-INTAKE] Fuzzy candidates found: ${possibleMatches.length} possible matches`);
          }
        }
      }
    }

    const storedParsedData = {
      activityType: parsedData?.activityType,
      activityTypeConfidence: parsedData?.activityTypeConfidence,
      employerName: parsedData?.organizationName || parsedData?.employerName,
      employeeName: parsedData?.employeeName,
      employerAddress: parsedData?.employerAddress,
      hoursWorked: parsedData?.hours?.[0]?.value,
      hoursWorkedTotal: parsedData?.hoursWorkedTotal || (parsedData?.hours?.[0] ? {
        value: parsedData.hours[0].value,
        confidence: parsedData.hours[0].confidence,
        context: parsedData.hours[0].context,
      } : null),
      activityDate: parsedData?.dates?.find((d: any) => d.type === "start_date")?.value,
      dates: {
        payPeriodStart: parsedData?.dates?.find((d: any) => d.type === "start_date") || null,
        payPeriodEnd: parsedData?.dates?.find((d: any) => d.type === "end_date") || null,
        payDate: parsedData?.dates?.find((d: any) => d.type === "pay_date") || null,
        completionDate: parsedData?.dates?.find((d: any) => d.type === "completion_date") || null,
        otherDates: parsedData?.dates?.filter((d: any) => d.type === "other") || [],
      },
      allDates: parsedData?.dates || [],
      basisOfPay: parsedData?.basisOfPay,
      payRateOrSalaryAmount: parsedData?.payRateOrSalaryAmount,
      description: parsedData?.description,
      enrolleeIdentifiers: parsedData?.enrolleeIdentifiers,
      needsReview: parsedData?.needsReview,
      reviewReasons: parsedData?.reviewReasons,
    };

    // Direct match: auto-create activity if Medicaid ID match with high confidence
    const isDirectMatch = matchedEnrollee && matchResult.method === "medicaid_id" && matchResult.confidence >= 0.95;
    let createdActivityIds: string[] = [];
    let autoCreateError: string | null = null;

    // Safely coerce hours to number
    const rawHours = storedParsedData.hoursWorked;
    const parsedHours = typeof rawHours === 'number' ? rawHours : parseFloat(String(rawHours || '0'));
    const validHours = !isNaN(parsedHours) && parsedHours > 0;

    if (isDirectMatch && storedParsedData.activityType && validHours) {
      try {
        const validActivityTypes: ActivityType[] = ["employment", "work-programs", "educational-programs", "community-service"];
        const activityType = validActivityTypes.includes(storedParsedData.activityType as ActivityType)
          ? (storedParsedData.activityType as ActivityType)
          : "employment";

        const startDateStr = storedParsedData.dates?.payPeriodStart?.value || storedParsedData.activityDate;
        const endDateStr = storedParsedData.dates?.payPeriodEnd?.value;
        const employerName = typeof storedParsedData.employerName === 'object' 
          ? storedParsedData.employerName?.value 
          : storedParsedData.employerName;

        if (startDateStr) {
          const startDate = new Date(startDateStr);
          const endDate = endDateStr ? new Date(endDateStr) : null;

          // Check if activity spans multiple months and split if needed
          const splitResults = splitMultiMonthActivity(startDate, endDate, parsedHours);

          for (const split of splitResults) {
            // Log warning if hours split unevenly
            if (split.warning) {
              console.log(`[CM-INTAKE] Split warning for job ${jobId}: ${split.warning}`);
            }

            const activityData = {
              type: activityType,
              description: storedParsedData.description || `${activityType} activity from document intake`,
              hours: split.hours,
              activityStartDate: split.startDate.toISOString().split('T')[0],
              activityEndDate: split.endDate ? split.endDate.toISOString().split('T')[0] : "",
              source: "document_intake",
              organizationName: employerName || "",
              organizationAddress: typeof storedParsedData.employerAddress === 'object'
                ? storedParsedData.employerAddress?.value || ""
                : storedParsedData.employerAddress || "",
              payRate: storedParsedData.payRateOrSalaryAmount?.value || null,
              verificationStatus: "Pending" as const,
            };
            // Cast through unknown as the schema uses z.coerce.date() which accepts strings
            const created = await activityStorage.createActivity(matchedEnrollee!.id, activityData as unknown as InsertActivity);
            createdActivityIds.push(created.id);
          }

          console.log(`[CM-INTAKE] Auto-created ${createdActivityIds.length} activity(ies) for job ${jobId}`);
        } else {
          autoCreateError = "Missing start date for activity creation";
        }
      } catch (err: any) {
        console.error(`[CM-INTAKE] Auto-create activity failed for job ${jobId}:`, err);
        autoCreateError = err.message || "Failed to auto-create activity";
      }
    } else if (isDirectMatch && !validHours) {
      autoCreateError = "Invalid or missing hours - manual review required";
    }

    // Determine final status
    let statusToSet: string;
    if (createdActivityIds.length > 0) {
      statusToSet = "completed_auto";
    } else if (matchedEnrollee) {
      statusToSet = "completed";
    } else {
      statusToSet = "action_required";
    }

    await documentIntakeStorage.updateDocumentIntakeJob(jobId, {
      status: statusToSet,
      matchedEnrolleeId: matchedEnrollee?.id || null,
      matchResult: {
        ...matchResult,
        autoCreated: createdActivityIds.length > 0,
        autoCreateError,
        activityIds: createdActivityIds.length > 0 ? createdActivityIds : undefined,
      },
      parsingResult: { status: "completed", engine: "openai_vision" },
      parsedData: storedParsedData,
      activityId: createdActivityIds[0] || null,
      completedAt: new Date(),
      errorCode: matchedEnrollee ? null : "enrollee_not_found",
      errorMessage: matchedEnrollee ? null : "Could not auto-match enrollee. Manual matching required.",
    });

    console.log(`[CM-INTAKE] Job ${jobId} processed: status=${statusToSet}, matched=${!!matchedEnrollee}, activitiesCreated=${createdActivityIds.length}`);
  } catch (error: any) {
    console.error(`[CM-INTAKE] Job ${jobId} processing failed:`, error);
    await documentIntakeStorage.updateDocumentIntakeJob(jobId, {
      status: "failed",
      errorCode: "internal_error",
      errorMessage: error.message || "An unexpected error occurred",
      retryable: true,
      completedAt: new Date(),
    });
  }
}
