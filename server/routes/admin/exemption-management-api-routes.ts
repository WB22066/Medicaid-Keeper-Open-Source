import { type Express } from "express";
import type { IStorage } from "../../storage";
import { sendEmail, generateExemptionStatusEmail } from "../../sendgrid";
import { db } from "../../db";
import { sql } from "drizzle-orm";
import { getEnrolleeByUserId } from "../../storage/user-storage";

// Helper function to get user's enrollment date
async function getUserEnrollmentDate(storage: IStorage, userId: string): Promise<Date | null> {
  try {
    const enrollee = await getEnrolleeByUserId(userId);
    if (enrollee?.medicaidStartDate) {
      return new Date(enrollee.medicaidStartDate);
    }
    const user = await storage.getUser(userId);
    return user?.createdAt ? new Date(user.createdAt) : null;
  } catch (error) {
    console.error('Error getting user enrollment date:', error);
    return null;
  }
}

// Helper function to format date for error messages
function formatDate(date: Date): string {
  return date.toLocaleDateString('en-US', { month: 'numeric', day: 'numeric', year: 'numeric' });
}

export function setupExemptionManagementRoutes(
  app: Express,
  storage: IStorage,
  requireAdmin: (req: any, res: any, next: any) => Promise<void>,
  requireAdminOrStatePortal: (req: any, res: any, next: any) => Promise<void>
) {

  // GET all user exemptions
  app.get("/api/admin/all-exemptions", requireAdmin, async (req, res) => {
    try {
      const exemptions = await storage.getAllUserExemptions();
      res.json(exemptions);
    } catch (error) {
      console.error("Error fetching all user exemptions:", error);
      res.status(500).json({ message: "Failed to fetch exemptions" });
    }
  });

  // Update exemption status
  app.patch("/api/admin/exemptions/:id/status", requireAdminOrStatePortal, async (req, res) => {
    try {
      const { id } = req.params;
      const { status, denialReason, durationApprovedMonths, effectiveDate, expirationDate, isPermanent, waitingMessage, resetMessage } = req.body;
      
      // Get the exemption and user info before updating
      const exemption = await storage.getExemptionById(id);
      if (!exemption) {
        return res.status(404).json({ message: "Exemption not found" });
      }
      const user = await storage.getUser(exemption.userId);
      const admin = await storage.getUser(req.session.userId!);
      
      // Get the medicaid exemption type details for age-based auto-calculation
      const medicaidExemption = await storage.getMedicaidExemption(exemption.medicaidExemptionId);
      
      const updateData: Partial<any> = {
        status,
        reviewedBy: req.session.userId,
        reviewedDate: new Date(),
        lastModifiedBy: req.session.userId
      };

      if (status === "approved") {
        updateData.approvalDate = new Date();
        updateData.approverUserId = req.session.userId;
        if (durationApprovedMonths) updateData.durationApprovedMonths = durationApprovedMonths;
        
        // Validate effective date is not before user's enrollment date
        if (effectiveDate) {
          const proposedEffectiveDate = new Date(effectiveDate);
          const enrollmentDate = await getUserEnrollmentDate(storage, exemption.userId);
          
          if (enrollmentDate) {
            const enrollmentDay = new Date(enrollmentDate.getFullYear(), enrollmentDate.getMonth(), enrollmentDate.getDate());
            const effectiveDay = new Date(proposedEffectiveDate.getFullYear(), proposedEffectiveDate.getMonth(), proposedEffectiveDate.getDate());
            
            if (effectiveDay < enrollmentDay) {
              return res.status(400).json({
                message: `Exemption effective date (${formatDate(proposedEffectiveDate)}) cannot be before enrollment date (${formatDate(enrollmentDate)}). No activities or exemptions are allowed before enrollment.`
              });
            }
          }
          
          updateData.effectiveDate = proposedEffectiveDate;
        }
        
        // Auto-calculate expiration date based on defaultAgeForExemption
        if (medicaidExemption?.defaultAgeForExemption && user?.birthdate) {
          const dob = new Date(user.birthdate);
          const targetAge = medicaidExemption.defaultAgeForExemption;
          const expirationYear = dob.getFullYear() + targetAge;
          const autoExpiration = new Date(expirationYear, dob.getMonth(), dob.getDate());
          
          updateData.expirationDate = autoExpiration;
          updateData.isPermanent = false;
          console.log(`🎂 Auto-calculated expiration date for ${exemption.exemptionName}: expires on user's ${targetAge}th birthday (${autoExpiration.toISOString().split('T')[0]})`);
        } else {
          if (typeof isPermanent === 'boolean') {
            updateData.isPermanent = isPermanent;
            if (isPermanent) {
              updateData.expirationDate = null;
            } else if (expirationDate) {
              updateData.expirationDate = new Date(expirationDate);
            }
          } else if (expirationDate) {
            updateData.expirationDate = new Date(expirationDate);
          }
        }
      } else if (status === "denied") {
        if (denialReason) updateData.denialReason = denialReason;
      } else if (status === "waiting") {
        if (waitingMessage) updateData.waitingMessage = waitingMessage;
      } else if (status === "reset") {
        if (resetMessage) updateData.resetMessage = resetMessage;
        updateData.reviewedBy = null;
        updateData.reviewedDate = null;
        updateData.approvalDate = null;
        updateData.denialReason = null;
        updateData.waitingMessage = null;
        updateData.durationApprovedMonths = null;
        updateData.effectiveDate = null;
        updateData.expirationDate = null;
        updateData.isPermanent = false;
      }

      const updatedExemption = await storage.updateUserExemptionHistory(id, updateData);
      
      if (!updatedExemption) {
        return res.status(404).json({ message: "Failed to update exemption status" });
      }

      // Send email notification
      if (user && user.email && user.emailVerified) {
        try {
          const emailContent = generateExemptionStatusEmail(
            user.firstName,
            status,
            exemption.exemptionName || 'Medicaid Exemption',
            denialReason,
            updateData.expirationDate || undefined,
            admin?.firstName || 'Administrator'
          );
          
          await sendEmail({
            to: user.email,
            subject: emailContent.subject,
            html: emailContent.html,
            text: emailContent.text
          });
          
          console.log(`📧 Exemption status email sent to ${user.email} - Status: ${status}`);
        } catch (emailError) {
          console.error(`❌ Failed to send exemption status email to ${user.email}:`, emailError);
        }
      }
      
      // Update required hours history for tracking using compliance view
      try {
        const now = new Date();
        const currentYear = now.getFullYear();
        const currentMonth = now.getMonth() + 1;
        
        const complianceQuery = sql`
          SELECT required_hours, reason
          FROM monthly_compliance_history
          WHERE user_id = ${exemption.userId}
            AND year = ${currentYear}
            AND month = ${currentMonth}
          LIMIT 1
        `;
        const complianceResult = await db.execute(complianceQuery);
        const complianceData = complianceResult.rows[0] as any;
        
        const requiredHours = complianceData?.required_hours ? parseFloat(complianceData.required_hours) : 80;
        const reason = complianceData?.reason || `Exemption ${status} - standard requirement`;
        
        await storage.createRequiredHoursHistory({
          userId: exemption.userId,
          requiredHours: requiredHours,
          effectiveDate: new Date(),
          reason: `Exemption ${status}: ${reason}`
        });
      } catch (hoursError) {
        console.error("Error creating hours history:", hoursError);
      }
      
      res.json(updatedExemption);
    } catch (error) {
      console.error("Error updating exemption status:", error);
      res.status(500).json({ message: "Failed to update exemption status" });
    }
  });
}
