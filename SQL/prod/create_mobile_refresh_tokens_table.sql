-- Create mobile_refresh_tokens table for JWT authentication
-- This table stores refresh tokens for mobile app authentication

CREATE TABLE IF NOT EXISTS mobile_refresh_tokens (
    id VARCHAR PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id VARCHAR NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token VARCHAR(255) NOT NULL UNIQUE,
    device_info TEXT,
    expires_at TIMESTAMP NOT NULL,
    created_at TIMESTAMP DEFAULT NOW() NOT NULL,
    last_used_at TIMESTAMP,
    is_revoked BOOLEAN DEFAULT FALSE NOT NULL
);

-- Create indexes for efficient lookups
CREATE INDEX IF NOT EXISTS idx_mobile_refresh_tokens_user ON mobile_refresh_tokens(user_id);
CREATE INDEX IF NOT EXISTS idx_mobile_refresh_tokens_token ON mobile_refresh_tokens(token);
CREATE INDEX IF NOT EXISTS idx_mobile_refresh_tokens_expires ON mobile_refresh_tokens(expires_at);

-- Add push notification columns to users table if they don't exist
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns 
                   WHERE table_name = 'users' AND column_name = 'push_notification_token') THEN
        ALTER TABLE users ADD COLUMN push_notification_token VARCHAR(255);
    END IF;
    
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns 
                   WHERE table_name = 'users' AND column_name = 'push_notification_platform') THEN
        ALTER TABLE users ADD COLUMN push_notification_platform VARCHAR(20);
    END IF;
END $$;
