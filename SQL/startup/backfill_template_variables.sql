-- Backfill variables_schema for all existing notification templates
-- This script extracts {{variableName}} patterns from template text and populates variables_schema column

-- Update all templates with extracted variables
UPDATE notification_templates
SET variables_schema = (
  SELECT jsonb_agg(DISTINCT var ORDER BY var)
  FROM (
    -- Extract from subject using regexp_matches
    SELECT (regexp_matches(COALESCE(subject, ''), '\{\{([^}]+)\}\}', 'g'))[1] AS var
    FROM notification_templates t2
    WHERE t2.id = notification_templates.id
    UNION
    -- Extract from body_html
    SELECT (regexp_matches(COALESCE(body_html, ''), '\{\{([^}]+)\}\}', 'g'))[1] AS var
    FROM notification_templates t2
    WHERE t2.id = notification_templates.id
    UNION
    -- Extract from body_text
    SELECT (regexp_matches(COALESCE(body_text, ''), '\{\{([^}]+)\}\}', 'g'))[1] AS var
    FROM notification_templates t2
    WHERE t2.id = notification_templates.id
    UNION
    -- Extract from body_text_short
    SELECT (regexp_matches(COALESCE(body_text_short, ''), '\{\{([^}]+)\}\}', 'g'))[1] AS var
    FROM notification_templates t2
    WHERE t2.id = notification_templates.id
    UNION
    -- Extract from body_text_long
    SELECT (regexp_matches(COALESCE(body_text_long, ''), '\{\{([^}]+)\}\}', 'g'))[1] AS var
    FROM notification_templates t2
    WHERE t2.id = notification_templates.id
  ) all_vars
  WHERE var IS NOT NULL AND var != ''
)
WHERE variables_schema IS NULL;
