#!/usr/bin/env bash
# Checks the deploy settings and passes them to the later steps of the job
# through GITHUB_ENV. deploy-upcloud.yml sets each one from the workflow input, then
# the variable, then the default (see docs/deploy/upcloud.md). The shared
# ones are checked by deploy/ci/shared-settings.sh.
#
# Only checked values reach GITHUB_ENV and the server's user data, so an input
# can't add lines or commands to either.
set -euo pipefail

here=$(dirname "$0")
# shellcheck source=deploy/ci/shared-settings.sh
. "$here/../ci/shared-settings.sh"

shared_settings
[[ $ZONE =~ ^[a-z]{2}-[a-z]{3}[0-9]{1,2}$ ]] ||
  fail "UPCLOUD_ZONE must be an UpCloud zone such as fi-hel1 or de-fra1, not '$ZONE'."
[[ $PLAN =~ ^[A-Za-z0-9-]{1,40}$ ]] ||
  fail "UPCLOUD_PLAN must be an UpCloud plan name such as $DEFAULT_PLAN, not '$PLAN'."
[[ $TEMPLATE =~ ^[A-Za-z0-9][A-Za-z0-9\ ./()_-]{0,99}$ ]] ||
  fail "UPCLOUD_TEMPLATE must be the title of an UpCloud Debian template with cloud-init, such as Debian GNU/Linux 13 (Trixie), not '$TEMPLATE'."

to_env ZONE "$ZONE"
to_env PLAN "$PLAN"
to_env TEMPLATE "$TEMPLATE"
settings_line "zone: $ZONE, plan: $PLAN, template: $TEMPLATE"
