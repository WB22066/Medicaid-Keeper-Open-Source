-- Add variables_schema column to existing notification_templates table
-- This is a migration script that adds the column if it doesn't exist

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 
    FROM information_schema.columns 
    WHERE table_name = 'notification_templates' 
    AND column_name = 'variables_schema'
  ) THEN
    ALTER TABLE notification_templates 
    ADD COLUMN variables_schema JSONB;
    
    RAISE NOTICE 'Added variables_schema column to notification_templates';
  ELSE
    RAISE NOTICE 'variables_schema column already exists in notification_templates';
  END IF;
END $$;
