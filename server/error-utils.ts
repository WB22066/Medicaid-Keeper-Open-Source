/**
 * Error handling utilities for safe error serialization
 * Prevents circular reference errors when serializing AWS SDK errors
 */

/**
 * Safely extract error properties without circular references
 * Returns an object with message, code, and requestId for AWS SDK errors
 */
export function serializeError(error: unknown): { message: string; code?: string; requestId?: string } {
  if (!(error instanceof Error)) {
    return { message: 'An unknown error occurred' };
  }

  const result: { message: string; code?: string; requestId?: string } = {
    message: error.message
  };

  // Extract AWS SDK specific properties
  const awsError = error as any;
  if (awsError.code) {
    result.code = awsError.code;
  }
  if (awsError.requestId) {
    result.requestId = awsError.requestId;
  }

  return result;
}

/**
 * Safely extract just the error message
 * Useful for simple error responses
 */
export function safeErrorMessage(error: unknown, fallback: string = 'An error occurred'): string {
  if (error instanceof Error) {
    let message = error.message;
    // AWS SDK errors often have additional details in code
    if ('code' in error && (error as any).code) {
      message = `${message} (${(error as any).code})`;
    }
    return message;
  }
  return fallback;
}

/**
 * Send standardized error response
 * Logs the full error server-side and sends sanitized error to client
 */
export function sendError(
  res: any,
  status: number,
  error: unknown,
  fallbackMessage: string,
  logPrefix: string = '❌ Error'
) {
  console.error(`${logPrefix}:`, error);
  
  const errorData = serializeError(error);
  
  res.status(status).json({
    message: errorData.message || fallbackMessage,
    code: errorData.code,
  });
}
