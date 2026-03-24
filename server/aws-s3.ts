import { S3Client, PutObjectCommand, DeleteObjectCommand, GetObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { v4 as uuidv4 } from 'uuid';

interface UploadConfig {
  bucket: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
}

export class AWSStorageService {
  private s3Client: S3Client;
  private bucket: string;

  constructor(config: UploadConfig) {
    this.bucket = config.bucket;
    this.s3Client = new S3Client({
      region: config.region,
      credentials: {
        accessKeyId: config.accessKeyId,
        secretAccessKey: config.secretAccessKey,
      },
    });
  }

  /**
   * Get the S3 bucket name
   */
  getBucket(): string {
    return this.bucket;
  }

  /**
   * Generate a unique S3 key for file storage
   */
  generateS3Key(userId: string, activityId: string, originalFileName: string): string {
    const fileExtension = this.getFileExtension(originalFileName);
    const uniqueId = uuidv4();
    return `attachments/${userId}/${activityId}/${uniqueId}${fileExtension}`;
  }

  /**
   * Get file extension from filename
   */
  private getFileExtension(filename: string): string {
    const lastDot = filename.lastIndexOf('.');
    return lastDot > 0 ? filename.substring(lastDot) : '';
  }

  /**
   * Upload file to S3
   */
  async uploadFile(
    buffer: Buffer,
    contentType: string,
    s3Key: string
  ): Promise<{ success: boolean; url?: string; error?: string }> {
    try {
      console.log(`🔧 S3 Upload Debug - Bucket: ${this.bucket}, Key: ${s3Key}, Buffer size: ${buffer.length} bytes, ContentType: ${contentType}`);
      
      const command = new PutObjectCommand({
        Bucket: this.bucket,
        Key: s3Key,
        Body: buffer,
        ContentType: contentType,
        ServerSideEncryption: 'AES256',
      });

      const result = await this.s3Client.send(command);
      console.log(`🔧 S3 Upload Result:`, JSON.stringify(result, null, 2));

      // Generate the public URL
      const url = `https://${this.bucket}.s3.amazonaws.com/${s3Key}`;

      console.log(`✅ File uploaded successfully to S3: ${s3Key}`);
      return { success: true, url };
    } catch (error) {
      console.error('❌ S3 upload error:', error);
      return { 
        success: false, 
        error: error instanceof Error ? error.message : 'Unknown upload error' 
      };
    }
  }

  /**
   * Delete file from S3
   */
  async deleteFile(s3Key: string): Promise<{ success: boolean; error?: string }> {
    try {
      const command = new DeleteObjectCommand({
        Bucket: this.bucket,
        Key: s3Key,
      });

      await this.s3Client.send(command);
      console.log(`✅ File deleted successfully from S3: ${s3Key}`);
      return { success: true };
    } catch (error) {
      console.error('❌ S3 delete error:', error);
      return { 
        success: false, 
        error: error instanceof Error ? error.message : 'Unknown delete error' 
      };
    }
  }

  /**
   * Generate a presigned URL for secure file download
   */
  async getSignedDownloadUrl(s3Key: string, expiresIn: number = 3600, filename?: string): Promise<string> {
    const command = new GetObjectCommand({
      Bucket: this.bucket,
      Key: s3Key,
      ...(filename && {
        ResponseContentDisposition: `attachment; filename="${filename}"`
      })
    });

    return await getSignedUrl(this.s3Client, command, { expiresIn });
  }

  /**
   * Generate a presigned URL for inline viewing (no download header)
   */
  async getSignedViewUrl(s3Key: string, expiresIn: number = 3600): Promise<string> {
    const command = new GetObjectCommand({
      Bucket: this.bucket,
      Key: s3Key,
      // No ResponseContentDisposition - allows inline viewing
    });

    return await getSignedUrl(this.s3Client, command, { expiresIn });
  }

  /**
   * Download file from S3 and return as Buffer (for PDF generation)
   */
  async getFileBuffer(s3Key: string): Promise<Buffer> {
    try {
      const command = new GetObjectCommand({
        Bucket: this.bucket,
        Key: s3Key,
      });

      const response = await this.s3Client.send(command);
      
      if (!response.Body) {
        throw new Error('File not found or empty');
      }

      // Convert stream to buffer
      const chunks: Uint8Array[] = [];
      const stream = response.Body as NodeJS.ReadableStream;
      
      return new Promise((resolve, reject) => {
        stream.on('data', (chunk) => chunks.push(chunk));
        stream.on('end', () => resolve(Buffer.concat(chunks)));
        stream.on('error', reject);
      });
    } catch (error) {
      console.error('❌ S3 download error:', error);
      throw error;
    }
  }

  /**
   * Generate a presigned URL for secure file upload (direct from frontend)
   */
  async getSignedUploadUrl(
    s3Key: string, 
    contentType: string, 
    expiresIn: number = 300
  ): Promise<string> {
    const command = new PutObjectCommand({
      Bucket: this.bucket,
      Key: s3Key,
      ContentType: contentType,
    });

    return await getSignedUrl(this.s3Client, command, { expiresIn });
  }

  /**
   * Validate file type against allowed extensions
   */
  static validateFileType(filename: string, allowedTypes: string[] = [
    'pdf', 'doc', 'docx', 'txt', 'rtf',
    'jpg', 'jpeg', 'png', 'gif', 'bmp',
    'xls', 'xlsx', 'csv',
    'zip', 'rar'
  ]): boolean {
    const extension = filename.toLowerCase().split('.').pop();
    return extension ? allowedTypes.includes(extension) : false;
  }

  /**
   * Validate file size (max 10MB by default)
   */
  static validateFileSize(sizeInBytes: number, maxSizeMB: number = 10): boolean {
    const maxSizeBytes = maxSizeMB * 1024 * 1024;
    return sizeInBytes <= maxSizeBytes;
  }
}

// Create singleton instance with environment configuration
let awsStorageInstance: AWSStorageService | null = null;

// Determine S3 bucket based on environment
function getEnvironmentBucket(): string {
  const nodeEnv = process.env.NODE_ENV || 'development';
  
  switch (nodeEnv) {
    case 'production':
      // Production requires explicit AWS_S3_BUCKET_PROD (no fallback)
      const prodBucket = process.env.AWS_S3_BUCKET_PROD?.trim();
      if (!prodBucket) {
        throw new Error(
          'AWS_S3_BUCKET_PROD must be explicitly set in production environment. ' +
          'This prevents accidentally using development S3 bucket in production.'
        );
      }
      return prodBucket;
    case 'test':
      return process.env.AWS_S3_BUCKET_TEST?.trim() || process.env.AWS_S3_BUCKET?.trim() || 'medicaid-keeper-attachments-test';
    case 'development':
    default:
      return process.env.AWS_S3_BUCKET_DEV?.trim() || process.env.AWS_S3_BUCKET?.trim() || 'medicaid-keeper-attachments-dev';
  }
}

export function getAWSStorageService(): AWSStorageService | null {
  if (!awsStorageInstance) {
    const config = {
      bucket: getEnvironmentBucket().trim(),
      region: (process.env.AWS_REGION || 'us-east-2').split(' ').pop() || 'us-east-2',
      accessKeyId: process.env.AWS_ACCESS_KEY_ID || '',
      secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY || '',
    };

    if (!config.accessKeyId || !config.secretAccessKey) {
      console.log('⚠️ AWS credentials not configured. File upload functionality will be disabled.');
      console.log(`Environment: ${process.env.NODE_ENV || 'development'}`);
      console.log(`AWS_ACCESS_KEY_ID: ${config.accessKeyId ? '[SET]' : '[NOT SET]'}`);
      console.log(`AWS_SECRET_ACCESS_KEY: ${config.secretAccessKey ? '[SET]' : '[NOT SET]'}`);
      console.log(`AWS_REGION: ${config.region}`);
      console.log(`Bucket: ${config.bucket}`);
      console.log('Please ensure AWS credentials are properly configured in production environment.');
      return null;
    }

    try {
      awsStorageInstance = new AWSStorageService(config);
      const keyPrefix = config.accessKeyId.substring(0, 4) + '****';
      console.log(`🔧 AWS S3 service initialized - Environment: ${process.env.NODE_ENV || 'development'}, Bucket: ${config.bucket}, Region: ${config.region}, AccessKey: ${keyPrefix}`);
    } catch (error) {
      console.error('❌ Failed to initialize AWS S3 service:', error);
      return null;
    }
  }

  return awsStorageInstance;
}

export default AWSStorageService;