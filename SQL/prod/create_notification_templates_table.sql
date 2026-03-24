-- Create notification templates table and related enums
-- Idempotent: Can be run multiple times safely

-- Create template_type enum if it doesn't exist
DO $$ BEGIN
  CREATE TYPE template_type AS ENUM (
    'email_verification',
    'password_reset',
    'exemption_approved',
    'exemption_denied',
    'exemption_expiring',
    'compliance_reminder',
    'activity_logged',
    'redetermination_due',
    'redetermination_approved',
    'redetermination_flagged',
    'batch_import_complete',
    'batch_import_failed',
    'account_created',
    'sms_activity_confirmation',
    'sms_compliance_alert',
    'sms_exemption_update'
  );
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

-- Create template_channel enum if it doesn't exist
DO $$ BEGIN
  CREATE TYPE template_channel AS ENUM ('email', 'sms');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

-- Create notification_templates table if it doesn't exist
CREATE TABLE IF NOT EXISTS notification_templates (
  id VARCHAR PRIMARY KEY DEFAULT gen_random_uuid(),
  
  -- Template identification
  template_type template_type NOT NULL,
  channel template_channel NOT NULL,
  language VARCHAR(2) NOT NULL DEFAULT 'en',
  state_code VARCHAR(10) NOT NULL DEFAULT 'Default',
  
  -- Email fields (nullable for SMS templates)
  subject VARCHAR(500),
  body_html TEXT,
  body_text TEXT,
  
  -- SMS fields (nullable for email templates)
  body_text_short VARCHAR(500),
  body_text_long TEXT,
  
  -- Metadata
  is_active BOOLEAN NOT NULL DEFAULT true,
  variables_schema JSONB,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW(),
  last_modified_by VARCHAR REFERENCES users(id),
  
  -- Unique constraint: one active template per (templateType, channel, language, stateCode)
  CONSTRAINT uniq_active_template UNIQUE (template_type, channel, language, state_code)
);

-- Create indices
CREATE INDEX IF NOT EXISTS idx_templates_state ON notification_templates(state_code);
CREATE INDEX IF NOT EXISTS idx_templates_type ON notification_templates(template_type);
CREATE INDEX IF NOT EXISTS idx_templates_channel ON notification_templates(channel);

-- ALTER existing table if state_code is too small (migration from VARCHAR(2) to VARCHAR(10))
DO $$ BEGIN
  ALTER TABLE notification_templates ALTER COLUMN state_code TYPE VARCHAR(10);
EXCEPTION
  WHEN undefined_column THEN null; -- Table doesn't exist yet, no problem
  WHEN others THEN null; -- Other errors, continue
END $$;
