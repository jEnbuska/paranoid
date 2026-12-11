# Deploy Paranoid to Google Cloud

This guide takes you from a GitHub account to your own Paranoid server on [Google Cloud](https://cloud.google.com), in Finland by default. You need no Google Cloud experience, and you never log in to a server.

You start a server from GitHub Actions for a set number of invites. It powers itself off once the last invite is finished, a scheduled workflow then deletes it, and Google Cloud deletes it at the end of its lifetime whatever happens. Nothing runs between uses. Chats that have started keep working after the server is gone, because they're peer to peer.

**There's no secret to keep.** GitHub Actions signs in to Google Cloud with Workload Identity Federation (explained below), so no password, key or token is stored anywhere, not even in GitHub.

**There are two spending limits.** Before each deploy, the workflow works out the most the deployment could cost, and doesn't start it if that's more than $1, every provider's limit for one deploy, or more than what's left of Google Cloud's own limit for the month, $5 by default.

Google's prices and rules below were checked on 2026-11-20. They can change, so check the linked pages too. How deploying works on every provider, and the settings they share, are in [Deploying Paranoid](README.md).

## What this deployment needs

Everything this deployment needs from GitHub, by name. It also reads the [shared repository variables](README.md#shared-repository-variables).

### Environments

| Environment   | Branches    | Required reviewers | Used by                           |
| ------------- | ----------- | ------------------ | --------------------------------- |
| `gcp`         | `main` only | You                | `deploy-gcp.yml`                  |
| `gcp-cleanup` | `main` only | None               | `cleanup-gcp.yml`, `stop-gcp.yml` |

### Secrets

No secrets. GitHub Actions signs in to Google Cloud with Workload Identity Federation: Google Cloud trusts GitHub's short-lived token for your fork's `main` branch, so there's no key or token to keep anywhere.

### Variables

| Variable                         | Set in                               | What it does                                                                                                                   | Required | Default | Explained in                                |
| -------------------------------- | ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------ | -------- | ------- | ------------------------------------------- |
| `GCP_PROJECT`                    | Environments `gcp` and `gcp-cleanup` | The Google Cloud project's ID.                                                                                                 | Required |         | [Step 5](#5-connect-your-fork)              |
| `GCP_REGION`                     | Repository                           | The region the VM runs in, such as `europe-north1`. It must have prices in `deploy/gcp/prices.json`.                           | Required |         | [Step 3](#3-prepare-the-account)            |
| `GCP_ZONE`                       | Repository                           | The zone in that region, such as `europe-north1-a`.                                                                            | Required |         | [Step 5](#5-connect-your-fork)              |
| `GCP_BUCKET`                     | Environments `gcp` and `gcp-cleanup` | The bucket that holds the month's ledger.                                                                                      | Required |         | [Step 5](#5-connect-your-fork)              |
| `GCP_WORKLOAD_IDENTITY_PROVIDER` | Environments `gcp` and `gcp-cleanup` | The Workload Identity provider that trusts your fork's `main` branch.                                                          | Required |         | [Step 5](#5-connect-your-fork)              |
| `GCP_SERVICE_ACCOUNT`            | Environments `gcp` and `gcp-cleanup` | The service account each environment acts as: `paranoid-deploy` in `gcp`, the delete-only `paranoid-cleanup` in `gcp-cleanup`. | Required |         | [Step 5](#5-connect-your-fork)              |
| `GCP_MONTHLY_BUDGET_USD`         | Repository                           | Google Cloud's own limit for the month's total, in US dollars, on top of the shared `MAX_DEPLOY_COST_USD`.                     | Optional | `5`     | [The spending limits](#the-spending-limits) |

[Step 4](#4-do-the-one-time-setup) ends with the value of each.

## Contents

1. [Words used in this guide](#words-used-in-this-guide)
2. [Fork the repository](#1-fork-the-repository)
3. [Sign up for Google Cloud](#2-sign-up-for-google-cloud)
4. [Prepare the account](#3-prepare-the-account)
5. [Do the one-time setup](#4-do-the-one-time-setup)
6. [Connect your fork](#5-connect-your-fork)
7. [Optional settings](#6-optional-settings)
8. [Start a server](#7-start-a-server)
9. [Stop it, and how it's cleaned up](#8-stop-it-and-how-its-cleaned-up)
10. [Costs](#costs)
11. [The spending limits](#the-spending-limits)
12. [Checking nothing is left](#checking-nothing-is-left)
13. [The credentials](#the-credentials)
14. [Troubleshooting](#troubleshooting)
15. [Removing everything](#removing-everything)
16. [Privacy](#privacy)
17. [What a deploy does](#what-a-deploy-does)

## Words used in this guide

- **Console:** Google Cloud's website for managing your account, at [console.cloud.google.com](https://console.cloud.google.com).
- **Billing account:** where Google Cloud sends the bill, with your payment method. Every project that costs money is linked to one.
- **Project:** a container for everything you create in Google Cloud, with its own settings and permissions. Use one only for Paranoid, so it's easy to see what it costs and to delete it all.
- **VM (virtual machine):** a virtual computer in Google's data center. Google calls the service Compute Engine. Paranoid uses the smallest, `e2-micro`: 2 shared CPU cores and 1 GB of memory.
- **Region and zone:** a region is a place with data centers, for example `europe-north1` in Hamina, Finland. A zone is one data center in it, for example `europe-north1-a`.
- **Disk:** the VM's storage. It's billed while it exists, even when the VM is off, until it's deleted.
- **Egress:** traffic going out of Google Cloud to the internet, such as the app's files on their way to your users. Google charges for it by the gigabyte.
- **Service account:** a login for a program rather than a person. GitHub Actions uses two: `paranoid-deploy`, which can only do what a Paranoid deploy needs, and `paranoid-cleanup`, which can only delete Paranoid's VMs.
- **Role:** a set of permissions, such as "create VMs". The setup makes custom roles with only the permissions Paranoid needs.
- **IAM condition:** a rule attached to a grant that limits which resources it applies to, such as "only VMs named `paranoid-*`".
- **Workload Identity Federation:** lets GitHub Actions act as the service account without a key. For each run, GitHub gives the run a short-lived signed token saying which repository, branch and environment it's from. Google Cloud checks it, and only accepts runs of your fork's `main` branch in its `gcp` or `gcp-cleanup` environment, each as its own service account.
- **Bucket:** a folder in Google's file storage, Cloud Storage. Paranoid's holds only the spending limit's ledger.
- **GitHub environment:** a named set of settings in your fork that only chosen branches can use, and that can make a run wait for someone's approval. There are two, and only `main` can use them: `gcp` for deploys, which wait for your approval, and `gcp-cleanup` for stopping and cleaning up, which don't.

## 1. Fork the repository

1. Open [github.com/jEnbuska/paranoid](https://github.com/jEnbuska/paranoid) and click **Fork**, then **Create fork**.
2. In your fork, open the **Actions** tab. GitHub turns workflows off in new forks: click **I understand my workflows, go ahead and enable them**.

You should see the workflows **Deploy to Google Cloud**, **Stop Google Cloud** and **Clean up Google Cloud** in the list on the left, among others.

The rest of this guide writes your fork as `<owner>/<repo>`, for example `alex/paranoid`.

## 2. Sign up for Google Cloud

1. Open [console.cloud.google.com](https://console.cloud.google.com) and sign in with a Google account. A new one only for this is a good idea.
2. Click **Start free** (or **Activate**, **Try for free**). Google asks for your country, whether the account is for an individual or a business, and a payment method.
   - Google needs a payment method even for the free trial: "a credit card or other payment method", and in some countries a check of your bank account. It's used to check your identity and against fraud, with a temporary hold of up to $1 that isn't charged.
   - The **free trial** gives $300 of credit for 90 days, to new customers only. While it lasts, Google doesn't charge your payment method. When the credit is spent or the 90 days are over, the trial's billing account closes and your VMs are stopped, unless you **Activate** a full account yourself. Google doesn't do that for you. See [Google's free trial and free tier](https://cloud.google.com/free/docs/free-cloud-features).
   - The **free tier** is separate and has no end date. It covers one `e2-micro` VM's hours a month and 30 GB of standard disk, but **only in the US regions** `us-west1`, `us-central1` and `us-east1`. Paranoid's default region is in Finland, so the free tier doesn't cover it. See [Costs](#costs).
3. You should land in the console, with a project called **My First Project** and a billing account. You can leave that project alone.

## 3. Prepare the account

A project of its own for Paranoid, with billing and the services it uses turned on. Everything in this step and the next is done in the console, in your browser, once. Nothing here costs money while no VM runs, apart from a fraction of a cent a month for the ledger.

### Create a project

1. In the console, click the project picker at the top, then **New project**.
2. Name it, for example `paranoid`. Under the name, Google shows the **project ID**, which must be unique across Google Cloud, for example `paranoid-482113`. Click **Edit** to choose another. Write the ID down: the rest of this guide writes it as `<project-id>`.
3. Click **Create**, and choose the new project in the project picker. Make sure it stays chosen for the rest of the setup.
4. Open **Billing** in the menu (☰). If the new project isn't linked to your billing account, click **Link a billing account** and choose it.
5. Open **IAM & Admin** → **Settings**. Write down the **Project number**, all digits: the guide writes it as `<project-number>`.

You should see `<project-id>` in the project picker, and **Billing** → **Account management** should list it under your billing account.

### Turn on the services

Open **APIs & Services** → **Library**. For each of these, search for its name, open it and click **Enable**. Turning one on costs nothing:

- **Compute Engine API**, for the VMs. It takes a minute or two.
- **Identity and Access Management (IAM) API**, for the service accounts and roles.
- **IAM Service Account Credentials API** and **Security Token Service API**, for Workload Identity Federation.
- **Cloud Storage API**, for the ledger. It's usually on already, and then the page says **Manage** instead of **Enable**.

You should see all five in **APIs & Services** → **Enabled APIs & services**.

### Choose a region and zone

The regions Paranoid knows the prices of are `europe-north1` (Hamina, Finland, the default), `europe-west1` (Belgium), and the free tier's `us-central1` (Iowa), `us-east1` (South Carolina) and `us-west1` (Oregon). For another region, add its prices to [`deploy/gcp/prices.json`](../../deploy/gcp/prices.json) first. The zone is a letter after the region: use `europe-north1-a`, or `-b` or `-c`. The guide writes them as `<region>` and `<zone>`.

## 4. Do the one-time setup

Still in the console, with `<project-id>` chosen. Type names exactly as written here: the workflows look for them. Where a box takes a condition or a list, copy the text from this guide and replace each `<placeholder>`, angle brackets included, with your own value.

### A network that lets in only the web

Paranoid's VMs get a network of their own, not the `default` one, whose ready-made rules let in SSH and Remote Desktop from anywhere.

1. **VPC network** → **Firewall**. Tick the rules whose network is `default` (`default-allow-icmp`, `-internal`, `-rdp` and `-ssh`), click **Delete** and confirm.
2. **VPC network** → **VPC networks** → **default** → **Delete VPC network**, and confirm. Paranoid's deploy may use every subnet in the project, as [below](#what-the-setup-grants-and-why) explains, so the project keeps only Paranoid's.
3. Click **Create VPC network**:
   - **Name:** `paranoid`.
   - **Subnet creation mode:** **Custom**. Under **New subnet**: **Name** `paranoid`, **Region** `<region>`, **IP stack type** **IPv4 (single-stack)**, **IPv4 range** `10.8.0.0/24`, **Private Google Access** **Off** and **Flow logs** **Off**. Click **Done**.
   - Under **Firewall rules**, leave every suggested rule unticked.
   - Click **Create**.
4. **VPC network** → **Firewall** → **Create firewall rule**:
   - **Name:** `paranoid-allow-web`. **Logs:** **Off**. **Network:** `paranoid`.
   - **Direction of traffic:** **Ingress**. **Action on match:** **Allow**.
   - **Targets:** **Specified target tags**, and **Target tags** `paranoid`.
   - **Source filter:** **IPv4 ranges**, and **Source IPv4 ranges** `0.0.0.0/0`.
   - **Protocols and ports:** **Specified protocols and ports**, tick **TCP** and enter `80,443`.
   - Click **Create**.

You should see one network, `paranoid`, in **VPC networks**, with one subnet in `<region>`, and one rule, `paranoid-allow-web`, in **Firewall**. HTTP is for Let's Encrypt and the redirect to HTTPS. Nothing else gets in, not even SSH.

### A bucket for the ledger

1. **Cloud Storage** → **Buckets** → **Create**.
2. **Name:** `<project-id>-paranoid`. Click **Continue**.
3. **Location type:** **Region**, and `<region>`. Click **Continue**.
4. **Default storage class:** **Standard**. Click **Continue**.
5. **Access control:** tick **Enforce public access prevention on this bucket**, and choose **Uniform**. Click **Continue**.
6. **Data protection:** untick **Soft delete policy**. Leave versioning and retention off.
7. Click **Create**. If Google asks to confirm public access prevention, click **Confirm**.
8. In the bucket, open the **Lifecycle** tab → **Add a rule**. **Action:** **Delete object**. **Conditions:** tick **Age** and enter `400` days. Click **Create**. A month's ledger is then kept for a little over a year.

You should see `<project-id>-paranoid` in **Buckets**, with **Public access** "Not public" and one lifecycle rule.

### Four roles with only what Paranoid needs

Open **IAM & Admin** → **Roles** → **Create role** four times. For each, fill in **Title** and **ID** as below, set **Role launch stage** to **General Availability**, and click **Add permissions**. In the dialog, type each permission into the **Filter** box, tick it, and click **Add** once all of the role's permissions are ticked. Then click **Create**.

| Title                                      | ID                  | Permissions                                                                                                                                                                                                                                                                                      |
| ------------------------------------------ | ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `Paranoid: manage paranoid-* VMs`          | `paranoidVms`       | `compute.instances.create`, `compute.instances.delete`, `compute.instances.get`, `compute.instances.getSerialPortOutput`, `compute.instances.setLabels`, `compute.instances.setMetadata`, `compute.instances.setTags`, `compute.disks.create`, `compute.disks.delete`, `compute.disks.setLabels` |
| `Paranoid: delete paranoid-* VMs`          | `paranoidVmsDelete` | `compute.instances.delete`, `compute.instances.get`, `compute.disks.delete`                                                                                                                                                                                                                      |
| `Paranoid: list VMs and disks`             | `paranoidList`      | `compute.instances.list`, `compute.disks.list`, `compute.zoneOperations.get`                                                                                                                                                                                                                     |
| `Paranoid: put VMs on the paranoid subnet` | `paranoidSubnet`    | `compute.subnetworks.use`, `compute.subnetworks.useExternalIp`                                                                                                                                                                                                                                   |

You should see the four roles in **Roles**, with **Type** "Custom". Each permission's reason is in [What the setup grants, and why](#what-the-setup-grants-and-why).

### Two service accounts

1. **IAM & Admin** → **Service accounts** → **Create service account**. **Service account name:** `Paranoid deploys from GitHub Actions`. **Service account ID:** `paranoid-deploy`. Click **Create and continue**, then **Done**, without granting anything in the wizard: the grants below have conditions, which the wizard can't add.
2. Again, with the name `Paranoid stops and cleanups from GitHub Actions` and the ID `paranoid-cleanup`.

You should see `paranoid-deploy@<project-id>.iam.gserviceaccount.com` and `paranoid-cleanup@<project-id>.iam.gserviceaccount.com` in **Service accounts**. Neither has a key, and neither ever gets one: don't click **Keys** → **Add key**.

### What each service account may do

The VM roles get a condition, so they work only on VMs and disks named `paranoid-*` in your zone. Here's the condition for both, with your project ID and zone filled in where the placeholders are:

```text
(resource.type == 'compute.googleapis.com/Instance' && resource.name.startsWith('projects/<project-id>/zones/<zone>/instances/paranoid-')) || (resource.type == 'compute.googleapis.com/Disk' && resource.name.startsWith('projects/<project-id>/zones/<zone>/disks/paranoid-'))
```

1. **IAM & Admin** → **IAM** → **Grant access**. **New principals:** `paranoid-deploy@<project-id>.iam.gserviceaccount.com`.
   - **Select a role:** **Custom** → _*Paranoid: manage paranoid-* VMs_*. Click **Add IAM condition**, give it the **Title** `paranoid VMs only`, open the **Condition editor** tab, paste the condition and click **Save**.
   - Click **Add another role**: **Custom** → **Paranoid: list VMs and disks**, with no condition.
   - Click **Add another role**: **Custom** → **Paranoid: put VMs on the paranoid subnet**, with no condition.
   - Click **Save**.
2. **Grant access** again, for `paranoid-cleanup@<project-id>.iam.gserviceaccount.com`:
   - _*Paranoid: delete paranoid-* VMs_*, with the same condition and title.
   - **Paranoid: list VMs and disks**, with no condition.
   - Click **Save**.
3. **Cloud Storage** → **Buckets** → `<project-id>-paranoid` → **Permissions** tab → **Grant access**. **New principals:** both service accounts. **Role:** **Cloud Storage** → **Storage Object User**. Click **Save**. That's for the ledger, in this bucket only.

You should see both service accounts in **IAM**, `paranoid-deploy` with three roles, one of them with a condition, and `paranoid-cleanup` with two, one with a condition. **Storage Object User** is on the bucket's **Permissions** tab, not in **IAM**.

### Workload Identity Federation

This is how GitHub Actions signs in without a key. You need your fork's numeric IDs, which can't be taken over by someone who later creates a repository or account with the same name. Open `https://api.github.com/repos/<owner>/<repo>` in your browser. The first `"id"` is the repository's: the guide writes it as `<repository-id>`. The `"id"` under `"owner"` is yours: `<owner-id>`.

1. **IAM & Admin** → **Workload Identity Federation** → **Get started** (or **Create pool**).
2. **Name:** `GitHub Actions for Paranoid`. **Pool ID:** `paranoid-github`. Click **Continue**.
3. **Add a provider to pool:** choose **OpenID Connect (OIDC)**. **Provider name:** `GitHub Actions`. **Provider ID:** `github`. **Issuer (URL):** `https://token.actions.githubusercontent.com`. **Audiences:** **Default audience**. Click **Continue**.
4. **Configure provider attributes.** `google.subject` is `assertion.sub`. Click **Add mapping** for each of these, with the name on the left and the text on the right:

   | Google                             | OIDC                                                    |
   | ---------------------------------- | ------------------------------------------------------- |
   | `attribute.repository_id`          | `assertion.repository_id`                               |
   | `attribute.repository_owner_id`    | `assertion.repository_owner_id`                         |
   | `attribute.ref`                    | `assertion.ref`                                         |
   | `attribute.environment`            | `assertion.environment`                                 |
   | `attribute.repository_environment` | `assertion.repository_id + ':' + assertion.environment` |

5. Under **Attribute conditions**, click **Add condition** and paste, with your two IDs:

   ```text
   assertion.repository_id == '<repository-id>' && assertion.repository_owner_id == '<owner-id>' && assertion.ref == 'refs/heads/main' && assertion.environment in ['gcp', 'gcp-cleanup']
   ```

   Only runs of your fork's `main` branch in its `gcp` or `gcp-cleanup` environment get in. Click **Save**.

6. In the pool's page, click **Grant access** → **Grant access using Service Account impersonation**. **Service account:** `paranoid-deploy`. **Select principals:** **Only identities matching the filter**, **Attribute name** `repository_environment`, and **Attribute value** `<repository-id>:gcp`. Click **Save**. Google then offers to configure your application with a file: click **Dismiss**. Paranoid doesn't need it.
7. **Grant access** again, for `paranoid-cleanup`, with the attribute value `<repository-id>:gcp-cleanup`.

You should see the pool `paranoid-github`, **Enabled**, with the provider `github`, and its **Connected service accounts** tab should list both accounts. A run in `gcp` can act only as `paranoid-deploy`, and a run in `gcp-cleanup` only as the delete-only `paranoid-cleanup`.

### The backstop

There's nothing to set up for it. Each deploy gives its VM a maximum run time of its lifetime, and Google Cloud deletes the VM, with its disk, when that runs out, even if GitHub is down. It's in [What a deploy does](#what-a-deploy-does).

### A budget alert

1. **Billing** → **Budgets & alerts** → **Create budget**.
2. **Name:** `paranoid-<project-id>`. **Time range:** **Monthly**. **Projects:** `<project-id>` only. Leave **Services** on all of them. Click **Next**.
3. **Budget type:** **Specified amount**. **Target amount:** `5`, or the monthly limit you'll set below. It's in your billing account's currency, so in euros if that's what you pay in. Click **Next**.
4. Set three thresholds of **Actual** spend: `50`, `90` and `100` percent. Tick **Email alerts to billing admins and users**. Click **Finish**.

You should see `paranoid-<project-id>` in **Budgets & alerts**. A budget **doesn't stop anything**: it only emails you, from billing data that lags by hours. [The spending limits](#the-spending-limits) are what keep the cost down. If **Create budget** isn't there, your Google account isn't an administrator of the billing account: ask its administrator.

### The values for your fork

Write these down for step 5. None of them is a secret:

| Variable                         | Value                                                                                               | Where it goes                        |
| -------------------------------- | --------------------------------------------------------------------------------------------------- | ------------------------------------ |
| `GCP_PROJECT`                    | `<project-id>`                                                                                      | Environments `gcp` and `gcp-cleanup` |
| `GCP_WORKLOAD_IDENTITY_PROVIDER` | `projects/<project-number>/locations/global/workloadIdentityPools/paranoid-github/providers/github` | Environments `gcp` and `gcp-cleanup` |
| `GCP_BUCKET`                     | `<project-id>-paranoid`                                                                             | Environments `gcp` and `gcp-cleanup` |
| `GCP_SERVICE_ACCOUNT`            | `paranoid-deploy@<project-id>.iam.gserviceaccount.com`                                              | Environment `gcp`                    |
| `GCP_SERVICE_ACCOUNT`            | `paranoid-cleanup@<project-id>.iam.gserviceaccount.com`                                             | Environment `gcp-cleanup`            |
| `GCP_REGION`                     | `<region>`                                                                                          | Repository                           |
| `GCP_ZONE`                       | `<zone>`                                                                                            | Repository                           |
| `GCP_MONTHLY_BUDGET_USD`         | `5`, or your own [monthly limit](#the-spending-limits)                                              | Repository                           |

`GCP_WORKLOAD_IDENTITY_PROVIDER` uses the project number, not the ID. The provider's page in **Workload Identity Federation** shows the same path, after `https://iam.googleapis.com/`.

## 5. Connect your fork

In your fork on GitHub, set up the two environments and the variables from the end of step 4. Then check the result: **Settings** → **Environments** lists `gcp`, with **1 reviewer** and the branch rule `main`, and `gcp-cleanup`, with the branch rule `main`. Neither has any secrets.

1. **Settings** → **Environments** → **New environment**, name it `gcp`, and click **Configure environment**.
   - Tick **Required reviewers**, type your GitHub username and choose yourself.
   - Untick **Prevent self-review**.
   - Under **Deployment branches and tags**, choose **Selected branches and tags**, click **Add deployment branch or tag rule**, enter `main` and click **Add rule**.
   - Click **Save protection rules**.
   - Under **Environment variables**, click **Add environment variable** for `GCP_PROJECT`, `GCP_WORKLOAD_IDENTITY_PROVIDER`, `GCP_BUCKET` and `GCP_SERVICE_ACCOUNT`, with their values for `gcp`.
2. **Settings** → **Environments** → **New environment**, name it `gcp-cleanup`, and click **Configure environment**.
   - Leave **Required reviewers** off.
   - Under **Deployment branches and tags**, choose **Selected branches and tags** and add `main`, as above.
   - Add the same four environment variables, with their values for `gcp-cleanup`.
3. **Settings** → **Actions** → **General**. Under **Artifact and log retention**, enter `1` and click **Save**.
4. **Settings** → **Secrets and variables** → **Actions** → **Variables** tab → **New repository variable**, for `GCP_REGION`, `GCP_ZONE` and `GCP_MONTHLY_BUDGET_USD`.

### The environments

Only your fork's `main` branch can use either:

- `gcp`, for deploys. You're its **required reviewer**, so every deploy waits until you approve it. **Prevent self-review** is off, so you can approve the runs you start yourself.
- `gcp-cleanup`, for Stop and the hourly cleanup. It doesn't wait for anyone, because those runs can only delete. If they waited for approval, a powered-off VM would stay billed until you noticed.

Only people with write access to your fork can start a workflow, which is usually just you. The required reviewer makes sure of it: a deploy doesn't start, and can't sign in to Google Cloud, until you click **Approve and deploy**. Google Cloud only accepts sign-ins from runs in the `gcp` environment as `paranoid-deploy`, so a run can't skip the approval and still reach your project.

### The credentials in them

There's no secret to add: see [The credentials](#the-credentials). Instead, each environment gets the variables that say who signs in, and to what. These identity values are environment variables, never repository variables, so only a run in that environment can read them:

- `GCP_PROJECT`, `GCP_WORKLOAD_IDENTITY_PROVIDER` and `GCP_BUCKET`, the same in both;
- `GCP_SERVICE_ACCOUNT`, one name with a different value in each: `paranoid-deploy` in `gcp`, and the delete-only `paranoid-cleanup` in `gcp-cleanup`.

Where the server runs and the monthly limit, `GCP_REGION`, `GCP_ZONE` and `GCP_MONTHLY_BUDGET_USD`, are repository variables, like every provider's tuning and limits.

None of these values is a secret. They say where things are, and Google Cloud only lets your fork's `main` branch use them.

### Log retention

Your fork is public, so **everything its workflows print is public**: anyone can open the **Actions** tab and read a run's log and summary, with the server's URL. The workflows print nothing secret, because there's nothing secret to print, but a log still says when you ran a server and where. Setting retention to 1 day, the shortest GitHub allows, makes GitHub delete them a day after each run.

### Keep your fork public

GitHub only offers all of this in a public repository ([Managing environments for deployment](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments)):

- **A public fork**, on any plan: both protections, the `main` limit and your approval of every deploy.
- **A private copy on GitHub Pro or Team:** the `main` limit, but no approval. Required reviewers work only in public repositories on those plans, so deploys start without waiting for you.
- **A private copy on GitHub Free:** no environments at all, so no `gcp` or `gcp-cleanup`, and no `GCP_SERVICE_ACCOUNT` in them. Nothing runs unprotected: no deploy, Stop or cleanup can sign in to Google Cloud.

Whatever the plan, Google Cloud only accepts a sign-in from a run of your fork's `main` branch whose token says it's in the `gcp` or `gcp-cleanup` environment, and only a `gcp` run can act as `paranoid-deploy`. A run without an environment is refused.

## 6. Optional settings

Everything works with the defaults. The settings every provider shares, the number of invites, the lifetime, the outbound limit and the cost limit for one deploy (`MAX_INVITES`, `LIFETIME_MINUTES`, `MAX_EGRESS_MBIT` and `MAX_DEPLOY_COST_USD`), are repository variables explained in [the shared table](README.md#shared-repository-variables). For example:

```bash
gh variable set LIFETIME_MINUTES --body 120 --repo <owner>/<repo>
```

The **Deploy to Google Cloud** workflow's inputs win over the variables, and the variables over the defaults. With the defaults, `MAX_DEPLOY_COST_USD`'s $1 allows a lifetime of up to about 11 hours: at 2 Mbit/s, the worst case is about $0.09 an hour, mostly outbound traffic.

Google Cloud's own settings:

| Name                     | Default | What it does                                                                                                                                                                                                                                                 |
| ------------------------ | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `GCP_MONTHLY_BUDGET_USD` | `5`     | Google Cloud's [limit for the month](#the-spending-limits), in US dollars, a repository variable like every limit. A deployment whose worst case doesn't fit what's left of the month's limit isn't started.                                                 |
| `GCP_REGION`             |         | Chosen in [step 3](#3-prepare-the-account). To change it, add a subnet named `paranoid` in the new region to the `paranoid` network, change the zone in both VM roles' [conditions](#what-each-service-account-may-do), and set `GCP_REGION` and `GCP_ZONE`. |

The app uses Google's STUN servers unless `VITE_ICE_SERVERS` in [`packages/client-app/.env`](../../packages/client-app/.env) says otherwise. To use your own, change it in your fork and commit it. It isn't a secret: it's built into the app that every visitor downloads.

## 7. Start a server

1. In your fork, go to **Actions** → **Deploy to Google Cloud** → **Run workflow**.
2. Keep **Use workflow from** on `main`. Optionally fill in the number of invites and the lifetime. Click **Run workflow**.
3. Click the run that appears. It says **Waiting for review**. Click **Review deployments**, tick **gcp** and click **Approve and deploy**. GitHub also emails you when a run is waiting. A waiting deploy doesn't hold up Stop or the hourly cleanup. A second deploy waits until the first is finished.
4. Setting up the server takes several minutes, because it installs and builds the app itself on a small VM.
5. When the run is green, its **Summary** shows the URL, `https://<ip-with-dashes>.sslip.io`, when Google Cloud deletes the server at the latest, and what it costs at most.

Or with `gh`:

```bash
gh workflow run deploy-gcp.yml --ref main --repo <owner>/<repo> -f max_invites=5 -f lifetime_minutes=60
```

and then approve it in the run's page, as above.

Open the URL, create an invite and open it in a second browser or on another device. The chat starts once both are connected.

Anyone who has the URL can create invites, which use up `max_invites`. In a public fork, anyone can read the run summary until its log is deleted, a day later. To delete it sooner, open the run, click **⋯** at the top right and **Delete all logs**.

## 8. Stop it, and how it's cleaned up

- **Stop it now:** **Actions** → **Stop Google Cloud** → **Run workflow** on `main` deletes every Paranoid VM and its disk right away, without waiting for approval. Chats that have started keep working. Or: `gh workflow run stop-gcp.yml --ref main --repo <owner>/<repo>`.
- **After the last invite:** the VM powers itself off. A powered-off VM no longer costs anything for its CPU or IP address, but its disk is still billed, so the **Clean up Google Cloud** workflow runs every hour and deletes every Paranoid VM that's off, or past its lifetime in case Google Cloud didn't delete it, with its disk. You can also run it by hand from the Actions tab.
- **At the end of its lifetime:** Google Cloud deletes the VM and its disk itself, even if invites are still open, its setup failed or GitHub is down.

Starting **Deploy to Google Cloud** again first deletes any Paranoid VM that's left, so there's only ever one.

GitHub can delay scheduled workflows, sometimes by more than an hour, and turns them off in a repository that has had no activity for 60 days. If Clean up Google Cloud doesn't run, a powered-off VM stays until you run Stop Google Cloud or Clean up Google Cloud by hand. Its disk then costs about 1.5 cents a day.

## Costs

Checked on 2026-11-20 on Google's pricing pages for [VMs](https://cloud.google.com/products/compute/pricing/general-purpose), [disks](https://cloud.google.com/compute/disks-image-pricing) and the [network](https://cloud.google.com/vpc/network-pricing), in US dollars, without VAT. If you pay in another currency, Google's prices in that currency apply.

What one Paranoid VM costs per hour in `europe-north1`, the default:

| Item                                             | Price                 | Per hour                   |
| ------------------------------------------------ | --------------------- | -------------------------- |
| `e2-micro` VM                                    | $0.0092 an hour       | $0.0092                    |
| External IPv4 address                            | $0.005 an hour        | $0.0050                    |
| 10 GB standard disk                              | $0.044 per GB a month | $0.0006                    |
| Outbound traffic, Standard Tier                  | $0.085 per GiB        | Up to $0.0712, at 2 Mbit/s |
| **Total, worst case**                            |                       | **$0.0861**                |
| **Total, typical** (a few chats, little traffic) |                       | **about $0.015**           |

- **Per deployment:** with the defaults, one hour, at most **$0.09**. With `max_invites`, it's usually deleted sooner, and costs less.
- **Per month:** at most the [spending limit](#the-spending-limits), **$5** by default: about 58 worst-case hours of servers. Typical use costs a few cents.
- **Outbound traffic** is the biggest part of the worst case. Standard Tier is the cheaper of Google's two network tiers. Its first 200 GiB a month per billing account are free, but the limit doesn't count on that, so the real cost is usually lower than the worst case.
- **Nothing is billed between deployments**: the network, its firewall rule, the service account, the roles and Workload Identity Federation are free. The ledger in the bucket is a few kilobytes, a fraction of a cent a month.
- **Google bills by the second**, with a minimum of one minute.

**In a free-tier region** (`us-central1`, `us-east1` or `us-west1`), the `e2-micro` VM and up to 30 GB of standard disk are free for one VM's worth of hours a month, counted across your billing account. The IPv4 address is still $0.005 an hour (the first hour a month is free), so a typical hour costs about half a cent. The free tier is only in the US, so the server, and Google's view of your users' IP addresses, would be in the US. Choose one in [step 3](#3-prepare-the-account) to use it. The spending limit still counts the full price, to be safe.

**Another EU region**, such as `europe-west1` in Belgium, costs about the same as Finland.

### Where to see the bill

In the console, **Billing** → **Reports** shows what each service has cost, by day. Choose `<project-id>` under **Projects**. Billing data can lag by a day.

### A budget alert

Step 4 creates a [budget](#a-budget-alert) of $5 a month for the project, which emails your billing account's administrators at 50%, 90% and 100%. Find it in **Billing** → **Budgets & alerts**. A budget **doesn't stop anything**: it only sends emails, from billing data that lags by hours. The spending limit below is what keeps the cost down.

Google can also turn billing off for a project automatically when a budget is exceeded, with a small function you set up yourself ([Google's guide](https://cloud.google.com/billing/docs/how-to/disable-billing-with-notifications)). Paranoid doesn't do this: it needs billing administrator rights for a program, and Google warns that it stops all services in the project and that resources may be deleted.

## The spending limits

Google Cloud has no hard cap on spending, and no prepaid balance. So the deploy workflow checks two limits before it creates a VM:

- **`MAX_DEPLOY_COST_USD`**, $1 by default, every provider's limit for one deploy, explained in [the cost limit](README.md#the-cost-limit). With Google's prices in [`deploy/gcp/prices.json`](../../deploy/gcp/prices.json), a deploy whose worst case is higher isn't started, and the run says the longest lifetime that fits. This check runs before the workflow even signs in to Google Cloud.
- **`GCP_MONTHLY_BUDGET_USD`**, $5 by default, Google Cloud's own limit for the month's total, which keeps many cheap deploys from adding up. It works like this:

1. **Before it creates a VM**, it works out the same worst case for the deployment: the VM, its address and its disk for the whole lifetime, outbound traffic at `MAX_EGRESS_MBIT` for all of it, and the disk for two more hours, in case the VM powers off at the end and waits for the cleanup. Google Cloud deletes the VM at the end of its lifetime, and the VM can't send faster than the limit, so it can't cost more than that.
2. It reads the month's ledger in the bucket: every deployment this month, with its worst case or, once its VM is gone, what it cost.
3. If the worst case doesn't fit what's left, **it doesn't deploy**, and says what lifetime would fit.
4. Otherwise it records the worst case in the ledger and deploys.
5. When a VM is deleted, by the cleanup, Stop or a later deploy, the workflow replaces its worst case with the cost of the time it actually ran, and was off, still counting outbound traffic at the limit. A VM that Google Cloud deleted at the end of its lifetime keeps its full worst case, which is what it ran.

If anything goes wrong, a deployment keeps its full worst case counted, so the ledger can only say too much, never too little. The month is the calendar month in UTC, and a deployment counts in the month it started.

At the monthly limit, no new deployments start until next month, unless you raise `GCP_MONTHLY_BUDGET_USD`.

**What the limit rests on:**

- VMs in the project are started only through **Deploy to Google Cloud**. Anything else you run in the project isn't counted.
- The prices in [`deploy/gcp/prices.json`](../../deploy/gcp/prices.json) are current. They have the date they were checked. If Google raises its prices, update them.
- The project is used only for Paranoid.

## Checking nothing is left

In the console, with `<project-id>` chosen in the project picker:

- **Compute Engine** → **VM instances** lists no VM named `paranoid-<number>`.
- **Compute Engine** → **Disks** lists no disk named `paranoid-<number>`.
- **VPC network** → **IP addresses** lists no external address. An ephemeral address, the kind Paranoid uses, is released when its VM stops.
- **Billing** → **Reports**, for the project, shows no cost growing day after day.

What stays on purpose, at no cost: the `paranoid` network and its firewall rule, the bucket with its ledger, the service accounts and their roles, Workload Identity Federation and the budget alert.

If a VM is left, run **Stop Google Cloud**, or delete it in **VM instances**: tick it and click **Delete**. Its disk goes with it.

## The credentials

There are none to keep. Unlike a provider with an API token, Google Cloud here has no secret anywhere: not in your fork, not in GitHub's secrets, not on the VM.

### How a run signs in

1. GitHub gives each run a short-lived token, signed by GitHub, that says which repository, branch and environment the run is from.
2. The run's sign-in step sends that token to Google Cloud's Workload Identity Federation, which [step 4](#workload-identity-federation) set up to trust only your fork's `main` branch, by the repository's and owner's numeric IDs, in the `gcp` or `gcp-cleanup` environment.
3. Google Cloud gives the run a short-lived token of one service account: `paranoid-deploy` for a run in `gcp`, which waits for your approval, and the delete-only `paranoid-cleanup` for a run in `gcp-cleanup`. Neither token outlives the run.

The VM itself has no service account, so nothing on it has Google Cloud credentials.

### Nothing to rotate

Nothing expires, so there's nothing to renew or replace on a schedule. The trust only changes when you change the pool, its provider or the service accounts' grants in the console.

### If something may be wrong

To cut GitHub off at once, for example if someone you don't trust got write access to your fork: in the console, **IAM & Admin** → **Workload Identity Federation** → **paranoid-github**, click the **Status** toggle and choose **Disable**. No run can sign in after that. Turn it back on the same way, once you've checked your fork's collaborators and branch rules. Then check **Compute Engine** → **VM instances** for anything you didn't start.

### What the setup grants, and why

[Step 4](#4-do-the-one-time-setup) creates four custom roles for two service accounts, and grants them two built-in roles. Only your fork's runs, each in its own environment, and the project's owners, can act as them, and neither can grant itself or anyone else more.

`paranoid-deploy`, for deploys in the `gcp` environment, which wait for your approval:

| Role, where it's granted                                                                          | Permissions                                                                                                                                                      | Why                                                                                                                                                                                                                                                                                                                                    |
| ------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `paranoidVms`, on the project, only for VMs and disks named `paranoid-*` in the zone              | `compute.instances.create`, `.delete`, `.get`, `.getSerialPortOutput`, `.setLabels`, `.setMetadata`, `.setTags`; `compute.disks.create`, `.delete`, `.setLabels` | Create the VM with its labels, startup script and network tag, and its boot disk, with the same labels. Delete them. Read the VM's serial console to show why a setup failed. An IAM condition on the name and zone keeps it from any other VM.                                                                                        |
| `paranoidList`, on the project                                                                    | `compute.instances.list`, `compute.disks.list`, `compute.zoneOperations.get`                                                                                     | Find Paranoid's VMs and leftover disks, and wait for a create or delete to finish. Google can't limit listing by name.                                                                                                                                                                                                                 |
| `paranoidSubnet`, on the project                                                                  | `compute.subnetworks.use`, `compute.subnetworks.useExternalIp`                                                                                                   | Put the VM on Paranoid's network, with an external IP address. Google can grant this on one subnet, but not from the console, and IAM conditions don't apply to subnets, so it's granted on the project, whose only subnet is `paranoid` once step 4 has deleted the `default` network. The deploy always picks the `paranoid` subnet. |
| `roles/storage.objectUser`, on the `<project-id>-paranoid` bucket only                            | Read, write and delete objects in it                                                                                                                             | Read and update the ledger.                                                                                                                                                                                                                                                                                                            |
| `roles/iam.workloadIdentityUser`, on the service account, for your repository's `gcp` environment | `iam.serviceAccounts.getAccessToken` and similar                                                                                                                 | Lets GitHub runs act as the service account. The Workload Identity provider accepts only your fork's `main` branch, by the repository's and owner's numeric IDs, which can't be reused, and only a run in `gcp` can act as this account.                                                                                               |

`paranoid-cleanup`, for Stop and the hourly cleanup in the `gcp-cleanup` environment, which don't wait for approval:

| Role, where it's granted                                                                                  | Permissions                                                | Why                                                                                                   |
| --------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `paranoidVmsDelete`, on the project, only for VMs and disks named `paranoid-*` in the zone                | `compute.instances.delete`, `.get`; `compute.disks.delete` | Delete Paranoid's VMs and their disks, and read their times for the ledger. It can't create anything. |
| `paranoidList`, on the project                                                                            | As above                                                   | Find them.                                                                                            |
| `roles/storage.objectUser`, on the `<project-id>-paranoid` bucket only                                    | As above                                                   | Settle each deleted VM's cost in the ledger.                                                          |
| `roles/iam.workloadIdentityUser`, on the service account, for your repository's `gcp-cleanup` environment | As above                                                   | Lets those runs act as it, and no others.                                                             |

It doesn't get `iam.serviceAccounts.actAs`, because the VM has no service account, so it can't hand a VM any permission. It can't start a VM again, change a VM's lifetime, open a firewall port, or read or change anything else in the project.

## Troubleshooting

The run's log says which step failed and why. There's no SSH, so you can't log in to a server to look. The errors every provider shares, such as the preflight's, the approval, the cost limit, "didn't come up in time" and the HTTPS certificate, are in [What every guide shares](README.md#troubleshooting). When the app doesn't come up, the Google Cloud run also shows the VM's setup log from its serial console. These are Google Cloud's own:

| What you see                                                                                                                | What to do                                                                                                                                                                                                                                                                                                                                                         |
| --------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| "Sign in to Google Cloud" fails with `unauthorized_client` or "The given credential is rejected by the attribute condition" | Google Cloud only accepts runs of your fork's `main` branch in the `gcp` and `gcp-cleanup` environments. Start it on `main`, and check each environment's `GCP_SERVICE_ACCOUNT`. If you renamed or re-created the fork, its IDs changed: put the new ones in the provider's attribute condition and the two grants, as in [step 4](#workload-identity-federation). |
| A permission error such as 403 on `iam.serviceAccounts.getAccessToken`                                                      | The service account can't be used by the run. Check its grant in the pool's **Connected service accounts** tab, as in [step 4](#workload-identity-federation), wait a minute, and retry: new permissions can take a few minutes to apply.                                                                                                                          |
| A permission error such as 403 on `compute.instances.create` or another `compute` permission                                | The zone or region variable doesn't match the setup: check `GCP_ZONE` against the zone in the VM roles' [conditions](#what-each-service-account-may-do), and `GCP_REGION` against the `paranoid` subnet's region. If it persists, the role may lack a permission: open an issue with the error.                                                                    |
| "This deployment could cost up to ..., but only ... is left"                                                                | The month's [spending limit](#the-spending-limits) is used up. Use a shorter lifetime, as the message says, wait until next month, or raise `GCP_MONTHLY_BUDGET_USD`.                                                                                                                                                                                              |
| "deploy/gcp/prices.json has no prices for ..."                                                                              | Your region isn't in the price file. Use one of the regions it has, or add yours from Google's pricing pages.                                                                                                                                                                                                                                                      |
| "Compute Engine API has not been used in project ... or it is disabled"                                                     | Turn it on as in [step 3](#turn-on-the-services), and wait a few minutes.                                                                                                                                                                                                                                                                                          |
| "billing account ... is disabled", or "The billing account is closed"                                                       | Link the project to a working billing account, as in [step 3](#3-prepare-the-account). A free trial that's over needs **Activate** in the console.                                                                                                                                                                                                                 |
| `ZONE_RESOURCE_POOL_EXHAUSTED`, or the zone has no capacity                                                                 | Google has no `e2-micro` free in that zone right now. Try again later, or use another zone of the region: change `GCP_ZONE` and the zone in the VM roles' [conditions](#what-each-service-account-may-do).                                                                                                                                                         |
| VMs stay after shutting down                                                                                                | Clean up Google Cloud isn't running: GitHub delays scheduled runs, and turns them off after 60 days without activity. Open **Actions** → **Clean up Google Cloud**, enable it if GitHub disabled it, and run it by hand.                                                                                                                                           |
| **Create budget** isn't in **Budgets & alerts**                                                                             | Your Google account isn't an administrator of the billing account. Ask its administrator to create the budget.                                                                                                                                                                                                                                                     |

## Removing everything

The simplest complete removal is shutting down the project, because everything Paranoid made in Google Cloud is in it, apart from the budget. In this order:

1. Run **Stop Google Cloud**, and wait until it's green. If it can't run, the shutdown in step 3 deletes the VMs anyway.
2. In your fork, delete both environments: **Settings** → **Environments** → **gcp** → **Delete environment**, and the same for **gcp-cleanup**. That deletes their variables too. Then delete the repository variables starting with `GCP_` in **Settings** → **Secrets and variables** → **Actions** → **Variables**.
3. In the console, with `<project-id>` chosen: **IAM & Admin** → **Settings** → **Shut down**. Type the project ID and click **Shut down**.
4. **Billing** → **Budgets & alerts**: tick `paranoid-<project-id>` and click **Delete**. The budget belongs to the billing account, not the project, so the shutdown leaves it.

Shutting down the project takes with it everything in it: any VM and disk, the `paranoid` network and its firewall rule, the bucket and its ledgers, both service accounts and their grants, the four custom roles, Workload Identity Federation and the turned-on services. It stops billing for the project at once, and nothing in it can run or cost anything from then on. Google keeps the project for 30 days, while an owner can still restore it in **IAM & Admin** → **Manage resources** → **Pending deletion**, and then deletes it for good. Its project ID can't be used again. Your billing account and its past bills stay.

**If the project holds other things you want to keep**, delete Paranoid's pieces one by one instead, in this order, after steps 1 and 2:

1. **IAM & Admin** → **Workload Identity Federation**: tick `paranoid-github` and click **Delete**. Its provider goes with it, and no run can sign in from then on.
2. **IAM & Admin** → **IAM**: tick both service accounts' rows and click **Remove access**. Then **IAM & Admin** → **Service accounts**: tick `paranoid-deploy` and `paranoid-cleanup` and click **Delete**.
3. **IAM & Admin** → **Roles**: tick the four roles whose titles start with `Paranoid:` and click **Delete**.
4. **Cloud Storage** → **Buckets**: tick `<project-id>-paranoid`, click **Delete** and type `DELETE`. Its ledgers go with it.
5. **VPC network** → **Firewall**: delete `paranoid-allow-web`. Then **VPC network** → **VPC networks** → **paranoid** → **Delete VPC network**, which deletes its subnet too.
6. **Billing** → **Budgets & alerts**: delete `paranoid-<project-id>`.

The turned-on services stay on, which costs nothing. Google keeps deleted roles and the pool for 30 to 37 days, while you can still restore them, and then removes them.

**Check that nothing is left:**

- In GitHub, **Settings** → **Environments** has no `gcp` or `gcp-cleanup`, and **Variables** has nothing starting with `GCP_`.
- In the console, **IAM & Admin** → **Manage resources** lists `<project-id>` under **Pending deletion**, or, if you kept the project, [Checking nothing is left](#checking-nothing-is-left) finds no VM or disk, and **Workload Identity Federation**, **Service accounts**, **Roles**, **Buckets**, **Firewall** and **VPC networks** have nothing named `paranoid`.
- **Billing** → **Budgets & alerts** has no `paranoid-<project-id>`, and **Billing** → **Reports**, a day or two later, shows no new cost for the project.

To close your billing account too: **Billing** → **Account management** → **Close billing account**. You're billed for what was used up to then. To delete the whole Google account, see [Google's account settings](https://myaccount.google.com).

## Privacy

The points every provider shares, the server's own logs, Google's STUN servers, sslip.io, Let's Encrypt's Certificate Transparency logs and GitHub's logs, are in [What every guide shares](README.md#privacy). On Google Cloud, the setup turns on nothing that records traffic: no flow logs, no firewall logging, no Cloud Logging agent. The VM has no Google Cloud credentials at all, so it can't send anything to Google Cloud. What else remains visible to others:

- **Google Cloud's Admin Activity audit logs** record every change made through Google Cloud's API, such as creating and deleting a VM, and which service account did it. They can't be turned off, and they don't include your users' traffic.
- **Google**, as the network provider, can see which IP addresses connect to the server, but not message contents, which are encrypted end to end. HTTPS ends on the VM, not on a Google load balancer.
- **The VM's serial console**, readable in the console while the VM exists, has its setup's messages, which hold no user data.
- **The ledger** has one entry per deployment: its run number, worst case, cost and hours. Nothing about who used a server or when chats happened.
- **The region** decides which country the server is in: Finland by default. The free tier's regions are all in the US.

## What a deploy does

[`deploy-gcp.yml`](../../.github/workflows/deploy-gcp.yml):

1. Runs the [deploy preflight](../../.github/actions/deploy-preflight/README.md) with [`deploy/gcp/requirements.json`](../../deploy/gcp/requirements.json): that you started it, as an admin of your fork, and that the repository variables are right. Only then does it wait for your approval, in the `gcp` environment.
2. Runs the preflight again inside `gcp`, for the environment's own variables, then checks the workflow's inputs, that the zone is in the region and that the region has prices, before it changes anything.
3. Checks the worst-case cost against `MAX_DEPLOY_COST_USD`, before it signs in.
4. Signs in to Google Cloud with Workload Identity Federation, as `paranoid-deploy`, and installs the Google Cloud CLI at a pinned version, after checking each of its parts against Google's checksum.
5. Checks the month's [spending limit](#the-spending-limits), and records the deployment's worst case in the ledger.
6. Deletes any existing Paranoid server, running or off, with its disk.
7. Creates an `e2-micro` VM named `paranoid-<run id>-<attempt>` from Google's Debian 13 image, with:
   - a 10 GB standard disk that's deleted with it;
   - Shielded VM (secure boot, a virtual TPM and integrity monitoring);
   - no service account, so nothing on it has Google Cloud credentials;
   - the `paranoid` network, the `paranoid` tag that its firewall rule lets HTTP and HTTPS in to, and a Standard Tier IPv4 address only;
   - a maximum run time of its lifetime, after which Google Cloud deletes it;
   - the labels `app=paranoid`, `run` (the run's ID and attempt), `created` and `expires` (Unix times), like every provider's, and `paranoid-month` for the ledger, on the VM and its boot disk;
   - project SSH keys blocked, the interactive serial console off and its copy to Cloud Logging off;
   - [`deploy/gcp/startup.sh`](../../deploy/gcp/startup.sh) as its startup script, and the repository, commit, invites and outbound limit as metadata. Nothing in its metadata is a secret.
8. Waits up to 20 minutes for `https://<host>/healthz` and a socket.io handshake. If they don't come up, it shows the VM's setup log, deletes the VM and fails, with the reason from the last attempt.

On the VM, the rest is [What runs on the server](README.md#what-runs-on-the-server), shared by every provider, with two differences. Google's Debian images have no cloud-init, so [`deploy/gcp/startup.sh`](../../deploy/gcp/startup.sh) does what `cloud-init.yaml` does: it turns off SSH, locks root's password and fetches exactly the deployed commit. It also reads the VM's external IP address from Google's metadata server, because the VM itself only sees its private address, and passes the hostname on to `setup.sh`. And there's no timer for the lifetime: Google Cloud deletes the VM itself.

[`cleanup-gcp.yml`](../../.github/workflows/cleanup-gcp.yml) runs every hour on the default branch, which can't use the `gcp-cleanup` environment, so it starts itself on `main`, which can. It deletes only VMs that are off. It and Stop sign in as `paranoid-cleanup`, and don't wait for approval. [`stop-gcp.yml`](../../.github/workflows/stop-gcp.yml) deletes every Paranoid VM right away. All three update the ledger for each VM they delete. Deploy and Stop share a concurrency group, so only one deploy runs at a time, and Stop never waits: it cancels a deploy that's running, which then deletes its own VM, and then deletes whatever is left. The cleanup has a group of its own, so it never waits behind a deploy that's waiting for approval. It only deletes VMs that are off or past their expiry time, a label set when the VM is created, so it can't touch a new one. When two of them delete the same VM at once, one finds it gone and leaves it to the other, and each ledger update only goes through if nobody changed the ledger since it was read.
