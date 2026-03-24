import { storage } from './storage';
import { analyzeAlertRisk } from './alert-detector';
import { S3Client, GetObjectCommand } from '@aws-sdk/client-s3';
import { getAWSRegion } from './document-parser';

export async function processAlertJobs(): Promise<void> {
  console.log('[Alert Processor] Starting alert detection job processing...');
  
  try {
    // Get all queued jobs
    const queuedJobs = await storage.getQueuedAlertJobs();
    
    if (queuedJobs.length === 0) {
      console.log('[Alert Processor] No queued jobs found');
      return;
    }
    
    console.log(`[Alert Processor] Found ${queuedJobs.length} queued job(s)`);
    
    // Process each job
    for (const job of queuedJobs) {
      try {
        const logContext = job.attachmentId 
          ? `attachment ${job.attachmentId}` 
          : `manual activity ${job.activityId}`;
        console.log(`[Alert Processor] Processing job ${job.id} for ${logContext}`);
        
        // Atomically claim the job by updating status from 'queued' to 'processing'
        const claimResult = await storage.updateAlertJobStatus(job.id, 'processing', {
          startedAt: new Date(),
        }, 'queued'); // Only update if status is currently 'queued'
        
        // If claim failed, another worker already grabbed this job - skip it
        if (!claimResult.success) {
          console.log(`[Alert Processor] Job ${job.id} already claimed by another worker, skipping`);
          continue;
        }
        
        // Get activity and user info (always required)
        const activity = await storage.getActivity(job.userId, job.activityId);
        if (!activity) {
          throw new Error(`Activity ${job.activityId} not found`);
        }
        
        const user = await storage.getUser(job.userId);
        if (!user) {
          throw new Error(`User ${job.userId} not found`);
        }
        
        // Get attachment info if this job has an attachment (optional for manual activities)
        let attachment = null;
        if (job.attachmentId) {
          attachment = await storage.getAttachment(job.attachmentId);
          if (!attachment) {
            throw new Error(`Attachment ${job.attachmentId} not found`);
          }
        }
        
        // Run alert detection (works with or without attachment)
        console.log(`[Alert Processor] Running alert detection on ${logContext}`);
        const alertResult = await analyzeAlertRisk(
          attachment ? {
            id: attachment.id,
            s3Bucket: attachment.s3Bucket,
            s3Key: attachment.s3Key,
            fileType: attachment.fileType,
            extractedData: attachment.extractedData,
          } : null,
          {
            id: activity.id,
            userId: activity.userId,
            description: activity.description,
            hours: activity.hours,
            activityStartDate: activity.activityStartDate,
            activityEndDate: activity.activityEndDate,
          },
          {
            firstName: user.firstName,
            lastName: user.lastName,
          }
        );
        
        // Calculate suspicion score and flags count
        const suspicionScore = alertResult.score;
        const flagsDetected = alertResult.flags.length;
        
        console.log(`[Alert Processor] Alert detection complete: score=${suspicionScore}, flags=${flagsDetected}`);
        
        // Update job status to completed with results
        await storage.updateAlertJobStatus(job.id, 'completed', {
          completedAt: new Date(),
          suspicionScore,
          flagsDetected,
          alertFlagDetails: alertResult.flags, // Save the actual flag objects with details
        });
        
        console.log(`[Alert Processor] Job ${job.id} completed successfully`);
        
      } catch (error) {
        console.error(`[Alert Processor] Error processing job ${job.id}:`, error);
        
        // Update job status to failed with error message
        await storage.updateAlertJobStatus(job.id, 'failed', {
          completedAt: new Date(),
          errorMessage: error instanceof Error ? error.message : 'Unknown error',
        });
      }
    }
    
    console.log('[Alert Processor] Finished processing all queued jobs');
    
  } catch (error) {
    console.error('[Alert Processor] Fatal error in processAlertJobs:', error);
    throw error;
  }
}
