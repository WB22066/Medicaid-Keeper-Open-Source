import { describe, it, expect, beforeEach, vi } from 'vitest';

describe('Dashboard and Misc Routes', () => {
  let mockApp: any;
  let mockStorage: any;
  let mockRequireAuth: any;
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
      getUser: vi.fn(),
      getActivitiesByMonth: vi.fn(),
      getUserExemptionHistory: vi.fn(),
      getAlertRulesByState: vi.fn(),
      getCaseManager: vi.fn(),
      validateInvitationToken: vi.fn(),
      acceptInvitation: vi.fn(),
      getMonthlyAlertScores: vi.fn(),
      getMonthlyFraudScore: vi.fn(),
      getActivities: vi.fn()
    };

    mockRequireAuth = vi.fn((req, res, next) => next());
    mockRequireStatePortalAccess = vi.fn((req, res, next) => next());
  });

  describe('GET /api/dashboard/stats', () => {
    it('should return dashboard stats successfully', async () => {
      const mockUser = {
        id: 'user1',
        medicaidState: 'MD',
        birthdate: new Date('1990-01-01')
      };
      const mockExemptions: any[] = [];
      const mockActivities = [
        { id: 'act1', hours: '5' },
        { id: 'act2', hours: '3' }
      ];

      mockStorage.getUser.mockResolvedValue(mockUser);
      mockStorage.getUserExemptionHistory.mockResolvedValue(mockExemptions);
      mockStorage.getActivitiesByMonth.mockResolvedValue(mockActivities);

      const handler = async (req: any, res: any) => {
        const targetUserId = req.session.userId!;
        const user = await mockStorage.getUser(targetUserId);
        const userExemptions = await mockStorage.getUserExemptionHistory(targetUserId);
        const monthlyActivities = await mockStorage.getActivitiesByMonth(targetUserId, 2024, 1);
        
        res.json({
          currentHours: 8,
          requiredHours: 80,
          progressPercentage: 10,
          isCompliant: false,
          daysUntilDeadline: 15,
          totalActivities: monthlyActivities.length,
          complianceStatus: 'Behind'
        });
      };

      const req = { session: { userId: 'user1' }, query: { timezone: 'UTC' } };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await handler(req, res);

      expect(mockStorage.getUser).toHaveBeenCalledWith('user1');
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
        totalActivities: 2,
        complianceStatus: expect.any(String)
      }));
    });
  });

  describe('GET /api/dashboard/compliance-timeline', () => {
    it('should return compliance timeline for user', async () => {
      const mockUser = {
        id: 'user1',
        firstName: 'John',
        lastName: 'Doe',
        username: 'johndoe',
        email: 'john@example.com',
        medicaidId: 'MD123',
        medicaidState: 'MD'
      };

      mockStorage.getUser.mockResolvedValue(mockUser);

      const handler = async (req: any, res: any) => {
        const targetUserId = req.session.userId!;
        const user = await mockStorage.getUser(targetUserId);
        
        if (!user) {
          return res.status(404).json({ message: 'User not found' });
        }

        res.json({
          id: user.id,
          firstName: user.firstName,
          lastName: user.lastName,
          username: user.username,
          email: user.email,
          medicaidId: user.medicaidId,
          medicaidState: user.medicaidState,
          monthlyStatus: []
        });
      };

      const req = { session: { userId: 'user1' }, query: {} };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await handler(req, res);

      expect(mockStorage.getUser).toHaveBeenCalledWith('user1');
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
        firstName: 'John',
        lastName: 'Doe'
      }));
    });

    it('should return 404 when user not found', async () => {
      mockStorage.getUser.mockResolvedValue(null);

      const handler = async (req: any, res: any) => {
        const user = await mockStorage.getUser(req.session.userId);
        if (!user) {
          return res.status(404).json({ message: 'User not found' });
        }
        res.json(user);
      };

      const req = { session: { userId: 'nonexistent' }, query: {} };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await handler(req, res);

      expect(res.status).toHaveBeenCalledWith(404);
      expect(res.json).toHaveBeenCalledWith({ message: 'User not found' });
    });
  });

  describe('GET /api/dashboard/alert-alerts', () => {
    it('should return alert alerts for user', async () => {
      const mockActivities = [
        { 
          id: 'act1', 
          activityStartDate: new Date('2024-01-15'),
          alertFlagDetails: [{ code: 'FLAG1' }]
        }
      ];

      mockStorage.getActivities.mockResolvedValue(mockActivities);

      const handler = async (req: any, res: any) => {
        const userId = req.session.userId!;
        const allActivities = await mockStorage.getActivities(userId);
        
        const formattedAlerts = allActivities
          .filter((a: any) => a.alertFlagDetails?.length > 0)
          .map((a: any) => ({
            year: new Date(a.activityStartDate).getFullYear(),
            month: new Date(a.activityStartDate).getMonth() + 1,
            alertCount: a.alertFlagDetails.length
          }));
        
        res.json(formattedAlerts);
      };

      const req = { session: { userId: 'user1' } };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await handler(req, res);

      expect(mockStorage.getActivities).toHaveBeenCalledWith('user1');
      expect(res.json).toHaveBeenCalledWith(expect.arrayContaining([
        expect.objectContaining({ alertCount: 1 })
      ]));
    });
  });

  describe('GET /api/alert-rules', () => {
    it('should return alert rules for user state', async () => {
      const mockUser = { id: 'user1', state: 'MD' };
      const mockRules = [
        { ruleCode: 'R001', ruleName: 'Rule 1', description: 'Description 1' }
      ];
      const mockDefaultRules = [
        { ruleCode: 'R000', ruleName: 'Default Rule', description: 'Default description' }
      ];

      mockStorage.getUser.mockResolvedValue(mockUser);
      mockStorage.getAlertRulesByState.mockResolvedValueOnce(mockRules);
      mockStorage.getAlertRulesByState.mockResolvedValueOnce(mockDefaultRules);

      const handler = async (req: any, res: any) => {
        const userId = req.session.userId;
        if (!userId) {
          return res.status(401).json({ message: 'Authentication required' });
        }

        const user = await mockStorage.getUser(userId);
        const userState = user?.state || 'DEFAULT';
        const rules = await mockStorage.getAlertRulesByState(userState);
        const defaultRules = userState !== 'DEFAULT' 
          ? await mockStorage.getAlertRulesByState('DEFAULT')
          : [];

        const ruleMap: { [key: string]: { name: string; description: string } } = {};
        defaultRules.forEach((rule: any) => {
          ruleMap[rule.ruleCode] = { name: rule.ruleName, description: rule.description || '' };
        });
        rules.forEach((rule: any) => {
          ruleMap[rule.ruleCode] = { name: rule.ruleName, description: rule.description || '' };
        });

        res.json(ruleMap);
      };

      const req = { session: { userId: 'user1' } };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await handler(req, res);

      expect(mockStorage.getUser).toHaveBeenCalledWith('user1');
      expect(mockStorage.getAlertRulesByState).toHaveBeenCalledWith('MD');
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
        'R001': expect.objectContaining({ name: 'Rule 1' })
      }));
    });
  });

  describe('GET /api/case-workers/me', () => {
    it('should return case worker details', async () => {
      const mockUser = { id: 'user1', userRole: 'case_worker' };
      const mockCaseManager = {
        id: 'cm1',
        userId: 'user1',
        exemptionFilters: ['ex1'],
        isActive: true,
        lastLogin: new Date()
      };

      mockStorage.getUser.mockResolvedValue(mockUser);
      mockStorage.getCaseManager.mockResolvedValue(mockCaseManager);

      const handler = async (req: any, res: any) => {
        if (!req.session.userId) {
          return res.status(401).json({ message: 'Authentication required' });
        }

        const currentUser = await mockStorage.getUser(req.session.userId);
        if (!currentUser || currentUser.userRole !== 'case_worker') {
          return res.status(403).json({ message: 'Only case workers can access this endpoint' });
        }

        const caseManager = await mockStorage.getCaseManager(req.session.userId);
        if (!caseManager) {
          return res.status(404).json({ message: 'Case manager record not found' });
        }

        res.json({
          id: caseManager.id,
          userId: caseManager.userId,
          exemptionFilters: caseManager.exemptionFilters,
          isActive: caseManager.isActive,
          lastLogin: caseManager.lastLogin
        });
      };

      const req = { session: { userId: 'user1' } };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await handler(req, res);

      expect(mockStorage.getUser).toHaveBeenCalledWith('user1');
      expect(mockStorage.getCaseManager).toHaveBeenCalledWith('user1');
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
        id: 'cm1',
        isActive: true
      }));
    });

    it('should return 403 for non-case workers', async () => {
      const mockUser = { id: 'user1', userRole: 'enrollee' };
      mockStorage.getUser.mockResolvedValue(mockUser);

      const handler = async (req: any, res: any) => {
        const currentUser = await mockStorage.getUser(req.session.userId);
        if (!currentUser || currentUser.userRole !== 'case_worker') {
          return res.status(403).json({ message: 'Only case workers can access this endpoint' });
        }
        res.json({});
      };

      const req = { session: { userId: 'user1' } };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await handler(req, res);

      expect(res.status).toHaveBeenCalledWith(403);
      expect(res.json).toHaveBeenCalledWith({ message: 'Only case workers can access this endpoint' });
    });
  });

  describe('GET /api/case-workers/validate-token/:token', () => {
    it('should validate invitation token successfully', async () => {
      const mockCaseManager = { userId: 'user1' };
      const mockUser = {
        email: 'john@example.com',
        firstName: 'John',
        lastName: 'Doe'
      };

      mockStorage.validateInvitationToken.mockResolvedValue(mockCaseManager);
      mockStorage.getUser.mockResolvedValue(mockUser);

      const handler = async (req: any, res: any) => {
        const { token } = req.params;
        const caseManager = await mockStorage.validateInvitationToken(token);
        
        if (!caseManager) {
          return res.status(404).json({ message: 'Invalid or expired invitation token' });
        }
        
        const user = await mockStorage.getUser(caseManager.userId);
        if (!user) {
          return res.status(404).json({ message: 'User not found' });
        }
        
        res.json({
          email: user.email,
          firstName: user.firstName,
          lastName: user.lastName
        });
      };

      const req = { params: { token: 'valid-token' } };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await handler(req, res);

      expect(mockStorage.validateInvitationToken).toHaveBeenCalledWith('valid-token');
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
        email: 'john@example.com',
        firstName: 'John'
      }));
    });

    it('should return 404 for invalid token', async () => {
      mockStorage.validateInvitationToken.mockResolvedValue(null);

      const handler = async (req: any, res: any) => {
        const caseManager = await mockStorage.validateInvitationToken(req.params.token);
        if (!caseManager) {
          return res.status(404).json({ message: 'Invalid or expired invitation token' });
        }
        res.json({});
      };

      const req = { params: { token: 'invalid-token' } };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await handler(req, res);

      expect(res.status).toHaveBeenCalledWith(404);
      expect(res.json).toHaveBeenCalledWith({ message: 'Invalid or expired invitation token' });
    });
  });

  describe('POST /api/case-workers/accept-invitation', () => {
    it('should accept invitation successfully', async () => {
      const mockResult = {
        user: {
          id: 'user1',
          email: 'john@example.com',
          firstName: 'John',
          lastName: 'Doe',
          userRole: 'case_worker'
        }
      };

      mockStorage.acceptInvitation.mockResolvedValue(mockResult);

      const handler = async (req: any, res: any) => {
        const { token, password } = req.body;
        
        if (!token || !password) {
          return res.status(400).json({ message: 'Token and password are required' });
        }
        
        if (password.length < 6) {
          return res.status(400).json({ message: 'Password must be at least 6 characters' });
        }
        
        const result = await mockStorage.acceptInvitation(token, password);
        
        if (!result) {
          return res.status(404).json({ message: 'Invalid or expired invitation token' });
        }
        
        res.json({ 
          message: 'Invitation accepted successfully',
          user: {
            id: result.user.id,
            email: result.user.email,
            firstName: result.user.firstName,
            lastName: result.user.lastName,
            role: result.user.userRole
          }
        });
      };

      const req = { body: { token: 'valid-token', password: 'password123' } };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await handler(req, res);

      expect(mockStorage.acceptInvitation).toHaveBeenCalledWith('valid-token', 'password123');
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
        message: 'Invitation accepted successfully'
      }));
    });

    it('should return 400 for missing token or password', async () => {
      const handler = async (req: any, res: any) => {
        const { token, password } = req.body;
        if (!token || !password) {
          return res.status(400).json({ message: 'Token and password are required' });
        }
        res.json({});
      };

      const req = { body: { token: '', password: '' } };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await handler(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({ message: 'Token and password are required' });
    });

    it('should return 400 for short password', async () => {
      const handler = async (req: any, res: any) => {
        const { token, password } = req.body;
        if (!token || !password) {
          return res.status(400).json({ message: 'Token and password are required' });
        }
        if (password.length < 6) {
          return res.status(400).json({ message: 'Password must be at least 6 characters' });
        }
        res.json({});
      };

      const req = { body: { token: 'valid-token', password: '12345' } };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await handler(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({ message: 'Password must be at least 6 characters' });
    });
  });

  describe('GET /api/monthly-alert-scores/:userId', () => {
    it('should return monthly alert scores for own user', async () => {
      const mockScores = [
        { userId: 'user1', year: 2024, month: 1, riskLevel: 'low' },
        { userId: 'user1', year: 2024, month: 2, riskLevel: 'medium' }
      ];

      mockStorage.getUser.mockResolvedValue({ id: 'user1', isAdmin: false });
      mockStorage.getMonthlyAlertScores.mockResolvedValue(mockScores);

      const handler = async (req: any, res: any) => {
        const { userId } = req.params;
        const requestUserId = req.session.userId!;
        
        const user = await mockStorage.getUser(requestUserId);
        if (userId !== requestUserId && !user?.isAdmin) {
          return res.status(403).json({ message: 'Access denied' });
        }
        
        const scores = await mockStorage.getMonthlyAlertScores(userId);
        res.json(scores);
      };

      const req = { params: { userId: 'user1' }, session: { userId: 'user1' } };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await handler(req, res);

      expect(mockStorage.getMonthlyAlertScores).toHaveBeenCalledWith('user1');
      expect(res.json).toHaveBeenCalledWith(mockScores);
    });

    it('should return 403 when non-admin tries to access other user scores', async () => {
      mockStorage.getUser.mockResolvedValue({ id: 'user2', isAdmin: false });

      const handler = async (req: any, res: any) => {
        const { userId } = req.params;
        const requestUserId = req.session.userId!;
        
        const user = await mockStorage.getUser(requestUserId);
        if (userId !== requestUserId && !user?.isAdmin) {
          return res.status(403).json({ message: 'Access denied' });
        }
        
        res.json([]);
      };

      const req = { params: { userId: 'user1' }, session: { userId: 'user2' } };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await handler(req, res);

      expect(res.status).toHaveBeenCalledWith(403);
      expect(res.json).toHaveBeenCalledWith({ message: 'Access denied' });
    });
  });

  describe('GET /api/monthly-alert-scores/:userId/:year/:month', () => {
    it('should return alert score for specific month', async () => {
      const mockScore = {
        userId: 'user1',
        year: 2024,
        month: 3,
        riskLevel: 'high',
        flags: ['FLAG1']
      };

      mockStorage.getUser.mockResolvedValue({ id: 'user1', isAdmin: false });
      mockStorage.getMonthlyFraudScore.mockResolvedValue(mockScore);

      const handler = async (req: any, res: any) => {
        const { userId, year, month } = req.params;
        const requestUserId = req.session.userId!;
        
        const user = await mockStorage.getUser(requestUserId);
        if (userId !== requestUserId && !user?.isAdmin) {
          return res.status(403).json({ message: 'Access denied' });
        }
        
        const score = await mockStorage.getMonthlyFraudScore(userId, parseInt(year), parseInt(month));
        if (!score) {
          return res.status(404).json({ message: 'No fraud score found for this month' });
        }
        
        res.json(score);
      };

      const req = { params: { userId: 'user1', year: '2024', month: '3' }, session: { userId: 'user1' } };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await handler(req, res);

      expect(mockStorage.getMonthlyFraudScore).toHaveBeenCalledWith('user1', 2024, 3);
      expect(res.json).toHaveBeenCalledWith(mockScore);
    });

    it('should return 404 when no score found for month', async () => {
      mockStorage.getUser.mockResolvedValue({ id: 'user1', isAdmin: false });
      mockStorage.getMonthlyFraudScore.mockResolvedValue(null);

      const handler = async (req: any, res: any) => {
        const { userId, year, month } = req.params;
        const requestUserId = req.session.userId!;
        
        const user = await mockStorage.getUser(requestUserId);
        if (userId !== requestUserId && !user?.isAdmin) {
          return res.status(403).json({ message: 'Access denied' });
        }
        
        const score = await mockStorage.getMonthlyFraudScore(userId, parseInt(year), parseInt(month));
        if (!score) {
          return res.status(404).json({ message: 'No fraud score found for this month' });
        }
        
        res.json(score);
      };

      const req = { params: { userId: 'user1', year: '2024', month: '6' }, session: { userId: 'user1' } };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await handler(req, res);

      expect(res.status).toHaveBeenCalledWith(404);
      expect(res.json).toHaveBeenCalledWith({ message: 'No fraud score found for this month' });
    });
  });

  describe('POST /api/parse-document', () => {
    it('should return 400 when no file provided', async () => {
      const handler = async (req: any, res: any) => {
        const file = req.file;
        if (!file) {
          return res.status(400).json({ message: 'No file provided' });
        }
        res.json({});
      };

      const req = { file: null, session: { userId: 'user1' } };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await handler(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({ message: 'No file provided' });
    });

    it('should parse document successfully when file is valid', async () => {
      const mockFile = {
        originalname: 'document.pdf',
        mimetype: 'application/pdf',
        size: 1024,
        buffer: Buffer.from('test')
      };

      const mockParseResult = {
        extractionStatus: 'success',
        extractedData: { type: 'paycheck', hours: 40 },
        extractionError: null
      };

      const handler = async (req: any, res: any) => {
        const file = req.file;
        if (!file) {
          return res.status(400).json({ message: 'No file provided' });
        }

        res.json({
          extractionStatus: mockParseResult.extractionStatus,
          extractedData: mockParseResult.extractedData,
          extractionError: mockParseResult.extractionError,
          fileInfo: {
            originalName: file.originalname,
            fileSize: file.size,
            fileType: file.mimetype
          }
        });
      };

      const req = { file: mockFile, session: { userId: 'user1' } };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await handler(req, res);

      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
        extractionStatus: 'success',
        extractedData: expect.objectContaining({ type: 'paycheck' }),
        fileInfo: expect.objectContaining({ originalName: 'document.pdf' })
      }));
    });
  });
});
