// MMS Processing Service for handling multimedia messages
import { getAWSStorageService } from './aws-s3.js';
import { storage } from './storage.js';
import fetch from 'node-fetch';
import { parseDocument } from './document-parser.js';
import { enhanceActivityFromParsedData } from './email-service.js';
import { appConfig } from './config/app-config';

interface MMSAttachment {
  url: string;
  contentType: string;
  filename: string;
}

interface MMSProcessingResult {
  success: boolean;
  attachmentIds: string[];
  errors: string[];
}

export class MMSProcessor {
  private awsStorage: any = null;

  /**
   * Process MMS attachments from Twilio webhook
   */
  async processMMSAttachments(
    activityId: string,
    userId: string,
    mediaUrls: string[],
    mediaContentTypes: string[]
  ): Promise<MMSProcessingResult> {
    const result: MMSProcessingResult = {
      success: true,
      attachmentIds: [],
      errors: []
    };

    if (!mediaUrls || mediaUrls.length === 0) {
      return result; // No attachments to process
    }

    // Initialize AWS storage service if not already done
    if (!this.awsStorage) {
      this.awsStorage = getAWSStorageService();
      if (!this.awsStorage) {
        result.success = false;
        result.errors.push('AWS S3 storage is not configured. Cannot process MMS attachments.');
        return result;
      }
    }

    console.log(`📎 Processing ${mediaUrls.length} MMS attachments for activity ${activityId}`);

    for (let i = 0; i < mediaUrls.length; i++) {
      const mediaUrl = mediaUrls[i];
      const contentType = mediaContentTypes[i] || 'application/octet-stream';

      try {
        const attachmentResult = await this.downloadAndSaveAttachment(
          mediaUrl,
          contentType,
          activityId,
          userId,
          i
        );

        if (attachmentResult.success && attachmentResult.attachmentId) {
          result.attachmentIds.push(attachmentResult.attachmentId);
          console.log(`✅ Successfully processed MMS attachment ${i + 1}/${mediaUrls.length}`);
        } else {
          result.errors.push(`Failed to process attachment ${i + 1}: ${attachmentResult.error}`);
          result.success = false;
        }
      } catch (error) {
        const errorMessage = `Error processing attachment ${i + 1}: ${error instanceof Error ? error.message : 'Unknown error'}`;
        result.errors.push(errorMessage);
        result.success = false;
        console.error('❌ MMS attachment processing error:', error);
      }
    }


    return result;
  }

  /**
   * Download attachment from Twilio URL and save to S3
   */
  private async downloadAndSaveAttachment(
    mediaUrl: string,
    contentType: string,
    activityId: string,
    userId: string,
    index: number
  ): Promise<{ success: boolean; attachmentId?: string; error?: string }> {
    try {
      // Verify Twilio credentials are available
      const accountSid = process.env.TWILIO_ACCOUNT_SID;
      const authToken = process.env.TWILIO_AUTH_TOKEN;
      
      if (!accountSid || !authToken) {
        console.error('❌ Missing Twilio credentials for MMS download');
        return { success: false, error: 'Twilio credentials not configured' };
      }

      // Download the file from Twilio
      const authHeader = `Basic ${Buffer.from(`${accountSid}:${authToken}`).toString('base64')}`;
      
      const response = await fetch(mediaUrl, {
        headers: {
          'Authorization': authHeader,
          'User-Agent': `${appConfig.name}/1.0`
        }
      });



      if (!response.ok) {
        return { success: false, error: `Failed to download: HTTP ${response.status} ${response.statusText}` };
      }

      const buffer = Buffer.from(await response.arrayBuffer());
      
      // Generate filename based on content type
      const fileExtension = this.getFileExtensionFromContentType(contentType);
      const originalName = `mms_attachment_${index + 1}${fileExtension}`;
      
      // Generate S3 key
      const s3Key = this.awsStorage.generateS3Key(userId, activityId, originalName);
      
      // Upload to S3
      const uploadResult = await this.awsStorage.uploadFile(buffer, contentType, s3Key);
      
      if (!uploadResult.success) {
        return { success: false, error: uploadResult.error };
      }

      // Get correct S3 bucket from AWS storage service
      const s3Bucket = this.awsStorage.getBucket();

      // Save attachment record to database
      const attachment = await storage.createAttachment({
        activityId,
        fileName: originalName,
        originalName,
        fileSize: buffer.length,
        fileType: contentType,
        s3Key,
        s3Bucket
      });

      // Parse document asynchronously (don't block response)
      parseDocument(
        s3Bucket,
        s3Key,
        contentType
      ).then(async (result) => {
        await storage.updateAttachment(attachment.id, {
          extractionStatus: result.extractionStatus,
          extractedData: result.extractedData,
          extractionError: result.extractionError,
        });
        console.log(`📄 MMS document parsing completed for ${originalName}: ${result.extractionStatus}`);
        
        // Auto-enhance activity with extracted document data
        if (result.extractionStatus === 'completed' && result.extractedData) {
          try {
            await enhanceActivityFromParsedData(activityId, result.extractedData);
          } catch (error) {
            console.error(`❌ Failed to enhance activity ${activityId} with parsed MMS data:`, error);
          }
        }

        // Queue fraud detection for async processing (Phase 1C)
        if (result.extractionStatus === 'completed' && result.extractedData) {
          try {
            // Create fraud detection job
            await storage.createFraudJob({
              attachmentId: attachment.id,
              activityId,
              userId,
              s3Bucket,
              s3Key,
              fileType: contentType,
            });

            // Trigger async processing (fire-and-forget)
            fetch(`http://localhost:5000/api/fraud-detection/process-now`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
            }).catch(err => console.error('Failed to trigger fraud detection:', err));

            console.log(`🔍 Fraud detection job queued for MMS attachment ${attachment.id}`);
          } catch (fraudError) {
            console.error('⚠️ Failed to queue fraud detection job (non-fatal):', fraudError);
          }
        }
      }).catch(async (error) => {
        console.error(`❌ MMS document parsing failed for ${originalName}:`, error);
        await storage.updateAttachment(attachment.id, {
          extractionStatus: 'failed',
          extractionError: error instanceof Error ? error.message : 'Unknown parsing error',
        });
      });

      return { success: true, attachmentId: attachment.id };
    } catch (error) {
      return { 
        success: false, 
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  }

  /**
   * Get file extension from content type
   */
  private getFileExtensionFromContentType(contentType: string): string {
    const extensions: Record<string, string> = {
      'image/jpeg': '.jpg',
      'image/jpg': '.jpg',
      'image/png': '.png',
      'image/gif': '.gif',
      'image/bmp': '.bmp',
      'image/webp': '.webp',
      'application/pdf': '.pdf',
      'text/plain': '.txt',
      'application/msword': '.doc',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
      'application/vnd.ms-excel': '.xls',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': '.xlsx',
      'video/mp4': '.mp4',
      'video/quicktime': '.mov',
      'audio/mpeg': '.mp3',
      'audio/wav': '.wav'
    };

    return extensions[contentType.toLowerCase()] || '.bin';
  }

  /**
   * Validate if content type is allowed for MMS attachments
   */
  static isAllowedContentType(contentType: string): boolean {
    const allowedTypes = [
      'image/jpeg', 'image/jpg', 'image/png', 'image/gif', 'image/bmp', 'image/webp',
      'application/pdf', 'text/plain',
      'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'video/mp4', 'video/quicktime',
      'audio/mpeg', 'audio/wav'
    ];

    return allowedTypes.includes(contentType.toLowerCase());
  }

  /**
   * Validate file size (max 25MB for MMS)
   */
  static isValidFileSize(sizeInBytes: number): boolean {
    const maxSizeBytes = 25 * 1024 * 1024; // 25MB limit for MMS
    return sizeInBytes <= maxSizeBytes;
  }
}

export const mmsProcessor = new MMSProcessor();