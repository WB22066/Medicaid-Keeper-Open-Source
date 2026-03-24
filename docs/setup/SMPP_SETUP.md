# SMPP Integration for Medicaid Keeper

## Overview

The SMPP (Short Message Peer-to-Peer) integration provides direct SMS connectivity to telecom carriers for sending and receiving SMS messages. This is an alternative to HTTP webhooks and provides lower latency, higher throughput, and more control over message routing.

## Features

- **Direct carrier connections** for lower costs and better reliability
- **Automatic reconnection** with configurable retry attempts
- **Bidirectional SMS** - send and receive messages
- **Multiple provider support** - SMPP alongside Twilio webhooks
- **Activity creation via SMS** using the same format as webhook integration
- **Automatic user recognition** by registered phone numbers

## Environment Configuration

Add these environment variables to enable SMPP support:

```bash
# SMPP Connection Settings
SMPP_HOST=your-smpp-gateway.com
SMPP_PORT=2775
SMPP_SYSTEM_ID=your_system_id
SMPP_PASSWORD=your_password

# Optional SMPP Settings
SMPP_SYSTEM_TYPE=CMT
SMPP_INTERFACE_VERSION=52
SMPP_ADDR_TON=1
SMPP_ADDR_NPI=1
SMPP_ADDRESS_RANGE=
SMPP_DEFAULT_FROM=5551234567
```

## SMPP Provider Configuration

### Common SMPP Providers

**Twilio SMPP:**
- Host: `smpp.twilio.com`
- Port: `2775`
- System ID: Your Twilio Account SID
- Password: Your Twilio Auth Token

**Clickatell SMPP:**
- Host: `smpp.clickatell.com`
- Port: `9001`
- System ID: Your Clickatell username
- Password: Your Clickatell password

**MessageBird SMPP:**
- Host: `smpp.messagebird.com`
- Port: `2775`
- System ID: Your MessageBird username
- Password: Your MessageBird password

## API Endpoints

### Check SMS Provider Status
```bash
GET /api/sms/providers
```

Response:
```json
{
  "success": true,
  "providers": ["SMPP", "Twilio"],
  "timestamp": "2025-01-28T19:45:00.000Z"
}
```

### Send SMS via Specific Provider
```bash
POST /api/sms/send
Content-Type: application/json
Authorization: Bearer <session>

{
  "to": "+15551234567",
  "message": "Test message from Medicaid Keeper",
  "provider": "SMPP"
}
```

Response:
```json
{
  "success": true,
  "messageId": "12345678",
  "provider": "SMPP",
  "timestamp": "2025-01-28T19:45:00.000Z"
}
```

## SMS Message Processing

### Incoming Messages

When SMS messages are received via SMPP, they are processed using the same logic as webhook messages:

1. **User Lookup** - Match sender phone number to registered users
2. **Message Parsing** - Extract activity type, hours, and description
3. **Activity Creation** - Create activity record in database
4. **Response** - Send confirmation or error message back to user

### Message Format

Users can log activities by texting:
```
[TYPE] [HOURS] [DESCRIPTION]
```

Examples:
- `JOB 2.5 Applied to ABC Company`
- `WORK 8 Full day at restaurant`
- `TRAINING 3 Online marketing course`
- `VOLUNTEER 4 Food bank work`

### Activity Types

- **JOB** or **SEARCH** → job_search
- **WORK** or **EMPLOYED** → employment
- **TRAINING** → training
- **VOLUNTEER** → volunteer

## Connection Management

### Automatic Reconnection

The SMPP client automatically handles:
- Connection drops and network issues
- Configurable retry attempts (default: 5)
- Exponential backoff delay (default: 5 seconds)
- Persistent connection monitoring

### Connection Events

The system logs all SMPP events:
- ✅ Connection established
- 📨 Message received
- 📤 Message sent
- 🔌 Connection closed
- 🔄 Reconnection attempts
- ❌ Connection errors

## Monitoring and Debugging

### Console Logs

SMPP activity is logged with emoji indicators:
```
📱 Connecting to SMPP server: gateway.example.com:2775
✅ SMPP connection established successfully
📨 Received SMS via SMPP: {...}
📤 Sending SMS via SMPP to +15551234567
```

### Error Handling

Common SMPP errors and solutions:

**Bind Failed (Status != 0):**
- Check system_id and password
- Verify account credentials with provider
- Confirm IP whitelist if required

**Connection Timeout:**
- Check firewall settings for outbound port 2775
- Verify SMPP host and port configuration
- Test network connectivity

**Message Delivery Failed:**
- Check destination number format
- Verify account balance with provider
- Confirm message length limits

## Integration with Existing Features

### Fallback Support

The SMS service supports multiple providers with automatic fallback:
1. Try primary provider (SMPP if configured)
2. Fall back to secondary providers (Twilio webhook)
3. Return error if all providers fail

### Activity Dashboard

SMS-created activities via SMPP:
- Appear in user dashboard immediately
- Count toward monthly compliance tracking
- Can be edited/deleted through web interface
- Are included in PDF reports
- Follow same validation rules as web-created activities

## Security Considerations

### Connection Security

- SMPP connections should use TLS when available
- Store credentials in environment variables only
- Use IP whitelisting when supported by provider
- Monitor for unauthorized connection attempts

### Message Validation

- Validate incoming PDUs for proper format
- Check sequence numbers to prevent replay attacks
- Limit message processing rate to prevent abuse
- Log all message activity for audit trails

## Testing

### Local Development

1. Configure SMPP environment variables
2. Start the server - SMPP will auto-initialize
3. Check console for connection status
4. Test with `/api/sms/providers` endpoint
5. Send test messages via `/api/sms/send`

### Production Deployment

1. Configure production SMPP credentials
2. Verify firewall allows outbound SMPP traffic
3. Test connection with provider's test environment
4. Monitor logs for successful initialization
5. Perform end-to-end SMS testing

This SMPP integration provides enterprise-grade SMS capabilities while maintaining compatibility with the existing webhook-based system.