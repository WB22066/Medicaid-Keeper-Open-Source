import { storage } from './storage';
import { analyzeMonthlyAlertPatterns } from './monthly-alert-analyzer';
import { getEnrolleeByUserId } from './storage/user-storage';

/**
 * Trigger monthly alert analysis for a specific user/month
 * This should be called whenever activities are created, edited, or deleted
 */
export async function triggerMonthlyAlertAnalysis(
  userId: string,
  year: number,
  month: number // 1-based month (1-12) to match storage.getActivitiesByMonth convention
): Promise<void> {
  try {
    console.log(`🔍 Triggering monthly alert analysis for user ${userId}, ${year}-${month}`);

    // Get user to determine state
    const user = await storage.getUser(userId);
    const enrolleeData = await getEnrolleeByUserId(userId);
    if (!user || !enrolleeData?.medicaidState) {
      console.log(`⚠️ User ${userId} has no medicaid state, skipping alert analysis`);
      return;
    }

    // Get all activities for this user/month (month is 1-12)
    const activities = await storage.getActivitiesByMonth(userId, year, month);

    // Analyze patterns using state-specific alert rules
    const analysis = await analyzeMonthlyAlertPatterns(activities, storage, enrolleeData.medicaidState);

    // Write individual alerts to user_alerts table (transaction-safe)
    try {
      // Collect all monthly pattern alerts to write in a single transaction
      const alertsToWrite: Array<{ alertData: any; activityIds: string[] }> = [];
      
      // Note: Activity-level alerts are written in real-time by alert-detector when attachments are processed
      // This ensures immediate detection of duplicate documents, name mismatches, etc.
      // Monthly trigger focuses only on pattern-based alerts that require analyzing multiple activities together
      
      // Prepare each monthly pattern flag as an alert with linked activities
      for (const flagCode of analysis.flags) {
        const flagDetails = analysis.details[flagCode];
        if (!flagDetails) continue;
        
        // Extract activity IDs from flag details
        let activityIds: string[] = [];
        if (flagDetails.activityIds) {
          activityIds = Array.isArray(flagDetails.activityIds) ? flagDetails.activityIds : [flagDetails.activityIds];
        } else if (flagDetails.employerActivities) {
          // For multiple employers, collect all activity IDs
          activityIds = flagDetails.employerActivities.flatMap((emp: any) => emp.activityIds || []);
        } else if (Array.isArray(flagDetails)) {
          // For overlaps and out-of-range hours
          activityIds = flagDetails.flatMap((item: any) => item.activityIds || [item.activity1?.id, item.activity2?.id].filter(Boolean));
        }
        // Deduplicate activity IDs to avoid unique constraint violations
        activityIds = [...new Set(activityIds)];
        
        // Determine severity based on flag code
        let severity = 'medium';
        if (flagCode.includes('excessive') || flagCode === 'overlapping_hours') {
          severity = 'high';
        } else if (flagCode.includes('warning')) {
          severity = 'low';
        }
        
        // Get points for this rule from active rules
        const rules = await storage.getAlertRulesByState(enrolleeData.medicaidState);
        const rule = rules.find((r: any) => r.ruleCode === flagCode);
        const points = rule?.points || 0;
        
        // Create readable message
        let message = flagDetails.message || flagCode.replace(/_/g, ' ');
        if (Array.isArray(flagDetails) && flagDetails.length > 0) {
          message = flagDetails[0].message || message;
        }
        
        const metadataDetails = Array.isArray(flagDetails)
          ? { items: flagDetails }
          : flagDetails;

        alertsToWrite.push({
          alertData: {
            userId,
            year,
            month,
            alertType: flagCode,
            severity,
            points,
            message,
            metadata: {
              source: 'monthly_analysis',
              riskLevel: analysis.riskLevel,
              totalScore: analysis.score,
              ...metadataDetails
            }
          },
          activityIds
        });
      }
      
      // Write all alerts in a single transaction (atomic operation)
      await storage.replaceUserAlertsForMonth(userId, year, month, alertsToWrite);
      
      console.log(`✅ Monthly alert analysis complete: score=${analysis.score}, risk=${analysis.riskLevel}, flags=${analysis.flags.length}, alerts written to user_alerts table`);
    } catch (alertWriteError) {
      console.error('⚠️ Failed to write alerts to user_alerts table (non-fatal):', alertWriteError);
      console.log(`✅ Monthly alert analysis complete: score=${analysis.score}, risk=${analysis.riskLevel}, flags=${analysis.flags.length}`);
    }
  } catch (error) {
    console.error('⚠️ Failed to run monthly alert analysis (non-fatal):', error);
  }
}
