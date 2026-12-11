#!/usr/bin/env bash
# Checks the settings of stop-aws.yml and cleanup-aws.yml: the cleanup role
# they sign in as, the aws-cleanup environment's AWS_ROLE_ARN, and the region
# they look in. The deploy preflight checks what GitHub holds first, and this
# checks the format of what the job uses, once, before any step uses it
# (#141).
set -euo pipefail

here=$(dirname "$0")
# fail, as every deploy script reports an error
# shellcheck source=deploy/ci/shared-settings.sh
. "$here/../ci/shared-settings.sh"

[[ $ROLE_ARN =~ ^arn:aws:iam::[0-9]{12}:role/paranoid-cleanup$ ]] ||
  fail "The aws-cleanup environment's AWS_ROLE_ARN isn't the paranoid-cleanup role's ARN. See \"Connect your fork to AWS\" in docs/deploy/aws.md."
jq -e --arg r "$REGION" '.regions | has($r)' "$here/prices.json" >/dev/null ||
  fail "AWS_REGION must be one of $(jq -r '.regions | keys | join(", ")' "$here/prices.json"), not '$REGION'."
echo "Region: $REGION"
