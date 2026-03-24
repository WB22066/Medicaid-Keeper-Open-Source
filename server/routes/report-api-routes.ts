import { type Express, Request, Response } from "express";
import type { IStorage } from "../storage";
import PDFDocument from "pdfkit";
import { getAWSStorageService } from "../aws-s3";

export function registerReportApiRoutes(
  app: Express,
  storage: IStorage,
  requireAuth: (req: Request, res: any, next: any) => Promise<void>
) {
  
  app.get("/api/reports/available-months", requireAuth, async (req: Request, res: Response) => {
    try {
      const availableMonths = await storage.getAvailableActivityMonths(req.session.userId!);
      res.json(availableMonths);
    } catch (error) {
      console.error("Error fetching available months:", error);
      res.status(500).json({ message: "Failed to fetch available months" });
    }
  });

  app.get("/api/reports/monthly/:year/:month", requireAuth, async (req: Request, res: Response) => {
    try {
      const year = parseInt(req.params.year);
      const month = parseInt(req.params.month);
      
      if (isNaN(year) || isNaN(month) || month < 1 || month > 12) {
        return res.status(400).json({ message: "Invalid year or month" });
      }

      const activities = await storage.getActivitiesByMonth(req.session.userId!, year, month);
      
      const activitiesWithAttachments = await Promise.all(
        activities.map(async (activity) => {
          try {
            const attachments = await storage.getAttachmentsByActivity(activity.id);
            console.log(`📄 PDF Debug - Activity ${activity.id}: Found ${attachments.length} total attachments`);
            
            const imageAttachments = attachments.filter(attachment => {
              const isImage = attachment.fileType && attachment.fileType.startsWith('image/');
              console.log(`📄 PDF Debug - Attachment ${attachment.originalName}: fileType=${attachment.fileType}, isImage=${isImage}`);
              return isImage;
            });
            
            console.log(`📄 PDF Debug - Activity ${activity.id}: ${imageAttachments.length} image attachments after filtering`);
            return { ...activity, imageAttachments };
          } catch (error) {
            console.error(`Error fetching attachments for activity ${activity.id}:`, error);
            return { ...activity, imageAttachments: [] };
          }
        })
      );
      
      const doc = new PDFDocument({ size: 'A4', margin: 40 });
      const monthNames = [
        "January", "February", "March", "April", "May", "June",
        "July", "August", "September", "October", "November", "December"
      ];
      
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="medicaid-report-${year}-${month + 1}.pdf"`);
      
      doc.pipe(res);
      
      doc.fontSize(20).text('Medicaid Activity Report', 50, 50);
      doc.fontSize(14).text(`${monthNames[month]} ${year}`, 50, 80);
      doc.moveDown();
      
      const totalHours = activities.reduce((sum, activity) => sum + parseFloat(activity.hours), 0);
      const activityCounts = activities.reduce((counts, activity) => {
        counts[activity.type] = (counts[activity.type] || 0) + 1;
        return counts;
      }, {} as Record<string, number>);
      
      doc.text(`Total Hours: ${totalHours}`, 50, 120);
      doc.text(`Total Activities: ${activities.length}`, 50, 140);
      doc.moveDown();
      
      doc.text('Activity Breakdown:', 50, 180);
      let yPos = 200;
      
      Object.entries(activityCounts).forEach(([type, count]) => {
        const typeLabel = type.replace('_', ' ').replace(/\b\w/g, l => l.toUpperCase());
        doc.text(`${typeLabel}: ${count} activities`, 70, yPos);
        yPos += 20;
      });
      
      yPos += 20;
      doc.text('Detailed Activity Log:', 50, yPos);
      yPos += 20;
      
      for (let index = 0; index < activitiesWithAttachments.length; index++) {
        const activity = activitiesWithAttachments[index];
        
        if (yPos > 650) {
          doc.addPage();
          yPos = 50;
        }
        
        const typeLabel = activity.type.replace('_', ' ').replace(/\b\w/g, l => l.toUpperCase());
        
        const startDate = new Date(activity.activityStartDate).toLocaleDateString();
        let dateStr = startDate;
        if (activity.activityEndDate) {
          const endDate = new Date(activity.activityEndDate).toLocaleDateString();
          dateStr = `${startDate} to ${endDate}`;
        }
        
        doc.fontSize(12).text(`${index + 1}. ${dateStr} - ${typeLabel} (${activity.hours} hrs)`, 50, yPos);
        yPos += 18;
        doc.fontSize(10).text(`   ${activity.description}`, 70, yPos);
        yPos += 15;
        
        if (activity.imageAttachments && activity.imageAttachments.length > 0) {
          doc.fontSize(9).text('   Attachments:', 70, yPos);
          yPos += 15;
          
          for (const attachment of activity.imageAttachments) {
            try {
              if (yPos > 500) {
                doc.addPage();
                yPos = 50;
              }
              
              const awsService = getAWSStorageService();
              if (!awsService) {
                console.log(`⚠️ Skipping image ${attachment.originalName} - AWS storage not configured`);
                doc.fontSize(8).text(`     ${attachment.originalName} (AWS storage not configured)`, 90, yPos);
                yPos += 15;
                continue;
              }
              const imageBuffer = await awsService.getFileBuffer(attachment.s3Key);
              
              const maxWidth = 200;
              const maxHeight = 150;
              
              doc.image(imageBuffer, 90, yPos, {
                fit: [maxWidth, maxHeight]
              });
              
              yPos += maxHeight + 10;
              doc.fontSize(8).text(`     ${attachment.originalName}`, 90, yPos);
              yPos += 15;
              
            } catch (imageError) {
              console.error(`Error adding image ${attachment.originalName} to PDF:`, imageError);
              doc.fontSize(8).text(`     ${attachment.originalName} (image could not be loaded)`, 90, yPos);
              yPos += 15;
            }
          }
        }
        
        yPos += 10;
      }
      
      doc.end();
    } catch (error) {
      res.status(500).json({ message: "Failed to generate report" });
    }
  });
}
