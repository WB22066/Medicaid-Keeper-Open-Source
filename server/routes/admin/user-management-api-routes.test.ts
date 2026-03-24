import { describe, it, expect, beforeEach, vi } from 'vitest';
import { type Express } from 'express';
import type { IStorage } from '../../storage';
import { setupUserManagementRoutes } from './user-management-api-routes';

describe('User Management API Routes', () => {
  let mockApp: any;
  let mockStorage: any;
  let mockRequireAdmin: any;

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
      deleteUser: vi.fn(),
      setEmailVerificationToken: vi.fn()
    };

    mockRequireAdmin = vi.fn((req, res, next) => next());
  });

  describe('Route Registration', () => {
    it('should register all user management routes', () => {
      setupUserManagementRoutes(mockApp, mockStorage, mockRequireAdmin);

      expect(mockApp.delete).toHaveBeenCalledWith(
        '/api/admin/delete-user/:userId',
        expect.any(Function),
        expect.any(Function)
      );

      expect(mockApp.post).toHaveBeenCalledWith(
        '/api/admin/resend-verification/:userId',
        expect.any(Function),
        expect.any(Function)
      );
    });
  });

  describe('DELETE /api/admin/delete-user/:userId', () => {
    it('should delete a user successfully', async () => {
      const mockUser = {
        id: 'user1',
        username: 'testuser',
        email: 'test@example.com',
        emailVerified: true
      };

      mockStorage.getUser.mockResolvedValue(mockUser);
      mockStorage.deleteUser.mockResolvedValue(true);
      setupUserManagementRoutes(mockApp, mockStorage, mockRequireAdmin);

      const deleteHandler = mockApp.delete.mock.calls[0][2];
      const req = {
        params: { userId: 'user1' },
        session: { userId: 'admin1' }
      };
      const res = { json: vi.fn(), status: vi.fn(() => res) };
      const consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {});

      await deleteHandler(req, res);

      expect(mockStorage.getUser).toHaveBeenCalledWith('user1');
      expect(mockStorage.deleteUser).toHaveBeenCalledWith('user1');
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          message: 'User deleted successfully'
        })
      );

      consoleSpy.mockRestore();
    });

    it('should return 404 when user not found', async () => {
      mockStorage.getUser.mockResolvedValue(null);
      setupUserManagementRoutes(mockApp, mockStorage, mockRequireAdmin);

      const deleteHandler = mockApp.delete.mock.calls[0][2];
      const req = {
        params: { userId: '999' },
        session: { userId: 'admin1' }
      };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await deleteHandler(req, res);

      expect(res.status).toHaveBeenCalledWith(404);
      expect(res.json).toHaveBeenCalledWith({ message: 'User not found' });
    });

    it('should prevent admin from deleting themselves', async () => {
      const mockUser = {
        id: 'admin1',
        username: 'admin',
        email: 'admin@example.com'
      };

      mockStorage.getUser.mockResolvedValue(mockUser);
      setupUserManagementRoutes(mockApp, mockStorage, mockRequireAdmin);

      const deleteHandler = mockApp.delete.mock.calls[0][2];
      const req = {
        params: { userId: 'admin1' },
        session: { userId: 'admin1' }
      };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await deleteHandler(req, res);

      expect(res.status).toHaveBeenCalledWith(403);
      expect(res.json).toHaveBeenCalledWith({ message: 'Cannot delete your own account' });
    });
  });

  describe('POST /api/admin/resend-verification/:userId', () => {
    it('should resend verification email to unverified user', async () => {
      const mockUser = {
        id: 'user1',
        firstName: 'John',
        email: 'john@example.com',
        emailVerified: false
      };

      mockStorage.getUser.mockResolvedValue(mockUser);
      mockStorage.setEmailVerificationToken.mockResolvedValue(true);
      setupUserManagementRoutes(mockApp, mockStorage, mockRequireAdmin);

      const postHandler = mockApp.post.mock.calls[0][2];
      const req = { params: { userId: 'user1' } };
      const res = { json: vi.fn(), status: vi.fn(() => res) };
      const consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {});

      await postHandler(req, res);

      expect(mockStorage.getUser).toHaveBeenCalledWith('user1');
      expect(mockStorage.setEmailVerificationToken).toHaveBeenCalled();
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          message: 'Verification email sent successfully'
        })
      );

      consoleSpy.mockRestore();
    });

    it('should return 400 when user already verified', async () => {
      const mockUser = {
        id: 'user1',
        firstName: 'John',
        email: 'john@example.com',
        emailVerified: true
      };

      mockStorage.getUser.mockResolvedValue(mockUser);
      setupUserManagementRoutes(mockApp, mockStorage, mockRequireAdmin);

      const postHandler = mockApp.post.mock.calls[0][2];
      const req = { params: { userId: 'user1' } };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await postHandler(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({ error: 'User is already verified' });
    });

    it('should return 404 when user not found', async () => {
      mockStorage.getUser.mockResolvedValue(null);
      setupUserManagementRoutes(mockApp, mockStorage, mockRequireAdmin);

      const postHandler = mockApp.post.mock.calls[0][2];
      const req = { params: { userId: '999' } };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await postHandler(req, res);

      expect(res.status).toHaveBeenCalledWith(404);
      expect(res.json).toHaveBeenCalledWith({ error: 'User not found' });
    });
  });
});
