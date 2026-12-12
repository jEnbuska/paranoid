# Deploying Paranoid

Anyone with a fork of this repository can run their own Paranoid server from GitHub Actions, on one of the cloud providers below. Each provider has its own page, a step-by-step guide that assumes only a GitHub account: creating the provider's account and its credentials, keeping them secret, the cost, and removing everything again.

This page is the index: how deploying works on every provider, the settings they share, and the list of providers.

## Contents

- [How deploying works](#how-deploying-works): [replacing the server](#replacing-the-server)
- [What every provider needs from GitHub](#what-every-provider-needs-from-github)
- [Shared repository variables](#shared-repository-variables)
- [What every guide shares](#what-every-guide-shares): [what runs on the server](#what-runs-on-the-server), [certificates](#certificates), [privacy](#privacy) and [troubleshooting](#troubleshooting)
- [Providers](#providers)
- [Adding a provider](#adding-a-provider)

## How deploying works

Each provider runs one server, which stays on until you stop it. Its address is a reserved (static) IP address that you create once in the provider's console, so its URL, `https://<ip-with-dashes>.sslip.io` or your own domain, stays the same from one deploy to the next.

Each provider has two workflows in your fork's **Actions** tab, which you start on `main`:

- **Deploy to &lt;Provider&gt;** replaces the server with one running the commit you started it on. It waits for you to approve it, as the required reviewer of the provider's environment.
- **Stop &lt;Provider&gt;** deletes the server, after your approval too. The reserved address stays, so the next deploy has the same URL. Each guide's "Removing everything" releases it.

Nothing runs on a schedule. Chats keep working while the server is replaced or stopped, because they're peer to peer and don't go through it.

### Replacing the server

A deploy deletes the old server first, then creates the new one from [`cloud-init.yaml`](../../deploy/server/cloud-init.yaml) at the run's commit, gives it the reserved address, and waits until the app answers. While it does, about 5 to 10 minutes, nobody can create or open an invite.

Starting the new server first, with two running for a while, wouldn't save that time:

- **Invites live only in the server's memory.** Invites still open on the old server are gone either way, since the new server never knows them.
- **The certificate needs the address.** Let's Encrypt checks the hostname by connecting to the reserved address, so the new server can't get its certificate until the address is moved to it. Until then the old server would answer Let's Encrypt, every one of the new server's tries would fail, and Let's Encrypt allows only 5 failures an hour for a hostname. There's no SSH, so the deploy couldn't check the new server before the move either.
- **One server at a time** is the same on every provider. Some can move an address only from a server that's off or gone, and none is ever billed for two servers.

The cost is that a deploy that fails leaves no working server until the next one. The run's log and summary say why.

## What every provider needs from GitHub

Each provider's page starts with a section, **What this deployment needs**, which lists everything that provider needs from GitHub by name: its environment, its secrets and its variables. Names aren't secret, since the public workflow files use them. Values are never listed, only what each is for and where it comes from.

Every provider follows the same pattern:

- **One GitHub environment, `<provider>`**, which only the `main` branch may use, with you as its required reviewer. Both workflows run in it, so nothing is created or deleted without your approval.
- **Identity values, in that environment only**: everything that says who signs in to the provider, or which of your account's resources a deploy uses. UpCloud and Hetzner use an API token, as an environment secret. AWS, Google Cloud and Azure trust GitHub's OIDC token and need no secret: their role, client, tenant, subscription and project IDs are environment variables. What the one-time setup made, such as the reserved address, the firewall or a resource group, is an environment variable too. None is ever a repository variable, so only an approved run on `main` can read it.
- **Tuning values, as repository variables**: the region, zone, server size and image. They say nothing about your account, so any job can read them, as it reads the [shared ones](#shared-repository-variables). All are optional, with defaults the guide explains.
- **A public fork**, with workflow logs kept for 1 day. Required reviewers work only in public repositories on GitHub's Free, Pro and Team plans, and anyone can read a public fork's logs, which show the server's address.

## Shared repository variables

Every provider's deploy workflow reads these repository variables. They're all optional: set one in your fork under **Settings** → **Secrets and variables** → **Actions** → **Variables** only to change its default. A provider's page links here rather than repeating them.

| Variable          | What it does                                                                                                                                                                                                                      | Default                     | Allowed values              |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------- | --------------------------- |
| `MAX_EGRESS_MBIT` | Limit on all the server's outbound traffic, in Mbit/s, against abuse and its cost. At 2 Mbit/s, the app's files load in about a second.                                                                                           | `2`                         | A whole number from 1 to 50 |
| `DOMAIN`          | Your own domain for the server, such as `chat.example.com`, instead of `<ip-with-dashes>.sslip.io`. Its DNS `A` record must point to the reserved address before you deploy. See [Certificates](#certificates) for why you might. | `<ip-with-dashes>.sslip.io` | A lower-case hostname       |

Shared names have no provider prefix. Every other name starts with its provider's own prefix, such as `UPCLOUD_` or `AWS_`, and is on that provider's page.

## What every guide shares

Every provider's server runs the same setup, and much of what each guide says about it is the same. It's here once, and each guide links it from its own sections, which add what's true only of that provider.

### What runs on the server

The server gets its setup data from the deploy, [`deploy/server/cloud-init.yaml`](../../deploy/server/cloud-init.yaml), which turns off SSH and locks root's password. It then fetches exactly the deployed commit from the public repository with `git`, which checks every file against its hash, so the server needs no credentials. [`deploy/server/setup.sh`](../../deploy/server/setup.sh) from that commit does the rest:

- installs Node.js 24 and Caddy from pinned releases, after checking their checksums;
- runs `pnpm install --frozen-lockfile` and builds the app with `VITE_SIGNALING_SERVER=/`, as a user of its own, with a temporary swap file on a server with less than 2 GB of memory;
- starts the signaling server as a locked-down systemd service on `127.0.0.1` only;
- starts Caddy, which gets a Let's Encrypt certificate for the server's hostname, serves the app and passes `/socket.io/` and `/healthz` to the signaling server;
- limits all outbound traffic to `MAX_EGRESS_MBIT` with `tc`.

None of it is a provider's: a provider whose server starts the setup another way says so on its page. The firewall, set up once in the provider's console, lets in only TCP ports 80 and 443.

### Certificates

Every new server gets a new certificate, since the old one went with the old server's disk. Let's Encrypt limits how many it gives:

- **5 certificates a week for the same hostname**, after which it gives one every 34 hours. Deploying more than 5 times in a week, a stop and a deploy included, reaches it.
- **50 certificates a week for a registered domain**, unless Let's Encrypt has raised it for that domain. sslip.io isn't on the Public Suffix List, so every `*.sslip.io` hostname, anyone's, counts towards the same limit, and on a busy week sslip.io can reach it without you.

When Let's Encrypt refuses, Caddy keeps the server running and tries again in the background, waiting longer each time, up to a day between tries, for up to 30 days. Once Let's Encrypt allows it again, Caddy gets the certificate with no redeploy, and the app works from then on. Until then browsers show a certificate error, and the deploy's wait for the app fails with "HTTPS certificate problem", but the deploy leaves the server running so that Caddy can finish.

What to do about it:

- Don't use a stop and a deploy as a restart: each deploy uses up one of the week's 5.
- If sslip.io is the one being limited, set [`DOMAIN`](#shared-repository-variables) to a domain of your own. It has its own 50 a week.
- Caddy has no fallback here. It would try ZeroSSL next only with an email address set, and ZeroSSL and the other free issuers all need an account with your email address or keys. Those would have to be in the server's user data, which is no place for either, so the Caddyfile sets neither and Let's Encrypt is the only issuer.

### Privacy

The server keeps no access logs. Its own logs hold only connections and errors, in memory, and go when the server is deleted, which deletes its disk too. Messages are end-to-end encrypted, and don't even pass through the server. On every provider, what remains visible to others:

- **The provider**, as the network provider, can see which IP addresses connect to the server, but not message contents. Each guide says what else the provider records, such as its audit log of the deploy's API calls.
- **Google's STUN servers**, the default, see your users' IP addresses when their browsers find a way to connect. `VITE_ICE_SERVERS` can point to another one.
- **sslip.io** turns the hostname into the IP address, so it sees the lookups. It and **Let's Encrypt's public Certificate Transparency logs** reveal the server's hostname, but not who uses it. With your own `DOMAIN`, your DNS provider sees the lookups instead.
- **GitHub**: in a public fork, anyone signed in to GitHub can read the run summary with the server's URL, and the logs, until the run is deleted. With log retention at 1 day, as every guide sets it, that's a day after the run.

### Troubleshooting

The run's log says which step failed and why. There's no SSH, so you can't log in to a server to look. These are the same on every provider. Each guide's own table has its provider's errors, and its settings' names.

| What you see                                | What to do                                                                                                                                                                                                                                              |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A run waits, and its page asks for a review | It waits for your approval: click **Review deployments**, tick the provider's environment and click **Approve and deploy**. If you can't approve it, check that you're the environment's required reviewer and that **Prevent self-review** is off.     |
| "Branch is not allowed to deploy to …"      | You started the workflow on another branch. Start it on `main`. Check the environment's deployment branch rule says `main`.                                                                                                                             |
| "The app didn't come up in time"            | The server took too long to set up, or its setup failed. The message gives the last reason, for example "Couldn't connect", which means the server never got as far as starting its web server. Run the deploy again, or run Stop to delete the server. |
| "HTTPS certificate problem"                 | Let's Encrypt didn't give a certificate for the hostname yet, most likely because of its weekly limit. The server keeps trying on its own. See [Certificates](#certificates).                                                                           |

## Providers

A provider is listed here only once its pull request has merged, with its page, its workflows and its scripts. **Needs a secret** is "No" for providers that sign in with GitHub's OIDC token. **Deployed for real** says whether the guide has been followed end to end on a real account.

<!-- One row per provider, in alphabetical order, added by the pull request that adds its workflows. scripts/check-deploy-docs.mts checks it. -->

| Provider | Where it runs | Needs a secret | Deployed for real |
| -------- | ------------- | -------------- | ----------------- |

## Adding a provider

This part is for whoever adds a provider. Besides its workflows (`deploy-<provider>.yml` and `stop-<provider>.yml`) and its scripts in `deploy/<provider>/`, a provider's pull request adds:

1. **Its page, `docs/deploy/<provider>.md`**, with **What this deployment needs** right after the introduction, before step 1 of the guide, in the form below.
2. **Its folder's README, `deploy/<provider>/README.md`**, two lines for people reading the code: what the folder is, and a link to `../../docs/deploy/<provider>.md`.
3. **Its row in [Providers](#providers)**, linking its page.

A variable that every provider uses goes in the [shared table](#shared-repository-variables) instead of each page, and a shared variable must be used by every provider.

### The same deploy on every provider

Every provider's deploy works the same way, so that whoever knows one knows them all, and a review finds a difference only where a provider needs one. Where a choice touches security, this takes the more secure option. A provider departs from it only where it says so below, with the reason.

1. **Two workflows, both `workflow_dispatch` only**, with no inputs and no schedule: **Deploy to &lt;Provider&gt;** (`deploy-<provider>.yml`) and **Stop &lt;Provider&gt;** (`stop-<provider>.yml`). Each has one job, in the environment `<provider>`.
2. **One-time setup in the console**, as steps in the guide, never a script: the account, the reserved address, the firewall (TCP 80 and 443 in, nothing else), and the credentials, scoped to what the two workflows do.
3. **Signing in:** AWS, Google Cloud and Azure with GitHub's OIDC token, trusted in the console for this fork's `<provider>` environment only, with `id-token: write` on the job and no stored key. UpCloud and Hetzner with an API token, as the environment secret `<PROVIDER>_TOKEN`.
4. **Where settings live**, as in [What every provider needs from GitHub](#what-every-provider-needs-from-github): identity values, the reserved address included, in the environment; tuning values in the repository.
5. **Pinned CLIs.** The provider's CLI is installed at a pinned version with a checked checksum, like every download, never taken from the runner image, which changes it without notice. A provider that can't do this says why in its pull request.
6. **Concurrency:** both workflows use the group `<provider>`. A deploy doesn't cancel the run in progress, so a second deploy waits for the first. A stop does, and then deletes whatever the deploy created.
7. **The deploy's steps**, in order, each with a name: "Check the settings" (`deploy/<provider>/settings.sh`), "Delete the server" (`deploy/<provider>/delete-server.sh`), "Create the server" (`deploy/<provider>/create-server.sh`, `id: create`, which gives the server the reserved address and its `PARANOID_HOST`), "Wait for the app" ([`wait-for-app.sh`](#shared-pieces), with the provider's own timeout, since servers boot at different speeds) and "Write the summary". If the wait fails, the server stays, so its certificate can still come: see [Certificates](#certificates).
8. **The stop's step** is "Delete the server", with the same `delete-server.sh`, which deletes every server labelled `app=paranoid` and waits until they're gone, and counts one that's already gone as done. It leaves the reserved address.
9. **Timeouts:** the deploy job 30 minutes, the stop 15.
10. **Labels or tags** on the server: `app=paranoid` and `run`, the run ID, which also names it, `paranoid-<run>`.
11. **The deploy's summary**, written by [`deploy/ci/write-summary.sh`](#shared-pieces): the app's URL, the size and region, and that it runs until the next deploy or Stop. A provider's extras come after it.
12. **The guide's skeleton**, after "What this deployment needs", "Contents" and "Words used in this guide":
    1. Fork the repository
    2. Sign up
    3. Prepare the account
    4. Reserve the address, and set up the firewall
    5. Create the credentials
    6. Connect your fork: the environment, the credentials in it, and log retention as a `###` of its own
    7. Optional settings
    8. Deploy
    9. Stop it

    Each step says where to click, what to enter and what you should see. A provider that needs fewer steps folds two together, such as "5. Create the credentials and connect your fork", and keeps the order. Then come "Costs" (what the always-on server and the reserved address cost a month, with the date the prices were checked), the provider's own extras, "Checking nothing is left", "The credentials" (where they live, what they may do and how to replace them, or why there's no secret), "Troubleshooting", "Removing everything", "Privacy" and "What a deploy does".

    "Troubleshooting", "Privacy" and "What a deploy does" link [what every guide shares](#what-every-guide-shares) and add only their provider's own rows, points and steps, keeping their headings. The beginner steps, "Fork the repository", "Deploy" and log retention, stay in every guide, so each guide still works from a GitHub account alone.

13. **The shared pieces** below, each used by every provider, never copied.

A provider whose reserved address reaches the server without NAT but isn't on its interface until the operating system adds it, such as a floating IP, adds that to `deploy/server` in a provider-neutral way, from a checked value in the user data, and says so here.

### Shared pieces

What every provider's deploy would otherwise repeat is shared. A piece reads no `vars` or `secrets`: the provider's own workflow or script passes every value in, so `check-deploy-docs` still sees every environment, variable and secret in `*-<provider>.yml`, and no credential reaches a step that doesn't need it. The workflows themselves stay each provider's own, not reusable workflows, which would hide their names from that check and need every provider's secrets by name.

1. **[`deploy/ci/shared-settings.sh`](../../deploy/ci/shared-settings.sh)**, sourced by `deploy/<provider>/settings.sh` and `create-server.sh`: `fail`, `whole`, `check_hostname` and `to_env`; `shared_settings`, which checks the shared variables and the run ID and passes them on through `GITHUB_ENV`; and `paranoid_host <reserved address>`, which sets `PARANOID_HOST` to `DOMAIN`, or to `<ip-with-dashes>.sslip.io`. The settings step passes `RUN_ID: ${{ github.run_id }}` with the shared values. Every value goes into `GITHUB_ENV` through `to_env`, which refuses a line break. The provider checks its own region, size, image and identity values with the same helpers.
2. **[`deploy/ci/wait-for-app.sh`](../../deploy/ci/wait-for-app.sh)** `<host> <timeout-seconds>`: waits until the health check and a socket.io handshake answer over HTTPS, and fails with the last reason once the time is up.
3. **[`deploy/ci/write-summary.sh`](../../deploy/ci/write-summary.sh)**, the deploy's summary in point 11's form, with `--url`, `--size`, `--region`, `--stop` (the stop workflow's name) and any `--extra` lines.

Their tests are [`scripts/deploy-ci.test.mts`](../../scripts/deploy-ci.test.mts), which `pnpm test` runs.

### What CI checks

CI keeps the pages true to the workflows. [`scripts/check-deploy-docs.mts`](../../scripts/check-deploy-docs.mts) reads every `.github/workflows/*-<provider>.yml` and fails if:

- a page doesn't list an environment, secret or variable that the provider's workflows use, or lists one they no longer use, or a provider with workflows has no page, no folder README or no row here;
- an environment's **Used by**, a secret's **Environment** or a variable's **Set in** isn't where the workflows use it;
- a secret, or a variable set in an environment, is read outside that environment's jobs, a job's own `if:` included, which runs before the job gets its environment, or a token is a variable;
- a variable in the [shared table](#shared-repository-variables) isn't used by every provider, or one that every provider uses isn't in it.

The rest of the pattern, such as the CLIs, timeouts, job and step names, labels, the guide's headings and what the summary says, is for review. Run the check from the repository root:

```bash
node scripts/check-deploy-docs.mts
```

The check reads the tables by their columns, so keep the headings and columns exactly as below. The first column holds the name in backticks. **Used by** lists the workflows that use the environment, and a secret's **Environment** lists the environment it's in, each in backticks too. A variable's **Set in** is `Repository`, or the environment, in backticks. A provider with no secrets writes "No secrets" and a line on why, instead of the secrets table.

```markdown
## What this deployment needs

Everything this deployment needs from GitHub, by name. It also reads the [shared repository variables](README.md#shared-repository-variables).

### Environments

| Environment  | Branches    | Required reviewers | Used by                                        |
| ------------ | ----------- | ------------------ | ---------------------------------------------- |
| `<provider>` | `main` only | You                | `deploy-<provider>.yml`, `stop-<provider>.yml` |

### Secrets

| Secret             | Environment  | Where its value comes from                        |
| ------------------ | ------------ | ------------------------------------------------- |
| `<PROVIDER>_TOKEN` | `<provider>` | A <Provider> API token, created in [step 5](#5-…) |

### Variables

| Variable             | Set in       | What it does               | Required | Default   | Explained in                   |
| -------------------- | ------------ | -------------------------- | -------- | --------- | ------------------------------ |
| `<PROVIDER>_ADDRESS` | `<provider>` | The reserved address's ID. | Required | None      | [Step 4](#4-…)                 |
| `<PROVIDER>_REGION`  | Repository   | Where the server runs.     | Optional | `<value>` | [Step 7](#7-optional-settings) |
```
