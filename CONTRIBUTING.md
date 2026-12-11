# Contributing

Paranoid has three long-lived branches, and changes move through them in one direction, `dev` → `staging` → `main`:

- **`dev`** is the default branch. All work lands here.
- **`staging`** is the next release, where this repository's deploys are tried for real before they're released. It only ever receives `dev`.
- **`main`** holds what has been released. It only ever receives `staging`, so it only gets deploys that have worked.

## The rules

|                                | Into `dev`                                                                                                                                                                             | Into `staging`                                                     | Into `main`                                                     |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ | --------------------------------------------------------------- |
| Allowed source                 | A PR that links an open issue, a `hotfix/*` branch in this repository, or a [Dependabot](#dependabot) update                                                                           | `dev` of this repository                                           | `staging` of this repository                                    |
| Direct pushes                  | Refused, for everyone                                                                                                                                                                  | Refused, unless they fast-forward to the commit of a passing PR    | Refused, unless they fast-forward to the commit of a passing PR |
| Force-pushes and deletion      | Refused, for everyone                                                                                                                                                                  | Refused, for everyone                                              | Refused, for everyone                                           |
| Must be up to date with target | Yes                                                                                                                                                                                    | Yes                                                                | Yes                                                             |
| Checks that must pass          | `Lint, format, typecheck, test & build`, `End-to-end tests (chromium)`, `(firefox)` and `(webkit)`, `PR rules`, and [CodeQL](README.md#continuous-integration)'s code scanning results | The same, with the full dependency audit                           | The same, with the full dependency audit                        |
| How it lands                   | Rebase and merge                                                                                                                                                                       | Fast-forward, with [Promote to staging](#promoting-dev-to-staging) | Fast-forward, with [Release](#releasing-staging-to-main)        |
| Who merges                     | The maintainer                                                                                                                                                                         | The maintainer                                                     | The maintainer                                                  |

CI skips the work a PR's changes can't affect, and a skipped check counts as passing. This is intended. Which checks run for which changed files is in the README's ["Continuous integration"](README.md#continuous-integration), and the filter itself is the "Decide which jobs run" step in [`ci.yml`](.github/workflows/ci.yml).

A PR with no changed files skips both CI jobs. It fails `PR rules` unless it's a draft, and the `End-to-end tests` checks are never reported, so an empty PR can't get through by skipping CI. GitHub won't merge a draft.

## When a PR can merge

A PR merges only when both are true:

- It's up to date with its base branch: the base's latest commit is in the PR's history.
- Every required check has passed on the PR's current head commit.

A PR that falls behind its base can't merge, even if its checks passed before. This holds for the maintainer too, since the rulesets have no bypass. Once you bring it up to date, its head is a new commit, CI runs again, and the PR stays blocked until the required checks pass on that commit.

When a PR is behind, rebase it onto its base and push:

```bash
git fetch origin
```

```bash
git rebase origin/dev
```

```bash
git push --force-with-lease
```

Or press "Update branch" on the PR and pick "Update with rebase", not "Update with merge commit": PR branches stay linear, like `dev` and `main`. After GitHub rebases the branch, fetch and reset or rebase your local branch onto it before pushing again.

GitHub's rebase drops empty commits, but `git rebase` keeps them. So "Update branch" on a draft PR that holds only its empty "Start" commit moves the branch to the base's tip, and GitHub then closes the PR because it has no commits. Rebase such a PR with `git rebase` instead, or don't update it until it has a real commit. If it was already closed, push a new commit to its branch and reopen it.

## Opening a pull request

1. Find or open an issue, and start your branch from `dev`. Name it `<TICKET_NUMBER>-<name>`, for example `2-peers-stuck-connecting`. Start each commit message with the ticket number and a space, without `#`: `2 Reconnect peers that get stuck`. Git deletes lines that start with `#` as comments whenever it opens a message in your editor, such as when a rebase stops on a conflict, so a `#N` subject would be lost. Commits on a `hotfix/*` branch have no ticket number, and [Dependabot](#dependabot)'s start with `Dependabot:`. Commits already pushed, in `dev`, `main` or an open PR, keep their `#N` subject. New commits use `N`. If git opens a `#N` message in the editor, restore its subject.
2. Open the PR against `dev`, with `Closes #N`, `Fixes #N` or `Resolves #N` in its description. The issue has to be open. It closes when the PR merges. Title the PR with its branch name, for example `97-dependency-audit`, and add a colon and a few words when the name doesn't explain the PR: `85-deploy-hetzner: Hetzner Cloud in the EU`. A hotfix PR uses its `hotfix/<name>` branch the same way.
3. Keep the branch up to date by rebasing, with `git rebase origin/dev` or the "Update with rebase" option on the PR (see [When a PR can merge](#when-a-pr-can-merge), including why not to use that option on a PR whose only commit is empty).

When an issue is too big for one PR, split it. Pieces that can't really be built on their own, because they depend on each other or only make sense together, become [sub-issues](https://docs.github.com/en/issues/tracking-your-work-with-issues/using-issues/adding-sub-issues) of the original issue (`gh issue create --parent <N>`, or `gh issue edit <N> --add-sub-issue <CHILD>` for an existing issue). Work that can be built on its own becomes a separate issue. The same goes for whatever a PR leaves undone: move it to a sub-issue or a separate issue before the PR merges.

Run the checks listed in the [README](README.md#scripts) before pushing. CI runs the end-to-end tests in Chromium, Firefox and WebKit on every PR that changes a package or what installs them ([which files](README.md#continuous-integration)). If a browser fails on a ready PR, move the PR to draft and add a comment saying which browser and test failed.

## Answering review comments

The maintainer reviews PRs on GitHub. Answer every comment on your PR, whether it's a comment on a line, a review or a plain PR comment, on GitHub in that comment's thread, so the PR records what was asked and what came of it. Reviews and plain PR comments have no threads, so answer them with a PR comment that quotes them.

- When the answer is about code, link the commit (`https://github.com/<owner>/<repo>/commit/<sha>`) or a permalink to the line (`https://github.com/<owner>/<repo>/blob/<sha>/<path>#L<n>`), not a branch, which moves.
- Answer questions right away.
- For a requested change, reply once a solution is found. If it changed code, push it and reply with what changed and the commit link. If it didn't, reply with the resolution.

Claude Code sessions follow the same rule, with the `gh` commands in the [`pull-requests` skill](.claude/skills/pull-requests/SKILL.md). A session turns on PR monitoring for its PR if its environment has it (in the Claude desktop app, the PR's Auto-fix switch), so it's woken by new comments, CI failures and merge conflicts. Otherwise it checks its PR's comments whenever it's resumed and before marking the PR ready. It fixes a CI failure its own change caused, but reports one in something the PR didn't touch, such as a flaky test or the CI setup, on the PR and to you first.

## Rebasing PRs after a merge

A PR has to be up to date with its base to merge, so each merge leaves every other open PR behind. After merging, the maintainer catches them up with the `rebase-prs` Claude Code skill ([`.claude/skills/rebase-prs`](.claude/skills/rebase-prs/SKILL.md)), which sessions run after each merge. Without Claude Code, run its script from the repository root:

```bash
node .claude/skills/rebase-prs/rebase-prs.mts
```

It goes through the open PRs into `dev` and rebases each one that has fallen behind, the same as "Update with rebase" on the PR. Add `--dry-run` to only print what it would do. It never looks at `staging` or `main`, which only take the promote and release PRs.

- **Drafts are skipped.** Their author is still pushing to them, and a draft can't merge anyway. Rebase it yourself before marking it ready.
- **PRs from forks, the promote PR from `dev` and the release PR from `staging` are skipped.** Rebasing them would rewrite `dev` or `staging`.
- **A PR that conflicts is left unchanged** and gets one comment saying it needs a manual rebase. The comment is edited once the conflict is gone, and a later conflict gets a new one.
- **A PR that's up to date is left alone**, whatever state its checks are in.
- **[Dependabot](#dependabot)'s PRs aren't rebased by the script.** Dependabot stops updating a PR once someone else pushes to its branch, so when one is behind or conflicts, the script comments `@dependabot rebase` and Dependabot rebases it itself.

It acts as whoever `gh` is signed in as, so the rebased commits and the comments come from that account. A push made with a user's login starts CI, so each rebased PR gets its checks again. A GitHub Actions workflow couldn't do the same without a GitHub App or a token in a secret, because pushes made with a workflow's own `GITHUB_TOKEN` don't start workflows.

The rebase rewrites the PR branch on GitHub, so your next `git push --force-with-lease` is rejected: your local branch no longer matches. Don't force it. Fetch, put your local commits on top of the rebased branch, and push again:

```bash
git fetch origin
```

```bash
git rebase origin/<your-branch>
```

```bash
git push --force-with-lease
```

If you have no local commits that aren't pushed, `git reset --hard origin/<your-branch>` does the same.

## Your email address

Everything you push stays public, and a commit on a pull request can't be removed afterwards, even if the pull request closes. That includes the commit's author and committer addresses.

- Commit with your [GitHub noreply address](https://docs.github.com/en/account-and-profile/setting-up-and-managing-your-personal-account-on-github/managing-email-preferences/setting-your-commit-email-address).
- Turn on "Keep my email addresses private" and "Block command line pushes that expose my email" in your [email settings](https://github.com/settings/emails) before opening a pull request. GitHub creates some commits for you, such as "Update branch", "Rebase and merge" and the test merge for every open pull request. Without that setting they carry your account's address, whatever your local git settings say.

## Reporting a security vulnerability

Don't open a public issue, pull request or discussion about a vulnerability. Paranoid is an end-to-end encrypted chat, and a public report could put people at risk before a fix is out.

Report it privately with the [Report a vulnerability](https://github.com/jEnbuska/paranoid/security/advisories/new) form on the repository's Security tab. Only the maintainer, and anyone they add to the report, can see it. [`SECURITY.md`](SECURITY.md) says what to include and what happens next.

The fix is made in the advisory's temporary private fork, not in a public branch, and it's released when the maintainer publishes the advisory.

## Hotfixes

A hotfix is a `hotfix/*` branch into `dev` that doesn't need an issue. It's released like everything else, through `dev` and `staging`. Only branches in this repository count, because a fork can name a branch anything, so a fix from a fork links an issue.

## Dependabot

Dependabot does one job here: it keeps the GitHub Actions in our workflows and composite actions (`.github/actions`) up to date. [`.github/dependabot.yml`](.github/dependabot.yml) checks `dev` weekly and opens one PR into `dev` with every action that has a newer release. Every action is pinned to a commit SHA, with its version in a comment on the same line (`uses: actions/checkout@<sha> # v7.0.1`), and Dependabot updates both. It skips releases less than a week old, so a hijacked release has time to be noticed first.

- **Its PRs don't link an issue.** `dependabot.yml` can't set a PR's description, so `PR rules` lets a PR through without one when Dependabot opened it from a `dependabot/*` branch. Both have to hold: anyone who can push can name a branch `dependabot/*`. Everything else applies as usual: CI runs everything, because the PR changes workflows, and the maintainer reviews and merges it.
- **Its PR titles are Dependabot's own**, not the branch name.
- **To update one, comment `@dependabot rebase`** rather than rebasing it yourself: once someone else pushes to its branch, Dependabot stops updating it. Close a PR you don't want, and Dependabot won't propose that version again.

What Dependabot doesn't do here:

- **It doesn't check our npm dependencies for vulnerabilities.** [GitHub's docs](https://docs.github.com/en/code-security/reference/supply-chain-security/supported-ecosystems-and-repositories#pnpm) say Dependabot creates no alerts or security updates for a `pnpm-lock.yaml` written as two YAML documents, which is pnpm 12's format here. `pnpm audit` in CI and the weekly `audit.yml` is the real dependency check. See the [README](README.md#continuous-integration).
- **It raises no alerts for our actions.** [Alerts only cover actions pinned to a version](https://docs.github.com/en/code-security/reference/supply-chain-security/dependency-graph-supported-package-ecosystems), not to a commit SHA. The weekly version updates are what keeps the actions current.
- **Security updates are off**, since they'd find nothing to update. Dependabot alerts are on: they cost nothing and start working by themselves if GitHub learns pnpm 12's lockfile format.
- **It doesn't update npm dependencies.** Those are updated by hand, in a PR that links an issue.

## Releases

Every release goes through `staging` first, so this repository's deploys can be tried for real before `main` gets them. Two owner-only buttons move the branches, and both check and push the same way, in [`fast-forward.yml`](.github/workflows/fast-forward.yml):

|                                 | Promote to staging                             | Release                                        |
| ------------------------------- | ---------------------------------------------- | ---------------------------------------------- |
| Moves                           | `staging` to `dev`'s commit                    | `main` to `staging`'s commit                   |
| Workflow                        | [`promote.yml`](.github/workflows/promote.yml) | [`release.yml`](.github/workflows/release.yml) |
| Its PR                          | `dev` into `staging`, titled `Promote <date>`  | `staging` into `main`, titled `Release <date>` |
| Run it with "Use workflow from" | `dev`                                          | `staging`                                      |
| Environment                     | `promote`, which only `dev` may use            | `release`, which only `staging` may use        |

### Promoting `dev` to `staging`

1. Open the promote PR from `dev` into `staging`:

   ```bash
   gh pr create --base staging --head dev --title "Promote $(date -u +%F)"
   ```

2. When every check has passed, promote with **Actions → Promote to staging → Run workflow**, with `dev` under "Use workflow from", then approve the `promote` environment when the run asks for it.
3. Try the deploys on `staging`: see [Testing deploys on staging](#testing-deploys-on-staging). A fix found there lands in `dev` like any other, and is promoted again.

### Releasing `staging` to `main`

1. Open the release PR from `staging` into `main`:

   ```bash
   gh pr create --base main --head staging --title "Release $(date -u +%F)"
   ```

2. When every check has passed, release with **Actions → Release → Run workflow**, with `staging` under "Use workflow from", then approve the `release` environment when the run asks for it.

### What both check

Both workflows only run for the repository owner. Anyone else's run fails at its first step. Before either pushes anything, it checks ([`scripts/release-checks.sh`](scripts/release-checks.sh)) that:

1. there's an open PR from the source into the target (the promote or release PR), and it isn't a draft;
2. its head is the source branch's current commit, so nothing landed there after the checks ran;
3. every check the target's ruleset requires has passed on that commit, in the PR's own runs, including the full dependency audit, which CI runs on every PR into `staging` or `main`;
4. the PR's `CodeQL` check has passed on that commit, CodeQL analysed it, and it has no open code scanning alert at High or above, or error. These are the thresholds of the rulesets' "Require code scanning results" rule, which GitHub's docs say blocks merging a PR but not a push, so the workflow checks them itself. A `CodeQL` check that shows as skipped, as it briefly does while the analyses run, doesn't count;
5. the target is an ancestor of that commit, so the push is a fast-forward.

If a check fails, it stops and says which one. Otherwise it pushes that exact commit, `git push origin <sha>:refs/heads/<target>`, never a branch name and never with `--force`, and GitHub marks the PR as merged. A push made with the workflow's own token doesn't start workflows, so the workflow then starts CI on the target itself. The run's summary links the pushed commit, the PR and that CI run.

Tick `dry_run` to run every check and print the push without pushing. A dry run doesn't need the environment's approval.

Each environment is the second lock: only the source branch may use it, and the owner is its required reviewer. A run creates a missing environment without any protection, so set both up under **Settings → Environments** before the first run:

| Environment | Deployment branches and tags                 | Required reviewers |
| ----------- | -------------------------------------------- | ------------------ |
| `promote`   | Selected branches and tags: branch `dev`     | You                |
| `release`   | Selected branches and tags: branch `staging` | You                |

### Why promoting uses a PR too

`staging`'s ruleset is `main`'s, so a push to it is accepted only when it fast-forwards to the commit of a PR whose checks passed. The PR is also where the full dependency audit and CodeQL run on that commit: a push to `dev` skips the full audit and gets no `CodeQL` check. So the promote PR gives `staging` the same checks as a release, with the same script.

### Pushing by hand

If a workflow can't push, the same fast-forward works from a clone:

```bash
git fetch origin
```

```bash
git push origin origin/dev:refs/heads/staging
```

```bash
git push origin origin/staging:refs/heads/main
```

GitHub accepts each push only because a PR with passing checks has that exact commit, and it marks the PR as merged. A push from your own login starts CI on the branch by itself.

### Never press the merge button on a promote or release PR

GitHub's "Rebase and merge" always creates new commit hashes, so `staging` or `main` would have commits that its source doesn't, and the next PR would be behind. It couldn't be updated either, because that would mean pushing to `dev` or `staging`. With a fast-forward, the branches share their commits.

If it does get pressed, the maintainer turns off that branch's ruleset, force-pushes the source branch to it and turns the ruleset back on.

## Testing deploys on staging

In this repository, each provider's two environments, `<provider>` and `<provider>-cleanup`, allow `main` and `staging`. Forks keep `main` only, as each guide in [`docs/deploy`](docs/deploy/README.md) says: `staging` is for trying this repository's deploys before they're released. The [deploy preflight](.github/actions/deploy-preflight/README.md) accepts `staging` in this repository only. Elsewhere, it fails an environment that allows any branch but `main`.

To deploy from `staging`, pick it under "Use workflow from": **Actions → Deploy to <Provider> → Run workflow**, with `staging`. Or from a clone:

```bash
gh workflow run deploy-<provider>.yml --ref staging
```

GitHub [shows **Run workflow** only for workflows on the default branch](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/manually-run-a-workflow), `dev`, and `dev` is what was promoted, so every workflow on `staging` is there too. The run uses `staging`'s copy of the workflow, the one [`--ref`](https://cli.github.com/manual/gh_workflow_run) names, and the environment's [deployment branch rule is matched against the run's ref](https://docs.github.com/en/actions/reference/workflows-and-actions/deployments-and-environments#deployment-branches-and-tags). Each deploy still waits for your approval of `<provider>`. Stop works the same way, from either branch: it deletes every Paranoid server on the account.

The hourly cleanup is a [scheduled run, on `dev`](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule), which [`start-cleanup-on-main`](.github/actions/start-cleanup-on-main/README.md) turns into a run on `main`. That run deletes `staging`'s servers too: they're on the same account, and the cleanup finds servers by their labels, not by branch. Before a provider's cleanup reaches `main`, as on its first test, it starts the run on `staging` instead, because `<provider>-cleanup` allows `staging`.

Set up each provider's environments as its guide says, with `staging` added to both:

| Environment          | Deployment branches and tags                              | Required reviewers |
| -------------------- | --------------------------------------------------------- | ------------------ |
| `<provider>`         | Selected branches and tags: branches `main` and `staging` | You                |
| `<provider>-cleanup` | Selected branches and tags: branches `main` and `staging` | None               |

## Where the rules are enforced

| Rule                                     | Defined in                                                                                                                                                                                                        | Enforced by                                                         |
| ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| PRs only, no force-push or deletion      | The `main`, `staging` and `dev` rulesets, under repository settings                                                                                                                                               | GitHub, with no bypass for admins                                   |
| Checks pass, branch up to date           | The same rulesets, as required checks and the code scanning rule                                                                                                                                                  | GitHub, with no bypass for admins                                   |
| Rebase only, no merge commits            | Repository merge settings and the same rulesets                                                                                                                                                                   | GitHub                                                              |
| Allowed source, open issue, no empty PRs | [`pr-rules.yml`](.github/workflows/pr-rules.yml)                                                                                                                                                                  | GitHub, as the required `PR rules` check                            |
| Only the maintainer merges               | The repository's collaborators: the maintainer is the only one                                                                                                                                                    | GitHub, as anyone else has no write access                          |
| Only the owner promotes and releases     | [`promote.yml`](.github/workflows/promote.yml) and [`release.yml`](.github/workflows/release.yml), through [`fast-forward.yml`](.github/workflows/fast-forward.yml), and the `promote` and `release` environments | The workflow's owner check, and the environment's required reviewer |

`PR rules` uses `pull_request_target`, so its code comes from the default branch and a PR can't change the check that judges it. It reads the PR's details and never runs the PR's code.

GitHub can't require "every check", so each required job is listed by name in the rulesets. A new CI job has to be added there too.
