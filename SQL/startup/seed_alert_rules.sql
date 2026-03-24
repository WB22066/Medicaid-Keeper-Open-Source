-- Seed Alert Rules
-- DEFAULT fraud detection rules that apply to all states unless overridden
-- Runs ONLY if no DEFAULT alert rules exist (respects admin deletions/modifications)
-- If admin deletes individual rules, they stay deleted (not self-healing)

INSERT INTO alert_rules (
  state, rule_code, rule_name, rule_type, description, thresholds, points, active
)
SELECT * FROM (VALUES
  -- Activity-Level Rules (flags on individual documents/activities)
  ('DEFAULT', 'name_mismatch', 'Name Mismatch', 'activity', 'Document contains a different person''s name than the user', '{}'::jsonb, 0, true),
  ('DEFAULT', 'duplicate_document', 'Duplicate Document', 'activity', 'Same document uploaded multiple times', '{}'::jsonb, 0, true),
  ('DEFAULT', 'missing_information', 'Missing Information', 'activity', 'Required fields not extracted from document', '{}'::jsonb, 0, true),
  ('DEFAULT', 'invalid_data', 'Invalid Data', 'activity', 'Extracted data fails validation', '{}'::jsonb, 0, true),
  
  -- Monthly-Level Rules (pattern analysis across all activities in a month)
  ('DEFAULT', 'multiple_employers_warning', 'Multiple Employers (Warning)', 'monthly', 'Working for several employers in one month', '{"employerCount": 5}'::jsonb, 15, true),
  ('DEFAULT', 'multiple_employers_excessive', 'Multiple Employers (Excessive)', 'monthly', 'Working for too many employers in one month', '{"employerCount": 8}'::jsonb, 30, true),
  ('DEFAULT', 'overlapping_hours', 'Overlapping Hours', 'monthly', 'Multiple activities scheduled on the same day', '{}'::jsonb, 25, true),
  ('DEFAULT', 'out_of_range_hours', 'Out-of-Range Hours', 'monthly', 'More than maximum allowed hours in a single day', '{"maxHoursPerDay": 24}'::jsonb, 35, true),
  ('DEFAULT', 'suspicious_timing_late_month', 'Late Month Reporting', 'monthly', 'All activities reported in the last week of the month', '{"dayThreshold": 25, "minActivities": 5}'::jsonb, 10, true),
  ('DEFAULT', 'suspicious_timing_same_weekday', 'Same Weekday Pattern', 'monthly', 'All activities occur on the same day of the week', '{"minActivities": 5}'::jsonb, 10, true),
  ('DEFAULT', 'suspiciously_round_hours', 'Suspiciously Round Hours', 'monthly', 'All hours are whole numbers with no decimal variation', '{"minActivities": 5}'::jsonb, 10, true)
) AS v(state, rule_code, rule_name, rule_type, description, thresholds, points, active)
WHERE NOT EXISTS (
  SELECT 1 FROM alert_rules WHERE state = 'DEFAULT' LIMIT 1
);
