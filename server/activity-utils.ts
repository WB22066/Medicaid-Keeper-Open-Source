/**
 * Utility functions for activity processing
 */

export interface SplitActivityResult {
  startDate: Date;
  endDate?: Date;
  hours: number;
  warning?: string;
}

/**
 * Splits a multi-month activity into separate activities for each month
 * with hours divided proportionally based on days in each period.
 * 
 * @param startDate - Activity start date
 * @param endDate - Activity end date (optional)
 * @param totalHours - Total hours for the entire period
 * @returns Array of activities, one per month with proportional hours
 */
export function splitMultiMonthActivity(
  startDate: Date,
  endDate: Date | null | undefined,
  totalHours: number
): SplitActivityResult[] {
  const activitiesToCreate: SplitActivityResult[] = [];
  
  // If no end date, return single activity
  if (!endDate) {
    return [{
      startDate,
      hours: totalHours
    }];
  }
  
  const startYear = startDate.getFullYear();
  const startMonth = startDate.getMonth();
  const endYear = endDate.getFullYear();
  const endMonth = endDate.getMonth();
  
  // Check if dates span multiple months
  if (startYear === endYear && startMonth === endMonth) {
    // Same month - single activity
    return [{
      startDate,
      endDate,
      hours: totalHours
    }];
  }
  
  // Auto-split: Create one activity per month (UTC-safe, preserves total hours to 2 decimals)
  // Normalize to UTC midnight to avoid DST issues
  const startUTC = new Date(Date.UTC(
    startDate.getUTCFullYear(), 
    startDate.getUTCMonth(), 
    startDate.getUTCDate()
  ));
  const endUTC = new Date(Date.UTC(
    endDate.getUTCFullYear(), 
    endDate.getUTCMonth(), 
    endDate.getUTCDate()
  ));
  
  // Total days inclusive
  const totalDays = Math.floor((endUTC.getTime() - startUTC.getTime()) / (1000 * 60 * 60 * 24)) + 1;
  const hoursPerDayRaw = totalHours / totalDays;
  
  let currentUTC = new Date(startUTC);
  let allocated = 0; // track allocated hours to fix rounding remainder on last chunk
  let chunkIndex = 0;
  
  while (currentUTC <= endUTC) {
    const curYear = currentUTC.getUTCFullYear();
    const curMonth = currentUTC.getUTCMonth();
    
    // Last day of current month in UTC
    const monthEndUTC = new Date(Date.UTC(curYear, curMonth + 1, 0));
    const periodEndUTC = endUTC < monthEndUTC ? endUTC : monthEndUTC;
    
    // Days in this period inclusive
    const daysInPeriod = Math.floor((periodEndUTC.getTime() - currentUTC.getTime()) / (1000 * 60 * 60 * 24)) + 1;
    
    // Proportional hours for this chunk (round to 2dp; fix remainder on final chunk)
    let periodHours = Math.round((hoursPerDayRaw * daysInPeriod) * 100) / 100;
    chunkIndex++;
    
    // If this is the last chunk, adjust to ensure sum exactly equals original hours to 2 decimals
    const isLastChunk = periodEndUTC.getTime() === endUTC.getTime();
    if (isLastChunk) {
      const remaining = Math.round((totalHours - allocated) * 100) / 100;
      periodHours = remaining;
    } else {
      allocated = Math.round((allocated + periodHours) * 100) / 100;
    }
    
    activitiesToCreate.push({
      // Convert back to local Date objects but preserving the date components
      startDate: new Date(curYear, curMonth, currentUTC.getUTCDate()),
      endDate: new Date(periodEndUTC.getUTCFullYear(), periodEndUTC.getUTCMonth(), periodEndUTC.getUTCDate()),
      hours: periodHours,
      warning: 'Auto-split from multi-month activity'
    });
    
    // Advance to first day of next month (UTC)
    currentUTC = new Date(Date.UTC(curYear, curMonth + 1, 1));
  }
  
  return activitiesToCreate;
}
