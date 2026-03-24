import { describe, it, expect, beforeEach, vi } from 'vitest';
import type { IStorage } from '../../storage';
import { setupLoginPasswordManagementRoutes } from './login-password-management-api-routes';

describe('Login & Password Management API Routes', () => {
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
      getAllUsers: vi.fn(),
      getUserLogins: vi.fn(),
      setPasswordResetToken: vi.fn()
    };

    mockRequireAdmin = vi.fn((req, res, next) => next());
  });

  describe('Route Registration', () => {
    it('should register all login and password management routes', () => {
      setupLoginPasswordManagementRoutes(mockApp, mockStorage, mockRequireAdmin);

      expect(mockApp.get).toHaveBeenCalledWith(
        '/api/admin/user-logins/:userId',
        expect.any(Function),
        expect.any(Function)
      );

      expect(mockApp.get).toHaveBeenCalledWith(
        '/api/admin/last-logins',
        expect.any(Function),
        expect.any(Function)
      );

      expect(mockApp.post).toHaveBeenCalledWith(
        '/api/admin/send-password-reset/:userId',
        expect.any(Function),
        expect.any(Function)
      );
    });
  });

  describe('GET /api/admin/user-logins/:userId', () => {
    it('should fetch user login history', async () => {
      const mockLogins = [
        { id: '1', userId: 'user1', createdAt: new Date(), successful: true },
        { id: '2', userId: 'user1', createdAt: new Date(), successful: true }
      ];

      mockStorage.getUser.mockResolvedValue({
        id: 'user1',
        email: 'user@example.com'
      });
      mockStorage.getUserLogins.mockResolvedValue(mockLogins);

      setupLoginPasswordManagementRoutes(mockApp, mockStorage, mockRequireAdmin);

      const getHandler = mockApp.get.mock.calls[0][2];
      const req = { params: { userId: 'user1' }, query: {} };
      const res = { json: vi.fn() };

      await getHandler(req, res);

      expect(mockStorage.getUserLogins).toHaveBeenCalledWith('user1', 50);
      expect(res.json).toHaveBeenCalledWith(mockLogins);
    });

    it('should return 404 when user not found', async () => {
      mockStorage.getUser.mockResolvedValue(null);

      setupLoginPasswordManagementRoutes(mockApp, mockStorage, mockRequireAdmin);

      const getHandler = mockApp.get.mock.calls[0][2];
      const req = { params: { userId: 'nonexistent' }, query: {} };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await getHandler(req, res);

      expect(res.status).toHaveBeenCalledWith(404);
    });
  });

  describe('GET /api/admin/last-logins', () => {
    it('should fetch last logins for all users', async () => {
      const mockUsers = [
        { id: 'user1' },
        { id: 'user2' }
      ];

      mockStorage.getAllUsers.mockResolvedValue(mockUsers);
      mockStorage.getUserLogins.mockResolvedValue([
        { id: '1', userId: 'user1', createdAt: new Date('2024-01-01'), successful: true }
      ]);

      setupLoginPasswordManagementRoutes(mockApp, mockStorage, mockRequireAdmin);

      const getHandler = mockApp.get.mock.calls[1][2];
      const req = {};
      const res = { json: vi.fn() };

      await getHandler(req, res);

      expect(mockStorage.getAllUsers).toHaveBeenCalled();
      expect(res.json).toHaveBeenCalledWith(expect.any(Object));
    });
  });

  describe('POST /api/admin/send-password-reset/:userId', () => {
    it('should send password reset email', async () => {
      const adminUser = { id: 'admin1', username: 'admin' };
      const targetUser = {
        id: 'user1',
        email: 'user@example.com',
        firstName: 'John',
        username: 'johnuser'
      };

      mockStorage.getUser.mockResolvedValueOnce(adminUser).mockResolvedValueOnce(targetUser);
      mockStorage.setPasswordResetToken.mockResolvedValue(true);

      setupLoginPasswordManagementRoutes(mockApp, mockStorage, mockRequireAdmin);

      const postHandler = mockApp.post.mock.calls[0][2];
      const req = {
        params: { userId: 'user1' },
        session: { userId: 'admin1' },
        protocol: 'http',
        get: vi.fn(() => 'localhost:5000')
      };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await postHandler(req, res);

      expect(mockStorage.setPasswordResetToken).toHaveBeenCalled();
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          message: expect.stringContaining('Password reset email sent')
        })
      );
    });

    it('should return 404 when user not found', async () => {
      mockStorage.getUser.mockResolvedValueOnce({
        id: 'admin1',
        username: 'admin'
      }).mockResolvedValueOnce(null);

      setupLoginPasswordManagementRoutes(mockApp, mockStorage, mockRequireAdmin);

      const postHandler = mockApp.post.mock.calls[0][2];
      const req = {
        params: { userId: 'nonexistent' },
        session: { userId: 'admin1' },
        protocol: 'http',
        get: vi.fn()
      };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await postHandler(req, res);

      expect(res.status).toHaveBeenCalledWith(404);
    });

    it('should return 400 when user has no email', async () => {
      const adminUser = { id: 'admin1', username: 'admin' };
      const userWithoutEmail = {
        id: 'user1',
        email: null,
        firstName: 'John'
      };

      mockStorage.getUser.mockResolvedValueOnce(adminUser).mockResolvedValueOnce(userWithoutEmail);

      setupLoginPasswordManagementRoutes(mockApp, mockStorage, mockRequireAdmin);

      const postHandler = mockApp.post.mock.calls[0][2];
      const req = {
        params: { userId: 'user1' },
        session: { userId: 'admin1' },
        protocol: 'http',
        get: vi.fn()
      };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await postHandler(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
    });
  });
});
