# Email Activity Logging Setup

## Overview

The Medicaid Keeper application now supports inbound email processing to automatically create activities from email messages. Users can send emails to a dedicated address and the system will parse the content to create appropriate activity entries.

## Features

### 🔍 Smart Activity Detection
The system automatically detects activity types based on email content:

- **Job Search**: Keywords like "job", "indeed", "linkedin", "application", "interview"
- **Employment**: Keywords like "work", "shift", "hours", "salary", "paycheck"  
- **Training**: Keywords like "training", "course", "learn", "study", "workshop"
- **Volunteer**: Keywords like "volunteer", "community", "charity", "service"

### ⏱️ Automatic Hour Extraction
Intelligently extracts hours from various formats:
- "2.5 hours" → 2.5 hours
- "worked 8" → 8 hours  
- "4h" or "4hr" → 4 hours
- "for 3 hours" → 3 hours
- Defaults to 1 hour if no time specified

### 📅 Date Recognition  
Extracts dates from email content:
- "today" → Current date
- "yesterday" → Previous date
- "2025-01-29" → Specific date
- "Jan 29" → Parsed date
- Defaults to current date

### ✅ User Verification
- Only processes emails from registered users
- Requires email verification before processing
- Sends helpful auto-replies for unregistered users

## Setup Instructions

### 1. Choose Email Provider

The system supports multiple email providers for inbound processing:

#### Option A: SendGrid Inbound Parse (Recommended)
1. **Set up subdomain**: `activities.your-domain.com`
2. **Configure MX record**: Point to SendGrid's servers
3. **Webhook URL**: `https://your-app.replit.app/api/email/sendgrid`

#### Option B: Mailgun
1. **Domain setup**: Configure `activities.your-domain.com`
2. **Webhook URL**: `https://your-app.replit.app/api/email/mailgun`

#### Option C: Postmark
1. **Inbound webhook**: Configure inbound processing
2. **Webhook URL**: `https://your-app.replit.app/api/email/postmark`

### 2. DNS Configuration

Add these DNS records to your domain:

```
# For SendGrid
MX    activities.your-domain.com    mx.sendgrid.net (priority 10)

# For Mailgun  
MX    activities.your-domain.com    mxa.mailgun.org (priority 10)
MX    activities.your-domain.com    mxb.mailgun.org (priority 10)
```

### 3. Webhook Configuration

Each provider needs to send webhooks to the appropriate endpoint:

- **SendGrid**: `/api/email/sendgrid`
- **Mailgun**: `/api/email/mailgun` 
- **Postmark**: `/api/email/postmark`
- **Generic**: `/api/email/webhook`

## Usage Examples

### Email Format
Users send emails to: `activities@your-domain.com`

### Example Emails

#### Job Search Activity
```
Subject: Applied to 5 jobs on Indeed
Body: Spent 2.5 hours applying to various positions today
```
**Result**: Job Search activity, 2.5 hours, current date

#### Employment Activity  
```
Subject: Worked full shift at restaurant
Body: Worked 8 hours yesterday at the downtown location
```
**Result**: Employment activity, 8 hours, yesterday's date

#### Training Activity
```
Subject: Completed Excel training course
Body: Finished 3-hour online training session for Excel certification
```
**Result**: Training activity, 3 hours, current date

#### Volunteer Activity
```
Subject: Volunteered at food bank
Body: Helped sort donations for 4 hours on 2025-01-28
```
**Result**: Volunteer activity, 4 hours, January 28, 2025

## API Endpoints

### Email Webhooks
- `POST /api/email/sendgrid` - SendGrid Inbound Parse webhook
- `POST /api/email/mailgun` - Mailgun webhook  
- `POST /api/email/postmark` - Postmark webhook
- `POST /api/email/webhook` - Generic webhook

### Testing
- `POST /api/email/test` - Test email processing with sample data

## Response System

### Success Responses
Users receive confirmation emails when activities are successfully created:

```
Subject: Activity Logged Successfully - Medicaid Keeper

Your activity has been automatically created from your email:
- Type: JOB SEARCH
- Hours: 2.5
- Date: 01/29/2025
- Description: Applied to 5 jobs on Indeed
```

### Error Responses

#### Unregistered User
```
Subject: Account Required - Medicaid Keeper

Thank you for trying to log an activity via email!
To use this feature, you need to first register an account...
```

#### Unverified Email
```
Subject: Email Verification Required - Medicaid Keeper

Your email address needs to be verified before you can log activities...
```

#### Processing Error
```
Subject: Error Processing Activity Email - Medicaid Keeper

We encountered an error while trying to create an activity...
```

## Security Features

- ✅ User authentication via email address
- ✅ Email verification requirement
- ✅ Automatic error handling and user notification
- ✅ Safe parsing with fallback defaults
- ✅ Activity validation and constraints

## Testing

### Manual Test
Send a POST request to `/api/email/test`:

```bash
curl -X POST https://your-app.replit.app/api/email/test \
  -H "Content-Type: application/json" \
  -d '{
    "from": "user@example.com",
    "subject": "Test job search activity", 
    "body": "Applied to 3 jobs for 2 hours today"
  }'
```

### Live Test
1. Register a user account with verified email
2. Send email to `activities@your-domain.com`
3. Check application logs for processing
4. Verify activity appears in user dashboard

## Troubleshooting

### Common Issues

1. **Emails not processing**
   - Check webhook URL configuration
   - Verify DNS records are correct
   - Check application logs for errors

2. **User not found errors**
   - Ensure user is registered with same email address
   - Verify email address is properly verified

3. **Activity type detection issues**
   - Add more specific keywords to email content
   - System defaults to job_search if unclear

4. **Hour extraction problems**
   - Use clear hour formats: "2 hours", "worked 8", "3.5h"
   - System defaults to 1 hour if unclear

### Debug Information
- All email processing is logged to console
- Email webhook payloads are logged for debugging
- Test endpoint provides detailed processing information

## Integration Status

✅ **Backend**: Email service implemented  
✅ **Webhooks**: Multiple provider support  
✅ **Auto-replies**: User notification system  
✅ **Parsing**: Smart content analysis  
✅ **Security**: User verification system  
⏳ **DNS**: Requires domain configuration  
⏳ **Provider**: Needs webhook setup  

The email activity logging system is ready for production use once DNS and webhook configuration is complete.