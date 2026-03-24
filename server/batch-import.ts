import * as XLSX from 'xlsx';
import { IStorage } from './storage';
import { insertActivitySchema, Activity, enrollees } from '@shared/schema';
import { sendEmail, generateCredentialChangeEmail } from './sendgrid';
import { splitMultiMonthActivity } from './activity-utils';
import { db } from './db';
import { eq } from 'drizzle-orm';
import { caseManagerStorage } from './storage/case-manager-storage';
import { appConfig } from './config/app-config';

// Helper to get all enrollees as a map by userId
async function getAllEnrolleesMap(): Promise<Map<string, typeof enrollees.$inferSelect>> {
  const allEnrollees = await db.select().from(enrollees);
  const map = new Map<string, typeof enrollees.$inferSelect>();
  for (const enrollee of allEnrollees) {
    map.set(enrollee.userId, enrollee);
  }
  return map;
}

function parseDate(value: any): Date | null {
  if (!value) return null;
  
  if (value instanceof Date) {
    return value;
  }
  
  if (typeof value === 'number') {
    const excelEpoch = new Date(1899, 11, 30);
    const msPerDay = 24 * 60 * 60 * 1000;
    const date = new Date(excelEpoch.getTime() + value * msPerDay);
    if (!isNaN(date.getTime())) {
      return date;
    }
  }
  
  const strValue = String(value).trim();
  if (!strValue) return null;
  
  const formats = [
    /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/,
    /^(\d{1,2})-(\d{1,2})-(\d{4})$/,
    /^(\d{4})-(\d{1,2})-(\d{1,2})$/,
    /^(\d{4})\/(\d{1,2})\/(\d{1,2})$/,
  ];
  
  for (const format of formats) {
    const match = strValue.match(format);
    if (match) {
      const [, a, b, c] = match;
      let year: number, month: number, day: number;
      
      if (c.length === 4) {
        month = parseInt(a, 10);
        day = parseInt(b, 10);
        year = parseInt(c, 10);
      } else {
        year = parseInt(a, 10);
        month = parseInt(b, 10);
        day = parseInt(c, 10);
      }
      
      const date = new Date(year, month - 1, day);
      if (!isNaN(date.getTime())) {
        return date;
      }
    }
  }
  
  const parsed = new Date(strValue);
  if (!isNaN(parsed.getTime())) {
    return parsed;
  }
  
  return null;
}

export interface ParsedColumn {
  columnName: string;
  sampleData: (string | number | null)[];
}

export interface ParseResult {
  headers: string[];
  rows: Record<string, any>[];
  totalRows: number;
  parsedColumns: ParsedColumn[];
}

export interface ImportError {
  row: number;
  data: Record<string, any>;
  error: string;
}

export interface ActivityImportRow {
  row: number;
  status: 'added' | 'deleted' | 'skipped' | 'error';
  data: Record<string, any>;
  message: string;
}

export interface ImportResult {
  successCount: number;
  errorCount: number;
  errors: ImportError[];
  importReport: ActivityImportRow[];
  totalRows: number;
  importedActivityIds?: string[]; // IDs of successfully imported activities for fraud detection
}

export function parseSpreadsheet(fileBuffer: Buffer, fileType: 'xlsx' | 'csv'): ParseResult {
  const workbook = XLSX.read(fileBuffer, { type: 'buffer' });
  const sheetName = workbook.SheetNames[0];
  const worksheet = workbook.Sheets[sheetName];
  
  const rawData: any[][] = XLSX.utils.sheet_to_json(worksheet, { header: 1 });
  
  if (rawData.length === 0) {
    throw new Error('File is empty');
  }

  const firstRow = rawData[0];
  const hasHeaders = firstRow.every((cell: any) => typeof cell === 'string');
  
  let headers: string[];
  let dataRows: any[][];
  
  if (hasHeaders) {
    headers = firstRow.map((h: any) => String(h || '').trim());
    dataRows = rawData.slice(1);
  } else {
    headers = firstRow.map((_: any, idx: number) => `Column ${String.fromCharCode(65 + idx)}`);
    dataRows = rawData;
  }
  
  const rows = dataRows
    .filter(row => row.some(cell => cell !== null && cell !== undefined && cell !== ''))
    .map(row => {
      const obj: Record<string, any> = {};
      headers.forEach((header, idx) => {
        obj[header] = row[idx] ?? null;
      });
      return obj;
    });
  
  const parsedColumns: ParsedColumn[] = headers.map((header, idx) => ({
    columnName: header,
    sampleData: rows.slice(0, 5).map(row => row[header]),
  }));
  
  return {
    headers,
    rows,
    totalRows: rows.length,
    parsedColumns,
  };
}

export function suggestColumnMapping(headers: string[]): Record<string, string | null> {
  const mapping: Record<string, string | null> = {};
  
  const patterns: Record<string, RegExp[]> = {
    username: [/username/i, /user.*name/i, /login/i],
    medicaid_id: [/medicaid.*id/i, /medicaid.*#/i, /medicaid.*number/i, /med.*id/i],
    type: [/type/i, /activity.*type/i, /category/i],
    activity_date: [/activity.*start.*date/i, /start.*date/i, /^date$/i, /when/i],
    activity_end_date: [/activity.*end.*date/i, /end.*date/i],
    hours: [/hours/i, /time/i, /duration/i],
    description: [/description/i, /desc/i, /notes/i, /details/i, /what/i],
    delete_flag: [/delete/i, /remove/i, /delete.*flag/i],
    
    // Organization fields (must be checked before generic email/phone)
    organizationName: [/organization.*name/i, /org.*name/i, /company.*name/i, /employer.*name/i, /business.*name/i],
    organizationType: [/organization.*type/i, /org.*type/i, /company.*type/i, /employer.*type/i, /business.*type/i],
    organizationAddress: [/organization.*address/i, /org.*address/i, /company.*address/i, /employer.*address/i, /work.*address/i],
    organizationPhone: [/organization.*phone/i, /org.*phone/i, /company.*phone/i, /employer.*phone/i, /work.*phone/i, /business.*phone/i],
    
    // Personnel fields (must be checked before generic email/phone)
    recipientName: [/recipient.*name/i, /payee.*name/i, /employee.*name/i],
    supervisorName: [/supervisor.*name/i, /manager.*name/i, /boss.*name/i, /contact.*name/i],
    supervisorPhone: [/supervisor.*phone/i, /manager.*phone/i, /boss.*phone/i, /contact.*phone/i],
    supervisorEmail: [/supervisor.*email/i, /manager.*email/i, /boss.*email/i, /contact.*email/i],
    positionTitle: [/position.*title/i, /job.*title/i, /title/i, /role/i, /position/i],
    
    // Generic enrollee email/phone (broader patterns as fallback, checked after specific org/supervisor patterns)
    email: [/email/i, /e-?mail/i],
    phone: [/phone/i, /cell/i, /mobile/i, /tel/i],
    
    // Employment field - require "rate", "hourly", or "wage" to be present
    payRate: [/pay.*rate/i, /hourly.*rate/i, /hourly.*wage/i, /wage.*rate/i, /^wage$/i, /^salary$/i, /^hourly$/i, /compensation.*rate/i],
    
    // Exemption fields (existing)
    exemptionName: [/exemption.*name/i, /exemption/i, /type.*exemption/i],
    exemptionAbbreviation: [/abbreviation/i, /abbrev/i, /code/i],
    effectiveDate: [/effective.*date/i, /start.*date/i, /begin.*date/i],
    expirationDate: [/expiration.*date/i, /end.*date/i, /expire.*date/i],
    isPermanent: [/permanent/i, /is.*permanent/i],
    applicationNotes: [/notes/i, /application.*notes/i, /comment/i],
    approvalDate: [/approval.*date/i, /approved.*date/i, /approved/i],
  };
  
  headers.forEach(header => {
    let matched = false;
    for (const [field, regexList] of Object.entries(patterns)) {
      if (regexList.some(regex => regex.test(header))) {
        mapping[header] = field;
        matched = true;
        break;
      }
    }
    if (!matched) {
      mapping[header] = null;
    }
  });
  
  return mapping;
}

export async function importActivities(
  storage: IStorage,
  rows: Record<string, any>[],
  columnMapping: Record<string, string>,
  performedByUserId: string,
  assignedState?: string | null
): Promise<ImportResult> {
  const errors: ImportError[] = [];
  const importReport: ActivityImportRow[] = [];
  const importedActivityIds: string[] = []; // Track IDs for fraud detection
  let successCount = 0;
  
  const reverseMapping: Record<string, string> = {};
  Object.entries(columnMapping).forEach(([col, field]) => {
    if (field) reverseMapping[field] = col;
  });
  
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const rowNum = i + 2;
    
    try {
      const deleteFlag = row[reverseMapping.delete_flag]?.toString().trim().toLowerCase();
      const username = row[reverseMapping.username]?.toString().trim();
      const email = row[reverseMapping.email]?.toString().trim();
      const phone = row[reverseMapping.phone]?.toString().trim();
      const medicaidId = row[reverseMapping.medicaid_id]?.toString().trim();
      
      if (!username && !email && !phone && !medicaidId) {
        const errorMsg = 'Missing enrollee identifier (username, email, phone, or medicaid_id required)';
        errors.push({
          row: rowNum,
          data: row,
          error: errorMsg,
        });
        importReport.push({
          row: rowNum,
          status: 'error',
          data: row,
          message: errorMsg,
        });
        continue;
      }
      
      let user;
      if (username) {
        user = await storage.getUserByUsername(username);
      }
      if (!user && email) {
        user = await storage.getUserByEmail(email);
      }
      if (!user && phone) {
        user = await storage.getUserByPhoneNumber(phone);
      }
      if (!user && medicaidId) {
        const allUsers = await storage.getAllUsers();
        const enrolleesMapForSearch = await getAllEnrolleesMap();
        user = allUsers.find(u => {
          const enrolleeData = enrolleesMapForSearch.get(u.id);
          return enrolleeData?.medicaidId === medicaidId;
        });
      }
      
      if (!user) {
        const errorMsg = `Enrollee not found (searched: ${[username, email, phone, medicaidId].filter(Boolean).join(', ')})`;
        errors.push({
          row: rowNum,
          data: row,
          error: errorMsg,
        });
        importReport.push({
          row: rowNum,
          status: 'error',
          data: row,
          message: errorMsg,
        });
        continue;
      }
      
      // Get enrollee data for this user
      const userEnrolleeData = await db.select().from(enrollees).where(eq(enrollees.userId, user.id)).limit(1).then(rows => rows[0] || null);
      
      if (assignedState && userEnrolleeData?.medicaidState !== assignedState) {
        const errorMsg = `Access denied: Enrollee belongs to state ${userEnrolleeData?.medicaidState}, not ${assignedState}`;
        errors.push({
          row: rowNum,
          data: row,
          error: errorMsg,
        });
        importReport.push({
          row: rowNum,
          status: 'error',
          data: row,
          message: errorMsg,
        });
        continue;
      }
      
      // Handle delete operation
      if (deleteFlag === 'yes') {
        const description = row[reverseMapping.description]?.toString().trim() || '';
        const activityDateRaw = row[reverseMapping.activity_date];
        
        if (!description) {
          const errorMsg = 'Description is required to identify activity for deletion';
          errors.push({
            row: rowNum,
            data: row,
            error: errorMsg,
          });
          importReport.push({
            row: rowNum,
            status: 'error',
            data: row,
            message: errorMsg,
          });
          continue;
        }
        
        if (!activityDateRaw) {
          const errorMsg = 'Activity date is required to identify activity for deletion';
          errors.push({
            row: rowNum,
            data: row,
            error: errorMsg,
          });
          importReport.push({
            row: rowNum,
            status: 'error',
            data: row,
            message: errorMsg,
          });
          continue;
        }
        
        // Parse the activity date (pass raw value to handle Excel serial numbers)
        const activityDate = parseDate(activityDateRaw);
        if (!activityDate) {
          const errorMsg = `Invalid date format for deletion: ${activityDateRaw}`;
          errors.push({
            row: rowNum,
            data: row,
            error: errorMsg,
          });
          importReport.push({
            row: rowNum,
            status: 'error',
            data: row,
            message: errorMsg,
          });
          continue;
        }
        
        // Find activities matching enrollee, date, and description
        const userActivities = await storage.getActivities(user.id);
        const matchingActivities = userActivities.filter((activity: any) => {
          const activityStartDate = new Date(activity.activityStartDate);
          const activityEndDate = activity.activityEndDate ? new Date(activity.activityEndDate) : null;
          
          // Match date: activity date should fall within the activity's date range
          const dateMatches = activityStartDate.toISOString().split('T')[0] === activityDate.toISOString().split('T')[0] ||
            (activityEndDate && activityDate >= activityStartDate && activityDate <= activityEndDate);
          
          // Match description exactly
          const descriptionMatches = activity.description === description;
          
          return dateMatches && descriptionMatches;
        });
        
        if (matchingActivities.length === 0) {
          const formattedDate = `${(activityDate.getMonth() + 1).toString().padStart(2, '0')}/${activityDate.getDate().toString().padStart(2, '0')}/${activityDate.getFullYear()}`;
          const errorMsg = `No activity found matching date "${formattedDate}" and description "${description}"`;
          errors.push({
            row: rowNum,
            data: row,
            error: errorMsg,
          });
          importReport.push({
            row: rowNum,
            status: 'error',
            data: row,
            message: errorMsg,
          });
          continue;
        }
        
        // Delete all matching activities
        for (const activity of matchingActivities) {
          await storage.deleteActivity(user.id, activity.id);
        }
        
        const deletedCount = matchingActivities.length;
        importReport.push({
          row: rowNum,
          status: 'deleted',
          data: row,
          message: `Deleted ${deletedCount} activity(ies) matching date and description`,
        });
        
        successCount++;
        continue;
      }
      
      const activityType = row[reverseMapping.type]?.toString().trim().toLowerCase();
      const hours = parseFloat(row[reverseMapping.hours]?.toString() || '0');
      const description = row[reverseMapping.description]?.toString().trim() || '';
      const activityDateRaw = row[reverseMapping.activity_date];
      const activityEndDateRaw = reverseMapping.activity_end_date ? row[reverseMapping.activity_end_date] : null;
      const source = reverseMapping.source ? row[reverseMapping.source]?.toString().trim() : 'batch_import';
      
      // Extract new optional fields
      const organizationName = reverseMapping.organizationName ? row[reverseMapping.organizationName]?.toString().trim() : undefined;
      const organizationType = reverseMapping.organizationType ? row[reverseMapping.organizationType]?.toString().trim() : undefined;
      const organizationAddress = reverseMapping.organizationAddress ? row[reverseMapping.organizationAddress]?.toString().trim() : undefined;
      const organizationPhone = reverseMapping.organizationPhone ? row[reverseMapping.organizationPhone]?.toString().trim() : undefined;
      const recipientName = reverseMapping.recipientName ? row[reverseMapping.recipientName]?.toString().trim() : undefined;
      const supervisorName = reverseMapping.supervisorName ? row[reverseMapping.supervisorName]?.toString().trim() : undefined;
      const supervisorPhone = reverseMapping.supervisorPhone ? row[reverseMapping.supervisorPhone]?.toString().trim() : undefined;
      const supervisorEmail = reverseMapping.supervisorEmail ? row[reverseMapping.supervisorEmail]?.toString().trim() : undefined;
      const positionTitle = reverseMapping.positionTitle ? row[reverseMapping.positionTitle]?.toString().trim() : undefined;
      
      // Extract payRate with currency normalization
      let payRate: number | undefined;
      if (reverseMapping.payRate && row[reverseMapping.payRate]) {
        let rawPayRate = row[reverseMapping.payRate]?.toString().trim();
        
        // Step 1: Remove currency symbols, codes, and unit suffixes
        rawPayRate = rawPayRate.replace(/[A-Za-z$/€£¥]+/g, '').trim();
        
        // Step 2: Remove any residual punctuation except digits, commas, periods, and spaces
        // This handles cases like "15,50/hr" → "15,50" or "15.50 per hour" → "15.50"
        rawPayRate = rawPayRate.replace(/[^0-9,.\s]/g, '').trim();
        
        // Step 3: Robust locale-aware normalization:
        // Find the rightmost separator (comma or period only - spaces are always thousands separators)
        // If followed by exactly 2 digits at end → it's the decimal separator
        // All other separators are thousands separators (remove them)
        const lastCommaIndex = rawPayRate.lastIndexOf(',');
        const lastPeriodIndex = rawPayRate.lastIndexOf('.');
        
        const lastSepIndex = Math.max(lastCommaIndex, lastPeriodIndex);
        
        let normalizedPayRate = rawPayRate;
        if (lastSepIndex >= 0) {
          const afterSep = rawPayRate.substring(lastSepIndex + 1);
          const isDecimalSep = /^\d{2}$/.test(afterSep); // Exactly 2 digits after separator
          
          if (isDecimalSep) {
            // Rightmost separator is decimal separator
            // Remove all other separators (including spaces), then replace decimal separator with period
            const beforeSep = rawPayRate.substring(0, lastSepIndex);
            const cleanedBefore = beforeSep.replace(/[,.\s]/g, '');
            normalizedPayRate = cleanedBefore + '.' + afterSep;
          } else {
            // No decimal separator detected, remove all separators as thousands separators
            normalizedPayRate = rawPayRate.replace(/[,.\s]/g, '');
          }
        } else {
          // No comma or period found, just remove spaces
          normalizedPayRate = rawPayRate.replace(/\s/g, '');
        }
        
        // Keep only digits and decimal point
        normalizedPayRate = normalizedPayRate.replace(/[^0-9.]/g, '');
        
        const parsedPayRate = parseFloat(normalizedPayRate);
        if (!isNaN(parsedPayRate) && parsedPayRate > 0) {
          payRate = parsedPayRate;
        }
      }
      
      if (!activityType) {
        const errorMsg = 'Activity type is required';
        errors.push({
          row: rowNum,
          data: row,
          error: errorMsg,
        });
        importReport.push({
          row: rowNum,
          status: 'error',
          data: row,
          message: errorMsg,
        });
        continue;
      }
      
      const validTypes = ['employment', 'work-programs', 'educational-programs', 'community-service'];
      const normalizedType = activityType.replace(/\s+/g, '-');
      if (!validTypes.includes(normalizedType)) {
        const errorMsg = `Invalid activity type: ${activityType}. Must be one of: ${validTypes.join(', ')}`;
        errors.push({
          row: rowNum,
          data: row,
          error: errorMsg,
        });
        importReport.push({
          row: rowNum,
          status: 'error',
          data: row,
          message: errorMsg,
        });
        continue;
      }
      
      if (!hours || hours < 0.5) {
        const errorMsg = 'Hours must be at least 0.5';
        errors.push({
          row: rowNum,
          data: row,
          error: errorMsg,
        });
        importReport.push({
          row: rowNum,
          status: 'error',
          data: row,
          message: errorMsg,
        });
        continue;
      }
      
      if (!description) {
        const errorMsg = 'Description is required';
        errors.push({
          row: rowNum,
          data: row,
          error: errorMsg,
        });
        importReport.push({
          row: rowNum,
          status: 'error',
          data: row,
          message: errorMsg,
        });
        continue;
      }
      
      let activityDate: Date;
      if (activityDateRaw) {
        const parsedDate = parseDate(activityDateRaw);
        if (!parsedDate) {
          const errorMsg = `Invalid date format: ${activityDateRaw}`;
          errors.push({
            row: rowNum,
            data: row,
            error: errorMsg,
          });
          importReport.push({
            row: rowNum,
            status: 'error',
            data: row,
            message: errorMsg,
          });
          continue;
        }
        activityDate = parsedDate;
      } else {
        activityDate = new Date();
      }
      
      let activityEndDate: Date | undefined;
      if (activityEndDateRaw) {
        const parsedEndDate = parseDate(activityEndDateRaw);
        if (!parsedEndDate) {
          const errorMsg = `Invalid end date format: ${activityEndDateRaw}`;
          errors.push({
            row: rowNum,
            data: row,
            error: errorMsg,
          });
          importReport.push({
            row: rowNum,
            status: 'error',
            data: row,
            message: errorMsg,
          });
          continue;
        }
        activityEndDate = parsedEndDate;
      }
      
      // Validate activity date is not before user's enrollment date
      const enrollmentDate = userEnrolleeData?.medicaidStartDate || user.createdAt;
      if (enrollmentDate) {
        const enrollmentDay = new Date(new Date(enrollmentDate).getFullYear(), new Date(enrollmentDate).getMonth(), new Date(enrollmentDate).getDate());
        const activityDay = new Date(activityDate.getFullYear(), activityDate.getMonth(), activityDate.getDate());
        
        if (activityDay < enrollmentDay) {
          const formatDate = (d: Date) => `${d.getMonth() + 1}/${d.getDate()}/${d.getFullYear()}`;
          const errorMsg = `Activity start date (${formatDate(activityDate)}) cannot be before enrollment date (${formatDate(new Date(enrollmentDate))}). No activities or exemptions are allowed before enrollment.`;
          errors.push({
            row: rowNum,
            data: row,
            error: errorMsg,
          });
          importReport.push({
            row: rowNum,
            status: 'error',
            data: row,
            message: errorMsg,
          });
          continue;
        }
      }
      
      // Check if activity spans multiple months and auto-split if needed
      const activitiesToCreate = splitMultiMonthActivity(activityDate, activityEndDate, hours);
      const isSplit = activitiesToCreate.length > 1;
      
      // Create all split activities
      const existingActivities = await storage.getActivities(user.id);
      let addedCount = 0;
      
      for (const activity of activitiesToCreate) {
        const activityDescription = isSplit 
          ? `${description} (split into separate records per month)`
          : description;
          
        const isDuplicate = existingActivities.some((existing: any) => {
          const sameDate = new Date(existing.activityStartDate).toISOString().split('T')[0] === activity.startDate.toISOString().split('T')[0];
          const sameType = existing.type === normalizedType;
          const sameHours = parseFloat(existing.hours) === activity.hours;
          const sameDescription = existing.description.trim().toLowerCase() === activityDescription.trim().toLowerCase();
          
          return sameDate && sameType && sameHours && sameDescription;
        });
        
        if (isDuplicate) {
          continue; // Skip duplicates silently for auto-split activities
        }
        
        const activityData: any = {
          type: normalizedType as any,
          hours: activity.hours.toString(),
          description: activityDescription,
          activityStartDate: activity.startDate.toISOString(),
          source: source || 'batch_import',
        };
        
        if (activity.endDate) {
          activityData.activityEndDate = activity.endDate.toISOString();
        }
        
        // Add optional organization fields
        if (organizationName) activityData.organizationName = organizationName;
        if (organizationType) activityData.organizationType = organizationType;
        if (organizationAddress) activityData.organizationAddress = organizationAddress;
        if (organizationPhone) activityData.organizationPhone = organizationPhone;
        
        // Add optional personnel fields
        if (recipientName) activityData.recipientName = recipientName;
        if (supervisorName) activityData.supervisorName = supervisorName;
        if (supervisorPhone) activityData.supervisorPhone = supervisorPhone;
        if (supervisorEmail) activityData.supervisorEmail = supervisorEmail;
        if (positionTitle) activityData.positionTitle = positionTitle;
        
        // Add optional employment field
        if (payRate) activityData.payRate = payRate.toString();
        
        const validatedData = insertActivitySchema.parse(activityData);
        const createdActivity = await storage.createActivity(user.id, validatedData);
        importedActivityIds.push(createdActivity.id); // Track for fraud detection
        addedCount++;
      }
      
      if (addedCount > 0) {
        const message = activitiesToCreate.length > 1 
          ? `Activity auto-split into ${activitiesToCreate.length} monthly periods (${addedCount} added, ${activitiesToCreate.length - addedCount} duplicates skipped)`
          : 'Activity added successfully';
        
        importReport.push({
          row: rowNum,
          status: 'added',
          data: row,
          message,
        });
        
        successCount += addedCount;
      } else {
        const skipMsg = 'All activities skipped (duplicates)';
        importReport.push({
          row: rowNum,
          status: 'skipped',
          data: row,
          message: skipMsg,
        });
      }
    } catch (error: any) {
      const errorMsg = error.message || 'Unknown error occurred';
      errors.push({
        row: rowNum,
        data: row,
        error: errorMsg,
      });
      importReport.push({
        row: rowNum,
        status: 'error',
        data: row,
        message: errorMsg,
      });
    }
  }
  
  return {
    successCount,
    errorCount: errors.length,
    errors,
    importReport,
    totalRows: rows.length,
    importedActivityIds, // For fraud detection triggering
  };
}

export function generateActivityImportReportCSV(reportRows: ActivityImportRow[], originalHeaders: string[]): string {
  const reportData = reportRows.map(reportRow => {
    const row: any = { 
      ...reportRow.data, 
      STATUS: reportRow.status.toUpperCase(), 
      MESSAGE: reportRow.message, 
      ROW_NUMBER: reportRow.row 
    };
    return row;
  });
  
  const headers = ['ROW_NUMBER', 'STATUS', 'MESSAGE', ...originalHeaders];
  
  const csvRows = [headers.join(',')];
  
  reportData.forEach(row => {
    const values = headers.map(header => {
      const value = row[header] ?? '';
      const formattedValue = header === 'ROW_NUMBER' ? value : formatValueForCSV(value);
      const strValue = String(formattedValue).replace(/"/g, '""');
      return `"${strValue}"`;
    });
    csvRows.push(values.join(','));
  });
  
  return csvRows.join('\n');
}

function formatValueForCSV(value: any): string {
  if (value === null || value === undefined || value === '') {
    return '';
  }
  
  // Check if it's an Excel serial number (dates are typically 25000-50000 range for 1968-2036)
  if (typeof value === 'number' && value > 25000 && value < 50000 && Number.isInteger(value)) {
    const excelEpoch = new Date(1899, 11, 30);
    const msPerDay = 24 * 60 * 60 * 1000;
    const date = new Date(excelEpoch.getTime() + value * msPerDay);
    if (!isNaN(date.getTime())) {
      const month = String(date.getMonth() + 1).padStart(2, '0');
      const day = String(date.getDate()).padStart(2, '0');
      const year = date.getFullYear();
      return `${month}/${day}/${year}`;
    }
  }
  
  // Check if it's a Date object or ISO date string
  const dateValue = value instanceof Date ? value : new Date(value);
  if (!isNaN(dateValue.getTime()) && typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value)) {
    const month = String(dateValue.getMonth() + 1).padStart(2, '0');
    const day = String(dateValue.getDate()).padStart(2, '0');
    const year = dateValue.getFullYear();
    return `${month}/${day}/${year}`;
  }
  
  return String(value);
}

export interface ExemptionImportRow {
  row: number;
  status: 'added' | 'updated' | 'deleted' | 'error' | 'skipped';
  data: Record<string, any>;
  message: string;
}

export interface ExemptionImportResult {
  successCount: number;
  errorCount: number;
  importReport: ExemptionImportRow[];
  totalRows: number;
  emailsSent: { userId: string; exemptionId: string; type: 'added' | 'updated' | 'deleted' }[];
}

function parseBoolean(value: any): boolean {
  if (value === null || value === undefined || value === '') return false;
  const str = String(value).toLowerCase().trim();
  return str === 'yes' || str === 'true' || str === '1';
}

export async function importExemptions(
  storage: IStorage,
  rows: Record<string, any>[],
  columnMapping: Record<string, string>,
  performedByUserId: string,
  assignedState?: string | null
): Promise<ExemptionImportResult> {
  const importReport: ExemptionImportRow[] = [];
  let successCount = 0;
  const emailsSent: { userId: string; exemptionId: string; type: 'added' | 'updated' | 'deleted' }[] = [];
  
  const reverseMapping: Record<string, string> = {};
  Object.entries(columnMapping).forEach(([col, field]) => {
    if (field) reverseMapping[field] = col;
  });
  
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const rowNum = i + 2;
    
    try {
      const deleteFlag = row[reverseMapping.delete_flag]?.toString().trim().toLowerCase();
      const username = row[reverseMapping.username]?.toString().trim();
      const email = row[reverseMapping.email]?.toString().trim();
      const phone = row[reverseMapping.phone]?.toString().trim();
      const medicaidId = row[reverseMapping.medicaid_id]?.toString().trim();
      
      if (!username && !email && !phone && !medicaidId) {
        importReport.push({
          row: rowNum,
          status: 'error',
          data: row,
          message: 'Missing enrollee identifier (username, email, phone, or medicaid_id required)',
        });
        continue;
      }
      
      let user;
      if (username) {
        user = await storage.getUserByUsername(username);
      }
      if (!user && email) {
        user = await storage.getUserByEmail(email);
      }
      if (!user && phone) {
        user = await storage.getUserByPhoneNumber(phone);
      }
      if (!user && medicaidId) {
        const allUsers = await storage.getAllUsers();
        const enrolleesMapForSearch = await getAllEnrolleesMap();
        user = allUsers.find(u => {
          const enrolleeData = enrolleesMapForSearch.get(u.id);
          return enrolleeData?.medicaidId === medicaidId;
        });
      }
      
      if (!user) {
        importReport.push({
          row: rowNum,
          status: 'error',
          data: row,
          message: `Enrollee not found (searched: ${[username, email, phone, medicaidId].filter(Boolean).join(', ')})`,
        });
        continue;
      }
      
      // Get enrollee data for exemption import
      const exemptionEnrolleeData = await db.select().from(enrollees).where(eq(enrollees.userId, user.id)).limit(1).then(rows => rows[0] || null);
      
      if (assignedState && exemptionEnrolleeData?.medicaidState !== assignedState) {
        importReport.push({
          row: rowNum,
          status: 'error',
          data: row,
          message: `Access denied: Enrollee belongs to state ${exemptionEnrolleeData?.medicaidState}, not ${assignedState}`,
        });
        continue;
      }
      
      const exemptionName = row[reverseMapping.exemptionName]?.toString().trim();
      const exemptionAbbr = row[reverseMapping.exemptionAbbreviation]?.toString().trim();
      
      const exemptionIdentifier = exemptionName || exemptionAbbr;
      
      if (!exemptionIdentifier) {
        importReport.push({
          row: rowNum,
          status: 'error',
          data: row,
          message: 'Missing exemption identifier (exemptionName or exemptionAbbreviation required)',
        });
        continue;
      }
      
      const allExemptions = await storage.getAllMedicaidExemptions();
      let exemption = allExemptions.find(ex => 
        ex.exemptionName === exemptionIdentifier ||
        ex.abbreviation === exemptionIdentifier
      );
      
      if (!exemption) {
        importReport.push({
          row: rowNum,
          status: 'error',
          data: row,
          message: `Exemption '${exemptionIdentifier}' not found in the system`,
        });
        continue;
      }
      
      if (deleteFlag === 'yes') {
        const userExemptions = await storage.getUserExemptionHistory(user.id);
        const matchingExemptions = userExemptions.filter(ue => ue.medicaidExemptionId === exemption!.id);
        
        if (matchingExemptions.length === 0) {
          importReport.push({
            row: rowNum,
            status: 'error',
            data: row,
            message: `No exemption found for deletion (enrollee: ${user.username}, exemption: ${exemption.exemptionName})`,
          });
          continue;
        }
        
        for (const ue of matchingExemptions) {
          await storage.deleteUserExemptionHistory(ue.id);
          emailsSent.push({ userId: user.id, exemptionId: ue.id, type: 'deleted' });
        }
        
        importReport.push({
          row: rowNum,
          status: 'deleted',
          data: row,
          message: `Deleted ${matchingExemptions.length} exemption(s)`,
        });
        successCount++;
        continue;
      }
      
      const effectiveDateRaw = row[reverseMapping.effectiveDate];
      const expirationDateRaw = row[reverseMapping.expirationDate];
      const isPermanent = parseBoolean(row[reverseMapping.isPermanent]);
      const approvalDateRaw = row[reverseMapping.approvalDate];
      const applicationNotes = row[reverseMapping.applicationNotes]?.toString().trim() || '';
      
      // Parse and validate status (default to 'approved' if not provided)
      const allowedStatuses = ['requested', 'under_review', 'waiting_on_enrollee', 'approved', 'denied', 'expired', 'withdrawn'];
      let status = row[reverseMapping.status]?.toString().trim().toLowerCase() || 'approved';
      
      if (!allowedStatuses.includes(status)) {
        importReport.push({
          row: rowNum,
          status: 'error',
          data: row,
          message: `Invalid status '${status}'. Must be one of: ${allowedStatuses.join(', ')}`,
        });
        continue;
      }
      
      let effectiveDate: Date | null = null;
      if (effectiveDateRaw) {
        effectiveDate = parseDate(effectiveDateRaw);
        if (!effectiveDate) {
          importReport.push({
            row: rowNum,
            status: 'error',
            data: row,
            message: `Invalid effective date format: ${effectiveDateRaw}`,
          });
          continue;
        }
        
        // Validate effective date is not before user's enrollment date
        const enrollmentDate = exemptionEnrolleeData?.medicaidStartDate || user.createdAt;
        if (enrollmentDate) {
          const enrollmentDay = new Date(new Date(enrollmentDate).getFullYear(), new Date(enrollmentDate).getMonth(), new Date(enrollmentDate).getDate());
          const effectiveDay = new Date(effectiveDate.getFullYear(), effectiveDate.getMonth(), effectiveDate.getDate());
          
          if (effectiveDay < enrollmentDay) {
            const formatDate = (d: Date) => `${d.getMonth() + 1}/${d.getDate()}/${d.getFullYear()}`;
            importReport.push({
              row: rowNum,
              status: 'error',
              data: row,
              message: `Exemption effective date (${formatDate(effectiveDate)}) cannot be before enrollment date (${formatDate(new Date(enrollmentDate))}). No activities or exemptions are allowed before enrollment.`,
            });
            continue;
          }
        }
      }
      
      let expirationDate: Date | null = null;
      if (expirationDateRaw && !isPermanent) {
        expirationDate = parseDate(expirationDateRaw);
        if (!expirationDate) {
          importReport.push({
            row: rowNum,
            status: 'error',
            data: row,
            message: `Invalid expiration date format: ${expirationDateRaw}`,
          });
          continue;
        }
      }
      
      let approvalDate: Date | null = null;
      if (approvalDateRaw) {
        approvalDate = parseDate(approvalDateRaw);
      }
      
      // Validate expiration date or permanent status
      if (!expirationDate && !isPermanent) {
        importReport.push({
          row: rowNum,
          status: 'error',
          data: row,
          message: 'Expiration Date is required unless the exemption is marked as permanent',
        });
        continue;
      }
      
      // Validate permanent status is allowed for this exemption type
      if (isPermanent && !exemption.allowsPermanent) {
        importReport.push({
          row: rowNum,
          status: 'error',
          data: row,
          message: `Exemption '${exemption.exemptionName}' does not support permanent status`,
        });
        continue;
      }
      
      const durationMonths = effectiveDate && expirationDate && !isPermanent ?
        Math.round((expirationDate.getTime() - effectiveDate.getTime()) / (30.44 * 24 * 60 * 60 * 1000)) : null;
      
      const userExemptions = await storage.getUserExemptionHistory(user.id);
      
      // Check for existing exemption with matching enrollee, type, and effective date
      const existingExemption = userExemptions.find(ue => {
        if (ue.medicaidExemptionId !== exemption!.id) return false;
        if (!effectiveDate || !ue.effectiveDate) return false;
        
        // Compare dates (ignore time portion)
        const existingDate = new Date(ue.effectiveDate);
        const newDate = new Date(effectiveDate);
        return (
          existingDate.getFullYear() === newDate.getFullYear() &&
          existingDate.getMonth() === newDate.getMonth() &&
          existingDate.getDate() === newDate.getDate()
        );
      });
      
      if (existingExemption) {
        // Update existing exemption
        await storage.updateUserExemptionHistory(existingExemption.id, {
          status: status as any,
          approvalDate: (approvalDate || new Date()) as any,
          approverUserId: performedByUserId,
          effectiveDate: effectiveDate as any,
          expirationDate: expirationDate as any,
          isPermanent,
          durationApprovedMonths: durationMonths,
          applicationNotes: applicationNotes || existingExemption.applicationNotes || undefined,
          lastModifiedBy: performedByUserId,
        });
        
        emailsSent.push({ userId: user.id, exemptionId: existingExemption.id, type: 'updated' });
        
        importReport.push({
          row: rowNum,
          status: 'updated',
          data: row,
          message: 'Updated existing exemption (matched on enrollee, type, and effective date)',
        });
        successCount++;
      } else {
        // Create new exemption
        // For batch imports, set requestDate to effectiveDate (or current date if not provided)
        // This makes the timeline logical for historical data
        const requestDateToUse = effectiveDate || new Date();
        
        const newExemption = await storage.createUserExemptionHistory({
          userId: user.id,
          medicaidExemptionId: exemption.id,
          status: status as any,
          requestDate: requestDateToUse as any,
          approvalDate: (approvalDate || new Date()) as any,
          approverUserId: performedByUserId,
          effectiveDate: (effectiveDate || new Date()) as any,
          expirationDate: expirationDate as any,
          isPermanent,
          durationApprovedMonths: durationMonths,
          applicationNotes: applicationNotes || undefined,
          createdBy: performedByUserId,
        });
        
        emailsSent.push({ userId: user.id, exemptionId: newExemption.id, type: 'added' });
        
        importReport.push({
          row: rowNum,
          status: 'added',
          data: row,
          message: 'Exemption added successfully',
        });
        successCount++;
      }
    } catch (error: any) {
      const errorMsg = error.message || 'Unknown error occurred';
      importReport.push({
        row: rowNum,
        status: 'error',
        data: row,
        message: errorMsg,
      });
    }
  }
  
  return {
    successCount,
    errorCount: importReport.filter(r => r.status === 'error').length,
    importReport,
    totalRows: rows.length,
    emailsSent,
  };
}

export function generateExemptionImportReportCSV(reportRows: ExemptionImportRow[], originalHeaders: string[]): string {
  const reportData = reportRows.map(reportRow => {
    const row: any = { 
      ...reportRow.data, 
      STATUS: reportRow.status.toUpperCase(), 
      MESSAGE: reportRow.message, 
      ROW_NUMBER: reportRow.row 
    };
    return row;
  });
  
  const headers = ['ROW_NUMBER', 'STATUS', 'MESSAGE', ...originalHeaders];
  
  const csvRows = [headers.join(',')];
  
  reportData.forEach(row => {
    const values = headers.map(header => {
      const value = row[header] ?? '';
      const formattedValue = header === 'ROW_NUMBER' ? value : formatValueForCSV(value);
      const strValue = String(formattedValue).replace(/"/g, '""');
      return `"${strValue}"`;
    });
    csvRows.push(values.join(','));
  });
  
  return csvRows.join('\n');
}

function calculateAge(birthdate: string | Date | null): number | null {
  if (!birthdate) return null;
  const birthDate = new Date(birthdate);
  const today = new Date();
  let age = today.getFullYear() - birthDate.getFullYear();
  const monthDiff = today.getMonth() - birthDate.getMonth();
  if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birthDate.getDate())) {
    age--;
  }
  return age;
}

function isExemptionActive(exemption: any): boolean {
  if (exemption.isPermanent) return true;
  if (!exemption.expirationDate) return false;
  const expirationDate = new Date(exemption.expirationDate);
  return expirationDate > new Date();
}

export async function sendExemptionImportEmails(
  storage: IStorage,
  emailsSent: { userId: string; exemptionId: string; type: 'added' | 'updated' | 'deleted' }[]
): Promise<void> {
  for (const { userId, exemptionId, type } of emailsSent) {
    try {
      const user = await storage.getUser(userId);
      if (!user || !user.email) continue;
      
      const exemption = await storage.getExemptionById(exemptionId);
      if (!exemption) continue;
      
      const language = user.preferredLanguage || 'en';
      
      // Get enrollee data for notifications
      const notifyEnrolleeData = await db.select().from(enrollees).where(eq(enrollees.userId, user.id)).limit(1).then(rows => rows[0] || null);
      
      if (type === 'deleted') {
        const age = calculateAge(notifyEnrolleeData?.birthdate);
        let requiresHours = age !== null && age >= 19 && age < 65;
        
        const subject = language === 'es' 
          ? 'Su exención de Medicaid ha sido eliminada'
          : 'Your Medicaid Exemption Has Been Removed';
        
        let message = language === 'es'
          ? `Estimado/a ${user.firstName},\n\nSu exención "${exemption.exemptionName}" ha sido eliminada.`
          : `Dear ${user.firstName},\n\nYour exemption "${exemption.exemptionName}" has been removed.`;
        
        if (requiresHours) {
          message += language === 'es'
            ? `\n\nAhora debe registrar 80 horas de actividades calificadas por mes. Por favor, reanude el seguimiento de sus búsquedas de empleo, empleo o actividades de capacitación.`
            : `\n\nYou are now required to log 80 hours of qualifying activities per month. Please resume tracking your job searches, employment, or training activities.`;
        } else {
          message += language === 'es'
            ? `\n\nSegún su edad, no se le requiere registrar horas en este momento.`
            : `\n\nBased on your age, you are not required to log hours at this time.`;
        }
        
        message += language === 'es'
          ? `\n\nVisite ${appConfig.url} para administrar sus actividades.`
          : `\n\nVisit ${appConfig.url} to manage your activities.`;
        
        await sendEmail({
          to: user.email,
          subject,
          text: message,
        });
      } else if (type === 'added' || type === 'updated') {
        if (!isExemptionActive(exemption)) {
          continue;
        }
        
        const subject = type === 'added'
          ? (language === 'es' ? 'Su exención de Medicaid ha sido aprobada' : 'Your Medicaid Exemption Has Been Approved')
          : (language === 'es' ? 'Su exención de Medicaid ha sido actualizada' : 'Your Medicaid Exemption Has Been Updated');
        
        const effectiveDate = exemption.effectiveDate ? new Date(exemption.effectiveDate).toLocaleDateString() : '';
        const expirationDate = exemption.expirationDate ? new Date(exemption.expirationDate).toLocaleDateString() : '';
        
        let message = language === 'es'
          ? `Estimado/a ${user.firstName},\n\n`
          : `Dear ${user.firstName},\n\n`;
        
        if (type === 'added') {
          message += language === 'es'
            ? `¡Buenas noticias! Su "${exemption.exemptionName}" ha sido aprobada.`
            : `Good news! Your "${exemption.exemptionName}" has been approved.`;
        } else {
          message += language === 'es'
            ? `Su "${exemption.exemptionName}" ha sido actualizada.`
            : `Your "${exemption.exemptionName}" has been updated.`;
        }
        
        message += '\n\n';
        
        if (exemption.isPermanent) {
          message += language === 'es'
            ? 'Esta es una exención permanente.'
            : 'This is a permanent exemption.';
        } else if (effectiveDate && expirationDate) {
          message += language === 'es'
            ? `Fechas efectivas: ${effectiveDate} - ${expirationDate}`
            : `Effective dates: ${effectiveDate} - ${expirationDate}`;
        }
        
        message += language === 'es'
          ? `\n\nSu requisito mensual de actividad ahora es de 0 horas durante este período.`
          : `\n\nYour monthly activity requirement is now 0 hours during this period.`;
        
        message += language === 'es'
          ? `\n\nVisite ${appConfig.url} para ver los detalles de su exención.`
          : `\n\nVisit ${appConfig.url} to view your exemption details.`;
        
        await sendEmail({
          to: user.email,
          subject,
          text: message,
        });
      }
    } catch (error) {
      console.error(`Error sending exemption email for user ${userId}:`, error);
    }
  }
}

export interface EnrolleeImportRow {
  row: number;
  status: 'added' | 'updated' | 'deleted' | 'warning' | 'error';
  data: Record<string, any>;
  message: string;
  oldEmail?: string;
  oldUsername?: string;
}

export interface EnrolleeImportResult {
  successCount: number;
  errorCount: number;
  warningCount: number;
  importReport: EnrolleeImportRow[];
  totalRows: number;
}

export async function importEnrollees(
  storage: IStorage,
  rows: Record<string, any>[],
  columnMapping: Record<string, string>,
  performedByUser: any
): Promise<EnrolleeImportResult> {
  const importReport: EnrolleeImportRow[] = [];
  let successCount = 0;
  let warningCount = 0;
  
  const reverseMapping: Record<string, string> = {};
  Object.entries(columnMapping).forEach(([col, field]) => {
    if (field) reverseMapping[field] = col;
  });
  
  const isStatePortalUser = performedByUser.userRole === 'state_portal';
  const assignedState = await caseManagerStorage.getCaseManagerState(performedByUser.id);
  
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const rowNum = i + 2;
    
    try {
      const deleteFlag = row[reverseMapping.deleteFlag]?.toString().trim().toLowerCase();
      const email = row[reverseMapping.email]?.toString().trim();
      const firstName = row[reverseMapping.firstName]?.toString().trim();
      const lastName = row[reverseMapping.lastName]?.toString().trim();
      const medicaidId = row[reverseMapping.medicaidId]?.toString().trim();
      const medicaidState = row[reverseMapping.medicaidState]?.toString().trim().toUpperCase();
      
      if (!medicaidId || !medicaidState) {
        importReport.push({
          row: rowNum,
          status: 'error',
          data: row,
          message: 'Missing required fields: Medicaid ID and Medicaid State are required',
        });
        continue;
      }
      
      if (isStatePortalUser && medicaidState !== assignedState) {
        importReport.push({
          row: rowNum,
          status: 'error',
          data: row,
          message: `State permission denied: You can only import ${assignedState} enrollees (row has ${medicaidState})`,
        });
        continue;
      }
      
      const allUsers = await storage.getAllUsers();
      const enrolleesMap = await getAllEnrolleesMap();
      
      // Find existing user by medicaidId and medicaidState from enrollees table
      const existingUser = allUsers.find(u => {
        const enrolleeData = enrolleesMap.get(u.id);
        return enrolleeData?.medicaidId === medicaidId && enrolleeData?.medicaidState === medicaidState;
      });
      
      if (deleteFlag === 'yes') {
        if (!existingUser) {
          importReport.push({
            row: rowNum,
            status: 'error',
            data: row,
            message: `Cannot delete: Enrollee not found (Medicaid ID: ${medicaidId}, State: ${medicaidState})`,
          });
          continue;
        }
        
        await storage.deleteUser(existingUser.id);
        
        importReport.push({
          row: rowNum,
          status: 'deleted',
          data: row,
          message: `Enrollee deleted successfully (Medicaid ID: ${medicaidId})`,
        });
        successCount++;
        continue;
      }
      
      if (!email || !firstName || !lastName) {
        importReport.push({
          row: rowNum,
          status: 'error',
          data: row,
          message: 'Missing required fields: Email, First Name, and Last Name are required for create/update',
        });
        continue;
      }
      
      const username = row[reverseMapping.username]?.toString().trim() || email;
      const birthdate = reverseMapping.birthdate ? parseDate(row[reverseMapping.birthdate]) : null;
      const cellNumber = row[reverseMapping.cellNumber]?.toString().trim();
      const address = row[reverseMapping.address]?.toString().trim();
      const city = row[reverseMapping.city]?.toString().trim();
      const state = row[reverseMapping.state]?.toString().trim();
      const zipCode = row[reverseMapping.zipCode]?.toString().trim();
      const medicaidStartDate = reverseMapping.medicaidStartDate ? parseDate(row[reverseMapping.medicaidStartDate]) : null;
      const medicaidEnrolledThroughDate = reverseMapping.medicaidEnrolledThroughDate ? parseDate(row[reverseMapping.medicaidEnrolledThroughDate]) : null;
      const preferredLanguage = row[reverseMapping.preferredLanguage]?.toString().trim() || 'en';
      const timezone = row[reverseMapping.timezone]?.toString().trim() || performedByUser.timezone || 'America/New_York';
      
      const emailConflict = allUsers.find(u => 
        u.email.toLowerCase() === email.toLowerCase() && 
        u.id !== existingUser?.id
      );
      
      if (emailConflict) {
        const conflictEnrollee = enrolleesMap.get(emailConflict.id);
        importReport.push({
          row: rowNum,
          status: 'error',
          data: row,
          message: `Email already in use by another enrollee (${conflictEnrollee?.medicaidId || 'unknown'})`,
        });
        continue;
      }
      
      if (cellNumber) {
        // Check enrollees table for cellNumber conflict
        const cellConflict = Array.from(enrolleesMap.values()).find(e => 
          e.cellNumber === cellNumber && 
          e.userId !== existingUser?.id
        );
        
        if (cellConflict) {
          importReport.push({
            row: rowNum,
            status: 'error',
            data: row,
            message: `Cell number already in use by another enrollee (${cellConflict.medicaidId || 'unknown'})`,
          });
          continue;
        }
      }
      
      let enrollmentStatus = 'Adult';
      let requiredMonthlyHours = '80';
      
      if (birthdate instanceof Date && !isNaN(birthdate.getTime())) {
        const age = Math.floor((Date.now() - birthdate.getTime()) / (365.25 * 24 * 60 * 60 * 1000));
        if (age < 18) {
          enrollmentStatus = 'Minor';
          requiredMonthlyHours = '0';
        }
      }
      
      const userData: any = {
        email: email.toLowerCase(),
        firstName,
        lastName,
        medicaidId,
        medicaidState,
        username,
        enrollmentStatus,
        requiredMonthlyHours,
        preferredLanguage,
        timezone,
        userRole: 'enrollee',
        isAdmin: false,
      };
      
      if (birthdate instanceof Date && !isNaN(birthdate.getTime())) {
        userData.birthdate = birthdate;
      }
      if (cellNumber) userData.cellNumber = cellNumber;
      if (address) userData.address = address;
      if (city) userData.city = city;
      if (state) userData.state = state;
      if (zipCode) userData.zipCode = zipCode;
      if (medicaidStartDate instanceof Date && !isNaN(medicaidStartDate.getTime())) {
        userData.medicaidStartDate = medicaidStartDate;
      }
      if (medicaidEnrolledThroughDate instanceof Date && !isNaN(medicaidEnrolledThroughDate.getTime())) {
        userData.medicaidEnrolledThroughDate = medicaidEnrolledThroughDate;
      }
      
      if (existingUser) {
        const credentialChanges: string[] = [];
        const emailChanged = existingUser.email.toLowerCase() !== email.toLowerCase();
        const usernameChanged = existingUser.username !== username;
        
        if (emailChanged) {
          credentialChanges.push(`email changed from ${existingUser.email} to ${email}`);
        }
        if (usernameChanged) {
          credentialChanges.push(`username changed from ${existingUser.username} to ${username}`);
        }
        
        await storage.updateUser(existingUser.id, userData);
        
        // Track the update in the report
        if (credentialChanges.length > 0) {
          importReport.push({
            row: rowNum,
            status: 'warning',
            data: row,
            message: `Updated - Credential changes: ${credentialChanges.join(', ')}`,
            oldEmail: existingUser.email,
            oldUsername: existingUser.username ?? undefined,
          });
          warningCount++;
          
          let changeType: 'email' | 'username' | 'both';
          if (emailChanged && usernameChanged) {
            changeType = 'both';
          } else if (emailChanged) {
            changeType = 'email';
          } else {
            changeType = 'username';
          }
          
          if (emailChanged) {
            try {
              const emailContent = generateCredentialChangeEmail(
                firstName,
                changeType,
                existingUser.email,
                email,
                existingUser.username ?? undefined,
                username,
                true
              );
              
              await sendEmail({
                to: existingUser.email,
                subject: emailContent.subject,
                html: emailContent.html,
                text: emailContent.text,
              });
              
              console.log(`✅ Credential change notification sent to old email: ${existingUser.email}`);
            } catch (emailError) {
              console.error(`Failed to send notification to old email ${existingUser.email}:`, emailError);
            }
            
            try {
              const emailContent = generateCredentialChangeEmail(
                firstName,
                changeType,
                existingUser.email,
                email,
                existingUser.username ?? undefined,
                username,
                false
              );
              
              await sendEmail({
                to: email,
                subject: emailContent.subject,
                html: emailContent.html,
                text: emailContent.text,
              });
              
              console.log(`✅ Credential change notification sent to new email: ${email}`);
            } catch (emailError) {
              console.error(`Failed to send notification to new email ${email}:`, emailError);
            }
          } else if (usernameChanged) {
            try {
              const emailContent = generateCredentialChangeEmail(
                firstName,
                changeType,
                existingUser.email,
                email,
                existingUser.username ?? undefined,
                username,
                false
              );
              
              await sendEmail({
                to: email,
                subject: emailContent.subject,
                html: emailContent.html,
                text: emailContent.text,
              });
              
              console.log(`✅ Username change notification sent to: ${email}`);
            } catch (emailError) {
              console.error(`Failed to send username change notification to ${email}:`, emailError);
            }
          }
        } else {
          // Update without credential changes
          importReport.push({
            row: rowNum,
            status: 'updated',
            data: row,
            message: 'Updated successfully',
          });
        }
        
        successCount++;
      } else {
        userData.emailVerified = false;
        
        const newUser = await storage.createUser(userData);
        
        // Generate password setup token (5 day expiry)
        const { randomBytes } = await import('crypto');
        const token = randomBytes(32).toString('hex');
        const expiry = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000); // 5 days
        
        await storage.setPasswordResetToken(newUser.email, token, expiry);
        
        // Send welcome email with setup link
        try {
          const { generateWelcomeEmail } = await import('./sendgrid');
          const baseUrl = process.env.REPLIT_DOMAINS 
            ? `https://${process.env.REPLIT_DOMAINS.split(',')[0]}`
            : 'http://localhost:5000';
          const setupUrl = `${baseUrl}/reset-password?token=${token}`;
          
          const emailContent = generateWelcomeEmail(setupUrl, newUser.firstName);
          
          await sendEmail({
            to: newUser.email,
            subject: emailContent.subject,
            html: emailContent.html,
            text: emailContent.text,
          });
          
          console.log(`📧 Welcome email sent to new enrollee: ${newUser.email}`);
        } catch (emailError) {
          console.error(`Failed to send welcome email to ${newUser.email}:`, emailError);
          // Don't fail the import if email fails
        }
        
        // Track new enrollee creation
        importReport.push({
          row: rowNum,
          status: 'added',
          data: row,
          message: 'New enrollee created successfully - welcome email sent',
        });
        
        successCount++;
      }
      
    } catch (error: any) {
      importReport.push({
        row: rowNum,
        status: 'error',
        data: row,
        message: error.message || 'Unknown error occurred',
      });
    }
  }
  
  return {
    successCount,
    errorCount: importReport.filter(i => i.status === 'error').length,
    warningCount,
    importReport,
    totalRows: rows.length,
  };
}

export function generateImportReportCSV(reportRows: EnrolleeImportRow[], originalHeaders: string[]): string {
  const reportData = reportRows.map(reportRow => {
    const row: any = { 
      ...reportRow.data, 
      STATUS: reportRow.status.toUpperCase(), 
      MESSAGE: reportRow.message, 
      ROW_NUMBER: reportRow.row 
    };
    if (reportRow.oldEmail) row.OLD_EMAIL = reportRow.oldEmail;
    if (reportRow.oldUsername) row.OLD_USERNAME = reportRow.oldUsername;
    return row;
  });
  
  const headers = ['ROW_NUMBER', 'STATUS', 'MESSAGE', ...originalHeaders];
  if (reportRows.some(i => i.oldEmail)) headers.push('OLD_EMAIL');
  if (reportRows.some(i => i.oldUsername)) headers.push('OLD_USERNAME');
  
  const csvRows = [headers.join(',')];
  
  reportData.forEach(row => {
    const values = headers.map(header => {
      const value = row[header] ?? '';
      const formattedValue = header === 'ROW_NUMBER' ? value : formatValueForCSV(value);
      const strValue = String(formattedValue).replace(/"/g, '""');
      return `"${strValue}"`;
    });
    csvRows.push(values.join(','));
  });
  
  return csvRows.join('\n');
}

export function generateErrorCSV(errors: ImportError[], originalHeaders: string[]): string {
  const errorRows = errors.map(err => {
    const row: any = { ...err.data, ERROR: err.error, ROW_NUMBER: err.row };
    return row;
  });
  
  const headers = ['ROW_NUMBER', 'ERROR', ...originalHeaders];
  const csvRows = [headers.join(',')];
  
  errorRows.forEach(row => {
    const values = headers.map(header => {
      const value = row[header] ?? '';
      const formattedValue = header === 'ROW_NUMBER' ? value : formatValueForCSV(value);
      const strValue = String(formattedValue).replace(/"/g, '""');
      return `"${strValue}"`;
    });
    csvRows.push(values.join(','));
  });
  
  return csvRows.join('\n');
}
