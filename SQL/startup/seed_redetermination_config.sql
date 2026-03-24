-- Seed Redetermination Configuration
-- DEFAULT configuration with federal H.R. 1 minimums
-- Runs ONLY if DEFAULT config doesn't exist (respects admin deletions/modifications)
-- If admin deletes the DEFAULT config, it stays deleted (not self-healing)

INSERT INTO redetermination_config (
  state, 
  review_frequency_months, 
  min_compliant_months_to_approve, 
  min_compliant_months_to_flag, 
  verification_months_required
)
SELECT 
  'DEFAULT',
  6,  -- H.R. 1 requirement: 6-month reviews
  5,  -- Conservative default: 5/6 months compliant for auto-approval
  2,  -- Flag if < 2/6 months compliant
  6   -- Verify all 6 months between reviews
WHERE NOT EXISTS (
  SELECT 1 FROM redetermination_config WHERE state = 'DEFAULT'
);
