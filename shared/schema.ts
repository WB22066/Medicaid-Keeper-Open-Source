import { sql } from "drizzle-orm";
import { pgTable, text, varchar, timestamp, date, decimal, pgEnum, integer, boolean, jsonb, index, uniqueIndex, unique, pgView, serial } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";
import { validateAndNormalizePhone } from "./phoneUtils";

// US Timezone constants
export const US_TIMEZONES = {
  "America/New_York": "Eastern Time",
  "America/Chicago": "Central Time", 
  "America/Denver": "Mountain Time",
  "America/Phoenix": "Arizona Time (no DST)",
  "America/Los_Angeles": "Pacific Time",
  "America/Anchorage": "Alaska Time",
  "Pacific/Honolulu": "Hawaii Time",
  "America/Puerto_Rico": "Puerto Rico & US Virgin Islands",
  "Pacific/Guam": "Guam & Northern Mariana Islands",
  "Pacific/Pago_Pago": "American Samoa"
} as const;

export type USTimezone = keyof typeof US_TIMEZONES;

// Timezone validation
export const timezoneSchema = z.enum(Object.keys(US_TIMEZONES) as [USTimezone, ...USTimezone[]]);

export const activityTypeEnum = pgEnum("activity_type", ["employment", "work-programs", "educational-programs", "community-service"]);

// User role enum for role-based access control
export const userRoleEnum = pgEnum("user_role", ["enrollee", "admin", "state_portal", "case_worker"]);

// Exemption status enum for the approval workflow
export const exemptionStatusEnum = pgEnum("exemption_status", ["requested", "under_review", "waiting_on_enrollee", "approved", "denied", "expired", "withdrawn"]);

// Compliance status enum for monthly compliance tracking
export const complianceStatusEnum = pgEnum("compliance_status", ["Compliant", "Non-Compliant", "Exempt", "Not Required"]);

// Notification type enum for user notification preferences
export const notificationTypeEnum = pgEnum("notification_type", [
  "compliance_reminders",
  "activity_alerts",
  "exemption_updates",
  "redetermination_notices",
  "system_announcements"
]);

// Template type enum for notification template types
export const templateTypeEnum = pgEnum("template_type", [
  "email_verification",
  "password_reset",
  "exemption_approved",
  "exemption_denied",
  "exemption_expiring",
  "compliance_reminder",
  "activity_logged",
  "redetermination_due",
  "redetermination_approved",
  "redetermination_flagged",
  "batch_import_complete",
  "batch_import_failed",
  "account_created",
  "sms_activity_confirmation",
  "sms_compliance_alert",
  "sms_exemption_update"
]);

// Template channel enum
export const templateChannelEnum = pgEnum("template_channel", ["email", "sms"]);

// Note: Redetermination states are now table-driven (redetermination_states table)
// TypeScript union type for compile-time safety (derived from seeded states)
export type RedeterminationStateCode = 
  | "auto_approved"
  | "flagged_for_review"
  | "awaiting_enrollee"
  | "escalated"
  | "suspension_requested"
  | "waiting_on_appeal"
  | "approved"
  | "suspended"
  | "closed";

// Dynamic options table for modifiable dropdown lists - temporarily removed
// export const profileOptions = pgTable("profile_options", {
//   id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
//   fieldName: varchar("field_name", { length: 100 }).notNull(), // e.g., 'state', 'medicaid_office', 'case_worker'
//   optionValue: varchar("option_value", { length: 255 }).notNull(), // The actual value
//   optionLabel: varchar("option_label", { length: 255 }).notNull(), // Display text
//   sortOrder: integer("sort_order").default(0).notNull(),
//   isActive: boolean("is_active").default(true).notNull(),
//   createdAt: timestamp("created_at").defaultNow().notNull(),
//   updatedAt: timestamp("updated_at").defaultNow(),
// });

// Medicaid exemptions table for work requirement exemptions
export const medicaidExemptions = pgTable("medicaid_exemptions", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  exemptionName: varchar("exemption_name", { length: 255 }).notNull(),
  abbreviation: varchar("abbreviation", { length: 15 }), // Optional abbreviation up to 15 characters
  description: text("description"), // Optional detailed description
  
  // State-specific rules
  state: varchar("state", { length: 50 }).default("Default").notNull(), // State for which this exemption applies
  
  // Duration rules for this exemption type
  minDurationMonths: integer("min_duration_months"), // Minimum allowed duration (e.g., 3 months)
  maxDurationMonths: integer("max_duration_months"), // Maximum allowed duration (null = permanent allowed)
  defaultDurationMonths: integer("default_duration_months"), // Suggested default duration
  allowsPermanent: boolean("allows_permanent").default(false).notNull(), // Can this exemption be permanent?
  isRenewable: boolean("is_renewable").default(false).notNull(), // Can this exemption be renewed?
  defaultAgeForExemption: integer("default_age_for_exemption"), // Age until which exemption is valid (e.g., 26 for Foster Youth)
  
  isActive: boolean("is_active").default(true).notNull(),
  sortOrder: integer("sort_order").default(0).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (table) => ({
  // Unique constraint: combination of exemption name and state is unique
  uniqueNameState: unique().on(table.exemptionName, table.state),
}));

// User exemption history for tracking exemption applications and status
export const userExemptionHistory = pgTable("user_exemption_history", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  medicaidExemptionId: varchar("medicaid_exemption_id").notNull().references(() => medicaidExemptions.id, { onDelete: "restrict" }),
  
  // Application details
  appliedDate: timestamp("applied_date").defaultNow().notNull(),
  applicationNotes: text("application_notes"),
  supportingDocuments: text("supporting_documents"), // JSON array of S3 keys
  
  // NEW: Request/approval workflow fields
  requestDate: timestamp("request_date").defaultNow().notNull(),
  approvalDate: timestamp("approval_date"),
  approverUserId: varchar("approver_user_id").references(() => users.id),
  denialReason: text("denial_reason"),
  
  // Status tracking - updated to use enum
  status: exemptionStatusEnum("status").default("requested").notNull(),
  
  // Admin review (keeping for backward compatibility)
  reviewedBy: varchar("reviewed_by").references(() => users.id),
  reviewedDate: timestamp("reviewed_date"),
  
  // Duration tracking
  durationRequestedMonths: integer("duration_requested_months"), // How many months user requested
  durationApprovedMonths: integer("duration_approved_months"), // How many months state approved (null until approved)
  requestPermanent: boolean("request_permanent").default(false).notNull(), // Did user request permanent status?
  isPermanent: boolean("is_permanent").default(false).notNull(), // Is this a permanent exemption?
  isRenewal: boolean("is_renewal").default(false).notNull(), // Is this a renewal of a previous exemption?
  
  // Validity period
  effectiveDate: timestamp("effective_date"),
  expirationDate: timestamp("expiration_date"),
  
  // Audit trail
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow(),
  createdBy: varchar("created_by").notNull().references(() => users.id),
  lastModifiedBy: varchar("last_modified_by").references(() => users.id),
}, (table) => ({
  // Index for efficient exemption lookups by user and date range
  userDatesIdx: index("idx_user_exemptions_user_dates").on(table.userId, table.effectiveDate, table.expirationDate),
}));

// NEW: Exemption Notes table for conversations between enrollees and state admins
export const exemptionNotes = pgTable("user_exemption_notes", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  exemptionId: varchar("exemption_id").notNull().references(() => userExemptionHistory.id, { onDelete: "cascade" }),
  authorUserId: varchar("author_user_id").notNull().references(() => users.id),
  authorType: varchar("author_type", { length: 20 }).notNull(), // 'enrollee' or 'state_admin'
  noteText: text("note_text").notNull(),
  isInternal: boolean("is_internal").default(false).notNull(), // For admin-only notes
  readAt: timestamp("read_at"), // When the message was read by recipient
  readBy: varchar("read_by").references(() => users.id), // Who read the message
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const activities = pgTable("activities", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull().references(() => users.id),
  type: activityTypeEnum("type").notNull(),
  description: text("description").notNull(),
  hours: decimal("hours", { precision: 6, scale: 2 }).notNull(),
  activityStartDate: timestamp("activity_start_date").notNull(),
  activityEndDate: timestamp("activity_end_date"),
  source: varchar("source", { length: 100 }).default("web").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  // Fraud detection summary fields (Phase 1)
  fraudFlags: jsonb("fraud_flags").default([]), // Consolidated flags from attachments
  needsReview: boolean("needs_review").default(false), // Quick filter for admin dashboard
  
  // Organization information fields (all optional for backward compatibility)
  organizationName: text("organization_name"),
  organizationType: varchar("organization_type", { length: 50 }), // Business, Nonprofit, Government, School
  organizationAddress: text("organization_address"),
  organizationPhone: varchar("organization_phone", { length: 20 }),
  recipientName: text("recipient_name"), // Employee/participant name from document (e.g., paystub recipient)
  supervisorName: text("supervisor_name"),
  supervisorPhone: varchar("supervisor_phone", { length: 20 }),
  supervisorEmail: varchar("supervisor_email", { length: 255 }),
  positionTitle: text("position_title"), // User's role/job title
  payRate: decimal("pay_rate", { precision: 10, scale: 2 }), // Hourly pay rate for employment
  
  // Verification and review fields (all optional)
  enrolleeComments: text("enrollee_comments"), // User's explanation/justification
  reviewComments: text("review_comments"), // Caseworker notes
  verificationStatus: varchar("verification_status", { length: 20 }), // Pending, Verified, Unverified
  verificationDate: timestamp("verification_date"),
  verifiedBy: varchar("verified_by").references(() => users.id), // Caseworker who verified
  
  recordingS3Key: text("recording_s3_key"),
}, (table) => ({
  // Index for efficient activity lookups by user and date
  userDateIdx: index("idx_activities_user_date").on(table.userId, table.activityStartDate),
}));

// User exemption attachments table for proof of compliance
export const userExemptionAttachments = pgTable("user_exemption_attachments", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  exemptionId: varchar("exemption_id").notNull().references(() => userExemptionHistory.id, { onDelete: "cascade" }),
  fileName: varchar("file_name", { length: 255 }).notNull(),
  originalName: varchar("original_name", { length: 255 }).notNull(),
  fileSize: integer("file_size").notNull(),
  fileType: varchar("file_type", { length: 100 }).notNull(),
  s3Key: varchar("s3_key", { length: 500 }).notNull(), // S3 object key
  s3Bucket: varchar("s3_bucket", { length: 255 }).notNull(), // S3 bucket name
  description: text("description"), // User description of what this document proves
  uploadedAt: timestamp("uploaded_at").defaultNow().notNull(),
  uploadedBy: varchar("uploaded_by").notNull().references(() => users.id),
});

// New table for activity attachments stored in AWS S3
export const activityAttachments = pgTable("activity_attachments", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  activityId: varchar("activity_id").notNull().references(() => activities.id, { onDelete: "cascade" }),
  fileName: varchar("file_name", { length: 255 }).notNull(),
  originalName: varchar("original_name", { length: 255 }).notNull(),
  fileSize: integer("file_size").notNull(),
  fileType: varchar("file_type", { length: 100 }).notNull(),
  s3Key: varchar("s3_key", { length: 500 }).notNull(), // AWS S3 object key
  s3Bucket: varchar("s3_bucket", { length: 100 }).notNull(),
  uploadedAt: timestamp("uploaded_at").defaultNow().notNull(),
  // Document parsing fields for AWS Textract
  extractionStatus: varchar("extraction_status", { length: 20 }), // null | 'pending' | 'processing' | 'completed' | 'failed'
  extractedData: jsonb("extracted_data"), // Stores parsed dates, hours, descriptions with confidence scores
  extractionError: text("extraction_error"), // Error message if parsing fails
  extractedAt: timestamp("extracted_at"), // When extraction completed
  // Fraud detection fields (Phase 1)
  fileHash: varchar("file_hash", { length: 64 }), // SHA-256 hash for exact duplicate detection
  perceptualHash: varchar("perceptual_hash", { length: 64 }), // pHash for similar image detection
  suspicionScore: integer("suspicion_score").default(0), // 0-100 fraud risk score
  suspicionFlags: jsonb("suspicion_flags").default([]), // Array of detected issues
  reviewStatus: varchar("review_status", { length: 20 }).default("pending"), // pending|reviewed|flagged|cleared
  reviewedAt: timestamp("reviewed_at"), // When admin reviewed
  reviewedBy: varchar("reviewed_by").references(() => users.id), // Admin who reviewed
});

// Generic attachments table for simple document storage (redetermination reviews, notes, exemptions)
export const attachments = pgTable("attachments", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  
  // Polymorphic relationship to parent records
  attachableType: varchar("attachable_type", { length: 50 }).notNull(),
  attachableId: varchar("attachable_id").notNull(),
  
  // S3 file metadata
  fileName: varchar("file_name", { length: 255 }).notNull(),
  originalName: varchar("original_name", { length: 255 }).notNull(),
  fileSize: integer("file_size").notNull(),
  fileType: varchar("file_type", { length: 100 }).notNull(),
  s3Key: varchar("s3_key", { length: 500 }).notNull(),
  s3Bucket: varchar("s3_bucket", { length: 100 }).notNull(),
  
  // Upload tracking
  uploadedAt: timestamp("uploaded_at").defaultNow().notNull(),
  uploadedBy: varchar("uploaded_by").notNull().references(() => users.id),
  
  // Optional description field
  description: text("description"),
}, (table) => ({
  // Indexes for fast polymorphic lookups
  polymorphicIdx: index("idx_attachments_polymorphic").on(table.attachableType, table.attachableId),
  uploadedByIdx: index("idx_attachments_uploaded_by").on(table.uploadedBy),
  uploadedAtIdx: index("idx_attachments_uploaded_at").on(table.uploadedAt),
}));

export const users = pgTable("users", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  username: text("username").unique(),
  password: text("password"),
  email: varchar("email").notNull().unique(),
  firstName: text("first_name").notNull(),
  lastName: text("last_name").notNull(),
  preferredLanguage: varchar("preferred_language", { length: 10 }).default("en").notNull(),
  timezone: varchar("timezone", { length: 50 }).default("America/New_York").notNull(),
  // Dynamic profile fields (referencing profileOptions) - temporarily removed for schema sync
  isAdmin: boolean("is_admin").default(false).notNull(),
  // New role-based access control fields
  userRole: userRoleEnum("user_role").default("enrollee").notNull(),
  assignedState: varchar("assigned_state", { length: 2 }), // State code for state portal users
  emailVerified: boolean("email_verified").default(false).notNull(),
  emailVerificationToken: varchar("email_verification_token", { length: 100 }),
  emailVerificationExpiry: timestamp("email_verification_expiry"),
  resetToken: varchar("reset_token", { length: 100 }),
  resetTokenExpiry: timestamp("reset_token_expiry"),
  // OAuth fields
  profileImageUrl: varchar("profile_image_url", { length: 500 }),
  oauthProvider: varchar("oauth_provider", { length: 50 }),
  oauthId: varchar("oauth_id", { length: 100 }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow(),
  // Mobile push notification fields
  pushNotificationToken: varchar("push_notification_token", { length: 255 }),
  pushNotificationPlatform: varchar("push_notification_platform", { length: 20 }), // 'ios' | 'android' | 'expo'
});

// Magic link tokens table for passwordless authentication
export const magicLinkTokens = pgTable("magic_link_tokens", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  email: text("email").notNull(),
  token: text("token").notNull().unique(),
  expiresAt: timestamp("expires_at").notNull(),
  used: boolean("used").default(false).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (table) => ({
  emailIdx: index("idx_magic_link_tokens_email").on(table.email),
  expiresIdx: index("idx_magic_link_tokens_expires").on(table.expiresAt),
}));

export const insertMagicLinkTokenSchema = createInsertSchema(magicLinkTokens).omit({
  id: true,
  createdAt: true,
});

export type InsertMagicLinkToken = z.infer<typeof insertMagicLinkTokenSchema>;
export type MagicLinkToken = typeof magicLinkTokens.$inferSelect;

// Mobile refresh tokens table for JWT authentication
export const mobileRefreshTokens = pgTable("mobile_refresh_tokens", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  token: varchar("token", { length: 255 }).notNull().unique(),
  deviceInfo: text("device_info"), // Optional device/browser info
  expiresAt: timestamp("expires_at").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  lastUsedAt: timestamp("last_used_at"),
  isRevoked: boolean("is_revoked").default(false).notNull(),
}, (table) => ({
  userIdx: index("idx_mobile_refresh_tokens_user").on(table.userId),
  expiresIdx: index("idx_mobile_refresh_tokens_expires").on(table.expiresAt),
}));

export const insertMobileRefreshTokenSchema = createInsertSchema(mobileRefreshTokens).omit({
  id: true,
  createdAt: true,
  lastUsedAt: true,
});

export type InsertMobileRefreshToken = z.infer<typeof insertMobileRefreshTokenSchema>;
export type MobileRefreshToken = typeof mobileRefreshTokens.$inferSelect;

// Notification preferences table for user notification settings
export const notificationPreferences = pgTable("notification_preferences", {
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  notificationType: notificationTypeEnum("notification_type").notNull(),
  emailEnabled: boolean("email_enabled").default(true).notNull(),
  smsEnabled: boolean("sms_enabled").default(false).notNull(),
  
  // Threshold/value fields (nullable, context depends on notification_type)
  thresholdValue: integer("threshold_value"), // "hours below X", "alert count >= X"
  daysBefore: integer("days_before"), // "X days before deadline/expiration"
  
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (table) => ({
  // Composite primary key: one preference row per user per notification type
  pk: { primaryKey: true, columns: [table.userId, table.notificationType] },
  userIdx: index("idx_notification_preferences_user").on(table.userId),
}));

// Notification templates table for state-customizable email/SMS templates
export const notificationTemplates = pgTable("notification_templates", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  
  // Template identification
  templateType: templateTypeEnum("template_type").notNull(),
  channel: templateChannelEnum("channel").notNull(),
  language: varchar("language", { length: 2 }).notNull().default("en"), // 'en' or 'es'
  stateCode: varchar("state_code", { length: 10 }).notNull().default("Default"), // 2-letter state code or 'Default'
  
  // Email fields (required for channel='email', null for SMS)
  subject: varchar("subject", { length: 500 }),
  bodyHtml: text("body_html"),
  bodyText: text("body_text"),
  
  // SMS fields (required for channel='sms', null for email)
  bodyTextShort: varchar("body_text_short", { length: 500 }), // Short SMS (≤160 chars after variable expansion)
  bodyTextLong: text("body_text_long"), // Long SMS (fallback if short won't work)
  
  // Metadata
  isActive: boolean("is_active").default(true).notNull(),
  variablesSchema: jsonb("variables_schema"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow(),
  lastModifiedBy: varchar("last_modified_by").references(() => users.id),
}, (table) => ({
  // Unique constraint: one active template per (templateType, channel, language, stateCode)
  uniqActiveTemplate: unique("uniq_active_template").on(
    table.templateType,
    table.channel,
    table.language,
    table.stateCode
  ),
  stateIdx: index("idx_templates_state").on(table.stateCode),
  typeIdx: index("idx_templates_type").on(table.templateType),
  channelIdx: index("idx_templates_channel").on(table.channel),
}));

// Case managers table for case worker role management
export const caseManagers = pgTable("case_managers", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  
  // State assignment - which state this case manager/state admin manages
  state: varchar("state", { length: 2 }),
  
  // Exemption-based filtering (will expand with geography filters later)
  exemptionFilters: text("exemption_filters").array().default([]), // Array of medicaid exemption IDs
  
  // Invitation workflow
  invitationToken: varchar("invitation_token", { length: 100 }),
  invitationStatus: varchar("invitation_status", { length: 20 }).default("pending").notNull(), // pending, accepted, expired
  invitedBy: varchar("invited_by").notNull().references(() => users.id), // State admin who invited
  invitedAt: timestamp("invited_at").defaultNow().notNull(),
  
  // Account status
  isActive: boolean("is_active").default(true).notNull(),
  lastLogin: timestamp("last_login"),
  
  // Audit trail
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// Enrollees table for enrollee-specific data (mirrors fields from users during migration)
// Uses userId as primary key (same as users.id) for seamless FK compatibility
// Note: Compliance hours/status come from monthly_compliance_history VIEW, not stored here
export const enrollees = pgTable("enrollees", {
  // Primary key is the user ID - ensures 1:1 relationship with users table
  userId: varchar("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  
  // Medicaid identification
  medicaidId: varchar("medicaid_id", { length: 50 }),
  medicaidState: varchar("medicaid_state", { length: 2 }),
  medicaidStartDate: timestamp("medicaid_start_date"),
  medicaidEnrolledThroughDate: timestamp("medicaid_enrolled_through_date"),
  
  // Personal information
  birthdate: timestamp("birthdate"),
  cellNumber: varchar("cell_number", { length: 15 }),
  
  // Address information
  address: text("address"),
  city: text("city"),
  state: varchar("state", { length: 2 }),
  zipCode: varchar("zip_code", { length: 10 }),
  
  // Redetermination tracking
  nextRedeterminationDue: timestamp("next_redetermination_due"),
  
  // Audit trail
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (table) => ({
  // Indexes for common queries
  medicaidStateIdx: index("idx_enrollees_medicaid_state").on(table.medicaidState),
  nextRedeterminationIdx: index("idx_enrollees_next_redetermination").on(table.nextRedeterminationDue),
}));

export const smsMessages = pgTable("sms_messages", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").references(() => users.id),
  fromNumber: varchar("from_number", { length: 20 }).notNull(),
  toNumber: varchar("to_number", { length: 20 }).notNull(),
  messageBody: text("message_body").notNull(),
  messageSid: varchar("message_sid", { length: 50 }).notNull(),
  status: varchar("status", { length: 20 }).notNull(),
  activityId: varchar("activity_id").references(() => activities.id),
  processed: boolean("processed").default(false).notNull(),
  errorMessage: text("error_message"),
  // MMS support fields
  numMedia: integer("num_media").default(0),
  mediaUrls: text("media_urls").array(), // Array of media URLs from Twilio
  mediaContentTypes: text("media_content_types").array(), // Array of content types
  hasAttachments: boolean("has_attachments").default(false),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const userLogins = pgTable("user_logins", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull().references(() => users.id),
  ipAddress: varchar("ip_address", { length: 45 }).notNull(), // IPv6 support
  userAgent: text("user_agent").notNull(),
  browser: varchar("browser", { length: 100 }),
  browserVersion: varchar("browser_version", { length: 50 }),
  operatingSystem: varchar("operating_system", { length: 100 }),
  device: varchar("device", { length: 100 }),
  country: varchar("country", { length: 100 }),
  city: varchar("city", { length: 100 }),
  timezone: varchar("timezone", { length: 50 }),
  loginMethod: varchar("login_method", { length: 20 }).default("username").notNull(), // username or email
  sessionId: varchar("session_id", { length: 255 }),
  successful: boolean("successful").default(true).notNull(),
  failureReason: text("failure_reason"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// Audit table for tracking user activity changes  
export const userActivityAudit = pgTable("user_activity_audit", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull(),
  activityId: varchar("activity_id"), // ID of the activity/record being changed
  operation: varchar("operation").notNull(), // INSERT, UPDATE, DELETE
  oldData: jsonb("old_data"), // Previous values before change
  newData: jsonb("new_data"), // New values after change
  changedAt: timestamp("changed_at").defaultNow().notNull(),
});

// Activity-specific audit log table
export const activityAuditLog = pgTable("activity_audit_log", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  activityId: varchar("activity_id").notNull(),
  userId: varchar("user_id").notNull(),
  operation: varchar("operation").notNull(), // INSERT, UPDATE, DELETE
  oldData: jsonb("old_data"), // Previous activity data
  newData: jsonb("new_data"), // New activity data
  changedAt: timestamp("changed_at").defaultNow().notNull(),
});

// Batch import column mappings for reusable templates
export const batchImportMappings = pgTable("batch_import_mappings", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull().references(() => users.id),
  mappingName: varchar("mapping_name", { length: 255 }).notNull(),
  importType: varchar("import_type", { length: 50 }).notNull(), // 'activities', 'enrollees', 'exemptions'
  columnMappings: jsonb("column_mappings").notNull(), // { "Column A": "email", "Column B": "hours", ... }
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// Batch import audit logs for tracking imports
export const batchImportLogs = pgTable("batch_import_logs", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull().references(() => users.id),
  importType: varchar("import_type", { length: 50 }).notNull(), // 'activities', 'enrollees', 'exemptions'
  fileName: varchar("file_name", { length: 255 }).notNull(),
  fileType: varchar("file_type", { length: 50 }).notNull(), // 'csv', 'xlsx', 'google_sheets'
  totalRows: integer("total_rows").notNull(),
  successCount: integer("success_count").notNull(),
  errorCount: integer("error_count").notNull(),
  errorFileS3Key: varchar("error_file_s3_key", { length: 500 }), // S3 key for error file download
  errorDetails: jsonb("error_details"), // Array of error objects with row, data, and error message
  status: varchar("status", { length: 50 }).notNull(), // 'completed', 'failed', 'partial'
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// Batch import jobs for async processing queue
export const batchImportJobs = pgTable("batch_import_jobs", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  importType: varchar("import_type", { length: 50 }).notNull(), // 'activities', 'enrollees', 'exemptions'
  status: varchar("status", { length: 20 }).default("queued").notNull(), // 'queued', 'processing', 'completed', 'failed'
  s3FileKey: varchar("s3_file_key", { length: 500 }).notNull(), // Original uploaded file in S3
  fileName: varchar("file_name", { length: 255 }).notNull(),
  columnMapping: jsonb("column_mapping").notNull(), // User's column mapping choices
  performedByUserId: varchar("performed_by_user_id").notNull().references(() => users.id),
  assignedState: varchar("assigned_state", { length: 2 }), // For state portal users
  createdAt: timestamp("created_at").defaultNow().notNull(),
  startedAt: timestamp("started_at"),
  completedAt: timestamp("completed_at"),
  errorMessage: text("error_message"),
  totalRows: integer("total_rows").default(0).notNull(),
  successCount: integer("success_count").default(0).notNull(),
  errorCount: integer("error_count").default(0).notNull(),
  reportS3Key: varchar("report_s3_key", { length: 500 }), // Success report file
  issuesS3Key: varchar("issues_s3_key", { length: 500 }), // Issues/errors file
});

// Alert Detection Job Queue (async processing pattern like batch imports)
// Normalized alert tables - production-ready system for fraud detection
// Main alert table - one row per individual alert
export const userAlerts = pgTable("user_alerts", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  
  // Month grouping (replaces summary table)
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: 'cascade' }),
  year: integer("year").notNull(),
  month: integer("month").notNull(), // 1-12
  
  // Alert identification
  alertType: varchar("alert_type", { length: 50 }).notNull(), // 'name_mismatch', 'duplicate_document', 'overlapping_hours', etc.
  severity: varchar("severity", { length: 20 }).notNull(), // 'low', 'medium', 'high', 'critical'
  points: integer("points").default(0).notNull(), // Score contribution (0-100)
  
  // Alert message and details
  message: text("message").notNull(), // Human-readable: "Name mismatch: document shows 'John' vs 'Jane'"
  metadata: jsonb("metadata"), // Flexible storage: {"documentName": "John", "enrolleeName": "Jane"}
  
  // Review tracking (per individual alert)
  reviewStatus: varchar("review_status", { length: 20 }).default("pending").notNull(), // 'pending', 'reviewed', 'dismissed', 'escalated'
  reviewedAt: timestamp("reviewed_at"),
  reviewedBy: varchar("reviewed_by").references(() => users.id),
  reviewNotes: text("review_notes"), // Caseworker notes
  enrolleeComment: text("enrollee_comment"), // Enrollee's explanation
  
  // Timestamps
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (table) => ({
  // Indexes for fast monthly queries
  userMonthIdx: index("idx_user_alerts_user_month").on(table.userId, table.year, table.month),
  alertTypeIdx: index("idx_user_alerts_type").on(table.alertType),
  reviewStatusIdx: index("idx_user_alerts_status").on(table.reviewStatus),
  severityIdx: index("idx_user_alerts_severity").on(table.severity),
}));

// Join table - links alerts to activities (many-to-many)
export const userAlertActivities = pgTable("user_alert_activities", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  
  userAlertId: varchar("user_alert_id").notNull().references(() => userAlerts.id, { onDelete: 'cascade' }),
  activityId: varchar("activity_id").notNull().references(() => activities.id, { onDelete: 'cascade' }),
  
  // Optional: describe relationship
  role: varchar("role", { length: 50 }), // 'primary', 'contributing', 'related', 'duplicate_of'
  
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (table) => ({
  // Indexes for fast queries
  userAlertIdx: index("idx_user_alert_activities_alert").on(table.userAlertId),
  activityIdx: index("idx_user_alert_activities_activity").on(table.activityId),
  // Prevent duplicate links
  uniqueAlertActivity: uniqueIndex("idx_unique_alert_activity").on(table.userAlertId, table.activityId),
}));

// Alert rules configuration - state-specific alert detection settings
export const alertRules = pgTable("alert_rules", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  state: varchar("state", { length: 10 }).notNull(), // Two-letter state code or "DEFAULT"
  
  // Fixed rule identification
  ruleCode: varchar("rule_code", { length: 100 }).notNull(), // Fixed identifier like 'multiple_employers_excessive'
  ruleName: varchar("rule_name", { length: 255 }).notNull(), // Display name
  ruleType: varchar("rule_type", { length: 20 }).notNull(), // 'activity' or 'monthly'
  description: text("description").notNull(), // What this rule checks for
  
  // Configurable values
  thresholds: jsonb("thresholds").default(sql`'{}'::jsonb`).notNull(), // e.g., {"employerCount": 8, "maxHoursPerDay": 24}
  points: integer("points").default(0).notNull(), // Score penalty when rule triggers
  active: boolean("active").default(true).notNull(), // Can turn on/off
  
  // Audit
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const alertDetectionJobs = pgTable("alert_detection_jobs", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  
  // What to analyze - attachmentId is nullable for manual activities without documents
  attachmentId: varchar("attachment_id").references(() => activityAttachments.id, { onDelete: 'cascade' }),
  activityId: varchar("activity_id").notNull().references(() => activities.id, { onDelete: 'cascade' }),
  userId: varchar("user_id").notNull().references(() => users.id),
  
  // File info for S3 download - nullable for manual activities
  s3Bucket: varchar("s3_bucket", { length: 255 }),
  s3Key: varchar("s3_key", { length: 500 }),
  fileType: varchar("file_type", { length: 100 }),
  
  // Processing status
  status: varchar("status", { length: 20 }).default("queued").notNull(), // 'queued', 'processing', 'completed', 'failed', 'cancelled'
  
  // Timestamps
  createdAt: timestamp("created_at").defaultNow().notNull(),
  startedAt: timestamp("started_at"),
  completedAt: timestamp("completed_at"),
  
  // Results
  errorMessage: text("error_message"),
  suspicionScore: integer("suspicion_score"), // Final alert score (0-100)
  flagsDetected: integer("flags_detected"), // Number of alert flags found
  alertFlagDetails: jsonb("alert_flag_details"), // Array of detailed flag objects: [{type, severity, details, confidence}]
});

// Redetermination configuration - state-specific settings for 6-month reviews
// Federal minimum (H.R. 1): verify 1 compliant month per 6-month period
// States can set higher thresholds at their discretion
export const redeterminationConfig = pgTable("redetermination_config", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  state: varchar("state", { length: 10 }).notNull().unique(), // Two-letter state code or "DEFAULT"
  
  // Review frequency (federal default: 6 months)
  reviewFrequencyMonths: integer("review_frequency_months").default(6).notNull(),
  
  // Compliance thresholds for auto-approval and flagging
  // Federal minimum: 1 compliant month out of last 6 months
  // States can require more (e.g., 4/6 or 5/6)
  minCompliantMonthsToApprove: integer("min_compliant_months_to_approve").default(5).notNull(), // Auto-approve if ≥ this
  minCompliantMonthsToFlag: integer("min_compliant_months_to_flag").default(2).notNull(), // Flag for review if < this
  
  // How many months of history to verify at redetermination
  // Federal minimum: 1 month (doesn't need to be consecutive)
  // States can verify all months between determinations
  verificationMonthsRequired: integer("verification_months_required").default(6).notNull(),
  
  // Audit
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

// Redetermination states - reference table for workflow states
// Pattern: DEFAULT states are seeded, then copied to state-specific when state admin edits
export const redeterminationStates = pgTable("redetermination_states", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  medicaidState: varchar("medicaid_state", { length: 10 }).notNull().default("DEFAULT"), // Two-letter state code or "DEFAULT"
  code: varchar("code", { length: 50 }).notNull(), // 'awaiting_enrollee', 'approved', etc.
  label: varchar("label", { length: 100 }).notNull(), // "Awaiting Enrollee Response"
  description: text("description"), // Help text for caseworkers
  
  // Workflow metadata
  finalFlag: boolean("final_flag").default(false).notNull(), // Terminal state?
  commentRequired: boolean("comment_required").default(false).notNull(), // Must enter note on transition?
  systemControlled: boolean("system_controlled").default(false).notNull(), // Batch job states (auto_approved, flagged_for_review) - not editable
  
  // SLA and alerting
  slaDays: integer("sla_days"), // Max days in this state before escalation
  alertDaysBefore: integer("alert_days_before"), // Days before SLA to trigger alert
  
  // UI metadata
  color: varchar("color", { length: 20 }).default("gray").notNull(), // blue, yellow, red, green, gray
  icon: varchar("icon", { length: 50 }).default("circle").notNull(), // lucide-react icon name
  sortOrder: integer("sort_order").default(0).notNull(), // Display order in dropdowns
  
  // Active/inactive for soft delete
  active: boolean("active").default(true).notNull(),
  
  // Audit
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (table) => ({
  // Unique constraint on (medicaid_state, code) - each state has its own complete set
  stateCodeIdx: uniqueIndex("idx_redetermination_state_state_code").on(table.medicaidState, table.code),
  activeIdx: index("idx_redetermination_state_active").on(table.active),
}));

// Redetermination reviews - tracks 6-month eligibility reviews
export const redeterminationReviews = pgTable("redetermination_reviews", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  
  // Review period
  reviewPeriodStart: timestamp("review_period_start").notNull(),
  reviewPeriodEnd: timestamp("review_period_end").notNull(),
  reviewDate: timestamp("review_date"), // When caseworker completed review (null if auto-approved)
  nextReviewDue: timestamp("next_review_due").notNull(), // Auto-calculated: reviewPeriodEnd + frequency
  
  // Who reviewed (null if auto-approved)
  reviewedBy: varchar("reviewed_by").references(() => users.id),
  
  // Compliance summary from monthly_compliance_history VIEW
  complianceSummary: jsonb("compliance_summary").notNull(), // { monthlyResults: [...], compliantMonths: 5, totalMonths: 6 }
  
  // Denormalized compliance fields for easy reporting/querying (extracted from complianceSummary)
  compliancePercentage: integer("compliance_percentage"), // Percentage of compliant months out of eligible months
  compliantMonths: integer("compliant_months"), // Number of compliant months in review period
  eligibleMonths: integer("eligible_months"), // Number of non-exempt months in review period (months that count toward requirement)
  
  // Active exemptions snapshot during review period
  activeExemptions: jsonb("active_exemptions"), // Array of exemption objects
  
  // Review state (references redetermination_states table)
  stateId: varchar("state_id").notNull().references(() => redeterminationStates.id, { onDelete: "restrict" }),
  reviewNotes: text("review_notes"),
  
  // Actions taken
  alertsGenerated: integer("alerts_generated").default(0).notNull(),
  noticesSent: integer("notices_sent").default(0).notNull(),
  
  // Timestamps
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
  lastModifiedBy: varchar("last_modified_by").references(() => users.id),
  completedAt: timestamp("completed_at"), // When review was finalized (set on terminal states)
}, (table) => ({
  userIdx: index("idx_redetermination_user").on(table.userId),
  stateIdIdx: index("idx_redetermination_state_id").on(table.stateId),
  nextDueIdx: index("idx_redetermination_next_due").on(table.nextReviewDue),
  // Unique constraint: one review per user per evaluation period
  uniqueReviewPeriod: unique("unique_user_review_period").on(table.userId, table.reviewPeriodStart, table.reviewPeriodEnd),
}));

// Redetermination review history - audit trail for state changes
export const redeterminationReviewHistory = pgTable("redetermination_review_history", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  reviewId: varchar("review_id").notNull().references(() => redeterminationReviews.id, { onDelete: "cascade" }),
  
  // Who made the change
  changedBy: varchar("changed_by").notNull().references(() => users.id),
  changedByName: varchar("changed_by_name", { length: 255 }), // Denormalized for easy display
  changedAt: timestamp("changed_at").defaultNow().notNull(),
  
  // What changed (state IDs referencing redetermination_states table)
  previousStateId: varchar("previous_state_id").references(() => redeterminationStates.id),
  newStateId: varchar("new_state_id").notNull().references(() => redeterminationStates.id, { onDelete: "restrict" }),
  
  // Optional notes about the change (required for terminal states and certain transitions)
  changeNotes: text("change_notes"),
}, (table) => ({
  reviewIdx: index("idx_review_history_review").on(table.reviewId),
  changedAtIdx: index("idx_review_history_changed_at").on(table.changedAt),
}));

// Redetermination review notes - for conversations between case workers and enrollees
export const redeterminationReviewNotes = pgTable("redetermination_review_notes", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  reviewId: varchar("review_id").notNull().references(() => redeterminationReviews.id, { onDelete: "cascade" }),
  authorUserId: varchar("author_user_id").notNull().references(() => users.id),
  authorType: varchar("author_type", { length: 20 }).notNull(), // 'enrollee' or 'state_admin'
  noteText: text("note_text").notNull(),
  isInternal: boolean("is_internal").default(false).notNull(), // For admin-only notes
  readAt: timestamp("read_at"), // When the message was read by recipient
  readBy: varchar("read_by").references(() => users.id), // Who read the message
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (table) => ({
  reviewIdx: index("idx_review_notes_review").on(table.reviewId),
  authorIdx: index("idx_review_notes_author").on(table.authorUserId),
}));

// Monthly compliance history - NOTE: This is a VIEW in the database, not a table
// The VIEW is created and managed by SQL/create_monthly_compliance_view.sql
// We don't define it as a table to avoid drizzle-kit trying to manage it
// Instead, we create a manual TypeScript type for querying
export type MonthlyComplianceHistory = {
  id: string;
  userId: string;
  year: number;
  month: number;
  monthKey: number;
  totalHours: string;
  requiredHours: string;
  complianceStatus: 'Compliant' | 'Non-Compliant' | 'Exempt' | 'Not Required';
  reason: string | null;
  activeExemptionId: string | null;
  exemptionName: string | null;
  exemptionEffectiveDate: string | null;
  exemptionExpirationDate: string | null;
  userAgeAtMonth: number | null;
  daysInMonth: number | null;
  exemptDays: number | null;
  eligibleDays: number | null;
  baseRequiredHours: string | null;
  lastRedeterminationDate: Date | null;
  nextRedeterminationDue: Date | null;
  redeterminationStatus: string | null;
  redeterminationDue: boolean | null;
  createdAt: Date | null;
  updatedAt: Date | null;
};

// For drizzle queries, we need a table reference
// This is ONLY for typing - the actual VIEW is in the database
const monthlyComplianceHistoryTable = pgTable("monthly_compliance_history", {
  id: varchar("id").notNull(),
  userId: varchar("user_id").notNull(),
  year: integer("year").notNull(),
  month: integer("month").notNull(),
  monthKey: integer("month_key").notNull(),
  totalHours: decimal("total_hours", { precision: 10, scale: 2 }).notNull(),
  requiredHours: decimal("required_hours", { precision: 10, scale: 2 }).notNull(),
  complianceStatus: complianceStatusEnum("compliance_status").notNull(),
  reason: text("reason"),
  activeExemptionId: varchar("active_exemption_id"),
  exemptionName: text("exemption_name"),
  exemptionEffectiveDate: date("exemption_effective_date"),
  exemptionExpirationDate: date("exemption_expiration_date"),
  userAgeAtMonth: integer("user_age_at_month"),
  daysInMonth: integer("days_in_month"),
  exemptDays: integer("exempt_days"),
  eligibleDays: integer("eligible_days"),
  baseRequiredHours: decimal("base_required_hours", { precision: 10, scale: 2 }),
  lastRedeterminationDate: timestamp("last_redetermination_date"),
  nextRedeterminationDue: timestamp("next_redetermination_due"),
  redeterminationStatus: varchar("redetermination_status", { length: 20 }),
  redeterminationDue: boolean("redetermination_due"),
  createdAt: timestamp("created_at"),
  updatedAt: timestamp("updated_at"),
});

// Export for queries (internal use only, not for drizzle-kit)
export const monthlyComplianceHistory = monthlyComplianceHistoryTable;

export const insertActivitySchema = createInsertSchema(activities).omit({
  id: true,
  userId: true,
  createdAt: true,
}).extend({
  description: z.string().min(1, "Description is required"),
  hours: z.coerce.number().min(0.5).max(500),
  activityStartDate: z.string().pipe(z.coerce.date()),
  activityEndDate: z.union([
    z.string().length(0), // Allow empty string
    z.string().pipe(z.coerce.date()) // Or valid date string
  ]).optional(),
  source: z.string().max(100, "Source name too long").default("web"),
  
  // Organization fields (all optional)
  organizationName: z.string().max(500).optional().or(z.literal('')),
  organizationType: z.enum(['Business', 'Nonprofit', 'Government', 'School']).optional().or(z.literal('')),
  organizationAddress: z.string().max(500).optional().or(z.literal('')),
  organizationPhone: z.string().max(20).optional().or(z.literal('')),
  supervisorName: z.string().max(255).optional().or(z.literal('')),
  supervisorPhone: z.string().max(20).optional().or(z.literal('')),
  supervisorEmail: z.string().email().optional().or(z.literal('')),
  positionTitle: z.string().max(255).optional().or(z.literal('')),
  payRate: z.coerce.number().min(0).max(99999.99).optional().or(z.literal('')).or(z.null()),
  
  // Verification fields (all optional)
  enrolleeComments: z.string().max(2000).optional().or(z.literal('')),
  reviewComments: z.string().max(2000).optional().or(z.literal('')),
  verificationStatus: z.enum(['Pending', 'Verified', 'Unverified']).optional().or(z.literal('')),
  verificationDate: z.union([
    z.string().length(0),
    z.string().pipe(z.coerce.date())
  ]).optional(),
  verifiedBy: z.string().optional().or(z.literal('')),
}).refine((data) => {
  if (data.activityEndDate && data.activityEndDate !== '' && data.activityStartDate) {
    return new Date(data.activityEndDate) >= new Date(data.activityStartDate);
  }
  return true;
}, {
  message: "End date must be on or after start date",
  path: ["activityEndDate"],
});

export const insertAttachmentSchema = createInsertSchema(activityAttachments).omit({
  id: true,
  uploadedAt: true,
  extractedAt: true,
}).extend({
  activityId: z.string().min(1, "Activity ID is required"),
  fileName: z.string().min(1, "File name is required"),
  originalName: z.string().min(1, "Original file name is required"),
  fileSize: z.number().min(1, "File size must be greater than 0"),
  fileType: z.string().min(1, "File type is required"),
  s3Key: z.string().min(1, "S3 key is required"),
  s3Bucket: z.string().min(1, "S3 bucket is required"),
  // Extraction fields (optional, populated after parsing)
  extractionStatus: z.enum(["pending", "processing", "completed", "failed"]).optional(),
  extractedData: z.any().optional(), // jsonb data
  extractionError: z.string().optional(),
});

export const insertUserExemptionAttachmentSchema = createInsertSchema(userExemptionAttachments).omit({
  id: true,
  uploadedAt: true,
  uploadedBy: true,
}).extend({
  exemptionId: z.string().min(1, "Exemption ID is required"),
  fileName: z.string().min(1, "File name is required"),
  originalName: z.string().min(1, "Original file name is required"),
  fileSize: z.number().min(1, "File size must be greater than 0"),
  fileType: z.string().min(1, "File type is required"),
  s3Key: z.string().min(1, "S3 key is required"),
  s3Bucket: z.string().min(1, "S3 bucket is required"),
  description: z.string().optional(),
});

export const insertUserSchema = createInsertSchema(users).omit({
  id: true,
  createdAt: true,
  isAdmin: true,
  userRole: true, // SERVER-SIDE ONLY: Prevent privilege escalation
  assignedState: true, // SERVER-SIDE ONLY: Role assignment
  emailVerified: true,
  emailVerificationToken: true,
  emailVerificationExpiry: true,
  resetToken: true,
  resetTokenExpiry: true,
  updatedAt: true,
  profileImageUrl: true,
  oauthProvider: true,
  oauthId: true,
}).extend({
  email: z.string().email("Invalid email format").min(1, "Email is required"),
  cellNumber: z.string()
    .optional()
    .refine((val) => {
      if (!val) return true;
      const result = validateAndNormalizePhone(val);
      return result.isValid;
    }, {
      message: "Phone number must be 10 digits (e.g., 555-123-4567)"
    })
    .transform((val) => {
      if (!val) return undefined;
      const result = validateAndNormalizePhone(val);
      return result.normalized;
    }),
  username: z.string().min(3, "Username must be at least 3 characters").optional(),
  password: z.string().min(6, "Password must be at least 6 characters").optional(),
  address: z.string().min(1, "Address is required").optional(),
  city: z.string().min(1, "City is required").optional(),
  state: z.string().length(2, "State must be 2 characters").optional(),
  zipCode: z.string().min(5, "ZIP code must be at least 5 characters").optional(),
  timezone: timezoneSchema.optional(),
});

export const registerSchema = createInsertSchema(users).omit({
  id: true,
  createdAt: true,
  isAdmin: true,
  userRole: true, // SECURITY: Prevent self-assignment of admin/state_portal roles
  assignedState: true, // SECURITY: Prevent unauthorized state assignment
  emailVerified: true,
  emailVerificationToken: true,
  emailVerificationExpiry: true,
  resetToken: true,
  resetTokenExpiry: true,
  updatedAt: true,
  profileImageUrl: true,
  oauthProvider: true,
  oauthId: true,
}).extend({
  email: z.string().email("Invalid email format").min(1, "Email is required"),
  cellNumber: z.string()
    .optional()
    .refine((val) => {
      if (!val) return true;
      const result = validateAndNormalizePhone(val);
      return result.isValid;
    }, {
      message: "Phone number must be 10 digits (e.g., 555-123-4567)"
    })
    .transform((val) => {
      if (!val) return undefined;
      const result = validateAndNormalizePhone(val);
      return result.normalized;
    }),
  requiredMonthlyHours: z.coerce.string(),
  confirmPassword: z.string(),
  username: z.string().min(3, "Username must be at least 3 characters"),
  password: z.string().min(6, "Password must be at least 6 characters"),
  address: z.string().min(1, "Address is required"),
  city: z.string().min(1, "City is required"),
  state: z.string().length(2, "State must be 2 characters"),
  zipCode: z.string().min(5, "ZIP code must be at least 5 characters"),
  timezone: timezoneSchema.optional(),
  medicaidId: z.string().optional(),
  medicaidState: z.string().optional(),
  birthdate: z.string().optional(),
}).refine(data => data.password === data.confirmPassword, {
  message: "Passwords don't match",
  path: ["confirmPassword"],
});

export const loginSchema = z.object({
  username: z.string().min(1, "Username, email, or phone number is required"),
  password: z.string().min(1, "Password is required"),
});

export const updateUserSchema = createInsertSchema(users).omit({
  id: true,
  password: true,
  isAdmin: true,
  emailVerified: true,
  emailVerificationToken: true,
  emailVerificationExpiry: true,
  createdAt: true,
  updatedAt: true,
  resetToken: true,
  resetTokenExpiry: true,
}).partial().extend({
  username: z.string().min(3, "Username must be at least 3 characters").max(50, "Username too long").optional(),
  email: z.string().email("Invalid email format").min(1, "Email is required").optional(),
  cellNumber: z.string().optional(),
  birthdate: z.string().optional().refine((val) => {
    if (!val) return true; // Optional field
    const date = new Date(val);
    return date <= new Date(); // Must be today or in the past
  }, "Birthdate cannot be in the future"),
  enrollmentStatus: z.enum(["Adult", "Minor"]).optional(),
  timezone: timezoneSchema.optional(),
  address: z.string().optional(),
  city: z.string().optional(),
  state: z.string().optional(),
  zipCode: z.string().optional(),
  medicaidId: z.string().optional(),
  medicaidState: z.string().optional(),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, "Current password is required"),
  newPassword: z.string().min(6, "New password must be at least 6 characters"),
  confirmPassword: z.string().min(1, "Please confirm your new password"),
}).refine(data => data.newPassword === data.confirmPassword, {
  message: "New passwords don't match",
  path: ["confirmPassword"],
});

export const forgotPasswordSchema = z.object({
  email: z.string().min(1, "Email or phone number is required"),
});

export const resetPasswordSchema = z.object({
  token: z.string().min(1, "Reset token is required"),
  newPassword: z.string().min(6, "Password must be at least 6 characters"),
  confirmPassword: z.string().min(1, "Please confirm your password"),
}).refine(data => data.newPassword === data.confirmPassword, {
  message: "Passwords don't match",
  path: ["confirmPassword"],
});

export const verifyEmailSchema = z.object({
  token: z.string().min(1, "Verification token is required"),
});

export const resendVerificationSchema = z.object({
  email: z.string().email("Invalid email format").min(1, "Email is required"),
});

export const smsActivitySchema = z.object({
  type: z.enum(["employment", "work-programs", "educational-programs", "community-service"]),
  description: z.string().min(1),
  hours: z.number().min(0.5).max(500),
  date: z.string().optional(),
});

// State portal user validation schemas
export const createStatePortalUserSchema = createInsertSchema(users).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
  isAdmin: true,
  emailVerified: true,
  emailVerificationToken: true,
  emailVerificationExpiry: true,
  resetToken: true,
  resetTokenExpiry: true,
  profileImageUrl: true,
  oauthProvider: true,
  oauthId: true,
}).extend({
  email: z.string().email("Invalid email format").min(1, "Email is required"),
  userRole: z.enum(["state_portal"]),
  assignedState: z.string().length(2, "State must be 2 character code").min(1, "Assigned state is required"),
  firstName: z.string().min(1, "First name is required"),
  lastName: z.string().min(1, "Last name is required"),
  username: z.string().min(3, "Username must be at least 3 characters"),
  password: z.string().min(6, "Password must be at least 6 characters"),
});

export const updateUserRoleSchema = z.object({
  userRole: z.enum(["enrollee", "admin", "state_portal", "case_worker"]),
  assignedState: z.string().length(2).nullable().optional(), // Required if role is state_portal or case_worker
}).refine((data) => {
  if ((data.userRole === "state_portal" || data.userRole === "case_worker") && !data.assignedState) {
    return false;
  }
  return true;
}, {
  message: "Assigned state is required for state portal and case worker users",
  path: ["assignedState"],
});

export type InsertActivity = z.infer<typeof insertActivitySchema>;
export type Activity = typeof activities.$inferSelect & { attachmentCount?: number };
export type InsertAttachment = z.infer<typeof insertAttachmentSchema>;
export type ActivityAttachment = typeof activityAttachments.$inferSelect;

// Generic attachments schema for simple document storage
export const insertGenericAttachmentSchema = createInsertSchema(attachments).omit({
  id: true,
  uploadedAt: true,
}).extend({
  attachableType: z.enum(["redetermination_review", "redetermination_note", "user_exemption"]),
  attachableId: z.string().min(1, "Attachable ID is required"),
  fileName: z.string().min(1, "File name is required"),
  originalName: z.string().min(1, "Original file name is required"),
  fileSize: z.number().min(1, "File size must be greater than 0"),
  fileType: z.string().min(1, "File type is required"),
  s3Key: z.string().min(1, "S3 key is required"),
  s3Bucket: z.string().min(1, "S3 bucket is required"),
  uploadedBy: z.string().min(1, "Uploaded by user ID is required"),
  description: z.string().max(500).optional(),
});

export type InsertGenericAttachment = z.infer<typeof insertGenericAttachmentSchema>;
export type GenericAttachment = typeof attachments.$inferSelect;

// OAuth User schema for Replit auth
export const upsertUserSchema = z.object({
  id: z.string(),
  email: z.string().email().nullable(),
  firstName: z.string().nullable(),
  lastName: z.string().nullable(),
  profileImageUrl: z.string().nullable(),
});

export type InsertUser = z.infer<typeof insertUserSchema>;
export type User = typeof users.$inferSelect;
export type UpsertUser = z.infer<typeof upsertUserSchema>;
export type RegisterUser = z.infer<typeof registerSchema>;
export type LoginUser = z.infer<typeof loginSchema>;
export type UpdateUser = z.infer<typeof updateUserSchema>;
export type ChangePassword = z.infer<typeof changePasswordSchema>;

// Combined User + Enrollee data for API responses
export type Enrollee = typeof enrollees.$inferSelect;
export type UserWithEnrolleeData = Omit<User, 'password'> & {
  medicaidId: string | null;
  medicaidState: string | null;
  medicaidStartDate: Date | null;
  medicaidEnrolledThroughDate: Date | null;
  cellNumber: string | null;
  birthdate: Date | null;
  address: string | null;
  city: string | null;
  state: string | null;
  zipCode: string | null;
  nextRedeterminationDue: Date | null;
};
export type ForgotPassword = z.infer<typeof forgotPasswordSchema>;
export type ResetPassword = z.infer<typeof resetPasswordSchema>;
export type SmsMessage = typeof smsMessages.$inferSelect;
export type ActivityType = "employment" | "work-programs" | "educational-programs" | "community-service";
export type UserRole = "enrollee" | "admin" | "state_portal" | "case_worker";
export type CreateStatePortalUser = z.infer<typeof createStatePortalUserSchema>;
export type UpdateUserRole = z.infer<typeof updateUserRoleSchema>;

// Case managers schemas
export const insertCaseManagerSchema = createInsertSchema(caseManagers).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
  invitationToken: true,
}).extend({
  userId: z.string().min(1, "User ID is required"),
  exemptionFilters: z.array(z.string()).default([]),
  invitedBy: z.string().min(1, "Invited by user ID is required"),
  invitationStatus: z.enum(["pending", "accepted", "expired"]).default("pending"),
  isActive: z.boolean().default(true),
});

export type InsertCaseManager = z.infer<typeof insertCaseManagerSchema>;
export type CaseManager = typeof caseManagers.$inferSelect;

// Enrollees schemas
export const insertEnrolleeSchema = createInsertSchema(enrollees).omit({
  createdAt: true,
  updatedAt: true,
}).extend({
  userId: z.string().min(1, "User ID is required"),
  medicaidId: z.string().max(50).optional(),
  medicaidState: z.string().length(2, "State must be 2 characters").optional(),
  cellNumber: z.string().max(15).optional(),
  address: z.string().optional(),
  city: z.string().optional(),
  state: z.string().length(2, "State must be 2 characters").optional(),
  zipCode: z.string().max(10).optional(),
});

export type InsertEnrollee = z.infer<typeof insertEnrolleeSchema>;

export const insertUserLoginSchema = createInsertSchema(userLogins).omit({
  id: true,
  createdAt: true,
});

export type InsertUserLogin = z.infer<typeof insertUserLoginSchema>;
export type UserLogin = typeof userLogins.$inferSelect;

export type InsertSmsMessage = typeof smsMessages.$inferInsert;

// Medicaid exemptions types
export const insertMedicaidExemptionSchema = createInsertSchema(medicaidExemptions).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
}).extend({
  exemptionName: z.string().min(1, "Exemption name is required"),
  abbreviation: z.string().max(15, "Abbreviation must be 15 characters or less").optional(),
  description: z.string().optional(),
  sortOrder: z.number().min(0).default(0),
  isActive: z.boolean().default(true),
});

export type InsertMedicaidExemption = z.infer<typeof insertMedicaidExemptionSchema>;
export type MedicaidExemption = typeof medicaidExemptions.$inferSelect;

// User exemption history types
export const insertUserExemptionHistorySchema = createInsertSchema(userExemptionHistory).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
}).extend({
  userId: z.string().min(1, "User ID is required"),
  medicaidExemptionId: z.string().min(1, "Medicaid exemption ID is required"),
  applicationNotes: z.string().optional(),
  supportingDocuments: z.string().optional(),
  status: z.enum(["requested", "under_review", "waiting_on_enrollee", "approved", "denied", "expired", "withdrawn"]).default("requested"),
  reviewedBy: z.string().optional(),
  effectiveDate: z.string().optional(),
  expirationDate: z.string().optional(),
  createdBy: z.string().min(1, "Created by is required"),
  lastModifiedBy: z.string().optional(),
});

export type InsertUserExemptionHistory = z.infer<typeof insertUserExemptionHistorySchema>;
export type UserExemptionHistory = typeof userExemptionHistory.$inferSelect;

// User exemption attachment types
export type InsertUserExemptionAttachment = z.infer<typeof insertUserExemptionAttachmentSchema>;
export type UserExemptionAttachment = typeof userExemptionAttachments.$inferSelect;

// Exemption notes types
export const insertExemptionNoteSchema = createInsertSchema(exemptionNotes).omit({
  id: true,
  authorUserId: true,
  createdAt: true,
  updatedAt: true,
}).extend({
  exemptionId: z.string().min(1, "Exemption ID is required"),
  authorType: z.enum(["enrollee", "state_admin"]),
  noteText: z.string().min(1, "Note text is required"),
  isInternal: z.boolean().default(false),
});

export type InsertExemptionNote = z.infer<typeof insertExemptionNoteSchema>;
export type ExemptionNote = typeof exemptionNotes.$inferSelect;

// Redetermination review notes types
export const insertRedeterminationReviewNoteSchema = createInsertSchema(redeterminationReviewNotes).omit({
  id: true,
  authorUserId: true,
  createdAt: true,
}).extend({
  reviewId: z.string().min(1, "Review ID is required"),
  authorType: z.enum(["enrollee", "state_admin"]),
  noteText: z.string().min(1, "Note text is required"),
  isInternal: z.boolean().default(false),
});

export const deleteRedeterminationReviewNoteSchema = z.object({
  reviewId: z.string().min(1, "Review ID is required"),
});

export type InsertRedeterminationReviewNote = z.infer<typeof insertRedeterminationReviewNoteSchema>;
export type RedeterminationReviewNote = typeof redeterminationReviewNotes.$inferSelect;

// Batch import mapping types
export const insertBatchImportMappingSchema = createInsertSchema(batchImportMappings).omit({
  id: true,
  userId: true,
  createdAt: true,
  updatedAt: true,
}).extend({
  mappingName: z.string().min(1, "Mapping name is required").max(255),
  importType: z.enum(["activities", "enrollees", "exemptions"]),
  columnMappings: z.record(z.string()), // { "Column A": "email", "Column B": "hours" }
});

export type InsertBatchImportMapping = z.infer<typeof insertBatchImportMappingSchema>;
export type BatchImportMapping = typeof batchImportMappings.$inferSelect;

// Batch import log types
export const insertBatchImportLogSchema = createInsertSchema(batchImportLogs).omit({
  id: true,
  userId: true,
  createdAt: true,
}).extend({
  importType: z.enum(["activities", "enrollees", "exemptions"]),
  fileName: z.string().min(1, "File name is required"),
  fileType: z.enum(["csv", "xlsx", "google_sheets"]),
  totalRows: z.number().min(0),
  successCount: z.number().min(0),
  errorCount: z.number().min(0),
  errorFileS3Key: z.string().optional(),
  status: z.enum(["completed", "failed", "partial"]),
});

export type InsertBatchImportLog = z.infer<typeof insertBatchImportLogSchema>;
export type BatchImportLog = typeof batchImportLogs.$inferSelect;

// Batch import job types
export const insertBatchImportJobSchema = createInsertSchema(batchImportJobs).omit({
  id: true,
  createdAt: true,
  startedAt: true,
  completedAt: true,
  successCount: true,
  errorCount: true,
  totalRows: true,
  reportS3Key: true,
  issuesS3Key: true,
}).extend({
  importType: z.enum(["activities", "enrollees", "exemptions"]),
  status: z.enum(["queued", "processing", "completed", "failed"]).default("queued"),
  s3FileKey: z.string().min(1, "S3 file key is required"),
  fileName: z.string().min(1, "File name is required"),
  columnMapping: z.record(z.string()), // { "Column A": "email", "Column B": "hours" }
  performedByUserId: z.string().min(1, "User ID is required"),
  assignedState: z.string().length(2).optional(),
});

export type InsertBatchImportJob = z.infer<typeof insertBatchImportJobSchema>;
export type BatchImportJob = typeof batchImportJobs.$inferSelect;

// Alert detection job types
export const insertAlertDetectionJobSchema = createInsertSchema(alertDetectionJobs).omit({
  id: true,
  createdAt: true,
  startedAt: true,
  completedAt: true,
  suspicionScore: true,
  flagsDetected: true,
}).extend({
  status: z.enum(["queued", "processing", "completed", "failed", "cancelled"]).default("queued"),
  attachmentId: z.string().min(1, "Attachment ID is required"),
  activityId: z.string().min(1, "Activity ID is required"),
  userId: z.string().min(1, "User ID is required"),
  s3Bucket: z.string().min(1, "S3 bucket is required"),
  s3Key: z.string().min(1, "S3 key is required"),
  fileType: z.string().min(1, "File type is required"),
});

export type InsertAlertDetectionJob = z.infer<typeof insertAlertDetectionJobSchema>;
export type AlertDetectionJob = typeof alertDetectionJobs.$inferSelect;

// Alert review update schema for caseworker actions
export const updateAlertReviewSchema = z.object({
  reviewStatus: z.enum(["pending", "reviewed", "dismissed", "escalated"]),
  reviewNotes: z.string().max(2000).optional(),
});

// Alert rules types
export const insertAlertRuleSchema = createInsertSchema(alertRules).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
}).extend({
  state: z.string().length(2, "State must be 2-letter code"),
  ruleCode: z.string().min(1, "Rule code is required"),
  ruleName: z.string().min(1, "Rule name is required"),
  ruleType: z.enum(["activity", "monthly"]),
  description: z.string().min(1, "Description is required"),
  thresholds: z.record(z.any()).default({}),
  points: z.number().int().min(0).max(100).default(0),
  active: z.boolean().default(true),
});

export type InsertAlertRule = z.infer<typeof insertAlertRuleSchema>;
export type AlertRule = typeof alertRules.$inferSelect;

// Redetermination config types
export const insertRedeterminationConfigSchema = createInsertSchema(redeterminationConfig).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
}).extend({
  state: z.string().max(10, "State code too long"),
  reviewFrequencyMonths: z.number().int().min(1).max(12).default(6),
  minCompliantMonthsToApprove: z.number().int().min(1).max(12).default(5),
  minCompliantMonthsToFlag: z.number().int().min(0).max(12).default(2),
  verificationMonthsRequired: z.number().int().min(1).max(12).default(6),
});

export type InsertRedeterminationConfig = z.infer<typeof insertRedeterminationConfigSchema>;
export type RedeterminationConfig = typeof redeterminationConfig.$inferSelect;

// Redetermination states schemas
export const insertRedeterminationStateSchema = createInsertSchema(redeterminationStates).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export type InsertRedeterminationState = z.infer<typeof insertRedeterminationStateSchema>;
export type RedeterminationState = typeof redeterminationStates.$inferSelect;

// Redetermination review types
export const insertRedeterminationReviewSchema = createInsertSchema(redeterminationReviews).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
  completedAt: true,
}).extend({
  userId: z.string().min(1, "User ID is required"),
  reviewPeriodStart: z.coerce.date(),
  reviewPeriodEnd: z.coerce.date(),
  nextReviewDue: z.coerce.date(),
  complianceSummary: z.record(z.any()),
  stateId: z.string().uuid("State ID must be a valid UUID"),
});

export type InsertRedeterminationReview = z.infer<typeof insertRedeterminationReviewSchema>;
export type RedeterminationReview = typeof redeterminationReviews.$inferSelect;

// Redetermination review history schemas
export const insertRedeterminationReviewHistorySchema = createInsertSchema(redeterminationReviewHistory).omit({
  id: true,
  changedAt: true,
});

export type InsertRedeterminationReviewHistory = z.infer<typeof insertRedeterminationReviewHistorySchema>;
export type RedeterminationReviewHistory = typeof redeterminationReviewHistory.$inferSelect;

// Monthly compliance history types
export const insertMonthlyComplianceHistorySchema = createInsertSchema(monthlyComplianceHistory).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
}).extend({
  userId: z.string().min(1, "User ID is required"),
  year: z.number().int().min(1900).max(2100),
  month: z.number().int().min(1).max(12),
  monthKey: z.number().int(),
  totalHours: z.coerce.number().min(0).default(0),
  requiredHours: z.coerce.number().min(0).default(0),
  complianceStatus: z.enum(["Compliant", "Non-Compliant", "Exempt", "Not Required"]),
  reason: z.string().optional(),
  activeExemptionId: z.string().optional(),
  exemptionName: z.string().optional(),
  userAgeAtMonth: z.number().int().min(0).max(150).optional(),
});

export type InsertMonthlyComplianceHistory = z.infer<typeof insertMonthlyComplianceHistorySchema>;
export type ComplianceStatus = "Compliant" | "Non-Compliant" | "Exempt" | "Not Required";

// Notification preferences types
export const insertNotificationPreferenceSchema = createInsertSchema(notificationPreferences).omit({
  createdAt: true,
  updatedAt: true,
}).extend({
  userId: z.string().min(1, "User ID is required"),
  notificationType: z.enum(["compliance_reminders", "activity_alerts", "exemption_updates", "redetermination_notices", "system_announcements"]),
  emailEnabled: z.boolean().default(true),
  smsEnabled: z.boolean().default(false),
  thresholdValue: z.number().int().min(0).optional().nullable(),
  daysBefore: z.number().int().min(0).optional().nullable(),
});

export type InsertNotificationPreference = z.infer<typeof insertNotificationPreferenceSchema>;
export type NotificationPreference = typeof notificationPreferences.$inferSelect;

// Notification template types
export const insertNotificationTemplateSchema = createInsertSchema(notificationTemplates).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
  lastModifiedBy: true,
}).extend({
  templateType: z.enum([
    "email_verification",
    "password_reset",
    "exemption_approved",
    "exemption_denied",
    "exemption_expiring",
    "compliance_reminder",
    "activity_logged",
    "redetermination_due",
    "redetermination_approved",
    "redetermination_flagged",
    "batch_import_complete",
    "batch_import_failed",
    "account_created",
    "sms_activity_confirmation",
    "sms_compliance_alert",
    "sms_exemption_update"
  ]),
  channel: z.enum(["email", "sms"]),
  language: z.enum(["en", "es"]).default("en"),
  stateCode: z.string().length(2).default("Default"),
  subject: z.string().max(500).optional().nullable(),
  bodyHtml: z.string().optional().nullable(),
  bodyText: z.string().optional().nullable(),
  bodyTextShort: z.string().max(500).optional().nullable(),
  bodyTextLong: z.string().optional().nullable(),
  isActive: z.boolean().default(true),
});

export type InsertNotificationTemplate = z.infer<typeof insertNotificationTemplateSchema>;
export type NotificationTemplate = typeof notificationTemplates.$inferSelect;

// Profile options types - temporarily removed
// export const insertProfileOptionSchema = createInsertSchema(profileOptions).omit({
//   id: true,
//   createdAt: true,
//   updatedAt: true,
// }).extend({
//   fieldName: z.string().min(1, "Field name is required"),
//   optionValue: z.string().min(1, "Option value is required"),
//   optionLabel: z.string().min(1, "Option label is required"),
//   sortOrder: z.number().min(0).default(0),
//   isActive: z.boolean().default(true),
// });

// export type InsertProfileOption = z.infer<typeof insertProfileOptionSchema>;
// export type ProfileOption = typeof profileOptions.$inferSelect;

// VoIP.ms Integration Types
export const voipWebhookCallSchema = z.object({
  id: z.string(),
  eventType: z.string(),
  from: z.string(),
  to: z.string(),
  message: z.string().optional(),
  statusCode: z.number(),
  headers: z.record(z.string()),
  payload: z.record(z.any()),
  timestamp: z.string(),
});

export type VoipWebhookCall = z.infer<typeof voipWebhookCallSchema>;

// VoIP.ms SMS sending request schema
export const voipSmsRequestSchema = z.object({
  from: z.string().min(1, "From number is required"),
  to: z.string().min(1, "To number is required"), 
  message: z.string().min(1, "Message is required").max(160, "Message too long")
});

export type VoipSmsRequest = z.infer<typeof voipSmsRequestSchema>;

// VoIP.ms webhook statistics
export interface VoipWebhookStats {
  totalCalls: number;
  successRate: number;
}

// VoIP.ms API response types
export interface VoipMSResponse {
  status: string;
  message?: string;
  sms?: number;
}

// External API Keys for Power Apps and other external system integrations
// Keys are stored as SHA-256 hashes - the plaintext key is only shown once at creation
export const externalApiKeys = pgTable("external_api_keys", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  
  // Key identification and security
  keyHash: varchar("key_hash", { length: 64 }).notNull().unique(), // SHA-256 hash of the API key
  keyPrefix: varchar("key_prefix", { length: 8 }).notNull(), // First 8 chars for identification (e.g., "mk_live_a")
  name: varchar("name", { length: 255 }).notNull(), // Descriptive name (e.g., "Georgia Power Apps Production")
  
  // Authorization scope
  state: varchar("state", { length: 2 }).notNull(), // State this key is authorized for (e.g., "GA")
  scopes: text("scopes").array().notNull().default(sql`ARRAY['enrollees:read', 'activities:read']::text[]`), // Permissions
  
  // Linked service user for audit tracking (used as changed_by in history records)
  userId: varchar("user_id").references(() => users.id),
  
  // Status and lifecycle
  isActive: boolean("is_active").default(true).notNull(),
  expiresAt: timestamp("expires_at"), // Optional expiration
  lastUsedAt: timestamp("last_used_at"), // Track usage
  usageCount: integer("usage_count").default(0).notNull(), // Request count
  
  // Rate limiting
  rateLimitPerMinute: integer("rate_limit_per_minute").default(60).notNull(),
  
  // Audit
  createdBy: varchar("created_by").notNull().references(() => users.id),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  revokedAt: timestamp("revoked_at"),
  revokedBy: varchar("revoked_by").references(() => users.id),
  revokeReason: text("revoke_reason"),
}, (table) => ({
  stateIdx: index("idx_api_keys_state").on(table.state),
  activeIdx: index("idx_api_keys_active").on(table.isActive),
}));

export const insertExternalApiKeySchema = createInsertSchema(externalApiKeys).omit({
  id: true,
  keyHash: true,
  keyPrefix: true,
  userId: true,
  createdAt: true,
  lastUsedAt: true,
  usageCount: true,
  revokedAt: true,
  revokedBy: true,
  revokeReason: true,
}).extend({
  name: z.string().min(3, "Name must be at least 3 characters").max(255),
  state: z.string().length(2, "State must be 2 characters"),
  scopes: z.array(z.string()).default(["enrollees:read", "activities:read"]),
  isActive: z.boolean().default(true),
  expiresAt: z.string().datetime().optional().nullable(),
  rateLimitPerMinute: z.number().min(1).max(1000).default(60),
});

export type InsertExternalApiKey = z.infer<typeof insertExternalApiKeySchema>;
export type ExternalApiKey = typeof externalApiKeys.$inferSelect;

// External API Call Logs - tracks all external API requests for auditing
export const externalApiCallLogs = pgTable("external_api_call_logs", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  
  // Request identification
  apiKeyId: varchar("api_key_id").references(() => externalApiKeys.id, { onDelete: 'set null' }),
  keyPrefix: varchar("key_prefix", { length: 12 }).notNull(), // For quick identification even if key deleted
  
  // Request details
  endpoint: varchar("endpoint", { length: 255 }).notNull(), // e.g., "/api/v1/external/enrollees"
  method: varchar("method", { length: 10 }).notNull().default("GET"),
  path: varchar("path", { length: 500 }).notNull(), // Full path with params
  queryParams: text("query_params"), // Query string if any
  
  // Target resource (if applicable)
  enrolleeId: varchar("enrollee_id"),
  activityId: varchar("activity_id"),
  
  // Response details
  statusCode: integer("status_code").notNull(),
  responseTimeMs: integer("response_time_ms").notNull(),
  errorCode: varchar("error_code", { length: 50 }), // If error occurred
  errorMessage: text("error_message"),
  
  // Context
  state: varchar("state", { length: 2 }).notNull(), // State scope of the request
  ipAddress: varchar("ip_address", { length: 45 }), // IPv4 or IPv6
  userAgent: text("user_agent"),
  requestId: varchar("request_id", { length: 50 }), // Correlation ID from response
  
  // Timestamp
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (table) => ({
  apiKeyIdIdx: index("idx_api_call_logs_api_key").on(table.apiKeyId),
  createdAtIdx: index("idx_api_call_logs_created").on(table.createdAt),
  stateIdx: index("idx_api_call_logs_state").on(table.state),
  enrolleeIdIdx: index("idx_api_call_logs_enrollee").on(table.enrolleeId),
  statusCodeIdx: index("idx_api_call_logs_status").on(table.statusCode),
}));

export const insertExternalApiCallLogSchema = createInsertSchema(externalApiCallLogs).omit({
  id: true,
  createdAt: true,
});

export type InsertExternalApiCallLog = z.infer<typeof insertExternalApiCallLogSchema>;
export type ExternalApiCallLog = typeof externalApiCallLogs.$inferSelect;

// AI Engine enum for document parsing configuration
export const aiEngineEnum = pgEnum("ai_engine", [
  "openai_gpt4o",
  "openai_gpt4o_mini", 
  "google_gemini_1_5_pro",
  "google_gemini_1_5_flash",
  "anthropic_claude_3_5_sonnet"
]);

export type AIEngine = "openai_gpt4o" | "openai_gpt4o_mini" | "google_gemini_1_5_pro" | "google_gemini_1_5_flash" | "anthropic_claude_3_5_sonnet";

// State AI Parsing Configuration - per-state settings for document parsing
export const stateAiParsingConfigs = pgTable("state_ai_parsing_configs", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  stateCode: varchar("state_code", { length: 2 }).notNull().unique(),
  
  // Engine selection
  primaryEngine: aiEngineEnum("primary_engine").notNull().default("openai_gpt4o"),
  secondaryEngine: aiEngineEnum("secondary_engine").notNull().default("google_gemini_1_5_pro"),
  
  // Confidence thresholds (0.0 to 1.0)
  highConfidenceThreshold: decimal("high_confidence_threshold", { precision: 3, scale: 2 }).notNull().default("0.85"),
  mediumConfidenceThreshold: decimal("medium_confidence_threshold", { precision: 3, scale: 2 }).notNull().default("0.70"),
  lowConfidenceThreshold: decimal("low_confidence_threshold", { precision: 3, scale: 2 }).notNull().default("0.50"),
  
  // Fallback trigger threshold - when to escalate to secondary engine
  fallbackThreshold: decimal("fallback_threshold", { precision: 3, scale: 2 }).notNull().default("0.75"),
  
  // Missing fields threshold - trigger fallback if this many critical fields are missing
  missingFieldsFallbackCount: integer("missing_fields_fallback_count").notNull().default(2),
  
  // Whether to use system credentials or state-provided credentials
  useSystemCredentials: boolean("use_system_credentials").notNull().default(true),
  
  // Audit
  updatedBy: varchar("updated_by").references(() => users.id),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (table) => ({
  stateCodeIdx: index("idx_state_ai_config_state").on(table.stateCode),
}));

export const insertStateAiParsingConfigSchema = createInsertSchema(stateAiParsingConfigs).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
}).extend({
  stateCode: z.string().length(2, "State code must be 2 characters"),
  highConfidenceThreshold: z.string().refine(v => {
    const n = parseFloat(v);
    return n >= 0 && n <= 1;
  }, "Must be between 0 and 1"),
  mediumConfidenceThreshold: z.string().refine(v => {
    const n = parseFloat(v);
    return n >= 0 && n <= 1;
  }, "Must be between 0 and 1"),
  lowConfidenceThreshold: z.string().refine(v => {
    const n = parseFloat(v);
    return n >= 0 && n <= 1;
  }, "Must be between 0 and 1"),
  fallbackThreshold: z.string().refine(v => {
    const n = parseFloat(v);
    return n >= 0 && n <= 1;
  }, "Must be between 0 and 1"),
  missingFieldsFallbackCount: z.number().min(1).max(5),
});

export type InsertStateAiParsingConfig = z.infer<typeof insertStateAiParsingConfigSchema>;
export type StateAiParsingConfig = typeof stateAiParsingConfigs.$inferSelect;

// State AI Engine Credentials - encrypted API keys for state-provided licenses
export const stateAiEngineCredentials = pgTable("state_ai_engine_credentials", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  stateCode: varchar("state_code", { length: 2 }).notNull(),
  engine: aiEngineEnum("engine").notNull(),
  
  // Encrypted API key (AES-256-GCM encrypted, base64 encoded)
  encryptedApiKey: text("encrypted_api_key").notNull(),
  
  // Key fingerprint for identification without decryption (last 4 chars of original key)
  keyFingerprint: varchar("key_fingerprint", { length: 8 }),
  
  // Metadata
  providedByUserId: varchar("provided_by_user_id").references(() => users.id),
  isActive: boolean("is_active").notNull().default(true),
  
  // Audit and rotation tracking
  createdAt: timestamp("created_at").defaultNow().notNull(),
  rotatedAt: timestamp("rotated_at"),
  lastUsedAt: timestamp("last_used_at"),
  usageCount: integer("usage_count").notNull().default(0),
}, (table) => ({
  stateEngineUnique: unique().on(table.stateCode, table.engine),
  stateCodeIdx: index("idx_state_ai_creds_state").on(table.stateCode),
  engineIdx: index("idx_state_ai_creds_engine").on(table.engine),
}));

export const insertStateAiEngineCredentialSchema = createInsertSchema(stateAiEngineCredentials).omit({
  id: true,
  createdAt: true,
  rotatedAt: true,
  lastUsedAt: true,
  usageCount: true,
}).extend({
  stateCode: z.string().length(2, "State code must be 2 characters"),
});

export type InsertStateAiEngineCredential = z.infer<typeof insertStateAiEngineCredentialSchema>;
export type StateAiEngineCredential = typeof stateAiEngineCredentials.$inferSelect;

// Document Intake Job Status enum
export const documentIntakeJobStatusEnum = pgEnum("document_intake_job_status", [
  "processing",
  "completed",
  "action_required",
  "failed"
]);

export type DocumentIntakeJobStatus = "processing" | "completed" | "action_required" | "failed";

// Document Intake Jobs - async job tracking for external document intake API
export const documentIntakeJobs = pgTable("document_intake_jobs", {
  id: serial("id").primaryKey(),
  jobId: varchar("job_id", { length: 36 }).notNull().unique(),
  apiKeyId: varchar("api_key_id").references(() => externalApiKeys.id, { onDelete: 'set null' }),
  idempotencyKey: varchar("idempotency_key", { length: 255 }),
  status: varchar("status", { length: 50 }).notNull().default("processing"),
  errorCode: varchar("error_code", { length: 100 }),
  errorMessage: text("error_message"),
  retryable: boolean("retryable").default(false),
  programState: varchar("program_state", { length: 2 }),
  
  // Request data
  fileName: varchar("file_name", { length: 255 }),
  fileType: varchar("file_type", { length: 100 }),
  fileSize: integer("file_size"),
  fileSha256: varchar("file_sha256", { length: 64 }),
  fileS3Key: text("file_s3_key"),
  enrolleeIdInput: varchar("enrollee_id_input").references(() => users.id),
  matchInputs: jsonb("match_inputs"),
  
  // Results
  matchedEnrolleeId: varchar("matched_enrollee_id").references(() => users.id),
  matchResult: jsonb("match_result"),
  parsingResult: jsonb("parsing_result"),
  parsedData: jsonb("parsed_data"),
  activityId: varchar("activity_id").references(() => activities.id),
  attachmentId: varchar("attachment_id").references(() => activityAttachments.id),
  
  // Uploader tracking
  uploaderType: varchar("uploader_type", { length: 50 }), // 'case_manager', 'state_admin', 'external_api'
  uploaderUserId: varchar("uploader_user_id").references(() => users.id),
  uploaderDisplayName: varchar("uploader_display_name", { length: 255 }),
  
  // Timestamps
  createdAt: timestamp("created_at").defaultNow().notNull(),
  startedAt: timestamp("started_at"),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
  completedAt: timestamp("completed_at"),
  expiresAt: timestamp("expires_at").default(sql`NOW() + INTERVAL '1 year'`),
  acknowledgedAt: timestamp("acknowledged_at"),
}, (table) => ({
  statusIdx: index("idx_document_intake_jobs_status").on(table.status),
  expiresAtIdx: index("idx_document_intake_jobs_expires_at").on(table.expiresAt),
  idempotencyKeyIdx: unique("unique_idempotency_per_key").on(table.apiKeyId, table.idempotencyKey),
}));

export const insertDocumentIntakeJobSchema = createInsertSchema(documentIntakeJobs).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export type InsertDocumentIntakeJob = z.infer<typeof insertDocumentIntakeJobSchema>;
export type DocumentIntakeJob = typeof documentIntakeJobs.$inferSelect;

export const voiceActivities = pgTable("voice_activities", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  callSid: varchar("call_sid").notNull(),
  callerPhone: varchar("caller_phone", { length: 20 }).notNull(),
  transcript: text("transcript"),

  activityType: varchar("activity_type", { length: 50 }),
  description: text("description"),
  hours: decimal("hours", { precision: 6, scale: 2 }),
  activityStartDate: date("activity_start_date"),
  activityEndDate: date("activity_end_date"),
  organizationName: varchar("organization_name", { length: 255 }),
  confidence: decimal("confidence", { precision: 3, scale: 2 }),

  enrolleeUserId: varchar("enrollee_user_id").references(() => users.id),
  status: varchar("status", { length: 20 }).notNull().default("pending"),

  recordingUrl: text("recording_url"),
  recordingSid: varchar("recording_sid", { length: 100 }),
  recordingDuration: integer("recording_duration"),
  storageTier: varchar("storage_tier", { length: 20 }).default("twilio"),

  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (table) => ({
  callSidIdx: index("idx_voice_activities_call_sid").on(table.callSid),
  callerPhoneIdx: index("idx_voice_activities_caller_phone").on(table.callerPhone),
  enrolleeIdx: index("idx_voice_activities_enrollee").on(table.enrolleeUserId),
  statusIdx: index("idx_voice_activities_status").on(table.status),
}));

export const insertVoiceActivitySchema = createInsertSchema(voiceActivities).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export type InsertVoiceActivity = z.infer<typeof insertVoiceActivitySchema>;
export type VoiceActivity = typeof voiceActivities.$inferSelect;

// Setup configuration table - stores app config as key-value pairs
export const setupConfig = pgTable("setup_config", {
  key: varchar("key", { length: 100 }).primaryKey(),
  value: text("value").notNull(),
  category: varchar("category", { length: 50 }).notNull().default("general"),
  description: text("description"),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const insertSetupConfigSchema = createInsertSchema(setupConfig).omit({
  updatedAt: true,
});

export type InsertSetupConfig = z.infer<typeof insertSetupConfigSchema>;
export type SetupConfig = typeof setupConfig.$inferSelect;
