/**
 * Template Rendering Utilities
 * 
 * Provides Handlebars-based template rendering with validation for email and SMS templates.
 * Includes SMS length validation and graceful error handling.
 */

import Handlebars from 'handlebars';

// SMS length constants (GSM-7 encoding standard)
const SMS_SHORT_MAX_LENGTH = 160;
const SMS_LONG_MAX_LENGTH = 1600; // 10 concatenated segments

export interface RenderResult {
  success: boolean;
  rendered?: string;
  error?: string;
  warnings?: string[];
}

export interface SmsRenderResult extends RenderResult {
  length?: number;
  segmentCount?: number;
}

/**
 * Compile and render a Handlebars template with data
 */
export function renderTemplate(
  template: string | null | undefined,
  data: Record<string, any>
): RenderResult {
  if (!template) {
    return {
      success: false,
      error: 'Template is empty or null'
    };
  }

  try {
    const compiled = Handlebars.compile(template, { noEscape: false });
    const rendered = compiled(data);
    
    return {
      success: true,
      rendered
    };
  } catch (error: any) {
    return {
      success: false,
      error: `Template syntax error: ${error.message}`
    };
  }
}

/**
 * Render email subject with validation
 */
export function renderEmailSubject(
  subject: string | null | undefined,
  data: Record<string, any>
): RenderResult {
  const result = renderTemplate(subject, data);
  
  if (result.success && result.rendered) {
    const warnings: string[] = [];
    
    // Warn if subject is too long (many email clients truncate at ~78 chars)
    if (result.rendered.length > 78) {
      warnings.push(`Subject line is ${result.rendered.length} characters (recommended max: 78)`);
    }
    
    // Warn if subject contains newlines
    if (result.rendered.includes('\n')) {
      warnings.push('Subject line contains newline characters (will be stripped by most email clients)');
    }
    
    if (warnings.length > 0) {
      return { ...result, warnings };
    }
  }
  
  return result;
}

/**
 * Render email body HTML with validation
 */
export function renderEmailBodyHtml(
  bodyHtml: string | null | undefined,
  data: Record<string, any>
): RenderResult {
  const result = renderTemplate(bodyHtml, data);
  
  if (result.success && result.rendered) {
    const warnings: string[] = [];
    
    // Check for common HTML issues
    if (!result.rendered.includes('<p>') && !result.rendered.includes('<br')) {
      warnings.push('HTML body contains no paragraph or line break tags (may render as one long line)');
    }
    
    if (warnings.length > 0) {
      return { ...result, warnings };
    }
  }
  
  return result;
}

/**
 * Render email body plain text with validation
 */
export function renderEmailBodyText(
  bodyText: string | null | undefined,
  data: Record<string, any>
): RenderResult {
  return renderTemplate(bodyText, data);
}

/**
 * Calculate SMS segment count based on message length
 * GSM-7 encoding: 160 chars per segment (single), 153 chars per segment (multi-part)
 */
function calculateSmsSegments(message: string): { length: number; segmentCount: number } {
  const length = message.length;
  
  if (length === 0) {
    return { length: 0, segmentCount: 0 };
  }
  
  if (length <= 160) {
    return { length, segmentCount: 1 };
  }
  
  // Multi-part SMS uses 153 chars per segment (7 chars for UDH header)
  const segmentCount = Math.ceil(length / 153);
  return { length, segmentCount };
}

/**
 * Render SMS short body with length validation
 */
export function renderSmsShort(
  bodyTextShort: string | null | undefined,
  data: Record<string, any>
): SmsRenderResult {
  const result = renderTemplate(bodyTextShort, data);
  
  if (!result.success) {
    return result;
  }
  
  if (!result.rendered) {
    return {
      success: false,
      error: 'Rendered SMS is empty'
    };
  }
  
  const { length, segmentCount } = calculateSmsSegments(result.rendered);
  const warnings: string[] = [];
  
  // Validate length
  if (length > SMS_SHORT_MAX_LENGTH) {
    warnings.push(`SMS too long: ${length} characters (max: ${SMS_SHORT_MAX_LENGTH}). Consider using long SMS template.`);
  }
  
  if (segmentCount > 1) {
    warnings.push(`SMS will be sent as ${segmentCount} segments (${length} chars). Cost: ${segmentCount}x single SMS.`);
  }
  
  return {
    success: true,
    rendered: result.rendered,
    length,
    segmentCount,
    warnings: warnings.length > 0 ? warnings : undefined
  };
}

/**
 * Render SMS long body with length validation
 */
export function renderSmsLong(
  bodyTextLong: string | null | undefined,
  data: Record<string, any>
): SmsRenderResult {
  const result = renderTemplate(bodyTextLong, data);
  
  if (!result.success) {
    return result;
  }
  
  if (!result.rendered) {
    return {
      success: false,
      error: 'Rendered SMS is empty'
    };
  }
  
  const { length, segmentCount } = calculateSmsSegments(result.rendered);
  const warnings: string[] = [];
  
  // Validate length
  if (length > SMS_LONG_MAX_LENGTH) {
    return {
      success: false,
      error: `SMS too long: ${length} characters (max: ${SMS_LONG_MAX_LENGTH})`
    };
  }
  
  if (segmentCount > 3) {
    warnings.push(`SMS will be sent as ${segmentCount} segments (${length} chars). Cost: ${segmentCount}x single SMS.`);
  }
  
  return {
    success: true,
    rendered: result.rendered,
    length,
    segmentCount,
    warnings: warnings.length > 0 ? warnings : undefined
  };
}

/**
 * Render complete email template (subject + HTML + text)
 */
export interface EmailRenderResult {
  success: boolean;
  subject?: string;
  bodyHtml?: string;
  bodyText?: string;
  errors?: string[];
  warnings?: string[];
}

export function renderEmailTemplate(
  subject: string | null | undefined,
  bodyHtml: string | null | undefined,
  bodyText: string | null | undefined,
  data: Record<string, any>
): EmailRenderResult {
  const subjectResult = renderEmailSubject(subject, data);
  const htmlResult = renderEmailBodyHtml(bodyHtml, data);
  const textResult = renderEmailBodyText(bodyText, data);
  
  const errors: string[] = [];
  const warnings: string[] = [];
  
  if (!subjectResult.success) {
    errors.push(`Subject: ${subjectResult.error}`);
  } else {
    if (subjectResult.warnings) {
      warnings.push(...subjectResult.warnings.map(w => `Subject: ${w}`));
    }
  }
  
  if (!htmlResult.success) {
    errors.push(`HTML Body: ${htmlResult.error}`);
  } else {
    if (htmlResult.warnings) {
      warnings.push(...htmlResult.warnings.map(w => `HTML Body: ${w}`));
    }
  }
  
  if (!textResult.success) {
    errors.push(`Text Body: ${textResult.error}`);
  } else {
    if (textResult.warnings) {
      warnings.push(...textResult.warnings.map(w => `Text Body: ${w}`));
    }
  }
  
  if (errors.length > 0) {
    return {
      success: false,
      errors
    };
  }
  
  return {
    success: true,
    subject: subjectResult.rendered,
    bodyHtml: htmlResult.rendered,
    bodyText: textResult.rendered,
    warnings: warnings.length > 0 ? warnings : undefined
  };
}

/**
 * Render complete SMS template (short or long fallback)
 */
export interface SmsTemplateRenderResult {
  success: boolean;
  message?: string;
  usedTemplate: 'short' | 'long' | null;
  length?: number;
  segmentCount?: number;
  errors?: string[];
  warnings?: string[];
}

export function renderSmsTemplate(
  bodyTextShort: string | null | undefined,
  bodyTextLong: string | null | undefined,
  data: Record<string, any>,
  preferShort: boolean = true
): SmsTemplateRenderResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  
  // Try short template first if preferred
  if (preferShort && bodyTextShort) {
    const shortResult = renderSmsShort(bodyTextShort, data);
    
    if (shortResult.success && shortResult.length && shortResult.length <= SMS_SHORT_MAX_LENGTH) {
      return {
        success: true,
        message: shortResult.rendered,
        usedTemplate: 'short',
        length: shortResult.length,
        segmentCount: shortResult.segmentCount,
        warnings: shortResult.warnings
      };
    }
    
    // Short template failed or too long, try long fallback
    if (shortResult.warnings) {
      warnings.push(...shortResult.warnings.map(w => `Short template: ${w}`));
    }
  }
  
  // Use long template as fallback or if preferred
  if (bodyTextLong) {
    const longResult = renderSmsLong(bodyTextLong, data);
    
    if (longResult.success) {
      return {
        success: true,
        message: longResult.rendered,
        usedTemplate: 'long',
        length: longResult.length,
        segmentCount: longResult.segmentCount,
        warnings: warnings.length > 0 ? [...warnings, ...(longResult.warnings || [])] : longResult.warnings
      };
    }
    
    errors.push(`Long template: ${longResult.error}`);
  }
  
  // No valid template found
  if (!bodyTextShort && !bodyTextLong) {
    errors.push('No SMS template available (both short and long are empty)');
  }
  
  return {
    success: false,
    usedTemplate: null,
    errors
  };
}

/**
 * Validate template syntax without rendering
 * Useful for admin UI to check templates before saving
 */
export function validateTemplateSyntax(template: string | null | undefined): { valid: boolean; error?: string } {
  if (!template) {
    return { valid: false, error: 'Template is empty' };
  }
  
  try {
    Handlebars.compile(template, { noEscape: false });
    return { valid: true };
  } catch (error: any) {
    return {
      valid: false,
      error: error.message
    };
  }
}

/**
 * Extract variables from a Handlebars template
 * Returns array of variable names (e.g., ['firstName', 'resetLink'])
 */
export function extractTemplateVariables(template: string | null | undefined): string[] {
  if (!template) {
    return [];
  }
  
  const variablePattern = /\{\{([^}]+)\}\}/g;
  const variables = new Set<string>();
  
  let match;
  while ((match = variablePattern.exec(template)) !== null) {
    // Remove any helper/block syntax (e.g., '{{#if foo}}' → 'foo')
    const varName = match[1].trim().replace(/^[#/^]/, '').split(/\s+/)[0];
    variables.add(varName);
  }
  
  return Array.from(variables).sort();
}
