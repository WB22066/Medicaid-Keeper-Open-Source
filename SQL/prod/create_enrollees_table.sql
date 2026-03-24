-- Create enrollees table for enrollee-specific data
-- Phase 1 of migration: mirrors fields from users table during transition
-- Uses user_id as primary key (same ID as users.id) for seamless FK compatibility
-- Note: Compliance hours/status come from monthly_compliance_history VIEW, not stored here

CREATE TABLE IF NOT EXISTS enrollees (
    user_id VARCHAR PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    
    -- Medicaid identification
    medicaid_id VARCHAR(50),
    medicaid_state VARCHAR(2),
    medicaid_start_date TIMESTAMP,
    medicaid_enrolled_through_date TIMESTAMP,
    
    -- Personal information
    birthdate TIMESTAMP,
    cell_number VARCHAR(15),
    
    -- Address information
    address TEXT,
    city TEXT,
    state VARCHAR(2),
    zip_code VARCHAR(10),
    
    -- Redetermination tracking
    next_redetermination_due TIMESTAMP,
    
    -- Audit trail
    created_at TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW()
);

-- Create indexes for common queries (idempotent)
CREATE INDEX IF NOT EXISTS idx_enrollees_medicaid_state ON enrollees(medicaid_state);
CREATE INDEX IF NOT EXISTS idx_enrollees_next_redetermination ON enrollees(next_redetermination_due);

-- Drop unused indexes if they exist (cleanup from previous version)
DROP INDEX IF EXISTS idx_enrollees_compliance_status;

-- Drop calculated columns if they exist (these come from VIEW, not stored)
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'enrollees' AND column_name = 'current_month_hours') THEN
        ALTER TABLE enrollees DROP COLUMN current_month_hours;
    END IF;
    IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'enrollees' AND column_name = 'compliance_status') THEN
        ALTER TABLE enrollees DROP COLUMN compliance_status;
    END IF;
    IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'enrollees' AND column_name = 'last_activity_date') THEN
        ALTER TABLE enrollees DROP COLUMN last_activity_date;
    END IF;
END $$;

-- Add comment explaining the table's purpose
COMMENT ON TABLE enrollees IS 'Enrollee-specific data separated from users table. Uses user_id as PK (same as users.id) for FK compatibility during migration. Compliance data comes from monthly_compliance_history VIEW.';
