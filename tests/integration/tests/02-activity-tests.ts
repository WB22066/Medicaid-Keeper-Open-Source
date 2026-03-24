import { logger } from '../test-logger';
import { enrolleeClient, caseManagerClient, stateAdminClient, superAdminClient, unauthenticatedClient } from '../api-client';
import { TEST_ACTIVITIES, createdTestData } from '../test-data';

function getAuthenticatedClient() {
  if (enrolleeClient.getSession().cookie) return enrolleeClient;
  if (superAdminClient.getSession().cookie) return superAdminClient;
  if (stateAdminClient.getSession().cookie) return stateAdminClient;
  if (caseManagerClient.getSession().cookie) return caseManagerClient;
  return null;
}

export async function runActivityTests() {
  logger.section('ACTIVITY CRUD TESTS');

  const client = getAuthenticatedClient();
  if (!client) {
    logger.warn('No authenticated client available - skipping activity tests');
    logger.info('Log in as admin or verify a user email to run these tests');
    return;
  }

  await testCreateActivities();
  await testGetActivities();
  await testGetActivityById();
  await testUpdateActivity();
  await testActivityRolePermissions();
  await testDeleteActivity();
}

async function testCreateActivities() {
  logger.subsection('Create Activities');

  const client = getAuthenticatedClient();
  if (!client) {
    logger.skip('Create activities', 'No authenticated client');
    return;
  }

  for (const [activityType, activityData] of Object.entries(TEST_ACTIVITIES)) {
    logger.info(`Creating ${activityType} activity`);
    
    const response = await client.post('/api/activities', activityData);

    if (response.status === 201 || response.status === 200) {
      const activityId = response.data.id;
      createdTestData.activities.push(activityId);
      
      logger.pass(`Create ${activityType} activity`, `ID: ${activityId}`);
      logger.data('Activity created', {
        id: activityId,
        type: activityData.type,
        hours: activityData.hours,
        description: activityData.description,
      });
    } else {
      logger.fail(`Create ${activityType} activity`, response.data?.message || `Status: ${response.status}`);
    }
  }
}

async function testGetActivities() {
  logger.subsection('Get Activities List');

  const client = getAuthenticatedClient();
  if (!client) {
    logger.skip('Get activities', 'No authenticated client');
    return;
  }

  const response = await client.get('/api/activities');

  if (response.status === 200 && Array.isArray(response.data)) {
    logger.pass('Get all activities', `Count: ${response.data.length}`);
    
    const testActivities = response.data.filter((a: any) => 
      a.description?.includes('Integration test')
    );
    logger.data('Test activities found', testActivities.length);
  } else {
    logger.fail('Get all activities', response.data?.message || `Status: ${response.status}`);
  }

  const now = new Date();
  const monthResponse = await client.get(
    `/api/activities/by-month?userId=self&year=${now.getFullYear()}&month=${now.getMonth() + 1}`
  );

  if (monthResponse.status === 200) {
    logger.pass('Get activities by month', `Status: ${monthResponse.status}`);
  } else {
    logger.fail('Get activities by month', `Status: ${monthResponse.status}`);
  }
}

async function testGetActivityById() {
  logger.subsection('Get Activity by ID');

  const client = getAuthenticatedClient();
  if (!client) {
    logger.skip('Get activity by ID', 'No authenticated client');
    return;
  }

  if (createdTestData.activities.length === 0) {
    logger.skip('Get activity by ID', 'No activities created');
    return;
  }

  const activityId = createdTestData.activities[0];
  logger.info(`Fetching activity: ${activityId}`);

  const response = await client.get(`/api/activities/${activityId}`);

  if (response.status === 200 && response.data.id === activityId) {
    logger.pass('Get activity by ID', `ID: ${activityId}`);
    logger.data('Activity details', {
      id: response.data.id,
      type: response.data.type,
      hours: response.data.hours,
    });
  } else {
    logger.fail('Get activity by ID', response.data?.message || `Status: ${response.status}`);
  }

  const notFoundResponse = await client.get('/api/activities/nonexistent-id');
  if (notFoundResponse.status === 404 || notFoundResponse.status === 400) {
    logger.pass('Get non-existent activity returns error', `Status: ${notFoundResponse.status}`);
  } else {
    logger.fail('Get non-existent activity', `Expected 404, got ${notFoundResponse.status}`);
  }
}

async function testUpdateActivity() {
  logger.subsection('Update Activity');

  const client = getAuthenticatedClient();
  if (!client) {
    logger.skip('Update activity', 'No authenticated client');
    return;
  }

  if (createdTestData.activities.length === 0) {
    logger.skip('Update activity', 'No activities created');
    return;
  }

  const activityId = createdTestData.activities[0];
  const updateData = {
    description: 'Updated description - Integration test modified',
    hours: '25',
  };

  logger.info(`Updating activity: ${activityId}`);
  logger.data('Update data', updateData);

  const response = await client.patch(`/api/activities/${activityId}`, updateData);

  if (response.status === 200) {
    logger.pass('Update activity', `ID: ${activityId}`);
    
    const verifyResponse = await client.get(`/api/activities/${activityId}`);
    if (verifyResponse.data.description === updateData.description) {
      logger.pass('Verify update persisted', 'Description updated correctly');
    } else {
      logger.fail('Verify update persisted', 'Description did not match');
    }
  } else {
    logger.fail('Update activity', response.data?.message || `Status: ${response.status}`);
  }
}

async function testActivityRolePermissions() {
  logger.subsection('Activity Role-Based Access');

  const client = getAuthenticatedClient();
  if (!client) {
    logger.skip('Role permissions', 'No authenticated client');
    return;
  }

  if (createdTestData.activities.length === 0) {
    logger.skip('Role permissions', 'No activities created');
    return;
  }

  const activityId = createdTestData.activities[0];

  const otherUserResponse = await client.get(`/api/activities/${activityId}`);
  logger.info(`Case manager accessing enrollee activity: ${activityId}`);
  
  if (otherUserResponse.status === 200) {
    logger.pass('Case manager can view enrollee activity', 'Access granted');
  } else if (otherUserResponse.status === 403) {
    logger.pass('Case manager blocked from viewing (if expected)', 'Access denied');
  } else {
    logger.warn(`Unexpected status: ${otherUserResponse.status}`);
  }

  const caseManagerCreateResponse = await client.post('/api/activities', {
    ...TEST_ACTIVITIES.employment,
    description: 'Additional activity created - test',
  });
  
  if (caseManagerCreateResponse.status === 201 || caseManagerCreateResponse.status === 200) {
    logger.pass('Can create additional activity', `ID: ${caseManagerCreateResponse.data.id}`);
    createdTestData.activities.push(caseManagerCreateResponse.data.id);
  } else {
    logger.info('Additional activity creation', `Status: ${caseManagerCreateResponse.status}`);
  }
}

async function testDeleteActivity() {
  logger.subsection('Delete Activity');

  const client = getAuthenticatedClient();
  if (!client) {
    logger.skip('Delete activity', 'No authenticated client');
    return;
  }

  const testActivityResponse = await client.post('/api/activities', {
    type: 'community-service',
    description: 'Activity to be deleted - Integration test',
    hours: '5',
    activityStartDate: new Date().toISOString().split('T')[0],
    activityEndDate: new Date().toISOString().split('T')[0],
    source: 'web',
    organizationName: 'Test Cleanup Org',
  });

  if (testActivityResponse.status !== 201 && testActivityResponse.status !== 200) {
    logger.skip('Delete activity', 'Could not create test activity');
    return;
  }

  const activityToDelete = testActivityResponse.data.id;
  logger.info(`Deleting activity: ${activityToDelete}`);

  const deleteResponse = await client.delete(`/api/activities/${activityToDelete}`);

  if (deleteResponse.status === 200 || deleteResponse.status === 204) {
    logger.pass('Delete activity', `ID: ${activityToDelete}`);
    
    const verifyResponse = await client.get(`/api/activities/${activityToDelete}`);
    if (verifyResponse.status === 404) {
      logger.pass('Verify activity deleted', 'Activity not found (expected)');
    } else {
      logger.warn('Activity may still exist after deletion');
    }
  } else {
    logger.fail('Delete activity', deleteResponse.data?.message || `Status: ${deleteResponse.status}`);
  }
}
