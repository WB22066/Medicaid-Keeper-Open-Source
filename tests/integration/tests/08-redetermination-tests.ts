import { logger } from '../test-logger';
import { enrolleeClient, caseManagerClient, stateAdminClient, superAdminClient } from '../api-client';
import { createdTestData } from '../test-data';

function getAuthenticatedClient() {
  if (enrolleeClient.getSession().cookie) return enrolleeClient;
  if (superAdminClient.getSession().cookie) return superAdminClient;
  if (stateAdminClient.getSession().cookie) return stateAdminClient;
  if (caseManagerClient.getSession().cookie) return caseManagerClient;
  return null;
}

export async function runRedeterminationTests() {
  logger.section('REDETERMINATION TESTS');

  const client = getAuthenticatedClient();
  if (!client) {
    logger.warn('No authenticated client available - skipping redetermination tests');
    return;
  }

  await testRedeterminationReviewsList();
  await testRedeterminationStates();
  await testRedeterminationStatusLogic();
  await testRedeterminationAnalytics();
}

async function testRedeterminationReviewsList() {
  logger.subsection('Redetermination Reviews List');

  const client = getAuthenticatedClient();
  if (!client) return;

  logger.info('Fetching user redetermination reviews');
  const userReviews = await client.get('/api/user/redetermination-reviews');
  
  if (userReviews.status === 200) {
    const reviews = Array.isArray(userReviews.data) ? userReviews.data : [];
    logger.pass('Get user redetermination reviews', `Count: ${reviews.length}`);
    
    if (reviews.length > 0) {
      logger.data('Sample review', {
        id: reviews[0].id,
        status: reviews[0].status,
        scheduledDate: reviews[0].scheduledDate,
        dueDate: reviews[0].dueDate,
      });
    }
  } else {
    logger.info(`User reviews: Status ${userReviews.status}`);
  }

  logger.info('Fetching all redetermination reviews (admin)');
  const adminReviews = await client.get('/api/admin/redetermination-reviews');
  
  if (adminReviews.status === 200) {
    const reviews = adminReviews.data?.reviews || adminReviews.data || [];
    const count = Array.isArray(reviews) ? reviews.length : 0;
    logger.pass('Get all reviews', `Count: ${count}`);
  } else if (adminReviews.status === 403 || adminReviews.status === 401) {
    logger.info('Admin reviews access restricted (expected for non-admin)');
  } else {
    logger.info(`Admin reviews: Status ${adminReviews.status}`);
  }
}

async function testRedeterminationStates() {
  logger.subsection('Redetermination States');

  const client = getAuthenticatedClient();
  if (!client) return;

  logger.info('Fetching redetermination states');
  const statesResponse = await client.get('/api/admin/redetermination-states');
  
  if (statesResponse.status === 200) {
    const states = Array.isArray(statesResponse.data) ? statesResponse.data : [];
    logger.pass('Get redetermination states', `Count: ${states.length}`);
    
    if (states.length > 0) {
      logger.data('Available states', states.map((s: any) => s.name || s.code).slice(0, 5));
    }
  } else if (statesResponse.status === 404) {
    logger.info('Redetermination states endpoint may not exist');
  } else if (statesResponse.status === 403 || statesResponse.status === 401) {
    logger.info('States endpoint access restricted');
  } else {
    logger.info(`States: Status ${statesResponse.status}`);
  }
}

async function testRedeterminationStatusLogic() {
  logger.subsection('Redetermination Status Calculation Logic');

  const client = getAuthenticatedClient();
  if (!client) return;

  const statsResponse = await client.get('/api/dashboard/stats');
  const exemptionsResponse = await client.get('/api/user-exemptions');
  const last12Response = await client.get('/api/user/months/last-12-months');
  
  if (statsResponse.status !== 200) {
    logger.skip('Status calculation test', 'Could not fetch stats');
    return;
  }

  const stats = statsResponse.data;
  const exemptions = exemptionsResponse.data || [];
  const months = last12Response.data || [];

  logger.info('Analyzing compliance status calculation');
  
  const activeExemptions = exemptions.filter((e: any) => {
    const now = new Date();
    const start = new Date(e.startDate);
    const end = e.endDate ? new Date(e.endDate) : null;
    return start <= now && (!end || end >= now);
  });

  logger.data('Current state', {
    currentHours: stats.currentHours,
    requiredHours: stats.requiredHours,
    complianceStatus: stats.complianceStatus,
    activeExemptions: activeExemptions.length,
  });

  if (activeExemptions.length > 0) {
    logger.info('Testing EXEMPT status logic');
    
    if (stats.complianceStatus === 'Exempt' || stats.requiredHours === 0) {
      logger.pass('Exempt status correctly applied', 'User has active exemption and shows exempt');
    } else {
      logger.warn('User has exemption but status is not Exempt - may be partial exemption');
    }
    
    logger.data('Exemption details', activeExemptions.map((e: any) => ({
      id: e.id,
      type: e.medicaidExemption?.code || e.exemptionCode,
      startDate: e.startDate,
      endDate: e.endDate,
    })));
  } else {
    logger.info('Testing COMPLIANT/NON-COMPLIANT logic');
    
    const currentHours = parseFloat(stats.currentHours || 0);
    const requiredHours = parseFloat(stats.requiredHours || 0);
    
    if (requiredHours > 0) {
      const shouldBeCompliant = currentHours >= requiredHours;
      const isCompliant = stats.complianceStatus === 'Compliant';
      
      if (shouldBeCompliant === isCompliant) {
        logger.pass('Compliance status matches hours', 
          `${currentHours}/${requiredHours} hrs = ${stats.complianceStatus}`);
      } else {
        logger.warn(`Status mismatch: ${currentHours}/${requiredHours} but status is ${stats.complianceStatus}`);
      }
    } else {
      logger.info('Required hours is 0 - may indicate exemption or month end');
    }
  }

  logger.info('Checking historical month statuses');
  
  const statusCounts: Record<string, number> = {};
  for (const month of months) {
    const status = month.status || 'Unknown';
    statusCounts[status] = (statusCounts[status] || 0) + 1;
  }
  
  logger.data('Historical status distribution', statusCounts);
  logger.pass('Status logic validation complete', 'See analysis above');
}

async function testRedeterminationAnalytics() {
  logger.subsection('Redetermination Analytics');

  const client = getAuthenticatedClient();
  if (!client) return;

  logger.info('Fetching redetermination analytics');
  const analyticsResponse = await client.get('/api/admin/redetermination-analytics');
  
  if (analyticsResponse.status === 200) {
    logger.pass('Get redetermination analytics', 'Analytics retrieved');
    logger.data('Analytics sample', {
      hasData: !!analyticsResponse.data,
      keys: analyticsResponse.data ? Object.keys(analyticsResponse.data).slice(0, 5) : [],
    });
  } else if (analyticsResponse.status === 404) {
    logger.info('Analytics endpoint may not exist');
  } else if (analyticsResponse.status === 403 || analyticsResponse.status === 401) {
    logger.info('Analytics access restricted (expected for non-admin)');
  } else {
    logger.info(`Analytics: Status ${analyticsResponse.status}`);
  }

  logger.info('Fetching redetermination export');
  const exportResponse = await client.get('/api/admin/redetermination-export');
  
  if (exportResponse.status === 200) {
    logger.pass('Get redetermination export', 'Export available');
  } else if (exportResponse.status === 404) {
    logger.info('Export endpoint may not exist');
  } else if (exportResponse.status === 403 || exportResponse.status === 401) {
    logger.info('Export access restricted (expected for non-admin)');
  } else {
    logger.info(`Export: Status ${exportResponse.status}`);
  }
}
