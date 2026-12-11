#!/usr/bin/env bash
# The step of .github/actions/start-cleanup-on-main, which every provider's
# scheduled cleanup runs, with the inputs in its environment. Starts
# WORKFLOW on main, unless
# REPO has no <PROVIDER>-cleanup environment or WORKFLOW isn't on main yet.
# deploy-<provider>.yml and cleanup-<provider>.yml reach main together, so
# then nothing can have been deployed from main. Any other error reading them
# fails the run, so a cleanup that can't start shows.
#
# A repository whose <PROVIDER>-cleanup environment allows the staging branch
# (Paranoid's own, which tests deploys there before releasing them) may have
# deployed from staging before WORKFLOW reached main. Then it starts WORKFLOW
# on staging instead. Once WORKFLOW is on main, main's run deletes staging's
# servers too: they're on the same account, and cleanup finds servers by
# their labels, not by branch.
#
# gh reads GH_TOKEN from the environment.
set -euo pipefail

[[ $PROVIDER =~ ^[a-z0-9]+(-[a-z0-9]+)*$ ]] || {
  echo "::error::The provider must be a name such as upcloud, not '$PROVIDER'."
  exit 1
}
[[ $WORKFLOW == "cleanup-$PROVIDER.yml" ]] || {
  echo "::error::The workflow must be cleanup-$PROVIDER.yml, not '$WORKFLOW'."
  exit 1
}
[[ $REPO =~ ^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$ ]] || {
  echo "::error::Unexpected repository name: $REPO"
  exit 1
}

# missing <API path>: whether it's 404. Exits on any other error.
missing() {
  local error
  if error=$(gh api "$1" --silent 2>&1); then
    return 1
  fi
  if [[ $error == *"HTTP 404"* ]]; then
    return 0
  fi
  echo "::error::$error"
  exit 1
}

# allows_staging: whether the cleanup environment may be used from the
# staging branch. Without custom branch rules there's no list (404), and an
# environment open to every branch doesn't count: the preflight fails it.
allows_staging() {
  local names
  if ! names=$(gh api "repos/$REPO/environments/$PROVIDER-cleanup/deployment-branch-policies?per_page=100" \
    --jq '.branch_policies[] | select(.type != "tag") | .name' 2>&1); then
    if [[ $names == *"HTTP 404"* ]]; then
      return 1
    fi
    echo "::error::$names"
    exit 1
  fi
  grep -qx staging <<<"$names"
}

guide="docs/deploy/$PROVIDER.md"
if missing "repos/$REPO/environments/$PROVIDER-cleanup"; then
  echo "There's no $PROVIDER-cleanup environment, so there's nothing to clean up with. See $guide."
elif ! missing "repos/$REPO/contents/.github/workflows/$WORKFLOW?ref=main"; then
  gh workflow run "$WORKFLOW" --repo "$REPO" --ref main
  echo "Started the cleanup on main."
elif allows_staging && ! missing "repos/$REPO/contents/.github/workflows/$WORKFLOW?ref=staging"; then
  gh workflow run "$WORKFLOW" --repo "$REPO" --ref staging
  echo "$WORKFLOW isn't on main yet, but it's on staging, which $PROVIDER-cleanup allows. Started the cleanup on staging."
else
  echo "$WORKFLOW isn't on main yet, and neither is deploy-$PROVIDER.yml, so there's nothing to clean up."
fi
