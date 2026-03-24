import { storage } from "./storage";

// Helper function to calculate edit distance for fuzzy matching
function editDistance(s1: string, s2: string): number {
  const dp: number[][] = Array(s1.length + 1).fill(null).map(() => Array(s2.length + 1).fill(0));
  
  for (let i = 0; i <= s1.length; i++) {
    for (let j = 0; j <= s2.length; j++) {
      if (i === 0) {
        dp[i][j] = j;
      } else if (j === 0) {
        dp[i][j] = i;
      } else if (s1[i - 1] === s2[j - 1]) {
        dp[i][j] = dp[i - 1][j - 1];
      } else {
        dp[i][j] = 1 + Math.min(dp[i][j - 1], dp[i - 1][j], dp[i - 1][j - 1]);
      }
    }
  }
  
  return dp[s1.length][s2.length];
}

// Helper function to find the best matching activity type with typo tolerance
function findBestActivityTypeMatch(input: string): 'employment' | 'work-programs' | 'educational-programs' | 'community-service' | null {
  const typeMap: { [key: string]: 'employment' | 'work-programs' | 'educational-programs' | 'community-service' } = {
    'EMP': 'employment',
    'EMPLOYMENT': 'employment',
    'JOB': 'employment',
    'WORK': 'work-programs',
    'WORK-P': 'work-programs',
    'PROGRAMS': 'work-programs',
    'EDU': 'educational-programs',
    'EDUCATION': 'educational-programs',
    'TRAINING': 'educational-programs',
    'COMM': 'community-service',
    'COMMUNITY': 'community-service',
    'VOLUNTEER': 'community-service',
    'SERVICE': 'community-service'
  };
  
  const inputUpper = input.toUpperCase();
  
  // First try exact match
  if (typeMap[inputUpper]) {
    return typeMap[inputUpper];
  }
  
  // If no exact match, try fuzzy matching
  const validTypes = Object.keys(typeMap);
  let bestMatch = '';
  let bestDistance = Infinity;
  
  for (const validType of validTypes) {
    const distance = editDistance(inputUpper, validType);
    
    // Allow up to 2 character differences for reasonable typos
    if (distance <= 2 && distance < bestDistance) {
      bestDistance = distance;
      bestMatch = validType;
    }
  }
  
  // Return the best match if found, otherwise null
  if (bestMatch && bestDistance <= 2) {
    return typeMap[bestMatch];
  }
  
  return null;
}

// Validate if content is meaningful for activity description
export function isValidActivityDescription(description: string): boolean {
  if (!description || typeof description !== 'string') {
    return false;
  }
  
  // Remove whitespace and check minimum length
  const trimmed = description.trim();
  if (trimmed.length < 3) {
    return false;
  }
  
  // Check if it's only special characters or meaningless content
  const specialCharsOnly = /^[^a-zA-Z0-9\s]*$/.test(trimmed);
  if (specialCharsOnly) {
    return false;
  }
  
  // Check if it contains at least one letter or number
  const hasAlphanumeric = /[a-zA-Z0-9]/.test(trimmed);
  if (!hasAlphanumeric) {
    return false;
  }
  
  // Reject common meaningless patterns
  const meaninglessPatterns = [
    /^\?+$/,               // Question marks only
    /^!+$/,                // Exclamation marks only
    /^\.{2,}$/,            // Multiple periods
    /^-{2,}$/,             // Multiple dashes
    /^_{2,}$/,             // Multiple underscores
    /^test$/i,             // Just "test"
    /^a+$/i,               // Just repeated 'a'
    /^x+$/i,               // Just repeated 'x'
    /^[0-9]+$/             // Just numbers
  ];
  
  return !meaninglessPatterns.some(pattern => pattern.test(trimmed));
}

// Extract hours from content
export function extractHours(content: string): number {
  // Look for patterns like "2.5 hours", "worked 8", "4h", "1.5hr"
  const hourPatterns = [
    /(\d+(?:\.\d+)?)\s*(?:hours?|hrs?|h)\b/i,
    /worked?\s+(\d+(?:\.\d+)?)/i,
    /(\d+(?:\.\d+)?)\s*h\b/i,
    /for\s+(\d+(?:\.\d+)?)\s*(?:hours?|hrs?)/i
  ];

  for (const pattern of hourPatterns) {
    const match = content.match(pattern);
    if (match) {
      const hours = parseFloat(match[1]);
      if (hours > 0 && hours <= 500) {
        return hours;
      }
    }
  }

  // Default to 1 hour if no specific time found
  return 1;
}

// Parse SMS text into activity data (original SMS format: TYPE HOURS DESCRIPTION)
export function parseSmsForActivity(messageBody: string) {
  const message = messageBody.toUpperCase().trim();
  
  // Handle help requests
  if (message === "HELP" || message === "H") {
    return null;
  }
  
  // Handle status requests
  if (message === "STATUS" || message === "S") {
    return null;
  }

  // Parse format: [TYPE] [HOURS] [DESCRIPTION]
  const parts = messageBody.split(' ');
  if (parts.length < 3) {
    return null;
  }

  // Use fuzzy matching for activity type
  const typeInput = parts[0];
  console.log(`🔍 SMS Parser: Attempting to match activity type: "${typeInput}"`);
  const type = findBestActivityTypeMatch(typeInput);
  
  if (!type) {
    console.log(`❌ No activity type match found for: "${typeInput}"`);
    return null;
  }
  
  console.log(`✅ SMS Parser: Matched "${typeInput}" to type: "${type}"`);

  const hoursStr = parts[1];
  const hours = parseFloat(hoursStr);
  
  if (isNaN(hours) || hours <= 0 || hours > 500) {
    console.log(`❌ Invalid hours: "${hoursStr}"`);
    return null;
  }

  const description = parts.slice(2).join(' ');
  
  // Use shared validation for description
  if (!isValidActivityDescription(description)) {
    console.log(`❌ Invalid description: "${description}"`);
    return null;
  }

  return {
    type,
    hours,
    description: description.trim(),
  };
}

// Parse email content for activity (uses email subject/body format)
export function parseEmailForActivity(subject: string, body: string, hasAttachments: boolean = false) {
  const content = `${subject} ${body}`;
  
  // Determine activity type from content patterns (fallback approach)
  const activityPatterns = {
    employment: /(?:job|work|shift|hours|employment|salary|wage|paycheck|office|company|applied)/i,
    'educational-programs': /(?:training|course|class|learn|study|education|workshop|certification|skill)/i,
    'community-service': /(?:volunteer|community|help|charity|nonprofit|service|donation)/i,
    'work-programs': /(?:program|placement|assignment|project)/i,
  };

  let activityType: 'employment' | 'work-programs' | 'educational-programs' | 'community-service' = 'employment';
  let maxScore = 0;

  for (const [type, pattern] of Object.entries(activityPatterns)) {
    const matches = content.match(pattern);
    const score = matches ? matches.length : 0;
    if (score > maxScore) {
      maxScore = score;
      activityType = type as any;
    }
  }

  // Determine the description from subject or body
  let description = subject || body.substring(0, 100) + (body.length > 100 ? '...' : '');
  
  // Validate the description content using shared validation
  // If there are attachments, allow placeholder description (will be enhanced after document parsing)
  if (!isValidActivityDescription(description)) {
    if (hasAttachments) {
      description = 'Activity from document'; // Placeholder - will be enhanced by document parser
    } else {
      throw new Error('Invalid activity description. Please provide a meaningful description of your activity.');
    }
  }
  
  return {
    type: activityType,
    hours: extractHours(content),
    description: description.trim()
  };
}

// Get user stats for SMS status requests
export async function getUserStats(userId: string) {
  const currentDate = new Date();
  const currentMonth = currentDate.getMonth();
  const currentYear = currentDate.getFullYear();
  
  const lastMonth = currentMonth === 0 ? 11 : currentMonth - 1;
  const lastYear = currentMonth === 0 ? currentYear - 1 : currentYear;
  
  const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun",
                      "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  
  const currentMonthName = monthNames[currentMonth];
  const lastMonthName = monthNames[lastMonth];
  
  // Get activities for current and last month
  const currentMonthStart = new Date(currentYear, currentMonth, 1);
  const currentMonthEnd = new Date(currentYear, currentMonth + 1, 0, 23, 59, 59);
  const lastMonthStart = new Date(lastYear, lastMonth, 1);
  const lastMonthEnd = new Date(lastYear, lastMonth + 1, 0, 23, 59, 59);
  
  const [currentMonthActivities, lastMonthActivities] = await Promise.all([
    storage.getActivitiesByDateRange(userId, currentMonthStart, currentMonthEnd),
    storage.getActivitiesByDateRange(userId, lastMonthStart, lastMonthEnd)
  ]);
  
  const currentHours = currentMonthActivities.reduce((sum, activity) => sum + parseFloat(activity.hours.toString()), 0);
  const lastHours = lastMonthActivities.reduce((sum, activity) => sum + parseFloat(activity.hours.toString()), 0);
  
  return `${currentMonthName}: ${currentHours} hours\n${lastMonthName}: ${lastHours} hours`;
}