-- =====================================================
-- DEPLOY: Business Logic Triggers
-- =====================================================
-- Purpose: Create triggers for data validation and automation
--
-- Functions Created:
--   - validate_activity_dates(): Date validation for activities
--   - set_next_redetermination_due(): Auto-calculate review dates
--   - cleanup_orphaned_alerts(): Delete alerts when all linked activities removed
--
-- Triggers Created:
--   - activity_date_validation_trigger: Validates activity dates
--   - set_next_redetermination_due_trigger: Auto-sets review dates
--   - cleanup_orphaned_alerts_trigger: Auto-cleanup orphaned alerts
--
-- Run this: On production deployment or database refresh
-- =====================================================

SELECT '⚙️ Starting business logic triggers deployment...' as status;

-- =====================================================
-- 1. Activity Date Validation
-- =====================================================

-- Activity Date Validation Function
-- Prevents invalid date ranges and future/past date limits
CREATE OR REPLACE FUNCTION validate_activity_dates()
RETURNS TRIGGER AS $$
BEGIN
  -- Allow activities up to 90 days in the future
  IF NEW.activity_start_date > CURRENT_DATE + INTERVAL '90 days' THEN
    RAISE EXCEPTION 'Activity start date cannot be more than 90 days in the future';
  END IF;
  
  -- End date must be same day or after start date
  IF NEW.activity_end_date IS NOT NULL AND NEW.activity_end_date < NEW.activity_start_date THEN
    RAISE EXCEPTION 'Activity end date cannot be before start date';
  END IF;
  
  -- Don't allow activities more than 3 years in the past
  IF NEW.activity_start_date < CURRENT_DATE - INTERVAL '3 years' THEN
    RAISE EXCEPTION 'Activity start date cannot be more than 3 years in the past';
  END IF;
  
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Drop existing trigger if it exists
DROP TRIGGER IF EXISTS activity_date_validation_trigger ON activities;

-- Create activity date validation trigger
CREATE TRIGGER activity_date_validation_trigger
    BEFORE INSERT OR UPDATE ON activities
    FOR EACH ROW
    EXECUTE FUNCTION validate_activity_dates();

SELECT '✅ Activity validation trigger created' as status;

-- =====================================================
-- 2. Redetermination Auto-Calculation
-- =====================================================

-- Redetermination Due Date Function
-- Auto-calculates next_redetermination_due for new enrollees
-- Reviews run on 1st of month after 6 complete months
-- Example: Enrollee created May 15, 2025 -> First review Nov 1, 2025 (after May-Oct complete)
CREATE OR REPLACE FUNCTION set_next_redetermination_due()
RETURNS TRIGGER AS $$
BEGIN
  -- Only set if not explicitly provided (allows manual override during INSERT)
  IF NEW.next_redetermination_due IS NULL THEN
    -- Get first day of creation month, then add 6 months
    -- May 15, 2025 -> May 1, 2025 -> Nov 1, 2025
    NEW.next_redetermination_due := (DATE_TRUNC('month', NEW.created_at) + INTERVAL '6 months')::DATE;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Drop existing triggers (from both tables for cleanup)
DROP TRIGGER IF EXISTS set_next_redetermination_due_trigger ON users;
DROP TRIGGER IF EXISTS set_next_redetermination_due_trigger ON enrollees;

-- Create redetermination trigger on enrollees table
CREATE TRIGGER set_next_redetermination_due_trigger
  BEFORE INSERT ON enrollees
  FOR EACH ROW
  EXECUTE FUNCTION set_next_redetermination_due();

SELECT '✅ Redetermination trigger created on enrollees table' as status;

-- =====================================================
-- 3. Orphaned Alert Cleanup
-- =====================================================

-- Cleanup Orphaned Alerts Function
-- Automatically deletes user_alerts when all linked activities are removed
-- This prevents orphaned alerts when activities are deleted via SQL or cascade
CREATE OR REPLACE FUNCTION cleanup_orphaned_alerts()
RETURNS TRIGGER AS $$
BEGIN
  -- Delete the parent alert if no linked activities remain
  DELETE FROM user_alerts
  WHERE id = OLD.user_alert_id
    AND NOT EXISTS (
      SELECT 1 FROM user_alert_activities
      WHERE user_alert_id = OLD.user_alert_id
    );
  
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;

-- Drop existing trigger if it exists
DROP TRIGGER IF EXISTS cleanup_orphaned_alerts_trigger ON user_alert_activities;

-- Create cleanup trigger - fires after each row delete
CREATE TRIGGER cleanup_orphaned_alerts_trigger
    AFTER DELETE ON user_alert_activities
    FOR EACH ROW
    EXECUTE FUNCTION cleanup_orphaned_alerts();

SELECT '✅ Orphaned alert cleanup trigger created' as status;

-- =====================================================
-- 5. Backfill Existing Enrollees
-- =====================================================

-- Backfill existing enrollees with correct next_redetermination_due
-- (1st of creation month + 6 months)
-- Only update if currently NULL
UPDATE enrollees
SET next_redetermination_due = (DATE_TRUNC('month', created_at) + INTERVAL '6 months')::DATE
WHERE next_redetermination_due IS NULL;

SELECT '✅ Backfilled redetermination dates for existing enrollees' as status;

-- =====================================================
-- 6. Verification
-- =====================================================

SELECT 
  '📊 Business logic functions status:' as info,
  COUNT(*) FILTER (WHERE proname = 'validate_activity_dates') as validate_activity_dates,
  COUNT(*) FILTER (WHERE proname = 'set_next_redetermination_due') as set_next_redetermination_due,
  COUNT(*) FILTER (WHERE proname = 'cleanup_orphaned_alerts') as cleanup_orphaned_alerts
FROM pg_proc
WHERE proname IN ('validate_activity_dates', 'set_next_redetermination_due', 'cleanup_orphaned_alerts');

SELECT 
  '📊 Business logic triggers on activities:' as info,
  COUNT(*) FILTER (WHERE tgname = 'activity_date_validation_trigger') as validation_trigger
FROM pg_trigger t
JOIN pg_class c ON t.tgrelid = c.oid
WHERE c.relname = 'activities'
  AND NOT tgisinternal;

SELECT 
  '📊 Business logic triggers on enrollees:' as info,
  COUNT(*) FILTER (WHERE tgname = 'set_next_redetermination_due_trigger') as redetermination_trigger
FROM pg_trigger t
JOIN pg_class c ON t.tgrelid = c.oid
WHERE c.relname = 'enrollees'
  AND NOT tgisinternal;

SELECT 
  '📊 Business logic triggers on user_alert_activities:' as info,
  COUNT(*) FILTER (WHERE tgname = 'cleanup_orphaned_alerts_trigger') as cleanup_orphaned_alerts_trigger
FROM pg_trigger t
JOIN pg_class c ON t.tgrelid = c.oid
WHERE c.relname = 'user_alert_activities'
  AND NOT tgisinternal;

SELECT 
  '📊 Enrollees with redetermination dates:' as info,
  COUNT(*) as total_enrollees,
  COUNT(next_redetermination_due) as enrollees_with_review_date,
  COUNT(*) - COUNT(next_redetermination_due) as enrollees_without_review_date
FROM enrollees;

SELECT '✅ Business logic triggers deployment complete!' as status;
