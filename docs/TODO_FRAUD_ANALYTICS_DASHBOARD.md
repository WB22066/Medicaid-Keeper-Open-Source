# State Dashboard Fraud Pattern Analytics

**Status:** Partially implemented (backend data collection only — no analytics endpoint or UI built yet)  
**Priority:** High  
**Complexity:** Medium-High  
**Last Verified:** January 2025  

## Description

Create a dedicated fraud analytics dashboard for state administrators showing aggregated fraud detection patterns, trends, and statistics across their state's enrollees.

## What Already Exists

- ✅ Backend fraud data collection — `monthly_compliance` table has `fraud_flags` (jsonb) and `suspicion_score` (integer 0-100) columns
- ✅ `activities` table has fraud detection fields including `suspicion_score`
- ✅ Normalized alert tables (`alerts`, `alert_rules`, `alert_activities`) for fraud detection workflows
- ✅ Individual enrollee fraud alerts displayed
- ✅ Fraud detection rules management

## What's Missing

- ❌ Aggregated fraud trend visualization (charts/graphs)
- ❌ State-wide fraud statistics dashboard
- ❌ Time-series analysis of fraud patterns
- ❌ Exportable fraud reports for compliance

## Implementation Details

**Backend:**
- Add API endpoint: `GET /api/state-dashboard/fraud-analytics`
- Support date range filtering parameters

**Frontend:**
- Create new "Fraud Analytics" section in State Dashboard
- Build visualization components using recharts:
  - Monthly fraud detection trend line chart
  - Top fraud patterns bar chart
  - Fraud rule effectiveness metrics
- Add date range filtering (last 30/60/90 days, custom range)
- Export to CSV/PDF functionality

**Files to Create/Modify:**
- `client/src/pages/state-dashboard.tsx` - Add fraud analytics card
- `server/routes/state-dashboard-routes.ts` - Add `/api/state-dashboard/fraud-analytics` endpoint
- `server/storage/fraud-analytics-storage.ts` - New storage module for fraud queries

## User Benefit

State administrators can identify fraud trends, evaluate rule effectiveness, and make data-driven decisions about fraud prevention strategies.
