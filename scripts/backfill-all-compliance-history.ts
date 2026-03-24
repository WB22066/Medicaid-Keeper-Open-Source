import { db } from '../server/db';
import { users } from '../shared/schema';
import { sql } from 'drizzle-orm';

async function backfillAllCompliance() {
  console.log('📊 Backfilling all missing compliance records for enrollees...\n');
  
  // Get all enrollees with their creation dates
  const enrollees = await db
    .select({
      id: users.id,
      email: users.email,
      firstName: users.firstName,
      lastName: users.lastName,
      createdAt: users.createdAt,
    })
    .from(users)
    .where(sql`${users.userRole} = 'enrollee'`);
  
  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1; // 1-12
  
  let totalBackfilled = 0;
  
  for (const enrollee of enrollees) {
    const enrollmentDate = new Date(enrollee.createdAt);
    const enrollmentYear = enrollmentDate.getFullYear();
    const enrollmentMonth = enrollmentDate.getMonth() + 1; // 1-12
    
    console.log(`\n👤 Processing ${enrollee.firstName} ${enrollee.lastName} (${enrollee.email})`);
    console.log(`   Enrolled: ${enrollmentYear}-${String(enrollmentMonth).padStart(2, '0')}`);
    
    // Generate all months from enrollment to current
    const monthsToBackfill: { year: number; month: number }[] = [];
    let year = enrollmentYear;
    let month = enrollmentMonth;
    
    while (year < currentYear || (year === currentYear && month <= currentMonth)) {
      monthsToBackfill.push({ year, month });
      
      // Move to next month
      month++;
      if (month > 12) {
        month = 1;
        year++;
      }
    }
    
    console.log(`   Expected months: ${monthsToBackfill.length}`);
    
    // Check which months already exist
    const existingRecords = await db.execute(
      sql`
        SELECT year, month 
        FROM monthly_compliance_history 
        WHERE user_id = ${enrollee.id}
        ORDER BY year, month
      `
    );
    
    const existingMonths = new Set(
      existingRecords.rows.map((r: any) => `${r.year}-${r.month}`)
    );
    
    console.log(`   Existing records: ${existingMonths.size}`);
    
    // Backfill missing months
    let backfilledCount = 0;
    for (const { year, month } of monthsToBackfill) {
      const key = `${year}-${month}`;
      if (!existingMonths.has(key)) {
        try {
          await db.execute(
            sql`SELECT recalc_user_month(${enrollee.id}, ${year}, ${month})`
          );
          console.log(`   ✅ Created ${year}-${String(month).padStart(2, '0')}`);
          backfilledCount++;
          totalBackfilled++;
        } catch (error) {
          console.error(`   ❌ Failed to create ${year}-${String(month).padStart(2, '0')}:`, error);
        }
      }
    }
    
    if (backfilledCount === 0) {
      console.log(`   ✓ Already complete (no missing months)`);
    } else {
      console.log(`   📊 Backfilled ${backfilledCount} month(s)`);
    }
  }
  
  console.log(`\n\n✅ Backfill complete! Created ${totalBackfilled} compliance record(s) across ${enrollees.length} enrollee(s).`);
  process.exit(0);
}

backfillAllCompliance().catch((error) => {
  console.error('❌ Fatal error:', error);
  process.exit(1);
});
