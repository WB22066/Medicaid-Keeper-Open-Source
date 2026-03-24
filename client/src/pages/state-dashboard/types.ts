import type { UserExemptionHistory } from "@shared/schema";

export interface ActivityAttachment {
  id: string;
  originalName: string;
  fileSize: number;
  fileType: string;
  uploadedAt: string;
}

export interface MonthlyRecord {
  year: number;
  month: number;
  complianceStatus: string;
  reportedHours: number | null;
  requiredHours: number | null;
  exemptionName?: string | null;
  exemptionEffectiveDate?: string | null;
  exemptionExpirationDate?: string | null;
  reason?: string | null;
  activityCount?: number | null;
  daysInMonth?: number | null;
  exemptDays?: number | null;
  eligibleDays?: number | null;
  baseRequiredHours?: number | null;
}

export interface Enrollee {
  id: string;
  username?: string;
  firstName: string;
  lastName: string;
  email: string;
  medicaidState: string;
  medicaidId?: string;
  // Single month view fields
  currentMonthHours?: number;
  complianceStatus?: string;
  reportedHours?: number | null;
  requiredHours?: number | null;
  exemptionName?: string | null;
  reason?: string | null;
  daysInMonth?: number | null;
  exemptDays?: number | null;
  eligibleDays?: number | null;
  baseRequiredHours?: number | null;
  // Multi-month view fields (lazy loaded)
  months?: MonthlyRecord[];
  totalMonths?: number;
  compliantMonths?: number;
  // Alert fields
  alertCount?: number;
  // Redetermination fields
  nextRedeterminationDue?: string | null;
  lastRedeterminationDate?: string | null;
}

// Extended type for state dashboard exemptions with joined user data
export type StateExemption = UserExemptionHistory & {
  username?: string;
  firstName?: string; 
  lastName?: string;
  medicaidExemptionName?: string;
  userState?: string;
  abbreviation?: string;
  description?: string;
  startDate?: string;
  endDate?: string;
  duration?: string;
  approvedStartDate?: string;
  defaultDurationMonths?: number;
  minDurationMonths?: number;
  maxDurationMonths?: number;
  allowsPermanent?: boolean;
  userBirthdate?: string;
};

export type SortField = 'requestDate' | 'status' | 'username' | 'medicaidExemptionName';
export type SortDirection = 'asc' | 'desc';
export type EnrolleeSortField = 'enrollee' | 'medicaidId' | 'state' | 'status' | 'hours' | 'exemptions' | 'alertCount';

export interface CaseWorker {
  id: string;
  userId: string;
  exemptionFilters: string[];
  invitationToken?: string | null;
  invitationStatus: 'pending' | 'accepted';
  invitedBy?: string | null;
  invitedAt?: string | null;
  isActive: boolean;
  lastLogin?: string | null;
  email?: string;
  firstName?: string;
  lastName?: string;
  role?: string;
  enrolleeCount?: number;
}
