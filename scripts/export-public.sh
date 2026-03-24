#!/usr/bin/env bash
#
# Creates a safe public release artifact using git archive.
# Only tracked (committed) files are included — .env, REPLIT_EXPORT.env,
# batch-load-data/, node_modules, and any untracked/ignored files are excluded.
#
# Usage:
#   bash scripts/export-public.sh
#
# Output:
#   medicaidkeeper-public.zip in the repo root

set -euo pipefail

OUTPUT="medicaidkeeper-public.zip"

if ! git rev-parse --is-inside-work-tree > /dev/null 2>&1; then
  echo "Error: not inside a git repository."
  exit 1
fi

git archive --format=zip --output="$OUTPUT" HEAD

echo "Public release artifact created: $OUTPUT"
echo "Verify contents with: unzip -l $OUTPUT | head -50"
