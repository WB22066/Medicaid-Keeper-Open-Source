#!/bin/bash
# Safe Database Migration Generator
# 
# Generates SQL migration files from schema changes without modifying the database.
# This is the SAFE alternative to db:push for production environments.

set -e

echo ""
echo "📝 Generating migration from schema changes..."
echo ""

# Generate migration
drizzle-kit generate

echo ""
echo "✅ Migration generated successfully!"
echo ""
echo "📋 Next steps:"
echo "   1. Review the generated SQL in ./migrations/"
echo "   2. Test the migration in a staging environment"
echo "   3. Backup your production database"
echo "   4. Apply the migration manually during a maintenance window"
echo ""
echo "⚠️  NEVER use 'npm run db:push' in production - it can delete data!"
echo ""
