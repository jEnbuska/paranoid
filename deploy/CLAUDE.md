# Deployment

Rules for deploying Paranoid, on top of the root [CLAUDE.md](../CLAUDE.md), whose "Secrets" section covers the providers' credentials too. They apply to everything a deploy uses: `deploy/`, the deploy workflows in `.github/workflows`, `.github/actions/deploy-preflight`, `docs/deploy/` and `packages/deploy`. Paths below are relative to the repository root.

Anyone with a fork can start a Paranoid server from GitHub Actions. Each provider has its own guide in `docs/deploy/<provider>.md`, its own workflows named after it (for example `deploy-<provider>.yml`), its own GitHub environments (`<provider>` and `<provider>-cleanup`), and its own scripts in `deploy/<provider>`.

## Docs and settings

- The deployment docs are one folder. `docs/deploy/README.md` is the index, which the README's "Deploy your own" links: how deploying works, the shared repository variables, the cost limit and the providers table. Each `docs/deploy/<provider>.md` starts with "What this deployment needs", before step 1: its environments, secrets and variables, by name only, never values. Each `deploy/<provider>/README.md` is two lines linking that page. "Adding a provider" in the index has the section's template.
- A deploy PR keeps its provider's page, its folder README and its index row current. `pnpm check:deploy-docs` (`scripts/check-deploy-docs.mts`), in CI's checks job, enforces it: every `environment`, `vars.NAME` and `secrets.NAME` in a provider's `*-<provider>.yml` workflows is in the index's shared table or on the provider's page, nothing listed there is unused, and a provider with workflows has its page, folder README and index row. It also checks that each `requirements.json` names what the page does, in the same places, links headings that exist, and agrees with the index's shared table, and that each preflight step passes its environment's secrets.
- Every provider's deploy follows one pattern, "The same deploy on every provider" in the index's "Adding a provider": the preflight first, identity values in the environments under one name and tuning values in the repository, pinned CLIs, the same concurrency groups, schedules, timeouts, names, labels, summary and guide skeleton. A provider departs from it only where the pattern says so, with the reason. `pnpm check:deploy-docs` checks where values live, the guide's headings and that the shared pieces are used; the rest is for review.
- Shared variables (`MAX_INVITES`, `LIFETIME_MINUTES`, `MAX_EGRESS_MBIT`, `MAX_DEPLOY_COST_USD`) have no prefix, and every provider uses all of them. Every other name starts with its provider's prefix. `MAX_DEPLOY_COST_USD` is every provider's per-deploy cost limit; a provider may add another limit with its own prefixed name, but not instead of it.

## Scripts and workflows

- `deploy/server` (cloud-init, `setup.sh`, systemd units, Caddyfile) is provider-neutral: no cloud provider's API, metadata or CLI. `deploy/ci` holds provider-neutral scripts the workflows run. A new provider gets its own scripts and workflows and reuses `deploy/server` and `deploy/ci`.
- Every provider uses the shared pieces in "Shared pieces" in `docs/deploy/README.md` (`start-cleanup-on-main`, `deploy/ci/shared-settings.sh`, `write-summary.sh`, `delete-mode.sh` and the cost check) and never copies them. A shared piece reads no `vars` or `secrets`: the provider's workflow or script passes every value in, so `check-deploy-docs` still sees every name in `*-<provider>.yml`. A shared piece checks the format of every value it uses, like any deploy script. The deploy, stop and cleanup workflows stay each provider's own, never reusable workflows.
- A provider that needs `PARANOID_HOST` (a server behind NAT that only sees a private address) checks it before filling it into `cloud-init.yaml`, and every provider adds it to its `envsubst` list, empty if unused.
- `packages/deploy` holds the worst-case cost check. A deploy workflow that uses it runs it with its provider's price file, `deploy/<provider>/prices.json`, before it creates anything.
- Every deploy, stop and cleanup workflow runs the deploy preflight (`.github/actions/deploy-preflight`) first, before any cloud step. A provider's `deploy/<provider>/requirements.json` is the list of what it needs from GitHub: its environments, their variables and secrets, and its repository variables, by name and rule, never a value (format: `deploy/requirements.schema.json`). A workflow that reads a new variable or secret adds it to the list in the same PR, as well as to the provider's "What this deployment needs". `.github/actions/deploy-preflight/README.md` is the one source for how a workflow calls the preflight ("Using it") and for the lists' format, the shared variables in `deploy/requirements.json` included ("Writing a provider's list"). Follow it exactly.
- A provider's credentials reach only the steps that need them, through `env:`. Never put them in a file, an input, a variable, user data, a label or a summary, and never echo them. The server never gets them.
- Deploy workflows run only on `workflow_dispatch` and `schedule`, never `pull_request` or `pull_request_target`, and use their provider's environment, which only `main` may use.
- User data and labels hold only values the scripts have checked, so an input can't inject commands. The scripts check every value they write into user data even when the preflight has checked it too: the preflight checks what GitHub holds, and the scripts check what they write.
- Pin every download (provider CLIs, Node.js, Caddy, gitleaks) to a version and check its checksum. Update the version and checksum together.
- `shellcheck` checks `deploy/**/*.sh` and `scripts/*.sh` in CI. Keep the deploy scripts there.

## Providers

Each provider's own rules go here, one bullet each, linking its guide (`../docs/deploy/<provider>.md`, relative to this file).

- Hetzner Cloud ([guide](../docs/deploy/hetzner.md)): `deploy-hetzner.yml`, `stop-hetzner.yml` and `cleanup-hetzner.yml` manage one server, with scripts in `deploy/hetzner`.
  - `.github/actions/setup-hcloud` installs a pinned `hcloud`, which reads `HCLOUD_TOKEN` from the environment and writes no config file. Never pass `--debug`, which logs requests.
  - `deploy/hetzner/settings.sh` checks every value before it reaches user data or labels.
  - Servers are created with an SSH key whose private half is deleted, so Hetzner sets no root password, and `create-server.sh` fails if the response holds one. Never print `hcloud`'s JSON output.
  - Hetzner tokens have no prefix, so `.gitleaks.toml` flags any random 64-character string of letters and digits, with an entropy threshold no hex checksum can reach.
