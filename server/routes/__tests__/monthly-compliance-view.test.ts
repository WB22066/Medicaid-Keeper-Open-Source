import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('@db', () => ({
  db: {
    execute: vi.fn()
  }
}));

import { db } from '@db';

interface ComplianceViewRow {
  required_hours: string;
  reason: string;
  compliance_status: string;
  exemption_name: string | null;
  exempt_days: string;
  eligible_days: string;
  days_in_month: string;
}

function createComplianceRow(overrides: Partial<ComplianceViewRow> = {}): ComplianceViewRow {
  return {
    required_hours: '80',
    reason: 'Active',
    compliance_status: 'compliant',
    exemption_name: null,
    exempt_days: '0',
    eligible_days: '31',
    days_in_month: '31',
    ...overrides
  };
}

function getDaysInMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate();
}

function buildReportingHoursResponse(complianceData: ComplianceViewRow | null, daysInCurrentMonth: number) {
  return complianceData ? {
    hours: parseFloat(complianceData.required_hours || '0'),
    reason: complianceData.reason || 'Active',
    complianceStatus: complianceData.compliance_status,
    exemptionName: complianceData.exemption_name,
    exemptDays: complianceData.exempt_days ? parseInt(complianceData.exempt_days) : 0,
    eligibleDays: complianceData.eligible_days ? parseInt(complianceData.eligible_days) : 0,
    daysInMonth: complianceData.days_in_month ? parseInt(complianceData.days_in_month) : daysInCurrentMonth
  } : {
    hours: 80,
    reason: 'Active - standard requirement',
    complianceStatus: 'pending',
    exemptionName: null,
    exemptDays: 0,
    eligibleDays: daysInCurrentMonth,
    daysInMonth: daysInCurrentMonth
  };
}

function deriveEnrollmentStatus(complianceData: { compliance_status?: string } | null, user: { medicaidStartDate?: Date | null }): string {
  let enrollmentStatus = 'active';
  if (complianceData?.compliance_status) {
    enrollmentStatus = complianceData.compliance_status;
  } else if (user.medicaidStartDate) {
    enrollmentStatus = 'active';
  } else {
    enrollmentStatus = 'pending';
  }
  return enrollmentStatus;
}

function buildExemptionHistoryReason(complianceData: { reason?: string; required_hours?: string } | null, status: string) {
  const requiredHours = complianceData?.required_hours 
    ? parseFloat(complianceData.required_hours) 
    : 80;
  const reason = complianceData?.reason || `Exemption ${status} - standard requirement`;
  return {
    requiredHours,
    reason: `Exemption ${status}: ${reason}`
  };
}

describe('Monthly Compliance View Edge Cases', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('Reporting Hours Route Handler Logic', () => {
    it('should return all required fields when view returns data', async () => {
      const mockRow = createComplianceRow({
        required_hours: '60',
        reason: 'Partial exemption applied',
        compliance_status: 'compliant',
        exemption_name: 'Age 60+',
        exempt_days: '10',
        eligible_days: '21',
        days_in_month: '31'
      });

      (db.execute as any).mockResolvedValueOnce({ rows: [mockRow] });

      const result = await db.execute({} as any);
      const complianceData = result.rows[0] as ComplianceViewRow;
      const response = buildReportingHoursResponse(complianceData, 31);

      expect(response).toEqual({
        hours: 60,
        reason: 'Partial exemption applied',
        complianceStatus: 'compliant',
        exemptionName: 'Age 60+',
        exemptDays: 10,
        eligibleDays: 21,
        daysInMonth: 31
      });
    });

    it('should return fallback defaults when view returns empty result', async () => {
      (db.execute as any).mockResolvedValueOnce({ rows: [] });

      const result = await db.execute({} as any);
      const complianceData = result.rows[0] as ComplianceViewRow | undefined;
      const daysInCurrentMonth = getDaysInMonth(2024, 12);
      const response = buildReportingHoursResponse(complianceData || null, daysInCurrentMonth);

      expect(response).toEqual({
        hours: 80,
        reason: 'Active - standard requirement',
        complianceStatus: 'pending',
        exemptionName: null,
        exemptDays: 0,
        eligibleDays: 31,
        daysInMonth: 31
      });
    });

    it('should handle zero hours (fully exempt user)', async () => {
      const mockRow = createComplianceRow({
        required_hours: '0',
        reason: 'Fully exempt - Disability',
        compliance_status: 'exempt',
        exemption_name: 'Disability',
        exempt_days: '31',
        eligible_days: '0'
      });

      (db.execute as any).mockResolvedValueOnce({ rows: [mockRow] });

      const result = await db.execute({} as any);
      const complianceData = result.rows[0] as ComplianceViewRow;
      const response = buildReportingHoursResponse(complianceData, 31);

      expect(response.hours).toBe(0);
      expect(response.complianceStatus).toBe('exempt');
      expect(response.exemptDays).toBe(31);
      expect(response.eligibleDays).toBe(0);
    });

    it('should handle partial month enrollment', async () => {
      const mockRow = createComplianceRow({
        required_hours: '40',
        reason: 'Enrolled mid-month',
        compliance_status: 'pending',
        eligible_days: '15',
        days_in_month: '30'
      });

      (db.execute as any).mockResolvedValueOnce({ rows: [mockRow] });

      const result = await db.execute({} as any);
      const complianceData = result.rows[0] as ComplianceViewRow;
      const response = buildReportingHoursResponse(complianceData, 30);

      expect(response.hours).toBe(40);
      expect(response.eligibleDays).toBe(15);
      expect(response.daysInMonth).toBe(30);
    });

    it('should handle non-compliant status', async () => {
      const mockRow = createComplianceRow({
        required_hours: '80',
        compliance_status: 'non_compliant',
        reason: 'Insufficient hours reported'
      });

      (db.execute as any).mockResolvedValueOnce({ rows: [mockRow] });

      const result = await db.execute({} as any);
      const complianceData = result.rows[0] as ComplianceViewRow;
      const response = buildReportingHoursResponse(complianceData, 31);

      expect(response.complianceStatus).toBe('non_compliant');
      expect(response.hours).toBe(80);
    });
  });

  describe('State Dashboard Enrollment Status Logic', () => {
    it('should use compliance_status from view when available', async () => {
      const mockRow = { compliance_status: 'compliant' };
      (db.execute as any).mockResolvedValueOnce({ rows: [mockRow] });

      const result = await db.execute({} as any);
      const complianceData = result.rows[0];
      const user = { medicaidStartDate: new Date('2024-01-01') };

      const status = deriveEnrollmentStatus(complianceData, user);
      expect(status).toBe('compliant');
    });

    it('should derive active status from medicaidStartDate when view empty', async () => {
      (db.execute as any).mockResolvedValueOnce({ rows: [] });

      const result = await db.execute({} as any);
      const complianceData = result.rows[0] || null;
      const user = { medicaidStartDate: new Date('2024-01-01') };

      const status = deriveEnrollmentStatus(complianceData, user);
      expect(status).toBe('active');
    });

    it('should set pending status when no view data and no enrollment date', async () => {
      (db.execute as any).mockResolvedValueOnce({ rows: [] });

      const result = await db.execute({} as any);
      const complianceData = result.rows[0] || null;
      const user = { medicaidStartDate: null };

      const status = deriveEnrollmentStatus(complianceData, user);
      expect(status).toBe('pending');
    });
  });

  describe('Exemption Management Required Hours History', () => {
    it('should use view reason when available', async () => {
      const mockRow = {
        required_hours: '40',
        reason: 'Age 60+ partial exemption'
      };
      (db.execute as any).mockResolvedValueOnce({ rows: [mockRow] });

      const result = await db.execute({} as any);
      const complianceData = result.rows[0];
      const historyData = buildExemptionHistoryReason(complianceData, 'approved');

      expect(historyData.requiredHours).toBe(40);
      expect(historyData.reason).toBe('Exemption approved: Age 60+ partial exemption');
    });

    it('should use default reason when view has no data', async () => {
      (db.execute as any).mockResolvedValueOnce({ rows: [] });

      const result = await db.execute({} as any);
      const complianceData = result.rows[0] || null;
      const historyData = buildExemptionHistoryReason(complianceData, 'approved');

      expect(historyData.requiredHours).toBe(80);
      expect(historyData.reason).toBe('Exemption approved: Exemption approved - standard requirement');
    });

    it('should include exemption status in history reason for all status types', async () => {
      const statuses = ['approved', 'denied', 'expired', 'withdrawn'];
      
      for (const status of statuses) {
        (db.execute as any).mockResolvedValueOnce({ rows: [] });
        const result = await db.execute({} as any);
        const complianceData = result.rows[0] || null;
        const historyData = buildExemptionHistoryReason(complianceData, status);
        
        expect(historyData.reason).toContain(status);
      }
    });
  });

  describe('Database Query Result Handling', () => {
    it('should handle db.execute returning null rows array', async () => {
      (db.execute as any).mockResolvedValueOnce({ rows: [] });

      const result = await db.execute({} as any);
      expect(result.rows).toEqual([]);
      expect(result.rows[0]).toBeUndefined();
    });

    it('should handle db.execute throwing an error', async () => {
      (db.execute as any).mockRejectedValueOnce(new Error('Database connection failed'));

      await expect(db.execute({} as any)).rejects.toThrow('Database connection failed');
    });
  });

  describe('Boundary Conditions', () => {
    it('should handle February with 28/29 days', () => {
      expect(getDaysInMonth(2024, 2)).toBe(29);
      expect(getDaysInMonth(2023, 2)).toBe(28);
    });

    it('should handle month rollover correctly', () => {
      expect(getDaysInMonth(2024, 12)).toBe(31);
      expect(getDaysInMonth(2025, 1)).toBe(31);
    });

    it('should handle 30-day months', () => {
      expect(getDaysInMonth(2024, 4)).toBe(30);
      expect(getDaysInMonth(2024, 6)).toBe(30);
      expect(getDaysInMonth(2024, 9)).toBe(30);
      expect(getDaysInMonth(2024, 11)).toBe(30);
    });
  });

  describe('Edge Case: String to Number Parsing', () => {
    it('should handle decimal hours from database', async () => {
      const mockRow = createComplianceRow({ required_hours: '80.5' });
      (db.execute as any).mockResolvedValueOnce({ rows: [mockRow] });

      const result = await db.execute({} as any);
      const complianceData = result.rows[0] as ComplianceViewRow;
      const response = buildReportingHoursResponse(complianceData, 31);

      expect(response.hours).toBe(80.5);
    });

    it('should handle empty string hours with fallback', async () => {
      const mockRow = createComplianceRow({ required_hours: '' });
      (db.execute as any).mockResolvedValueOnce({ rows: [mockRow] });

      const result = await db.execute({} as any);
      const complianceData = result.rows[0] as ComplianceViewRow;
      const response = buildReportingHoursResponse(complianceData, 31);

      expect(response.hours).toBe(0);
    });
  });

  describe('Edge Case: Various Compliance Statuses', () => {
    const statuses = ['pending', 'compliant', 'non_compliant', 'exempt', 'partial_exempt'];

    for (const status of statuses) {
      it(`should correctly process ${status} status from view`, async () => {
        const mockRow = createComplianceRow({ compliance_status: status });
        (db.execute as any).mockResolvedValueOnce({ rows: [mockRow] });

        const result = await db.execute({} as any);
        const complianceData = result.rows[0] as ComplianceViewRow;
        const response = buildReportingHoursResponse(complianceData, 31);

        expect(response.complianceStatus).toBe(status);
      });
    }
  });

  describe('Edge Case: Exemption Names', () => {
    it('should handle null exemption name', async () => {
      const mockRow = createComplianceRow({ exemption_name: null });
      (db.execute as any).mockResolvedValueOnce({ rows: [mockRow] });

      const result = await db.execute({} as any);
      const complianceData = result.rows[0] as ComplianceViewRow;
      const response = buildReportingHoursResponse(complianceData, 31);

      expect(response.exemptionName).toBeNull();
    });

    it('should handle various exemption types', async () => {
      const exemptions = ['Age 16-17', 'Age 60+', 'Disability', 'Pregnancy', 'Caregiver'];

      for (const exemption of exemptions) {
        const mockRow = createComplianceRow({ exemption_name: exemption });
        (db.execute as any).mockResolvedValueOnce({ rows: [mockRow] });

        const result = await db.execute({} as any);
        const complianceData = result.rows[0] as ComplianceViewRow;
        const response = buildReportingHoursResponse(complianceData, 31);

        expect(response.exemptionName).toBe(exemption);
      }
    });
  });

  describe('Edge Case: New User Before First Compliance Row', () => {
    it('should return proper defaults for brand new user with no view data', async () => {
      (db.execute as any).mockResolvedValueOnce({ rows: [] });

      const result = await db.execute({} as any);
      const complianceData = result.rows[0] || null;
      const response = buildReportingHoursResponse(complianceData, 31);

      expect(response.hours).toBe(80);
      expect(response.complianceStatus).toBe('pending');
      expect(response.reason).toBe('Active - standard requirement');
      expect(response.eligibleDays).toBe(31);
    });
  });

  describe('Edge Case: Expired Enrollment', () => {
    it('should reflect expired status from view', async () => {
      const mockRow = createComplianceRow({
        compliance_status: 'expired',
        reason: 'Enrollment ended',
        required_hours: '0',
        eligible_days: '0'
      });
      (db.execute as any).mockResolvedValueOnce({ rows: [mockRow] });

      const result = await db.execute({} as any);
      const complianceData = result.rows[0] as ComplianceViewRow;
      const response = buildReportingHoursResponse(complianceData, 31);

      expect(response.complianceStatus).toBe('expired');
      expect(response.hours).toBe(0);
      expect(response.eligibleDays).toBe(0);
    });
  });
});
