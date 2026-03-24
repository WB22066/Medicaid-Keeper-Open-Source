# External API Testing Guide

This document provides all API endpoints, request/response fields, and example payloads for testing the Medicaid Keeper External APIs.

---

## Setup

### Base URL
```
https://your-domain.com/api/v1/external
```

### Authentication Header
All requests require the API key header:
```
X-API-Key: your-api-key-here
```

### API Key Scopes
| Scope | Description |
|-------|-------------|
| `enrollees:read` | View enrollee data and compliance |
| `enrollees:write` | Create/update enrollee records |
| `activities:read` | View activities and history |
| `activities:write` | Create/update activities |
| `exemptions:read` | View exemption data |
| `exemptions:write` | Create/update exemptions |

---

## 1. ENROLLEE SEARCH & READ APIs

### 1.1 Search Enrollees
**GET** `/enrollees`

Search and filter enrollees with pagination.

**Required Scope:** `enrollees:read`

#### Query Parameters
| Parameter | Type | Default | Description |
|-----------|------|---------|-------------|
| `search` | string | - | Search by ID, name, medicaidId, username, or email |
| `name` | string | - | Filter by first or last name |
| `medicaidId` | string | - | Filter by Medicaid ID |
| `email` | string | - | Filter by email |
| `status` | string | - | Filter by compliance status |
| `dateRange` | string | `currentMonth` | Date range filter |
| `sortBy` | string | `name` | Sort order |
| `page` | number | 1 | Page number |
| `limit` | number | 50 | Results per page (max: 250) |

#### Example Request
```
GET /api/v1/external/enrollees?search=smith&page=1&limit=50
```

#### Example Response
```json
{
  "success": true,
  "data": {
    "enrollees": [
      {
        "id": "550e8400-e29b-41d4-a716-446655440000",
        "firstName": "John",
        "lastName": "Smith",
        "email": "john.smith@example.com",
        "medicaidId": "GA123456789",
        "state": "GA",
        "cellNumber": "+14045551234",
        "nextRedeterminationDue": "2025-06-30",
        "progressBar": "<svg>...</svg>",
        "complianceSummary": {
          "compliantMonths": 10,
          "totalMonths": 12,
          "text": "10/12 compliant"
        }
      }
    ],
    "count": 1,
    "total": 1,
    "page": 1,
    "totalPages": 1,
    "limit": 50
  },
  "meta": {
    "timestamp": "2025-12-04T12:00:00.000Z",
    "requestId": "req_abc123",
    "state": "GA"
  }
}
```

---

### 1.2 Get Enrollee Compliance Summary
**GET** `/enrollees/:id/compliance-summary`

Get detailed monthly compliance information for an enrollee.

**Required Scope:** `enrollees:read`

#### Path Parameters
| Parameter | Type | Description |
|-----------|------|-------------|
| `id` | string | Enrollee's internal ID (UUID) |

#### Example Request
```
GET /api/v1/external/enrollees/550e8400-e29b-41d4-a716-446655440000/compliance-summary
```

#### Example Response
```json
{
  "success": true,
  "data": {
    "enrolleeId": "550e8400-e29b-41d4-a716-446655440000",
    "enrolleeName": "John Smith",
    "months": [
      {
        "year": 2025,
        "month": 12,
        "monthLabel": "Dec 2025",
        "status": "compliant",
        "color": "green",
        "colorBox": "<svg>...</svg>",
        "hoursReported": 85,
        "hoursRequired": 80,
        "hoursText": "85/80 hrs",
        "alertCount": 0,
        "exemption": null,
        "comments": null
      }
    ],
    "summary": {
      "compliantMonths": 10,
      "nonCompliantMonths": 1,
      "exemptMonths": 1,
      "totalMonths": 12,
      "totalAlerts": 2
    }
  },
  "meta": {
    "timestamp": "2025-12-04T12:00:00.000Z",
    "requestId": "req_abc123",
    "state": "GA"
  }
}
```

#### Status Values
- `compliant` - Hours met, no alerts
- `compliant_with_alerts` - Hours met, has alerts pending review
- `non-compliant` - Hours not met
- `exempt` - Has active exemption
- `pending` - Month not yet complete

---

### 1.3 Get Enrollee Alerts
**GET** `/enrollees/:id/alerts`

Get alerts for an enrollee, organized by month.

**Required Scope:** `enrollees:read`

#### Path Parameters
| Parameter | Type | Description |
|-----------|------|-------------|
| `id` | string | Enrollee's internal ID (UUID) |

#### Query Parameters (Optional)
| Parameter | Type | Description |
|-----------|------|-------------|
| `year` | number | Filter to specific year |
| `month` | number | Filter to specific month (1-12) |

#### Example Request
```
GET /api/v1/external/enrollees/550e8400-e29b-41d4-a716-446655440000/alerts?year=2025&month=12
```

#### Example Response
```json
{
  "success": true,
  "data": {
    "enrolleeId": "550e8400-e29b-41d4-a716-446655440000",
    "enrolleeName": "John Smith",
    "months": [
      {
        "year": 2025,
        "month": 12,
        "monthLabel": "Dec-25",
        "color": "orange",
        "colorBox": "<svg>...</svg>",
        "alertCount": 2,
        "maxSeverity": "medium",
        "alerts": [
          {
            "id": 456,
            "alertType": "excessive_hours",
            "message": "Reported 16 hours in a single day",
            "severity": "medium",
            "points": 5,
            "activityCount": 1,
            "reviewStatus": "pending",
            "reviewedAt": null,
            "reviewNotes": null,
            "createdAt": "2025-12-04T10:00:00.000Z"
          }
        ]
      }
    ],
    "summary": {
      "totalAlerts": 2,
      "monthsWithAlerts": 1,
      "totalMonths": 12
    }
  },
  "meta": {
    "timestamp": "2025-12-04T12:00:00.000Z",
    "requestId": "req_abc123",
    "state": "GA"
  }
}
```

---

### 1.4 Get Enrollee Activities
**GET** `/enrollees/:id/activities`

Get activity history for an enrollee for a specific month.

**Required Scope:** `activities:read`

#### Path Parameters
| Parameter | Type | Description |
|-----------|------|-------------|
| `id` | string | Enrollee's internal ID (UUID) |

#### Query Parameters (Required)
| Parameter | Type | Description |
|-----------|------|-------------|
| `year` | number | Year (e.g., 2025) |
| `month` | number | Month (1-12) |

#### Example Request
```
GET /api/v1/external/enrollees/550e8400-e29b-41d4-a716-446655440000/activities?year=2025&month=12
```

#### Example Response
```json
{
  "success": true,
  "data": {
    "enrolleeId": "550e8400-e29b-41d4-a716-446655440000",
    "enrolleeName": "John Smith",
    "year": 2025,
    "month": 12,
    "monthLabel": "Dec 2025",
    "activities": [
      {
        "id": 12345,
        "type": "employment",
        "typeLabel": "Employment",
        "description": "Regular work shift",
        "hours": 8,
        "activityStartDate": "2025-12-03",
        "activityEndDate": null,
        "employerName": "ABC Company",
        "source": "web",
        "hasAttachments": false,
        "attachmentCount": 0,
        "createdAt": "2025-12-03T18:00:00.000Z"
      }
    ],
    "totalHours": 85,
    "requiredHours": 80,
    "count": 10
  },
  "meta": {
    "timestamp": "2025-12-04T12:00:00.000Z",
    "requestId": "req_abc123",
    "state": "GA"
  }
}
```

#### Activity Types
- `employment` - Paid work
- `job_search` - Job seeking activities
- `training` - Education/Training
- `volunteer` - Volunteer work
- `work-programs` - Work programs
- `educational-programs` - Educational programs
- `community-service` - Community service

---

### 1.5 Get Activity Detail
**GET** `/activities/:id`

Get detailed information for a specific activity, including attachments with presigned download URLs.

**Required Scope:** `activities:read`

#### Example Request
```
GET /api/v1/external/activities/12345
```

#### Example Response
```json
{
  "success": true,
  "data": {
    "id": 12345,
    "enrolleeId": "550e8400-e29b-41d4-a716-446655440000",
    "enrolleeName": "John Smith",
    "type": "employment",
    "typeLabel": "Employment",
    "description": "Regular work shift at ABC Company",
    "hours": 8,
    "activityStartDate": "2025-12-03",
    "activityEndDate": null,
    "employerName": "ABC Company",
    "employerAddress": "456 Business Ave, Atlanta, GA",
    "employerPhone": "+14045551234",
    "supervisorName": "Jane Manager",
    "supervisorEmail": "jane@abccompany.com",
    "wageRate": 15.00,
    "source": "web",
    "createdAt": "2025-12-03T18:00:00.000Z",
    "updatedAt": "2025-12-03T18:00:00.000Z",
    "attachments": [
      {
        "id": 501,
        "fileName": "paystub.pdf",
        "fileType": "application/pdf",
        "fileSize": 45000,
        "fileSizeText": "44 KB",
        "description": "Weekly paystub",
        "uploadedAt": "2025-12-03T18:30:00.000Z",
        "downloadUrl": "https://s3.amazonaws.com/...",
        "downloadUrlExpiresAt": "2025-12-04T12:15:00.000Z"
      }
    ]
  },
  "meta": {
    "timestamp": "2025-12-04T12:00:00.000Z",
    "requestId": "req_abc123",
    "state": "GA"
  }
}
```

#### Response Fields
| Field | Type | Description |
|-------|------|-------------|
| `employerName` | string | Organization/employer name |
| `employerAddress` | string | Organization address |
| `employerPhone` | string | Organization phone |
| `supervisorName` | string | Supervisor name |
| `supervisorEmail` | string | Supervisor email |
| `wageRate` | number | Hourly pay rate |
| `attachments[].downloadUrl` | string | Presigned S3 URL (expires in 15 min) |
| `attachments[].downloadUrlExpiresAt` | string | URL expiration timestamp |

---

### 1.6 Get Enrollee Redetermination Status
**GET** `/enrollees/:id/redetermination`

Get redetermination status and review history for an enrollee.

**Required Scope:** `enrollees:read`

#### Example Request
```
GET /api/v1/external/enrollees/550e8400-e29b-41d4-a716-446655440000/redetermination
```

#### Example Response
```json
{
  "success": true,
  "data": {
    "enrolleeId": "550e8400-e29b-41d4-a716-446655440000",
    "enrolleeName": "John Smith",
    "medicaidId": "GA123456789",
    "nextRedeterminationDue": "2025-06-30",
    "currentState": {
      "id": "pending-review",
      "code": "pending_review",
      "label": "Pending Review",
      "color": "yellow",
      "colorBox": "<svg>...</svg>",
      "isFinal": false
    },
    "latestReview": {
      "id": "review-123",
      "reviewPeriodEnd": "2025-06-30",
      "compliance": {
        "percentage": 83,
        "compliantMonths": 5,
        "eligibleMonths": 6,
        "text": "5/6 compliant"
      }
    },
    "reviewHistory": [...],
    "totalReviews": 3
  },
  "meta": {
    "timestamp": "2025-12-04T12:00:00.000Z",
    "requestId": "req_abc123",
    "state": "GA"
  }
}
```

---

## 2. DATA LOAD APIs (CREATE)

### 2.1 Create Enrollee
**POST** `/enrollees`

Creates a new enrollee with auto-generated username and password.

**Required Scope:** `enrollees:write`

#### Request Fields
| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `medicaidId` | string | **Yes** | State Medicaid ID |
| `medicaidState` | string | **Yes** | 2-letter state code (must match API key) |
| `email` | string | **Yes** | Enrollee email address |
| `firstName` | string | **Yes** | First name |
| `lastName` | string | **Yes** | Last name |
| `username` | string | No | Username (auto-generated if omitted) |
| `birthdate` | string | No | Date of birth (YYYY-MM-DD) |
| `cellNumber` | string | No | Phone number with country code |
| `address` | string | No | Street address |
| `city` | string | No | City |
| `state` | string | No | 2-letter state code |
| `zipCode` | string | No | ZIP code |
| `preferredLanguage` | string | No | Language preference (e.g., "en", "es") |
| `timezone` | string | No | Timezone (e.g., "America/New_York") |
| `medicaidStartDate` | string | No | Medicaid coverage start (YYYY-MM-DD) |
| `medicaidEnrolledThroughDate` | string | No | Coverage end date (YYYY-MM-DD) |

#### Example Request
```json
{
  "medicaidId": "GA123456789",
  "medicaidState": "GA",
  "email": "john.smith@example.com",
  "firstName": "John",
  "lastName": "Smith",
  "birthdate": "1985-03-15",
  "cellNumber": "+14045551234",
  "address": "123 Main St",
  "city": "Atlanta",
  "state": "GA",
  "zipCode": "30301",
  "preferredLanguage": "en",
  "timezone": "America/New_York"
}
```

#### Example Response
```json
{
  "success": true,
  "data": {
    "message": "Enrollee created successfully",
    "status": "added",
    "enrollee": {
      "medicaidId": "GA123456789",
      "medicaidState": "GA",
      "email": "john.smith@example.com",
      "firstName": "John",
      "lastName": "Smith"
    }
  },
  "meta": {
    "timestamp": "2025-12-04T12:00:00.000Z",
    "requestId": "req_abc123",
    "state": "GA"
  }
}
```

---

### 2.2 Create Activity
**POST** `/activities`

Logs a work activity for an enrollee.

**Required Scope:** `activities:write`

#### Enrollee Identifier (one required)
| Field | Type | Description |
|-------|------|-------------|
| `enrolleeId` | string | Internal enrollee ID (UUID) |
| `medicaidId` | string | State Medicaid ID |
| `email` | string | Enrollee email address |
| `username` | string | Enrollee username |

#### Activity Fields
| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `activityType` | string | **Yes** | See activity types below |
| `hours` | number | **Yes** | Hours (e.g., 8, 4.5) |
| `activityDate` | string | **Yes** | Activity date (YYYY-MM-DD) |
| `description` | string | No | Activity description |
| `activityEndDate` | string | No | End date for multi-day activities |
| `source` | string | No | Source: "web", "sms", "api" |
| `organizationName` | string | No | Employer/organization name |
| `organizationType` | string | No | Type of organization |
| `organizationAddress` | string | No | Organization address |
| `organizationPhone` | string | No | Organization phone |
| `recipientName` | string | No | Recipient name (for volunteer) |
| `supervisorName` | string | No | Supervisor name |
| `supervisorPhone` | string | No | Supervisor phone |
| `supervisorEmail` | string | No | Supervisor email |
| `positionTitle` | string | No | Job title |
| `payRate` | number | No | Hourly pay rate |

#### Activity Types
- `employment` - Paid work
- `job_search` - Job seeking activities
- `training` - Education/Training
- `volunteer` - Volunteer work
- `work-programs` - Work programs
- `educational-programs` - Educational programs
- `community-service` - Community service

#### Example Request (Employment)
```json
{
  "medicaidId": "GA123456789",
  "activityType": "employment",
  "hours": 8,
  "activityDate": "2025-12-03",
  "description": "Regular work shift",
  "organizationName": "ABC Company",
  "organizationAddress": "456 Business Ave, Atlanta, GA 30301",
  "organizationPhone": "+14045551234",
  "supervisorName": "Jane Manager",
  "supervisorPhone": "+14045555678",
  "positionTitle": "Customer Service Rep",
  "payRate": 15.00
}
```

#### Example Request (Job Search)
```json
{
  "email": "john.smith@example.com",
  "activityType": "job_search",
  "hours": 4,
  "activityDate": "2025-12-03",
  "description": "Online job applications - 5 companies contacted"
}
```

#### Example Response
```json
{
  "success": true,
  "data": {
    "message": "Activity created successfully",
    "status": "added",
    "activityId": "12345",
    "activity": {
      "activityType": "employment",
      "hours": 8,
      "activityDate": "2025-12-03",
      "description": "Regular work shift"
    }
  },
  "meta": {
    "timestamp": "2025-12-04T12:00:00.000Z",
    "requestId": "req_abc123",
    "state": "GA"
  }
}
```

---

### 2.3 Create Exemption
**POST** `/exemptions`

Creates an exemption for an enrollee.

**Required Scope:** `exemptions:write`

#### Enrollee Identifier (one required)
| Field | Type | Description |
|-------|------|-------------|
| `enrolleeId` | string | Internal enrollee ID (UUID) |
| `medicaidId` | string | State Medicaid ID |
| `email` | string | Enrollee email address |
| `username` | string | Enrollee username |

#### Exemption Identifier (one required)
| Field | Type | Description |
|-------|------|-------------|
| `exemptionType` | string | Exemption type name |
| `exemptionName` | string | Full exemption name |
| `exemptionAbbreviation` | string | Exemption abbreviation |

#### Optional Fields
| Field | Type | Description |
|-------|------|-------------|
| `effectiveDate` | string | Start date (YYYY-MM-DD) |
| `expirationDate` | string | End date (YYYY-MM-DD) |
| `isPermanent` | boolean | Whether exemption is permanent |
| `status` | string | Status: "pending", "approved", "denied" |
| `applicationNotes` | string | Application notes |

#### Example Request
```json
{
  "medicaidId": "GA123456789",
  "exemptionName": "Medical Condition",
  "effectiveDate": "2025-12-01",
  "expirationDate": "2026-02-28",
  "isPermanent": false,
  "status": "approved",
  "applicationNotes": "Post-surgery recovery period - verified by Dr. Smith"
}
```

#### Example Response
```json
{
  "success": true,
  "data": {
    "message": "Exemption created successfully",
    "status": "added",
    "exemption": {
      "exemptionType": "Medical Condition",
      "effectiveDate": "2025-12-01",
      "expirationDate": "2026-02-28",
      "isPermanent": false,
      "status": "approved"
    }
  },
  "meta": {
    "timestamp": "2025-12-04T12:00:00.000Z",
    "requestId": "req_abc123",
    "state": "GA"
  }
}
```

---

## 3. EXEMPTIONS REVIEW APIs

### 3.1 List Exemptions
**GET** `/exemptions`

List all exemptions with filtering.

**Required Scope:** `exemptions:read`

#### Query Parameters
| Parameter | Type | Default | Description |
|-----------|------|---------|-------------|
| `status` | string | all | Filter: "pending", "approved", "denied", "expired", "all" |
| `enrolleeId` | string | - | Filter by enrollee ID |
| `search` | string | - | Search by name, username, medicaidId, or exemption name |
| `page` | number | 1 | Page number |
| `limit` | number | 50 | Results per page (max: 250) |

#### Example Request
```
GET /api/v1/external/exemptions?status=pending&page=1&limit=50
```

#### Example Response
```json
{
  "success": true,
  "data": {
    "exemptions": [
      {
        "id": "exemption-789",
        "enrolleeId": "550e8400-e29b-41d4-a716-446655440000",
        "enrolleeName": "John Smith",
        "username": "john.smith",
        "medicaidId": "GA123456789",
        "exemption": {
          "id": "med-exempt-1",
          "name": "Medical Condition",
          "allowsPermanent": true
        },
        "status": "pending",
        "effectiveDate": "2025-12-01",
        "expirationDate": "2026-02-28",
        "isPermanent": false,
        "requestDate": "2025-11-28",
        "applicationNotes": "Post-surgery recovery"
      }
    ],
    "pagination": {
      "page": 1,
      "limit": 50,
      "total": 1,
      "totalPages": 1
    }
  },
  "meta": {
    "timestamp": "2025-12-04T12:00:00.000Z",
    "requestId": "req_abc123",
    "state": "GA"
  }
}
```

---

### 3.2 Get Exemption Detail
**GET** `/exemptions/:id`

Get detailed information for a specific exemption.

**Required Scope:** `exemptions:read`

#### Example Request
```
GET /api/v1/external/exemptions/exemption-789
```

#### Example Response
```json
{
  "success": true,
  "data": {
    "id": "exemption-789",
    "enrolleeId": "550e8400-e29b-41d4-a716-446655440000",
    "enrolleeName": "John Smith",
    "username": "john.smith",
    "medicaidId": "GA123456789",
    "exemption": {
      "id": "med-exempt-1",
      "name": "Medical Condition"
    },
    "status": "pending",
    "effectiveDate": "2025-12-01",
    "expirationDate": "2026-02-28",
    "isPermanent": false,
    "requestDate": "2025-11-28",
    "approvalDate": null,
    "applicationNotes": "Post-surgery recovery period",
    "denialReason": null,
    "notes": [
      {
        "id": 101,
        "text": "Received medical documentation",
        "author": "case.manager",
        "authorType": "state_admin",
        "isInternal": true,
        "createdAt": "2025-12-04T10:00:00.000Z"
      }
    ],
    "attachments": [
      {
        "id": 201,
        "fileName": "medical_certificate.pdf",
        "fileSize": 125000,
        "fileType": "application/pdf",
        "uploadedAt": "2025-12-04T09:00:00.000Z"
      }
    ]
  },
  "meta": {
    "timestamp": "2025-12-04T12:00:00.000Z",
    "requestId": "req_abc123",
    "state": "GA"
  }
}
```

---

### 3.3 Update Exemption
**PATCH** `/exemptions/:id`

Update an exemption's status or details.

**Required Scope:** `exemptions:write`

#### Request Fields
| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `status` | string | No | New status: "approved", "denied", "pending" |
| `effectiveDate` | string | No | Updated effective date |
| `expirationDate` | string | No | Updated expiration date |
| `isPermanent` | boolean | No | Whether exemption is permanent |
| `denialReason` | string | No | Reason for denial (if denied) |
| `note` | string | No | Note to add (requires caseManagerName) |
| `caseManagerName` | string | No | Name of case manager adding note |

#### Example Request
```json
{
  "status": "approved",
  "effectiveDate": "2025-12-01",
  "expirationDate": "2026-02-28",
  "note": "Medical documentation verified by state office",
  "caseManagerName": "Jane Case Manager"
}
```

#### Example Response
```json
{
  "success": true,
  "data": {
    "message": "Exemption updated successfully",
    "exemption": {
      "id": "exemption-789",
      "status": "approved",
      "effectiveDate": "2025-12-01",
      "expirationDate": "2026-02-28",
      "isPermanent": false
    }
  },
  "meta": {
    "timestamp": "2025-12-04T12:00:00.000Z",
    "requestId": "req_abc123",
    "state": "GA"
  }
}
```

---

## 4. REDETERMINATION REVIEW APIs

### 4.1 Update Redetermination Status
**PATCH** `/redetermination-detail/:reviewId/status`

Update the status of a redetermination review.

**Required Scope:** `enrollees:write`

#### Request Fields
| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `statusId` | string | **Yes** | New status ID (from state's status list) |
| `note` | string | **Yes** | Note explaining the status change |
| `caseManagerName` | string | **Yes** | Name of case manager |

#### Example Request
```json
{
  "statusId": "approved",
  "note": "All documentation verified, eligibility confirmed for 12 months",
  "caseManagerName": "Jane Case Manager"
}
```

#### Example Response
```json
{
  "success": true,
  "data": {
    "reviewId": "review-123",
    "previousStatus": {
      "id": "pending-review",
      "code": "pending_review",
      "label": "Pending Review"
    },
    "newStatus": {
      "id": "approved",
      "code": "approved",
      "label": "Approved",
      "color": "green",
      "isFinal": true
    },
    "updatedAt": "2025-12-04T12:00:00.000Z",
    "updatedBy": "Jane Case Manager",
    "message": "Status updated from 'Pending Review' to 'Approved'"
  },
  "meta": {
    "timestamp": "2025-12-04T12:00:00.000Z",
    "requestId": "req_abc123",
    "state": "GA"
  }
}
```

---

### 4.2 Add Redetermination Note
**POST** `/redetermination-detail/:reviewId/notes`

Add a note to a redetermination review.

**Required Scope:** `enrollees:write`

#### Request Fields
| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `noteText` | string | **Yes** | Note content |
| `caseManagerName` | string | **Yes** | Name of case manager |
| `isInternal` | boolean | No | Internal note only (default: false) |

#### Example Request
```json
{
  "noteText": "Verified income documentation matches state records",
  "caseManagerName": "Jane Case Manager",
  "isInternal": true
}
```

#### Example Response
```json
{
  "success": true,
  "data": {
    "noteId": 401,
    "reviewId": "review-123",
    "content": "[Jane Case Manager] Verified income documentation matches state records",
    "author": "Jane Case Manager",
    "isInternal": true,
    "createdAt": "2025-12-04T12:00:00.000Z",
    "message": "Note added successfully"
  },
  "meta": {
    "timestamp": "2025-12-04T12:00:00.000Z",
    "requestId": "req_abc123",
    "state": "GA"
  }
}
```

---

## Error Responses

All errors follow this format:

```json
{
  "success": false,
  "error": {
    "code": "ERROR_CODE",
    "message": "Human-readable error message"
  },
  "meta": {
    "timestamp": "2025-12-04T12:00:00.000Z",
    "requestId": "req_abc123"
  }
}
```

### Error Codes
| HTTP Status | Code | Description |
|-------------|------|-------------|
| 400 | `VALIDATION_ERROR` | Invalid request data or missing fields |
| 401 | `UNAUTHORIZED` | Missing or invalid API key |
| 403 | `ACCESS_DENIED` | Enrollee belongs to different state |
| 403 | `AUTHORIZATION_ERROR` | API key not authorized for this state |
| 404 | `RESOURCE_NOT_FOUND` | Requested resource not found |
| 404 | `NOT_FOUND` | Enrollee not found |
| 500 | `INTERNAL_ERROR` | Server error |

---

## Rate Limits

- **Default:** 60 requests per minute (configurable per API key)

---

## Testing Checklist

### Authentication Tests
- [ ] Valid API key returns 200
- [ ] Missing API key returns 401
- [ ] Invalid API key returns 401
- [ ] API key with wrong scope returns 403
- [ ] API key accessing wrong state's data returns 403

### Enrollee Search Tests
- [ ] Search with no filters returns enrollees
- [ ] Search by name filter works
- [ ] Search by medicaidId filter works
- [ ] Pagination works correctly (page, limit)
- [ ] Response includes progressBar SVG and complianceSummary

### Compliance Summary Tests
- [ ] Get compliance summary by enrollee ID
- [ ] Response includes months array with status, hours, alerts
- [ ] Status values are correct (compliant, non-compliant, exempt)

### Alerts Tests
- [ ] Get all alerts for enrollee
- [ ] Filter by year and month works
- [ ] Response includes alert details with severity and activityCount

### Activities Tests
- [ ] Get activities requires year and month parameters
- [ ] Missing year/month returns validation error
- [ ] Response includes totalHours and requiredHours

### Create Enrollee Tests
- [ ] Create with all required fields succeeds
- [ ] Create with optional fields succeeds
- [ ] Missing required field returns validation error
- [ ] Duplicate medicaidId returns appropriate error
- [ ] medicaidState must match API key's state

### Create Activity Tests
- [ ] Create with enrolleeId works
- [ ] Create with medicaidId works
- [ ] Create with email works
- [ ] Create with username works
- [ ] Missing all identifiers returns validation error
- [ ] Invalid enrollee returns 404

### Create Exemption Tests
- [ ] Create with exemptionName works
- [ ] Create with exemptionType works
- [ ] Create with exemptionAbbreviation works
- [ ] Invalid exemption type returns error
- [ ] Enrollee in wrong state returns 403

### Exemption Review Tests
- [ ] List exemptions with status filter
- [ ] Get exemption detail includes notes and attachments
- [ ] Update exemption status to approved
- [ ] Update exemption status to denied with reason
- [ ] Add note with caseManagerName

### Redetermination Review Tests
- [ ] Get redetermination status
- [ ] Update status with required fields
- [ ] Add note with required fields
- [ ] Missing required fields return validation error

---

## Contact

For API support or to request an API key, contact your system administrator.
