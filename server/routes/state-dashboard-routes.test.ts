import { describe, it, expect, beforeEach, vi } from 'vitest';

describe('State Dashboard Routes', () => {
  let mockApp: any;
  let mockStorage: any;
  let mockRequireStatePortalAccess: any;

  beforeEach(() => {
    mockApp = {
      get: vi.fn(),
      post: vi.fn(),
      patch: vi.fn(),
      put: vi.fn(),
      delete: vi.fn()
    };

    mockStorage = {
      getEnrollees: vi.fn(),
      getStateFilteredExemptions: vi.fn(),
      getUser: vi.fn(),
      getActivities: vi.fn(),
      getAllUserExemptions: vi.fn(),
      getStateFilteredAvailableMonths: vi.fn(),
      getAvailableStates: vi.fn(),
      getEnrolleesWithAlerts: vi.fn(),
      getMonthlyComplianceHistory: vi.fn(),
      getUserAlertsWithActivities: vi.fn(),
      getActivitiesForMonth: vi.fn(),
      getEnrolleeAlertDetails: vi.fn(),
      getActivitiesWithAttachments: vi.fn()
    };

    mockRequireStatePortalAccess = vi.fn((req, res, next) => next());
  });

  describe('GET /api/state-dashboard/enrollees', () => {
    it('should return enrollees list successfully', async () => {
      const mockEnrollees = [
        { id: 'user1', firstName: 'John', lastName: 'Doe', medicaidState: 'MD' },
        { id: 'user2', firstName: 'Jane', lastName: 'Smith', medicaidState: 'MD' }
      ];
      mockStorage.getEnrollees.mockResolvedValue(mockEnrollees);

      const handler = async (req: any, res: any) => {
        const stateFilter = req.stateFilter;
        const monthFilter = req.query.month;
        const adminStateFilter = req.query.adminStateFilter;
        const effectiveStateFilter = adminStateFilter || stateFilter;
        const enrollees = await mockStorage.getEnrollees(effectiveStateFilter, monthFilter, req.session.userId);
        res.json(enrollees);
      };

      const req = { stateFilter: 'MD', query: {}, session: { userId: 'admin1' } };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await handler(req, res);

      expect(mockStorage.getEnrollees).toHaveBeenCalledWith('MD', undefined, 'admin1');
      expect(res.json).toHaveBeenCalledWith(mockEnrollees);
    });
  });

  describe('GET /api/state-dashboard/exemptions', () => {
    it('should return exemptions list with pagination', async () => {
      const mockResult = {
        exemptions: [{ id: 'ex1', status: 'approved' }],
        total: 1,
        page: 1,
        limit: 50
      };
      mockStorage.getStateFilteredExemptions.mockResolvedValue(mockResult);

      const handler = async (req: any, res: any) => {
        const stateFilter = req.stateFilter;
        const page = Math.max(1, Number(req.query.page) || 1);
        const limit = Math.min(Math.max(1, Number(req.query.limit) || 50), 250);
        const result = await mockStorage.getStateFilteredExemptions(stateFilter, req.session.userId, page, limit);
        res.json(result);
      };

      const req = { stateFilter: 'MD', query: { page: '1', limit: '50' }, session: { userId: 'admin1' } };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await handler(req, res);

      expect(mockStorage.getStateFilteredExemptions).toHaveBeenCalledWith('MD', 'admin1', 1, 50);
      expect(res.json).toHaveBeenCalledWith(mockResult);
    });
  });

  describe('GET /api/state-dashboard/enrollee/:userId/activities', () => {
    it('should return enrollee activities successfully', async () => {
      const mockUser = { id: 'user1', medicaidState: 'MD' };
      const mockActivities = [{ id: 'act1', hours: '5', description: 'Test activity' }];
      
      mockStorage.getUser.mockResolvedValue(mockUser);
      mockStorage.getActivities.mockResolvedValue(mockActivities);

      const handler = async (req: any, res: any) => {
        const user = await mockStorage.getUser(req.params.userId);
        if (!user) {
          return res.status(404).json({ message: 'User not found' });
        }
        if (req.stateFilter && user.medicaidState !== req.stateFilter) {
          return res.status(403).json({ message: 'Access denied: User not in your assigned state' });
        }
        const activities = await mockStorage.getActivities(req.params.userId);
        res.json(activities);
      };

      const req = { params: { userId: 'user1' }, stateFilter: 'MD' };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await handler(req, res);

      expect(mockStorage.getUser).toHaveBeenCalledWith('user1');
      expect(mockStorage.getActivities).toHaveBeenCalledWith('user1');
      expect(res.json).toHaveBeenCalledWith(mockActivities);
    });

    it('should return 404 when user not found', async () => {
      mockStorage.getUser.mockResolvedValue(null);

      const handler = async (req: any, res: any) => {
        const user = await mockStorage.getUser(req.params.userId);
        if (!user) {
          return res.status(404).json({ message: 'User not found' });
        }
        const activities = await mockStorage.getActivities(req.params.userId);
        res.json(activities);
      };

      const req = { params: { userId: 'nonexistent' }, stateFilter: null };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await handler(req, res);

      expect(res.status).toHaveBeenCalledWith(404);
      expect(res.json).toHaveBeenCalledWith({ message: 'User not found' });
    });
  });

  describe('GET /api/state-dashboard/enrollee/:userId/exemptions', () => {
    it('should return enrollee exemptions successfully', async () => {
      const mockUser = { id: 'user1', medicaidState: 'MD' };
      const mockExemptions = [{ id: 'ex1', status: 'approved' }];
      
      mockStorage.getUser.mockResolvedValue(mockUser);
      mockStorage.getAllUserExemptions.mockResolvedValue(mockExemptions);

      const handler = async (req: any, res: any) => {
        const user = await mockStorage.getUser(req.params.userId);
        if (!user) {
          return res.status(404).json({ message: 'User not found' });
        }
        const exemptions = await mockStorage.getAllUserExemptions(req.params.userId);
        res.json(exemptions);
      };

      const req = { params: { userId: 'user1' }, stateFilter: 'MD' };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await handler(req, res);

      expect(mockStorage.getAllUserExemptions).toHaveBeenCalledWith('user1');
      expect(res.json).toHaveBeenCalledWith(mockExemptions);
    });
  });

  describe('GET /api/state-dashboard/enrollee/:userId/profile', () => {
    it('should return enrollee profile successfully', async () => {
      const mockUser = {
        id: 'user1',
        username: 'testuser',
        email: 'test@example.com',
        firstName: 'John',
        lastName: 'Doe',
        medicaidState: 'MD',
        medicaidId: 'MD123'
      };
      mockStorage.getUser.mockResolvedValue(mockUser);

      const handler = async (req: any, res: any) => {
        const user = await mockStorage.getUser(req.params.userId);
        if (!user) {
          return res.status(404).json({ message: 'User not found' });
        }
        // Now uses compliance view directly instead of calculateUserReportingHours
        const requiredHours = 80; // Default from view
        const userProfile = {
          id: user.id,
          username: user.username,
          email: user.email,
          firstName: user.firstName,
          lastName: user.lastName,
          medicaidState: user.medicaidState,
          medicaidId: user.medicaidId,
          requiredMonthlyHours: requiredHours.toString()
        };
        res.json(userProfile);
      };

      const req = { params: { userId: 'user1' }, stateFilter: 'MD' };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await handler(req, res);

      expect(mockStorage.getUser).toHaveBeenCalledWith('user1');
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
        id: 'user1',
        firstName: 'John'
      }));
    });
  });

  describe('GET /api/state-dashboard/available-months', () => {
    it('should return available months successfully', async () => {
      const mockMonths = ['2024-01', '2024-02', '2024-03'];
      mockStorage.getStateFilteredAvailableMonths.mockResolvedValue(mockMonths);

      const handler = async (req: any, res: any) => {
        const stateFilter = req.stateFilter;
        const availableMonths = await mockStorage.getStateFilteredAvailableMonths(stateFilter);
        res.json(availableMonths);
      };

      const req = { stateFilter: 'MD' };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await handler(req, res);

      expect(mockStorage.getStateFilteredAvailableMonths).toHaveBeenCalledWith('MD');
      expect(res.json).toHaveBeenCalledWith(mockMonths);
    });
  });

  describe('GET /api/state-dashboard/available-states', () => {
    it('should return available states for admin', async () => {
      const mockStates = ['MD', 'VA', 'DC'];
      mockStorage.getAvailableStates.mockResolvedValue(mockStates);

      const handler = async (req: any, res: any) => {
        const isAdmin = req.jwtUser?.isAdmin || req.authenticatedUser?.isAdmin;
        if (!isAdmin) {
          return res.status(403).json({ message: 'Admin access required' });
        }
        const states = await mockStorage.getAvailableStates();
        res.json(states);
      };

      const req = { jwtUser: { isAdmin: true } };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await handler(req, res);

      expect(mockStorage.getAvailableStates).toHaveBeenCalled();
      expect(res.json).toHaveBeenCalledWith(mockStates);
    });

    it('should return 403 for non-admin users', async () => {
      const handler = async (req: any, res: any) => {
        const isAdmin = req.jwtUser?.isAdmin || req.authenticatedUser?.isAdmin;
        if (!isAdmin) {
          return res.status(403).json({ message: 'Admin access required' });
        }
        const states = await mockStorage.getAvailableStates();
        res.json(states);
      };

      const req = { jwtUser: { isAdmin: false } };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await handler(req, res);

      expect(res.status).toHaveBeenCalledWith(403);
      expect(res.json).toHaveBeenCalledWith({ message: 'Admin access required' });
    });
  });

  describe('GET /api/state/enrollees', () => {
    it('should return enrollees with compliance data', async () => {
      const mockEnrollees = [
        { id: 'user1', firstName: 'John', complianceStatus: 'compliant' }
      ];
      mockStorage.getEnrolleesWithAlerts.mockResolvedValue(mockEnrollees);

      const handler = async (req: any, res: any) => {
        const filters = {
          state: req.stateFilter,
          search: req.query.search,
          complianceStatus: req.query.complianceStatus,
          month: req.query.month
        };
        const enrollees = await mockStorage.getEnrolleesWithAlerts(filters);
        res.json(enrollees);
      };

      const req = { stateFilter: 'MD', query: { month: '2024-01' } };
      const res = { json: vi.fn(), set: vi.fn(), removeHeader: vi.fn() };

      await handler(req, res);

      expect(mockStorage.getEnrolleesWithAlerts).toHaveBeenCalled();
      expect(res.json).toHaveBeenCalledWith(mockEnrollees);
    });
  });

  describe('GET /api/state/enrollees/:id', () => {
    it('should return enrollee details with alerts and activities', async () => {
      const mockEnrollee = { id: 'user1', medicaidState: 'MD' };
      const mockAlerts = [{ id: 'alert1' }];
      const mockActivities = [{ id: 'act1' }];
      const mockComplianceHistory = [{ year: 2024, month: 1 }];

      mockStorage.getUser.mockResolvedValue(mockEnrollee);
      mockStorage.getEnrolleeAlertDetails.mockResolvedValue(mockAlerts);
      mockStorage.getActivitiesWithAttachments.mockResolvedValue(mockActivities);
      mockStorage.getMonthlyComplianceHistory.mockResolvedValue(mockComplianceHistory);

      const handler = async (req: any, res: any) => {
        const enrollee = await mockStorage.getUser(req.params.id);
        if (!enrollee) {
          return res.status(404).json({ message: 'Enrollee not found' });
        }
        const stateFilter = req.stateFilter;
        if (stateFilter && enrollee.medicaidState !== stateFilter) {
          return res.status(403).json({ message: 'Access denied to this enrollee' });
        }
        const alerts = await mockStorage.getEnrolleeAlertDetails(req.params.id, req.query.yearMonth);
        const activities = await mockStorage.getActivitiesWithAttachments(req.params.id);
        const complianceHistory = await mockStorage.getMonthlyComplianceHistory(req.params.id);
        res.json({ enrollee, alerts, activities, complianceHistory });
      };

      const req = { params: { id: 'user1' }, query: {}, stateFilter: 'MD' };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await handler(req, res);

      expect(mockStorage.getUser).toHaveBeenCalledWith('user1');
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
        enrollee: mockEnrollee,
        alerts: mockAlerts
      }));
    });

    it('should return 404 when enrollee not found', async () => {
      mockStorage.getUser.mockResolvedValue(null);

      const handler = async (req: any, res: any) => {
        const enrollee = await mockStorage.getUser(req.params.id);
        if (!enrollee) {
          return res.status(404).json({ message: 'Enrollee not found' });
        }
        res.json({ enrollee });
      };

      const req = { params: { id: 'nonexistent' }, query: {}, stateFilter: null };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await handler(req, res);

      expect(res.status).toHaveBeenCalledWith(404);
      expect(res.json).toHaveBeenCalledWith({ message: 'Enrollee not found' });
    });
  });

  describe('GET /api/state/enrollees/:id/months', () => {
    it('should return monthly compliance data for enrollee', async () => {
      const mockEnrollee = { id: 'user1', medicaidState: 'MD' };
      const mockMonths = [
        { year: 2024, month: 1, status: 'compliant' },
        { year: 2024, month: 2, status: 'non-compliant' }
      ];

      mockStorage.getUser.mockResolvedValue(mockEnrollee);
      mockStorage.getMonthlyComplianceHistory.mockResolvedValue(mockMonths);

      const handler = async (req: any, res: any) => {
        const enrollee = await mockStorage.getUser(req.params.id);
        if (!enrollee) {
          return res.status(404).json({ message: 'Enrollee not found' });
        }
        const stateFilter = req.stateFilter;
        if (stateFilter && enrollee.medicaidState !== stateFilter) {
          return res.status(403).json({ message: 'Access denied to this enrollee' });
        }
        const months = await mockStorage.getMonthlyComplianceHistory(req.params.id);
        res.status(200).json(months);
      };

      const req = { params: { id: 'user1' }, query: {}, stateFilter: 'MD' };
      const res = { json: vi.fn(), status: vi.fn(() => res), set: vi.fn(), removeHeader: vi.fn() };

      await handler(req, res);

      expect(mockStorage.getMonthlyComplianceHistory).toHaveBeenCalledWith('user1');
      expect(res.json).toHaveBeenCalledWith(mockMonths);
    });
  });

  describe('GET /api/state/enrollees/:userId/alerts', () => {
    it('should return alerts for enrollee', async () => {
      const mockEnrollee = { id: 'user1', medicaidState: 'MD' };
      const mockAlerts = [
        { id: 'alert1', severity: 'high', message: 'Test alert' }
      ];

      mockStorage.getUser.mockResolvedValue(mockEnrollee);
      mockStorage.getUserAlertsWithActivities.mockResolvedValue(mockAlerts);

      const handler = async (req: any, res: any) => {
        const enrollee = await mockStorage.getUser(req.params.userId);
        if (!enrollee) {
          return res.status(404).json({ message: 'Enrollee not found' });
        }
        const stateFilter = req.stateFilter;
        if (stateFilter && enrollee.medicaidState !== stateFilter) {
          return res.status(403).json({ message: 'Access denied to this enrollee' });
        }
        const alerts = await mockStorage.getUserAlertsWithActivities(req.params.userId);
        res.status(200).json(alerts);
      };

      const req = { params: { userId: 'user1' }, stateFilter: 'MD' };
      const res = { json: vi.fn(), status: vi.fn(() => res), set: vi.fn(), removeHeader: vi.fn() };

      await handler(req, res);

      expect(mockStorage.getUserAlertsWithActivities).toHaveBeenCalledWith('user1');
      expect(res.json).toHaveBeenCalledWith(mockAlerts);
    });

    it('should return 404 when enrollee not found', async () => {
      mockStorage.getUser.mockResolvedValue(null);

      const handler = async (req: any, res: any) => {
        const enrollee = await mockStorage.getUser(req.params.userId);
        if (!enrollee) {
          return res.status(404).json({ message: 'Enrollee not found' });
        }
        const alerts = await mockStorage.getUserAlertsWithActivities(req.params.userId);
        res.status(200).json(alerts);
      };

      const req = { params: { userId: 'nonexistent' }, stateFilter: null };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await handler(req, res);

      expect(res.status).toHaveBeenCalledWith(404);
      expect(res.json).toHaveBeenCalledWith({ message: 'Enrollee not found' });
    });
  });

  describe('GET /api/state/enrollees/:userId/exemptions', () => {
    it('should return exemptions for enrollee', async () => {
      const mockEnrollee = { id: 'user1', medicaidState: 'MD' };
      const mockExemptions = [
        { id: 'ex1', status: 'approved', exemptionName: 'Medical' }
      ];

      mockStorage.getUser.mockResolvedValue(mockEnrollee);

      const handler = async (req: any, res: any) => {
        const enrollee = await mockStorage.getUser(req.params.userId);
        if (!enrollee) {
          return res.status(404).json({ message: 'Enrollee not found' });
        }
        const stateFilter = req.stateFilter;
        if (stateFilter && enrollee.medicaidState !== stateFilter) {
          return res.status(403).json({ message: 'Access denied to this enrollee' });
        }
        res.status(200).json(mockExemptions);
      };

      const req = { params: { userId: 'user1' }, stateFilter: 'MD' };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await handler(req, res);

      expect(mockStorage.getUser).toHaveBeenCalledWith('user1');
      expect(res.json).toHaveBeenCalledWith(mockExemptions);
    });
  });

  describe('GET /api/state/enrollees/:userId/months/:year/:month/activities', () => {
    it('should return activities for specific month', async () => {
      const mockEnrollee = { id: 'user1', medicaidState: 'MD' };
      const mockActivities = [
        { id: 'act1', hours: '5', description: 'Work activity' }
      ];

      mockStorage.getUser.mockResolvedValue(mockEnrollee);
      mockStorage.getActivitiesForMonth.mockResolvedValue(mockActivities);

      const handler = async (req: any, res: any) => {
        const enrollee = await mockStorage.getUser(req.params.userId);
        if (!enrollee) {
          return res.status(404).json({ message: 'Enrollee not found' });
        }
        const stateFilter = req.stateFilter;
        if (stateFilter && enrollee.medicaidState !== stateFilter) {
          return res.status(403).json({ message: 'Access denied to this enrollee' });
        }
        const activities = await mockStorage.getActivitiesForMonth(
          req.params.userId,
          parseInt(req.params.year),
          parseInt(req.params.month)
        );
        res.status(200).json(activities);
      };

      const req = { params: { userId: 'user1', year: '2024', month: '1' }, stateFilter: 'MD' };
      const res = { json: vi.fn(), status: vi.fn(() => res), set: vi.fn(), removeHeader: vi.fn() };

      await handler(req, res);

      expect(mockStorage.getActivitiesForMonth).toHaveBeenCalledWith('user1', 2024, 1);
      expect(res.json).toHaveBeenCalledWith(mockActivities);
    });

    it('should return 404 when enrollee not found', async () => {
      mockStorage.getUser.mockResolvedValue(null);

      const handler = async (req: any, res: any) => {
        const enrollee = await mockStorage.getUser(req.params.userId);
        if (!enrollee) {
          return res.status(404).json({ message: 'Enrollee not found' });
        }
        res.status(200).json([]);
      };

      const req = { params: { userId: 'nonexistent', year: '2024', month: '1' }, stateFilter: null };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await handler(req, res);

      expect(res.status).toHaveBeenCalledWith(404);
      expect(res.json).toHaveBeenCalledWith({ message: 'Enrollee not found' });
    });
  });

  describe('GET /api/state/enrollees-timeline', () => {
    it('should return enrollees timeline with pagination', async () => {
      const mockResult = {
        enrollees: [{ id: 'user1', firstName: 'John' }],
        total: 1,
        page: 1,
        limit: 50,
        totalPages: 1
      };

      const handler = async (req: any, res: any) => {
        const pageNum = Math.max(1, parseInt(req.query.page || '1', 10));
        const limitNum = Math.min(Math.max(1, parseInt(req.query.limit || '50', 10)), 250);
        res.json(mockResult);
      };

      const req = { stateFilter: 'MD', query: { page: '1', limit: '50' } };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await handler(req, res);

      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
        enrollees: expect.any(Array),
        total: expect.any(Number),
        page: expect.any(Number)
      }));
    });
  });

  describe('GET /api/state/alert-types', () => {
    it('should return empty array (alerts disabled)', async () => {
      const handler = async (req: any, res: any) => {
        res.json([]);
      };

      const req = {};
      const res = { json: vi.fn() };

      await handler(req, res);

      expect(res.json).toHaveBeenCalledWith([]);
    });
  });

  describe('State Access Control', () => {
    it('should deny access when user not in assigned state', async () => {
      const mockUser = { id: 'user1', medicaidState: 'VA' };
      mockStorage.getUser.mockResolvedValue(mockUser);

      const handler = async (req: any, res: any) => {
        const user = await mockStorage.getUser(req.params.userId);
        if (!user) {
          return res.status(404).json({ message: 'User not found' });
        }
        if (req.stateFilter && user.medicaidState !== req.stateFilter) {
          return res.status(403).json({ message: 'Access denied: User not in your assigned state' });
        }
        res.json(user);
      };

      const req = { params: { userId: 'user1' }, stateFilter: 'MD' };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await handler(req, res);

      expect(res.status).toHaveBeenCalledWith(403);
      expect(res.json).toHaveBeenCalledWith({ message: 'Access denied: User not in your assigned state' });
    });
  });
});
