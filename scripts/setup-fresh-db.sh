#!/usr/bin/env bash
set -euo pipefail

# ============================================================================
# Medicaid Keeper — Fresh Database Setup
# ============================================================================
# Sets up a brand-new, empty database with the full schema, triggers, views,
# seed data, and indexes needed to run Medicaid Keeper.
#
# Usage:
#   DATABASE_URL=<connection_string> bash scripts/setup-fresh-db.sh
#
# For a specific state deployment:
#   DATABASE_URL=<state_db_url> bash scripts/setup-fresh-db.sh
#
# Options:
#   --skip-drizzle    Skip the Drizzle push step (tables already exist)
#   --skip-prod       Skip SQL/prod/ scripts (tables already created by Drizzle)
#   --verify-only     Only run verification, skip all setup steps
#   --verbose         Show full SQL output
#   --dry-run         Show what would be executed without running anything
# ============================================================================

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
CYAN='\033[0;36m'
NC='\033[0m' # No Color

# Parse flags
SKIP_DRIZZLE=false
SKIP_PROD=false
VERIFY_ONLY=false
VERBOSE=false
DRY_RUN=false

for arg in "$@"; do
  case $arg in
    --skip-drizzle) SKIP_DRIZZLE=true ;;
    --skip-prod) SKIP_PROD=true ;;
    --verify-only) VERIFY_ONLY=true ;;
    --verbose) VERBOSE=true ;;
    --dry-run) DRY_RUN=true ;;
    --help|-h)
      echo "Usage: DATABASE_URL=<url> bash $0 [options]"
      echo ""
      echo "Options:"
      echo "  --skip-drizzle    Skip Drizzle schema push (tables already exist)"
      echo "  --skip-prod       Skip SQL/prod/ scripts"
      echo "  --verify-only     Only run verification checks"
      echo "  --verbose         Show full SQL output"
      echo "  --dry-run         Show what would run without executing"
      echo "  --help, -h        Show this help"
      exit 0
      ;;
    *) echo -e "${RED}Unknown option: $arg${NC}"; exit 1 ;;
  esac
done

# ── Validate DATABASE_URL ──────────────────────────────────────────────────
if [ -z "${DATABASE_URL:-}" ]; then
  echo -e "${RED}ERROR: DATABASE_URL is not set.${NC}"
  echo ""
  echo "Usage: DATABASE_URL=<connection_string> bash $0"
  echo ""
  echo "Available database environment variables:"
  [ -n "${DATABASE_URL_TEST:-}" ] && echo "  DATABASE_URL_TEST is set"
  [ -n "${DATABASE_URL_DEV:-}" ]  && echo "  DATABASE_URL_DEV is set"
  [ -n "${DATABASE_URL_PROD:-}" ] && echo "  DATABASE_URL_PROD is set"
  exit 1
fi

# ── Clean DATABASE_URL (strip psql prefix/quotes if present) ──────────────
DATABASE_URL=$(echo "$DATABASE_URL" | sed "s/^psql[[:space:]]*'//;s/'$//")

# ── Production Safety Check ────────────────────────────────────────────────
DB_HOST=$(echo "$DATABASE_URL" | sed -n 's|.*@\([^/]*\)/.*|\1|p')
DB_NAME=$(echo "$DATABASE_URL" | sed -n 's|.*/\([^?]*\).*|\1|p')

if echo "$DATABASE_URL" | grep -qiE '(prod|production)' && [ "${ALLOW_PROD_SETUP:-}" != "true" ]; then
  echo -e "${RED}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${NC}"
  echo -e "${RED}  BLOCKED: DATABASE_URL appears to be a production database${NC}"
  echo -e "${RED}  Host: ${DB_HOST}${NC}"
  echo -e "${RED}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${NC}"
  echo ""
  echo "This script is designed for fresh/empty databases."
  echo "Running it on production could cause data loss."
  echo ""
  echo "If you are absolutely sure, re-run with:"
  echo "  ALLOW_PROD_SETUP=true DATABASE_URL=... bash $0"
  exit 1
fi

echo -e "${CYAN}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${NC}"
echo -e "${CYAN}  Medicaid Keeper — Fresh Database Setup${NC}"
echo -e "${CYAN}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${NC}"
echo -e "  Database: ${BLUE}${DB_NAME}${NC} @ ${BLUE}${DB_HOST}${NC}"
echo -e "  Time:     $(date '+%Y-%m-%d %H:%M:%S %Z')"
[ "$DRY_RUN" = true ] && echo -e "  Mode:     ${YELLOW}DRY RUN (no changes will be made)${NC}"
echo ""

# ── Helper: run SQL file ──────────────────────────────────────────────────
PASS_COUNT=0
FAIL_COUNT=0
SKIP_COUNT=0

run_sql_file() {
  local file="$1"
  local label="$2"
  local filename=$(basename "$file")

  if [ "$DRY_RUN" = true ]; then
    echo -e "  ${YELLOW}[DRY RUN]${NC} Would execute: $filename"
    return 0
  fi

  if [ "$VERBOSE" = true ]; then
    if psql "$DATABASE_URL" -f "$file" 2>&1; then
      echo -e "  ${GREEN}✓${NC} $label"
      PASS_COUNT=$((PASS_COUNT + 1))
    else
      echo -e "  ${RED}✗${NC} $label — see output above"
      FAIL_COUNT=$((FAIL_COUNT + 1))
      return 1
    fi
  else
    local output
    if output=$(psql "$DATABASE_URL" -f "$file" 2>&1); then
      echo -e "  ${GREEN}✓${NC} $label"
      PASS_COUNT=$((PASS_COUNT + 1))
    else
      echo -e "  ${RED}✗${NC} $label"
      echo "    $output" | head -5
      FAIL_COUNT=$((FAIL_COUNT + 1))
      return 1
    fi
  fi
}

run_sql_query() {
  local query="$1"
  psql "$DATABASE_URL" -t -A -c "$query" 2>/dev/null
}

# ── Step 0: Connection Test ────────────────────────────────────────────────
echo -e "${BLUE}[0/5] Testing database connection...${NC}"
if [ "$DRY_RUN" = true ]; then
  echo -e "  ${YELLOW}[DRY RUN]${NC} Would test connection"
else
  if ! psql "$DATABASE_URL" -c "SELECT 1" > /dev/null 2>&1; then
    echo -e "  ${RED}✗ Cannot connect to database${NC}"
    echo "  Check your DATABASE_URL and try again."
    exit 1
  fi
  TABLE_COUNT=$(run_sql_query "SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public'")
  echo -e "  ${GREEN}✓${NC} Connected — ${TABLE_COUNT} existing tables found"
  if [ "$TABLE_COUNT" -gt 10 ]; then
    echo -e "  ${YELLOW}WARNING: Database already has ${TABLE_COUNT} tables.${NC}"
    echo -e "  ${YELLOW}This script is intended for fresh databases.${NC}"
    read -p "  Continue anyway? (y/N) " -n 1 -r
    echo
    if [[ ! $REPLY =~ ^[Yy]$ ]]; then
      echo "Aborted."
      exit 0
    fi
  fi
fi

# ══════════════════════════════════════════════════════════════════════════
# Step 1: Drizzle Schema Push — creates all tables from shared/schema.ts
# ══════════════════════════════════════════════════════════════════════════
if [ "$VERIFY_ONLY" = false ]; then
  echo ""
  if [ "$SKIP_DRIZZLE" = true ]; then
    echo -e "${BLUE}[1/5] Drizzle schema push — SKIPPED (--skip-drizzle)${NC}"
    SKIP_COUNT=$((SKIP_COUNT + 1))
  else
    echo -e "${BLUE}[1/5] Pushing Drizzle schema (tables, columns, types)...${NC}"
    if [ "$DRY_RUN" = true ]; then
      echo -e "  ${YELLOW}[DRY RUN]${NC} Would run: DATABASE_URL=... npx drizzle-kit push --force"
    else
      pushd "$PROJECT_ROOT" > /dev/null
      if DATABASE_URL="$DATABASE_URL" npx drizzle-kit push --force 2>&1 | tail -5; then
        echo -e "  ${GREEN}✓${NC} Drizzle schema pushed successfully"
        PASS_COUNT=$((PASS_COUNT + 1))
      else
        echo -e "  ${RED}✗${NC} Drizzle push failed — cannot continue"
        exit 1
      fi
      popd > /dev/null
    fi
  fi

  # ══════════════════════════════════════════════════════════════════════════
  # Step 2: SQL/prod/ scripts — tables, columns, and constraints not in Drizzle
  # ══════════════════════════════════════════════════════════════════════════
  echo ""
  if [ "$SKIP_PROD" = true ]; then
    echo -e "${BLUE}[2/5] Production SQL scripts — SKIPPED (--skip-prod)${NC}"
    SKIP_COUNT=$((SKIP_COUNT + 1))
  else
    echo -e "${BLUE}[2/5] Running SQL/prod/ scripts (additional tables, columns)...${NC}"
    echo -e "  ${CYAN}Order: tables first, then alterations, then backfills, then seeds${NC}"

    PROD_TABLES=(
      "SQL/prod/create_enrollees_table.sql"
      "SQL/prod/create_mobile_refresh_tokens_table.sql"
      "SQL/prod/create_notification_templates_table.sql"
    )

    PROD_ALTERATIONS=(
      "SQL/prod/add_ai_config_thresholds.sql"
      "SQL/prod/add_variables_schema_column.sql"
      "SQL/prod/fix_notification_preferences_constraint.sql"
      "SQL/prod/drop_redundant_indexes.sql"
    )

    PROD_DATA=(
      "SQL/prod/backfill_enrollees_table.sql"
      "SQL/prod/seed_multilingual_templates.sql"
    )

    for f in "${PROD_TABLES[@]}"; do
      [ -f "$PROJECT_ROOT/$f" ] && run_sql_file "$PROJECT_ROOT/$f" "$(basename "$f" .sql)" || true
    done
    for f in "${PROD_ALTERATIONS[@]}"; do
      [ -f "$PROJECT_ROOT/$f" ] && run_sql_file "$PROJECT_ROOT/$f" "$(basename "$f" .sql)" || true
    done
    for f in "${PROD_DATA[@]}"; do
      [ -f "$PROJECT_ROOT/$f" ] && run_sql_file "$PROJECT_ROOT/$f" "$(basename "$f" .sql)" || true
    done
  fi

  # ══════════════════════════════════════════════════════════════════════════
  # Step 3: SQL/startup/ — views, triggers, functions (dependency order)
  # ══════════════════════════════════════════════════════════════════════════
  echo ""
  echo -e "${BLUE}[3/5] Running SQL/startup/ scripts (views, triggers, seeds)...${NC}"
  echo -e "  ${CYAN}Order: triggers → views → seeds → backfills → functions${NC}"

  STARTUP_TRIGGERS=(
    "SQL/startup/create_notification_preferences_trigger.sql"
    "SQL/startup/create_modified_date_triggers.sql"
    "SQL/startup/deploy_audit_triggers.sql"
    "SQL/startup/deploy_business_triggers.sql"
  )

  STARTUP_VIEWS=(
    "SQL/startup/create_monthly_compliance_view.sql"
  )

  STARTUP_SEEDS=(
    "SQL/startup/seed_admin_user.sql"
    "SQL/startup/seed_medicaid_exemptions.sql"
    "SQL/startup/seed_alert_rules.sql"
    "SQL/startup/seed_redetermination_config.sql"
    "SQL/startup/seed_redetermination_states.sql"
    "SQL/startup/seed_notification_templates.sql"
  )

  STARTUP_BACKFILLS=(
    "SQL/startup/backfill_notification_preferences.sql"
    "SQL/startup/backfill_template_variables.sql"
  )

  STARTUP_FUNCTIONS=(
    "SQL/startup/batch_create_redetermination_reviews.sql"
  )

  for f in "${STARTUP_TRIGGERS[@]}"; do
    [ -f "$PROJECT_ROOT/$f" ] && run_sql_file "$PROJECT_ROOT/$f" "$(basename "$f" .sql)" || true
  done
  for f in "${STARTUP_VIEWS[@]}"; do
    [ -f "$PROJECT_ROOT/$f" ] && run_sql_file "$PROJECT_ROOT/$f" "$(basename "$f" .sql)" || true
  done
  for f in "${STARTUP_SEEDS[@]}"; do
    [ -f "$PROJECT_ROOT/$f" ] && run_sql_file "$PROJECT_ROOT/$f" "$(basename "$f" .sql)" || true
  done
  for f in "${STARTUP_BACKFILLS[@]}"; do
    [ -f "$PROJECT_ROOT/$f" ] && run_sql_file "$PROJECT_ROOT/$f" "$(basename "$f" .sql)" || true
  done
  for f in "${STARTUP_FUNCTIONS[@]}"; do
    [ -f "$PROJECT_ROOT/$f" ] && run_sql_file "$PROJECT_ROOT/$f" "$(basename "$f" .sql)" || true
  done

else
  echo -e "${YELLOW}[1-3/5] Setup steps SKIPPED (--verify-only)${NC}"
fi

# ══════════════════════════════════════════════════════════════════════════
# Step 4: Verification
# ══════════════════════════════════════════════════════════════════════════
echo ""
echo -e "${BLUE}[4/5] Verifying database setup...${NC}"

if [ "$DRY_RUN" = true ]; then
  echo -e "  ${YELLOW}[DRY RUN]${NC} Would run verification queries"
else
  ERRORS=0

  # Count tables
  TABLE_COUNT=$(run_sql_query "SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'")
  VIEW_COUNT=$(run_sql_query "SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'VIEW'")
  echo -e "  Tables: ${TABLE_COUNT}, Views: ${VIEW_COUNT}"

  # Check for missing primary keys (notification_preferences uses composite unique instead of PK by design)
  KNOWN_NO_PK="notification_preferences"
  MISSING_PKS=$(run_sql_query "
    SELECT string_agg(t.table_name, ', ')
    FROM information_schema.tables t
    LEFT JOIN information_schema.table_constraints tc
      ON t.table_name = tc.table_name AND tc.constraint_type = 'PRIMARY KEY'
    WHERE t.table_schema = 'public'
      AND t.table_type = 'BASE TABLE'
      AND tc.constraint_name IS NULL
      AND t.table_name NOT IN ('${KNOWN_NO_PK}')
  ")
  if [ -n "$MISSING_PKS" ] && [ "$MISSING_PKS" != "" ]; then
    echo -e "  ${YELLOW}⚠ Tables missing primary keys: ${MISSING_PKS}${NC}"
    ERRORS=$((ERRORS + 1))
  else
    echo -e "  ${GREEN}✓${NC} All tables have primary keys (notification_preferences uses composite unique by design)"
  fi

  # Check for varchar ID columns using literal gen_random_uuid() (known prod bug)
  BAD_ID_COLS=$(run_sql_query "
    SELECT string_agg(table_name || '.' || column_name, ', ')
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND column_default = '''gen_random_uuid()''::character varying'
  ")
  if [ -n "$BAD_ID_COLS" ] && [ "$BAD_ID_COLS" != "" ]; then
    echo -e "  ${RED}✗ Broken ID columns (literal string default): ${BAD_ID_COLS}${NC}"
    ERRORS=$((ERRORS + 1))
  else
    echo -e "  ${GREEN}✓${NC} No broken varchar ID defaults found"
  fi

  # Count indexes
  INDEX_COUNT=$(run_sql_query "
    SELECT count(*) FROM pg_indexes WHERE schemaname = 'public'
  ")
  echo -e "  Indexes: ${INDEX_COUNT}"

  # Check critical triggers exist
  TRIGGER_COUNT=$(run_sql_query "
    SELECT count(*) FROM information_schema.triggers WHERE trigger_schema = 'public'
  ")
  echo -e "  Triggers: ${TRIGGER_COUNT}"

  # Check critical seed data
  EXEMPTION_COUNT=$(run_sql_query "SELECT count(*) FROM medicaid_exemptions" 2>/dev/null || echo "0")
  ALERT_RULE_COUNT=$(run_sql_query "SELECT count(*) FROM alert_rules" 2>/dev/null || echo "0")
  ADMIN_COUNT=$(run_sql_query "SELECT count(*) FROM users WHERE is_admin = true" 2>/dev/null || echo "0")
  TEMPLATE_COUNT=$(run_sql_query "SELECT count(*) FROM notification_templates" 2>/dev/null || echo "0")

  echo -e "  Seed data:"
  echo -e "    Exemptions: ${EXEMPTION_COUNT}, Alert Rules: ${ALERT_RULE_COUNT}"
  echo -e "    Admin Users: ${ADMIN_COUNT}, Templates: ${TEMPLATE_COUNT}"

  [ "$EXEMPTION_COUNT" -eq 0 ] && echo -e "  ${YELLOW}⚠ No exemptions seeded${NC}" && ERRORS=$((ERRORS + 1))
  [ "$ALERT_RULE_COUNT" -eq 0 ] && echo -e "  ${YELLOW}⚠ No alert rules seeded${NC}" && ERRORS=$((ERRORS + 1))
  [ "$ADMIN_COUNT" -eq 0 ] && echo -e "  ${YELLOW}⚠ No admin user created${NC}" && ERRORS=$((ERRORS + 1))

  # Check monthly_compliance_history view exists
  VIEW_EXISTS=$(run_sql_query "SELECT count(*) FROM information_schema.views WHERE table_schema = 'public' AND table_name = 'monthly_compliance_history'")
  if [ "$VIEW_EXISTS" = "1" ]; then
    echo -e "  ${GREEN}✓${NC} monthly_compliance_history view exists"
  else
    echo -e "  ${RED}✗${NC} monthly_compliance_history view is MISSING"
    ERRORS=$((ERRORS + 1))
  fi
fi

# ══════════════════════════════════════════════════════════════════════════
# Step 5: Summary
# ══════════════════════════════════════════════════════════════════════════
echo ""
echo -e "${CYAN}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${NC}"
if [ "$DRY_RUN" = true ]; then
  echo -e "${CYAN}  DRY RUN COMPLETE — no changes were made${NC}"
elif [ "$VERIFY_ONLY" = true ]; then
  echo -e "${CYAN}  VERIFICATION COMPLETE${NC}"
  if [ "${ERRORS:-0}" -gt 0 ]; then
    echo -e "  ${YELLOW}${ERRORS} issue(s) found — review above${NC}"
  else
    echo -e "  ${GREEN}All checks passed${NC}"
  fi
else
  echo -e "${CYAN}  SETUP COMPLETE${NC}"
  echo -e "  Passed: ${GREEN}${PASS_COUNT}${NC}  Failed: ${RED}${FAIL_COUNT}${NC}  Skipped: ${YELLOW}${SKIP_COUNT}${NC}"
  if [ "$FAIL_COUNT" -gt 0 ]; then
    echo -e "  ${YELLOW}Some scripts failed — review output above${NC}"
    echo -e "  ${YELLOW}You can re-run individual scripts with --verbose for details${NC}"
  fi
  if [ "${ERRORS:-0}" -gt 0 ]; then
    echo -e "  ${YELLOW}${ERRORS} verification issue(s) — review above${NC}"
  else
    echo -e "  ${GREEN}All verification checks passed${NC}"
  fi
fi
echo -e "${CYAN}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${NC}"
echo ""

if [ "${FAIL_COUNT:-0}" -gt 0 ] || [ "${ERRORS:-0}" -gt 0 ]; then
  exit 1
fi
exit 0
