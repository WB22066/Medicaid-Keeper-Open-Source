import { logger } from './test-logger';
import { resetTestData } from './test-data';

import { runAuthTests } from './tests/01-auth-tests';
import { runActivityTests } from './tests/02-activity-tests';
import { runExemptionTests } from './tests/03-exemption-tests';
import { runAttachmentTests } from './tests/04-attachment-tests';
import { runAdminTests } from './tests/05-admin-tests';
import { runDashboardTests } from './tests/06-dashboard-tests';
import { runViewValidationTests } from './tests/07-view-validation-tests';
import { runRedeterminationTests } from './tests/08-redetermination-tests';
import { runCleanupTests } from './tests/09-cleanup-tests';
import { runStateIsolationTests } from './tests/10-state-isolation-tests';

async function main() {
  console.log('\n');
  console.log('╔══════════════════════════════════════════════════════════════════════════╗');
  console.log('║                                                                          ║');
  console.log('║              MEDICAID KEEPER - API INTEGRATION TEST SUITE                ║');
  console.log('║                                                                          ║');
  console.log('║  Testing all APIs with all 4 roles:                                      ║');
  console.log('║  • Enrollee                                                              ║');
  console.log('║  • Case Manager                                                          ║');
  console.log('║  • State Admin                                                           ║');
  console.log('║  • Super Admin                                                           ║');
  console.log('║                                                                          ║');
  console.log('║  Config: Set TEST_ADMIN_USERNAME and TEST_ADMIN_PASSWORD                 ║');
  console.log('║  environment variables for admin access testing.                         ║');
  console.log('║                                                                          ║');
  console.log('╚══════════════════════════════════════════════════════════════════════════╝');
  console.log('\n');

  const args = process.argv.slice(2);
  const skipCleanup = args.includes('--skip-cleanup');
  const testsToRun = args.filter(a => !a.startsWith('--'));

  resetTestData();

  try {
    if (testsToRun.length === 0 || testsToRun.includes('auth')) {
      await runAuthTests();
    }

    if (testsToRun.length === 0 || testsToRun.includes('activities')) {
      await runActivityTests();
    }

    if (testsToRun.length === 0 || testsToRun.includes('exemptions')) {
      await runExemptionTests();
    }

    if (testsToRun.length === 0 || testsToRun.includes('attachments')) {
      await runAttachmentTests();
    }

    if (testsToRun.length === 0 || testsToRun.includes('admin')) {
      await runAdminTests();
    }

    if (testsToRun.length === 0 || testsToRun.includes('dashboard')) {
      await runDashboardTests();
    }

    if (testsToRun.length === 0 || testsToRun.includes('views')) {
      await runViewValidationTests();
    }

    if (testsToRun.length === 0 || testsToRun.includes('redetermination')) {
      await runRedeterminationTests();
    }

    if (testsToRun.length === 0 || testsToRun.includes('state-isolation')) {
      await runStateIsolationTests();
    }

    if (!skipCleanup && (testsToRun.length === 0 || testsToRun.includes('cleanup'))) {
      await runCleanupTests();
    }

  } catch (error: any) {
    logger.error(`Test suite crashed: ${error.message}`);
    console.error(error.stack);
  }

  const results = logger.summary();

  process.exit(results.failed > 0 ? 1 : 0);
}

main().catch(console.error);
