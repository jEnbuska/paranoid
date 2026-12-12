# Contributing

Paranoid has three long-lived branches, and changes move through them in one direction, `dev` → `staging` → `main`:

- **`dev`** is the default branch. All work lands here.
- **`staging`** is the next release, where this repository's deploys are tried for real before they're released. It only ever receives `dev`.
- **`main`** holds what has been released. It only ever receives `staging`, so it only gets deploys that have worked.

## The rules

|                                | Into `dev`                                                                                                                                                                                                                                         | Into `staging`                                                                                   | Into `main`                                                     |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ | --------------------------------------------------------------- |
| Allowed source                 | A PR that links an open issue (for a bug, with its [reproduction](#fixing-a-bug) linked), a `hotfix/*` branch in this repository, or a [Dependabot](#dependabot) update                                                                            | `dev` of this repository                                                                         | `staging` of this repository                                    |
| Direct pushes                  | Refused, for everyone                                                                                                                                                                                                                              | Refused, unless they fast-forward to the commit of a passing PR                                  | Refused, unless they fast-forward to the commit of a passing PR |
| Force-pushes and deletion      | Refused, for everyone                                                                                                                                                                                                                              | Refused, for everyone                                                                            | Refused, for everyone                                           |
| Must be up to date with target | No: a PR that's only behind `dev` can merge                                                                                                                                                                                                        | Yes                                                                                              | Yes                                                             |
| Checks that must pass          | `Lint, format, typecheck, test & build`, `End-to-end tests (chromium)`, `(firefox)` and `(webkit)`, `PR rules`, and [CodeQL](README.md#continuous-integration)'s `Analyze (actions)` and `Analyze (javascript-typescript)` jobs and `CodeQL` check | The same, with CodeQL's code scanning rule in place of its checks, and the full dependency audit | The same as into `staging`                                      |
| How it lands                   | Squash and merge, titled with the PR's title                                                                                                                                                                                                       | Fast-forward, with [Promote to staging](#promoting-dev-to-staging)                               | Fast-forward, with [Release](#releasing-staging-to-main)        |
| Who merges                     | The maintainer                                                                                                                                                                                                                                     | The maintainer                                                                                   | The maintainer                                                  |

CI skips the work a PR's changes can't affect, and a skipped check counts as passing. This is intended. Which checks run for which changed files is in the README's ["Continuous integration"](README.md#continuous-integration), and the filter itself is the "Decide which jobs run" step in [`ci.yml`](.github/workflows/ci.yml).

A PR with no changed files skips both CI jobs. It fails `PR rules` unless it's a draft, and the `End-to-end tests` checks are never reported, so an empty PR can't get through by skipping CI. GitHub won't merge a draft.

## Opening a pull request

1. Find or open an issue, and start your branch from `dev`. Name it `<TICKET_NUMBER>-<name>`, for example `2-peers-stuck-connecting`.
2. Start each commit message with the ticket number and a space, without `#`: `2 Reconnect peers that get stuck`. Git deletes lines that start with `#` as comments whenever it opens a message in your editor, such as when a merge or rebase stops on a conflict, so a `#N` subject would be lost. Commits on a `hotfix/*` branch have no ticket number, and [Dependabot](#dependabot)'s start with `Dependabot:`. Commits already pushed, in `dev`, `main` or an open PR, keep their `#N` subject. New commits use `N`. If git opens a `#N` message in the editor, restore its subject.
3. Open the PR against `dev`, with `Closes #N`, `Fixes #N` or `Resolves #N` in its description. The issue has to be open. It closes when the PR merges. Title the PR `<PREFIX> <branch>: <few words>`, where the prefix is the issue's type: `BUG` (label `bug`), `FEATURE` (`enhancement`), `DOCS` (`documentation`), `TEST` (`test`) or `CHORE` (`chore`: tooling, CI, repository rules, dependencies). For example `BUG 2-peers-stuck-connecting: reconnect peers that get stuck`. A hotfix PR takes the prefix of what it changes, with its `hotfix/<name>` branch.
4. Keep the PR a draft while you're still working on it, and mark it ready when it's done.
5. Merge `dev` into the branch when it conflicts with it (see [When a PR can merge](#when-a-pr-can-merge)). A PR that's only behind `dev` doesn't need it.

A bug fix comes with a test that fails without it, shown failing in the same PR's CI before any fix is committed (see [Fixing a bug](#fixing-a-bug)).

When an issue is too big for one PR, split it. Pieces that can't really be built on their own, because they depend on each other or only make sense together, become [sub-issues](https://docs.github.com/en/issues/tracking-your-work-with-issues/using-issues/adding-sub-issues) of the original issue (`gh issue create --parent <N>`, or `gh issue edit <N> --add-sub-issue <CHILD>` for an existing issue). Work that can be built on its own becomes a separate issue. The same goes for whatever a PR leaves undone: move it to a sub-issue or a separate issue before the PR merges.

Run the checks listed in the [README](README.md#scripts) before marking the PR ready. CI runs the end-to-end tests in Chromium, Firefox and WebKit on every PR that changes a package or what installs them ([which files](README.md#continuous-integration)). If a browser fails on a ready PR, move the PR to draft and add a comment saying which browser and test failed.

### Fixing a bug

A bug fix comes in one PR into `dev`, with `Closes #N`, which proves the bug by red CI before it fixes it:

1. The PR's first commit holds only the new tests, which fail without the fix: `<N> Add failing tests for <bug>`. They're unit tests, or end-to-end tests in [`packages/e2e`](packages/e2e) for a bug that only shows in a browser. Push it and open the PR as a draft.
2. Wait until CI's run on that push has finished, failed in the new tests and nowhere else, before you commit or push any fix. Then add a "Reproduction" section to the PR description, linking that commit (`https://github.com/jEnbuska/paranoid/commit/<sha>`) and the failed run (`https://github.com/jEnbuska/paranoid/actions/runs/<id>`).
3. Only then commit and push the fix. CI goes green and the PR is marked ready.

A test for the bug that's added or changed later goes into a tests-only commit too, before the fix, and its run has to finish failing before a fix commit follows it; link that run too. The squash merge never puts the red tests-only commit on `dev`, but GitHub keeps the PR's own commits, so its link keeps working, even after an update changes its SHA. The `PR rules` check fails a ready PR that closes a `bug` issue without both links, but it can't tell whether the run failed.

A known vulnerability in a dependency, which the weekly audit reports as a `bug` issue, has no test to write: the audit is its reproduction. Link the audit's failing run, which the issue links, and the commit it audited, and fix it in the first commit.

The details are in [`CLAUDE.md`](CLAUDE.md)'s "Branches, commits and PRs".

## When a PR can merge

A PR into `dev` merges once every required check has passed on its current head commit and it doesn't conflict with `dev`. It doesn't have to be up to date: one that's only behind `dev` merges as it is. The promote PR into `staging` and the release PR into `main` must also be up to date with their base. This holds for the maintainer too: the rulesets have no bypass.

The trade-off: two PRs that are each green can break `dev` when combined. CI runs on every push to `dev`, so that shows within minutes of the merge, and a hotfix PR fixes it.

PRs into `dev` land with "Squash and merge", so a PR's branch history doesn't reach `dev`: only one commit does, titled with the PR's title and described by its description. When a PR conflicts with its base, or the maintainer asks, merge the base into it and push:

```bash
git fetch origin
```

```bash
git merge origin/dev
```

```bash
git push
```

Or press "Update branch" on the PR and pick "Update with merge commit". After GitHub updates the branch, fetch and merge it into your local branch before pushing again. Rebasing onto `dev` is still allowed, with `git push --force-with-lease`, but never required.

GitHub's rebase drops empty commits, but `git rebase` keeps them. So "Update with rebase" on a draft PR whose only commit is an empty "Start" commit moves the branch to the base's tip, and GitHub then closes the PR because it has no commits. Merge the base in instead. If it was already closed, push a new commit to its branch and reopen it.

A merge doesn't make the other open PRs update. Whoever opened a PR, or the Claude Code session that made it, merges `dev` in when it conflicts.

## Answering review comments

The maintainer reviews PRs on GitHub. Answer every comment on your PR, whether it's a comment on a line, a review or a plain PR comment, on GitHub in that comment's thread, so the PR records what was asked and what came of it. Reviews and plain PR comments have no threads, so answer them with a PR comment that quotes them.

- When the answer is about code, link the commit (`https://github.com/<owner>/<repo>/commit/<sha>`) or a permalink to the line (`https://github.com/<owner>/<repo>/blob/<sha>/<path>#L<n>`), not a branch, which moves.
- Answer questions right away.
- For a requested change, reply once a solution is found. If it changed code, push it and reply with what changed and the commit link. If it didn't, reply with the resolution.

Claude Code sessions follow the same rules, which are in [`CLAUDE.md`](CLAUDE.md), with the `gh` commands in the [`pull-requests` skill](.claude/skills/pull-requests/SKILL.md). A session turns on PR monitoring for its PR if its environment has it (in the Claude desktop app, the PR's Auto-fix switch), so it's woken by new comments, CI failures and merge conflicts. Otherwise it checks its PR's comments whenever it's resumed and before marking the PR ready. It fixes a CI failure its own change caused, but reports one in something the PR didn't touch, such as a flaky test or the CI setup, on the PR and to you first. A session force-pushes only its own PR's branch, and the hook [`scripts/guard-force-push.mts`](scripts/guard-force-push.mts) denies any other force-push.

## Your email address

Everything you push stays public, and a commit on a pull request can't be removed afterwards, even if the pull request closes. That includes the commit's author and committer addresses.

- Commit with your [GitHub noreply address](https://docs.github.com/en/account-and-profile/setting-up-and-managing-your-personal-account-on-github/managing-email-preferences/setting-your-commit-email-address).
- Turn on "Keep my email addresses private" and "Block command line pushes that expose my email" in your [email settings](https://github.com/settings/emails) before opening a pull request. GitHub creates some commits for you, such as "Update branch", "Squash and merge" and the test merge for every open pull request. Without that setting they carry your account's address, whatever your local git settings say.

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
- **To update one, comment `@dependabot rebase`** rather than updating it yourself: once someone else pushes to its branch, Dependabot stops updating it. Close a PR you don't want, and Dependabot won't propose that version again.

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

"Rebase and merge", the only method `staging` and `main` allow, always creates new commit hashes, so `staging` or `main` would have commits that its source doesn't, and the next PR would be behind. It couldn't be updated either, because that would mean pushing to `dev` or `staging`. With a fast-forward, the branches share their commits.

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

| Rule                                             | Defined in                                                                                                                                                                                                        | Enforced by                                                         |
| ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| PRs only, no force-push or deletion              | The `main`, `staging` and `dev` rulesets, under repository settings                                                                                                                                               | GitHub, with no bypass for admins                                   |
| Sessions force-push only their PR                | [`.claude/settings.json`](.claude/settings.json) and [`guard-force-push.mts`](scripts/guard-force-push.mts)                                                                                                       | Claude Code, which runs the hook before every `git` command         |
| Checks pass; `staging` and `main` PRs up to date | The same rulesets, as required checks; `staging` and `main` have CodeQL's code scanning rule instead of its checks                                                                                                | GitHub, with no bypass for admins                                   |
| Squash into `dev`, rebase `staging` and `main`   | Repository merge settings and the same rulesets                                                                                                                                                                   | GitHub                                                              |
| Allowed source, open issue, no empty PRs         | [`pr-rules.yml`](.github/workflows/pr-rules.yml)                                                                                                                                                                  | GitHub, as the required `PR rules` check                            |
| A ready bug fix links its reproduction           | [`pr-rules.yml`](.github/workflows/pr-rules.yml)                                                                                                                                                                  | GitHub, as the same check, which can't tell whether the run failed  |
| Only the maintainer merges                       | The repository's collaborators: the maintainer is the only one                                                                                                                                                    | GitHub, as anyone else has no write access                          |
| Only the owner promotes and releases             | [`promote.yml`](.github/workflows/promote.yml) and [`release.yml`](.github/workflows/release.yml), through [`fast-forward.yml`](.github/workflows/fast-forward.yml), and the `promote` and `release` environments | The workflow's owner check, and the environment's required reviewer |

`PR rules` uses `pull_request_target`, so its code comes from the default branch and a PR can't change the check that judges it. It reads the PR's details and never runs the PR's code.

GitHub can't require "every check", so each required job is listed by name in the rulesets. A new CI job has to be added there too.
