import type { Express } from 'express';
import { processAlertJobs } from './alert-job-processor';

export function registerAlertDetectionRoutes(app: Express) {
  app.post('/api/alert-detection/process-now', async (req, res) => {
    try {
      console.log('[Alert Detection API] Process request received');
      
      // Fire and forget - start processing in background without blocking response
      processAlertJobs().catch(error => {
        console.error('[Alert Detection API] Background processing error:', error);
      });
      
      // Return immediately
      res.json({ 
        success: true, 
        message: 'Alert detection processing started in background' 
      });
      
    } catch (error) {
      console.error('[Alert Detection API] Error starting alert detection:', error);
      res.status(500).json({ 
        error: 'Failed to start alert detection processing' 
      });
    }
  });
}
