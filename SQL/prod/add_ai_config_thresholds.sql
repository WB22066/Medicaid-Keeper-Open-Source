-- Add missing confidence threshold columns to state_ai_parsing_configs table
-- Run this in production to fix the "column high_confidence_threshold does not exist" error

-- First, ensure the ai_engine enum exists with all values
DO $$ 
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'ai_engine') THEN
        CREATE TYPE ai_engine AS ENUM (
            'openai_gpt4o',
            'openai_gpt4o_mini',
            'google_gemini_1_5_pro',
            'google_gemini_1_5_flash',
            'anthropic_claude_3_5_sonnet'
        );
    END IF;
END $$;

-- Create the table if it doesn't exist
CREATE TABLE IF NOT EXISTS state_ai_parsing_configs (
    id VARCHAR PRIMARY KEY DEFAULT gen_random_uuid()::text,
    state_code VARCHAR(2) NOT NULL UNIQUE,
    primary_engine ai_engine NOT NULL DEFAULT 'openai_gpt4o',
    secondary_engine ai_engine NOT NULL DEFAULT 'google_gemini_1_5_pro',
    high_confidence_threshold DECIMAL(3,2) NOT NULL DEFAULT 0.85,
    medium_confidence_threshold DECIMAL(3,2) NOT NULL DEFAULT 0.70,
    low_confidence_threshold DECIMAL(3,2) NOT NULL DEFAULT 0.50,
    fallback_threshold DECIMAL(3,2) NOT NULL DEFAULT 0.75,
    missing_fields_fallback_count INTEGER NOT NULL DEFAULT 2,
    use_system_credentials BOOLEAN NOT NULL DEFAULT true,
    updated_by VARCHAR REFERENCES users(id),
    created_at TIMESTAMP DEFAULT NOW() NOT NULL,
    updated_at TIMESTAMP DEFAULT NOW() NOT NULL
);

-- Add missing columns if table already exists but is missing columns
DO $$
BEGIN
    -- Add high_confidence_threshold if missing
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_name = 'state_ai_parsing_configs' 
        AND column_name = 'high_confidence_threshold'
    ) THEN
        ALTER TABLE state_ai_parsing_configs 
        ADD COLUMN high_confidence_threshold DECIMAL(3,2) NOT NULL DEFAULT 0.85;
    END IF;

    -- Add medium_confidence_threshold if missing
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_name = 'state_ai_parsing_configs' 
        AND column_name = 'medium_confidence_threshold'
    ) THEN
        ALTER TABLE state_ai_parsing_configs 
        ADD COLUMN medium_confidence_threshold DECIMAL(3,2) NOT NULL DEFAULT 0.70;
    END IF;

    -- Add low_confidence_threshold if missing
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_name = 'state_ai_parsing_configs' 
        AND column_name = 'low_confidence_threshold'
    ) THEN
        ALTER TABLE state_ai_parsing_configs 
        ADD COLUMN low_confidence_threshold DECIMAL(3,2) NOT NULL DEFAULT 0.50;
    END IF;

    -- Add fallback_threshold if missing
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_name = 'state_ai_parsing_configs' 
        AND column_name = 'fallback_threshold'
    ) THEN
        ALTER TABLE state_ai_parsing_configs 
        ADD COLUMN fallback_threshold DECIMAL(3,2) NOT NULL DEFAULT 0.75;
    END IF;

    -- Add missing_fields_fallback_count if missing
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_name = 'state_ai_parsing_configs' 
        AND column_name = 'missing_fields_fallback_count'
    ) THEN
        ALTER TABLE state_ai_parsing_configs 
        ADD COLUMN missing_fields_fallback_count INTEGER NOT NULL DEFAULT 2;
    END IF;

    -- Add use_system_credentials if missing
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_name = 'state_ai_parsing_configs' 
        AND column_name = 'use_system_credentials'
    ) THEN
        ALTER TABLE state_ai_parsing_configs 
        ADD COLUMN use_system_credentials BOOLEAN NOT NULL DEFAULT true;
    END IF;

    -- Add secondary_engine if missing
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_name = 'state_ai_parsing_configs' 
        AND column_name = 'secondary_engine'
    ) THEN
        ALTER TABLE state_ai_parsing_configs 
        ADD COLUMN secondary_engine ai_engine NOT NULL DEFAULT 'google_gemini_1_5_pro';
    END IF;

    -- Add updated_by if missing
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_name = 'state_ai_parsing_configs' 
        AND column_name = 'updated_by'
    ) THEN
        ALTER TABLE state_ai_parsing_configs 
        ADD COLUMN updated_by VARCHAR REFERENCES users(id);
    END IF;

    -- Add created_at if missing
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_name = 'state_ai_parsing_configs' 
        AND column_name = 'created_at'
    ) THEN
        ALTER TABLE state_ai_parsing_configs 
        ADD COLUMN created_at TIMESTAMP DEFAULT NOW() NOT NULL;
    END IF;

    -- Add updated_at if missing
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_name = 'state_ai_parsing_configs' 
        AND column_name = 'updated_at'
    ) THEN
        ALTER TABLE state_ai_parsing_configs 
        ADD COLUMN updated_at TIMESTAMP DEFAULT NOW() NOT NULL;
    END IF;
END $$;

-- Create index if not exists
CREATE INDEX IF NOT EXISTS idx_state_ai_config_state ON state_ai_parsing_configs(state_code);

-- Verify the table structure
SELECT column_name, data_type, column_default, is_nullable
FROM information_schema.columns 
WHERE table_name = 'state_ai_parsing_configs'
ORDER BY ordinal_position;
