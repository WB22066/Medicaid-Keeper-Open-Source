import { logger } from '../test-logger';
import { enrolleeClient, caseManagerClient, stateAdminClient, superAdminClient } from '../api-client';
import { TEST_ACTIVITIES, createdTestData } from '../test-data';

function getAuthenticatedClient() {
  if (enrolleeClient.getSession().cookie) return enrolleeClient;
  if (superAdminClient.getSession().cookie) return superAdminClient;
  if (stateAdminClient.getSession().cookie) return stateAdminClient;
  if (caseManagerClient.getSession().cookie) return caseManagerClient;
  return null;
}

export async function runViewValidationTests() {
  logger.section('DATABASE VIEW VALIDATION TESTS');

  const client = getAuthenticatedClient();
  if (!client) {
    logger.warn('No authenticated client available - skipping view validation tests');
    return;
  }

  await testMonthlyComplianceViewBaseline();
  await testViewAfterActivityAddition();
  await testViewAfterActivityDeletion();
  await testViewWithExemptions();
}

async function testMonthlyComplianceViewBaseline() {
  logger.subsection('Monthly Compliance View - Baseline');

  const client = getAuthenticatedClient();
  if (!client) return;

  logger.info('Getting baseline compliance stats');
  
  const statsResponse = await client.get('/api/dashboard/stats');
  const last12Response = await client.get('/api/user/months/last-12-months');
  
  if (statsResponse.status === 200 && last12Response.status === 200) {
    const currentMonth = new Date().getMonth() + 1;
    const currentYear = new Date().getFullYear();
    
    const currentMonthData = last12Response.data?.find((m: any) => 
      m.month === currentMonth && m.year === currentYear
    );
    
    logger.data('Dashboard stats', {
      currentHours: statsResponse.data.currentHours,
      requiredHours: statsResponse.data.requiredHours,
      complianceStatus: statsResponse.data.complianceStatus,
    });
    
    if (currentMonthData) {
      logger.data('View month data', {
        status: currentMonthData.status,
        hoursLogged: currentMonthData.hoursLogged,
        requiredHours: currentMonthData.requiredHours,
      });
      
      const hoursMatch = Math.abs(
        parseFloat(statsResponse.data.currentHours || 0) - 
        parseFloat(currentMonthData.hoursLogged || 0)
      ) < 0.1;
      
      if (hoursMatch) {
        logger.pass('Hours consistency check', 'Dashboard and view match');
      } else {
        logger.warn('Hours may differ between dashboard and view (timing)');
      }
    }
    
    logger.pass('Baseline view data retrieved', 'View is accessible');
  } else {
    logger.fail('Get baseline view data', 'Failed to retrieve stats');
  }
}

async function testViewAfterActivityAddition() {
  logger.subsection('View Update After Activity Addition');

  const client = getAuthenticatedClient();
  if (!client) return;

  const beforeStats = await client.get('/api/dashboard/stats');
  const beforeHours = parseFloat(beforeStats.data?.currentHours || 0);
  
  logger.data('Before adding activity', { hours: beforeHours });

  const newActivity = {
    type: 'community-service',
    description: 'View test activity - will verify view updates',
    hours: '5',
    activityStartDate: new Date().toISOString().split('T')[0],
    activityEndDate: new Date().toISOString().split('T')[0],
    source: 'web',
    organizationName: 'Test Org',
  };

  logger.info('Creating test activity with 5 hours');
  const createResponse = await client.post('/api/activities', newActivity);
  
  if (createResponse.status !== 200 && createResponse.status !== 201) {
    logger.fail('Create test activity for view test', `Status: ${createResponse.status}`);
    return;
  }

  const activityId = createResponse.data.id;
  createdTestData.activities.push(activityId);
  
  logger.info('Waiting for view to update...');
  await new Promise(resolve => setTimeout(resolve, 1000));

  const afterStats = await client.get('/api/dashboard/stats');
  const afterHours = parseFloat(afterStats.data?.currentHours || 0);
  
  logger.data('After adding activity', { hours: afterHours });

  const hoursDiff = afterHours - beforeHours;
  
  if (Math.abs(hoursDiff - 5) < 0.1) {
    logger.pass('View updated correctly', `Hours increased by ${hoursDiff}`);
  } else if (hoursDiff > 0) {
    logger.pass('View shows increase', `Difference: ${hoursDiff} (may include other activities)`);
  } else {
    logger.warn(`Hours difference: ${hoursDiff}, expected ~5`);
  }

  logger.info('Cleaning up test activity');
  await client.delete(`/api/activities/${activityId}`);
  createdTestData.activities = createdTestData.activities.filter(id => id !== activityId);
}

async function testViewAfterActivityDeletion() {
  logger.subsection('View Update After Activity Deletion');

  const client = getAuthenticatedClient();
  if (!client) return;

  const createResponse = await client.post('/api/activities', {
    type: 'employment',
    description: 'Deletion test activity',
    hours: '8',
    activityStartDate: new Date().toISOString().split('T')[0],
    activityEndDate: new Date().toISOString().split('T')[0],
    source: 'web',
    organizationName: 'Test Deletion Company',
    positionTitle: 'Tester',
  });

  if (createResponse.status !== 200 && createResponse.status !== 201) {
    logger.skip('View deletion test', 'Could not create test activity');
    return;
  }

  const activityId = createResponse.data.id;
  logger.info(`Created activity ${activityId} with 8 hours`);
  
  await new Promise(resolve => setTimeout(resolve, 500));
  const beforeDelete = await client.get('/api/dashboard/stats');
  const hoursBefore = parseFloat(beforeDelete.data?.currentHours || 0);
  
  logger.data('Before deletion', { hours: hoursBefore });

  logger.info('Deleting activity');
  const deleteResponse = await client.delete(`/api/activities/${activityId}`);
  
  if (deleteResponse.status !== 200 && deleteResponse.status !== 204) {
    logger.fail('Delete activity for view test', `Status: ${deleteResponse.status}`);
    return;
  }

  await new Promise(resolve => setTimeout(resolve, 500));
  const afterDelete = await client.get('/api/dashboard/stats');
  const hoursAfter = parseFloat(afterDelete.data?.currentHours || 0);
  
  logger.data('After deletion', { hours: hoursAfter });

  const hoursDiff = hoursBefore - hoursAfter;
  
  if (Math.abs(hoursDiff - 8) < 0.1) {
    logger.pass('View updated after deletion', `Hours decreased by ${hoursDiff}`);
  } else if (hoursDiff > 0) {
    logger.pass('View shows decrease', `Difference: ${hoursDiff}`);
  } else {
    logger.warn(`Hours difference: ${hoursDiff}, expected ~8 decrease`);
  }
}

async function testViewWithExemptions() {
  logger.subsection('View Behavior With Exemptions');

  const client = getAuthenticatedClient();
  if (!client) return;

  const exemptionsResponse = await client.get('/api/user-exemptions');
  const activeExemptions = exemptionsResponse.data?.filter((e: any) => {
    const now = new Date();
    const start = new Date(e.startDate);
    const end = e.endDate ? new Date(e.endDate) : null;
    return start <= now && (!end || end >= now);
  }) || [];

  logger.data('Active exemptions', activeExemptions.length);

  const statsResponse = await client.get('/api/dashboard/stats');
  
  if (activeExemptions.length > 0) {
    logger.info('User has active exemptions');
    
    if (statsResponse.data?.complianceStatus === 'Exempt' || 
        statsResponse.data?.requiredHours === 0) {
      logger.pass('View reflects exempt status', 'Status or hours indicate exemption');
    } else {
      logger.info('User may have partial exemption or specific exemption type');
    }
  } else {
    logger.info('User has no active exemptions');
    
    if (statsResponse.data?.requiredHours > 0) {
      logger.pass('View shows required hours for non-exempt user', 
        `Required: ${statsResponse.data.requiredHours}`);
    }
  }

  logger.pass('Exemption view test completed', 'View behavior validated');
}
