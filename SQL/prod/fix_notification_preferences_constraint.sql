-- ============================================================================
-- PRODUCTION FIX: notification_preferences unique constraint
-- ============================================================================
-- Purpose: Fix the "no unique or exclusion constraint matching the ON CONFLICT 
--          specification" error during user registration
-- 
-- Problem: The notification_preferences table trigger uses:
--          ON CONFLICT (user_id, notification_type) DO NOTHING
--          But production is missing the unique constraint on these columns.
--
-- Run this script ONCE on your production database to fix the issue.
-- ============================================================================

-- Step 1: Check for and remove any duplicate entries (keep first occurrence)
-- This is necessary before adding the unique constraint
DELETE FROM notification_preferences a
USING notification_preferences b
WHERE a.ctid > b.ctid
  AND a.user_id = b.user_id
  AND a.notification_type = b.notification_type;

-- Step 2: Check if primary key already exists with correct columns
DO $$
DECLARE
    pk_exists BOOLEAN;
    pk_columns TEXT;
BEGIN
    -- Get current primary key columns
    SELECT string_agg(a.attname, ', ' ORDER BY array_position(i.indkey, a.attnum))
    INTO pk_columns
    FROM pg_index i
    JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = ANY(i.indkey)
    WHERE i.indrelid = 'notification_preferences'::regclass
      AND i.indisprimary;
    
    IF pk_columns = 'user_id, notification_type' THEN
        RAISE NOTICE 'Primary key already correctly set on (user_id, notification_type)';
    ELSIF pk_columns IS NOT NULL THEN
        RAISE NOTICE 'Current primary key is on: %. Will add unique index instead.', pk_columns;
    ELSE
        RAISE NOTICE 'No primary key found. Will add unique index.';
    END IF;
END $$;

-- Step 3: Create unique index (this works with ON CONFLICT)
-- Using CREATE INDEX IF NOT EXISTS for idempotency
CREATE UNIQUE INDEX IF NOT EXISTS idx_notification_preferences_user_type 
ON notification_preferences (user_id, notification_type);

-- Step 4: Verify the fix
DO $$
DECLARE
    idx_exists BOOLEAN;
BEGIN
    SELECT EXISTS (
        SELECT 1 FROM pg_indexes 
        WHERE tablename = 'notification_preferences' 
          AND indexname = 'idx_notification_preferences_user_type'
    ) INTO idx_exists;
    
    IF idx_exists THEN
        RAISE NOTICE '✅ SUCCESS: Unique index created. Registration should now work.';
    ELSE
        RAISE EXCEPTION '❌ FAILED: Could not create unique index.';
    END IF;
END $$;

-- Step 5: Show final table structure for verification
SELECT 
    'notification_preferences' as table_name,
    indexname,
    indexdef
FROM pg_indexes 
WHERE tablename = 'notification_preferences';
