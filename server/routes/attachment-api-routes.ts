import { type Express, Request, Response } from "express";
import type { IStorage } from "../storage";
import { getAWSStorageService } from "../aws-s3";

export function registerAttachmentApiRoutes(
  app: Express,
  storage: IStorage,
  requireAuth: (req: Request, res: any, next: any) => Promise<void>
) {
  console.log('🟢 Registering attachment API routes');
  
  app.delete("/api/attachments/:attachmentId", requireAuth, async (req: Request, res: Response) => {
    console.log('🔴 [DELETE MODULAR ROUTE] Attachment ID:', req.params.attachmentId, 'User ID:', req.session.userId);
    try {
      const { attachmentId } = req.params;
      const userId = req.session.userId!;
      
      const attachment = await storage.getGenericAttachment(attachmentId);
      console.log('🔴 [DELETE] Attachment found:', attachment ? 'YES' : 'NO', attachment ? `(uploadedBy: ${attachment.uploadedBy})` : '');
      if (!attachment) {
        console.log('🔴 [DELETE] Returning 404 - attachment not found in generic attachments table');
        return res.status(404).json({ message: "Attachment not found" });
      }
      
      const currentUser = await storage.getUser(userId);
      const isStaff = currentUser?.isAdmin || currentUser?.userRole === 'admin' || currentUser?.userRole === 'state_portal' || currentUser?.userRole === 'case_worker';
      
      if (attachment.uploadedBy !== userId && !isStaff) {
        return res.status(403).json({ message: "You can only delete your own attachments" });
      }
      
      const awsStorage = getAWSStorageService();
      if (awsStorage) {
        await awsStorage.deleteFile(attachment.s3Key);
      }
      
      await storage.deleteGenericAttachment(attachmentId);
      
      // Create audit note for redetermination attachment deletion
      if (attachment.attachableType === 'redetermination_review') {
        const deletionDate = new Date().toLocaleDateString('en-US', { 
          month: 'short', day: 'numeric', year: 'numeric' 
        });
        await storage.createRedeterminationReviewNote({
          reviewId: attachment.attachableId,
          authorUserId: userId,
          authorType: isStaff ? 'staff' : 'enrollee',
          noteText: `Attachment "${attachment.originalName}" deleted on ${deletionDate}`,
          isInternal: true
        });
      }
      
      res.json({ success: true });
    } catch (error) {
      console.error("Error deleting attachment:", error);
      res.status(500).json({ message: "Failed to delete attachment" });
    }
  });
  
  app.get("/api/attachments/:attachmentId/download", requireAuth, async (req: Request, res: Response) => {
    console.log('🔵 [DOWNLOAD ROUTE HIT] attachmentId:', req.params.attachmentId);
    try {
      const { attachmentId } = req.params;
      const userId = req.session.userId!;
      
      console.log('🔵 [DOWNLOAD] Fetching attachment:', attachmentId);
      const attachment = await storage.getGenericAttachment(attachmentId);
      console.log('🔵 [DOWNLOAD] Attachment found:', attachment ? 'YES' : 'NO');
      if (!attachment) {
        return res.status(404).json({ message: "Attachment not found" });
      }
      
      if (attachment.attachableType === 'redetermination_review') {
        const review = await storage.getRedeterminationReviewById(attachment.attachableId);
        if (!review) {
          return res.status(404).json({ message: "Parent review not found" });
        }
        
        const currentUser = await storage.getUser(userId);
        const isStaff = currentUser?.isAdmin || currentUser?.userRole === 'admin' || currentUser?.userRole === 'state_portal' || currentUser?.userRole === 'case_worker';
        
        if (!isStaff && review.userId !== userId) {
          return res.status(403).json({ message: "You can only download attachments from your own reviews" });
        }
      }
      
      const awsStorage = getAWSStorageService();
      if (!awsStorage) {
        return res.status(500).json({ 
          message: "File download is currently unavailable. AWS storage is not configured." 
        });
      }
      
      const downloadUrl = await awsStorage.getSignedDownloadUrl(attachment.s3Key, 3600, attachment.originalName);
      
      res.json({ 
        downloadUrl,
        fileName: attachment.originalName,
        fileSize: attachment.fileSize,
        fileType: attachment.fileType,
        expiresIn: 3600
      });
    } catch (error) {
      console.error("Error generating download URL:", error);
      res.status(500).json({ message: "Failed to generate download URL" });
    }
  });
}
