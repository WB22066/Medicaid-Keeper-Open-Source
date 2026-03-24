import type { Express } from 'express';
import type { IStorage } from '../storage';
import multer from 'multer';
import { getAWSStorageService } from '../aws-s3';
import { caseManagerStorage } from '../storage/case-manager-storage';

export function registerBatchImportRoutes(
  app: Express,
  storage: IStorage,
  requireStatePortalAccess: any,
  upload: multer.Multer
) {
  // ==================== Batch Import Routes ====================
  
  // Parse and preview spreadsheet file
  app.post("/api/batch-import/parse", requireStatePortalAccess, upload.single('file'), async (req, res) => {
    try {
      if (!req.file) {
        return res.status(400).json({ message: "No file uploaded" });
      }
      
      const fileType = req.file.mimetype.includes('csv') ? 'csv' : 'xlsx';
      const { parseSpreadsheet, suggestColumnMapping } = await import('../batch-import');
      
      const parseResult = parseSpreadsheet(req.file.buffer, fileType);
      const suggestedMapping = suggestColumnMapping(parseResult.headers);
      
      res.json({
        ...parseResult,
        suggestedMapping,
        fileName: req.file.originalname,
        fileType,
      });
    } catch (error: any) {
      console.error("Error parsing spreadsheet:", error);
      res.status(400).json({ message: error.message || "Failed to parse spreadsheet" });
    }
  });
  
  // Import activities from spreadsheet
  app.post("/api/batch-import/activities", requireStatePortalAccess, async (req, res) => {
    try {
      const { rows, columnMapping, fileName } = req.body;
      const user = (req as any).authenticatedUser;
      const jwtUser = (req as any).jwtUser;
      const currentUser = jwtUser || user;
      const stateFilter = (req as any).stateFilter;
      
      if (!rows || !columnMapping) {
        return res.status(400).json({ message: "Missing required fields: rows and columnMapping" });
      }
      
      const { importActivities, generateActivityImportReportCSV } = await import('../batch-import');
      const result = await importActivities(storage, rows, columnMapping, currentUser.id, stateFilter);
      
      // Trigger fraud detection for successfully imported activities
      if (result.successCount > 0 && result.importedActivityIds && result.importedActivityIds.length > 0) {
        try {
          console.log(`🔍 Queueing fraud detection for ${result.importedActivityIds.length} batch-imported activities`);
          
          // Create alert jobs for each imported activity
          for (const activityId of result.importedActivityIds) {
            await storage.createAlertJob({
              activityId,
              userId: currentUser.id,
            });
          }
          
          // Trigger async processing (fire-and-forget)
          fetch(`http://localhost:5000/api/alert-detection/process-now`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
          }).catch(err => console.error('Failed to trigger batch alert detection:', err));
          
          console.log(`✅ Fraud detection queued for ${result.importedActivityIds.length} batch-imported activities`);
        } catch (alertError) {
          console.error('⚠️ Failed to queue alert detection for batch import (non-fatal):', alertError);
        }
        
        // Trigger monthly alert analysis for each unique user/month combination
        try {
          console.log(`🔍 Triggering monthly alert analysis for batch-imported activities`);
          const { triggerMonthlyAlertAnalysis } = await import('../monthly-alert-trigger');
          
          // Get all imported activities to determine affected user/month combinations
          const affectedMonths = new Map<string, { userId: string; year: number; month: number }>();
          
          for (const activityId of result.importedActivityIds) {
            const activity = await storage.getActivityById(activityId);
            if (activity) {
              const activityDate = new Date(activity.activityStartDate);
              const year = activityDate.getFullYear();
              const month = activityDate.getMonth() + 1; // 1-12
              const key = `${activity.userId}-${year}-${month}`;
              
              if (!affectedMonths.has(key)) {
                affectedMonths.set(key, { userId: activity.userId, year, month });
              }
            }
          }
          
          // Trigger analysis for each unique user/month
          for (const { userId, year, month } of Array.from(affectedMonths.values())) {
            await triggerMonthlyAlertAnalysis(userId, year, month);
          }
          
          console.log(`✅ Monthly alert analysis triggered for ${affectedMonths.size} user/month combination(s)`);
        } catch (monthlyAlertError) {
          console.error('⚠️ Failed to trigger monthly alert analysis for batch import (non-fatal):', monthlyAlertError);
        }
      }
      
      // Generate comprehensive import report CSV for download (includes all rows with their status)
      let importReportCSV = null;
      let reportFileS3Key = null;
      
      if (result.importReport.length > 0) {
        importReportCSV = generateActivityImportReportCSV(result.importReport, Object.keys(columnMapping));
        
        // Upload report CSV to S3
        const awsStorage = getAWSStorageService();
        if (awsStorage) {
          const timestamp = Date.now();
          const s3Key = `batch-import-reports/${currentUser.id}/${timestamp}-${fileName.replace(/\.[^/.]+$/, '')}-report.csv`;
          const uploadResult = await awsStorage.uploadFile(
            Buffer.from(importReportCSV, 'utf-8'),
            'text/csv',
            s3Key
          );
          
          if (uploadResult.success) {
            reportFileS3Key = s3Key;
          }
        }
      }
      
      // Log the import
      if ('createBatchImportLog' in storage) {
        await storage.createBatchImportLog(currentUser.id, {
          importType: 'activities',
          fileName,
          fileType: 'xlsx',
          totalRows: result.totalRows,
          successCount: result.successCount,
          errorCount: result.errorCount,
          errorFileS3Key: reportFileS3Key,
        });
      }
      
      res.json({
        ...result,
        importReportCSV,
        reportFileS3Key,
      });
    } catch (error: any) {
      console.error("Error importing activities:", error);
      res.status(500).json({ 
        message: error.message || "Failed to import activities",
        stack: process.env.NODE_ENV === 'development' ? error.stack : undefined
      });
    }
  });
  
  // Import enrollees from spreadsheet
  app.post("/api/batch-import/enrollees", requireStatePortalAccess, async (req, res) => {
    try {
      const { rows, columnMapping, fileName } = req.body;
      const user = (req as any).authenticatedUser;
      const jwtUser = (req as any).jwtUser;
      const currentUser = jwtUser || user;
      const stateFilter = (req as any).stateFilter;
      
      if (!rows || !columnMapping) {
        return res.status(400).json({ message: "Missing required fields: rows and columnMapping" });
      }
      
      const { importEnrollees, generateImportReportCSV } = await import('../batch-import');
      const result = await importEnrollees(storage, rows, columnMapping, currentUser.id);
      
      // Generate comprehensive import report CSV for download
      let importReportCSV = null;
      let reportFileS3Key = null;
      
      if (result.importReport.length > 0) {
        importReportCSV = generateImportReportCSV(result.importReport, Object.keys(columnMapping));
        
        // Upload report CSV to S3
        const awsStorage = getAWSStorageService();
        if (awsStorage) {
          const timestamp = Date.now();
          const s3Key = `batch-import-reports/${currentUser.id}/${timestamp}-${fileName.replace(/\.[^/.]+$/, '')}-report.csv`;
          const uploadResult = await awsStorage.uploadFile(
            Buffer.from(importReportCSV, 'utf-8'),
            'text/csv',
            s3Key
          );
          
          if (uploadResult.success) {
            reportFileS3Key = s3Key;
          }
        }
      }
      
      // Log the import
      if ('createBatchImportLog' in storage) {
        await storage.createBatchImportLog(currentUser.id, {
          importType: 'enrollees',
          fileName,
          fileType: 'xlsx',
          totalRows: result.totalRows,
          successCount: result.successCount,
          errorCount: result.errorCount,
          errorFileS3Key: reportFileS3Key,
        });
      }
      
      res.json({
        ...result,
        importReportCSV,
        reportFileS3Key,
      });
    } catch (error: any) {
      console.error("Error importing enrollees:", error);
      res.status(500).json({ 
        message: error.message || "Failed to import enrollees",
        stack: process.env.NODE_ENV === 'development' ? error.stack : undefined
      });
    }
  });
  
  // Import exemptions from spreadsheet
  app.post("/api/batch-import/exemptions", requireStatePortalAccess, async (req, res) => {
    try {
      const { rows, columnMapping, fileName } = req.body;
      const user = (req as any).authenticatedUser;
      const jwtUser = (req as any).jwtUser;
      const currentUser = jwtUser || user;
      const stateFilter = (req as any).stateFilter;
      
      if (!rows || !columnMapping) {
        return res.status(400).json({ message: "Missing required fields: rows and columnMapping" });
      }
      
      const { importExemptions, generateExemptionImportReportCSV, sendExemptionImportEmails } = await import('../batch-import');
      const result = await importExemptions(storage, rows, columnMapping, currentUser.id, stateFilter);
      
      // Generate comprehensive import report CSV for download
      let importReportCSV = null;
      let reportFileS3Key = null;
      
      if (result.importReport.length > 0) {
        importReportCSV = generateExemptionImportReportCSV(result.importReport, Object.keys(columnMapping));
        
        // Upload report CSV to S3
        const awsStorage = getAWSStorageService();
        if (awsStorage) {
          const timestamp = Date.now();
          const s3Key = `batch-import-reports/${currentUser.id}/${timestamp}-${fileName.replace(/\.[^/.]+$/, '')}-report.csv`;
          const uploadResult = await awsStorage.uploadFile(
            Buffer.from(importReportCSV, 'utf-8'),
            'text/csv',
            s3Key
          );
          
          if (uploadResult.success) {
            reportFileS3Key = s3Key;
          }
        }
      }
      
      // Log the import
      if ('createBatchImportLog' in storage) {
        await storage.createBatchImportLog(currentUser.id, {
          importType: 'exemptions',
          fileName,
          fileType: 'xlsx',
          totalRows: result.totalRows,
          successCount: result.successCount,
          errorCount: result.errorCount,
          errorFileS3Key: reportFileS3Key,
        });
      }
      
      res.json({
        ...result,
        importReportCSV,
        reportFileS3Key,
      });
    } catch (error: any) {
      console.error("Error importing exemptions:", error);
      res.status(500).json({ 
        message: error.message || "Failed to import exemptions",
        stack: process.env.NODE_ENV === 'development' ? error.stack : undefined
      });
    }
  });
  
  // Save column mapping template for future use
  app.post("/api/batch-import/mappings", requireStatePortalAccess, async (req, res) => {
    try {
      const { name, importType, columnMapping } = req.body;
      const user = (req as any).authenticatedUser;
      const jwtUser = (req as any).jwtUser;
      const currentUser = jwtUser || user;
      
      if (!name || !importType || !columnMapping) {
        return res.status(400).json({ message: "Missing required fields: name, importType, columnMapping" });
      }
      
      if ('createBatchImportMapping' in storage) {
        const mapping = await storage.createBatchImportMapping(
          currentUser.id,
          name,
          importType,
          columnMapping
        );
        res.json(mapping);
      } else {
        res.status(501).json({ message: "Batch import mapping not supported in current storage mode" });
      }
    } catch (error: any) {
      console.error("Error saving column mapping:", error);
      res.status(500).json({ message: error.message || "Failed to save column mapping" });
    }
  });
  
  // Get user's saved column mapping templates
  app.get("/api/batch-import/mappings", requireStatePortalAccess, async (req, res) => {
    try {
      const user = (req as any).authenticatedUser;
      const jwtUser = (req as any).jwtUser;
      const currentUser = jwtUser || user;
      const { importType } = req.query;
      
      if ('getBatchImportMappings' in storage) {
        const mappings = await storage.getBatchImportMappings(
          currentUser.id,
          importType as string | undefined
        );
        res.json(mappings);
      } else {
        res.json([]);
      }
    } catch (error: any) {
      console.error("Error fetching column mappings:", error);
      res.status(500).json({ message: error.message || "Failed to fetch column mappings" });
    }
  });
  
  // Delete a saved column mapping template
  app.delete("/api/batch-import/mappings/:id", requireStatePortalAccess, async (req, res) => {
    try {
      const { id } = req.params;
      const user = (req as any).authenticatedUser;
      const jwtUser = (req as any).jwtUser;
      const currentUser = jwtUser || user;
      
      if ('deleteBatchImportMapping' in storage) {
        const deleted = await storage.deleteBatchImportMapping(id, currentUser.id);
        if (!deleted) {
          return res.status(404).json({ message: "Mapping not found or you don't have permission to delete it" });
        }
        res.json({ message: "Mapping deleted successfully" });
      } else {
        res.status(501).json({ message: "Batch import mapping not supported in current storage mode" });
      }
    } catch (error: any) {
      console.error("Error deleting column mapping:", error);
      res.status(500).json({ message: error.message || "Failed to delete column mapping" });
    }
  });
  
  // Get batch import history/logs
  app.get("/api/batch-import/logs", requireStatePortalAccess, async (req, res) => {
    try {
      const user = (req as any).authenticatedUser;
      const jwtUser = (req as any).jwtUser;
      const currentUser = jwtUser || user;
      const { importType } = req.query;
      
      if ('getBatchImportLogs' in storage) {
        const logs = await storage.getBatchImportLogs(
          currentUser.id,
          importType as string | undefined
        );
        res.json(logs);
      } else {
        res.json([]);
      }
    } catch (error: any) {
      console.error("Error fetching batch import logs:", error);
      res.status(500).json({ message: error.message || "Failed to fetch batch import logs" });
    }
  });
  
  // Delete batch import log
  app.delete("/api/batch-import/logs/:id", requireStatePortalAccess, async (req, res) => {
    try {
      const { id } = req.params;
      const user = (req as any).authenticatedUser;
      const jwtUser = (req as any).jwtUser;
      const currentUser = jwtUser || user;
      
      if ('getBatchImportLogs' in storage && 'deleteBatchImportLog' in storage) {
        const logs = await storage.getBatchImportLogs(currentUser.id);
        const log = logs.find((l: any) => l.id === id);
        
        if (!log) {
          return res.status(404).json({ message: "Log not found" });
        }
        
        // Delete report file from S3 if it exists
        if (log.reportFileKey) {
          const awsStorage = getAWSStorageService();
          if (awsStorage) {
            try {
              await awsStorage.deleteFile(log.reportFileKey);
            } catch (deleteError) {
              console.error(`Failed to delete report file ${log.reportFileKey}:`, deleteError);
              // Continue anyway - we still want to delete the log record
            }
          }
        }
        
        const deleted = await storage.deleteBatchImportLog(id, currentUser.id);
        
        if (!deleted) {
          return res.status(404).json({ message: "Log not found or you don't have permission to delete it" });
        }
        
        res.json({ message: "Log deleted successfully" });
      } else {
        res.status(501).json({ message: "Batch import logs not supported in current storage mode" });
      }
    } catch (error: any) {
      console.error("Error deleting batch import log:", error);
      res.status(500).json({ message: error.message || "Failed to delete batch import log" });
    }
  });
  
  // Get specific batch import log details by ID
  app.get("/api/batch-import/logs/:id", requireStatePortalAccess, async (req, res) => {
    try {
      const { id } = req.params;
      const user = (req as any).authenticatedUser;
      const jwtUser = (req as any).jwtUser;
      const currentUser = jwtUser || user;
      
      if ('getBatchImportLogs' in storage) {
        const logs = await storage.getBatchImportLogs(currentUser.id);
        const log = logs.find((l: any) => l.id === id);
        
        if (!log) {
          return res.status(404).json({ message: "Log not found" });
        }
        
        res.json(log);
      } else {
        res.status(404).json({ message: "Batch import logs not supported in current storage mode" });
      }
    } catch (error: any) {
      console.error("Error fetching batch import log:", error);
      res.status(500).json({ message: error.message || "Failed to fetch batch import log" });
    }
  });

  // ==================== Batch Import Job Queue Routes ====================

  // Create a new batch import job (queues for async processing)
  app.post("/api/batch-import/jobs", requireStatePortalAccess, upload.single('file'), async (req, res) => {
    try {
      if (!req.file) {
        return res.status(400).json({ message: "No file uploaded" });
      }
      
      const { importType, columnMapping } = req.body;
      const user = (req as any).authenticatedUser;
      const jwtUser = (req as any).jwtUser;
      const currentUser = jwtUser || user;
      const stateFilter = (req as any).stateFilter;
      
      if (!importType || !columnMapping) {
        return res.status(400).json({ message: "Missing required fields: importType, columnMapping" });
      }
      
      // Upload file to S3
      const awsStorage = getAWSStorageService();
      if (!awsStorage) {
        return res.status(503).json({ message: "File storage service not available" });
      }
      
      const fileName = req.file.originalname;
      const s3Key = `batch-imports/${importType}/${Date.now()}-${fileName}`;
      const uploadResult = await awsStorage.uploadFile(
        req.file.buffer,
        req.file.mimetype,
        s3Key
      );
      
      if (!uploadResult.success) {
        throw new Error("Failed to upload file to storage");
      }
      
      if ('createBatchJob' in storage) {
        const job = await storage.createBatchJob({
          importType,
          s3FileKey: s3Key,
          fileName,
          columnMapping: JSON.parse(columnMapping),
          performedByUserId: currentUser.id,
          assignedState: stateFilter || null,
        });
        res.json(job);
      } else {
        res.status(501).json({ message: "Batch job queue not supported in current storage mode" });
      }
    } catch (error: any) {
      console.error("Error creating batch job:", error);
      res.status(500).json({ message: error.message || "Failed to create batch job" });
    }
  });

  // Get batch job status
  app.get("/api/batch-import/jobs/:id", requireStatePortalAccess, async (req, res) => {
    try {
      const { id } = req.params;
      const user = (req as any).authenticatedUser;
      const jwtUser = (req as any).jwtUser;
      const currentUser = jwtUser || user;
      
      if ('getBatchJob' in storage) {
        const job = await storage.getBatchJob(id);
        
        if (!job) {
          return res.status(404).json({ message: "Job not found" });
        }
        
        // Check permissions
        const isOwner = job.userId === currentUser.id;
        const isAdmin = currentUser.userRole === 'admin';
        const currentUserState = await caseManagerStorage.getCaseManagerState(currentUser.id);
        const hasStateAccess = currentUser.userRole === 'state_portal' && 
                               currentUserState && 
                               job.assignedState === currentUserState;
        
        if (!isOwner && !isAdmin && !hasStateAccess) {
          return res.status(403).json({ message: "Access denied" });
        }
        
        res.json(job);
      } else {
        res.status(404).json({ message: "Job not found" });
      }
    } catch (error: any) {
      console.error("Error fetching batch job:", error);
      res.status(500).json({ message: error.message || "Failed to fetch batch job" });
    }
  });
  
  // Get user's batch jobs
  app.get("/api/batch-import/jobs", requireStatePortalAccess, async (req, res) => {
    try {
      const user = (req as any).authenticatedUser;
      const jwtUser = (req as any).jwtUser;
      const currentUser = jwtUser || user;
      
      if ('getUserBatchJobs' in storage) {
        const jobs = await storage.getUserBatchJobs(currentUser.id);
        res.json(jobs);
      } else {
        res.json([]);
      }
    } catch (error: any) {
      console.error("Error fetching batch jobs:", error);
      res.status(500).json({ message: error.message || "Failed to fetch batch jobs" });
    }
  });
  
  // Manual trigger to process batch jobs immediately
  app.post("/api/batch-import/process-now", requireStatePortalAccess, async (req, res) => {
    try {
      // Import the processBatchJobs function
      const { processBatchJobs } = await import('../scheduler');
      
      // Fire and forget - don't await
      processBatchJobs().catch(err => {
        console.error("Error in manual batch job processing:", err);
      });
      
      res.json({ message: "Batch job processing started" });
    } catch (error: any) {
      console.error("Error triggering batch job processing:", error);
      res.status(500).json({ message: error.message || "Failed to trigger batch job processing" });
    }
  });
  
  // Delete a batch import job
  app.delete("/api/batch-import/jobs/:id", requireStatePortalAccess, async (req, res) => {
    try {
      const { id } = req.params;
      const user = (req as any).authenticatedUser;
      const jwtUser = (req as any).jwtUser;
      const currentUser = jwtUser || user;
      
      if ('deleteBatchJob' in storage) {
        const deleted = await storage.deleteBatchJob(id, currentUser.id);
        
        if (!deleted) {
          return res.status(404).json({ message: "Job not found or you don't have permission to delete it" });
        }
        
        res.json({ message: "Batch job deleted successfully" });
      } else {
        res.status(501).json({ message: "Delete batch job not supported in current storage mode" });
      }
    } catch (error: any) {
      console.error("Error deleting batch job:", error);
      res.status(500).json({ message: error.message || "Failed to delete batch job" });
    }
  });
}
