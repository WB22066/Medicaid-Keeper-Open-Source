import SMPPClient, { SMPPConfig, SMPPMessage } from './smpp-client';
import { storage } from './storage';

export interface SMSProvider {
  name: string;
  send(to: string, message: string, from?: string): Promise<string>;
  isAvailable(): boolean;
}

export class SMPPProvider implements SMSProvider {
  name = 'SMPP';
  private client: SMPPClient;
  private defaultFrom: string;

  constructor(config: SMPPConfig, defaultFrom: string = '') {
    this.client = new SMPPClient(config);
    this.defaultFrom = defaultFrom;
    this.setupEventHandlers();
  }

  private setupEventHandlers(): void {
    this.client.on('message', async (message: SMPPMessage) => {
      console.log('📨 Processing incoming SMPP message:', message);
      
      try {
        // Process the incoming SMS message using the same logic as webhooks
        await this.processIncomingSMS(message);
      } catch (error) {
        console.error('❌ Error processing incoming SMPP message:', error);
      }
    });

    this.client.on('connected', () => {
      console.log('✅ SMPP provider ready');
    });

    this.client.on('disconnected', () => {
      console.log('🔌 SMPP provider disconnected');
    });

    this.client.on('error', (error: Error) => {
      console.error('❌ SMPP provider error:', error);
    });
  }

  async initialize(): Promise<void> {
    await this.client.connect();
  }

  async send(to: string, message: string, from?: string): Promise<string> {
    const smsMessage: SMPPMessage = {
      from: from || this.defaultFrom,
      to: to,
      message: message
    };

    return await this.client.sendSMS(smsMessage);
  }

  isAvailable(): boolean {
    return this.client.isConnectedStatus();
  }

  private async processIncomingSMS(message: SMPPMessage): Promise<void> {
    // Clean phone numbers (remove +, spaces, etc.)
    const cleanFromNumber = message.from.replace(/^\+?1?/, '').replace(/\D/g, '');
    const cleanToNumber = message.to.replace(/^\+?1?/, '').replace(/\D/g, '');
    
    console.log('🔍 Looking up user by cell number:', cleanFromNumber);
    
    try {
      // Find user by cell number
      const users = await storage.getAllUsers();
      const user = users.find(u => {
        const userCellClean = u.cellNumber?.replace(/\D/g, '') || '';
        return userCellClean === cleanFromNumber;
      });

      if (!user) {
        console.log('❌ User not found for phone number:', cleanFromNumber);
        await this.sendErrorMessage(message.from, 'Sorry, we couldn\'t find your account. Please make sure you\'re texting from your registered phone number.');
        return;
      }

      console.log('✅ Found user:', user.username);

      // Parse the message
      const messageText = message.message.trim();
      const messageUpper = messageText.toUpperCase();
      
      if (messageUpper === 'HELP' || messageUpper === 'H') {
        await this.sendHelpMessage(message.from);
        return;
      }

      if (messageUpper === 'STATUS' || messageUpper === 'S') {
        await this.sendStatusMessage(message.from, user.id);
        return;
      }

      const activityResult = await this.parseAndCreateActivity(user.id, messageText);
      
      if (activityResult.success) {
        // Use minimal message for VoIP.ms due to strict character limits
        const confirmationMessage = `✅ Logged ${activityResult.hours}h ${activityResult.type}`;
        await this.sendConfirmationMessage(message.from, confirmationMessage);
        console.log('✅ Activity created successfully via SMPP SMS');
      } else {
        await this.sendHelpMessage(message.from);
        console.log('❌ Failed to parse activity from SMPP SMS');
      }

    } catch (error) {
      console.error('❌ Error processing SMPP SMS:', error);
      await this.sendErrorMessage(message.from, 'Sorry, there was an error logging your activity. Please try again later.');
    }
  }

  // Helper function to calculate edit distance for fuzzy matching
  private editDistance(s1: string, s2: string): number {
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
  private findBestActivityTypeMatch(input: string): string | null {
    const typeMap: { [key: string]: string } = {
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
      const distance = this.editDistance(inputUpper, validType);
      
      // Allow up to 2 character differences for reasonable typos
      if (distance <= 2 && distance < bestDistance) {
        bestDistance = distance;
        bestMatch = validType;
      }
    }
    
    // Return the best match if found, otherwise null
    if (bestMatch && bestDistance <= 2) {
      console.log(`🔧 SMPP Fuzzy match: "${input}" → "${bestMatch}" (distance: ${bestDistance})`);
      return typeMap[bestMatch];
    }
    
    return null;
  }

  private async parseAndCreateActivity(userId: string, messageText: string): Promise<{
    success: boolean;
    type?: string;
    hours?: number;
    description?: string;
    activityId?: string;
  }> {
    // Parse message format: [TYPE] [HOURS] [DESCRIPTION]
    const parts = messageText.trim().split(' ');
    
    if (parts.length < 3) {
      return { success: false };
    }

    const typeText = parts[0];
    const hoursText = parts[1];
    const description = parts.slice(2).join(' ');

    // Use fuzzy matching for activity type
    const activityType = this.findBestActivityTypeMatch(typeText);
    if (!activityType) {
      console.log(`❌ SMPP: No activity type match found for: "${typeText}"`);
      return { success: false };
    }

    // Parse hours
    const hours = parseFloat(hoursText);
    if (isNaN(hours) || hours < 0.5 || hours > 500) {
      return { success: false };
    }

    if (!description || description.trim().length < 3) {
      return { success: false };
    }

    try {
      // Create activity
      const activity = await storage.createActivity(userId, {
        type: activityType as 'employment' | 'work-programs' | 'educational-programs' | 'community-service',
        description: description.trim(),
        hours: hours,
        activityStartDate: new Date(), // Date object for timestamp column
        source: "sms"
      });

      console.log('✅ Activity created via SMPP:', activity);

      // Trigger monthly alert analysis
      try {
        const activityDate = new Date(activity.activityStartDate);
        const { triggerMonthlyAlertAnalysis } = await import('./monthly-alert-trigger');
        await triggerMonthlyAlertAnalysis(userId, activityDate.getFullYear(), activityDate.getMonth() + 1);
      } catch (alertError) {
        console.error('⚠️ Failed to trigger monthly alert analysis for SMS activity (non-fatal):', alertError);
      }

      return {
        success: true,
        type: activityType,
        hours,
        description: description.trim(),
        activityId: activity.id
      };
    } catch (error) {
      console.error('❌ Failed to create activity:', error);
      return { success: false };
    }
  }

  private async sendHelpMessage(to: string): Promise<void> {
    const helpText = `Format: TYPE HOURS Description
Types: EMP, WORK, EDU, COMM
Example: EMP 2.5 Applied to company
STATUS for hours summary`;

    try {
      await this.send(to, helpText, this.defaultFrom);
    } catch (error) {
      console.error('❌ Failed to send help message via SMPP:', error);
    }
  }

  private async calculateMonthlyStatus(userId: string): Promise<string> {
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

  private async sendStatusMessage(to: string, userId: string): Promise<void> {
    try {
      const statusMessage = await this.calculateMonthlyStatus(userId);
      await this.send(to, statusMessage, this.defaultFrom);
      console.log('✅ Status message sent via SMPP');
    } catch (error) {
      console.error('❌ Failed to send status message via SMPP:', error);
      await this.sendErrorMessage(to, 'Sorry, there was an error getting your activity status. Please try again later.');
    }
  }

  private async sendConfirmationMessage(to: string, message: string): Promise<void> {
    try {
      await this.send(to, message, this.defaultFrom);
    } catch (error) {
      console.error('❌ Failed to send confirmation via SMPP:', error);
    }
  }

  private async sendErrorMessage(to: string, message: string): Promise<void> {
    try {
      await this.send(to, message, this.defaultFrom);
    } catch (error) {
      console.error('❌ Failed to send error message via SMPP:', error);
    }
  }

  disconnect(): void {
    this.client.disconnect();
  }
}

export class TwilioProvider implements SMSProvider {
  name = 'Twilio';
  private accountSid: string;
  private authToken: string;
  private fromNumber: string;
  
  constructor() {
    this.accountSid = process.env.TWILIO_ACCOUNT_SID || '';
    this.authToken = process.env.TWILIO_AUTH_TOKEN || '';
    this.fromNumber = process.env.TWILIO_PHONE_NUMBER || '';
  }
  
  async send(to: string, message: string, from?: string): Promise<string> {
    if (!this.isAvailable()) {
      throw new Error('Twilio credentials not configured');
    }

    const sendFrom = from || this.fromNumber;
    if (!sendFrom) {
      throw new Error('Twilio phone number not configured');
    }

    try {
      const response = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${this.accountSid}/Messages.json`, {
        method: 'POST',
        headers: {
          'Authorization': `Basic ${Buffer.from(`${this.accountSid}:${this.authToken}`).toString('base64')}`,
          'Content-Type': 'application/x-www-form-urlencoded'
        },
        body: new URLSearchParams({
          From: sendFrom,
          To: to,
          Body: message
        })
      });

      if (!response.ok) {
        const error = await response.text();
        throw new Error(`Twilio API error: ${response.status} ${error}`);
      }

      const result = await response.json();
      console.log(`✅ SMS sent via Twilio to ${to}, SID: ${result.sid}`);
      return result.sid;
      
    } catch (error) {
      console.error('❌ Twilio send error:', error);
      throw error;
    }
  }

  isAvailable(): boolean {
    return !!(this.accountSid && this.authToken && this.fromNumber);
  }
}

export class VoipMSProvider implements SMSProvider {
  name = 'VoIP.ms';
  private username: string;
  private password: string;
  private fromNumber: string;
  
  constructor() {
    this.username = process.env.VOIPMS_USERNAME || '';
    this.password = process.env.VOIPMS_PASSWORD || '';
    this.fromNumber = process.env.VOIPMS_DID || '';
  }
  
  async send(to: string, message: string, from?: string): Promise<string> {
    if (!this.isAvailable()) {
      throw new Error('VoIP.ms credentials not configured');
    }

    const sendFrom = from || this.fromNumber;
    if (!sendFrom) {
      throw new Error('VoIP.ms DID number not configured');
    }

    try {
      // VoIP.ms REST API - use URL parameters
      const apiUrl = new URL('https://voip.ms/api/v1/rest.php');
      apiUrl.searchParams.set('api_username', this.username);
      apiUrl.searchParams.set('api_password', this.password);
      apiUrl.searchParams.set('method', 'sendSMS');
      apiUrl.searchParams.set('did', sendFrom.replace(/^\+/, ''));
      apiUrl.searchParams.set('dst', to.replace(/^\+/, ''));
      apiUrl.searchParams.set('message', message);

      console.log(`📤 Sending SMS via VoIP.ms from ${sendFrom} to ${to}`);
      console.log(`📝 Message content (${message.length} chars): "${message}"`);

      const response = await fetch(apiUrl.toString());
      const responseText = await response.text();
      
      if (!response.ok) {
        throw new Error(`VoIP.ms API HTTP error: ${response.status} ${responseText}`);
      }
      
      let voipmsResponse;
      try {
        voipmsResponse = JSON.parse(responseText);
      } catch {
        throw new Error(`Invalid JSON response from VoIP.ms: ${responseText}`);
      }

      if (voipmsResponse.status === 'success') {
        const smsId = voipmsResponse.sms || 'unknown';
        console.log(`✅ SMS sent via VoIP.ms to ${to}, SMS ID: ${smsId}`);
        return smsId.toString();
      } else {
        throw new Error(`VoIP.ms API error: ${voipmsResponse.status}`);
      }
      
    } catch (error) {
      console.error('❌ VoIP.ms send error:', error);
      throw error;
    }
  }

  isAvailable(): boolean {
    return !!(this.username && this.password && this.fromNumber);
  }
}

export class SMSService {
  private providers: SMSProvider[] = [];
  private primaryProvider?: SMSProvider;

  addProvider(provider: SMSProvider): void {
    this.providers.push(provider);
    
    // Set first available provider as primary
    if (!this.primaryProvider && provider.isAvailable()) {
      this.primaryProvider = provider;
      console.log(`📱 Primary SMS provider set to: ${provider.name}`);
    }
  }

  async send(to: string, message: string, from?: string, preferredProvider?: string): Promise<string> {
    let provider = this.primaryProvider;

    // Use specific provider if requested
    if (preferredProvider) {
      const requestedProvider = this.providers.find(p => p.name.toLowerCase() === preferredProvider.toLowerCase());
      if (requestedProvider && requestedProvider.isAvailable()) {
        provider = requestedProvider;
      }
    }

    if (!provider) {
      throw new Error('No SMS provider available');
    }

    console.log(`📤 Sending SMS via ${provider.name} to ${to}`);
    
    try {
      return await provider.send(to, message, from);
    } catch (error) {
      console.error(`❌ Failed to send SMS via ${provider.name}:`, error);
      
      // Try fallback providers
      for (const fallbackProvider of this.providers) {
        if (fallbackProvider !== provider && fallbackProvider.isAvailable()) {
          console.log(`🔄 Trying fallback provider: ${fallbackProvider.name}`);
          try {
            return await fallbackProvider.send(to, message, from);
          } catch (fallbackError) {
            console.error(`❌ Fallback provider ${fallbackProvider.name} failed:`, fallbackError);
          }
        }
      }
      
      throw error;
    }
  }

  getAvailableProviders(): string[] {
    return this.providers.filter(p => p.isAvailable()).map(p => p.name);
  }

  async initializeProviders(): Promise<void> {
    for (const provider of this.providers) {
      if ('initialize' in provider && typeof provider.initialize === 'function') {
        try {
          await provider.initialize();
        } catch (error) {
          console.error(`❌ Failed to initialize ${provider.name} provider:`, error);
        }
      }
    }
  }
}

// Create and export the SMS service instance
export const smsService = new SMSService();

// Initialize SMPP provider from config service (called during server startup)
export async function initSmppProvider(): Promise<void> {
  try {
    const { configService } = await import('./config/config-service');
    const smppHost = await configService.get('smpp_host');
    const smppSystemId = await configService.get('smpp_system_id');
    const smppPassword = await configService.get('smpp_password');

    if (smppHost && smppSystemId && smppPassword) {
      const smppConfig: SMPPConfig = {
        host: smppHost,
        port: parseInt(await configService.get('smpp_port') || '2775'),
        system_id: smppSystemId,
        password: smppPassword,
        system_type: await configService.get('smpp_system_type') || '',
        interface_version: parseInt(await configService.get('smpp_interface_version') || '52'),
        addr_ton: parseInt(await configService.get('smpp_addr_ton') || '1'),
        addr_npi: parseInt(await configService.get('smpp_addr_npi') || '1'),
        address_range: await configService.get('smpp_address_range') || ''
      };

      const smppDefaultFrom = await configService.get('smpp_default_from') || '';
      const smppProvider = new SMPPProvider(smppConfig, smppDefaultFrom);
      smsService.addProvider(smppProvider);
      console.log('📱 SMPP provider configured');
    }
  } catch (error) {
    console.warn('⚠️  SMPP initialization skipped:', (error as Error).message);
  }
}

// Add Twilio provider if configured
if (process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN) {
  const twilioProvider = new TwilioProvider();
  smsService.addProvider(twilioProvider);
  console.log('📱 Twilio provider configured');
}

// Add VoIP.ms provider if configured
if (process.env.VOIPMS_USERNAME && process.env.VOIPMS_PASSWORD && process.env.VOIPMS_DID) {
  const voipmsProvider = new VoipMSProvider();
  smsService.addProvider(voipmsProvider);
  console.log('📱 VoIP.ms provider configured');
}