/**
 * Fuzzy Name Matching Utility
 * 
 * Uses fuzzball (JavaScript port of FuzzyWuzzy/TheFuzz) to find the best name matches
 * from a list of enrollee candidates. Supports configurable confidence thresholds and
 * handles common name variations (middle names, initials, hyphenated names).
 * 
 * Scoring thresholds:
 * - ≥90: High confidence auto-match
 * - 75-89: Possible match (needs review)
 * - <75: No match
 */

import * as fuzz from 'fuzzball';

export interface EnrolleeCandidate {
  id: string;
  firstName: string | null;
  lastName: string | null;
  middleName?: string | null;
  medicaidId?: string | null;
  email?: string | null;
  birthdate?: Date | string | null;
  address?: string | null;
  city?: string | null;
  zipCode?: string | null;
}

export interface MatchContext {
  inputDob?: string | null;
  inputAddress?: string | null;
  inputCity?: string | null;
  inputZipCode?: string | null;
}

export interface NameMatchResult {
  candidate: EnrolleeCandidate;
  score: number;
  confidence: 'high' | 'possible' | 'none';
  matchedOn: string;
  dobMatch?: boolean;
  addressMatch?: boolean;
  zipMatch?: boolean;
  boostedScore?: number;
}

export interface FuzzyMatchConfig {
  highConfidenceThreshold?: number;
  possibleMatchThreshold?: number;
  maxResults?: number;
}

const DEFAULT_CONFIG: Required<FuzzyMatchConfig> = {
  highConfidenceThreshold: 90,
  possibleMatchThreshold: 75,
  maxResults: 10,
};

const DOB_MATCH_BOOST = 15;
const ADDRESS_MATCH_BOOST = 10;
const ZIP_MATCH_BOOST = 5;

/**
 * Normalizes a date to YYYY-MM-DD format for comparison.
 * Handles Date objects, ISO strings, and various date formats.
 */
function normalizeDate(date: Date | string | null | undefined): string | null {
  if (!date) return null;
  
  try {
    let d: Date;
    if (date instanceof Date) {
      d = date;
    } else {
      const parsed = new Date(date);
      if (isNaN(parsed.getTime())) return null;
      d = parsed;
    }
    return d.toISOString().split('T')[0];
  } catch {
    return null;
  }
}

/**
 * Normalizes an address for comparison:
 * - Lowercase
 * - Remove common abbreviations variations (st/street, ave/avenue, etc.)
 * - Remove punctuation
 * - Collapse spaces
 */
function normalizeAddress(address: string | null | undefined): string {
  if (!address) return '';
  
  return address
    .toLowerCase()
    .trim()
    .replace(/\bstreet\b/g, 'st')
    .replace(/\bavenue\b/g, 'ave')
    .replace(/\bboulevard\b/g, 'blvd')
    .replace(/\bdrive\b/g, 'dr')
    .replace(/\broad\b/g, 'rd')
    .replace(/\blane\b/g, 'ln')
    .replace(/\bcourt\b/g, 'ct')
    .replace(/\bapartment\b/g, 'apt')
    .replace(/\bsuite\b/g, 'ste')
    .replace(/[.,#]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Compares two dates for equality.
 */
function datesMatch(date1: Date | string | null | undefined, date2: string | null | undefined): boolean {
  const norm1 = normalizeDate(date1);
  const norm2 = normalizeDate(date2);
  if (!norm1 || !norm2) return false;
  return norm1 === norm2;
}

/**
 * Compares addresses with fuzzy matching.
 * Returns true if addresses are similar enough (>= 85% match).
 */
function addressesMatch(
  candidateAddress: string | null | undefined,
  candidateCity: string | null | undefined,
  inputAddress: string | null | undefined,
  inputCity: string | null | undefined
): boolean {
  const candAddr = normalizeAddress(candidateAddress);
  const candCity = normalizeAddress(candidateCity);
  const inAddr = normalizeAddress(inputAddress);
  const inCity = normalizeAddress(inputCity);
  
  if (!candAddr || !inAddr) return false;
  
  const fullCandidate = `${candAddr} ${candCity}`.trim();
  const fullInput = `${inAddr} ${inCity}`.trim();
  
  const score = fuzz.token_set_ratio(fullCandidate, fullInput);
  return score >= 85;
}

/**
 * Compares ZIP codes (first 5 digits only).
 */
function zipCodesMatch(zip1: string | null | undefined, zip2: string | null | undefined): boolean {
  if (!zip1 || !zip2) return false;
  const norm1 = zip1.replace(/\D/g, '').substring(0, 5);
  const norm2 = zip2.replace(/\D/g, '').substring(0, 5);
  return norm1.length >= 5 && norm2.length >= 5 && norm1 === norm2;
}

/**
 * Normalizes a name string for comparison:
 * - Lowercase
 * - Trim whitespace
 * - Remove punctuation (except hyphens in names)
 * - Collapse multiple spaces
 */
function normalizeName(name: string | null | undefined): string {
  if (!name) return '';
  
  return name
    .toLowerCase()
    .trim()
    .replace(/[.,'"!?;:()[\]{}]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Extracts name parts from a full name string.
 * Handles formats like:
 * - "John Smith"
 * - "Smith, John"
 * - "John Michael Smith"
 * - "John M. Smith"
 * - "John Smith-Jones"
 */
function parseNameParts(fullName: string): { firstName: string; lastName: string; middleName: string } {
  const normalized = normalizeName(fullName);
  
  if (normalized.includes(',')) {
    const [lastName, rest] = normalized.split(',').map(s => s.trim());
    const restParts = rest.split(' ').filter(Boolean);
    return {
      firstName: restParts[0] || '',
      lastName: lastName || '',
      middleName: restParts.slice(1).join(' '),
    };
  }
  
  const parts = normalized.split(' ').filter(Boolean);
  if (parts.length === 1) {
    return { firstName: parts[0], lastName: '', middleName: '' };
  } else if (parts.length === 2) {
    return { firstName: parts[0], lastName: parts[1], middleName: '' };
  } else {
    return {
      firstName: parts[0],
      lastName: parts[parts.length - 1],
      middleName: parts.slice(1, -1).join(' '),
    };
  }
}

/**
 * Generates multiple name variations for comparison to handle:
 * - First Last
 * - Last, First
 * - First Middle Last
 * - First M Last (initial)
 * - First Last-Hyphenated
 */
function generateNameVariations(firstName: string, lastName: string, middleName?: string): string[] {
  const variations: string[] = [];
  const fn = normalizeName(firstName);
  const ln = normalizeName(lastName);
  const mn = normalizeName(middleName);
  
  if (!fn && !ln) return variations;
  
  if (fn && ln) {
    variations.push(`${fn} ${ln}`);
    variations.push(`${ln} ${fn}`);
    variations.push(`${ln}, ${fn}`);
  }
  
  if (fn && !ln) variations.push(fn);
  if (ln && !fn) variations.push(ln);
  
  if (mn && fn && ln) {
    variations.push(`${fn} ${mn} ${ln}`);
    variations.push(`${ln}, ${fn} ${mn}`);
    const initial = mn.charAt(0);
    variations.push(`${fn} ${initial} ${ln}`);
    variations.push(`${fn} ${initial}. ${ln}`);
  }
  
  return Array.from(new Set(variations));
}

/**
 * Calculates the best fuzzy match score between an input name and candidate variations.
 * Uses multiple fuzzball algorithms and returns the highest score:
 * - ratio: Direct character comparison
 * - partial_ratio: Substring matching (good for partial names)
 * - token_sort_ratio: Order-independent word matching
 * - token_set_ratio: Handles repeated/extra words
 */
function calculateBestScore(inputVariations: string[], candidateVariations: string[]): number {
  let bestScore = 0;
  
  for (const input of inputVariations) {
    for (const candidate of candidateVariations) {
      const ratio = fuzz.ratio(input, candidate);
      const partialRatio = fuzz.partial_ratio(input, candidate);
      const tokenSortRatio = fuzz.token_sort_ratio(input, candidate);
      const tokenSetRatio = fuzz.token_set_ratio(input, candidate);
      
      const maxScore = Math.max(ratio, partialRatio, tokenSortRatio, tokenSetRatio);
      if (maxScore > bestScore) {
        bestScore = maxScore;
      }
    }
  }
  
  return bestScore;
}

/**
 * Finds the best name matches from a list of enrollee candidates.
 * 
 * @param inputName - The name to search for (from document/message)
 * @param candidates - List of enrollee records to search through
 * @param config - Optional configuration for thresholds and max results
 * @returns Ranked list of matches with scores and confidence levels
 * 
 * @example
 * const candidates = [
 *   { id: '1', firstName: 'John', lastName: 'Smith' },
 *   { id: '2', firstName: 'Jane', lastName: 'Doe' },
 *   { id: '3', firstName: 'Jon', lastName: 'Smyth' },
 * ];
 * 
 * const results = findBestNameMatches('John Smith', candidates);
 * // Returns: [
 * //   { candidate: {...}, score: 100, confidence: 'high', matchedOn: 'first_last' },
 * //   { candidate: {...}, score: 85, confidence: 'possible', matchedOn: 'first_last' },
 * // ]
 */
export function findBestNameMatches(
  inputName: string,
  candidates: EnrolleeCandidate[],
  config?: FuzzyMatchConfig,
  context?: MatchContext
): NameMatchResult[] {
  const cfg = { ...DEFAULT_CONFIG, ...config };
  
  if (!inputName || !candidates.length) {
    return [];
  }
  
  const inputParts = parseNameParts(inputName);
  const inputVariations = generateNameVariations(
    inputParts.firstName,
    inputParts.lastName,
    inputParts.middleName
  );
  
  if (inputVariations.length === 0) {
    inputVariations.push(normalizeName(inputName));
  }
  
  const results: NameMatchResult[] = [];
  
  for (const candidate of candidates) {
    const candidateVariations = generateNameVariations(
      candidate.firstName || '',
      candidate.lastName || '',
      candidate.middleName || undefined
    );
    
    if (candidateVariations.length === 0) {
      const fullName = [candidate.firstName, candidate.lastName].filter(Boolean).join(' ');
      if (fullName) candidateVariations.push(normalizeName(fullName));
    }
    
    if (candidateVariations.length === 0) continue;
    
    const nameScore = calculateBestScore(inputVariations, candidateVariations);
    
    // Calculate DOB and address match boosts
    let dobMatch = false;
    let addressMatch = false;
    let zipMatch = false;
    let boost = 0;
    
    if (context) {
      if (context.inputDob && candidate.birthdate) {
        dobMatch = datesMatch(candidate.birthdate, context.inputDob);
        if (dobMatch) boost += DOB_MATCH_BOOST;
      }
      
      if (context.inputAddress && candidate.address) {
        addressMatch = addressesMatch(
          candidate.address,
          candidate.city,
          context.inputAddress,
          context.inputCity
        );
        if (addressMatch) boost += ADDRESS_MATCH_BOOST;
      }
      
      if (!addressMatch && context.inputZipCode && candidate.zipCode) {
        zipMatch = zipCodesMatch(candidate.zipCode, context.inputZipCode);
        if (zipMatch) boost += ZIP_MATCH_BOOST;
      }
    }
    
    // Apply boost, capped at 100
    const boostedScore = Math.min(100, nameScore + boost);
    
    let confidence: 'high' | 'possible' | 'none';
    if (boostedScore >= cfg.highConfidenceThreshold) {
      confidence = 'high';
    } else if (boostedScore >= cfg.possibleMatchThreshold) {
      confidence = 'possible';
    } else {
      confidence = 'none';
    }
    
    const matchedOnParts = ['name'];
    if (dobMatch) matchedOnParts.push('dob');
    if (addressMatch) matchedOnParts.push('address');
    if (zipMatch) matchedOnParts.push('zip');
    
    results.push({
      candidate,
      score: nameScore,
      boostedScore: boost > 0 ? boostedScore : undefined,
      confidence,
      matchedOn: matchedOnParts.join('+'),
      dobMatch,
      addressMatch,
      zipMatch,
    });
  }
  
  // Sort by boosted score (or regular score if no boost)
  results.sort((a, b) => (b.boostedScore ?? b.score) - (a.boostedScore ?? a.score));
  
  return results.slice(0, cfg.maxResults);
}

/**
 * Finds matches above a minimum threshold.
 * Convenience wrapper that filters out low-confidence matches.
 * 
 * @param inputName - The name to search for
 * @param candidates - List of enrollee records
 * @param minScore - Minimum score to include (default: 75)
 * @returns Matches with score >= minScore
 */
export function findMatchesAboveThreshold(
  inputName: string,
  candidates: EnrolleeCandidate[],
  minScore: number = 75
): NameMatchResult[] {
  const results = findBestNameMatches(inputName, candidates);
  return results.filter(r => r.score >= minScore);
}

/**
 * Attempts to find a single high-confidence match.
 * Returns the top match only if it's high confidence and significantly
 * better than the second-best match.
 * 
 * @param inputName - The name to search for
 * @param candidates - List of enrollee records
 * @param config - Optional configuration
 * @returns The best match if high confidence, null otherwise
 */
export function findSingleBestMatch(
  inputName: string,
  candidates: EnrolleeCandidate[],
  config?: FuzzyMatchConfig,
  context?: MatchContext
): NameMatchResult | null {
  const cfg = { ...DEFAULT_CONFIG, ...config };
  const results = findBestNameMatches(inputName, candidates, { ...cfg, maxResults: 2 }, context);
  
  if (results.length === 0) return null;
  
  const best = results[0];
  
  if (best.confidence !== 'high') return null;
  
  if (results.length === 1) return best;
  
  const second = results[1];
  const scoreDiff = best.score - second.score;
  if (scoreDiff >= 10 || second.confidence === 'none') {
    return best;
  }
  
  return null;
}

/**
 * Checks if an input name matches a specific enrollee.
 * Useful for confirming a suspected match.
 * 
 * @param inputName - The name to check
 * @param enrollee - The enrollee to match against
 * @returns Match result with score and confidence
 */
export function checkNameMatch(
  inputName: string,
  enrollee: EnrolleeCandidate,
  config?: FuzzyMatchConfig
): NameMatchResult {
  const results = findBestNameMatches(inputName, [enrollee], config);
  return results[0] || {
    candidate: enrollee,
    score: 0,
    confidence: 'none',
    matchedOn: 'name',
  };
}

export { normalizeName, parseNameParts, generateNameVariations };
