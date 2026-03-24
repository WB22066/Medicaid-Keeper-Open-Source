# Medicaid Keeper - Serverless Deployment Guide

This guide covers deploying Medicaid Keeper to various serverless platforms with both traditional session-based authentication and modern JWT-based authentication.

## Overview

The application has been optimized for serverless deployment with:

- **Hybrid Authentication**: Supports both session-based (traditional) and JWT-based (serverless) authentication
- **Serverless Database**: Optimized Neon PostgreSQL connections with connection pooling
- **Platform Support**: Ready for Vercel, Netlify, AWS Lambda, and other serverless platforms
- **Environment Detection**: Automatically adapts behavior based on deployment environment

## Architecture Changes for Serverless

### Database Connections
- **Connection Pooling**: Optimized for serverless with single connections and shorter timeouts
- **Environment Detection**: Automatically detects serverless environments and optimizes accordingly
- **WebSocket Handling**: Conditionally loads WebSocket support only in non-serverless environments

### Authentication Systems
1. **JWT Authentication** (Recommended for serverless):
   - Stateless token-based authentication
   - No server-side session storage required
   - Perfect for distributed serverless functions

2. **Session Authentication** (Traditional):
   - Maintained for backward compatibility
   - Uses PostgreSQL session store
   - Works in serverless but less efficient

### API Routes
- **Serverless API Routes**: Created in `/api/` directory for Vercel deployment
- **Hybrid Middleware**: Supports both authentication methods automatically
- **Lambda Handler**: AWS Lambda-specific handler in `server/lambda.ts`

## Deployment Options

### 1. Vercel Deployment

**Configuration**: `vercel.json`

```bash
npm run build:serverless
vercel --prod
```

**Required Environment Variables**:
```
DATABASE_URL=your_neon_database_url
JWT_SECRET=your_jwt_secret_key
GMAIL_EMAIL=your_gmail_address
GMAIL_APP_PASSWORD=your_gmail_app_password
```

**Features**:
- Automatic HTTPS
- Global CDN
- Serverless functions
- Zero configuration deployment

### 2. Netlify Deployment

**Configuration**: `netlify.toml`

```bash
npm run build:serverless
netlify deploy --prod
```

**Required Environment Variables**: Same as Vercel

**Features**:
- Netlify Functions
- Built-in form handling
- Branch deployments
- Continuous deployment

### 3. AWS Lambda Deployment

**Configuration**: `serverless.yml`

```bash
npm install -g serverless
npm run build:serverless
serverless deploy
```

**Required Environment Variables**: Same as above

**Features**:
- AWS Lambda functions
- API Gateway integration
- CloudFront CDN
- Auto-scaling

## Environment Variables

### Required for All Deployments
```env
# Database
DATABASE_URL=postgresql://user:pass@host:port/db

# JWT Authentication (serverless)
JWT_SECRET=your-256-bit-secret-key
JWT_EXPIRY=7d

# Email Service
GMAIL_EMAIL=your-email@example.com
GMAIL_APP_PASSWORD=your-gmail-app-password

# Environment
NODE_ENV=production
SERVERLESS=true
```

### Optional for Enhanced Features
```env
# OAuth (if using Replit auth)
REPL_ID=your-repl-id
REPLIT_DOMAINS=your-domain.com
ISSUER_URL=https://replit.com/oidc

# Session Secret (for hybrid auth)
SESSION_SECRET=your-session-secret

# CORS Origins
ALLOWED_ORIGINS=https://yourdomain.com,https://www.yourdomain.com
```

## Authentication Flow

### JWT Authentication (Serverless)
1. User logs in with credentials
2. Server validates and returns JWT token
3. Client stores token (localStorage/cookie)
4. Client sends token in Authorization header
5. Server validates token for protected routes

### Session Authentication (Traditional)
1. User logs in with credentials
2. Server creates session in PostgreSQL
3. Client receives session cookie
4. Server validates session for protected routes

## API Endpoints

### Serverless Endpoints (JWT-based)
- `POST /api/login` - Login with JWT response
- `POST /api/register` - Registration
- `GET /api/auth/user` - Get authenticated user
- `GET /api/activities` - Get user activities
- `POST /api/activities` - Create activity

### Traditional Endpoints (Session-based)
- All existing `/api/*` routes remain compatible
- Hybrid middleware automatically detects auth method

## Database Optimizations

### Connection Management
```typescript
// Serverless-optimized connection
const pool = new Pool({ 
  connectionString: DATABASE_URL,
  connectionTimeoutMillis: 5000,
  idleTimeoutMillis: 30000,
  max: 1, // Single connection for serverless
});
```

### Query Optimization
- Connection reuse across function invocations
- Automatic connection cleanup
- Optimized for cold starts

## Security Considerations

### JWT Tokens
- Use strong 256-bit secrets
- Set appropriate expiration times
- Include essential claims only
- Validate on every request

### Database Security
- Use connection pooling
- Implement query timeouts
- Sanitize all inputs
- Use prepared statements

### CORS Configuration
- Restrict allowed origins in production
- Use specific methods and headers
- Implement proper preflight handling

## Monitoring and Logging

### Application Logs
- Structured logging with timestamps
- Error tracking and reporting
- Performance monitoring
- User activity logging

### Platform-Specific Monitoring
- **Vercel**: Vercel Analytics and Speed Insights
- **Netlify**: Netlify Analytics
- **AWS**: CloudWatch Logs and Metrics

## Performance Optimization

### Cold Start Reduction
- Connection caching
- Minimal dependencies
- Tree shaking optimization
- Function warming (if needed)

### Database Performance
- Connection pooling
- Query optimization
- Index usage
- Connection cleanup

## Troubleshooting

### Common Issues
1. **Database Connection Timeout**: Increase timeout values or check network
2. **JWT Token Errors**: Verify JWT_SECRET and token format
3. **CORS Issues**: Check ALLOWED_ORIGINS configuration
4. **Cold Start Delays**: Consider function warming strategies

### Debug Mode
Set `NODE_ENV=development` for enhanced error messages and logging.

## Migration from Traditional Deployment

1. **Environment Variables**: Add JWT_SECRET and SERVERLESS=true
2. **Authentication**: Choose JWT or keep hybrid approach
3. **Database**: Verify connection string works with serverless
4. **Testing**: Test all endpoints with new authentication
5. **Deployment**: Use platform-specific deployment commands

## Cost Optimization

### Serverless Benefits
- Pay-per-request pricing
- No idle server costs
- Automatic scaling
- Reduced maintenance overhead

### Cost Monitoring
- Monitor function execution time
- Optimize database queries
- Use appropriate memory settings
- Implement caching where possible

---

For questions or issues, refer to the main README.md or check the platform-specific documentation.