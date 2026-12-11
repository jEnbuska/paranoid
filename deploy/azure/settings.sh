#!/usr/bin/env bash
# Checks the Azure deploy's inputs and every setting it passes on, and
# passes them to the later steps of the job through GITHUB_ENV.
# deploy-azure.yml sets each one from the workflow input, then the variable,
# then the default (see docs/deploy/azure.md).
#
# shared_settings (deploy/ci/shared-settings.sh) checks and passes on the
# inputs, the shared limits and RUN_ID. This checks Azure's own settings and
# passes them on with to_env, the only way into GITHUB_ENV.
#
# The deploy preflight has checked the variables already, with the rules in
# deploy/azure/requirements.json. They're checked here again, on purpose
# (#141): each value this passes on reaches the server's user data, its
# tags or the Azure commands, which hold only values the deploy's own
# scripts have checked. An input never passes through the preflight at all.
set -euo pipefail

here=$(dirname "$0")
# shellcheck source=deploy/ci/shared-settings.sh
. "$here/../ci/shared-settings.sh"

shared_settings
[[ $REGION =~ ^[a-z][a-z0-9]{2,30}$ ]] ||
  fail "AZURE_REGION must be an Azure region such as swedencentral or germanywestcentral, not '$REGION'."
[[ $RESOURCE_GROUP =~ ^[A-Za-z0-9_()-]{1,90}$ ]] ||
  fail "AZURE_RESOURCE_GROUP must be the resource group from step 4 of docs/deploy/azure.md, such as paranoid, not '$RESOURCE_GROUP'."
[[ $VM_SIZE =~ ^Standard_[A-Za-z0-9_]{1,40}$ ]] ||
  fail "AZURE_VM_SIZE must be a VM size such as Standard_B2ats_v2, not '$VM_SIZE'."
[[ $IMAGE =~ ^[A-Za-z0-9._-]+:[A-Za-z0-9._-]+:[A-Za-z0-9._-]+:[A-Za-z0-9._-]+$ ]] ||
  fail "AZURE_IMAGE must be an image URN, publisher:offer:sku:version, of Debian with cloud-init, such as Debian:debian-13:13-gen2:latest, not '$IMAGE'."

to_env REGION "$REGION"
to_env RESOURCE_GROUP "$RESOURCE_GROUP"
to_env VM_SIZE "$VM_SIZE"
to_env IMAGE "$IMAGE"
settings_line "region: $REGION, resource group: $RESOURCE_GROUP, size: $VM_SIZE, image: $IMAGE"
