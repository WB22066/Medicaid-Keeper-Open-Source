-- Drop redundant indexes that duplicate unique constraints
-- Each of these columns already has a UNIQUE constraint which creates an implicit index
-- Safe to run multiple times (IF EXISTS)

-- magic_link_tokens.token has .unique() constraint
DROP INDEX IF EXISTS idx_magic_link_tokens_token;

-- mobile_refresh_tokens.token has .unique() constraint
DROP INDEX IF EXISTS idx_mobile_refresh_tokens_token;

-- external_api_keys.key_hash has .unique() constraint
DROP INDEX IF EXISTS idx_api_keys_hash;

-- document_intake_jobs.job_id has .unique() constraint
DROP INDEX IF EXISTS idx_document_intake_jobs_job_id;

-- state_ai_parsing_configs: duplicate index (idx_state_ai_configs_state duplicates idx_state_ai_config_state)
DROP INDEX IF EXISTS idx_state_ai_configs_state;
