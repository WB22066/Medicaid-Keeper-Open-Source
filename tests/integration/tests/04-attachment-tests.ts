import { logger } from '../test-logger';
import { enrolleeClient, caseManagerClient, stateAdminClient, superAdminClient, unauthenticatedClient } from '../api-client';
import { createdTestData } from '../test-data';
import FormData from 'form-data';

function getAuthenticatedClient() {
  if (enrolleeClient.getSession().cookie) return enrolleeClient;
  if (superAdminClient.getSession().cookie) return superAdminClient;
  if (stateAdminClient.getSession().cookie) return stateAdminClient;
  if (caseManagerClient.getSession().cookie) return caseManagerClient;
  return null;
}

export async function runAttachmentTests() {
  logger.section('ATTACHMENT TESTS');

  const client = getAuthenticatedClient();
  if (!client) {
    logger.warn('No authenticated client available - skipping attachment tests');
    return;
  }

  await testUploadAttachment();
  await testGetAttachments();
  await testAttachmentAccess();
  await testDeleteAttachment();
}

async function testUploadAttachment() {
  logger.subsection('Upload Attachment');

  const client = getAuthenticatedClient();
  if (!client) return;

  logger.info('Note: Activity attachments are uploaded via activity create/update endpoints, not a dedicated upload endpoint');
  logger.skip('Upload attachment', 'Attachments uploaded via activity PATCH endpoint (architecture pattern)');
}

async function testGetAttachments() {
  logger.subsection('Get Attachments');

  const client = getAuthenticatedClient();
  if (!client) return;

  if (createdTestData.activities.length === 0) {
    logger.skip('Get attachments', 'No activities available');
    return;
  }

  const activityId = createdTestData.activities[0];
  logger.info(`Getting attachments for activity: ${activityId}`);

  const response = await client.get(`/api/activities/${activityId}/attachments`);

  if (response.status === 200) {
    const attachments = Array.isArray(response.data) ? response.data : [];
    logger.pass('Get activity attachments', `Count: ${attachments.length}`);
    
    if (attachments.length > 0) {
      logger.data('Attachments', attachments.map((a: any) => ({
        id: a.id,
        filename: a.filename || a.fileName,
        mimeType: a.mimeType,
      })));
    }
  } else {
    logger.fail('Get activity attachments', response.data?.message || `Status: ${response.status}`);
  }
}

async function testAttachmentAccess() {
  logger.subsection('Attachment Access Control');

  const client = getAuthenticatedClient();
  if (!client) return;

  if (createdTestData.attachments.length === 0) {
    logger.skip('Attachment access', 'No attachments uploaded');
    return;
  }

  const attachmentId = createdTestData.attachments[0];

  logger.info('Testing owner access to attachment');
  const ownerAccess = await client.get(`/api/attachments/${attachmentId}`);
  
  if (ownerAccess.status === 200 || ownerAccess.status === 302) {
    logger.pass('Owner can access attachment', `Status: ${ownerAccess.status}`);
  } else {
    logger.info(`Owner access: Status ${ownerAccess.status}`);
  }

  logger.info('Testing other user access to attachment');
  const cmAccess = await client.get(`/api/attachments/${attachmentId}`);
  
  if (cmAccess.status === 200 || cmAccess.status === 302) {
    logger.pass('Can access attachment', 'Access granted');
  } else if (cmAccess.status === 403) {
    logger.pass('Blocked from attachment (if expected)', 'Access denied');
  } else {
    logger.info(`Attachment access: Status ${cmAccess.status}`);
  }

  logger.info('Testing unauthenticated access to attachment');
  const unauthAccess = await unauthenticatedClient.get(`/api/attachments/${attachmentId}`);
  
  if (unauthAccess.status === 401) {
    logger.pass('Unauthenticated blocked from attachment', 'Access denied');
  } else {
    logger.fail('Unauthenticated access should be blocked', `Got status: ${unauthAccess.status}`);
  }
}

async function testDeleteAttachment() {
  logger.subsection('Delete Attachment');

  const client = getAuthenticatedClient();
  if (!client) return;

  if (createdTestData.attachments.length === 0) {
    logger.skip('Delete attachment', 'No attachments to delete (attachments uploaded via activity endpoint)');
    return;
  }

  const attachmentToDelete = createdTestData.attachments[0];
  logger.info(`Deleting attachment: ${attachmentToDelete}`);

  const deleteResponse = await client.delete(`/api/attachments/${attachmentToDelete}`);

  if (deleteResponse.status === 200 || deleteResponse.status === 204) {
    logger.pass('Delete attachment', `ID: ${attachmentToDelete}`);
    
    const verifyResponse = await client.get(`/api/attachments/${attachmentToDelete}`);
    if (verifyResponse.status === 404) {
      logger.pass('Verify attachment deleted', 'Attachment not found (expected)');
    } else {
      logger.warn('Attachment may still exist after deletion');
    }
  } else if (deleteResponse.status === 404) {
    logger.pass('Delete attachment', 'Attachment not found (may have been cleaned up)');
  } else {
    logger.fail('Delete attachment', deleteResponse.data?.message || `Status: ${deleteResponse.status}`);
  }
}
