import { type Express, Request } from "express";
import type { IStorage } from "../storage";

export function registerDebugApiRoutes(
  app: Express,
  storage: IStorage,
  requireAuth: (req: Request, res: any, next: any) => Promise<void>,
  requireAdmin: (req: Request, res: any, next: any) => Promise<void>,
  requireStatePortalAccess: (req: Request, res: any, next: any) => Promise<void>
) {
  
  app.get('/api/health', async (req, res) => {
    try {
      const response = await fetch('https://ipapi.co/json');
      const ipInfo = await response.json();
      res.json({
        status: 'healthy',
        timestamp: new Date().toISOString(),
        environment: process.env.NODE_ENV || 'unknown',
        ip: ipInfo.ip,
        network: ipInfo.network,
        location: `${ipInfo.city}, ${ipInfo.region}`,
        provider: ipInfo.org
      });
    } catch (error) {
      res.json({
        status: 'healthy',
        timestamp: new Date().toISOString(),
        environment: process.env.NODE_ENV || 'unknown',
        ip: 'unknown',
        error: 'Could not fetch IP info'
      });
    }
  });

  app.get("/api/sms-test", async (req, res) => {
    try {
      const recentSms = await storage.getSmsMessages();
      const totalUsers = await storage.getAllUsers();
      
      res.status(200).json({ 
        status: "SMS endpoint working", 
        timestamp: new Date().toISOString(),
        environment: process.env.NODE_ENV || 'unknown',
        version: "v2.1-comprehensive-fix",
        nodeVersion: process.version,
        databaseConnected: !!process.env.DATABASE_URL,
        recentSmsCount: recentSms.length,
        totalUsers: totalUsers.length,
        lastSmsTimestamp: recentSms.length > 0 ? recentSms[recentSms.length - 1].createdAt : null
      });
    } catch (error) {
      res.status(500).json({
        status: "SMS endpoint error",
        error: error instanceof Error ? error.message : 'Unknown error',
        timestamp: new Date().toISOString(),
        environment: process.env.NODE_ENV || 'unknown'
      });
    }
  });

  app.get("/api/users-debug", async (req, res) => {
    try {
      const users = await storage.getAllUsers();
      const userSummary = users.map(u => ({
        id: u.id,
        username: u.username,
        cellNumber: u.cellNumber,
        firstName: u.firstName,
        lastName: u.lastName
      }));
      
      res.status(200).json({
        totalUsers: users.length,
        users: userSummary,
        environment: process.env.NODE_ENV || 'unknown',
        timestamp: new Date().toISOString()
      });
    } catch (error) {
      res.status(500).json({
        error: 'Failed to fetch users',
        message: error instanceof Error ? error.message : 'Unknown error',
        timestamp: new Date().toISOString()
      });
    }
  });

  app.post("/api/admin/trigger-status-update", requireAdmin, async (req, res) => {
    try {
      const { triggerManualUpdate } = await import('../scheduler');
      await triggerManualUpdate();
      
      res.json({ message: "Status update triggered successfully" });
    } catch (error: any) {
      console.error("Error triggering status update:", error);
      res.status(500).json({ message: error.message || "Failed to trigger status update" });
    }
  });

  app.post("/api/admin/trigger-redetermination-review", requireStatePortalAccess, async (req, res) => {
    try {
      const stateFilter = (req as any).stateFilter; // null for admins, state code for state portal users
      const { processRedeterminationReviews } = await import('../scheduler');
      
      // Trigger redetermination reviews with optional state filtering
      const result = await processRedeterminationReviews({ 
        skipDateCheck: true,
        state: stateFilter || undefined // Only filter by state if state portal user
      });
      
      const message = stateFilter 
        ? `Redetermination review triggered successfully for ${stateFilter} (${result.reviewsCreated} reviews created)`
        : `Redetermination review triggered successfully for all states (${result.reviewsCreated} reviews created)`;
      
      res.json({ 
        message,
        reviewsCreated: result.reviewsCreated,
        autoApprovedCount: result.autoApprovedCount,
        flaggedCount: result.flaggedCount
      });
    } catch (error: any) {
      console.error("Error triggering redetermination review:", error);
      res.status(500).json({ message: error.message || "Failed to trigger redetermination review" });
    }
  });

  app.post("/api/admin/s3-audit", requireAdmin, async (req, res) => {
    try {
      const { dryRun = true } = req.body;
      
      const { execSync } = await import('child_process');
      
      const command = dryRun 
        ? 'npx tsx server/scripts/audit-s3.ts --min-age-hours 24'
        : 'CONFIRM_CLEANUP=yes npx tsx server/scripts/audit-s3.ts --cleanup --no-dry-run --min-age-hours 24';
      
      console.log(`🔍 [Admin] Starting S3 audit (dry-run: ${dryRun})`);
      
      try {
        const output = execSync(command, { 
          encoding: 'utf8',
          timeout: 120000
        });
        
        const lines = output.split('\n');
        let totalS3Objects = 0;
        let orphanCount = 0;
        let brokenReferenceCount = 0;
        let deletedCount = 0;
        let executionTime = 0;
        
        for (const line of lines) {
          if (line.includes('Total S3 objects found:')) {
            totalS3Objects = parseInt(line.split(':')[1]?.trim() || '0');
          } else if (line.includes('Found') && line.includes('orphan S3 objects')) {
            const match = line.match(/Found (\d+) orphan/);
            if (match) orphanCount = parseInt(match[1]);
          } else if (line.includes('Found') && line.includes('broken database references')) {
            const match = line.match(/Found (\d+) broken/);
            if (match) brokenReferenceCount = parseInt(match[1]);
          } else if (line.includes('Deleted:') && line.includes('objects')) {
            const match = line.match(/Deleted:\s*(\d+)/);
            if (match) deletedCount = parseInt(match[1]);
          } else if (line.includes('Execution time:')) {
            const timeMatch = line.match(/(\d+\.?\d*)s/);
            if (timeMatch) {
              executionTime = parseFloat(timeMatch[1]) * 1000;
            }
          }
        }
        
        const result = {
          success: true,
          dryRun,
          totalS3Objects,
          orphanCount: dryRun ? orphanCount : 0,
          brokenReferenceCount,
          deletedCount: dryRun ? 0 : deletedCount,
          executionTimeMs: executionTime,
          output: output.slice(-2000)
        };
        
        console.log(`✅ [Admin] S3 audit completed:`, result);
        res.json(result);
        
      } catch (execError: any) {
        console.error('❌ [Admin] S3 audit script error:', execError);
        
        const errorOutput = execError.stdout || execError.message || 'Unknown error';
        const result = {
          success: false,
          error: errorOutput.slice(-1000),
          dryRun
        };
        
        res.status(500).json(result);
      }
      
    } catch (error: any) {
      console.error('❌ [Admin] S3 audit route error:', error);
      res.status(500).json({ 
        success: false,
        message: error.message || "Failed to run S3 audit" 
      });
    }
  });

  app.post("/api/admin/s3-cleanup", requireAdmin, async (req, res) => {
    try {
      const { execSync } = await import('child_process');
      
      const command = 'CONFIRM_CLEANUP=yes npx tsx server/scripts/audit-s3.ts --cleanup --no-dry-run --min-age-hours 24';
      
      console.log(`🧹 [Admin] Starting S3 cleanup`);
      
      try {
        const output = execSync(command, { 
          encoding: 'utf8',
          timeout: 180000
        });
        
        const lines = output.split('\n');
        let deletedCount = 0;
        let executionTime = 0;
        
        for (const line of lines) {
          if (line.includes('Deleted:') && line.includes('objects')) {
            deletedCount = parseInt(line.split(' ')[2] || '0');
          } else if (line.includes('Execution time:')) {
            const timeMatch = line.match(/(\d+\.?\d*)s/);
            if (timeMatch) {
              executionTime = parseFloat(timeMatch[1]) * 1000;
            }
          }
        }
        
        const result = {
          success: true,
          deletedCount,
          executionTimeMs: executionTime,
          output: output.slice(-2000)
        };
        
        console.log(`✅ [Admin] S3 cleanup completed: deleted ${deletedCount} files`);
        res.json(result);
        
      } catch (execError: any) {
        console.error('❌ [Admin] S3 cleanup script error:', execError);
        
        const errorOutput = execError.stdout || execError.message || 'Unknown error';
        const result = {
          success: false,
          error: errorOutput.slice(-1000),
        };
        
        res.status(500).json(result);
      }
      
    } catch (error: any) {
      console.error('❌ [Admin] S3 cleanup route error:', error);
      res.status(500).json({ 
        success: false,
        message: error.message || "Failed to run S3 cleanup" 
      });
    }
  });
}
