import type { Express, Request, Response, NextFunction } from "express";
import path from "path";
import fs from "fs";
import { getAWSStorageService } from "../aws-s3";
import { getAWSRegion } from "../document-parser";
import { appConfig } from '../config/app-config';

type AuthMiddleware = (req: Request, res: Response, next: NextFunction) => void;

export function registerUtilityRoutes(
  app: Express,
  auth: { requireAuth: AuthMiddleware; requireAdmin: AuthMiddleware }
): void {
  app.get('/api/app-info', (_req, res) => {
    res.json({
      name: appConfig.name,
      contactEmail: appConfig.contactEmail,
      activityEmail: appConfig.activityEmail,
      phoneNumber: appConfig.phoneNumber,
    });
  });

  app.get('/api/files/*', auth.requireAuth, (req, res) => {
    const requestedPath = req.params[0];
    const filePath = path.join(process.cwd(), requestedPath);

    const uploadsDir = path.join(process.cwd(), 'uploads');
    const resolvedPath = path.resolve(filePath);

    if (!resolvedPath.startsWith(uploadsDir)) {
      return res.status(403).json({ message: 'Access denied' });
    }

    try {
      if (!fs.existsSync(resolvedPath)) {
        return res.status(404).json({ message: 'File not found' });
      }

      res.sendFile(resolvedPath);
    } catch (error) {
      console.error('Error serving file:', error);
      res.status(500).json({ message: 'Error accessing file' });
    }
  });

  app.get("/api/aws-diagnostic", auth.requireAdmin, async (req, res) => {
    try {
      const awsService = getAWSStorageService();
      const activeBucket = awsService ? awsService.getBucket() : 'NOT AVAILABLE';

      const parsedTextractRegion = getAWSRegion();

      const diagnosticInfo = {
        environment: process.env.NODE_ENV || 'development',
        awsConfigured: awsService !== null,
        activeBucketName: activeBucket,
        credentials: {
          accessKeyId: process.env.AWS_ACCESS_KEY_ID ? `${process.env.AWS_ACCESS_KEY_ID.substring(0, 8)}...` : 'NOT SET',
          secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY ? 'SET (hidden)' : 'NOT SET',
        },
        regionConfiguration: {
          rawAWS_REGION: process.env.AWS_REGION || 'NOT SET',
          parsedRegionUsedByTextract: parsedTextractRegion,
          parsedRegionUsedByS3: parsedTextractRegion,
          explanation: 'Textract and S3 both parse AWS_REGION using .split(" ").pop() to extract region code'
        },
        bucketConfiguration: {
          AWS_S3_BUCKET: process.env.AWS_S3_BUCKET || 'NOT SET',
          AWS_S3_BUCKET_DEV: process.env.AWS_S3_BUCKET_DEV || 'NOT SET',
          AWS_S3_BUCKET_PROD: process.env.AWS_S3_BUCKET_PROD || 'NOT SET',
          activeBucket: activeBucket
        },
        textractConfig: {
          regionBeingUsed: parsedTextractRegion,
          s3BucketForDocuments: activeBucket,
          note: 'Textract must be in same region as S3 bucket for cross-region access'
        },
        timestamp: new Date().toISOString()
      };

      res.json(diagnosticInfo);
    } catch (error: any) {
      res.status(500).json({
        error: 'Diagnostic failed',
        message: error.message,
        timestamp: new Date().toISOString()
      });
    }
  });

}
