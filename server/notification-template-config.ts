/**
 * Notification Template Configuration
 * 
 * Contains metadata, variables, and sample data for all 16 notification template types.
 * Sample data lives here (not in database) for preview and testing purposes.
 */

export type TemplateType =
  | "email_verification"
  | "password_reset"
  | "exemption_approved"
  | "exemption_denied"
  | "exemption_expiring"
  | "compliance_reminder"
  | "activity_logged"
  | "redetermination_due"
  | "redetermination_approved"
  | "redetermination_flagged"
  | "batch_import_complete"
  | "batch_import_failed"
  | "account_created"
  | "sms_activity_confirmation"
  | "sms_compliance_alert"
  | "sms_exemption_update";

export type TemplateChannel = "email" | "sms";

export interface TemplateVariable {
  key: string;
  name: string;
  description: string;
  example: string;
}

export interface TemplateMetadata {
  type: TemplateType;
  displayName: string;
  description: string;
  category: "Authentication" | "Exemptions" | "Compliance" | "Redetermination" | "Batch" | "SMS";
  channel: TemplateChannel;
  variables: TemplateVariable[];
  sampleData: Record<string, string | number>;
}

export const TEMPLATE_METADATA: Record<TemplateType, TemplateMetadata> = {
  email_verification: {
    type: "email_verification",
    displayName: "Email Verification",
    description: "Sent when user registers or changes email address",
    category: "Authentication",
    channel: "email",
    variables: [
      { key: "firstName", name: "First Name", description: "User's first name", example: "Maria" },
      { key: "verificationLink", name: "Verification Link", description: "URL to verify email", example: "https://app.example.com/verify?token=abc123" },
      { key: "expiryHours", name: "Expiry Hours", description: "Hours until link expires", example: "24" }
    ],
    sampleData: {
      firstName: "Maria",
      verificationLink: "https://your-domain.com/verify?token=abc123xyz",
      expiryHours: "24"
    }
  },
  
  password_reset: {
    type: "password_reset",
    displayName: "Password Reset",
    description: "Sent when user requests password reset",
    category: "Authentication",
    channel: "email",
    variables: [
      { key: "firstName", name: "First Name", description: "User's first name", example: "John" },
      { key: "resetLink", name: "Reset Link", description: "URL to reset password", example: "https://app.example.com/reset?token=xyz789" },
      { key: "expiryHours", name: "Expiry Hours", description: "Hours until link expires", example: "1" }
    ],
    sampleData: {
      firstName: "John",
      resetLink: "https://your-domain.com/reset?token=xyz789abc",
      expiryHours: "1"
    }
  },
  
  exemption_approved: {
    type: "exemption_approved",
    displayName: "Exemption Approved",
    description: "Sent when exemption request is approved",
    category: "Exemptions",
    channel: "email",
    variables: [
      { key: "firstName", name: "First Name", description: "User's first name", example: "Sarah" },
      { key: "exemptionType", name: "Exemption Type", description: "Name of exemption", example: "Medical Disability" },
      { key: "startDate", name: "Start Date", description: "When exemption begins", example: "January 15, 2025" },
      { key: "endDate", name: "End Date", description: "When exemption expires", example: "July 15, 2025" },
      { key: "durationMonths", name: "Duration (Months)", description: "Length of exemption", example: "6" }
    ],
    sampleData: {
      firstName: "Sarah",
      exemptionType: "Medical Disability",
      startDate: "January 15, 2025",
      endDate: "July 15, 2025",
      durationMonths: "6"
    }
  },
  
  exemption_denied: {
    type: "exemption_denied",
    displayName: "Exemption Denied",
    description: "Sent when exemption request is denied",
    category: "Exemptions",
    channel: "email",
    variables: [
      { key: "firstName", name: "First Name", description: "User's first name", example: "Michael" },
      { key: "exemptionType", name: "Exemption Type", description: "Name of exemption", example: "Caregiver" },
      { key: "denialReason", name: "Denial Reason", description: "Why exemption was denied", example: "Insufficient documentation provided" }
    ],
    sampleData: {
      firstName: "Michael",
      exemptionType: "Caregiver",
      denialReason: "Insufficient documentation provided. Please reapply with medical certification."
    }
  },
  
  exemption_expiring: {
    type: "exemption_expiring",
    displayName: "Exemption Expiring Soon",
    description: "Sent before exemption expires",
    category: "Exemptions",
    channel: "email",
    variables: [
      { key: "firstName", name: "First Name", description: "User's first name", example: "Emily" },
      { key: "exemptionType", name: "Exemption Type", description: "Name of exemption", example: "Student" },
      { key: "expiryDate", name: "Expiry Date", description: "When exemption expires", example: "December 31, 2025" },
      { key: "daysRemaining", name: "Days Remaining", description: "Days until expiry", example: "14" }
    ],
    sampleData: {
      firstName: "Emily",
      exemptionType: "Student",
      expiryDate: "December 31, 2025",
      daysRemaining: "14"
    }
  },
  
  compliance_reminder: {
    type: "compliance_reminder",
    displayName: "Compliance Reminder",
    description: "Sent to remind users of monthly hour requirements",
    category: "Compliance",
    channel: "email",
    variables: [
      { key: "firstName", name: "First Name", description: "User's first name", example: "David" },
      { key: "hoursRemaining", name: "Hours Remaining", description: "Hours still needed this month", example: "15" },
      { key: "requiredHours", name: "Required Hours", description: "Total hours required", example: "80" },
      { key: "currentHours", name: "Current Hours", description: "Hours logged so far", example: "65" },
      { key: "daysRemaining", name: "Days Remaining", description: "Days left in month", example: "7" }
    ],
    sampleData: {
      firstName: "David",
      hoursRemaining: "15",
      requiredHours: "80",
      currentHours: "65",
      daysRemaining: "7"
    }
  },
  
  activity_logged: {
    type: "activity_logged",
    displayName: "Activity Logged",
    description: "Sent when activity is successfully logged",
    category: "Compliance",
    channel: "email",
    variables: [
      { key: "firstName", name: "First Name", description: "User's first name", example: "Jennifer" },
      { key: "activityType", name: "Activity Type", description: "Type of activity", example: "Employment" },
      { key: "hours", name: "Hours", description: "Hours logged", example: "8.5" },
      { key: "date", name: "Date", description: "Activity date", example: "November 18, 2025" },
      { key: "newTotal", name: "New Total", description: "Updated monthly total", example: "42.5" }
    ],
    sampleData: {
      firstName: "Jennifer",
      activityType: "Employment",
      hours: "8.5",
      date: "November 18, 2025",
      newTotal: "42.5"
    }
  },
  
  redetermination_due: {
    type: "redetermination_due",
    displayName: "Redetermination Due",
    description: "Sent when 6-month redetermination is approaching",
    category: "Redetermination",
    channel: "email",
    variables: [
      { key: "firstName", name: "First Name", description: "User's first name", example: "Robert" },
      { key: "dueDate", name: "Due Date", description: "Redetermination deadline", example: "December 15, 2025" },
      { key: "daysRemaining", name: "Days Remaining", description: "Days until deadline", example: "21" },
      { key: "formLink", name: "Form Link", description: "URL to redetermination form", example: "https://app.example.com/redetermination" }
    ],
    sampleData: {
      firstName: "Robert",
      dueDate: "December 15, 2025",
      daysRemaining: "21",
      formLink: "https://your-domain.com/redetermination"
    }
  },
  
  redetermination_approved: {
    type: "redetermination_approved",
    displayName: "Redetermination Approved",
    description: "Sent when redetermination is approved",
    category: "Redetermination",
    channel: "email",
    variables: [
      { key: "firstName", name: "First Name", description: "User's first name", example: "Lisa" },
      { key: "approvalDate", name: "Approval Date", description: "When approved", example: "November 20, 2025" },
      { key: "nextReviewDate", name: "Next Review Date", description: "Next redetermination date", example: "May 20, 2026" }
    ],
    sampleData: {
      firstName: "Lisa",
      approvalDate: "November 20, 2025",
      nextReviewDate: "May 20, 2026"
    }
  },
  
  redetermination_flagged: {
    type: "redetermination_flagged",
    displayName: "Redetermination Flagged",
    description: "Sent when redetermination requires additional review",
    category: "Redetermination",
    channel: "email",
    variables: [
      { key: "firstName", name: "First Name", description: "User's first name", example: "James" },
      { key: "flagReason", name: "Flag Reason", description: "Why flagged for review", example: "Incomplete activity documentation" },
      { key: "contactEmail", name: "Contact Email", description: "Case worker email", example: "caseworker@state.gov" }
    ],
    sampleData: {
      firstName: "James",
      flagReason: "Incomplete activity documentation for September 2025",
      contactEmail: "caseworker@medicaid.ca.gov"
    }
  },
  
  batch_import_complete: {
    type: "batch_import_complete",
    displayName: "Batch Import Complete",
    description: "Sent when batch import finishes successfully",
    category: "Batch",
    channel: "email",
    variables: [
      { key: "adminName", name: "Admin Name", description: "Administrator's name", example: "Admin Johnson" },
      { key: "recordsImported", name: "Records Imported", description: "Number of records imported", example: "156" },
      { key: "fileName", name: "File Name", description: "Name of uploaded file", example: "enrollees_nov_2025.csv" },
      { key: "importDate", name: "Import Date", description: "When import completed", example: "November 20, 2025 at 2:45 PM" }
    ],
    sampleData: {
      adminName: "Admin Johnson",
      recordsImported: "156",
      fileName: "enrollees_nov_2025.csv",
      importDate: "November 20, 2025 at 2:45 PM"
    }
  },
  
  batch_import_failed: {
    type: "batch_import_failed",
    displayName: "Batch Import Failed",
    description: "Sent when batch import encounters errors",
    category: "Batch",
    channel: "email",
    variables: [
      { key: "adminName", name: "Admin Name", description: "Administrator's name", example: "Admin Smith" },
      { key: "fileName", name: "File Name", description: "Name of uploaded file", example: "activities_nov_2025.xlsx" },
      { key: "errorCount", name: "Error Count", description: "Number of errors", example: "23" },
      { key: "errorSummary", name: "Error Summary", description: "Brief error description", example: "Invalid date format in rows 12, 15, 18-34" }
    ],
    sampleData: {
      adminName: "Admin Smith",
      fileName: "activities_nov_2025.xlsx",
      errorCount: "23",
      errorSummary: "Invalid date format in rows 12, 15, 18-34. Expected MM/DD/YYYY."
    }
  },
  
  account_created: {
    type: "account_created",
    displayName: "Account Created (Admin)",
    description: "Sent when admin creates account for enrollee",
    category: "Authentication",
    channel: "email",
    variables: [
      { key: "firstName", name: "First Name", description: "User's first name", example: "Patricia" },
      { key: "username", name: "Username", description: "Login username", example: "patricia.m" },
      { key: "tempPassword", name: "Temporary Password", description: "Initial password", example: "TempPass123!" },
      { key: "loginLink", name: "Login Link", description: "URL to login page", example: "https://app.example.com/login" }
    ],
    sampleData: {
      firstName: "Patricia",
      username: "patricia.m",
      tempPassword: "TempPass123!",
      loginLink: "https://your-domain.com/login"
    }
  },
  
  sms_activity_confirmation: {
    type: "sms_activity_confirmation",
    displayName: "SMS Activity Confirmation",
    description: "Sent via SMS when activity is logged via text",
    category: "SMS",
    channel: "sms",
    variables: [
      { key: "hours", name: "Hours", description: "Hours logged", example: "5.5" },
      { key: "activityType", name: "Activity Type", description: "Type abbreviation", example: "EMP" },
      { key: "date", name: "Date", description: "Activity date", example: "11/20" },
      { key: "newTotal", name: "New Total", description: "Updated monthly hours", example: "38.5" }
    ],
    sampleData: {
      hours: "5.5",
      activityType: "EMP",
      date: "11/20",
      newTotal: "38.5"
    }
  },
  
  sms_compliance_alert: {
    type: "sms_compliance_alert",
    displayName: "SMS Compliance Alert",
    description: "Sent via SMS for urgent compliance reminders",
    category: "SMS",
    channel: "sms",
    variables: [
      { key: "firstName", name: "First Name", description: "User's first name", example: "Tom" },
      { key: "hoursRemaining", name: "Hours Remaining", description: "Hours still needed", example: "22" },
      { key: "daysRemaining", name: "Days Remaining", description: "Days left in month", example: "5" }
    ],
    sampleData: {
      firstName: "Tom",
      hoursRemaining: "22",
      daysRemaining: "5"
    }
  },
  
  sms_exemption_update: {
    type: "sms_exemption_update",
    displayName: "SMS Exemption Update",
    description: "Sent via SMS for exemption status changes",
    category: "SMS",
    channel: "sms",
    variables: [
      { key: "firstName", name: "First Name", description: "User's first name", example: "Amy" },
      { key: "status", name: "Status", description: "Exemption status", example: "APPROVED" },
      { key: "exemptionType", name: "Exemption Type", description: "Type abbreviation", example: "MED" }
    ],
    sampleData: {
      firstName: "Amy",
      status: "APPROVED",
      exemptionType: "MED"
    }
  }
};

// Helper function to get template metadata
export function getTemplateMetadata(type: TemplateType): TemplateMetadata | undefined {
  return TEMPLATE_METADATA[type];
}

// Helper function to get sample data for a template
export function getSampleData(type: TemplateType): Record<string, string | number> {
  const metadata = TEMPLATE_METADATA[type];
  return metadata?.sampleData || {};
}

// Helper function to get all template types by category
export function getTemplatesByCategory(): Record<string, TemplateMetadata[]> {
  const categories: Record<string, TemplateMetadata[]> = {
    Authentication: [],
    Exemptions: [],
    Compliance: [],
    Redetermination: [],
    Batch: [],
    SMS: []
  };
  
  Object.values(TEMPLATE_METADATA).forEach(template => {
    categories[template.category].push(template);
  });
  
  return categories;
}
