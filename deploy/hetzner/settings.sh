#!/usr/bin/env bash
# Checks the deploy settings and passes them to the later steps of the job
# through GITHUB_ENV. deploy-hetzner.yml sets each one from the workflow input,
# then the variable, then the default (see docs/deploy/hetzner.md). The
# shared ones are checked by deploy/ci/shared-settings.sh.
#
# Only checked values reach GITHUB_ENV and the server's user data, so an input
# can't add lines or commands to either.
set -euo pipefail

here=$(dirname "$0")
# shellcheck source=deploy/ci/shared-settings.sh
. "$here/../ci/shared-settings.sh"

# At 50 Mbit/s, MAX_EGRESS_MBIT's highest, a month of nonstop outbound
# traffic is about 16 TB, still under the 20 TB Hetzner includes in the EU.
shared_settings
[[ $LOCATION =~ ^[a-z0-9-]{1,20}$ ]] ||
  fail "HCLOUD_LOCATION must be a Hetzner location name such as nbg1, not '$LOCATION'."
[[ $SERVER_TYPES =~ ^[a-z0-9]{1,20}(,[a-z0-9]{1,20}){0,9}$ ]] ||
  fail "HCLOUD_SERVER_TYPES must be server type names separated by commas, such as cx23,cax11, not '$SERVER_TYPES'."

to_env LOCATION "$LOCATION"
to_env SERVER_TYPES "$SERVER_TYPES"
settings_line "location: $LOCATION, server types: $SERVER_TYPES"
