import { db } from '../db';
import { sql } from 'drizzle-orm';

export interface MonthlyComplianceStatus {
  year: number;
  month: number;
  color: 'green' | 'yellow' | 'red' | 'blue' | 'white';
  status: string | null;
  reportedHours?: number;
  requiredHours?: number;
  exemptionName?: string | null;
  exemptionEffectiveDate?: string | null;
  exemptionExpirationDate?: string | null;
  tooltip?: string;
  alert_count?: number;
  total_alert_points?: number;
  high_severity_alerts?: number;
  medium_severity_alerts?: number;
  low_severity_alerts?: number;
}

export async function buildMonthlyComplianceStatus(userId: string): Promise<MonthlyComplianceStatus[]> {
  const now = new Date();
  const twelveMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 11, 1);
  
  const complianceData = await db
    .select({
      year: sql<number>`year`,
      month: sql<number>`month`,
      complianceStatus: sql<string>`compliance_status`,
      totalHours: sql<number>`total_hours`,
      requiredHours: sql<number>`required_hours`,
      reason: sql<string | null>`reason`,
      exemptionName: sql<string | null>`exemption_name`,
      exemptionEffectiveDate: sql<string | null>`exemption_effective_date`,
      exemptionExpirationDate: sql<string | null>`exemption_expiration_date`,
      next_redetermination_due: sql<string | null>`next_redetermination_due`,
      last_redetermination_date: sql<string | null>`last_redetermination_date`,
      alert_count: sql<number>`alert_count`,
      total_alert_points: sql<number>`total_alert_points`,
      high_severity_alerts: sql<number>`high_severity_alerts`,
      medium_severity_alerts: sql<number>`medium_severity_alerts`,
      low_severity_alerts: sql<number>`low_severity_alerts`,
    })
    .from(sql`monthly_compliance_history`)
    .where(sql`
      user_id = ${userId}
      AND make_date(year, month, 1) >= ${twelveMonthsAgo.toISOString().split('T')[0]}
      AND make_date(year, month, 1) <= ${now.toISOString().split('T')[0]}
    `)
    .orderBy(sql`year, month`);

  // Alert data now comes from the VIEW (alert_count, total_alert_points, etc.)
  // No need for separate query

  const monthlyStatus: MonthlyComplianceStatus[] = [];

  for (let i = 0; i < 12; i++) {
    const targetDate = new Date(now.getFullYear(), now.getMonth() - (11 - i), 1);
    const targetYear = targetDate.getFullYear();
    const targetMonth = targetDate.getMonth() + 1;

    const monthData = complianceData.find(
      (d: any) => d.year === targetYear && d.month === targetMonth
    );

    if (!monthData) {
      monthlyStatus.push({
        year: targetYear,
        month: targetMonth,
        color: 'white',
        status: 'No Data',
        reportedHours: 0,
        requiredHours: 80,
        tooltip: `${targetDate.toLocaleString('default', { month: 'short' })} ${targetYear}: No data available`,
      });
    } else {
      // Use alert_count from VIEW (no need for separate query)
      const hasAlerts = (monthData.alert_count ?? 0) > 0;

      let color: 'green' | 'yellow' | 'red' | 'blue' | 'white';
      let tooltip = `${targetDate.toLocaleString('default', { month: 'short' })} ${targetYear}: `;

      if (monthData.complianceStatus === 'Compliant') {
        color = hasAlerts ? 'yellow' : 'green';
        tooltip += hasAlerts
          ? `Compliant (${monthData.totalHours}/${monthData.requiredHours} hrs) - Has alerts`
          : `Compliant (${monthData.totalHours}/${monthData.requiredHours} hrs)`;
      } else if (monthData.complianceStatus === 'Non-Compliant') {
        color = 'red';
        tooltip += `Non-Compliant (${monthData.totalHours}/${monthData.requiredHours} hrs)`;
      } else if (
        monthData.complianceStatus === 'Exempt' ||
        monthData.complianceStatus === 'Not Required'
      ) {
        color = 'blue';
        tooltip += monthData.reason || monthData.complianceStatus;
      } else {
        color = 'white';
        tooltip += 'Unknown status';
      }

      monthlyStatus.push({
        year: targetYear,
        month: targetMonth,
        color,
        status: monthData.complianceStatus,
        reportedHours: monthData.totalHours != null ? Number(monthData.totalHours) : 0,
        requiredHours: monthData.requiredHours != null ? Number(monthData.requiredHours) : 80,
        exemptionName: monthData.exemptionName || null,
        exemptionEffectiveDate: monthData.exemptionEffectiveDate || null,
        exemptionExpirationDate: monthData.exemptionExpirationDate || null,
        tooltip,
        alert_count: monthData.alert_count ?? 0,
        total_alert_points: monthData.total_alert_points ?? 0,
        high_severity_alerts: monthData.high_severity_alerts ?? 0,
        medium_severity_alerts: monthData.medium_severity_alerts ?? 0,
        low_severity_alerts: monthData.low_severity_alerts ?? 0,
      });
    }
  }

  return monthlyStatus;
}

export async function buildMonthlyComplianceStatusBatch(
  userIds: string[]
): Promise<Map<string, MonthlyComplianceStatus[]>> {
  if (userIds.length === 0) {
    return new Map();
  }

  const now = new Date();
  const twelveMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 11, 1);
  
  // Format user IDs for PostgreSQL IN clause
  const userIdList = userIds.map(id => `'${id}'`).join(',');
  
  // Fetch all compliance data for all users in one query
  const complianceData = await db
    .select({
      userId: sql<string>`user_id`,
      year: sql<number>`year`,
      month: sql<number>`month`,
      complianceStatus: sql<string>`compliance_status`,
      totalHours: sql<number>`total_hours`,
      requiredHours: sql<number>`required_hours`,
      reason: sql<string | null>`reason`,
      exemptionName: sql<string | null>`exemption_name`,
      exemptionEffectiveDate: sql<string | null>`exemption_effective_date`,
      exemptionExpirationDate: sql<string | null>`exemption_expiration_date`,
      alert_count: sql<number>`alert_count`,
      total_alert_points: sql<number>`total_alert_points`,
      high_severity_alerts: sql<number>`high_severity_alerts`,
      medium_severity_alerts: sql<number>`medium_severity_alerts`,
      low_severity_alerts: sql<number>`low_severity_alerts`,
    })
    .from(sql`monthly_compliance_history`)
    .where(sql.raw(`
      user_id IN (${userIdList})
      AND make_date(year, month, 1) >= '${twelveMonthsAgo.toISOString().split('T')[0]}'
      AND make_date(year, month, 1) <= '${now.toISOString().split('T')[0]}'
    `))
    .orderBy(sql`user_id, year, month`);

  // Alert data now comes from the VIEW (no separate query needed)

  // Group compliance data by user
  const complianceByUser = new Map<string, any[]>();
  complianceData.forEach((row: any) => {
    if (!complianceByUser.has(row.userId)) {
      complianceByUser.set(row.userId, []);
    }
    complianceByUser.get(row.userId)!.push(row);
  });

  // Build monthly status for each user
  const result = new Map<string, MonthlyComplianceStatus[]>();

  userIds.forEach((userId) => {
    const userComplianceData = complianceByUser.get(userId) || [];
    const monthlyStatus: MonthlyComplianceStatus[] = [];

    for (let i = 0; i < 12; i++) {
      const targetDate = new Date(now.getFullYear(), now.getMonth() - (11 - i), 1);
      const targetYear = targetDate.getFullYear();
      const targetMonth = targetDate.getMonth() + 1;

      const monthData = userComplianceData.find(
        (d: any) => d.year === targetYear && d.month === targetMonth
      );

      if (!monthData) {
        monthlyStatus.push({
          year: targetYear,
          month: targetMonth,
          color: 'white',
          status: 'No Data',
          reportedHours: 0,
          requiredHours: 80,
          tooltip: `${targetDate.toLocaleString('default', { month: 'short' })} ${targetYear}: No data available`,
        });
      } else {
        // Use alert_count from VIEW
        const hasAlerts = (monthData.alert_count ?? 0) > 0;

        let color: 'green' | 'yellow' | 'red' | 'blue' | 'white';
        let tooltip = `${targetDate.toLocaleString('default', { month: 'short' })} ${targetYear}: `;

        if (monthData.complianceStatus === 'Compliant') {
          color = hasAlerts ? 'yellow' : 'green';
          tooltip += hasAlerts
            ? `Compliant (${monthData.totalHours}/${monthData.requiredHours} hrs) - Has alerts`
            : `Compliant (${monthData.totalHours}/${monthData.requiredHours} hrs)`;
        } else if (monthData.complianceStatus === 'Non-Compliant') {
          color = 'red';
          tooltip += `Non-Compliant (${monthData.totalHours}/${monthData.requiredHours} hrs)`;
        } else if (
          monthData.complianceStatus === 'Exempt' ||
          monthData.complianceStatus === 'Not Required'
        ) {
          color = 'blue';
          tooltip += monthData.reason || monthData.complianceStatus;
        } else {
          color = 'white';
          tooltip += 'Unknown status';
        }

        monthlyStatus.push({
          year: targetYear,
          month: targetMonth,
          color,
          status: monthData.complianceStatus,
          reportedHours: monthData.totalHours != null ? Number(monthData.totalHours) : 0,
          requiredHours: monthData.requiredHours != null ? Number(monthData.requiredHours) : 80,
          exemptionName: monthData.exemptionName || null,
          exemptionEffectiveDate: monthData.exemptionEffectiveDate || null,
          exemptionExpirationDate: monthData.exemptionExpirationDate || null,
          tooltip,
          alert_count: monthData.alert_count ?? 0,
          total_alert_points: monthData.total_alert_points ?? 0,
          high_severity_alerts: monthData.high_severity_alerts ?? 0,
          medium_severity_alerts: monthData.medium_severity_alerts ?? 0,
          low_severity_alerts: monthData.low_severity_alerts ?? 0,
        });
      }
    }

    result.set(userId, monthlyStatus);
  });

  return result;
}
