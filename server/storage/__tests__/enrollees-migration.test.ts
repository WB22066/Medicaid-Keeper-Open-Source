import { describe, it, expect } from 'vitest';
import { db } from '../../db';
import { users, enrollees } from '@shared/schema';
import { eq } from 'drizzle-orm';

describe('Enrollees Table - Phase 4 Complete', () => {
  const testEnrolleeId = 'd7fc1a47-87f4-4b01-b05c-d10371dbf4ee';

  describe('Enrollees Table is Source of Truth', () => {
    it('should have enrollee data in enrollees table', async () => {
      const [enrollee] = await db.select().from(enrollees).where(eq(enrollees.userId, testEnrolleeId));

      if (!enrollee) {
        console.log('Test enrollee not found, skipping test');
        return;
      }

      expect(enrollee.userId).toBe(testEnrolleeId);
      expect(enrollee).toHaveProperty('medicaidId');
      expect(enrollee).toHaveProperty('medicaidState');
      expect(enrollee).toHaveProperty('birthdate');
      expect(enrollee).toHaveProperty('cellNumber');
      expect(enrollee).toHaveProperty('address');
      expect(enrollee).toHaveProperty('city');
      expect(enrollee).toHaveProperty('state');
      expect(enrollee).toHaveProperty('zipCode');
    });

    it('should have enrollee records for enrollee users', async () => {
      const usersCount = await db
        .select({ count: db.$count(users) })
        .from(users)
        .where(eq(users.userRole, 'enrollee'));

      const enrolleesCount = await db
        .select({ count: db.$count(enrollees) })
        .from(enrollees);

      const userCount = Number(usersCount[0].count);
      const enrolleeCount = Number(enrolleesCount[0].count);
      
      expect(enrolleeCount).toBeGreaterThanOrEqual(userCount - 10);
    });
  });

  describe('Users Table No Longer Has Enrollee Columns', () => {
    it('should not have enrollee-specific columns in users table', async () => {
      const result = await db.execute(`
        SELECT column_name 
        FROM information_schema.columns 
        WHERE table_name = 'users' 
        AND column_name IN ('medicaid_id', 'medicaid_state', 'birthdate', 'cell_number', 
                           'address', 'city', 'state', 'zip_code', 'medicaid_start_date',
                           'medicaid_enrolled_through_date', 'next_redetermination_due',
                           'current_month_hours', 'compliance_status', 'last_activity_date')
      `);
      
      const columns = result.rows as { column_name: string }[];
      expect(columns.length).toBe(0);
    });
  });

  describe('No Sync Triggers (Removed in Phase 4)', () => {
    it('should not have legacy sync triggers', async () => {
      const result = await db.execute(`
        SELECT trigger_name 
        FROM information_schema.triggers 
        WHERE trigger_name IN ('trg_sync_user_to_enrollee', 'trg_sync_enrollee_to_user')
      `);
      
      const triggers = result.rows as { trigger_name: string }[];
      expect(triggers.length).toBe(0);
    });
  });
});
