# Email Forwarding Setup for Activity Logging

## Overview
To receive emails at your activity logging address (configured via `APP_ACTIVITY_EMAIL`) and forward them to your server for processing, you need to configure an email service provider with inbound webhook capabilities.

## Option 1: SendGrid Inbound Parse (Recommended)

### Step 1: Domain Setup
1. **Add Domain to SendGrid**:
   - Go to SendGrid → Settings → Inbound Parse
   - Add domain: `your-domain.com`
   - Verify domain ownership

### Step 2: DNS Configuration
Add these DNS records to your domain:

```
Type: MX
Name: activities.your-domain.com
Value: mx.sendgrid.net
Priority: 10
TTL: 3600
```

### Step 3: Webhook Configuration
1. **Configure Inbound Parse**:
   - Hostname: `activities.your-domain.com`
   - URL: `https://your-replit-app.replit.app/api/email/sendgrid`
   - Check "POST the raw, full MIME message"

### Step 4: Test Configuration
```bash
# Test email forwarding
curl -X POST https://your-app.replit.app/api/email/sendgrid \
  -H "Content-Type: application/json" \
  -d '{
    "from": "test@example.com",
    "to": "activities@your-domain.com",
    "subject": "Test Activity",
    "text": "Applied to 3 jobs for 2 hours"
  }'
```

## Option 2: Mailgun

### Step 1: Domain Setup
1. **Add Domain to Mailgun**:
   - Go to Mailgun → Domains → Add New Domain
   - Domain: `your-domain.com`

### Step 2: DNS Configuration
```
Type: MX
Name: activities.your-domain.com
Value: mxa.mailgun.org
Priority: 10

Type: MX  
Name: activities.your-domain.com
Value: mxb.mailgun.org
Priority: 10
```

### Step 3: Route Configuration
1. **Create Route**:
   - Expression: `match_recipient("activities@your-domain.com")`
   - Action: `forward("https://your-app.replit.app/api/email/mailgun")`

## Option 3: Gmail/Google Workspace (Simple Forwarding)

### Step 1: Set up Gmail Forwarding
1. **Create Gmail account** for your activity email address
2. **Enable forwarding** to a monitoring email
3. **Use Gmail API** or **IMAP polling** to fetch emails

### Step 2: IMAP Polling Setup
```javascript
// Add to your server (requires additional packages)
const imap = require('imap');
const { simpleParser } = require('mailparser');

const imapConfig = {
  user: process.env.APP_ACTIVITY_EMAIL,
  password: process.env.GMAIL_APP_PASSWORD,
  host: 'imap.gmail.com',
  port: 993,
  tls: true
};

// Poll for new emails every 5 minutes
setInterval(checkForNewEmails, 5 * 60 * 1000);
```

## Option 4: Postmark

### Step 1: Domain Setup
1. **Add Domain**: `your-domain.com`
2. **Verify domain** ownership

### Step 2: DNS Configuration
```
Type: MX
Name: activities.your-domain.com  
Value: inbound.postmarkapp.com
Priority: 10
```

### Step 3: Inbound Webhook
1. **Configure webhook**:
   - URL: `https://your-app.replit.app/api/email/postmark`
   - Enable for domain

## Current Server Endpoints

Your server already has these email webhook endpoints configured:

- `POST /api/email/sendgrid` - SendGrid Inbound Parse
- `POST /api/email/mailgun` - Mailgun webhooks  
- `POST /api/email/postmark` - Postmark webhooks
- `POST /api/email/webhook` - Generic webhook
- `POST /api/email/test` - Testing endpoint

## Recommended Quick Setup

### For Immediate Testing (Gmail Forward)
1. **Create a Gmail account** for your activity logging address
2. **Set up App Password** in Google Account settings
3. **Add IMAP polling** to your server (I can implement this)

### For Production (SendGrid)
1. **Sign up for SendGrid** (free tier available)
2. **Configure DNS** MX records
3. **Set webhook** to your Replit app URL
4. **Test with real emails**

## DNS Provider Instructions

### Cloudflare
1. Go to DNS management
2. Add MX record:
   - Name: `activities`
   - Mail server: `mx.sendgrid.net` 
   - Priority: `10`

### Namecheap
1. Advanced DNS → Add New Record
2. Type: MX Record
3. Host: `activities`
4. Value: `mx.sendgrid.net`
5. Priority: `10`

### GoDaddy
1. DNS Management → Add Record
2. Type: MX
3. Name: `activities`
4. Value: `mx.sendgrid.net`
5. Priority: `10`

## Testing Your Setup

Once configured, test by:

1. **Send test email** to your `APP_ACTIVITY_EMAIL` address
2. **Check server logs** for webhook reception
3. **Verify activity creation** in your app
4. **Confirm auto-reply** emails are sent

## Next Steps

Which option would you prefer?
1. **SendGrid** (most reliable, webhook-based)
2. **Gmail polling** (quick setup, requires IMAP)
3. **Mailgun** (alternative webhook option)
4. **Custom solution** (other email provider)

I can help implement whichever option you choose!