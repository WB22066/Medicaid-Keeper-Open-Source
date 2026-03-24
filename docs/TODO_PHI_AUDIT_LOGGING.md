# PHI Audit Logging Implementation

**Status:** Not started  
**Priority:** High (HIPAA compliance - § 164.312(b))  
**Complexity:** High  
**Estimated Effort:** 58 hours across 5 phases

---

## Overview

Implement comprehensive audit logging to track every instance of Protected Health Information (PHI) access for HIPAA compliance. Each access event is logged with: who accessed it, what was accessed, when, from where, and what action occurred.

**Key Requirements:**
- Append-only logs (immutable - cannot be modified or deleted)
- 6-year retention policy
- Tamper detection via checksums
- Offsite backup

---

## Phase 1: Database Schema & Infrastructure

### Task 1.1: Create PHI Audit Logs Table
- [ ] File: `SQL/prod/create_phi_access_log_table.sql`
- [ ] Create `phi_access_log` table with fields:

```sql
CREATE TABLE phi_access_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  
  -- Actor (who performed the action)
  actor_user_id UUID REFERENCES users(id),
  actor_email TEXT,
  actor_name TEXT,
  actor_role TEXT, -- 'enrollee', 'admin', 'state_portal', 'case_worker', 'api_key'
  actor_ip_address TEXT,
  actor_user_agent TEXT,
  actor_device TEXT,
  actor_browser TEXT,
  actor_os TEXT,
  
  -- Subject (whose data was accessed)
  -- Note: subject_user_id references users(id). Enrollee-specific PHI
  -- (medicaid_id, birthdate, cell_number, address) is stored in the
  -- enrollees table (FK: enrollees.user_id → users.id), not in users.
  subject_user_id UUID REFERENCES users(id),
  subject_medicaid_id TEXT,
  subject_name TEXT,
  subject_state TEXT,
  
  -- Action details
  action_type TEXT NOT NULL, -- 'view', 'create', 'update', 'delete', 'export', 'download', 'api_access'
  action_category TEXT NOT NULL, -- 'profile', 'activity', 'exemption', 'redetermination', 'attachment', 'alert', 'batch_import', 'auth'
  action_endpoint TEXT,
  action_method TEXT, -- 'GET', 'POST', 'PATCH', 'DELETE'
  action_description TEXT,
  
  -- Object details
  object_type TEXT, -- 'user', 'activity', 'exemption', 'redetermination', 'attachment', 'alert'
  object_id UUID,
  object_table TEXT,
  
  -- Data changes (for mutations)
  old_values JSONB,
  new_values JSONB,
  fields_accessed TEXT[],
  
  -- Context
  session_id TEXT,
  request_id TEXT,
  api_key_id UUID,
  channel TEXT, -- 'web', 'mobile', 'api', 'batch_job', 'scheduler'
  source_page TEXT,
  
  -- Result
  success BOOLEAN DEFAULT true,
  failure_reason TEXT,
  rows_returned INTEGER,
  
  -- Timestamps
  created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
  
  -- Integrity
  checksum TEXT -- SHA-256 hash for tamper detection
);
```

### Task 1.2: Create Indexes
- [ ] File: `SQL/prod/create_phi_access_log_table.sql`
- [ ] Add indexes:
```sql
CREATE INDEX idx_phi_log_actor ON phi_access_log(actor_user_id, created_at DESC);
CREATE INDEX idx_phi_log_subject ON phi_access_log(subject_user_id, created_at DESC);
CREATE INDEX idx_phi_log_date ON phi_access_log(created_at DESC);
CREATE INDEX idx_phi_log_action ON phi_access_log(action_type, action_category);
CREATE INDEX idx_phi_log_object ON phi_access_log(object_type, object_id);
CREATE INDEX idx_phi_log_state ON phi_access_log(subject_state, created_at DESC);
```

### Task 1.3: Create Immutability Trigger
- [ ] File: `SQL/prod/create_phi_access_log_table.sql`
- [ ] Prevent modifications (append-only):
```sql
CREATE OR REPLACE FUNCTION prevent_phi_log_modification()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'PHI access logs cannot be modified or deleted for HIPAA compliance';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER phi_log_immutable
BEFORE UPDATE OR DELETE ON phi_access_log
FOR EACH ROW
EXECUTE FUNCTION prevent_phi_log_modification();
```

### Task 1.4: Create Archive Table
- [ ] File: `SQL/prod/create_phi_access_log_table.sql`
- [ ] Create `phi_access_log_archive` for records older than 1 year (same schema + `archived_at` field)

### Task 1.5: Add Schema to Drizzle
- [ ] File: `shared/schema.ts`
- [ ] Add `phiAccessLog` table definition
- [ ] Add `phiAccessLogArchive` table definition
- [ ] Create insert/select types

### Task 1.6: Add Request ID Middleware
- [ ] File: `server/routes.ts`
- [ ] Generate UUID for each request: `req.requestId = crypto.randomUUID()`
- [ ] Set response header: `res.setHeader('X-Request-Id', req.requestId)`
- [ ] Extend Express Request type with requestId

---

## Phase 2: Logging Service & Middleware

### Task 2.1: Create PHI Logger Service
- [ ] File: `server/services/phi-logger-service.ts` (new)
- [ ] Implement `PhiLoggerService` class:
```typescript
class PhiLoggerService {
  async logAccess(params: {
    actor: ActorInfo;
    subject: SubjectInfo;
    action: ActionInfo;
    object?: ObjectInfo;
    context: ContextInfo;
    result: ResultInfo;
  }): Promise<void>;
  
  private generateChecksum(record: PhiLogRecord): string;
  private async batchInsert(records: PhiLogRecord[]): Promise<void>;
}
```
- [ ] Fire-and-forget pattern (do NOT await in handlers)
- [ ] Error handling: graceful failure, don't crash if logging fails

### Task 2.2: Create PHI Route Configuration
- [ ] File: `server/config/phi-routes.ts` (new)
- [ ] Define route metadata for all PHI endpoints:
```typescript
const PHI_ROUTES: Record<string, PhiRouteConfig> = {
  'GET /api/user': { category: 'profile', action: 'view', selfAccess: true },
  'GET /api/users/:userId': { category: 'profile', action: 'view' },
  // ... all 80+ routes
};
```

### Task 2.3: Create PHI Logging Middleware
- [ ] File: `server/middleware/phi-logger.ts` (new)
- [ ] Capture request context (IP, user agent, session, request ID)
- [ ] Identify PHI-related routes from config
- [ ] Attach logging context to request
- [ ] Log after response completes (using `res.on('finish')`)

### Task 2.4: Create Storage Module
- [ ] File: `server/storage/phi-audit-storage.ts` (new)
- [ ] Implement database operations:
  - `insertPhiLog(record: PhiLogRecord): Promise<void>`
  - `getPhiLogs(filters: PhiLogFilters): Promise<PhiLogRecord[]>`
  - `getPhiLogsCount(filters: PhiLogFilters): Promise<number>`
  - `archiveLogs(beforeDate: Date): Promise<number>`

### Task 2.5: Update Storage Interface
- [ ] File: `server/storage/interfaces/index.ts`
- [ ] Add PHI audit methods to IStorage interface

---

## Phase 3: Endpoint Instrumentation (80+ Routes)

Add `phiLogger.logAccess()` calls after successful auth and before returning data.

### Task 3.1: Authentication Routes (5 endpoints)
- [ ] `POST /api/login` - Log action: `LOGIN` (success/failure)
- [ ] `POST /api/logout` - Log action: `LOGOUT`
- [ ] `POST /api/auth/mobile/login` - Log action: `MOBILE_LOGIN`
- [ ] `POST /api/auth/mobile/refresh` - Log action: `TOKEN_REFRESH`
- [ ] `POST /api/register` - Log action: `REGISTER`

### Task 3.2: User/Profile Routes (10 endpoints)
- [ ] `GET /api/user` - Log action: `VIEW_OWN_PROFILE`
- [ ] `GET /api/users/:userId` - Log action: `VIEW_ENROLLEE`
- [ ] `PATCH /api/profile` - Log action: `UPDATE_PROFILE` (capture changes)
- [ ] `PATCH /api/user/medicaid-account` - Log action: `UPDATE_MEDICAID_INFO` (capture changes)
- [ ] `GET /api/user/logins` - Log action: `VIEW_LOGIN_HISTORY`
- [ ] `GET /api/admin/user/:userId` - Log action: `ADMIN_VIEW_ENROLLEE`
- [ ] `GET /api/admin/user/:userId/dashboard-stats` - Log action: `VIEW_ENROLLEE_DASHBOARD`
- [ ] `GET /api/admin/user/:userId/recent-activities` - Log action: `VIEW_ENROLLEE_ACTIVITIES`
- [ ] `PATCH /api/admin/user/:userId/role` - Log action: `CHANGE_USER_ROLE` (capture changes)
- [ ] `GET /api/admin/users` - Log action: `LIST_USERS` (log filters, row count)

### Task 3.3: Activity Routes (12 endpoints)
- [ ] `GET /api/activities` - Log action: `VIEW_ACTIVITY_LIST`
- [ ] `GET /api/activities/:id` - Log action: `VIEW_ACTIVITY`
- [ ] `GET /api/activities/month/:year/:month` - Log action: `VIEW_ACTIVITIES_BY_MONTH`
- [ ] `GET /api/activities/by-month` - Log action: `VIEW_ACTIVITIES_GROUPED`
- [ ] `POST /api/activities` - Log action: `CREATE_ACTIVITY`
- [ ] `PATCH /api/activities/:id` - Log action: `UPDATE_ACTIVITY` (capture changes)
- [ ] `DELETE /api/activities/:id` - Log action: `DELETE_ACTIVITY`
- [ ] `GET /api/activities/:id/attachments` - Log action: `VIEW_ACTIVITY_ATTACHMENTS`
- [ ] `DELETE /api/activities/:id/remove-attachment` - Log action: `DELETE_ACTIVITY_ATTACHMENT`
- [ ] `GET /api/activity-attachments/:id/download` - Log action: `DOWNLOAD_ATTACHMENT`
- [ ] `POST /api/parse-document` - Log action: `PARSE_DOCUMENT`
- [ ] `GET /api/admin/user/:userId/activities` - Log action: `ADMIN_VIEW_ACTIVITIES`

### Task 3.4: Exemption Routes (15 endpoints)
- [ ] `GET /api/medicaid-exemptions` - Log action: `VIEW_EXEMPTION_TYPES`
- [ ] `GET /api/user-exemptions` - Log action: `VIEW_OWN_EXEMPTIONS`
- [ ] `POST /api/user-exemptions` - Log action: `CREATE_EXEMPTION`
- [ ] `PUT /api/user-exemptions/:id` - Log action: `UPDATE_EXEMPTION` (capture changes)
- [ ] `DELETE /api/user-exemptions/:id` - Log action: `DELETE_EXEMPTION`
- [ ] `GET /api/exemptions/:id/attachments` - Log action: `VIEW_EXEMPTION_ATTACHMENTS`
- [ ] `POST /api/exemptions/:id/attachments/upload` - Log action: `UPLOAD_EXEMPTION_ATTACHMENT`
- [ ] `PUT /api/exemptions/attachments/:id/description` - Log action: `UPDATE_ATTACHMENT_DESCRIPTION`
- [ ] `DELETE /api/exemptions/attachments/:id` - Log action: `DELETE_EXEMPTION_ATTACHMENT`
- [ ] `GET /api/admin/all-exemptions` - Log action: `ADMIN_VIEW_ALL_EXEMPTIONS`
- [ ] `PATCH /api/admin/exemptions/:id/status` - Log action: `CHANGE_EXEMPTION_STATUS` (capture changes)
- [ ] `GET /api/state-dashboard/exemptions` - Log action: `STATE_VIEW_EXEMPTIONS`
- [ ] `GET /api/v1/external/exemptions/:id/notes` - Log action: `API_VIEW_EXEMPTION_NOTES`
- [ ] `POST /api/v1/external/exemptions/:id/notes` - Log action: `API_ADD_EXEMPTION_NOTE`
- [ ] `GET /api/v1/external/exemptions/:id/attachments` - Log action: `API_VIEW_EXEMPTION_ATTACHMENTS`

### Task 3.5: Redetermination Routes (15 endpoints)
- [ ] `GET /api/redetermination-reviews/list` - Log action: `LIST_REDETERMINATIONS`
- [ ] `GET /api/redetermination-reviews/:id` - Log action: `VIEW_REDETERMINATION`
- [ ] `GET /api/redetermination-reviews/user/:userId` - Log action: `VIEW_USER_REDETERMINATIONS`
- [ ] `GET /api/redetermination-reviews/:id/history` - Log action: `VIEW_REDETERMINATION_HISTORY`
- [ ] `PATCH /api/redetermination-reviews/:id/status` - Log action: `UPDATE_REDETERMINATION_STATUS` (capture changes)
- [ ] `PATCH /api/redetermination-reviews/:id/state` - Log action: `CHANGE_REDETERMINATION_STATE` (capture changes)
- [ ] `PATCH /api/redetermination-reviews/:id/outcome` - Log action: `SET_REDETERMINATION_OUTCOME` (capture changes)
- [ ] `GET /api/redetermination-reviews/:id/notes` - Log action: `VIEW_REDETERMINATION_NOTES`
- [ ] `POST /api/redetermination-reviews/:id/notes` - Log action: `ADD_REDETERMINATION_NOTE`
- [ ] `GET /api/redetermination-reviews/:id/attachments` - Log action: `VIEW_REDETERMINATION_ATTACHMENTS`
- [ ] `POST /api/redetermination-reviews/:id/attachments` - Log action: `UPLOAD_REDETERMINATION_ATTACHMENT`
- [ ] `GET /api/v1/external/redetermination-reviews` - Log action: `API_LIST_REDETERMINATIONS`
- [ ] `GET /api/v1/external/redetermination-reviews/:id` - Log action: `API_VIEW_REDETERMINATION`
- [ ] `PATCH /api/v1/external/redetermination-detail/:id/status` - Log action: `API_UPDATE_REDETERMINATION`
- [ ] `POST /api/v1/external/redetermination-detail/:id/notes` - Log action: `API_ADD_REDETERMINATION_NOTE`

### Task 3.6: Alert Routes (5 endpoints)
- [ ] `GET /api/v1/external/enrollees/:id/alerts` - Log action: `VIEW_ENROLLEE_ALERTS`
- [ ] `GET /api/v1/external/enrollees/:id/alerts/:id/activities` - Log action: `VIEW_ALERT_ACTIVITIES`
- [ ] `GET /api/state/enrollees/:id/alerts` - Log action: `STATE_VIEW_ALERTS`
- [ ] Alert review actions - Log action: `REVIEW_ALERT`
- [ ] Alert dismiss actions - Log action: `DISMISS_ALERT`

### Task 3.7: Export Routes (5 endpoints)
- [ ] `GET /api/state-dashboard/audit-logs/export` - Log action: `EXPORT_AUDIT_LOGS`
- [ ] `GET /api/admin/enrollees/export` - Log action: `EXPORT_ENROLLEES`
- [ ] `GET /api/admin/redetermination-reviews/export-with-history` - Log action: `EXPORT_REDETERMINATIONS`
- [ ] `GET /api/admin/redetermination-reviews/export-history` - Log action: `EXPORT_REDETERMINATION_HISTORY`
- [ ] `GET /api/user/reporting-hours/export` - Log action: `EXPORT_REPORTING_HOURS`

### Task 3.8: Batch Import Routes (6 endpoints)
- [ ] `POST /api/batch-import/parse` - Log action: `PARSE_BATCH_FILE`
- [ ] `POST /api/batch-import/enrollees` - Log action: `BATCH_IMPORT_ENROLLEES` (log count)
- [ ] `POST /api/batch-import/activities` - Log action: `BATCH_IMPORT_ACTIVITIES` (log count)
- [ ] `POST /api/batch-import/exemptions` - Log action: `BATCH_IMPORT_EXEMPTIONS` (log count)
- [ ] `GET /api/batch-import/jobs/:id` - Log action: `VIEW_BATCH_JOB`
- [ ] `GET /api/batch-import/logs` - Log action: `VIEW_BATCH_LOGS`

### Task 3.9: External API Routes (12 endpoints)
- [ ] `GET /api/v1/external/enrollees` - Log action: `API_LIST_ENROLLEES`
- [ ] `GET /api/v1/external/enrollees/:id/compliance-summary` - Log action: `API_VIEW_COMPLIANCE`
- [ ] `GET /api/v1/external/activities/:id` - Log action: `API_VIEW_ACTIVITY`
- [ ] `POST /api/v1/external/enrollees` - Log action: `API_CREATE_ENROLLEE`
- [ ] `POST /api/v1/external/activities` - Log action: `API_CREATE_ACTIVITY`
- [ ] `POST /api/v1/external/exemptions` - Log action: `API_CREATE_EXEMPTION`
- [ ] `DELETE /api/v1/external/exemptions/:id/attachments/:id` - Log action: `API_DELETE_ATTACHMENT`
- [ ] `DELETE /api/v1/external/redetermination-reviews/:id/attachments/:id` - Log action: `API_DELETE_ATTACHMENT`

### Task 3.10: Failed Access Logging
- [ ] Log authorization failures with result='failure' and reason in metadata
- [ ] Log caught errors with result='failure' (no sensitive details)
- [ ] Log 404s when trying to access non-existent records

---

## Phase 4: Admin Dashboard & Reporting

### Task 4.1: Create PHI Audit API Endpoints
- [ ] File: `server/routes/phi-audit-api-routes.ts` (new)
- [ ] `GET /api/admin/phi-audit-logs` - List logs with filters
  - Query params: dateFrom, dateTo, actionType, actionCategory, actorUserId, subjectUserId, state
  - Paginated response
  - **Role-based access:** admin (all states), state_portal (own state only)
- [ ] `GET /api/admin/phi-audit-logs/export` - Export logs as CSV
- [ ] `GET /api/admin/phi-audit-logs/summary` - Access statistics

### Task 4.2: Create PHI Audit Viewer UI
- [ ] File: `client/src/pages/phi-audit.tsx` (new)
- [ ] Features:
  - Date range picker
  - Filter by action type (view, create, update, delete, export)
  - Filter by category (profile, activity, exemption, redetermination, attachment)
  - Filter by actor (who accessed)
  - Filter by subject (whose data was accessed)
  - Filter by state
  - Pagination (server-side)
  - Export to CSV button

### Task 4.3: Create Audit Table Component
- [ ] File: `client/src/components/admin/PhiAuditTable.tsx` (new)
- [ ] Columns: Timestamp, Actor, Subject, Action, Category, Object, IP, Result
- [ ] Expandable rows for metadata/changes
- [ ] Accessibility compliant

### Task 4.4: Add Navigation Link
- [ ] Add "PHI Audit Logs" to admin sidebar
- [ ] Only visible to admin and state_portal roles

### Task 4.5: Frontend Logging Hook (Optional)
- [ ] File: `client/src/hooks/usePhiAudit.ts` (new)
- [ ] React hook that fires on page mount for view events
- [ ] Makes POST to `/api/audit/log-client-action`

---

## Phase 5: Retention, Archival & Integrity

### Task 5.1: Document Retention Policy
- [ ] File: `docs/PHI_RETENTION_POLICY.md`
- [ ] Active logs: 1 year in `phi_access_log`
- [ ] Archived logs: Years 2-6 in `phi_access_log_archive`
- [ ] After 6 years: Eligible for purge (with documented approval)
- [ ] Note: Must keep logs for minimum 6 years per HIPAA

### Task 5.2: Create Archival Job
- [ ] File: `SQL/prod/phi_archival_job.sql`
- [ ] Scheduled function to move logs older than 1 year to archive table
- [ ] Verify checksums before archiving
- [ ] Log archival completion

### Task 5.3: Implement Checksum Verification
- [ ] Periodic job to verify checksums haven't been tampered
- [ ] Alert on checksum mismatch
- [ ] File: `server/jobs/phi-integrity-check.ts` (new)

### Task 5.4: Configure S3 Backup
- [ ] Daily export to encrypted S3 bucket
- [ ] Use S3 Object Lock (WORM mode) for immutability
- [ ] 6-year retention policy on S3
- [ ] Document configuration steps

### Task 5.5: Create Query Templates
- [ ] File: `docs/PHI_AUDIT_QUERIES.sql`
- [ ] Templates for common audit queries:
  - User access summary (date range)
  - Enrollee access timeline
  - Download audit (who downloaded what)
  - Failed access attempts
  - After-hours access alerts
  - Bulk access detection

---

## Event Action Types Reference

| Action | Description |
|--------|-------------|
| `LOGIN` | User login attempt |
| `LOGOUT` | User logout |
| `REGISTER` | New user registration |
| `VIEW_*` | Read/view operations |
| `CREATE_*` | Create operations |
| `UPDATE_*` | Update operations (capture old/new values) |
| `DELETE_*` | Delete operations |
| `EXPORT_*` | Data export operations (log row count) |
| `DOWNLOAD_*` | File download operations |
| `UPLOAD_*` | File upload operations |
| `BATCH_IMPORT_*` | Batch import operations (log record count) |
| `API_*` | External API access |
| `ACCESS_DENIED` | Failed authorization |

---

## Implementation Order

### Week 1-2: Foundation
1. Task 1.1-1.6: Database schema and Drizzle types
2. Task 1.6: Request ID middleware
3. Task 2.1-2.5: Logging service and storage

### Week 3-4: Core Endpoints
4. Task 3.1: Authentication routes
5. Task 3.2: User/profile routes
6. Task 3.3: Activity routes
7. Task 3.4: Exemption routes

### Week 5-6: Advanced Endpoints
8. Task 3.5: Redetermination routes
9. Task 3.6: Alert routes
10. Task 3.7: Export routes
11. Task 3.8: Batch import routes
12. Task 3.9: External API routes
13. Task 3.10: Failed access logging

### Week 7-8: Admin Interface
14. Task 4.1: PHI audit API endpoints
15. Task 4.2-4.4: PHI audit viewer UI

### Week 9-10: Compliance & Polish
16. Task 5.1-5.5: Retention, archival, integrity
17. Testing and documentation

---

## Testing Requirements

- [ ] Unit tests for PHI logger service
- [ ] Integration tests for each instrumented route
- [ ] Verify log immutability (cannot UPDATE or DELETE)
- [ ] Verify checksum integrity
- [ ] Load testing (1000+ concurrent accesses)
- [ ] Verify all PHI fields captured correctly
- [ ] Test state-scoped access for state_portal users
- [ ] Test role-based restrictions

---

## Compliance Checklist

- [ ] All PHI access is logged (view, create, update, delete, export, download)
- [ ] Logs capture: who, what, when, where (IP), how (action)
- [ ] Logs are append-only (immutable via trigger)
- [ ] 6-year retention policy implemented
- [ ] Integrity verification via checksums
- [ ] Access to audit logs is restricted and itself logged
- [ ] Offsite backup configured (S3 with WORM)
- [ ] Failed access attempts are logged
- [ ] Bulk operations log record counts
- [ ] Export operations log row counts

---

## Files to Create

| File | Purpose |
|------|---------|
| `SQL/prod/create_phi_access_log_table.sql` | Database schema |
| `server/services/phi-logger-service.ts` | Core logging service |
| `server/middleware/phi-logger.ts` | Request context middleware |
| `server/config/phi-routes.ts` | Route configuration |
| `server/storage/phi-audit-storage.ts` | Database operations |
| `server/routes/phi-audit-api-routes.ts` | Admin API endpoints |
| `server/jobs/phi-integrity-check.ts` | Integrity verification job |
| `client/src/pages/phi-audit.tsx` | Admin dashboard |
| `client/src/components/admin/PhiAuditTable.tsx` | Table component |
| `docs/PHI_RETENTION_POLICY.md` | Retention documentation |
| `docs/PHI_AUDIT_QUERIES.sql` | Query templates |

## Files to Modify

| File | Changes |
|------|---------|
| `shared/schema.ts` | Add PHI log table definitions |
| `server/storage/interfaces/index.ts` | Add PHI audit methods |
| `server/routes.ts` | Add request ID middleware |
| `server/routes/*.ts` | Add logging calls to all PHI routes |

---

## Performance Notes

- Fire-and-forget logging prevents request latency impact
- Use async queue if logging becomes a bottleneck
- Database indexes support efficient queries by actor, subject, date
- Consider partitioning `phi_access_log` by month for large volumes

---

**Last Updated:** January 4, 2025
