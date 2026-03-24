import { describe, it, expect, beforeEach, vi } from 'vitest';
import { type Express } from 'express';
import type { IStorage } from '../../storage';
import { setupRedeterminationConfigRoutes } from './redetermination-config-api-routes';

describe('Redetermination Config API Routes', () => {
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
      getRedeterminationConfigByState: vi.fn(),
      updateRedeterminationConfig: vi.fn(),
      resetStateRedeterminationConfigToDefaults: vi.fn()
    };

    mockRequireStatePortalAccess = vi.fn((req, res, next) => next());
  });

  describe('Route Registration', () => {
    it('should register all 3 redetermination config routes', () => {
      setupRedeterminationConfigRoutes(mockApp, mockStorage, mockRequireStatePortalAccess);

      // Verify all 3 routes are registered
      expect(mockApp.get).toHaveBeenCalledWith(
        '/api/admin/redetermination-config/:state',
        expect.any(Function),
        expect.any(Function)
      );

      expect(mockApp.put).toHaveBeenCalledWith(
        '/api/admin/redetermination-config/:state',
        expect.any(Function),
        expect.any(Function)
      );

      expect(mockApp.post).toHaveBeenCalledWith(
        '/api/admin/redetermination-config/:state/reset',
        expect.any(Function),
        expect.any(Function)
      );

      // Should have 1 GET, 1 PUT, 1 POST
      expect(mockApp.get).toHaveBeenCalledTimes(1);
      expect(mockApp.put).toHaveBeenCalledTimes(1);
      expect(mockApp.post).toHaveBeenCalledTimes(1);
    });

    it('should apply requireStatePortalAccess middleware to all routes', () => {
      setupRedeterminationConfigRoutes(mockApp, mockStorage, mockRequireStatePortalAccess);

      const allCalls = [
        ...mockApp.get.mock.calls,
        ...mockApp.put.mock.calls,
        ...mockApp.post.mock.calls
      ];

      allCalls.forEach((call: any[]) => {
        expect(call[1]).toBe(mockRequireStatePortalAccess);
      });
    });
  });

  describe('GET /api/admin/redetermination-config/:state', () => {
    it('should fetch redetermination config for a state successfully', async () => {
      const mockConfig = {
        id: '1',
        state: 'NY',
        reviewFrequencyMonths: 6,
        minCompliantMonthsToApprove: 3,
        minCompliantMonthsToFlag: 2,
        verificationMonthsRequired: 6
      };

      mockStorage.getRedeterminationConfigByState.mockResolvedValue(mockConfig);
      setupRedeterminationConfigRoutes(mockApp, mockStorage, mockRequireStatePortalAccess);

      const getHandler = mockApp.get.mock.calls[0][2];
      const req = { params: { state: 'NY' } };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await getHandler(req, res);

      expect(mockStorage.getRedeterminationConfigByState).toHaveBeenCalledWith('NY');
      expect(res.json).toHaveBeenCalledWith(mockConfig);
    });

    it('should return 404 when config not found', async () => {
      mockStorage.getRedeterminationConfigByState.mockResolvedValue(null);
      setupRedeterminationConfigRoutes(mockApp, mockStorage, mockRequireStatePortalAccess);

      const getHandler = mockApp.get.mock.calls[0][2];
      const req = { params: { state: 'UNKNOWN' } };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await getHandler(req, res);

      expect(res.status).toHaveBeenCalledWith(404);
      expect(res.json).toHaveBeenCalledWith({ message: 'Redetermination config not found' });
    });

    it('should handle errors when fetching config', async () => {
      mockStorage.getRedeterminationConfigByState.mockRejectedValue(new Error('Database error'));
      setupRedeterminationConfigRoutes(mockApp, mockStorage, mockRequireStatePortalAccess);

      const getHandler = mockApp.get.mock.calls[0][2];
      const req = { params: { state: 'NY' } };
      const res = { json: vi.fn(), status: vi.fn(() => res) };
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      await getHandler(req, res);

      expect(res.status).toHaveBeenCalledWith(500);
      expect(res.json).toHaveBeenCalledWith({ message: 'Failed to fetch redetermination config' });
      consoleSpy.mockRestore();
    });
  });

  describe('PUT /api/admin/redetermination-config/:state', () => {
    it('should update redetermination config with allowed fields', async () => {
      const mockUpdated = {
        id: '1',
        state: 'NY',
        reviewFrequencyMonths: 12,
        minCompliantMonthsToApprove: 6,
        minCompliantMonthsToFlag: 3,
        verificationMonthsRequired: 6
      };

      mockStorage.updateRedeterminationConfig.mockResolvedValue(mockUpdated);
      setupRedeterminationConfigRoutes(mockApp, mockStorage, mockRequireStatePortalAccess);

      const putHandler = mockApp.put.mock.calls[0][2];
      const req = {
        params: { state: 'NY' },
        body: {
          reviewFrequencyMonths: 12,
          minCompliantMonthsToApprove: 6,
          minCompliantMonthsToFlag: 3,
          verificationMonthsRequired: 6
        }
      };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await putHandler(req, res);

      expect(mockStorage.updateRedeterminationConfig).toHaveBeenCalledWith('NY', {
        reviewFrequencyMonths: 12,
        minCompliantMonthsToApprove: 6,
        minCompliantMonthsToFlag: 3,
        verificationMonthsRequired: 6
      });
      expect(res.json).toHaveBeenCalledWith(mockUpdated);
    });

    it('should reject invalid field updates', async () => {
      setupRedeterminationConfigRoutes(mockApp, mockStorage, mockRequireStatePortalAccess);

      const putHandler = mockApp.put.mock.calls[0][2];
      const req = {
        params: { state: 'NY' },
        body: { state: 'TX', createdAt: new Date() } // Invalid fields
      };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await putHandler(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({
        message: 'Only reviewFrequencyMonths, minCompliantMonthsToApprove, minCompliantMonthsToFlag, and verificationMonthsRequired can be modified'
      });
      expect(mockStorage.updateRedeterminationConfig).not.toHaveBeenCalled();
    });

    it('should return 404 when config not found', async () => {
      mockStorage.updateRedeterminationConfig.mockResolvedValue(null);
      setupRedeterminationConfigRoutes(mockApp, mockStorage, mockRequireStatePortalAccess);

      const putHandler = mockApp.put.mock.calls[0][2];
      const req = {
        params: { state: 'UNKNOWN' },
        body: { reviewFrequencyMonths: 12 }
      };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await putHandler(req, res);

      expect(res.status).toHaveBeenCalledWith(404);
      expect(res.json).toHaveBeenCalledWith({ message: 'Redetermination config not found' });
    });

    it('should handle update errors', async () => {
      mockStorage.updateRedeterminationConfig.mockRejectedValue(new Error('Update failed'));
      setupRedeterminationConfigRoutes(mockApp, mockStorage, mockRequireStatePortalAccess);

      const putHandler = mockApp.put.mock.calls[0][2];
      const req = {
        params: { state: 'NY' },
        body: { reviewFrequencyMonths: 12 }
      };
      const res = { json: vi.fn(), status: vi.fn(() => res) };
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      await putHandler(req, res);

      expect(res.status).toHaveBeenCalledWith(500);
      expect(res.json).toHaveBeenCalledWith({ message: 'Failed to update redetermination config' });
      consoleSpy.mockRestore();
    });
  });

  describe('POST /api/admin/redetermination-config/:state/reset', () => {
    it('should reset redetermination config for a state to defaults', async () => {
      const mockConfig = {
        id: '1',
        state: 'TX',
        reviewFrequencyMonths: 6,
        minCompliantMonthsToApprove: 3,
        minCompliantMonthsToFlag: 2,
        verificationMonthsRequired: 6
      };

      mockStorage.resetStateRedeterminationConfigToDefaults.mockResolvedValue(undefined);
      mockStorage.getRedeterminationConfigByState.mockResolvedValue(mockConfig);
      setupRedeterminationConfigRoutes(mockApp, mockStorage, mockRequireStatePortalAccess);

      const postHandler = mockApp.post.mock.calls[0][2];
      const req = { params: { state: 'TX' } };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await postHandler(req, res);

      expect(mockStorage.resetStateRedeterminationConfigToDefaults).toHaveBeenCalledWith('TX');
      expect(mockStorage.getRedeterminationConfigByState).toHaveBeenCalledWith('TX');
      expect(res.json).toHaveBeenCalledWith(mockConfig);
    });

    it('should handle errors during reset', async () => {
      mockStorage.resetStateRedeterminationConfigToDefaults.mockRejectedValue(new Error('Reset failed'));
      setupRedeterminationConfigRoutes(mockApp, mockStorage, mockRequireStatePortalAccess);

      const postHandler = mockApp.post.mock.calls[0][2];
      const req = { params: { state: 'TX' } };
      const res = { json: vi.fn(), status: vi.fn(() => res) };
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      await postHandler(req, res);

      expect(res.status).toHaveBeenCalledWith(500);
      expect(res.json).toHaveBeenCalledWith({ message: 'Failed to reset redetermination config' });
      consoleSpy.mockRestore();
    });
  });
});
