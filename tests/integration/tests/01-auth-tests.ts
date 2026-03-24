import { logger } from '../test-logger';
import { enrolleeClient, caseManagerClient, stateAdminClient, superAdminClient, unauthenticatedClient } from '../api-client';
import { TEST_USERS, createdTestData } from '../test-data';

const EXISTING_ADMIN = {
  username: process.env.TEST_ADMIN_USERNAME || 'admin',
  password: process.env.TEST_ADMIN_PASSWORD || 'keeper',
};

export async function runAuthTests() {
  logger.section('AUTHENTICATION TESTS');

  await testUnauthenticatedAccess();
  await testExistingAdminLogin();
  await testUserRegistration();
  await testUserLogin();
  await testGetCurrentUser();
  await testInvalidCredentials();
}

async function testExistingAdminLogin() {
  logger.subsection('Login with Existing Admin Account');

  logger.info('Attempting login with existing admin account');
  
  const response = await unauthenticatedClient.post('/api/login', {
    username: EXISTING_ADMIN.username,
    password: EXISTING_ADMIN.password,
  });

  if (response.status === 200) {
    const cookie = response.cookie || '';
    superAdminClient.setSession(cookie, 'super_admin', response.data.id);
    stateAdminClient.setSession(cookie, 'state_admin', response.data.id);
    
    createdTestData.users['super_admin'] = { id: response.data.id, cookie };
    createdTestData.users['state_admin'] = { id: response.data.id, cookie };
    
    logger.pass('Admin login successful', `Role: ${response.data.role}`);
    logger.data('Admin user', {
      id: response.data.id,
      username: response.data.username,
      role: response.data.role,
    });
  } else {
    logger.warn(`Admin login failed: ${response.data?.message || response.status}`);
    logger.info('Some tests may be skipped without admin access');
  }
}

async function testUnauthenticatedAccess() {
  logger.subsection('Unauthenticated Access Control');

  const protectedEndpoints = [
    '/api/user',
    '/api/activities',
    '/api/dashboard/stats',
    '/api/exemptions',
  ];

  for (const endpoint of protectedEndpoints) {
    const response = await unauthenticatedClient.get(endpoint);
    if (response.status === 401) {
      logger.pass(`Unauthenticated ${endpoint} returns 401`);
    } else {
      logger.fail(`Unauthenticated ${endpoint} should return 401`, `Got ${response.status}`);
    }
  }
}

async function testUserRegistration() {
  logger.subsection('User Registration (Note: New users require email verification)');

  for (const [roleKey, userData] of Object.entries(TEST_USERS)) {
    logger.info(`Creating ${roleKey} user: ${userData.username}`);
    
    const registrationData: Record<string, any> = {
      username: userData.username,
      password: userData.password,
      confirmPassword: (userData as any).confirmPassword || userData.password,
      email: userData.email,
      firstName: userData.firstName,
      lastName: userData.lastName,
      address: (userData as any).address || '123 Test St',
      city: (userData as any).city || 'Baltimore',
      state: (userData as any).state || 'MD',
      zipCode: (userData as any).zipCode || '21201',
    };

    if ((userData as any).birthdate) {
      registrationData.birthdate = (userData as any).birthdate;
    }
    if ((userData as any).medicaidId) {
      registrationData.medicaidId = (userData as any).medicaidId;
    }
    if ((userData as any).medicaidState) {
      registrationData.medicaidState = (userData as any).medicaidState;
    }
    
    const response = await unauthenticatedClient.post('/api/register', registrationData);

    if (response.status === 201 || response.status === 200) {
      logger.pass(`Register ${roleKey}`, 'User created (requires email verification)');
      logger.data('User created', { 
        username: userData.username,
        email: userData.email,
        note: 'Email verification required before login'
      });
    } else if (response.status === 400 && response.data?.message?.includes('already exists')) {
      logger.info(`User ${roleKey} already exists`);
    } else {
      logger.fail(`Register ${roleKey}`, response.data?.message || `Status: ${response.status}`);
    }
  }
}

async function testUserLogin() {
  logger.subsection('User Login (Newly registered users require email verification)');

  for (const [roleKey, userData] of Object.entries(TEST_USERS)) {
    if (createdTestData.users[roleKey]?.cookie) {
      logger.info(`${roleKey} already logged in, skipping`);
      continue;
    }

    logger.info(`Logging in as ${roleKey}: ${userData.username}`);
    
    const response = await unauthenticatedClient.post('/api/login', {
      username: userData.username,
      password: userData.password,
    });

    if (response.status === 200) {
      const cookie = response.cookie || '';
      
      createdTestData.users[roleKey] = { id: response.data.id, cookie };

      const client = getClientForRole(roleKey);
      client.setSession(cookie, roleKey, response.data.id);
      
      logger.pass(`Login ${roleKey}`, `Session established`);
    } else if (response.data?.message?.includes('verify') || response.data?.message?.includes('email')) {
      logger.info(`Login ${roleKey}: Email verification required (expected for new users)`);
    } else {
      logger.info(`Login ${roleKey}: ${response.data?.message || `Status: ${response.status}`}`);
    }
  }
}

async function testGetCurrentUser() {
  logger.subsection('Get Current User');

  const clients = [
    { name: 'enrollee', client: enrolleeClient },
    { name: 'case_manager', client: caseManagerClient },
    { name: 'state_admin', client: stateAdminClient },
    { name: 'super_admin', client: superAdminClient },
  ];

  for (const { name, client } of clients) {
    const session = client.getSession();
    if (!session.cookie) {
      logger.skip(`Get user for ${name}`, 'Not logged in');
      continue;
    }

    const response = await client.get('/api/user');

    if (response.status === 200 && response.data.id) {
      logger.pass(`Get current user (${name})`, `ID: ${response.data.id}`);
      logger.data('User data', {
        id: response.data.id,
        username: response.data.username,
        role: response.data.role,
      });
    } else {
      logger.fail(`Get current user (${name})`, response.data?.message || `Status: ${response.status}`);
    }
  }
}

async function testInvalidCredentials() {
  logger.subsection('Invalid Credentials');

  const response = await unauthenticatedClient.post('/api/login', {
    username: 'nonexistent_user',
    password: 'wrongpassword',
  });

  if (response.status === 401 || response.status === 400) {
    logger.pass('Reject invalid credentials', `Status: ${response.status}`);
  } else {
    logger.fail('Reject invalid credentials', `Expected 401, got ${response.status}`);
  }

  const emptyResponse = await unauthenticatedClient.post('/api/login', {
    username: '',
    password: '',
  });

  if (emptyResponse.status === 400 || emptyResponse.status === 401) {
    logger.pass('Reject empty credentials', `Status: ${emptyResponse.status}`);
  } else {
    logger.fail('Reject empty credentials', `Expected 400/401, got ${emptyResponse.status}`);
  }
}

function getClientForRole(role: string) {
  switch (role) {
    case 'enrollee': return enrolleeClient;
    case 'case_manager': return caseManagerClient;
    case 'state_admin': return stateAdminClient;
    case 'super_admin': return superAdminClient;
    default: return unauthenticatedClient;
  }
}
