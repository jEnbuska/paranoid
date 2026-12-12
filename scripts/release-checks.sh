#!/usr/bin/env bash
# Checks that SOURCE can be fast-forwarded into TARGET, for the workflows
# that share fast-forward.yml: Promote to staging (promote.yml, dev into
# staging) and Release (release.yml, staging into main). Only those two pairs
# are accepted.
#   1. there's an open PR from SOURCE into TARGET, the promote or release PR,
#      and it isn't a draft;
#   2. its head is the current SOURCE commit, and the commit this run expects
#      (EXPECTED_SHA, if set);
#   3. every required check in the TARGET ruleset has passed on that commit,
#      in the PR's own runs;
#   4. CodeQL passed on that commit, in the PR, with no open alert at High or
#      above, or error;
#   5. TARGET is an ancestor of that commit, so pushing it is a fast-forward.
# It stops at the first check that fails and says which one. On success it
# writes `sha`, `pr`, `pr_url` and `commits` (the subjects since TARGET, one
# per line) to $GITHUB_OUTPUT when that's set. It only reads, with gh and
# GH_TOKEN, which needs security-events: read for check 4.
set -euo pipefail

repo="${GITHUB_REPOSITORY:?is not set}"
source="${SOURCE:?is not set}"
target="${TARGET:?is not set}"
expected="${EXPECTED_SHA:-}"

case "$source:$target" in
  dev:staging) kind=promote title=Promote not_done="Not promoted" ;;
  staging:main) kind=release title=Release not_done="Not released" ;;
  *)
    echo "::error::Only dev into staging and staging into main are fast-forwarded, not $source into $target."
    exit 1
    ;;
esac

fail() {
  echo "::error::$1"
  if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then
    printf '## %s\n\n%s\n' "$not_done" "$1" >>"$GITHUB_STEP_SUMMARY"
  fi
  exit 1
}

# 1. The promote or release PR. GitHub allows one open PR per head and base,
# but a fork can have a branch named dev or staging too, so only this
# repository's branch counts.
prs=$(gh pr list --repo "$repo" --base "$target" --head "$source" --state open \
  --json number,url,headRefOid,isDraft,isCrossRepository \
  --jq '[.[] | select(.isCrossRepository | not)]')
if [ "$(jq length <<<"$prs")" = 0 ]; then
  fail "Check 1 failed: there's no open PR from $source into $target. Open the $kind PR first: gh pr create --base $target --head $source --title \"$title $(date -u +%F)\""
fi
pr=$(jq -r '.[0].number' <<<"$prs")
pr_url=$(jq -r '.[0].url' <<<"$prs")
head=$(jq -r '.[0].headRefOid' <<<"$prs")
if [ "$(jq -r '.[0].isDraft' <<<"$prs")" = true ]; then
  fail "Check 1 failed: the $kind PR $pr_url is a draft. Mark it ready once its checks pass."
fi
echo "Check 1 passed: the $kind PR is $pr_url, at $head."

# 2. Nothing landed on the source branch after the PR's checks ran.
at=$(gh api "repos/$repo/branches/$source" --jq .commit.sha)
if [ "$at" != "$head" ]; then
  fail "Check 2 failed: $source is at $at, but the $kind PR $pr_url is at $head. Wait until the PR shows $source's latest commit and its checks have passed on it, then run the $kind again."
fi
if [ -n "$expected" ] && [ "$expected" != "$at" ]; then
  fail "Check 2 failed: this run checked $expected, but $source is now at $at: something landed on $source during the run. Wait for the $kind PR's checks on $at, then run the $kind again."
fi
echo "Check 2 passed: $source is at $at, the $kind PR's head."

# 3. The target ruleset's required checks, in the PR's own runs. The same
# commit also has runs from the push to the source branch, which don't audit
# the whole tree, so those don't count.
required=$(gh api "repos/$repo/rules/branches/$target" \
  --jq '[.[] | select(.type == "required_status_checks") | .parameters.required_status_checks[].context] | unique')
if [ "$(jq length <<<"$required")" = 0 ]; then
  fail "Check 3 failed: the $target ruleset requires no checks, so there's nothing to confirm the $kind with."
fi
# gh pr checks exits with 1 when a check failed and 8 when one is pending, and
# still prints them.
status=0
checks=$(gh pr checks "$pr" --repo "$repo" --json name,bucket,state,event,link) || status=$?
if [ "$status" != 0 ] && [ "$status" != 1 ] && [ "$status" != 8 ]; then
  fail "Check 3 failed: couldn't read the checks of the $kind PR $pr_url (gh exited with $status)."
fi
while IFS= read -r name; do
  runs=$(jq --arg name "$name" \
    '[.[] | select(.name == $name and (.event == "pull_request" or .event == "pull_request_target"))]' \
    <<<"$checks")
  if [ "$(jq length <<<"$runs")" = 0 ]; then
    fail "Check 3 failed: the required check \"$name\" hasn't run on the $kind PR $pr_url."
  fi
  # A skipped required check counts as passing, as it does for GitHub.
  bad=$(jq -r '[.[] | select(.bucket != "pass" and .bucket != "skipping")][0] // empty | "\(.state) \(.link)"' <<<"$runs")
  if [ -n "$bad" ]; then
    fail "Check 3 failed: the required check \"$name\" isn't passing on the $kind PR: ${bad}"
  fi
  echo "  \"$name\" passed."
done < <(jq -r '.[]' <<<"$required")
echo "Check 3 passed: every required check in the $target ruleset passed on $head."

# 4. CodeQL, with the thresholds of the rulesets' "Require code scanning
# results" rule. GitHub's docs say that rule blocks merging a PR, not a push,
# and this pushes, so it's checked here. The CodeQL check is GitHub
# Advanced Security's, not a workflow's, so check 3 doesn't see it. It runs
# only on PRs, and briefly shows as skipped while the analyses run, so only a
# completed success counts.
codeql=$(gh api "repos/$repo/commits/$head/check-runs?check_name=CodeQL&filter=latest" \
  --jq '[.check_runs[] | select(.app.slug == "github-advanced-security")]')
if [ "$(jq length <<<"$codeql")" = 0 ]; then
  fail "Check 4 failed: the CodeQL check hasn't run on the $kind PR $pr_url at $head. Wait for it, then run the $kind again."
fi
bad=$(jq -r '[.[] | select(.status != "completed" or .conclusion != "success")][0] // empty | "\(.conclusion // .status) \(.html_url)"' <<<"$codeql")
if [ -n "$bad" ]; then
  fail "Check 4 failed: the CodeQL check isn't passing on the $kind PR: ${bad}"
fi
# The alerts list is empty for a ref that was never analysed, so first confirm
# that CodeQL analysed this exact commit in the PR.
ref="refs/pull/$pr/head"
analyses=$(gh api "repos/$repo/code-scanning/analyses?ref=$ref&sha=$head&tool_name=CodeQL&per_page=100") ||
  fail "Check 4 failed: couldn't read the code scanning analyses of $ref. The job's token needs security-events: read."
if [ "$(jq length <<<"$analyses")" = 0 ]; then
  fail "Check 4 failed: CodeQL has no analysis of $head in the $kind PR $pr_url. Wait for it, then run the $kind again."
fi
errored=$(jq -r '[.[] | select(.error != "")][0] // empty | "\(.category): \(.error)"' <<<"$analyses")
if [ -n "$errored" ]; then
  fail "Check 4 failed: a CodeQL analysis of $head failed: $errored"
fi
alerts=$(gh api --paginate "repos/$repo/code-scanning/alerts?ref=$ref&state=open&tool_name=CodeQL&per_page=100" \
  --jq '.[] | select(.rule.security_severity_level == "critical" or .rule.security_severity_level == "high" or .rule.severity == "error") | "\(.html_url) (\(.rule.security_severity_level // .rule.severity))"') ||
  fail "Check 4 failed: couldn't read the code scanning alerts of $ref. The job's token needs security-events: read."
if [ -n "$alerts" ]; then
  fail "Check 4 failed: the $kind PR $pr_url has open CodeQL alerts at High or above, or error. Fix them in dev first: $(tr '\n' ' ' <<<"$alerts")"
fi
echo "Check 4 passed: CodeQL passed on $head, with no open alert at High or above, or error."

# 5. A fast-forward: the target is an ancestor of the commit, which is ahead
# of it.
compare=$(gh api "repos/$repo/compare/$target...$head")
case "$(jq -r .status <<<"$compare")" in
  ahead) ;;
  identical) fail "Check 5 failed: $target is already at $head, so there's nothing to $kind." ;;
  *) fail "Check 5 failed: $target isn't an ancestor of $head, so pushing it wouldn't be a fast-forward. $target has commits that $source doesn't: see CONTRIBUTING.md's \"Releases\"." ;;
esac
echo "Check 5 passed: $target is $(jq -r .ahead_by <<<"$compare") commits behind $head, and none ahead."

if [ -n "${GITHUB_OUTPUT:-}" ]; then
  {
    echo "sha=$head"
    echo "pr=$pr"
    echo "pr_url=$pr_url"
    echo "commits<<END_OF_COMMITS"
    jq -r '.commits[].commit.message | split("\n")[0]' <<<"$compare"
    echo "END_OF_COMMITS"
  } >>"$GITHUB_OUTPUT"
fi
