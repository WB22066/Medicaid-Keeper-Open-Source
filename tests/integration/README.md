# Medicaid Keeper - API Integration Test Suite

This test suite provides comprehensive integration testing for all backend APIs with all 4 user roles.

## Overview

The test suite:
- Creates test accounts for each role (enrollee, case_manager, state_admin, super_admin)
- Tests all API endpoints with proper authentication
- Validates role-based access control
- Tests CRUD operations on all resources
- Validates database views as data changes
- Tests redetermination status calculations
- Provides detailed logging with colorized console output
- Saves complete logs to timestamped files

## Running the Tests

### Full Test Suite
```bash
npx tsx tests/integration/run-tests.ts
```

### With Admin Credentials (Full Coverage)
For comprehensive testing with admin access:
```bash
export TEST_ADMIN_USERNAME="admin"
export TEST_ADMIN_PASSWORD="your_admin_password"
npx tsx tests/integration/run-tests.ts
```

Without admin credentials configured, new users require email verification, so tests will:
- Register new users successfully (verification email sent)
- Skip authenticated endpoint tests (expected behavior)
- Still validate unauthenticated access control

### Specific Test Categories
```bash
# Run only auth tests
npx tsx tests/integration/run-tests.ts auth

# Run multiple categories
npx tsx tests/integration/run-tests.ts auth activities exemptions

# Skip cleanup (keep test data)
npx tsx tests/integration/run-tests.ts --skip-cleanup
```

### Available Test Categories
- `auth` - Authentication and authorization
- `activities` - Activity CRUD operations
- `exemptions` - Exemption management
- `attachments` - File upload/download
- `admin` - Admin endpoints and permissions
- `dashboard` - Dashboard statistics
- `views` - Database view validation
- `redetermination` - Redetermination logic
- `cleanup` - Remove test data

## Test Output

### Console Output
- Colorized, formatted output showing each test
- Request/response details for API calls
- Pass/fail status with error messages
- Summary statistics at the end

### Log Files
- Saved to `tests/integration/test-results-TIMESTAMP.log`
- Plain text format for archiving
- Complete record of all test activity

## Test Data

Test data is created with unique timestamps to avoid conflicts:
- Users: `test_enrollee_TIMESTAMP`, etc.
- Activities and exemptions marked with "Integration test"

## Role Permission Testing

The suite validates:
- Enrollees can only access their own data
- Case managers have appropriate oversight access
- State admins can view aggregate data
- Super admins have full access

## Updating Tests

When APIs are modified:
1. Update the relevant test file in `tests/integration/tests/`
2. Add new endpoints to appropriate test functions
3. Update expected responses as needed
4. Run the full suite to verify no regressions

## File Structure

```
tests/integration/
├── README.md           # This file
├── run-tests.ts        # Main test runner
├── test-logger.ts      # Colorized logging utility
├── api-client.ts       # HTTP client with auth
├── test-data.ts        # Test data definitions
└── tests/
    ├── 01-auth-tests.ts
    ├── 02-activity-tests.ts
    ├── 03-exemption-tests.ts
    ├── 04-attachment-tests.ts
    ├── 05-admin-tests.ts
    ├── 06-dashboard-tests.ts
    ├── 07-view-validation-tests.ts
    ├── 08-redetermination-tests.ts
    └── 09-cleanup-tests.ts
```
