# Email Attachments Support

## Overview
The Medicaid Keeper email activity logging system fully supports email attachments. Users can send supporting documents (certificates, receipts, photos, etc.) along with their activity emails.

## Supported Attachment Types

### ✅ Common File Types
- **Documents**: PDF, DOC, DOCX, TXT
- **Images**: JPG, JPEG, PNG, GIF, WEBP
- **Certificates**: PDF, PNG, JPG
- **Receipts**: PDF, JPG, PNG
- **Spreadsheets**: XLS, XLSX, CSV

### 📄 File Size Limits
- **SendGrid**: 30MB total per email
- **Mailgun**: 25MB total per email  
- **Postmark**: 10MB total per email
- **Individual files**: Up to email provider limit

## How It Works

### 1. Email with Attachment
User sends email to `activities@your-domain.com` with:
- **Subject**: Activity description
- **Body**: Additional details and hours
- **Attachment**: Supporting document

### 2. Automatic Processing
System automatically:
- ✅ **Parses email content** for activity type and hours
- ✅ **Saves attachment** to secure uploads directory
- ✅ **Links attachment** to activity record
- ✅ **Stores metadata**: filename, size, type
- ✅ **Sends confirmation** with attachment info

### 3. Database Storage
Attachments are stored with:
- **File Path**: `uploads/email-{timestamp}-{filename}`
- **Metadata**: Original filename, size, MIME type
- **Security**: Only accessible to activity owner

## Usage Examples

### Training Certificate
```
To: activities@your-domain.com
Subject: Completed CPR Training
Body: Finished 4-hour CPR certification course today
Attachment: cpr-certificate.pdf (150KB)
```
**Result**: Training activity with certificate attached

### Work Receipt  
```
To: activities@your-domain.com
Subject: Worked at restaurant
Body: 8-hour shift yesterday, here's my timesheet
Attachment: timesheet-jan29.pdf (85KB)
```
**Result**: Employment activity with timesheet proof

### Volunteer Photo
```
To: activities@your-domain.com
Subject: Food bank volunteer work
Body: Helped sort donations for 3 hours
Attachment: volunteer-photo.jpg (2.1MB)
```
**Result**: Volunteer activity with photo documentation

## Provider-Specific Attachment Handling

### SendGrid Inbound Parse
```javascript
// Attachment format
{
  "attachment_info": {
    "attachment1": {
      "filename": "document.pdf",
      "type": "application/pdf", 
      "length": 125000
    }
  },
  "attachment1": "base64-encoded-content"
}
```

### Mailgun
```javascript
// Attachment format
{
  "attachment-count": "1",
  "attachment-1": {
    "filename": "document.pdf",
    "contentType": "application/pdf",
    "size": 125000,
    "content": "binary-content"
  }
}
```

### Postmark
```javascript
// Attachment format
{
  "Attachments": [
    {
      "Name": "document.pdf",
      "ContentType": "application/pdf",
      "ContentLength": 125000,
      "Content": "base64-encoded-content"
    }
  ]
}
```

## Security Features

### ✅ File Validation
- **File size limits** enforced
- **MIME type checking** for security
- **Filename sanitization** to prevent attacks
- **Virus scanning** (can be added)

### ✅ Access Control
- **User authentication** required to view attachments
- **Activity ownership** verification
- **Secure file paths** outside web root
- **No direct file access** via URL

### ✅ Storage Security
- **Uploads directory** with proper permissions
- **Unique filenames** to prevent conflicts
- **Backup integration** for file preservation
- **Cleanup routines** for deleted activities

## Confirmation Emails

Users receive detailed confirmations including attachment information:

```
Subject: Activity Logged Successfully - Medicaid Keeper

Your activity has been automatically created from your email:
- Type: TRAINING
- Hours: 4
- Date: 01/29/2025
- Description: Completed CPR Training
- Attachment: cpr-certificate.pdf (122KB)

You can view and manage all your activities by logging into your account.
```

## Error Handling

### Attachment Too Large
- **Graceful degradation**: Activity created without attachment
- **User notification**: Email explaining size limit
- **Suggestion**: "Please upload large files through the website"

### Unsupported File Type
- **File rejected**: Only common types allowed
- **Activity created**: Text content still processed
- **User notified**: Email explaining supported formats

### Storage Failure
- **Backup handling**: Activity created without attachment
- **Error logging**: Issue recorded for admin review
- **User notification**: Friendly error message sent

## API Endpoints

### File Upload Integration
Activities created via email work seamlessly with existing file upload system:

- **View files**: Same UI as manual uploads
- **Download files**: Standard download mechanism  
- **Delete files**: Part of activity deletion
- **File management**: Consistent across all input methods

## Testing Attachment Support

### Manual Test
```bash
curl -X POST http://localhost:5000/api/email/test \
  -H "Content-Type: application/json" \
  -d '{
    "from": "user@example.com",
    "subject": "Training completion",
    "body": "Finished 3-hour course",
    "attachments": [
      {
        "filename": "certificate.pdf",
        "contentType": "application/pdf", 
        "size": 125000,
        "content": "mock-pdf-data"
      }
    ]
  }'
```

### Live Email Test
1. Send email with attachment to configured address
2. Check server logs for attachment processing
3. Verify file saved to uploads directory
4. Confirm activity shows attachment in dashboard

## Implementation Status

✅ **Attachment parsing** for all email providers  
✅ **File saving** to uploads directory  
✅ **Database integration** with activity records  
✅ **Security validation** and sanitization  
✅ **Confirmation emails** with attachment info  
✅ **Error handling** for all failure cases  
✅ **Size and type limits** enforcement  
✅ **Metadata storage** (filename, size, type)  

The system is production-ready for handling email attachments across all supported providers!