import { US_TIMEZONES, type USTimezone } from "@shared/schema";

/**
 * Browser timezone detection and mapping utilities for US users
 */

// Common timezone mappings from browser IANA to our US zones
const TIMEZONE_MAPPINGS: Record<string, USTimezone> = {
  // Eastern Time zones
  "America/New_York": "America/New_York",
  "America/Detroit": "America/New_York",
  "America/Kentucky/Louisville": "America/New_York",
  "America/Kentucky/Monticello": "America/New_York",
  "America/Indiana/Indianapolis": "America/New_York",
  "America/Indiana/Vincennes": "America/New_York",
  "America/Indiana/Winamac": "America/New_York",
  "America/Indiana/Marengo": "America/New_York",
  "America/Indiana/Petersburg": "America/New_York",
  "America/Indiana/Vevay": "America/New_York",
  
  // Central Time zones
  "America/Chicago": "America/Chicago",
  "America/Indiana/Knox": "America/Chicago",
  "America/Indiana/Tell_City": "America/Chicago",
  "America/Menominee": "America/Chicago",
  "America/North_Dakota/Center": "America/Chicago",
  "America/North_Dakota/New_Salem": "America/Chicago",
  "America/North_Dakota/Beulah": "America/Chicago",
  
  // Mountain Time zones
  "America/Denver": "America/Denver",
  "America/Boise": "America/Denver",
  
  // Arizona (no DST)
  "America/Phoenix": "America/Phoenix",
  
  // Pacific Time zones
  "America/Los_Angeles": "America/Los_Angeles",
  
  // Alaska Time
  "America/Anchorage": "America/Anchorage",
  "America/Juneau": "America/Anchorage",
  "America/Metlakatla": "America/Anchorage",
  "America/Nome": "America/Anchorage",
  "America/Sitka": "America/Anchorage",
  "America/Yakutat": "America/Anchorage",
  
  // Hawaii Time
  "Pacific/Honolulu": "Pacific/Honolulu",
  
  // US Territories
  "America/Puerto_Rico": "America/Puerto_Rico",
  "Pacific/Guam": "Pacific/Guam",
  "Pacific/Pago_Pago": "Pacific/Pago_Pago",
};

/**
 * Detect the user's browser timezone and map it to our US timezone options
 * @returns USTimezone if detected and mappable, otherwise default to Eastern
 */
export function detectUserTimezone(): USTimezone {
  try {
    const browserTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    
    // Direct mapping
    if (browserTimezone in TIMEZONE_MAPPINGS) {
      return TIMEZONE_MAPPINGS[browserTimezone];
    }
    
    // Check if it's already one of our US zones
    if (browserTimezone in US_TIMEZONES) {
      return browserTimezone as USTimezone;
    }
    
    // Fallback for unmapped zones - try to infer from UTC offset
    const now = new Date();
    const offset = now.getTimezoneOffset(); // Minutes behind UTC (negative for ahead)
    
    // Map common US offsets (considering DST variations)
    if (offset >= 240 && offset <= 300) { // UTC-4 to UTC-5 (Eastern)
      return "America/New_York";
    } else if (offset >= 300 && offset <= 360) { // UTC-5 to UTC-6 (Central)
      return "America/Chicago";
    } else if (offset >= 360 && offset <= 420) { // UTC-6 to UTC-7 (Mountain)
      return "America/Denver";
    } else if (offset >= 420 && offset <= 480) { // UTC-7 to UTC-8 (Pacific)
      return "America/Los_Angeles";
    } else if (offset >= 480 && offset <= 540) { // UTC-8 to UTC-9 (Alaska)
      return "America/Anchorage";
    } else if (offset >= 600 && offset <= 660) { // UTC-10 to UTC-11 (Hawaii)
      return "Pacific/Honolulu";
    }
    
    // Default fallback
    return "America/New_York";
  } catch (error) {
    console.warn("Failed to detect timezone:", error);
    return "America/New_York";
  }
}

/**
 * Format timezone display name for UI
 */
export function formatTimezoneDisplay(timezone: USTimezone): string {
  return US_TIMEZONES[timezone];
}

/**
 * Get all US timezone options for dropdown menus
 */
export function getTimezoneOptions(): Array<{ value: USTimezone; label: string }> {
  return Object.entries(US_TIMEZONES).map(([value, label]) => ({
    value: value as USTimezone,
    label,
  }));
}

/**
 * Validate if a timezone string is a valid US timezone
 */
export function isValidUSTimezone(timezone: string): timezone is USTimezone {
  return timezone in US_TIMEZONES;
}