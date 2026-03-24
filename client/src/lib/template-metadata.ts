// UI metadata for notification templates
// Note: Variables are auto-extracted from database, this only provides UI hints

export interface VariableMetadata {
  description: string;
  example: string;
}

export interface TemplateMetadataItem {
  name: string;
  description: string;
  category: 'account' | 'activity' | 'exemption' | 'redetermination' | 'system';
  variables: Record<string, VariableMetadata>;
}

export const TEMPLATE_METADATA: Record<string, TemplateMetadataItem> = {
  email_verification: {
    name: 'Email Verification',
    description: 'Sent when a user registers and needs to verify their email address',
    category: 'account',
    variables: {
      firstName: { description: 'User first name', example: 'John' },
      verificationLink: { description: 'Email verification URL', example: 'https://your-domain.com/verify?token=abc123' },
      expiryHours: { description: 'Hours until link expires', example: '24' },
    },
  },
  password_reset: {
    name: 'Password Reset',
    description: 'Sent when a user requests to reset their password',
    category: 'account',
    variables: {
      firstName: { description: 'User first name', example: 'John' },
      resetLink: { description: 'Password reset URL', example: 'https://your-domain.com/reset-password?token=xyz789' },
      expiryHours: { description: 'Hours until link expires', example: '1' },
    },
  },
  welcome: {
    name: 'Welcome Message',
    description: 'Sent after a user successfully verifies their email',
    category: 'account',
    variables: {
      firstName: { description: 'User first name', example: 'John' },
      lastName: { description: 'User last name', example: 'Doe' },
      email: { description: 'User email address', example: 'john.doe@example.com' },
      dashboardLink: { description: 'Dashboard URL', example: 'https://your-domain.com/dashboard' },
    },
  },
  account_locked: {
    name: 'Account Locked',
    description: 'Sent when an account is locked due to security concerns',
    category: 'account',
    variables: {
      firstName: { description: 'User first name', example: 'John' },
      lastName: { description: 'User last name', example: 'Doe' },
      email: { description: 'User email address', example: 'john.doe@example.com' },
      lockReason: { description: 'Reason for account lock', example: 'Multiple failed login attempts' },
      supportEmail: { description: 'Support contact email', example: 'support@example.com' },
    },
  },
  activity_logged: {
    name: 'Activity Logged Confirmation',
    description: 'Confirms that an activity was successfully logged',
    category: 'activity',
    variables: {
      firstName: { description: 'User first name', example: 'John' },
      activityType: { description: 'Type of activity', example: 'Job Search' },
      date: { description: 'Date of activity', example: 'November 20, 2025' },
      hours: { description: 'Hours logged', example: '2.5' },
      newTotal: { description: 'New total hours for month', example: '45.5' },
    },
  },
  activity_reminder: {
    name: 'Activity Reminder',
    description: 'Reminds users to log their activities',
    category: 'activity',
    variables: {
      firstName: { description: 'User first name', example: 'John' },
      hoursRequired: { description: 'Monthly hours required', example: '80' },
      hoursLogged: { description: 'Hours logged so far', example: '45' },
      hoursRemaining: { description: 'Hours remaining', example: '35' },
      daysLeft: { description: 'Days left in month', example: '10' },
      dashboardLink: { description: 'Dashboard URL', example: 'https://your-domain.com/dashboard' },
    },
  },
  compliance_alert: {
    name: 'Compliance Alert',
    description: 'Alerts users when compliance issues are detected',
    category: 'activity',
    variables: {
      firstName: { description: 'User first name', example: 'John' },
      alertType: { description: 'Type of alert', example: 'Duplicate Activity Detected' },
      alertDescription: { description: 'Alert details', example: 'Two identical job searches logged on the same day' },
      monthYear: { description: 'Month and year', example: 'November 2025' },
      dashboardLink: { description: 'Dashboard URL', example: 'https://your-domain.com/dashboard' },
    },
  },
  monthly_report: {
    name: 'Monthly Activity Report',
    description: 'Monthly summary of logged activities and compliance status',
    category: 'activity',
    variables: {
      firstName: { description: 'User first name', example: 'John' },
      monthYear: { description: 'Month and year', example: 'November 2025' },
      hoursRequired: { description: 'Hours required', example: '80' },
      hoursLogged: { description: 'Hours logged', example: '85' },
      complianceStatus: { description: 'Compliance status', example: 'Compliant' },
      dashboardLink: { description: 'Dashboard URL', example: 'https://your-domain.com/dashboard' },
    },
  },
  exemption_approved: {
    name: 'Exemption Approved',
    description: 'Notifies users when their exemption request is approved',
    category: 'exemption',
    variables: {
      firstName: { description: 'User first name', example: 'John' },
      exemptionType: { description: 'Type of exemption', example: 'Medical Condition' },
      startDate: { description: 'Exemption start date', example: 'December 1, 2025' },
      endDate: { description: 'Exemption end date', example: 'February 28, 2026' },
      durationMonths: { description: 'Duration in months', example: '3' },
    },
  },
  exemption_denied: {
    name: 'Exemption Denied',
    description: 'Notifies users when their exemption request is denied',
    category: 'exemption',
    variables: {
      firstName: { description: 'User first name', example: 'John' },
      exemptionType: { description: 'Type of exemption', example: 'Medical Condition' },
      denialReason: { description: 'Reason for denial', example: 'Insufficient documentation provided' },
    },
  },
  exemption_expiring: {
    name: 'Exemption Expiring Soon',
    description: 'Reminds users when their exemption is about to expire',
    category: 'exemption',
    variables: {
      firstName: { description: 'User first name', example: 'John' },
      exemptionType: { description: 'Type of exemption', example: 'Medical Condition' },
      expiryDate: { description: 'Expiration date', example: 'December 15, 2025' },
      daysRemaining: { description: 'Days until expiration', example: '7' },
    },
  },
  exemption_renewed: {
    name: 'Exemption Renewed',
    description: 'Confirms exemption renewal',
    category: 'exemption',
    variables: {
      firstName: { description: 'User first name', example: 'John' },
      exemptionType: { description: 'Type of exemption', example: 'Medical Condition' },
      newStartDate: { description: 'New start date', example: 'December 16, 2025' },
      newEndDate: { description: 'New end date', example: 'June 15, 2026' },
    },
  },
  redetermination_due: {
    name: 'Redetermination Due',
    description: 'Notifies users of upcoming eligibility redetermination',
    category: 'redetermination',
    variables: {
      firstName: { description: 'User first name', example: 'John' },
      dueDate: { description: 'Redetermination due date', example: 'January 15, 2026' },
      daysRemaining: { description: 'Days until due date', example: '14' },
      formLink: { description: 'Submission URL', example: 'https://your-domain.com/redetermination' },
    },
  },
  redetermination_approved: {
    name: 'Redetermination Approved',
    description: 'Confirms successful redetermination',
    category: 'redetermination',
    variables: {
      firstName: { description: 'User first name', example: 'John' },
      approvalDate: { description: 'Approval date', example: 'December 20, 2025' },
      nextReviewDate: { description: 'Next review date', example: 'July 15, 2026' },
    },
  },
  redetermination_flagged: {
    name: 'Redetermination Flagged',
    description: 'Alerts users when redetermination requires additional review',
    category: 'redetermination',
    variables: {
      firstName: { description: 'User first name', example: 'John' },
      flagReason: { description: 'Reason for flag', example: 'Incomplete documentation' },
      contactEmail: { description: 'Support contact email', example: 'support@example.com' },
    },
  },
  account_created: {
    name: 'Account Created',
    description: 'Sent when an admin creates an account for a user',
    category: 'account',
    variables: {
      firstName: { description: 'User first name', example: 'John' },
      username: { description: 'Username for login', example: 'john.doe@example.com' },
      tempPassword: { description: 'Temporary password', example: 'TempPass123!' },
      loginLink: { description: 'Login URL', example: 'https://your-domain.com/login' },
    },
  },
  batch_import_complete: {
    name: 'Batch Import Complete',
    description: 'Notifies admin when batch import completes successfully',
    category: 'system',
    variables: {
      adminName: { description: 'Admin name', example: 'Jane Smith' },
      fileName: { description: 'Uploaded file name', example: 'enrollees_nov_2025.csv' },
      recordsImported: { description: 'Number of records imported', example: '150' },
      importDate: { description: 'Import completion date', example: 'November 20, 2025' },
    },
  },
  batch_import_failed: {
    name: 'Batch Import Failed',
    description: 'Notifies admin when batch import fails',
    category: 'system',
    variables: {
      adminName: { description: 'Admin name', example: 'Jane Smith' },
      fileName: { description: 'Uploaded file name', example: 'enrollees_nov_2025.csv' },
      errorCount: { description: 'Number of errors', example: '15' },
      errorSummary: { description: 'Summary of errors', example: 'Missing required fields: medicaidId, state' },
    },
  },
};
