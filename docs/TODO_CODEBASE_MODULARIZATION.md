# Codebase Modularization TODO

**Overall Status:** ✅ PHASE 1 COMPLETE | ✅ PHASE 2 COMPLETE (Step B deferred) | ⏳ PHASE 3 PENDING

---

## Phase 1: Storage Modularization ✅ COMPLETE

### Status: All tasks done (6,002 lines → 13 focused modules)

- [x] Extract user-storage.ts (595 lines)
- [x] Extract activity-storage.ts (282 lines)
- [x] Extract exemption-storage.ts (492 lines)
- [x] Extract redetermination-storage.ts (901 lines)
- [x] Extract alert-storage.ts (730 lines)
- [x] Extract notification-storage.ts (346 lines)
- [x] Extract dashboard-storage.ts (372 lines)
- [x] Extract case-manager-storage.ts (186 lines)
- [x] Extract batch-storage.ts (144 lines)
- [x] Extract compliance-storage.ts (68 lines)
- [x] Extract sms-attachment-storage.ts (98 lines)
- [x] Extract interfaces/index.ts (251 lines)
- [x] Create mem-storage.ts (1,241 lines)
- [x] Update storage/index.ts (912 lines) for exports & delegation
- [x] All 95 tests passing with full type safety

**Result:** Storage layer now 85% extracted into domain-specific modules using strangler pattern.

---

## Phase 2: Routes Modularization ✅ COMPLETE (Step B deferred)

### Status: 30+ route files extracted; routes.ts slimmed to 172 lines

#### Originally Listed (from Phase 1 → Phase 2 kickoff)
- [x] admin-api-routes.ts (714 lines)
- [x] admin-export-enrollee-api-routes.ts (709 lines)
- [x] auth-api-routes.ts (713 lines)
- [x] batch-import-api-routes.ts (619 lines)
- [x] webhook-api-routes.ts (1,097 lines)
- [x] user-export-api-routes.ts (410 lines)
- [x] template-api-routes.ts (387 lines)
- [x] debug-api-routes.ts (267 lines)
- [x] user-api-routes.ts (105 lines)
- [x] attachment-api-routes.ts (94 lines)
- [x] report-api-routes.ts (161 lines)
- [x] admin-export-redetermination-api-routes.ts (160 lines)
- [x] external-api-routes.ts (1,200+ lines)
- [x] sitemap.ts (108 lines)

#### Extracted Since (previously listed as "remaining" — now done)
- [x] activity-routes.ts (1,951 lines)
- [x] exemption-routes.ts (734 lines)
- [x] exemption-notes-routes.ts (186 lines)
- [x] redetermination-routes.ts (919 lines)
- [x] state-dashboard-routes.ts (1,691 lines)
- [x] dashboard-routes.ts (444 lines)

#### Additional Extractions (new domain routes created)
- [x] analytics-routes.ts (67 lines)
- [x] case-worker-routes.ts (96 lines)
- [x] cm-document-intake-routes.ts (979 lines)
- [x] mobile-api-routes.ts (125 lines)
- [x] mobile-auth-routes.ts (257 lines)
- [x] redetermination-analytics-routes.ts (253 lines)
- [x] resource-tracking-routes.ts (678 lines) — *subsequently deleted as part of open-source cleanup (tracking feature removed)*
- [x] state-ai-config-routes.ts (232 lines)
- [x] user-routes.ts (438 lines)
- [x] voice-routes.ts (282 lines)

#### Admin Sub-Routes (server/routes/admin/)
- [x] alert-rules-api-routes.ts
- [x] case-worker-management-api-routes.ts
- [x] enrollee-batch-management-api-routes.ts
- [x] exemption-management-api-routes.ts
- [x] login-password-management-api-routes.ts
- [x] medicaid-exemptions-api-routes.ts
- [x] redetermination-config-api-routes.ts
- [x] user-management-api-routes.ts

#### Top-Level Route Helpers (server/)
- [x] routes-address.ts (130 lines)
- [x] routes-attachments.ts (758 lines)
- [x] routes-alert-detection.ts (27 lines)

#### Test Coverage
- [x] activity-routes.test.ts
- [x] dashboard-routes.test.ts
- [x] exemption-notes-routes.test.ts
- [x] exemption-routes.test.ts
- [x] redetermination-routes.test.ts
- [x] state-dashboard-routes.test.ts
- [x] user-routes.test.ts
- [x] __tests__/monthly-compliance-view.test.ts
- [x] Admin sub-route tests (7 test files)

#### Utility Routes (final extraction)
- [x] utility-routes.ts — /api/files/*, /api/aws-diagnostic, /api/contact (dependency injection for auth)

#### Dead Code Removed
- [x] getUserEnrollmentDate() — unused helper
- [x] formatDate() — unused helper
- [x] generateStatusChangeNote() — unused helper

#### Remaining Tasks

- [x] Slim routes.ts from 506 → 172 lines (66% reduction)
  - All inline route handlers extracted to domain-specific files
  - Only remains: middleware definitions, route registration calls, catch-all 404
- [x] Audit for any remaining compliance/utility routes still inline in routes.ts
- [x] Verify all endpoints still work after final cleanup (route inventory snapshot: 302 routes, 0 changes)
- [ ] Step B: Extract auth middleware (requireAuth, requireAdmin, requireAdminOrStatePortal) to shared module (deferred)

---

## Phase 3: Types Organization ⏳ NOT STARTED

### Status: Planned, lower priority

- [ ] Create server/types/ directory
- [ ] Create server/types/storage.ts with domain-specific types
- [ ] Create server/types/api.ts with API response wrapper types
- [ ] Move applicable types from shared/schema.ts or other files
- [ ] Update imports across storage and route modules

---

## Benefits & Timeline

### Already Realized (Phase 1)
- ✅ Storage layer is testable in isolation
- ✅ Clear separation of concerns
- ✅ Easy to find & modify specific domain methods
- ✅ Type safety maintained, no breaking changes
- ✅ Foundation ready for Phase 2

### Already Realized (Phase 2)
- ✅ 30+ route files organized by domain
- ✅ Admin routes further organized into sub-directory
- ✅ Test files co-located with route files
- ✅ Clear route organization for developer onboarding
- ✅ Foundation for PHI audit implementation
- ✅ No breaking changes to APIs

### Nice-to-Have (Phase 3)
- ✅ Better types organization
- ✅ Reduced import complexity
- ✅ Clearer intent (what types are internal vs shared)

---

## Next Steps

**Immediate:** Phase 2 complete
- routes.ts slimmed from 506 → 172 lines (66% reduction)
- All inline handlers extracted; only auth middleware + registration calls remain
- Route inventory snapshot (302 routes) verified zero endpoint changes

**After Phase 2:** ⏳ Phase 3 (types organization)
- Lower priority, can be done incrementally
- Enhances developer experience but not blocking

**Benefit of Completion:**
- Clean foundation for upcoming features (PHI audit, etc.)
- Audit code goes into focused files, not monoliths
- Maintainable, testable architecture

---

**Last Updated:** February 13, 2026
