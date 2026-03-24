import { db } from "../server/db";
import { users, enrollees, activities, userAlerts, userAlertActivities } from "../shared/schema";
import { eq, and, sql, inArray } from "drizzle-orm";
import { analyzeMonthlyAlertPatterns } from "../server/monthly-alert-analyzer";
import { triggerMonthlyAlertAnalysis } from "../server/monthly-alert-trigger";
import { storage } from "../server/storage";
import crypto from "crypto";

const TEST_PREFIX = "ALERT_TEST_";
const TEST_STATE = "MD";

const TEST_MONTHS = [
  { year: 2025, month: 10 },
  { year: 2025, month: 11 },
  { year: 2025, month: 12 },
];

interface TestScenario {
  name: string;
  ruleCode: string;
  description: string;
  expectedSeverity: string;
  expectedPoints: number;
  createActivities: (userId: string, year: number, month: number) => Promise<string[]>;
}

interface TestResult {
  scenario: string;
  ruleCode: string;
  month: string;
  expected: string;
  found: boolean;
  alertCount: number;
  alertDetails: any[];
  analysisScore: number;
  analysisRiskLevel: string;
  analysisFlags: string[];
  pass: boolean;
  notes: string;
}

const createdUserIds: string[] = [];
const createdActivityIds: string[] = [];

function dateInMonth(year: number, month: number, day: number): Date {
  return new Date(year, month - 1, day, 12, 0, 0);
}

function dayOfWeekInMonth(year: number, month: number, dayOfWeek: number, occurrence: number): Date {
  const firstDay = new Date(year, month - 1, 1);
  let first = firstDay.getDay();
  let diff = dayOfWeek - first;
  if (diff < 0) diff += 7;
  const day = 1 + diff + (occurrence - 1) * 7;
  return new Date(year, month - 1, day, 12, 0, 0);
}

async function createTestUser(scenarioKey: string): Promise<string> {
  const uniqueId = crypto.randomBytes(4).toString("hex");
  const username = `${TEST_PREFIX}${scenarioKey}_${uniqueId}`;
  const email = `${username}@test.example.com`;

  const [user] = await db
    .insert(users)
    .values({
      username,
      password: "not_a_real_password_hash",
      email,
      firstName: `Test${scenarioKey}`,
      lastName: `AlertUser`,
      userRole: "enrollee",
      emailVerified: true,
    })
    .returning();

  await db.insert(enrollees).values({
    userId: user.id,
    medicaidId: `ALERTTEST${uniqueId}`,
    medicaidState: TEST_STATE,
    birthdate: new Date(1990, 0, 15),
    address: "123 Alert Test St",
    city: "Baltimore",
    state: "MD",
    zipCode: "21201",
  });

  createdUserIds.push(user.id);
  console.log(`  Created test user: ${username} (${user.id})`);
  return user.id;
}

async function createActivity(
  userId: string,
  type: string,
  description: string,
  hours: string,
  startDate: Date,
  endDate?: Date
): Promise<string> {
  const [activity] = await db
    .insert(activities)
    .values({
      userId,
      type: type as any,
      description,
      hours,
      activityStartDate: startDate,
      activityEndDate: endDate || startDate,
      source: "web",
    })
    .returning();
  createdActivityIds.push(activity.id);
  return activity.id;
}

const scenarios: TestScenario[] = [
  {
    name: "Multiple Employers Warning (5+ employers)",
    ruleCode: "multiple_employers_warning",
    description: "5 activities each with a different employer description should trigger warning-level alert",
    expectedSeverity: "low",
    expectedPoints: 15,
    createActivities: async (userId, year, month) => {
      const ids: string[] = [];
      for (let i = 1; i <= 5; i++) {
        ids.push(
          await createActivity(
            userId,
            "employment",
            `employer ${i} acme corp division ${i}`,
            "4",
            dateInMonth(year, month, i * 3),
          )
        );
      }
      return ids;
    },
  },
  {
    name: "Multiple Employers Excessive (8+ employers)",
    ruleCode: "multiple_employers_excessive",
    description: "8 activities each with a different employer description should trigger excessive-level alert",
    expectedSeverity: "high",
    expectedPoints: 30,
    createActivities: async (userId, year, month) => {
      const ids: string[] = [];
      for (let i = 1; i <= 8; i++) {
        ids.push(
          await createActivity(
            userId,
            "employment",
            `company ${i} totally different org ${i}`,
            "3",
            dateInMonth(year, month, i * 2),
          )
        );
      }
      return ids;
    },
  },
  {
    name: "Overlapping Hours (same day activities)",
    ruleCode: "overlapping_hours",
    description: "Multiple activities on the exact same day should trigger overlapping hours alert",
    expectedSeverity: "high",
    expectedPoints: 25,
    createActivities: async (userId, year, month) => {
      const ids: string[] = [];
      const sameDay = dateInMonth(year, month, 10);
      ids.push(await createActivity(userId, "employment", "morning job at warehouse", "6", sameDay));
      ids.push(await createActivity(userId, "employment", "afternoon shift at restaurant", "6", sameDay));
      ids.push(await createActivity(userId, "community-service", "evening volunteer at shelter", "4", sameDay));
      return ids;
    },
  },
  {
    name: "Out-of-Range Hours (>24 hours in a day)",
    ruleCode: "out_of_range_hours",
    description: "Activities totaling more than 24 hours on a single day should trigger out-of-range alert",
    expectedSeverity: "high",
    expectedPoints: 35,
    createActivities: async (userId, year, month) => {
      const ids: string[] = [];
      const sameDay = dateInMonth(year, month, 15);
      ids.push(await createActivity(userId, "employment", "first shift construction", "14", sameDay));
      ids.push(await createActivity(userId, "employment", "second shift delivery", "12", sameDay));
      return ids;
    },
  },
  {
    name: "Late Month Reporting (all activities day 25+)",
    ruleCode: "suspicious_timing_late_month",
    description: "5+ activities all reported on day 25 or later should trigger late month alert",
    expectedSeverity: "medium",
    expectedPoints: 10,
    createActivities: async (userId, year, month) => {
      const ids: string[] = [];
      for (let i = 0; i < 6; i++) {
        ids.push(
          await createActivity(
            userId,
            "employment",
            `late month work session ${i + 1}`,
            "3",
            dateInMonth(year, month, 25 + i),
          )
        );
      }
      return ids;
    },
  },
  {
    name: "Same Weekday Pattern (all on same day of week)",
    ruleCode: "suspicious_timing_same_weekday",
    description: "5+ activities all occurring on the same day of the week (e.g. all Wednesdays)",
    expectedSeverity: "medium",
    expectedPoints: 10,
    createActivities: async (userId, year, month) => {
      const ids: string[] = [];
      const targetWeekday = 3; // Wednesday — every month has at least 4, most have 5
      const collected: Date[] = [];
      for (let day = 1; day <= 31; day++) {
        const date = new Date(year, month - 1, day, 12, 0, 0);
        if (date.getMonth() !== month - 1) break;
        if (date.getDay() === targetWeekday) {
          collected.push(date);
        }
      }
      // If fewer than 5 of this weekday, add a second activity on one of the days
      while (collected.length < 5) {
        collected.push(collected[collected.length - 1]);
      }
      for (let i = 0; i < Math.min(collected.length, 5); i++) {
        ids.push(
          await createActivity(
            userId,
            "employment",
            `wednesday shift week ${i + 1}`,
            "8",
            collected[i],
          )
        );
      }
      return ids;
    },
  },
  {
    name: "Suspiciously Round Hours (all whole numbers)",
    ruleCode: "suspiciously_round_hours",
    description: "5+ activities all with perfectly round hour values (no decimals)",
    expectedSeverity: "medium",
    expectedPoints: 10,
    createActivities: async (userId, year, month) => {
      const ids: string[] = [];
      for (let i = 1; i <= 6; i++) {
        ids.push(
          await createActivity(
            userId,
            "employment",
            `round hours work session ${i}`,
            String(i + 3),
            dateInMonth(year, month, i * 4),
          )
        );
      }
      return ids;
    },
  },
];

async function runTest(scenario: TestScenario): Promise<TestResult[]> {
  console.log(`\n${"=".repeat(70)}`);
  console.log(`SCENARIO: ${scenario.name}`);
  console.log(`Rule: ${scenario.ruleCode}`);
  console.log(`${scenario.description}`);
  console.log(`${"=".repeat(70)}`);

  const userId = await createTestUser(scenario.ruleCode);
  const results: TestResult[] = [];

  for (const { year, month } of TEST_MONTHS) {
    const monthLabel = `${year}-${String(month).padStart(2, "0")}`;
    console.log(`\n  --- Month: ${monthLabel} ---`);

    const actIds = await scenario.createActivities(userId, year, month);
    console.log(`  Created ${actIds.length} activities`);

    await triggerMonthlyAlertAnalysis(userId, year, month);

    const monthActivities = await storage.getActivitiesByMonth(userId, year, month);
    const analysis = await analyzeMonthlyAlertPatterns(monthActivities, storage, TEST_STATE);

    const alerts = await storage.getUserAlertsForMonth(userId, year, month);
    const matchingAlerts = alerts.filter((a: any) => a.alertType === scenario.ruleCode);

    const found = analysis.flags.includes(scenario.ruleCode);
    const alertWritten = matchingAlerts.length > 0;

    const pass = found && alertWritten;

    const result: TestResult = {
      scenario: scenario.name,
      ruleCode: scenario.ruleCode,
      month: monthLabel,
      expected: `Flag "${scenario.ruleCode}" with ${scenario.expectedPoints} points`,
      found,
      alertCount: matchingAlerts.length,
      alertDetails: matchingAlerts.map((a: any) => ({
        alertType: a.alertType,
        severity: a.severity,
        points: a.points,
        message: a.message,
        reviewStatus: a.reviewStatus,
      })),
      analysisScore: analysis.score,
      analysisRiskLevel: analysis.riskLevel,
      analysisFlags: analysis.flags,
      pass,
      notes: !found
        ? "Rule did NOT detect the pattern"
        : !alertWritten
        ? "Pattern detected but alert was NOT written to database"
        : "Pattern detected and alert saved correctly",
    };

    results.push(result);

    const status = pass ? "PASS ✅" : "FAIL ❌";
    console.log(`  ${status} | Analysis flags: [${analysis.flags.join(", ")}] | Score: ${analysis.score} | Risk: ${analysis.riskLevel}`);
    console.log(`  DB alerts for this rule: ${matchingAlerts.length}`);
    if (matchingAlerts.length > 0) {
      for (const a of matchingAlerts) {
        console.log(`    - ${a.alertType} | severity=${a.severity} | points=${a.points} | "${a.message}"`);
      }
    }
  }

  return results;
}

async function cleanup() {
  console.log(`\n${"=".repeat(70)}`);
  console.log("CLEANUP: Deleting all test data...");
  console.log(`${"=".repeat(70)}`);

  if (createdActivityIds.length > 0) {
    const batchSize = 100;
    for (let i = 0; i < createdActivityIds.length; i += batchSize) {
      const batch = createdActivityIds.slice(i, i + batchSize);
      await db.delete(activities).where(inArray(activities.id, batch));
    }
    console.log(`  Deleted ${createdActivityIds.length} activities`);
  }

  if (createdUserIds.length > 0) {
    for (const uid of createdUserIds) {
      await db.delete(userAlerts).where(eq(userAlerts.userId, uid));
    }
    console.log(`  Deleted alerts for ${createdUserIds.length} users`);

    for (const uid of createdUserIds) {
      await db.delete(enrollees).where(eq(enrollees.userId, uid));
    }
    console.log(`  Deleted ${createdUserIds.length} enrollee records`);

    await db.delete(users).where(inArray(users.id, createdUserIds));
    console.log(`  Deleted ${createdUserIds.length} user records`);
  }

  console.log("  Cleanup complete.\n");
}

function generateReport(allResults: TestResult[]) {
  console.log(`\n${"#".repeat(80)}`);
  console.log(`#  ALERT RULES TEST REPORT`);
  console.log(`#  Generated: ${new Date().toISOString()}`);
  console.log(`#  Test State: ${TEST_STATE}`);
  console.log(`#  Months Tested: ${TEST_MONTHS.map((m) => `${m.year}-${String(m.month).padStart(2, "0")}`).join(", ")}`);
  console.log(`${"#".repeat(80)}\n`);

  const grouped = new Map<string, TestResult[]>();
  for (const r of allResults) {
    if (!grouped.has(r.ruleCode)) grouped.set(r.ruleCode, []);
    grouped.get(r.ruleCode)!.push(r);
  }

  let totalPass = 0;
  let totalFail = 0;

  for (const [ruleCode, results] of grouped) {
    const scenarioName = results[0].scenario;
    const allPassed = results.every((r) => r.pass);
    const statusIcon = allPassed ? "✅ PASS" : "❌ FAIL";

    console.log(`${"─".repeat(70)}`);
    console.log(`${statusIcon} | ${scenarioName}`);
    console.log(`Rule Code: ${ruleCode}`);
    console.log(`${"─".repeat(70)}`);

    for (const r of results) {
      const icon = r.pass ? "✅" : "❌";
      totalPass += r.pass ? 1 : 0;
      totalFail += r.pass ? 0 : 1;

      console.log(`  ${icon} Month ${r.month}:`);
      console.log(`     Expected: ${r.expected}`);
      console.log(`     Pattern detected: ${r.found ? "YES" : "NO"}`);
      console.log(`     Alert written to DB: ${r.alertCount > 0 ? "YES" : "NO"} (${r.alertCount} alert(s))`);
      console.log(`     Analysis score: ${r.analysisScore} | Risk level: ${r.analysisRiskLevel}`);
      console.log(`     All flags found: [${r.analysisFlags.join(", ")}]`);
      if (r.alertDetails.length > 0) {
        for (const d of r.alertDetails) {
          console.log(`     Alert: type=${d.alertType}, severity=${d.severity}, points=${d.points}`);
          console.log(`            message="${d.message}"`);
          console.log(`            reviewStatus=${d.reviewStatus}`);
        }
      }
      console.log(`     Notes: ${r.notes}`);
    }
    console.log();
  }

  console.log(`${"=".repeat(70)}`);
  console.log(`SUMMARY`);
  console.log(`${"=".repeat(70)}`);
  console.log(`Total scenarios: ${grouped.size}`);
  console.log(`Total month-tests: ${allResults.length}`);
  console.log(`Passed: ${totalPass}`);
  console.log(`Failed: ${totalFail}`);
  console.log(`Pass rate: ${((totalPass / allResults.length) * 100).toFixed(1)}%`);

  if (totalFail > 0) {
    console.log(`\nFailed tests:`);
    for (const r of allResults.filter((r) => !r.pass)) {
      console.log(`  ❌ ${r.scenario} — ${r.month}: ${r.notes}`);
    }
  }

  console.log(`\nNOTE: Activity-level rules (name_mismatch, duplicate_document, missing_information, invalid_data)`);
  console.log(`require S3 attachments and document parsing infrastructure. These will be tested separately.`);
  console.log(`${"=".repeat(70)}\n`);
}

async function main() {
  console.log("🔍 Starting Alert Rules Integration Test...\n");

  const allResults: TestResult[] = [];

  try {
    for (const scenario of scenarios) {
      const results = await runTest(scenario);
      allResults.push(...results);
    }

    generateReport(allResults);
  } catch (error) {
    console.error("\n💥 TEST ERROR:", error);
  } finally {
    await cleanup();
  }

  const failed = allResults.filter((r) => !r.pass);
  if (failed.length > 0) {
    console.log(`\n❌ ${failed.length} test(s) failed. See report above for details.`);
    process.exit(1);
  } else {
    console.log(`\n✅ All ${allResults.length} tests passed!`);
    process.exit(0);
  }
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
