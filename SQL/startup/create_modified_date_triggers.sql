-- Triggers to update parent record's updated_at and last_modified_by when notes/attachments are added
-- Idempotent: safe to run multiple times

-- ============================================
-- EXEMPTION NOTE TRIGGER
-- Updates user_exemption_history when a note is added
-- ============================================

CREATE OR REPLACE FUNCTION fn_exemption_note_update_modified()
RETURNS TRIGGER AS $$
BEGIN
  UPDATE user_exemption_history
  SET 
    updated_at = NOW(),
    last_modified_by = NEW.author_user_id
  WHERE id = NEW.exemption_id;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_exemption_note_update_modified ON user_exemption_notes;

CREATE TRIGGER trg_exemption_note_update_modified
  AFTER INSERT ON user_exemption_notes
  FOR EACH ROW
  EXECUTE FUNCTION fn_exemption_note_update_modified();

-- ============================================
-- EXEMPTION ATTACHMENT TRIGGER
-- Updates user_exemption_history when an attachment is added
-- ============================================

CREATE OR REPLACE FUNCTION fn_exemption_attachment_update_modified()
RETURNS TRIGGER AS $$
BEGIN
  UPDATE user_exemption_history
  SET 
    updated_at = NOW(),
    last_modified_by = NEW.uploaded_by
  WHERE id = NEW.exemption_id;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_exemption_attachment_update_modified ON user_exemption_attachments;

CREATE TRIGGER trg_exemption_attachment_update_modified
  AFTER INSERT ON user_exemption_attachments
  FOR EACH ROW
  EXECUTE FUNCTION fn_exemption_attachment_update_modified();

-- ============================================
-- REDETERMINATION REVIEW NOTE TRIGGER
-- Updates redetermination_reviews when a note is added
-- ============================================

CREATE OR REPLACE FUNCTION fn_review_note_update_modified()
RETURNS TRIGGER AS $$
BEGIN
  UPDATE redetermination_reviews
  SET 
    updated_at = NOW(),
    last_modified_by = NEW.author_user_id
  WHERE id = NEW.review_id;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_review_note_update_modified ON redetermination_review_notes;

CREATE TRIGGER trg_review_note_update_modified
  AFTER INSERT ON redetermination_review_notes
  FOR EACH ROW
  EXECUTE FUNCTION fn_review_note_update_modified();

-- ============================================
-- GENERIC ATTACHMENTS TRIGGER (for redetermination reviews)
-- Updates redetermination_reviews when an attachment with attachable_type='redetermination_review' is added
-- ============================================

CREATE OR REPLACE FUNCTION fn_generic_attachment_update_modified()
RETURNS TRIGGER AS $$
BEGIN
  -- Only update parent for redetermination_review attachments
  IF NEW.attachable_type = 'redetermination_review' THEN
    UPDATE redetermination_reviews
    SET 
      updated_at = NOW(),
      last_modified_by = NEW.uploaded_by
    WHERE id = NEW.attachable_id;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_generic_attachment_update_modified ON attachments;

CREATE TRIGGER trg_generic_attachment_update_modified
  AFTER INSERT ON attachments
  FOR EACH ROW
  EXECUTE FUNCTION fn_generic_attachment_update_modified();

-- Log successful deployment
DO $$
BEGIN
  RAISE NOTICE '✅ Modified date triggers deployed successfully';
END $$;
