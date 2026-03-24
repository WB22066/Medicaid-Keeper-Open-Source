import cron from 'node-cron';
import { storage } from './storage';
import { sendEmail } from './sendgrid';
import { db } from './db';
import { sql } from 'drizzle-orm';
import { appConfig } from './config/app-config';

// Send status notification email
async function sendStatusNotification(
  user: any,
  complianceStatus: string,
  totalHours: number,
  requiredHours: number,
  expiringExemptions: any[]
) {
  try {
    let subject = '';
    let content = '';
    
    // Compliance alert emails are disabled
    // if (complianceStatus === 'Non-Compliant') {
    //   subject = 'Medicaid Compliance Alert - Action Required';
    //   content = `...`;
    // }
    
    if (expiringExemptions.length > 0) {
      subject = expiringExemptions.length === 1 ? 'Medicaid Exemption Expiring Soon' : 'Multiple Medicaid Exemptions Expiring Soon';
      const exemptionList = expiringExemptions.map(ex => {
        const daysLeft = Math.ceil((new Date(ex.expirationDate!).getTime() - new Date().getTime()) / (1000 * 60 * 60 * 24));
        return `• Expires in ${daysLeft} day${daysLeft === 1 ? '' : 's'}: ${new Date(ex.expirationDate!).toLocaleDateString()}`;
      }).join('\n');
      
      content = `
        <h2>Exemption Expiration Notice</h2>
        <p>Dear ${user.firstName || user.username},</p>
        <p>The following Medicaid exemption${expiringExemptions.length === 1 ? ' is' : 's are'} expiring soon:</p>
        <ul>
          ${expiringExemptions.map(ex => {
            const daysLeft = Math.ceil((new Date(ex.expirationDate!).getTime() - new Date().getTime()) / (1000 * 60 * 60 * 24));
            return `<li>Expires in ${daysLeft} day${daysLeft === 1 ? '' : 's'}: ${new Date(ex.expirationDate!).toLocaleDateString()}</li>`;
          }).join('')}
        </ul>
        <p>Please review your exemption status and update your information if needed.</p>
        <p><a href="${appConfig.url}/profile">Manage Exemptions</a></p>
        <p>Best regards,<br>${appConfig.name} Team</p>
      `;
    }
    
    const emailSent = await sendEmail({
      to: user.email,
      from: appConfig.fromEmail,
      subject,
      html: content,
      text: content.replace(/<[^>]*>/g, ''), // Strip HTML for text version
    });
    
    if (emailSent) {
      console.log(`📧 Status notification sent to ${user.email}`);
    } else {
      console.error(`❌ Failed to send notification to ${user.email}`);
    }
  } catch (error) {
    console.error(`Error sending notification to ${user.email}:`, error);
  }
}

// Process queued batch import jobs
export async function processBatchJobs() {
  console.log('🔄 Starting batch job processing at:', new Date().toISOString());
  
  try {
    if (!('getQueuedBatchJobs' in storage)) {
      console.log('⚠️ Batch job queue not supported in current storage mode');
      return;
    }
    
    const jobs = await storage.getQueuedBatchJobs();
    
    if (jobs.length === 0) {
      console.log('ℹ️ No queued batch jobs to process');
      return;
    }
    
    console.log(`📦 Found ${jobs.length} queued job(s) to process`);
    
    for (const job of jobs) {
      try {
        console.log(`⚙️ Processing job ${job.id} (type: ${job.importType})`);
        console.log(`📝 Job details:`, {
          id: job.id,
          type: job.importType,
          fileName: job.fileName,
          s3FileKey: job.s3FileKey,
          performedBy: job.performedByUserId,
          assignedState: job.assignedState,
          columnMapping: Object.keys(job.columnMapping || {}).length + ' columns mapped'
        });
        
        // Mark as processing
        console.log(`⏳ Updating job status to 'processing'...`);
        await storage.updateBatchJobStatus(job.id, 'processing', {
          startedAt: new Date(),
        });
        console.log(`✅ Job status updated to 'processing'`);
        
        // Download file from S3
        console.log(`📥 Importing AWS S3 service...`);
        const { getAWSStorageService } = await import('./aws-s3');
        const awsStorage = getAWSStorageService();
        
        if (!awsStorage) {
          console.log(`❌ S3 storage not configured`);
          throw new Error('S3 storage not configured');
        }
        console.log(`✅ AWS S3 service initialized`);
        
        console.log(`📥 Downloading file from S3: ${job.s3FileKey}`);
        const fileBuffer = await awsStorage.getFileBuffer(job.s3FileKey);
        if (!fileBuffer) {
          console.log(`❌ Failed to download file from S3`);
          throw new Error('Failed to download file from S3');
        }
        console.log(`✅ File downloaded successfully (${fileBuffer.length} bytes)`);
        
        // Parse the file
        console.log(`📄 Parsing file: ${job.fileName}`);
        const { parseSpreadsheet } = await import('./batch-import');
        const fileType = job.fileName.endsWith('.csv') ? 'csv' : 'xlsx';
        const parsedData = parseSpreadsheet(fileBuffer, fileType);
        console.log(`✅ File parsed successfully - ${parsedData.rows.length} rows found`);
        
        // Process the import based on type
        let result;
        console.log(`🔄 Starting ${job.importType} import processing...`);
        
        // Get the user who performed the import
        const performedByUser = await storage.getUser(job.performedByUserId);
        if (!performedByUser) {
          console.log(`❌ User not found: ${job.performedByUserId}`);
          throw new Error(`User not found: ${job.performedByUserId}`);
        }
        
        if (job.importType === 'activities') {
          console.log(`📋 Processing activity import with ${parsedData.rows.length} rows`);
          const { importActivities } = await import('./batch-import');
          result = await importActivities(storage, parsedData.rows, job.columnMapping, job.performedByUserId, job.assignedState);
          console.log(`✅ Activity import completed - Success: ${result.successCount}, Errors: ${result.errorCount}`);
          console.log(`🔍 DEBUG - Result object keys:`, Object.keys(result));
          console.log(`🔍 DEBUG - importedActivityIds:`, result.importedActivityIds);
          console.log(`🔍 DEBUG - importedActivityIds length:`, result.importedActivityIds?.length);
        } else if (job.importType === 'enrollees') {
          console.log(`👥 Processing enrollee import with ${parsedData.rows.length} rows for state: ${job.assignedState}`);
          const { importEnrollees } = await import('./batch-import');
          result = await importEnrollees(storage, parsedData.rows, job.columnMapping, performedByUser);
          console.log(`✅ Enrollee import completed - Success: ${result.successCount}, Errors: ${result.errorCount}`);
        } else if (job.importType === 'exemptions') {
          console.log(`📄 Processing exemption import with ${parsedData.rows.length} rows`);
          const { importExemptions } = await import('./batch-import');
          result = await importExemptions(storage, parsedData.rows, job.columnMapping, job.performedByUserId);
          console.log(`✅ Exemption import completed - Success: ${result.successCount}, Errors: ${result.errorCount}`);
        } else {
          console.log(`❌ Unknown import type: ${job.importType}`);
          throw new Error(`Unknown import type: ${job.importType}`);
        }
        console.log(`📊 Import result summary:`, {
          totalRows: result.totalRows,
          successCount: result.successCount,
          errorCount: result.errorCount,
          importReportRows: result.importReport?.length || 0
        });
        
        // Generate CSV file from import results (includes ALL rows - success and errors)
        console.log(`📝 Generating import report CSV...`);
        const originalHeaders = parsedData.headers;
        let importReportCSV = null;
        
        if (job.importType === 'activities') {
          const { generateActivityImportReportCSV } = await import('./batch-import');
          if (result.importReport.length > 0) {
            importReportCSV = generateActivityImportReportCSV(result.importReport, originalHeaders);
            console.log(`✅ Generated import report CSV with ${result.importReport.length} rows (${result.successCount} success, ${result.errorCount} errors)`);
          }
        } else if (job.importType === 'enrollees') {
          const { generateImportReportCSV } = await import('./batch-import');
          if (result.importReport.length > 0) {
            importReportCSV = generateImportReportCSV(result.importReport, originalHeaders);
            console.log(`✅ Generated import report CSV with ${result.importReport.length} rows (${result.successCount} success, ${result.errorCount} errors)`);
          }
        } else if (job.importType === 'exemptions') {
          const { generateExemptionImportReportCSV } = await import('./batch-import');
          if (result.importReport.length > 0) {
            importReportCSV = generateExemptionImportReportCSV(result.importReport, originalHeaders);
            console.log(`✅ Generated import report CSV with ${result.importReport.length} rows (${result.successCount} success, ${result.errorCount} errors)`);
          }
        }
        
        // Upload import report to S3
        console.log(`📤 Uploading import report to S3...`);
        let reportS3Key = null;
        
        if (importReportCSV) {
          const reportKey = `batch-reports/${job.importType}/${Date.now()}-import-report-${job.fileName}`;
          console.log(`📤 Uploading import report to S3: ${reportKey}`);
          console.log(`   File size: ${importReportCSV.length} bytes`);
          const reportUpload = await awsStorage.uploadFile(Buffer.from(importReportCSV), 'text/csv', reportKey);
          if (reportUpload.success) {
            reportS3Key = reportKey;
            console.log(`✅ Import report uploaded successfully`);
          } else {
            console.log(`❌ Failed to upload import report: ${reportUpload.error}`);
          }
        } else {
          console.log(`ℹ️ No import report to upload`);
        }
        
        // Mark as completed
        console.log(`💾 Updating job status to 'completed'...`);
        const updateData = {
          completedAt: new Date(),
          totalRows: result.totalRows,
          successCount: result.successCount,
          errorCount: result.errorCount,
          reportS3Key,
          issuesS3Key: null,
        };
        console.log(`   Update data:`, updateData);
        await storage.updateBatchJobStatus(job.id, 'completed', updateData);
        console.log(`✅ Job status updated to 'completed'`);
        
        // Send completion email
        console.log(`📧 Sending completion email...`);
        await sendBatchJobCompletionEmail(job, result, reportS3Key);
        console.log(`✅ Completion email sent`);
        
        console.log(`✅ Job ${job.id} completed successfully (${result.successCount} success, ${result.errorCount} errors)`);
        
        // Trigger fraud detection for successfully imported activities (AFTER commit)
        if (job.importType === 'activities' && result.importedActivityIds && result.importedActivityIds.length > 0) {
          console.log(`🔍 Queueing fraud detection for ${result.importedActivityIds.length} batch-imported activities`);
          try {
            // Delay to ensure database transactions propagate across Neon serverless connections
            // Neon uses connection pooling and can have 3-5 second propagation delays
            await new Promise(resolve => setTimeout(resolve, 5000));
            console.log(`⏱️ Database propagation delay complete (5s), creating alert jobs...`);
            
            let successCount = 0;
            let skipCount = 0;
            
            // Create alert detection jobs for each imported activity
            // IMPORTANT: Must use the enrollee's userId (from activity), not the admin's userId who ran the import
            for (const activityId of result.importedActivityIds) {
              // Get the activity to find the enrollee's userId (using getActivityById which doesn't require userId)
              const activity = await storage.getActivityById(activityId);
              
              if (!activity) {
                console.warn(`⚠️ Activity ${activityId} not found, skipping alert job creation`);
                skipCount++;
                continue;
              }
              
              await storage.createAlertJob({
                activityId,
                userId: activity.userId // Use enrollee's userId, not admin's
              });
              successCount++;
            }
            
            console.log(`✅ Created ${successCount} alert jobs for batch-imported activities${skipCount > 0 ? ` (${skipCount} skipped)` : ''}`);
            
            // Trigger async processing via HTTP POST (fire-and-forget)
            fetch('http://localhost:5000/api/alert-detection/process-now', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' }
            }).catch(err => {
              console.error("❌ Failed to trigger alert detection:", err);
            });
            
            console.log(`🚀 Alert detection processor triggered`);
          } catch (error) {
            console.error("⚠️ Error queuing fraud detection for batch-imported activities (non-fatal):", error);
          }
        }
      } catch (error: any) {
        console.error(`❌ Error processing job ${job.id}:`, error);
        console.error(`   Error type: ${error.constructor.name}`);
        console.error(`   Error message: ${error.message}`);
        console.error(`   Error stack:`, error.stack);
        
        // Mark as failed
        console.log(`💾 Updating job status to 'failed'...`);
        await storage.updateBatchJobStatus(job.id, 'failed', {
          completedAt: new Date(),
          errorMessage: error.message || 'Unknown error occurred',
        });
        console.log(`✅ Job status updated to 'failed'`);
        
        // Send failure email
        console.log(`📧 Sending failure email...`);
        await sendBatchJobFailureEmail(job, error.message);
        console.log(`✅ Failure email sent`);
      }
    }
    
    console.log('🎉 Batch job processing completed');
  } catch (error) {
    console.error('❌ Error during batch job processing:', error);
  }
}

// Send batch job completion email
async function sendBatchJobCompletionEmail(job: any, result: any, reportS3Key: string | null) {
  try {
    const user = await storage.getUser(job.performedByUserId);
    if (!user) return;
    
    const baseUrl = appConfig.url;
    
    // Calculate counts from importReport
    const addedCount = result.importReport?.filter((r: any) => r.status === 'added').length || 0;
    const updatedCount = result.importReport?.filter((r: any) => r.status === 'updated').length || 0;
    const warningCount = result.warningCount || result.importReport?.filter((r: any) => r.status === 'warning').length || 0;
    const errorCount = result.errorCount || result.importReport?.filter((r: any) => r.status === 'error').length || 0;
    const totalRows = result.totalRows || 0;
    
    const content = `
      <h2>Batch Import Completed</h2>
      <p>Dear ${user.firstName || user.username},</p>
      <p>Your batch import for <strong>${job.importType}</strong> has been completed.</p>
      <h3>Import Summary:</h3>
      <ul>
        <li><strong>Total Records Processed:</strong> ${totalRows}</li>
        <li><strong>Added:</strong> ${addedCount}</li>
        <li><strong>Updated:</strong> ${updatedCount}</li>
        <li><strong>Warnings:</strong> ${warningCount}</li>
        <li><strong>Errors:</strong> ${errorCount}</li>
      </ul>
      <p><a href="${baseUrl}/login" style="display: inline-block; padding: 10px 20px; background-color: #0070f3; color: white; text-decoration: none; border-radius: 5px;">Login to Review Details</a></p>
      <p>Best regards,<br>${appConfig.name} Team</p>
    `;
    
    await sendEmail({
      to: user.email,
      from: appConfig.noReplyEmail,
      subject: `Batch Import Complete - ${job.importType}`,
      html: content,
      text: content.replace(/<[^>]*>/g, ''),
    });
    
    console.log(`📧 Completion email sent to ${user.email}`);
  } catch (error) {
    console.error(`Error sending completion email:`, error);
  }
}

// Send batch job failure email
async function sendBatchJobFailureEmail(job: any, errorMessage: string) {
  try {
    const user = await storage.getUser(job.performedByUserId);
    if (!user) return;
    
    const baseUrl = appConfig.url;
    
    const content = `
      <h2>Batch Import Failed</h2>
      <p>Dear ${user.firstName || user.username},</p>
      <p>Unfortunately, your batch import for <strong>${job.importType}</strong> has failed.</p>
      <h3>Details:</h3>
      <ul>
        <li>File: ${job.fileName}</li>
        <li>Error: ${errorMessage}</li>
      </ul>
      <p>Please check your file format and try again. If the problem persists, contact support.</p>
      <p><a href="${baseUrl}/batch-updates">Return to Batch Imports</a></p>
      <p>Best regards,<br>${appConfig.name} Team</p>
    `;
    
    await sendEmail({
      to: user.email,
      from: appConfig.noReplyEmail,
      subject: `Batch Import Failed - ${job.importType}`,
      html: content,
      text: content.replace(/<[^>]*>/g, ''),
    });
    
    console.log(`📧 Failure email sent to ${user.email}`);
  } catch (error) {
    console.error(`Error sending failure email:`, error);
  }
}

// Redetermination review processing (auto-approve eligible users)
const REDETERMINATION_LOCK_KEY = 8675310; // Unique ID for redetermination job

export async function processRedeterminationReviews(options: { skipDateCheck?: boolean; state?: string } = {}) {
  const startTime = Date.now();
  const stateFilter = options.state;
  
  console.log(`🔄 Starting redetermination review processing${stateFilter ? ` for state: ${stateFilter}` : ' (all states)'}...`);
  
  try {
    // Acquire advisory lock (prevents concurrent runs)
    const lockResult = await db.execute(sql`
      SELECT pg_try_advisory_lock(${REDETERMINATION_LOCK_KEY}) AS acquired
    `);
    
    const lockAcquired = lockResult.rows[0]?.acquired;
    
    if (!lockAcquired) {
      console.log('⚠️ Another redetermination review instance is already running, skipping...');
      return { success: false, message: 'Another instance is already running' };
    }
    
    const today = new Date();
    today.setHours(0, 0, 0, 0); // Normalize to midnight for comparison
    
    // Only run on the 1st of the month (after previous month is complete) unless manually triggered
    if (!options.skipDateCheck && today.getDate() !== 1) {
      console.log(`ℹ️ Redetermination reviews only run on the 1st of each month (today is ${today.toISOString().split('T')[0]})`);
      return { success: false, message: 'Reviews only run on the 1st of each month' };
    }
    
    // Find users whose redetermination review is due (past or today)
    // Filter by state if state admin is triggering this
    const usersResult = await db.execute(sql`
      SELECT 
        u.id,
        u.first_name,
        u.last_name,
        u.username,
        COALESCE(e.medicaid_state, u.medicaid_state) AS medicaid_state,
        COALESCE(e.next_redetermination_due, u.next_redetermination_due) AS next_redetermination_due,
        u.created_at
      FROM users u
      LEFT JOIN enrollees e ON e.user_id = u.id
      WHERE u.user_role = 'enrollee'
        AND COALESCE(e.next_redetermination_due, u.next_redetermination_due) IS NOT NULL
        AND COALESCE(e.next_redetermination_due, u.next_redetermination_due) <= ${today}
        ${stateFilter ? sql`AND COALESCE(e.medicaid_state, u.medicaid_state) = ${stateFilter}` : sql``}
        AND NOT EXISTS (
          SELECT 1 FROM redetermination_reviews r
          WHERE r.user_id = u.id
            AND r.next_review_due = COALESCE(e.next_redetermination_due, u.next_redetermination_due)
        )
      ORDER BY COALESCE(e.next_redetermination_due, u.next_redetermination_due) ASC
    `);
    
    const dueUsers = usersResult.rows;
    
    if (dueUsers.length === 0) {
      console.log('✅ No users due for redetermination review');
      return { success: true, message: 'No users due for review', totalProcessed: 0 };
    }
    
    console.log(`📋 Found ${dueUsers.length} users due for redetermination review`);
    
    // Process all users using SQL batch (high performance)
    const batchResult = await storage.createRedeterminationReviewsBatch({
      state: stateFilter,
      runDate: today
    });
    
    const duration = Date.now() - startTime;
    console.log(`✅ Redetermination processing complete:`, {
      totalProcessed: dueUsers.length,
      reviewsCreated: batchResult.reviewsCreated,
      autoApproved: batchResult.autoApprovedCount,
      flaggedForReview: batchResult.flaggedCount,
      durationMs: duration
    });
    
    return {
      success: true,
      totalProcessed: dueUsers.length,
      reviewsCreated: batchResult.reviewsCreated,
      autoApproved: batchResult.autoApprovedCount,
      flaggedForReview: batchResult.flaggedCount,
      errors: 0,
      durationMs: duration
    };
    
  } catch (error) {
    console.error('❌ Redetermination review processing failed:', error);
    return { success: false, message: error instanceof Error ? error.message : 'Unknown error' };
  } finally {
    // Always release the lock
    await db.execute(sql`
      SELECT pg_advisory_unlock(${REDETERMINATION_LOCK_KEY})
    `);
  }
}

// Start the scheduler
export function startScheduler() {
  // Run daily at midnight (00:00) - H.R. 1 compliance
  cron.schedule('0 0 * * *', () => {
    console.log('🕛 Midnight scheduler triggered');
    processRedeterminationReviews();
  }, {
    timezone: "America/New_York" // Adjust timezone as needed
  });
  
  // Batch job processing scheduler (configurable via BATCH_WORKER_SCHEDULE env var)
  // Default: every hour (0 * * * *)
  // For production with high volume: every 5 minutes (*/5 * * * *)
  const batchSchedule = process.env.BATCH_WORKER_SCHEDULE || '0 * * * *';
  cron.schedule(batchSchedule, () => {
    console.log('📦 Batch job scheduler triggered');
    processBatchJobs();
  }, {
    timezone: "America/New_York"
  });
  
  console.log(`⏰ Schedulers started - Redetermination reviews at midnight, Batch jobs: ${batchSchedule}`);
}

// Manual trigger for redetermination review testing
export async function triggerManualRedeterminationReview() {
  console.log('🔧 Manual redetermination review triggered');
  await processRedeterminationReviews({ skipDateCheck: true });
}