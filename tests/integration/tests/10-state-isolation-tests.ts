import { logger } from '../test-logger';
import { ApiClient, superAdminClient, unauthenticatedClient } from '../api-client';
import { Pool, neonConfig } from '@neondatabase/serverless';
import ws from 'ws';

neonConfig.webSocketConstructor = ws;

const timestamp = Date.now();

const mdCaseWorkerClient = new ApiClient();
const caCaseWorkerClient = new ApiClient();

const TEST_STATE_USERS = {
  md_case_worker: {
    username: `test_md_cw_${timestamp}`,
    email: `test_md_cw_${timestamp}@test.example.com`,
    firstName: 'TestMD',
    lastName: 'CaseWorker',
    password: 'TestPassword123!',
  },
  ca_case_worker: {
    username: `test_ca_cw_${timestamp}`,
    email: `test_ca_cw_${timestamp}@test.example.com`,
    firstName: 'TestCA',
    lastName: 'CaseWorker',
    password: 'TestPassword123!',
  },
  md_enrollee: {
    username: `test_md_enr_${timestamp}`,
    password: 'TestPassword123!',
    confirmPassword: 'TestPassword123!',
    email: `test_md_enr_${timestamp}@test.example.com`,
    firstName: 'TestMD',
    lastName: 'Enrollee',
    medicaidId: `MD_ISO_${timestamp}`,
    medicaidState: 'MD',
    birthdate: '1990-05-20',
    address: '100 Test Lane',
    city: 'Baltimore',
    state: 'MD',
    zipCode: '21201',
  },
  ca_enrollee: {
    username: `test_ca_enr_${timestamp}`,
    password: 'TestPassword123!',
    confirmPassword: 'TestPassword123!',
    email: `test_ca_enr_${timestamp}@test.example.com`,
    firstName: 'TestCA',
    lastName: 'Enrollee',
    medicaidId: `CA_ISO_${timestamp}`,
    medicaidState: 'CA',
    birthdate: '1988-11-10',
    address: '200 Sunset Blvd',
    city: 'Los Angeles',
    state: 'CA',
    zipCode: '90001',
  },
};

const createdIds: {
  mdCaseWorkerId?: string;
  caCaseWorkerId?: string;
  mdEnrolleeId?: string;
  caEnrolleeId?: string;
  mdEnrolleeCookie?: string;
  caEnrolleeCookie?: string;
  mdActivityId?: string;
  caActivityId?: string;
} = {};

let dbPool: Pool | null = null;

function getDbPool(): Pool {
  if (!dbPool) {
    const databaseUrl = process.env.DATABASE_URL;
    if (!databaseUrl) {
      throw new Error('DATABASE_URL environment variable is required for state isolation tests');
    }
    dbPool = new Pool({ connectionString: databaseUrl });
  }
  return dbPool;
}

async function dbQuery(sqlText: string, params?: any[]): Promise<any[]> {
  try {
    const pool = getDbPool();
    const result = await pool.query(sqlText, params);
    return result.rows || [];
  } catch (err: any) {
    logger.warn(`DB query failed: ${err.message}`);
    return [];
  }
}

async function getUserIdByUsername(username: string): Promise<string | null> {
  const rows = await dbQuery('SELECT id FROM users WHERE username = $1', [username]);
  return rows.length > 0 ? rows[0].id : null;
}

async function closeDbPool() {
  if (dbPool) {
    await dbPool.end();
    dbPool = null;
  }
}

export async function runStateIsolationTests() {
  logger.section('STATE ISOLATION & CASE MANAGER STATE TESTS');

  const adminSession = superAdminClient.getSession();
  if (!adminSession.cookie) {
    logger.warn('No admin session available - skipping state isolation tests');
    logger.skip('State isolation tests', 'Requires admin login');
    return;
  }

  await testVerifyExistingCaseManagerState();
  await testCreateMDEnrollee();
  await testCreateCAEnrollee();
  await testAdminCreateMDCaseWorker();
  await testAdminCreateCACaseWorker();
  await testVerifyDBCaseManagerRecords();
  await testCreateActivitiesForEnrollees();
  await testMDCaseWorkerSeesOnlyMDData();
  await testCACaseWorkerSeesOnlyCAData();
  await testCrossStateActivityAccessDenied();
  await testCrossStateDashboardBlocked();
  await testRoleAssignmentCreatesCaseManagerRecord();
  await testMiddlewareBlocksNoCaseManagerRecord();
  await testCleanupStateIsolationData();
  await closeDbPool();
}

async function testVerifyExistingCaseManagerState() {
  logger.subsection('Verify existing case_managers.state column populated');

  const rows = await dbQuery(`
    SELECT cm.user_id, cm.state, u.user_role, u.first_name, u.last_name
    FROM case_managers cm
    JOIN users u ON cm.user_id = u.id
    WHERE cm.state IS NOT NULL
    ORDER BY cm.state
  `);

  if (rows.length > 0) {
    logger.pass('case_managers.state column has data', `${rows.length} records with state assigned`);
    for (const row of rows.slice(0, 5)) {
      logger.data(`${row.first_name} ${row.last_name}`, `role=${row.user_role}, state=${row.state}`);
    }
  } else {
    logger.fail('case_managers.state column has no data', 'Expected backfilled records');
  }

  const nullRows = await dbQuery(`
    SELECT cm.user_id, u.user_role
    FROM case_managers cm
    JOIN users u ON cm.user_id = u.id
    WHERE cm.state IS NULL
      AND u.user_role IN ('state_portal', 'case_worker')
  `);

  if (nullRows.length === 0) {
    logger.pass('No staff case_managers with NULL state', 'All state_portal/case_worker users have state assigned');
  } else {
    logger.fail('Found staff case_managers with NULL state', `${nullRows.length} records missing state`);
  }
}

async function registerAndVerifyUser(regData: any, label: string): Promise<string | null> {
  const regResponse = await unauthenticatedClient.post('/api/register', regData);
  if (regResponse.status !== 201 && regResponse.status !== 200) {
    logger.fail(`${label} registration failed`, regResponse.data?.message || `Status: ${regResponse.status}`);
    return null;
  }
  logger.pass(`${label} registered`);

  const userId = await getUserIdByUsername(regData.username);
  if (!userId) {
    logger.fail(`${label} user not found in DB after registration`);
    return null;
  }
  logger.data(`${label} user ID`, userId);

  await dbQuery('UPDATE users SET email_verified = true WHERE id = $1', [userId]);
  return userId;
}

async function testCreateMDEnrollee() {
  logger.subsection('Create MD enrollee for isolation tests');

  const userId = await registerAndVerifyUser(TEST_STATE_USERS.md_enrollee, 'MD enrollee');
  if (!userId) return;

  createdIds.mdEnrolleeId = userId;

  const loginResp = await unauthenticatedClient.post('/api/login', {
    username: TEST_STATE_USERS.md_enrollee.username,
    password: TEST_STATE_USERS.md_enrollee.password,
  });
  if (loginResp.status === 200 && loginResp.cookie) {
    createdIds.mdEnrolleeCookie = loginResp.cookie;
    logger.pass('MD enrollee login successful');
  } else {
    logger.fail('MD enrollee login failed', `Status: ${loginResp.status}, msg: ${loginResp.data?.message || 'unknown'}`);
  }
}

async function testCreateCAEnrollee() {
  logger.subsection('Create CA enrollee for isolation tests');

  const userId = await registerAndVerifyUser(TEST_STATE_USERS.ca_enrollee, 'CA enrollee');
  if (!userId) return;

  createdIds.caEnrolleeId = userId;

  const loginResp = await unauthenticatedClient.post('/api/login', {
    username: TEST_STATE_USERS.ca_enrollee.username,
    password: TEST_STATE_USERS.ca_enrollee.password,
  });
  if (loginResp.status === 200 && loginResp.cookie) {
    createdIds.caEnrolleeCookie = loginResp.cookie;
    logger.pass('CA enrollee login successful');
  } else {
    logger.fail('CA enrollee login failed', `Status: ${loginResp.status}, msg: ${loginResp.data?.message || 'unknown'}`);
  }
}

async function testAdminCreateMDCaseWorker() {
  logger.subsection('Admin creates MD case worker via role assignment');

  const userId = await registerAndVerifyUser({
    username: TEST_STATE_USERS.md_case_worker.username,
    password: TEST_STATE_USERS.md_case_worker.password,
    confirmPassword: TEST_STATE_USERS.md_case_worker.password,
    email: TEST_STATE_USERS.md_case_worker.email,
    firstName: TEST_STATE_USERS.md_case_worker.firstName,
    lastName: TEST_STATE_USERS.md_case_worker.lastName,
    birthdate: '1985-01-01',
    address: '1 Admin St',
    city: 'Baltimore',
    state: 'MD',
    zipCode: '21200',
    medicaidId: `MDCW_${timestamp}`,
    medicaidState: 'MD',
  }, 'MD case worker');

  if (!userId) return;
  createdIds.mdCaseWorkerId = userId;

  const roleResp = await superAdminClient.patch(`/api/admin/user/${userId}/role`, {
    userRole: 'case_worker',
    assignedState: 'MD',
  });

  if (roleResp.status === 200) {
    logger.pass('MD case worker role assigned via admin API', `role=case_worker, state=MD`);
  } else {
    logger.fail('MD case worker role assignment failed', roleResp.data?.message || `Status: ${roleResp.status}`);
  }

  const loginResp = await unauthenticatedClient.post('/api/login', {
    username: TEST_STATE_USERS.md_case_worker.username,
    password: TEST_STATE_USERS.md_case_worker.password,
  });
  if (loginResp.status === 200 && loginResp.cookie) {
    mdCaseWorkerClient.setSession(loginResp.cookie, 'case_worker', userId);
    logger.pass('MD case worker login successful');
  } else {
    logger.fail('MD case worker login failed', `Status: ${loginResp.status}, msg: ${loginResp.data?.message || 'unknown'}`);
  }
}

async function testAdminCreateCACaseWorker() {
  logger.subsection('Admin creates CA case worker via role assignment');

  const userId = await registerAndVerifyUser({
    username: TEST_STATE_USERS.ca_case_worker.username,
    password: TEST_STATE_USERS.ca_case_worker.password,
    confirmPassword: TEST_STATE_USERS.ca_case_worker.password,
    email: TEST_STATE_USERS.ca_case_worker.email,
    firstName: TEST_STATE_USERS.ca_case_worker.firstName,
    lastName: TEST_STATE_USERS.ca_case_worker.lastName,
    birthdate: '1985-06-15',
    address: '2 Admin Ave',
    city: 'Los Angeles',
    state: 'CA',
    zipCode: '90001',
    medicaidId: `CACW_${timestamp}`,
    medicaidState: 'CA',
  }, 'CA case worker');

  if (!userId) return;
  createdIds.caCaseWorkerId = userId;

  const roleResp = await superAdminClient.patch(`/api/admin/user/${userId}/role`, {
    userRole: 'case_worker',
    assignedState: 'CA',
  });

  if (roleResp.status === 200) {
    logger.pass('CA case worker role assigned via admin API', `role=case_worker, state=CA`);
  } else {
    logger.fail('CA case worker role assignment failed', roleResp.data?.message || `Status: ${roleResp.status}`);
  }

  const loginResp = await unauthenticatedClient.post('/api/login', {
    username: TEST_STATE_USERS.ca_case_worker.username,
    password: TEST_STATE_USERS.ca_case_worker.password,
  });
  if (loginResp.status === 200 && loginResp.cookie) {
    caCaseWorkerClient.setSession(loginResp.cookie, 'case_worker', userId);
    logger.pass('CA case worker login successful');
  } else {
    logger.fail('CA case worker login failed', `Status: ${loginResp.status}, msg: ${loginResp.data?.message || 'unknown'}`);
  }
}

async function testVerifyDBCaseManagerRecords() {
  logger.subsection('Verify case_managers DB records after role assignment');

  if (createdIds.mdCaseWorkerId) {
    const mdRows = await dbQuery(
      'SELECT state, invitation_status, is_active FROM case_managers WHERE user_id = $1',
      [createdIds.mdCaseWorkerId]
    );
    if (mdRows.length > 0 && mdRows[0].state === 'MD') {
      logger.pass('MD case_managers record created with state=MD', `active=${mdRows[0].is_active}`);
    } else if (mdRows.length > 0) {
      logger.fail('MD case_managers record has wrong state', `Expected MD, got ${mdRows[0].state}`);
    } else {
      logger.fail('MD case_managers record not found', 'No row in case_managers for MD case worker');
    }
  } else {
    logger.skip('MD case_managers DB check', 'MD case worker not created');
  }

  if (createdIds.caCaseWorkerId) {
    const caRows = await dbQuery(
      'SELECT state, invitation_status, is_active FROM case_managers WHERE user_id = $1',
      [createdIds.caCaseWorkerId]
    );
    if (caRows.length > 0 && caRows[0].state === 'CA') {
      logger.pass('CA case_managers record created with state=CA', `active=${caRows[0].is_active}`);
    } else if (caRows.length > 0) {
      logger.fail('CA case_managers record has wrong state', `Expected CA, got ${caRows[0].state}`);
    } else {
      logger.fail('CA case_managers record not found', 'No row in case_managers for CA case worker');
    }
  } else {
    logger.skip('CA case_managers DB check', 'CA case worker not created');
  }

  if (createdIds.mdCaseWorkerId) {
    const userResp = await mdCaseWorkerClient.get('/api/user');
    if (userResp.status === 200) {
      const user = userResp.data;
      if (user.assignedState === 'MD') {
        logger.pass('/api/user returns assignedState=MD from case_managers', `userRole=${user.userRole}`);
      } else {
        logger.fail('/api/user assignedState mismatch for MD CW', `Expected MD, got ${user.assignedState}`);
      }
    }
  }

  if (createdIds.caCaseWorkerId) {
    const userResp = await caCaseWorkerClient.get('/api/user');
    if (userResp.status === 200) {
      const user = userResp.data;
      if (user.assignedState === 'CA') {
        logger.pass('/api/user returns assignedState=CA from case_managers', `userRole=${user.userRole}`);
      } else {
        logger.fail('/api/user assignedState mismatch for CA CW', `Expected CA, got ${user.assignedState}`);
      }
    }
  }
}

async function testCreateActivitiesForEnrollees() {
  logger.subsection('Create test activities for MD and CA enrollees');

  if (createdIds.mdEnrolleeCookie) {
    const mdClient = new ApiClient();
    mdClient.setSession(createdIds.mdEnrolleeCookie, 'enrollee', createdIds.mdEnrolleeId!);
    const resp = await mdClient.post('/api/activities', {
      type: 'employment',
      description: 'MD state isolation test activity',
      hours: '10',
      activityStartDate: new Date().toISOString().split('T')[0],
      activityEndDate: new Date().toISOString().split('T')[0],
      source: 'web',
      organizationName: 'MD Test Corp',
      positionTitle: 'Tester',
    });
    if (resp.status === 201 || resp.status === 200) {
      createdIds.mdActivityId = resp.data.id;
      logger.pass('MD enrollee activity created', `id=${resp.data.id}`);
    } else {
      logger.fail('MD enrollee activity creation failed', resp.data?.message || `Status: ${resp.status}`);
    }
  } else {
    logger.skip('MD activity creation', 'MD enrollee not logged in');
  }

  if (createdIds.caEnrolleeCookie) {
    const caClient = new ApiClient();
    caClient.setSession(createdIds.caEnrolleeCookie, 'enrollee', createdIds.caEnrolleeId!);
    const resp = await caClient.post('/api/activities', {
      type: 'employment',
      description: 'CA state isolation test activity',
      hours: '8',
      activityStartDate: new Date().toISOString().split('T')[0],
      activityEndDate: new Date().toISOString().split('T')[0],
      source: 'web',
      organizationName: 'CA Test Inc',
      positionTitle: 'Analyst',
    });
    if (resp.status === 201 || resp.status === 200) {
      createdIds.caActivityId = resp.data.id;
      logger.pass('CA enrollee activity created', `id=${resp.data.id}`);
    } else {
      logger.fail('CA enrollee activity creation failed', resp.data?.message || `Status: ${resp.status}`);
    }
  } else {
    logger.skip('CA activity creation', 'CA enrollee not logged in');
  }
}

async function testMDCaseWorkerSeesOnlyMDData() {
  logger.subsection('MD case worker sees ONLY MD enrollee data');

  const session = mdCaseWorkerClient.getSession();
  if (!session.cookie) {
    logger.skip('MD CW data access test', 'MD case worker not logged in');
    return;
  }

  const dashResp = await mdCaseWorkerClient.get('/api/state-dashboard/enrollees');
  if (dashResp.status === 200) {
    const enrollees = dashResp.data.enrollees || dashResp.data || [];
    const nonMD = enrollees.filter((e: any) => e.medicaidState && e.medicaidState !== 'MD');
    if (nonMD.length === 0) {
      logger.pass('MD CW enrollee list contains only MD enrollees', `count=${enrollees.length}`);
    } else {
      logger.fail('MD CW enrollee list contains non-MD enrollees', `Found ${nonMD.length} non-MD enrollees: ${nonMD.map((e: any) => e.medicaidState).join(',')}`);
    }
  } else if (dashResp.status === 403) {
    logger.info(`MD CW dashboard access denied (status 403) - may need state portal middleware`);
  } else {
    logger.info(`MD CW enrollee list: Status ${dashResp.status}`);
  }

  if (createdIds.mdActivityId) {
    const actResp = await mdCaseWorkerClient.get(`/api/activities/${createdIds.mdActivityId}`);
    if (actResp.status === 200) {
      logger.pass('MD CW can access MD enrollee activity', `id=${createdIds.mdActivityId}`);
    } else {
      logger.info(`MD CW access to MD activity: Status ${actResp.status}`);
    }
  }
}

async function testCACaseWorkerSeesOnlyCAData() {
  logger.subsection('CA case worker sees ONLY CA enrollee data');

  const session = caCaseWorkerClient.getSession();
  if (!session.cookie) {
    logger.skip('CA CW data access test', 'CA case worker not logged in');
    return;
  }

  const dashResp = await caCaseWorkerClient.get('/api/state-dashboard/enrollees');
  if (dashResp.status === 200) {
    const enrollees = dashResp.data.enrollees || dashResp.data || [];
    const nonCA = enrollees.filter((e: any) => e.medicaidState && e.medicaidState !== 'CA');
    if (nonCA.length === 0) {
      logger.pass('CA CW enrollee list contains only CA enrollees', `count=${enrollees.length}`);
    } else {
      logger.fail('CA CW enrollee list contains non-CA enrollees', `Found ${nonCA.length} non-CA enrollees: ${nonCA.map((e: any) => e.medicaidState).join(',')}`);
    }
  } else if (dashResp.status === 403) {
    logger.info(`CA CW dashboard access denied (status 403) - may need state portal middleware`);
  } else {
    logger.info(`CA CW enrollee list: Status ${dashResp.status}`);
  }

  if (createdIds.caActivityId) {
    const actResp = await caCaseWorkerClient.get(`/api/activities/${createdIds.caActivityId}`);
    if (actResp.status === 200) {
      logger.pass('CA CW can access CA enrollee activity', `id=${createdIds.caActivityId}`);
    } else {
      logger.info(`CA CW access to CA activity: Status ${actResp.status}`);
    }
  }
}

async function testCrossStateActivityAccessDenied() {
  logger.subsection('Cross-state activity access DENIED (state wall)');

  const mdSession = mdCaseWorkerClient.getSession();
  const caSession = caCaseWorkerClient.getSession();

  if (!mdSession.cookie || !caSession.cookie) {
    logger.skip('Cross-state activity test', 'Both case workers needed');
    return;
  }

  if (createdIds.caActivityId) {
    const resp = await mdCaseWorkerClient.get(`/api/activities/${createdIds.caActivityId}`);
    if (resp.status === 403 || resp.status === 404) {
      logger.pass('MD CW BLOCKED from CA activity', `Status: ${resp.status}`);
    } else if (resp.status === 200) {
      logger.fail('MD CW accessed CA activity - STATE WALL BREACH', `Activity ${createdIds.caActivityId} was accessible`);
    } else {
      logger.info(`MD CW access to CA activity: Status ${resp.status} (${resp.data?.message || 'unknown'})`);
    }
  }

  if (createdIds.mdActivityId) {
    const resp = await caCaseWorkerClient.get(`/api/activities/${createdIds.mdActivityId}`);
    if (resp.status === 403 || resp.status === 404) {
      logger.pass('CA CW BLOCKED from MD activity', `Status: ${resp.status}`);
    } else if (resp.status === 200) {
      logger.fail('CA CW accessed MD activity - STATE WALL BREACH', `Activity ${createdIds.mdActivityId} was accessible`);
    } else {
      logger.info(`CA CW access to MD activity: Status ${resp.status} (${resp.data?.message || 'unknown'})`);
    }
  }
}

async function testCrossStateDashboardBlocked() {
  logger.subsection('Cross-state dashboard/analytics endpoints isolated');

  const mdSession = mdCaseWorkerClient.getSession();
  const caSession = caCaseWorkerClient.getSession();

  if (!mdSession.cookie || !caSession.cookie) {
    logger.skip('Cross-state dashboard test', 'Both case workers needed');
    return;
  }

  const stateEndpoints = [
    '/api/state-dashboard/data',
    '/api/state-dashboard/enrollees',
    '/api/dashboard/stats',
  ];

  for (const endpoint of stateEndpoints) {
    const mdResp = await mdCaseWorkerClient.get(endpoint);
    const caResp = await caCaseWorkerClient.get(endpoint);

    if (mdResp.status === 200 && caResp.status === 200) {
      const mdData = JSON.stringify(mdResp.data);
      const caData = JSON.stringify(caResp.data);
      if (mdData !== caData) {
        logger.pass(`${endpoint}: MD and CA get different data`, 'State isolation confirmed');
      } else {
        const isEmpty = (mdResp.data?.enrollees?.length === 0 || !mdResp.data?.enrollees) &&
                        (caResp.data?.enrollees?.length === 0 || !caResp.data?.enrollees);
        if (isEmpty) {
          logger.pass(`${endpoint}: Both empty (no enrollees in test states)`, 'Acceptable - data still isolated');
        } else {
          logger.fail(`${endpoint}: MD and CA got IDENTICAL data`, 'State wall may not be working');
        }
      }
    } else {
      logger.info(`${endpoint}: MD=${mdResp.status}, CA=${caResp.status}`);
    }
  }
}

async function testRoleAssignmentCreatesCaseManagerRecord() {
  logger.subsection('Role assignment creates/updates case_managers record');

  const testUsername = `test_role_assign_${timestamp}`;
  const userId = await registerAndVerifyUser({
    username: testUsername,
    password: 'TestPassword123!',
    confirmPassword: 'TestPassword123!',
    email: `test_role_assign_${timestamp}@test.example.com`,
    firstName: 'RoleAssign',
    lastName: 'TestUser',
    birthdate: '1990-01-01',
    address: '99 Test Rd',
    city: 'Testville',
    state: 'TX',
    zipCode: '75001',
    medicaidId: `RA_${timestamp}`,
    medicaidState: 'TX',
  }, 'Role assignment test user');

  if (!userId) return;

  const beforeRows = await dbQuery('SELECT * FROM case_managers WHERE user_id = $1', [userId]);
  if (beforeRows.length === 0) {
    logger.pass('Before role assignment: no case_managers record exists', 'Expected for new enrollee');
  } else {
    logger.info(`Before role assignment: case_managers record already exists (count=${beforeRows.length})`);
  }

  const roleResp = await superAdminClient.patch(`/api/admin/user/${userId}/role`, {
    userRole: 'state_portal',
    assignedState: 'TX',
  });

  if (roleResp.status === 200) {
    logger.pass('Role updated to state_portal with state=TX');

    const afterRows = await dbQuery('SELECT state, invitation_status, is_active FROM case_managers WHERE user_id = $1', [userId]);
    if (afterRows.length > 0 && afterRows[0].state === 'TX') {
      logger.pass('After role assignment: case_managers record created with state=TX',
        `status=${afterRows[0].invitation_status}, active=${afterRows[0].is_active}`);
    } else if (afterRows.length > 0) {
      logger.fail('case_managers record exists but state is wrong', `Expected TX, got ${afterRows[0].state}`);
    } else {
      logger.fail('No case_managers record created after role assignment', 'Admin API should create case_managers row');
    }

    const updateResp = await superAdminClient.patch(`/api/admin/user/${userId}/role`, {
      userRole: 'case_worker',
      assignedState: 'NY',
    });

    if (updateResp.status === 200) {
      const updatedRows = await dbQuery('SELECT state FROM case_managers WHERE user_id = $1', [userId]);
      if (updatedRows.length > 0 && updatedRows[0].state === 'NY') {
        logger.pass('State updated to NY on re-assignment', 'case_managers.state correctly updated');
      } else {
        logger.fail('State not updated on re-assignment', `Expected NY, got ${updatedRows[0]?.state || 'NULL'}`);
      }
    }
  } else {
    logger.fail('Role assignment failed', roleResp.data?.message || `Status: ${roleResp.status}`);
  }

  await cleanupUser(userId);
}

async function cleanupUser(userId: string) {
  await dbQuery('DELETE FROM user_logins WHERE user_id = $1', [userId]);
  await dbQuery('DELETE FROM case_managers WHERE user_id = $1', [userId]);
  await dbQuery('DELETE FROM enrollees WHERE user_id = $1', [userId]);
  await dbQuery('DELETE FROM users WHERE id = $1', [userId]);
}

async function testMiddlewareBlocksNoCaseManagerRecord() {
  logger.subsection('Middleware blocks users with no case_managers record');

  const testUsername = `test_no_cm_${timestamp}`;
  const userId = await registerAndVerifyUser({
    username: testUsername,
    password: 'TestPassword123!',
    confirmPassword: 'TestPassword123!',
    email: `test_no_cm_${timestamp}@test.example.com`,
    firstName: 'NoCM',
    lastName: 'TestUser',
    birthdate: '1990-01-01',
    address: '1 Blocked St',
    city: 'Testville',
    state: 'MD',
    zipCode: '21201',
    medicaidId: `NOCM_${timestamp}`,
    medicaidState: 'MD',
  }, 'No-CM test user');

  if (!userId) return;

  await dbQuery('UPDATE users SET user_role = $1 WHERE id = $2', ['case_worker', userId]);

  const loginResp = await unauthenticatedClient.post('/api/login', {
    username: testUsername,
    password: 'TestPassword123!',
  });

  if (loginResp.status !== 200 || !loginResp.cookie) {
    logger.skip('Middleware block test', `Login failed: Status ${loginResp.status}`);
    await cleanupUser(userId);
    return;
  }

  const noCmClient = new ApiClient();
  noCmClient.setSession(loginResp.cookie, 'case_worker', userId);

  const dashResp = await noCmClient.get('/api/state-dashboard/enrollees');
  if (dashResp.status === 403) {
    logger.pass('Middleware blocks case_worker with no case_managers record', `Status: 403, msg: ${dashResp.data?.message || 'N/A'}`);
  } else if (dashResp.status === 200) {
    logger.fail('Middleware allowed case_worker with no case_managers record', 'Should return 403');
  } else {
    logger.info(`Middleware response for no-CM user: Status ${dashResp.status} (${dashResp.data?.message || 'unknown'})`);
  }

  await cleanupUser(userId);
}

async function testCleanupStateIsolationData() {
  logger.subsection('Cleanup state isolation test data');

  const idsToClean = [
    createdIds.mdCaseWorkerId,
    createdIds.caCaseWorkerId,
    createdIds.mdEnrolleeId,
    createdIds.caEnrolleeId,
  ].filter(Boolean);

  if (createdIds.mdActivityId) {
    await dbQuery('DELETE FROM activities WHERE id = $1', [createdIds.mdActivityId]);
  }
  if (createdIds.caActivityId) {
    await dbQuery('DELETE FROM activities WHERE id = $1', [createdIds.caActivityId]);
  }

  for (const uid of idsToClean) {
    await cleanupUser(uid!);
  }

  if (idsToClean.length > 0) {
    logger.pass('State isolation test data cleaned up', `${idsToClean.length} users removed`);
  } else {
    logger.info('No test data to clean up');
  }
}
