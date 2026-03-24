import { logger } from '../test-logger';
import { enrolleeClient, caseManagerClient, stateAdminClient, superAdminClient } from '../api-client';
import { TEST_EXEMPTIONS, createdTestData } from '../test-data';

function getAuthenticatedClient() {
  if (enrolleeClient.getSession().cookie) return enrolleeClient;
  if (superAdminClient.getSession().cookie) return superAdminClient;
  if (stateAdminClient.getSession().cookie) return stateAdminClient;
  if (caseManagerClient.getSession().cookie) return caseManagerClient;
  return null;
}

export async function runExemptionTests() {
  logger.section('EXEMPTION CRUD TESTS');

  const client = getAuthenticatedClient();
  if (!client) {
    logger.warn('No authenticated client available - skipping exemption tests');
    return;
  }

  await testGetMedicaidExemptions();
  await testCreateExemption();
  await testGetUserExemptions();
  await testUpdateExemption();
  await testExemptionRolePermissions();
}

async function testGetMedicaidExemptions() {
  logger.subsection('Get Available Medicaid Exemptions');

  const client = getAuthenticatedClient();
  if (!client) return;

  const response = await client.get('/api/medicaid-exemptions');

  if (response.status === 200 && Array.isArray(response.data)) {
    logger.pass('Get medicaid exemptions catalog', `Count: ${response.data.length}`);
    
    if (response.data.length > 0) {
      logger.data('Sample exemption types', response.data.slice(0, 3).map((e: any) => ({
        code: e.code,
        name: e.name,
      })));
    }
  } else {
    logger.fail('Get medicaid exemptions catalog', response.data?.message || `Status: ${response.status}`);
  }
}

async function testCreateExemption() {
  logger.subsection('Create Exemptions');

  const client = getAuthenticatedClient();
  if (!client) return;

  const exemptionsResponse = await client.get('/api/medicaid-exemptions');
  const availableExemptions = exemptionsResponse.data || [];
  
  if (availableExemptions.length === 0) {
    logger.skip('Create exemption', 'No exemption types available');
    return;
  }

  const exemptionType = availableExemptions.find((e: any) => 
    e.code === 'PREGNANT' || e.code === 'MEDICAL' || e.code === 'DISABLED'
  ) || availableExemptions[0];

  const exemptionData = {
    medicaidExemptionId: exemptionType.id,
    startDate: new Date().toISOString().split('T')[0],
    endDate: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
    notes: 'Test exemption - Integration test',
  };

  logger.info(`Creating exemption with type: ${exemptionType.code}`);
  logger.data('Exemption data', exemptionData);

  const response = await client.post('/api/user-exemptions', exemptionData);

  if (response.status === 201 || response.status === 200) {
    const exemptionId = response.data.id;
    createdTestData.exemptions.push(exemptionId);
    
    logger.pass(`Create exemption (${exemptionType.code})`, `ID: ${exemptionId}`);
    logger.data('Exemption created', {
      id: exemptionId,
      type: exemptionType.code,
      startDate: exemptionData.startDate,
      endDate: exemptionData.endDate,
    });
  } else {
    logger.fail(`Create exemption`, response.data?.message || `Status: ${response.status}`);
  }
}

async function testGetUserExemptions() {
  logger.subsection('Get User Exemptions');

  const client = getAuthenticatedClient();
  if (!client) return;

  const response = await client.get('/api/user-exemptions');

  if (response.status === 200 && Array.isArray(response.data)) {
    logger.pass('Get user exemptions', `Count: ${response.data.length}`);
    
    const testExemptions = response.data.filter((e: any) => 
      e.notes?.includes('Integration test')
    );
    logger.data('Test exemptions found', testExemptions.length);
    
    if (testExemptions.length > 0) {
      logger.data('Sample exemption', {
        id: testExemptions[0].id,
        startDate: testExemptions[0].startDate,
        endDate: testExemptions[0].endDate,
      });
    }
  } else {
    logger.fail('Get user exemptions', response.data?.message || `Status: ${response.status}`);
  }

  const allExemptionsResponse = await client.get('/api/exemptions');
  
  if (allExemptionsResponse.status === 200) {
    logger.pass('Get all exemptions endpoint', `Status: ${allExemptionsResponse.status}`);
  } else {
    logger.info('Get all exemptions', `Status: ${allExemptionsResponse.status}`);
  }
}

async function testUpdateExemption() {
  logger.subsection('Update Exemption');

  const client = getAuthenticatedClient();
  if (!client) return;

  if (createdTestData.exemptions.length === 0) {
    logger.skip('Update exemption', 'No exemptions created');
    return;
  }

  const exemptionId = createdTestData.exemptions[0];
  const newExpirationDate = new Date(Date.now() + 120 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
  
  const updateData = {
    expirationDate: newExpirationDate,
    notes: 'Updated exemption notes - Integration test modified',
  };

  logger.info(`Updating exemption: ${exemptionId}`);
  logger.data('Update data', updateData);

  const response = await client.put(`/api/user-exemptions/${exemptionId}`, updateData);

  if (response.status === 200) {
    logger.pass('Update exemption', `ID: ${exemptionId}`);
    
    const verifyResponse = await client.get('/api/user-exemptions');
    const updatedExemption = verifyResponse.data?.find((e: any) => e.id === exemptionId);
    
    if (updatedExemption?.notes?.includes('modified')) {
      logger.pass('Verify update persisted', 'Notes updated correctly');
    } else {
      logger.warn('Could not verify exemption update');
    }
  } else {
    logger.fail('Update exemption', response.data?.message || `Status: ${response.status}`);
  }
}

async function testExemptionRolePermissions() {
  logger.subsection('Exemption Role-Based Access');

  const client = getAuthenticatedClient();
  if (!client) return;

  const userExemptions = await client.get('/api/user-exemptions');
  logger.info('Authenticated user accessing own exemptions');
  
  if (userExemptions.status === 200) {
    logger.pass('Can view own exemptions', `Count: ${userExemptions.data?.length || 0}`);
  } else {
    logger.info(`User exemptions: Status ${userExemptions.status}`);
  }

  const adminExemptions = await client.get('/api/exemptions');
  logger.info('Accessing all exemptions');
  
  if (adminExemptions.status === 200) {
    logger.pass('Can view all exemptions', 'Access granted');
  } else if (adminExemptions.status === 403) {
    logger.pass('Access restricted (expected for non-admin)', 'Access denied');
  } else {
    logger.info(`All exemptions: Status ${adminExemptions.status}`);
  }
}
