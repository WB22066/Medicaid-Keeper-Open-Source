import { logger } from '../test-logger';
import { enrolleeClient, caseManagerClient, stateAdminClient, superAdminClient } from '../api-client';
import { createdTestData, TEST_USERS } from '../test-data';

function getAuthenticatedClient() {
  if (enrolleeClient.getSession().cookie) return enrolleeClient;
  if (superAdminClient.getSession().cookie) return superAdminClient;
  if (stateAdminClient.getSession().cookie) return stateAdminClient;
  if (caseManagerClient.getSession().cookie) return caseManagerClient;
  return null;
}

export async function runCleanupTests() {
  logger.section('CLEANUP - DELETING TEST DATA');

  const client = getAuthenticatedClient();
  if (!client) {
    logger.warn('No authenticated client available - skipping cleanup');
    return;
  }

  await cleanupAttachments();
  await cleanupExemptions();
  await cleanupActivities();
  await cleanupTestUsers();
  
  logger.subsection('Cleanup Summary');
  logger.data('Remaining test data', {
    users: Object.keys(createdTestData.users).length,
    activities: createdTestData.activities.length,
    exemptions: createdTestData.exemptions.length,
    attachments: createdTestData.attachments.length,
  });
}

async function cleanupAttachments() {
  logger.subsection('Cleaning Up Attachments');

  const client = getAuthenticatedClient();
  if (!client) return;

  for (const attachmentId of createdTestData.attachments) {
    if (!attachmentId) {
      logger.warn('Skipping undefined attachment ID');
      continue;
    }
    
    logger.info(`Deleting attachment: ${attachmentId}`);
    
    const response = await client.delete(`/api/attachments/${attachmentId}`);
    
    if (response.status === 200 || response.status === 204 || response.status === 404) {
      logger.pass(`Deleted attachment ${attachmentId.slice(0, 8)}...`);
    } else {
      logger.warn(`Could not delete attachment: ${response.status}`);
    }
  }
  
  createdTestData.attachments = [];
}

async function cleanupExemptions() {
  logger.subsection('Cleaning Up Exemptions');

  const client = getAuthenticatedClient();
  if (!client) return;

  for (const exemptionId of createdTestData.exemptions) {
    if (!exemptionId) {
      logger.warn('Skipping undefined exemption ID');
      continue;
    }
    
    logger.info(`Deleting exemption: ${exemptionId}`);
    
    const response = await client.delete(`/api/user-exemptions/${exemptionId}`);
    
    if (response.status === 200 || response.status === 204 || response.status === 404) {
      logger.pass(`Deleted exemption ${exemptionId.slice(0, 8)}...`);
    } else {
      logger.warn(`Could not delete exemption: ${response.status}`);
    }
  }
  
  createdTestData.exemptions = [];
}

async function cleanupActivities() {
  logger.subsection('Cleaning Up Activities');

  const client = getAuthenticatedClient();
  if (!client) return;

  for (const activityId of createdTestData.activities) {
    if (!activityId) {
      logger.warn('Skipping undefined activity ID');
      continue;
    }
    
    logger.info(`Deleting activity: ${activityId}`);
    
    const response = await client.delete(`/api/activities/${activityId}`);
    
    if (response.status === 200 || response.status === 204 || response.status === 404) {
      logger.pass(`Deleted activity ${activityId.slice(0, 8)}...`);
    } else {
      logger.warn(`Could not delete activity: ${response.status}`);
    }
  }
  
  createdTestData.activities = [];
}

async function cleanupTestUsers() {
  logger.subsection('Cleaning Up Test Users');

  logger.info('Test users created during this run:');
  
  for (const [roleKey, userData] of Object.entries(createdTestData.users)) {
    logger.data(`${roleKey}`, {
      id: userData.id,
      username: TEST_USERS[roleKey as keyof typeof TEST_USERS]?.username,
    });
  }

  logger.info('Note: Users are not automatically deleted to preserve audit trail');
  logger.info('Use admin panel or database query to remove test users if needed');
  
  logger.pass('Cleanup complete', 'Test data removed (users preserved)');
}
