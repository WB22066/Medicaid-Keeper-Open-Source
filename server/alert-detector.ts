import crypto from 'crypto';
import { S3Client, GetObjectCommand } from '@aws-sdk/client-s3';
import { db } from './db';
import { activityAttachments, activities, users } from '@shared/schema';
import { eq, and, ne, sql } from 'drizzle-orm';
import { getAWSRegion } from './document-parser';

const s3Client = new S3Client({
  region: getAWSRegion(),
  credentials: {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID || '',
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY || '',
  },
});

interface AlertFlag {
  type: string;
  severity: 'low' | 'medium' | 'high';
  details: string;
  confidence: number;
  activityId?: string; // Store activity ID for audit trail
  relatedActivityIds?: string[]; // For flags that involve multiple activities
}

interface AlertAnalysisResult {
  score: number;
  flags: AlertFlag[];
  fileHash: string | null;
  perceptualHash: string | null;
}

/**
 * Calculate SHA-256 hash of file from S3
 */
async function calculateFileHash(s3Bucket: string, s3Key: string): Promise<string> {
  try {
    const command = new GetObjectCommand({
      Bucket: s3Bucket,
      Key: s3Key,
    });
    
    const response = await s3Client.send(command);
    const stream = response.Body as any;
    
    const hash = crypto.createHash('sha256');
    
    // Handle stream data
    for await (const chunk of stream) {
      hash.update(chunk);
    }
    
    return hash.digest('hex');
  } catch (error) {
    console.error('Error calculating file hash:', error);
    return '';
  }
}

/**
 * Simple perceptual hash for images (basic implementation)
 * For production, consider using a library like 'sharp' with pHash
 */
async function calculatePerceptualHash(s3Bucket: string, s3Key: string, fileType: string): Promise<string | null> {
  // Only calculate for images
  if (!fileType.startsWith('image/')) {
    return null;
  }
  
  try {
    // For Phase 1, we'll use file hash as perceptual hash placeholder
    // In Phase 2, integrate proper pHash library (sharp, jimp, etc.)
    const fileHash = await calculateFileHash(s3Bucket, s3Key);
    return fileHash.substring(0, 16); // Simplified for Phase 1
  } catch (error) {
    console.error('Error calculating perceptual hash:', error);
    return null;
  }
}

/**
 * Check for duplicate files by exact hash
 */
async function checkDuplicateDocument(fileHash: string, currentAttachmentId: string, currentActivityId: string): Promise<AlertFlag[]> {
  const flags: AlertFlag[] = [];
  
  if (!fileHash) return flags;
  
  const duplicates = await db
    .select({
      id: activityAttachments.id,
      fileName: activityAttachments.fileName,
      uploadedAt: activityAttachments.uploadedAt,
      activityId: activityAttachments.activityId,
    })
    .from(activityAttachments)
    .where(
      and(
        eq(activityAttachments.fileHash, fileHash),
        ne(activityAttachments.id, currentAttachmentId)
      )
    )
    .limit(5);
  
  if (duplicates.length > 0) {
    flags.push({
      type: 'duplicate_document',
      severity: 'high',
      details: `Exact duplicate found: ${duplicates.length} previous upload(s) of identical file`,
      confidence: 100,
      activityId: currentActivityId,
      relatedActivityIds: duplicates.map(d => d.activityId),
    });
  }
  
  return flags;
}

/**
 * Check for similar images by perceptual hash
 */
async function checkImageReuse(perceptualHash: string | null, currentAttachmentId: string): Promise<AlertFlag[]> {
  const flags: AlertFlag[] = [];
  
  if (!perceptualHash) return flags;
  
  const similar = await db
    .select({
      id: activityAttachments.id,
      fileName: activityAttachments.fileName,
      uploadedAt: activityAttachments.uploadedAt,
    })
    .from(activityAttachments)
    .where(
      and(
        eq(activityAttachments.perceptualHash, perceptualHash),
        ne(activityAttachments.id, currentAttachmentId)
      )
    )
    .limit(5);
  
  if (similar.length > 0) {
    flags.push({
      type: 'image_reuse',
      severity: 'medium',
      details: `Similar image detected: ${similar.length} visually similar upload(s)`,
      confidence: 85,
    });
  }
  
  return flags;
}

/**
 * Extract names from activity description (looks for text in parentheses at start)
 */
function extractNamesFromDescription(description: string): string[] {
  const names: string[] = [];
  
  // Match names in parentheses at the start: (Robert Stevens)
  const matches = description.match(/^\(([^)]+)\)/);
  if (matches && matches[1]) {
    names.push(matches[1].trim());
  }
  
  return names;
}

/**
 * Check for name mismatch between document/description and enrollee
 */
function checkNameMismatch(extractedData: any, user: any, activityDescription: string, activityId: string): AlertFlag[] {
  const flags: AlertFlag[] = [];
  
  const userFullName = `${user.firstName} ${user.lastName}`.toLowerCase().trim();
  const userFirstName = user.firstName.toLowerCase().trim();
  const userLastName = user.lastName.toLowerCase().trim();
  
  // Get names from OCR or description
  let namesToCheck: string[] = [];
  let nameSource = 'document';
  
  if (extractedData?.personNames && extractedData.personNames.length > 0) {
    // Use OCR extracted names
    namesToCheck = extractedData.personNames.map((p: any) => p.name);
    nameSource = 'document';
  } else {
    // Fallback to description names
    namesToCheck = extractNamesFromDescription(activityDescription);
    nameSource = 'description';
  }
  
  if (namesToCheck.length === 0) {
    // No names found anywhere
    flags.push({
      type: 'missing_enrollee_name',
      severity: 'medium',
      details: 'No person name detected in document',
      confidence: 90,
      activityId,
    });
    return flags;
  }
  
  // Check if any name matches the user
  const nameMatch = namesToCheck.some((name: string) => {
    const lowerName = name.toLowerCase().trim();
    
    return (
      lowerName.includes(userFullName) ||
      userFullName.includes(lowerName) ||
      (lowerName.includes(userFirstName) && lowerName.includes(userLastName))
    );
  });
  
  if (!nameMatch) {
    const foundNames = namesToCheck.join(', ');
    flags.push({
      type: 'name_mismatch',
      severity: 'high',
      details: `Document shows name "${foundNames}" but your name is "${user.firstName} ${user.lastName}"`,
      confidence: 85,
      activityId,
    });
  }
  
  return flags;
}

/**
 * Check for impossible hours (>24 in a single day)
 * For multi-day activities, calculates average hours per day
 */
function checkImpossibleHours(
  extractedData: any, 
  activityHours: number,
  startDate: Date,
  endDate: Date | null,
  activityId: string
): AlertFlag[] {
  const flags: AlertFlag[] = [];
  
  // Calculate days spanned by the activity
  const actualEndDate = endDate || startDate;
  const daySpan = Math.ceil((actualEndDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24)) + 1;
  const hoursPerDay = activityHours / daySpan;
  
  // Only flag if average hours per day exceeds 24
  if (hoursPerDay > 24) {
    if (daySpan === 1) {
      flags.push({
        type: 'out_of_range_hours',
        severity: 'high',
        details: `Activity claims ${activityHours} hours in a single day (max possible: 24)`,
        confidence: 100,
        activityId,
      });
    } else {
      flags.push({
        type: 'out_of_range_hours',
        severity: 'high',
        details: `Activity claims ${activityHours} hours over ${daySpan} day(s) = ${hoursPerDay.toFixed(1)} hours/day (max possible: 24)`,
        confidence: 100,
        activityId,
      });
    }
  }
  
  return flags;
}

/**
 * Check for overlapping work times with other activities
 */
async function checkOverlappingWorkTimes(
  userId: string,
  activityId: string,
  startDate: Date,
  endDate: Date | null,
  hours: number
): Promise<AlertFlag[]> {
  const flags: AlertFlag[] = [];
  
  const actualEndDate = endDate || startDate;
  
  // Find activities that overlap in time
  const overlapping = await db
    .select({
      id: activities.id,
      type: activities.type,
      description: activities.description,
      hours: activities.hours,
      activityStartDate: activities.activityStartDate,
      activityEndDate: activities.activityEndDate,
    })
    .from(activities)
    .where(
      and(
        eq(activities.userId, userId),
        ne(activities.id, activityId),
        sql`${activities.activityStartDate} <= ${actualEndDate}`,
        sql`COALESCE(${activities.activityEndDate}, ${activities.activityStartDate}) >= ${startDate}`
      )
    );
  
  if (overlapping.length > 0) {
    const totalHours = overlapping.reduce((sum: number, act: any) => sum + parseFloat(act.hours as string), 0) + hours;
    const daySpan = Math.ceil((actualEndDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24)) + 1;
    const avgHoursPerDay = totalHours / daySpan;
    
    if (avgHoursPerDay > 24) {
      flags.push({
        type: 'overlapping_work_times',
        severity: 'high',
        details: `${totalHours} hours across ${daySpan} day(s) = ${avgHoursPerDay.toFixed(1)} hours/day (impossible)`,
        confidence: 95,
        activityId,
        relatedActivityIds: overlapping.map(act => act.id),
      });
    } else if (avgHoursPerDay > 16) {
      flags.push({
        type: 'overlapping_work_times',
        severity: 'medium',
        details: `${totalHours} hours across ${daySpan} day(s) = ${avgHoursPerDay.toFixed(1)} hours/day (suspicious)`,
        confidence: 75,
        activityId,
        relatedActivityIds: overlapping.map(act => act.id),
      });
    }
  }
  
  return flags;
}

/**
 * Calculate alert score from flags
 */
function calculateAlertScore(flags: AlertFlag[]): number {
  if (flags.length === 0) return 0;
  
  const severityWeights = {
    low: 20,
    medium: 50,
    high: 80,
  };
  
  const scores = flags.map(flag => severityWeights[flag.severity] * (flag.confidence / 100));
  const maxScore = Math.max(...scores);
  
  // Return highest score, capped at 100
  return Math.min(Math.round(maxScore), 100);
}

/**
 * Main alert analysis function
 * Runs all alert checks and returns results
 */
export async function analyzeAlertRisk(
  attachment: {
    id: string;
    s3Bucket: string;
    s3Key: string;
    fileType: string;
    extractedData: any;
  } | null,
  activity: {
    id: string;
    userId: string;
    description: string;
    hours: string;
    activityStartDate: Date;
    activityEndDate: Date | null;
  },
  user: {
    firstName: string;
    lastName: string;
  }
): Promise<AlertAnalysisResult> {
  const flags: AlertFlag[] = [];
  let fileHash: string | null = null;
  let perceptualHash: string | null = null;
  
  // For manual activities without attachments, only run activity-based checks
  if (attachment) {
    // Calculate file hashes (only for attachments)
    fileHash = await calculateFileHash(attachment.s3Bucket, attachment.s3Key);
    perceptualHash = await calculatePerceptualHash(attachment.s3Bucket, attachment.s3Key, attachment.fileType);
    
    // Run attachment-specific alert checks - now includes activity ID
    const duplicateFlags = await checkDuplicateDocument(fileHash, attachment.id, activity.id);
    const imageReuseFlags = await checkImageReuse(perceptualHash, attachment.id);
    const nameMismatchFlags = checkNameMismatch(attachment.extractedData, user, activity.description, activity.id);
    
    flags.push(
      ...duplicateFlags,
      ...imageReuseFlags,
      ...nameMismatchFlags
    );
  }
  
  // Run activity-based checks (works for both manual and attachment-based activities)
  const overlappingFlags = await checkOverlappingWorkTimes(
    activity.userId,
    activity.id,
    activity.activityStartDate,
    activity.activityEndDate,
    parseFloat(activity.hours)
  );
  
  // Check for impossible hours (>24 hours/day) - runs for ALL activities
  const impossibleHoursFlags = checkImpossibleHours(
    attachment?.extractedData || null, 
    parseFloat(activity.hours),
    activity.activityStartDate,
    activity.activityEndDate,
    activity.id
  );
  
  flags.push(...overlappingFlags, ...impossibleHoursFlags);
  
  const score = calculateAlertScore(flags);
  
  // Write activity-level flags to user_alerts for real-time detection
  // This is especially important for attachment-based alerts (duplicate docs, name mismatch)
  // Monthly trigger will handle pattern-based alerts (multiple employers, suspicious timing)
  const { storage } = await import('./storage');
  const activityDate = new Date(activity.activityStartDate);
  const year = activityDate.getFullYear();
  const month = activityDate.getMonth() + 1; // 1-12
  
  // If no flags detected (activity is clean), clear any existing activity-level alerts for this activity
  if (flags.length === 0) {
    try {
      await storage.clearActivityLevelAlerts(activity.id);
      console.log(`✅ Cleared existing activity-level alerts for clean activity ${activity.id}`);
    } catch (error) {
      console.error(`⚠️ Failed to clear activity-level alerts (non-fatal):`, error);
    }
  }
  
  for (const flag of flags) {
    try {
      // Calculate points based on severity
      const points = {
        low: 10,
        medium: 25,
        high: 50,
      }[flag.severity] || 0;
      
      // Collect all related activity IDs (primary + related)
      const activityIds = [flag.activityId || activity.id];
      if (flag.relatedActivityIds) {
        activityIds.push(...flag.relatedActivityIds);
      }
      
      await storage.createUserAlert(
        {
          userId: activity.userId,
          year,
          month,
          alertType: flag.type,
          severity: flag.severity,
          points,
          message: flag.details,
          metadata: {
            confidence: flag.confidence,
            source: 'activity_level_detection',
            activityDescription: activity.description,
            activityHours: activity.hours,
          },
        },
        activityIds
      );
    } catch (error) {
      // Ignore duplicate errors (alerts may already exist from previous runs)
      const errorMessage = error instanceof Error ? error.message : String(error);
      if (!errorMessage.includes('duplicate') && !errorMessage.includes('unique constraint')) {
        console.error(`Failed to write alert to user_alerts table: ${error}`);
      }
      // Non-fatal - continue with other flags
    }
  }
  
  return {
    score,
    flags,
    fileHash,
    perceptualHash,
  };
}
