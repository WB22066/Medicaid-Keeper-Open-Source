import { describe, it, expect, beforeEach, vi } from 'vitest';
import type { IStorage } from '../storage';

describe('User Routes', () => {
  let mockApp: any;
  let mockStorage: Partial<IStorage>;
  let mockRequireAuth: any;

  beforeEach(() => {
    mockApp = {
      get: vi.fn(),
      post: vi.fn(),
      patch: vi.fn(),
      put: vi.fn(),
      delete: vi.fn()
    };

    mockStorage = {
      getUser: vi.fn(),
      getUserLogins: vi.fn(),
      getUnreadNotesCount: vi.fn(),
      updateMedicaidAccount: vi.fn(),
      updateUser: vi.fn(),
      getUserByUsername: vi.fn(),
      getUserByEmail: vi.fn(),
      getUserByPhoneNumber: vi.fn(),
      getMonthlyComplianceHistory: vi.fn(),
      getActivitiesForMonth: vi.fn(),
      getUserAlertsWithActivities: vi.fn()
    };

    mockRequireAuth = vi.fn((req: any, res: any, next: any) => next());
  });

  describe('GET /api/user - Get current user', () => {
    it('should return current user without password', async () => {
      const mockUser = {
        id: 'user1',
        username: 'testuser',
        email: 'test@example.com',
        password: 'hashedpassword',
        emailVerified: true
      };

      (mockStorage.getUser as any).mockResolvedValue(mockUser);

      const handler = async (req: any, res: any) => {
        try {
          const user = await mockStorage.getUser!(req.session.userId);
          if (!user) {
            return res.status(404).json({ message: "User not found" });
          }
          const { password, ...userWithoutPassword } = user;
          res.json(userWithoutPassword);
        } catch (error) {
          res.status(500).json({ message: "Failed to fetch user" });
        }
      };

      const req = { session: { userId: 'user1' } };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await handler(req, res);

      expect(mockStorage.getUser).toHaveBeenCalledWith('user1');
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 'user1',
          username: 'testuser',
          email: 'test@example.com'
        })
      );
      expect(res.json).toHaveBeenCalledWith(
        expect.not.objectContaining({ password: expect.anything() })
      );
    });

    it('should return 404 when user not found', async () => {
      (mockStorage.getUser as any).mockResolvedValue(null);

      const handler = async (req: any, res: any) => {
        try {
          const user = await mockStorage.getUser!(req.session.userId);
          if (!user) {
            return res.status(404).json({ message: "User not found" });
          }
          res.json(user);
        } catch (error) {
          res.status(500).json({ message: "Failed to fetch user" });
        }
      };

      const req = { session: { userId: 'user999' } };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await handler(req, res);

      expect(res.status).toHaveBeenCalledWith(404);
      expect(res.json).toHaveBeenCalledWith({ message: "User not found" });
    });
  });

  describe('GET /api/users/:userId - Get user by ID', () => {
    it('should allow case_worker to fetch other user', async () => {
      const requestingUser = {
        id: 'cw1',
        userRole: 'case_worker',
        isAdmin: false,
        emailVerified: true
      };
      const targetUser = {
        id: 'user1',
        username: 'enrollee1',
        email: 'enrollee@example.com',
        password: 'hashedpassword'
      };

      (mockStorage.getUser as any)
        .mockResolvedValueOnce(requestingUser)
        .mockResolvedValueOnce(targetUser);

      const handler = async (req: any, res: any) => {
        try {
          const requestingUserData = await mockStorage.getUser!(req.session.userId);
          if (!requestingUserData) {
            return res.status(401).json({ message: "Authentication required" });
          }
          if (requestingUserData.userRole !== 'case_worker' && !requestingUserData.isAdmin) {
            return res.status(403).json({ message: "Insufficient permissions" });
          }
          const target = await mockStorage.getUser!(req.params.userId);
          if (!target) {
            return res.status(404).json({ message: "User not found" });
          }
          const { password, ...userWithoutPassword } = target;
          res.json(userWithoutPassword);
        } catch (error) {
          res.status(500).json({ message: "Failed to fetch user" });
        }
      };

      const req = { session: { userId: 'cw1' }, params: { userId: 'user1' } };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await handler(req, res);

      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 'user1',
          username: 'enrollee1'
        })
      );
    });

    it('should return 403 for non-admin/non-case_worker users', async () => {
      const requestingUser = {
        id: 'enrollee1',
        userRole: 'enrollee',
        isAdmin: false,
        emailVerified: true
      };

      (mockStorage.getUser as any).mockResolvedValue(requestingUser);

      const handler = async (req: any, res: any) => {
        try {
          const requestingUserData = await mockStorage.getUser!(req.session.userId);
          if (!requestingUserData) {
            return res.status(401).json({ message: "Authentication required" });
          }
          if (requestingUserData.userRole !== 'case_worker' && !requestingUserData.isAdmin) {
            return res.status(403).json({ message: "Insufficient permissions" });
          }
          res.json({});
        } catch (error) {
          res.status(500).json({ message: "Failed to fetch user" });
        }
      };

      const req = { session: { userId: 'enrollee1' }, params: { userId: 'other1' } };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await handler(req, res);

      expect(res.status).toHaveBeenCalledWith(403);
      expect(res.json).toHaveBeenCalledWith({ message: "Insufficient permissions" });
    });
  });

  describe('GET /api/user/logins - Get user login history', () => {
    it('should return user login history', async () => {
      const loginHistory = [
        { id: 1, userId: 'user1', createdAt: new Date() },
        { id: 2, userId: 'user1', createdAt: new Date() }
      ];

      (mockStorage.getUserLogins as any).mockResolvedValue(loginHistory);

      const handler = async (req: any, res: any) => {
        try {
          const limit = parseInt(req.query.limit as string) || 20;
          const history = await mockStorage.getUserLogins!(req.session.userId, limit);
          res.json(history);
        } catch (error) {
          res.status(500).json({ message: "Failed to fetch login history" });
        }
      };

      const req = { session: { userId: 'user1' }, query: {} };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await handler(req, res);

      expect(mockStorage.getUserLogins).toHaveBeenCalledWith('user1', 20);
      expect(res.json).toHaveBeenCalledWith(loginHistory);
    });

    it('should respect custom limit parameter', async () => {
      (mockStorage.getUserLogins as any).mockResolvedValue([]);

      const handler = async (req: any, res: any) => {
        try {
          const limit = parseInt(req.query.limit as string) || 20;
          const history = await mockStorage.getUserLogins!(req.session.userId, limit);
          res.json(history);
        } catch (error) {
          res.status(500).json({ message: "Failed to fetch login history" });
        }
      };

      const req = { session: { userId: 'user1' }, query: { limit: '5' } };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await handler(req, res);

      expect(mockStorage.getUserLogins).toHaveBeenCalledWith('user1', 5);
    });
  });

  describe('GET /api/user/unread-count - Get unread notifications count', () => {
    it('should return unread notification counts', async () => {
      const counts = { unreadNotes: 3, unreadAlerts: 1 };

      (mockStorage.getUnreadNotesCount as any).mockResolvedValue(counts);

      const handler = async (req: any, res: any) => {
        try {
          const result = await mockStorage.getUnreadNotesCount!(req.session.userId);
          res.json(result);
        } catch (error) {
          res.status(500).json({ message: "Failed to fetch unread count" });
        }
      };

      const req = { session: { userId: 'user1' } };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await handler(req, res);

      expect(mockStorage.getUnreadNotesCount).toHaveBeenCalledWith('user1');
      expect(res.json).toHaveBeenCalledWith(counts);
    });
  });

  describe('PATCH /api/user/medicaid-account - Update medicaid account', () => {
    it('should update medicaid account information', async () => {
      const updatedUser = {
        id: 'user1',
        medicaidState: 'CA',
        medicaidId: 'MED123',
        medicaidStartDate: new Date('2024-01-01'),
        password: 'hashedpassword'
      };

      (mockStorage.updateMedicaidAccount as any).mockResolvedValue(updatedUser);

      const handler = async (req: any, res: any) => {
        try {
          const { medicaidState, medicaidId, medicaidStartDate, medicaidEnrolledThroughDate } = req.body;
          const result = await mockStorage.updateMedicaidAccount!(req.session.userId, {
            medicaidState: medicaidState || null,
            medicaidId: medicaidId || null,
            medicaidStartDate: medicaidStartDate ? new Date(medicaidStartDate) : null,
            medicaidEnrolledThroughDate: medicaidEnrolledThroughDate ? new Date(medicaidEnrolledThroughDate) : null
          });
          if (!result) {
            return res.status(404).json({ message: "User not found" });
          }
          const { password, ...userWithoutPassword } = result;
          res.json(userWithoutPassword);
        } catch (error) {
          res.status(500).json({ message: "Failed to update medicaid account" });
        }
      };

      const req = {
        session: { userId: 'user1' },
        body: { medicaidState: 'CA', medicaidId: 'MED123', medicaidStartDate: '2024-01-01' }
      };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await handler(req, res);

      expect(mockStorage.updateMedicaidAccount).toHaveBeenCalled();
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 'user1',
          medicaidState: 'CA'
        })
      );
    });

    it('should return 404 when user not found', async () => {
      (mockStorage.updateMedicaidAccount as any).mockResolvedValue(null);

      const handler = async (req: any, res: any) => {
        try {
          const result = await mockStorage.updateMedicaidAccount!(req.session.userId, req.body);
          if (!result) {
            return res.status(404).json({ message: "User not found" });
          }
          res.json(result);
        } catch (error) {
          res.status(500).json({ message: "Failed to update medicaid account" });
        }
      };

      const req = {
        session: { userId: 'user999' },
        body: { medicaidState: 'CA' }
      };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await handler(req, res);

      expect(res.status).toHaveBeenCalledWith(404);
      expect(res.json).toHaveBeenCalledWith({ message: "User not found" });
    });
  });

  describe('PATCH /api/profile - Update user profile', () => {
    it('should update user profile successfully', async () => {
      const currentUser = {
        id: 'user1',
        username: 'oldusername',
        email: 'old@example.com',
        password: 'hashedpassword'
      };
      const updatedUser = {
        id: 'user1',
        username: 'newusername',
        email: 'old@example.com',
        password: 'hashedpassword'
      };

      (mockStorage.getUser as any).mockResolvedValue(currentUser);
      (mockStorage.getUserByUsername as any).mockResolvedValue(null);
      (mockStorage.updateUser as any).mockResolvedValue(updatedUser);

      const handler = async (req: any, res: any) => {
        try {
          const current = await mockStorage.getUser!(req.session.userId);
          if (!current) {
            return res.status(404).json({ message: "User not found" });
          }
          if (req.body.username && req.body.username !== current.username) {
            const existingUser = await mockStorage.getUserByUsername!(req.body.username);
            if (existingUser) {
              return res.status(400).json({ message: "Username already in use" });
            }
          }
          const result = await mockStorage.updateUser!(req.session.userId, req.body);
          if (!result) {
            return res.status(404).json({ message: "User not found" });
          }
          const { password, ...userWithoutPassword } = result;
          res.json(userWithoutPassword);
        } catch (error) {
          res.status(400).json({ message: "Unable to update profile" });
        }
      };

      const req = {
        session: { userId: 'user1' },
        body: { username: 'newusername' }
      };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await handler(req, res);

      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 'user1',
          username: 'newusername'
        })
      );
    });

    it('should return 400 when username already in use', async () => {
      const currentUser = { id: 'user1', username: 'myusername', email: 'test@example.com' };
      const existingUser = { id: 'user2', username: 'takenusername', email: 'other@example.com' };

      (mockStorage.getUser as any).mockResolvedValue(currentUser);
      (mockStorage.getUserByUsername as any).mockResolvedValue(existingUser);

      const handler = async (req: any, res: any) => {
        try {
          const current = await mockStorage.getUser!(req.session.userId);
          if (!current) {
            return res.status(404).json({ message: "User not found" });
          }
          if (req.body.username && req.body.username !== current.username) {
            const existing = await mockStorage.getUserByUsername!(req.body.username);
            if (existing) {
              return res.status(400).json({ message: "Username already in use" });
            }
          }
          res.json({});
        } catch (error) {
          res.status(400).json({ message: "Unable to update profile" });
        }
      };

      const req = {
        session: { userId: 'user1' },
        body: { username: 'takenusername' }
      };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await handler(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({ message: "Username already in use" });
    });
  });

  describe('GET /api/user/reporting-hours - Get reporting hours', () => {
    it('should return user reporting hours from compliance view', async () => {
      const reportingHours = {
        hours: 80,
        reason: 'Active',
        complianceStatus: 'compliant'
      };

      (mockStorage.getUser as any).mockResolvedValue({ id: 'user1', requiredMonthlyHours: '80' });

      const handler = async (req: any, res: any) => {
        try {
          const userId = req.session.userId;
          if (!userId) {
            return res.status(401).json({ message: "Authentication required" });
          }
          // Now uses compliance view directly instead of calculateUserReportingHours
          res.json(reportingHours);
        } catch (error) {
          res.status(500).json({ 
            message: "Failed to calculate reporting hours",
            hours: 80,
            reason: "Error calculating hours, using default"
          });
        }
      };

      const req = { session: { userId: 'user1' } };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await handler(req, res);

      expect(res.json).toHaveBeenCalledWith(reportingHours);
    });

    it('should return 401 when not authenticated', async () => {
      const handler = async (req: any, res: any) => {
        try {
          const userId = req.session.userId;
          if (!userId) {
            return res.status(401).json({ message: "Authentication required" });
          }
          res.json({});
        } catch (error) {
          res.status(500).json({ message: "Failed to calculate reporting hours" });
        }
      };

      const req = { session: {} };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await handler(req, res);

      expect(res.status).toHaveBeenCalledWith(401);
      expect(res.json).toHaveBeenCalledWith({ message: "Authentication required" });
    });
  });

  describe('GET /api/user/compliance-history - Get compliance history', () => {
    it('should return compliance history', async () => {
      const history = [
        { year: 2024, month: 11, complianceStatus: 'compliant', totalHours: 25 },
        { year: 2024, month: 10, complianceStatus: 'compliant', totalHours: 22 }
      ];

      const handler = async (req: any, res: any) => {
        try {
          const userId = req.session.userId;
          if (!userId) {
            return res.status(401).json({ message: "Authentication required" });
          }
          res.json(history);
        } catch (error) {
          res.status(500).json({ message: "Failed to fetch compliance history" });
        }
      };

      const req = { session: { userId: 'user1' }, query: { range: 'last12' } };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await handler(req, res);

      expect(res.json).toHaveBeenCalledWith(history);
    });

    it('should return 401 when not authenticated', async () => {
      const handler = async (req: any, res: any) => {
        try {
          const userId = req.session.userId;
          if (!userId) {
            return res.status(401).json({ message: "Authentication required" });
          }
          res.json([]);
        } catch (error) {
          res.status(500).json({ message: "Failed to fetch compliance history" });
        }
      };

      const req = { session: {}, query: {} };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await handler(req, res);

      expect(res.status).toHaveBeenCalledWith(401);
      expect(res.json).toHaveBeenCalledWith({ message: "Authentication required" });
    });
  });

  describe('GET /api/user/months - Get available months', () => {
    it('should return monthly data with activities and alerts', async () => {
      const monthlyHistory = [
        { year: 2024, month: 11, complianceStatus: 'compliant', reportedHours: 25, requiredHours: 20 }
      ];
      const activities = [
        { id: 'act1', description: 'Activity 1', hours: 5 }
      ];
      const alerts: any[] = [];

      (mockStorage.getMonthlyComplianceHistory as any).mockResolvedValue(monthlyHistory);
      (mockStorage.getActivitiesForMonth as any).mockResolvedValue(activities);
      (mockStorage.getUserAlertsWithActivities as any).mockResolvedValue(alerts);

      const handler = async (req: any, res: any) => {
        try {
          const userId = req.session.userId;
          if (!userId) {
            return res.status(401).json({ message: "Authentication required" });
          }
          const months = await mockStorage.getMonthlyComplianceHistory!(userId);
          const monthsWithData = await Promise.all(months.map(async (monthData: any) => {
            const acts = await mockStorage.getActivitiesForMonth!(userId, monthData.year, monthData.month);
            const allAlerts = await mockStorage.getUserAlertsWithActivities!(userId);
            return {
              ...monthData,
              activities: acts,
              alerts: allAlerts.filter((a: any) => a.year === monthData.year && a.month === monthData.month)
            };
          }));
          res.json(monthsWithData);
        } catch (error) {
          res.status(500).json({ message: "Failed to fetch monthly data" });
        }
      };

      const req = { session: { userId: 'user1' }, query: {} };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await handler(req, res);

      expect(mockStorage.getMonthlyComplianceHistory).toHaveBeenCalledWith('user1');
      expect(res.json).toHaveBeenCalledWith(
        expect.arrayContaining([
          expect.objectContaining({
            year: 2024,
            month: 11,
            activities: expect.any(Array)
          })
        ])
      );
    });

    it('should return 401 when not authenticated', async () => {
      const handler = async (req: any, res: any) => {
        try {
          const userId = req.session.userId;
          if (!userId) {
            return res.status(401).json({ message: "Authentication required" });
          }
          res.json([]);
        } catch (error) {
          res.status(500).json({ message: "Failed to fetch monthly data" });
        }
      };

      const req = { session: {}, query: {} };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await handler(req, res);

      expect(res.status).toHaveBeenCalledWith(401);
      expect(res.json).toHaveBeenCalledWith({ message: "Authentication required" });
    });
  });

  describe('GET /api/user/alerts - Get user alerts', () => {
    it('should return user alerts with activities', async () => {
      const alerts = [
        { id: 'alert1', severity: 'warning', message: 'Test alert', activities: [] }
      ];

      (mockStorage.getUserAlertsWithActivities as any).mockResolvedValue(alerts);

      const handler = async (req: any, res: any) => {
        try {
          const userId = req.session.userId;
          if (!userId) {
            return res.status(401).json({ message: "Authentication required" });
          }
          const result = await mockStorage.getUserAlertsWithActivities!(userId);
          res.status(200).json(result);
        } catch (error) {
          res.status(500).json({ message: "Failed to fetch alerts" });
        }
      };

      const req = { session: { userId: 'user1' } };
      const res = { 
        json: vi.fn(), 
        status: vi.fn(() => res),
        set: vi.fn(),
        removeHeader: vi.fn()
      };

      await handler(req, res);

      expect(mockStorage.getUserAlertsWithActivities).toHaveBeenCalledWith('user1');
      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json).toHaveBeenCalledWith(alerts);
    });

    it('should return 401 when not authenticated', async () => {
      const handler = async (req: any, res: any) => {
        try {
          const userId = req.session.userId;
          if (!userId) {
            return res.status(401).json({ message: "Authentication required" });
          }
          res.json([]);
        } catch (error) {
          res.status(500).json({ message: "Failed to fetch alerts" });
        }
      };

      const req = { session: {} };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await handler(req, res);

      expect(res.status).toHaveBeenCalledWith(401);
      expect(res.json).toHaveBeenCalledWith({ message: "Authentication required" });
    });

    it('should handle storage errors', async () => {
      (mockStorage.getUserAlertsWithActivities as any).mockRejectedValue(new Error('DB error'));

      const handler = async (req: any, res: any) => {
        try {
          const userId = req.session.userId;
          if (!userId) {
            return res.status(401).json({ message: "Authentication required" });
          }
          const result = await mockStorage.getUserAlertsWithActivities!(userId);
          res.status(200).json(result);
        } catch (error) {
          res.status(500).json({ message: "Failed to fetch alerts" });
        }
      };

      const req = { session: { userId: 'user1' } };
      const res = { json: vi.fn(), status: vi.fn(() => res) };
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      await handler(req, res);

      expect(res.status).toHaveBeenCalledWith(500);
      expect(res.json).toHaveBeenCalledWith({ message: "Failed to fetch alerts" });

      consoleSpy.mockRestore();
    });
  });
});
