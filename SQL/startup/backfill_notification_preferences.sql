-- Backfill script: Create default notification preferences for existing users
-- This script is idempotent and safe to run multiple times
-- It finds all users without notification preferences and creates defaults for them

-- Insert default preferences for users who don't have them yet
INSERT INTO notification_preferences (user_id, notification_type, email_enabled, sms_enabled, threshold_value, days_before)
SELECT 
  u.id,
  nt.notification_type::notification_type,  -- Cast VARCHAR to enum
  true AS email_enabled,  -- Email ON by default
  false AS sms_enabled,    -- SMS OFF by default (opt-in)
  NULL AS threshold_value,
  NULL AS days_before
FROM 
  users u
CROSS JOIN (
  VALUES 
    ('compliance_reminders'),
    ('activity_alerts'),
    ('exemption_updates'),
    ('redetermination_notices'),
    ('system_announcements')
) AS nt(notification_type)
WHERE NOT EXISTS (
  -- Only insert if this user doesn't already have this notification type
  SELECT 1 
  FROM notification_preferences np 
  WHERE np.user_id = u.id 
    AND np.notification_type::TEXT = nt.notification_type
);

-- Log the results
DO $$
DECLARE
  user_count INTEGER;
  pref_count INTEGER;
BEGIN
  -- Count users who now have complete notification preferences
  SELECT COUNT(DISTINCT user_id) INTO user_count
  FROM notification_preferences;
  
  -- Count total preference rows
  SELECT COUNT(*) INTO pref_count
  FROM notification_preferences;
  
  RAISE NOTICE 'Backfill complete: % users now have notification preferences (% total preference rows)', user_count, pref_count;
END $$;
