import { describe, it, expect, beforeEach, vi } from 'vitest';
import { type Express } from 'express';
import type { IStorage } from '../../storage';
import { setupExemptionManagementRoutes } from './exemption-management-api-routes';

describe('Exemption Management API Routes', () => {
  let mockApp: any;
  let mockStorage: any;
  let mockRequireAdmin: any;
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
      getAllUserExemptions: vi.fn(),
      getExemptionById: vi.fn(),
      getUser: vi.fn(),
      getMedicaidExemption: vi.fn(),
      updateUserExemptionHistory: vi.fn(),
      updateUser: vi.fn(),
      createRequiredHoursHistory: vi.fn()
    };

    mockRequireAdmin = vi.fn((req, res, next) => next());
    mockRequireAdminOrStatePortal = vi.fn((req, res, next) => next());
  });

  describe('Route Registration', () => {
    it('should register all exemption management routes', () => {
      setupExemptionManagementRoutes(mockApp, mockStorage, mockRequireAdmin, mockRequireAdminOrStatePortal);

      expect(mockApp.get).toHaveBeenCalledWith(
        '/api/admin/all-exemptions',
        expect.any(Function),
        expect.any(Function)
      );

      expect(mockApp.patch).toHaveBeenCalledWith(
        '/api/admin/exemptions/:id/status',
        expect.any(Function),
        expect.any(Function)
      );
    });
  });

  describe('GET /api/admin/all-exemptions', () => {
    it('should fetch all user exemptions', async () => {
      const mockExemptions = [
        { id: '1', userId: 'user1', exemptionName: 'Age 16-17' },
        { id: '2', userId: 'user2', exemptionName: 'Disability' }
      ];

      mockStorage.getAllUserExemptions.mockResolvedValue(mockExemptions);
      setupExemptionManagementRoutes(mockApp, mockStorage, mockRequireAdmin, mockRequireAdminOrStatePortal);

      const getHandler = mockApp.get.mock.calls[0][2];
      const req = {};
      const res = { json: vi.fn() };

      await getHandler(req, res);

      expect(mockStorage.getAllUserExemptions).toHaveBeenCalled();
      expect(res.json).toHaveBeenCalledWith(mockExemptions);
    });

    it('should handle errors', async () => {
      mockStorage.getAllUserExemptions.mockRejectedValue(new Error('Database error'));
      setupExemptionManagementRoutes(mockApp, mockStorage, mockRequireAdmin, mockRequireAdminOrStatePortal);

      const getHandler = mockApp.get.mock.calls[0][2];
      const req = {};
      const res = { json: vi.fn(), status: vi.fn(() => res) };
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      await getHandler(req, res);

      expect(res.status).toHaveBeenCalledWith(500);
      consoleSpy.mockRestore();
    });
  });

  describe('PATCH /api/admin/exemptions/:id/status', () => {
    it('should update exemption status to approved', async () => {
      const mockExemption = {
        id: '1',
        userId: 'user1',
        medicaidExemptionId: 'ex1',
        exemptionName: 'Age 16-17'
      };

      const mockUser = {
        id: 'user1',
        firstName: 'John',
        email: 'john@example.com',
        emailVerified: true,
        birthdate: new Date('2005-01-01')
      };

      const mockMedicaidExemption = {
        id: 'ex1',
        defaultAgeForExemption: 18
      };

      mockStorage.getExemptionById.mockResolvedValue(mockExemption);
      mockStorage.getUser.mockResolvedValue(mockUser);
      mockStorage.getMedicaidExemption.mockResolvedValue(mockMedicaidExemption);
      mockStorage.updateUserExemptionHistory.mockResolvedValue({
        ...mockExemption,
        status: 'approved'
      });

      setupExemptionManagementRoutes(mockApp, mockStorage, mockRequireAdmin, mockRequireAdminOrStatePortal);

      const patchHandler = mockApp.patch.mock.calls[0][2];
      const req = {
        params: { id: '1' },
        body: { status: 'approved', durationApprovedMonths: 12 },
        session: { userId: 'admin1' }
      };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await patchHandler(req, res);

      expect(mockStorage.getExemptionById).toHaveBeenCalledWith('1');
      expect(mockStorage.updateUserExemptionHistory).toHaveBeenCalled();
    });

    it('should return 404 when exemption not found', async () => {
      mockStorage.getExemptionById.mockResolvedValue(null);
      setupExemptionManagementRoutes(mockApp, mockStorage, mockRequireAdmin, mockRequireAdminOrStatePortal);

      const patchHandler = mockApp.patch.mock.calls[0][2];
      const req = {
        params: { id: '999' },
        body: { status: 'approved' },
        session: { userId: 'admin1' }
      };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await patchHandler(req, res);

      expect(res.status).toHaveBeenCalledWith(404);
    });

    it('should handle denied status with reason', async () => {
      const mockExemption = {
        id: '1',
        userId: 'user1',
        medicaidExemptionId: 'ex1',
        exemptionName: 'Test'
      };

      const mockUser = { id: 'user1', firstName: 'John' };

      mockStorage.getExemptionById.mockResolvedValue(mockExemption);
      mockStorage.getUser.mockResolvedValue(mockUser);
      mockStorage.getMedicaidExemption.mockResolvedValue(null);
      mockStorage.updateUserExemptionHistory.mockResolvedValue({
        ...mockExemption,
        status: 'denied'
      });

      setupExemptionManagementRoutes(mockApp, mockStorage, mockRequireAdmin, mockRequireAdminOrStatePortal);

      const patchHandler = mockApp.patch.mock.calls[0][2];
      const req = {
        params: { id: '1' },
        body: { status: 'denied', denialReason: 'Missing documentation' },
        session: { userId: 'admin1' }
      };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await patchHandler(req, res);

      expect(mockStorage.updateUserExemptionHistory).toHaveBeenCalled();
    });
  });
});
