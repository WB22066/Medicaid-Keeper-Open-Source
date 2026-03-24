import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import type { User } from '@shared/schema';
import type { Request, Response, NextFunction } from 'express';

export interface JWTPayload {
  userId: string;
  email: string;
  isAdmin: boolean;
  userRole: string;
  iat: number;
  exp: number;
}

const JWT_SECRET = process.env.JWT_SECRET || (() => { console.warn('⚠️  JWT_SECRET not set - using random secret (tokens will not persist across restarts)'); return require('crypto').randomBytes(32).toString('hex'); })();
const JWT_EXPIRY = process.env.JWT_EXPIRY || '7d';

// Mobile-specific token expiries
const MOBILE_ACCESS_TOKEN_EXPIRY = '1h'; // Short-lived for security
const MOBILE_REFRESH_TOKEN_DAYS = 30; // Long-lived refresh token

// Generate JWT token for user (web - longer expiry)
export function generateToken(user: User): string {
  const payload: Omit<JWTPayload, 'iat' | 'exp'> = {
    userId: user.id,
    email: user.email,
    isAdmin: user.isAdmin,
    userRole: user.userRole,
  };

  return jwt.sign(payload, JWT_SECRET, {
    expiresIn: JWT_EXPIRY,
    issuer: 'medicaid-keeper',
    audience: 'medicaid-keeper-app',
  } as jwt.SignOptions);
}

// Generate mobile access token (short-lived - 1 hour)
export function generateMobileAccessToken(user: User): string {
  const payload: Omit<JWTPayload, 'iat' | 'exp'> = {
    userId: user.id,
    email: user.email,
    isAdmin: user.isAdmin,
    userRole: user.userRole,
  };

  return jwt.sign(payload, JWT_SECRET, {
    expiresIn: MOBILE_ACCESS_TOKEN_EXPIRY,
    issuer: 'medicaid-keeper',
    audience: 'medicaid-keeper-mobile',
  } as jwt.SignOptions);
}

// Generate refresh token (random string, stored in database)
export function generateRefreshToken(): string {
  return crypto.randomBytes(64).toString('hex');
}

// Get refresh token expiry date
export function getRefreshTokenExpiry(): Date {
  return new Date(Date.now() + MOBILE_REFRESH_TOKEN_DAYS * 24 * 60 * 60 * 1000);
}

// Verify JWT token (accepts both web and mobile audiences)
export function verifyToken(token: string): JWTPayload | null {
  try {
    // Try mobile audience first
    try {
      const decoded = jwt.verify(token, JWT_SECRET, {
        issuer: 'medicaid-keeper',
        audience: 'medicaid-keeper-mobile',
      }) as JWTPayload;
      return decoded;
    } catch {
      // Fall back to web audience
      const decoded = jwt.verify(token, JWT_SECRET, {
        issuer: 'medicaid-keeper',
        audience: 'medicaid-keeper-app',
      }) as JWTPayload;
      return decoded;
    }
  } catch (error) {
    console.error('JWT verification failed:', error);
    return null;
  }
}

// Middleware for JWT authentication (serverless-compatible)
export function requireJWTAuth(req: Request, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ message: 'Authorization header required' });
  }

  const token = authHeader.substring(7);
  const decoded = verifyToken(token);

  if (!decoded) {
    return res.status(401).json({ message: 'Invalid or expired token' });
  }

  // Add user info to request
  (req as any).jwtUser = decoded;
  next();
}

// Middleware for JWT admin authentication
export function requireJWTAdmin(req: Request, res: Response, next: NextFunction) {
  requireJWTAuth(req, res, () => {
    const jwtUser = (req as any).jwtUser as JWTPayload;
    
    if (!jwtUser.isAdmin) {
      return res.status(403).json({ message: 'Admin access required' });
    }
    
    next();
  });
}

// Extract user ID from JWT token in request
export function getUserIdFromJWT(req: Request): string | null {
  const jwtUser = (req as any).jwtUser as JWTPayload;
  return jwtUser?.userId || null;
}