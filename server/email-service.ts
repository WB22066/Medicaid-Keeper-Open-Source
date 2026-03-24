import { storage } from "./storage";
import { activities, enrollees } from "@shared/schema";
import { sendEmail } from "./sendgrid";
import { eq } from "drizzle-orm";
import path from "path";
import fs from "fs";
import { getAWSStorageService, AWSStorageService } from "./aws-s3";
import { parseEmailForActivity, isValidActivityDescription } from "./activity-parser";
import { parseDocument } from "./document-parser";
import { appConfig } from './config/app-config';

// Type definitions for email processing
interface EmailAttachment {
  filename: string;
  contentType: string;
  size: number;
  content: string | Buffer;
}

interface EmailData {
  from: string;
  to: string;
  subject: string;
  body: string;
  messageId: string;
  attachments?: EmailAttachment[];
}

interface FileData {
  fileName?: string;
  filePath?: string;
  fileSize?: number;
  fileType?: string;
}

// Legacy function - now redirects to shared parser
const parseEmailActivity = (subject: string, body: string, fromEmail: string, attachments?: EmailAttachment[]) => {
  const hasAttachments = (attachments && attachments.length > 0) || false;
  const parsedData = parseEmailForActivity(subject, body, hasAttachments);
  return {
    ...parsedData,
    activityStartDate: extractDate(`${subject} ${body}`),
    fromEmail,
    attachments: attachments || []
  };
};

// Extract date from email content or use current date
const extractDate = (content: string): Date => {
  // Look for date patterns like "today", "yesterday", "2025-01-15", "Jan 15"
  const datePatterns = [
    /(?:on\s+)?(\d{4}-\d{2}-\d{2})/,
    /(?:on\s+)?(\d{1,2}\/\d{1,2}\/\d{4})/,
    /(?:on\s+)?(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{1,2}/i
  ];

  const today = new Date();
  
  if (/today/i.test(content)) {
    return today;
  }
  
  if (/yesterday/i.test(content)) {
    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);
    return yesterday;
  }

  for (const pattern of datePatterns) {
    const match = content.match(pattern);
    if (match) {
      const parsedDate = new Date(match[1]);
      if (!isNaN(parsedDate.getTime())) {
        return parsedDate;
      }
    }
  }

  return today;
};

// Note: Validation and parsing functions have been moved to activity-parser.ts for shared use

// Extract email address from "Display Name <email@domain.com>" format
const extractEmailAddress = (fromField: string): string => {
  const emailMatch = fromField.match(/<([^>]+)>/);
  return emailMatch ? emailMatch[1] : fromField;
};

// Enhance activity with parsed document data
export const enhanceActivityFromParsedData = async (activityId: string, extractedData: any): Promise<void> => {
  try {
    console.log(`🔄 Enhancing activity ${activityId} with parsed document data`);
    
    // Get current activity - query directly from database to get userId
    const { db } = await import('./db');
    const { eq } = await import('drizzle-orm');
    const [activity] = await db
      .select()
      .from(activities)
      .where(eq(activities.id, activityId));
    
    if (!activity) {
      console.log(`❌ Activity ${activityId} not found`);
      return;
    }
    
    const updates: any = {};
    let hasUpdates = false;
    
    // Update hours if document has better data (not generic 1 hour or MMS-only placeholder)
    if (extractedData.hours && extractedData.hours.length > 0) {
      const parsedHours = extractedData.hours[0].value;
      const currentHours = parseFloat(activity.hours.toString());
      
      // Replace if current is generic (0.1, 1, or 2 hours) and parsed is specific
      if ((currentHours === 0.1 || currentHours === 1 || currentHours === 2) && parsedHours !== currentHours) {
        updates.hours = parsedHours;
        hasUpdates = true;
        console.log(`  ✅ Updating hours: ${currentHours} → ${parsedHours}`);
      }
    }
    
    // Use backend's pre-built description (ONE PARSER FOR ALL CHANNELS!)
    const isPlaceholder = activity.description.trim().toLowerCase().length < 10 || 
                         activity.description.toLowerCase().includes('activity from document');
    
    if (isPlaceholder && extractedData.description) {
      updates.description = extractedData.description;
      hasUpdates = true;
      console.log(`  ✅ Enhancing description: "${activity.description}" → "${extractedData.description}"`);
    }
    
    // Check if this activity was already split from a multi-month activity
    // If so, don't update dates from the parsed document (they'd revert to the original multi-month range)
    const wasAlreadySplit = activity.description?.includes('(split into separate records per month)') ||
                           activity.description?.includes('(split: month ');
    
    // Update dates if document has specific dates (but NOT if activity was already split)
    const startDate = extractedData.dates?.find((d: any) => d.type === 'start_date');
    const endDate = extractedData.dates?.find((d: any) => d.type === 'end_date');
    
    if (startDate && !wasAlreadySplit) {
      const parsedStartDate = new Date(startDate.value).toISOString().split('T')[0];
      const currentStartDate = new Date(activity.activityStartDate).toISOString().split('T')[0];
      
      // Update if different
      if (parsedStartDate !== currentStartDate) {
        updates.activityStartDate = new Date(parsedStartDate);
        hasUpdates = true;
        console.log(`  ✅ Updating start date: ${currentStartDate} → ${parsedStartDate}`);
      }
    } else if (wasAlreadySplit && startDate) {
      console.log(`  ⏭️ Skipping start date update - activity already split from multi-month period`);
    }
    
    if (endDate && !wasAlreadySplit) {
      const parsedEndDate = new Date(endDate.value).toISOString().split('T')[0];
      const currentEndDate = activity.activityEndDate ? new Date(activity.activityEndDate).toISOString().split('T')[0] : null;
      
      // Add end date if not present or different
      if (!currentEndDate || parsedEndDate !== currentEndDate) {
        updates.activityEndDate = new Date(parsedEndDate);
        hasUpdates = true;
        console.log(`  ✅ ${currentEndDate ? 'Updating' : 'Adding'} end date: ${parsedEndDate}`);
      }
    } else if (wasAlreadySplit && endDate) {
      console.log(`  ⏭️ Skipping end date update - activity already split from multi-month period`);
    }
    
    // Update activity type if confidence is higher
    if (extractedData.activityType && extractedData.activityTypeConfidence && extractedData.activityTypeConfidence > 0.8) {
      // Map parser types to database enum values
      const typeMapping: Record<string, string> = {
        'training': 'educational-programs',
        'job_search': 'employment', // Job search activities are tracked as employment
        'volunteer': 'community-service',
        'employment': 'employment'
      };
      
      const dbType = typeMapping[extractedData.activityType] || extractedData.activityType;
      
      if (activity.type !== dbType) {
        updates.type = dbType;
        hasUpdates = true;
        console.log(`  ✅ Updating type: ${activity.type} → ${dbType} (from parser: ${extractedData.activityType})`);
      }
    }
    
    // Populate structured fields from parsed document data
    if (extractedData.organizationName && !activity.organizationName) {
      updates.organizationName = extractedData.organizationName;
      hasUpdates = true;
      console.log(`  ✅ Adding organization name: "${extractedData.organizationName}"`);
    }
    
    if (extractedData.recipientName && !activity.recipientName) {
      updates.recipientName = extractedData.recipientName;
      hasUpdates = true;
      console.log(`  ✅ Adding recipient name: "${extractedData.recipientName}"`);
    }
    
    if (extractedData.payRate && !activity.payRate) {
      updates.payRate = extractedData.payRate;
      hasUpdates = true;
      console.log(`  ✅ Adding pay rate: $${extractedData.payRate}/hr`);
    }
    
    if (extractedData.organizationAddress && !activity.organizationAddress) {
      updates.organizationAddress = extractedData.organizationAddress;
      hasUpdates = true;
      console.log(`  ✅ Adding organization address: "${extractedData.organizationAddress}"`);
    }
    
    // Check if the updated dates span multiple months - if so, split the activity
    const finalStartDate = updates.activityStartDate || activity.activityStartDate;
    const finalEndDate = updates.activityEndDate || activity.activityEndDate;
    const finalHours = updates.hours !== undefined ? updates.hours : parseFloat(activity.hours.toString());
    
    let shouldSplit = false;
    if (finalStartDate && finalEndDate) {
      const start = new Date(finalStartDate);
      const end = new Date(finalEndDate);
      shouldSplit = start.getFullYear() !== end.getFullYear() || start.getMonth() !== end.getMonth();
    }
    
    // Apply updates if any
    if (hasUpdates) {
      if (shouldSplit) {
        // Split into multiple activities with prorated hours
        console.log(`📅 Activity spans multiple months - splitting into separate activities`);
        const { splitMultiMonthActivity } = await import('./activity-utils');
        const splitActivities = splitMultiMonthActivity(
          new Date(finalStartDate),
          finalEndDate ? new Date(finalEndDate) : null,
          finalHours
        );
        
        console.log(`  ✅ Split into ${splitActivities.length} activities`);
        
        // Prepare base activity data with all updates
        const baseActivityData = {
          userId: activity.userId,
          type: updates.type || activity.type,
          description: updates.description || activity.description,
          source: activity.source,
          organizationName: updates.organizationName || activity.organizationName,
          organizationType: updates.organizationType || activity.organizationType,
          organizationAddress: updates.organizationAddress || activity.organizationAddress,
          organizationPhone: updates.organizationPhone || activity.organizationPhone,
          recipientName: updates.recipientName || activity.recipientName,
          supervisorName: updates.supervisorName || activity.supervisorName,
          supervisorPhone: updates.supervisorPhone || activity.supervisorPhone,
          supervisorEmail: updates.supervisorEmail || activity.supervisorEmail,
          positionTitle: updates.positionTitle || activity.positionTitle,
          payRate: updates.payRate || activity.payRate
        };
        
        // Create split activities
        const createdActivityIds: string[] = [];
        for (let i = 0; i < splitActivities.length; i++) {
          const splitActivity = splitActivities[i];
          const activityData = {
            ...baseActivityData,
            activityStartDate: splitActivity.startDate,
            activityEndDate: splitActivity.endDate,
            hours: splitActivity.hours,
            description: splitActivities.length > 1 
              ? `${baseActivityData.description} (split: month ${i + 1} of ${splitActivities.length})`
              : baseActivityData.description
          };
          
          const newActivity = await storage.createActivity(activity.userId, activityData);
          createdActivityIds.push(newActivity.id);
          console.log(`  ✅ Created split activity ${i + 1}/${splitActivities.length}: ${splitActivity.hours}h (${splitActivity.startDate.toISOString().split('T')[0]} to ${splitActivity.endDate ? splitActivity.endDate.toISOString().split('T')[0] : 'N/A'})`);
        }
        
        // Duplicate attachments to ALL split activities
        if (createdActivityIds.length > 0) {
          const { activityAttachments } = await import('@shared/schema');
          
          // Get existing attachments
          const existingAttachments = await db
            .select()
            .from(activityAttachments)
            .where(eq(activityAttachments.activityId, activityId));
          
          if (existingAttachments.length > 0) {
            // Create a copy of each attachment for each split activity
            for (const splitActivityId of createdActivityIds) {
              for (const attachment of existingAttachments) {
                await db.insert(activityAttachments).values({
                  activityId: splitActivityId,
                  fileName: attachment.fileName,
                  originalName: attachment.originalName,
                  fileSize: attachment.fileSize,
                  fileType: attachment.fileType,
                  s3Key: attachment.s3Key,
                  s3Bucket: attachment.s3Bucket,
                  extractedData: attachment.extractedData,
                  extractionStatus: attachment.extractionStatus,
                  extractionError: attachment.extractionError,
                });
              }
            }
            console.log(`  ✅ Duplicated ${existingAttachments.length} attachment(s) to ${createdActivityIds.length} split activities`);
          }
        }
        
        // Delete the original activity
        await storage.deleteActivity(activity.userId, activityId);
        console.log(`  ✅ Deleted original activity ${activityId}`);
        console.log(`✅ Successfully split activity ${activityId} into ${splitActivities.length} monthly activities`);
        
        // Use the first split activity ID for notifications
        activityId = createdActivityIds[0];
      } else {
        // No splitting needed - just update normally
        await storage.updateActivity(activity.userId, activityId, updates);
        console.log(`✅ Successfully enhanced activity ${activityId} with parsed document data`);
      }
      
      // Send confirmation for activities with attachments (SMS for source='sms', Email for source='email')
      if (activity.source === 'sms') {
        // SMS confirmation for MMS activities
        try {
          const { users } = await import('@shared/schema');
          const [user] = await db
            .select()
            .from(users)
            .where(eq(users.id, activity.userId));
          
          // Get enrollee data for cellNumber
          const [enrolleeData] = await db
            .select()
            .from(enrollees)
            .where(eq(enrollees.userId, activity.userId));
          
          if (user && enrolleeData?.cellNumber) {
            const { smsService } = await import('./sms-service');
            
            // Get the updated activity to build SMS with correct data
            const [updatedActivity] = await db
              .select()
              .from(activities)
              .where(eq(activities.id, activityId));
            
            const activityTypeName = updatedActivity.type.replace(/[-_]/g, ' ').replace(/\b\w/g, (l:string) => l.toUpperCase());
            const hours = updatedActivity.hours;
            const message = `${hours}h ${activityTypeName} logged`;
            
            // Format phone for E.164 (VoIP.ms needs +1XXXXXXXXXX)
            const phoneDigits = enrolleeData.cellNumber.replace(/\D/g, '');
            const formattedPhone = phoneDigits.length === 10 ? `+1${phoneDigits}` : `+${phoneDigits}`;
            
            await smsService.send(formattedPhone, message, undefined, 'VoIP.ms');
            console.log(`📱 SMS confirmation sent after enhancement to ${enrolleeData.cellNumber}: "${message}"`);
          }
        } catch (smsError) {
          console.error('❌ Failed to send SMS after enhancement:', smsError);
        }
      } else if (activity.source === 'email') {
        // Email confirmation for email activities with attachments
        try {
          const { users } = await import('@shared/schema');
          const [user] = await db
            .select()
            .from(users)
            .where(eq(users.id, activity.userId));
          
          if (user && user.email) {
            // Get the updated activity to build email with correct data
            const [updatedActivity] = await db
              .select()
              .from(activities)
              .where(eq(activities.id, activityId));
            
            const activityTypeName = updatedActivity.type.replace(/[-_]/g, ' ').replace(/\b\w/g, (l:string) => l.toUpperCase());
            const startDate = updatedActivity.activityStartDate ? new Date(updatedActivity.activityStartDate).toLocaleDateString() : 'N/A';
            const endDate = updatedActivity.activityEndDate ? new Date(updatedActivity.activityEndDate).toLocaleDateString() : null;
            
            await sendEmail({
              to: user.email,
              subject: "Activity Logged Successfully - " + appConfig.name,
              html: `
                <h2>Activity Successfully Logged</h2>
                <p>Your activity has been automatically created from your email with document parsing:</p>
                <div style="background: #f5f5f5; padding: 15px; border-radius: 5px; margin: 15px 0;">
                  <p><strong>Type:</strong> ${activityTypeName}</p>
                  <p><strong>Hours:</strong> ${updatedActivity.hours}</p>
                  <p><strong>Date:</strong> ${startDate}${endDate ? ` - ${endDate}` : ''}</p>
                  <p><strong>Description:</strong> ${updatedActivity.description}</p>
                </div>
                <p><strong>🎯 Login into ${appConfig.url} to view and edit</strong></p>
                <p>Your activity has been saved and will be available in your dashboard when you log in.</p>
              `,
              text: `Activity logged: ${activityTypeName} - ${updatedActivity.hours} hours on ${startDate}${endDate ? ` - ${endDate}` : ''} - Login into ${appConfig.url} to view and edit`
            });
            console.log(`📧 Email confirmation sent after enhancement to ${user.email}`);
          }
        } catch (emailError) {
          console.error('❌ Failed to send email after enhancement:', emailError);
        }
      }
    } else {
      console.log(`  ℹ️  No enhancements needed - current activity data is already good`);
    }
  } catch (error) {
    console.error(`❌ Error enhancing activity ${activityId}:`, error);
    throw error;
  }
};

// Save email attachment to S3 and database
const saveEmailAttachment = async (attachment: EmailAttachment, activityId: string, userId: string): Promise<void> => {
  try {
    console.log(`📎 Saving attachment: ${attachment.filename} (${attachment.size} bytes)`);
    
    // Validate file size and type
    if (!AWSStorageService.validateFileSize(attachment.size)) {
      throw new Error(`File too large: ${attachment.filename}`);
    }
    
    if (!AWSStorageService.validateFileType(attachment.filename)) {
      throw new Error(`File type not allowed: ${attachment.filename}`);
    }
    
    const awsStorage = getAWSStorageService();
    if (!awsStorage) {
      throw new Error('AWS storage service not available');
    }
    
    // Convert base64 content to buffer if needed
    let fileBuffer: Buffer;
    if (typeof attachment.content === 'string') {
      fileBuffer = Buffer.from(attachment.content, 'base64');
    } else {
      fileBuffer = attachment.content;
    }
    
    // Generate unique S3 key
    const timestamp = Date.now();
    const sanitizedFilename = attachment.filename.replace(/[^a-zA-Z0-9.-]/g, '_');
    const s3Key = `email-attachments/${activityId}/${timestamp}_${sanitizedFilename}`;
    
    // Upload to S3
    const uploadResult = await awsStorage.uploadFile(fileBuffer, attachment.contentType, s3Key);
    
    // Save attachment metadata to database
    const attachmentData = {
      activityId,
      fileName: attachment.filename,
      originalName: attachment.filename,
      fileSize: attachment.size,
      fileType: attachment.contentType,
      s3Key: s3Key,
      s3Bucket: awsStorage.getBucket() // Use same bucket selection as web/SMS uploads
    };
    
    // Debug: Log the exact values being sent to database
    console.log(`📎 DEBUG: Database insert values:`, JSON.stringify(attachmentData, null, 2));
    
    const createdAttachment = await storage.createAttachment(attachmentData);
    
    // Parse document asynchronously (don't block response)
    parseDocument(
      attachmentData.s3Bucket,
      attachmentData.s3Key,
      attachmentData.fileType
    ).then(async (result) => {
      await storage.updateAttachment(createdAttachment.id, {
        extractionStatus: result.extractionStatus,
        extractedData: result.extractedData,
        extractionError: result.extractionError,
      });
      console.log(`📄 Email document parsing completed for ${attachment.filename}: ${result.extractionStatus}`);
      
      // Auto-enhance activity with extracted document data
      if (result.extractionStatus === 'completed' && result.extractedData) {
        try {
          await enhanceActivityFromParsedData(activityId, result.extractedData);
        } catch (error) {
          console.error(`❌ Failed to enhance activity ${activityId} with parsed data:`, error);
        }
      }

      // Queue fraud detection for async processing (Phase 1C)
      if (result.extractionStatus === 'completed' && result.extractedData) {
        try {
          // Create fraud detection job
          await storage.createFraudJob({
            attachmentId: createdAttachment.id,
            activityId,
            userId,
            s3Bucket: attachmentData.s3Bucket,
            s3Key: attachmentData.s3Key,
            fileType: attachmentData.fileType,
          });

          // Trigger async processing (fire-and-forget)
          fetch(`http://localhost:5000/api/fraud-detection/process-now`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
          }).catch(err => console.error('Failed to trigger fraud detection:', err));

          console.log(`🔍 Fraud detection job queued for email attachment ${createdAttachment.id}`);
        } catch (fraudError) {
          console.error('⚠️ Failed to queue fraud detection job (non-fatal):', fraudError);
        }
      }
    }).catch(async (error) => {
      console.error(`❌ Email document parsing failed for ${attachment.filename}:`, error);
      await storage.updateAttachment(createdAttachment.id, {
        extractionStatus: 'failed',
        extractionError: error instanceof Error ? error.message : 'Unknown parsing error',
      });
    });
    
    console.log(`✅ Successfully saved attachment: ${attachment.filename} to S3`);
  } catch (error) {
    console.error(`❌ Error saving attachment ${attachment.filename}:`, error);
    throw error;
  }
};

// Process inbound email and create activity
export const processInboundEmail = async (emailData: EmailData) => {
  try {
    console.log(`📧 Processing inbound email from ${emailData.from}`);
    
    // Extract clean email address from display name format
    const emailAddress = extractEmailAddress(emailData.from);
    console.log(`🔍 Extracted email address: ${emailAddress}`);
    
    // Find user by email address
    const user = await storage.getUserByEmail(emailAddress);
    if (!user) {
      console.log(`❌ User not found for email: ${emailData.from}`);
      
      // Send auto-reply explaining registration requirement
      await sendEmail({
        to: emailData.from,
        subject: "Account Required - " + appConfig.name,
        html: `
          <h2>Account Registration Required</h2>
          <p>Thank you for trying to log an activity via email!</p>
          <p>To use this feature, you need to first register an account at our website.</p>
          <p>Once registered, you can send emails to this address to automatically create activity logs.</p>
          <p><strong>Email Format:</strong></p>
          <ul>
            <li><strong>Subject:</strong> Brief description of your activity</li>
            <li><strong>Body:</strong> Include hours worked and any additional details</li>
          </ul>
          <p>Examples:</p>
          <ul>
            <li>Subject: "Worked 8 hours at restaurant" → Creates employment activity</li>
            <li>Subject: "Attended 2 hour training session" → Creates training activity</li>
            <li>Subject: "Volunteered at food bank" → Creates volunteer activity</li>
          </ul>
        `,
        text: "Account registration required to use email activity logging. Please visit our website to register first."
      });
      
      return { success: false, error: "User not found" };
    }

    // Check if user's email is verified
    if (!user.emailVerified) {
      console.log(`❌ Email not verified for user: ${emailData.from}`);
      
      await sendEmail({
        to: emailData.from,
        subject: "Email Verification Required - " + appConfig.name,
        html: `
          <h2>Email Verification Required</h2>
          <p>Your email address needs to be verified before you can log activities via email.</p>
          <p>Please check your inbox for the verification email and click the verification link.</p>
          <p>Once verified, you can send emails to this address to automatically create activity logs.</p>
        `,
        text: "Email verification required. Please verify your email address first."
      });
      
      return { success: false, error: "Email not verified" };
    }

    // Check if email has attachments - if yes, skip text parsing and use document parser only
    const hasAttachments = emailData.attachments && emailData.attachments.length > 0;
    
    let parsedActivity;
    if (hasAttachments) {
      // Has attachments: Create placeholder, let document parser extract everything
      parsedActivity = {
        type: 'employment' as const,
        description: 'Activity from document',
        hours: 0.1, // Placeholder - will be replaced by document parser
        activityStartDate: new Date()
      };
      console.log(`📎 Email has ${emailData.attachments!.length} attachment(s) - using document parser for all data extraction`);
    } else {
      // No attachments: Parse email text
      try {
        parsedActivity = parseEmailActivity(emailData.subject, emailData.body, emailData.from, emailData.attachments);
      } catch (validationError: any) {
        console.log(`❌ Email validation failed: ${validationError?.message || 'Unknown error'}`);
        
        // Send helpful auto-reply for invalid content
        await sendEmail({
          to: emailData.from,
          subject: "Invalid Activity Content - " + appConfig.name,
          html: `
            <h2>Unable to Process Your Activity Email</h2>
            <p>We received your email but couldn't create an activity because the content wasn't clear enough.</p>
            
            <p><strong>Issue:</strong> ${validationError?.message || 'Invalid content'}</p>
            
            <h3>How to Format Activity Emails:</h3>
            <ul>
              <li><strong>Subject:</strong> Clear description of your activity (at least 3 characters)</li>
              <li><strong>Body:</strong> Include hours worked and additional details</li>
            </ul>
            
            <h3>Good Examples:</h3>
            <ul>
              <li><strong>Subject:</strong> "Worked 8 hours at restaurant"</li>
              <li><strong>Subject:</strong> "Attended training workshop"</li>
              <li><strong>Subject:</strong> "Volunteered at food bank"</li>
              <li><strong>Subject:</strong> "Completed community service project"</li>
            </ul>
            
            <h3>Avoid These:</h3>
            <ul>
              <li>Just special characters (???, !!!, ---)</li>
              <li>Single words or very short phrases</li>
              <li>Test messages</li>
              <li>Empty subjects with empty bodies</li>
            </ul>
            
            <p>Please send a new email with a clear description of your activity.</p>
          `,
          text: `Unable to process your activity email. ${validationError?.message || 'Invalid content'}. Please send an email with a clear activity description (at least 3 characters with meaningful content).`
        });
        
        return { success: false, error: `Validation error: ${validationError?.message || 'Unknown error'}` };
      }
    }
    
    // Debug: Check what attachments we received
    console.log(`📎 DEBUG: emailData.attachments = ${emailData.attachments ? emailData.attachments.length : 'undefined'}`);
    if (emailData.attachments) {
      emailData.attachments.forEach((att, i) => {
        console.log(`📎 DEBUG: Attachment ${i + 1}: ${att.filename} (${att.size} bytes)`);
      });
    }
    
    // Create activity in database first
    const activity = await storage.createActivity(user.id, {
      type: parsedActivity.type,
      description: parsedActivity.description,
      hours: parsedActivity.hours,
      activityStartDate: parsedActivity.activityStartDate,
      source: "email"
    });

    console.log(`✅ Created activity from email: ${activity.id}`);
    
    // Trigger monthly alert analysis
    try {
      const activityDate = new Date(activity.activityStartDate);
      const { triggerMonthlyAlertAnalysis } = await import('./monthly-alert-trigger');
      await triggerMonthlyAlertAnalysis(user.id, activityDate.getFullYear(), activityDate.getMonth() + 1);
    } catch (alertError) {
      console.error('⚠️ Failed to trigger monthly alert analysis for email activity (non-fatal):', alertError);
    }
    
    // Process and save all attachments
    if (emailData.attachments && emailData.attachments.length > 0) {
      console.log(`📎 Processing ${emailData.attachments.length} attachments for activity ${activity.id}`);
      
      let savedCount = 0;
      for (const attachment of emailData.attachments) {
        try {
          await saveEmailAttachment(attachment, activity.id, user.id);
          savedCount++;
        } catch (error) {
          console.error(`❌ Failed to save attachment ${attachment.filename}:`, error);
          // Continue processing other attachments
        }
      }
      
      console.log(`📎 Successfully saved ${savedCount}/${emailData.attachments.length} attachments`);
    } else {
      console.log(`⚠️ No attachments to process for activity ${activity.id}`);
    }

    // Send confirmation email to user (skip if has attachments - will send after parsing)
    if (!hasAttachments) {
      // No attachments - send immediate confirmation
      await sendEmail({
        to: emailData.from,
        subject: "Activity Logged Successfully - " + appConfig.name,
        html: `
          <h2>Activity Successfully Logged</h2>
          <p>Your activity has been automatically created from your email:</p>
          <div style="background: #f5f5f5; padding: 15px; border-radius: 5px; margin: 15px 0;">
            <p><strong>Type:</strong> ${parsedActivity.type.replace('_', ' ').toUpperCase()}</p>
            <p><strong>Hours:</strong> ${parsedActivity.hours}</p>
            <p><strong>Date:</strong> ${parsedActivity.activityStartDate.toLocaleDateString()}</p>
            <p><strong>Description:</strong> ${parsedActivity.description}</p>
          </div>
          <p><strong>🎯 Login into ${appConfig.url} to view and edit</strong></p>
          <p>Your activity has been saved and will be available in your dashboard when you log in.</p>
          <p><small>Email ID: ${emailData.messageId}</small></p>
        `,
        text: `Activity logged: ${parsedActivity.type} - ${parsedActivity.hours} hours on ${parsedActivity.activityStartDate.toLocaleDateString()} - Login into ${appConfig.url} to view and edit`
      });
    } else {
      console.log(`⏳ Skipping immediate email for activity with attachments - will send after document parsing with parsed hours`);
    }

    return { 
      success: true, 
      activity: activity,
      user: user,
      parsedData: parsedActivity
    };

  } catch (error) {
    console.error('Error processing inbound email:', error);
    
    // Send error notification email if we have sender info
    if (emailData.from) {
      try {
        await sendEmail({
          to: emailData.from,
          subject: "Error Processing Activity Email - " + appConfig.name,
          html: `
            <h2>Error Processing Your Email</h2>
            <p>We encountered an error while trying to create an activity from your email.</p>
            <p>Please try again or log your activity manually through the website.</p>
            <p>If this problem persists, please contact support.</p>
            <p><small>Error ID: ${emailData.messageId}</small></p>
          `,
          text: "Error processing your activity email. Please try again or use the website."
        });
      } catch (emailError) {
        console.error('Failed to send error notification email:', emailError);
      }
    }

    return { success: false, error: error instanceof Error ? error.message : 'Unknown error' };
  }
};

// Email webhook handler for various providers
export const handleEmailWebhook = async (provider: string, payload: any) => {
  console.log(`📧 Received email webhook from ${provider}`);
  
  let emailData;
  
  switch (provider.toLowerCase()) {
    case 'sendgrid':
      // SendGrid Inbound Parse webhook format
      const attachments: EmailAttachment[] = [];
      
      // Parse SendGrid attachments from MIME content using mailparser
      if (payload.email) {
        console.log('📧 Parsing email with mailparser for accurate MIME handling');
        
        try {
          const { simpleParser } = await import('mailparser');
          const parsed = await simpleParser(payload.email);
          
          if (parsed.attachments && parsed.attachments.length > 0) {
            console.log(`📎 Found ${parsed.attachments.length} attachments via mailparser`);
            
            for (const attachment of parsed.attachments) {
              console.log(`📎 Attachment: ${attachment.filename} (${attachment.contentType}, ${attachment.size} bytes)`);
              
              attachments.push({
                filename: attachment.filename || 'unnamed',
                contentType: attachment.contentType,
                size: attachment.size,
                content: attachment.content.toString('base64')
              });
            }
          } else {
            console.log('📧 No attachments found in email');
          }
        } catch (error) {
          console.error('❌ Error parsing email with mailparser:', error);
        }
      }
      
      // Fallback: Check for old attachment_info format
      if (attachments.length === 0 && payload.attachment_info) {
        try {
          const attachmentInfo = JSON.parse(payload.attachment_info);
          Object.keys(attachmentInfo).forEach(key => {
            if (payload[`attachment${key}`]) {
              attachments.push({
                filename: attachmentInfo[key].filename,
                contentType: attachmentInfo[key].type,
                size: attachmentInfo[key].length,
                content: payload[`attachment${key}`] // Base64 encoded content
              });
            }
          });
        } catch (error) {
          console.error('Error parsing SendGrid attachment info:', error);
        }
      }
      
      emailData = {
        from: payload.from,
        to: payload.to,
        subject: payload.subject || '',
        body: payload.text || payload.html || '',
        messageId: payload.messageId || payload['message-id'] || Date.now().toString(),
        attachments: attachments
      };
      break;
      
    case 'mailgun':
      // Mailgun webhook format
      const mailgunAttachments: EmailAttachment[] = [];
      
      // Parse Mailgun attachments
      if (payload['attachment-count'] && parseInt(payload['attachment-count']) > 0) {
        for (let i = 1; i <= parseInt(payload['attachment-count']); i++) {
          if (payload[`attachment-${i}`]) {
            mailgunAttachments.push({
              filename: payload[`attachment-${i}`].filename,
              contentType: payload[`attachment-${i}`].contentType,
              size: payload[`attachment-${i}`].size,
              content: payload[`attachment-${i}`].content
            });
          }
        }
      }
      
      emailData = {
        from: payload.sender,
        to: payload.recipient,
        subject: payload.subject || '',
        body: payload['body-plain'] || payload['body-html'] || '',
        messageId: payload['Message-Id'] || Date.now().toString(),
        attachments: mailgunAttachments
      };
      break;
      
    case 'postmark':
      // Postmark webhook format
      const postmarkAttachments: EmailAttachment[] = [];
      
      // Parse Postmark attachments
      if (payload.Attachments && Array.isArray(payload.Attachments)) {
        payload.Attachments.forEach((attachment: any) => {
          postmarkAttachments.push({
            filename: attachment.Name,
            contentType: attachment.ContentType,
            size: attachment.ContentLength,
            content: Buffer.from(attachment.Content, 'base64')
          });
        });
      }
      
      emailData = {
        from: payload.From,
        to: payload.To,
        subject: payload.Subject || '',
        body: payload.TextBody || payload.HtmlBody || '',
        messageId: payload.MessageID || Date.now().toString(),
        attachments: postmarkAttachments
      };
      break;
      
    case 'resend':
      // Resend inbound email webhook format (email.received event)
      // Payload structure: { type: 'email.received', data: { from, to, subject, ... } }
      const resendData = payload.data || payload;
      const resendAttachments: EmailAttachment[] = [];
      
      // Note: Resend webhook only includes attachment metadata (id, filename, content_type)
      // Actual content must be fetched via Resend API: GET /attachments/{id}
      // For now, we log the attachment info but can't process content without RESEND_API_KEY
      if (resendData.attachments && Array.isArray(resendData.attachments)) {
        console.log(`📎 Resend email has ${resendData.attachments.length} attachments (metadata only)`);
        
        // If RESEND_API_KEY is available, fetch attachment content
        const resendApiKey = process.env.RESEND_API_KEY;
        if (resendApiKey) {
          for (const attachment of resendData.attachments) {
            try {
              console.log(`📎 Fetching attachment: ${attachment.filename} (${attachment.id})`);
              
              // Fetch attachment download URL from Resend API
              const attachmentResponse = await fetch(`https://api.resend.com/attachments/${attachment.id}`, {
                headers: {
                  'Authorization': `Bearer ${resendApiKey}`
                }
              });
              
              if (attachmentResponse.ok) {
                const attachmentData = await attachmentResponse.json();
                
                // Download the actual file content
                if (attachmentData.download_url) {
                  const fileResponse = await fetch(attachmentData.download_url);
                  if (fileResponse.ok) {
                    const fileBuffer = await fileResponse.arrayBuffer();
                    resendAttachments.push({
                      filename: attachment.filename,
                      contentType: attachment.content_type,
                      size: fileBuffer.byteLength,
                      content: Buffer.from(fileBuffer).toString('base64')
                    });
                    console.log(`✅ Downloaded attachment: ${attachment.filename}`);
                  }
                }
              }
            } catch (error) {
              console.error(`❌ Failed to fetch Resend attachment ${attachment.filename}:`, error);
            }
          }
        } else {
          console.log('⚠️ RESEND_API_KEY not set - cannot download attachment content');
          resendData.attachments.forEach((att: any) => {
            console.log(`   - ${att.filename} (${att.content_type})`);
          });
        }
      }
      
      // Extract first recipient from array
      const resendTo = Array.isArray(resendData.to) ? resendData.to[0] : resendData.to;
      
      emailData = {
        from: resendData.from,
        to: resendTo,
        subject: resendData.subject || '',
        body: resendData.text || resendData.html || '',
        messageId: resendData.message_id || resendData.email_id || Date.now().toString(),
        attachments: resendAttachments
      };
      break;
      
    default:
      // Generic format - try to extract common fields
      const genericAttachments: EmailAttachment[] = [];
      
      // Try to parse generic attachments
      if (payload.attachments && Array.isArray(payload.attachments)) {
        payload.attachments.forEach((attachment: any) => {
          genericAttachments.push({
            filename: attachment.filename || attachment.name,
            contentType: attachment.contentType || attachment.type,
            size: attachment.size || attachment.length,
            content: attachment.content || attachment.data
          });
        });
      }
      
      emailData = {
        from: payload.from || payload.sender || payload.From,
        to: payload.to || payload.recipient || payload.To,
        subject: payload.subject || payload.Subject || '',
        body: payload.body || payload.text || payload.content || '',
        messageId: payload.messageId || payload.id || Date.now().toString(),
        attachments: genericAttachments
      };
  }

  if (!emailData.from || !emailData.to) {
    throw new Error('Invalid email webhook payload - missing from/to fields');
  }

  return await processInboundEmail(emailData);
};