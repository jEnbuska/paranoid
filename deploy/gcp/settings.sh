#!/usr/bin/env bash
# Checks the Google Cloud deploy's settings and passes them to the later
# steps of the job through GITHUB_ENV. Only deploy-gcp.yml runs it: stop and
# cleanup create nothing, and take the two values they need straight from
# the variables. See docs/deploy/gcp.md.
#
# The deploy preflight (.github/actions/deploy-preflight, with
# deploy/gcp/requirements.json) checked the variables in the step before.
# Every value that reaches the VM, in its metadata, its labels or the flags
# that create it, is checked here again anyway, before it's written (#141):
# the invites, lifetime and outbound limit, the region and zone, and the
# run's ID. So are the inputs, which win over the variables the preflight
# saw, and what no pattern can say: that the zone is in the region and that
# deploy/gcp/prices.json has prices for it. So are the project and bucket,
# which go into every gcloud command, and the cost limits, which go into the
# cost check's and the ledger's command lines. Nothing the preflight checks
# is left to it alone.
#
# The shared values (invites, lifetime, outbound limit, cost limit and run
# ID) are checked and passed on by shared_settings in
# deploy/ci/shared-settings.sh, with the rules in deploy/requirements.json;
# Google Cloud's own are checked below. Only checked values reach
# GITHUB_ENV and the VM, through to_env, so an input can't add lines or
# commands to either.
set -euo pipefail

here=$(dirname "$0")
# shellcheck source=deploy/ci/shared-settings.sh
. "$here/../ci/shared-settings.sh"

# The invites, lifetime, outbound limit, cost limit and run ID, into the VM's
# metadata, labels, --max-run-duration and the cost check's command line
shared_settings

guide="See docs/deploy/gcp.md."
[[ $GCP_PROJECT =~ ^[a-z][a-z0-9-]{4,28}[a-z0-9]$ ]] ||
  fail "GCP_PROJECT must be a Google Cloud project ID, not '$GCP_PROJECT'. $guide"
[[ $GCP_BUCKET =~ ^[a-z0-9][a-z0-9_-]{1,61}[a-z0-9]$ ]] ||
  fail "GCP_BUCKET must be the ledger bucket from the guide's one-time setup, not '$GCP_BUCKET'. $guide"
[[ $GCP_REGION =~ ^[a-z]+-[a-z]+[0-9]{1,2}$ ]] ||
  fail "GCP_REGION must be a Google Cloud region such as europe-north1, not '$GCP_REGION'. $guide"
[[ $GCP_ZONE =~ ^$GCP_REGION-[a-z]$ ]] ||
  fail "GCP_ZONE must be a zone in GCP_REGION ($GCP_REGION), such as $GCP_REGION-a, not '$GCP_ZONE'. $guide"
# Into the ledger's command line
amount GCP_MONTHLY_BUDGET_USD "$GCP_MONTHLY_BUDGET_USD"
[[ $RUN_ATTEMPT =~ ^[0-9]{1,6}$ ]] || fail "The run attempt isn't a number: '$RUN_ATTEMPT'."

to_env GCP_PROJECT "$GCP_PROJECT"
to_env GCP_REGION "$GCP_REGION"
to_env GCP_ZONE "$GCP_ZONE"
to_env GCP_BUCKET "$GCP_BUCKET"
# gcloud's project, so no command needs --project
to_env CLOUDSDK_CORE_PROJECT "$GCP_PROJECT"
to_env CLOUDSDK_CORE_DISABLE_PROMPTS 1
to_env GCP_MONTHLY_BUDGET_USD "$GCP_MONTHLY_BUDGET_USD"
# The deployment's ID in the ledger, its VM's name and labels. A re-run
# gets a new attempt number, so a new VM and reservation.
to_env DEPLOYMENT "$RUN_ID-$((10#$RUN_ATTEMPT))"
# The month its cost counts in, in UTC
to_env MONTH "$(date -u +%Y-%m)"

# The boot disk's size in GiB, from the prices, so the VM gets exactly the
# disk the spending limit counts. It also checks the region has prices.
disk_gib=$(jq -er --arg region "$GCP_REGION" \
  '.regions[$region].items[] | select(.name == "disk") | .gib' \
  "$here/prices.json" 2>/dev/null) ||
  fail "deploy/gcp/prices.json has no prices for $GCP_REGION, so its cost can't be limited. $guide"
[[ $disk_gib =~ ^[1-9][0-9]{0,3}$ ]] || fail "The disk size in deploy/gcp/prices.json isn't a whole number of GiB. $guide"
to_env DISK_GIB "$disk_gib"
settings_line "per month: \$$GCP_MONTHLY_BUDGET_USD, zone: $GCP_ZONE"
