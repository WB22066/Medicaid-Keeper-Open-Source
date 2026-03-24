import { describe, it, expect, beforeEach, vi } from 'vitest';
import type { IStorage } from '../../storage';
import { setupEnrolleeBatchManagementRoutes } from './enrollee-batch-management-api-routes';

describe('Enrollee & Batch Management API Routes', () => {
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
      getUser: vi.fn()
    };

    mockRequireStatePortalAccess = vi.fn((req, res, next) => next());
  });

  describe('Route Registration', () => {
    it('should register enrollee and batch management routes', () => {
      setupEnrolleeBatchManagementRoutes(mockApp, mockStorage, mockRequireStatePortalAccess);

      expect(mockApp.get).toHaveBeenCalledWith(
        '/api/admin/enrollees',
        expect.any(Function),
        expect.any(Function)
      );

      expect(mockApp.post).toHaveBeenCalledWith(
        '/api/admin/enrollees/verify-batch',
        expect.any(Function),
        expect.any(Function)
      );
    });
  });

  describe('GET /api/admin/enrollees', () => {
    it('should handle enrollee listing endpoint', async () => {
      setupEnrolleeBatchManagementRoutes(mockApp, mockStorage, mockRequireStatePortalAccess);

      const getHandler = mockApp.get.mock.calls[0][2];
      const req = { 
        query: { page: '1', limit: '50' },
        stateFilter: 'CA'
      };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      // Should have the handler registered
      expect(getHandler).toBeDefined();
      expect(typeof getHandler).toBe('function');
    });
  });

  describe('POST /api/admin/enrollees/verify-batch', () => {
    it('should have verify batch endpoint registered', async () => {
      setupEnrolleeBatchManagementRoutes(mockApp, mockStorage, mockRequireStatePortalAccess);

      const postHandler = mockApp.post.mock.calls[0][2];
      
      // Should have the handler registered
      expect(postHandler).toBeDefined();
      expect(typeof postHandler).toBe('function');
    });
  });
});
