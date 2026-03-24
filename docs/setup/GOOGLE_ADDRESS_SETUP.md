# Google Address Validation Setup

## Overview
The Medicaid Keeper application uses Google's Address Validation API to ensure accurate address data for compliance reporting. Google's service provides superior features compared to USPS, including auto-correction, geocoding, and residential/commercial detection.

## Current Status
- ✅ Google Maps API key configured
- ✅ Address Validation API enabled
- ✅ Integration complete and tested
- ✅ USPS-certified validation included

## Why Google Address Validation?

### Advantages Over USPS
1. **Auto-Correction**: Automatically fixes typos and formatting errors
2. **Enhanced Validation**: CASS™ certified by USPS for US addresses
3. **Geocoding**: Returns latitude/longitude coordinates
4. **Property Type**: Detects residential vs commercial addresses
5. **Global Coverage**: Works for 30+ countries, not just US
6. **Better Parsing**: Intelligent address component extraction
7. **No Authentication Issues**: Simple API key (vs USPS's complex User ID system)

### Pricing
- **Free Tier**: ~12,000 validations/month ($200 Google Maps Platform credit)
- **After Free Tier**: $0.017 per validation (~$17 per 1,000)
- **Volume Discounts**: Available for high usage

## Setup Instructions

### 1. Create Google Cloud Project
1. Visit: https://console.cloud.google.com/
2. Click "Select a project" → "New Project"
3. Name it (e.g., "Medicaid Keeper")
4. Click "Create"

### 2. Enable Address Validation API
1. In Google Cloud Console, search for "Address Validation API"
2. Click on it and click "Enable"
3. Wait 1-2 minutes for activation

### 3. Create API Key
1. Go to "Credentials" in the left menu
2. Click "Create Credentials" → "API Key"
3. Copy your new API key (format: `AIzaSy...`)

### 4. (Optional) Restrict API Key
**Recommended for Production:**
1. Click "Edit API key" on your new key
2. **API restrictions**: 
   - Choose "Restrict key"
   - Select only "Address Validation API"
3. **Application restrictions**:
   - Development: Choose "None"
   - Production: Choose "HTTP referrers" and add your domain
4. Click "Save"

### 5. Enable Billing
**Required for API to work:**
1. Go to "Billing" in the menu
2. Add a payment method
3. The $200/month credit covers typical usage (12,000+ validations)
4. You likely won't be charged for this application's usage

### 6. Add to Replit Secrets
The API key should already be configured as `GOOGLE_MAPS_API_KEY` in your environment secrets.

## API Endpoints

All endpoints maintain compatibility with the previous USPS integration:

### Check Service Status
```
GET /api/address/status
```

**Response:**
```json
{
  "google": {
    "available": true,
    "message": "Google Address Validation is available",
    "debug": "Service ready"
  }
}
```

### Validate Address
```
POST /api/address/validate
Content-Type: application/json

{
  "address2": "123 Main St",
  "city": "Anytown", 
  "state": "CA",
  "zip5": "90210"
}
```

**Response:**
```json
{
  "address2": "123 Main St",
  "city": "Anytown",
  "state": "CA",
  "zip5": "90210",
  "zip4": "1234",
  "isValid": true,
  "formattedAddress": "123 Main St, Anytown, CA 90210-1234, USA",
  "isResidential": true,
  "geocode": {
    "latitude": 37.4226602,
    "longitude": -122.0767193
  }
}
```

### Lookup ZIP Code
```
POST /api/address/lookup-zip
Content-Type: application/json

{
  "city": "Beverly Hills",
  "state": "CA"
}
```

**Response:**
```json
{
  "zipCodes": ["90210"]
}
```

### Debug Test Endpoint
```
POST /api/address/debug
```

Tests the validation service with a sample Google address.

## Enhanced Features

### 1. Auto-Correction
```javascript
// Input
{ address2: "123 Main Stret", city: "Anytown", state: "CA", zip5: "90210" }

// Google auto-corrects
{ address2: "123 Main Street", ... }
```

### 2. Residential Detection
```javascript
{
  "isResidential": true,  // or false for commercial
  "metadata": {
    "business": false,
    "residential": true
  }
}
```

### 3. Geocoding
```javascript
{
  "geocode": {
    "latitude": 37.4226602,
    "longitude": -122.0767193
  }
}
// Useful for future map features!
```

### 4. Component Parsing
```javascript
// Automatically extracts and validates:
{
  "streetNumber": "123",
  "route": "Main Street",
  "locality": "Anytown",
  "administrativeArea": "CA",
  "postalCode": "90210",
  "postalCodeSuffix": "1234"
}
```

### 5. USPS Standardization
Google includes USPS CASS™ certified data:
```javascript
{
  "uspsData": {
    "standardizedAddress": {
      "firstAddressLine": "123 MAIN ST",
      "city": "ANYTOWN",
      "state": "CA",
      "zipCode": "90210",
      "zipCodeExtension": "1234"
    },
    "dpvConfirmation": "Y",  // USPS delivery point validation
    "carrierRoute": "C001",
    "county": "LOS ANGELES"
  }
}
```

## Benefits for Medicaid Keeper

### Data Quality
- Standardizes addresses to USPS format automatically
- Adds ZIP+4 codes for better mail delivery
- Catches and corrects typos
- Validates against official address databases

### Compliance
- Ensures accurate addresses for state reporting
- Reduces returned mail from agencies
- Improves data integrity for audits
- CASS certified for government requirements

### User Experience
- Real-time validation during registration
- Automatic address correction suggestions
- Clear error messages for invalid addresses
- No authentication delays (unlike USPS API issues)

### Future Enhancements
- **Map Integration**: Use geocoding data to show activity locations on maps
- **Distance Calculations**: Calculate travel time between jobs
- **Location Verification**: Verify activities happened at claimed locations
- **Geographic Reports**: State-level geographic distribution reports

## Technical Details

### Rate Limits
- **6,000 requests per minute** (QPM)
- More than sufficient for typical usage
- Can handle peak loads during batch imports

### Coverage
- **Primary**: U.S. addresses (all 50 states + territories)
- **Extended**: 30+ countries worldwide
- **Future-proof**: Google continuously expands coverage

### Error Handling
- Invalid addresses return specific error messages
- Service gracefully degrades if Google is unavailable
- Detailed logging for troubleshooting
- Fallback to partial validation if needed

### Response Times
- Typical: 200-500ms per request
- Uses Google's global CDN for low latency
- Concurrent requests supported

## Testing

### Quick Test Commands

**1. Check service status:**
```bash
curl http://localhost:5000/api/address/status
```

**2. Validate a test address:**
```bash
curl -X POST http://localhost:5000/api/address/debug
```

**3. Validate custom address:**
```bash
curl -X POST http://localhost:5000/api/address/validate \
  -H "Content-Type: application/json" \
  -d '{
    "address2": "1600 Amphitheatre Parkway",
    "city": "Mountain View",
    "state": "CA",
    "zip5": "94043"
  }'
```

### Expected Behaviors

✅ **Valid Address**:
- `isValid: true`
- Formatted address returned
- ZIP+4 added if available
- Geocode provided

✅ **Typo in Address**:
- Auto-corrected
- `isValid: true`
- Corrected version returned

❌ **Invalid Address**:
- `isValid: false`
- `errorMessage` explains why
- Best-guess components still returned

❌ **Incomplete Address**:
- `isValid: false`
- `errorMessage: "Address is incomplete"`
- Suggestions for missing components

## Monitoring & Maintenance

### Usage Tracking
Monitor your usage in Google Cloud Console:
1. Go to "APIs & Services" → "Dashboard"
2. Click "Address Validation API"
3. View request counts and quotas

### Cost Management
1. Set up billing alerts at 50%, 75%, 90% of budget
2. Monitor in "Billing" → "Budgets & alerts"
3. Typical usage should stay within free tier

### API Key Security
- **Never commit API keys to code**
- Store in environment variables only
- Rotate keys if compromised
- Use API restrictions in production

### Troubleshooting

**Error: "API has not been used in project"**
- Enable Address Validation API in console
- Wait 2-5 minutes for propagation
- Check project number matches key

**Error: "PERMISSION_DENIED"**
- Verify billing is enabled
- Check API restrictions allow Address Validation
- Confirm key hasn't been restricted to wrong domain

**Error: "QUOTA_EXCEEDED"**
- Check usage in console
- Upgrade quota if needed
- Implement rate limiting

**Slow Response Times**
- Check network connectivity
- Verify Google service status
- Consider caching frequent addresses

## Migration from USPS

### What Changed
- ✅ Same API endpoints (no frontend changes needed)
- ✅ Same request/response format (mostly compatible)
- ✅ Better validation accuracy
- ✅ More features (geocoding, residential detection)

### What Stayed the Same
- Endpoint URLs: `/api/address/validate`, `/api/address/lookup-zip`
- Request body format
- Basic response structure (address2, city, state, zip5, zip4)

### New Features Available
- `formattedAddress`: Full formatted address string
- `isResidential`: Property type detection
- `geocode`: Latitude/longitude coordinates
- Enhanced USPS data in `uspsData` field

## Production Deployment

### Pre-Deployment Checklist
- [ ] API key restricted to production domain
- [ ] Billing alerts configured
- [ ] Usage monitoring dashboard set up
- [ ] Error logging configured
- [ ] Rate limiting implemented (if needed)
- [ ] Fallback handling tested

### Recommended Settings
1. **API Key Restrictions**:
   - Restrict to Address Validation API only
   - Add HTTP referrer restrictions for your domain
   
2. **Billing Alerts**:
   - Alert at $50 (before free tier exhausted)
   - Alert at $100 (if exceeding free tier)
   
3. **Monitoring**:
   - Log all validation failures
   - Track success/failure rates
   - Monitor response times

## Support & Resources

### Documentation
- **Official Docs**: https://developers.google.com/maps/documentation/address-validation
- **Pricing**: https://mapsplatform.google.com/pricing/
- **API Reference**: https://developers.google.com/maps/documentation/address-validation/reference/rest

### Getting Help
- **Google Cloud Support**: console.cloud.google.com/support
- **Stack Overflow**: Tag [google-maps-api] + [address-validation]
- **GitHub Issues**: Report bugs in your repository

### Best Practices
1. **Cache Results**: Store validated addresses to reduce API calls
2. **Batch Validation**: Validate multiple addresses in separate parallel requests
3. **Error Handling**: Always have fallback for API failures
4. **User Feedback**: Show corrected addresses to users for confirmation

## Comparison: Google vs USPS

| Feature | Google | USPS Web Tools |
|---------|--------|----------------|
| **Cost** | $0.017/request (12K free/mo) | Free |
| **Authentication** | Simple API key | Complex User ID (often fails) |
| **Auto-Correction** | ✅ Yes | ❌ No |
| **Geocoding** | ✅ Yes | ❌ No |
| **Residential Detection** | ✅ Yes | ❌ No |
| **Global Coverage** | ✅ 30+ countries | ❌ US only |
| **Reliability** | ✅ 99.9% uptime | ⚠️  Variable |
| **USPS Certification** | ✅ CASS certified | ✅ Official |
| **Response Time** | 200-500ms | 500-2000ms |
| **Setup Complexity** | Easy | Complex |

**Recommendation**: Google provides better features, reliability, and user experience at minimal cost (free for most use cases).
