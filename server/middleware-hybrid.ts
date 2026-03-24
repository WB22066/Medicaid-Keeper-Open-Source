import type { Request, Response, NextFunction } from 'express';
import { storage } from './storage';
import { verifyToken } from './auth-jwt';
import { isServerless } from './serverless';
import { caseManagerStorage } from './storage/case-manager-storage';

// Hybrid authentication middleware that supports both session and JWT
export async function requireHybridAuth(req: Request, res: Response, next: NextFunction) {
  try {
    let userId: string | null = null;
    let isJWTAuth = false;

    // Check for JWT token first (preferred for serverless)
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.substring(7);
      const decoded = verifyToken(token);
      if (decoded) {
        userId = decoded.userId;
        isJWTAuth = true;
        (req as any).jwtUser = decoded;
      }
    }

    // Fallback to session-based auth (traditional deployment)
    if (!userId && req.session?.userId) {
      userId = req.session.userId;
    }

    if (!userId) {
      return res.status(401).json({ 
        message: 'Authentication required',
        authType: isServerless() ? 'jwt' : 'session'
      });
    }

    // Verify user exists and is verified
    const user = await storage.getUser(userId);
    if (!user) {
      return res.status(401).json({ message: 'User not found' });
    }

    if (!user.emailVerified && !isJWTAuth) {
      return res.status(403).json({ 
        message: "Your email address has not been verified. Please check your inbox and click the verification link to activate your account.",
        emailNotVerified: true,
        email: user.email
      });
    }

    // Add user info to request for downstream use
    (req as any).authenticatedUser = user;
    (req as any).authType = isJWTAuth ? 'jwt' : 'session';
    
    next();
  } catch (error) {
    console.error('Hybrid auth error:', error);
    res.status(500).json({ message: 'Authentication verification failed' });
  }
}

// Hybrid admin authentication
export async function requireHybridAdmin(req: Request, res: Response, next: NextFunction) {
  requireHybridAuth(req, res, async () => {
    try {
      const user = (req as any).authenticatedUser;
      const jwtUser = (req as any).jwtUser;
      
      // Check admin status from JWT or user object
      const isAdmin = jwtUser?.isAdmin || user?.isAdmin;
      
      if (!isAdmin) {
        return res.status(403).json({ message: 'Admin access required' });
      }
      
      next();
    } catch (error) {
      console.error('Hybrid admin auth error:', error);
      res.status(500).json({ message: 'Admin verification failed' });
    }
  });
}

// State-based authorization middleware for state portal users
export async function requireStatePortalAccess(req: Request, res: Response, next: NextFunction) {
  requireHybridAuth(req, res, async () => {
    try {
      const user = (req as any).authenticatedUser;
      const jwtUser = (req as any).jwtUser;
      
      // Check admin status from JWT or user object
      const isAdmin = jwtUser?.isAdmin || user?.isAdmin;
      
      // Explicitly reject admin users - they should use the admin dashboard instead
      if (isAdmin) {
        return res.status(403).json({ message: 'Admin users cannot access state portal. Please use the admin dashboard instead.' });
      }
      
      // Only allow state_portal and case_worker roles
      if (user?.userRole === 'state_portal' || user?.userRole === 'case_worker') {
        const cmState = await caseManagerStorage.getCaseManagerState(user.id);
        if (!cmState) {
          return res.status(403).json({ message: 'No state assigned to your account' });
        }
        (req as any).stateFilter = cmState;
        (req as any).canAccessAllStates = false;
      } else {
        return res.status(403).json({ message: 'Insufficient permissions for state data access' });
      }
      
      next();
    } catch (error) {
      console.error('State portal auth error:', error);
      res.status(500).json({ message: 'State authorization verification failed' });
    }
  });
}

// Get authenticated user ID from either JWT or session
export function getAuthenticatedUserId(req: Request): string | null {
  const jwtUser = (req as any).jwtUser;
  if (jwtUser) return jwtUser.userId;
  
  return req.session?.userId || null;
}