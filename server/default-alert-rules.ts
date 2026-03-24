import { InsertAlertRule } from "@shared/schema";

/**
 * Default alert detection rules that apply to all states unless overridden
 * These are inserted as state = "DEFAULT" and can be edited by admins
 * States inherit from DEFAULT unless they have state-specific overrides
 */
export const DEFAULT_ALERT_RULES: Omit<InsertAlertRule, 'state'>[] = [
  // Activity-Level Rules (flags on individual documents/activities)
  {
    ruleCode: "name_mismatch",
    ruleName: "Name Mismatch",
    ruleType: "activity",
    description: "Document contains a different person's name than the user",
    thresholds: {}, // No configurable thresholds
    points: 0, // Activity-level flags don't contribute to monthly score
    active: true,
  },
  {
    ruleCode: "duplicate_document",
    ruleName: "Duplicate Document",
    ruleType: "activity",
    description: "Same document uploaded multiple times",
    thresholds: {},
    points: 0,
    active: true,
  },
  {
    ruleCode: "missing_information",
    ruleName: "Missing Information",
    ruleType: "activity",
    description: "Required fields not extracted from document",
    thresholds: {},
    points: 0,
    active: true,
  },
  {
    ruleCode: "invalid_data",
    ruleName: "Invalid Data",
    ruleType: "activity",
    description: "Extracted data fails validation",
    thresholds: {},
    points: 0,
    active: true,
  },

  // Monthly-Level Rules (pattern analysis across all activities in a month)
  {
    ruleCode: "multiple_employers_warning",
    ruleName: "Multiple Employers (Warning)",
    ruleType: "monthly",
    description: "Working for several employers in one month",
    thresholds: {
      employerCount: 5, // Trigger when 5+ employers
    },
    points: 15,
    active: true,
  },
  {
    ruleCode: "multiple_employers_excessive",
    ruleName: "Multiple Employers (Excessive)",
    ruleType: "monthly",
    description: "Working for too many employers in one month",
    thresholds: {
      employerCount: 8, // Trigger when 8+ employers
    },
    points: 30,
    active: true,
  },
  {
    ruleCode: "overlapping_hours",
    ruleName: "Overlapping Hours",
    ruleType: "monthly",
    description: "Multiple activities scheduled on the same day",
    thresholds: {}, // No configurable thresholds - just detects any overlaps
    points: 25,
    active: true,
  },
  {
    ruleCode: "out_of_range_hours",
    ruleName: "Out-of-Range Hours",
    ruleType: "monthly",
    description: "More than maximum allowed hours in a single day",
    thresholds: {
      maxHoursPerDay: 24, // Physically impossible to work more than 24 hours
    },
    points: 35,
    active: true,
  },
  {
    ruleCode: "suspicious_timing_late_month",
    ruleName: "Late Month Reporting",
    ruleType: "monthly",
    description: "All activities reported in the last week of the month",
    thresholds: {
      dayThreshold: 25, // All activities on day 25+ of month
      minActivities: 5, // Need at least 5 activities to trigger
    },
    points: 10,
    active: true,
  },
  {
    ruleCode: "suspicious_timing_same_weekday",
    ruleName: "Same Weekday Pattern",
    ruleType: "monthly",
    description: "All activities occur on the same day of the week",
    thresholds: {
      minActivities: 5, // Need at least 5 activities to trigger
    },
    points: 10,
    active: true,
  },
  {
    ruleCode: "suspiciously_round_hours",
    ruleName: "Suspiciously Round Hours",
    ruleType: "monthly",
    description: "All hours are whole numbers with no decimal variation",
    thresholds: {
      minActivities: 5, // Need at least 5 activities to trigger
    },
    points: 10,
    active: true,
  },
];

/**
 * Create DEFAULT alert rules (state = "DEFAULT")
 * These will be inserted once on system initialization and can be edited by admins
 */
export function createDefaultAlertRules(): InsertAlertRule[] {
  return DEFAULT_ALERT_RULES.map(rule => ({
    ...rule,
    state: "DEFAULT",
  }));
}

/**
 * Create state-specific override rules (for when a state wants to customize)
 */
export function createStateAlertRulesFromDefaults(state: string, defaultRules: any[]): InsertAlertRule[] {
  return defaultRules.map(rule => ({
    ruleCode: rule.ruleCode,
    ruleName: rule.ruleName,
    ruleType: rule.ruleType,
    description: rule.description,
    thresholds: rule.thresholds,
    points: rule.points,
    active: rule.active,
    state,
  }));
}
