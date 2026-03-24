# API Key Access Levels

**Status:** Not started  
**Last Verified:** January 2025 — confirmed `access_level` column does NOT exist on `external_api_keys` table in `shared/schema.ts`

## Overview

API keys can be created with different access levels to restrict their capabilities based on use case. This improves security by ensuring keys only have the minimum permissions needed.

## Access Levels

### `full` (Default)
- **Scopes:** All 6 scopes (enrollees:read/write, activities:read/write, exemptions:read/write)
- **Use Case:** Full API access
- **Backwards Compatible:** Yes - existing keys default to this level

### `read_only`
- **Scopes:** enrollees:read, activities:read, exemptions:read
- **Use Case:** Reporting, dashboards, data exports
- **Restrictions:** Can only read data, no create/update/delete

### `data_load`
- **Scopes:** enrollees:write, activities:write, exemptions:write
- **Use Case:** Bulk data import from external systems
- **Restrictions:** Can only create/update new records, cannot read data or perform reviews

### `case_review`
- **Scopes:** enrollees:read, activities:read, exemptions:read, exemptions:write, enrollees:write
- **Use Case:** Exemption and redetermination review workflows
- **Restrictions:** Can read all data and update exemptions/redeterminations, cannot create new enrollees/activities

## Implementation Tasks

- [ ] Add `accessLevel` column to `external_api_keys` table with default value `'full'`
- [ ] Define scope mappings for each access level in auth middleware
- [ ] Update `externalApiAuth` middleware to enforce scope restrictions based on access level
- [ ] Update admin API key creation UI with access level dropdown selector
- [ ] Update admin API key edit UI to allow changing access level
- [ ] Add access level display in API keys list view
- [ ] Test existing API keys continue to work with default `'full'` level
- [ ] Test each access level restricts API correctly
- [ ] Document access levels in API testing guide

## Database Migration

```sql
ALTER TABLE external_api_keys 
ADD COLUMN access_level VARCHAR(50) DEFAULT 'full' 
CHECK (access_level IN ('full', 'read_only', 'data_load', 'case_review'));
```

## Auth Middleware Changes

The `externalApiAuth` middleware will:
1. Check the API key's `accessLevel`
2. Map access level to allowed scopes
3. Verify the request scope is in the allowed scope list
4. Return 403 if scope not allowed for this access level
