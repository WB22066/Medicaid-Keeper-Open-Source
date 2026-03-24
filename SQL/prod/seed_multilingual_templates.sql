-- Medicaid Keeper - Multilingual Email Template Seed Script
-- Run this in production to add Tagalog (tl), Vietnamese (vi), and Haitian Creole (ht) templates
-- For both Default and MD state codes
-- 
-- NOTE: Uses ON CONFLICT DO NOTHING so it's safe to run multiple times
-- After running, use the Admin Template Editor to Auto Translate each template

-- =====================================================
-- DEFAULT STATE CODE - Tagalog (tl)
-- =====================================================

INSERT INTO notification_templates (template_type, channel, language, state_code, subject, body_html, body_text, variables_schema, is_active)
SELECT 
  template_type, channel, 'tl', state_code, subject, body_html, body_text, variables_schema, is_active
FROM notification_templates
WHERE state_code = 'Default' AND language = 'en' AND channel = 'email'
ON CONFLICT DO NOTHING;

-- =====================================================
-- DEFAULT STATE CODE - Vietnamese (vi)
-- =====================================================

INSERT INTO notification_templates (template_type, channel, language, state_code, subject, body_html, body_text, variables_schema, is_active)
SELECT 
  template_type, channel, 'vi', state_code, subject, body_html, body_text, variables_schema, is_active
FROM notification_templates
WHERE state_code = 'Default' AND language = 'en' AND channel = 'email'
ON CONFLICT DO NOTHING;

-- =====================================================
-- DEFAULT STATE CODE - Haitian Creole (ht)
-- =====================================================

INSERT INTO notification_templates (template_type, channel, language, state_code, subject, body_html, body_text, variables_schema, is_active)
SELECT 
  template_type, channel, 'ht', state_code, subject, body_html, body_text, variables_schema, is_active
FROM notification_templates
WHERE state_code = 'Default' AND language = 'en' AND channel = 'email'
ON CONFLICT DO NOTHING;

-- =====================================================
-- MD STATE CODE - Tagalog (tl)
-- =====================================================

INSERT INTO notification_templates (template_type, channel, language, state_code, subject, body_html, body_text, variables_schema, is_active)
SELECT 
  template_type, channel, 'tl', state_code, subject, body_html, body_text, variables_schema, is_active
FROM notification_templates
WHERE state_code = 'MD' AND language = 'en' AND channel = 'email'
ON CONFLICT DO NOTHING;

-- =====================================================
-- MD STATE CODE - Vietnamese (vi)
-- =====================================================

INSERT INTO notification_templates (template_type, channel, language, state_code, subject, body_html, body_text, variables_schema, is_active)
SELECT 
  template_type, channel, 'vi', state_code, subject, body_html, body_text, variables_schema, is_active
FROM notification_templates
WHERE state_code = 'MD' AND language = 'en' AND channel = 'email'
ON CONFLICT DO NOTHING;

-- =====================================================
-- MD STATE CODE - Haitian Creole (ht)
-- =====================================================

INSERT INTO notification_templates (template_type, channel, language, state_code, subject, body_html, body_text, variables_schema, is_active)
SELECT 
  template_type, channel, 'ht', state_code, subject, body_html, body_text, variables_schema, is_active
FROM notification_templates
WHERE state_code = 'MD' AND language = 'en' AND channel = 'email'
ON CONFLICT DO NOTHING;

-- =====================================================
-- Verification Query
-- =====================================================

-- After running, verify with:
-- SELECT state_code, language, COUNT(*) as template_count 
-- FROM notification_templates 
-- WHERE channel = 'email' 
-- GROUP BY state_code, language 
-- ORDER BY state_code, language;
