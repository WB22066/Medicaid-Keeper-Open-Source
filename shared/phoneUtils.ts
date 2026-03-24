// Phone number utilities for standardization and display formatting

/**
 * Normalize phone number to 10 digits for database storage
 * Removes all non-digits, handles +1 prefix
 * Returns 10-digit string or null if invalid
 */
export function normalizePhoneNumber(phone: string | null | undefined): string | null {
  if (!phone) return null;
  
  // Remove all non-digit characters
  let cleaned = phone.replace(/[^\d]/g, '');
  
  // Handle +1 prefix (11 digits -> 10 digits)
  if (cleaned.startsWith('1') && cleaned.length === 11) {
    cleaned = cleaned.substring(1);
  }
  
  // Must be exactly 10 digits
  if (cleaned.length !== 10) {
    return null;
  }
  
  return cleaned;
}

/**
 * Format 10-digit phone number for display as xxx-xxx-xxxx
 */
export function formatPhoneNumber(phone: string | null | undefined): string {
  if (!phone) return '';
  
  // Normalize first to ensure clean 10 digits
  const normalized = normalizePhoneNumber(phone);
  if (!normalized) return phone; // Return original if can't normalize
  
  // Format as xxx-xxx-xxxx
  return `${normalized.slice(0, 3)}-${normalized.slice(3, 6)}-${normalized.slice(6)}`;
}

/**
 * Validate phone number and return normalized version with validation result
 */
export function validateAndNormalizePhone(phone: string | null | undefined): {
  normalized: string | null;
  isValid: boolean;
  error?: string;
} {
  if (!phone || !phone.trim()) {
    return { normalized: null, isValid: false, error: "Phone number is required" };
  }
  
  const normalized = normalizePhoneNumber(phone);
  
  if (!normalized) {
    return { 
      normalized: null, 
      isValid: false, 
      error: "Phone number must be 10 digits (e.g., 555-123-4567)" 
    };
  }
  
  return { normalized, isValid: true };
}