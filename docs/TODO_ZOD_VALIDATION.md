# Zod Validation for Routes

**Status:** Deferred  
**Priority:** Medium-High (Security)  
**Complexity:** High  
**Risk:** HIGH - could break working features  

## Goal

Add boundary validation to all 82 mutating routes (POST/PUT/PATCH/DELETE) using Zod schemas for runtime type safety and security.

## Current Gap

- ChatGPT audit found 82 of 98 POST/PUT/PATCH/DELETE routes without Zod validation
- Only 16 routes have obvious validation
- Routes currently rely on TypeScript types which don't validate at runtime

## Why This Matters

- Runtime validation catches malformed requests before they reach business logic
- Prevents unexpected data types from causing errors or security issues
- Provides clear error messages to API clients
- Foundation for API documentation and type generation

## Implementation Approach

### Step 1: Create Validation Patterns

- [ ] Establish Zod schema pattern for common request types
  - User create/update
  - Activity create/update
  - Exemption create/update
  - Redetermination status update
  - etc.

### Step 2: Add Middleware

- [ ] Create validation middleware that:
  - Accepts a Zod schema
  - Validates request body against schema
  - Returns 400 with validation errors if invalid
  - Passes validated data to route handler

Example pattern:
```typescript
app.post("/api/activities", 
  validateBody(activityInsertSchema),
  async (req, res) => {
    // req.body is now type-safe & validated
  }
);
```

### Step 3: Implement Per Route

- [ ] Audit each route to identify required request schema
- [ ] Create Zod schema from existing type definitions
- [ ] Add validateBody() middleware to route
- [ ] Test that route still works with valid data
- [ ] Test that route rejects invalid data with appropriate error

### Step 4: Testing

- [ ] Test each route with valid request body
- [ ] Test each route with missing required fields
- [ ] Test each route with wrong data types
- [ ] Test each route with extra fields (should pass if not strict)
- [ ] Verify error messages are clear and helpful

## Routes Needing Validation (82 total)

**Categories:**
- User/Auth routes (8-10 routes)
- Activity routes (12-15 routes)
- Exemption routes (10-12 routes)
- Redetermination routes (8-10 routes)
- Alert/Rule routes (8-10 routes)
- Batch import routes (5-8 routes)
- Notification routes (4-6 routes)
- Attachment routes (3-5 routes)
- Admin routes (10-15 routes)
- Other routes (remaining)

## Risk Mitigation

**High Risk - Requires Careful Approach:**
1. Do NOT validate all routes at once
2. Start with least-critical routes (lower impact if validation is wrong)
3. Test thoroughly after each change
4. Have rollback plan (can disable middleware if needed)
5. Get code review from someone familiar with each domain

**Testing Strategy:**
- Unit test each schema definition
- Integration test each route with real client requests
- Manual testing for critical flows
- Consider canary deployment (validate subset of traffic first)

## Recommended Order

1. Start with new routes (external API, recently added)
2. Move to core but isolated routes (activities, attachments)
3. Then critical routes (user creation, exemptions, redeterminations)
4. Finally edge cases and utilities

## Deferred Reasoning

This task was deferred post-demo because:
- High risk of breaking existing functionality
- Requires thorough testing for each route
- 82 routes is a large surface area
- Can be done incrementally without affecting users
- Security benefit is high but not critical (still type-safe in production via TypeScript)

**When to Prioritize:**
- After codebase modularization (routes extracted to focused files)
- When adding new routes (validate from day 1)
- If security audit requires it
- Before major API versioning change
