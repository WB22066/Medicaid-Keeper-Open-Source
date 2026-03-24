import { MailService } from '@sendgrid/mail';
import { appConfig } from './config/app-config';

let mailService: MailService | null = null;

// Initialize SendGrid only if API key is available
if (process.env.SENDGRID_API_KEY) {
  mailService = new MailService();
  mailService.setApiKey(process.env.SENDGRID_API_KEY);
}

// Alternative email providers setup
interface SMTPConfig {
  host: string;
  port: number;
  secure: boolean;
  auth: {
    user: string;
    pass: string;
  };
}

function getSMTPConfig(): SMTPConfig | null {
  // Gmail SMTP
  if (process.env.GMAIL_EMAIL && process.env.GMAIL_APP_PASSWORD) {
    // Remove spaces from App Password (Gmail format: xxxx xxxx xxxx xxxx)
    const cleanPassword = process.env.GMAIL_APP_PASSWORD.replace(/\s+/g, '');
    
    console.log('🔧 Gmail SMTP Config initialized');
    console.log('Email:', process.env.GMAIL_EMAIL);
    console.log('Password format valid:', cleanPassword.length === 16 && /^[a-z]+$/.test(cleanPassword));
    
    return {
      host: 'smtp.gmail.com',
      port: 587,
      secure: false,
      auth: {
        user: process.env.GMAIL_EMAIL,
        pass: cleanPassword
      }
    };
  }
  
  // Outlook/Hotmail SMTP
  if (process.env.OUTLOOK_EMAIL && process.env.OUTLOOK_PASSWORD) {
    return {
      host: 'smtp-mail.outlook.com',
      port: 587,
      secure: false,
      auth: {
        user: process.env.OUTLOOK_EMAIL,
        pass: process.env.OUTLOOK_PASSWORD
      }
    };
  }
  
  // Custom SMTP
  if (process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS) {
    return {
      host: process.env.SMTP_HOST,
      port: parseInt(process.env.SMTP_PORT || '587'),
      secure: process.env.SMTP_SECURE === 'true',
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS
      }
    };
  }
  
  return null;
}

interface EmailParams {
  to: string | string[];
  from?: string;
  subject: string;
  text?: string;
  html?: string;
}

interface EmailAttachmentParams {
  content: string; // Base64 encoded content
  filename: string;
  type: string; // MIME type
  disposition?: string;
}

interface EmailWithAttachmentParams extends EmailParams {
  attachments?: EmailAttachmentParams[];
}

// Validate email address to prevent header injection
function isValidEmail(email: string): boolean {
  const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
  return emailRegex.test(email.trim());
}

// Sanitize string to prevent header injection
function sanitizeString(str: string): string {
  // Remove newlines, carriage returns, and other control characters
  return str.replace(/[\r\n\t]/g, '').trim();
}

export async function sendEmail(params: EmailParams): Promise<boolean> {
  // Validate all email addresses
  const recipients = Array.isArray(params.to) ? params.to : [params.to];
  for (const email of recipients) {
    if (!isValidEmail(email)) {
      console.error('Invalid email address:', email);
      return false;
    }
  }
  
  // Sanitize inputs to prevent header injection
  const sanitizedRecipients = recipients.map(email => sanitizeString(email));
  const sanitizedParams = {
    to: sanitizedRecipients.length === 1 ? sanitizedRecipients[0] : sanitizedRecipients,
    from: params.from ? sanitizeString(params.from) : appConfig.fromEmail,
    subject: sanitizeString(params.subject),
    text: params.text || '',
    html: params.html || undefined,
  };
  
  // Try SendGrid first
  if (mailService) {
    try {
      await mailService.send(sanitizedParams);
      console.log('✅ Email sent via SendGrid');
      return true;
    } catch (error: any) {
      console.error('SendGrid email error:', error);
      // Log detailed error information
      if (error.response && error.response.body) {
        console.error('SendGrid error details:', JSON.stringify(error.response.body, null, 2));
      }
    }
  }
  
  // Try SMTP providers (Gmail, Outlook, Custom SMTP)
  const smtpConfig = getSMTPConfig();
  if (smtpConfig) {
    try {
      // Use nodemailer for SMTP
      const nodemailer = await import('nodemailer');
      const transporter = nodemailer.createTransport(smtpConfig);
      
      await transporter.sendMail(sanitizedParams);
      
      console.log('✅ Email sent via SMTP');
      return true;
    } catch (error) {
      console.error('SMTP email error:', error);
    }
  }
  
  // If no email provider is configured, log the email details
  console.log('=== EMAIL SIMULATION (NO PROVIDER CONFIGURED) ===');
  console.log(`To: ${sanitizedParams.to}`);
  console.log(`From: ${sanitizedParams.from}`);
  console.log(`Subject: ${sanitizedParams.subject}`);
  console.log('Email Content:');
  console.log(sanitizedParams.text);
  console.log('=== END EMAIL SIMULATION ===');
  return true; // Return success when no provider is configured
}

export async function sendEmailWithAttachment(params: EmailWithAttachmentParams): Promise<boolean> {
  // Validate all recipient email addresses
  const recipients = Array.isArray(params.to) ? params.to : [params.to];
  for (const email of recipients) {
    if (!isValidEmail(email)) {
      console.error('Invalid email address:', email);
      return false;
    }
  }
  
  // Sanitize inputs to prevent header injection
  const sanitizedTo = recipients.map(e => sanitizeString(e));
  const sanitizedParams = {
    to: sanitizedTo.length === 1 ? sanitizedTo[0] : sanitizedTo,
    from: params.from ? sanitizeString(params.from) : appConfig.fromEmail,
    subject: sanitizeString(params.subject),
    text: params.text || '',
    html: params.html || undefined,
    attachments: params.attachments || [],
  };
  
  // Try SendGrid first
  if (mailService) {
    try {
      await mailService.send(sanitizedParams as any);
      console.log('✅ Email with attachment sent via SendGrid to:', sanitizedTo.join(', '));
      return true;
    } catch (error: any) {
      console.error('SendGrid email error:', error);
      if (error.response && error.response.body) {
        console.error('SendGrid error details:', JSON.stringify(error.response.body, null, 2));
      }
    }
  }
  
  // Try SMTP providers (Gmail, Outlook, Custom SMTP)
  const smtpConfig = getSMTPConfig();
  if (smtpConfig) {
    try {
      const nodemailer = await import('nodemailer');
      const transporter = nodemailer.createTransport(smtpConfig);
      
      await transporter.sendMail({
        from: sanitizedParams.from,
        to: sanitizedParams.to,
        subject: sanitizedParams.subject,
        text: sanitizedParams.text,
        html: sanitizedParams.html,
        attachments: sanitizedParams.attachments.map(att => ({
          filename: att.filename,
          content: Buffer.from(att.content, 'base64'),
          contentType: att.type,
        })),
      });
      
      console.log('✅ Email with attachment sent via SMTP to:', sanitizedTo.join(', '));
      return true;
    } catch (error) {
      console.error('SMTP email error:', error);
    }
  }
  
  // If no email provider is configured, log the email details
  console.log('=== EMAIL SIMULATION (NO PROVIDER CONFIGURED) ===');
  console.log(`To: ${sanitizedTo.join(', ')}`);
  console.log(`From: ${sanitizedParams.from}`);
  console.log(`Subject: ${sanitizedParams.subject}`);
  console.log('Email Content:');
  console.log(sanitizedParams.text);
  console.log(`Attachments: ${sanitizedParams.attachments.length} file(s)`);
  sanitizedParams.attachments.forEach(att => {
    console.log(`  - ${att.filename} (${att.type})`);
  });
  console.log('=== END EMAIL SIMULATION ===');
  return true;
}

// Email template generators for exemption notifications
// Helper function to convert status codes to user-friendly labels
function getStatusLabel(status: string): string {
  switch (status) {
    case 'waiting_on_enrollee':
      return 'Waiting on Enrollee';
    case 'under_review':
      return 'Under Review';
    default:
      return status.charAt(0).toUpperCase() + status.slice(1);
  }
}

export function generateExemptionStatusEmail(
  userName: string,
  status: string,
  exemptionType: string,
  denialReason?: string,
  adminName?: string,
  waitingMessage?: string,
  resetMessage?: string
) {
  const statusLabel = getStatusLabel(status);
  const subject = `Medicaid Exemption ${statusLabel}: ${exemptionType}`;
  
  let html = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; background-color: #f9f9f9;">
      <div style="background-color: white; padding: 30px; border-radius: 8px; box-shadow: 0 2px 4px rgba(0,0,0,0.1);">
        <div style="text-align: center; margin-bottom: 30px;">
          <h1 style="color: #1e40af; font-size: 24px; margin: 0;">${appConfig.name}</h1>
        </div>
        
        <h2 style="color: #1f2937; font-size: 20px; margin-bottom: 20px;">
          Exemption ${statusLabel}
        </h2>
        
        <p style="color: #374151; font-size: 16px; line-height: 1.5; margin-bottom: 15px;">
          Dear ${userName},
        </p>
        
        <p style="color: #374151; font-size: 16px; line-height: 1.5; margin-bottom: 20px;">
          Your ${exemptionType} exemption request has been changed to <strong>${statusLabel}</strong>${adminName ? ` by ${adminName}` : ''}.
        </p>`;

  if (status === 'approved') {
    html += `
        <div style="background-color: #dcfce7; border-left: 4px solid #16a34a; padding: 15px; margin-bottom: 20px;">
          <p style="color: #15803d; font-weight: 600; margin: 0;">
            ✅ Your exemption has been approved!
          </p>
        </div>`;
  } else if (status === 'denied') {
    html += `
        <div style="background-color: #fef2f2; border-left: 4px solid #dc2626; padding: 15px; margin-bottom: 20px;">
          <p style="color: #dc2626; font-weight: 600; margin: 0;">
            ❌ Your exemption request was not approved.
          </p>
        </div>`;
    
    if (denialReason) {
      html += `
        <p style="color: #374151; font-size: 16px; line-height: 1.5; margin-bottom: 15px;">
          <strong>Reason:</strong> ${denialReason}
        </p>`;
    }
  } else if (status === 'waiting_on_enrollee') {
    html += `
        <div style="background-color: #fefce8; border-left: 4px solid #eab308; padding: 15px; margin-bottom: 20px;">
          <p style="color: #a16207; font-weight: 600; margin: 0;">
            ⏳ Additional information needed
          </p>
        </div>`;
    
    if (waitingMessage) {
      html += `
        <p style="color: #374151; font-size: 16px; line-height: 1.5; margin-bottom: 15px;">
          <strong>What we need:</strong> ${waitingMessage}
        </p>`;
    }
  } else if (status === 'requested') {
    html += `
        <div style="background-color: #f3f4f6; border-left: 4px solid #6b7280; padding: 15px; margin-bottom: 20px;">
          <p style="color: #4b5563; font-weight: 600; margin: 0;">
            🔄 Exemption reset to requested status
          </p>
        </div>`;
    
    if (resetMessage) {
      html += `
        <p style="color: #374151; font-size: 16px; line-height: 1.5; margin-bottom: 15px;">
          <strong>Reset reason:</strong> ${resetMessage}
        </p>`;
    }
  }

  // Review notes are now handled separately as internal notes and not included in user emails

  html += `
        <p style="color: #374151; font-size: 16px; line-height: 1.5; margin-bottom: 20px;">
          You can view your exemption details and status by logging into your account.
        </p>
        
        <div style="text-align: center; margin-top: 30px;">
          <a href="${appConfig.url}/login" 
             style="display: inline-block; background-color: #1e40af; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; font-weight: 600;">
            View Your Account
          </a>
        </div>
        
        <div style="margin-top: 30px; padding-top: 20px; border-top: 1px solid #e5e7eb; font-size: 12px; color: #6b7280; text-align: center;">
          <p>This is an automated notification from ${appConfig.name}.</p>
          <p>If you have questions, please contact your case manager.</p>
        </div>
      </div>
    </div>`;

  const text = `
${appConfig.name} - Exemption ${statusLabel}

Dear ${userName},

Your ${exemptionType} exemption request has been changed to ${statusLabel}${adminName ? ` by ${adminName}` : ''}.

${status === 'denied' && denialReason ? `Reason: ${denialReason}` : ''}

${status === 'waiting_on_enrollee' && waitingMessage ? `What we need: ${waitingMessage}` : ''}

${status === 'requested' && resetMessage ? `Reset reason: ${resetMessage}` : ''}


You can view your exemption details by logging into your account at: ${appConfig.url}/login

This is an automated notification from ${appConfig.name}.
If you have questions, please contact your case manager.
  `.trim();

  return { subject, html, text };
}

export function generateExemptionNoteEmail(
  userName: string,
  exemptionType: string,
  noteContent: string,
  adminName: string
) {
  const subject = `New Message About Your ${exemptionType} Exemption`;
  
  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; background-color: #f9f9f9;">
      <div style="background-color: white; padding: 30px; border-radius: 8px; box-shadow: 0 2px 4px rgba(0,0,0,0.1);">
        <div style="text-align: center; margin-bottom: 30px;">
          <h1 style="color: #1e40af; font-size: 24px; margin: 0;">${appConfig.name}</h1>
        </div>
        
        <h2 style="color: #1f2937; font-size: 20px; margin-bottom: 20px;">
          New Message About Your Exemption
        </h2>
        
        <p style="color: #374151; font-size: 16px; line-height: 1.5; margin-bottom: 15px;">
          Dear ${userName},
        </p>
        
        <p style="color: #374151; font-size: 16px; line-height: 1.5; margin-bottom: 20px;">
          ${adminName} has added a new message regarding your ${exemptionType} exemption:
        </p>
        
        <div style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 20px; margin-bottom: 20px;">
          <p style="color: #475569; font-size: 14px; font-style: italic; margin-bottom: 10px;">
            Message from ${adminName}:
          </p>
          <p style="color: #1e293b; font-size: 16px; line-height: 1.6; margin: 0;">
            ${noteContent}
          </p>
        </div>
        
        <p style="color: #374151; font-size: 16px; line-height: 1.5; margin-bottom: 20px;">
          You can view all messages and respond by logging into your account.
        </p>
        
        <div style="text-align: center; margin-top: 30px;">
          <a href="${appConfig.url}/login" 
             style="display: inline-block; background-color: #1e40af; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; font-weight: 600;">
            View Message & Respond
          </a>
        </div>
        
        <div style="margin-top: 30px; padding-top: 20px; border-top: 1px solid #e5e7eb; font-size: 12px; color: #6b7280; text-align: center;">
          <p>This is an automated notification from ${appConfig.name}.</p>
          <p>If you have questions, please contact your case manager.</p>
        </div>
      </div>
    </div>`;

  const text = `
${appConfig.name} - New Message About Your Exemption

Dear ${userName},

${adminName} has added a new message regarding your ${exemptionType} exemption:

"${noteContent}"

You can view all messages and respond by logging into your account at: ${appConfig.url}/login

This is an automated notification from ${appConfig.name}.
If you have questions, please contact your case manager.
  `.trim();

  return { subject, html, text };
}

export function generateExemptionAttachmentEmail(
  userName: string,
  exemptionType: string,
  attachmentName: string,
  adminName: string
) {
  const subject = `New Document Added to Your ${exemptionType} Exemption`;
  
  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; background-color: #f9f9f9;">
      <div style="background-color: white; padding: 30px; border-radius: 8px; box-shadow: 0 2px 4px rgba(0,0,0,0.1);">
        <div style="text-align: center; margin-bottom: 30px;">
          <h1 style="color: #1e40af; font-size: 24px; margin: 0;">${appConfig.name}</h1>
        </div>
        
        <h2 style="color: #1f2937; font-size: 20px; margin-bottom: 20px;">
          New Document Added to Your Exemption
        </h2>
        
        <p style="color: #374151; font-size: 16px; line-height: 1.5; margin-bottom: 15px;">
          Dear ${userName},
        </p>
        
        <p style="color: #374151; font-size: 16px; line-height: 1.5; margin-bottom: 20px;">
          ${adminName} has added a new document to your ${exemptionType} exemption:
        </p>
        
        <div style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 20px; margin-bottom: 20px;">
          <p style="color: #475569; font-size: 14px; font-style: italic; margin-bottom: 10px;">
            Document uploaded by ${adminName}:
          </p>
          <p style="color: #1e293b; font-size: 16px; line-height: 1.6; margin: 0; font-weight: 600;">
            📎 ${attachmentName}
          </p>
        </div>
        
        <p style="color: #374151; font-size: 16px; line-height: 1.5; margin-bottom: 20px;">
          You can view this document and respond by logging into your account.
        </p>
        
        <div style="text-align: center; margin-top: 30px;">
          <a href="${appConfig.url}/login" 
             style="display: inline-block; background-color: #1e40af; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; font-weight: 600;">
            View Document & Respond
          </a>
        </div>
        
        <div style="margin-top: 30px; padding-top: 20px; border-top: 1px solid #e5e7eb; font-size: 12px; color: #6b7280; text-align: center;">
          <p>This is an automated notification from ${appConfig.name}.</p>
          <p>If you have questions, please contact your case manager.</p>
        </div>
      </div>
    </div>`;

  const text = `
${appConfig.name} - New Document Added to Your Exemption

Dear ${userName},

${adminName} has added a new document to your ${exemptionType} exemption:

Document: ${attachmentName}

You can view this document and respond by logging into your account at: ${appConfig.url}/login

This is an automated notification from ${appConfig.name}.
If you have questions, please contact your case manager.
  `.trim();

  return { subject, html, text };
}

export function generatePasswordResetEmail(resetUrl: string, firstName: string): { subject: string; html: string; text: string } {
  const subject = `Reset Your ${appConfig.name} Password`;
  
  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>Password Reset</title>
      <style>
        body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
        .container { max-width: 600px; margin: 0 auto; padding: 20px; }
        .header { background: #3b82f6; color: white; padding: 20px; text-align: center; border-radius: 8px 8px 0 0; }
        .content { background: #f9fafb; padding: 30px; border-radius: 0 0 8px 8px; }
        .button { 
          display: inline-block; 
          background: #3b82f6; 
          color: white; 
          padding: 12px 30px; 
          text-decoration: none; 
          border-radius: 6px; 
          font-weight: bold;
          margin: 20px 0;
        }
        .footer { margin-top: 30px; padding-top: 20px; border-top: 1px solid #e5e7eb; font-size: 12px; color: #6b7280; }
      </style>
    </head>
    <body>
      <div class="container">
        <div class="header">
          <h1>🏥 ${appConfig.name}</h1>
          <p>Password Reset Request</p>
        </div>
        <div class="content">
          <h2>Hello ${firstName},</h2>
          
          <p>We received a request to reset your password for your ${appConfig.name} account. If you didn't make this request, you can safely ignore this email.</p>
          
          <p>To reset your password, click the button below:</p>
          
          <p style="text-align: center;">
            <a href="${resetUrl}" class="button">Reset My Password</a>
          </p>
          
          <p>Or copy and paste this link into your browser:</p>
          <p style="word-break: break-all; background: #e5e7eb; padding: 10px; border-radius: 4px; font-family: monospace;">
            ${resetUrl}
          </p>
          
          <p><strong>This link will expire in 1 hour</strong> for security reasons.</p>
          
          <p>If you continue to have trouble accessing your account, please contact our support team.</p>
          
          <p>Best regards,<br>The ${appConfig.name} Team</p>
        </div>
        <div class="footer">
          <p>This email was sent from ${appConfig.name}. If you didn't request this password reset, please ignore this email.</p>
        </div>
      </div>
    </body>
    </html>
  `;
  
  const text = `
    ${appConfig.name} - Password Reset Request
    
    Hello ${firstName},
    
    We received a request to reset your password for your ${appConfig.name} account. If you didn't make this request, you can safely ignore this email.
    
    To reset your password, visit this link:
    ${resetUrl}
    
    This link will expire in 1 hour for security reasons.
    
    If you continue to have trouble accessing your account, please contact our support team.
    
    Best regards,
    The ${appConfig.name} Team
  `;
  
  return { subject, html, text };
}

/**
 * Generate magic link email for passwordless login
 */
export function generateMagicLinkEmail(magicLinkUrl: string, firstName: string): { subject: string; html: string; text: string } {
  const subject = `Your ${appConfig.name} Login Link`;
  
  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>Magic Login Link</title>
      <style>
        body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
        .container { max-width: 600px; margin: 0 auto; padding: 20px; }
        .header { background: #7c3aed; color: white; padding: 20px; text-align: center; border-radius: 8px 8px 0 0; }
        .content { background: #f9fafb; padding: 30px; border-radius: 0 0 8px 8px; }
        .button { 
          display: inline-block; 
          background: #7c3aed; 
          color: white; 
          padding: 14px 35px; 
          text-decoration: none; 
          border-radius: 6px; 
          font-weight: bold;
          margin: 20px 0;
          font-size: 16px;
        }
        .footer { margin-top: 30px; padding-top: 20px; border-top: 1px solid #e5e7eb; font-size: 12px; color: #6b7280; }
      </style>
    </head>
    <body>
      <div class="container">
        <div class="header">
          <h1>🏥 ${appConfig.name}</h1>
          <p>Passwordless Login</p>
        </div>
        <div class="content">
          <h2>Hello ${firstName},</h2>
          
          <p>Click the button below to securely log in to your ${appConfig.name} account. No password needed!</p>
          
          <p style="text-align: center;">
            <a href="${magicLinkUrl}" class="button">Log In to My Account</a>
          </p>
          
          <p>Or copy and paste this link into your browser:</p>
          <p style="word-break: break-all; background: #e5e7eb; padding: 10px; border-radius: 4px; font-family: monospace;">
            ${magicLinkUrl}
          </p>
          
          <p><strong>This link will expire in 15 minutes</strong> for security reasons.</p>
          
          <p>If you didn't request this login link, you can safely ignore this email.</p>
          
          <p>Best regards,<br>The ${appConfig.name} Team</p>
        </div>
        <div class="footer">
          <p>This email was sent from ${appConfig.name}. If you didn't request this login link, please ignore this email.</p>
        </div>
      </div>
    </body>
    </html>
  `;
  
  const text = `
    ${appConfig.name} - Magic Login Link
    
    Hello ${firstName},
    
    Click the link below to securely log in to your ${appConfig.name} account. No password needed!
    
    ${magicLinkUrl}
    
    This link will expire in 15 minutes for security reasons.
    
    If you didn't request this login link, you can safely ignore this email.
    
    Best regards,
    The ${appConfig.name} Team
  `;
  
  return { subject, html, text };
}

/**
 * Generate welcome email for new enrollees with password setup link
 */
export function generateWelcomeEmail(setupUrl: string, firstName: string): { subject: string; html: string; text: string } {
  const subject = `Welcome to ${appConfig.name} - Set Up Your Account`;
  
  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>Welcome to ${appConfig.name}</title>
      <style>
        body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
        .container { max-width: 600px; margin: 0 auto; padding: 20px; }
        .header { background: #3b82f6; color: white; padding: 20px; text-align: center; border-radius: 8px 8px 0 0; }
        .content { background: #f9fafb; padding: 30px; border-radius: 0 0 8px 8px; }
        .button { 
          display: inline-block; 
          background: #3b82f6; 
          color: white; 
          padding: 12px 30px; 
          text-decoration: none; 
          border-radius: 6px; 
          font-weight: bold;
          margin: 20px 0;
        }
        .footer { margin-top: 30px; padding-top: 20px; border-top: 1px solid #e5e7eb; font-size: 12px; color: #6b7280; }
      </style>
    </head>
    <body>
      <div class="container">
        <div class="header">
          <h1>Welcome to ${appConfig.name}!</h1>
        </div>
        <div class="content">
          <p>Hello ${firstName},</p>
          
          <p>Your ${appConfig.name} account has been created. To get started, please set up your password by clicking the button below:</p>
          
          <div style="text-align: center;">
            <a href="${setupUrl}" class="button">Set Up My Password</a>
          </div>
          
          <p>Or copy and paste this link into your browser:</p>
          <p style="background: #fff; padding: 10px; border: 1px solid #e5e7eb; border-radius: 4px; word-break: break-all;">
            ${setupUrl}
          </p>
          
          <p><strong>Important:</strong> This link will expire in 5 days. If it expires, you can request a new password reset link from the login page.</p>
          
          <p>Once you've set your password, you'll be able to:</p>
          <ul>
            <li>Log your Medicaid activities</li>
            <li>Track your monthly hours</li>
            <li>Stay compliant with state requirements</li>
          </ul>
          
          <div class="footer">
            <p>If you didn't expect this email or have questions, please contact your state administrator.</p>
            <p>This email was sent from ${appConfig.name}.</p>
          </div>
        </div>
      </div>
    </body>
    </html>
  `;
  
  const text = `
    Welcome to ${appConfig.name}!
    
    Hello ${firstName},
    
    Your ${appConfig.name} account has been created. To get started, please set up your password by visiting this link:
    
    ${setupUrl}
    
    This link will expire in 5 days for security reasons. If it expires, you can request a new password reset link from the login page.
    
    Once you've set your password, you'll be able to:
    - Log your Medicaid activities
    - Track your monthly hours
    - Stay compliant with state requirements
    
    If you didn't expect this email or have questions, please contact your state administrator.
    
    Best regards,
    The ${appConfig.name} Team
  `;
  
  return { subject, html, text };
}

/**
 * Generate case worker invitation email
 */
export function generateCaseWorkerInvitationEmail(invitationUrl: string, firstName: string, stateName: string): { subject: string; html: string; text: string } {
  const subject = `You're Invited to Join ${appConfig.name} as a Case Worker`;
  
  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>Case Worker Invitation</title>
      <style>
        body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
        .container { max-width: 600px; margin: 0 auto; padding: 20px; }
        .header { background: #3b82f6; color: white; padding: 20px; text-align: center; border-radius: 8px 8px 0 0; }
        .content { background: #f9fafb; padding: 30px; border-radius: 0 0 8px 8px; }
        .button { 
          display: inline-block; 
          background: #3b82f6; 
          color: white; 
          padding: 12px 30px; 
          text-decoration: none; 
          border-radius: 6px; 
          font-weight: bold;
          margin: 20px 0;
        }
        .footer { margin-top: 30px; padding-top: 20px; border-top: 1px solid #e5e7eb; font-size: 12px; color: #6b7280; }
      </style>
    </head>
    <body>
      <div class="container">
        <div class="header">
          <h1>Welcome to ${appConfig.name}!</h1>
        </div>
        <div class="content">
          <p>Hello ${firstName},</p>
          
          <p>You've been invited to join ${appConfig.name} as a Case Worker for ${stateName}. As a case worker, you'll be able to:</p>
          
          <ul>
            <li>Review and manage enrollee exemption requests</li>
            <li>Monitor enrollee compliance and activities</li>
            <li>Assist enrollees with their Medicaid requirements</li>
          </ul>
          
          <p>To get started, please accept your invitation and set up your password by clicking the button below:</p>
          
          <div style="text-align: center;">
            <a href="${invitationUrl}" class="button">Accept Invitation</a>
          </div>
          
          <p>Or copy and paste this link into your browser:</p>
          <p style="background: #fff; padding: 10px; border: 1px solid #e5e7eb; border-radius: 4px; word-break: break-all;">
            ${invitationUrl}
          </p>
          
          <p><strong>Important:</strong> This invitation link will remain active until you complete the setup process.</p>
          
          <div class="footer">
            <p>If you didn't expect this email or have questions, please contact your state administrator.</p>
            <p>This email was sent from ${appConfig.name}.</p>
          </div>
        </div>
      </div>
    </body>
    </html>
  `;
  
  const text = `
    Welcome to ${appConfig.name}!
    
    Hello ${firstName},
    
    You've been invited to join ${appConfig.name} as a Case Worker for ${stateName}. 
    
    As a case worker, you'll be able to:
    - Review and manage enrollee exemption requests
    - Monitor enrollee compliance and activities
    - Assist enrollees with their Medicaid requirements
    
    To get started, please accept your invitation and set up your password by visiting this link:
    
    ${invitationUrl}
    
    This invitation link will remain active until you complete the setup process.
    
    If you didn't expect this email or have questions, please contact your state administrator.
    
    Best regards,
    The ${appConfig.name} Team
  `;
  
  return { subject, html, text };
}

/**
 * Generate new user registration notification email for admin
 */
export function generateAdminNotificationEmail(username: string, email: string, registrationTime: Date) {
  const subject = `New User Registration - ${username}`;
  
  const formattedTime = registrationTime.toLocaleString('en-US', {
    timeZone: 'America/New_York',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit',
    hour12: true
  });

  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>New User Registration</title>
      <style>
        body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; }
        .container { max-width: 600px; margin: 0 auto; padding: 20px; }
        .header { background: linear-gradient(135deg, #3b82f6 0%, #1d4ed8 100%); color: white; padding: 30px; text-align: center; border-radius: 8px 8px 0 0; }
        .content { background: #ffffff; padding: 30px; border: 1px solid #e5e7eb; }
        .footer { background: #f9fafb; padding: 20px; text-align: center; border: 1px solid #e5e7eb; border-top: 0; border-radius: 0 0 8px 8px; font-size: 14px; color: #6b7280; }
        .info-box { background: #f0f9ff; border: 1px solid #bae6fd; border-radius: 6px; padding: 20px; margin: 20px 0; }
        .info-row { display: flex; justify-content: space-between; margin: 10px 0; padding: 8px 0; border-bottom: 1px solid #e5e7eb; }
        .label { font-weight: 600; color: #374151; }
        .value { color: #6b7280; }
        h1 { margin: 0; font-size: 24px; }
        h2 { color: #1f2937; margin-top: 0; }
        p { line-height: 1.6; color: #4b5563; margin: 16px 0; }
      </style>
    </head>
    <body>
      <div class="container">
        <div class="header">
          <h1>🎉 New User Registration</h1>
          <p style="margin: 10px 0 0 0; opacity: 0.9;">${appConfig.name}</p>
        </div>
        <div class="content">
          <h2>New Account Created</h2>
          <p>A new user has just registered for the ${appConfig.name} application.</p>
          
          <div class="info-box">
            <h3 style="margin-top: 0; color: #1e40af;">Registration Details</h3>
            <div class="info-row">
              <span class="label">Username:</span>
              <span class="value">${username}</span>
            </div>
            <div class="info-row">
              <span class="label">Email Address:</span>
              <span class="value">${email}</span>
            </div>
            <div class="info-row">
              <span class="label">Registration Time:</span>
              <span class="value">${formattedTime} EST</span>
            </div>
          </div>
          
          <p>The user has been automatically logged in and can now start using the application to track their Medicaid compliance activities.</p>
          
          <p>You can view and manage all users through the admin dashboard.</p>
        </div>
        <div class="footer">
          <p>This is an automated notification from ${appConfig.name} admin system.</p>
        </div>
      </div>
    </body>
    </html>
  `;
  
  const text = `
    ${appConfig.name} - New User Registration
    
    A new user has registered for the ${appConfig.name} application.
    
    Registration Details:
    Username: ${username}
    Email: ${email}
    Registration Time: ${formattedTime} EST
    
    The user has been automatically logged in and can now start using the application.
    
    You can view and manage all users through the admin dashboard.
    
    This is an automated notification from ${appConfig.name} admin system.
  `;
  
  return { subject, html, text };
}

/**
 * Generate email verification email for new users
 */
export function generateEmailVerificationEmail(firstName: string, verificationUrl: string) {
  const subject = `Welcome to ${appConfig.name} - Activate Your Account`;
  
  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>Activate Your Account</title>
      <style>
        body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; margin: 0; padding: 0; }
        .container { max-width: 600px; margin: 0 auto; padding: 20px; }
        .header { background: linear-gradient(135deg, #059669 0%, #047857 100%); color: white; padding: 30px; text-align: center; border-radius: 8px 8px 0 0; }
        .content { background: #ffffff; padding: 30px; border: 1px solid #e5e7eb; }
        .footer { background: #f9fafb; padding: 20px; text-align: center; border: 1px solid #e5e7eb; border-top: 0; border-radius: 0 0 8px 8px; font-size: 14px; color: #6b7280; }
        .button { display: inline-block; background: #059669; color: white; padding: 14px 32px; text-decoration: none; border-radius: 6px; font-weight: 600; margin: 20px 0; }
        .button:hover { background: #047857; }
        h1 { margin: 0; font-size: 24px; }
        h2 { color: #1f2937; margin-top: 0; }
        p { line-height: 1.6; color: #4b5563; margin: 16px 0; }
        .welcome-box { background: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 6px; padding: 20px; margin: 20px 0; text-align: center; }
        .link-box { background: #f8fafc; border: 1px solid #e2e8f0; padding: 15px; border-radius: 4px; font-family: monospace; word-break: break-all; }
      </style>
    </head>
    <body>
      <div class="container">
        <div class="header">
          <h1>🏥 ${appConfig.name}</h1>
          <p style="margin: 10px 0 0 0; opacity: 0.9;">Account Activation</p>
        </div>
        <div class="content">
          <h2>Welcome ${firstName}!</h2>
          <p>Thank you for registering with ${appConfig.name}. Your account has been created successfully and is ready for activation.</p>
          
          <div class="welcome-box">
            <h3 style="margin-top: 0; color: #059669;">Account Activation Required</h3>
            <p style="margin-bottom: 0;">To begin using your ${appConfig.name} account, please activate it by selecting the button below:</p>
          </div>
          
          <p style="text-align: center;">
            <a href="${verificationUrl}" class="button">Activate My Account</a>
          </p>
          
          <p>Alternatively, you may copy and paste this activation link into your web browser:</p>
          <div class="link-box">
            ${verificationUrl}
          </div>
          
          <p><strong>This activation link is valid for 24 hours</strong> to ensure account security.</p>
          
          <p>After activation, you will have access to:</p>
          <ul>
            <li>Medicaid compliance activity tracking</li>
            <li>Monthly reporting tools</li>
            <li>SMS activity logging</li>
            <li>Secure account management</li>
          </ul>
          
          <p>If you did not create this account, no action is required on your part.</p>
          
          <p>Thank you,<br>${appConfig.name} Support Team</p>
        </div>
        <div class="footer">
          <p>${appConfig.name} | Compliance Activity Tracking<br>
          This message was sent to support your account registration.</p>
        </div>
      </div>
    </body>
    </html>
  `;
  
  const text = `
    ${appConfig.name} - Account Activation Required
    
    Welcome ${firstName}!
    
    Thank you for registering with ${appConfig.name}. Your account has been created successfully and is ready for activation.
    
    To activate your account, visit this link:
    ${verificationUrl}
    
    This activation link is valid for 24 hours to ensure account security.
    
    After activation, you will have access to Medicaid compliance activity tracking, monthly reporting tools, SMS activity logging, and secure account management.
    
    If you did not create this account, no action is required on your part.
    
    Thank you,
    ${appConfig.name} Support Team
  `;
  
  return { subject, html, text };
}

export function generateCredentialChangeEmail(
  firstName: string,
  changeType: 'email' | 'username' | 'both',
  oldEmail?: string,
  newEmail?: string,
  oldUsername?: string,
  newUsername?: string,
  isOldEmail: boolean = false
) {
  const recipient = isOldEmail ? 'Previous Email' : 'New Email';
  const subject = `Important: Your ${appConfig.name} Account Credentials Have Changed`;
  
  let changeDetails = '';
  if (changeType === 'email') {
    changeDetails = `<strong>Email Changed:</strong> ${oldEmail} → ${newEmail}`;
  } else if (changeType === 'username') {
    changeDetails = `<strong>Username Changed:</strong> ${oldUsername} → ${newUsername}`;
  } else {
    changeDetails = `
      <strong>Email Changed:</strong> ${oldEmail} → ${newEmail}<br>
      <strong>Username Changed:</strong> ${oldUsername} → ${newUsername}
    `;
  }
  
  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>Credential Change Notification</title>
      <style>
        body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
        .container { max-width: 600px; margin: 0 auto; padding: 20px; }
        .header { background: #dc2626; color: white; padding: 20px; text-align: center; border-radius: 8px 8px 0 0; }
        .content { background: #f9fafb; padding: 30px; border-radius: 0 0 8px 8px; }
        .alert-box {
          background: #fef2f2;
          border: 2px solid #dc2626;
          border-radius: 8px;
          padding: 20px;
          margin: 20px 0;
        }
        .info-box {
          background: #eff6ff;
          border: 1px solid #3b82f6;
          border-radius: 8px;
          padding: 20px;
          margin: 20px 0;
        }
        .footer { margin-top: 30px; padding-top: 20px; border-top: 1px solid #e5e7eb; font-size: 12px; color: #6b7280; }
      </style>
    </head>
    <body>
      <div class="container">
        <div class="header">
          <h1>⚠️ Credential Change Alert</h1>
          <p>${appConfig.name} Account Update</p>
        </div>
        <div class="content">
          <h2>Hello ${firstName},</h2>
          
          <div class="alert-box">
            <p style="margin: 0; font-weight: bold; color: #991b1b;">
              Your account credentials have been updated by a state administrator during a batch import process.
            </p>
          </div>
          
          <div class="info-box">
            <h3 style="margin-top: 0; color: #1e40af;">What Changed:</h3>
            <p style="margin: 0;">
              ${changeDetails}
            </p>
          </div>
          
          <p>
            <strong>Recipient:</strong> ${recipient}
          </p>
          
          <p>
            This change was made by your state's Medicaid office through their administrative system. 
            ${isOldEmail ? 'This notification is being sent to your previous email address for your records.' : 'Going forward, please use your new credentials to access your account.'}
          </p>
          
          <p>
            <strong>What you need to do:</strong>
          </p>
          <ul>
            <li>If you authorized this change, no action is required</li>
            <li>If you did NOT request this change, contact your state Medicaid office immediately</li>
            ${!isOldEmail ? '<li>Use your new email address for future logins</li>' : ''}
          </ul>
          
          <p style="text-align: center; margin: 30px 0;">
            <a href="${appConfig.url}/login" 
               style="display: inline-block; background-color: #3b82f6; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; font-weight: 600;">
              Log In to Your Account
            </a>
          </p>
          
          <div class="footer">
            <p><strong>Security Notice:</strong> If you suspect unauthorized access to your account, please contact your case manager or state Medicaid office immediately.</p>
            <p>This is an automated notification from ${appConfig.name}. This message was sent because your account credentials were updated.</p>
          </div>
        </div>
      </div>
    </body>
    </html>
  `;
  
  const text = `
${appConfig.name} - Credential Change Alert

Hello ${firstName},

IMPORTANT: Your account credentials have been updated by a state administrator during a batch import process.

What Changed:
${changeType === 'email' ? `Email: ${oldEmail} → ${newEmail}` : ''}
${changeType === 'username' ? `Username: ${oldUsername} → ${newUsername}` : ''}
${changeType === 'both' ? `Email: ${oldEmail} → ${newEmail}\nUsername: ${oldUsername} → ${newUsername}` : ''}

Recipient: ${recipient}

This change was made by your state's Medicaid office through their administrative system.
${isOldEmail ? 'This notification is being sent to your previous email address for your records.' : 'Going forward, please use your new credentials to access your account.'}

What you need to do:
- If you authorized this change, no action is required
- If you did NOT request this change, contact your state Medicaid office immediately
${!isOldEmail ? '- Use your new email address for future logins' : ''}

Log in to your account at: ${appConfig.url}/login

SECURITY NOTICE: If you suspect unauthorized access to your account, please contact your case manager or state Medicaid office immediately.

This is an automated notification from ${appConfig.name}.
  `.trim();
  
  return { subject, html, text };
}