#!/usr/bin/env bash
# Writes a deploy's summary to GITHUB_STEP_SUMMARY, the same for every
# provider ("The same deploy on every provider" in docs/deploy/README.md):
#
#   bash deploy/ci/write-summary.sh --url <url> --size <size> \
#     --region <region> --stop <workflow name> [--extra <line>]...
#
# - --size and --region: the provider's own words for them, as the deploy
#   used them, such as cx23 and nbg1
# - --stop: the name of the provider's stop workflow, such as "Stop Hetzner"
# - --extra: a line of the provider's own after the others. Repeat it for
#   more.
#
# It reads no `vars` or `secrets`, and the provider's workflow passes every
# value in. Each is checked before it's written: the summary is Markdown
# that anyone who can read the fork's runs sees, so nothing in it can add a
# line, a link or HTML.
set -euo pipefail

fail() {
  echo "::error::$1"
  exit 1
}

usage() {
  echo "Usage: $0 --url <url> --size <size> --region <region> --stop <workflow name> [--extra <line>]..." >&2
  exit 2
}

url='' size='' region='' stop=''
extras=()
while (($# > 0)); do
  (($# >= 2)) || usage
  case $1 in
    --url) url=$2 ;;
    --size) size=$2 ;;
    --region) region=$2 ;;
    --stop) stop=$2 ;;
    --extra) extras+=("$2") ;;
    *) usage ;;
  esac
  shift 2
done

[[ $url =~ ^https://[a-z0-9]([a-z0-9.-]{0,251}[a-z0-9])?/?$ ]] ||
  fail "The URL isn't an https:// address of a host: '$url'"
[[ $size =~ ^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$ ]] ||
  fail "The size isn't a server size: '$size'"
[[ $region =~ ^[a-z0-9][a-z0-9-]{0,63}$ ]] ||
  fail "The region isn't a region: '$region'"
# In a variable, since a space in a pattern written out would end it
stop_name='^Stop [A-Za-z][A-Za-z ]{0,39}$'
[[ $stop =~ $stop_name ]] ||
  fail "The stop workflow's name isn't 'Stop <Provider>': '$stop'"

# A sentence the provider wrote: one line of plain text, with no Markdown
# link, image or HTML. In a variable, so bash reads it the same in every
# version.
plain="^[A-Za-z0-9 .,'\$:()-]+\$"
for extra in ${extras[@]+"${extras[@]}"}; do
  if ! [[ $extra =~ $plain ]] || ((${#extra} > 400)); then
    fail "Each --extra line must be one line of plain text, up to 400 characters: letters, digits, spaces and . , ' \$ : ( ) -"
  fi
done

{
  echo "## Paranoid is running"
  echo
  echo "**<$url>**"
  echo
  echo "- Size: $size, in $region. It runs until the next deploy replaces it, or $stop deletes it."
  for extra in ${extras[@]+"${extras[@]}"}; do
    echo "- $extra"
  done
} >>"$GITHUB_STEP_SUMMARY"
