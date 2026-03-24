import { describe, it, expect, beforeEach, vi } from 'vitest';
import { type Express } from 'express';
import type { IStorage } from '../../storage';
import { setupAlertRulesRoutes } from './alert-rules-api-routes';

describe('Alert Rules API Routes', () => {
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
      getAlertRulesByState: vi.fn(),
      updateAlertRule: vi.fn(),
      resetStateRulesToDefaults: vi.fn()
    };

    mockRequireStatePortalAccess = vi.fn((req, res, next) => next());
  });

  describe('Route Registration', () => {
    it('should register all 3 alert rules routes', () => {
      setupAlertRulesRoutes(mockApp, mockStorage, mockRequireStatePortalAccess);

      // Verify all 3 routes are registered
      expect(mockApp.get).toHaveBeenCalledWith(
        '/api/admin/alert-rules/:state',
        expect.any(Function),
        expect.any(Function)
      );

      expect(mockApp.patch).toHaveBeenCalledWith(
        '/api/admin/alert-rules/:ruleId',
        expect.any(Function),
        expect.any(Function)
      );

      expect(mockApp.post).toHaveBeenCalledWith(
        '/api/admin/alert-rules/:state/reset',
        expect.any(Function),
        expect.any(Function)
      );

      // Should have 1 GET, 1 PATCH, 1 POST
      expect(mockApp.get).toHaveBeenCalledTimes(1);
      expect(mockApp.patch).toHaveBeenCalledTimes(1);
      expect(mockApp.post).toHaveBeenCalledTimes(1);
    });

    it('should apply requireStatePortalAccess middleware to all routes', () => {
      setupAlertRulesRoutes(mockApp, mockStorage, mockRequireStatePortalAccess);

      const allCalls = [
        ...mockApp.get.mock.calls,
        ...mockApp.patch.mock.calls,
        ...mockApp.post.mock.calls
      ];

      allCalls.forEach((call: any[]) => {
        expect(call[1]).toBe(mockRequireStatePortalAccess);
      });
    });
  });

  describe('GET /api/admin/alert-rules/:state', () => {
    it('should fetch alert rules for a state successfully', async () => {
      const mockRules = [
        { id: '1', ruleName: 'High Hours Alert', state: 'NY', active: true },
        { id: '2', ruleName: 'Low Compliance', state: 'NY', active: true }
      ];

      mockStorage.getAlertRulesByState.mockResolvedValue(mockRules);
      setupAlertRulesRoutes(mockApp, mockStorage, mockRequireStatePortalAccess);

      const getHandler = mockApp.get.mock.calls[0][2];
      const req = { params: { state: 'NY' } };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await getHandler(req, res);

      expect(mockStorage.getAlertRulesByState).toHaveBeenCalledWith('NY');
      expect(res.json).toHaveBeenCalledWith(mockRules);
    });

    it('should handle errors when fetching alert rules', async () => {
      mockStorage.getAlertRulesByState.mockRejectedValue(new Error('Database error'));
      setupAlertRulesRoutes(mockApp, mockStorage, mockRequireStatePortalAccess);

      const getHandler = mockApp.get.mock.calls[0][2];
      const req = { params: { state: 'NY' } };
      const res = { json: vi.fn(), status: vi.fn(() => res) };
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      await getHandler(req, res);

      expect(res.status).toHaveBeenCalledWith(500);
      expect(res.json).toHaveBeenCalledWith({ message: 'Failed to fetch alert rules' });
      consoleSpy.mockRestore();
    });

    it('should return empty array for states with no rules', async () => {
      mockStorage.getAlertRulesByState.mockResolvedValue([]);
      setupAlertRulesRoutes(mockApp, mockStorage, mockRequireStatePortalAccess);

      const getHandler = mockApp.get.mock.calls[0][2];
      const req = { params: { state: 'UNKNOWN' } };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await getHandler(req, res);

      expect(res.json).toHaveBeenCalledWith([]);
    });
  });

  describe('PATCH /api/admin/alert-rules/:ruleId', () => {
    it('should update an alert rule with allowed fields', async () => {
      const mockUpdated = {
        id: '1',
        ruleName: 'High Hours Alert',
        thresholds: { maxHours: 50 },
        points: 15,
        active: true
      };

      mockStorage.updateAlertRule.mockResolvedValue(mockUpdated);
      setupAlertRulesRoutes(mockApp, mockStorage, mockRequireStatePortalAccess);

      const patchHandler = mockApp.patch.mock.calls[0][2];
      const req = {
        params: { ruleId: '1' },
        body: { thresholds: { maxHours: 50 }, points: 15, active: true }
      };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await patchHandler(req, res);

      expect(mockStorage.updateAlertRule).toHaveBeenCalledWith('1', {
        thresholds: { maxHours: 50 },
        points: 15,
        active: true
      });
      expect(res.json).toHaveBeenCalledWith(mockUpdated);
    });

    it('should reject invalid field updates', async () => {
      setupAlertRulesRoutes(mockApp, mockStorage, mockRequireStatePortalAccess);

      const patchHandler = mockApp.patch.mock.calls[0][2];
      const req = {
        params: { ruleId: '1' },
        body: { ruleName: 'New Name', state: 'NY' } // Invalid fields
      };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await patchHandler(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({
        message: 'Only thresholds, points, and active status can be modified'
      });
      expect(mockStorage.updateAlertRule).not.toHaveBeenCalled();
    });

    it('should return 404 when rule not found', async () => {
      mockStorage.updateAlertRule.mockResolvedValue(null);
      setupAlertRulesRoutes(mockApp, mockStorage, mockRequireStatePortalAccess);

      const patchHandler = mockApp.patch.mock.calls[0][2];
      const req = {
        params: { ruleId: '999' },
        body: { points: 20 }
      };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await patchHandler(req, res);

      expect(res.status).toHaveBeenCalledWith(404);
      expect(res.json).toHaveBeenCalledWith({ message: 'Alert rule not found' });
    });

    it('should handle update errors', async () => {
      mockStorage.updateAlertRule.mockRejectedValue(new Error('Update failed'));
      setupAlertRulesRoutes(mockApp, mockStorage, mockRequireStatePortalAccess);

      const patchHandler = mockApp.patch.mock.calls[0][2];
      const req = {
        params: { ruleId: '1' },
        body: { points: 20 }
      };
      const res = { json: vi.fn(), status: vi.fn(() => res) };
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      await patchHandler(req, res);

      expect(res.status).toHaveBeenCalledWith(500);
      expect(res.json).toHaveBeenCalledWith({ message: 'Failed to update alert rule' });
      consoleSpy.mockRestore();
    });
  });

  describe('POST /api/admin/alert-rules/:state/reset', () => {
    it('should reset alert rules for a state to defaults', async () => {
      const mockRules = [
        { id: '1', ruleName: 'Default Rule 1', state: 'TX', active: true }
      ];

      mockStorage.resetStateRulesToDefaults.mockResolvedValue(undefined);
      mockStorage.getAlertRulesByState.mockResolvedValue(mockRules);
      setupAlertRulesRoutes(mockApp, mockStorage, mockRequireStatePortalAccess);

      const postHandler = mockApp.post.mock.calls[0][2];
      const req = { params: { state: 'TX' } };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await postHandler(req, res);

      expect(mockStorage.resetStateRulesToDefaults).toHaveBeenCalledWith('TX');
      expect(mockStorage.getAlertRulesByState).toHaveBeenCalledWith('TX');
      expect(res.json).toHaveBeenCalledWith(mockRules);
    });

    it('should handle errors during reset', async () => {
      mockStorage.resetStateRulesToDefaults.mockRejectedValue(new Error('Reset failed'));
      setupAlertRulesRoutes(mockApp, mockStorage, mockRequireStatePortalAccess);

      const postHandler = mockApp.post.mock.calls[0][2];
      const req = { params: { state: 'TX' } };
      const res = { json: vi.fn(), status: vi.fn(() => res) };
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      await postHandler(req, res);

      expect(res.status).toHaveBeenCalledWith(500);
      expect(res.json).toHaveBeenCalledWith({ message: 'Failed to reset alert rules' });
      consoleSpy.mockRestore();
    });
  });
});
