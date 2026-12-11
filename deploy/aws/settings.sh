#!/usr/bin/env bash
# Checks the deploy's settings and passes them to the later steps of the job
# through GITHUB_ENV, so they read only checked values.
#
# deploy/ci/shared-settings.sh checks the shared ones: the two inputs, which
# override MAX_INVITES and LIFETIME_MINUTES, MAX_EGRESS_MBIT,
# MAX_DEPLOY_COST_USD and the run ID. This checks AWS's own: the region and
# instance type, against prices.json, and the deploy role.
#
# The deploy preflight checks the variables first (deploy/aws/requirements.json).
# Every value the deploy uses has its format checked here again, or in
# create-server.sh where it's used (#141), so a change to one check can't let
# a bad value through. Only whether a value is set at all is left to the
# preflight.
set -euo pipefail

here=$(dirname "$0")
# shellcheck source=deploy/ci/shared-settings.sh
. "$here/../ci/shared-settings.sh"

shared_settings

# Only the regions and instance types in prices.json, so the cost check always
# has a price. The deploy role allows only those instance types too.
regions=$(jq -r '.regions | keys | join(", ")' "$here/prices.json")
jq -e --arg r "$REGION" '.regions | has($r)' "$here/prices.json" >/dev/null ||
  fail "AWS_REGION must be one of $regions, not '$REGION'. Another region needs its prices in deploy/aws/prices.json."
types=$(jq -r --arg r "$REGION" '.regions[$r].servers | keys | join(", ")' "$here/prices.json")
jq -e --arg r "$REGION" --arg t "$INSTANCE_TYPE" '.regions[$r].servers | has($t)' "$here/prices.json" >/dev/null ||
  fail "AWS_INSTANCE_TYPE must be one of $types, not '$INSTANCE_TYPE'."
[[ $ROLE_ARN =~ ^arn:aws:iam::[0-9]{12}:role/paranoid-deploy$ ]] ||
  fail "The aws environment's AWS_ROLE_ARN isn't the deploy role. Run deploy/aws/bootstrap.sh and set the variables it prints (docs/deploy/aws.md)."

to_env REGION "$REGION"
to_env INSTANCE_TYPE "$INSTANCE_TYPE"
settings_line "region: $REGION, instance type: $INSTANCE_TYPE"
