# Deploy Paranoid to Azure

This guide takes you from a GitHub account to your own Paranoid server in the EU, on [Microsoft Azure](https://azure.microsoft.com). You need no Azure experience, and you never log in to a server.

You start a server from GitHub Actions for a set number of invites. It powers itself off once the last invite is finished, or when its lifetime is over, and is then deleted within minutes. Nothing runs between uses. Chats that have started keep working after the server is gone, because they're peer to peer.

**There's no password, key or token to keep secret.** GitHub Actions proves to Azure which repository and environment a run comes from, and Azure trusts only yours. Nothing secret is stored in GitHub or anywhere else.

Azure's prices and rules below were checked on 2026-11-20. They can change, so check the linked pages too.

This is Azure's page of [Deploying Paranoid](README.md), which explains how deploying works on every provider, the settings they share and the cost limit.

## What this deployment needs

Everything this deployment needs from GitHub, by name. It also reads the [shared repository variables](README.md#shared-repository-variables).

### Environments

| Environment     | Branches    | Required reviewers | Used by                               |
| --------------- | ----------- | ------------------ | ------------------------------------- |
| `azure`         | `main` only | You                | `deploy-azure.yml`                    |
| `azure-cleanup` | `main` only | None               | `cleanup-azure.yml`, `stop-azure.yml` |

You create both in [step 5](#5-connect-your-fork-to-azure).

### Secrets

No secrets. GitHub Actions signs in to Azure with GitHub's OIDC token, which Azure trusts only for these two environments of your fork, so there's no password, key or token anywhere. See [The credentials](#the-credentials).

### Variables

| Variable                | Set in                                | What it does                                                                                                                                  | Required | Default                           | Explained in                            |
| ----------------------- | ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | -------- | --------------------------------- | --------------------------------------- |
| `AZURE_CLIENT_ID`       | Environments `azure`, `azure-cleanup` | The client ID of the identity the job signs in as: `paranoid-deployer` in `azure`, and the delete-only `paranoid-cleaner` in `azure-cleanup`. | Required | None                              | [Step 5](#5-connect-your-fork-to-azure) |
| `AZURE_TENANT_ID`       | Environments `azure`, `azure-cleanup` | Your Microsoft Entra tenant, where both identities live.                                                                                      | Required | None                              | [Step 5](#5-connect-your-fork-to-azure) |
| `AZURE_SUBSCRIPTION_ID` | Environments `azure`, `azure-cleanup` | The subscription the servers are billed to.                                                                                                   | Required | None                              | [Step 5](#5-connect-your-fork-to-azure) |
| `AZURE_RESOURCE_GROUP`  | Environments `azure`, `azure-cleanup` | The resource group you made in step 4, which holds everything.                                                                                | Optional | `paranoid`                        | [Step 4](#4-set-up-azure-in-the-portal) |
| `AZURE_REGION`          | Repository                            | Where the server runs: the region of the network you made in step 4.                                                                          | Optional | `swedencentral`                   | [Step 6](#6-optional-settings)          |
| `AZURE_VM_SIZE`         | Repository                            | The VM size.                                                                                                                                  | Optional | `Standard_B2ats_v2`               | [Step 6](#6-optional-settings)          |
| `AZURE_IMAGE`           | Repository                            | The Debian 13 image, as `publisher:offer:sku:version`.                                                                                        | Optional | `Debian:debian-13:13-gen2:latest` | [Step 6](#6-optional-settings)          |

None of them is a secret. The IDs are variables of the environments, so only a job that uses an environment can read them, and each environment holds the ID of its own identity under the same name. The region, size and image are settings, so they're repository variables, like the [shared ones](README.md#shared-repository-variables).

## Contents

1. [What this deployment needs](#what-this-deployment-needs)
1. [Words used in this guide](#words-used-in-this-guide)
1. [Fork the repository](#1-fork-the-repository)
1. [Sign up for Azure](#2-sign-up-for-azure)
1. [Prepare the account](#3-prepare-the-account)
1. [Set up Azure in the portal](#4-set-up-azure-in-the-portal)
1. [Connect your fork to Azure](#5-connect-your-fork-to-azure)
1. [Optional settings](#6-optional-settings)
1. [Start a server](#7-start-a-server)
1. [Stop it](#8-stop-it)
1. [Costs](#costs)
1. [Checking nothing is left](#checking-nothing-is-left)
1. [The credentials](#the-credentials)
1. [Troubleshooting](#troubleshooting)
1. [Removing everything](#removing-everything)
1. [Privacy](#privacy)
1. [What a deploy does](#what-a-deploy-does)

## Words used in this guide

- **Azure portal:** Azure's website for managing everything, at [portal.azure.com](https://portal.azure.com). Its search bar at the top finds any page or resource by name.
- **Subscription:** the billing account that resources belong to. Every cost lands on one. A new account gets one, called _Azure subscription 1_ or similar.
- **Tenant:** your organization in Microsoft's sign-in system, Microsoft Entra ID. A personal account gets one of its own. GitHub signs in to it.
- **Region:** the data center area a resource lives in, for example `swedencentral` (Gävle, Sweden) or `germanywestcentral` (Frankfurt).
- **Resource group:** a folder for resources. Everything Paranoid makes is in one called `paranoid`, so deleting it deletes them all.
- **Resource:** anything you create in Azure, such as a VM, a disk or an IP address.
- **VM (virtual machine):** a virtual computer in Azure's data center. Its **size**, for example `Standard_B2ats_v2`, sets its CPUs, memory and price.
- **Stopped and deallocated:** a VM that shuts itself down is _Stopped_, and Azure still bills it like a running one. Only a _Stopped (deallocated)_ or deleted VM stops costing. That's why Paranoid deletes it.
- **Disk, NIC and public IP:** the VM's hard disk, its network card, and its internet address. Each is a resource of its own, billed while it exists.
- **NSG (network security group):** Azure's firewall. Paranoid's lets in only web traffic, on ports 80 and 443.
- **Managed identity:** a login for a program, not a person. GitHub Actions signs in as `paranoid-deployer` to deploy, and as `paranoid-cleaner`, which can only delete, to clean up and stop.
- **Federated credential:** the rule on that identity that says which GitHub repository and environment may sign in as it, through **OIDC**, a standard way for one service to vouch for another. No password or key is involved.
- **Role:** a list of what an identity may do, and where. Paranoid's roles work only inside the `paranoid` resource group.
- **Logic App:** a small automated workflow that runs inside Azure. Paranoid's, `paranoid-backstop`, deletes servers even if GitHub doesn't.
- **Template:** a JSON file that describes Azure resources. The portal creates what it describes. Paranoid's backstop is one, and each server is made from another.
- **Cloud Shell:** a terminal in the Azure portal, already signed in, with Azure's command-line tool `az` installed. The setup doesn't need it; only [Troubleshooting](#troubleshooting) does, to list Debian's images.
- **GitHub environment:** a named set of rules in your fork for the workflow jobs that use it: which branches may run them, and who has to approve them first. Paranoid has two, both for `main` only: `azure` for deploys, which waits for your approval, and `azure-cleanup` for cleaning up and stopping, which doesn't.
- **Required reviewer:** someone who has to approve a job before it runs. Here that's you, on `azure`, so no deploy starts without your click.
- **Logs:** what a workflow run prints. In a public repository anyone can read them, so Paranoid keeps them for 1 day.

## 1. Fork the repository

1. Open [github.com/jEnbuska/paranoid](https://github.com/jEnbuska/paranoid) and click **Fork**, then **Create fork**.
2. In your fork, open the **Actions** tab. GitHub turns workflows off in new forks: click **I understand my workflows, go ahead and enable them**.

You should see the workflows **CI**, **Deploy to Azure**, **Stop Azure** and **Clean up Azure** in the list on the left.

The rest of this guide writes your fork as `<owner>/<repo>`, for example `alex/paranoid`. Write it exactly as in your fork's address, capitals included: Azure compares it letter by letter.

## 2. Sign up for Azure

1. Go to [azure.microsoft.com/pricing/purchase-options/azure-account](https://azure.microsoft.com/en-us/pricing/purchase-options/azure-account) and click **Try Azure for free**, or **Pay as you go** if you've had an Azure account before. Sign in with a Microsoft account, or create one. You can also sign in with GitHub.
2. Fill in your details. Azure checks:
   - **your phone number,** with a code by text message or call;
   - **a credit or debit card.** Prepaid cards aren't accepted. Azure may place a temporary hold of about $1 to check it, which goes away. With the free account, your card isn't charged unless you upgrade.
3. Accept the agreement and click **Sign up**. After a minute, you land in the [Azure portal](https://portal.azure.com).

You should see **Subscriptions** (search for it at the top) list one subscription, with the status **Active**.

**About the free account** (see [Azure's free account](https://azure.microsoft.com/en-us/pricing/purchase-options/azure-account) and its [FAQ](https://azure.microsoft.com/en-us/pricing/free-account-faq)):

- It's for **new Azure customers only**, one per person.
- **$200 of credit for 30 days.** A Paranoid deploy costs cents, so the credit covers far more than you'll use.
- **12 months of free services,** including 750 hours a month of the B1s, B2pts v2 and B2ats v2 VMs. Paranoid's default, `Standard_B2ats_v2`, is one of them. Microsoft's pages don't say whether the free hours apply in every region, so check your bill after the first deploy (see [Costs](#costs)).
- **After 30 days, or once the credit is used up,** Azure disables the subscription unless you **upgrade** to pay-as-you-go: in the portal, open **Subscriptions**, your subscription, and click **Upgrade**. The free services keep going for the rest of the 12 months. After upgrading, Azure charges your card for what you use beyond them.

## 3. Prepare the account

Everything from here on is clicks in the [Azure portal](https://portal.azure.com). You type no commands.

1. **Register the services Paranoid uses.** A new subscription has to turn on each Azure service before using it, and GitHub's identity isn't allowed to, since it only works inside one resource group. Search for **Subscriptions**, open yours, and under **Settings** click **Resource providers**. For each of these, type its name in the filter box, select it and click **Register** at the top, unless its status already says **Registered**:
   - `Microsoft.Compute` (the servers)
   - `Microsoft.Network` (the network, firewall and IP addresses)
   - `Microsoft.ManagedIdentity` (the identities GitHub signs in as)
   - `Microsoft.Logic` (the backstop)
   - `Microsoft.Consumption` (the budget)

   Registering takes a few minutes. Click **Refresh** until all five say **Registered**.

2. **Note your subscription ID.** On the same subscription's **Overview**, copy the **Subscription ID**. It looks like `00000000-0000-0000-0000-000000000000`, with other digits. You need it in step 4 and for GitHub.
3. **Note your tenant ID.** Search for **Microsoft Entra ID** and copy the **Tenant ID** on its **Overview**. It looks the same.

Neither ID is a secret: they say which account to use, and are no use without a login.

## 4. Set up Azure in the portal

You do this once. It makes everything the deploys need, all in one resource group, `paranoid`, except the two roles and the budget, which belong to it. None of it costs anything while no server runs. Use the same region everywhere: this guide uses **Sweden Central** (`swedencentral`). Another region works only if it's in [Costs](#costs).

Each part says what you should see once it's done. Where a box isn't mentioned, leave its default.

### 4.1. The resource group

1. Search for **Resource groups** and click **Create**.
2. **Subscription:** yours. **Resource group:** `paranoid`. **Region:** **(Europe) Sweden Central**.
3. Click **Review + create**, then **Create**.

You should see `paranoid` in **Resource groups**.

### 4.2. The firewall

A network security group (NSG) that lets in only web traffic. Port 22, SSH, stays closed, so nobody can log in to a server.

1. Search for **Network security groups** and click **Create**.
2. **Resource group:** `paranoid`. **Name:** `paranoid-nsg`. **Region:** **Sweden Central**. Click **Review + create**, then **Create**, and when it's done, **Go to resource**.
3. Under **Settings**, click **Inbound security rules**, then **Add**, three times, once for each row below. In each, set **Source** to **Service Tag** and **Source service tag** to **Internet**, except in the last row, where **Source** is **Any**. Leave **Source port ranges** at `*` and **Destination** at **Any**, set **Service** to **Custom**, and fill in the rest from the row:

   | Destination port ranges | Protocol | Action | Priority | Name                   |
   | ----------------------- | -------- | ------ | -------- | ---------------------- |
   | `80`                    | **TCP**  | Allow  | `100`    | `allow-http`           |
   | `443`                   | **TCP**  | Allow  | `110`    | `allow-https`          |
   | `*`                     | **Any**  | Deny   | `4000`   | `deny-everything-else` |

You should see your three rules, and below them Azure's own three default rules, which you can't change. There's no rule for port 22 or any other port.

### 4.3. The network

1. Search for **Virtual networks** and click **Create**.
2. On **Basics**: **Resource group:** `paranoid`. **Virtual network name:** `paranoid-vnet`. **Region:** **Sweden Central**.
3. On **Security**, leave **Azure Bastion**, **Azure Firewall** and **Azure DDoS Network Protection** off. Each of them costs money every hour.
4. On **IP addresses**, change the address space to `10.42.0.0/24`. Then click the subnet, `default`, to edit it:
   - **Name:** `paranoid-subnet`
   - **Starting address:** `10.42.0.0`, **Size:** `/26`
   - **Network security group:** `paranoid-nsg`

   Click **Save**.

5. Click **Review + create**, then **Create**.

You should see `paranoid-vnet` in the resource group, and in its **Subnets**, `paranoid-subnet` with the security group `paranoid-nsg`.

Azure also turns on a free **network watcher** for the region the first time you make a network there, in a resource group of its own, `NetworkWatcherRG`. Leave it.

### 4.4. The roles

Two custom roles say exactly what GitHub may do, and only in `paranoid`. [The credentials](#the-credentials) says why each permission is there.

1. Open the resource group `paranoid`, click **Access control (IAM)**, then **Add** → **Add custom role**.
2. On **Basics**, leave **Baseline permissions** at **Start from scratch** and click the **JSON** tab.
3. Click **Edit**, select all the text and replace it with the role below, with your subscription ID in place of `<subscription-id>`. Click **Save**, then **Review + create**, then **Create**.

   ```json
   {
     "properties": {
       "roleName": "Paranoid deployer",
       "description": "Lets GitHub Actions create and delete Paranoid VMs, their disks, NICs and public IPs in the resource group paranoid, and start the backstop.",
       "assignableScopes": [
         "/subscriptions/<subscription-id>/resourceGroups/paranoid"
       ],
       "permissions": [
         {
           "actions": [
             "Microsoft.Resources/subscriptions/resourceGroups/read",
             "Microsoft.Resources/subscriptions/resourceGroups/resources/read",
             "Microsoft.Resources/deployments/read",
             "Microsoft.Resources/deployments/write",
             "Microsoft.Resources/deployments/validate/action",
             "Microsoft.Resources/deployments/operations/read",
             "Microsoft.Resources/deployments/operationStatuses/read",
             "Microsoft.Resources/tags/read",
             "Microsoft.Resources/tags/write",
             "Microsoft.Compute/virtualMachines/read",
             "Microsoft.Compute/virtualMachines/write",
             "Microsoft.Compute/virtualMachines/delete",
             "Microsoft.Compute/virtualMachines/instanceView/read",
             "Microsoft.Compute/disks/read",
             "Microsoft.Compute/disks/write",
             "Microsoft.Compute/disks/delete",
             "Microsoft.Compute/locations/operations/read",
             "Microsoft.Network/publicIPAddresses/read",
             "Microsoft.Network/publicIPAddresses/write",
             "Microsoft.Network/publicIPAddresses/delete",
             "Microsoft.Network/publicIPAddresses/join/action",
             "Microsoft.Network/networkInterfaces/read",
             "Microsoft.Network/networkInterfaces/write",
             "Microsoft.Network/networkInterfaces/delete",
             "Microsoft.Network/networkInterfaces/join/action",
             "Microsoft.Network/virtualNetworks/read",
             "Microsoft.Network/virtualNetworks/subnets/read",
             "Microsoft.Network/virtualNetworks/subnets/join/action",
             "Microsoft.Network/networkSecurityGroups/read",
             "Microsoft.Network/networkSecurityGroups/join/action",
             "Microsoft.Network/locations/operations/read",
             "Microsoft.Logic/workflows/triggers/run/action"
           ],
           "notActions": [],
           "dataActions": [],
           "notDataActions": []
         }
       ]
     }
   }
   ```

4. Do the same again for the second role, which can only find and delete:

   ```json
   {
     "properties": {
       "roleName": "Paranoid cleaner",
       "description": "Lets the Paranoid cleanup, Stop Azure and the backstop find and delete Paranoid VMs, their disks, NICs and public IPs in the resource group paranoid.",
       "assignableScopes": [
         "/subscriptions/<subscription-id>/resourceGroups/paranoid"
       ],
       "permissions": [
         {
           "actions": [
             "Microsoft.Resources/subscriptions/resourceGroups/read",
             "Microsoft.Resources/subscriptions/resourceGroups/resources/read",
             "Microsoft.Compute/virtualMachines/read",
             "Microsoft.Compute/virtualMachines/instanceView/read",
             "Microsoft.Compute/virtualMachines/delete",
             "Microsoft.Compute/disks/read",
             "Microsoft.Compute/disks/delete",
             "Microsoft.Compute/locations/operations/read",
             "Microsoft.Network/networkInterfaces/read",
             "Microsoft.Network/networkInterfaces/delete",
             "Microsoft.Network/publicIPAddresses/read",
             "Microsoft.Network/publicIPAddresses/delete",
             "Microsoft.Network/locations/operations/read"
           ],
           "notActions": [],
           "dataActions": [],
           "notDataActions": []
         }
       ]
     }
   }
   ```

If the JSON has a mistake, the editor underlines it in red. You should see both roles in `paranoid`'s **Access control (IAM)** → **Roles**, with the type **CustomRole**. A role can take a few minutes to show up there.

### 4.5. The identities GitHub signs in as

Two managed identities, each trusting one environment of your fork. Neither has a password, key or certificate.

1. Search for **Managed Identities** and click **Create**.
2. **Resource group:** `paranoid`. **Region:** **Sweden Central**. **Name:** `paranoid-deployer`. Click **Review + create**, then **Create**, and when it's done, **Go to resource**.
3. Under **Settings**, click **Federated credentials**, then **Add Credential**, and fill in:
   - **Federated credential scenario:** **GitHub Actions deploying Azure resources**
   - **Organization:** your fork's owner, the `<owner>` of `<owner>/<repo>`
   - **Repository:** your fork's name, the `<repo>`
   - **Entity:** **Environment**, and the environment name `azure`
   - **Name:** `github-azure-environment`

   Leave the audience at `api://AzureADTokenExchange`. Click **Add**.

4. Do the same for a second identity, `paranoid-cleaner`, with the environment name `azure-cleanup` and the credential name `github-azure-cleanup-environment`.

You should see one federated credential on each identity, with the issuer `https://token.actions.githubusercontent.com` and the subject `repo:<owner>/<repo>:environment:azure` on `paranoid-deployer`, and `repo:<owner>/<repo>:environment:azure-cleanup` on `paranoid-cleaner`, with your fork's name exactly as GitHub writes it. Add nothing else: no other credential, and never a client secret or certificate.

### 4.6. The backstop

A Logic App that deletes a server once it has stopped or its lifetime is over, whatever GitHub does. It's defined in [`deploy/azure/backstop.json`](../../deploy/azure/backstop.json), an Azure template.

1. In your fork on GitHub, open `deploy/azure/backstop.json` and click **Copy raw file** (the two squares at the top right of the file).
2. In the portal, search for **Deploy a custom template** and click **Build your own template in the editor**.
3. Select all the text in the editor, paste the file over it and click **Save**.
4. **Resource group:** `paranoid`. Leave **Name** at `paranoid-backstop`. Click **Review + create**, then **Create**.

You should see "Your deployment is complete", and `paranoid-backstop`, a Logic App, in the resource group. Its **Identity** page shows **System assigned** as **On**: that's what the backstop signs in as, again with no secret.

### 4.7. What each identity may do

1. Open the resource group `paranoid`, click **Access control (IAM)**, then **Add** → **Add role assignment**.
2. On **Role**, search for `Paranoid deployer`, select it and click **Next**.
3. On **Members**, choose **Managed identity**, click **Select members**, set **Managed identity** to **User-assigned managed identity**, pick `paranoid-deployer` and click **Select**.
4. Click **Review + assign** twice.
5. Do the same again with the role `Paranoid cleaner` for `paranoid-cleaner`, and once more with `Paranoid cleaner` for the backstop: under **Managed identity**, choose **Logic app** and pick `paranoid-backstop`.

You should see these three on **Access control (IAM)** → **Role assignments**, each with the scope **This resource**, and nothing else from Paranoid: no role on the subscription, and no built-in role such as Contributor or Owner.

### 4.8. The budget alert

A budget emails you when Paranoid's costs rise. It's a late warning only: Azure checks costs about once a day, and a budget never stops anything.

1. Open the resource group `paranoid`, and under **Cost Management** click **Budgets**, then **Add**.
2. **Name:** `paranoid`. **Reset period:** **Monthly**. **Amount:** `5`, in your billing currency, such as USD or EUR. Click **Next**.
3. Under **Alert conditions**, add three rows: **Actual** at `50` %, **Actual** at `100` %, and **Forecasted** at `100` %. Under **Alert recipients (email)**, enter your email address. Click **Create**.

You should see `paranoid` in **Budgets**. If Azure says the cost data isn't ready yet, which can happen for up to 48 hours on a new subscription, come back later: the deploys work without it.

### 4.9. The values for GitHub

Collect these for step 5. None of them is a secret.

| Variable                | Where it goes                             | Where to find it                                                                                              |
| ----------------------- | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `AZURE_CLIENT_ID`       | Environment `azure`                       | `paranoid-deployer`'s **Overview** → **Client ID**                                                            |
| `AZURE_CLIENT_ID`       | Environment `azure-cleanup`               | `paranoid-cleaner`'s **Overview** → **Client ID**. The same name as in `azure`, with the other identity's ID  |
| `AZURE_TENANT_ID`       | Environments `azure` and `azure-cleanup`  | **Microsoft Entra ID** → **Overview** → **Tenant ID**, from step 3                                            |
| `AZURE_SUBSCRIPTION_ID` | Environments `azure` and `azure-cleanup`  | **Subscriptions** → yours → **Subscription ID**, from step 3                                                  |
| `AZURE_RESOURCE_GROUP`  | Environments `azure` and `azure-cleanup`  | `paranoid`                                                                                                    |
| `AZURE_REGION`          | Repository variable, not an environment's | `swedencentral` for Sweden Central. Another region's name is in [Costs](#costs), such as `germanywestcentral` |

## 5. Connect your fork to Azure

Now your fork gets its two **environments**, the IDs of the identities in them, and a shorter log retention.

Why the environments matter: Azure lets in only runs that use them, and they decide who can start a deploy. `azure` lets only `main` deploy, and every deploy waits until you approve it, so nobody else can start a server on your account, even someone who can start workflows in your fork. Clean up and stop use `azure-cleanup`, also `main` only, with no approval: they can only delete, and the hourly cleanup mustn't wait for you. Each environment holds the IDs of its own identity, so only its jobs can read them.

This needs your fork to stay public. In GitHub's [deployments and environments reference](https://docs.github.com/en/actions/reference/workflows-and-actions/deployments-and-environments), required reviewers work on the Free, Pro and Team plans only in public repositories, and environments in private repositories need Pro, Team or Enterprise. So:

- **A public fork,** on any plan, has both: the `main` limit and your approval.
- **A private copy on Pro or Team** keeps the `main` limit, but deploys no longer wait for your approval.
- **A private copy on GitHub Free** has no environments at all. Azure trusts only runs that use `azure` or `azure-cleanup`, so deploys, cleanups and stops can't sign in: they fail rather than run unprotected. The backstop in Azure still deletes servers.

### The environments and the region

1. **The `azure` environment:** in your fork, go to **Settings** → **Environments** → **New environment**, name it `azure` and click **Configure environment**. Then:
   1. Tick **Required reviewers**, type your own GitHub username in the box below it and pick yourself.
   2. Leave **Prevent self-review** unticked. You start the deploys yourself, and with it ticked, you couldn't approve them.
   3. Under **Deployment branches and tags**, choose **Selected branches and tags**, click **Add deployment branch or tag rule**, enter `main` and click **Add rule**.
   4. Click **Save protection rules**.
   5. Under **Environment variables**, click **Add environment variable** for each of `AZURE_CLIENT_ID`, `AZURE_TENANT_ID`, `AZURE_SUBSCRIPTION_ID` and `AZURE_RESOURCE_GROUP`, with the values from [step 4.9](#49-the-values-for-github). Here `AZURE_CLIENT_ID` is `paranoid-deployer`'s.
2. **The `azure-cleanup` environment:** back in **Settings** → **Environments**, click **New environment**, name it `azure-cleanup` and click **Configure environment**. Don't tick **Required reviewers**. Under **Deployment branches and tags**, choose **Selected branches and tags** and add the rule `main` as above. Add the same four environment variables, but with `paranoid-cleaner`'s client ID as `AZURE_CLIENT_ID`.
3. **The region:** go to **Settings** → **Secrets and variables** → **Actions** → **Variables** → **New repository variable**, and add `AZURE_REGION`, for example `swedencentral`.

You should see **Settings** → **Environments** list `azure`, with **1 protection rule**, the branch rule `main` and four variables, and `azure-cleanup` with the branch rule `main` and four variables. **Settings** → **Secrets and variables** → **Actions** → **Variables** lists `AZURE_REGION`. There are no secrets to add.

### Keep the logs for 1 day

Your fork is public, so **anyone can read its workflow logs**, including each deploy's server address and when it shuts down. Paranoid's workflows never print a secret, because there's none, but there's no reason to keep the logs around. GitHub keeps them 90 days unless you change it:

1. In your fork, go to **Settings** → **Actions** → **General**.
2. Under **Artifact and log retention**, enter `1`.
3. Click **Save**.

You should see "1 days" there. Runs older than a day then lose their logs. To delete a run's logs at once, open the run, click **⋯** at the top right and **Delete all logs**.

## 6. Optional settings

Everything works with the defaults. To change one, add a repository variable, for example:

```bash
gh variable set LIFETIME_MINUTES --body 30 --repo <owner>/<repo>
```

The **Deploy to Azure** workflow's inputs win over the variables, and the variables over the defaults. The settings every provider shares, the number of invites, the lifetime, the outbound limit and the cost limit, are in the index's [shared repository variables](README.md#shared-repository-variables). Azure's own:

| Name            | Default                           | What it does                                                                                                                                                                                |
| --------------- | --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `AZURE_REGION`  | `swedencentral`                   | The region of the network from step 4, one of those in [Costs](#costs). To change it, [remove everything](#removing-everything) and do step 4 again in the new region.                      |
| `AZURE_VM_SIZE` | `Standard_B2ats_v2`               | [VM size](https://learn.microsoft.com/azure/virtual-machines/sizes/general-purpose/basv2-series). `Standard_B1s` also works. For the Arm-based `Standard_B2pts_v2`, also set `AZURE_IMAGE`. |
| `AZURE_IMAGE`   | `Debian:debian-13:13-gen2:latest` | The Debian 13 image, as `publisher:offer:sku:version`. For an Arm size, use Debian's Arm image: `az vm image list --publisher Debian --offer debian-13 --all -o table` lists them.          |

Never put a password or token in a variable: variables are shown in logs and to anyone who can read the repository. Paranoid's Azure deploys need none.

The app uses Google's STUN servers unless `VITE_ICE_SERVERS` in [`packages/client-app/.env`](../../packages/client-app/.env) says otherwise. To use your own, change it in your fork and commit it. It isn't a secret: it's built into the app that every visitor downloads.

## 7. Start a server

1. In your fork, go to **Actions** → **Deploy to Azure** → **Run workflow**.
2. Keep **Use workflow from** on `main`. Optionally fill in the number of invites and the lifetime. Click **Run workflow**.
3. Click the run that appears. It shows **Waiting** and "This workflow is waiting for … to be approved." Check that it's the run you just started, on `main`.
4. Click **Review deployments**, tick **azure** and click **Approve and deploy**. If you didn't start this run, click **Reject** instead. Nothing has started yet, and nothing does.
5. Setting up the server takes about 5 to 10 minutes, because it installs and builds the app itself.
6. When the run is green, its **Summary** shows the URL, `https://<ip-with-dashes>.sslip.io`, when the server shuts down at the latest, and the most it can cost.

Or with `gh`:

```bash
gh workflow run deploy-azure.yml --ref main --repo <owner>/<repo> -f max_invites=5 -f lifetime_minutes=60
```

Open the URL, create an invite and open it in a second browser or on another device, such as your phone. The chat starts once both are connected.

Anyone who has the URL can create invites, which use up `max_invites`. In a public fork, anyone can read the run summary and logs for the day they're kept (see [Keep the logs for 1 day](#keep-the-logs-for-1-day)).

A deploy you haven't approved yet holds up only the next deploy. Clean up Azure never waits for it, and Stop Azure cancels it.

## 8. Stop it

- **Stop it now:** **Actions** → **Stop Azure** → **Run workflow** on `main` deletes every Paranoid server, with its disk, NIC and public IP, right away, without waiting for an approval. It also cancels a deploy that's waiting or running. Chats that have started keep working. Or: `gh workflow run stop-azure.yml --ref main --repo <owner>/<repo>`.
- **On its own:** the server powers off once the last invite is finished, or at the end of its lifetime. A powered-off VM is still billed, so two things delete it:
  - **the backstop,** in Azure, checks the server every 2 minutes and deletes it once it's stopped or its lifetime is over. Each deploy starts it, and it also runs once a day for anything left over. It doesn't depend on GitHub at all.
  - **Clean up Azure,** in GitHub, runs every hour, at 5 past, and deletes Paranoid servers that are off or past their lifetime, and any disk, NIC or IP address left without a server once it's past its lifetime too. You can also run it by hand from the Actions tab.

Starting **Deploy to Azure** again first deletes any Paranoid server that's left, so there's only ever one.

GitHub can delay scheduled workflows, sometimes by more than an hour, and turns them off in a repository that has had no activity for 60 days. That's why the backstop exists.

## Costs

Checked on 2026-11-20 with Microsoft's [retail prices API](https://prices.azure.com/api/retail/prices), which the [pricing pages](https://azure.microsoft.com/en-us/pricing/details/virtual-machines/linux/) use. Pay-as-you-go prices in USD, without VAT. Azure bills in your own currency at its exchange rate. The same prices are in [`deploy/azure/prices.json`](../../deploy/azure/prices.json), which [`fetch-prices.sh`](../../deploy/azure/fetch-prices.sh) refreshes.

What a server is made of, per hour:

| Part                                       | `swedencentral` | `germanywestcentral` | `northeurope` | `westeurope` |
| ------------------------------------------ | --------------- | -------------------- | ------------- | ------------ |
| VM `Standard_B2ats_v2` (2 CPUs, 1 GiB)     | $0.00972        | $0.0108              | $0.0102       | $0.0108      |
| VM `Standard_B1s` (1 CPU, 1 GiB)           | $0.0108         | $0.012               | $0.0113       | $0.012       |
| VM `Standard_B2pts_v2` (2 Arm CPUs, 1 GiB) | $0.0086         | $0.0096              | $0.0092       | $0.0096      |
| Disk, Standard SSD 32 GiB ($2.40 a month)  | $0.0033         | $0.0033              | $0.0033       | $0.0033      |
| Public IPv4 address, static                | $0.005          | $0.005               | $0.005        | $0.005       |
| **Total with the default size**            | **$0.018**      | **$0.019**           | **$0.019**    | **$0.019**   |

- **Outbound traffic:** the first 100 GB a month are free, for all your Azure use together. After that, $0.087 per GB from these regions. Inbound traffic is free. See [bandwidth pricing](https://azure.microsoft.com/en-us/pricing/details/bandwidth/).
- **A stopped VM costs as much as a running one** until it's deleted. The disk and IP address cost until they're deleted too.
- **The backstop** uses Logic Apps' built-in actions, of which the first 4,000 a month are free, then $0.000025 each. An hour-long deploy uses about 100.
- **Free:** the NSG, the network, the managed identity, the network watcher and the budget.
- **With the free account**, the VM's hours are covered for 12 months (750 hours a month of `Standard_B2ats_v2`, `Standard_B1s` or `Standard_B2pts_v2`), and the $200 credit covers the rest in the first 30 days.

**Worst case for one deploy.** Before starting anything, **Deploy to Azure** works out the most the deploy could cost: every started hour of the lifetime plus 2 hours for the cleanup, at the hourly price, plus outbound traffic at `MAX_EGRESS_MBIT` for the whole lifetime, without the free 100 GB. It refuses the deploy if that's above `MAX_DEPLOY_COST_USD`, $1 by default (see [The cost limit](README.md#the-cost-limit)). With the defaults in `swedencentral`:

| Lifetime           | Worst case | Allowed with the default $1 limit                                                                       |
| ------------------ | ---------- | ------------------------------------------------------------------------------------------------------- |
| 60 minutes         | $0.13      | Yes                                                                                                     |
| 24 hours, the most | $2.35      | No: the longest that fits is 600 minutes. Or set `MAX_DEPLOY_COST_USD` to 3, or lower `MAX_EGRESS_MBIT` |

A typical deploy of an hour, deleted within minutes of shutting down, costs about $0.02.

**Worst case for a month.** There's only ever one server. If it were never deleted, it would cost **$13.15** a month in `swedencentral`. If you deployed nonstop all month with traffic at the 2 Mbit/s limit the whole time, that's 657 GB, so about **$62**.

### Where to see the bill

- **Your costs:** in the portal, search for **Cost Management** → **Cost analysis**. Set the scope to the resource group `paranoid` to see only Paranoid. Costs show up after 8 to 24 hours.
- **The free account's credit and free services:** search for **Subscriptions**, open yours, and see **Overview**, or the **Free services** page.
- **Invoices:** **Cost Management + Billing** → **Invoices**.

### The budget alert

You made a budget, `paranoid`, for the resource group in [step 4.8](#48-the-budget-alert): **Cost Management** → **Budgets**, with the scope set to `paranoid`. It emails you at 50% and 100% of 5 a month, in your billing currency, and when Azure forecasts 100%. You can change the amount or the email addresses there. To also watch everything else in your subscription, create a budget for the whole subscription on the same page.

## Checking nothing is left

In the portal, search for **Resource groups** and open `paranoid`. Between deploys it should hold only these, which cost nothing:

- `paranoid-deployer` and `paranoid-cleaner` (managed identities), `paranoid-backstop` (Logic App), `paranoid-nsg` (network security group), and `paranoid-vnet` (virtual network). Azure's free network watcher is in a resource group of its own, `NetworkWatcherRG`.

There should be **no** virtual machine, disk, network interface or public IP address named `paranoid-<number>…`. To check the whole subscription, search for **All resources** and filter by the tag `app` : `paranoid`.

To see what the backstop did, open `paranoid-backstop` → **Run history**.

If a server is left, run **Stop Azure**, or delete it in the portal: open the virtual machine, click **Delete**, and tick its disk, network interface and public IP address to delete them with it.

## The credentials

There's nothing to leak, so there's nothing to rotate or revoke:

- **GitHub proves who's asking.** Each run of the deploy, stop and cleanup jobs gets a short-lived token from GitHub, signed by GitHub, saying which repository, branch and environment it comes from. Only those jobs may ask for one (`id-token: write`).
- **Azure checks it.** `paranoid-deployer` accepts only tokens for `repo:<owner>/<repo>:environment:azure`, and `paranoid-cleaner` only for `repo:<owner>/<repo>:environment:azure-cleanup`. Both environments only allow `main`, and the workflows only run when started by hand or on their schedule, never from a pull request, so no fork or pull request can sign in.
- **You approve every deploy.** A job can only use `azure` once you, its required reviewer, approve it. So the identity that can start servers is only ever used by deploys you approved. The one that runs without approval, `paranoid-cleaner`, can only delete.
- **Azure gives a short-lived login back,** valid for about an hour and for that run only. Nothing is stored in GitHub.
- **The server never gets any Azure credentials.** It doesn't use Azure's API: it only powers itself off, and the backstop or GitHub Actions deletes it.

What `paranoid-deployer` may do, with the role _Paranoid deployer_, only in the `paranoid` resource group:

| Permission                                                                                                      | Why                                                                                                                           |
| --------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `Microsoft.Resources/subscriptions/resourceGroups/read`, `resourceGroups/resources/read`                        | Reading the resource group and finding Paranoid's resources in it                                                             |
| `Microsoft.Resources/deployments/read`, `write`, `validate/action`, `operations/read`, `operationStatuses/read` | Creating the NIC and VM from [`server.json`](../../deploy/azure/server.json). A template can only create what the role allows |
| `Microsoft.Resources/tags/read`, `write`                                                                        | Tagging the VM's disk, which Azure creates untagged                                                                           |
| `Microsoft.Compute/virtualMachines/read`, `write`, `delete`, `instanceView/read`                                | Creating, listing with their power state, and deleting VMs                                                                    |
| `Microsoft.Compute/disks/read`, `write`, `delete`                                                               | The VM's disk                                                                                                                 |
| `Microsoft.Network/publicIPAddresses/read`, `write`, `delete`, `join/action`                                    | The VM's public IP address                                                                                                    |
| `Microsoft.Network/networkInterfaces/read`, `write`, `delete`, `join/action`                                    | The VM's NIC                                                                                                                  |
| `Microsoft.Network/virtualNetworks/read`, `subnets/read`, `subnets/join/action`                                 | Putting the NIC on the network from step 4                                                                                    |
| `Microsoft.Network/networkSecurityGroups/read`, `join/action`                                                   | Using the subnet's firewall. It can't change it                                                                               |
| `Microsoft.Compute/locations/operations/read`, `Microsoft.Network/locations/operations/read`                    | Waiting for Azure to finish creating or deleting something                                                                    |
| `Microsoft.Logic/workflows/triggers/run/action`                                                                 | Starting the backstop for a new server                                                                                        |

It can't change the firewall or the network, so it can't open port 22. It can't give anyone permissions, change identities, run commands on a VM, install VM extensions or change the backstop.

`paranoid-cleaner` and the backstop have the role _Paranoid cleaner_, also only in `paranoid`: reading the resource group and its resources, reading VMs (with their power state), disks, NICs and public IPs and deleting them, and waiting for Azure to finish. It can't create or change anything.

## Troubleshooting

The run's log says which step failed and why. The errors every provider shares, such as the preflight, waiting for your approval, the cost limit, "didn't come up in time" and the HTTPS certificate, are in [What every guide shares](README.md#troubleshooting). These are Azure's own.

| What you see                                                                                      | What to do                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The preflight says `AZURE_CLIENT_ID`, `AZURE_TENANT_ID` or `AZURE_SUBSCRIPTION_ID` isn't set      | They're **environment** variables, of both `azure` and `azure-cleanup`, not repository variables or secrets, with each environment's own `AZURE_CLIENT_ID`. Set them as in [step 5](#5-connect-your-fork-to-azure).                                                                                                                                                                                                                                                         |
| `AADSTS700213` or `AADSTS70021`, "No matching federated identity record found"                    | Azure didn't recognize the run. Check that you started it on `main`, that the environments are named `azure` and `azure-cleanup`, that each environment's `AZURE_CLIENT_ID` is its own identity's (`paranoid-deployer` in `azure`, `paranoid-cleaner` in `azure-cleanup`), and that each identity's federated credential has your fork's owner and name exactly as GitHub writes them, capitals included ([step 4.5](#45-the-identities-github-signs-in-as)). Fix it there. |
| `AuthorizationFailed` right after the setup                                                       | Azure takes a few minutes to spread a new role everywhere. Wait 5 minutes and run it again. If it keeps happening, check that `AZURE_RESOURCE_GROUP` is `paranoid` in both environments, that the roles' JSON is as in [step 4.4](#44-the-roles), and that each identity has its role ([step 4.7](#47-what-each-identity-may-do)).                                                                                                                                          |
| `MissingSubscriptionRegistration`                                                                 | A service isn't registered yet. Register the five in [step 3](#3-prepare-the-account).                                                                                                                                                                                                                                                                                                                                                                                      |
| `SkuNotAvailable`, `ZonalAllocationFailed` or "capacity"                                          | Azure has no room for that VM size in the region right now. Try again later, or set `AZURE_VM_SIZE` to `Standard_B1s`.                                                                                                                                                                                                                                                                                                                                                      |
| `QuotaExceeded` or "Operation could not be completed as it results in exceeding approved … quota" | New subscriptions have small limits on CPUs per VM family. In the portal, search for **Quotas** → **Compute**, find the family (for example _Standard Basv2 Family vCPUs_) in your region and request 2 or more.                                                                                                                                                                                                                                                            |
| "has no price for … in …"                                                                         | The region or size isn't in [`prices.json`](../../deploy/azure/prices.json). Use one from [Costs](#costs), or add it with `fetch-prices.sh` and commit it.                                                                                                                                                                                                                                                                                                                  |
| An image isn't found                                                                              | Debian may have renamed it. List them with `az vm image list --publisher Debian --offer debian-13 --all -o table` in Cloud Shell (the `>_` icon in the portal's top bar) and set `AZURE_IMAGE`.                                                                                                                                                                                                                                                                             |
| Your subscription is disabled                                                                     | The free account's 30 days or $200 are over. Upgrade it to pay-as-you-go, as in [step 2](#2-sign-up-for-azure).                                                                                                                                                                                                                                                                                                                                                             |
| A server stays _Stopped_ and isn't deleted                                                        | Open `paranoid-backstop` → **Run history** to see what it did, and run **Stop Azure** or **Clean up Azure** by hand. If GitHub disabled Clean up Azure after 60 days without activity, enable it in the Actions tab.                                                                                                                                                                                                                                                        |
| **Budgets** says the cost data isn't ready                                                        | A new subscription can take up to 48 hours. Make the budget of [step 4.8](#48-the-budget-alert) later; the deploys work without it.                                                                                                                                                                                                                                                                                                                                         |

## Removing everything

Do these in this order, in your fork and then in the [Azure portal](https://portal.azure.com). Each Azure step is needed before the next: a role can't be deleted while it's assigned, and the budget and roles aren't inside the resource group.

1. **Your fork:** delete the `azure` and `azure-cleanup` environments (**Settings** → **Environments** → each one → **Delete environment**), which deletes their variables too. Then delete the repository variables `AZURE_REGION`, and `AZURE_VM_SIZE` and `AZURE_IMAGE` if you set them (**Settings** → **Secrets and variables** → **Actions** → **Variables**). Without the environments, no deploy, cleanup or stop can sign in to Azure any more, and the hourly cleanup no longer starts.
2. **The budget:** open the resource group `paranoid`, then **Budgets**, click `paranoid` and **Delete budget**.
3. **The role assignments:** in `paranoid`, open **Access control (IAM)** → **Role assignments**. Tick `paranoid-deployer`, `paranoid-cleaner` and `paranoid-backstop`, click **Delete** and confirm with **Yes**.
4. **The roles:** on the **Roles** tab of the same page, set **Type** to **CustomRole**. For `Paranoid deployer` and then `Paranoid cleaner`, click **…** at the end of its row, then **Delete**, and confirm with **Yes**. If Azure says the role still has assignments, wait a minute after step 3 and try again.
5. **The resource group:** open **Resource groups** → `paranoid` → **Delete resource group**, type `paranoid` to confirm and click **Delete**. This deletes everything still in it: any server with its disk, NIC and IP address, the two identities with their federated credentials, the backstop, the network and the firewall. It takes a few minutes.
6. **The network watcher**, if you like: it's free, and Azure made it in `NetworkWatcherRG`, outside `paranoid`. If you have no other virtual network in that region, open **Resource groups** → `NetworkWatcherRG` and delete `NetworkWatcher_<region>`, or the whole group if that's all it holds.

The registered services from step 3 stay registered. That costs nothing and does nothing on its own.

Then check that nothing of Paranoid's is left, including what was never in the resource group:

- **Resource groups** no longer lists `paranoid`, and **All resources**, with `paranoid` in the filter box, lists nothing.
- **Subscriptions** → yours → **Access control (IAM)** → **Roles**, with **Type** set to **CustomRole**, lists no `Paranoid deployer` or `Paranoid cleaner`.
- **Cost Management** → **Budgets**, with the scope set to your subscription, lists no `paranoid`.
- **Microsoft Entra ID** → **Enterprise applications**, with **Application type** set to **Managed Identities** and `paranoid` in the search box, lists nothing. Paranoid made no app registrations, so **App registrations** has nothing of it either.

Azure's Activity Log keeps its record of these changes for 90 days, and it can't be deleted (see [Privacy](#privacy)).

If you want to close your Azure account, first wait for the last invoice, then follow [Cancel your Azure subscription](https://learn.microsoft.com/azure/cost-management-billing/manage/cancel-azure-subscription): **Subscriptions** → your subscription → **Cancel subscription**. A free account you don't upgrade is disabled on its own after 30 days.

## Privacy

What every provider's server keeps, and what others can see, is in [What every guide shares](README.md#privacy). On Azure, Paranoid also turns on no Azure logging: no NSG flow logs, no Azure Monitor agent or other VM extensions, and no boot diagnostics, which would save the server's console output.

- **Microsoft**, as the network provider, can see which IP addresses connect to the server, but not message contents.
- **Azure's Activity Log** records every change to your resources, such as creating and deleting a server, for 90 days. It records management calls, not your users' traffic, and it can't be turned off. See it by searching for **Activity log**.

## What a deploy does

[`deploy-azure.yml`](../../.github/workflows/deploy-azure.yml):

1. Runs the [deploy preflight](../../.github/actions/deploy-preflight/README.md) with [`requirements.json`](../../deploy/azure/requirements.json): once before asking for your approval, which also refuses a run started by anyone without admin permission on your fork, and again once approved, for the `azure` environment's own variables. Then it checks the workflow's inputs ([`settings.sh`](../../deploy/azure/settings.sh)), before it changes anything.
2. Works out the worst-case cost from [`prices.json`](../../deploy/azure/prices.json), with the shared [`packages/deploy`](../../packages/deploy/src/cli.ts), and stops if it's above `MAX_DEPLOY_COST_USD`.
3. Installs the Azure CLI 2.92.0 from Microsoft's package repository, after checking the package's checksum ([`setup-az`](../../.github/actions/setup-az/action.yml)), with its telemetry off, and signs in to Azure as `paranoid-deployer` with Microsoft's [`azure/login`](https://github.com/Azure/login) action, through OIDC. The job uses the `azure` environment, so it only started once you approved it.
4. Deletes any existing Paranoid server, running or off, with its disk, NIC and public IP ([`delete-servers.sh`](../../deploy/azure/delete-servers.sh)).
5. Creates ([`create-server.sh`](../../deploy/azure/create-server.sh)):
   - a static public IPv4 address, `paranoid-<run id>-ip`. The VM only sees a private address, so its hostname, `<ip-with-dashes>.sslip.io`, is worked out here and passed to it;
   - from [`server.json`](../../deploy/azure/server.json), the NIC `paranoid-<run id>-nic` on the network from step 4, and the VM `paranoid-<run id>` with its disk `paranoid-<run id>-disk`, and [`deploy/server/cloud-init.yaml`](../../deploy/server/cloud-init.yaml) as its setup data. Deleting the VM deletes the disk, NIC and IP with it. Its login is a throwaway SSH key whose private half is deleted at once, with password login off, and VM extensions and boot diagnostics are off.
   - Everything is tagged `app=paranoid`, `run`, `created` and `expires` (when it was made and when its lifetime ends, in Unix seconds) and `commit`.
6. Starts the backstop for the new server.
7. Waits up to 15 minutes for `https://<host>/healthz` and a socket.io handshake. If they don't come up, it deletes the server and fails, with the reason from the last attempt.

What runs on the server is the same on every provider: see [What runs on the server](README.md#what-runs-on-the-server). On Azure the VM only sees a private address, so the deploy works out its public hostname from the static IP and passes it in as `PARANOID_HOST`, as step 5 above says.

The backstop, [`backstop.json`](../../deploy/azure/backstop.json), lists the VMs tagged `app=paranoid`, checks each every 2 minutes, and deletes it, its NIC, IP address and disk once Azure has finished creating it and it's stopped or deallocated, or once it's past its `expires` tag. [`cleanup-azure.yml`](../../.github/workflows/cleanup-azure.yml) does the same from GitHub every hour, as `paranoid-cleaner`: it runs on the default branch, which can't use the `azure-cleanup` environment, so it starts itself on `main`, which can. [`stop-azure.yml`](../../.github/workflows/stop-azure.yml) deletes every Paranoid server, as `paranoid-cleaner`.

Deploy to Azure and Stop Azure share a concurrency group, so two deploys never overlap, and Stop Azure cancels a deploy that's running or waiting for your approval. The cancelled deploy's last step deletes its own server, and then Stop Azure deletes whatever is left. Clean up Azure has a group of its own, so a deploy waiting for your approval never holds it up. A cleanup can run while a deploy is creating its server, so it leaves alone what a deploy is making: a VM counts as stopped only once Azure has finished creating it, and a disk, NIC or IP address without a VM is deleted only once its `expires` has passed.
