# Twilio MMS Setup Guide

## Overview

This guide explains how to configure Twilio for MMS (multimedia messaging) support in Medicaid Keeper. The application already supports MMS processing - this guide covers the Twilio console configuration.

## Twilio Console Configuration

### 1. Log into Twilio Console
- Go to [console.twilio.com](https://console.twilio.com)
- Navigate to **Phone Numbers** → **Manage** → **Active Numbers**

### 2. Configure Your Phone Number
1. Click on your Twilio phone number
2. In the **Messaging** section:
   - Set **A message comes in** webhook URL to: `https://your-domain.com/api/sms`
   - Set **HTTP method** to `POST`
   - Optionally set **Primary handler fails** to the same URL for fallback

### 3. MMS Capabilities
- MMS is automatically enabled for most Twilio phone numbers
- No additional configuration needed in the console
- Your webhook receives both SMS and MMS messages with the same format

## Environment Variables

Ensure these environment variables are set:

```bash
TWILIO_ACCOUNT_SID=your_account_sid
TWILIO_AUTH_TOKEN=your_auth_token
TWILIO_PHONE_NUMBER=+1234567890
```

## MMS Message Format

When users send MMS messages, Twilio sends these parameters to your webhook:

### Standard SMS Parameters
- `From`: Sender's phone number
- `To`: Your Twilio number
- `Body`: Text message content
- `MessageSid`: Unique message identifier

### MMS-Specific Parameters
- `NumMedia`: Number of media attachments (0 for SMS, 1+ for MMS)
- `MediaUrl0`, `MediaUrl1`, etc.: URLs to download media files
- `MediaContentType0`, `MediaContentType1`, etc.: MIME types of media files

## Supported Media Types

Twilio supports these media types for MMS:
- **Images**: JPEG, PNG, GIF
- **Documents**: PDF
- **Audio**: MP3, WAV, MP4
- **Video**: MP4, 3GPP

## Application Processing

Your Medicaid Keeper application automatically:

1. **Receives MMS** via the `/api/sms` webhook
2. **Downloads media files** from Twilio's URLs
3. **Saves to AWS S3** with proper naming and organization
4. **Links attachments** to the created activity record
5. **Processes text** using the same SMS activity parsing logic

## Example MMS Workflow

1. User texts: "JOB 3 Applied to tech company" + attaches resume PDF
2. Twilio webhook receives:
   ```
   From: +15551234567
   Body: JOB 3 Applied to tech company
   NumMedia: 1
   MediaUrl0: https://api.twilio.com/2010-04-01/Accounts/.../Media/...
   MediaContentType0: application/pdf
   ```
3. Application creates job search activity with 3 hours
4. Downloads PDF from Twilio URL
5. Saves PDF to S3 with original filename
6. Links attachment to activity record
7. Sends confirmation SMS back to user

## Testing MMS

### Manual Testing
1. Send a text message with attachment to your Twilio number
2. Use format: `[TYPE] [HOURS] [DESCRIPTION]` + attach files
3. Check server logs for processing details
4. Verify activity appears in dashboard with attachments

### Example Test Messages
```
JOB 2.5 Applied to ABC Company + attach resume.pdf
WORK 8 Restaurant shift today + attach timesheet.jpg
TRAINING 3 Online course completion + attach certificate.pdf
VOLUNTEER 4 Food bank work + attach photos
```

## Troubleshooting

### Common Issues

**Webhook not receiving messages:**
- Verify webhook URL is publicly accessible
- Check webhook URL format (must be HTTPS for production)
- Test webhook URL in browser or with curl

**Media download fails:**
- Check AWS S3 credentials and permissions
- Verify S3 bucket exists and is accessible
- Check server logs for download errors

**Activities not created:**
- Verify user phone number is registered in system
- Check message format matches expected pattern
- Review server logs for parsing errors

### Debug Endpoints

Use these endpoints for testing:
- `GET /api/sms-test` - Check SMS service status
- `GET /api/debug/sms` - Test SMS processing with sample data

## Security Considerations

### Webhook Validation
For production, implement Twilio webhook signature validation:
```javascript
const crypto = require('crypto');

function validateTwilioSignature(signature, url, params, authToken) {
  const data = Object.keys(params)
    .sort()
    .reduce((acc, key) => acc + key + params[key], url);
  
  const hmac = crypto.createHmac('sha1', authToken);
  hmac.update(data, 'utf8');
  const computedSignature = 'sha1=' + hmac.digest('base64');
  
  return computedSignature === signature;
}
```

### Media Security
- Media URLs from Twilio expire after a certain time
- Download and store media immediately upon receipt
- Implement access controls for stored media files
- Scan uploaded files for malware if processing sensitive data

## Cost Considerations

### MMS Pricing
- MMS messages cost more than SMS (varies by destination)
- Media download/storage incurs AWS S3 costs
- Monitor usage in Twilio console for cost tracking

### Optimization
- Set file size limits to control costs
- Implement media compression if needed
- Clean up old media files periodically

## Integration with Existing Features

MMS-created activities:
- Appear in user dashboard immediately
- Count toward monthly compliance tracking
- Attachments are downloadable through web interface
- Can be edited/deleted like any other activity
- Are included in PDF reports
- Follow same validation rules as web-created activities

This MMS integration provides users with a convenient way to document their activities with supporting evidence while maintaining full audit trails.