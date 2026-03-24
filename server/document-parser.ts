import { S3Client, GetObjectCommand } from "@aws-sdk/client-s3";
import { getStateAIConfig, getEngineCredentials, type ResolvedAIConfig } from "./services/state-ai-config-service";
import type { AIEngine } from "@shared/schema";

export function getAWSRegion(): string {
  const regionEnv = process.env.AWS_REGION || "us-east-2";
  return regionEnv.split(' ').pop() || "us-east-2";
}

const s3Client = new S3Client({
  region: getAWSRegion(),
  credentials: {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID || "",
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY || "",
  },
});

export interface ExtractedDate {
  value: string;
  confidence: number;
  type: "start_date" | "end_date" | "pay_date" | "completion_date" | "other";
  context: string;
}

export interface ExtractedHours {
  value: number;
  confidence: number;
  context: string;
  payRate?: number;
}

export interface ExtractedDescription {
  value: string;
  confidence: number;
  type: "employer" | "job_title" | "program_name" | "organization" | "participant_name" | "other";
}

export interface ExtractedIdentifier {
  value: string | null;
  confidence: number;
  context?: string;
}

export interface ExtractedEnrolleeIdentifiers {
  fullName?: ExtractedIdentifier;
  dateOfBirth?: ExtractedIdentifier;
  ssn?: ExtractedIdentifier;
  medicaidId?: ExtractedIdentifier;
  phoneNumber?: ExtractedIdentifier;
  email?: ExtractedIdentifier;
  address?: ExtractedIdentifier;
}

export interface ParsedDocumentData {
  fullText: string;
  dates: ExtractedDate[];
  hours: ExtractedHours[];
  descriptions: ExtractedDescription[];
  activityType?: "employment" | "work-programs" | "educational-programs" | "community-service";
  activityTypeConfidence?: number;
  description?: string;
  organizationName?: string;
  recipientName?: string;
  payRate?: number;
  organizationAddress?: string;
  salaryAmount?: number;
  basisOfPay?: "hourly" | "salary";
  needsReview?: boolean;
  reviewReasons?: string[];
  enrolleeIdentifiers?: ExtractedEnrolleeIdentifiers;
}

export interface DocumentParseResult {
  extractionStatus: "completed" | "failed";
  extractedData?: ParsedDocumentData;
  extractionError?: string;
  extractedAt: Date;
}

const OPENAI_SYSTEM_PROMPT = `You are a document parser for Medicaid activity tracking.

Goal: extract ONLY the essential fields from the document.

Extract:
1) activityType: one of employment, work-programs, educational-programs, community-service
2) hoursWorkedTotal: total hours for the relevant period (if present)
3) payPeriodStart, payPeriodEnd (or other start/end dates if no pay period)
4) employerName (organization name)
5) employeeName (person name on the document)
6) payRateOrSalaryAmount (nice-to-have): 
   - If hourly, return hourly rate
   - If salary, return salary per pay period (or stated salary amount)
7) employerAddress (nice-to-have)

ENROLLEE IDENTIFIERS - Extract if visible anywhere in the document:
8) enrolleeIdentifiers: Look for these personal identifiers to help match to an existing enrollee:
   - fullName: The person's full name (first, middle, last)
   - dateOfBirth: DOB in any format (convert to YYYY-MM-DD)
   - ssn: Social Security Number (any format like XXX-XX-XXXX or XXXXXXXXX)
   - medicaidId: Medicaid ID, Member ID, Case Number, or similar state ID
   - phoneNumber: Any phone number for the person
   - email: Email address
   - address: Mailing/home address

Exclusions (ignore even if present):
- tax deductions, YTD totals, benefits/insurance, banking/account numbers, routing numbers

Output JSON only, with this exact structure and no extra keys:

{
  "activityType": "employment" | "work-programs" | "educational-programs" | "community-service",
  "activityTypeConfidence": number,
  "employeeName": { "value": string | null, "confidence": number, "context": string | null },
  "employerName": { "value": string | null, "confidence": number, "context": string | null },
  "employerAddress": { "value": string | null, "confidence": number, "context": string | null },
  "hoursWorkedTotal": { "value": number | null, "confidence": number, "context": string | null, "unit": "hours" },
  "dates": {
    "payPeriodStart": { "value": "YYYY-MM-DD" | null, "confidence": number, "context": string | null },
    "payPeriodEnd": { "value": "YYYY-MM-DD" | null, "confidence": number, "context": string | null },
    "payDate": { "value": "YYYY-MM-DD" | null, "confidence": number, "context": string | null }
  },
  "basisOfPay": "hourly" | "salary" | null,
  "payRateOrSalaryAmount": { "value": number | null, "confidence": number, "context": string | null, "currency": "USD", "period": "hour" | "pay_period" | null },
  "description": string,
  "needsReview": boolean,
  "reviewReasons": string[],
  "enrolleeIdentifiers": {
    "fullName": { "value": string | null, "confidence": number, "context": string | null },
    "dateOfBirth": { "value": "YYYY-MM-DD" | null, "confidence": number, "context": string | null },
    "ssn": { "value": string | null, "confidence": number, "context": string | null },
    "medicaidId": { "value": string | null, "confidence": number, "context": string | null },
    "phoneNumber": { "value": string | null, "confidence": number, "context": string | null },
    "email": { "value": string | null, "confidence": number, "context": string | null },
    "address": { "value": string | null, "confidence": number, "context": string | null }
  }
}

Rules:
- Context strings must be SHORT excerpts (max ~80 chars) from the document near the value.
- If multiple candidates exist, pick the most likely and add a review reason.
- description should be concise like: "<employerName> (<payPeriodStart> to <payPeriodEnd>)".
- needsReview=true if any essential field is missing: employeeName, employerName, or both payPeriod dates.
- For SSN: mask all but last 4 digits in the value (e.g., "***-**-1234") but include full in context if needed.`;

// Map OpenAI's semantic labels to production enum values
function normalizeActivityType(rawType: string | undefined): "employment" | "work-programs" | "educational-programs" | "community-service" | undefined {
  if (!rawType) return undefined;
  
  const normalized = rawType.toLowerCase().trim();
  
  // Direct matches to production enums
  if (normalized === 'employment') return 'employment';
  if (normalized === 'work-programs') return 'work-programs';
  if (normalized === 'educational-programs') return 'educational-programs';
  if (normalized === 'community-service') return 'community-service';
  
  // Map old/variant values to production enums
  if (normalized === 'training' || normalized === 'education') return 'educational-programs';
  if (normalized === 'volunteer' || normalized === 'volunteering') return 'community-service';
  if (normalized === 'job_search' || normalized === 'job-search') return 'work-programs';
  
  // Default fallback
  return 'employment';
}

function transformOpenAIResponse(extractedData: any): ParsedDocumentData {
  const dates: ExtractedDate[] = [];
  if (extractedData.dates?.payPeriodStart?.value) {
    dates.push({ 
      value: extractedData.dates.payPeriodStart.value, 
      type: 'start_date', 
      confidence: extractedData.dates.payPeriodStart.confidence || 0.9,
      context: extractedData.dates.payPeriodStart.context || ''
    });
  }
  if (extractedData.dates?.payPeriodEnd?.value) {
    dates.push({ 
      value: extractedData.dates.payPeriodEnd.value, 
      type: 'end_date', 
      confidence: extractedData.dates.payPeriodEnd.confidence || 0.9,
      context: extractedData.dates.payPeriodEnd.context || ''
    });
  }
  if (extractedData.dates?.payDate?.value) {
    dates.push({ 
      value: extractedData.dates.payDate.value, 
      type: 'pay_date', 
      confidence: extractedData.dates.payDate.confidence || 0.9,
      context: extractedData.dates.payDate.context || ''
    });
  }

  const hours: ExtractedHours[] = [];
  if (extractedData.hoursWorkedTotal?.value !== null && extractedData.hoursWorkedTotal?.value !== undefined) {
    hours.push({
      value: extractedData.hoursWorkedTotal.value,
      confidence: extractedData.hoursWorkedTotal.confidence || 0.9,
      context: extractedData.hoursWorkedTotal.context || ''
    });
  }

  const descriptions: ExtractedDescription[] = [];
  if (extractedData.employerName?.value) {
    descriptions.push({
      value: extractedData.employerName.value,
      type: 'employer',
      confidence: extractedData.employerName.confidence || 0.9
    });
  }

  const payInfo = extractedData.payRateOrSalaryAmount;
  const isHourly = extractedData.basisOfPay === 'hourly' || payInfo?.period === 'hour';
  const isSalary = extractedData.basisOfPay === 'salary' || payInfo?.period === 'pay_period';

  // Transform enrollee identifiers
  const enrolleeIdentifiers: ExtractedEnrolleeIdentifiers | undefined = extractedData.enrolleeIdentifiers ? {
    fullName: extractedData.enrolleeIdentifiers.fullName?.value ? {
      value: extractedData.enrolleeIdentifiers.fullName.value,
      confidence: extractedData.enrolleeIdentifiers.fullName.confidence || 0.9,
      context: extractedData.enrolleeIdentifiers.fullName.context || undefined
    } : undefined,
    dateOfBirth: extractedData.enrolleeIdentifiers.dateOfBirth?.value ? {
      value: extractedData.enrolleeIdentifiers.dateOfBirth.value,
      confidence: extractedData.enrolleeIdentifiers.dateOfBirth.confidence || 0.9,
      context: extractedData.enrolleeIdentifiers.dateOfBirth.context || undefined
    } : undefined,
    ssn: extractedData.enrolleeIdentifiers.ssn?.value ? {
      value: extractedData.enrolleeIdentifiers.ssn.value,
      confidence: extractedData.enrolleeIdentifiers.ssn.confidence || 0.9,
      context: extractedData.enrolleeIdentifiers.ssn.context || undefined
    } : undefined,
    medicaidId: extractedData.enrolleeIdentifiers.medicaidId?.value ? {
      value: extractedData.enrolleeIdentifiers.medicaidId.value,
      confidence: extractedData.enrolleeIdentifiers.medicaidId.confidence || 0.9,
      context: extractedData.enrolleeIdentifiers.medicaidId.context || undefined
    } : undefined,
    phoneNumber: extractedData.enrolleeIdentifiers.phoneNumber?.value ? {
      value: extractedData.enrolleeIdentifiers.phoneNumber.value,
      confidence: extractedData.enrolleeIdentifiers.phoneNumber.confidence || 0.9,
      context: extractedData.enrolleeIdentifiers.phoneNumber.context || undefined
    } : undefined,
    email: extractedData.enrolleeIdentifiers.email?.value ? {
      value: extractedData.enrolleeIdentifiers.email.value,
      confidence: extractedData.enrolleeIdentifiers.email.confidence || 0.9,
      context: extractedData.enrolleeIdentifiers.email.context || undefined
    } : undefined,
    address: extractedData.enrolleeIdentifiers.address?.value ? {
      value: extractedData.enrolleeIdentifiers.address.value,
      confidence: extractedData.enrolleeIdentifiers.address.confidence || 0.9,
      context: extractedData.enrolleeIdentifiers.address.context || undefined
    } : undefined
  } : undefined;

  return {
    fullText: '',
    dates,
    hours,
    descriptions,
    activityType: normalizeActivityType(extractedData.activityType),
    activityTypeConfidence: extractedData.activityTypeConfidence,
    description: extractedData.description,
    organizationName: extractedData.employerName?.value || undefined,
    recipientName: extractedData.employeeName?.value || undefined,
    payRate: isHourly ? payInfo?.value : undefined,
    salaryAmount: isSalary ? payInfo?.value : undefined,
    basisOfPay: extractedData.basisOfPay || undefined,
    organizationAddress: extractedData.employerAddress?.value || undefined,
    needsReview: extractedData.needsReview,
    reviewReasons: extractedData.reviewReasons,
    enrolleeIdentifiers
  };
}

async function convertPdfToJpeg(pdfBuffer: Buffer): Promise<{ jpeg: Buffer; pageCount: number }> {
  const { exec } = await import('child_process');
  const { promisify } = await import('util');
  const fs = await import('fs/promises');
  const path = await import('path');
  const os = await import('os');
  
  const execAsync = promisify(exec);
  
  const tempDir = os.tmpdir();
  const uniqueId = `pdf_${Date.now()}_${Math.random().toString(36).substring(7)}`;
  const pdfPath = path.join(tempDir, `${uniqueId}.pdf`);
  const outputPath = path.join(tempDir, `${uniqueId}.jpg`);
  
  try {
    await fs.writeFile(pdfPath, pdfBuffer);
    
    const { stdout: pageCountOutput } = await execAsync(`pdftoppm -f 1 -l 1 "${pdfPath}" /dev/null 2>&1; pdfinfo "${pdfPath}" | grep "Pages:" | awk '{print $2}'`);
    const pageCount = parseInt(pageCountOutput.trim()) || 1;
    
    if (pageCount > 1) {
      await fs.unlink(pdfPath).catch(() => {});
      return { jpeg: Buffer.alloc(0), pageCount };
    }
    
    await execAsync(`pdftoppm -jpeg -r 250 -singlefile "${pdfPath}" "${outputPath.replace('.jpg', '')}"`);
    
    const jpegBuffer = await fs.readFile(outputPath);
    
    await fs.unlink(pdfPath).catch(() => {});
    await fs.unlink(outputPath).catch(() => {});
    
    return { jpeg: jpegBuffer, pageCount: 1 };
  } catch (error: any) {
    await fs.unlink(pdfPath).catch(() => {});
    await fs.unlink(outputPath).catch(() => {});
    throw new Error(`PDF conversion failed: ${error.message}`);
  }
}

async function optimizeImageForVision(imageBuffer: Buffer, originalMimeType: string): Promise<{ buffer: Buffer; mimeType: string }> {
  const sharp = (await import('sharp')).default;
  
  try {
    const metadata = await sharp(imageBuffer).metadata();
    const width = metadata.width || 0;
    const height = metadata.height || 0;
    const originalSize = imageBuffer.length;
    
    const TARGET_LONG_EDGE = 1800;
    const longEdge = Math.max(width, height);
    const needsResize = longEdge > TARGET_LONG_EDGE;
    const needsCompression = originalSize > 500 * 1024;
    
    if (needsResize || needsCompression || !originalMimeType.includes('jpeg')) {
      let resizeOptions: { width?: number; height?: number } = {};
      if (needsResize) {
        if (width > height) {
          resizeOptions.width = TARGET_LONG_EDGE;
        } else {
          resizeOptions.height = TARGET_LONG_EDGE;
        }
      }
      
      const optimizedBuffer = await sharp(imageBuffer)
        .resize(resizeOptions.width, resizeOptions.height, { 
          fit: 'inside',
          withoutEnlargement: true 
        })
        .jpeg({ quality: 85 })
        .toBuffer();
      
      const newMetadata = await sharp(optimizedBuffer).metadata();
      console.log(`✅ Image optimized: ${originalSize} → ${optimizedBuffer.length} bytes (${Math.round((1 - optimizedBuffer.length / originalSize) * 100)}% reduction), ${width}x${height} → ${newMetadata.width}x${newMetadata.height}`);
      
      return { buffer: optimizedBuffer, mimeType: 'image/jpeg' };
    }
    
    return { buffer: imageBuffer, mimeType: originalMimeType };
  } catch (error: any) {
    console.warn(`⚠️ Image optimization failed, using original: ${error.message}`);
    return { buffer: imageBuffer, mimeType: originalMimeType };
  }
}

export async function parseDocument(
  s3Bucket: string,
  s3Key: string,
  fileType: string
): Promise<DocumentParseResult> {
  console.log(`📄 parseDocument called: bucket=${s3Bucket}, key=${s3Key}, type=${fileType}`);
  
  const openaiApiKey = process.env.OPENAI_API_KEY;
  if (!openaiApiKey) {
    return {
      extractionStatus: 'failed',
      extractionError: 'OPENAI_API_KEY not configured',
      extractedAt: new Date()
    };
  }

  const supportedTypes = ['image/jpeg', 'image/jpg', 'image/png', 'application/pdf'];
  if (!supportedTypes.includes(fileType.toLowerCase())) {
    return {
      extractionStatus: 'failed',
      extractionError: 'Unsupported file type for parsing',
      extractedAt: new Date()
    };
  }

  const startTime = Date.now();
  const isPDF = fileType.toLowerCase() === 'application/pdf';

  try {
    const getCommand = new GetObjectCommand({
      Bucket: s3Bucket,
      Key: s3Key,
    });
    const s3Response = await s3Client.send(getCommand);
    const bodyBytes = await s3Response.Body?.transformToByteArray();
    
    if (!bodyBytes) {
      return {
        extractionStatus: 'failed',
        extractionError: 'Failed to retrieve file from S3',
        extractedAt: new Date()
      };
    }

    let imageBuffer: Buffer;
    let mimeType: string;

    if (isPDF) {
      console.log(`📄 Converting PDF to JPEG for OpenAI Vision...`);
      const pdfConvertStart = Date.now();
      
      const { jpeg, pageCount } = await convertPdfToJpeg(Buffer.from(bodyBytes));
      
      if (pageCount > 1) {
        return {
          extractionStatus: 'failed',
          extractionError: `This PDF has ${pageCount} pages. Please upload a single-page document, or take a photo of each page separately.`,
          extractedAt: new Date()
        };
      }
      
      console.log(`✅ PDF converted to JPEG in ${Date.now() - pdfConvertStart}ms (${jpeg.length} bytes)`);
      imageBuffer = jpeg;
      mimeType = 'image/jpeg';
    } else {
      imageBuffer = Buffer.from(bodyBytes);
      mimeType = fileType;
    }

    const optimized = await optimizeImageForVision(imageBuffer, mimeType);
    const base64Content = optimized.buffer.toString('base64');

    console.log(`👁️ Sending to OpenAI Vision (gpt-4o)...`);
    const openaiStart = Date.now();

    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${openaiApiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model: 'gpt-4o',
        messages: [
          { role: 'system', content: OPENAI_SYSTEM_PROMPT },
          {
            role: 'user',
            content: [
              { type: 'text', text: 'Please analyze this document and extract all activity-related information. Return valid JSON only.' },
              { type: 'image_url', image_url: { url: `data:${optimized.mimeType};base64,${base64Content}` } }
            ]
          }
        ],
        max_tokens: 800,
        response_format: { type: 'json_object' }
      })
    });

    if (!response.ok) {
      const errorData = await response.json();
      console.error('❌ OpenAI Vision API error:', errorData);
      return {
        extractionStatus: 'failed',
        extractionError: errorData.error?.message || 'OpenAI Vision API error',
        extractedAt: new Date()
      };
    }

    const openaiResult = await response.json();
    const content = openaiResult.choices?.[0]?.message?.content;

    if (!content) {
      return {
        extractionStatus: 'failed',
        extractionError: 'No response from OpenAI',
        extractedAt: new Date()
      };
    }

    const extractedData = JSON.parse(content);
    const totalDuration = Date.now() - startTime;
    const openaiDuration = Date.now() - openaiStart;
    
    console.log(`✅ OpenAI Vision parsing completed: OpenAI=${openaiDuration}ms, Total=${totalDuration}ms`);

    return {
      extractionStatus: 'completed',
      extractedData: transformOpenAIResponse(extractedData),
      extractedAt: new Date()
    };

  } catch (error) {
    console.error('❌ Document parsing error:', error);
    return {
      extractionStatus: 'failed',
      extractionError: error instanceof Error ? error.message : 'Unknown parsing error',
      extractedAt: new Date()
    };
  }
}

// ============================================
// MULTI-ENGINE ORCHESTRATOR WITH GEMINI FALLBACK
// ============================================

export interface MultiEngineResult {
  extractionStatus: "completed" | "failed";
  extractedData?: ParsedDocumentData;
  extractionError?: string;
  extractedAt: Date;
  enginesUsed: string[];
  primaryConfidence: number;
  fallbackUsed: boolean;
  fallbackReason?: string;
}

// Calculate composite confidence score from extracted data
export function calculateConfidenceScore(data: ParsedDocumentData): {
  score: number;
  missingFields: string[];
  lowConfidenceFields: string[];
} {
  const weights = {
    activityType: 0.15,
    hours: 0.20,
    startDate: 0.15,
    endDate: 0.15,
    employerName: 0.15,
    enrolleeName: 0.10,
    description: 0.10
  };

  let totalWeight = 0;
  let weightedSum = 0;
  const missingFields: string[] = [];
  const lowConfidenceFields: string[] = [];

  // Activity type
  if (data.activityTypeConfidence !== undefined) {
    weightedSum += data.activityTypeConfidence * weights.activityType;
    totalWeight += weights.activityType;
    if (data.activityTypeConfidence < 0.7) lowConfidenceFields.push('activityType');
  } else {
    missingFields.push('activityType');
  }

  // Hours
  if (data.hours && data.hours.length > 0) {
    const hoursConf = data.hours[0].confidence;
    weightedSum += hoursConf * weights.hours;
    totalWeight += weights.hours;
    if (hoursConf < 0.7) lowConfidenceFields.push('hours');
  } else {
    missingFields.push('hours');
  }

  // Dates
  const startDate = data.dates?.find(d => d.type === 'start_date');
  const endDate = data.dates?.find(d => d.type === 'end_date');
  
  if (startDate) {
    weightedSum += startDate.confidence * weights.startDate;
    totalWeight += weights.startDate;
    if (startDate.confidence < 0.7) lowConfidenceFields.push('startDate');
  } else {
    missingFields.push('startDate');
  }

  if (endDate) {
    weightedSum += endDate.confidence * weights.endDate;
    totalWeight += weights.endDate;
    if (endDate.confidence < 0.7) lowConfidenceFields.push('endDate');
  } else {
    missingFields.push('endDate');
  }

  // Employer name
  const employer = data.descriptions?.find(d => d.type === 'employer');
  if (employer) {
    weightedSum += employer.confidence * weights.employerName;
    totalWeight += weights.employerName;
    if (employer.confidence < 0.7) lowConfidenceFields.push('employerName');
  } else if (data.organizationName) {
    weightedSum += 0.8 * weights.employerName;
    totalWeight += weights.employerName;
  } else {
    missingFields.push('employerName');
  }

  // Enrollee name
  if (data.enrolleeIdentifiers?.fullName?.confidence) {
    weightedSum += data.enrolleeIdentifiers.fullName.confidence * weights.enrolleeName;
    totalWeight += weights.enrolleeName;
    if (data.enrolleeIdentifiers.fullName.confidence < 0.7) lowConfidenceFields.push('enrolleeName');
  } else if (data.recipientName) {
    weightedSum += 0.8 * weights.enrolleeName;
    totalWeight += weights.enrolleeName;
  } else {
    missingFields.push('enrolleeName');
  }

  // Description
  if (data.description) {
    weightedSum += 0.9 * weights.description;
    totalWeight += weights.description;
  } else {
    missingFields.push('description');
  }

  const score = totalWeight > 0 ? weightedSum / totalWeight : 0;
  
  return { score, missingFields, lowConfidenceFields };
}

// Gemini Vision prompt (same structure as OpenAI)
const GEMINI_SYSTEM_PROMPT = OPENAI_SYSTEM_PROMPT;

// Engine-specific parsing functions with credential injection
type EngineParser = (imageBuffer: Buffer, mimeType: string, apiKey: string) => Promise<{ success: boolean; data?: any; error?: string }>;

// OpenAI GPT-4o parser
async function parseWithOpenAI(
  imageBuffer: Buffer,
  mimeType: string,
  apiKey: string,
  model: 'gpt-4o' | 'gpt-4o-mini' = 'gpt-4o'
): Promise<{ success: boolean; data?: any; error?: string }> {
  try {
    const optimized = await optimizeImageForVision(imageBuffer, mimeType);
    const base64Content = optimized.buffer.toString('base64');
    
    console.log(`👁️ Sending to OpenAI Vision (${model})...`);
    const startTime = Date.now();

    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model: model,
        messages: [
          { role: 'system', content: OPENAI_SYSTEM_PROMPT },
          {
            role: 'user',
            content: [
              { type: 'text', text: 'Please analyze this document and extract all activity-related information. Return valid JSON only.' },
              { type: 'image_url', image_url: { url: `data:${optimized.mimeType};base64,${base64Content}` } }
            ]
          }
        ],
        max_tokens: 800,
        response_format: { type: 'json_object' }
      })
    });

    if (!response.ok) {
      const errorData = await response.json();
      console.error(`❌ OpenAI ${model} API error:`, errorData);
      return { success: false, error: errorData.error?.message || 'OpenAI API error' };
    }

    const result = await response.json();
    const content = result.choices?.[0]?.message?.content;
    
    console.log(`✅ OpenAI ${model} completed in ${Date.now() - startTime}ms`);

    if (!content) {
      return { success: false, error: 'No response from OpenAI' };
    }

    const data = JSON.parse(content);
    return { success: true, data };
  } catch (error) {
    console.error('❌ OpenAI parser error:', error);
    return { success: false, error: error instanceof Error ? error.message : 'OpenAI parsing error' };
  }
}

// Gemini parser (supports Pro and Flash)
async function parseWithGeminiEngine(
  imageBuffer: Buffer,
  mimeType: string,
  apiKey: string,
  model: 'gemini-1.5-pro' | 'gemini-1.5-flash' = 'gemini-1.5-pro'
): Promise<{ success: boolean; data?: any; error?: string }> {
  const { GoogleGenerativeAI } = await import('@google/generative-ai');
  
  try {
    const genAI = new GoogleGenerativeAI(apiKey);
    const genModel = genAI.getGenerativeModel({ model });

    const base64Content = imageBuffer.toString('base64');
    
    const imagePart = {
      inlineData: {
        data: base64Content,
        mimeType: mimeType
      }
    };

    const prompt = `${GEMINI_SYSTEM_PROMPT}\n\nPlease analyze this document and extract all activity-related information. Return valid JSON only, matching the exact structure specified above.`;

    console.log(`🔷 Sending to Gemini Vision (${model})...`);
    const startTime = Date.now();

    const result = await genModel.generateContent([prompt, imagePart]);
    const response = result.response;
    const text = response.text();

    console.log(`✅ Gemini ${model} completed in ${Date.now() - startTime}ms`);

    let jsonText = text;
    const jsonMatch = text.match(/```(?:json)?\s*([\s\S]*?)```/);
    if (jsonMatch) {
      jsonText = jsonMatch[1].trim();
    }

    const data = JSON.parse(jsonText);
    return { success: true, data };
  } catch (error) {
    console.error('❌ Gemini parser error:', error);
    return { success: false, error: error instanceof Error ? error.message : 'Gemini parsing error' };
  }
}

// Claude parser
async function parseWithClaude(
  imageBuffer: Buffer,
  mimeType: string,
  apiKey: string
): Promise<{ success: boolean; data?: any; error?: string }> {
  try {
    const optimized = await optimizeImageForVision(imageBuffer, mimeType);
    const base64Content = optimized.buffer.toString('base64');
    
    console.log(`🟣 Sending to Claude Vision (claude-3-5-sonnet)...`);
    const startTime = Date.now();

    const mediaType = optimized.mimeType === 'image/png' ? 'image/png' : 
                      optimized.mimeType === 'image/gif' ? 'image/gif' :
                      optimized.mimeType === 'image/webp' ? 'image/webp' : 'image/jpeg';

    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model: 'claude-3-5-sonnet-20241022',
        max_tokens: 1024,
        system: OPENAI_SYSTEM_PROMPT,
        messages: [
          {
            role: 'user',
            content: [
              {
                type: 'image',
                source: {
                  type: 'base64',
                  media_type: mediaType,
                  data: base64Content
                }
              },
              {
                type: 'text',
                text: 'Please analyze this document and extract all activity-related information. Return valid JSON only.'
              }
            ]
          }
        ]
      })
    });

    if (!response.ok) {
      const errorData = await response.json();
      console.error('❌ Claude API error:', errorData);
      return { success: false, error: errorData.error?.message || 'Claude API error' };
    }

    const result = await response.json();
    const content = result.content?.[0]?.text;
    
    console.log(`✅ Claude completed in ${Date.now() - startTime}ms`);

    if (!content) {
      return { success: false, error: 'No response from Claude' };
    }

    let jsonText = content;
    const jsonMatch = content.match(/```(?:json)?\s*([\s\S]*?)```/);
    if (jsonMatch) {
      jsonText = jsonMatch[1].trim();
    }

    const data = JSON.parse(jsonText);
    return { success: true, data };
  } catch (error) {
    console.error('❌ Claude parser error:', error);
    return { success: false, error: error instanceof Error ? error.message : 'Claude parsing error' };
  }
}

// Engine dispatcher - routes to correct parser based on engine type
async function parseWithEngine(
  engine: AIEngine,
  imageBuffer: Buffer,
  mimeType: string,
  apiKey: string
): Promise<{ success: boolean; data?: any; error?: string; engineName: string }> {
  switch (engine) {
    case 'openai_gpt4o':
      return { ...(await parseWithOpenAI(imageBuffer, mimeType, apiKey, 'gpt-4o')), engineName: 'openai-gpt-4o' };
    case 'openai_gpt4o_mini':
      return { ...(await parseWithOpenAI(imageBuffer, mimeType, apiKey, 'gpt-4o-mini')), engineName: 'openai-gpt-4o-mini' };
    case 'google_gemini_1_5_pro':
      return { ...(await parseWithGeminiEngine(imageBuffer, mimeType, apiKey, 'gemini-1.5-pro')), engineName: 'gemini-1.5-pro' };
    case 'google_gemini_1_5_flash':
      return { ...(await parseWithGeminiEngine(imageBuffer, mimeType, apiKey, 'gemini-1.5-flash')), engineName: 'gemini-1.5-flash' };
    case 'anthropic_claude_3_5_sonnet':
      return { ...(await parseWithClaude(imageBuffer, mimeType, apiKey)), engineName: 'claude-3.5-sonnet' };
    default:
      return { success: false, error: `Unknown engine: ${engine}`, engineName: 'unknown' };
  }
}

// Parse document with Gemini Vision (legacy - for backwards compatibility)
async function parseWithGemini(
  imageBuffer: Buffer,
  mimeType: string
): Promise<{ success: boolean; data?: any; error?: string }> {
  const googleApiKey = process.env.GOOGLE_API_KEY || process.env.GOOGLE_GEMINI_API_KEY;
  if (!googleApiKey) {
    return { success: false, error: 'Google API key not configured' };
  }
  return parseWithGeminiEngine(imageBuffer, mimeType, googleApiKey, 'gemini-1.5-pro');
}

// Legacy Gemini parser kept for backwards compatibility
async function parseWithGeminiLegacy(
  imageBuffer: Buffer,
  mimeType: string
): Promise<{ success: boolean; data?: any; error?: string }> {
  const { GoogleGenerativeAI } = await import('@google/generative-ai');
  
  const googleApiKey = process.env.GOOGLE_API_KEY;
  if (!googleApiKey) {
    return { success: false, error: 'Google API key not configured' };
  }

  try {
    const genAI = new GoogleGenerativeAI(googleApiKey);
    const model = genAI.getGenerativeModel({ model: 'gemini-1.5-pro' });

    const base64Content = imageBuffer.toString('base64');
    
    const imagePart = {
      inlineData: {
        data: base64Content,
        mimeType: mimeType
      }
    };

    const prompt = `${GEMINI_SYSTEM_PROMPT}

Please analyze this document and extract all activity-related information. Return valid JSON only, matching the exact structure specified above.`;

    console.log(`🔷 Sending to Gemini Vision (gemini-1.5-pro)...`);
    const startTime = Date.now();

    const result = await model.generateContent([prompt, imagePart]);
    const response = result.response;
    const text = response.text();

    console.log(`✅ Gemini Vision completed in ${Date.now() - startTime}ms`);

    // Extract JSON from response (may have markdown code blocks)
    let jsonText = text;
    const jsonMatch = text.match(/```(?:json)?\s*([\s\S]*?)```/);
    if (jsonMatch) {
      jsonText = jsonMatch[1].trim();
    }

    const data = JSON.parse(jsonText);
    return { success: true, data };

  } catch (error) {
    console.error('❌ Gemini Vision error:', error);
    return { 
      success: false, 
      error: error instanceof Error ? error.message : 'Gemini API error' 
    };
  }
}

// Merge results from multiple engines, preferring higher confidence
function mergeEngineResults(
  primary: ParsedDocumentData,
  fallback: ParsedDocumentData
): ParsedDocumentData {
  const merged = { ...primary };
  
  // Merge hours if fallback has higher confidence
  if (fallback.hours && fallback.hours.length > 0) {
    const primaryHours = primary.hours?.[0];
    const fallbackHours = fallback.hours[0];
    
    if (!primaryHours || fallbackHours.confidence > primaryHours.confidence) {
      merged.hours = fallback.hours;
    }
  }

  // Merge dates if fallback has better data
  if (fallback.dates && fallback.dates.length > 0) {
    const primaryStartDate = primary.dates?.find(d => d.type === 'start_date');
    const fallbackStartDate = fallback.dates.find(d => d.type === 'start_date');
    
    if (!primaryStartDate && fallbackStartDate) {
      merged.dates = [...(merged.dates || []), fallbackStartDate];
    } else if (primaryStartDate && fallbackStartDate && 
               fallbackStartDate.confidence > primaryStartDate.confidence) {
      merged.dates = merged.dates?.map(d => 
        d.type === 'start_date' ? fallbackStartDate : d
      ) || fallback.dates;
    }

    const primaryEndDate = primary.dates?.find(d => d.type === 'end_date');
    const fallbackEndDate = fallback.dates.find(d => d.type === 'end_date');
    
    if (!primaryEndDate && fallbackEndDate) {
      merged.dates = [...(merged.dates || []), fallbackEndDate];
    } else if (primaryEndDate && fallbackEndDate && 
               fallbackEndDate.confidence > primaryEndDate.confidence) {
      merged.dates = merged.dates?.map(d => 
        d.type === 'end_date' ? fallbackEndDate : d
      ) || fallback.dates;
    }
  }

  // Merge employer if missing or low confidence
  if (fallback.organizationName && !primary.organizationName) {
    merged.organizationName = fallback.organizationName;
    if (fallback.descriptions) {
      const employer = fallback.descriptions.find(d => d.type === 'employer');
      if (employer) {
        merged.descriptions = [...(merged.descriptions || []), employer];
      }
    }
  }

  // Merge enrollee identifiers
  if (fallback.enrolleeIdentifiers) {
    merged.enrolleeIdentifiers = merged.enrolleeIdentifiers || {};
    
    for (const key of ['fullName', 'dateOfBirth', 'medicaidId', 'phoneNumber', 'email'] as const) {
      const primaryField = merged.enrolleeIdentifiers[key];
      const fallbackField = fallback.enrolleeIdentifiers[key];
      
      if (fallbackField?.value) {
        if (!primaryField?.value || 
            (fallbackField.confidence > (primaryField.confidence || 0))) {
          merged.enrolleeIdentifiers[key] = fallbackField;
        }
      }
    }
  }

  // Clear needsReview if we filled in missing fields
  const { missingFields } = calculateConfidenceScore(merged);
  if (missingFields.length === 0 && primary.needsReview) {
    merged.needsReview = false;
    merged.reviewReasons = merged.reviewReasons?.filter(
      r => !r.toLowerCase().includes('missing')
    );
  }

  return merged;
}

// Parse document with OpenAI Vision and Gemini fallback
export async function parseDocumentWithFallback(
  imageBuffer: Buffer,
  mimeType: string,
  confidenceThreshold: number = 0.75
): Promise<MultiEngineResult> {
  const openaiApiKey = process.env.OPENAI_API_KEY || process.env.AI_INTEGRATIONS_OPENAI_API_KEY;
  
  if (!openaiApiKey) {
    return {
      extractionStatus: 'failed',
      extractionError: 'OpenAI API key not configured',
      extractedAt: new Date(),
      enginesUsed: [],
      primaryConfidence: 0,
      fallbackUsed: false
    };
  }

  // Optimize image
  const optimized = await optimizeImageForVision(imageBuffer, mimeType);
  const base64Content = optimized.buffer.toString('base64');

  // Step 1: Parse with OpenAI (primary engine)
  console.log(`👁️ Sending to OpenAI Vision (gpt-4o)...`);
  const openaiStart = Date.now();

  try {
    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${openaiApiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model: 'gpt-4o',
        messages: [
          { role: 'system', content: OPENAI_SYSTEM_PROMPT },
          {
            role: 'user',
            content: [
              { type: 'text', text: 'Please analyze this document and extract all activity-related information. Return valid JSON only.' },
              { type: 'image_url', image_url: { url: `data:${optimized.mimeType};base64,${base64Content}` } }
            ]
          }
        ],
        max_tokens: 800,
        response_format: { type: 'json_object' }
      })
    });

    if (!response.ok) {
      const errorData = await response.json();
      console.error('❌ OpenAI Vision API error:', errorData);
      
      // Try Gemini as primary if OpenAI fails completely
      console.log(`⚠️ OpenAI failed, trying Gemini as backup...`);
      const geminiResult = await parseWithGemini(optimized.buffer, optimized.mimeType);
      
      if (geminiResult.success && geminiResult.data) {
        const geminiParsed = transformOpenAIResponse(geminiResult.data);
        const { score } = calculateConfidenceScore(geminiParsed);
        
        return {
          extractionStatus: 'completed',
          extractedData: geminiParsed,
          extractedAt: new Date(),
          enginesUsed: ['gemini-1.5-pro'],
          primaryConfidence: score,
          fallbackUsed: true,
          fallbackReason: 'OpenAI API failed'
        };
      }
      
      return {
        extractionStatus: 'failed',
        extractionError: errorData.error?.message || 'OpenAI Vision API error',
        extractedAt: new Date(),
        enginesUsed: ['openai-gpt-4o'],
        primaryConfidence: 0,
        fallbackUsed: false
      };
    }

    const openaiResult = await response.json();
    const content = openaiResult.choices?.[0]?.message?.content;
    
    console.log(`✅ OpenAI completed in ${Date.now() - openaiStart}ms`);

    if (!content) {
      return {
        extractionStatus: 'failed',
        extractionError: 'No response from OpenAI',
        extractedAt: new Date(),
        enginesUsed: ['openai-gpt-4o'],
        primaryConfidence: 0,
        fallbackUsed: false
      };
    }

    const extractedData = JSON.parse(content);
    const primaryParsed = transformOpenAIResponse(extractedData);
    const { score: primaryScore, missingFields, lowConfidenceFields } = calculateConfidenceScore(primaryParsed);

    console.log(`📊 OpenAI confidence score: ${(primaryScore * 100).toFixed(1)}%`);
    if (missingFields.length > 0) console.log(`   Missing fields: ${missingFields.join(', ')}`);
    if (lowConfidenceFields.length > 0) console.log(`   Low confidence: ${lowConfidenceFields.join(', ')}`);

    // Step 2: Check if fallback is needed
    const needsFallback = primaryScore < confidenceThreshold || 
                          missingFields.length >= 2 ||
                          (primaryParsed.needsReview && primaryParsed.reviewReasons?.some(
                            r => r.toLowerCase().includes('missing') || r.toLowerCase().includes('unclear')
                          ));

    if (!needsFallback) {
      return {
        extractionStatus: 'completed',
        extractedData: primaryParsed,
        extractedAt: new Date(),
        enginesUsed: ['openai-gpt-4o'],
        primaryConfidence: primaryScore,
        fallbackUsed: false
      };
    }

    // Step 3: Call Gemini as fallback
    console.log(`🔄 Confidence below ${confidenceThreshold * 100}%, escalating to Gemini...`);
    const fallbackReason = primaryScore < confidenceThreshold 
      ? `Low confidence (${(primaryScore * 100).toFixed(1)}%)`
      : `Missing fields: ${missingFields.join(', ')}`;

    const geminiResult = await parseWithGemini(optimized.buffer, optimized.mimeType);

    if (!geminiResult.success || !geminiResult.data) {
      console.log(`⚠️ Gemini fallback failed, returning OpenAI result`);
      return {
        extractionStatus: 'completed',
        extractedData: primaryParsed,
        extractedAt: new Date(),
        enginesUsed: ['openai-gpt-4o', 'gemini-1.5-pro (failed)'],
        primaryConfidence: primaryScore,
        fallbackUsed: true,
        fallbackReason: `${fallbackReason} - Gemini failed: ${geminiResult.error}`
      };
    }

    // Step 4: Merge results from both engines
    const geminiParsed = transformOpenAIResponse(geminiResult.data);
    const { score: geminiScore } = calculateConfidenceScore(geminiParsed);
    
    console.log(`📊 Gemini confidence score: ${(geminiScore * 100).toFixed(1)}%`);

    const mergedData = mergeEngineResults(primaryParsed, geminiParsed);
    const { score: mergedScore } = calculateConfidenceScore(mergedData);

    console.log(`📊 Merged confidence score: ${(mergedScore * 100).toFixed(1)}%`);

    return {
      extractionStatus: 'completed',
      extractedData: mergedData,
      extractedAt: new Date(),
      enginesUsed: ['openai-gpt-4o', 'gemini-1.5-pro'],
      primaryConfidence: mergedScore,
      fallbackUsed: true,
      fallbackReason
    };

  } catch (error) {
    console.error('❌ Multi-engine parsing error:', error);
    return {
      extractionStatus: 'failed',
      extractionError: error instanceof Error ? error.message : 'Unknown parsing error',
      extractedAt: new Date(),
      enginesUsed: ['openai-gpt-4o'],
      primaryConfidence: 0,
      fallbackUsed: false
    };
  }
}

// Parse document using state-specific AI configuration with full engine selection
export async function parseDocumentWithStateConfig(
  imageBuffer: Buffer,
  mimeType: string,
  stateCode: string
): Promise<MultiEngineResult> {
  // Get state-specific configuration (falls back to defaults if none configured)
  const config = await getStateAIConfig(stateCode);
  
  console.log(`🔧 Using AI config for state ${stateCode}: primary=${config.primaryEngine}, secondary=${config.secondaryEngine}, threshold=${config.fallbackThreshold}`);
  
  // Get credentials for primary engine
  const primaryCreds = await getEngineCredentials(stateCode, config.primaryEngine);
  
  if (!primaryCreds) {
    return {
      extractionStatus: 'failed',
      extractionError: `No API key configured for ${config.primaryEngine}`,
      extractedAt: new Date(),
      enginesUsed: [],
      primaryConfidence: 0,
      fallbackUsed: false
    };
  }

  // Optimize image once for reuse
  const optimized = await optimizeImageForVision(imageBuffer, mimeType);
  
  // Step 1: Parse with primary engine
  const primaryResult = await parseWithEngine(
    config.primaryEngine,
    optimized.buffer,
    optimized.mimeType,
    primaryCreds.apiKey
  );

  if (!primaryResult.success || !primaryResult.data) {
    // Primary failed - try secondary
    console.log(`⚠️ Primary engine ${config.primaryEngine} failed, trying secondary...`);
    
    const secondaryCreds = await getEngineCredentials(stateCode, config.secondaryEngine);
    if (!secondaryCreds) {
      return {
        extractionStatus: 'failed',
        extractionError: `Primary failed: ${primaryResult.error}. No secondary credentials available.`,
        extractedAt: new Date(),
        enginesUsed: [primaryResult.engineName],
        primaryConfidence: 0,
        fallbackUsed: false
      };
    }
    
    const secondaryResult = await parseWithEngine(
      config.secondaryEngine,
      optimized.buffer,
      optimized.mimeType,
      secondaryCreds.apiKey
    );
    
    if (!secondaryResult.success || !secondaryResult.data) {
      return {
        extractionStatus: 'failed',
        extractionError: `Both engines failed. Primary: ${primaryResult.error}. Secondary: ${secondaryResult.error}`,
        extractedAt: new Date(),
        enginesUsed: [primaryResult.engineName, secondaryResult.engineName],
        primaryConfidence: 0,
        fallbackUsed: true,
        fallbackReason: 'Primary engine failed'
      };
    }
    
    const parsedData = transformOpenAIResponse(secondaryResult.data);
    const { score } = calculateConfidenceScore(parsedData);
    
    return {
      extractionStatus: 'completed',
      extractedData: parsedData,
      extractedAt: new Date(),
      enginesUsed: [primaryResult.engineName, secondaryResult.engineName],
      primaryConfidence: score,
      fallbackUsed: true,
      fallbackReason: 'Primary engine failed'
    };
  }

  // Primary succeeded - check confidence
  const primaryParsed = transformOpenAIResponse(primaryResult.data);
  const { score: primaryScore, missingFields } = calculateConfidenceScore(primaryParsed);
  
  console.log(`📊 ${config.primaryEngine} confidence: ${(primaryScore * 100).toFixed(1)}%`);

  // Check if fallback is needed
  const needsFallback = primaryScore < config.fallbackThreshold || 
                        missingFields.length >= config.missingFieldsFallbackCount;

  if (!needsFallback) {
    return {
      extractionStatus: 'completed',
      extractedData: primaryParsed,
      extractedAt: new Date(),
      enginesUsed: [primaryResult.engineName],
      primaryConfidence: primaryScore,
      fallbackUsed: false
    };
  }

  // Step 2: Get secondary engine credentials and parse
  console.log(`🔄 Confidence below ${config.fallbackThreshold * 100}%, escalating to ${config.secondaryEngine}...`);
  
  const secondaryCreds = await getEngineCredentials(stateCode, config.secondaryEngine);
  if (!secondaryCreds) {
    // No secondary credentials - return primary result
    return {
      extractionStatus: 'completed',
      extractedData: primaryParsed,
      extractedAt: new Date(),
      enginesUsed: [primaryResult.engineName],
      primaryConfidence: primaryScore,
      fallbackUsed: false
    };
  }

  const secondaryResult = await parseWithEngine(
    config.secondaryEngine,
    optimized.buffer,
    optimized.mimeType,
    secondaryCreds.apiKey
  );

  const fallbackReason = primaryScore < config.fallbackThreshold 
    ? `Low confidence (${(primaryScore * 100).toFixed(1)}%)`
    : `Missing fields: ${missingFields.join(', ')}`;

  if (!secondaryResult.success || !secondaryResult.data) {
    return {
      extractionStatus: 'completed',
      extractedData: primaryParsed,
      extractedAt: new Date(),
      enginesUsed: [primaryResult.engineName, `${secondaryResult.engineName} (failed)`],
      primaryConfidence: primaryScore,
      fallbackUsed: true,
      fallbackReason: `${fallbackReason} - Secondary failed: ${secondaryResult.error}`
    };
  }

  // Step 3: Merge results
  const secondaryParsed = transformOpenAIResponse(secondaryResult.data);
  const { score: secondaryScore } = calculateConfidenceScore(secondaryParsed);
  
  console.log(`📊 ${config.secondaryEngine} confidence: ${(secondaryScore * 100).toFixed(1)}%`);

  const mergedData = mergeEngineResults(primaryParsed, secondaryParsed);
  const { score: mergedScore } = calculateConfidenceScore(mergedData);

  console.log(`📊 Merged confidence: ${(mergedScore * 100).toFixed(1)}%`);

  return {
    extractionStatus: 'completed',
    extractedData: mergedData,
    extractedAt: new Date(),
    enginesUsed: [primaryResult.engineName, secondaryResult.engineName],
    primaryConfidence: mergedScore,
    fallbackUsed: true,
    fallbackReason
  };
}
