import { type Express, Request } from "express";
import { z } from "zod";
import { deleteRedeterminationReviewNoteSchema } from "@shared/schema";
import { type IStorage } from "../storage/interfaces";
import { getAWSStorageService } from "../aws-s3";
import { appConfig } from '../config/app-config';

const StatusUpdateSchema = z.object({
  status: z.enum(["pending", "in_progress", "awaiting_enrollee", "escalated", "completed"])
});

const OutcomeUpdateSchema = z.object({
  outcome: z.enum([
    "auto_approved", "approved", "flagged_for_action", "notice_sent",
    "suspended", "pending_appeal", "denied", "closed_no_response"
  ]),
  notes: z.string().trim().optional()
}).refine(({ outcome, notes }) => {
  const terminal = ["approved", "suspended", "pending_appeal", "denied", "closed_no_response"];
  return !terminal.includes(outcome) || (notes && notes.length > 0);
}, { message: "Notes required for terminal outcomes", path: ["notes"] });

export function setupRedeterminationRoutes(
  app: Express,
  storage: IStorage,
  requireAuth: any,
  requireAdmin: any,
  requireStatePortalAccess: any,
  upload: any
) {
  app.get("/api/redetermination-reviews/list", requireStatePortalAccess, async (req, res) => {
    try {
      const startTime = Date.now();
      const queryId = Math.random().toString(36).substring(7);
      
      const { search, status, outcome, sortBy, sortDirection, isFinal, dateFrom, dateTo, page, limit } = req.query;
      const stateFilter = (req as any).stateFilter;
      
      const pageNum = Math.max(1, Number(page) || 1);
      const rawLimit = Number(limit) || 50;
      const limitNum = Math.min(Math.max(1, rawLimit), 250);
      const offset = (pageNum - 1) * limitNum;
      
      console.log(`[REVIEWS-PAGINATION] ${queryId} - Request:`, {
        page: pageNum,
        limit: limitNum,
        offset,
        search,
        status,
        outcome,
        isFinal,
        dateFrom,
        dateTo,
        sortBy,
        sortDirection,
        stateFilter
      });
      
      const filters: any = {};
      if (search) filters.search = String(search);
      if (status) filters.status = String(status);
      if (outcome) filters.outcome = String(outcome);
      if (sortBy) filters.sortBy = String(sortBy);
      if (sortDirection) filters.sortDirection = String(sortDirection);
      if (isFinal) filters.isFinal = String(isFinal);
      if (dateFrom) filters.dateFrom = String(dateFrom);
      if (dateTo) filters.dateTo = String(dateTo);
      if (stateFilter) filters.medicaidState = stateFilter;
      
      filters.page = pageNum;
      filters.limit = limitNum;
      filters.offset = offset;
      
      const result = await storage.getRedeterminationReviewsList(filters);
      
      const executionMs = Date.now() - startTime;
      
      console.log(`[REVIEWS-PAGINATION] ${queryId} - Response:`, {
        totalRecords: result.total,
        pageRecords: result.reviews.length,
        page: pageNum,
        totalPages: result.totalPages,
        executionMs,
        note: 'Using Pattern A: Window function with COUNT(*) OVER() for true server-side pagination'
      });
      
      res.json({
        reviews: result.reviews,
        total: result.total,
        page: pageNum,
        limit: limitNum,
        totalPages: result.totalPages
      });
    } catch (error) {
      console.error("Error fetching redetermination reviews list:", error);
      res.status(500).json({ message: "Failed to fetch reviews list" });
    }
  });

  app.get("/api/redetermination-reviews/:id", requireAuth, async (req, res) => {
    try {
      const { id } = req.params;
      
      console.log(`🔍 DETAIL ROUTE HIT for ID: ${id}`);
      
      const currentUser = await storage.getUser(req.session.userId!);
      if (!currentUser?.isAdmin && 
          currentUser?.userRole !== 'admin' && 
          currentUser?.userRole !== 'state_portal' && 
          currentUser?.userRole !== 'case_worker') {
        return res.status(403).json({ message: "Access denied. Only administrators and case workers can view review details." });
      }

      const review = await storage.getRedeterminationReviewById(id);
      if (!review) {
        console.log(`❌ Review not found for id: ${id}`);
        return res.status(404).json({ message: "Review not found" });
      }

      console.log(`✅ Review loaded, userId field:`, review.userId);

      const enrollee = await storage.getUser(review.userId);
      if (!enrollee) {
        console.log(`❌ Enrollee not found for userId: ${review.userId}`);
        return res.status(404).json({ message: "Enrollee not found" });
      }

      console.log(`✅ Enrollee loaded: ${enrollee.firstName} ${enrollee.lastName}`);

      const reviewHistory = await storage.getRedeterminationReviewHistory(id);

      const activeExemptions = review.activeExemptions || [];

      const response = {
        id: review.id,
        userId: review.userId,
        reviewPeriodStart: review.reviewPeriodStart,
        reviewPeriodEnd: review.reviewPeriodEnd,
        nextReviewDue: review.nextReviewDue,
        reviewDate: review.reviewDate,
        reviewedBy: review.reviewedBy,
        complianceSummary: review.complianceSummary,
        compliancePercentage: review.compliancePercentage,
        compliantMonths: review.compliantMonths,
        eligibleMonths: review.eligibleMonths,
        activeExemptions: activeExemptions,
        stateId: review.stateId,
        reviewNotes: review.reviewNotes,
        createdAt: review.createdAt,
        updatedAt: review.updatedAt,
        completedAt: review.completedAt,
        user: {
          firstName: enrollee.firstName,
          lastName: enrollee.lastName,
          email: enrollee.email,
          medicaidId: enrollee.medicaidId
        },
        reviewHistory: reviewHistory.map((h: any) => ({
          id: h.id,
          changedAt: h.changedAt,
          changedByName: `${h.changedByFirstName || ''} ${h.changedByLastName || ''}`.trim() || 'System',
          previousStateId: h.previousStateId,
          newStateId: h.newStateId,
          changeNotes: h.changeNotes
        }))
      };

      console.log(`📋 Returning review for ${enrollee.firstName} ${enrollee.lastName}`);
      res.json(response);
    } catch (error) {
      console.error("Error fetching review:", error);
      res.status(500).json({ message: "Failed to fetch review" });
    }
  });

  app.get("/api/redetermination-reviews/user/:userId", requireAuth, async (req, res) => {
    try {
      const { userId } = req.params;
      
      console.log(`🔍 USER REVIEWS ROUTE HIT for userId: ${userId}`);
      
      const currentUser = await storage.getUser(req.session.userId!);
      if (userId !== req.session.userId && !currentUser?.isAdmin && currentUser?.userRole !== 'admin' && currentUser?.userRole !== 'state_portal' && currentUser?.userRole !== 'case_worker') {
        return res.status(403).json({ message: "Access denied" });
      }
      
      const reviews = await storage.getRedeterminationReviewsByUser(userId);
      res.json(reviews);
    } catch (error) {
      console.error("Error fetching redetermination reviews:", error);
      res.status(500).json({ message: "Failed to fetch redetermination reviews" });
    }
  });

  app.get("/api/redetermination-reviews/:reviewId/history", requireAuth, async (req, res) => {
    try {
      const { reviewId } = req.params;
      
      const review = await storage.getRedeterminationReviewById(reviewId);
      
      const currentUser = await storage.getUser(req.session.userId!);
      const isOwner = review?.userId === req.session.userId;
      const isAuthorized = currentUser?.isAdmin || currentUser?.userRole === 'admin' || 
                          currentUser?.userRole === 'state_portal' || currentUser?.userRole === 'case_worker';
      
      if (!isOwner && !isAuthorized) {
        return res.status(403).json({ message: "Access denied" });
      }
      
      if (!review) {
        return res.status(404).json({ message: "Review not found" });
      }
      
      const history = await storage.getRedeterminationReviewHistory(reviewId);
      res.json(history);
    } catch (error) {
      console.error("Error fetching redetermination review history:", error);
      res.status(500).json({ message: "Failed to fetch review history" });
    }
  });

  app.patch("/api/redetermination-reviews/:reviewId/status", requireAuth, async (req, res) => {
    try {
      const { reviewId } = req.params;
      const { status, outcome } = req.body;
      
      const currentUser = await storage.getUser(req.session.userId!);
      if (!currentUser?.isAdmin && currentUser?.userRole !== 'admin' && currentUser?.userRole !== 'state_portal' && currentUser?.userRole !== 'case_worker') {
        return res.status(403).json({ message: "Access denied" });
      }
      
      const review = await storage.getRedeterminationReviewById(reviewId);
      if (!review) {
        return res.status(404).json({ message: "Review not found" });
      }
      
      if (review.outcome === 'auto_approved') {
        return res.status(400).json({ message: "Auto-approved reviews cannot be modified" });
      }
      
      const allowedOutcomes = ['auto_approved', 'approved', 'flagged_for_action', 'notice_sent', 'suspended', 'pending_appeal', 'denied', 'closed_no_response'];
      if (outcome && !allowedOutcomes.includes(outcome)) {
        return res.status(400).json({ 
          message: "Invalid outcome value. Must be one of: " + allowedOutcomes.join(', ')
        });
      }
      
      const allowedStatuses = ['pending', 'in_progress', 'awaiting_enrollee', 'escalated', 'completed'];
      if (status && !allowedStatuses.includes(status)) {
        return res.status(400).json({ 
          message: "Invalid status value. Must be one of: " + allowedStatuses.join(', ')
        });
      }
      
      const terminalOutcomes = ['approved', 'denied', 'suspended', 'pending_appeal', 'closed_no_response'];
      const finalStatus = status || review.status;
      
      if (outcome && terminalOutcomes.includes(outcome) && finalStatus !== 'completed') {
        return res.status(400).json({ 
          message: "Terminal outcomes (approved, denied, suspended, pending_appeal, closed_no_response) can only be set when status is 'completed'. Current status: " + finalStatus
        });
      }
      
      const historyData: any = {
        reviewId: reviewId,
        changedBy: req.session.userId!,
      };
      
      if (status && status !== review.status) {
        historyData.previousStatus = review.status;
        historyData.newStatus = status;
      }
      
      if (outcome && outcome !== review.outcome) {
        historyData.previousOutcome = review.outcome;
        historyData.newOutcome = outcome;
      }
      
      if (historyData.previousStatus || historyData.previousOutcome) {
        await storage.createRedeterminationReviewHistory(historyData);
      }
      
      const updates: any = {
        reviewedBy: req.session.userId,
        reviewDate: new Date(),
      };
      
      if (status) updates.status = status;
      if (outcome) updates.outcome = outcome;
      
      const updatedReview = await storage.updateRedeterminationReview(reviewId, updates);
      res.json(updatedReview);
    } catch (error) {
      console.error("Error updating redetermination review status:", error);
      res.status(500).json({ message: "Failed to update review status" });
    }
  });

  app.get("/api/redetermination-states", requireStatePortalAccess, async (req, res) => {
    try {
      const stateFilter = (req as any).stateFilter;
      const canAccessAllStates = (req as any).canAccessAllStates;
      
      const medicaidState = canAccessAllStates ? 'DEFAULT' : stateFilter;
      const states = await storage.getRedeterminationStates(medicaidState);

      console.log(`📋 Fetched ${states.length} redetermination states for state: ${medicaidState || 'DEFAULT'}`);
      res.json(states);
    } catch (error) {
      console.error("Error fetching redetermination states:", error);
      res.status(500).json({ message: "Failed to fetch redetermination states" });
    }
  });

  app.post("/api/redetermination-states", requireAuth, async (req, res) => {
    try {
      const currentUser = await storage.getUser(req.session.userId!);
      if (!currentUser?.isAdmin && currentUser?.userRole !== 'admin' && currentUser?.userRole !== 'state_portal') {
        return res.status(403).json({ message: "Access denied. Only administrators can create redetermination states." });
      }

      const medicaidState = currentUser.medicaidState;
      if (!medicaidState) {
        return res.status(400).json({ message: "No state assigned to user" });
      }

      const { code, label, color, icon, sortOrder } = req.body;
      if (!code || !label || !color || !icon || sortOrder === undefined) {
        return res.status(400).json({ message: "Missing required fields: code, label, color, icon, sortOrder" });
      }

      const newState = await storage.createRedeterminationState({
        medicaidState,
        code,
        label,
        description: req.body.description || '',
        finalFlag: req.body.finalFlag || false,
        commentRequired: req.body.commentRequired || false,
        slaDays: req.body.slaDays || null,
        alertDaysBefore: req.body.alertDaysBefore || null,
        color,
        icon,
        sortOrder,
      });
      
      console.log(`📋 Created new state ${code} for ${medicaidState}`);
      res.status(201).json(newState);
    } catch (error: any) {
      console.error("Error creating redetermination state:", error);
      res.status(500).json({ message: error.message || "Failed to create redetermination state" });
    }
  });

  app.patch("/api/redetermination-states/:id", requireAuth, async (req, res) => {
    try {
      const { id } = req.params;
      
      const currentUser = await storage.getUser(req.session.userId!);
      if (!currentUser?.isAdmin && currentUser?.userRole !== 'admin' && currentUser?.userRole !== 'state_portal') {
        return res.status(403).json({ message: "Access denied. Only administrators can update redetermination states." });
      }

      const allowedUpdates = ['code', 'label', 'description', 'slaDays', 'alertDaysBefore', 'color', 'icon', 'active', 'commentRequired', 'finalFlag'];
      const updates: any = {};
      
      for (const key of Object.keys(req.body)) {
        if (allowedUpdates.includes(key)) {
          updates[key] = req.body[key];
        }
      }

      if (Object.keys(updates).length === 0) {
        return res.status(400).json({ message: "No valid updates provided" });
      }

      const updatedState = await storage.updateRedeterminationState(id, updates);
      
      console.log(`📋 State ${id} updated successfully:`, updates);
      res.json(updatedState);
    } catch (error: any) {
      console.error("Error updating redetermination state:", error);
      res.status(500).json({ message: error.message || "Failed to update redetermination state" });
    }
  });

  app.patch("/api/redetermination-states/:id/toggle", requireAuth, async (req, res) => {
    try {
      const { id } = req.params;
      const { active } = req.body;
      
      const currentUser = await storage.getUser(req.session.userId!);
      if (!currentUser?.isAdmin && currentUser?.userRole !== 'admin' && currentUser?.userRole !== 'state_portal') {
        return res.status(403).json({ message: "Access denied. Only administrators can toggle redetermination states." });
      }

      if (typeof active !== 'boolean') {
        return res.status(400).json({ message: "Invalid request: 'active' must be a boolean" });
      }

      const updatedState = await storage.updateRedeterminationState(id, { active });
      
      console.log(`📋 State ${id} toggled to active=${active}`);
      res.json(updatedState);
    } catch (error: any) {
      console.error("Error toggling redetermination state:", error);
      res.status(500).json({ message: error.message || "Failed to toggle redetermination state" });
    }
  });

  app.delete("/api/redetermination-states/:id", requireAuth, async (req, res) => {
    try {
      const { id } = req.params;
      
      const currentUser = await storage.getUser(req.session.userId!);
      if (!currentUser?.isAdmin && currentUser?.userRole !== 'admin' && currentUser?.userRole !== 'state_portal') {
        return res.status(403).json({ message: "Access denied. Only administrators can delete redetermination states." });
      }

      await storage.deleteRedeterminationState(id);
      
      console.log(`📋 State ${id} deleted successfully`);
      res.json({ message: "State deleted successfully" });
    } catch (error: any) {
      console.error("Error deleting redetermination state:", error);
      res.status(500).json({ message: error.message || "Failed to delete redetermination state" });
    }
  });

  app.post("/api/redetermination-states/reset", requireAuth, async (req, res) => {
    try {
      const currentUser = await storage.getUser(req.session.userId!);
      if (!currentUser?.isAdmin && currentUser?.userRole !== 'admin' && currentUser?.userRole !== 'state_portal') {
        return res.status(403).json({ message: "Access denied. Only administrators can reset redetermination states." });
      }

      const medicaidState = currentUser.medicaidState;
      if (!medicaidState) {
        return res.status(400).json({ message: "No state assigned to user" });
      }

      await storage.resetStateRedeterminationStatesToDefaults(medicaidState);
      
      console.log(`📋 States reset to defaults for ${medicaidState}`);
      res.json({ message: "States reset to defaults successfully" });
    } catch (error: any) {
      console.error("Error resetting redetermination states:", error);
      res.status(500).json({ message: error.message || "Failed to reset redetermination states" });
    }
  });

  app.post("/api/redetermination/recalculate", requireAuth, async (req, res) => {
    try {
      const currentUser = await storage.getUser(req.session.userId!);
      if (!currentUser?.isAdmin && currentUser?.userRole !== 'admin' && currentUser?.userRole !== 'state_portal') {
        return res.status(403).json({ message: "Access denied. Only administrators can recalculate reviews." });
      }

      const medicaidState = currentUser.medicaidState;
      if (!medicaidState) {
        return res.status(400).json({ message: "No state assigned to user" });
      }

      console.log(`📋 Redetermination recalculation requested by user ${currentUser.username} for state: ${medicaidState}`);
      
      const { processRedeterminationReviews } = await import('../scheduler');
      const result = await processRedeterminationReviews({ skipDateCheck: true, state: medicaidState });
      
      if (!result.success) {
        return res.status(400).json({ message: result.message || "Recalculation failed" });
      }
      
      res.json({ 
        message: "Redetermination reviews recalculated successfully", 
        state: medicaidState,
        ...result
      });
    } catch (error) {
      console.error("Error triggering redetermination recalculation:", error);
      res.status(500).json({ message: "Failed to trigger recalculation" });
    }
  });

  app.patch("/api/redetermination-reviews/:id/state", requireAuth, async (req, res) => {
    try {
      const { id } = req.params;
      
      const currentUser = await storage.getUser(req.session.userId!);
      if (!currentUser?.isAdmin && 
          currentUser?.userRole !== 'admin' && 
          currentUser?.userRole !== 'state_portal' && 
          currentUser?.userRole !== 'case_worker') {
        return res.status(403).json({ message: "Access denied. Only administrators and case workers can update review state." });
      }

      const { stateId, notes } = req.body;
      if (!stateId) {
        return res.status(400).json({ message: "stateId is required" });
      }

      const review = await storage.getRedeterminationReviewById(id);
      if (!review) {
        return res.status(404).json({ message: "Review not found" });
      }

      const targetState = await storage.getRedeterminationStateById(stateId);
      if (!targetState) {
        return res.status(400).json({ message: `Invalid state: ${stateId}` });
      }

      if (targetState.systemControlled) {
        return res.status(400).json({ 
          message: `Cannot manually set system-controlled state: ${targetState.label}. This state can only be set by batch jobs.`
        });
      }

      if (targetState.commentRequired && (!notes || notes.trim() === '')) {
        return res.status(400).json({ 
          message: `State "${targetState.label}" requires a comment explaining the change.`
        });
      }

      const previousStateId = review.stateId;
      const changedByName = `${currentUser.firstName} ${currentUser.lastName}`;
      
      const updates: any = { stateId: targetState.id };
      if (notes) updates.reviewNotes = notes;
      
      if (targetState.finalFlag) {
        updates.completedAt = new Date();
        updates.reviewDate = review.reviewDate || new Date();
        updates.reviewedBy = req.session.userId;
      }
      
      await storage.updateRedeterminationReview(id, updates);

      await storage.createRedeterminationReviewHistory({
        reviewId: id,
        changedBy: req.session.userId!,
        changedByName,
        previousStateId,
        newStateId: targetState.id,
        changeNotes: notes || `State changed to ${targetState.label}`
      });

      if (notes && notes.trim() !== '') {
        await storage.createRedeterminationReviewNote({
          reviewId: id,
          authorUserId: req.session.userId!,
          authorType: 'state_admin',
          noteText: notes,
          isInternal: false,
        });
        console.log(`📧 Created message for enrollee regarding state change to ${targetState.label}`);
        
        const enrollee = await storage.getUser(review.userId);
        if (enrollee?.email) {
          try {
            const { sendEmail } = await import('../sendgrid');
            await sendEmail({
              to: enrollee.email,
              subject: `Redetermination Review Update - ${targetState.label}`,
              text: `Hello ${enrollee.firstName},\n\nYour redetermination review has been updated to: ${targetState.label}\n\nMessage from case manager:\n${notes}\n\nPlease log in to your account to view more details.\n\nBest regards,\n${appConfig.name} Team`,
              html: `<p>Hello ${enrollee.firstName},</p><p>Your redetermination review has been updated to: <strong>${targetState.label}</strong></p><p><strong>Message from case manager:</strong><br>${notes.replace(/\n/g, '<br>')}</p><p>Please log in to your account to view more details.</p><p>Best regards,<br>${appConfig.name} Team</p>`
            });
            console.log(`📧 Email notification sent to ${enrollee.email}`);
          } catch (emailError) {
            console.error(`❌ Failed to send email notification:`, emailError);
          }
        }
      }

      console.log(`✅ State updated for review ${id}: ${previousStateId} → ${targetState.code} (${targetState.label})`);
      
      const updatedReview = await storage.getRedeterminationReviewById(id);
      res.json(updatedReview);
    } catch (error) {
      console.error("Error updating review state:", error);
      res.status(500).json({ message: "Failed to update review state" });
    }
  });

  app.patch("/api/redetermination-reviews/:id/status", requireAuth, async (req, res) => {
    try {
      const { id } = req.params;
      
      const currentUser = await storage.getUser(req.session.userId!);
      if (!currentUser?.isAdmin && 
          currentUser?.userRole !== 'admin' && 
          currentUser?.userRole !== 'state_portal' && 
          currentUser?.userRole !== 'case_worker') {
        return res.status(403).json({ message: "Access denied. Only administrators and case workers can update review status." });
      }

      const validationResult = StatusUpdateSchema.safeParse(req.body);
      if (!validationResult.success) {
        return res.status(400).json({ 
          message: "Invalid request", 
          errors: validationResult.error.errors 
        });
      }

      const { status } = validationResult.data;
      
      const review = await storage.getRedeterminationReviewById(id);
      if (!review) {
        return res.status(404).json({ message: "Review not found" });
      }

      const oldStatus = review.status;
      const changedByName = `${currentUser.firstName} ${currentUser.lastName}`;
      
      await storage.updateRedeterminationReview(id, { status });

      await storage.createRedeterminationReviewHistory({
        reviewId: id,
        changedBy: req.session.userId!,
        changedByName,
        previousStatus: oldStatus,
        newStatus: status,
        previousOutcome: review.outcome,
        newOutcome: review.outcome,
        changeNotes: `Status changed from ${oldStatus} to ${status}`
      });

      console.log(`✅ Phase 4: Status updated ${oldStatus} → ${status} for review ${id}`);
      
      const updatedReview = await storage.getRedeterminationReviewById(id);
      res.json(updatedReview);
    } catch (error) {
      console.error("Error updating status:", error);
      res.status(500).json({ message: "Failed to update status" });
    }
  });

  app.patch("/api/redetermination-reviews/:id/outcome", requireAuth, async (req, res) => {
    try {
      const { id } = req.params;
      
      const currentUser = await storage.getUser(req.session.userId!);
      if (!currentUser?.isAdmin && 
          currentUser?.userRole !== 'admin' && 
          currentUser?.userRole !== 'state_portal' && 
          currentUser?.userRole !== 'case_worker') {
        return res.status(403).json({ message: "Access denied. Only administrators and case workers can update review outcomes." });
      }

      const validationResult = OutcomeUpdateSchema.safeParse(req.body);
      if (!validationResult.success) {
        return res.status(400).json({ 
          message: "Invalid request", 
          errors: validationResult.error.errors 
        });
      }

      const { outcome, notes } = validationResult.data;
      
      const review = await storage.getRedeterminationReviewById(id);
      if (!review) {
        return res.status(404).json({ message: "Review not found" });
      }

      const terminalOutcomes = ["approved", "suspended", "pending_appeal", "denied", "closed_no_response"];
      const oldOutcome = review.outcome;
      const changedByName = `${currentUser.firstName} ${currentUser.lastName}`;

      const updateData: any = { outcome };
      
      if (terminalOutcomes.includes(outcome)) {
        const nowIso = new Date().toISOString();
        updateData.completedAt = nowIso;
        updateData.reviewDate = review.reviewDate ?? nowIso;
        updateData.reviewedBy = req.session.userId;
        if (notes) {
          updateData.reviewNotes = notes;
        }
        console.log(`🏁 Phase 4: Terminal outcome ${outcome} - setting completedAt and reviewDate`);
      }
      
      await storage.updateRedeterminationReview(id, updateData);

      await storage.createRedeterminationReviewHistory({
        reviewId: id,
        changedBy: req.session.userId!,
        changedByName,
        previousStatus: review.status,
        newStatus: review.status,
        previousOutcome: oldOutcome,
        newOutcome: outcome,
        changeNotes: notes || `Outcome changed from ${oldOutcome} to ${outcome}`
      });

      console.log(`✅ Phase 4: Outcome updated ${oldOutcome} → ${outcome} for review ${id}`);
      
      const updatedReview = await storage.getRedeterminationReviewById(id);
      res.json(updatedReview);
    } catch (error) {
      console.error("Error updating outcome:", error);
      res.status(500).json({ message: "Failed to update outcome" });
    }
  });

  app.get("/api/redetermination-review-notes/:reviewId", requireAuth, async (req, res) => {
    try {
      const { reviewId } = req.params;
      const notes = await storage.getRedeterminationReviewNotes(reviewId);
      
      const currentUser = await storage.getUser(req.session.userId!);
      const canSeeInternalNotes = currentUser?.isAdmin || currentUser?.userRole === 'admin' || currentUser?.userRole === 'state_portal' || currentUser?.userRole === 'case_worker';
      const filteredNotes = canSeeInternalNotes 
        ? notes 
        : notes.filter(note => !note.isInternal);
      
      res.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
      res.set('Pragma', 'no-cache');
      res.set('Expires', '0');
      res.json(filteredNotes);
    } catch (error) {
      console.error("Error fetching review notes:", error);
      res.status(500).json({ message: "Failed to fetch review notes" });
    }
  });

  app.post("/api/redetermination-review-notes", requireAuth, async (req, res) => {
    try {
      const { reviewId, noteText, isInternal } = req.body;
      
      if (!reviewId || !noteText) {
        return res.status(400).json({ message: "reviewId and noteText are required" });
      }
      
      const currentUser = await storage.getUser(req.session.userId!);
      if (!currentUser) {
        return res.status(401).json({ message: "Unauthorized" });
      }
      
      const isStaff = currentUser.isAdmin || currentUser.userRole === 'admin' || currentUser.userRole === 'state_portal' || currentUser.userRole === 'case_worker';
      const authorType = isStaff ? 'state_admin' : 'enrollee';
      
      const noteIsInternal = isInternal === true && isStaff;
      
      const note = await storage.createRedeterminationReviewNote({
        reviewId,
        authorUserId: req.session.userId!,
        authorType,
        noteText,
        isInternal: noteIsInternal,
      });
      
      res.json(note);
    } catch (error) {
      console.error("Error creating review note:", error);
      res.status(500).json({ message: "Failed to create note" });
    }
  });

  app.delete("/api/redetermination-review-notes/:id", requireAuth, async (req, res) => {
    try {
      const { id } = req.params;
      const userId = req.session.userId!;
      
      const validationResult = deleteRedeterminationReviewNoteSchema.safeParse(req.body);
      if (!validationResult.success) {
        return res.status(400).json({ 
          message: "Invalid request", 
          errors: validationResult.error.errors 
        });
      }
      
      const { reviewId } = validationResult.data;
      
      const notes = await storage.getRedeterminationReviewNotes(reviewId);
      const note = notes.find(n => n.id === id);
      
      if (!note) {
        return res.status(404).json({ message: "Note not found" });
      }
      
      const currentUser = await storage.getUser(userId);
      const isAdmin = currentUser?.isAdmin || currentUser?.userRole === 'admin' || currentUser?.userRole === 'state_portal' || currentUser?.userRole === 'case_worker';
      
      if (note.authorUserId !== userId && !isAdmin) {
        return res.status(403).json({ message: "You can only delete your own notes" });
      }
      
      // Prevent deletion of system-generated audit notes
      const isAuditNote = note.noteText?.includes(' deleted on ') || 
                          note.noteText?.includes('Attachment "') ||
                          note.noteText?.includes('Status changed from');
      if (isAuditNote) {
        return res.status(403).json({ message: "Audit notes cannot be deleted - they are part of the permanent record" });
      }
      
      await storage.deleteRedeterminationReviewNote(id);
      res.json({ success: true });
    } catch (error) {
      console.error("Error deleting review note:", error);
      res.status(500).json({ message: "Failed to delete note" });
    }
  });

  app.patch("/api/redetermination-review-notes/:noteId/mark-read", requireAuth, async (req, res) => {
    try {
      const { noteId } = req.params;
      const userId = req.session.userId!;
      
      const success = await storage.markRedeterminationReviewNoteAsRead(noteId, userId);
      
      if (!success) {
        return res.status(404).json({ message: "Note not found" });
      }
      
      res.json({ success: true });
    } catch (error) {
      console.error("Error marking review note as read:", error);
      res.status(500).json({ message: "Failed to mark note as read" });
    }
  });

  app.post("/api/redetermination-reviews/:reviewId/attachments", requireAuth, upload.single('file'), async (req, res) => {
    console.log('🟦 [SERVER] POST /api/redetermination-reviews/:reviewId/attachments - REQUEST RECEIVED');
    console.log('🟦 [SERVER] reviewId:', req.params.reviewId);
    console.log('🟦 [SERVER] userId:', req.session.userId);
    console.log('🟦 [SERVER] file:', req.file ? { name: req.file.originalname, size: req.file.size, mimetype: req.file.mimetype } : 'NO FILE');
    console.log('🟦 [SERVER] description:', req.body.description);
    
    try {
      const { reviewId } = req.params;
      const { description } = req.body;
      const userId = req.session.userId!;
      
      if (!req.file) {
        console.error('❌ [SERVER] No file in request');
        return res.status(400).json({ message: "No file uploaded" });
      }
      
      console.log('🟦 [SERVER] Getting review by ID:', reviewId);
      const review = await storage.getRedeterminationReviewById(reviewId);
      if (!review) {
        console.error('❌ [SERVER] Review not found:', reviewId);
        return res.status(404).json({ message: "Review not found" });
      }
      console.log('✅ [SERVER] Review found:', { id: review.id, userId: review.userId });
      
      const currentUser = await storage.getUser(userId);
      const isStaff = currentUser?.isAdmin || currentUser?.userRole === 'admin' || currentUser?.userRole === 'state_portal' || currentUser?.userRole === 'case_worker';
      
      if (!isStaff && review.userId !== userId) {
        return res.status(403).json({ message: "You can only upload attachments to your own reviews" });
      }
      
      const awsStorage = getAWSStorageService();
      if (!awsStorage) {
        return res.status(500).json({ 
          message: "File upload is currently unavailable. AWS storage is not configured." 
        });
      }
      
      const s3Key = awsStorage.generateS3Key(userId, `redetermination-${reviewId}`, req.file.originalname);
      
      const uploadResult = await awsStorage.uploadFile(
        req.file.buffer,
        req.file.mimetype,
        s3Key
      );

      if (!uploadResult.success) {
        console.error("S3 upload failed:", uploadResult.error);
        return res.status(500).json({ message: "File upload failed" });
      }
      
      const s3Bucket = (process.env.NODE_ENV === 'production' 
        ? (process.env.AWS_S3_BUCKET_PROD?.trim() || process.env.AWS_S3_BUCKET?.trim()) 
        : (process.env.AWS_S3_BUCKET_DEV?.trim() || process.env.AWS_S3_BUCKET?.trim())) 
        || 'medicaid-keeper-attachments';
      
      const attachment = await storage.createGenericAttachment({
        attachableType: 'redetermination_review',
        attachableId: reviewId,
        fileName: req.file.originalname,
        originalName: req.file.originalname,
        fileSize: req.file.size,
        fileType: req.file.mimetype,
        s3Key,
        s3Bucket,
        uploadedBy: userId,
        description: description || null,
      });
      
      res.json(attachment);
    } catch (error) {
      console.error("Error uploading attachment:", error);
      res.status(500).json({ message: "Failed to upload attachment" });
    }
  });
  
  app.get("/api/redetermination-reviews/:reviewId/attachments", requireAuth, async (req, res) => {
    try {
      const { reviewId } = req.params;
      
      const review = await storage.getRedeterminationReviewById(reviewId);
      if (!review) {
        return res.status(404).json({ message: "Review not found" });
      }
      
      const userId = req.session.userId!;
      const currentUser = await storage.getUser(userId);
      const isStaff = currentUser?.isAdmin || currentUser?.userRole === 'admin' || currentUser?.userRole === 'state_portal' || currentUser?.userRole === 'case_worker';
      
      if (!isStaff && review.userId !== userId) {
        return res.status(403).json({ message: "You can only view attachments on your own reviews" });
      }
      
      const attachments = await storage.getGenericAttachmentsByParent('redetermination_review', reviewId);
      res.json(attachments);
    } catch (error) {
      console.error("Error fetching attachments:", error);
      res.status(500).json({ message: "Failed to fetch attachments" });
    }
  });
}
