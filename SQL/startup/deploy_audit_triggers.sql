-- =====================================================
-- DEPLOY: Audit Triggers and Functions
-- =====================================================
-- Purpose: Create audit logging infrastructure for compliance
--          Tracks all activity changes with immutable audit trail
--
-- Tables Created:
--   - activity_audit_log: Activity change history
--   - user_activity_audit: General user action audit
--
-- Functions Created:
--   - log_activity_changes(): Logs INSERT/UPDATE/DELETE on activities
--   - log_user_activity_audit(): General purpose audit function
--
-- Triggers Created:
--   - activity_audit_trigger: Fires on all activity changes
--
-- Run this: On production deployment or database refresh
-- =====================================================

SELECT '🔐 Starting audit triggers deployment...' as status;

-- NOTE: Audit tables (activity_audit_log, user_activity_audit) are created
-- by Drizzle migrations from shared/schema.ts. This script only creates/updates
-- the trigger functions and triggers.

-- =====================================================
-- 1. Create Audit Functions
-- =====================================================

-- Activity Audit Logging Function
-- Logs all INSERT/UPDATE/DELETE operations on activities table
-- Captures changed_by_user_id from session variable 'app.current_user_id' if set
CREATE OR REPLACE FUNCTION log_activity_changes()
RETURNS TRIGGER AS $$
DECLARE
    v_changed_by VARCHAR(255);
BEGIN
    -- Try to get the current user from session variable (set by application)
    BEGIN
        v_changed_by := current_setting('app.current_user_id', true);
    EXCEPTION WHEN OTHERS THEN
        v_changed_by := NULL;
    END;
    
    -- Log INSERT operations
    IF TG_OP = 'INSERT' THEN
        INSERT INTO activity_audit_log (
            activity_id, user_id, operation, old_data, new_data, changed_at, changed_by_user_id
        ) VALUES (
            NEW.id, NEW.user_id, 'INSERT', NULL, row_to_json(NEW), NOW(), v_changed_by
        );
        RETURN NEW;
    END IF;

    -- Log UPDATE operations
    IF TG_OP = 'UPDATE' THEN
        INSERT INTO activity_audit_log (
            activity_id, user_id, operation, old_data, new_data, changed_at, changed_by_user_id
        ) VALUES (
            NEW.id, NEW.user_id, 'UPDATE', row_to_json(OLD), row_to_json(NEW), NOW(), v_changed_by
        );
        RETURN NEW;
    END IF;

    -- Log DELETE operations
    IF TG_OP = 'DELETE' THEN
        INSERT INTO activity_audit_log (
            activity_id, user_id, operation, old_data, new_data, changed_at, changed_by_user_id
        ) VALUES (
            OLD.id, OLD.user_id, 'DELETE', row_to_json(OLD), NULL, NOW(), v_changed_by
        );
        RETURN OLD;
    END IF;

    RETURN NULL;
EXCEPTION WHEN OTHERS THEN
    -- Don't let audit failures break the main operation
    RAISE WARNING 'Activity audit logging failed: %', SQLERRM;
    RETURN COALESCE(NEW, OLD);
END;
$$ LANGUAGE plpgsql;

-- User Activity Audit Function (General Purpose)
-- Can be called from application code for custom audit logging
-- Schema: operation, activity_id, old_data, new_data, changed_at

-- Drop existing function to allow parameter name changes
DROP FUNCTION IF EXISTS log_user_activity_audit(character varying, character varying, character varying, character varying, jsonb, jsonb) CASCADE;

CREATE OR REPLACE FUNCTION log_user_activity_audit(
    p_user_id character varying,
    p_activity_id character varying, 
    p_operation character varying,
    p_table_name character varying,
    p_old_data jsonb,
    p_new_data jsonb
)
RETURNS void AS $$
BEGIN
    INSERT INTO user_activity_audit (
        user_id, 
        activity_id, 
        operation,
        old_data, 
        new_data, 
        changed_at
    ) VALUES (
        p_user_id, 
        p_activity_id, 
        p_operation,
        p_old_data, 
        p_new_data, 
        NOW()
    );
EXCEPTION WHEN OTHERS THEN
    -- Don't let audit failures break the main operation
    RAISE WARNING 'User activity audit logging failed: %', SQLERRM;
END;
$$ LANGUAGE plpgsql;

SELECT '✅ Audit functions created' as status;

-- =====================================================
-- 3. Create Audit Triggers
-- =====================================================

-- Drop existing trigger if it exists
DROP TRIGGER IF EXISTS activity_audit_trigger ON activities;

-- Create activity audit trigger
CREATE TRIGGER activity_audit_trigger
AFTER INSERT OR UPDATE OR DELETE ON activities
FOR EACH ROW
EXECUTE FUNCTION log_activity_changes();

SELECT '✅ Audit triggers created' as status;

-- =====================================================
-- 4. Create Indexes for Performance
-- =====================================================

-- Index for activity_audit_log lookups
CREATE INDEX IF NOT EXISTS idx_activity_audit_log_activity_id 
    ON activity_audit_log (activity_id);

CREATE INDEX IF NOT EXISTS idx_activity_audit_log_user_id
    ON activity_audit_log (user_id);

CREATE INDEX IF NOT EXISTS idx_activity_audit_log_changed_at
    ON activity_audit_log (changed_at DESC);

-- Index for user_activity_audit lookups
CREATE INDEX IF NOT EXISTS idx_user_activity_audit_user_id
    ON user_activity_audit (user_id);

CREATE INDEX IF NOT EXISTS idx_user_activity_audit_changed_at
    ON user_activity_audit (changed_at DESC);

SELECT '✅ Audit indexes created' as status;

-- =====================================================
-- 5. Verification
-- =====================================================

SELECT 
  '📊 Audit tables status:' as info,
  COUNT(*) FILTER (WHERE tablename = 'activity_audit_log') as activity_audit_log,
  COUNT(*) FILTER (WHERE tablename = 'user_activity_audit') as user_activity_audit
FROM pg_tables
WHERE schemaname = 'public'
  AND tablename IN ('activity_audit_log', 'user_activity_audit');

SELECT 
  '📊 Audit functions status:' as info,
  COUNT(*) FILTER (WHERE proname = 'log_activity_changes') as log_activity_changes,
  COUNT(*) FILTER (WHERE proname = 'log_user_activity_audit') as log_user_activity_audit
FROM pg_proc
WHERE proname IN ('log_activity_changes', 'log_user_activity_audit');

SELECT 
  '📊 Audit triggers status:' as info,
  COUNT(*) FILTER (WHERE tgname = 'activity_audit_trigger') as activity_audit_trigger
FROM pg_trigger t
JOIN pg_class c ON t.tgrelid = c.oid
WHERE c.relname = 'activities'
  AND NOT tgisinternal;

SELECT '✅ Audit triggers deployment complete!' as status;
