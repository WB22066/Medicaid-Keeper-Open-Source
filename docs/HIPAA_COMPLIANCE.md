# HIPAA Compliance Documentation

## Overview

This document outlines the HIPAA compliance measures implemented in the Medicaid Keeper application, including Protected Health Information (PHI) handling, encryption standards, and audit logging requirements.

---

## Protected Health Information (PHI) Fields

The following tables and fields contain Protected Health Information (PHI) subject to HIPAA regulations:

### 1. Users Table (`users`)

**Risk Level**: MEDIUM - Contains direct identifiers for authentication and identity

#### Direct Identifiers
- **firstName** - Individual's first name
- **lastName** - Individual's last name
- **email** - Email address
- **username** - Account username (may be personally identifying)

#### Profile & Session Data
- **profileImageUrl** - Photo of individual
- **timezone** - Location indicator
- **preferredLanguage** - Language preference

**Note**: The users table stores authentication and identity data only. All enrollee-specific health plan and personal data has been migrated to the dedicated `enrollees` table (see below).

### 2. Enrollees Table (`enrollees`)

**Risk Level**: HIGH - Contains direct identifiers and health plan information

#### Direct Identifiers
- **cellNumber** - Phone number
- **birthdate** - Date of birth
- **medicaidId** - Health plan beneficiary number (unique identifier)

#### Geographic Information
- **address** - Street address
- **city** - City
- **state** - State (2-letter code)
- **zipCode** - ZIP code

#### Health Plan Information
- **medicaidState** - Medicaid state of enrollment
- **medicaidStartDate** - Medicaid enrollment start date
- **medicaidEnrolledThroughDate** - Medicaid enrollment end date
- **nextRedeterminationDue** - Redetermination deadline

**Note**: The enrollees table has a 1:1 relationship with the users table via `user_id` (primary key and foreign key). Compliance status and monthly hours are calculated dynamically via the `monthly_compliance_view` PostgreSQL view and are not stored as columns.

### 3. User Exemption History (`user_exemption_history`)

**Risk Level**: HIGH - Contains sensitive medical/health exemption data

- **applicationNotes** - Free-text field may contain health conditions, disabilities, medical details
- **supportingDocuments** - S3 keys to medical documentation (diagnosis letters, doctor notes)
- **denialReason** - Free-text field may reference health information
- **effectiveDate** / **expirationDate** - Dates tied to health conditions

### 4. Exemption Notes (`user_exemption_notes`)

**Risk Level**: HIGH - Medical exemption conversations

- **noteText** - Free-text communications about health exemptions between enrollees and state admins
- **authorUserId** - Links to individual user

### 5. Attachments Table (`attachments`)

**Risk Level**: HIGH - Medical and work documentation (polymorphic)

- **attachableType** - Type of parent record (e.g., `redetermination_review`, `user_exemption`)
- **attachableId** - Links to the parent record
- **fileName** / **originalName** - May contain descriptive names revealing health info
- **s3Key** / **s3Bucket** - Links to actual documents (medical letters, pay stubs, employment verification)
- **description** - User-provided description of documentation

**Note**: This is a generic polymorphic attachment table used for redetermination reviews and other record types.

### 5a. User Exemption Attachments (`user_exemption_attachments`)

**Risk Level**: HIGH - Medical documentation (legacy, pending migration to generic `attachments` table)

- **fileName** / **originalName** - May contain descriptive names revealing health info
- **s3Key** / **s3Bucket** - Links to actual medical documents (diagnosis letters, prescriptions, doctor notes)
- **description** - User-provided description of medical documentation
- **exemptionId** - Links to the parent exemption record

**Note**: This dedicated table is planned for migration to the generic `attachments` table. See `docs/TODO-exemption-attachments-migration.md` for the migration plan.

### 6. Activities Table (`activities`)

**Risk Level**: MEDIUM - Work activity details

- **description** - Free-text field may contain:
  - Employer names (organizational affiliations)
  - Work locations (geographic data)
  - Supervisor names (personal identifiers)
  - Health-related work program details
- **activityStartDate** / **activityEndDate** - Work history dates
- **source** - Activity origin (`web`, `sms`, `voice`, `document`)
- **userId** - Links to individual user

### 7. Activity Attachments (`activity_attachments`)

**Risk Level**: MEDIUM - Work documentation with parsed data

- **fileName** / **originalName** - May contain personally identifying information
- **s3Key** / **s3Bucket** - Links to pay stubs, timesheets, employment letters
- **extractedData** - JSONB containing parsed information from documents:
  - Names parsed from documents
  - Addresses and locations
  - Employer information
  - Social security numbers (if present in documents)
  - Dates and financial information

### 8. Voice Activities Table (`voice_activities`)

**Risk Level**: HIGH - Voice call data with recordings and transcripts

- **callerPhone** - Phone number of the caller (direct identifier)
- **transcript** - Speech-to-text transcription of the call (may contain any type of PHI)
- **description** - AI-extracted activity description
- **organizationName** - Employer or organization name
- **recordingUrl** - URL to the call recording on Twilio
- **recordingSid** - Twilio recording identifier
- **enrolleeUserId** - Links to individual enrollee
- **callSid** - Twilio call session identifier

**Note**: Call recordings stored on Twilio contain the enrollee's spoken words and may include health conditions, personal details, or other PHI discussed during the call.

### 9. SMS Messages (`sms_messages`)

**Risk Level**: HIGH - Direct communications with PHI

- **messageBody** - Free-text messages may contain:
  - Health conditions or exemption discussions
  - Personal identifying details
  - Employment/activity information
- **fromNumber** / **toNumber** - Phone numbers (direct identifiers)
- **mediaUrls** - Links to MMS attachments (potentially containing PHI)
- **userId** - Links to individual user

### 10. User Login Tracking (`user_logins`)

**Risk Level**: LOW-MEDIUM - Location and device tracking

- **ipAddress** - Can be used to identify individual locations
- **userAgent** - Device fingerprinting data
- **country** / **city** - Geographic location data
- **timezone** - Location indicator
- **sessionId** - Session tracking
- **userId** - Links to individual user

**Note**: While individual fields may seem innocuous, combined login patterns can uniquely identify individuals

### 11. User Activity Audit (`user_activity_audit`)

**Risk Level**: HIGH - Contains PHI snapshots

- **oldValues** - JSONB containing previous state of PHI fields
- **newValues** - JSONB containing updated state of PHI fields
- **tableName** / **recordId** - References to PHI-containing records
- **ipAddress** / **userAgent** - User identification data

**Critical**: Audit logs preserve historical PHI even after original records are modified/deleted

### 12. Activity Audit Log (`activity_audit_log`)

**Risk Level**: MEDIUM - Activity change history

- **oldData** - JSONB containing previous activity data (descriptions, dates, hours)
- **newData** - JSONB containing updated activity data
- **activityId** - References specific activities containing PHI

### 13. Batch Import Logs (`batch_import_logs`)

**Risk Level**: MEDIUM - Import error details

- **errorDetails** - JSONB array may contain:
  - PHI data from failed import rows
  - Email addresses, names, medicaid IDs from error records
  - Free-text error messages referencing PHI
- **errorFileS3Key** - S3 reference to files potentially containing PHI

### 14. Fraud Detection Jobs (`fraud_detection_jobs`)

**Risk Level**: MEDIUM - Analysis results with PHI references

- **fraudFlagDetails** - JSONB containing:
  - Names detected in documents vs. user names (mismatch analysis)
  - Addresses and location data from documents
  - Employer and employment details
  - Specific PHI elements flagged as suspicious
- **s3Key** / **s3Bucket** - Links to analyzed documents

### 15. Monthly Fraud Scores (`monthly_fraud_scores`)

**Risk Level**: LOW-MEDIUM - Pattern analysis results

- **details** - JSONB containing:
  - Aggregated activity patterns
  - Employer counts and names
  - Work schedule analysis
  - May reference specific PHI elements in pattern descriptions
- **userId** - Links to individual user

### 16. Batch Import Jobs (`batch_import_jobs`)

**Risk Level**: MEDIUM - Processing queue with PHI file references

- **s3FileKey** - S3 reference to uploaded files containing:
  - Enrollee data (names, addresses, medicaid IDs, birthdates)
  - Activity data (descriptions, employer info)
  - Exemption data (medical information)
- **fileName** - May contain descriptive names revealing content type
- **reportS3Key** / **issuesS3Key** - S3 references to processing reports containing PHI
- **errorMessage** - Free-text error descriptions may reference specific PHI elements
- **performedByUserId** - Links to admin user who performed import

### 17. Redetermination Reviews (`redetermination_reviews`)

**Risk Level**: HIGH - Eligibility review data

- Contains case manager notes, review status, and decision details for Medicaid redetermination
- Linked to enrollees via user ID
- Attachments stored in the generic `attachments` table (attachableType = `redetermination_review`)

### Summary: PHI Data Categories

1. **Direct Identifiers**: Names, emails, phone numbers, medicaid IDs, addresses, birthdates
2. **Indirect Identifiers**: IP addresses, device data, geographic locations, timestamps
3. **Health Information**: Medical exemptions, health conditions, disability documentation
4. **Employment Information**: Employer names, work locations, supervisor names, pay stubs
5. **Communications**: SMS messages, voice transcripts, call recordings, exemption notes, application narratives
6. **Documents**: Medical letters, pay stubs, employment verification, uploaded attachments
7. **Audit Trails**: Historical snapshots of all above PHI categories

### High-Risk Free-Text Fields Requiring Special Attention

These fields allow unrestricted text input and may contain any type of PHI:

- `user_exemption_history.applicationNotes`
- `user_exemption_history.denialReason`
- `user_exemption_notes.noteText`
- `activities.description`
- `activity_attachments.extractedData`
- `voice_activities.transcript`
- `voice_activities.description`
- `sms_messages.messageBody`
- `batch_import_logs.errorDetails`
- `fraud_detection_jobs.fraudFlagDetails`

### Schema Synchronization Process

**Maintaining PHI Inventory Accuracy:**

This PHI inventory reflects the database schema as of February 2026, including the completed enrollee/user table separation and voice activity tables. To keep this documentation current:

1. **On Schema Changes**: When new tables or PHI-bearing fields are added to `shared/schema.ts`, this document must be updated
2. **Review Triggers**:
   - New table creation with user data
   - New JSONB fields storing free-text or structured data
   - New S3 reference fields (document storage)
   - New communication channels (email, messaging, calls)
   - New audit or logging tables
3. **Quarterly Review**: Conduct a systematic schema audit every 3 months to identify any undocumented PHI fields
4. **Developer Checklist**: Before merging schema changes, verify:
   - Does the new field store patient/enrollee identifiable information?
   - Does it reference health conditions, disabilities, or medical data?
   - Does it contain free-text that could include PHI?
   - Does it link to documents or communications containing PHI?

---

## Current Encryption Implementation

### Data at Rest Encryption ✅

**Provider**: Neon PostgreSQL (Serverless)

**Encryption Standard**: AES-256

**Implementation**: Built-in, automatically enabled

**Details**:
- All database files encrypted on NVMe SSD volumes using hardware-accelerated AES-256 block cipher
- Backup encryption using server-side encryption (SSE) on cloud object storage
- Write-ahead logs (WAL) and transaction logs encrypted
- Encryption keys managed via AWS Key Management Service (KMS) / Azure Key Vault
- Automatic key rotation policies in place
- Only services/users with specific IAM roles can access decryption keys
- All key access logged via AWS CloudTrail / Azure Monitor

**HIPAA Compliance**: ✅ Meets § 164.312(a)(1) and § 164.312(e)(2) requirements

### Data in Transit Encryption ✅

**Protocol**: TLS/SSL (required for all connections)

**Implementation**: Neon enforces SSL/TLS for all database connections with support for `verify-full` SSL mode

**HIPAA Compliance**: ✅ Meets transmission security requirements

### Compliance Certifications
- SOC 2 Type II certified
- ISO 27001 certified
- GDPR compliant
- CCPA compliant

### Breach Notification Exception

**Important**: Since PHI is encrypted using NIST-compliant AES-256 standards and encryption keys are stored separately, a data breach may NOT require patient notification under the HIPAA Breach Notification Rule **IF** the encryption keys were not compromised.

---

## Current Audit Logging Implementation

### Existing Implementation ✅
- **Login tracking** (`user_logins` table)
- Captures: user ID, IP address, user agent, device info, login timestamp, location data

### HIPAA Requirements - Not Yet Implemented ⚠️

Per § 164.312(b) - Audit Controls (REQUIRED), the system must log:

#### What Must Be Logged:
- **User identity** (user ID, username, role)
- **Timestamp** (ISO 8601 format)
- **Actions performed** (view, edit, delete, create, print, export)
- **PHI accessed**:
  - Which user's data was accessed
  - Specific fields viewed/modified
  - Screen/endpoint name
- **Source details**:
  - IP address
  - Device ID
  - User agent
  - Session ID
- **Result** (success, denied, failed)

#### Where Logging is Required:
- Profile views (own profile + admin viewing others)
- Activity lists (displays user names and personal data)
- User management screens (system admin, state admin viewing enrollees)
- All API endpoints returning PHI
- Export and print operations
- Search operations that query PHI
- Failed access attempts
- Voice call sessions accessing enrollee data

#### Log Requirements:
- **Tamper-proof**: Use WORM (Write Once Read Many) storage or cryptographic hashing
- **Encrypted**: Logs must be encrypted at rest (AES-256) and in transit (TLS 1.2+)
- **Retention**: Minimum 6 years (some states may require longer)
- **Review frequency**: Daily automated alerts + weekly/monthly manual reviews
- **Format**: Raw format for 6-12 months, compressed after initial period

#### Automated Alert Triggers:
- Multiple failed login attempts
- Access to records outside normal business hours
- Bulk PHI exports
- Unusual access patterns
- Former employee access attempts
- Access to VIP/sensitive records

---

## Future Implementation Plan: PHI Access Audit Logging

### Phase 1: Database Schema
**Task**: Create `phi_access_logs` table with tamper-proof design

```sql
CREATE TABLE phi_access_logs (
  id VARCHAR PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id VARCHAR NOT NULL,
  user_role VARCHAR NOT NULL,
  timestamp TIMESTAMP NOT NULL DEFAULT NOW(),
  action VARCHAR NOT NULL, -- view, edit, create, delete, print, export
  phi_accessed JSONB NOT NULL, -- {userId, fieldsViewed, screenName}
  source JSONB NOT NULL, -- {ipAddress, deviceId, userAgent, sessionId}
  result VARCHAR NOT NULL, -- success, denied, failed
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

-- Prevent updates and deletes (tamper-proof)
-- Implement via database triggers or application-level constraints
```

### Phase 2: Logging Utility
**Task**: Create PHI logging utility function

```typescript
interface PHIAccessLog {
  userId: string;
  userRole: string;
  action: 'view' | 'edit' | 'create' | 'delete' | 'print' | 'export';
  phiAccessed: {
    targetUserId: string;
    fieldsViewed: string[];
    screenName: string;
  };
  source: {
    ipAddress: string;
    deviceId: string;
    userAgent: string;
    sessionId: string;
  };
  result: 'success' | 'denied' | 'failed';
}

async function logPHIAccess(log: PHIAccessLog): Promise<void>
```

### Phase 3: Integration Points
**Tasks**: Add PHI access logging to:
1. User profile endpoints (GET /api/user, PATCH /api/user)
2. Enrollee data endpoints (enrollee profile, Medicaid info)
3. Activity endpoints displaying user names and personal data
4. Admin user management endpoints
5. State admin enrollee viewing endpoints
6. Export and print operations
7. Search endpoints
8. Voice call session endpoints (Talk-to-Comply)

### Phase 4: Admin Audit Dashboard
**Task**: Create admin audit log viewer with:
- Search and filter by user, date range, action type
- Export capability for compliance reviews
- Real-time suspicious activity alerts
- Visualization of access patterns

### Phase 5: Automated Monitoring
**Task**: Implement automated alerts for:
- Access outside business hours (configurable)
- Bulk data access (threshold-based)
- Multiple failed attempts
- Unusual access patterns (baseline analysis)
- Access by terminated users

### Phase 6: Retention & Compliance
**Task**: Configure:
- 6-year retention policy (minimum HIPAA requirement)
- Automated archival after 12 months
- Secure deletion after retention period
- Regular compliance reporting

---

## Business Associate Agreement (BAA)

### Required Actions:
- ✅ Verify Business Associate Agreement exists with Neon
- ✅ Ensure BAA explicitly requires:
  - AES-256 encryption for data at rest
  - TLS 1.3+ for data in transit
  - Key management responsibilities defined
  - Annual security reviews
  - Incident notification procedures

### Vendor Management:
- Document all vendors with access to PHI
- Maintain current BAAs for all business associates
- Review and update BAAs every 1-3 years

**Vendors with potential PHI access:**
- **Neon** — Database hosting (stores all PHI)
- **Twilio** — SMS/Voice provider (phone numbers, message content, call recordings)
- **AWS S3** — File storage (documents, attachments)
- **OpenAI** — NLU/Vision processing (voice transcripts, document content)
- **SendGrid / SMTP provider** — Email delivery (notification content)

---

## Optional: Enhanced Column-Level Encryption

For extra-sensitive fields (e.g., `medicaidId`), PostgreSQL's `pgcrypto` extension can provide application-level encryption:

**Note**: This is NOT required since Neon already provides AES-256 encryption at rest. Consider only if:
- Regulatory requirements demand field-level encryption
- Need to prevent database administrators from viewing PHI
- Implementing the breach notification exception strategy

**Trade-offs**:
- ✅ Additional layer of security
- ✅ Granular encryption control
- ❌ Performance overhead
- ❌ Cannot query encrypted fields directly
- ❌ Key management complexity

---

## Compliance Checklist

### Current Status
- ✅ Data at rest encryption (AES-256 via Neon)
- ✅ Data in transit encryption (TLS/SSL required)
- ✅ Key management (AWS KMS / Azure Key Vault)
- ✅ Login tracking (basic implementation)
- ✅ User/enrollee data separation (enrollees table for PHI, users table for auth)
- ⚠️ PHI access audit logging (planned, not implemented)
- ⚠️ Business Associate Agreement verification (needs confirmation for all vendors)
- ⚠️ 6-year log retention (needs implementation)
- ⚠️ Automated security alerts (needs implementation)
- ⚠️ Voice recording retention policy (needs implementation)

### Next Steps
1. Verify BAAs with Neon, Twilio, AWS, OpenAI, and email providers
2. Implement comprehensive PHI access audit logging (see Phase 1-6 above)
3. Create admin audit dashboard for log review
4. Configure automated alerts for suspicious access patterns
5. Implement voice recording archival and retention policy
6. Document log retention and secure deletion procedures
7. Conduct annual security reviews
8. Train staff on HIPAA audit log policies

---

## References

### HIPAA Security Rule
- **§ 164.312(b)** - Audit Controls (REQUIRED)
  - "Implement hardware, software, and/or procedural mechanisms that record and examine activity in information systems that contain or use ePHI"

- **§ 164.308(a)(1)(ii)(D)** - Information System Activity Review (REQUIRED)
  - "Regularly review records of information system activity"

- **§ 164.312(a)(1)** - Access Control (ADDRESSABLE)
  - Encryption is addressable but strongly recommended

- **§ 164.312(e)(2)** - Transmission Security (ADDRESSABLE)
  - Encryption in transit is addressable but strongly recommended

### Standards
- **NIST SP 800-66**: HIPAA Security Rule implementation guide
- **NIST SP 800-111**: Guide to Storage Encryption Technologies
- **NIST SP 800-52**: Guidelines for TLS implementations

### Penalties Reference
- Non-compliance penalties: $100 to $50,000 per violation
- Memorial Healthcare Systems settlement: $5.5M (failed to review access logs for 5 years)
- Athens Orthopedic Clinic: $1.5M (unencrypted database breach affecting 208,557 individuals)

---

## Document Version History

| Version | Date | Changes | Author |
|---------|------|---------|--------|
| 1.0 | 2025-10-17 | Initial HIPAA compliance documentation | System |
| 2.0 | 2026-02-13 | Updated for user/enrollee table separation, added enrollees table, voice_activities table, generic attachments table, added vendor BAA list, updated schema date | System |

---

## Contact Information

For questions regarding HIPAA compliance, contact:
- **Security Officer**: [To be assigned]
- **Privacy Officer**: [To be assigned]
- **Compliance Team**: [To be assigned]

---

*Last Updated: February 13, 2026*
