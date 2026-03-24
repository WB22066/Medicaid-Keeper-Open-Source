import { type Express, Request } from "express";
import { z } from "zod";
import { insertActivitySchema, insertAttachmentSchema, activities, users, enrollees } from "@shared/schema";
import { createInsertSchema } from 'drizzle-zod';
import { db } from "../db";
import { eq } from "drizzle-orm";
import { getAWSStorageService, AWSStorageService } from "../aws-s3";
import { parseDocument, parseDocumentWithFallback } from "../document-parser";
import { type IStorage } from "../storage/interfaces";
import { nanoid } from 'nanoid';
import { sendError } from "../error-utils";
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { exec } from 'child_process';
import { promisify } from 'util';
import sharp from 'sharp';
import unzipper from 'unzipper';
import pLimit from 'p-limit';
import { caseManagerStorage } from "../storage/case-manager-storage";
import { getEnrolleeByUserId } from "../storage/user-storage";

// Batch ZIP processing job registry (in-memory)
interface BatchDocumentResult {
  filename: string;
  status: 'pending' | 'processing' | 'succeeded' | 'failed';
  extractedData?: any;
  enrolleeMatches?: any[];
  error?: string;
  processingTimeSeconds?: number;
  enginesUsed?: string[];
  confidenceScore?: number;
  fallbackUsed?: boolean;
  fallbackReason?: string;
}

interface BatchJob {
  batchId: string;
  status: 'processing' | 'completed' | 'completed_with_errors';
  totalDocuments: number;
  processedCount: number;
  successCount: number;
  failedCount: number;
  documents: BatchDocumentResult[];
  createdAt: Date;
  completedAt?: Date;
}

const batchJobs = new Map<string, BatchJob>();

// Clean up old batch jobs after 1 hour
setInterval(() => {
  const oneHourAgo = Date.now() - 60 * 60 * 1000;
  Array.from(batchJobs.entries()).forEach(([batchId, job]) => {
    if (job.createdAt.getTime() < oneHourAgo) {
      batchJobs.delete(batchId);
    }
  });
}, 5 * 60 * 1000); // Check every 5 minutes

const execAsync = promisify(exec);

async function getUserEnrollmentDate(storage: IStorage, userId: string): Promise<Date | null> {
  try {
    const enrollee = await getEnrolleeByUserId(userId);
    if (enrollee?.medicaidStartDate) {
      return new Date(enrollee.medicaidStartDate);
    }
    const user = await storage.getUser(userId);
    return user?.createdAt ? new Date(user.createdAt) : null;
  } catch (error) {
    console.error('Error getting user enrollment date:', error);
    return null;
  }
}

function formatDate(date: Date): string {
  return date.toLocaleDateString('en-US', { month: 'numeric', day: 'numeric', year: 'numeric' });
}

const canAccessActivityAttachments = async (storage: IStorage, userId: string, activityId: string, user: any) => {
  const [targetActivity] = await db
    .select()
    .from(activities)
    .where(eq(activities.id, activityId));
  
  if (!targetActivity) {
    return { allowed: false, reason: 'Activity not found' };
  }
  
  if (targetActivity.userId === userId) {
    return { allowed: true };
  }
  
  if (user?.isAdmin || user?.userRole === 'admin') {
    return { allowed: true };
  }
  
  if (user?.userRole === 'state_portal' || user?.userRole === 'case_worker') {
    const userState = await caseManagerStorage.getCaseManagerState(user.id);
    if (userState) {
      const activityOwnerEnrollee = await getEnrolleeByUserId(targetActivity.userId);
      if (activityOwnerEnrollee && activityOwnerEnrollee.medicaidState === userState) {
        return { allowed: true };
      }
    }
  }
  
  return { allowed: false, reason: 'Access denied - you do not have permission to view this activity' };
};

export function setupActivityRoutes(
  app: Express,
  storage: IStorage,
  requireAuth: any,
  upload: any
) {
  // Get all activities
  app.get("/api/activities", requireAuth, async (req: Request, res: any) => {
    try {
      let targetUserId = req.session.userId!;
      const viewAsUserId = req.query.viewAsUserId as string;
      
      if (viewAsUserId && viewAsUserId !== req.session.userId) {
        const currentUser = await storage.getUser(req.session.userId!);
        if (!currentUser || (!currentUser.isAdmin && currentUser.userRole !== 'state_portal' && currentUser.userRole !== 'case_worker')) {
          return res.status(403).json({ message: "Access denied" });
        }
        
        if (currentUser.userRole === 'state_portal' || currentUser.userRole === 'case_worker') {
          const targetEnrollee = await getEnrolleeByUserId(viewAsUserId);
          const portalUserState = await caseManagerStorage.getCaseManagerState(currentUser.id);
          if (!targetEnrollee || targetEnrollee.medicaidState !== portalUserState) {
            return res.status(403).json({ message: "Access denied: user not in your state" });
          }
        }
        
        targetUserId = viewAsUserId;
      }
      
      const activities = await storage.getActivities(targetUserId);
      res.json(activities);
    } catch (error) {
      res.status(500).json({ message: "Unable to load activities. Please refresh the page." });
    }
  });

  // Get activities by month (for admin/case_worker/state_portal use with userId query param)
  // NOTE: This MUST come before /api/activities/:id to avoid :id matching "by-month"
  app.get("/api/activities/by-month", requireAuth, async (req: Request, res: any) => {
    try {
      let userId = req.query.userId as string;
      const year = parseInt(req.query.year as string);
      const month = parseInt(req.query.month as string);
      
      console.log(`📋 GET /api/activities/by-month - userId: ${userId}, year: ${year}, month: ${month}`);
      
      if (!userId || isNaN(year) || isNaN(month) || month < 1 || month > 12) {
        return res.status(400).json({ message: "Invalid parameters" });
      }

      let targetUserId = userId === "self" ? req.session.userId! : userId;

      if (targetUserId !== req.session.userId) {
        const currentUser = await storage.getUser(req.session.userId!);
        if (!currentUser || (!currentUser.isAdmin && currentUser.userRole !== 'state_portal' && currentUser.userRole !== 'case_worker')) {
          return res.status(403).json({ message: "Access denied" });
        }
        
        if (currentUser.userRole === 'state_portal' || currentUser.userRole === 'case_worker') {
          const targetEnrollee = await getEnrolleeByUserId(targetUserId);
          const portalUserState = await caseManagerStorage.getCaseManagerState(currentUser.id);
          if (!targetEnrollee || targetEnrollee.medicaidState !== portalUserState) {
            return res.status(403).json({ message: "Access denied: user not in your state" });
          }
        }
      }

      const activities = await storage.getActivitiesByMonth(targetUserId, year, month);
      console.log(`📋 Found ${activities.length} activities for ${year}-${month}`);
      res.json(activities);
    } catch (error) {
      console.error("Error loading monthly activities:", error);
      res.status(500).json({ message: "Unable to load monthly activities. Please try again." });
    }
  });

  // Get single activity by ID (with ownership validation)
  app.get("/api/activities/:id", requireAuth, async (req: Request, res: any) => {
    try {
      const { id } = req.params;
      const userId = req.session.userId!;
      const currentUser = await storage.getUser(userId);
      
      console.log(`📋 Fetching activity ${id} for user ${userId} (${currentUser?.userRole})`);
      
      if (!currentUser) {
        return res.status(401).json({ message: "User not found" });
      }
      
      const activity = await storage.getActivityById(id);
      
      console.log(`📋 Activity found:`, activity ? 'Yes' : 'No', activity ? `(owner: ${activity.userId})` : '');
      
      if (!activity) {
        return res.status(404).json({ message: "Activity not found" });
      }
      
      const isOwner = activity.userId === userId;
      const isStatePortalUser = currentUser.userRole === 'state_portal' || currentUser.userRole === 'case_worker' || currentUser.userRole === 'admin';
      
      if (!isOwner && !isStatePortalUser) {
        return res.status(403).json({ message: "Access denied" });
      }
      
      if (isStatePortalUser && !isOwner && (currentUser.userRole === 'state_portal' || currentUser.userRole === 'case_worker')) {
        const activityOwnerEnrollee = await getEnrolleeByUserId(activity.userId);
        const portalUserState = await caseManagerStorage.getCaseManagerState(currentUser.id);
        console.log(`📋 State check: Portal user state=${portalUserState}, Activity owner state=${activityOwnerEnrollee?.medicaidState}`);
        if (!activityOwnerEnrollee || activityOwnerEnrollee.medicaidState !== portalUserState) {
          return res.status(403).json({ message: "Access denied to activities outside your state" });
        }
      }
      
      console.log(`📋 Access granted - returning activity`);
      
      res.json(activity);
    } catch (error) {
      console.error("Error fetching activity:", error);
      res.status(500).json({ message: "Failed to fetch activity" });
    }
  });

  // Get activities by month
  app.get("/api/activities/month/:year/:month", requireAuth, async (req: Request, res: any) => {
    try {
      const year = parseInt(req.params.year);
      const month = parseInt(req.params.month);
      
      if (isNaN(year) || isNaN(month) || month < 1 || month > 12) {
        return res.status(400).json({ message: "Invalid year or month" });
      }

      const activities = await storage.getActivitiesByMonth(req.session.userId!, year, month);
      res.json(activities);
    } catch (error) {
      res.status(500).json({ message: "Unable to load monthly activities. Please try again." });
    }
  });

  // Create new activity (with optional file uploads)
  app.post("/api/activities", requireAuth, upload.array('files', 5), async (req: Request, res: any) => {
    try {
      console.log('Received activity data:', req.body);
      const files = req.files as Express.Multer.File[];
      console.log('Files upload detected:', files ? files.length : 0);
      if (files && files.length > 0) {
        console.log('Files details:', files.map(f => ({
          originalname: f.originalname,
          mimetype: f.mimetype,
          size: f.size
        })));
      }
      
      let processedData = { ...req.body };
      if (processedData.activityStartDate instanceof Date) {
        processedData.activityStartDate = processedData.activityStartDate.toLocaleDateString('en-CA');
      }
      if (processedData.activityEndDate instanceof Date) {
        processedData.activityEndDate = processedData.activityEndDate.toLocaleDateString('en-CA');
      }
      
      const validatedData = insertActivitySchema.parse(processedData);
      
      if (typeof validatedData.activityStartDate === 'string') {
        const [year, month, day] = (validatedData.activityStartDate as string).split('-').map(Number);
        validatedData.activityStartDate = new Date(year, month - 1, day, 12, 0, 0);
      }
      if (typeof validatedData.activityEndDate === 'string') {
        const [year, month, day] = (validatedData.activityEndDate as string).split('-').map(Number);
        validatedData.activityEndDate = new Date(year, month - 1, day, 12, 0, 0);
      }
      
      const enrollmentDate = await getUserEnrollmentDate(storage, req.session.userId!);
      if (enrollmentDate && validatedData.activityStartDate) {
        const enrollmentDay = new Date(enrollmentDate.getFullYear(), enrollmentDate.getMonth(), enrollmentDate.getDate());
        const activityDay = new Date(validatedData.activityStartDate.getFullYear(), validatedData.activityStartDate.getMonth(), validatedData.activityStartDate.getDate());
        
        if (activityDay < enrollmentDay) {
          return res.status(400).json({
            message: `Activity start date (${formatDate(validatedData.activityStartDate)}) cannot be before enrollment date (${formatDate(enrollmentDate)}). No activities or exemptions are allowed before enrollment.`
          });
        }
      }
      
      const { splitMultiMonthActivity } = await import('../activity-utils');
      const splitActivities = splitMultiMonthActivity(
        validatedData.activityStartDate,
        validatedData.activityEndDate || null,
        parseFloat(String(validatedData.hours))
      );
      
      const createdActivities = [];
      const isSplit = splitActivities.length > 1;
      
      for (const splitActivity of splitActivities) {
        const activityToCreate = {
          ...validatedData,
          activityStartDate: splitActivity.startDate,
          activityEndDate: splitActivity.endDate,
          hours: splitActivity.hours.toString(),
          description: isSplit 
            ? `${validatedData.description} (split into separate records per month)`
            : validatedData.description
        };
        
        const activity = await storage.createActivity(req.session.userId!, activityToCreate);
        createdActivities.push(activity);
      }
      
      if (files && files.length > 0) {
        try {
          const userId = req.session.userId!;
          const awsStorage = getAWSStorageService();
          
          if (!awsStorage) {
            console.log("⚠️ File uploads skipped - AWS storage not configured for activity creation");
            return res.json({ 
              activities: createdActivities,
              splitCount: createdActivities.length 
            });
          }
          
          let uploadedCount = 0;
          
          for (const file of files) {
            try {
              if (!AWSStorageService.validateFileSize(file.size)) {
                console.error(`❌ File ${file.originalname} is too large. Skipping.`);
                continue;
              }
              
              if (!AWSStorageService.validateFileType(file.originalname)) {
                console.error(`❌ Invalid file type for ${file.originalname}. Skipping.`);
                continue;
              }
              
              const primaryActivity = createdActivities[0];
              const s3Key = awsStorage.generateS3Key(userId, primaryActivity.id, file.originalname);
              const uploadResult = await awsStorage.uploadFile(
                file.buffer,
                file.mimetype,
                s3Key
              );
              
              if (!uploadResult.success) {
                console.error(`❌ File upload failed for ${file.originalname}:`, uploadResult.error);
                continue;
              }
              
              const createdAttachments = [];
              for (const activity of createdActivities) {
                const attachmentData = {
                  activityId: activity.id,
                  fileName: s3Key.split('/').pop() || file.originalname,
                  originalName: file.originalname,
                  fileSize: file.size,
                  fileType: file.mimetype,
                  s3Key,
                  s3Bucket: process.env.AWS_S3_BUCKET?.trim() || 'medicaid-keeper-attachments',
                };
                
                const validatedAttachmentData = insertAttachmentSchema.parse(attachmentData);
                const attachment = await storage.createAttachment(validatedAttachmentData);
                createdAttachments.push(attachment);
                console.log(`✅ Attachment created for activity ${activity.id}: ${file.originalname}`);
              }
              
              uploadedCount++;
              
              const primaryAttachment = createdAttachments[0];
              
              const documentTypes = [
                'application/pdf', 
                'application/msword', 
                'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
                'image/jpeg',
                'image/jpg',
                'image/png'
              ];
              
              if (documentTypes.includes(file.mimetype)) {
                try {
                  const s3BucketForParsing = process.env.AWS_S3_BUCKET?.trim() || 'medicaid-keeper-attachments';
                  const primaryActivity = createdActivities[0];
                  
                  console.log(`📄 Parsing document attachment for ${createdAttachments.length} activity/activities: ${file.originalname}`);
                  console.log(`📄 Split-month upload detected: ${createdActivities.length > 1 ? 'YES' : 'NO'} (${createdActivities.length} activities created)`);
                  
                  const parseResult = await parseDocument(
                    s3BucketForParsing,
                    s3Key,
                    file.mimetype
                  );
                  
                  if (parseResult.extractionStatus === 'completed' && parseResult.extractedData) {
                    for (const attachment of createdAttachments) {
                      await storage.updateAttachment(attachment.id, {
                        extractedData: parseResult.extractedData as any,
                        extractionStatus: 'completed'
                      });
                      console.log(`✅ Document parsed successfully for attachment ${attachment.id}`);
                    }
                    
                    try {
                      await storage.createAlertJob({
                        attachmentId: primaryAttachment.id,
                        activityId: primaryActivity.id,
                        userId,
                        s3Bucket: s3BucketForParsing,
                        s3Key,
                        fileType: file.mimetype,
                      });

                      fetch(`http://localhost:5000/api/alert-detection/process-now`, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                      }).catch(err => console.error('Failed to trigger alert detection:', err));

                      console.log(`🔍 Alert detection job queued for attachment ${primaryAttachment.id}`);
                    } catch (alertError) {
                      console.error('⚠️ Failed to queue alert detection job (non-fatal):', alertError);
                    }
                  }
                } catch (parseError) {
                  const errorMessage = parseError instanceof Error ? parseError.message : String(parseError);
                  console.error(`⚠️ Document parsing failed for ${file.originalname} (non-fatal):`, parseError);
                  
                  for (const attachment of createdAttachments) {
                    try {
                      await storage.updateAttachment(attachment.id, {
                        extractionStatus: 'failed',
                        extractionError: `Parsing failed: ${errorMessage}`
                      });
                      console.log(`⚠️ Marked attachment ${attachment.id} as failed due to parsing error`);
                    } catch (updateError) {
                      console.error(`❌ Failed to update attachment status for ${attachment.id}:`, updateError);
                    }
                  }
                }
              }
              
            } catch (fileError) {
              console.error(`❌ Error processing file ${file.originalname}:`, fileError);
            }
          }
          
          if (createdActivities.length > 1) {
            console.log(`✅ Successfully uploaded ${uploadedCount} out of ${files.length} files and attached to ${createdActivities.length} split activities`);
          } else {
            console.log(`✅ Successfully uploaded ${uploadedCount} out of ${files.length} files for activity ${createdActivities[0].id}`);
          }
          
        } catch (filesError) {
          console.error('❌ Error processing file uploads for new activity:', filesError);
        }
      }
      
      for (const createdActivity of createdActivities) {
        try {
          const activityDate = new Date(createdActivity.activityStartDate);
          const { triggerMonthlyAlertAnalysis } = await import('../monthly-alert-trigger');
          await triggerMonthlyAlertAnalysis(req.session.userId!, activityDate.getFullYear(), activityDate.getMonth() + 1);
          
          await storage.createAlertJob({
            activityId: createdActivity.id,
            userId: req.session.userId!,
          });

          fetch(`http://localhost:5000/api/alert-detection/process-now`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
          }).catch(err => console.error('Failed to trigger alert detection:', err));

          console.log(`🔍 Alert detection job queued for activity ${createdActivity.id}`);
        } catch (alertError) {
          console.error('⚠️ Failed to queue alert detection job for activity (non-fatal):', alertError);
        }
      }
      
      if (createdActivities.length > 1) {
        res.status(201).json({ 
          activities: createdActivities,
          splitCount: createdActivities.length,
          message: `Activity split into ${createdActivities.length} months`
        });
      } else {
        res.status(201).json(createdActivities[0]);
      }
    } catch (error) {
      console.error('Activity creation error:', error);
      if (error instanceof z.ZodError) {
        const fieldErrors: { [key: string]: string } = {};
        
        error.errors.forEach((err) => {
          const field = err.path[0] as string;
          switch (field) {
            case 'type':
              fieldErrors[field] = 'Please select an activity type.';
              break;
            case 'description':
              fieldErrors[field] = 'Activity description is required.';
              break;
            case 'hours':
              fieldErrors[field] = 'Please enter the number of hours (e.g., 2.5).';
              break;
            case 'activityStartDate':
              fieldErrors[field] = 'Please select a valid start date.';
              break;
            case 'activityEndDate':
              fieldErrors[field] = 'Please select a valid end date.';
              break;
            default:
              fieldErrors[field] = err.message;
          }
        });
        
        return res.status(400).json({ 
          message: "Please fix the following errors before saving:",
          fieldErrors,
          errors: error.errors 
        });
      }
      
      if (error && typeof error === 'object' && 'message' in error) {
        const errorMessage = String(error.message);
        
        if (errorMessage.includes('Activity period cannot span more than 31 days')) {
          return res.status(400).json({ 
            message: "This document shows a work period that's too long. The dates cannot span more than 31 days. Please split this into separate activities if needed."
          });
        }
        
        if (errorMessage.includes('Activity start and end dates must be in the same month')) {
          return res.status(400).json({ 
            message: "This document shows dates in different months. Please create separate activities for each month, or contact support if you need help."
          });
        }
        
        if (errorMessage.includes('Activity start date cannot be more than 90 days in the future')) {
          return res.status(400).json({ 
            message: "The activity date cannot be more than 90 days in the future."
          });
        }
        
        if (errorMessage.includes('Activity start date cannot be more than 3 years in the past')) {
          return res.status(400).json({ 
            message: "The activity date is too far in the past (more than 3 years ago)."
          });
        }
        
        if (errorMessage.includes('Activity end date cannot be before start date')) {
          return res.status(400).json({ 
            message: "The end date cannot be before the start date."
          });
        }
      }
      
      res.status(500).json({ message: "Unable to save activity. Please try again." });
    }
  });

  // Update activity (with file upload support)
  app.patch("/api/activities/:id", requireAuth, upload.array('files', 5), async (req: Request, res: any) => {
    try {
      const { id } = req.params;
      const userId = req.session.userId!;
      
      console.log(`🔄 Updating activity ${id} for user ${userId}`);
      console.log('Request headers:', req.headers['content-type']);
      console.log('Request body:', req.body);
      
      let updateData: any = {};
      let fileData = {};

      if (req.headers['content-type']?.includes('multipart/form-data')) {
        updateData = {
          type: req.body.type,
          description: req.body.description,
          hours: req.body.hours,
          activityStartDate: req.body.activityStartDate,
          activityEndDate: req.body.activityEndDate,
        };

        console.log('Files uploaded:', req.files ? (req.files as any[]).length : 0);
        if (req.files && (req.files as any[]).length > 0) {
          console.log('Processing uploaded files...');
        }
      } else {
        updateData = {
          type: req.body.type,
          description: req.body.description,
          hours: req.body.hours,
          activityStartDate: req.body.activityStartDate,
          activityEndDate: req.body.activityEndDate,
        };
      }

      Object.keys(updateData).forEach(key => {
        if (updateData[key] === undefined || updateData[key] === null || updateData[key] === '') {
          delete updateData[key];
        }
      });

      if (updateData.description && typeof updateData.description === 'string') {
        updateData.description = updateData.description.trim();
      }
      
      if (updateData.hours) {
        updateData.hours = Number(updateData.hours);
        if (isNaN(updateData.hours) || updateData.hours <= 0 || updateData.hours > 500) {
          return res.status(400).json({ 
            message: "Hours must be a valid number between 0.1 and 500" 
          });
        }
      }

      console.log('Cleaned update data:', updateData);

      const updateActivitySchema = createInsertSchema(activities).omit({
        id: true,
        userId: true,
        createdAt: true,
      }).extend({
        description: z.string().min(1, "Description is required").optional(),
        hours: z.coerce.number().min(0.5).max(500).optional(),
        activityStartDate: z.string().pipe(z.coerce.date()).optional(),
        activityEndDate: z.string().pipe(z.coerce.date()).optional(),
      }).partial();
      
      const validatedData = updateActivitySchema.parse(updateData);

      if (typeof validatedData.activityStartDate === 'string') {
        const [year, month, day] = (validatedData.activityStartDate as string).split('-').map(Number);
        validatedData.activityStartDate = new Date(year, month - 1, day, 12, 0, 0);
      }
      if (typeof validatedData.activityEndDate === 'string') {
        const [year, month, day] = (validatedData.activityEndDate as string).split('-').map(Number);
        validatedData.activityEndDate = new Date(year, month - 1, day, 12, 0, 0);
      }

      const updatePayload = { ...validatedData };
      if (Object.keys(fileData).length > 0) {
        Object.assign(updatePayload, fileData);
      }

      console.log('Final update payload:', updatePayload);

      const existingActivity = await storage.getActivity(userId, id);
      if (!existingActivity) {
        console.log(`❌ Activity ${id} not found for user ${userId}`);
        return res.status(404).json({ message: "Activity not found" });
      }

      const oldDate = new Date(existingActivity.activityStartDate);
      const oldMonth = oldDate.getMonth() + 1;
      const oldYear = oldDate.getFullYear();

      const allowedSources = ['web', 'sms', 'email', 'document_upload', 'voice'];
      if (!allowedSources.includes(existingActivity.source)) {
        console.log(`❌ Edit denied for activity ${id} - source: ${existingActivity.source}`);
        return res.status(403).json({ 
          message: "This activity cannot be edited as it was created by an external system.",
          source: existingActivity.source
        });
      }

      // Pass the current user as the one making the change (for audit logging)
      const changedByUserId = req.session.userId;
      const updatedActivity = await storage.updateActivity(userId, id, updatePayload, changedByUserId);

      if (!updatedActivity) {
        console.log(`❌ Activity ${id} not found for user ${userId}`);
        return res.status(404).json({ message: "Activity not found or you don't have permission to edit it" });
      }

      console.log(`✅ Successfully updated activity ${id}`);
      
      try {
        await storage.createAlertJob({
          activityId: updatedActivity.id,
          userId: userId,
        });

        fetch(`http://localhost:5000/api/alert-detection/process-now`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
        }).catch(err => console.error('Failed to trigger alert detection:', err));

        console.log(`🔍 Alert detection job queued for edited activity ${updatedActivity.id}`);
      } catch (alertError) {
        console.error('⚠️ Failed to queue alert detection job for edited activity (non-fatal):', alertError);
      }
      
      try {
        const newDate = new Date(updatedActivity.activityStartDate);
        const newMonth = newDate.getMonth() + 1;
        const newYear = newDate.getFullYear();
        
        const { triggerMonthlyAlertAnalysis } = await import('../monthly-alert-trigger');
        
        await triggerMonthlyAlertAnalysis(userId, newYear, newMonth);
        
        if (oldMonth !== newMonth || oldYear !== newYear) {
          console.log(`🔄 Activity moved from ${oldYear}-${oldMonth} to ${newYear}-${newMonth}, recalculating both months`);
          await triggerMonthlyAlertAnalysis(userId, oldYear, oldMonth);
        }
      } catch (alertError) {
        console.error('⚠️ Failed to trigger monthly alert analysis (non-fatal):', alertError);
      }

      if (req.files && (req.files as any[]).length > 0) {
        console.log(`📎 Processing ${(req.files as any[]).length} uploaded files...`);
        
        const awsStorage = getAWSStorageService();
        if (!awsStorage) {
          console.log("⚠️ File uploads skipped - AWS storage not configured for activity update");
        } else {
          for (const file of req.files as any[]) {
            try {
              const s3Key = awsStorage.generateS3Key(userId, id, file.originalname);
              const uploadResult = await awsStorage.uploadFile(
                file.buffer,
                file.mimetype,
                s3Key
              );
              
              if (!uploadResult.success) {
                console.error(`❌ File upload failed for ${file.originalname}:`, uploadResult.error);
                continue;
              }
              
              const attachmentData = {
                activityId: id,
                fileName: s3Key.split('/').pop() || file.originalname,
                originalName: file.originalname,
                fileSize: file.size,
                fileType: file.mimetype,
                s3Key,
                s3Bucket: process.env.AWS_S3_BUCKET?.trim() || 'medicaid-keeper-attachments',
              };
              
              const validatedAttachmentData = insertAttachmentSchema.parse(attachmentData);
              await storage.createAttachment(validatedAttachmentData);
              console.log(`✅ File uploaded and attachment created for activity ${id}: ${file.originalname}`);
            } catch (error) {
              console.error(`❌ Failed to upload file ${file.originalname}:`, error);
            }
          }
        }
      }

      res.json(updatedActivity);
    } catch (error) {
      if (error instanceof z.ZodError) {
        console.error('Validation error updating activity:', error.errors);
        const fieldErrors: { [key: string]: string } = {};
        
        error.errors.forEach((err) => {
          const field = err.path[0] as string;
          switch (field) {
            case 'type':
              fieldErrors[field] = 'Please select a valid activity type.';
              break;
            case 'description':
              fieldErrors[field] = 'Activity description is required.';
              break;
            case 'hours':
              fieldErrors[field] = 'Please enter valid hours (e.g., 2.5).';
              break;
            case 'activityStartDate':
              fieldErrors[field] = 'Please select a valid start date.';
              break;
            case 'activityEndDate':
              fieldErrors[field] = 'Please select a valid end date.';
              break;
            default:
              fieldErrors[field] = err.message;
          }
        });
        
        return res.status(400).json({ 
          message: "Please fix the following errors:",
          fieldErrors,
          errors: error.errors 
        });
      }
      
      console.error("❌ Error updating activity:", error);
      console.error("Request details:", {
        activityId: req.params.id,
        userId: req.session.userId,
        body: req.body,
        headers: req.headers['content-type']
      });
      
      res.status(500).json({ 
        message: "Failed to update activity. Please try again.",
        debug: process.env.NODE_ENV === 'development' ? (error as Error).message : undefined
      });
    }
  });

  // Remove attachment from activity
  app.delete("/api/activities/:id/remove-attachment", requireAuth, async (req: Request, res: any) => {
    try {
      const { id } = req.params;
      const userId = req.session.userId!;
      
      const existingActivity = await storage.getActivity(userId, id);
      if (!existingActivity) {
        return res.status(404).json({ message: "Activity not found" });
      }

      const allowedSources = ['web', 'sms', 'email', 'document_upload', 'voice'];
      if (!allowedSources.includes(existingActivity.source)) {
        console.log(`❌ Attachment removal denied for activity ${id} - source: ${existingActivity.source}`);
        return res.status(403).json({ 
          message: "This activity cannot be modified as it was created by an external system.",
          source: existingActivity.source
        });
      }
      
      const updatedActivity = await storage.updateActivity(
        userId, 
        id, 
        { fileName: null, filePath: null, fileSize: null, fileType: null } as any,
        req.session.userId
      );

      if (!updatedActivity) {
        return res.status(404).json({ message: "Activity not found" });
      }

      try {
        await storage.createAlertJob({
          activityId: id,
          userId,
        });

        fetch(`http://localhost:5000/api/alert-detection/process-now`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
        }).catch(err => console.error('Failed to trigger alert re-evaluation:', err));

        console.log(`🔍 Queued alert re-evaluation for activity ${id} after legacy attachment removal`);
      } catch (alertError) {
        console.error('⚠️ Failed to queue alert re-evaluation (non-fatal):', alertError);
      }

      res.json(updatedActivity);
    } catch (error) {
      console.error("Error removing attachment:", error);
      res.status(500).json({ message: "Failed to remove attachment" });
    }
  });

  // Parse document and return extracted data (for "Add Document" feature)
  // Note: No auth required for testing on /parse page
  app.post("/api/parse-document", upload.single('file'), async (req: Request, res: any) => {
    try {
      const file = req.file as Express.Multer.File;
      const userId = req.session?.userId || 0; // Allow anonymous for testing

      if (!file) {
        return res.status(400).json({ message: 'No file provided' });
      }

      console.log('🔍 BACKEND DEBUG - /api/parse-document endpoint hit');
      console.log('🌍 Environment:', {
        NODE_ENV: process.env.NODE_ENV || 'development',
        AWS_REGION_RAW: process.env.AWS_REGION || 'not set',
        AWS_REGION_PARSED: (process.env.AWS_REGION || 'us-east-2').split(' ').pop(),
        AWS_S3_BUCKET: process.env.AWS_S3_BUCKET || 'not set',
        AWS_S3_BUCKET_DEV: process.env.AWS_S3_BUCKET_DEV || 'not set',
        AWS_S3_BUCKET_PROD: process.env.AWS_S3_BUCKET_PROD || 'not set',
        AWS_ACCESS_KEY_ID: process.env.AWS_ACCESS_KEY_ID ? `${process.env.AWS_ACCESS_KEY_ID.substring(0, 8)}...` : 'not set',
        AWS_SECRET_ACCESS_KEY: process.env.AWS_SECRET_ACCESS_KEY ? '[SET]' : '[NOT SET]'
      });
      console.log('📁 Received File:', {
        originalname: file.originalname,
        mimetype: file.mimetype,
        size: file.size,
        bufferLength: file.buffer?.length || 0
      });
      console.log('👤 User ID:', userId);
      
      console.log(`📄 Parsing document for user ${userId}: ${file.originalname}`);

      const awsStorage = getAWSStorageService();
      if (!awsStorage) {
        return res.status(500).json({ message: 'Storage service not configured' });
      }

      if (!AWSStorageService.validateFileSize(file.size)) {
        return res.status(400).json({ message: 'File is too large. Maximum size is 10MB.' });
      }

      if (!AWSStorageService.validateFileType(file.originalname)) {
        return res.status(400).json({ message: 'Invalid file type. Allowed types: PDF, DOC, DOCX, TXT, JPG, JPEG, PNG, XLS, XLSX, ZIP' });
      }

      const tempId = nanoid();
      const s3Key = awsStorage.generateS3Key(userId, tempId, file.originalname);

      const uploadResult = await awsStorage.uploadFile(
        file.buffer,
        file.mimetype,
        s3Key
      );

      if (!uploadResult.success) {
        console.error(`❌ File upload failed:`, uploadResult.error);
        return res.status(500).json({ message: `Failed to upload file: ${uploadResult.error}` });
      }

      console.log(`✅ File uploaded to S3: ${s3Key}`);

      const s3Bucket = awsStorage.getBucket();
      console.log('🔍 BACKEND DEBUG - Bucket Selection for Textract:', {
        selectedBucket: s3Bucket,
        bucketSource: 'awsStorage.getBucket()',
        note: 'This bucket MUST match the bucket where file was uploaded'
      });
      console.log('🔍 BACKEND DEBUG - About to call parseDocument with:', {
        s3Bucket,
        s3Key,
        fileType: file.mimetype,
        region: (process.env.AWS_REGION || 'us-east-2').split(' ').pop()
      });
      
      const parseResult = await parseDocument(s3Bucket, s3Key, file.mimetype);

      console.log(`📄 Document parsing completed: ${parseResult.extractionStatus}`);
      console.log(`📄 Extracted data:`, JSON.stringify(parseResult.extractedData, null, 2));

      const fileInfo = {
        s3Key,
        s3Bucket,
        originalName: file.originalname,
        fileName: s3Key.split('/').pop() || file.originalname,
        fileSize: file.size,
        fileType: file.mimetype,
        tempId,
      };

      // Check for "completed but no essential data" - treat as failure
      // If OpenAI returned "completed" but with no hours AND no dates, it's useless (activityType alone isn't enough)
      const extractedData = parseResult.extractedData;
      const hasNoEssentialData = parseResult.extractionStatus === 'completed' && (
        !extractedData || (
          (!extractedData.hours || extractedData.hours.length === 0) &&
          (!extractedData.dates || extractedData.dates.length === 0)
        )
      );
      
      // Use local variables to avoid mutating readonly parseResult
      let extractionStatus = parseResult.extractionStatus;
      let extractionError = parseResult.extractionError;
      
      if (hasNoEssentialData) {
        console.log(`⚠️ OpenAI returned 'completed' but with no essential data - treating as failure`);
        extractionStatus = 'failed';
        extractionError = 'Can not find activity data in document, please edit or delete and resubmit';
      }

      if (extractionStatus === 'failed' && userId && userId !== 0) {
        console.log(`⚠️ Document parsing failed for user ${userId}, creating error activity...`);
        
        const today = new Date();
        const errorDescription = `Document parsing failed: ${extractionError || 'Unknown error'}. File: ${file.originalname}`;
        
        const activityData = {
          type: 'employment' as const,
          description: errorDescription,
          hours: 0,
          activityStartDate: today,
          source: 'web',
        };
        
        try {
          const activity = await storage.createActivity(userId, activityData);
          console.log(`✅ Created error activity ${activity.id} for failed document parsing`);
          
          const attachmentData = {
            activityId: activity.id,
            fileName: fileInfo.fileName,
            originalName: fileInfo.originalName,
            fileSize: fileInfo.fileSize,
            fileType: fileInfo.fileType,
            s3Key: fileInfo.s3Key,
            s3Bucket: fileInfo.s3Bucket,
            extractionStatus: 'failed' as const,
            extractionError: extractionError || 'Parsing failed',
          };
          
          const validatedAttachmentData = insertAttachmentSchema.parse(attachmentData);
          const attachment = await storage.createAttachment(validatedAttachmentData);
          console.log(`✅ Created attachment ${attachment.id} for error activity ${activity.id}`);
          
          const response = {
            extractionStatus,
            extractedData: parseResult.extractedData,
            extractionError,
            fileInfo,
            failedActivity: {
              id: activity.id,
              description: errorDescription,
              attachmentId: attachment.id,
            }
          };
          
          console.log(`📄 Sending response with failed activity:`, JSON.stringify(response, null, 2));
          return res.json(response);
        } catch (activityError) {
          console.error(`❌ Failed to create error activity:`, activityError);
        }
      }

      const response = {
        extractionStatus,
        extractedData: parseResult.extractedData,
        extractionError,
        fileInfo,
      };
      
      console.log(`📄 Sending response:`, JSON.stringify(response, null, 2));
      res.json(response);

    } catch (error) {
      sendError(res, 500, error, 'Failed to parse document', '❌ Error parsing document');
    }
  });

  // Parse document test endpoint (uses main parseDocument function)
  // Note: No auth required for testing on /parse page
  app.post("/api/test/parse-document", upload.single('file'), async (req: Request, res: any) => {
    try {
      const file = req.file as Express.Multer.File;

      if (!file) {
        return res.status(400).json({ message: 'No file provided' });
      }

      const openaiApiKey = process.env.OPENAI_API_KEY;
      if (!openaiApiKey) {
        return res.status(500).json({ message: 'OPENAI_API_KEY not configured' });
      }

      console.log(`🤖 OpenAI Vision parsing document: ${file.originalname}`);

      // Check file type and convert PDF to PNG if needed
      let base64Content: string;
      let mimeType: string;
      const isPdf = file.mimetype === 'application/pdf';
      
      if (isPdf) {
        console.log(`📄 Converting PDF to PNG for OpenAI Vision...`);
        
        // Create temp directory and file
        const tempDir = path.join(os.tmpdir(), `pdf-convert-${nanoid()}`);
        const tempPdfPath = path.join(tempDir, 'input.pdf');
        const outputPrefix = path.join(tempDir, 'page');
        
        try {
          // Create temp directory
          fs.mkdirSync(tempDir, { recursive: true });
          
          // Write PDF buffer to temp file
          fs.writeFileSync(tempPdfPath, file.buffer);
          
          // Convert PDF to PNG using pdftoppm (from poppler-utils)
          // -png: output PNG format
          // -f 1 -l 1: first page only
          // -r 150: 150 DPI resolution
          await execAsync(`pdftoppm -png -f 1 -l 1 -r 150 "${tempPdfPath}" "${outputPrefix}"`);
          
          // Read the converted PNG (pdftoppm names output as page-1.png)
          const pngFiles = fs.readdirSync(tempDir).filter(f => f.endsWith('.png'));
          if (pngFiles.length === 0) {
            throw new Error('PDF conversion produced no PNG files');
          }
          
          const pngPath = path.join(tempDir, pngFiles[0]);
          const pngBuffer = fs.readFileSync(pngPath);
          
          // Optimization will happen after the if/else block for all images
          base64Content = pngBuffer.toString('base64');
          mimeType = 'image/png';
          
          console.log(`✅ PDF converted to PNG (${pngBuffer.length} bytes)`);
          
          // Cleanup temp files
          fs.rmSync(tempDir, { recursive: true, force: true });
          
        } catch (conversionError: any) {
          // Cleanup on error
          try {
            fs.rmSync(tempDir, { recursive: true, force: true });
          } catch {}
          
          console.error('❌ PDF conversion error:', conversionError);
          return res.status(500).json({ 
            message: 'Failed to convert PDF to image for OpenAI Vision',
            error: conversionError.message
          });
        }
      } else {
        // Use original image file
        base64Content = file.buffer.toString('base64');
        mimeType = file.mimetype;
        
        // Validate it's an image
        if (!mimeType.startsWith('image/')) {
          return res.status(400).json({ 
            message: 'OpenAI Vision only supports images (JPG, PNG, GIF, WebP) and PDF files.' 
          });
        }
      }

      // Optimize image for OpenAI Vision: JPEG quality 85, max 2000px long edge
      try {
        const originalSize = Buffer.from(base64Content, 'base64').length;
        console.log(`📐 Optimizing image for OpenAI Vision (original: ${originalSize} bytes)...`);
        
        const imageBuffer = Buffer.from(base64Content, 'base64');
        const metadata = await sharp(imageBuffer).metadata();
        const { width = 0, height = 0 } = metadata;
        
        // Calculate resize dimensions (max 2000px on long edge)
        const maxDimension = 2000;
        let resizeOptions: { width?: number; height?: number } = {};
        
        if (width > maxDimension || height > maxDimension) {
          if (width > height) {
            resizeOptions = { width: maxDimension };
          } else {
            resizeOptions = { height: maxDimension };
          }
        }
        
        // Convert to JPEG with quality 85
        const optimizedBuffer = await sharp(imageBuffer)
          .resize(resizeOptions.width, resizeOptions.height, { 
            fit: 'inside',
            withoutEnlargement: true 
          })
          .jpeg({ quality: 85 })
          .toBuffer();
        
        base64Content = optimizedBuffer.toString('base64');
        mimeType = 'image/jpeg';
        
        const newSize = optimizedBuffer.length;
        const reduction = Math.round((1 - newSize / originalSize) * 100);
        console.log(`✅ Image optimized: ${originalSize} → ${newSize} bytes (${reduction}% reduction), ${width}x${height} → ${resizeOptions.width || width}x${resizeOptions.height || height}`);
      } catch (optimizeError: any) {
        console.warn(`⚠️ Image optimization failed, using original: ${optimizeError.message}`);
        // Continue with original image if optimization fails
      }

      // Build the OpenAI Vision request - optimized prompt for speed
      const systemPrompt = `You are a document parser for Medicaid activity tracking.

Goal: extract ONLY the essential fields from pay stubs, employer letters, or training/certificates.
Do NOT transcribe the entire document. Do NOT output fullText.

Extract:
1) activityType: one of employment, training, volunteer, job_search
2) hoursWorkedTotal: total hours for the relevant period (if present)
3) payPeriodStart, payPeriodEnd (or other start/end dates if no pay period)
4) employerName (organization name)
5) employeeName (person name on the document)
6) payRateOrSalaryAmount (nice-to-have): 
   - If hourly, return hourly rate
   - If salary, return salary per pay period (or stated salary amount)
7) employerAddress (nice-to-have)

ENROLLEE IDENTIFIERS - Extract if visible anywhere in the document:
8) enrolleeIdentifiers: Look for these personal identifiers to help match to an existing enrollee:
   - fullName: The person's full name (first, middle, last)
   - dateOfBirth: DOB in any format (convert to YYYY-MM-DD)
   - ssn: Social Security Number (any format like XXX-XX-XXXX or XXXXXXXXX)
   - medicaidId: Medicaid ID, Member ID, Case Number, or similar state ID
   - phoneNumber: Any phone number for the person
   - email: Email address
   - address: Mailing/home address

Exclusions (ignore even if present):
- tax deductions, YTD totals, benefits/insurance, banking/account numbers, routing numbers

Output JSON only, with this exact structure and no extra keys:

{
  "activityType": "employment" | "training" | "volunteer" | "job_search",
  "activityTypeConfidence": number,
  "employeeName": { "value": string | null, "confidence": number, "context": string | null },
  "employerName": { "value": string | null, "confidence": number, "context": string | null },
  "employerAddress": { "value": string | null, "confidence": number, "context": string | null },
  "hoursWorkedTotal": { "value": number | null, "confidence": number, "context": string | null, "unit": "hours" },
  "dates": {
    "payPeriodStart": { "value": "YYYY-MM-DD" | null, "confidence": number, "context": string | null },
    "payPeriodEnd": { "value": "YYYY-MM-DD" | null, "confidence": number, "context": string | null },
    "payDate": { "value": "YYYY-MM-DD" | null, "confidence": number, "context": string | null }
  },
  "basisOfPay": "hourly" | "salary" | null,
  "payRateOrSalaryAmount": { "value": number | null, "confidence": number, "context": string | null, "currency": "USD", "period": "hour" | "pay_period" | null },
  "description": string,
  "needsReview": boolean,
  "reviewReasons": string[],
  "enrolleeIdentifiers": {
    "fullName": { "value": string | null, "confidence": number, "context": string | null },
    "dateOfBirth": { "value": "YYYY-MM-DD" | null, "confidence": number, "context": string | null },
    "ssn": { "value": string | null, "confidence": number, "context": string | null },
    "medicaidId": { "value": string | null, "confidence": number, "context": string | null },
    "phoneNumber": { "value": string | null, "confidence": number, "context": string | null },
    "email": { "value": string | null, "confidence": number, "context": string | null },
    "address": { "value": string | null, "confidence": number, "context": string | null }
  }
}

Rules:
- Context strings must be SHORT excerpts (max ~80 chars) from the document near the value.
- If multiple candidates exist, pick the most likely and add a review reason.
- If you cannot confidently find payPeriodStart/payPeriodEnd, set them to null and set needsReview=true.
- If the document is a training certificate, activityType should likely be "training" and hoursWorkedTotal may be derived only if the duration is explicitly stated (otherwise null).
- description should be concise like: "<employerName> (<payPeriodStart> to <payPeriodEnd>)" or the best available date span.
- needsReview=true if any essential field is missing: employeeName, employerName, or both payPeriod dates.
- For SSN: mask all but last 4 digits in the value (e.g., "***-**-1234") but include full in context if needed.`;

      const startTime = Date.now();
      const response = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${openaiApiKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          model: 'gpt-4o',
          messages: [
            {
              role: 'system',
              content: systemPrompt
            },
            {
              role: 'user',
              content: [
                {
                  type: 'text',
                  text: 'Please analyze this document and extract all activity-related information. Return valid JSON only.'
                },
                {
                  type: 'image_url',
                  image_url: {
                    url: `data:${mimeType};base64,${base64Content}`
                  }
                }
              ]
            }
          ],
          max_tokens: 800,
          response_format: { type: 'json_object' }
        })
      });

      if (!response.ok) {
        const errorData = await response.json();
        console.error('❌ OpenAI API error:', errorData);
        return res.status(500).json({ 
          message: 'OpenAI API error',
          error: errorData.error?.message || 'Unknown error'
        });
      }

      const openaiResult = await response.json();
      const content = openaiResult.choices?.[0]?.message?.content;

      if (!content) {
        return res.status(500).json({ message: 'No response from OpenAI' });
      }

      let extractedData;
      try {
        extractedData = JSON.parse(content);
      } catch (parseError) {
        console.error('❌ Failed to parse OpenAI response as JSON:', content);
        return res.status(500).json({ 
          message: 'Failed to parse OpenAI response',
          rawResponse: content
        });
      }

      console.log(`✅ OpenAI Vision parsing completed`);
      console.log(`📄 Extracted data:`, JSON.stringify(extractedData, null, 2));

      // Transform new optimized format to legacy format for frontend compatibility
      const dates: any[] = [];
      if (extractedData.dates?.payPeriodStart?.value) {
        dates.push({ 
          value: extractedData.dates.payPeriodStart.value, 
          type: 'start_date', 
          confidence: extractedData.dates.payPeriodStart.confidence,
          context: extractedData.dates.payPeriodStart.context
        });
      }
      if (extractedData.dates?.payPeriodEnd?.value) {
        dates.push({ 
          value: extractedData.dates.payPeriodEnd.value, 
          type: 'end_date', 
          confidence: extractedData.dates.payPeriodEnd.confidence,
          context: extractedData.dates.payPeriodEnd.context
        });
      }
      if (extractedData.dates?.payDate?.value) {
        dates.push({ 
          value: extractedData.dates.payDate.value, 
          type: 'pay_date', 
          confidence: extractedData.dates.payDate.confidence,
          context: extractedData.dates.payDate.context
        });
      }

      const hours: any[] = [];
      if (extractedData.hoursWorkedTotal?.value !== null && extractedData.hoursWorkedTotal?.value !== undefined) {
        hours.push({
          value: extractedData.hoursWorkedTotal.value,
          confidence: extractedData.hoursWorkedTotal.confidence,
          context: extractedData.hoursWorkedTotal.context
        });
      }

      const descriptions: any[] = [];
      if (extractedData.employerName?.value) {
        descriptions.push({
          value: extractedData.employerName.value,
          type: 'employer',
          confidence: extractedData.employerName.confidence
        });
      }

      // Determine pay rate or salary
      const payInfo = extractedData.payRateOrSalaryAmount;
      const isHourly = extractedData.basisOfPay === 'hourly' || payInfo?.period === 'hour';
      const isSalary = extractedData.basisOfPay === 'salary' || payInfo?.period === 'pay_period';

      const durationMs = Date.now() - startTime;
      const durationSeconds = Math.round(durationMs / 100) / 10; // Round to 1 decimal
      console.log(`⏱️ OpenAI processing time: ${durationSeconds}s`);

      // Transform enrollee identifiers
      const enrolleeIdentifiers = extractedData.enrolleeIdentifiers ? {
        fullName: extractedData.enrolleeIdentifiers.fullName?.value ? {
          value: extractedData.enrolleeIdentifiers.fullName.value,
          confidence: extractedData.enrolleeIdentifiers.fullName.confidence || 0.9,
          context: extractedData.enrolleeIdentifiers.fullName.context
        } : null,
        dateOfBirth: extractedData.enrolleeIdentifiers.dateOfBirth?.value ? {
          value: extractedData.enrolleeIdentifiers.dateOfBirth.value,
          confidence: extractedData.enrolleeIdentifiers.dateOfBirth.confidence || 0.9,
          context: extractedData.enrolleeIdentifiers.dateOfBirth.context
        } : null,
        ssn: extractedData.enrolleeIdentifiers.ssn?.value ? {
          value: extractedData.enrolleeIdentifiers.ssn.value,
          confidence: extractedData.enrolleeIdentifiers.ssn.confidence || 0.9,
          context: extractedData.enrolleeIdentifiers.ssn.context
        } : null,
        medicaidId: extractedData.enrolleeIdentifiers.medicaidId?.value ? {
          value: extractedData.enrolleeIdentifiers.medicaidId.value,
          confidence: extractedData.enrolleeIdentifiers.medicaidId.confidence || 0.9,
          context: extractedData.enrolleeIdentifiers.medicaidId.context
        } : null,
        phoneNumber: extractedData.enrolleeIdentifiers.phoneNumber?.value ? {
          value: extractedData.enrolleeIdentifiers.phoneNumber.value,
          confidence: extractedData.enrolleeIdentifiers.phoneNumber.confidence || 0.9,
          context: extractedData.enrolleeIdentifiers.phoneNumber.context
        } : null,
        email: extractedData.enrolleeIdentifiers.email?.value ? {
          value: extractedData.enrolleeIdentifiers.email.value,
          confidence: extractedData.enrolleeIdentifiers.email.confidence || 0.9,
          context: extractedData.enrolleeIdentifiers.email.context
        } : null,
        address: extractedData.enrolleeIdentifiers.address?.value ? {
          value: extractedData.enrolleeIdentifiers.address.value,
          confidence: extractedData.enrolleeIdentifiers.address.confidence || 0.9,
          context: extractedData.enrolleeIdentifiers.address.context
        } : null
      } : null;

      res.json({
        extractionStatus: 'completed',
        extractedData: {
          fullText: '',
          dates,
          hours,
          descriptions,
          activityType: extractedData.activityType,
          activityTypeConfidence: extractedData.activityTypeConfidence,
          description: extractedData.description,
          organizationName: extractedData.employerName?.value || null,
          recipientName: extractedData.employeeName?.value || null,
          payRate: isHourly ? payInfo?.value : null,
          salaryAmount: isSalary ? payInfo?.value : null,
          basisOfPay: extractedData.basisOfPay,
          organizationAddress: extractedData.employerAddress?.value || null,
          needsReview: extractedData.needsReview,
          reviewReasons: extractedData.reviewReasons,
          enrolleeIdentifiers
        },
        model: openaiResult.model,
        usage: openaiResult.usage,
        processingTimeSeconds: durationSeconds
      });

    } catch (error) {
      console.error('❌ OpenAI Vision parsing error:', error);
      sendError(res, 500, error, 'Failed to parse document with OpenAI', '❌ Error parsing document with OpenAI');
    }
  });

  // Enrollee matching endpoint - finds enrollees based on extracted identifiers
  // Requires auth to protect PII (enrollee names, contact info, Medicaid IDs)
  app.post("/api/test/match-enrollees", requireAuth, async (req: Request, res: any) => {
    try {
      const { identifiers } = req.body;
      
      if (!identifiers) {
        return res.status(400).json({ message: 'No identifiers provided' });
      }

      interface MatchResult {
        enrollee: {
          id: string;
          firstName: string;
          lastName: string;
          email: string;
          medicaidId: string | null;
          medicaidState: string | null;
          birthdate: Date | null;
          cellNumber: string | null;
          address: string | null;
          city: string | null;
          state: string | null;
          zipCode: string | null;
        };
        confidence: number;
        matchReasons: string[];
      }

      const matches: MatchResult[] = [];

      // Helper to normalize phone numbers for comparison
      const normalizePhone = (phone: string | null | undefined): string => {
        if (!phone) return '';
        return phone.replace(/[^0-9]/g, '');
      };

      // Helper to normalize names for comparison
      const normalizeName = (name: string | null | undefined): string => {
        if (!name) return '';
        return name.toLowerCase().trim().replace(/\s+/g, ' ');
      };

      // Get all enrollees to search
      const enrolleeQuery = await db
        .select({
          user: users,
          enrollee: enrollees
        })
        .from(users)
        .leftJoin(enrollees, eq(users.id, enrollees.userId))
        .where(eq(users.userRole, 'enrollee'));

      for (const row of enrolleeQuery) {
        const enrollee = {
          id: row.user.id,
          firstName: row.user.firstName,
          lastName: row.user.lastName,
          email: row.user.email,
          medicaidId: row.enrollee?.medicaidId ?? null,
          medicaidState: row.enrollee?.medicaidState ?? null,
          birthdate: row.enrollee?.birthdate ?? null,
          cellNumber: row.enrollee?.cellNumber ?? null,
          address: row.enrollee?.address ?? null,
          city: row.enrollee?.city ?? null,
          state: row.enrollee?.state ?? null,
          zipCode: row.enrollee?.zipCode ?? null
        };

        let confidence = 0;
        const matchReasons: string[] = [];

        // Medicaid ID match (highest priority - 100%)
        if (identifiers.medicaidId?.value && enrollee.medicaidId) {
          const extractedId = identifiers.medicaidId.value.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
          const enrolleeId = enrollee.medicaidId.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
          if (extractedId === enrolleeId) {
            confidence = 100;
            matchReasons.push(`Medicaid ID match: ${enrollee.medicaidId}`);
          }
        }

        // Email match (high priority - 90%)
        if (identifiers.email?.value && enrollee.email) {
          if (identifiers.email.value.toLowerCase() === enrollee.email.toLowerCase()) {
            confidence = Math.max(confidence, 90);
            matchReasons.push(`Email match: ${enrollee.email}`);
          }
        }

        // Phone match (high priority - 85%)
        if (identifiers.phoneNumber?.value && enrollee.cellNumber) {
          const extractedPhone = normalizePhone(identifiers.phoneNumber.value);
          const enrolleePhone = normalizePhone(enrollee.cellNumber);
          if (extractedPhone.length >= 10 && enrolleePhone.length >= 10) {
            // Match last 10 digits
            if (extractedPhone.slice(-10) === enrolleePhone.slice(-10)) {
              confidence = Math.max(confidence, 85);
              matchReasons.push(`Phone match: ${enrollee.cellNumber}`);
            }
          }
        }

        // Name + DOB match (high priority - 80%)
        if (identifiers.fullName?.value && identifiers.dateOfBirth?.value && enrollee.birthdate) {
          const extractedName = normalizeName(identifiers.fullName.value);
          const enrolleeName = normalizeName(`${enrollee.firstName} ${enrollee.lastName}`);
          const enrolleeDob = enrollee.birthdate.toISOString().split('T')[0];
          
          if (extractedName.includes(normalizeName(enrollee.firstName)) && 
              extractedName.includes(normalizeName(enrollee.lastName)) &&
              identifiers.dateOfBirth.value === enrolleeDob) {
            confidence = Math.max(confidence, 80);
            matchReasons.push(`Name + DOB match: ${enrollee.firstName} ${enrollee.lastName}, ${enrolleeDob}`);
          }
        }

        // Name-only match (medium priority - 60%)
        if (identifiers.fullName?.value && confidence < 60) {
          const extractedName = normalizeName(identifiers.fullName.value);
          const enrolleeName = normalizeName(`${enrollee.firstName} ${enrollee.lastName}`);
          
          // Check if both first and last name are present
          if (extractedName.includes(normalizeName(enrollee.firstName)) && 
              extractedName.includes(normalizeName(enrollee.lastName))) {
            confidence = Math.max(confidence, 60);
            matchReasons.push(`Name match: ${enrollee.firstName} ${enrollee.lastName}`);
          }
        }

        // Only include matches with confidence > 0
        if (confidence > 0) {
          matches.push({ enrollee, confidence, matchReasons });
        }
      }

      // Sort by confidence descending
      matches.sort((a, b) => b.confidence - a.confidence);

      // Return top 5 matches
      res.json({
        matches: matches.slice(0, 5),
        totalSearched: enrolleeQuery.length
      });

    } catch (error) {
      console.error('❌ Enrollee matching error:', error);
      sendError(res, 500, error, 'Failed to match enrollees', '❌ Error matching enrollees');
    }
  });

  // Batch ZIP upload endpoint - processes multiple documents in parallel
  app.post("/api/test/parse-zip", upload.single('file'), async (req: Request, res: any) => {
    try {
      if (!req.file) {
        return res.status(400).json({ message: 'No file uploaded' });
      }

      if (!req.file.originalname.toLowerCase().endsWith('.zip')) {
        return res.status(400).json({ message: 'File must be a ZIP archive' });
      }

      const openaiApiKey = process.env.OPENAI_API_KEY || process.env.AI_INTEGRATIONS_OPENAI_API_KEY;
      if (!openaiApiKey) {
        return res.status(500).json({ message: 'OpenAI API key not configured' });
      }

      const batchId = nanoid();
      const supportedExtensions = ['.pdf', '.jpg', '.jpeg', '.png', '.gif', '.webp', '.tiff', '.tif'];
      
      // Parse ZIP and collect supported files
      const zipBuffer = req.file.buffer;
      const directory = await unzipper.Open.buffer(zipBuffer);
      
      const supportedFiles: { filename: string; buffer: Buffer }[] = [];
      
      for (const entry of directory.files) {
        if (entry.type === 'File') {
          const ext = path.extname(entry.path).toLowerCase();
          if (supportedExtensions.includes(ext)) {
            const buffer = await entry.buffer();
            supportedFiles.push({ 
              filename: path.basename(entry.path), 
              buffer 
            });
          }
        }
      }

      if (supportedFiles.length === 0) {
        return res.status(400).json({ 
          message: 'No supported documents found in ZIP. Supported: PDF, JPG, PNG, GIF, WebP, TIFF' 
        });
      }

      // Initialize batch job
      const job: BatchJob = {
        batchId,
        status: 'processing',
        totalDocuments: supportedFiles.length,
        processedCount: 0,
        successCount: 0,
        failedCount: 0,
        documents: supportedFiles.map(f => ({
          filename: f.filename,
          status: 'pending' as const
        })),
        createdAt: new Date()
      };
      batchJobs.set(batchId, job);

      // Return immediately with batchId - processing happens async
      res.json({ 
        batchId, 
        totalDocuments: supportedFiles.length,
        message: 'Batch processing started. Poll /api/test/parse-zip/:batchId/status for updates.'
      });

      // Process documents in parallel with concurrency limit of 3
      const limit = pLimit(3);

      const processDocument = async (file: { filename: string; buffer: Buffer }, index: number) => {
        const docResult = job.documents[index];
        docResult.status = 'processing';
        const startTime = Date.now();

        try {
          // Determine if PDF needs conversion
          const ext = path.extname(file.filename).toLowerCase();
          let imageBuffer: Buffer;
          let mimeType: string;

          if (ext === '.pdf') {
            // Convert PDF to JPEG using pdftoppm
            const tempDir = os.tmpdir();
            const tempPdfPath = path.join(tempDir, `batch_${batchId}_${index}.pdf`);
            const tempOutputBase = path.join(tempDir, `batch_${batchId}_${index}_out`);
            
            fs.writeFileSync(tempPdfPath, file.buffer);
            
            try {
              await execAsync(`pdftoppm -jpeg -r 250 -singlefile "${tempPdfPath}" "${tempOutputBase}"`);
              const jpegPath = `${tempOutputBase}.jpg`;
              
              if (!fs.existsSync(jpegPath)) {
                throw new Error('PDF conversion failed - no output file');
              }
              
              imageBuffer = fs.readFileSync(jpegPath);
              mimeType = 'image/jpeg';
              
              // Clean up temp files
              fs.unlinkSync(tempPdfPath);
              fs.unlinkSync(jpegPath);
            } catch (pdfError) {
              fs.unlinkSync(tempPdfPath);
              throw new Error(`PDF conversion failed: ${pdfError}`);
            }
          } else {
            // Process image directly
            imageBuffer = file.buffer;
            mimeType = ext === '.png' ? 'image/png' : 
                       ext === '.gif' ? 'image/gif' :
                       ext === '.webp' ? 'image/webp' :
                       (ext === '.tiff' || ext === '.tif') ? 'image/tiff' : 'image/jpeg';
          }

          // Use multi-engine orchestrator with confidence-based fallback
          const result = await parseDocumentWithFallback(imageBuffer, mimeType, 0.75);
          const durationSeconds = Math.round((Date.now() - startTime) / 100) / 10;

          if (result.extractionStatus === 'failed') {
            throw new Error(result.extractionError || 'Parsing failed');
          }

          docResult.status = 'succeeded';
          docResult.extractedData = result.extractedData;
          docResult.processingTimeSeconds = durationSeconds;
          docResult.enginesUsed = result.enginesUsed;
          docResult.confidenceScore = result.primaryConfidence;
          docResult.fallbackUsed = result.fallbackUsed;
          docResult.fallbackReason = result.fallbackReason;
          job.successCount++;

        } catch (error: any) {
          docResult.status = 'failed';
          docResult.error = error.message || 'Unknown error';
          job.failedCount++;
        }

        job.processedCount++;

        // Check if all documents are processed
        if (job.processedCount === job.totalDocuments) {
          job.status = job.failedCount > 0 ? 'completed_with_errors' : 'completed';
          job.completedAt = new Date();
        }
      };

      // Start parallel processing
      Promise.all(supportedFiles.map((file, index) => limit(() => processDocument(file, index))))
        .catch(err => console.error('Batch processing error:', err));

    } catch (error) {
      console.error('❌ ZIP upload error:', error);
      sendError(res, 500, error, 'Failed to process ZIP file', '❌ Error processing ZIP file');
    }
  });

  // Batch status polling endpoint
  app.get("/api/test/parse-zip/:batchId/status", async (req: Request, res: any) => {
    const { batchId } = req.params;
    const job = batchJobs.get(batchId);

    if (!job) {
      return res.status(404).json({ message: 'Batch job not found or expired' });
    }

    res.json({
      batchId: job.batchId,
      status: job.status,
      totalDocuments: job.totalDocuments,
      processedCount: job.processedCount,
      successCount: job.successCount,
      failedCount: job.failedCount,
      documents: job.documents,
      createdAt: job.createdAt,
      completedAt: job.completedAt
    });
  });

  app.get("/api/activities/:id/attachments", requireAuth, async (req: Request, res: any) => {
    try {
      const { id } = req.params;
      const userId = req.session.userId!;
      const user = await storage.getUser(userId);
      
      const accessCheck = await canAccessActivityAttachments(storage, userId, id, user);
      if (!accessCheck.allowed) {
        return res.status(404).json({ message: accessCheck.reason || "Activity not found" });
      }
      
      const attachments = await storage.getAttachmentsByActivity(id);
      res.json(attachments);
    } catch (error) {
      console.error("Error fetching activity attachments:", error);
      res.status(500).json({ message: "Failed to fetch attachments" });
    }
  });

  // Download activity attachment
  app.get('/api/activity-attachments/:id/download', requireAuth, async (req: Request, res: any) => {
    try {
      const { id: attachmentId } = req.params;
      const userId = req.session.userId!;
      const user = await storage.getUser(userId);

      console.log('📎 Attachment download request:', { attachmentId, userId });

      const attachment = await storage.getAttachment(attachmentId);
      if (!attachment) {
        console.log('❌ Attachment not found:', attachmentId);
        return res.status(404).json({ message: 'Attachment not found' });
      }

      console.log('📎 Attachment metadata:', { 
        id: attachment.id, 
        activityId: attachment.activityId,
        s3Key: attachment.s3Key,
        s3KeyLength: attachment.s3Key?.length,
        originalName: attachment.originalName 
      });

      const accessCheck = await canAccessActivityAttachments(storage, userId, attachment.activityId, user);
      if (!accessCheck.allowed) {
        console.log('❌ Access denied:', accessCheck.reason);
        return res.status(403).json({ message: accessCheck.reason || "Access denied" });
      }

      const awsStorage = getAWSStorageService();
      if (!awsStorage) {
        console.log('❌ AWS storage service not available');
        return res.status(503).json({ message: "File storage service not available" });
      }
      
      console.log('📎 Generating signed URL for s3Key:', attachment.s3Key);
      const downloadUrl = await awsStorage.getSignedDownloadUrl(attachment.s3Key, 3600, attachment.originalName);
      console.log('✅ Generated download URL (length):', downloadUrl.length);

      res.json({
        downloadUrl,
        fileName: attachment.originalName,
        fileSize: attachment.fileSize,
        fileType: attachment.fileType,
        expiresIn: 3600,
      });
    } catch (error) {
      console.error("❌ Error generating download URL:", error);
      res.status(500).json({ message: "Failed to generate download URL" });
    }
  });

  // Delete activity
  app.delete("/api/activities/:id", requireAuth, async (req: Request, res: any) => {
    try {
      const { id } = req.params;
      const userId = req.session.userId!;
      console.log(`Attempting to delete activity ${id} for user ${userId}`);
      
      const existingActivity = await storage.getActivity(userId, id);
      if (!existingActivity) {
        console.log(`Activity ${id} not found for user ${userId}`);
        return res.status(404).json({ message: "Activity not found" });
      }

      const allowedSources = ['web', 'sms', 'email', 'document_upload', 'voice'];
      if (!allowedSources.includes(existingActivity.source)) {
        console.log(`❌ Delete denied for activity ${id} - source: ${existingActivity.source}`);
        return res.status(403).json({ 
          message: "This activity cannot be deleted as it was created by an external system.",
          source: existingActivity.source
        });
      }
      
      const activityMonth = new Date(existingActivity.activityStartDate).getMonth() + 1;
      const activityYear = new Date(existingActivity.activityStartDate).getFullYear();
      
      // Pass the current user as the one making the change (for audit logging)
      const changedByUserId = req.session.userId;
      const deleted = await storage.deleteActivity(userId, id, changedByUserId);
      
      if (!deleted) {
        console.log(`Activity ${id} not found for user ${req.session.userId}`);
        return res.status(404).json({ message: "Activity not found" });
      }
      
      console.log(`Successfully deleted activity ${id}`);
      
      if (existingActivity.source === 'voice') {
        // Delete voice recording from S3
        try {
          const s3Key = existingActivity.recordingS3Key;
          
          if (s3Key && s3Key.startsWith('voice-recordings/')) {
            const { getAWSStorageService } = await import('../aws-s3');
            const s3Service = getAWSStorageService();
            const result = s3Service ? await s3Service.deleteFile(s3Key) : { success: false, error: 'S3 not configured' };
            if (result.success) {
              console.log(`🧹 Deleted voice recording from S3: ${s3Key}`);
            } else {
              console.warn(`⚠️ Failed to delete voice recording from S3: ${result.error}`);
            }
          }
        } catch (s3CleanupError) {
          console.error('⚠️ Failed to delete voice recording from S3 (non-fatal):', s3CleanupError);
        }
        
        // Delete voice_activities DB records
        try {
          const { db } = await import('../db');
          const { sql } = await import('drizzle-orm');
          const desc = existingActivity.description;
          const activityDate = existingActivity.activityStartDate;
          await db.execute(sql`
            DELETE FROM voice_activities 
            WHERE enrollee_user_id = ${userId}
              AND description = ${desc}
              AND activity_start_date = ${activityDate}::date
              AND status = 'confirmed'
          `);
          console.log(`🧹 Cleaned up voice_activities record for activity ${id}`);
        } catch (voiceCleanupError) {
          console.error('⚠️ Failed to clean up voice_activities record (non-fatal):', voiceCleanupError);
        }
      }
      
      // Clear activity-level alerts AFTER successful deletion
      try {
        await storage.clearActivityLevelAlerts(id);
        console.log(`🧹 Cleared activity-level alerts for activity ${id}`);
      } catch (alertClearError) {
        console.error('⚠️ Failed to clear activity-level alerts (non-fatal):', alertClearError);
      }
      
      try {
        const allActivities = await storage.getActivities(userId);
        const activitiesInSameMonth = allActivities.filter(a => {
          const aDate = new Date(a.activityStartDate);
          return aDate.getMonth() + 1 === activityMonth && aDate.getFullYear() === activityYear;
        });
        
        console.log(`🔄 Re-evaluating alert for ${activitiesInSameMonth.length} activities in month ${activityMonth}/${activityYear}`);
        
        const { triggerMonthlyAlertAnalysis } = await import('../monthly-alert-trigger');
        await triggerMonthlyAlertAnalysis(userId, activityYear, activityMonth);
        
        for (const activity of activitiesInSameMonth) {
          await storage.createAlertJob({
            activityId: activity.id,
            userId,
          });
        }
        
        if (activitiesInSameMonth.length > 0) {
          fetch(`http://localhost:5000/api/alert-detection/process-now`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
          }).catch(err => console.error('Failed to trigger alert re-evaluation:', err));
          
          console.log(`🔍 Queued alert re-evaluation for ${activitiesInSameMonth.length} activities`);
        }
      } catch (alertError) {
        console.error('⚠️ Failed to queue alert re-evaluation (non-fatal):', alertError);
      }
      
      res.status(204).send();
    } catch (error) {
      console.error("Error deleting activity:", error);
      res.status(500).json({ message: "Failed to delete activity" });
    }
  });
}
