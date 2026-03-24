#!/usr/bin/env node

const fs = require('fs');
const path = require('path');

console.log('🚀 Building for serverless deployment...');

// Create serverless-specific environment configuration
const serverlessEnv = {
  NODE_ENV: 'production',
  SERVERLESS: 'true',
  // Add other production environment variables as needed
};

// Write serverless environment file
fs.writeFileSync(
  path.join(__dirname, '..', '.env.serverless'),
  Object.entries(serverlessEnv)
    .map(([key, value]) => `${key}=${value}`)
    .join('\n')
);

// Copy necessary files for serverless deployment
const filesToCopy = [
  'shared/schema.ts',
  'server/serverless.ts',
  'server/auth-jwt.ts',
  'server/storage.ts',
  'server/db.ts',
];

const serverlessDir = path.join(__dirname, '..', 'dist', 'serverless');
if (!fs.existsSync(serverlessDir)) {
  fs.mkdirSync(serverlessDir, { recursive: true });
}

filesToCopy.forEach(file => {
  const srcPath = path.join(__dirname, '..', file);
  const destPath = path.join(serverlessDir, path.basename(file));
  
  if (fs.existsSync(srcPath)) {
    fs.copyFileSync(srcPath, destPath);
    console.log(`✅ Copied ${file} to serverless build`);
  } else {
    console.warn(`⚠️  File not found: ${file}`);
  }
});

console.log('✨ Serverless build preparation complete!');
console.log('');
console.log('Deployment instructions:');
console.log('1. Vercel: Run `vercel --prod` with vercel.json configuration');
console.log('2. Netlify: Deploy dist/public folder with Netlify Functions');
console.log('3. AWS Lambda: Use serverless framework with the prepared files');
console.log('');
console.log('Environment variables required for serverless:');
console.log('- DATABASE_URL (Neon PostgreSQL connection string)');
console.log('- JWT_SECRET (for token-based authentication)');
console.log('- GMAIL_EMAIL and GMAIL_APP_PASSWORD (for email services)');
console.log('- REPL_ID and REPLIT_DOMAINS (if using OAuth)');