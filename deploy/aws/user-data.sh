#!/usr/bin/env bash
# Writes an EC2 instance's user data to stdout: deploy/server/cloud-init.yaml
# with its ${...} values filled in, then public-host.yaml, as the two parts of
# a MIME multipart message, which cloud-init reads part by part.
#
# Reads REPOSITORY, COMMIT, MAX_INVITES, LIFETIME_MINUTES and MAX_EGRESS_MBIT,
# which come checked, once (#141): the last three from settings.sh, through
# GITHUB_ENV, and REPOSITORY and COMMIT from create-server.sh, which runs
# this. PARANOID_HOST is left empty: the instance's public address isn't known
# yet, and public-host.yaml fills it in on the instance.
set -euo pipefail

here=$(dirname "$0")
boundary="==paranoid-user-data=="

PARANOID_HOST=
export REPOSITORY COMMIT MAX_INVITES LIFETIME_MINUTES MAX_EGRESS_MBIT PARANOID_HOST
# shellcheck disable=SC2016 # envsubst gets the names, not their values
main=$(envsubst '$REPOSITORY $COMMIT $MAX_INVITES $LIFETIME_MINUTES $MAX_EGRESS_MBIT $PARANOID_HOST' \
  <"$here/../server/cloud-init.yaml")
unfilled='\$\{[A-Z_][A-Z0-9_]*\}'
if [[ $main =~ $unfilled ]]; then
  echo "deploy/server/cloud-init.yaml has a \${...} value that user-data.sh doesn't fill in" >&2
  exit 1
fi
host=$(cat "$here/public-host.yaml")

if [[ $main$host == *"$boundary"* ]]; then
  echo "The user data contains its own MIME boundary" >&2
  exit 1
fi

# part <file name> <content>
part() {
  printf -- '--%s\n' "$boundary"
  printf 'Content-Type: text/cloud-config; charset="us-ascii"\n'
  printf 'MIME-Version: 1.0\n'
  printf 'Content-Transfer-Encoding: 7bit\n'
  printf 'Content-Disposition: attachment; filename="%s"\n\n' "$1"
  printf '%s\n' "$2"
}

printf 'Content-Type: multipart/mixed; boundary="%s"\nMIME-Version: 1.0\n\n' "$boundary"
part cloud-init.yaml "$main"
part public-host.yaml "$host"
printf -- '--%s--\n' "$boundary"
