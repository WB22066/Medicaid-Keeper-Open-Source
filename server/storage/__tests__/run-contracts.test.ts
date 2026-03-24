import { describe, it, expectTypeOf } from 'vitest';
import { MemStorage, IStorage } from '../../storage';
import type { IStorage as ModularIStorage } from '../interfaces';
import {
  runUserStorageContractTests,
  runActivityStorageContractTests,
  runExemptionStorageContractTests,
  runAttachmentStorageContractTests,
  runStateDashboardStorageContractTests,
  runBatchImportStorageContractTests,
  runAlertStorageContractTests,
  runRedeterminationStorageContractTests,
} from './storage.contracts';

describe('MemStorage Implementation', () => {
  it('should satisfy IStorage interface', () => {
    expectTypeOf<MemStorage>().toMatchTypeOf<IStorage>();
  });

  runUserStorageContractTests('MemStorage', () => new MemStorage());
  runActivityStorageContractTests('MemStorage', () => new MemStorage());
  runExemptionStorageContractTests('MemStorage', () => new MemStorage());
  runAttachmentStorageContractTests('MemStorage', () => new MemStorage());
  runStateDashboardStorageContractTests('MemStorage', () => new MemStorage());
  runBatchImportStorageContractTests('MemStorage', () => new MemStorage());
  runAlertStorageContractTests('MemStorage', () => new MemStorage());
  runRedeterminationStorageContractTests('MemStorage', () => new MemStorage());
});
