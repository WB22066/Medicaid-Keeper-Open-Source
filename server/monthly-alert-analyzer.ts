import { Activity, MonthlyAlertScore, AlertRule } from "@shared/schema";
import { IStorage } from "./storage";

export interface MonthlyAlertAnalysis {
  score: number; // 0-100
  riskLevel: "none" | "low" | "medium" | "high" | "critical";
  flags: string[];
  details: Record<string, any>;
}

/**
 * Analyzes all activities for a specific user/month to detect alert patterns
 * This runs at the MONTH level, looking for patterns across all activities
 */
export async function analyzeMonthlyAlertPatterns(
  activities: Activity[],
  storage: IStorage,
  userState: string
): Promise<MonthlyAlertAnalysis> {
  // Load alert rules for the user's state
  const rules = await storage.getAlertRulesByState(userState);
  const activeRules = rules.filter(r => r.active && r.ruleType === 'monthly');
  const flags: string[] = [];
  const details: Record<string, any> = {};
  let score = 0;

  // Extract unique employers/organizations from descriptions with activity IDs
  const employerMap = new Map<string, string[]>(); // employer name -> activity IDs
  activities.forEach(activity => {
    if (activity.description?.trim()) {
      // Extract employer/org name from description (it's combined with activity details)
      const desc = activity.description.toLowerCase().trim();
      if (!employerMap.has(desc)) {
        employerMap.set(desc, []);
      }
      employerMap.get(desc)!.push(activity.id);
    }
  });

  // Check multiple employers rules
  const employerCount = employerMap.size;
  details.employerCount = employerCount;
  details.employers = Array.from(employerMap.keys());
  details.employerActivities = Array.from(employerMap.entries()).map(([name, activityIds]) => ({
    employer: name,
    activityIds
  }));

  const excessiveEmployersRule = activeRules.find(r => r.ruleCode === 'multiple_employers_excessive');
  const multipleEmployersRule = activeRules.find(r => r.ruleCode === 'multiple_employers_warning');
  
  if (excessiveEmployersRule && employerCount >= (excessiveEmployersRule.thresholds as any).employerCount) {
    flags.push(excessiveEmployersRule.ruleCode);
    score += excessiveEmployersRule.points;
    details.multiple_employers_excessive = {
      message: `${employerCount} different employers in one month`,
      employerActivities: details.employerActivities
    };
  } else if (multipleEmployersRule && employerCount >= (multipleEmployersRule.thresholds as any).employerCount) {
    flags.push(multipleEmployersRule.ruleCode);
    score += multipleEmployersRule.points;
    details.multiple_employers_warning = {
      message: `${employerCount} different employers in one month`,
      employerActivities: details.employerActivities
    };
  }

  // Check overlapping hours rule
  const overlappingHoursRule = activeRules.find(r => r.ruleCode === 'overlapping_hours');
  if (overlappingHoursRule) {
    const overlaps = detectTimeOverlaps(activities);
    if (overlaps.length > 0) {
      flags.push(overlappingHoursRule.ruleCode);
      score += overlappingHoursRule.points;
      details.overlapping_hours = overlaps;
      details.overlap_count = overlaps.length;
    }
  }

  // Check out-of-range hours rule
  const outOfRangeHoursRule = activeRules.find(r => r.ruleCode === 'out_of_range_hours');
  if (outOfRangeHoursRule) {
    const dailyBreakdown = calculateDailyHoursWithActivities(activities);
    const maxHoursPerDay = (outOfRangeHoursRule.thresholds as any).maxHoursPerDay;
    const excessiveDays = Object.entries(dailyBreakdown).filter(([_, data]) => data.totalHours > maxHoursPerDay);
    if (excessiveDays.length > 0) {
      flags.push(outOfRangeHoursRule.ruleCode);
      score += outOfRangeHoursRule.points;
      details.out_of_range_hours = excessiveDays.map(([date, data]) => ({
        date,
        hours: data.totalHours,
        message: `${data.totalHours.toFixed(1)} hours reported in one day`,
        activityIds: data.activityIds
      }));
    }
  }

  // Check suspicious timing patterns rules
  const lastWeekRule = activeRules.find(r => r.ruleCode === 'suspicious_timing_late_month');
  const sameDayWeekRule = activeRules.find(r => r.ruleCode === 'suspicious_timing_same_weekday');
  
  const timingIssues = detectSuspiciousTiming(
    activities, 
    lastWeekRule ? (lastWeekRule.thresholds as any) : null,
    sameDayWeekRule ? (sameDayWeekRule.thresholds as any) : null
  );
  
  if (timingIssues.lastWeek && lastWeekRule) {
    flags.push(lastWeekRule.ruleCode);
    score += lastWeekRule.points;
    details.suspicious_timing_late_month = timingIssues.lastWeek;
  }
  
  if (timingIssues.sameDayWeek && sameDayWeekRule) {
    flags.push(sameDayWeekRule.ruleCode);
    score += sameDayWeekRule.points;
    details.suspicious_timing_same_weekday = timingIssues.sameDayWeek;
  }

  // Check round hours rule
  const roundHoursRule = activeRules.find(r => r.ruleCode === 'suspiciously_round_hours');
  if (roundHoursRule) {
    const roundHourActivities = activities.filter(a => {
      const decimal = parseFloat(a.hours) % 1;
      return decimal === 0;
    });
    const hasDecimalHours = roundHourActivities.length < activities.length;
    const minActivities = (roundHoursRule.thresholds as any).minActivities;
    if (activities.length >= minActivities && !hasDecimalHours) {
      flags.push(roundHoursRule.ruleCode);
      score += roundHoursRule.points;
      details.suspiciously_round_hours = {
        message: "All hours are exact whole numbers",
        activityIds: activities.map(a => a.id)
      };
    }
  }

  // Calculate risk level based on score
  let riskLevel: MonthlyAlertAnalysis["riskLevel"] = "none";
  if (score >= 70) riskLevel = "critical";
  else if (score >= 50) riskLevel = "high";
  else if (score >= 30) riskLevel = "medium";
  else if (score >= 15) riskLevel = "low";

  // Cap score at 100
  score = Math.min(score, 100);

  return {
    score,
    riskLevel,
    flags,
    details
  };
}

/**
 * Detect overlapping work hours between different activities
 */
function detectTimeOverlaps(activities: Activity[]): any[] {
  const overlaps: any[] = [];

  for (let i = 0; i < activities.length; i++) {
    for (let j = i + 1; j < activities.length; j++) {
      const a1 = activities[i];
      const a2 = activities[j];

      const start1 = new Date(a1.activityStartDate);
      const end1 = a1.activityEndDate ? new Date(a1.activityEndDate) : start1;
      
      const start2 = new Date(a2.activityStartDate);
      const end2 = a2.activityEndDate ? new Date(a2.activityEndDate) : start2;

      // Check for date overlap
      if (start1 <= end2 && start2 <= end1) {
        // Same dates or overlapping date ranges
        const sameDay = start1.toDateString() === start2.toDateString();
        
        if (sameDay) {
          // Both activities on same day - check if hours would realistically overlap
          // Since we have activityStartDate and activityEndDate, we'll flag same-day activities
          overlaps.push({
            activity1: {
              id: a1.id,
              description: a1.description,
              type: a1.type,
              source: a1.source,
              startDate: start1.toISOString().split('T')[0],
              endDate: end1.toISOString().split('T')[0],
              hours: a1.hours,
              attachmentCount: a1.attachmentCount || 0
            },
            activity2: {
              id: a2.id,
              description: a2.description,
              type: a2.type,
              source: a2.source,
              startDate: start2.toISOString().split('T')[0],
              endDate: end2.toISOString().split('T')[0],
              hours: a2.hours,
              attachmentCount: a2.attachmentCount || 0
            },
            message: "Multiple activities reported on same day"
          });
        }
      }
    }
  }

  return overlaps;
}


/**
 * Calculate total hours per day
 */
function calculateDailyHours(activities: Activity[]): Record<string, number> {
  const dailyHours: Record<string, number> = {};

  activities.forEach(activity => {
    const hours = parseFloat(activity.hours) || 0;
    const startDate = new Date(activity.activityStartDate);
    const endDate = activity.activityEndDate ? new Date(activity.activityEndDate) : startDate;
    
    // Calculate number of days in the activity
    const daysDiff = Math.max(1, Math.ceil((endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24)) + 1);
    const hoursPerDay = hours / daysDiff;
    
    // Distribute hours evenly across all days in the range
    const currentDate = new Date(startDate);
    for (let i = 0; i < daysDiff; i++) {
      const dateKey = currentDate.toISOString().split('T')[0];
      dailyHours[dateKey] = (dailyHours[dateKey] || 0) + hoursPerDay;
      currentDate.setDate(currentDate.getDate() + 1);
    }
  });

  return dailyHours;
}

/**
 * Calculate total hours per day WITH activity IDs for audit trail
 */
function calculateDailyHoursWithActivities(activities: Activity[]): Record<string, { totalHours: number; activityIds: string[] }> {
  const dailyBreakdown: Record<string, { totalHours: number; activityIds: string[] }> = {};

  activities.forEach(activity => {
    const hours = parseFloat(activity.hours) || 0;
    const startDate = new Date(activity.activityStartDate);
    const endDate = activity.activityEndDate ? new Date(activity.activityEndDate) : startDate;
    
    // Calculate number of days in the activity
    const daysDiff = Math.max(1, Math.ceil((endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24)) + 1);
    const hoursPerDay = hours / daysDiff;
    
    // Distribute hours evenly across all days in the range
    const currentDate = new Date(startDate);
    for (let i = 0; i < daysDiff; i++) {
      const dateKey = currentDate.toISOString().split('T')[0];
      if (!dailyBreakdown[dateKey]) {
        dailyBreakdown[dateKey] = { totalHours: 0, activityIds: [] };
      }
      dailyBreakdown[dateKey].totalHours += hoursPerDay;
      // Store activity ID if not already present
      if (!dailyBreakdown[dateKey].activityIds.includes(activity.id)) {
        dailyBreakdown[dateKey].activityIds.push(activity.id);
      }
      currentDate.setDate(currentDate.getDate() + 1);
    }
  });

  return dailyBreakdown;
}

/**
 * Detect suspicious timing patterns
 */
function detectSuspiciousTiming(
  activities: Activity[], 
  lastWeekThresholds: any | null,
  sameDayWeekThresholds: any | null
): { lastWeek?: any, sameDayWeek?: any } {
  const result: { lastWeek?: any, sameDayWeek?: any } = {};

  // Check if all activities are on the last few days of the month
  if (lastWeekThresholds && 
      typeof lastWeekThresholds.dayThreshold === 'number' && 
      typeof lastWeekThresholds.minActivities === 'number') {
    const dayOfMonthThreshold = lastWeekThresholds.dayThreshold;
    const minActivities = lastWeekThresholds.minActivities;
    const lateMonthActivities = activities.filter(a => {
      const dayOfMonth = new Date(a.activityStartDate).getDate();
      return dayOfMonth >= dayOfMonthThreshold;
    });
    
    const allLateMonth = lateMonthActivities.length === activities.length;
    
    if (activities.length >= minActivities && allLateMonth) {
      result.lastWeek = {
        message: "All activities reported in last week of month",
        activityIds: activities.map(a => a.id)
      };
    }
  }

  // Check for activities all on same day of week
  if (sameDayWeekThresholds && 
      typeof sameDayWeekThresholds.minActivities === 'number') {
    const daysOfWeek = activities.map(a => new Date(a.activityStartDate).getDay());
    const uniqueDays = new Set(daysOfWeek);
    const minActivities = sameDayWeekThresholds.minActivities;
    
    if (activities.length >= minActivities && uniqueDays.size === 1) {
      const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
      result.sameDayWeek = {
        message: `All activities on same day of week (${dayNames[daysOfWeek[0]]})`,
        activityIds: activities.map(a => a.id)
      };
    }
  }

  return result;
}
