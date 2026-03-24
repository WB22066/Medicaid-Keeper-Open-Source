import { v4 as uuidv4 } from 'uuid';

const timestamp = Date.now();

export const TEST_USERS = {
  enrollee: {
    username: `test_enrollee_${timestamp}`,
    password: 'TestPassword123!',
    confirmPassword: 'TestPassword123!',
    email: `test_enrollee_${timestamp}@test.example.com`,
    firstName: 'Test',
    lastName: 'Enrollee',
    role: 'enrollee' as const,
    medicaidId: `MD${timestamp}`,
    medicaidState: 'MD',
    birthdate: '1990-01-15',
    address: '123 Test Street',
    city: 'Baltimore',
    state: 'MD',
    zipCode: '21201',
  },
  case_manager: {
    username: `test_cm_${timestamp}`,
    password: 'TestPassword123!',
    confirmPassword: 'TestPassword123!',
    email: `test_cm_${timestamp}@test.example.com`,
    firstName: 'Test',
    lastName: 'CaseManager',
    role: 'case_manager' as const,
    address: '456 Manager Ave',
    city: 'Baltimore',
    state: 'MD',
    zipCode: '21202',
  },
  state_admin: {
    username: `test_stateadmin_${timestamp}`,
    password: 'TestPassword123!',
    confirmPassword: 'TestPassword123!',
    email: `test_stateadmin_${timestamp}@test.example.com`,
    firstName: 'Test',
    lastName: 'StateAdmin',
    role: 'state_admin' as const,
    address: '789 Admin Blvd',
    city: 'Baltimore',
    state: 'MD',
    zipCode: '21203',
  },
  super_admin: {
    username: `test_superadmin_${timestamp}`,
    password: 'TestPassword123!',
    confirmPassword: 'TestPassword123!',
    email: `test_superadmin_${timestamp}@test.example.com`,
    firstName: 'Test',
    lastName: 'SuperAdmin',
    role: 'super_admin' as const,
    address: '101 Super St',
    city: 'Baltimore',
    state: 'MD',
    zipCode: '21204',
  },
};

export const TEST_ACTIVITIES = {
  employment: {
    type: 'employment',
    description: 'Test employment activity - Integration test',
    hours: '20',
    activityStartDate: new Date().toISOString().split('T')[0],
    activityEndDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
    source: 'web',
    organizationName: 'Test Company Inc',
    positionTitle: 'Test Position',
  },
  education: {
    type: 'educational-programs',
    description: 'Test education activity - Integration test',
    hours: '15',
    activityStartDate: new Date().toISOString().split('T')[0],
    activityEndDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
    source: 'web',
    organizationName: 'Test Community College',
    programName: 'GED Program',
  },
  volunteer: {
    type: 'community-service',
    description: 'Test volunteer activity - Integration test',
    hours: '10',
    activityStartDate: new Date().toISOString().split('T')[0],
    activityEndDate: new Date().toISOString().split('T')[0],
    source: 'web',
    organizationName: 'Test Nonprofit',
  },
};

export const TEST_EXEMPTIONS = {
  pregnancy: {
    exemptionCode: 'PREGNANT',
    startDate: new Date().toISOString().split('T')[0],
    endDate: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
    notes: 'Test pregnancy exemption - Integration test',
  },
  medical: {
    exemptionCode: 'MEDICAL',
    startDate: new Date().toISOString().split('T')[0],
    endDate: new Date(Date.now() + 60 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
    notes: 'Test medical exemption - Integration test',
  },
};

export interface CreatedTestData {
  users: Record<string, { id: string; cookie: string }>;
  activities: string[];
  exemptions: string[];
  attachments: string[];
}

export const createdTestData: CreatedTestData = {
  users: {},
  activities: [],
  exemptions: [],
  attachments: [],
};

export function resetTestData() {
  createdTestData.users = {};
  createdTestData.activities = [];
  createdTestData.exemptions = [];
  createdTestData.attachments = [];
}
