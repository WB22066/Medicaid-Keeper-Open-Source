import { type Express, Request } from "express";
import { z } from "zod";
import { insertExemptionNoteSchema } from "@shared/schema";
import { type IStorage } from "../storage/interfaces";
import { sendEmail, generateExemptionNoteEmail } from "../sendgrid";

export function setupExemptionNotesRoutes(
  app: Express,
  storage: IStorage,
  requireAuth: any
) {
  app.get("/api/exemption-notes/:exemptionId", requireAuth, async (req: Request, res: any) => {
    try {
      const { exemptionId } = req.params;
      const notes = await storage.getExemptionNotes(exemptionId);
      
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
      console.error("Error fetching exemption notes:", error);
      res.status(500).json({ message: "Failed to fetch exemption notes" });
    }
  });

  app.post("/api/exemption-notes", requireAuth, async (req: Request, res: any) => {
    try {
      console.log("📝 Raw request body:", JSON.stringify(req.body));
      const validatedData = insertExemptionNoteSchema.parse(req.body);
      console.log("✅ Validated data:", JSON.stringify(validatedData));
      
      const currentUser = await storage.getUser(req.session.userId!);
      const isStaffUser = currentUser?.isAdmin || currentUser?.userRole === 'admin' || currentUser?.userRole === 'state_portal' || currentUser?.userRole === 'case_worker';
      
      if (!isStaffUser && validatedData.exemptionId) {
        const exemption = await storage.getExemptionById(validatedData.exemptionId);
        if (exemption && (exemption.status === 'approved' || exemption.status === 'denied')) {
          return res.status(403).json({ message: 'Cannot add notes to approved or denied exemptions' });
        }
      }
      
      const noteData = {
        ...validatedData,
        authorUserId: req.session.userId!,
        authorType: (currentUser?.isAdmin || currentUser?.userRole === 'admin' || currentUser?.userRole === 'state_portal' || currentUser?.userRole === 'case_worker') ? "state_admin" as const : "enrollee" as const,
      };
      const note = await storage.createExemptionNote(noteData as any);
      
      const author = await storage.getUser(req.session.userId!);
      if (author?.isAdmin && validatedData.exemptionId && !validatedData.isInternal) {
        try {
          const exemption = await storage.getExemptionById(validatedData.exemptionId);
          if (exemption) {
            const user = await storage.getUser(exemption.userId);
            
            if (user && user.email && user.emailVerified) {
              const emailContent = generateExemptionNoteEmail(
                user.firstName, 
                exemption.exemptionName || 'Your exemption', 
                validatedData.noteText, 
                author.firstName || 'Admin'
              );
              
              await sendEmail({
                to: user.email,
                subject: emailContent.subject,
                html: emailContent.html,
                text: emailContent.text
              });
              
              console.log(`📧 Exemption note email sent to ${user.email}`);
            } else {
              console.log(`⚠️ No verified email for user ${exemption.userId || 'unknown'}`);
            }
          } else {
            console.log(`⚠️ Exemption ${validatedData.exemptionId} not found`);
          }
        } catch (emailError) {
          console.error(`❌ Failed to send exemption note email:`, emailError);
        }
      }
      
      res.status(201).json(note);
    } catch (error) {
      console.error("Error creating exemption note:", error);
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: "Validation error", errors: error.errors });
      }
      res.status(500).json({ message: "Failed to create exemption note" });
    }
  });

  app.patch("/api/exemption-notes/:id", requireAuth, async (req: Request, res: any) => {
    try {
      const { id } = req.params;
      const validatedData = insertExemptionNoteSchema.partial().parse(req.body);
      const note = await storage.updateExemptionNote(id, validatedData);
      
      if (!note) {
        return res.status(404).json({ message: "Exemption note not found" });
      }
      
      res.json(note);
    } catch (error) {
      console.error("Error updating exemption note:", error);
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: "Validation error", errors: error.errors });
      }
      res.status(500).json({ message: "Failed to update exemption note" });
    }
  });

  app.delete("/api/exemption-notes/:id", requireAuth, async (req: Request, res: any) => {
    try {
      const { id } = req.params;
      const userId = req.session.userId!;
      
      const note = await storage.getExemptionNoteById(id);
      if (!note) {
        return res.status(404).json({ message: "Exemption note not found" });
      }
      
      const user = await storage.getUser(userId);
      const isStaffUser = user?.isAdmin || user?.userRole === 'admin' || user?.userRole === 'state_portal' || user?.userRole === 'case_worker';
      
      const isAuthor = note.authorUserId === userId;
      const isStaffDeletingInternal = isStaffUser && note.isInternal;
      
      // Prevent deletion of system-generated audit notes
      const isAuditNote = note.noteText?.includes(' deleted on ') || 
                          note.noteText?.includes('Attachment "') ||
                          note.noteText?.includes('Status changed from');
      if (isAuditNote) {
        return res.status(403).json({ message: "Audit notes cannot be deleted - they are part of the permanent record" });
      }
      
      if (!isAuthor && !isStaffDeletingInternal) {
        return res.status(403).json({ message: "Access denied - you can only delete notes you created or internal notes if you're a staff member" });
      }
      
      if (!isStaffUser && note.exemptionId) {
        const exemption = await storage.getExemptionById(note.exemptionId);
        if (exemption && (exemption.status === 'approved' || exemption.status === 'denied')) {
          return res.status(403).json({ message: 'Cannot delete notes from approved or denied exemptions' });
        }
      }
      
      const success = await storage.deleteExemptionNote(id);
      
      if (!success) {
        return res.status(500).json({ message: "Failed to delete exemption note" });
      }
      
      console.log(`✅ Note deleted successfully:`, { noteId: id, authorUserId: note.authorUserId });
      res.json({ message: "Exemption note deleted successfully" });
    } catch (error) {
      console.error("Error deleting exemption note:", error);
      res.status(500).json({ message: "Failed to delete exemption note" });
    }
  });

  app.patch("/api/exemption-notes/:noteId/mark-read", requireAuth, async (req: Request, res: any) => {
    try {
      const { noteId } = req.params;
      const userId = req.session.userId!;
      
      const success = await storage.markExemptionNoteAsRead(noteId, userId);
      
      if (!success) {
        return res.status(404).json({ message: "Note not found" });
      }
      
      res.json({ success: true });
    } catch (error) {
      console.error("Error marking exemption note as read:", error);
      res.status(500).json({ message: "Failed to mark note as read" });
    }
  });
}
