import type { Express } from "express";
import multer from "multer";
import { storage } from "./storage";
import { getAWSStorageService, AWSStorageService } from "./aws-s3";
import { insertAttachmentSchema } from "@shared/schema";
import { parseDocument } from "./document-parser";
import { analyzeFraudRisk } from "./fraud-detector";
import { sendError, safeErrorMessage } from "./error-utils";
import { caseManagerStorage } from "./storage/case-manager-storage";
// Session-based authentication middleware  
const requireAuth = async (req: any, res: any, next: any) => {
  if (!req.session.userId) {
    return res.status(401).json({ message: "Authentication required" });
  }
  
  try {
    const user = await storage.getUser(req.session.userId);
    if (!user) {
      return res.status(401).json({ message: "Authentication required" });
    }
    
    if (!user.emailVerified) {
      return res.status(403).json({ 
        message: "Your email address has not been verified. Please check your inbox and click the verification link to activate your account.",
        emailNotVerified: true,
        email: user.email
      });
    }
    
    req.user = user; // Add user to request for later use
    next();
  } catch (error) {
    res.status(500).json({ message: "Authentication verification failed" });
  }
};

// Helper function to check if user can access activity attachments (supports state-based access)
const canAccessActivityAttachments = async (userId: string, activityId: string, user: any) => {
  console.log(`🔍 Access check for activity ${activityId}:`);
  console.log(`   - userId: ${userId}`);
  console.log(`   - user role: ${user.userRole}, isAdmin: ${user.isAdmin}`);
  
  // Check if getActivityById method exists
  if (typeof storage.getActivityById !== 'function') {
    console.error('   - ❌ storage.getActivityById is not a function!');
    console.error('   - Available methods:', Object.keys(storage).filter(k => typeof (storage as any)[k] === 'function'));
    return { allowed: false, reason: 'Internal server error' };
  }
  
  // Get the activity without ownership check (so state portal users can access it)
  console.log(`   - Calling storage.getActivityById(${activityId})...`);
  const activity = await storage.getActivityById(activityId);
  console.log(`   - activity result:`, activity ? `found (userId: ${activity.userId})` : 'undefined');
  
  if (!activity) {
    console.log(`   - ❌ Activity not found in database`);
    return { allowed: false, reason: 'Activity not found' };
  }
  
  // If user owns the activity, allow access
  if (activity.userId === userId) {
    console.log(`   - ✅ User owns activity`);
    return { allowed: true, activity };
  }
  
  // If user is admin, allow access to all activities
  if (user.isAdmin) {
    console.log(`   - ✅ User is admin`);
    return { allowed: true, activity };
  }
  
  // If user is state portal, check if activity belongs to user in their assigned state
  const cmState = await caseManagerStorage.getCaseManagerState(userId);
  if (user.userRole === 'state_portal' && cmState) {
    const activityOwner = await storage.getUser(activity.userId);
    if (activityOwner) {
      // Get enrollee data to check medicaidState
      const { enrollees } = await import("@shared/schema");
      const { db } = await import("./db");
      const { eq } = await import("drizzle-orm");
      const [ownerEnrollee] = await db.select().from(enrollees).where(eq(enrollees.userId, activity.userId)).limit(1);
      
      if (ownerEnrollee?.medicaidState === cmState) {
        console.log(`   - ✅ State portal access granted`);
        return { allowed: true, activity };
      }
    }
  }
  
  console.log(`   - ❌ Access denied`);
  return { allowed: false, reason: 'Access denied' };
};

// Configure multer for memory storage (files will be uploaded to S3)
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 10 * 1024 * 1024, // 10MB limit
    files: 5, // Maximum 5 files per request
  },
  fileFilter: (req, file, cb) => {
    // Validate file type
    if (AWSStorageService.validateFileType(file.originalname)) {
      cb(null, true);
    } else {
      cb(new Error('Invalid file type. Allowed types: PDF, DOC, DOCX, TXT, JPG, JPEG, PNG, XLS, XLSX, ZIP'));
    }
  },
});

export function registerAttachmentRoutes(app: Express) {
  // Upload multiple attachments for an activity
  app.post('/api/activities/:activityId/attachments', 
    requireAuth, 
    upload.array('files', 5), 
    async (req: any, res) => {
      try {
        const { activityId } = req.params;
        const userId = req.session.userId;
        const files = req.files as Express.Multer.File[];

        if (!files || files.length === 0) {
          return res.status(400).json({ message: 'No files provided' });
        }

        // Check if user owns the activity
        const activities = await storage.getActivities(userId);
        const activity = activities.find(a => a.id === activityId);
        if (!activity) {
          return res.status(404).json({ message: 'Activity not found' });
        }

        const awsStorage = getAWSStorageService();
        const uploadedAttachments = [];

        // Process each file
        for (const file of files) {
          // Validate file size
          if (!AWSStorageService.validateFileSize(file.size)) {
            return res.status(400).json({ 
              message: `File ${file.originalname} is too large. Maximum size is 10MB.` 
            });
          }

          // Generate S3 key
          const s3Key = awsStorage.generateS3Key(userId, activityId, file.originalname);

          // Upload to S3
          const uploadResult = await awsStorage.uploadFile(
            file.buffer,
            file.mimetype,
            s3Key
          );

          if (!uploadResult.success) {
            return res.status(500).json({ 
              message: `Failed to upload ${file.originalname}: ${uploadResult.error}` 
            });
          }

          // Save attachment metadata to database
          const attachmentData = {
            activityId,
            fileName: s3Key.split('/').pop() || file.originalname,
            originalName: file.originalname,
            fileSize: file.size,
            fileType: file.mimetype,
            s3Key,
            s3Bucket: process.env.AWS_S3_BUCKET?.trim() || 'medicaid-keeper-attachments',
          };

          const validatedData = insertAttachmentSchema.parse(attachmentData);
          const attachment = await storage.createAttachment(validatedData);
          uploadedAttachments.push(attachment);
          
          // Parse document with Textract if it's a document type (PDF, DOC, images)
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
              console.log(`📄 Parsing document attachment for activity ${activityId}: ${file.originalname}`);
              
              const parseResult = await parseDocument(
                attachmentData.s3Bucket,
                s3Key,
                file.mimetype
              );
              
              // Update attachment with extracted data
              if (parseResult.extractionStatus === 'completed' && parseResult.extractedData) {
                await storage.updateAttachment(attachment.id, {
                  extractedData: parseResult.extractedData as any,
                  extractionStatus: 'completed'
                });
                
                console.log(`✅ Document parsed successfully for attachment ${attachment.id}`);
                
                // Queue fraud detection for async processing
                try {
                  await storage.createFraudJob({
                    attachmentId: attachment.id,
                    activityId,
                    userId,
                    s3Bucket: attachmentData.s3Bucket,
                    s3Key,
                    fileType: file.mimetype,
                  });

                  // Trigger async processing (fire-and-forget)
                  fetch(`http://localhost:5000/api/fraud-detection/process-now`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                  }).catch(err => console.error('Failed to trigger fraud detection:', err));

                  console.log(`🔍 Fraud detection job queued for attachment ${attachment.id}`);
                } catch (fraudError) {
                  console.error('⚠️ Failed to queue fraud detection job (non-fatal):', fraudError);
                }
              }
            } catch (parseError) {
              console.error(`⚠️ Document parsing failed for ${file.originalname} (non-fatal):`, parseError);
              // Don't fail the upload if parsing fails
            }
          }
        }

        console.log(`✅ Successfully uploaded ${uploadedAttachments.length} attachments for activity ${activityId}`);
        
        res.status(201).json({
          message: `Successfully uploaded ${uploadedAttachments.length} file(s)`,
          attachments: uploadedAttachments,
        });

      } catch (error) {
        sendError(res, 500, error, 'Failed to upload attachments', '❌ Error uploading attachments');
      }
    }
  );

  // Link pre-uploaded file (from parsed document) to activity - accepts JSON with S3 metadata
  app.post('/api/activities/:activityId/link-attachment', requireAuth, async (req: any, res) => {
    try {
      const { activityId } = req.params;
      const userId = req.session.userId;
      const fileInfo = req.body;

      // Validate file info
      if (!fileInfo || !fileInfo.s3Key || !fileInfo.s3Bucket) {
        return res.status(400).json({ message: 'Invalid file information' });
      }

      // Check if user owns the activity
      const activities = await storage.getActivities(userId);
      let activity = activities.find(a => a.id === activityId);
      
      // If activity not found, it may have been split - look for replacement activities
      let targetActivities: any[] = [];
      if (!activity) {
        // Activity was likely split - find activities with the auto-split warning from the same date range
        console.log(`⚠️ Activity ${activityId} not found - checking for split activities`);
        targetActivities = activities.filter(a => 
          a.description?.includes('Auto-split from multi-month activity') ||
          a.description?.includes('split into separate records per month')
        );
        
        if (targetActivities.length > 0) {
          console.log(`✅ Found ${targetActivities.length} replacement activities from split`);
        } else {
          return res.status(404).json({ message: 'Activity not found or has been deleted' });
        }
      } else {
        targetActivities = [activity];
      }

      // Create attachment records for ALL target activities (original or split replacements)
      const createdAttachments = [];
      for (const targetActivity of targetActivities) {
        const attachmentData: any = {
          activityId: targetActivity.id,
          fileName: fileInfo.fileName,
          originalName: fileInfo.originalName,
          fileSize: fileInfo.fileSize,
          fileType: fileInfo.fileType,
          s3Key: fileInfo.s3Key,
          s3Bucket: fileInfo.s3Bucket,
        };

        // Include extracted data if available (from document parsing)
        if (fileInfo.extractedData) {
          attachmentData.extractedData = fileInfo.extractedData;
          attachmentData.extractionStatus = fileInfo.extractionStatus || 'completed';
        }

        const validatedData = insertAttachmentSchema.parse(attachmentData);
        const attachment = await storage.createAttachment(validatedData);
        createdAttachments.push(attachment);
        console.log(`✅ Created attachment for activity ${targetActivity.id}: ${fileInfo.originalName}`);
      }

      // Enhance ONLY the first activity with parsed data (others are split from it)
      // NOTE: This will re-split the activity, but the attachments we just created will be moved
      if (fileInfo.extractedData && targetActivities[0]) {
        const { enhanceActivityFromParsedData } = await import('./email-service');
        await enhanceActivityFromParsedData(targetActivities[0].id, fileInfo.extractedData);
      }

      // Queue fraud detection for async processing (only for first attachment)
      const primaryAttachment = createdAttachments[0];
      const primaryActivity = targetActivities[0];
      
      try {
        if (primaryAttachment && primaryAttachment.extractedData) {
          // Create fraud detection job
          await storage.createFraudJob({
            attachmentId: primaryAttachment.id,
            activityId: primaryActivity.id,
            userId,
            s3Bucket: primaryAttachment.s3Bucket,
            s3Key: primaryAttachment.s3Key,
            fileType: primaryAttachment.fileType,
          });

          // Trigger async processing (fire-and-forget)
          fetch(`http://localhost:5000/api/fraud-detection/process-now`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
          }).catch(err => console.error('Failed to trigger fraud detection:', err));

          console.log(`🔍 Fraud detection job queued for attachment ${primaryAttachment.id}`);
        }
      } catch (fraudError) {
        console.error('⚠️ Failed to queue fraud detection job (non-fatal):', fraudError);
        // Don't fail the upload if fraud job queueing fails
      }

      console.log(`✅ Linked parsed document to ${createdAttachments.length} activity/activities: ${fileInfo.originalName}`);

      res.status(201).json({
        message: 'Attachment linked successfully',
        attachment: primaryAttachment,
        attachmentCount: createdAttachments.length,
      });

    } catch (error) {
      sendError(res, 500, error, 'Failed to link attachment', '❌ Error linking attachment');
    }
  });

  // Get all attachments for an activity (supports state-based access)
  app.get('/api/activities/:activityId/attachments', requireAuth, async (req: any, res) => {
    try {
      const { activityId } = req.params;
      const userId = req.session.userId;
      
      // Fetch user data (requireAuth doesn't set req.user)
      const user = await storage.getUser(userId);
      if (!user) {
        return res.status(401).json({ message: 'User not found' });
      }

      // Check if user can access this activity's attachments
      const accessCheck = await canAccessActivityAttachments(userId, activityId, user);
      
      if (!accessCheck.allowed) {
        return res.status(404).json({ message: accessCheck.reason });
      }

      const attachments = await storage.getAttachmentsByActivity(activityId);
      res.json(attachments);

    } catch (error) {
      sendError(res, 500, error, 'Failed to fetch attachments', '❌ Error fetching attachments');
    }
  });

  // Download attachment (generates signed URL) - supports state-based access
  // NOTE: This route also handles generic attachments (redetermination reviews, etc.)
  app.get('/api/attachments/:attachmentId/download', requireAuth, async (req: any, res) => {
    try {
      const { attachmentId } = req.params;
      const userId = req.session.userId;
      
      // Fetch user data (requireAuth doesn't set req.user)
      const user = await storage.getUser(userId);
      if (!user) {
        return res.status(401).json({ message: 'User not found' });
      }

      // Handle direct S3 key downloads for batch reports (no database record)
      if (attachmentId.startsWith('batch-reports/')) {
        console.log('🔵 [DOWNLOAD] Batch report S3 key detected:', attachmentId);
        
        // Only admins and state portal users can download batch reports
        const isStaff = user.isAdmin || user.userRole === 'admin' || user.userRole === 'state_portal';
        if (!isStaff) {
          return res.status(403).json({ message: 'Only administrators can download batch reports' });
        }
        
        const awsStorage = getAWSStorageService();
        if (!awsStorage) {
          return res.status(500).json({ 
            message: 'File download is currently unavailable. AWS storage is not configured.' 
          });
        }
        
        // Extract filename from S3 key
        const fileName = attachmentId.split('/').pop() || 'batch-report.csv';
        
        const viewUrl = await awsStorage.getSignedViewUrl(attachmentId, 3600);
        const downloadUrl = await awsStorage.getSignedDownloadUrl(attachmentId, 3600, fileName);
        
        return res.json({
          viewUrl,
          downloadUrl,
          fileName,
          fileType: 'text/csv',
          expiresIn: 3600,
        });
      }

      // Try new generic attachments table first (redetermination reviews, etc.)
      let attachment = await storage.getGenericAttachment?.(attachmentId);
      
      if (attachment) {
        console.log('🔵 [DOWNLOAD] Found generic attachment:', attachmentId);
        // Handle generic attachment (redetermination_review, etc.)
        if (attachment.attachableType === 'redetermination_review') {
          const review = await storage.getRedeterminationReviewById(attachment.attachableId);
          if (!review) {
            return res.status(404).json({ message: 'Parent review not found' });
          }
          
          const isStaff = user.isAdmin || user.userRole === 'admin' || user.userRole === 'state_portal' || user.userRole === 'case_worker';
          
          if (!isStaff && review.userId !== userId) {
            return res.status(403).json({ message: 'You can only download attachments from your own reviews' });
          }
        }
        
        const awsStorage = getAWSStorageService();
        if (!awsStorage) {
          return res.status(500).json({ 
            message: 'File download is currently unavailable. AWS storage is not configured.' 
          });
        }
        
        const viewUrl = await awsStorage.getSignedViewUrl(attachment.s3Key, 3600);
        const downloadUrl = await awsStorage.getSignedDownloadUrl(attachment.s3Key, 3600, attachment.originalName);
        
        return res.json({
          viewUrl,
          downloadUrl,
          fileName: attachment.originalName,
          fileSize: attachment.fileSize,
          fileType: attachment.fileType,
          expiresIn: 3600,
        });
      }

      // Fall back to legacy activity attachments table
      attachment = await storage.getAttachment(attachmentId);
      if (!attachment) {
        return res.status(404).json({ message: 'Attachment not found' });
      }

      // Check if user can access this activity's attachments
      const accessCheck = await canAccessActivityAttachments(userId, (attachment as any).activityId, user);
      if (!accessCheck.allowed) {
        return res.status(403).json({ message: accessCheck.reason });
      }

      // Generate both view and download URLs
      const awsStorage = getAWSStorageService();
      const viewUrl = await awsStorage.getSignedViewUrl(attachment.s3Key, 3600); // For inline viewing
      const downloadUrl = await awsStorage.getSignedDownloadUrl(attachment.s3Key, 3600, attachment.originalName); // For downloading

      res.json({
        viewUrl, // Use this for viewing in browser
        downloadUrl, // Use this for explicit download button
        fileName: attachment.originalName,
        fileSize: attachment.fileSize,
        fileType: attachment.fileType,
        expiresIn: 3600, // 1 hour
      });

    } catch (error) {
      sendError(res, 500, error, 'Failed to generate download URL', '❌ Error generating download URL');
    }
  });

  // Delete attachment (checks both generic attachments and legacy activity attachments)
  app.delete('/api/attachments/:attachmentId', requireAuth, async (req: any, res) => {
    console.log('🔴 [DELETE OLD ROUTE] Attachment ID:', req.params.attachmentId, 'User ID:', req.session.userId);
    try {
      const { attachmentId } = req.params;
      const userId = req.session.userId;
      const user = await storage.getUser(userId);

      // Try generic attachments table first
      let genericAttachment = await storage.getGenericAttachment(attachmentId);
      if (genericAttachment) {
        console.log('🔴 [DELETE] Found in generic attachments table, uploadedBy:', genericAttachment.uploadedBy);
        
        // Permission check: owner or staff can delete
        const isStaff = user?.isAdmin || user?.userRole === 'admin' || user?.userRole === 'state_portal' || user?.userRole === 'case_worker';
        if (genericAttachment.uploadedBy !== userId && !isStaff) {
          console.log('🔴 [DELETE] Access denied - not owner and not staff');
          return res.status(403).json({ message: 'You can only delete your own attachments' });
        }

        // Delete from S3
        const awsStorage = getAWSStorageService();
        const deleteResult = await awsStorage.deleteFile(genericAttachment.s3Key);
        
        if (!deleteResult.success) {
          console.warn(`⚠️ Failed to delete file from S3: ${deleteResult.error}`);
        }

        // Delete from database
        await storage.deleteGenericAttachment(attachmentId);
        console.log(`✅ Successfully deleted generic attachment ${attachmentId}`);
        
        // Create audit note for redetermination attachment deletion
        if (genericAttachment.attachableType === 'redetermination_review') {
          const deletionDate = new Date().toLocaleDateString('en-US', { 
            month: 'short', day: 'numeric', year: 'numeric' 
          });
          await storage.createRedeterminationReviewNote({
            reviewId: genericAttachment.attachableId,
            authorUserId: userId,
            authorType: isStaff ? 'staff' : 'enrollee',
            noteText: `Attachment "${genericAttachment.originalName}" deleted on ${deletionDate}`,
            isInternal: true
          });
          console.log(`📝 Created audit note for deleted redetermination attachment`);
        }
        
        return res.status(204).send();
      }

      // Fall back to legacy activity attachments table
      const attachment = await storage.getAttachment(attachmentId);
      if (!attachment) {
        console.log('🔴 [DELETE] Not found in either table, returning 404');
        return res.status(404).json({ message: 'Attachment not found' });
      }

      console.log('🔴 [DELETE] Found in legacy activity_attachments table');
      
      // Check if user owns the activity that contains this attachment
      const activities = await storage.getActivities(userId);
      const activity = activities.find(a => a.id === attachment.activityId);
      if (!activity) {
        return res.status(403).json({ message: 'Access denied' });
      }

      // Delete from S3
      const awsStorage = getAWSStorageService();
      const deleteResult = await awsStorage.deleteFile(attachment.s3Key);
      
      if (!deleteResult.success) {
        console.warn(`⚠️ Failed to delete file from S3: ${deleteResult.error}`);
        // Continue with database deletion even if S3 deletion fails
      }

      // Delete from database
      const dbDeleteSuccess = await storage.deleteAttachment(attachmentId);
      
      if (!dbDeleteSuccess) {
        return res.status(500).json({ message: 'Failed to delete attachment from database' });
      }

      console.log(`✅ Successfully deleted attachment ${attachmentId} (${attachment.originalName})`);

      // Re-evaluate fraud for the activity since attachment was removed
      try {
        await storage.createFraudJob({
          activityId: attachment.activityId,
          userId,
        });

        // Trigger async processing (fire-and-forget)
        fetch(`http://localhost:5000/api/fraud-detection/process-now`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
        }).catch(err => console.error('Failed to trigger fraud re-evaluation:', err));

        console.log(`🔍 Queued fraud re-evaluation for activity ${attachment.activityId} after attachment deletion`);
      } catch (fraudError) {
        console.error('⚠️ Failed to queue fraud re-evaluation (non-fatal):', fraudError);
      }

      res.status(204).send();

    } catch (error) {
      sendError(res, 500, error, 'Failed to delete attachment', '❌ Error deleting attachment');
    }
  });

  // Download attachment via activity route (for frontend compatibility)
  app.get('/api/activities/:activityId/attachments/:attachmentId/download', requireAuth, async (req: any, res) => {
    try {
      const { activityId, attachmentId } = req.params;
      const userId = req.session.userId;

      // Get attachment metadata
      const attachment = await storage.getAttachment(attachmentId);
      if (!attachment) {
        return res.status(404).json({ message: 'Attachment not found' });
      }

      // Verify the attachment belongs to the specified activity
      if (attachment.activityId !== activityId) {
        return res.status(404).json({ message: 'Attachment not found for this activity' });
      }

      // Check if user owns the activity
      const activities = await storage.getActivities(userId);
      const activity = activities.find(a => a.id === activityId);
      if (!activity) {
        return res.status(403).json({ message: 'Access denied' });
      }

      // Generate signed download URL and redirect with original filename
      const awsStorage = getAWSStorageService();
      const downloadUrl = await awsStorage.getSignedDownloadUrl(attachment.s3Key, 3600, attachment.originalName);
      
      // Set content disposition to force download with original filename
      res.setHeader('Content-Disposition', `attachment; filename="${attachment.originalName}"`);
      res.redirect(downloadUrl);

    } catch (error) {
      sendError(res, 500, error, 'Failed to generate download URL', '❌ Error generating download URL');
    }
  });

  // Delete attachment via activity route (for frontend compatibility)
  app.delete('/api/activities/:activityId/attachments/:attachmentId', requireAuth, async (req: any, res) => {
    try {
      const { activityId, attachmentId } = req.params;
      const userId = req.session.userId;

      // Get attachment metadata
      const attachment = await storage.getAttachment(attachmentId);
      if (!attachment) {
        return res.status(404).json({ message: 'Attachment not found' });
      }

      // Verify the attachment belongs to the specified activity
      if (attachment.activityId !== activityId) {
        return res.status(404).json({ message: 'Attachment not found for this activity' });
      }

      // Check if user owns the activity
      const activities = await storage.getActivities(userId);
      const activity = activities.find(a => a.id === activityId);
      if (!activity) {
        return res.status(403).json({ message: 'Access denied' });
      }

      // Delete from S3
      const awsStorage = getAWSStorageService();
      const deleteResult = await awsStorage.deleteFile(attachment.s3Key);
      
      if (!deleteResult.success) {
        console.warn(`⚠️ Failed to delete file from S3: ${deleteResult.error}`);
        // Continue with database deletion even if S3 deletion fails
      }

      // Delete from database
      const dbDeleteSuccess = await storage.deleteAttachment(attachmentId);
      
      if (!dbDeleteSuccess) {
        return res.status(500).json({ message: 'Failed to delete attachment from database' });
      }

      console.log(`✅ Successfully deleted attachment ${attachmentId} (${attachment.originalName}) for activity ${activityId}`);

      // Re-evaluate fraud for the activity since attachment was removed
      // The activity may now be analyzed as a manual entry instead
      try {
        await storage.createFraudJob({
          activityId,
          userId,
        });

        // Trigger async processing (fire-and-forget)
        fetch(`http://localhost:5000/api/fraud-detection/process-now`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
        }).catch(err => console.error('Failed to trigger fraud re-evaluation:', err));

        console.log(`🔍 Queued fraud re-evaluation for activity ${activityId} after attachment deletion`);
      } catch (fraudError) {
        console.error('⚠️ Failed to queue fraud re-evaluation (non-fatal):', fraudError);
      }

      res.status(204).send();

    } catch (error) {
      sendError(res, 500, error, 'Failed to delete attachment', '❌ Error deleting attachment');
    }
  });

  // Get presigned upload URL for direct frontend uploads (optional advanced feature)
  app.post('/api/activities/:activityId/attachments/upload-url', requireAuth, async (req: any, res) => {
    try {
      const { activityId } = req.params;
      const { fileName, fileType, fileSize } = req.body;
      const userId = req.session.userId;

      // Validate input
      if (!fileName || !fileType || !fileSize) {
        return res.status(400).json({ message: 'fileName, fileType, and fileSize are required' });
      }

      // Validate file size
      if (!AWSStorageService.validateFileSize(fileSize)) {
        return res.status(400).json({ message: 'File size exceeds 10MB limit' });
      }

      // Validate file type
      if (!AWSStorageService.validateFileType(fileName)) {
        return res.status(400).json({ message: 'Invalid file type' });
      }

      // Check if user owns the activity
      const activities = await storage.getActivities(userId);
      const activity = activities.find(a => a.id === activityId);
      if (!activity) {
        return res.status(404).json({ message: 'Activity not found' });
      }

      // Generate S3 key and presigned URL
      const awsStorage = getAWSStorageService();
      const s3Key = awsStorage.generateS3Key(userId, activityId, fileName);
      const uploadUrl = await awsStorage.getSignedUploadUrl(s3Key, fileType, 300); // 5 minutes

      res.json({
        uploadUrl,
        s3Key,
        expiresIn: 300, // 5 minutes
        instructions: 'Use PUT request to upload file directly to this URL',
      });

    } catch (error) {
      sendError(res, 500, error, 'Failed to generate upload URL', '❌ Error generating upload URL');
    }
  });
}

export default registerAttachmentRoutes;