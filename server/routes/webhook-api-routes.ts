import express, { type Express, Request, Response } from "express";
import type { IStorage } from "../storage";
import { handleEmailWebhook, processInboundEmail } from "../email-service";
import { sendEmail } from "../sendgrid";
import { smsService } from "../sms-service";
import { mmsProcessor } from "../mms-processor";
import { getPendingAttachment, setAwaitingMedia, clearPendingAttachment } from "../voice/pending-attachment";
import twilio from "twilio";
import { appConfig } from '../config/app-config';

const { MessagingResponse } = twilio.twiml;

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
    'SERVICE': 'community-service',
    'VOLUNTEER': 'community-service'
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
    console.log(`🔧 Fuzzy match: "${input}" → "${bestMatch}" (distance: ${bestDistance})`);
    return typeMap[bestMatch];
  }
  
  return null;
}

// Helper function to parse SMS text into activity data
function parseSmsForActivity(messageBody: string) {
  const message = messageBody.toUpperCase().trim();
  
  // Handle help requests
  if (message === "HELP" || message === "H") {
    return null;
  }
  
  // Handle status requests
  if (message === "STATUS" || message === "S") {
    return null;
  }

  // Parse format: [TYPE] [HOURS] [DESCRIPTION] or [TYPE] [DESCRIPTION] [HOURS]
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

  // Try standard format first: TYPE HOURS DESCRIPTION
  let hoursStr = parts[1];
  let hours = parseFloat(hoursStr);
  let description: string;
  
  if (!isNaN(hours) && hours > 0 && hours <= 500) {
    // Standard format: TYPE HOURS DESCRIPTION
    description = parts.slice(2).join(' ');
    console.log(`📝 Using standard format: TYPE HOURS DESCRIPTION`);
  } else {
    // Try alternate format: TYPE DESCRIPTION HOURS (hours at the end)
    hoursStr = parts[parts.length - 1];
    hours = parseFloat(hoursStr);
    
    if (isNaN(hours) || hours <= 0 || hours > 500) {
      console.log(`❌ Could not parse hours from "${parts[1]}" or "${parts[parts.length - 1]}"`);
      return null;
    }
    
    description = parts.slice(1, parts.length - 1).join(' ');
    console.log(`📝 Using alternate format: TYPE DESCRIPTION HOURS`);
  }
  
  if (!description.trim()) {
    return null;
  }

  return {
    type,
    hours,
    description: description.trim(),
  };
}

export function registerWebhookApiRoutes(
  app: Express,
  storage: IStorage,
  requireAuth: (req: Request, res: any, next: any) => Promise<void>,
  requireHybridAdmin: (req: Request, res: any, next: any) => Promise<void>
) {
  
  // Helper function to calculate monthly activity status (uses closure-scoped storage)
  async function calculateMonthlyStatus(userId: string): Promise<string> {
    const now = new Date();
    const currentYear = now.getFullYear();
    const currentMonth = now.getMonth() + 1; // Convert to 1-12
    
    // Calculate previous month
    const lastMonth = currentMonth === 1 ? 12 : currentMonth - 1;
    const lastMonthYear = currentMonth === 1 ? currentYear - 1 : currentYear;
    
    // Query the VIEW for current month
    const currentMonthData = await storage.getMonthlyComplianceHistory(userId, currentYear, currentMonth);
    const currentHours = currentMonthData[0] ? parseFloat(currentMonthData[0].reportedHours || '0') : 0;
    
    // Query the VIEW for previous month  
    const lastMonthData = await storage.getMonthlyComplianceHistory(userId, lastMonthYear, lastMonth);
    const lastHours = lastMonthData[0] ? parseFloat(lastMonthData[0].reportedHours || '0') : 0;
    
    // Format month names
    const currentMonthName = new Date(currentYear, currentMonth - 1).toLocaleDateString('en-US', { month: 'long' });
    const lastMonthName = new Date(lastMonthYear, lastMonth - 1).toLocaleDateString('en-US', { month: 'long' });
    
    return `${currentMonthName}: ${currentHours} hours\n${lastMonthName}: ${lastHours} hours`;
  }
  
  // SMS Provider Status endpoint
  app.get("/api/sms/providers", async (req, res) => {
    try {
      const availableProviders = smsService.getAvailableProviders();
      
      res.json({
        success: true,
        providers: availableProviders,
        timestamp: new Date().toISOString()
      });
    } catch (error) {
      console.error('❌ Error getting SMS providers:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to get SMS providers',
        message: error instanceof Error ? error.message : 'Unknown error'
      });
    }
  });

  // Email webhook endpoints for inbound email processing
  // SendGrid Inbound Parse webhook
  app.post("/api/email/sendgrid", async (req, res) => {
    console.log('📧 SendGrid email webhook received');
    
    try {
      const result = await handleEmailWebhook('sendgrid', req.body);
      
      if (result.success) {
        console.log(`✅ Email processed successfully: ${result.activity?.id}`);
        res.status(200).send('OK');
      } else {
        console.log(`❌ Email processing failed: ${result.error}`);
        res.status(200).send('OK'); // Still return 200 to prevent retries
      }
    } catch (error) {
      console.error('❌ SendGrid webhook error:', error);
      res.status(500).json({ error: 'Webhook processing failed' });
    }
  });

  // Mailgun webhook
  app.post("/api/email/mailgun", async (req, res) => {
    console.log('📧 Mailgun email webhook received');
    
    try {
      const result = await handleEmailWebhook('mailgun', req.body);
      
      if (result.success) {
        console.log(`✅ Email processed successfully: ${result.activity?.id}`);
        res.status(200).send('OK');
      } else {
        console.log(`❌ Email processing failed: ${result.error}`);
        res.status(200).send('OK');
      }
    } catch (error) {
      console.error('❌ Mailgun webhook error:', error);
      res.status(500).json({ error: 'Webhook processing failed' });
    }
  });

  // Postmark webhook
  app.post("/api/email/postmark", async (req, res) => {
    console.log('📧 Postmark email webhook received');
    
    try {
      const result = await handleEmailWebhook('postmark', req.body);
      
      if (result.success) {
        console.log(`✅ Email processed successfully: ${result.activity?.id}`);
        res.status(200).send('OK');
      } else {
        console.log(`❌ Email processing failed: ${result.error}`);
        res.status(200).send('OK');
      }
    } catch (error) {
      console.error('❌ Postmark webhook error:', error);
      res.status(500).json({ error: 'Webhook processing failed' });
    }
  });

  // Resend inbound email webhook
  app.post("/api/email/resend", async (req, res) => {
    console.log('📧 Resend email webhook received');
    console.log('📧 Resend payload type:', req.body?.type);
    
    try {
      // Resend sends different event types - we only process email.received
      if (req.body?.type !== 'email.received') {
        console.log(`ℹ️ Ignoring Resend event type: ${req.body?.type}`);
        return res.status(200).send('OK');
      }
      
      const result = await handleEmailWebhook('resend', req.body);
      
      if (result.success) {
        console.log(`✅ Email processed successfully: ${result.activity?.id}`);
        res.status(200).send('OK');
      } else {
        console.log(`❌ Email processing failed: ${result.error}`);
        res.status(200).send('OK'); // Still return 200 to prevent retries
      }
    } catch (error) {
      console.error('❌ Resend webhook error:', error);
      res.status(500).json({ error: 'Webhook processing failed' });
    }
  });

  // Generic email webhook for other providers
  app.post("/api/email/webhook", async (req, res) => {
    console.log('📧 Generic email webhook received');
    
    try {
      const result = await handleEmailWebhook('generic', req.body);
      
      if (result.success) {
        console.log(`✅ Email processed successfully: ${result.activity?.id}`);
        res.status(200).send('OK');
      } else {
        console.log(`❌ Email processing failed: ${result.error}`);
        res.status(200).send('OK');
      }
    } catch (error) {
      console.error('❌ Generic email webhook error:', error);
      res.status(500).json({ error: 'Webhook processing failed' });
    }
  });

  // SendGrid test endpoint for debugging
  app.post("/api/sendgrid/test", requireHybridAdmin, async (req: Request, res: Response) => {
    console.log('🧪 SendGrid test endpoint hit');
    
    try {
      const testEmail = {
        to: 'test@example.com',
        subject: 'SendGrid Test Email',
        text: 'This is a test email to check SendGrid configuration',
        html: '<p>This is a test email to check SendGrid configuration</p>'
      };

      const result = await sendEmail(testEmail);
      
      res.json({ 
        success: true, 
        message: 'Test email sent successfully',
        result 
      });
    } catch (error: any) {
      console.error('Test SendGrid error:', error);
      res.status(500).json({ 
        success: false, 
        error: error.message,
        details: error.response?.body || 'No additional details'
      });
    }
  });

  // Email test endpoint for debugging
  app.post("/api/email/test", async (req, res) => {
    console.log('🧪 Email test endpoint hit');
    
    try {
      const testEmailData = {
        from: req.body.from || "test@example.com",
        to: appConfig.adminEmail,
        subject: req.body.subject || "Test Job Search Activity",
        body: req.body.body || "Applied to 3 jobs today for 2.5 hours on Indeed",
        messageId: `test_${Date.now()}`
      };
      
      const result = await processInboundEmail(testEmailData);
      
      res.json({
        success: result.success,
        result: result,
        testData: testEmailData
      });
    } catch (error) {
      console.error('❌ Email test error:', error);
      res.status(500).json({ 
        error: 'Email test failed',
        message: error instanceof Error ? error.message : 'Unknown error'
      });
    }
  });

  // Send SMS via SMPP endpoint
  app.post("/api/sms/send", requireAuth, async (req, res) => {
    try {
      const { to, message, provider } = req.body;
      
      if (!to || !message) {
        return res.status(400).json({ 
          success: false, 
          error: "Missing required fields: to, message" 
        });
      }

      console.log(`📤 Admin sending SMS via ${provider || 'default'} provider to ${to}`);
      
      const messageId = await smsService.send(to, message, undefined, provider);
      
      res.json({
        success: true,
        messageId,
        provider: provider || 'default',
        timestamp: new Date().toISOString()
      });
    } catch (error) {
      console.error('❌ Error sending SMS:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to send SMS',
        message: error instanceof Error ? error.message : 'Unknown error'
      });
    }
  });

  // Debug endpoint to test SMS webhook functionality
  app.get("/api/debug/sms", async (req, res) => {
    console.log('🔧 DEBUG SMS TEST ENDPOINT HIT');
    console.log('Query parameters:', JSON.stringify(req.query, null, 2));
    
    // Simulate SMS webhook with test data
    const testData = {
      msg: req.query.msg || "JOB 2.5 Applied to test company",
      from: req.query.from || "5551234567", 
      to: req.query.to || "5559999999",
      id: req.query.id || "debug_test_123"
    };
    
    console.log('Test data being processed:', testData);
    
    try {
      // Check for registered users
      const allUsers = await storage.getAllUsers();
      console.log('📋 All registered users:');
      allUsers.forEach(u => {
        console.log(`- ${u.username}: ${u.cellNumber} (ID: ${u.id})`);
      });
      
      res.json({
        success: true,
        message: "Debug test completed - check console logs",
        testData,
        registeredUsers: allUsers.map(u => ({
          username: u.username,
          cellNumber: u.cellNumber
        }))
      });
    } catch (error) {
      console.error('Debug test error:', error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Unknown error' });
    }
  });

  // Debug endpoint to test message parsing
  app.get("/api/sms-debug", (req, res) => {
    try {
      const msgParam = req.query.msg || (req.query as any)['amp;msg'];
      let messageBody = msgParam?.toString()?.trim() || "";
      const originalMessage = messageBody;
      
      // Explicitly decode URL-encoded characters
      try {
        messageBody = decodeURIComponent(messageBody);
      } catch (e) {
        // Keep original if decode fails
      }

      const parts = messageBody.split(' ');
      const activityType = parts[0]?.toUpperCase();
      const hours = parseFloat(parts[1]);
      const description = parts.slice(2).join(' ');

      const debugInfo = {
        queryParams: req.query,
        originalMessage,
        decodedMessage: messageBody,
        messageLength: messageBody.length,
        parts: parts,
        partsCount: parts.length,
        activityType,
        hours,
        hoursIsValid: !isNaN(hours),
        description,
        typeIsValid: ['EMP', 'WORK', 'EDU', 'COMM'].includes(activityType),
        formatValid: parts.length >= 3 && ['EMP', 'WORK', 'EDU', 'COMM'].includes(activityType) && !isNaN(hours),
        environment: process.env.NODE_ENV || 'unknown',
        timestamp: new Date().toISOString()
      };

      res.status(200).json(debugInfo);
    } catch (error) {
      res.status(500).json({ 
        error: 'Debug failed', 
        message: error instanceof Error ? error.message : 'Unknown error',
        timestamp: new Date().toISOString()
      });
    }
  });

  // SMS webhook endpoint for Twilio only
  app.use("/api/sms", express.urlencoded({ extended: true }));
  
  // Twilio webhook endpoint (POST request with form data)
  app.post("/api/sms", async (req, res) => {
    try {
      const twiml = new MessagingResponse();
      
      console.log('📨 TWILIO WEBHOOK RECEIVED:');
      console.log('Body parameters:', JSON.stringify(req.body, null, 2));
      console.log('Headers:', JSON.stringify(req.headers, null, 2));
      
      // Debug the body parsing
      console.log('🔍 Body keys:', Object.keys(req.body));
      
      // Handle Twilio parameter formats
      const messageBody = (req.body.Body || "").toString().trim();
      const fromNumber = (req.body.From || "").toString();
      const toNumber = (req.body.To || "").toString();
      const messageSid = (req.body.MessageSid || `msg_${Date.now()}`).toString();
      const smsStatus = (req.body.SmsStatus || "received").toString();

      // MMS Detection and Processing
      const numMedia = parseInt(req.body.NumMedia || '0');
      const mediaUrls: string[] = [];
      const mediaContentTypes: string[] = [];
      
      console.log(`📎 MMS Detection - NumMedia: ${numMedia}`);
      
      // Extract media URLs and content types if present
      if (numMedia > 0) {
        for (let i = 0; i < numMedia; i++) {
          const mediaUrl = req.body[`MediaUrl${i}`];
          const contentType = req.body[`MediaContentType${i}`];
          
          if (mediaUrl) {
            mediaUrls.push(mediaUrl);
            mediaContentTypes.push(contentType || 'application/octet-stream');
            console.log(`📎 Media ${i + 1}: ${contentType} - ${mediaUrl}`);
          }
        }
      }

      console.log(`📱 Parsed data - From: ${fromNumber}, Message: "${messageBody}", To: ${toNumber}`);

      // Always log the SMS message for debugging, even if user not found
      const smsLogData: any = {
        fromNumber,
        toNumber,
        messageBody,
        messageSid,
        status: smsStatus,
        processed: false,
        userId: null,
        activityId: null,
        errorMessage: null,
        // MMS support fields
        numMedia,
        mediaUrls: mediaUrls.length > 0 ? mediaUrls : null,
        mediaContentTypes: mediaContentTypes.length > 0 ? mediaContentTypes : null,
        hasAttachments: numMedia > 0,
      };

      // Enhanced phone number matching with multiple format attempts
      let user = null;
      
      if (fromNumber) {
        // Try multiple phone number formats for matching
        const phoneFormats = [
          fromNumber, // Original format
          fromNumber.startsWith('+') ? fromNumber : `+1${fromNumber}`, // Add +1 if missing
          fromNumber.replace(/[^\d]/g, ''), // Digits only
          `(${fromNumber.slice(0,3)}) ${fromNumber.slice(3,6)}-${fromNumber.slice(6)}`, // Format: (555) 123-4567
          fromNumber.replace(/(\d{3})(\d{3})(\d{4})/, '($1) $2-$3'), // Auto-format 10 digits
        ];
        
        console.log(`🔍 Trying phone number formats for "${fromNumber}":`, phoneFormats);
        
        for (const format of phoneFormats) {
          if (format && format.length >= 10) {
            user = await storage.getUserByPhoneNumber(format);
            if (user) {
              console.log(`✅ Found user with phone format: "${format}"`);
              break;
            }
          }
        }
      }
      
      if (user) {
        smsLogData.userId = user.id;
      } else {
        // Log debugging info for unmatched phone numbers
        console.log(`⚠️  SMS DEBUGGING: No user found for phone ${fromNumber}`);
        console.log(`Available users and their phone numbers:`);
        const allUsers = await storage.getAllUsers();
        allUsers.forEach(u => {
          console.log(`- User ${u.username}: ${u.cellNumber} (ID: ${u.id})`);
        });
        smsLogData.errorMessage = `No user found for phone number ${fromNumber} (tried multiple formats)`;
      }

      // Log the SMS message
      await storage.createSmsMessage(smsLogData);
      
      if (!user) {
        twiml.message("Sorry, we couldn't find your account. Please make sure you're texting from your registered phone number.");
        res.type('text/xml');
        return res.send(twiml.toString());
      }

      // Check for status request first
      const messageUpper = messageBody.toUpperCase().trim();
      if (messageUpper === "STATUS" || messageUpper === "S") {
        try {
          const statusMessage = await calculateMonthlyStatus(user.id);
          twiml.message(statusMessage);
          res.type('text/xml');
          return res.send(twiml.toString());
        } catch (error) {
          console.error('❌ Error calculating status:', error);
          twiml.message("Sorry, there was an error getting your activity status. Please try again later.");
          res.type('text/xml');
          return res.send(twiml.toString());
        }
      }

      // Check for ATTACH keyword (case-insensitive) for voice activity documentation
      const isAttachKeyword = /^attach$/i.test(messageBody);
      const hasIncomingMedia = numMedia > 0 && mediaUrls.length > 0;
      const pendingAttachment = getPendingAttachment(fromNumber);

      if (isAttachKeyword && hasIncomingMedia && pendingAttachment) {
        try {
          console.log(`📎 ATTACH + media received from ${fromNumber} for activity ${pendingAttachment.activityId}`);
          const mmsResult = await mmsProcessor.processMMSAttachments(
            pendingAttachment.activityId,
            pendingAttachment.userId,
            mediaUrls,
            mediaContentTypes
          );

          if (mmsResult.success && mmsResult.attachmentIds.length > 0) {
            clearPendingAttachment(fromNumber);
            twiml.message(`Documentation attached to your activity: ${pendingAttachment.activitySummary}. You can view it in your ${appConfig.name} dashboard.`);
          } else {
            twiml.message(`Sorry, we couldn't process your attachment. Please try again or log in to upload at ${appConfig.url}.`);
          }
        } catch (error) {
          console.error('❌ Error processing ATTACH + media:', error);
          twiml.message(`Sorry, there was an error processing your attachment. Please try again.`);
        }
        res.type('text/xml');
        return res.send(twiml.toString());
      }

      if (isAttachKeyword && !hasIncomingMedia && pendingAttachment) {
        setAwaitingMedia(fromNumber);
        twiml.message(`Send your photo or PDF now. Your next message with an image or document will be attached to: ${pendingAttachment.activitySummary}.`);
        res.type('text/xml');
        return res.send(twiml.toString());
      }

      if (isAttachKeyword && !pendingAttachment) {
        twiml.message(`The attachment window has expired. Please log in to your ${appConfig.name} dashboard to add documentation to your activities.`);
        res.type('text/xml');
        return res.send(twiml.toString());
      }

      if (!isAttachKeyword && hasIncomingMedia && pendingAttachment && pendingAttachment.awaitingMedia) {
        try {
          console.log(`📎 Media received (awaiting mode) from ${fromNumber} for activity ${pendingAttachment.activityId}`);
          const mmsResult = await mmsProcessor.processMMSAttachments(
            pendingAttachment.activityId,
            pendingAttachment.userId,
            mediaUrls,
            mediaContentTypes
          );

          if (mmsResult.success && mmsResult.attachmentIds.length > 0) {
            clearPendingAttachment(fromNumber);
            twiml.message(`Documentation attached to your activity: ${pendingAttachment.activitySummary}. You can view it in your ${appConfig.name} dashboard.`);
          } else {
            twiml.message(`Sorry, we couldn't process your attachment. Please try again or log in to upload at ${appConfig.url}.`);
          }
        } catch (error) {
          console.error('❌ Error processing awaiting media:', error);
          twiml.message(`Sorry, there was an error processing your attachment. Please try again.`);
        }
        res.type('text/xml');
        return res.send(twiml.toString());
      }

      // Check if SMS has MMS attachments - if yes, skip text parsing and use document parser only
      const hasAttachments = hasIncomingMedia;
      
      let activityData;
      if (hasAttachments) {
        // Has attachments: Create placeholder, let document parser extract everything
        activityData = {
          type: 'employment' as const,
          description: 'Activity from document',
          hours: 0.1 // Placeholder - will be replaced by document parser
        };
        console.log(`📎 MMS has ${numMedia} attachment(s) - using document parser for all data extraction`);
      } else {
        // No attachments: Parse SMS text
        activityData = parseSmsForActivity(messageBody);
        
        if (!activityData) {
          // Parser failed - send concise error message to user
          console.log(`⚠️ Twilio SMS: Could not parse activity from message: "${messageBody}"`);
          const errorText = `Could not understand message format. Use: TYPE HOURS Description (e.g., WORK 2.5 Applied to company). Text HELP for more info.`;
          
          twiml.message(errorText);
          console.log(`📱 Sent format error message to ${fromNumber}`);
          res.type('text/xml');
          return res.send(twiml.toString());
        }
      }

      // Create the activity
      try {
        const activity = await storage.createActivity(user.id, {
          type: activityData.type,
          description: activityData.description,
          hours: activityData.hours,
          activityStartDate: new Date(), // Date object for timestamp column
          source: "sms"
        });

        // Queue alert detection for async processing
        try {
          await storage.createAlertJob({
            activityId: activity.id,
            userId: user.id,
          });

          // Trigger async processing (fire-and-forget)
          fetch(`http://localhost:5000/api/alert-detection/process-now`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
          }).catch(err => console.error('Failed to trigger alert detection:', err));

          console.log(`🔍 Alert detection job queued for SMS activity ${activity.id}`);
        } catch (alertError) {
          console.error('⚠️ Failed to queue alert detection job for SMS activity (non-fatal):', alertError);
        }

        // Process MMS attachments if present
        let attachmentInfo = '';
        if (numMedia > 0 && mediaUrls.length > 0) {
          console.log(`📎 Processing ${numMedia} MMS attachments for activity ${activity.id}`);
          
          const mmsResult = await mmsProcessor.processMMSAttachments(
            activity.id,
            user.id,
            mediaUrls,
            mediaContentTypes
          );
          
          if (mmsResult.success && mmsResult.attachmentIds.length > 0) {
            attachmentInfo = ` with ${mmsResult.attachmentIds.length} attachment(s)`;
            console.log(`✅ Successfully processed ${mmsResult.attachmentIds.length} MMS attachments`);
          } else if (mmsResult.errors.length > 0) {
            console.error('❌ MMS attachment processing errors:', mmsResult.errors);
            attachmentInfo = ` (some attachments failed to process)`;
          }
        }

        // Update SMS record with activity ID
        await storage.updateSmsMessage(messageSid, {
          userId: user.id,
          activityId: activity.id,
          processed: true,
        });

        // Skip confirmations if attachments present - will be sent after document parser enhancement
        if (!hasAttachments) {
          twiml.message(`✅ Activity logged! ${activityData.hours} hours of ${activityData.type.replace('_', ' ')} activity: "${activityData.description}"${attachmentInfo}`);
          
          // Send email acknowledgement to user via SendGrid
          try {
            const { sendEmail } = await import('../sendgrid.js');
          
          // No login link needed - using plain text instructions
          
          const emailSubject = `SMS Activity Logged - ${activityData.type.replace('_', ' ')} Activity`;
          const emailBody = `Hello ${user.firstName},

Your activity has been successfully logged via SMS!

Activity Details:
- Type: ${activityData.type.replace('_', ' ')}
- Hours: ${activityData.hours}
- Description: ${activityData.description}
- Date: ${new Date().toLocaleDateString()}
- Source: ${fromNumber}

This activity has been added to your ${appConfig.name} account and will count toward your monthly requirements.

🎯 Login into ${appConfig.url} to view and edit

You can also view all your activities at: ${appConfig.url}

Best regards,
${appConfig.name} Team`;

          const emailHtml = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>SMS Activity Logged</title>
  <style>
    body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
    .container { max-width: 600px; margin: 0 auto; padding: 20px; }
    .header { background: #3b82f6; color: white; padding: 20px; text-align: center; border-radius: 8px 8px 0 0; }
    .content { background: #f9fafb; padding: 30px; border-radius: 0 0 8px 8px; }
    .activity-details { background: #e5f3ff; padding: 15px; border-radius: 6px; margin: 20px 0; }
    .footer { margin-top: 30px; padding-top: 20px; border-top: 1px solid #e5e7eb; font-size: 12px; color: #6b7280; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h1>📱 SMS Activity Logged</h1>
    </div>
    <div class="content">
      <p>Hello ${user.firstName},</p>
      <p>Your activity has been successfully logged via SMS!</p>
      
      <div class="activity-details">
        <strong>Activity Details:</strong><br>
        <strong>Type:</strong> ${activityData.type.replace('_', ' ')}<br>
        <strong>Hours:</strong> ${activityData.hours}<br>
        <strong>Description:</strong> ${activityData.description}<br>
        <strong>Date:</strong> ${new Date().toLocaleDateString()}<br>
        <strong>Source:</strong> SMS from ${fromNumber}
      </div>
      
      <p>This activity has been added to your ${appConfig.name} account and will count toward your monthly requirements.</p>
      <p><strong>🎯 Login into ${appConfig.url} to view and edit</strong></p>
      <p>You can also view all your activities at: <a href="${appConfig.url}">${appConfig.url}</a></p>
      
      <div class="footer">
        <p>Best regards,<br>${appConfig.name} Team</p>
      </div>
    </div>
  </div>
</body>
</html>`;

          await sendEmail({
            to: user.email,
            subject: emailSubject,
            text: emailBody,
            html: emailHtml
          });
          
          console.log(`📧 Email acknowledgement sent via SendGrid to ${user.email} for SMS activity`);
        } catch (emailError) {
          console.error('Error sending SMS acknowledgement email:', emailError);
          // Don't fail the SMS processing if email fails
        }
        } else {
          // Has attachments: Send placeholder confirmation, real confirmation sent after document parser completes
          twiml.message(`📎 Document received! Processing your activity now. You'll receive a confirmation email once complete.`);
        }
        
      } catch (error) {
        console.error("Error creating activity from SMS:", error);
        twiml.message("Sorry, there was an error logging your activity. Please try again or log it manually.");
      }

      res.type('text/xml');
      res.send(twiml.toString());

    } catch (error) {
      console.error("SMS webhook error:", error);
      const twiml = new MessagingResponse();
      twiml.message("Sorry, there was an error processing your message.");
      res.type('text/xml');
      res.send(twiml.toString());
    }
  });

  // VoIP.ms webhook endpoint for receiving SMS messages
  app.post("/api/voipms-sms", express.json(), async (req, res) => {
    try {
      console.log('📨 VoIP.ms WEBHOOK RECEIVED:');
      console.log('Body parameters:', JSON.stringify(req.body, null, 2));
      console.log('Headers:', JSON.stringify(req.headers, null, 2));
      
      // Extract webhook data with enhanced parsing for VoIP.ms format
      const extractWebhookData = (body: any) => {
        // Handle VoIP.ms nested data structure
        const data = body.data || body;
        const payload = data.payload || data;
        
        // Extract phone numbers from various possible formats
        const getPhoneNumber = (phoneObj: any): string => {
          if (typeof phoneObj === 'string') return phoneObj;
          if (phoneObj?.phone_number) return phoneObj.phone_number;
          if (phoneObj?.number) return phoneObj.number;
          return 'Unknown';
        };
        
        const from = getPhoneNumber(payload.from || data.from);
        const to = Array.isArray(payload.to) ? getPhoneNumber(payload.to[0]) : getPhoneNumber(payload.to || data.to);
        
        // Determine event type
        let eventType = 'Unknown Event';
        if (data.event_type === 'message.received' || payload.direction === 'inbound') {
          eventType = 'Message Received';
        } else if (data.event_type === 'message.sent' || payload.direction === 'outbound') {
          eventType = 'Message Sent';
        }
        
        // Extract MMS media URLs if present
        const mediaUrls: string[] = [];
        const mediaContentTypes: string[] = [];
        
        if (payload.media && Array.isArray(payload.media)) {
          payload.media.forEach((media: any) => {
            if (media.url) {
              mediaUrls.push(media.url);
              // VoIP.ms doesn't always provide content type, so we'll try to detect from URL
              const contentType = media.type || 'image/jpeg'; // Default assumption
              mediaContentTypes.push(contentType);
            }
          });
        }
        
        return {
          eventType,
          from,
          to,
          message: payload.text || payload.message || data.message || '',
          mediaUrls,
          mediaContentTypes,
          messageType: payload.type || data.type || 'SMS'
        };
      };

      const { eventType, from, to, message, mediaUrls, mediaContentTypes, messageType } = extractWebhookData(req.body);
      
      console.log(`📱 VoIP.ms parsed data - From: ${from}, Message: "${message}", To: ${to}, Event: ${eventType}, Type: ${messageType}`);
      
      if (mediaUrls && mediaUrls.length > 0) {
        console.log(`📎 VoIP.ms MMS detected - ${mediaUrls.length} media attachment(s):`, mediaUrls);
      }

      // Only process inbound messages
      if (eventType !== 'Message Received') {
        console.log(`⚠️ Ignoring ${eventType} - only processing inbound messages`);
        return res.status(200).json({ status: 'success', message: 'Event acknowledged' });
      }

      // Enhanced phone number matching with multiple format attempts
      let user = null;
      
      if (from && from !== 'Unknown') {
        // Try multiple phone number formats for matching
        const phoneFormats = [
          from, // Original format
          from.startsWith('+') ? from : `+1${from}`, // Add +1 if missing
          from.replace(/[^\d]/g, ''), // Digits only
          `(${from.slice(0,3)}) ${from.slice(3,6)}-${from.slice(6)}`, // Format: (555) 123-4567
          from.replace(/(\d{3})(\d{3})(\d{4})/, '($1) $2-$3'), // Auto-format 10 digits
        ];
        
        console.log(`🔍 Trying phone number formats for "${from}":`, phoneFormats);
        
        for (const format of phoneFormats) {
          if (format && format.length >= 10) {
            user = await storage.getUserByPhoneNumber(format);
            if (user) {
              console.log(`✅ Found user with phone format: "${format}"`);
              break;
            }
          }
        }
      }
      
      if (!user) {
        console.log(`⚠️ VoIP.ms SMS: No user found for phone ${from}`);
        console.log(`Available users and their phone numbers:`);
        const allUsers = await storage.getAllUsers();
        allUsers.forEach(u => {
          console.log(`- User ${u.username}: ${u.cellNumber} (ID: ${u.id})`);
        });
        return res.status(200).json({ 
          status: 'error', 
          message: `No user found for phone number ${from}` 
        });
      }

      // Check for status request first
      const messageUpper = message.toUpperCase().trim();
      if (messageUpper === "STATUS" || messageUpper === "S") {
        try {
          const statusMessage = await calculateMonthlyStatus(user.id);
          console.log(`📊 Sending status message to ${from} via VoIP.ms`);
          await smsService.send(from, statusMessage, undefined, 'VoIP.ms');
          console.log(`✅ Status message sent successfully to ${from}`);
          
          return res.status(200).json({ 
            status: 'success', 
            message: 'Status message sent' 
          });
        } catch (error) {
          console.error('❌ Error calculating/sending status via VoIP.ms:', error);
          try {
            await smsService.send(from, "Sorry, there was an error getting your activity status. Please try again later.", undefined, 'VoIP.ms');
          } catch (sendError) {
            console.error('❌ Failed to send error message via VoIP.ms:', sendError);
          }
          return res.status(200).json({ 
            status: 'error', 
            message: 'Failed to send status' 
          });
        }
      }

      // Check if SMS has MMS attachments - if yes, skip text parsing and use document parser only
      const hasAttachments = mediaUrls && mediaUrls.length > 0;
      
      let activityData;
      if (hasAttachments) {
        // Has attachments: Create placeholder, let document parser extract everything
        activityData = {
          type: 'employment' as const,
          description: 'Activity from document',
          hours: 0.1 // Placeholder - will be replaced by document parser
        };
        console.log(`📎 VoIP.ms MMS has attachment(s) - using document parser for all data extraction`);
      } else {
        // No attachments: Parse SMS text
        activityData = parseSmsForActivity(message);
        
        if (!activityData) {
          // Check if it's a help request
          if (messageUpper === "HELP" || messageUpper === "H") {
            // Short help for VoIP.ms character limits
            const shortHelpText = `Format: TYPE HOURS Description
Types: EMP, WORK, EDU, COMM
Example: WORK 2.5 Applied to company
STATUS for hours summary`;

            try {
              console.log(`📚 Sending short help message to ${from} via VoIP.ms (${shortHelpText.length} chars)`);
              await smsService.send(from, shortHelpText, undefined, 'VoIP.ms');
              console.log(`✅ Short help message sent successfully to ${from}`);
              
              return res.status(200).json({ 
                status: 'success', 
                message: 'Help message sent' 
              });
            } catch (error) {
              console.error('❌ Failed to send short help message via VoIP.ms:', error);
              return res.status(200).json({ 
                status: 'error', 
                message: 'Failed to send help message' 
              });
            }
          }
          
          // Parser failed - send error message to user
          console.log(`⚠️ VoIP.ms SMS: Could not parse activity from message: "${message}"`);
          const errorText = `Could not understand message format. Use: TYPE HOURS Description (e.g., WORK 2.5 Applied to company). Text HELP for more info.`;
          
          try {
            await smsService.send(from, errorText, undefined, 'VoIP.ms');
            console.log(`📱 Sent format error message to ${from}`);
          } catch (sendError) {
            console.error('❌ Failed to send error message via VoIP.ms:', sendError);
          }
          
          return res.status(200).json({ 
            status: 'error', 
            message: 'Could not parse activity from message format' 
          });
        }
      }

      // Create the activity
      try {
        const activity = await storage.createActivity(user.id, {
          type: activityData.type,
          description: activityData.description,
          hours: activityData.hours,
          activityStartDate: new Date(), // Date object for timestamp column
          source: "sms"
        });

        console.log(`✅ VoIP.ms SMS: Activity created for user ${user.username} - ${activityData.hours} hours of ${activityData.type}`);

        // Queue alert detection for async processing
        try {
          await storage.createAlertJob({
            activityId: activity.id,
            userId: user.id,
          });

          // Trigger async processing (fire-and-forget)
          fetch(`http://localhost:5000/api/alert-detection/process-now`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
          }).catch(err => console.error('Failed to trigger alert detection:', err));

          console.log(`🔍 Alert detection job queued for VoIP.ms SMS activity ${activity.id}`);
        } catch (alertError) {
          console.error('⚠️ Failed to queue alert detection job for VoIP.ms SMS activity (non-fatal):', alertError);
        }

        // Process VoIP.ms MMS attachments if present
        let attachmentInfo = '';
        if (mediaUrls && mediaUrls.length > 0) {
          console.log(`📎 Processing ${mediaUrls.length} VoIP.ms MMS attachments for activity ${activity.id}`);
          
          const mmsResult = await mmsProcessor.processMMSAttachments(
            activity.id,
            user.id,
            mediaUrls,
            mediaContentTypes
          );
          
          if (mmsResult.success && mmsResult.attachmentIds.length > 0) {
            attachmentInfo = ` (With attachment)`;
            console.log(`✅ Successfully processed ${mmsResult.attachmentIds.length} VoIP.ms MMS attachments`);
          } else if (mmsResult.errors.length > 0) {
            console.error('❌ VoIP.ms MMS attachment processing errors:', mmsResult.errors);
            attachmentInfo = ` (Attachment failed)`;
          }
        }

        // Send SMS confirmation back via VoIP.ms (skip if has attachments - will be sent after document parser enhancement)
        if (!hasAttachments) {
          try {
            // No login link needed - using plain text instructions
            
            console.log(`🔍 Starting VoIP.ms message construction...`);
            console.log(`🔍 Attachment info: "${attachmentInfo}"`);
            
            // Build the exact format you requested
            const activityTypeName = activityData.type.replace('_', ' ').replace(/\b\w/g, l => l.toUpperCase());
            const hours = activityData.hours;
            const verboseMessage = `${appConfig.name} Activity for ${activityTypeName} Logged for ${hours} Hours${attachmentInfo}`;
            const fullMessage = verboseMessage; // No login link - keeping it concise for SMS
            
            // Log all formats and lengths for debugging
            console.log(`📊 Message length analysis:`);
            console.log(`   Verbose only: "${verboseMessage}" (${verboseMessage.length} chars)`);
            console.log(`   Verbose + link: "${fullMessage}" (${fullMessage.length} chars)`);
            
            let confirmationMessage;
            
            // Use your requested format with smart fallback based on total length
            if (fullMessage.length <= 100) {
              confirmationMessage = fullMessage; // Verbose + link
              console.log(`✅ Using verbose message WITH link (${fullMessage.length} ≤ 100 chars)`);
            } else if (verboseMessage.length <= 80) {
              confirmationMessage = verboseMessage; // Verbose without link
              console.log(`✅ Using verbose message WITHOUT link (${verboseMessage.length} ≤ 80 chars)`);
            } else {
              confirmationMessage = `${activityData.hours}h logged${attachmentInfo}`; // Fallback
              console.log(`⚠️ Falling back to minimal message (verbose was ${verboseMessage.length} chars > 80)`);
            }
            
            console.log(`📝 Final VoIP.ms message (${confirmationMessage.length} chars): "${confirmationMessage}"`);
            
            const smsResult = await smsService.send(from, confirmationMessage, undefined, 'VoIP.ms');
            console.log(`📱 SMS confirmation sent back via VoIP.ms to ${from}, SMS ID: ${smsResult}`);
            
          } catch (smsError) {
            console.error('Error sending VoIP.ms SMS confirmation:', smsError);
            // Don't fail the activity processing if SMS confirmation fails
          }
        } else {
          console.log(`⏳ Skipping immediate SMS for MMS-only - will send after enhancement with parsed hours`);
        }
        
        res.status(200).json({ 
          status: 'success', 
          message: 'Activity logged successfully',
          activity: {
            type: activityData?.type || 'employment',
            hours: activityData?.hours || '0.1',
            description: activityData?.description || 'Activity from document'
          }
        });
        
      } catch (error) {
        console.error("Error creating activity from VoIP.ms SMS:", error);
        res.status(500).json({ 
          status: 'error', 
          message: 'Failed to create activity' 
        });
      }

    } catch (error) {
      console.error("VoIP.ms SMS webhook error:", error);
      res.status(500).json({ 
        status: 'error', 
        message: 'Webhook processing failed' 
      });
    }
  });
}
