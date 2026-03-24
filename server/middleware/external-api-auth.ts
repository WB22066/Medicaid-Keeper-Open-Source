import type { Request, Response, NextFunction } from "express";
import { apiKeyStorage } from "../storage/api-key-storage";
import type { ExternalApiKey } from "@shared/schema";

declare global {
  namespace Express {
    interface Request {
      apiKey?: ExternalApiKey;
      apiKeyState?: string;
      apiKeyId?: string;
      apiKeyPrefix?: string;
      requestId?: string;
    }
  }
}

const rateLimitStore = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(apiKeyId: string, limit: number): boolean {
  const now = Date.now();
  const windowMs = 60 * 1000;
  
  const entry = rateLimitStore.get(apiKeyId);
  
  if (!entry || now > entry.resetAt) {
    rateLimitStore.set(apiKeyId, { count: 1, resetAt: now + windowMs });
    return true;
  }
  
  if (entry.count >= limit) {
    return false;
  }
  
  entry.count++;
  return true;
}

function getRateLimitInfo(apiKeyId: string, limit: number): { remaining: number; reset: number } {
  const entry = rateLimitStore.get(apiKeyId);
  if (!entry) {
    return { remaining: limit, reset: Math.floor((Date.now() + 60000) / 1000) };
  }
  return {
    remaining: Math.max(0, limit - entry.count),
    reset: Math.floor(entry.resetAt / 1000),
  };
}

export function externalApiAuth(requiredScopes?: string[]) {
  return async (req: Request, res: Response, next: NextFunction) => {
    const apiKeyHeader = req.header("X-API-Key");
    
    if (!apiKeyHeader) {
      return res.status(401).json({
        success: false,
        error: {
          code: "MISSING_API_KEY",
          message: "API key is required. Include X-API-Key header.",
        },
        meta: {
          timestamp: new Date().toISOString(),
          requestId: generateRequestId(),
        },
      });
    }

    try {
      const apiKey = await apiKeyStorage.validateApiKey(apiKeyHeader);
      
      if (!apiKey) {
        return res.status(401).json({
          success: false,
          error: {
            code: "INVALID_API_KEY",
            message: "The provided API key is invalid, expired, or has been revoked.",
          },
          meta: {
            timestamp: new Date().toISOString(),
            requestId: generateRequestId(),
          },
        });
      }

      if (!checkRateLimit(apiKey.id, apiKey.rateLimitPerMinute)) {
        const rateLimitInfo = getRateLimitInfo(apiKey.id, apiKey.rateLimitPerMinute);
        res.set("X-RateLimit-Limit", String(apiKey.rateLimitPerMinute));
        res.set("X-RateLimit-Remaining", String(rateLimitInfo.remaining));
        res.set("X-RateLimit-Reset", String(rateLimitInfo.reset));
        
        return res.status(429).json({
          success: false,
          error: {
            code: "RATE_LIMIT_EXCEEDED",
            message: `Rate limit exceeded. Try again after ${new Date(rateLimitInfo.reset * 1000).toISOString()}`,
          },
          meta: {
            timestamp: new Date().toISOString(),
            requestId: generateRequestId(),
          },
        });
      }

      if (requiredScopes && requiredScopes.length > 0) {
        const keyScopes = apiKey.scopes || [];
        const hasAllScopes = requiredScopes.every(scope => keyScopes.includes(scope));
        
        if (!hasAllScopes) {
          return res.status(403).json({
            success: false,
            error: {
              code: "INSUFFICIENT_SCOPE",
              message: `This API key lacks required permissions: ${requiredScopes.join(", ")}`,
            },
            meta: {
              timestamp: new Date().toISOString(),
              requestId: generateRequestId(),
            },
          });
        }
      }

      apiKeyStorage.updateApiKeyUsage(apiKey.id).catch(err => {
        console.error("Failed to update API key usage:", err);
      });

      const rateLimitInfo = getRateLimitInfo(apiKey.id, apiKey.rateLimitPerMinute);
      res.set("X-RateLimit-Limit", String(apiKey.rateLimitPerMinute));
      res.set("X-RateLimit-Remaining", String(rateLimitInfo.remaining));
      res.set("X-RateLimit-Reset", String(rateLimitInfo.reset));

      const requestId = generateRequestId();
      req.apiKey = apiKey;
      req.apiKeyState = apiKey.state;
      req.apiKeyId = apiKey.id;
      req.apiKeyPrefix = apiKey.keyPrefix;
      req.requestId = requestId;
      
      next();
    } catch (error) {
      console.error("External API auth error:", error);
      return res.status(500).json({
        success: false,
        error: {
          code: "INTERNAL_ERROR",
          message: "An internal error occurred during authentication.",
        },
        meta: {
          timestamp: new Date().toISOString(),
          requestId: generateRequestId(),
        },
      });
    }
  };
}

function generateRequestId(): string {
  return `req_${Date.now().toString(36)}_${Math.random().toString(36).substring(2, 8)}`;
}

export function wrapExternalResponse<T>(data: T, state: string): object {
  return {
    success: true,
    data,
    meta: {
      timestamp: new Date().toISOString(),
      requestId: generateRequestId(),
      state,
    },
  };
}

export function wrapExternalError(code: string, message: string, status: number = 400): { status: number; body: object } {
  return {
    status,
    body: {
      success: false,
      error: {
        code,
        message,
      },
      meta: {
        timestamp: new Date().toISOString(),
        requestId: generateRequestId(),
      },
    },
  };
}
