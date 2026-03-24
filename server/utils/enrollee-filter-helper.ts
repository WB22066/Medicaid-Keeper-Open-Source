import { sql, type SQL } from "drizzle-orm";

/**
 * Parses date range string into array of {year, month} tuples
 */
export function parseDateRange(dateRange: string | undefined): Array<{ year: number; month: number }> {
  const now = new Date();
  let monthsToCheck: Array<{ year: number; month: number }> = [];

  if (dateRange === "lastMonth") {
    const lastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    monthsToCheck = [{ year: lastMonth.getFullYear(), month: lastMonth.getMonth() + 1 }];
  } else if (dateRange === "last3Months") {
    for (let i = 0; i < 3; i++) {
      const targetDate = new Date(now.getFullYear(), now.getMonth() - i, 1);
      monthsToCheck.push({ year: targetDate.getFullYear(), month: targetDate.getMonth() + 1 });
    }
  } else if (dateRange === "last6Months") {
    for (let i = 0; i < 6; i++) {
      const targetDate = new Date(now.getFullYear(), now.getMonth() - i, 1);
      monthsToCheck.push({ year: targetDate.getFullYear(), month: targetDate.getMonth() + 1 });
    }
  } else if (dateRange === "last12Months") {
    for (let i = 0; i < 12; i++) {
      const targetDate = new Date(now.getFullYear(), now.getMonth() - i, 1);
      monthsToCheck.push({ year: targetDate.getFullYear(), month: targetDate.getMonth() + 1 });
    }
  } else if (dateRange && (dateRange as string).match(/^\d{4}-\d{2}$/)) {
    const [yearStr, monthStr] = (dateRange as string).split("-");
    monthsToCheck = [{ year: parseInt(yearStr), month: parseInt(monthStr) }];
  } else {
    monthsToCheck = [{ year: now.getFullYear(), month: now.getMonth() + 1 }];
  }

  return monthsToCheck;
}

/**
 * Builds compliance status filter condition using monthly_compliance_history VIEW
 * Returns SQL condition or undefined if no status filtering needed
 */
export function buildStatusFilterCondition(
  status: string | undefined,
  monthsToCheck: Array<{ year: number; month: number }>
): SQL | undefined {
  if (!status || status === "all") {
    return undefined;
  }

  const statusLower = (status as string).toLowerCase();

  const monthConditions = monthsToCheck.map(({ year, month }) => {
    if (statusLower === "compliant") {
      return sql`EXISTS (
        SELECT 1 FROM monthly_compliance_history mch
        WHERE mch.user_id = u.id
          AND mch.year = ${year}
          AND mch.month = ${month}
          AND (mch.compliance_status IN ('Compliant', 'Exempt'))
      )`;
    } else if (statusLower === "non-compliant") {
      return sql`EXISTS (
        SELECT 1 FROM monthly_compliance_history mch
        WHERE mch.user_id = u.id
          AND mch.year = ${year}
          AND mch.month = ${month}
          AND mch.compliance_status = 'Non-Compliant'
      )`;
    } else if (statusLower === "exempt") {
      return sql`EXISTS (
        SELECT 1 FROM monthly_compliance_history mch
        WHERE mch.user_id = u.id
          AND mch.year = ${year}
          AND mch.month = ${month}
          AND mch.compliance_status = 'Exempt'
      )`;
    } else if (statusLower === "alerts") {
      return sql`EXISTS (
        SELECT 1 FROM monthly_compliance_history mch
        WHERE mch.user_id = u.id
          AND mch.year = ${year}
          AND mch.month = ${month}
          AND mch.alert_count > 0
      )`;
    }
    return sql`TRUE`;
  });

  if (monthConditions.length > 0) {
    return sql`(${sql.join(monthConditions, sql` OR `)})`;
  }

  return undefined;
}

/**
 * Builds ORDER BY clause based on sortBy parameter
 */
export function buildOrderByClause(sortBy: string | undefined): SQL {
  switch (sortBy) {
    case "email":
      return sql`u.email, u.last_name, u.first_name`;
    case "username":
      return sql`u.username, u.last_name, u.first_name`;
    case "medicaidId":
      return sql`u.medicaid_id, u.last_name, u.first_name`;
    case "name":
    default:
      return sql`u.last_name, u.first_name`;
  }
}
