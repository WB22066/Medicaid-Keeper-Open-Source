# Exemption Attachments Migration to Generic Table

**Status:** NOT STARTED — as of June 2025, exemption attachments still use the dedicated `user_exemption_attachments` table. The generic `attachments` table exists and is used for redetermination review attachments, but exemption attachments have not yet been migrated.

## Overview
Migrate exemption attachments from the dedicated `user_exemption_attachments` table to the polymorphic `attachments` table for unified attachment handling.

**Note:** This is a simplified beta approach. Old exemption attachments will NOT be migrated - they will become inaccessible. New uploads will use the generic table immediately.

## Current State
- **Source Table:** `user_exemption_attachments` (dedicated table with FK to `user_exemption_history`) — still in use
- **Target Table:** `attachments` (generic polymorphic table) — exists, used by redetermination reviews only
- **Schema Compatibility:** 100% - all fields exist in both tables
- **Storage Layer:** `server/storage/exemption-storage.ts` — all 5 attachment methods (`getExemptionAttachments`, `getExemptionAttachment`, `createExemptionAttachment`, `updateExemptionAttachmentDescription`, `deleteExemptionAttachment`) still reference `userExemptionAttachments` directly

## Field Mapping

| user_exemption_attachments | attachments | Notes |
|---------------------------|-------------|-------|
| id | id | — |
| exemptionId | attachableId | Renamed |
| — | attachableType | Set to `'user_exemption'` |
| fileName | fileName | Direct copy |
| originalName | originalName | Direct copy |
| fileSize | fileSize | Direct copy |
| fileType | fileType | Direct copy |
| s3Key | s3Key | Direct copy |
| s3Bucket | s3Bucket | Direct copy |
| description | description | Direct copy |
| uploadedAt | uploadedAt | Direct copy |
| uploadedBy | uploadedBy | Direct copy |

---

## Phase 1: Schema Updates

### 1.1 Update Attachable Type Enum
- [ ] Add `'user_exemption'` to `attachableType` enum in `insertGenericAttachmentSchema` (shared/schema.ts line ~1170)

---

## Phase 2: Storage Layer Updates

### 2.1 Update ExemptionStorage Methods (server/storage/exemption-storage.ts)

**Refactor 5 methods to use `attachments` table:**

- [ ] `getExemptionAttachments(exemptionId)` - Query `attachments` WHERE `attachable_type='user_exemption'` AND `attachable_id=exemptionId`
- [ ] `getExemptionAttachment(attachmentId)` - Query `attachments` by ID
- [ ] `createExemptionAttachment(attachment)` - Insert into `attachments` with `attachableType='user_exemption'`
- [ ] `updateExemptionAttachmentDescription(attachmentId, description)` - Update `attachments` table
- [ ] `deleteExemptionAttachment(attachmentId)` - Delete from `attachments` table

---

## Phase 3: Trigger Updates

### 3.1 Extend Generic Attachment Trigger (SQL/prod/create_modified_date_triggers.sql)

- [ ] Update `fn_generic_attachment_update_modified()` to handle `attachable_type='user_exemption'`:

```sql
CREATE OR REPLACE FUNCTION fn_generic_attachment_update_modified()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.attachable_type = 'redetermination_review' THEN
    UPDATE redetermination_reviews
    SET updated_at = NOW(), last_modified_by = NEW.uploaded_by
    WHERE id = NEW.attachable_id;
  ELSIF NEW.attachable_type = 'user_exemption' THEN
    UPDATE user_exemption_history
    SET updated_at = NOW(), last_modified_by = NEW.uploaded_by
    WHERE id = NEW.attachable_id;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
```

---

## Phase 4: Cleanup (Can Be Done Immediately)

### 4.1 Database Cleanup
- [ ] Drop old trigger: `DROP TRIGGER IF EXISTS trg_exemption_attachment_update_modified ON user_exemption_attachments;`
- [ ] Drop old function: `DROP FUNCTION IF EXISTS fn_exemption_attachment_update_modified();`
- [ ] Drop old table: `DROP TABLE IF EXISTS user_exemption_attachments;`

### 4.2 Schema Cleanup
- [ ] Remove `userExemptionAttachments` table definition from `shared/schema.ts`
- [ ] Remove related types: `UserExemptionAttachment`, `InsertUserExemptionAttachment`
- [ ] Update imports in exemption-storage.ts

---

## Testing Checklist

### Functional Tests
- [ ] Upload attachment to exemption (enrollee)
- [ ] Upload attachment to exemption (case worker)
- [ ] Upload attachment to exemption (admin)
- [ ] View attachments list
- [ ] Download attachment
- [ ] Update attachment description
- [ ] Delete attachment (own uploads only)
- [ ] Verify `updated_at`/`last_modified_by` triggers fire on parent exemption

### Access Control Tests
- [ ] Enrollee can only access own exemption attachments
- [ ] Case worker can access assigned enrollee attachments
- [ ] State portal can access state-scoped attachments
- [ ] Admin can access all attachments

---

## Estimated Effort

| Phase | Time |
|-------|------|
| Phase 1: Schema Updates | 15 min |
| Phase 2: Storage Layer | 1 hour |
| Phase 3: Trigger Updates | 15 min |
| Phase 4: Cleanup | 30 min |
| Testing | 1 hour |
| **Total** | **2-3 hours** |

---

## Files to Modify

1. `shared/schema.ts` - Add enum value, remove old table definition
2. `server/storage/exemption-storage.ts` - Refactor 5 methods
3. `SQL/prod/create_modified_date_triggers.sql` - Extend generic trigger, remove old trigger

---

## What This Approach Skips (Beta Simplification)

- ~~Data migration script~~
- ~~Feature flag for gradual rollout~~
- ~~Dual-read/write patterns~~
- ~~Verification queries~~
- ~~Rollback plan~~

**Impact:** Old exemption attachments become inaccessible. S3 files remain but are orphaned.
