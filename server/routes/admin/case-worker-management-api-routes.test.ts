import { describe, it, expect, beforeEach, vi } from 'vitest';
import type { IStorage } from '../../storage';
import { setupCaseWorkerManagementRoutes } from './case-worker-management-api-routes';

describe('Case Worker Management API Routes', () => {
  let mockApp: any;
  let mockStorage: any;
  let mockRequireAdminOrStatePortal: any;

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
      getUserByEmail: vi.fn(),
      createUser: vi.fn(),
      updateUserRole: vi.fn(),
      createCaseManager: vi.fn(),
      resendInvitation: vi.fn(),
      getCaseManagersByState: vi.fn(),
      updateCaseManagerFilters: vi.fn(),
      toggleCaseManagerActive: vi.fn()
    };

    mockRequireAdminOrStatePortal = vi.fn((req, res, next) => next());
  });

  describe('Route Registration', () => {
    it('should register all case worker management routes', () => {
      setupCaseWorkerManagementRoutes(mockApp, mockStorage, mockRequireAdminOrStatePortal);

      expect(mockApp.get).toHaveBeenCalledWith(
        '/api/admin/case-workers',
        expect.any(Function),
        expect.any(Function)
      );

      expect(mockApp.post).toHaveBeenCalledWith(
        '/api/admin/case-workers/invite',
        expect.any(Function),
        expect.any(Function)
      );

      expect(mockApp.put).toHaveBeenCalledWith(
        '/api/admin/case-workers/:userId/filters',
        expect.any(Function),
        expect.any(Function)
      );

      expect(mockApp.put).toHaveBeenCalledWith(
        '/api/admin/case-workers/:userId/role',
        expect.any(Function),
        expect.any(Function)
      );

      expect(mockApp.put).toHaveBeenCalledWith(
        '/api/admin/case-workers/:userId/active',
        expect.any(Function),
        expect.any(Function)
      );

      expect(mockApp.post).toHaveBeenCalledWith(
        '/api/admin/case-workers/:userId/resend-invitation',
        expect.any(Function),
        expect.any(Function)
      );
    });
  });

  describe('GET /api/admin/case-workers', () => {
    it('should fetch case workers for authenticated state', async () => {
      const mockCaseWorkers = [
        { id: 'cw1', firstName: 'John', lastName: 'Doe' },
        { id: 'cw2', firstName: 'Jane', lastName: 'Smith' }
      ];

      mockStorage.getUser.mockResolvedValue({
        id: 'user1',
        assignedState: 'CA'
      });
      mockStorage.getCaseManagersByState.mockResolvedValue(mockCaseWorkers);
      setupCaseWorkerManagementRoutes(mockApp, mockStorage, mockRequireAdminOrStatePortal);

      const getHandler = mockApp.get.mock.calls[0][2];
      const req = { session: { userId: 'user1' } };
      const res = { json: vi.fn() };

      await getHandler(req, res);

      expect(mockStorage.getCaseManagersByState).toHaveBeenCalledWith('CA');
      expect(res.json).toHaveBeenCalledWith(mockCaseWorkers);
    });

    it('should return 401 when not authenticated', async () => {
      setupCaseWorkerManagementRoutes(mockApp, mockStorage, mockRequireAdminOrStatePortal);

      const getHandler = mockApp.get.mock.calls[0][2];
      const req = { session: { userId: null } };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await getHandler(req, res);

      expect(res.status).toHaveBeenCalledWith(401);
    });
  });

  describe('POST /api/admin/case-workers/invite', () => {
    it('should invite a new case worker', async () => {
      const newUser = { id: 'new-cw', email: 'cw@example.com' };
      
      mockStorage.getUser.mockResolvedValue({
        id: 'admin1',
        assignedState: 'CA'
      });
      mockStorage.getUserByEmail.mockResolvedValue(null);
      mockStorage.createUser.mockResolvedValue(newUser);
      mockStorage.updateUserRole.mockResolvedValue(newUser);
      mockStorage.createCaseManager.mockResolvedValue({});
      mockStorage.resendInvitation.mockResolvedValue(true);

      setupCaseWorkerManagementRoutes(mockApp, mockStorage, mockRequireAdminOrStatePortal);

      const postHandler = mockApp.post.mock.calls[0][2];
      const req = {
        session: { userId: 'admin1' },
        body: {
          email: 'newcw@example.com',
          firstName: 'John',
          lastName: 'Worker'
        }
      };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await postHandler(req, res);

      expect(mockStorage.createUser).toHaveBeenCalled();
      expect(mockStorage.createCaseManager).toHaveBeenCalled();
    });

    it('should reject if email already exists', async () => {
      mockStorage.getUser.mockResolvedValue({
        id: 'admin1',
        assignedState: 'CA'
      });
      mockStorage.getUserByEmail.mockResolvedValue({
        id: 'existing',
        email: 'existing@example.com'
      });

      setupCaseWorkerManagementRoutes(mockApp, mockStorage, mockRequireAdminOrStatePortal);

      const postHandler = mockApp.post.mock.calls[0][2];
      const req = {
        session: { userId: 'admin1' },
        body: {
          email: 'existing@example.com',
          firstName: 'John',
          lastName: 'Doe'
        }
      };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await postHandler(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
    });
  });

  describe('PUT /api/admin/case-workers/:userId/filters', () => {
    it('should update exemption filters', async () => {
      const updatedCaseManager = { id: 'cm1', exemptionFilters: ['AGE_16_17'] };

      mockStorage.getUser.mockResolvedValueOnce({
        id: 'admin1',
        assignedState: 'CA'
      }).mockResolvedValueOnce({
        id: 'cw1',
        assignedState: 'CA'
      });

      mockStorage.updateCaseManagerFilters.mockResolvedValue(updatedCaseManager);
      setupCaseWorkerManagementRoutes(mockApp, mockStorage, mockRequireAdminOrStatePortal);

      const putHandler = mockApp.put.mock.calls[0][2];
      const req = {
        session: { userId: 'admin1' },
        params: { userId: 'cw1' },
        body: { exemptionFilters: ['AGE_16_17'] }
      };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await putHandler(req, res);

      expect(mockStorage.updateCaseManagerFilters).toHaveBeenCalled();
      expect(res.json).toHaveBeenCalledWith(updatedCaseManager);
    });
  });
});
