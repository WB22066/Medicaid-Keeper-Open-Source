import { format } from 'date-fns';

/**
 * Safely formats date-only strings without timezone conversion issues.
 * 
 * This function prevents the "May 1 becomes Apr 30" bug that occurs when
 * JavaScript interprets "2025-05-01 00:00:00" as midnight UTC and converts
 * to local time in timezones west of UTC.
 * 
 * @param dateValue - Date string in format "YYYY-MM-DD" or "YYYY-MM-DD HH:MM:SS"
 * @param formatString - date-fns format string (default: 'MMM d, yyyy')
 * @returns Formatted date string or 'N/A' if invalid
 * 
 * @example
 * // Database stores: "2025-05-01 00:00:00"
 * formatDateOnly("2025-05-01 00:00:00") // Returns "May 1, 2025" regardless of timezone
 * formatDateOnly("2025-05-01") // Returns "May 1, 2025"
 * formatDateOnly("2025-05-01", "yyyy-MM-dd") // Returns "2025-05-01"
 */
export function formatDateOnly(
  dateValue: string | null | undefined,
  formatString: string = 'MMM d, yyyy'
): string {
  if (!dateValue) return 'N/A';
  
  // Extract date portion only (YYYY-MM-DD) to avoid timezone conversion issues
  // Handles both "2025-05-01" and "2025-05-01 00:00:00" and "2025-05-01T00:00:00Z"
  const dateMatch = dateValue.match(/^(\d{4}-\d{2}-\d{2})/);
  if (dateMatch) {
    const [year, month, day] = dateMatch[1].split('-').map(Number);
    // Create date at noon local time to avoid timezone edge cases
    // (midnight dates can shift backward in timezones west of UTC)
    const date = new Date(year, month - 1, day, 12, 0, 0);
    return !isNaN(date.getTime()) ? format(date, formatString) : 'N/A';
  }
  
  // Fallback to standard parsing for other formats
  const date = new Date(dateValue);
  return !isNaN(date.getTime()) ? format(date, formatString) : 'N/A';
}

/**
 * Parses a date-only string into a Date object without timezone conversion.
 * 
 * @param dateValue - Date string in format "YYYY-MM-DD" or "YYYY-MM-DD HH:MM:SS"
 * @returns Date object at noon local time, or null if invalid
 * 
 * @example
 * parseDateOnly("2025-05-01 00:00:00") // Returns Date object for May 1, 2025 at 12:00:00 local
 */
export function parseDateOnly(dateValue: string | null | undefined): Date | null {
  if (!dateValue) return null;
  
  const dateMatch = dateValue.match(/^(\d{4}-\d{2}-\d{2})/);
  if (dateMatch) {
    const [year, month, day] = dateMatch[1].split('-').map(Number);
    const date = new Date(year, month - 1, day, 12, 0, 0);
    return !isNaN(date.getTime()) ? date : null;
  }
  
  const date = new Date(dateValue);
  return !isNaN(date.getTime()) ? date : null;
}
