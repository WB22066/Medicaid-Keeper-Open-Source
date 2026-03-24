# SMS Integration for Medicaid Keeper

## Overview

The SMS integration allows users to log activities by sending text messages to a Twilio phone number. This feature provides a convenient way for users to track their compliance activities while on the go.

## Setup Requirements

### 1. Twilio Account Setup
1. Create a Twilio account at https://www.twilio.com
2. Purchase a phone number or use the trial number
3. Note your Account SID and Auth Token from the console

### 2. Environment Variables
Add these to your environment:
```bash
TWILIO_ACCOUNT_SID=your_account_sid_here
TWILIO_AUTH_TOKEN=your_auth_token_here
TWILIO_PHONE_NUMBER=your_twilio_phone_number
```

### 3. Webhook Configuration
1. In Twilio Console, go to Phone Numbers → Manage → Active Numbers
2. Click your phone number
3. Set the webhook URL to: `https://yourdomain.com/api/sms`
4. Set HTTP method to `POST`
5. Save configuration

## SMS Message Format

Users can log activities by texting in this format:
```
[TYPE] [HOURS] [DESCRIPTION]
```

### Supported Activity Types:
- **JOB** or **SEARCH** → job_search
- **WORK** or **EMPLOYED** → employment  
- **TRAINING** → training
- **VOLUNTEER** → volunteer

### Examples:
```
JOB 2.5 Applied to ABC Company
WORK 8 Full day at restaurant
TRAINING 3 Online marketing course
VOLUNTEER 4 Food bank volunteer work
```

## Features

### Automatic User Recognition
- Users are identified by their registered cell phone number
- If the number doesn't match any user, they receive an error message

### Activity Parsing and Validation
- Validates activity type against supported types
- Ensures hours are between 0.5 and 24
- Requires a description
- Automatically sets the date to current date

### SMS Response Messages
- **Success**: "✅ Activity logged! 2.5 hours of job search activity: 'Applied to ABC Company'"
- **Invalid format**: Sends help text with format instructions
- **User not found**: "Sorry, we couldn't find your account..."
- **Error**: "Sorry, there was an error logging your activity..."

### Help Command
Users can text "HELP" to receive format instructions.

## Database Integration

### SMS Messages Table
All incoming SMS messages are logged in the `sms_messages` table:
- `id`: Unique identifier
- `userId`: Linked to user account (if found)
- `fromNumber`: Sender's phone number
- `toNumber`: Twilio number
- `messageBody`: Original message text
- `messageSid`: Twilio message ID
- `status`: Message status
- `activityId`: Created activity ID (if successful)
- `processed`: Whether message was successfully processed
- `errorMessage`: Any error details
- `createdAt`: Timestamp

### Activity Creation
Successfully parsed SMS messages create activity records in the `activities` table with:
- User ID from phone number lookup
- Activity type, hours, and description from SMS
- Current date
- Link to the SMS message that created it

## Security

### Phone Number Validation
- Only registered users can create activities via SMS
- Phone numbers must exactly match the `cellNumber` field in user records

### Request Validation
- For production, implement Twilio webhook signature validation
- The endpoint validates that requests come from Twilio servers

## Testing

### Local Development
1. Use ngrok to expose your local server: `ngrok http 5000`
2. Set the ngrok URL as your Twilio webhook
3. Send SMS to your Twilio number
4. Check server logs for processing details

### Example Test Messages
```
JOB 2 Applied to tech startup
WORK 8 Restaurant shift today  
TRAINING 1.5 SQL tutorial online
VOLUNTEER 3 Helped at shelter
HELP
```

## Error Handling

The system handles various error scenarios:
- Invalid message format → Help text response
- Unregistered phone number → Error message
- Invalid hours (negative, >24) → Help text
- Missing description → Help text
- Database errors → Generic error message

## Monitoring

SMS activity can be monitored through:
- Server console logs for real-time processing
- Database queries on `sms_messages` table
- Twilio console for delivery status
- User activity dashboard showing SMS-created activities

## Integration with Existing Features

SMS-created activities:
- Appear in the user's dashboard immediately
- Count toward monthly compliance tracking
- Can be edited/deleted through the web interface
- Are included in PDF reports
- Follow the same validation rules as web-created activities

This integration provides users with a quick, mobile-friendly way to stay compliant with their Medicaid requirements while maintaining full audit trails and data integrity.