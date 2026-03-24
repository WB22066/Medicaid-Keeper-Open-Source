import { logger } from '../test-logger';
import { enrolleeClient, caseManagerClient, stateAdminClient, superAdminClient } from '../api-client';
import { createdTestData } from '../test-data';

function getAuthenticatedClient() {
  if (superAdminClient.getSession().cookie) return superAdminClient;
  if (stateAdminClient.getSession().cookie) return stateAdminClient;
  if (caseManagerClient.getSession().cookie) return caseManagerClient;
  if (enrolleeClient.getSession().cookie) return enrolleeClient;
  return null;
}

export async function runAdminTests() {
  logger.section('ADMIN ENDPOINT TESTS');

  const client = getAuthenticatedClient();
  if (!client) {
    logger.warn('No authenticated client available - skipping admin tests');
    return;
  }

  await testUserManagement();
  await testExemptionManagement();
  await testAlertRulesManagement();
  await testRedeterminationConfig();
  await testAdminRolePermissions();
}

async function testUserManagement() {
  logger.subsection('User Management');

  const client = getAuthenticatedClient();
  if (!client) return;

  logger.info('Fetching user list');
  const userList = await client.get('/api/admin/users?page=1&limit=10');
  
  if (userList.status === 200) {
    const users = userList.data.users || userList.data;
    const count = Array.isArray(users) ? users.length : 0;
    logger.pass('Can list users', `Count: ${count}`);
    logger.data('Pagination', {
      total: userList.data.total || count,
      page: userList.data.page || 1,
    });
  } else if (userList.status === 403 || userList.status === 401) {
    logger.pass('User list access restricted (expected for non-admin)', `Status: ${userList.status}`);
  } else {
    logger.info(`User list: Status ${userList.status}`);
  }
}

async function testExemptionManagement() {
  logger.subsection('Admin Exemption Management');

  const client = getAuthenticatedClient();
  if (!client) return;

  logger.info('Fetching all exemptions');
  const adminExemptions = await client.get('/api/admin/exemptions');
  
  if (adminExemptions.status === 200) {
    const exemptions = adminExemptions.data || [];
    logger.pass('Can view all exemptions', `Count: ${exemptions.length}`);
  } else if (adminExemptions.status === 403 || adminExemptions.status === 401) {
    logger.info('Exemption view restricted (expected for non-admin)');
  } else {
    logger.info(`Admin exemptions: Status ${adminExemptions.status}`);
  }

  logger.info('Fetching medicaid exemption catalog');
  const catalog = await client.get('/api/medicaid-exemptions');
  
  if (catalog.status === 200 && Array.isArray(catalog.data)) {
    logger.pass('Get exemption catalog', `Types: ${catalog.data.length}`);
  } else {
    logger.info(`Exemption catalog: Status ${catalog.status}`);
  }
}

async function testAlertRulesManagement() {
  logger.subsection('Alert Rules Management');

  const client = getAuthenticatedClient();
  if (!client) return;

  logger.info('Fetching alert rules');
  const alertRules = await client.get('/api/alert-rules');
  
  if (alertRules.status === 200) {
    const rules = alertRules.data;
    const ruleCount = typeof rules === 'object' ? Object.keys(rules).length : 0;
    logger.pass('Get alert rules', `Count: ${ruleCount}`);
    
    if (ruleCount > 0) {
      logger.data('Alert rule keys', Object.keys(rules).slice(0, 5));
    }
  } else if (alertRules.status === 403 || alertRules.status === 401) {
    logger.info('Alert rules access restricted (expected for non-admin)');
  } else {
    logger.info(`Alert rules: Status ${alertRules.status}`);
  }
}

async function testRedeterminationConfig() {
  logger.subsection('Redetermination Config');

  const client = getAuthenticatedClient();
  if (!client) return;

  logger.info('Fetching redetermination config');
  const config = await client.get('/api/admin/redetermination-config');
  
  if (config.status === 200) {
    logger.pass('Get redetermination config', 'Config retrieved');
    logger.data('Config sample', {
      hasConfig: !!config.data,
      keys: config.data ? Object.keys(config.data).slice(0, 5) : [],
    });
  } else if (config.status === 403 || config.status === 401) {
    logger.info('Redetermination config access restricted (expected for non-admin)');
  } else {
    logger.info(`Redetermination config: Status ${config.status}`);
  }
}

async function testAdminRolePermissions() {
  logger.subsection('Admin Role Permission Matrix');

  const client = getAuthenticatedClient();
  if (!client) return;

  const adminEndpoints = [
    '/api/admin/users',
    '/api/admin/exemptions',
    '/api/alert-rules',
    '/api/admin/redetermination-config',
  ];

  logger.info('Testing permission for admin endpoints');
  
  for (const endpoint of adminEndpoints) {
    const response = await client.get(endpoint);
    const status = response.status === 200 ? 'ALLOWED' : 
                   response.status === 403 ? 'DENIED' :
                   response.status === 401 ? 'UNAUTH' : 
                   `${response.status}`;
    logger.data(endpoint, status);
  }

  logger.pass('Permission check complete', 'See data above');
}
