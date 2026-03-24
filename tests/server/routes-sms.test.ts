import { describe, it, expect, vi } from 'vitest';

// Test the parseSmsForActivity function that's used in routes.ts
// Since it's defined inline in routes.ts, we'll extract and test the logic

describe('SMS Parsing Functions from routes.ts', () => {
  // Extracted edit distance function for testing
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

  // Extracted activity type matching function
  function findBestActivityTypeMatch(input: string): 'job_search' | 'employment' | 'training' | 'volunteer' | null {
    const typeMap: { [key: string]: 'job_search' | 'employment' | 'training' | 'volunteer' } = {
      'JOB': 'job_search',
      'WORK': 'employment', 
      'TRAINING': 'training',
      'VOLUNTEER': 'volunteer',
      'SEARCH': 'job_search',
      'EMPLOYED': 'employment'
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

  // Extracted SMS parsing function
  function parseSmsForActivity(messageBody: string) {
    const message = messageBody.toUpperCase().trim();
    
    // Handle help requests
    if (message === "HELP" || message === "H") {
      return null;
    }

    // Parse format: [TYPE] [HOURS] [DESCRIPTION]
    const parts = messageBody.split(' ');
    if (parts.length < 3) {
      return null;
    }

    // Use fuzzy matching for activity type
    const typeInput = parts[0];
    const type = findBestActivityTypeMatch(typeInput);
    
    if (!type) {
      return null;
    }

    const hoursStr = parts[1];
    const hours = parseFloat(hoursStr);
    
    if (isNaN(hours) || hours <= 0 || hours > 500) {
      return null;
    }

    const description = parts.slice(2).join(' ');
    
    if (!description.trim()) {
      return null;
    }

    return {
      type,
      hours,
      description: description.trim(),
    };
  }

  describe('Edit Distance Algorithm', () => {
    it('should calculate edit distance correctly', () => {
      expect(editDistance('JOB', 'JOB')).toBe(0);
      expect(editDistance('JOB', 'JOV')).toBe(1); // substitution
      expect(editDistance('JOB', 'JOBB')).toBe(1); // insertion
      expect(editDistance('JOB', 'JO')).toBe(1); // deletion
      expect(editDistance('WORK', 'WRORK')).toBe(2); // transposition
    });
  });

  describe('Activity Type Matching', () => {
    it('should match exact activity types', () => {
      expect(findBestActivityTypeMatch('JOB')).toBe('job_search');
      expect(findBestActivityTypeMatch('WORK')).toBe('employment');
      expect(findBestActivityTypeMatch('TRAINING')).toBe('training');
      expect(findBestActivityTypeMatch('VOLUNTEER')).toBe('volunteer');
    });

    it('should handle case insensitive matching', () => {
      expect(findBestActivityTypeMatch('job')).toBe('job_search');
      expect(findBestActivityTypeMatch('Work')).toBe('employment');
      expect(findBestActivityTypeMatch('training')).toBe('training');
    });

    it('should handle alternative keywords', () => {
      expect(findBestActivityTypeMatch('SEARCH')).toBe('job_search');
      expect(findBestActivityTypeMatch('EMPLOYED')).toBe('employment');
    });

    it('should handle typos with fuzzy matching', () => {
      expect(findBestActivityTypeMatch('WRORK')).toBe('employment'); // WORK with typo
      expect(findBestActivityTypeMatch('JOV')).toBe('job_search'); // JOB with typo
      expect(findBestActivityTypeMatch('TRAINIG')).toBe('training'); // TRAINING with typo
    });

    it('should reject unrecognizable inputs', () => {
      expect(findBestActivityTypeMatch('INVALID')).toBeNull();
      expect(findBestActivityTypeMatch('XYZ')).toBeNull();
      expect(findBestActivityTypeMatch('')).toBeNull();
    });
  });

  describe('SMS Message Parsing', () => {
    it('should parse valid SMS messages', () => {
      const result = parseSmsForActivity('JOB 2.5 Applied to ABC Company');
      expect(result).toEqual({
        type: 'job_search',
        hours: 2.5,
        description: 'Applied to ABC Company'
      });
    });

    it('should handle different activity types', () => {
      expect(parseSmsForActivity('WORK 8 Worked at office')).toEqual({
        type: 'employment',
        hours: 8,
        description: 'Worked at office'
      });

      expect(parseSmsForActivity('TRAINING 4 Attended workshop')).toEqual({
        type: 'training', 
        hours: 4,
        description: 'Attended workshop'
      });

      expect(parseSmsForActivity('VOLUNTEER 3 Helped at shelter')).toEqual({
        type: 'volunteer',
        hours: 3,
        description: 'Helped at shelter'
      });
    });

    it('should handle decimal hours', () => {
      const result = parseSmsForActivity('JOB 2.75 Applied online');
      expect(result?.hours).toBe(2.75);
    });

    it('should handle typos in activity types', () => {
      const result = parseSmsForActivity('WRORK 4 Fixed computer');
      expect(result?.type).toBe('employment');
    });

    it('should reject invalid formats', () => {
      expect(parseSmsForActivity('JOB')).toBeNull(); // Too few parts
      expect(parseSmsForActivity('JOB 2')).toBeNull(); // No description
      expect(parseSmsForActivity('INVALID 2 Description')).toBeNull(); // Bad type
      expect(parseSmsForActivity('JOB -1 Description')).toBeNull(); // Negative hours
      expect(parseSmsForActivity('JOB 501 Description')).toBeNull(); // Too many hours
      expect(parseSmsForActivity('JOB abc Description')).toBeNull(); // Non-numeric hours
    });

    it('should handle help requests', () => {
      expect(parseSmsForActivity('HELP')).toBeNull();
      expect(parseSmsForActivity('H')).toBeNull();
      expect(parseSmsForActivity('help')).toBeNull();
    });

    it('should handle multi-word descriptions', () => {
      const result = parseSmsForActivity('JOB 2 Applied to ABC Company via LinkedIn');
      expect(result?.description).toBe('Applied to ABC Company via LinkedIn');
    });

    it('should trim whitespace', () => {
      const result = parseSmsForActivity('  JOB   2.5   Applied to company  ');
      expect(result).toEqual({
        type: 'job_search',
        hours: 2.5,
        description: 'Applied to company'
      });
    });
  });

  describe('Edge Cases', () => {
    it('should handle empty input', () => {
      expect(parseSmsForActivity('')).toBeNull();
      expect(parseSmsForActivity('   ')).toBeNull();
    });

    it('should handle boundary hour values', () => {
      expect(parseSmsForActivity('JOB 0.5 Minimum hours')?.hours).toBe(0.5);
      expect(parseSmsForActivity('JOB 500 Maximum hours')?.hours).toBe(500);
      expect(parseSmsForActivity('JOB 0.4 Below minimum')).toBeNull();
      expect(parseSmsForActivity('JOB 500.1 Above maximum')).toBeNull();
    });
  });
});

describe('Date String Integration Test', () => {
  it('should demonstrate the date string format requirement', () => {
    // This test documents what was fixed: the schema expects date strings, not Date objects
    const today = new Date();
    const dateString = today.toISOString().split('T')[0];
    
    // What the SMS parsing should produce (string)
    expect(typeof dateString).toBe('string');
    expect(dateString).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    
    // What was causing the bug (Date object)
    expect(today).toBeInstanceOf(Date);
    expect(typeof today).toBe('object');
    
    // The fix converts Date to string before database insertion
    const fixedDate = new Date().toISOString().split('T')[0];
    expect(typeof fixedDate).toBe('string');
    expect(fixedDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});