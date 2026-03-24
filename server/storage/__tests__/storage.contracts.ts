import { describe, it, expect, beforeEach } from 'vitest';
import type { IStorage } from '../../storage';

type StorageFactory = () => IStorage;

export function runUserStorageContractTests(name: string, makeStorage: StorageFactory) {
  describe(`IUserStorage Contract: ${name}`, () => {
    let storage: IStorage;

    beforeEach(() => {
      storage = makeStorage();
    });

    it('getUser returns undefined for non-existent user', async () => {
      const result = await storage.getUser('non-existent-id');
      expect(result).toBeUndefined();
    });

    it('getUserByUsername returns undefined for non-existent username', async () => {
      const result = await storage.getUserByUsername('nonexistent');
      expect(result).toBeUndefined();
    });

    it('getUserByEmail returns undefined for non-existent email', async () => {
      const result = await storage.getUserByEmail('nonexistent@example.com');
      expect(result).toBeUndefined();
    });

    it('getAllUsers returns an array', async () => {
      const result = await storage.getAllUsers();
      expect(Array.isArray(result)).toBe(true);
    });
  });
}

export function runActivityStorageContractTests(name: string, makeStorage: StorageFactory) {
  describe(`IActivityStorage Contract: ${name}`, () => {
    let storage: IStorage;

    beforeEach(() => {
      storage = makeStorage();
    });

    it('getActivity returns undefined for non-existent activity', async () => {
      const result = await storage.getActivity('user-123', 'activity-123');
      expect(result).toBeUndefined();
    });

    it('getActivityById returns undefined for non-existent activity', async () => {
      const result = await storage.getActivityById('non-existent-id');
      expect(result).toBeUndefined();
    });

    it('getActivities returns an array for non-existent user', async () => {
      const result = await storage.getActivities('non-existent-user');
      expect(Array.isArray(result)).toBe(true);
    });

    it('deleteActivity returns false for non-existent activity', async () => {
      const result = await storage.deleteActivity('user-123', 'non-existent-activity');
      expect(result).toBe(false);
    });
  });
}

export function runExemptionStorageContractTests(name: string, makeStorage: StorageFactory) {
  describe(`IExemptionStorage Contract: ${name}`, () => {
    let storage: IStorage;

    beforeEach(() => {
      storage = makeStorage();
    });

    it('getAllMedicaidExemptions returns an array', async () => {
      const result = await storage.getAllMedicaidExemptions();
      expect(Array.isArray(result)).toBe(true);
    });

    it('getActiveMedicaidExemptions returns an array', async () => {
      const result = await storage.getActiveMedicaidExemptions();
      expect(Array.isArray(result)).toBe(true);
    });

    it('getUserExemptionHistory returns an array', async () => {
      const result = await storage.getUserExemptionHistory('user-123');
      expect(Array.isArray(result)).toBe(true);
    });
  });
}

export function runAttachmentStorageContractTests(name: string, makeStorage: StorageFactory) {
  describe(`IAttachmentStorage Contract: ${name}`, () => {
    let storage: IStorage;

    beforeEach(() => {
      storage = makeStorage();
    });

    it('getAttachment returns undefined for non-existent attachment', async () => {
      const result = await storage.getAttachment('non-existent-id');
      expect(result).toBeUndefined();
    });

    it('getAttachmentsByActivity returns an array', async () => {
      const result = await storage.getAttachmentsByActivity('activity-123');
      expect(Array.isArray(result)).toBe(true);
    });

    it('deleteAttachment returns false for non-existent attachment', async () => {
      const result = await storage.deleteAttachment('non-existent-id');
      expect(result).toBe(false);
    });
  });
}

export function runStateDashboardStorageContractTests(name: string, makeStorage: StorageFactory) {
  describe(`IStateDashboardStorage Contract: ${name}`, () => {
    let storage: IStorage;

    beforeEach(() => {
      storage = makeStorage();
    });

    it('getAvailableStates returns an array', async () => {
      const result = await storage.getAvailableStates();
      expect(Array.isArray(result)).toBe(true);
    });

    it('getEnrollees returns an array', async () => {
      const result = await storage.getEnrollees();
      expect(Array.isArray(result)).toBe(true);
    });
  });
}

export function runBatchImportStorageContractTests(name: string, makeStorage: StorageFactory) {
  describe(`IBatchImportStorage Contract: ${name}`, () => {
    let storage: IStorage;

    beforeEach(() => {
      storage = makeStorage();
    });

    it('getBatchImportMappings returns an array', async () => {
      const result = await storage.getBatchImportMappings('user-123');
      expect(Array.isArray(result)).toBe(true);
    });

    it('getBatchImportLogs returns an array', async () => {
      const result = await storage.getBatchImportLogs('user-123');
      expect(Array.isArray(result)).toBe(true);
    });

    it('getQueuedBatchJobs returns an array', async () => {
      const result = await storage.getQueuedBatchJobs();
      expect(Array.isArray(result)).toBe(true);
    });
  });
}

export function runAlertStorageContractTests(name: string, makeStorage: StorageFactory) {
  describe(`IAlertStorage Contract: ${name}`, () => {
    let storage: IStorage;

    beforeEach(() => {
      storage = makeStorage();
    });

    it('getQueuedAlertJobs returns an array', async () => {
      const result = await storage.getQueuedAlertJobs();
      expect(Array.isArray(result)).toBe(true);
    });

    it('getUserAlertsForMonth returns an array', async () => {
      const result = await storage.getUserAlertsForMonth('user-123', 2024, 1);
      expect(Array.isArray(result)).toBe(true);
    });

    it('getAlertRulesByState returns an array', async () => {
      const result = await storage.getAlertRulesByState('TX');
      expect(Array.isArray(result)).toBe(true);
    });
  });
}

export function runRedeterminationStorageContractTests(name: string, makeStorage: StorageFactory) {
  describe(`IRedeterminationStorage Contract: ${name}`, () => {
    let storage: IStorage;

    beforeEach(() => {
      storage = makeStorage();
    });

    it('getRedeterminationStates returns an array', async () => {
      const result = await storage.getRedeterminationStates();
      expect(Array.isArray(result)).toBe(true);
    });

    it('getRedeterminationReviewsByUser returns an array', async () => {
      const result = await storage.getRedeterminationReviewsByUser('user-123');
      expect(Array.isArray(result)).toBe(true);
    });

    it('getLatestRedeterminationReview returns null for non-existent user', async () => {
      const result = await storage.getLatestRedeterminationReview('non-existent-user');
      expect(result).toBeNull();
    });
  });
}

export function runCaseManagerStorageContractTests(name: string, makeStorage: StorageFactory) {
  describe(`ICaseManagerStorage Contract: ${name}`, () => {
    let storage: IStorage;

    beforeEach(() => {
      storage = makeStorage();
    });

    it('getCaseManager returns null for non-existent user', async () => {
      const result = await storage.getCaseManager('non-existent-user');
      expect(result).toBeNull();
    });

    it('validateInvitationToken returns null for invalid token', async () => {
      const result = await storage.validateInvitationToken('invalid-token');
      expect(result).toBeNull();
    });
  });
}

export function runAllStorageContractTests(name: string, makeStorage: StorageFactory) {
  runUserStorageContractTests(name, makeStorage);
  runActivityStorageContractTests(name, makeStorage);
  runExemptionStorageContractTests(name, makeStorage);
  runAttachmentStorageContractTests(name, makeStorage);
  runStateDashboardStorageContractTests(name, makeStorage);
  runBatchImportStorageContractTests(name, makeStorage);
  runAlertStorageContractTests(name, makeStorage);
  runRedeterminationStorageContractTests(name, makeStorage);
  runCaseManagerStorageContractTests(name, makeStorage);
}
