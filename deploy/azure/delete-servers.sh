#!/usr/bin/env bash
# Deletes Paranoid VMs on Azure, with their disks, NICs and public IPs. The
# az CLI is signed in as paranoid-deployer or paranoid-cleaner, and
# RESOURCE_GROUP is the resource group from step 4 of docs/deploy/azure.md.
#
# Usage:
#   delete-servers.sh all          every VM, running or not
#   delete-servers.sh finished     VMs that are stopped or past their expiry
#   delete-servers.sh run <id>     the VM of one deploy run
#
# A Paranoid VM is one tagged app=paranoid, named paranoid-<run id>. Its
# parts are <name>-disk, <name>-nic and <name>-ip, tagged the same way. A VM
# powered off from inside is "stopped" but still allocated, and Azure bills it
# like a running one until it's deallocated or deleted, so deleting it is
# what stops the cost. Every mode also deletes parts left without a VM: of
# that run only for `run`, and only once they've expired for `finished`.
#
# `finished` runs in cleanup-azure.yml, which has a concurrency group of its
# own, so it can run while a deploy is creating its VM, and while Stop Azure
# deletes. So it never touches a deploy's new VM or parts: a VM counts as
# stopped only once Azure has finished creating it, and parts without a VM
# only once their expires tag has passed. A delete that fails because the
# resource is already gone, or going, counts as done.
set -euo pipefail

here=$(dirname "$0")
# shellcheck source=deploy/ci/delete-mode.sh
. "$here/../ci/delete-mode.sh"
# For its fail, which escapes a value in the message
# shellcheck source=deploy/ci/shared-settings.sh
. "$here/../ci/shared-settings.sh"
delete_mode '[0-9]+' "$@"
# Stop and cleanup pass it straight from the variable, so it's checked here
[[ $RESOURCE_GROUP =~ ^[A-Za-z0-9_()-]{1,90}$ ]] ||
  fail "AZURE_RESOURCE_GROUP must be the resource group from step 4 of docs/deploy/azure.md, such as paranoid, not '$RESOURCE_GROUP'."
rg=$RESOURCE_GROUP
now=$(date +%s)

# expired <expires>: whether that time, in Unix seconds, has passed. No
# expiry, or one that isn't a number, counts as expired.
expired() {
  ! [[ $1 =~ ^[0-9]{1,12}$ ]] || ((10#$1 <= now))
}

# when <expires>: that time for the log, in UTC
when() {
  if [[ $1 =~ ^[0-9]{1,12}$ ]]; then
    date -u -d "@$1" '+%Y-%m-%d %H:%M UTC'
  else
    echo never
  fi
}

# gone <command...>: deletes with the command, or waits up to 5 minutes for
# the resource to be gone if the delete fails, for example because another
# run is deleting it
gone() {
  local id=$1 _
  shift
  "$@" -o none && return 0
  for _ in $(seq 30); do
    az resource show --ids "$id" -o none 2>/dev/null || return 0
    sleep 10
  done
  echo "::error::Couldn't delete $id"
  return 1
}

# One line per Paranoid VM: ID, name, provisioning state ("Succeeded" once
# Azure has created it), power state (such as "VM running" or "VM stopped"),
# run and expiry time
vms=$(az vm list -g "$rg" --show-details \
  --query "[?tags.app=='paranoid'].[id, name, provisioningState || 'unknown', powerState || 'unknown', tags.run || '', tags.expires || '']" \
  -o tsv)

kept=()
while IFS=$'\t' read -r id name provisioning power vm_run expires; do
  [ -n "$name" ] || continue
  delete=false
  case "$mode" in
    all) delete=true ;;
    run) [ "$vm_run" = "$run" ] && delete=true ;;
    finished)
      if [ "$provisioning" = Succeeded ]; then
        case "$power" in
          "VM stopped" | "VM stopping" | "VM deallocated" | "VM deallocating") delete=true ;;
        esac
      fi
      if expired "$expires"; then
        delete=true
      fi
      ;;
  esac
  if [ "$delete" = true ]; then
    echo "Deleting $name ($provisioning, $power, expires $(when "$expires"))"
    gone "$id" az vm delete --ids "$id" --yes
  else
    echo "Keeping $name ($provisioning, $power, expires $(when "$expires"))"
    kept+=("$name")
  fi
done <<<"$vms"

# Parts whose VM is gone: those the deletion above didn't take with it, and
# those of a deploy that failed before its VM existed. For `finished`, only
# expired ones, since a deploy running now creates its IP address before its
# VM. NICs go first, since a public IP or disk still attached to one can't be
# deleted.
for type in Microsoft.Network/networkInterfaces Microsoft.Network/publicIPAddresses Microsoft.Compute/disks; do
  parts=$(az resource list -g "$rg" --resource-type "$type" \
    --query "[?tags.app=='paranoid'].[id, name, tags.run || '', tags.expires || '']" -o tsv)
  while IFS=$'\t' read -r id name part_run expires; do
    [ -n "$id" ] || continue
    [ -z "$run" ] || [ "$part_run" = "$run" ] || continue
    [ "$mode" != finished ] || expired "$expires" || continue
    vm=${name%-*}
    # :- keeps an empty list safe under set -u in older bash too
    if [[ " ${kept[*]:-} " == *" $vm "* ]]; then
      continue
    fi
    echo "Deleting $name"
    gone "$id" az resource delete --ids "$id"
  done <<<"$parts"
done
