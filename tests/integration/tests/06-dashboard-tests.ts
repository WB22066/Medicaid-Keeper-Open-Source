import { logger } from '../test-logger';
import { enrolleeClient, caseManagerClient, stateAdminClient, superAdminClient } from '../api-client';

function getAuthenticatedClient() {
  if (enrolleeClient.getSession().cookie) return enrolleeClient;
  if (superAdminClient.getSession().cookie) return superAdminClient;
  if (stateAdminClient.getSession().cookie) return stateAdminClient;
  if (caseManagerClient.getSession().cookie) return caseManagerClient;
  return null;
}

export async function runDashboardTests() {
  logger.section('DASHBOARD & STATS TESTS');

  const client = getAuthenticatedClient();
  if (!client) {
    logger.warn('No authenticated client available - skipping dashboard tests');
    return;
  }

  await testDashboardStats();
  await testComplianceTimeline();
  await testReportingHours();
  await testAvailableMonths();
  await testMonthlyCompliance();
}

async function testDashboardStats() {
  logger.subsection('Dashboard Statistics');

  const client = getAuthenticatedClient();
  if (!client) return;

  logger.info('Fetching dashboard stats');
  const stats = await client.get('/api/dashboard/stats');
  
  if (stats.status === 200) {
    logger.pass('Get dashboard stats', 'Stats retrieved');
    logger.data('Stats', {
      currentHours: stats.data.currentHours,
      requiredHours: stats.data.requiredHours,
      progressPercent: stats.data.progressPercent,
      complianceStatus: stats.data.complianceStatus,
      daysUntilDeadline: stats.data.daysUntilDeadline,
    });
    
    if (typeof stats.data.requiredHours === 'number') {
      logger.pass('Required hours is numeric', `Value: ${stats.data.requiredHours}`);
    } else {
      logger.fail('Required hours should be numeric', `Got: ${typeof stats.data.requiredHours}`);
    }
  } else {
    logger.fail('Get dashboard stats', stats.data?.message || `Status: ${stats.status}`);
  }
}

async function testComplianceTimeline() {
  logger.subsection('Compliance Timeline');

  const client = getAuthenticatedClient();
  if (!client) return;

  logger.info('Fetching compliance timeline');
  const timeline = await client.get('/api/dashboard/compliance-timeline');
  
  if (timeline.status === 200) {
    logger.pass('Get compliance timeline', 'Timeline retrieved');
    logger.data('Timeline info', {
      hasData: !!timeline.data,
      id: timeline.data.id,
    });
  } else {
    logger.fail('Get compliance timeline', timeline.data?.message || `Status: ${timeline.status}`);
  }
}

async function testReportingHours() {
  logger.subsection('Reporting Hours');

  const client = getAuthenticatedClient();
  if (!client) return;

  logger.info('Fetching user reporting hours');
  const hours = await client.get('/api/user/reporting-hours');
  
  if (hours.status === 200) {
    logger.pass('Get reporting hours', 'Hours retrieved');
    logger.data('Reporting hours', {
      hours: hours.data.hours,
      reason: hours.data.reason,
    });
  } else {
    logger.fail('Get reporting hours', hours.data?.message || `Status: ${hours.status}`);
  }
}

async function testAvailableMonths() {
  logger.subsection('Available Report Months');

  const client = getAuthenticatedClient();
  if (!client) return;

  logger.info('Fetching available months for reports');
  const months = await client.get('/api/reports/available-months');
  
  if (months.status === 200 && Array.isArray(months.data)) {
    logger.pass('Get available months', `Count: ${months.data.length}`);
    
    if (months.data.length > 0) {
      logger.data('Recent months', months.data.slice(0, 3).map((m: any) => ({
        year: m.year,
        month: m.month,
        count: m.count,
      })));
    }
  } else {
    logger.fail('Get available months', months.data?.message || `Status: ${months.status}`);
  }
}

async function testMonthlyCompliance() {
  logger.subsection('Monthly Compliance Data');

  const client = getAuthenticatedClient();
  if (!client) return;

  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth() + 1;

  logger.info(`Fetching last 12 months compliance`);
  const last12 = await client.get('/api/user/months/last-12-months');
  
  if (last12.status === 200 && Array.isArray(last12.data)) {
    logger.pass('Get last 12 months', `Months: ${last12.data.length}`);
    
    const compliantMonths = last12.data.filter((m: any) => m.status === 'Compliant').length;
    const exemptMonths = last12.data.filter((m: any) => m.status === 'Exempt').length;
    const nonCompliantMonths = last12.data.filter((m: any) => 
      m.status === 'Non-Compliant' || m.status === 'Not Compliant'
    ).length;

    logger.data('Compliance breakdown', {
      compliant: compliantMonths,
      exempt: exemptMonths,
      nonCompliant: nonCompliantMonths,
      total: last12.data.length,
    });
  } else {
    logger.fail('Get last 12 months', last12.data?.message || `Status: ${last12.status}`);
  }
}
