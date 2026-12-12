# Deployment

Rules for deploying Paranoid, on top of the root [CLAUDE.md](../CLAUDE.md), whose "Secrets" section covers the providers' credentials too. They apply to everything a deploy uses: `deploy/`, the deploy workflows in `.github/workflows` and `docs/deploy/`. Paths below are relative to the repository root.

Anyone with a fork can run one always-on Paranoid server per cloud provider from GitHub Actions. Each provider has its own guide in `docs/deploy/<provider>.md`, two workflows named after it (`deploy-<provider>.yml` and `stop-<provider>.yml`), one GitHub environment (`<provider>`) and its own scripts in `deploy/<provider>`. "The same deploy on every provider" in `docs/deploy/README.md` is the pattern every provider follows. A provider departs from it only where it says so, with the reason.

## Docs and settings

- The deployment docs are one folder. `docs/deploy/README.md` is the index, which the README's "Deploy your own" links: how deploying works, the shared repository variables, what every guide shares and the providers table. Each `docs/deploy/<provider>.md` starts with "What this deployment needs", before step 1: its environment, secrets and variables, by name only, never values. Each `deploy/<provider>/README.md` is two lines linking that page. "Adding a provider" in the index has the section's template.
- A deploy PR keeps its provider's page, its folder README and its index row current. `pnpm check:deploy-docs` (`scripts/check-deploy-docs.mts`), in CI's checks job, enforces it: every `environment`, `vars.NAME` and `secrets.NAME` in a provider's `*-<provider>.yml` workflows is in the index's shared table or on the provider's page, in the places the workflows read it, nothing listed there is unused, and a provider with workflows has its page, folder README and index row. The rest of the pattern is for review.
- Shared variables (`MAX_EGRESS_MBIT`, `DOMAIN`) have no prefix, and every provider uses all of them. Every other name starts with its provider's prefix.
- Each provider's one-time setup (its account, the reserved address, the firewall and the credentials) is console steps in its guide, each saying where to click, what to enter and what you should see. Never a setup script.

## Scripts and workflows

- `deploy/server` (cloud-init, `setup.sh`, systemd units, Caddyfile) is provider-neutral: no cloud provider's API, metadata or CLI. `deploy/ci` holds provider-neutral scripts the workflows run. A new provider gets its own scripts and workflows and reuses `deploy/server` and `deploy/ci`.
- Every provider uses the shared pieces in "Shared pieces" in `docs/deploy/README.md` (`deploy/ci/shared-settings.sh`, `write-summary.sh` and `wait-for-app.sh`) and never copies them. A shared piece reads no `vars` or `secrets`: the provider's workflow or script passes every value in, so `check-deploy-docs` still sees every name in `*-<provider>.yml`. A shared piece checks the format of every value it uses, like any deploy script. The deploy and stop workflows stay each provider's own, never reusable workflows. Their tests are `scripts/deploy-ci.test.mts`.
- A deploy deletes the old server before it creates the new one, and the new one gets the reserved address. "Replacing the server" in `docs/deploy/README.md` says why. Every provider passes `PARANOID_HOST` from `paranoid_host` in `shared-settings.sh` into `cloud-init.yaml`.
- The deploy and stop workflows run only on `workflow_dispatch`, never `schedule`, `pull_request` or `pull_request_target`, and run in their provider's environment, which only `main` may use in a fork (here, `staging` too: below), with the owner as its required reviewer.
- AWS, Google Cloud and Azure sign in with GitHub's OIDC token, with `id-token: write` only on the job that needs it, and no stored key. UpCloud and Hetzner use an API token, as a secret in the provider's environment.
- A provider's credentials reach only the steps that need them, through `env:`. Never put them in a file, an input, a variable, user data, a label or a summary, and never echo them. The server never gets them.
- User data and labels hold only values the scripts have checked, so an input can't inject commands. The scripts check every value they write into user data.
- This repository also deploys from `staging`, to try a deploy before it's released (CONTRIBUTING.md's "Testing deploys on staging"): here, each provider's environment allows `main` and `staging`, and still waits for the owner's approval. That's this repository's setting only. The guides (`docs/deploy/<provider>.md`) and the index stay "`main` only", because forks have no `staging`, and `pnpm check:deploy-docs` keeps checking them. Sessions write this setting for the user and never change it.
- The server has no SSH. Its firewall lets in only TCP ports 80 and 443.
- Pin every download (provider CLIs, Node.js, Caddy) to a version and check its checksum. Update the version and checksum together.
- `shellcheck` checks `deploy/**/*.sh` and `scripts/*.sh` in CI. Keep the deploy scripts there.

## Providers

Each provider's own rules go here, one bullet each, linking its guide (`../docs/deploy/<provider>.md`, relative to this file).
