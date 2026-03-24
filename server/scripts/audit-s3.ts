#!/usr/bin/env tsx
/**
 * AWS S3 Bucket Audit Script
 * 
 * This script audits the S3 bucket to identify:
 * 1. Orphan files in S3 that don't have corresponding database records
 * 2. Database records that reference non-existent S3 files
 * 
 * Usage:
 *   npx tsx server/scripts/audit-s3.ts [options]
 * 
 * Options:
 *   --dry-run         Run in read-only mode (default: true)
 *   --prefix          S3 prefix to audit (default: all known prefixes)
 *   --out-dir         Output directory for reports (default: ./audit-reports)
 *   --sample-validate Number of objects to sample validate metadata (default: 100)
 *   --help            Show this help message
 */

import { Pool, neonConfig } from '@neondatabase/serverless';
import { drizzle } from 'drizzle-orm/neon-serverless';
import { activityAttachments, userExemptionAttachments, userExemptionHistory, batchImportLogs } from '../../shared/schema';
import { eq, sql } from 'drizzle-orm';
import { ListObjectsV2Command, HeadObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
import { AWSStorageService } from '../aws-s3';
import { isServerless } from '../serverless';
import fs from 'fs';
import path from 'path';
import { createWriteStream } from 'fs';
import * as readline from 'readline';
import ws from 'ws';

// Types for audit results
interface AuditSummary {
  auditId: string;
  timestamp: string;
  prefixesScanned: string[];
  totalS3Objects: number;
  totalDbReferences: number;
  orphanS3Objects: number;
  brokenDbReferences: number;
  sampleValidated: number;
  executionTimeMs: number;
}

interface OrphanS3Object {
  key: string;
  size: number;
  lastModified: string;
  prefix: string;
}

interface BrokenDbReference {
  source: 'activity_attachments' | 'user_exemption_attachments' | 'user_exemption_history' | 'batch_import_logs' | 'voice_recordings' | 'voice_activities';
  id: string;
  activityId?: string;
  exemptionId?: string;
  historyId?: string;
  batchImportLogId?: string;
  s3Bucket?: string;
  s3Key: string;
  fileName?: string;
}

interface AuditOptions {
  dryRun: boolean;
  prefixes: string[];
  outDir: string;
  sampleValidate: number;
  cleanup: boolean;
  minAgeHours: number;
}

/**
 * Normalize S3 keys to ensure consistent comparison
 */
function normalizeS3Key(key: string): string {
  if (!key) return '';
  
  // Remove leading/trailing whitespace
  key = key.trim();
  
  // Remove leading slash
  if (key.startsWith('/')) {
    key = key.substring(1);
  }
  
  // Decode URI components
  try {
    key = decodeURIComponent(key);
  } catch (e) {
    // If decoding fails, use original
  }
  
  // Collapse multiple slashes
  key = key.replace(/\/+/g, '/');
  
  return key;
}

/**
 * Get database connection
 */
function getDbConnection() {
  // Configure WebSocket for non-serverless environments only
  if (!isServerless()) {
    neonConfig.webSocketConstructor = ws;
  }

  // Use environment-aware database URL (same logic as server/db.ts)
  const nodeEnv = process.env.NODE_ENV || 'development';
  let connectionString: string | undefined;
  
  switch (nodeEnv) {
    case 'test':
      connectionString = process.env.DATABASE_URL_TEST || process.env.DATABASE_URL;
      break;
    case 'production':
      // Production requires explicit DATABASE_URL_PROD (no fallback)
      connectionString = process.env.DATABASE_URL_PROD;
      if (!connectionString) {
        throw new Error(
          'DATABASE_URL_PROD must be explicitly set in production environment for S3 audit. ' +
          'This prevents auditing against the wrong database.'
        );
      }
      break;
    case 'development':
    default:
      connectionString = process.env.DATABASE_URL_DEV || process.env.DATABASE_URL;
      break;
  }
  
  if (!connectionString) {
    throw new Error(
      `DATABASE_URL must be set for environment: ${nodeEnv}. ` +
      `Please set DATABASE_URL_${nodeEnv.toUpperCase()} or DATABASE_URL.`
    );
  }
  
  console.log(`🗄️  Audit using ${nodeEnv} database: ${connectionString.split('@')[1]?.split('/')[0] || 'database'}`);
  
  const pool = new Pool({ 
    connectionString,
    // Serverless optimizations
    ...(isServerless() && {
      connectionTimeoutMillis: 5000,
      idleTimeoutMillis: 30000,
      max: 1, // Single connection for serverless
    })
  });
  
  return drizzle({ client: pool });
}

/**
 * Get AWS Storage Service
 */
function getAwsService(): AWSStorageService {
  const accessKeyId = process.env.AWS_ACCESS_KEY_ID;
  const secretAccessKey = process.env.AWS_SECRET_ACCESS_KEY;
  
  // Extract region code from full region string (e.g., "US East (Ohio) us-east-2" -> "us-east-2")
  // This matches the same parsing logic used in aws-s3.ts and document-parser.ts
  const rawRegion = process.env.AWS_REGION || 'us-east-2';
  const region = rawRegion.split(' ').pop() || 'us-east-2';
  
  // Use environment-aware bucket selection (same logic as server/aws-s3.ts)
  const nodeEnv = process.env.NODE_ENV || 'development';
  let bucket: string | undefined;
  
  switch (nodeEnv) {
    case 'test':
      bucket = process.env.AWS_S3_BUCKET_TEST?.trim() || process.env.AWS_S3_BUCKET?.trim();
      break;
    case 'production':
      // Production requires explicit AWS_S3_BUCKET_PROD (no fallback)
      bucket = process.env.AWS_S3_BUCKET_PROD?.trim();
      if (!bucket) {
        throw new Error(
          'AWS_S3_BUCKET_PROD must be explicitly set in production environment for S3 audit. ' +
          'This prevents auditing the wrong S3 bucket.'
        );
      }
      break;
    case 'development':
    default:
      bucket = process.env.AWS_S3_BUCKET_DEV?.trim() || process.env.AWS_S3_BUCKET?.trim();
      break;
  }

  if (!accessKeyId || !secretAccessKey || !bucket) {
    throw new Error('AWS credentials and bucket configuration required');
  }

  console.log(`🔧 AWS Config - Environment: ${nodeEnv}, Region: ${region}, Bucket: ${bucket}`);

  const config = {
    accessKeyId,
    secretAccessKey,
    region,
    bucket
  };

  return new AWSStorageService(config);
}

/**
 * Enumerate all S3 references from database
 */
async function enumerateDbReferences(): Promise<Set<string>> {
  console.log('📊 Enumerating database references...');
  const db = getDbConnection();
  const references = new Set<string>();
  
  try {
    // Get activity attachment references
    const activityRefs = await db.select({
      s3Key: activityAttachments.s3Key,
      s3Bucket: activityAttachments.s3Bucket
    }).from(activityAttachments);
    
    console.log(`📋 Found ${activityRefs.length} activity attachment references`);
    
    for (const ref of activityRefs) {
      if (ref.s3Key) {
        references.add(normalizeS3Key(ref.s3Key));
      }
    }
    
    // Get user exemption attachment references
    const exemptionRefs = await db.select({
      s3Key: userExemptionAttachments.s3Key,
      s3Bucket: userExemptionAttachments.s3Bucket
    }).from(userExemptionAttachments);
    
    console.log(`📋 Found ${exemptionRefs.length} exemption attachment references`);
    
    for (const ref of exemptionRefs) {
      if (ref.s3Key) {
        references.add(normalizeS3Key(ref.s3Key));
      }
    }
    
    // Get exemption history supporting documents (JSON arrays of S3 keys)
    const historyRefs = await db.select({
      id: userExemptionHistory.id,
      supportingDocuments: userExemptionHistory.supportingDocuments
    }).from(userExemptionHistory);
    
    console.log(`📋 Found ${historyRefs.length} exemption history records`);
    
    let historyDocsCount = 0;
    for (const record of historyRefs) {
      if (record.supportingDocuments) {
        try {
          // Parse JSON array of S3 keys
          const docs = JSON.parse(record.supportingDocuments);
          if (Array.isArray(docs)) {
            for (const s3Key of docs) {
              if (typeof s3Key === 'string' && s3Key.trim()) {
                references.add(normalizeS3Key(s3Key));
                historyDocsCount++;
              }
            }
          }
        } catch (error) {
          console.warn(`⚠️  Could not parse supportingDocuments JSON for record ${record.id}:`, error);
        }
      }
    }
    
    console.log(`📋 Found ${historyDocsCount} exemption history document references`);
    
    // Get batch import log file references (import reports and error files)
    const batchImportRefs = await db.select({
      errorFileS3Key: batchImportLogs.errorFileS3Key
    }).from(batchImportLogs);
    
    console.log(`📋 Found ${batchImportRefs.length} batch import log records`);
    
    let batchImportFileCount = 0;
    for (const ref of batchImportRefs) {
      if (ref.errorFileS3Key) {
        references.add(normalizeS3Key(ref.errorFileS3Key));
        batchImportFileCount++;
      }
    }
    
    console.log(`📋 Found ${batchImportFileCount} batch import file references`);
    
    // Get voice recording references from activities.recording_s3_key column
    let voiceRecordingCount = 0;
    try {
      const voiceActivityResult: any = await db.execute(
        sql`SELECT id, recording_s3_key FROM activities WHERE recording_s3_key IS NOT NULL AND recording_s3_key != ''`
      );
      const rows = voiceActivityResult.rows || voiceActivityResult;
      
      for (const row of rows) {
        if (row.recording_s3_key) {
          references.add(normalizeS3Key(row.recording_s3_key));
          voiceRecordingCount++;
        }
      }
    } catch (error) {
      console.warn('⚠️  Could not query activities for voice recordings:', error);
    }
    
    // Get voice recording references from voice_activities table
    try {
      const voiceResult: any = await db.execute(
        sql`SELECT id, recording_url FROM voice_activities WHERE recording_url IS NOT NULL AND recording_url != ''`
      );
      const voiceRows = voiceResult.rows || voiceResult;
      
      for (const row of voiceRows) {
        const url = row.recording_url;
        if (url) {
          // Handle s3:// URLs
          const s3Match = url.match(/s3:\/\/[^/]+\/(.+)/);
          if (s3Match) {
            references.add(normalizeS3Key(s3Match[1]));
            voiceRecordingCount++;
          } else if (url.startsWith('voice-recordings/')) {
            references.add(normalizeS3Key(url));
            voiceRecordingCount++;
          }
        }
      }
    } catch (error) {
      console.warn('⚠️  Could not query voice_activities for recordings:', error);
    }
    
    console.log(`📋 Found ${voiceRecordingCount} voice recording references`);
    
    console.log(`📊 Total unique database references: ${references.size}`);
    return references;
    
  } catch (error) {
    console.error('❌ Error enumerating database references:', error);
    throw error;
  }
}

/**
 * Enumerate all S3 objects by prefixes
 */
async function enumerateS3Objects(prefixes: string[]): Promise<Map<string, { size: number; lastModified: Date }>> {
  console.log('🗂️  Enumerating S3 objects...');
  const awsService = getAwsService();
  const objects = new Map<string, { size: number; lastModified: Date }>();
  
  for (const prefix of prefixes) {
    console.log(`🔍 Scanning prefix: ${prefix}`);
    let continuationToken: string | undefined;
    let objectCount = 0;
    
    do {
      try {
        const command = new ListObjectsV2Command({
          Bucket: (awsService as any).bucket,
          Prefix: prefix,
          ContinuationToken: continuationToken,
          MaxKeys: 1000
        });
        
        const response = await (awsService as any).s3Client.send(command);
        
        if (response.Contents) {
          for (const obj of response.Contents) {
            if (obj.Key && obj.Size !== undefined && obj.LastModified) {
              const normalizedKey = normalizeS3Key(obj.Key);
              objects.set(normalizedKey, {
                size: obj.Size,
                lastModified: obj.LastModified
              });
              objectCount++;
            }
          }
        }
        
        continuationToken = response.NextContinuationToken;
        
        if (objectCount % 5000 === 0 && objectCount > 0) {
          console.log(`   📊 Scanned ${objectCount} objects so far...`);
        }
        
      } catch (error) {
        console.error(`❌ Error scanning prefix ${prefix}:`, error);
        throw error;
      }
    } while (continuationToken);
    
    console.log(`✅ Completed prefix ${prefix}: ${objectCount} objects`);
  }
  
  console.log(`📊 Total S3 objects found: ${objects.size}`);
  return objects;
}

/**
 * Get detailed database references for broken reference analysis
 */
async function getDetailedDbReferences(): Promise<BrokenDbReference[]> {
  console.log('📋 Getting detailed database references...');
  const db = getDbConnection();
  const references: BrokenDbReference[] = [];
  
  try {
    // Activity attachments
    const activityRefs = await db.select().from(activityAttachments);
    
    for (const ref of activityRefs) {
      if (ref.s3Key) {
        references.push({
          source: 'activity_attachments',
          id: ref.id,
          activityId: ref.activityId,
          s3Bucket: ref.s3Bucket,
          s3Key: ref.s3Key,
          fileName: ref.fileName
        });
      }
    }
    
    // Exemption attachments
    const exemptionRefs = await db.select().from(userExemptionAttachments);
    
    for (const ref of exemptionRefs) {
      if (ref.s3Key) {
        references.push({
          source: 'user_exemption_attachments',
          id: ref.id,
          exemptionId: ref.exemptionId,
          s3Bucket: ref.s3Bucket,
          s3Key: ref.s3Key,
          fileName: ref.fileName
        });
      }
    }
    
    // Exemption history supporting documents (JSON arrays of S3 keys)
    const historyRefs = await db.select().from(userExemptionHistory);
    
    for (const record of historyRefs) {
      if (record.supportingDocuments) {
        try {
          // Parse JSON array of S3 keys
          const docs = JSON.parse(record.supportingDocuments);
          if (Array.isArray(docs)) {
            for (const s3Key of docs) {
              if (typeof s3Key === 'string' && s3Key.trim()) {
                references.push({
                  source: 'user_exemption_history',
                  id: record.id,
                  historyId: record.id,
                  s3Key: s3Key,
                  fileName: `History supporting doc: ${s3Key.split('/').pop()}`
                });
              }
            }
          }
        } catch (error) {
          console.warn(`⚠️  Could not parse supportingDocuments JSON for history record ${record.id}:`, error);
        }
      }
    }
    
    // Batch import logs
    const batchImportRefs = await db.select().from(batchImportLogs);
    
    for (const ref of batchImportRefs) {
      if (ref.errorFileS3Key) {
        references.push({
          source: 'batch_import_logs',
          id: ref.id,
          batchImportLogId: ref.id,
          s3Key: ref.errorFileS3Key,
          fileName: `Batch import report: ${ref.fileName}`
        });
      }
    }
    
    // Voice recordings from activities.recording_s3_key column
    try {
      const voiceActivityResult2: any = await db.execute(
        sql`SELECT id, recording_s3_key FROM activities WHERE recording_s3_key IS NOT NULL AND recording_s3_key != ''`
      );
      const rows = voiceActivityResult2.rows || voiceActivityResult2;
      
      for (const row of rows) {
        if (row.recording_s3_key) {
          references.push({
            source: 'voice_recordings',
            id: String(row.id),
            activityId: String(row.id),
            s3Key: row.recording_s3_key,
            fileName: `Voice recording: ${row.recording_s3_key.split('/').pop()}`
          });
        }
      }
    } catch (error) {
      console.warn('⚠️  Could not query activities for voice recording details:', error);
    }
    
    // Voice recordings from voice_activities table
    try {
      const voiceResult2: any = await db.execute(
        sql`SELECT id, recording_url FROM voice_activities WHERE recording_url IS NOT NULL AND recording_url != ''`
      );
      const vaRows = voiceResult2.rows || voiceResult2;
      
      for (const row of vaRows) {
        const url = row.recording_url;
        if (url) {
          const s3Match = url.match(/s3:\/\/([^/]+)\/(.+)/);
          if (s3Match) {
            references.push({
              source: 'voice_activities',
              id: String(row.id),
              s3Bucket: s3Match[1],
              s3Key: s3Match[2],
              fileName: `Voice activity recording: ${s3Match[2].split('/').pop()}`
            });
          } else if (url.startsWith('voice-recordings/')) {
            references.push({
              source: 'voice_activities',
              id: String(row.id),
              s3Key: url,
              fileName: `Voice activity recording: ${url.split('/').pop()}`
            });
          }
        }
      }
    } catch (error) {
      console.warn('⚠️  Could not query voice_activities for recording details:', error);
    }
    
    console.log(`📊 Found ${references.length} detailed database references`);
    return references;
    
  } catch (error) {
    console.error('❌ Error getting detailed database references:', error);
    throw error;
  }
}

/**
 * Compare database references with S3 objects to find discrepancies
 */
async function compareReferences(
  dbReferences: Set<string>,
  s3Objects: Map<string, { size: number; lastModified: Date }>,
  detailedDbRefs: BrokenDbReference[]
): Promise<{ orphans: OrphanS3Object[]; broken: BrokenDbReference[] }> {
  console.log('🔍 Comparing references to find discrepancies...');
  
  // Find orphan S3 objects (in S3 but not in DB)
  const orphans: OrphanS3Object[] = [];
  for (const [key, metadata] of Array.from(s3Objects.entries())) {
    if (!dbReferences.has(key)) {
      orphans.push({
        key,
        size: metadata.size,
        lastModified: metadata.lastModified.toISOString(),
        prefix: key.split('/')[0]
      });
    }
  }
  
  // Find broken database references (in DB but not in S3)
  const broken: BrokenDbReference[] = [];
  for (const ref of detailedDbRefs) {
    const normalizedKey = normalizeS3Key(ref.s3Key);
    if (!s3Objects.has(normalizedKey)) {
      broken.push(ref);
    }
  }
  
  console.log(`🔍 Found ${orphans.length} orphan S3 objects`);
  console.log(`🔍 Found ${broken.length} broken database references`);
  
  return { orphans, broken };
}

/**
 * Sample validate S3 object metadata
 */
async function sampleValidateMetadata(
  s3Objects: Map<string, { size: number; lastModified: Date }>,
  sampleSize: number
): Promise<{ validated: number; mismatches: number }> {
  if (sampleSize <= 0) return { validated: 0, mismatches: 0 };
  
  console.log(`🧪 Sample validating ${sampleSize} object metadata...`);
  const awsService = getAwsService();
  const keys = Array.from(s3Objects.keys());
  const sampleKeys = keys.slice(0, Math.min(sampleSize, keys.length));
  
  let validated = 0;
  let mismatches = 0;
  
  for (const key of sampleKeys) {
    try {
      const command = new HeadObjectCommand({
        Bucket: (awsService as any).bucket,
        Key: key
      });
      
      const response = await (awsService as any).s3Client.send(command);
      const expectedMetadata = s3Objects.get(key)!;
      
      if (response.ContentLength !== expectedMetadata.size) {
        console.warn(`⚠️  Size mismatch for ${key}: expected ${expectedMetadata.size}, got ${response.ContentLength}`);
        mismatches++;
      }
      
      validated++;
      
      // Add delay to avoid rate limiting
      if (validated % 10 === 0) {
        await new Promise(resolve => setTimeout(resolve, 100));
      }
      
    } catch (error) {
      console.warn(`⚠️  Could not validate metadata for ${key}:`, error);
    }
  }
  
  console.log(`✅ Validated ${validated} objects, found ${mismatches} mismatches`);
  return { validated, mismatches };
}

/**
 * Cleanup orphaned S3 objects with safety checks
 */
async function cleanupOrphanedObjects(
  orphans: OrphanS3Object[],
  minAgeHours: number,
  dryRun: boolean = true
): Promise<{ deleted: number; skipped: number; errors: number }> {
  console.log(`🧹 Starting cleanup of ${orphans.length} orphaned objects...`);
  console.log(`   ⏰ Minimum age: ${minAgeHours} hours`);
  console.log(`   🔒 Dry run: ${dryRun}`);
  
  const awsService = getAwsService();
  const now = new Date();
  const minAge = minAgeHours * 60 * 60 * 1000; // Convert to milliseconds
  
  // Filter objects by age
  const eligibleOrphans = orphans.filter(obj => {
    const age = now.getTime() - new Date(obj.lastModified).getTime();
    return age >= minAge;
  });
  
  const skippedCount = orphans.length - eligibleOrphans.length;
  
  console.log(`   📊 Eligible for deletion: ${eligibleOrphans.length} objects`);
  console.log(`   ⏭️  Skipped (too recent): ${skippedCount} objects`);
  
  if (eligibleOrphans.length === 0) {
    console.log('✅ No objects eligible for cleanup.');
    return { deleted: 0, skipped: skippedCount, errors: 0 };
  }
  
  // Show what will be deleted
  console.log('\n🗑️  Objects to be deleted:');
  eligibleOrphans.slice(0, 10).forEach(obj => {
    const age = Math.round((now.getTime() - new Date(obj.lastModified).getTime()) / (1000 * 60 * 60 * 24));
    console.log(`   📄 ${obj.key} (${obj.size} bytes, ${age} days old)`);
  });
  
  if (eligibleOrphans.length > 10) {
    console.log(`   ... and ${eligibleOrphans.length - 10} more objects`);
  }
  
  // Get user confirmation if not in dry run
  if (!dryRun) {
    console.log(`\n⚠️  WARNING: This will permanently delete ${eligibleOrphans.length} files from S3!`);
    console.log('   These files do not have corresponding database records.');
    console.log('   This action cannot be undone.');
    
    // Simple confirmation check for non-interactive environment
    const shouldProceed = process.env.CONFIRM_CLEANUP === 'yes';
    if (!shouldProceed) {
      console.log('\n❌ Cleanup aborted. To proceed, set CONFIRM_CLEANUP=yes environment variable.');
      return { deleted: 0, skipped: orphans.length, errors: 0 };
    }
    
    console.log('\n✅ Proceeding with cleanup...');
  }
  
  let deletedCount = 0;
  let errorCount = 0;
  
  // Delete objects in batches
  const batchSize = 10;
  for (let i = 0; i < eligibleOrphans.length; i += batchSize) {
    const batch = eligibleOrphans.slice(i, i + batchSize);
    
    await Promise.all(batch.map(async (obj) => {
      try {
        if (!dryRun) {
          const command = new DeleteObjectCommand({
            Bucket: (awsService as any).bucket,
            Key: obj.key
          });
          
          await (awsService as any).s3Client.send(command);
        }
        
        console.log(`${dryRun ? '🔍 [DRY RUN]' : '✅'} Deleted: ${obj.key}`);
        deletedCount++;
        
      } catch (error) {
        console.error(`❌ Error deleting ${obj.key}:`, error);
        errorCount++;
      }
    }));
    
    // Small delay between batches to avoid rate limiting
    if (i + batchSize < eligibleOrphans.length) {
      await new Promise(resolve => setTimeout(resolve, 100));
    }
  }
  
  console.log(`\n🎯 Cleanup summary:`);
  console.log(`   ✅ ${dryRun ? 'Would delete' : 'Deleted'}: ${deletedCount} objects`);
  console.log(`   ⏭️  Skipped (too recent): ${skippedCount} objects`);
  console.log(`   ❌ Errors: ${errorCount} objects`);
  
  return { deleted: deletedCount, skipped: skippedCount, errors: errorCount };
}

/**
 * Write audit reports to files
 */
async function writeReports(
  summary: AuditSummary,
  orphans: OrphanS3Object[],
  broken: BrokenDbReference[],
  outDir: string
): Promise<void> {
  console.log(`📝 Writing audit reports to ${outDir}...`);
  
  // Ensure output directory exists
  fs.mkdirSync(outDir, { recursive: true });
  
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  
  // Write summary JSON
  const summaryPath = path.join(outDir, `audit-summary-${timestamp}.json`);
  fs.writeFileSync(summaryPath, JSON.stringify(summary, null, 2));
  
  // Write orphan S3 objects CSV
  const orphansPath = path.join(outDir, `s3-orphans-${timestamp}.csv`);
  const orphansCsv = [
    'key,size,lastModified,prefix',
    ...orphans.map(o => `"${o.key}",${o.size},"${o.lastModified}","${o.prefix}"`)
  ].join('\n');
  fs.writeFileSync(orphansPath, orphansCsv);
  
  // Write broken database references CSV
  const brokenPath = path.join(outDir, `db-broken-${timestamp}.csv`);
  const brokenCsv = [
    'source,id,activityId,exemptionId,historyId,s3Bucket,s3Key,fileName',
    ...broken.map(b => `"${b.source}","${b.id}","${b.activityId || ''}","${b.exemptionId || ''}","${b.historyId || ''}","${b.s3Bucket || ''}","${b.s3Key}","${b.fileName || ''}"`)
  ].join('\n');
  fs.writeFileSync(brokenPath, brokenCsv);
  
  console.log(`✅ Reports written:`);
  console.log(`   📄 Summary: ${summaryPath}`);
  console.log(`   📄 S3 Orphans: ${orphansPath} (${orphans.length} items)`);
  console.log(`   📄 Broken DB References: ${brokenPath} (${broken.length} items)`);
}

/**
 * Main audit function
 */
async function runAudit(options: AuditOptions): Promise<void> {
  const startTime = Date.now();
  const auditId = `audit-${Date.now()}`;
  
  console.log(`🔍 Starting S3 bucket audit (ID: ${auditId})`);
  console.log(`   🏷️  Prefixes: ${options.prefixes.join(', ')}`);
  console.log(`   📁 Output directory: ${options.outDir}`);
  console.log(`   🧪 Sample validation: ${options.sampleValidate} objects`);
  console.log(`   🧹 Cleanup enabled: ${options.cleanup}`);
  if (options.cleanup) {
    console.log(`   ⏰ Min age for cleanup: ${options.minAgeHours} hours`);
  }
  console.log(`   🔒 Dry run: ${options.dryRun}`);
  console.log('');
  
  try {
    // Step 1: Enumerate database references
    const dbReferences = await enumerateDbReferences();
    
    // Step 2: Enumerate S3 objects
    const s3Objects = await enumerateS3Objects(options.prefixes);
    
    // Step 3: Get detailed database references
    const detailedDbRefs = await getDetailedDbReferences();
    
    // Step 4: Compare and find discrepancies
    const { orphans, broken } = await compareReferences(dbReferences, s3Objects, detailedDbRefs);
    
    // Step 5: Sample validate metadata
    const validation = await sampleValidateMetadata(s3Objects, options.sampleValidate);
    
    // Step 6: Generate summary
    const executionTimeMs = Date.now() - startTime;
    const summary: AuditSummary = {
      auditId,
      timestamp: new Date().toISOString(),
      prefixesScanned: options.prefixes,
      totalS3Objects: s3Objects.size,
      totalDbReferences: dbReferences.size,
      orphanS3Objects: orphans.length,
      brokenDbReferences: broken.length,
      sampleValidated: validation.validated,
      executionTimeMs
    };
    
    // Step 7: Write reports
    await writeReports(summary, orphans, broken, options.outDir);
    
    // Step 8: Cleanup orphaned objects if requested
    let cleanupResults = { deleted: 0, skipped: 0, errors: 0 };
    if (options.cleanup && orphans.length > 0) {
      console.log('\n🧹 CLEANUP PHASE:');
      cleanupResults = await cleanupOrphanedObjects(orphans, options.minAgeHours, options.dryRun);
      
      // Update summary with cleanup results
      summary.orphanS3Objects = orphans.length - cleanupResults.deleted;
    }
    
    // Display summary
    console.log('\n🎯 AUDIT SUMMARY:');
    console.log(`   ⏱️  Execution time: ${(executionTimeMs / 1000).toFixed(2)}s`);
    console.log(`   📊 S3 objects scanned: ${summary.totalS3Objects.toLocaleString()}`);
    console.log(`   📊 DB references found: ${summary.totalDbReferences.toLocaleString()}`);
    console.log(`   🔍 Orphan S3 objects: ${summary.orphanS3Objects.toLocaleString()}`);
    console.log(`   💔 Broken DB references: ${summary.brokenDbReferences.toLocaleString()}`);
    console.log(`   🧪 Objects validated: ${summary.sampleValidated.toLocaleString()}`);
    
    if (orphans.length > 0) {
      console.log('\n⚠️  ORPHAN S3 OBJECTS FOUND:');
      const prefixGroups = orphans.reduce((acc, obj) => {
        acc[obj.prefix] = (acc[obj.prefix] || 0) + 1;
        return acc;
      }, {} as Record<string, number>);
      
      for (const [prefix, count] of Object.entries(prefixGroups)) {
        console.log(`   📁 ${prefix}: ${count} orphaned objects`);
      }
    }
    
    if (broken.length > 0) {
      console.log('\n💔 BROKEN DATABASE REFERENCES FOUND:');
      const sourceGroups = broken.reduce((acc, ref) => {
        acc[ref.source] = (acc[ref.source] || 0) + 1;
        return acc;
      }, {} as Record<string, number>);
      
      for (const [source, count] of Object.entries(sourceGroups)) {
        console.log(`   📋 ${source}: ${count} broken references`);
      }
    }
    
    if (orphans.length === 0 && broken.length === 0) {
      console.log('\n✅ No discrepancies found! S3 bucket and database are in sync.');
    }
    
  } catch (error) {
    console.error('\n❌ Audit failed:', error);
    process.exit(1);
  }
}

/**
 * Parse command line arguments
 */
function parseArgs(): AuditOptions {
  const args = process.argv.slice(2);
  const options: AuditOptions = {
    dryRun: true,
    prefixes: ['attachments/', 'email-attachments/', 'batch-import-reports/', 'voice-recordings/'],
    outDir: './audit-reports',
    sampleValidate: 100,
    cleanup: false,
    minAgeHours: 24
  };
  
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    
    switch (arg) {
      case '--help':
        console.log(`
AWS S3 Bucket Audit Script

Usage: npx tsx server/scripts/audit-s3.ts [options]

Options:
  --dry-run              Run in read-only mode (default: true)
  --prefix <prefix>      S3 prefix to audit (can be used multiple times)
  --out-dir <dir>        Output directory for reports (default: ./audit-reports)
  --sample-validate <n>  Number of objects to sample validate (default: 100)
  --cleanup              Remove orphaned files after audit (requires confirmation)
  --min-age-hours <n>    Minimum age in hours for cleanup eligibility (default: 24)
  --no-dry-run           Actually execute cleanup (WARNING: destructive!)
  --help                 Show this help message

Examples:
  npx tsx server/scripts/audit-s3.ts
  npx tsx server/scripts/audit-s3.ts --prefix attachments/ --sample-validate 50
  npx tsx server/scripts/audit-s3.ts --cleanup --min-age-hours 72
  CONFIRM_CLEANUP=yes npx tsx server/scripts/audit-s3.ts --cleanup --no-dry-run
        `);
        process.exit(0);
        break;
        
      case '--prefix':
        if (i + 1 < args.length) {
          // Clear defaults if this is the first custom prefix
          if (options.prefixes.length === 3 && 
              options.prefixes.includes('attachments/') && 
              options.prefixes.includes('email-attachments/') &&
              options.prefixes.includes('batch-import-reports/')) {
            // Clear defaults if user specifies custom prefixes
            options.prefixes = [];
          }
          options.prefixes.push(args[++i]);
        }
        break;
        
      case '--out-dir':
        if (i + 1 < args.length) {
          options.outDir = args[++i];
        }
        break;
        
      case '--sample-validate':
        if (i + 1 < args.length) {
          options.sampleValidate = parseInt(args[++i], 10) || 0;
        }
        break;
        
      case '--cleanup':
        options.cleanup = true;
        break;
        
      case '--min-age-hours':
        if (i + 1 < args.length) {
          options.minAgeHours = parseInt(args[++i], 10) || 24;
        }
        break;
        
      case '--no-dry-run':
        options.dryRun = false;
        break;
        
      default:
        console.warn(`⚠️  Unknown argument: ${arg}`);
        break;
    }
  }
  
  return options;
}

/**
 * Main entry point
 */
async function main() {
  try {
    const options = parseArgs();
    await runAudit(options);
  } catch (error) {
    console.error('❌ Failed to run audit:', error);
    process.exit(1);
  }
}

// Run if called directly
if (import.meta.url === `file://${process.argv[1]}`) {
  main();
}

export { runAudit, normalizeS3Key, AuditOptions, AuditSummary, OrphanS3Object, BrokenDbReference };