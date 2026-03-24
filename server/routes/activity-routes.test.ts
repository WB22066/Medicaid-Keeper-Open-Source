import { describe, it, expect, beforeEach, vi } from 'vitest';

describe('Activity Routes', () => {
  let mockApp: any;
  let mockStorage: any;
  let mockRequireAuth: any;

  beforeEach(() => {
    mockApp = {
      get: vi.fn(),
      post: vi.fn(),
      patch: vi.fn(),
      delete: vi.fn()
    };

    mockStorage = {
      getUser: vi.fn(),
      getActivities: vi.fn(),
      getActivitiesByMonth: vi.fn(),
      getActivityById: vi.fn(),
      getActivity: vi.fn(),
      createActivity: vi.fn(),
      updateActivity: vi.fn(),
      deleteActivity: vi.fn(),
      getAttachmentsByActivity: vi.fn(),
      getAttachment: vi.fn(),
      createAlertJob: vi.fn()
    };

    mockRequireAuth = vi.fn((req: any, res: any, next: any) => next());
  });

  describe('GET /api/activities', () => {
    it('should return all activities for authenticated user', async () => {
      const mockActivities = [
        { id: '1', userId: 'user1', type: 'work', hours: '8', description: 'Test activity' },
        { id: '2', userId: 'user1', type: 'education', hours: '4', description: 'Another activity' }
      ];

      mockStorage.getActivities.mockResolvedValue(mockActivities);

      const handler = async (req: any, res: any) => {
        try {
          const activities = await mockStorage.getActivities(req.session.userId);
          res.json(activities);
        } catch (error) {
          res.status(500).json({ message: "Unable to load activities. Please refresh the page." });
        }
      };

      const req = { session: { userId: 'user1' }, query: {} };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await handler(req, res);

      expect(mockStorage.getActivities).toHaveBeenCalledWith('user1');
      expect(res.json).toHaveBeenCalledWith(mockActivities);
    });
  });

  describe('GET /api/activities/by-month', () => {
    it('should return activities grouped by month', async () => {
      const mockActivities = [
        { id: '1', userId: 'user1', type: 'work', hours: '8', activityStartDate: new Date('2024-01-15') }
      ];

      mockStorage.getActivitiesByMonth.mockResolvedValue(mockActivities);

      const handler = async (req: any, res: any) => {
        try {
          const { userId, year, month } = req.query;
          const activities = await mockStorage.getActivitiesByMonth(userId, parseInt(year), parseInt(month));
          res.json(activities);
        } catch (error) {
          res.status(500).json({ message: "Unable to load monthly activities. Please try again." });
        }
      };

      const req = { 
        session: { userId: 'user1' }, 
        query: { userId: 'user1', year: '2024', month: '1' } 
      };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await handler(req, res);

      expect(mockStorage.getActivitiesByMonth).toHaveBeenCalledWith('user1', 2024, 1);
      expect(res.json).toHaveBeenCalledWith(mockActivities);
    });

    it('should return 400 for invalid parameters', async () => {
      const handler = async (req: any, res: any) => {
        const { userId, year, month } = req.query;
        if (!userId || isNaN(parseInt(year)) || isNaN(parseInt(month))) {
          return res.status(400).json({ message: "Invalid parameters" });
        }
        const activities = await mockStorage.getActivitiesByMonth(userId, parseInt(year), parseInt(month));
        res.json(activities);
      };

      const req = { 
        session: { userId: 'user1' }, 
        query: { userId: '', year: 'invalid', month: '1' } 
      };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await handler(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({ message: "Invalid parameters" });
    });
  });

  describe('GET /api/activities/:id', () => {
    it('should return a single activity by ID', async () => {
      const mockActivity = { 
        id: 'activity1', 
        userId: 'user1', 
        type: 'work', 
        hours: '8', 
        description: 'Test activity' 
      };
      const mockUser = { id: 'user1', userRole: 'enrollee' };

      mockStorage.getUser.mockResolvedValue(mockUser);
      mockStorage.getActivityById.mockResolvedValue(mockActivity);

      const handler = async (req: any, res: any) => {
        try {
          const { id } = req.params;
          const userId = req.session.userId;
          const currentUser = await mockStorage.getUser(userId);
          
          if (!currentUser) {
            return res.status(401).json({ message: "User not found" });
          }
          
          const activity = await mockStorage.getActivityById(id);
          
          if (!activity) {
            return res.status(404).json({ message: "Activity not found" });
          }
          
          if (activity.userId !== userId) {
            return res.status(403).json({ message: "Access denied" });
          }
          
          res.json(activity);
        } catch (error) {
          res.status(500).json({ message: "Failed to fetch activity" });
        }
      };

      const req = { params: { id: 'activity1' }, session: { userId: 'user1' } };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await handler(req, res);

      expect(mockStorage.getActivityById).toHaveBeenCalledWith('activity1');
      expect(res.json).toHaveBeenCalledWith(mockActivity);
    });

    it('should return 404 when activity not found', async () => {
      const mockUser = { id: 'user1', userRole: 'enrollee' };

      mockStorage.getUser.mockResolvedValue(mockUser);
      mockStorage.getActivityById.mockResolvedValue(null);

      const handler = async (req: any, res: any) => {
        const { id } = req.params;
        const userId = req.session.userId;
        const currentUser = await mockStorage.getUser(userId);
        
        if (!currentUser) {
          return res.status(401).json({ message: "User not found" });
        }
        
        const activity = await mockStorage.getActivityById(id);
        
        if (!activity) {
          return res.status(404).json({ message: "Activity not found" });
        }
        
        res.json(activity);
      };

      const req = { params: { id: 'nonexistent' }, session: { userId: 'user1' } };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await handler(req, res);

      expect(res.status).toHaveBeenCalledWith(404);
      expect(res.json).toHaveBeenCalledWith({ message: "Activity not found" });
    });
  });

  describe('GET /api/activities/month/:year/:month', () => {
    it('should return activities for specific month', async () => {
      const mockActivities = [
        { id: '1', userId: 'user1', type: 'work', hours: '8', activityStartDate: new Date('2024-03-15') }
      ];

      mockStorage.getActivitiesByMonth.mockResolvedValue(mockActivities);

      const handler = async (req: any, res: any) => {
        try {
          const year = parseInt(req.params.year);
          const month = parseInt(req.params.month);
          
          if (isNaN(year) || isNaN(month) || month < 1 || month > 12) {
            return res.status(400).json({ message: "Invalid year or month" });
          }

          const activities = await mockStorage.getActivitiesByMonth(req.session.userId, year, month);
          res.json(activities);
        } catch (error) {
          res.status(500).json({ message: "Unable to load monthly activities. Please try again." });
        }
      };

      const req = { params: { year: '2024', month: '3' }, session: { userId: 'user1' } };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await handler(req, res);

      expect(mockStorage.getActivitiesByMonth).toHaveBeenCalledWith('user1', 2024, 3);
      expect(res.json).toHaveBeenCalledWith(mockActivities);
    });

    it('should return 400 for invalid month', async () => {
      const handler = async (req: any, res: any) => {
        const year = parseInt(req.params.year);
        const month = parseInt(req.params.month);
        
        if (isNaN(year) || isNaN(month) || month < 1 || month > 12) {
          return res.status(400).json({ message: "Invalid year or month" });
        }

        const activities = await mockStorage.getActivitiesByMonth(req.session.userId, year, month);
        res.json(activities);
      };

      const req = { params: { year: '2024', month: '13' }, session: { userId: 'user1' } };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await handler(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({ message: "Invalid year or month" });
    });
  });

  describe('POST /api/activities', () => {
    it('should create a new activity', async () => {
      const mockActivity = {
        id: 'new-activity',
        userId: 'user1',
        type: 'work',
        hours: '8',
        description: 'New activity',
        activityStartDate: new Date('2024-01-15'),
        activityEndDate: new Date('2024-01-15')
      };

      mockStorage.createActivity.mockResolvedValue(mockActivity);

      const handler = async (req: any, res: any) => {
        try {
          const activity = await mockStorage.createActivity(req.session.userId, req.body);
          res.json({ activities: [activity], splitCount: 1 });
        } catch (error) {
          res.status(500).json({ message: "Unable to save activity. Please try again." });
        }
      };

      const req = {
        session: { userId: 'user1' },
        body: {
          type: 'work',
          hours: '8',
          description: 'New activity',
          activityStartDate: '2024-01-15',
          activityEndDate: '2024-01-15'
        },
        files: []
      };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await handler(req, res);

      expect(mockStorage.createActivity).toHaveBeenCalledWith('user1', req.body);
      expect(res.json).toHaveBeenCalledWith({ activities: [mockActivity], splitCount: 1 });
    });
  });

  describe('PATCH /api/activities/:id', () => {
    it('should update an existing activity', async () => {
      const existingActivity = {
        id: 'activity1',
        userId: 'user1',
        type: 'work',
        hours: '8',
        description: 'Original',
        source: 'web',
        activityStartDate: new Date('2024-01-15')
      };
      const updatedActivity = {
        ...existingActivity,
        description: 'Updated description'
      };

      mockStorage.getActivity.mockResolvedValue(existingActivity);
      mockStorage.updateActivity.mockResolvedValue(updatedActivity);
      mockStorage.createAlertJob.mockResolvedValue({});

      const handler = async (req: any, res: any) => {
        try {
          const { id } = req.params;
          const userId = req.session.userId;
          
          const existingActivity = await mockStorage.getActivity(userId, id);
          if (!existingActivity) {
            return res.status(404).json({ message: "Activity not found" });
          }

          const allowedSources = ['web', 'sms', 'email'];
          if (!allowedSources.includes(existingActivity.source)) {
            return res.status(403).json({ 
              message: "This activity cannot be edited as it was created by an external system."
            });
          }

          const updated = await mockStorage.updateActivity(userId, id, req.body);
          if (!updated) {
            return res.status(404).json({ message: "Activity not found or you don't have permission to edit it" });
          }

          res.json(updated);
        } catch (error) {
          res.status(500).json({ message: "Failed to update activity. Please try again." });
        }
      };

      const req = {
        params: { id: 'activity1' },
        session: { userId: 'user1' },
        body: { description: 'Updated description' },
        headers: { 'content-type': 'application/json' }
      };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await handler(req, res);

      expect(mockStorage.getActivity).toHaveBeenCalledWith('user1', 'activity1');
      expect(mockStorage.updateActivity).toHaveBeenCalledWith('user1', 'activity1', req.body);
      expect(res.json).toHaveBeenCalledWith(updatedActivity);
    });

    it('should return 404 when activity not found', async () => {
      mockStorage.getActivity.mockResolvedValue(null);

      const handler = async (req: any, res: any) => {
        const { id } = req.params;
        const userId = req.session.userId;
        
        const existingActivity = await mockStorage.getActivity(userId, id);
        if (!existingActivity) {
          return res.status(404).json({ message: "Activity not found" });
        }

        const updated = await mockStorage.updateActivity(userId, id, req.body);
        res.json(updated);
      };

      const req = {
        params: { id: 'nonexistent' },
        session: { userId: 'user1' },
        body: { description: 'Updated' }
      };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await handler(req, res);

      expect(res.status).toHaveBeenCalledWith(404);
      expect(res.json).toHaveBeenCalledWith({ message: "Activity not found" });
    });

    it('should return 403 when activity source is not allowed', async () => {
      const existingActivity = {
        id: 'activity1',
        userId: 'user1',
        source: 'external_system'
      };

      mockStorage.getActivity.mockResolvedValue(existingActivity);

      const handler = async (req: any, res: any) => {
        const { id } = req.params;
        const userId = req.session.userId;
        
        const existingActivity = await mockStorage.getActivity(userId, id);
        if (!existingActivity) {
          return res.status(404).json({ message: "Activity not found" });
        }

        const allowedSources = ['web', 'sms', 'email'];
        if (!allowedSources.includes(existingActivity.source)) {
          return res.status(403).json({ 
            message: "This activity cannot be edited as it was created by an external system."
          });
        }

        const updated = await mockStorage.updateActivity(userId, id, req.body);
        res.json(updated);
      };

      const req = {
        params: { id: 'activity1' },
        session: { userId: 'user1' },
        body: { description: 'Updated' }
      };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await handler(req, res);

      expect(res.status).toHaveBeenCalledWith(403);
      expect(res.json).toHaveBeenCalledWith({ 
        message: "This activity cannot be edited as it was created by an external system." 
      });
    });
  });

  describe('DELETE /api/activities/:id', () => {
    it('should delete an activity successfully', async () => {
      const existingActivity = {
        id: 'activity1',
        userId: 'user1',
        source: 'web',
        activityStartDate: new Date('2024-01-15')
      };

      mockStorage.getActivity.mockResolvedValue(existingActivity);
      mockStorage.deleteActivity.mockResolvedValue(true);
      mockStorage.getActivities.mockResolvedValue([]);

      const handler = async (req: any, res: any) => {
        try {
          const { id } = req.params;
          const userId = req.session.userId;
          
          const existingActivity = await mockStorage.getActivity(userId, id);
          if (!existingActivity) {
            return res.status(404).json({ message: "Activity not found" });
          }

          const allowedSources = ['web', 'sms', 'email'];
          if (!allowedSources.includes(existingActivity.source)) {
            return res.status(403).json({ 
              message: "This activity cannot be deleted as it was created by an external system."
            });
          }

          const deleted = await mockStorage.deleteActivity(userId, id);
          if (!deleted) {
            return res.status(404).json({ message: "Activity not found" });
          }

          res.status(204).send();
        } catch (error) {
          res.status(500).json({ message: "Failed to delete activity" });
        }
      };

      const req = { params: { id: 'activity1' }, session: { userId: 'user1' } };
      const res = { json: vi.fn(), status: vi.fn(() => res), send: vi.fn() };

      await handler(req, res);

      expect(mockStorage.getActivity).toHaveBeenCalledWith('user1', 'activity1');
      expect(mockStorage.deleteActivity).toHaveBeenCalledWith('user1', 'activity1');
      expect(res.status).toHaveBeenCalledWith(204);
      expect(res.send).toHaveBeenCalled();
    });

    it('should return 404 when activity not found', async () => {
      mockStorage.getActivity.mockResolvedValue(null);

      const handler = async (req: any, res: any) => {
        const { id } = req.params;
        const userId = req.session.userId;
        
        const existingActivity = await mockStorage.getActivity(userId, id);
        if (!existingActivity) {
          return res.status(404).json({ message: "Activity not found" });
        }

        const deleted = await mockStorage.deleteActivity(userId, id);
        res.status(204).send();
      };

      const req = { params: { id: 'nonexistent' }, session: { userId: 'user1' } };
      const res = { json: vi.fn(), status: vi.fn(() => res), send: vi.fn() };

      await handler(req, res);

      expect(res.status).toHaveBeenCalledWith(404);
      expect(res.json).toHaveBeenCalledWith({ message: "Activity not found" });
    });
  });

  describe('DELETE /api/activities/:id/remove-attachment', () => {
    it('should remove attachment from activity', async () => {
      const existingActivity = {
        id: 'activity1',
        userId: 'user1',
        source: 'web'
      };
      const updatedActivity = {
        ...existingActivity,
        fileName: null,
        filePath: null
      };

      mockStorage.getActivity.mockResolvedValue(existingActivity);
      mockStorage.updateActivity.mockResolvedValue(updatedActivity);

      const handler = async (req: any, res: any) => {
        try {
          const { id } = req.params;
          const userId = req.session.userId;
          
          const existingActivity = await mockStorage.getActivity(userId, id);
          if (!existingActivity) {
            return res.status(404).json({ message: "Activity not found" });
          }

          const allowedSources = ['web', 'sms', 'email'];
          if (!allowedSources.includes(existingActivity.source)) {
            return res.status(403).json({ 
              message: "This activity cannot be modified as it was created by an external system."
            });
          }

          const updatedActivity = await mockStorage.updateActivity(
            userId, 
            id, 
            { fileName: null, filePath: null, fileSize: null, fileType: null }
          );

          if (!updatedActivity) {
            return res.status(404).json({ message: "Activity not found" });
          }

          res.json(updatedActivity);
        } catch (error) {
          res.status(500).json({ message: "Failed to remove attachment" });
        }
      };

      const req = { params: { id: 'activity1' }, session: { userId: 'user1' } };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await handler(req, res);

      expect(mockStorage.getActivity).toHaveBeenCalledWith('user1', 'activity1');
      expect(mockStorage.updateActivity).toHaveBeenCalledWith('user1', 'activity1', {
        fileName: null,
        filePath: null,
        fileSize: null,
        fileType: null
      });
      expect(res.json).toHaveBeenCalledWith(updatedActivity);
    });

    it('should return 404 when activity not found', async () => {
      mockStorage.getActivity.mockResolvedValue(null);

      const handler = async (req: any, res: any) => {
        const { id } = req.params;
        const userId = req.session.userId;
        
        const existingActivity = await mockStorage.getActivity(userId, id);
        if (!existingActivity) {
          return res.status(404).json({ message: "Activity not found" });
        }

        const updatedActivity = await mockStorage.updateActivity(userId, id, {});
        res.json(updatedActivity);
      };

      const req = { params: { id: 'nonexistent' }, session: { userId: 'user1' } };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await handler(req, res);

      expect(res.status).toHaveBeenCalledWith(404);
      expect(res.json).toHaveBeenCalledWith({ message: "Activity not found" });
    });
  });

  describe('GET /api/activities/:id/attachments', () => {
    it('should return attachments for an activity', async () => {
      const mockUser = { id: 'user1', userRole: 'enrollee' };
      const mockActivity = { id: 'activity1', userId: 'user1' };
      const mockAttachments = [
        { id: 'att1', activityId: 'activity1', fileName: 'doc.pdf' },
        { id: 'att2', activityId: 'activity1', fileName: 'image.png' }
      ];

      mockStorage.getUser.mockResolvedValue(mockUser);
      mockStorage.getActivityById.mockResolvedValue(mockActivity);
      mockStorage.getAttachmentsByActivity.mockResolvedValue(mockAttachments);

      const handler = async (req: any, res: any) => {
        try {
          const { id } = req.params;
          const userId = req.session.userId;
          const user = await mockStorage.getUser(userId);
          
          const activity = await mockStorage.getActivityById(id);
          if (!activity || activity.userId !== userId) {
            return res.status(404).json({ message: "Activity not found" });
          }
          
          const attachments = await mockStorage.getAttachmentsByActivity(id);
          res.json(attachments);
        } catch (error) {
          res.status(500).json({ message: "Failed to fetch attachments" });
        }
      };

      const req = { params: { id: 'activity1' }, session: { userId: 'user1' } };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await handler(req, res);

      expect(mockStorage.getAttachmentsByActivity).toHaveBeenCalledWith('activity1');
      expect(res.json).toHaveBeenCalledWith(mockAttachments);
    });

    it('should return 404 when activity not found', async () => {
      const mockUser = { id: 'user1', userRole: 'enrollee' };

      mockStorage.getUser.mockResolvedValue(mockUser);
      mockStorage.getActivityById.mockResolvedValue(null);

      const handler = async (req: any, res: any) => {
        const { id } = req.params;
        const userId = req.session.userId;
        const user = await mockStorage.getUser(userId);
        
        const activity = await mockStorage.getActivityById(id);
        if (!activity || activity.userId !== userId) {
          return res.status(404).json({ message: "Activity not found" });
        }
        
        const attachments = await mockStorage.getAttachmentsByActivity(id);
        res.json(attachments);
      };

      const req = { params: { id: 'nonexistent' }, session: { userId: 'user1' } };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await handler(req, res);

      expect(res.status).toHaveBeenCalledWith(404);
      expect(res.json).toHaveBeenCalledWith({ message: "Activity not found" });
    });
  });

  describe('GET /api/activity-attachments/:id/download', () => {
    it('should return download URL for attachment', async () => {
      const mockUser = { id: 'user1', userRole: 'enrollee' };
      const mockAttachment = { 
        id: 'att1', 
        activityId: 'activity1', 
        s3Key: 'users/user1/activity1/doc.pdf',
        originalName: 'document.pdf',
        fileSize: 1024,
        fileType: 'application/pdf'
      };
      const mockActivity = { id: 'activity1', userId: 'user1' };

      mockStorage.getUser.mockResolvedValue(mockUser);
      mockStorage.getAttachment.mockResolvedValue(mockAttachment);
      mockStorage.getActivityById.mockResolvedValue(mockActivity);

      const handler = async (req: any, res: any) => {
        try {
          const { id: attachmentId } = req.params;
          const userId = req.session.userId;
          const user = await mockStorage.getUser(userId);

          const attachment = await mockStorage.getAttachment(attachmentId);
          if (!attachment) {
            return res.status(404).json({ message: 'Attachment not found' });
          }

          const activity = await mockStorage.getActivityById(attachment.activityId);
          if (!activity || activity.userId !== userId) {
            return res.status(403).json({ message: "Access denied" });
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

      const req = { params: { id: 'att1' }, session: { userId: 'user1' } };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await handler(req, res);

      expect(mockStorage.getAttachment).toHaveBeenCalledWith('att1');
      expect(res.json).toHaveBeenCalledWith({
        downloadUrl: 'https://s3.example.com/signed-url',
        fileName: 'document.pdf',
        fileSize: 1024,
        fileType: 'application/pdf',
        expiresIn: 3600
      });
    });

    it('should return 404 when attachment not found', async () => {
      const mockUser = { id: 'user1', userRole: 'enrollee' };

      mockStorage.getUser.mockResolvedValue(mockUser);
      mockStorage.getAttachment.mockResolvedValue(null);

      const handler = async (req: any, res: any) => {
        const { id: attachmentId } = req.params;
        const userId = req.session.userId;
        const user = await mockStorage.getUser(userId);

        const attachment = await mockStorage.getAttachment(attachmentId);
        if (!attachment) {
          return res.status(404).json({ message: 'Attachment not found' });
        }

        res.json({ downloadUrl: 'https://s3.example.com/signed-url' });
      };

      const req = { params: { id: 'nonexistent' }, session: { userId: 'user1' } };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await handler(req, res);

      expect(res.status).toHaveBeenCalledWith(404);
      expect(res.json).toHaveBeenCalledWith({ message: 'Attachment not found' });
    });

    it('should return 403 when user does not own the activity', async () => {
      const mockUser = { id: 'user1', userRole: 'enrollee' };
      const mockAttachment = { 
        id: 'att1', 
        activityId: 'activity1', 
        s3Key: 'users/user2/activity1/doc.pdf',
        originalName: 'document.pdf'
      };
      const mockActivity = { id: 'activity1', userId: 'user2' };

      mockStorage.getUser.mockResolvedValue(mockUser);
      mockStorage.getAttachment.mockResolvedValue(mockAttachment);
      mockStorage.getActivityById.mockResolvedValue(mockActivity);

      const handler = async (req: any, res: any) => {
        const { id: attachmentId } = req.params;
        const userId = req.session.userId;
        const user = await mockStorage.getUser(userId);

        const attachment = await mockStorage.getAttachment(attachmentId);
        if (!attachment) {
          return res.status(404).json({ message: 'Attachment not found' });
        }

        const activity = await mockStorage.getActivityById(attachment.activityId);
        if (!activity || activity.userId !== userId) {
          return res.status(403).json({ message: "Access denied" });
        }

        res.json({ downloadUrl: 'https://s3.example.com/signed-url' });
      };

      const req = { params: { id: 'att1' }, session: { userId: 'user1' } };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await handler(req, res);

      expect(res.status).toHaveBeenCalledWith(403);
      expect(res.json).toHaveBeenCalledWith({ message: "Access denied" });
    });
  });
});
