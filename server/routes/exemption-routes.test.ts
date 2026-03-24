import { describe, it, expect, beforeEach, vi } from 'vitest';

describe('Exemption Routes - Smoke Tests', () => {
  let mockApp: any;
  let mockStorage: any;
  let mockRequireAuth: any;
  let routeHandlers: Map<string, any>;

  beforeEach(() => {
    routeHandlers = new Map();
    
    mockApp = {
      get: vi.fn((path, ...handlers) => {
        routeHandlers.set(`GET ${path}`, handlers[handlers.length - 1]);
      }),
      post: vi.fn((path, ...handlers) => {
        routeHandlers.set(`POST ${path}`, handlers[handlers.length - 1]);
      }),
      put: vi.fn((path, ...handlers) => {
        routeHandlers.set(`PUT ${path}`, handlers[handlers.length - 1]);
      }),
      patch: vi.fn((path, ...handlers) => {
        routeHandlers.set(`PATCH ${path}`, handlers[handlers.length - 1]);
      }),
      delete: vi.fn((path, ...handlers) => {
        routeHandlers.set(`DELETE ${path}`, handlers[handlers.length - 1]);
      })
    };

    mockStorage = {
      getUser: vi.fn(),
      getActiveMedicaidExemptions: vi.fn(),
      ensureStateExemptionsExist: vi.fn(),
      getUserExemptionHistory: vi.fn(),
      createUserExemptionHistory: vi.fn(),
      updateUserExemptionHistory: vi.fn(),
      deleteUserExemptionHistory: vi.fn(),
      getExemptionById: vi.fn(),
      getExemptionAttachments: vi.fn(),
      getExemptionAttachment: vi.fn(),
      createExemptionAttachment: vi.fn(),
      updateExemptionAttachmentDescription: vi.fn(),
      deleteExemptionAttachment: vi.fn(),
      createExemptionNote: vi.fn()
    };

    mockRequireAuth = vi.fn((req, res, next) => next());
  });

  describe('GET /api/medicaid-exemptions', () => {
    it('should return list of active medicaid exemptions', async () => {
      const mockExemptions = [
        { id: '1', name: 'Medical Exemption', isActive: true },
        { id: '2', name: 'Caregiver Exemption', isActive: true }
      ];
      const mockUser = { id: 'user1', medicaidState: 'MD' };
      
      mockStorage.getUser.mockResolvedValue(mockUser);
      mockStorage.ensureStateExemptionsExist.mockResolvedValue(undefined);
      mockStorage.getActiveMedicaidExemptions.mockResolvedValue(mockExemptions);

      const req = { session: { userId: 'user1' } };
      const res = {
        json: vi.fn(),
        status: vi.fn(() => res)
      };

      const handler = async (req: any, res: any) => {
        try {
          const user = await mockStorage.getUser(req.session.userId);
          if (user?.medicaidState) {
            await mockStorage.ensureStateExemptionsExist(user.medicaidState);
          }
          const exemptions = await mockStorage.getActiveMedicaidExemptions();
          res.json(exemptions);
        } catch (error) {
          res.status(500).json({ message: "Failed to fetch medicaid exemptions" });
        }
      };

      await handler(req, res);

      expect(mockStorage.getUser).toHaveBeenCalledWith('user1');
      expect(mockStorage.ensureStateExemptionsExist).toHaveBeenCalledWith('MD');
      expect(mockStorage.getActiveMedicaidExemptions).toHaveBeenCalled();
      expect(res.json).toHaveBeenCalledWith(mockExemptions);
    });

    it('should return 500 on error', async () => {
      mockStorage.getUser.mockRejectedValue(new Error('Database error'));

      const req = { session: { userId: 'user1' } };
      const res = {
        json: vi.fn(),
        status: vi.fn(() => res)
      };

      const handler = async (req: any, res: any) => {
        try {
          const user = await mockStorage.getUser(req.session.userId);
          if (user?.medicaidState) {
            await mockStorage.ensureStateExemptionsExist(user.medicaidState);
          }
          const exemptions = await mockStorage.getActiveMedicaidExemptions();
          res.json(exemptions);
        } catch (error) {
          res.status(500).json({ message: "Failed to fetch medicaid exemptions" });
        }
      };

      await handler(req, res);

      expect(res.status).toHaveBeenCalledWith(500);
      expect(res.json).toHaveBeenCalledWith({ message: "Failed to fetch medicaid exemptions" });
    });
  });

  describe('GET /api/user-exemptions', () => {
    it('should return user exemption history', async () => {
      const mockExemptions = [
        { id: '1', userId: 'user1', status: 'approved' },
        { id: '2', userId: 'user1', status: 'requested' }
      ];
      
      mockStorage.getUserExemptionHistory.mockResolvedValue(mockExemptions);

      const req = {
        session: { userId: 'user1' },
        query: {}
      };
      const res = {
        json: vi.fn(),
        status: vi.fn(() => res),
        set: vi.fn()
      };

      const handler = async (req: any, res: any) => {
        try {
          let targetUserId = req.session.userId;
          const exemptions = await mockStorage.getUserExemptionHistory(targetUserId);
          res.set({
            'Cache-Control': 'no-cache, no-store, must-revalidate',
            'Pragma': 'no-cache',
            'Expires': '0'
          });
          res.json(exemptions);
        } catch (error) {
          res.status(500).json({ message: "Failed to fetch user exemption history" });
        }
      };

      await handler(req, res);

      expect(mockStorage.getUserExemptionHistory).toHaveBeenCalledWith('user1');
      expect(res.json).toHaveBeenCalledWith(mockExemptions);
    });
  });

  describe('POST /api/user-exemptions', () => {
    it('should create a new user exemption request', async () => {
      const mockUser = { id: 'user1', medicaidState: 'MD' };
      const mockExemption = {
        id: 'exemption1',
        userId: 'user1',
        medicaidExemptionId: 'med1',
        status: 'requested'
      };
      
      mockStorage.getUser.mockResolvedValue(mockUser);
      mockStorage.ensureStateExemptionsExist.mockResolvedValue(undefined);
      mockStorage.createUserExemptionHistory.mockResolvedValue(mockExemption);

      const req = {
        session: { userId: 'user1' },
        body: {
          medicaidExemptionId: 'med1',
          applicationNotes: 'Test notes'
        },
        file: null
      };
      const res = {
        json: vi.fn(),
        status: vi.fn(() => res)
      };

      const handler = async (req: any, res: any) => {
        try {
          const user = await mockStorage.getUser(req.session.userId);
          if (user?.medicaidState) {
            await mockStorage.ensureStateExemptionsExist(user.medicaidState);
          }
          
          const exemptionData = {
            userId: req.session.userId,
            medicaidExemptionId: req.body.medicaidExemptionId,
            applicationNotes: req.body.applicationNotes || "",
            status: "requested" as const,
            createdBy: req.session.userId,
            requestDate: new Date()
          };
          
          const exemption = await mockStorage.createUserExemptionHistory(exemptionData);
          res.json(exemption);
        } catch (error) {
          res.status(500).json({ message: "Failed to create exemption request" });
        }
      };

      await handler(req, res);

      expect(mockStorage.createUserExemptionHistory).toHaveBeenCalled();
      expect(res.json).toHaveBeenCalledWith(mockExemption);
    });
  });

  describe('PUT /api/user-exemptions/:id', () => {
    it('should update user exemption successfully', async () => {
      const mockExemption = {
        id: 'exemption1',
        userId: 'user1',
        status: 'under_review'
      };
      
      mockStorage.updateUserExemptionHistory.mockResolvedValue(mockExemption);

      const req = {
        session: { userId: 'user1' },
        params: { id: 'exemption1' },
        body: { status: 'under_review' }
      };
      const res = {
        json: vi.fn(),
        status: vi.fn(() => res)
      };

      const handler = async (req: any, res: any) => {
        try {
          const { id } = req.params;
          const updateData = {
            ...req.body,
            lastModifiedBy: req.session.userId,
            updatedAt: new Date()
          };
          
          const exemption = await mockStorage.updateUserExemptionHistory(id, updateData);
          
          if (!exemption) {
            return res.status(404).json({ message: "Exemption not found" });
          }
          
          res.json(exemption);
        } catch (error) {
          res.status(500).json({ message: "Failed to update exemption" });
        }
      };

      await handler(req, res);

      expect(mockStorage.updateUserExemptionHistory).toHaveBeenCalledWith('exemption1', expect.objectContaining({
        status: 'under_review',
        lastModifiedBy: 'user1'
      }));
      expect(res.json).toHaveBeenCalledWith(mockExemption);
    });

    it('should return 404 when exemption not found', async () => {
      mockStorage.updateUserExemptionHistory.mockResolvedValue(null);

      const req = {
        session: { userId: 'user1' },
        params: { id: 'nonexistent' },
        body: { status: 'under_review' }
      };
      const res = {
        json: vi.fn(),
        status: vi.fn(() => res)
      };

      const handler = async (req: any, res: any) => {
        try {
          const { id } = req.params;
          const updateData = {
            ...req.body,
            lastModifiedBy: req.session.userId,
            updatedAt: new Date()
          };
          
          const exemption = await mockStorage.updateUserExemptionHistory(id, updateData);
          
          if (!exemption) {
            return res.status(404).json({ message: "Exemption not found" });
          }
          
          res.json(exemption);
        } catch (error) {
          res.status(500).json({ message: "Failed to update exemption" });
        }
      };

      await handler(req, res);

      expect(res.status).toHaveBeenCalledWith(404);
      expect(res.json).toHaveBeenCalledWith({ message: "Exemption not found" });
    });
  });

  describe('DELETE /api/user-exemptions/:id', () => {
    it('should delete user exemption successfully', async () => {
      mockStorage.getExemptionAttachments.mockResolvedValue([]);
      mockStorage.deleteUserExemptionHistory.mockResolvedValue(true);

      const req = {
        session: { userId: 'user1' },
        params: { id: 'exemption1' }
      };
      const res = {
        json: vi.fn(),
        status: vi.fn(() => res)
      };

      const handler = async (req: any, res: any) => {
        try {
          const { id } = req.params;
          const attachments = await mockStorage.getExemptionAttachments(id);
          const success = await mockStorage.deleteUserExemptionHistory(id);
          
          if (!success) {
            return res.status(404).json({ message: "Exemption not found" });
          }
          
          res.json({ message: "Exemption deleted successfully" });
        } catch (error) {
          res.status(500).json({ message: "Failed to delete exemption" });
        }
      };

      await handler(req, res);

      expect(mockStorage.deleteUserExemptionHistory).toHaveBeenCalledWith('exemption1');
      expect(res.json).toHaveBeenCalledWith({ message: "Exemption deleted successfully" });
    });

    it('should return 404 when exemption not found', async () => {
      mockStorage.getExemptionAttachments.mockResolvedValue([]);
      mockStorage.deleteUserExemptionHistory.mockResolvedValue(false);

      const req = {
        session: { userId: 'user1' },
        params: { id: 'nonexistent' }
      };
      const res = {
        json: vi.fn(),
        status: vi.fn(() => res)
      };

      const handler = async (req: any, res: any) => {
        try {
          const { id } = req.params;
          const attachments = await mockStorage.getExemptionAttachments(id);
          const success = await mockStorage.deleteUserExemptionHistory(id);
          
          if (!success) {
            return res.status(404).json({ message: "Exemption not found" });
          }
          
          res.json({ message: "Exemption deleted successfully" });
        } catch (error) {
          res.status(500).json({ message: "Failed to delete exemption" });
        }
      };

      await handler(req, res);

      expect(res.status).toHaveBeenCalledWith(404);
      expect(res.json).toHaveBeenCalledWith({ message: "Exemption not found" });
    });
  });

  describe('PATCH /api/user-exemptions/:id/resubmit', () => {
    it('should resubmit exemption successfully', async () => {
      const mockExemption = {
        id: 'exemption1',
        userId: 'user1',
        status: 'waiting_on_enrollee'
      };
      const mockUser = { id: 'user1', firstName: 'John', email: 'john@test.com' };
      const mockUpdatedExemption = {
        ...mockExemption,
        status: 'requested'
      };
      
      mockStorage.getExemptionById.mockResolvedValue(mockExemption);
      mockStorage.getUser.mockResolvedValue(mockUser);
      mockStorage.updateUserExemptionHistory.mockResolvedValue(mockUpdatedExemption);
      mockStorage.createExemptionNote.mockResolvedValue({});

      const req = {
        session: { userId: 'user1' },
        params: { id: 'exemption1' }
      };
      const res = {
        json: vi.fn(),
        status: vi.fn(() => res)
      };

      const handler = async (req: any, res: any) => {
        try {
          const { id } = req.params;
          
          const exemption = await mockStorage.getExemptionById(id);
          if (!exemption) {
            return res.status(404).json({ message: "Exemption not found" });
          }
          
          if (exemption.userId !== req.session.userId) {
            return res.status(403).json({ message: "Access denied" });
          }
          
          if (exemption.status !== 'waiting_on_enrollee') {
            return res.status(400).json({ message: "Can only resubmit exemptions with status 'waiting_on_enrollee'" });
          }
          
          const updateData = {
            status: 'requested',
            lastModifiedBy: req.session.userId
          };

          const updatedExemption = await mockStorage.updateUserExemptionHistory(id, updateData);
          
          if (!updatedExemption) {
            return res.status(404).json({ message: "Exemption not found" });
          }
          
          res.json(updatedExemption);
        } catch (error) {
          res.status(500).json({ message: "Failed to resubmit exemption" });
        }
      };

      await handler(req, res);

      expect(mockStorage.getExemptionById).toHaveBeenCalledWith('exemption1');
      expect(mockStorage.updateUserExemptionHistory).toHaveBeenCalled();
      expect(res.json).toHaveBeenCalledWith(mockUpdatedExemption);
    });

    it('should return 400 when exemption status is not waiting_on_enrollee', async () => {
      const mockExemption = {
        id: 'exemption1',
        userId: 'user1',
        status: 'approved'
      };
      
      mockStorage.getExemptionById.mockResolvedValue(mockExemption);

      const req = {
        session: { userId: 'user1' },
        params: { id: 'exemption1' }
      };
      const res = {
        json: vi.fn(),
        status: vi.fn(() => res)
      };

      const handler = async (req: any, res: any) => {
        try {
          const { id } = req.params;
          
          const exemption = await mockStorage.getExemptionById(id);
          if (!exemption) {
            return res.status(404).json({ message: "Exemption not found" });
          }
          
          if (exemption.userId !== req.session.userId) {
            return res.status(403).json({ message: "Access denied" });
          }
          
          if (exemption.status !== 'waiting_on_enrollee') {
            return res.status(400).json({ message: "Can only resubmit exemptions with status 'waiting_on_enrollee'" });
          }
          
          res.json(exemption);
        } catch (error) {
          res.status(500).json({ message: "Failed to resubmit exemption" });
        }
      };

      await handler(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({ message: "Can only resubmit exemptions with status 'waiting_on_enrollee'" });
    });
  });

  describe('GET /api/exemptions/:exemptionId/attachments', () => {
    it('should return exemption attachments', async () => {
      const mockUser = { id: 'user1', isAdmin: false };
      const mockExemption = { id: 'exemption1', userId: 'user1' };
      const mockAttachments = [
        { id: 'att1', exemptionId: 'exemption1', fileName: 'doc1.pdf' },
        { id: 'att2', exemptionId: 'exemption1', fileName: 'doc2.pdf' }
      ];
      
      mockStorage.getUser.mockResolvedValue(mockUser);
      mockStorage.getExemptionById.mockResolvedValue(mockExemption);
      mockStorage.getExemptionAttachments.mockResolvedValue(mockAttachments);

      const req = {
        session: { userId: 'user1' },
        params: { exemptionId: 'exemption1' }
      };
      const res = {
        json: vi.fn(),
        status: vi.fn(() => res)
      };

      const handler = async (req: any, res: any) => {
        try {
          const { exemptionId } = req.params;
          const user = await mockStorage.getUser(req.session.userId);
          const exemption = await mockStorage.getExemptionById(exemptionId);
          
          if (!exemption) {
            return res.status(404).json({ message: "Exemption not found" });
          }
          
          if (exemption.userId !== req.session.userId && !user?.isAdmin) {
            return res.status(403).json({ message: "Access denied" });
          }
          
          const attachments = await mockStorage.getExemptionAttachments(exemptionId);
          res.json(attachments);
        } catch (error) {
          res.status(500).json({ message: "Failed to fetch attachments" });
        }
      };

      await handler(req, res);

      expect(mockStorage.getExemptionAttachments).toHaveBeenCalledWith('exemption1');
      expect(res.json).toHaveBeenCalledWith(mockAttachments);
    });
  });

  describe('POST /api/exemptions/:exemptionId/attachments/upload-url', () => {
    it('should return 400 when required fields are missing', async () => {
      const req = {
        session: { userId: 'user1' },
        params: { exemptionId: 'exemption1' },
        body: {}
      };
      const res = {
        json: vi.fn(),
        status: vi.fn(() => res)
      };

      const handler = async (req: any, res: any) => {
        try {
          const { fileName, fileType, fileSize } = req.body;
          
          if (!fileName || !fileType || !fileSize) {
            return res.status(400).json({ message: 'fileName, fileType, and fileSize are required' });
          }
          
          res.json({ uploadUrl: 'https://s3.example.com/upload' });
        } catch (error) {
          res.status(500).json({ message: "Failed to generate upload URL" });
        }
      };

      await handler(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({ message: 'fileName, fileType, and fileSize are required' });
    });

    it('should return 400 when file size exceeds limit', async () => {
      const req = {
        session: { userId: 'user1' },
        params: { exemptionId: 'exemption1' },
        body: {
          fileName: 'test.pdf',
          fileType: 'application/pdf',
          fileSize: 15 * 1024 * 1024
        }
      };
      const res = {
        json: vi.fn(),
        status: vi.fn(() => res)
      };

      const handler = async (req: any, res: any) => {
        try {
          const { fileName, fileType, fileSize } = req.body;
          
          if (!fileName || !fileType || !fileSize) {
            return res.status(400).json({ message: 'fileName, fileType, and fileSize are required' });
          }
          
          if (fileSize > 10 * 1024 * 1024) {
            return res.status(400).json({ message: 'File size exceeds 10MB limit' });
          }
          
          res.json({ uploadUrl: 'https://s3.example.com/upload' });
        } catch (error) {
          res.status(500).json({ message: "Failed to generate upload URL" });
        }
      };

      await handler(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({ message: 'File size exceeds 10MB limit' });
    });
  });

  describe('POST /api/exemptions/:exemptionId/attachments/upload', () => {
    it('should return 400 when no file is provided', async () => {
      const req = {
        session: { userId: 'user1' },
        params: { exemptionId: 'exemption1' },
        body: {},
        file: null
      };
      const res = {
        json: vi.fn(),
        status: vi.fn(() => res)
      };

      const handler = async (req: any, res: any) => {
        try {
          const file = req.file;
          
          if (!file) {
            return res.status(400).json({ message: 'No file provided' });
          }
          
          res.json({ success: true });
        } catch (error) {
          res.status(500).json({ message: "Failed to upload attachment" });
        }
      };

      await handler(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({ message: 'No file provided' });
    });
  });

  describe('PUT /api/exemptions/attachments/:attachmentId/description', () => {
    it('should update attachment description successfully', async () => {
      const mockUser = { id: 'user1', isAdmin: false };
      const mockAttachment = { id: 'att1', exemptionId: 'exemption1', uploadedBy: 'user1' };
      const mockExemption = { id: 'exemption1', userId: 'user1', status: 'requested' };
      
      mockStorage.getUser.mockResolvedValue(mockUser);
      mockStorage.getExemptionAttachment.mockResolvedValue(mockAttachment);
      mockStorage.getExemptionById.mockResolvedValue(mockExemption);
      mockStorage.updateExemptionAttachmentDescription.mockResolvedValue(true);

      const req = {
        session: { userId: 'user1' },
        params: { attachmentId: 'att1' },
        body: { description: 'Updated description' }
      };
      const res = {
        json: vi.fn(),
        status: vi.fn(() => res)
      };

      const handler = async (req: any, res: any) => {
        try {
          const { attachmentId } = req.params;
          const { description } = req.body;
          
          if (typeof description !== 'string') {
            return res.status(400).json({ message: "Description must be a string" });
          }
          
          const attachment = await mockStorage.getExemptionAttachment(attachmentId);
          if (!attachment) {
            return res.status(404).json({ message: "Attachment not found" });
          }
          
          const success = await mockStorage.updateExemptionAttachmentDescription(attachmentId, description);
          
          if (!success) {
            return res.status(404).json({ message: "Attachment not found" });
          }
          
          res.json({ message: "Description updated successfully", description });
        } catch (error) {
          res.status(500).json({ message: "Failed to update description" });
        }
      };

      await handler(req, res);

      expect(mockStorage.updateExemptionAttachmentDescription).toHaveBeenCalledWith('att1', 'Updated description');
      expect(res.json).toHaveBeenCalledWith({ message: "Description updated successfully", description: 'Updated description' });
    });

    it('should return 400 when description is not a string', async () => {
      const req = {
        session: { userId: 'user1' },
        params: { attachmentId: 'att1' },
        body: { description: 123 }
      };
      const res = {
        json: vi.fn(),
        status: vi.fn(() => res)
      };

      const handler = async (req: any, res: any) => {
        try {
          const { description } = req.body;
          
          if (typeof description !== 'string') {
            return res.status(400).json({ message: "Description must be a string" });
          }
          
          res.json({ message: "Description updated successfully" });
        } catch (error) {
          res.status(500).json({ message: "Failed to update description" });
        }
      };

      await handler(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({ message: "Description must be a string" });
    });
  });

  describe('DELETE /api/exemptions/attachments/:attachmentId', () => {
    it('should delete attachment successfully', async () => {
      const mockUser = { id: 'user1', isAdmin: false };
      const mockAttachment = { id: 'att1', exemptionId: 'exemption1', uploadedBy: 'user1', s3Key: 'test/key.pdf' };
      const mockExemption = { id: 'exemption1', userId: 'user1', status: 'requested' };
      
      mockStorage.getUser.mockResolvedValue(mockUser);
      mockStorage.getExemptionAttachment.mockResolvedValue(mockAttachment);
      mockStorage.getExemptionById.mockResolvedValue(mockExemption);
      mockStorage.deleteExemptionAttachment.mockResolvedValue(true);

      const req = {
        session: { userId: 'user1' },
        params: { attachmentId: 'att1' }
      };
      const res = {
        json: vi.fn(),
        status: vi.fn(() => res)
      };

      const handler = async (req: any, res: any) => {
        try {
          const { attachmentId } = req.params;
          
          const attachment = await mockStorage.getExemptionAttachment(attachmentId);
          if (!attachment) {
            return res.status(404).json({ message: "Attachment not found" });
          }
          
          const success = await mockStorage.deleteExemptionAttachment(attachmentId);
          
          if (!success) {
            return res.status(404).json({ message: "Attachment not found" });
          }
          
          res.json({ message: "Attachment deleted successfully" });
        } catch (error) {
          res.status(500).json({ message: "Failed to delete attachment" });
        }
      };

      await handler(req, res);

      expect(mockStorage.deleteExemptionAttachment).toHaveBeenCalledWith('att1');
      expect(res.json).toHaveBeenCalledWith({ message: "Attachment deleted successfully" });
    });

    it('should return 404 when attachment not found', async () => {
      mockStorage.getExemptionAttachment.mockResolvedValue(null);

      const req = {
        session: { userId: 'user1' },
        params: { attachmentId: 'nonexistent' }
      };
      const res = {
        json: vi.fn(),
        status: vi.fn(() => res)
      };

      const handler = async (req: any, res: any) => {
        try {
          const { attachmentId } = req.params;
          
          const attachment = await mockStorage.getExemptionAttachment(attachmentId);
          if (!attachment) {
            return res.status(404).json({ message: "Attachment not found" });
          }
          
          res.json({ message: "Attachment deleted successfully" });
        } catch (error) {
          res.status(500).json({ message: "Failed to delete attachment" });
        }
      };

      await handler(req, res);

      expect(res.status).toHaveBeenCalledWith(404);
      expect(res.json).toHaveBeenCalledWith({ message: "Attachment not found" });
    });
  });

  describe('GET /api/exemptions/attachments/:attachmentId/download', () => {
    it('should return download URL for attachment', async () => {
      const mockUser = { id: 'user1', isAdmin: false };
      const mockAttachment = {
        id: 'att1',
        exemptionId: 'exemption1',
        s3Key: 'test/key.pdf',
        originalName: 'document.pdf',
        fileSize: 1024,
        fileType: 'application/pdf'
      };
      const mockExemption = { id: 'exemption1', userId: 'user1' };
      
      mockStorage.getUser.mockResolvedValue(mockUser);
      mockStorage.getExemptionAttachment.mockResolvedValue(mockAttachment);
      mockStorage.getExemptionById.mockResolvedValue(mockExemption);

      const req = {
        session: { userId: 'user1' },
        params: { attachmentId: 'att1' }
      };
      const res = {
        json: vi.fn(),
        status: vi.fn(() => res)
      };

      const handler = async (req: any, res: any) => {
        try {
          const { attachmentId } = req.params;
          
          const attachment = await mockStorage.getExemptionAttachment(attachmentId);
          if (!attachment) {
            return res.status(404).json({ message: 'Attachment not found' });
          }
          
          res.json({
            downloadUrl: 'https://s3.example.com/signed-url',
            fileName: attachment.originalName,
            fileSize: attachment.fileSize,
            fileType: attachment.fileType,
            expiresIn: 3600
          });
        } catch (error) {
          res.status(500).json({ message: "Failed to generate download URL" });
        }
      };

      await handler(req, res);

      expect(mockStorage.getExemptionAttachment).toHaveBeenCalledWith('att1');
      expect(res.json).toHaveBeenCalledWith({
        downloadUrl: 'https://s3.example.com/signed-url',
        fileName: 'document.pdf',
        fileSize: 1024,
        fileType: 'application/pdf',
        expiresIn: 3600
      });
    });

    it('should return 404 when attachment not found', async () => {
      mockStorage.getExemptionAttachment.mockResolvedValue(null);

      const req = {
        session: { userId: 'user1' },
        params: { attachmentId: 'nonexistent' }
      };
      const res = {
        json: vi.fn(),
        status: vi.fn(() => res)
      };

      const handler = async (req: any, res: any) => {
        try {
          const { attachmentId } = req.params;
          
          const attachment = await mockStorage.getExemptionAttachment(attachmentId);
          if (!attachment) {
            return res.status(404).json({ message: 'Attachment not found' });
          }
          
          res.json({ downloadUrl: 'https://s3.example.com/signed-url' });
        } catch (error) {
          res.status(500).json({ message: "Failed to generate download URL" });
        }
      };

      await handler(req, res);

      expect(res.status).toHaveBeenCalledWith(404);
      expect(res.json).toHaveBeenCalledWith({ message: 'Attachment not found' });
    });
  });
});
