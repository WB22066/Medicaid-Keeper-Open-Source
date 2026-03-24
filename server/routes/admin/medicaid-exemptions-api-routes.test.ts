import { describe, it, expect, beforeEach, vi } from 'vitest';
import { type Express } from 'express';
import type { IStorage } from '../../storage';
import { setupMedicaidExemptionsRoutes } from './medicaid-exemptions-api-routes';

describe('Medicaid Exemptions API Routes', () => {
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
      getExemptionsByState: vi.fn(),
      ensureStateExemptionsExist: vi.fn(),
      updateMedicaidExemption: vi.fn(),
      resetStateExemptionsToDefaults: vi.fn()
    };

    mockRequireStatePortalAccess = vi.fn((req, res, next) => next());
  });

  describe('Route Registration', () => {
    it('should register all 4 medicaid exemption routes', () => {
      setupMedicaidExemptionsRoutes(mockApp, mockStorage, mockRequireStatePortalAccess);

      // Verify all 4 routes are registered
      expect(mockApp.get).toHaveBeenCalledWith(
        '/api/admin/medicaid-exemptions/:state',
        expect.any(Function),
        expect.any(Function)
      );

      expect(mockApp.post).toHaveBeenCalledWith(
        '/api/admin/medicaid-exemptions/:state/provision',
        expect.any(Function),
        expect.any(Function)
      );

      expect(mockApp.patch).toHaveBeenCalledWith(
        '/api/admin/medicaid-exemptions/:exemptionId',
        expect.any(Function),
        expect.any(Function)
      );

      expect(mockApp.post).toHaveBeenCalledWith(
        '/api/admin/medicaid-exemptions/:state/reset',
        expect.any(Function),
        expect.any(Function)
      );

      // Should have 2 GET, 2 POST, 1 PATCH
      expect(mockApp.get).toHaveBeenCalledTimes(1);
      expect(mockApp.post).toHaveBeenCalledTimes(2);
      expect(mockApp.patch).toHaveBeenCalledTimes(1);
    });

    it('should apply requireStatePortalAccess middleware to all routes', () => {
      setupMedicaidExemptionsRoutes(mockApp, mockStorage, mockRequireStatePortalAccess);

      // All routes should use the middleware
      const allCalls = [
        ...mockApp.get.mock.calls,
        ...mockApp.post.mock.calls,
        ...mockApp.patch.mock.calls
      ];

      allCalls.forEach((call: any[]) => {
        // Second argument should be the middleware
        expect(call[1]).toBe(mockRequireStatePortalAccess);
      });
    });
  });

  describe('GET /api/admin/medicaid-exemptions/:state', () => {
    it('should fetch exemptions for a state successfully', async () => {
      const mockExemptions = [
        { id: '1', exemptionName: 'Age 16-17', state: 'NY' },
        { id: '2', exemptionName: 'Disability', state: 'NY' }
      ];

      mockStorage.getExemptionsByState.mockResolvedValue(mockExemptions);
      setupMedicaidExemptionsRoutes(mockApp, mockStorage, mockRequireStatePortalAccess);

      const getHandler = mockApp.get.mock.calls[0][2];
      const req = { params: { state: 'NY' } };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await getHandler(req, res);

      expect(mockStorage.getExemptionsByState).toHaveBeenCalledWith('NY');
      expect(res.json).toHaveBeenCalledWith(mockExemptions);
    });

    it('should handle errors when fetching exemptions', async () => {
      mockStorage.getExemptionsByState.mockRejectedValue(new Error('Database error'));
      setupMedicaidExemptionsRoutes(mockApp, mockStorage, mockRequireStatePortalAccess);

      const getHandler = mockApp.get.mock.calls[0][2];
      const req = { params: { state: 'NY' } };
      const res = { json: vi.fn(), status: vi.fn(() => res) };
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      await getHandler(req, res);

      expect(res.status).toHaveBeenCalledWith(500);
      expect(res.json).toHaveBeenCalledWith({ message: 'Failed to fetch medicaid exemptions' });
      consoleSpy.mockRestore();
    });
  });

  describe('POST /api/admin/medicaid-exemptions/:state/provision', () => {
    it('should provision exemptions for a state', async () => {
      const mockExemptions = [
        { id: '1', exemptionName: 'Age 16-17', state: 'TX' }
      ];

      mockStorage.ensureStateExemptionsExist.mockResolvedValue(undefined);
      mockStorage.getExemptionsByState.mockResolvedValue(mockExemptions);
      setupMedicaidExemptionsRoutes(mockApp, mockStorage, mockRequireStatePortalAccess);

      const postHandler = mockApp.post.mock.calls[0][2];
      const req = { params: { state: 'TX' } };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await postHandler(req, res);

      expect(mockStorage.ensureStateExemptionsExist).toHaveBeenCalledWith('TX');
      expect(mockStorage.getExemptionsByState).toHaveBeenCalledWith('TX');
      expect(res.json).toHaveBeenCalledWith(mockExemptions);
    });

    it('should handle errors during provisioning', async () => {
      mockStorage.ensureStateExemptionsExist.mockRejectedValue(new Error('Provisioning failed'));
      setupMedicaidExemptionsRoutes(mockApp, mockStorage, mockRequireStatePortalAccess);

      const postHandler = mockApp.post.mock.calls[0][2];
      const req = { params: { state: 'TX' } };
      const res = { json: vi.fn(), status: vi.fn(() => res) };
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      await postHandler(req, res);

      expect(res.status).toHaveBeenCalledWith(500);
      expect(res.json).toHaveBeenCalledWith({ message: 'Failed to provision medicaid exemptions' });
      consoleSpy.mockRestore();
    });
  });

  describe('PATCH /api/admin/medicaid-exemptions/:exemptionId', () => {
    it('should update an exemption with allowed fields', async () => {
      const mockUpdated = { id: '1', exemptionName: 'Updated Name', isActive: true };
      mockStorage.updateMedicaidExemption.mockResolvedValue(mockUpdated);
      setupMedicaidExemptionsRoutes(mockApp, mockStorage, mockRequireStatePortalAccess);

      const patchHandler = mockApp.patch.mock.calls[0][2];
      const req = {
        params: { exemptionId: '1' },
        body: { exemptionName: 'Updated Name', isActive: true }
      };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await patchHandler(req, res);

      expect(mockStorage.updateMedicaidExemption).toHaveBeenCalledWith('1', {
        exemptionName: 'Updated Name',
        isActive: true
      });
      expect(res.json).toHaveBeenCalledWith(mockUpdated);
    });

    it('should reject invalid field updates', async () => {
      setupMedicaidExemptionsRoutes(mockApp, mockStorage, mockRequireStatePortalAccess);

      const patchHandler = mockApp.patch.mock.calls[0][2];
      const req = {
        params: { exemptionId: '1' },
        body: { state: 'NY', createdAt: new Date() } // Invalid fields
      };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await patchHandler(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({
        message: 'Only exemption details can be modified'
      });
      expect(mockStorage.updateMedicaidExemption).not.toHaveBeenCalled();
    });

    it('should return 404 when exemption not found', async () => {
      mockStorage.updateMedicaidExemption.mockResolvedValue(null);
      setupMedicaidExemptionsRoutes(mockApp, mockStorage, mockRequireStatePortalAccess);

      const patchHandler = mockApp.patch.mock.calls[0][2];
      const req = {
        params: { exemptionId: '999' },
        body: { exemptionName: 'Updated' }
      };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await patchHandler(req, res);

      expect(res.status).toHaveBeenCalledWith(404);
      expect(res.json).toHaveBeenCalledWith({ message: 'Medicaid exemption not found' });
    });

    it('should handle update errors', async () => {
      mockStorage.updateMedicaidExemption.mockRejectedValue(new Error('Update failed'));
      setupMedicaidExemptionsRoutes(mockApp, mockStorage, mockRequireStatePortalAccess);

      const patchHandler = mockApp.patch.mock.calls[0][2];
      const req = {
        params: { exemptionId: '1' },
        body: { exemptionName: 'Updated' }
      };
      const res = { json: vi.fn(), status: vi.fn(() => res) };
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      await patchHandler(req, res);

      expect(res.status).toHaveBeenCalledWith(500);
      expect(res.json).toHaveBeenCalledWith({ message: 'Failed to update medicaid exemption' });
      consoleSpy.mockRestore();
    });
  });

  describe('POST /api/admin/medicaid-exemptions/:state/reset', () => {
    it('should reset exemptions for a state to defaults', async () => {
      const mockExemptions = [
        { id: '1', exemptionName: 'Default Age 16-17', state: 'CA' }
      ];

      mockStorage.resetStateExemptionsToDefaults.mockResolvedValue(undefined);
      mockStorage.getExemptionsByState.mockResolvedValue(mockExemptions);
      setupMedicaidExemptionsRoutes(mockApp, mockStorage, mockRequireStatePortalAccess);

      const postHandler = mockApp.post.mock.calls[1][2]; // Second post handler
      const req = { params: { state: 'CA' } };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await postHandler(req, res);

      expect(mockStorage.resetStateExemptionsToDefaults).toHaveBeenCalledWith('CA');
      expect(mockStorage.getExemptionsByState).toHaveBeenCalledWith('CA');
      expect(res.json).toHaveBeenCalledWith(mockExemptions);
    });

    it('should handle errors during reset', async () => {
      mockStorage.resetStateExemptionsToDefaults.mockRejectedValue(new Error('Reset failed'));
      setupMedicaidExemptionsRoutes(mockApp, mockStorage, mockRequireStatePortalAccess);

      const postHandler = mockApp.post.mock.calls[1][2];
      const req = { params: { state: 'CA' } };
      const res = { json: vi.fn(), status: vi.fn(() => res) };
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      await postHandler(req, res);

      expect(res.status).toHaveBeenCalledWith(500);
      expect(res.json).toHaveBeenCalledWith({ message: 'Failed to reset medicaid exemptions' });
      consoleSpy.mockRestore();
    });
  });
});
