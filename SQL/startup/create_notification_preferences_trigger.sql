-- Trigger to auto-create default notification preferences for new users
-- This ensures every user gets default preferences (email ON, SMS OFF) automatically
-- Covers all user creation paths: registration, OAuth, batch imports, admin creation

-- Create notification_type enum if it doesn't exist
DO $$ BEGIN
  CREATE TYPE notification_type AS ENUM (
    'compliance_reminders',
    'activity_alerts',
    'exemption_updates',
    'redetermination_notices',
    'system_announcements'
  );
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

-- Function to create default notification preferences
CREATE OR REPLACE FUNCTION create_default_notification_preferences()
RETURNS TRIGGER AS $$
BEGIN
  -- Insert 5 default notification preferences for the new user
  -- email_enabled = true (notifications ON by default)
  -- sms_enabled = false (SMS opt-in only)
  INSERT INTO notification_preferences (user_id, notification_type, email_enabled, sms_enabled, threshold_value, days_before)
  VALUES 
    (NEW.id, 'compliance_reminders', true, false, NULL, NULL),
    (NEW.id, 'activity_alerts', true, false, NULL, NULL),
    (NEW.id, 'exemption_updates', true, false, NULL, NULL),
    (NEW.id, 'redetermination_notices', true, false, NULL, NULL),
    (NEW.id, 'system_announcements', true, false, NULL, NULL)
  ON CONFLICT (user_id, notification_type) DO NOTHING; -- Idempotent
  
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Drop and recreate trigger to ensure it's current
DROP TRIGGER IF EXISTS trigger_create_notification_preferences ON users;

-- Create trigger that fires AFTER each user insert
CREATE TRIGGER trigger_create_notification_preferences
  AFTER INSERT ON users
  FOR EACH ROW
  EXECUTE FUNCTION create_default_notification_preferences();
