-- Backfill enrollees table from users table
-- One-time migration to copy existing enrollee data
-- Safe to run multiple times (INSERT ... ON CONFLICT DO NOTHING)
-- Note: Compliance fields are NOT copied - they come from the VIEW

INSERT INTO enrollees (
    user_id,
    medicaid_id,
    medicaid_state,
    medicaid_start_date,
    medicaid_enrolled_through_date,
    birthdate,
    cell_number,
    address,
    city,
    state,
    zip_code,
    next_redetermination_due,
    created_at,
    updated_at
)
SELECT 
    id,
    medicaid_id,
    medicaid_state,
    medicaid_start_date,
    medicaid_enrolled_through_date,
    birthdate,
    cell_number,
    address,
    city,
    state,
    zip_code,
    next_redetermination_due,
    created_at,
    updated_at
FROM users
WHERE user_role = 'enrollee'
ON CONFLICT (user_id) DO NOTHING;

-- Log how many records were backfilled
DO $$
DECLARE
    enrollee_count INTEGER;
BEGIN
    SELECT COUNT(*) INTO enrollee_count FROM enrollees;
    RAISE NOTICE 'Enrollees table now contains % records', enrollee_count;
END $$;
