import { type Express, Request } from "express";
import { z } from "zod";
import { insertUserExemptionHistorySchema, InsertUserExemptionHistory } from "@shared/schema";
import { getAWSStorageService } from "../aws-s3";
import { type IStorage } from "../storage/interfaces";
import { getEnrolleeByUserId } from "../storage/user-storage";
import { format } from "date-fns";
import { sendEmail, generateExemptionStatusEmail } from "../sendgrid";
import { caseManagerStorage } from "../storage/case-manager-storage";

const canAccessExemptionAttachments = async (storage: IStorage, userId: string, exemptionId: string, user: any) => {
  if (user?.isAdmin || user?.userRole === 'admin') {
    return { allowed: true };
  }

  const userExemptions = await storage.getUserExemptionHistory(userId);
  const exemption = userExemptions.find(e => e.id === exemptionId);
  if (exemption) {
    return { allowed: true };
  }

  if (user?.userRole === 'state_portal' || user?.userRole === 'case_worker') {
    const userState = await caseManagerStorage.getCaseManagerState(user.id);
    if (userState) {
      const exemptionById = await storage.getExemptionById(exemptionId);
      if (exemptionById) {
        const ownerEnrolleeData = await getEnrolleeByUserId(exemptionById.userId);
        if (ownerEnrolleeData && ownerEnrolleeData.medicaidState === userState) {
          return { allowed: true };
        }
      }
    }
  }

  return { allowed: false, reason: 'Access denied - exemption not found or not in your assigned state' };
};

export function setupExemptionRoutes(
  app: Express,
  storage: IStorage,
  requireAuth: any,
  upload: any
) {
  app.get("/api/medicaid-exemptions", requireAuth, async (req: Request, res: any) => {
    try {
      const user = await storage.getUser(req.session.userId!);
      const enrolleeData = await getEnrolleeByUserId(req.session.userId!);
      const caseManagerState = await caseManagerStorage.getCaseManagerState(req.session.userId!);
      const userState = caseManagerState || enrolleeData?.medicaidState || 'DEFAULT';
      
      if (userState && userState !== 'DEFAULT') {
        console.log(`📋 Auto-provisioning exemptions for state: ${userState}`);
        await storage.ensureStateExemptionsExist(userState);
      }
      
      const exemptions = await storage.getExemptionsByState(userState);
      res.json(exemptions);
    } catch (error) {
      console.error("Error fetching medicaid exemptions:", error);
      res.status(500).json({ message: "Failed to fetch medicaid exemptions" });
    }
  });

  app.get("/api/user-exemptions", requireAuth, async (req: Request, res: any) => {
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
      
      console.log("API: Fetching exemptions for user", targetUserId);
      
      const exemptions = await storage.getUserExemptionHistory(targetUserId);
      console.log("API: Found", exemptions.length, "exemptions:", exemptions.map(e => ({ id: e.id, userId: e.userId })));
      
      res.set({
        'Cache-Control': 'no-cache, no-store, must-revalidate',
        'Pragma': 'no-cache',
        'Expires': '0'
      });
      
      res.json(exemptions);
    } catch (error) {
      console.error("Error fetching user exemption history:", error);
      res.status(500).json({ message: "Failed to fetch user exemption history" });
    }
  });

  app.post("/api/user-exemptions", upload.single('file'), requireAuth, async (req: Request, res: any) => {
    try {
      console.log("🔍 Creating exemption with request body:", {
        medicaidExemptionId: req.body.medicaidExemptionId,
        applicationNotes: req.body.applicationNotes,
        durationRequestedMonths: req.body.durationRequestedMonths,
        requestPermanent: req.body.requestPermanent
      });
      
      const user = await storage.getUser(req.session.userId!);
      const enrolleeData = await getEnrolleeByUserId(req.session.userId!);
      const medicaidState = enrolleeData?.medicaidState;
      if (medicaidState) {
        console.log(`📋 Auto-provisioning exemptions for state: ${medicaidState}`);
        await storage.ensureStateExemptionsExist(medicaidState);
      } else {
        console.warn("⚠️ User has no medicaidState assigned - exemptions may not be available for selection");
      }
      
      const exemptionData = {
        userId: req.session.userId!,
        medicaidExemptionId: req.body.medicaidExemptionId,
        applicationNotes: req.body.applicationNotes || "",
        status: "requested" as const,
        createdBy: req.session.userId!,
        requestDate: new Date(),
        durationRequestedMonths: (() => {
          const isPermanent = req.body.requestPermanent === 'true' || req.body.requestPermanent === true;
          const duration = parseInt(req.body.durationRequestedMonths);
          console.log("🔍 Duration logic - isPermanent:", isPermanent, "duration:", duration, "raw:", req.body.durationRequestedMonths);
          return isPermanent ? null : (duration || null);
        })(),
        requestPermanent: req.body.requestPermanent === 'true' || req.body.requestPermanent === true,
      };
      
      console.log("🔍 Final exemption data to save:", exemptionData);
      
      const exemption = await storage.createUserExemptionHistory(exemptionData);
      
      if (req.file) {
        const s3Service = getAWSStorageService();
        
        if (s3Service) {
          try {
            const s3Key = s3Service.generateS3Key(req.session.userId!, `exemption-${exemption.id}`, req.file.originalname);
            const uploadResult = await s3Service.uploadFile(req.file.buffer, req.file.mimetype, s3Key);
            
            if (uploadResult.success) {
              const attachmentData = {
                exemptionId: exemption.id,
                fileName: req.file.originalname,
                originalName: req.file.originalname,
                fileSize: req.file.size,
                fileType: req.file.mimetype,
                s3Key: s3Key,
                s3Bucket: (process.env.NODE_ENV === 'production' 
                  ? (process.env.AWS_S3_BUCKET_PROD?.trim() || process.env.AWS_S3_BUCKET?.trim()) 
                  : (process.env.AWS_S3_BUCKET_DEV?.trim() || process.env.AWS_S3_BUCKET?.trim())) 
                  || 'medicaid-keeper-attachments',
                description: "",
                uploadedBy: req.session.userId!,
              };
              
              await storage.createExemptionAttachment(attachmentData);
              console.log(`File attached to exemption ${exemption.id}: ${s3Key}`);
            } else {
              console.error("S3 upload failed for exemption:", uploadResult.error);
            }
          } catch (uploadError) {
            console.error("Error uploading file for exemption:", uploadError);
          }
        } else {
          console.log("⚠️ File upload skipped - AWS storage not configured");
        }
      }
      
      res.status(201).json(exemption);
    } catch (error) {
      console.error("Error creating user exemption:", error);
      res.status(500).json({ message: "Failed to create exemption application" });
    }
  });

  app.put("/api/user-exemptions/:id", requireAuth, async (req: Request, res: any) => {
    try {
      const { id } = req.params;
      
      const parsedBody = { ...req.body };
      
      if (parsedBody.effectiveDate && parsedBody.effectiveDate !== '') {
        parsedBody.effectiveDate = new Date(parsedBody.effectiveDate);
      } else {
        delete parsedBody.effectiveDate;
      }
      
      if (parsedBody.expirationDate && parsedBody.expirationDate !== '') {
        parsedBody.expirationDate = new Date(parsedBody.expirationDate);
      } else {
        delete parsedBody.expirationDate;
      }
      
      if (parsedBody.verificationDate && parsedBody.verificationDate !== '') {
        parsedBody.verificationDate = new Date(parsedBody.verificationDate);
      } else {
        delete parsedBody.verificationDate;
      }
      
      delete parsedBody.reviewedDate;
      
      const updateData = {
        ...parsedBody,
        lastModifiedBy: req.session.userId!,
        updatedAt: new Date(),
      };
      
      const exemption = await storage.updateUserExemptionHistory(id, updateData);
      
      if (!exemption) {
        return res.status(404).json({ message: "Exemption not found" });
      }
      
      res.json(exemption);
    } catch (error) {
      console.error("Error updating user exemption:", error);
      res.status(500).json({ message: "Failed to update exemption" });
    }
  });

  app.delete("/api/user-exemptions/:id", requireAuth, async (req: Request, res: any) => {
    try {
      const { id } = req.params;
      
      const attachments = await storage.getExemptionAttachments(id);
      console.log(`🗑️ Found ${attachments.length} attachments to clean up for exemption ${id}`);
      
      const awsStorage = getAWSStorageService();
      if (awsStorage && attachments.length > 0) {
        for (const attachment of attachments) {
          try {
            await awsStorage.deleteFile(attachment.s3Key);
            console.log(`✅ Deleted S3 file: ${attachment.s3Key}`);
          } catch (error) {
            console.error(`❌ Error deleting S3 file ${attachment.s3Key}:`, error);
          }
        }
      }
      
      const success = await storage.deleteUserExemptionHistory(id);
      
      if (!success) {
        return res.status(404).json({ message: "Exemption not found" });
      }
      
      console.log(`✅ Exemption ${id} deleted successfully with ${attachments.length} S3 files cleaned up`);
      
      res.json({ message: "Exemption deleted successfully" });
    } catch (error) {
      console.error("Error deleting user exemption:", error);
      res.status(500).json({ message: "Failed to delete exemption" });
    }
  });

  app.patch("/api/user-exemptions/:id/resubmit", requireAuth, async (req: Request, res: any) => {
    try {
      const { id } = req.params;
      
      const exemption = await storage.getExemptionById(id);
      if (!exemption) {
        return res.status(404).json({ message: "Exemption not found" });
      }
      
      if (exemption.userId !== req.session.userId) {
        return res.status(403).json({ message: "Access denied" });
      }
      
      if (exemption.status !== 'waiting_on_enrollee') {
        return res.status(400).json({ message: "Can only resubmit exemptions with status 'waiting_on_enrollee'" });
      }
      
      const user = await storage.getUser(req.session.userId!);
      
      const updateData: Partial<InsertUserExemptionHistory> = {
        status: 'requested',
        lastModifiedBy: req.session.userId,
        reviewedBy: undefined,
        reviewedDate: undefined,
      };

      const updatedExemption = await storage.updateUserExemptionHistory(id, updateData);
      
      if (!updatedExemption) {
        return res.status(404).json({ message: "Exemption not found" });
      }
      
      try {
        const timestamp = format(new Date(), 'PPP p');
        const resubmissionNote = `Exemption resubmitted by ${user?.firstName || 'User'} on ${timestamp}. Status changed back to "Requested" for review.`;
        await storage.createExemptionNote({
          exemptionId: id,
          authorUserId: req.session.userId!,
          authorType: 'enrollee',
          noteText: resubmissionNote,
          isInternal: false
        });
        console.log(`📝 Automatic resubmission note created for exemption ${id}: requested`);
      } catch (noteError) {
        console.error(`❌ Failed to create automatic resubmission note:`, noteError);
      }
      
      if (user && user.email && user.emailVerified) {
        try {
          const emailContent = generateExemptionStatusEmail(user.firstName, 'requested', exemption.exemptionName || 'Medicaid Exemption', undefined, undefined, user.firstName || 'User');
          
          await sendEmail({
            to: user.email,
            subject: emailContent.subject,
            html: emailContent.html,
            text: emailContent.text
          });
          
          console.log(`📧 Exemption resubmit email sent to ${user.email} - Status: requested`);
        } catch (emailError) {
          console.error(`❌ Failed to send exemption resubmit email to ${user.email}:`, emailError);
        }
      }
      
      res.json(updatedExemption);
    } catch (error) {
      console.error("Error resubmitting exemption:", error);
      res.status(500).json({ message: "Failed to resubmit exemption" });
    }
  });

  app.get("/api/exemptions/:exemptionId/attachments", requireAuth, async (req: Request, res: any) => {
    try {
      const { exemptionId } = req.params;
      const userId = req.session.userId!;
      const user = await storage.getUser(userId);
      
      const accessCheck = await canAccessExemptionAttachments(storage, userId, exemptionId, user);
      if (!accessCheck.allowed) {
        return res.status(403).json({ message: accessCheck.reason || "Access denied" });
      }
      
      const attachments = await storage.getExemptionAttachments(exemptionId);
      res.json(attachments);
    } catch (error) {
      console.error("Error fetching exemption attachments:", error);
      res.status(500).json({ message: "Failed to fetch attachments" });
    }
  });

  app.post("/api/exemptions/:exemptionId/attachments/upload-url", requireAuth, async (req: Request, res: any) => {
    try {
      const { exemptionId } = req.params;
      const { fileName, fileType, fileSize } = req.body;
      const userId = req.session.userId;

      console.log("📤 Upload URL request:", { exemptionId, fileName, fileType, fileSize, userId });

      if (!fileName || !fileType || !fileSize) {
        console.log("❌ Missing required fields:", { fileName, fileType, fileSize });
        return res.status(400).json({ message: 'fileName, fileType, and fileSize are required' });
      }

      if (fileSize > 10 * 1024 * 1024) {
        return res.status(400).json({ message: 'File size exceeds 10MB limit' });
      }

      console.log("🔍 Checking exemption access for user:", userId);
      const user = await storage.getUser(userId!);
      console.log("👤 User details:", { id: userId, userRole: user?.userRole });
      
      const accessCheck = await canAccessExemptionAttachments(storage, userId!, exemptionId, user);
      if (!accessCheck.allowed) {
        console.log("❌ Access denied:", accessCheck.reason);
        return res.status(403).json({ message: accessCheck.reason || "Access denied" });
      }
      
      console.log("✅ User can access exemption:", exemptionId);

      const awsStorage = getAWSStorageService();
      if (!awsStorage) {
        console.log("❌ AWS storage not configured for upload URL generation");
        return res.status(500).json({ 
          message: "File upload is currently unavailable. AWS storage is not configured properly." 
        });
      }
      
      console.log("✅ AWS storage available, generating upload URL");
      
      const s3Key = awsStorage.generateS3Key(userId!, `exemption-${exemptionId}`, fileName);
      const uploadUrl = await awsStorage.getSignedUploadUrl(s3Key, fileType, 300);

      const attachmentData = {
        exemptionId,
        fileName,
        originalName: fileName,
        fileSize,
        fileType,
        s3Key,
        s3Bucket: (process.env.NODE_ENV === 'production' 
          ? (process.env.AWS_S3_BUCKET_PROD?.trim() || process.env.AWS_S3_BUCKET?.trim()) 
          : (process.env.AWS_S3_BUCKET_DEV?.trim() || process.env.AWS_S3_BUCKET?.trim())) 
          || 'medicaid-keeper-attachments',
        description: '',
        uploadedBy: userId!,
      };

      const attachment = await storage.createExemptionAttachment(attachmentData);

      console.log("✅ Upload URL generated successfully", { s3Key, attachmentId: attachment.id });

      res.json({
        uploadUrl,
        attachmentId: attachment.id,
        s3Key,
        expiresIn: 300,
        instructions: 'Use PUT request to upload file directly to this URL',
      });
    } catch (error) {
      console.error("Error getting upload URL:", error);
      res.status(500).json({ message: "Failed to get upload URL" });
    }
  });

  app.post("/api/exemptions/:exemptionId/attachments/:attachmentId/complete", requireAuth, async (req: Request, res: any) => {
    try {
      const { exemptionId, attachmentId } = req.params;
      const userId = req.session.userId!;

      console.log("📝 Completing upload:", { exemptionId, attachmentId, userId });

      const attachment = await storage.getExemptionAttachment(attachmentId);
      if (!attachment) {
        console.log("❌ Attachment not found:", attachmentId);
        return res.status(404).json({ message: 'Attachment not found' });
      }

      if (attachment.exemptionId !== exemptionId) {
        console.log("❌ Attachment exemption mismatch:", { attachmentExemptionId: attachment.exemptionId, requestedExemptionId: exemptionId });
        return res.status(400).json({ message: 'Attachment does not belong to this exemption' });
      }

      const user = await storage.getUser(userId);
      const accessCheck = await canAccessExemptionAttachments(storage, userId, exemptionId, user);
      if (!accessCheck.allowed) {
        console.log("❌ Access denied for user:", { userId, exemptionId, reason: accessCheck.reason });
        return res.status(403).json({ message: accessCheck.reason || "Access denied" });
      }

      console.log("✅ Upload completed successfully for attachment:", attachmentId);
      
      res.json({ 
        message: 'Upload completed successfully',
        attachment: attachment
      });
    } catch (error) {
      console.error("Error completing upload:", error);
      res.status(500).json({ message: "Failed to complete upload" });
    }
  });

  app.post("/api/exemptions/:exemptionId/attachments/upload", requireAuth, upload.single('file'), async (req: Request, res: any) => {
    try {
      const { exemptionId } = req.params;
      const userId = req.session.userId!;
      const file = req.file;
      const { description = '' } = req.body;

      if (!file) {
        return res.status(400).json({ message: 'No file provided' });
      }

      const user = await storage.getUser(userId);
      const accessCheck = await canAccessExemptionAttachments(storage, userId, exemptionId, user);
      if (!accessCheck.allowed) {
        return res.status(403).json({ message: accessCheck.reason || "Access denied" });
      }
      
      const exemption = await storage.getExemptionById(exemptionId);
      if (!exemption) {
        return res.status(404).json({ message: 'Exemption not found' });
      }

      const isStaff = user?.isAdmin || user?.userRole === 'admin' || user?.userRole === 'state_portal' || user?.userRole === 'case_worker';
      if (!isStaff && (exemption.status === 'approved' || exemption.status === 'denied')) {
        return res.status(403).json({ message: 'Cannot add attachments to approved or denied exemptions' });
      }

      const awsStorage = getAWSStorageService();
      if (!awsStorage) {
        return res.status(500).json({ 
          message: "File upload is currently unavailable. AWS storage is not configured." 
        });
      }
      
      const s3Key = awsStorage.generateS3Key(userId, `exemption-${exemptionId}`, file.originalname);
      
      const uploadResult = await awsStorage.uploadFile(
        file.buffer,
        file.mimetype,
        s3Key
      );

      if (!uploadResult.success) {
        console.error("S3 upload failed:", uploadResult.error);
        return res.status(500).json({ message: "File upload failed" });
      }

      const attachmentData = {
        exemptionId,
        fileName: file.originalname,
        originalName: file.originalname,
        fileSize: file.size,
        fileType: file.mimetype,
        s3Key,
        s3Bucket: (process.env.NODE_ENV === 'production' 
          ? (process.env.AWS_S3_BUCKET_PROD?.trim() || process.env.AWS_S3_BUCKET?.trim()) 
          : (process.env.AWS_S3_BUCKET_DEV?.trim() || process.env.AWS_S3_BUCKET?.trim())) 
          || 'medicaid-keeper-attachments',
        description,
        uploadedBy: userId,
      };

      const attachment = await storage.createExemptionAttachment(attachmentData);
      
      try {
        if (user?.isAdmin || user?.userRole === 'admin' || user?.userRole === 'state_portal') {
          const enrollee = await storage.getUser(exemption.userId);
          const exemptionType = await storage.getMedicaidExemption(exemption.medicaidExemptionId);
          
          console.log(`🔍 Debug - exemption.medicaidExemptionId: ${exemption.medicaidExemptionId}`);
          console.log(`🔍 Debug - exemptionType result:`, exemptionType);
          
          if (enrollee && exemptionType && exemptionType.exemptionName) {
            const adminName = user.firstName && user.lastName 
              ? `${user.firstName} ${user.lastName}` 
              : user.username || 'Your Case Manager';
            
            const enrolleeName = enrollee.firstName && enrollee.lastName 
              ? `${enrollee.firstName} ${enrollee.lastName}` 
              : enrollee.username || 'User';
            
            const { generateExemptionAttachmentEmail } = await import('../sendgrid.js');
            const emailContent = generateExemptionAttachmentEmail(
              enrolleeName,
              exemptionType.exemptionName,
              file.originalname,
              adminName
            );
            
            const { sendEmail } = await import('../sendgrid.js');
            await sendEmail({
              to: enrollee.email,
              subject: emailContent.subject,
              html: emailContent.html,
              text: emailContent.text
            });
            
            console.log(`📧 Sent attachment notification email to ${enrollee.email} for exemption ${exemptionId}`);
          } else {
            console.error(`❌ Email not sent - missing data: enrollee=${!!enrollee}, exemptionType=${!!exemptionType}, exemptionName=${exemptionType?.exemptionName}`);
          }
        }
      } catch (emailError) {
        console.error("Failed to send attachment notification email:", emailError);
      }
      
      res.status(201).json(attachment);
    } catch (error) {
      console.error("Error uploading exemption attachment:", error);
      res.status(500).json({ message: "Failed to upload attachment" });
    }
  });

  app.put("/api/exemptions/attachments/:attachmentId/description", requireAuth, async (req: Request, res: any) => {
    try {
      const { attachmentId } = req.params;
      const { description } = req.body;
      const userId = req.session.userId!;
      const user = await storage.getUser(userId);

      if (typeof description !== 'string') {
        return res.status(400).json({ message: "Description must be a string" });
      }

      const attachment = await storage.getExemptionAttachment(attachmentId);
      if (!attachment) {
        return res.status(404).json({ message: "Attachment not found" });
      }

      const exemption = await storage.getExemptionById(attachment.exemptionId);
      if (!exemption) {
        return res.status(404).json({ message: "Exemption not found" });
      }

      const isOwnerOfExemption = exemption.userId === userId;
      const isAdminWhoUploadedIt = (user?.isAdmin || user?.userRole === 'admin') && attachment.uploadedBy === userId;
      const isRequesterWhoUploadedIt = isOwnerOfExemption && attachment.uploadedBy === userId;
      
      const accessCheck = await canAccessExemptionAttachments(storage, userId, attachment.exemptionId, user);
      const isStatePortalWhoUploadedIt = accessCheck.allowed && user?.userRole === 'state_portal' && attachment.uploadedBy === userId;

      if (!isAdminWhoUploadedIt && !isRequesterWhoUploadedIt && !isStatePortalWhoUploadedIt) {
        return res.status(403).json({ message: "Access denied - you can only edit descriptions of attachments you uploaded" });
      }

      if (!user?.isAdmin && user?.userRole !== 'admin' && user?.userRole !== 'state_portal' && (exemption.status === 'approved' || exemption.status === 'denied')) {
        return res.status(403).json({ message: 'Cannot edit attachments on approved or denied exemptions' });
      }

      const success = await storage.updateExemptionAttachmentDescription(attachmentId, description);
      
      if (!success) {
        return res.status(404).json({ message: "Attachment not found" });
      }
      
      console.log("✅ Attachment description updated:", { attachmentId, originalName: attachment.originalName, newDescription: description });
      res.json({ message: "Description updated successfully", description });
    } catch (error) {
      console.error("Error updating attachment description:", error);
      res.status(500).json({ message: "Failed to update description" });
    }
  });

  app.delete("/api/exemptions/attachments/:attachmentId", requireAuth, async (req: Request, res: any) => {
    try {
      const { attachmentId } = req.params;
      const userId = req.session.userId!;
      const user = await storage.getUser(userId);

      const attachment = await storage.getExemptionAttachment(attachmentId);
      if (!attachment) {
        return res.status(404).json({ message: "Attachment not found" });
      }

      const exemption = await storage.getExemptionById(attachment.exemptionId);
      if (!exemption) {
        return res.status(404).json({ message: "Exemption not found" });
      }

      const isOwnerOfExemption = exemption.userId === userId;
      const isAdminWhoUploadedIt = (user?.isAdmin || user?.userRole === 'admin') && attachment.uploadedBy === userId;
      const isRequesterWhoUploadedIt = isOwnerOfExemption && attachment.uploadedBy === userId;
      
      const accessCheck = await canAccessExemptionAttachments(storage, userId, attachment.exemptionId, user);
      const isStatePortalWhoUploadedIt = accessCheck.allowed && user?.userRole === 'state_portal' && attachment.uploadedBy === userId;
      const isCaseWorkerWhoUploadedIt = accessCheck.allowed && user?.userRole === 'case_worker' && attachment.uploadedBy === userId;

      if (!isAdminWhoUploadedIt && !isRequesterWhoUploadedIt && !isStatePortalWhoUploadedIt && !isCaseWorkerWhoUploadedIt) {
        return res.status(403).json({ message: "Access denied - you can only delete attachments you uploaded" });
      }

      if (!user?.isAdmin && user?.userRole !== 'admin' && user?.userRole !== 'state_portal' && user?.userRole !== 'case_worker' && (exemption.status === 'approved' || exemption.status === 'denied')) {
        return res.status(403).json({ message: 'Cannot delete attachments from approved or denied exemptions' });
      }

      const awsStorage = getAWSStorageService();
      if (awsStorage && attachment.s3Key) {
        try {
          await awsStorage.deleteFile(attachment.s3Key);
          console.log("✅ File deleted from S3:", attachment.s3Key);
        } catch (error) {
          console.error("❌ Error deleting file from S3:", error);
        }
      }

      const success = await storage.deleteExemptionAttachment(attachmentId);
      
      if (!success) {
        return res.status(404).json({ message: "Attachment not found" });
      }
      
      // Create audit note for attachment deletion
      const deletionDate = new Date().toLocaleDateString('en-US', { 
        month: 'short', day: 'numeric', year: 'numeric' 
      });
      const isStaffUser = user?.isAdmin || user?.userRole === 'admin' || user?.userRole === 'state_portal' || user?.userRole === 'case_worker';
      await storage.createExemptionNote({
        exemptionId: attachment.exemptionId,
        authorUserId: userId,
        authorType: isStaffUser ? 'state_admin' : 'enrollee',
        noteText: `Attachment "${attachment.originalName}" deleted on ${deletionDate}`,
        isInternal: true
      });
      
      console.log("✅ Attachment deleted successfully:", { attachmentId, originalName: attachment.originalName, uploadedBy: attachment.uploadedBy });
      res.json({ message: "Attachment deleted successfully" });
    } catch (error) {
      console.error("Error deleting exemption attachment:", error);
      res.status(500).json({ message: "Failed to delete attachment" });
    }
  });

  app.get('/api/exemptions/attachments/:attachmentId/download', requireAuth, async (req: Request, res: any) => {
    try {
      const { attachmentId } = req.params;
      const userId = req.session.userId!;
      const user = await storage.getUser(userId);

      const attachment = await storage.getExemptionAttachment(attachmentId);
      if (!attachment) {
        return res.status(404).json({ message: 'Attachment not found' });
      }

      const accessCheck = await canAccessExemptionAttachments(storage, userId, attachment.exemptionId, user);
      if (!accessCheck.allowed) {
        return res.status(403).json({ message: accessCheck.reason || "Access denied" });
      }

      const awsStorage = getAWSStorageService();
      if (!awsStorage) {
        return res.status(503).json({ message: "File storage service not available" });
      }
      const downloadUrl = await awsStorage.getSignedDownloadUrl(attachment.s3Key, 3600, attachment.originalName);

      res.json({
        downloadUrl,
        fileName: attachment.originalName,
        fileSize: attachment.fileSize,
        fileType: attachment.fileType,
        expiresIn: 3600,
      });
    } catch (error) {
      console.error("Error generating download URL:", error);
      res.status(500).json({ message: "Failed to generate download URL" });
    }
  });

}
