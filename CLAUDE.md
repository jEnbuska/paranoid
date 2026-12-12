# CLAUDE.md

Paranoid is a peer-to-peer, end-to-end encrypted chat. See [README.md](README.md) for how it works.

The signaling server forgets an invite once the peers have connected. It never keeps peers paired, stores reconnect state or relays anything after the chat starts, so there is no ICE restart through the server. A connection that fails for good ends the chat, and recovery is a new invite. This is for privacy: a running chat shouldn't tell the server who is talking to whom.

## Where the rules are

This file holds the rules that apply whatever the task. Each area's own rules are in a `CLAUDE.md` in its folder, which Claude Code loads once it reads, writes or edits a file there:

- [`packages/client-app/CLAUDE.md`](packages/client-app/CLAUDE.md): the client UI.
- [`packages/signaling-server/CLAUDE.md`](packages/signaling-server/CLAUDE.md): the signaling server.
- [`packages/shared-lib/CLAUDE.md`](packages/shared-lib/CLAUDE.md): shared code.
- [`packages/e2e/CLAUDE.md`](packages/e2e/CLAUDE.md): end-to-end tests.
- [`.github/CLAUDE.md`](.github/CLAUDE.md): CI, workflows, actions and repository settings.
- [`deploy/CLAUDE.md`](deploy/CLAUDE.md): deployment. Its rules also cover the deploy workflows, `.github/actions/deploy-preflight`, `docs/deploy/` and `packages/deploy`, so read it before changing any of them.

Before opening, updating, rebasing or marking ready a PR, or answering its comments or CI failures, use the `pull-requests` skill (`.claude/skills/pull-requests`). It has the steps and commands; the rules it follows are all in this file.

Before writing, splitting or handing out a ticket, or starting a session for one, use the `tickets` skill (`.claude/skills/tickets`). The Planning session is the one that needs it.

## Pushing back on big changes

The maintainer wants pushback, not agreement, before a big change: in one day in jEnbuska/yielded ([#239](https://github.com/jEnbuska/yielded/issues/239), [#258](https://github.com/jEnbuska/yielded/issues/258), [#262](https://github.com/jEnbuska/yielded/issues/262) there) a signal API was redesigned three times, each started without weighing what it disturbed. This applies to every session, Planning and ticket sessions alike.

- Before agreeing to, ticketing or starting a big change, weigh it and say what it costs. A change is big when it touches many files or flows, is breaking, reopens or undoes recently merged work, conflicts with open PRs or tickets, or is likely to open new issues.
- Say what it conflicts with and the churn it brings, a smaller alternative if there is one, and a recommendation for or against. Then do what the maintainer decides.
- Small, contained changes don't need this.
- In a ticket session, a change asked for mid-PR that grows the PR well beyond its ticket gets the same pushback, and usually becomes its own ticket, like other work found along the way ("Tickets and sessions").

## Secrets

The repository is public. No secret or token is ever committed, in any file, branch or commit, including tests, fixtures, examples and docs.

- Secrets live only in GitHub environment secrets: a deploy provider's credentials, where it needs any, in that provider's environment, which only `main` may use (see `deploy/CLAUDE.md`). Never put a secret in a file, an `.env` file, a workflow input or variable, user data, a label, a job summary or a log.
- Committed `.env` files hold only non-secret defaults. A secret for local use goes in `.env.local`, which git ignores.
- Write placeholders such as `<your-token>` in docs and examples, never a real or realistic-looking value.
- CI's secret scan (gitleaks, with the providers' token rules in `.gitleaks.toml`) runs on every PR and push, docs-only PRs included. GitHub's own secret scanning doesn't know every provider's tokens, such as UpCloud's, so this scan is the backstop. A provider whose token format neither gitleaks' default rules nor GitHub's know gets a rule in `.gitleaks.toml`. Test it only with a fake token in a file git doesn't track, and delete the file afterwards. Never commit or push one.
- Sessions never ask for, read or handle a real token. The user adds it as an environment secret.

## Security vulnerabilities

Vulnerabilities are reported privately, through the repository's "Report a vulnerability" form on the Security tab (private vulnerability reporting). A report becomes a draft security advisory that only the maintainer and the people they add can see. CONTRIBUTING.md's "Reporting a security vulnerability" section is the reporter's side.

- Never discuss a private report, its details or its fix in public before the advisory is published: no issue, ticket, PR, commit message, PR or issue comment, branch name, label or workflow log. That includes the Planning session's tickets. The advisory is the ticket.
- A session that finds a vulnerability itself treats it the same way: it tells the user in its chat, writes nothing about it on GitHub, and the user decides whether to open a draft advisory.
- The fix is made in the advisory's temporary private fork, which GitHub creates for it ("Start a temporary private fork" on the advisory), or only once the user says how. Never in a branch or PR of this repository.
- GitHub Actions don't run in a temporary private fork, so run the checks from "Commands" locally there, end-to-end tests included.
- Commits merged from the fork become public in `dev`, so their messages say what changed in code, not what it exposed. The advisory carries the details.
- The user merges the fix, publishes the advisory and decides when. Sessions never publish, close or change an advisory's severity, and never request a CVE.

## Monorepo

pnpm workspace (`pnpm-workspace.yaml`) with five packages: `packages/client-app` (React + Vite), `packages/signaling-server` (socket.io, run by Node.js directly from TypeScript), `packages/shared-lib` (shared utils and socket event types, imported as source as `shared-lib/...`), `packages/deploy` (the deploy workflows' worst-case cost check and preflight, and their CLIs, run by Node.js directly from TypeScript, with each provider's price file and requirements in `deploy/<provider>/prices.json` and `requirements.json`) and `packages/e2e` (Playwright tests).

## Installing dependencies

- The package manager is pnpm (version pinned in the root `package.json` `packageManager`). Never use npm or yarn, and don't create `package-lock.json` or `yarn.lock`.
- Always run pnpm from the repository root, never inside a package directory.
- Always install with `pnpm install --frozen-lockfile`. It installs all packages at once, exactly as the lockfile says, and fails if the lockfile and `package.json` files disagree. Plain `pnpm install` would quietly rewrite the lockfile instead. The root `pnpm-lock.yaml` is the only lockfile; it records every package's own dependencies.
- One package only: `pnpm install --frozen-lockfile --filter <package>` (root tooling is included).
- The lockfile changes only through commands that change dependencies: `pnpm add`, `pnpm remove` and `pnpm update`, or plain `pnpm install` right after editing a `package.json` by hand.
- Add or remove a package's dependency from the root: `pnpm add <dep> --filter <package>`, `pnpm remove <dep> --filter <package>`. Commit the updated `package.json` and `pnpm-lock.yaml` together.
- Shared tooling (TypeScript 7, oxlint, oxfmt, knip) is a root dev dependency: `pnpm add -D -w <tool>` (`-w` is the workspace root, not a package). Don't add these to a package.
- Workspace packages depend on each other with `"workspace:*"` (for example `"shared-lib": "workspace:*"`).
- pnpm is strict: a package can only import what its own `package.json` declares. If an import fails to resolve, add the dependency to that package instead of relying on another package's.
- Dependency install scripts only run when allowed under `allowBuilds` in `pnpm-workspace.yaml`. On `ERR_PNPM_IGNORED_BUILDS`, ask before running `pnpm approve-builds <package>`.
- Updating `@playwright/test` means updating CI's Playwright image in the same PR (see `.github/CLAUDE.md`).
- Don't install anything else yourself, such as Playwright browsers, system packages or command-line tools. Ask the user to install it, and say what is needed and why. `pnpm install --frozen-lockfile` is the exception.

## Commands (from the root)

- `pnpm dev`: signaling server (port 8181) and Vite (port 5173) in parallel (`pnpm -r --parallel`; Ctrl+C stops both).
- `pnpm test`, `pnpm typecheck`, `pnpm lint`, `pnpm build`: all workspaces. `pnpm test` is unit tests only, including the root scripts' `scripts/*.test.mts`, run with Node's test runner.
- `pnpm test:e2e`: Playwright tests, on their own ports. Install browsers first: `pnpm --filter e2e exec playwright install chromium firefox webkit`.
- `pnpm format` / `pnpm format:check`: oxfmt over the whole repo.
- `pnpm knip`: unused files, exports and dependencies in every workspace. After knip's own table, `scripts/knip-explain.mts` explains each finding and how to fix it.
- `pnpm check:deploy-docs`: checks that `docs/deploy/` lists what the deploy workflows use, and that the preflight's `requirements.json` lists agree with it (see `deploy/CLAUDE.md`).
- One package: `pnpm --filter <package> <script>`.

Before finishing a change, which is after pushing it and before marking its PR ready ("Branches, commits and PRs"), run `pnpm typecheck`, `pnpm lint`, `pnpm knip`, `pnpm format:check` (or `pnpm format` to fix it) and `pnpm test`, `pnpm build` and `pnpm test:e2e` for client or signaling changes, and `pnpm check:deploy-docs` for deploy workflow or `docs/deploy/` changes. A change to Markdown only needs only `pnpm format:check`, plus `pnpm check:deploy-docs` if it touches `docs/deploy/` or `deploy/`. CI runs these too (see `.github/CLAUDE.md`).

## Tooling

- Node.js 24 (`.nvmrc`, `engines` in `package.json`). The signaling server runs with `node src/server.ts` / `node --watch`, and the deploy workflows run `node packages/deploy/src/cli.ts` and `preflight-cli.ts`, using Node's built-in type stripping. There is no tsx, ts-node or build step; don't add one. Type errors only show up in `pnpm typecheck`.
- Code Node runs (the server, `shared-lib` and `packages/deploy`) must be plain type-strippable TypeScript, which `tsc` enforces with `erasableSyntaxOnly` and `verbatimModuleSyntax`:
  - Relative imports need the `.ts` extension: `import { x } from "./invites.ts"`.
  - Type-only imports use `import type`.
  - No enums, namespaces or constructor parameter properties.
  - `shared-lib` files are imported as `shared-lib/types` and `shared-lib/utils/<name>` (no extension). How they're mapped is in `packages/shared-lib/CLAUDE.md`.
- TypeScript 7 is the native `tsgo` compiler, run as `tsc`, used only for type checking. Tools that need the JavaScript TypeScript API (typescript-eslint and similar) don't work with it.
- Linting is oxlint: base rules in `.oxlintrc.json`, React rules in `packages/client-app/.oxlintrc.json`, which extends it. Unused names starting with `_` are allowed.
- Formatting is oxfmt (`.oxfmtrc.json`, 80 columns). There is no Prettier or ESLint.
- Dead code is found by knip (`knip.json`), which parses with oxc and works with TypeScript 7. Its Vite, Vitest and Playwright plugins find the entry points. Delete what it reports rather than ignoring it, and give any ignore in `knip.json` a comment saying why. It doesn't parse CSS, so a package imported only from CSS is ignored there.

## Tickets and sessions

- Every change starts from a GitHub issue. Work found along the way that isn't the ticket's gets its own ticket, not a place in the current PR.
- Every open issue has a status label: `todo` when it isn't started (add it when creating the issue) and `in progress` from the moment work starts, including work delegated to a session or subagent. Swap them with `gh issue edit <N> --add-label "in progress" --remove-label todo`. `remove-status-labels.yml` removes both automatically when an issue closes, and `label-issues-on-pr.yml` adds `PR Opened` to the issues a new PR into `dev` closes.
- Tickets go stale as `dev` moves. Before starting work, a session checks its ticket against `origin/dev` as it is now: the files, functions, workflows and settings it names still exist and work as it says, a bug still reproduces, and nothing in it is already done or changed by a later ticket. Where the ticket is out of date, the session:
  - says so in its chat, naming the difference;
  - updates the ticket's body (`gh issue edit <N> --body-file <file>`), keeping the maintainer's quoted decisions as they are and saying what changed and why;
  - asks the maintainer before going on if the difference changes what to build or touches a decision they made;
  - reports a bug that no longer reproduces rather than fixing it, and the maintainer decides whether to close it;
  - closes a ticket that's already fully done, with a comment linking what did it.
- Every ticket has exactly one type label, which gives its PR's and its session's titles their prefix, one uppercase word:

  | Label           | Prefix    | Work                                                                      |
  | --------------- | --------- | ------------------------------------------------------------------------- |
  | `bug`           | `BUG`     | a bug fix, a dependency vulnerability from the audit included             |
  | `enhancement`   | `FEATURE` | a new feature or behaviour, a new deploy included                         |
  | `documentation` | `DOCS`    | README, `docs/` and other docs only                                       |
  | `test`          | `TEST`    | tests only                                                                |
  | `chore`         | `CHORE`   | tooling, CI, repository rules, Claude guidelines and skills, dependencies |

  A PR that closes tickets of two types takes the type of its main change. The prefix is the rule only: no CI check enforces it.

- Bugs are labeled `bug`, and each has a minimal reproduction, the expected and the actual result. Its fix comes with a regression test that fails without it, shown failing in its PR's CI before any fix is committed ("Branches, commits and PRs").
- Split a ticket as CONTRIBUTING.md's "Opening a pull request" says: pieces that can't really be built on their own become sub-issues, and work that can becomes a separate ticket. A `gh` without `--parent` and `--add-sub-issue` uses the REST endpoint, which takes the child's issue id, not its number: `gh api repos/{owner}/{repo}/issues/<N>/sub_issues -F sub_issue_id="$(gh api repos/{owner}/{repo}/issues/<CHILD> --jq .id)"` (`-F` sends the id as a number).
- One session handles one ticket. Never give a session a group of tickets; the one exception is two tickets so tightly coupled that one PR closes both, which stay with that PR's session.
- The Planning session (the one that writes tickets) starts ticket sessions. A ticket session may start a session only for a sub-issue of its own ticket, or when the user chose that (next rule), each nested under it, in its own worktree on its own branch. For any other work, even work it finds along the way, it writes a ticket or tells the Planning session, which starts a session for it.
- When the user asks a ticket session to start a session, or says something that would make it start one, the ticket session first asks the user which session should start it: itself, as its own child session, or the Planning session, its parent. It skips the question only when the user already said which. The new session still gets a ticket of its own first.
- Session titles are `<PREFIX> #<TICKET_NUMBER> <description>`, with the ticket type's prefix (above), for example `BUG #2 Peers stuck connecting`, from the start, because that's what the sidebar shows. The PR's number never goes in the title, so the session isn't renamed when its PR opens. The Planning session keeps its own title.
- In what a session says to the maintainer (its chat, its wrap-up, its reports to the Planning session), it names work by its ticket's number and title, for example "#148 Dependency audit: known vulnerabilities of high severity or worse", never by a PR number alone: issues and PRs share one number sequence, so a bare number doesn't say which it is. When it means the PR itself (to review, merge or update), it says "#148's PR", linked to the PR. Two tickets that one PR closes are named together. On GitHub nothing changes: PR bodies, comments and `Closes #N` keep their numbers, since GitHub links them.

## Branches, commits and PRs

[CONTRIBUTING.md](CONTRIBUTING.md) has the rules for branches, PRs and releases, and the reasons for those below. Changes move `dev` → `staging` → `main`: `staging` only ever receives `dev`, and `main` only ever receives `staging`, each by fast-forward. PRs go into `dev`, except the promote PR from `dev` into `staging` and the release PR from `staging` into `main`.

- Branch names are `<TICKET_NUMBER>-<name>`, for example `2-peers-stuck-connecting`. `hotfix/*` branches have no ticket and keep that name.
- Commit subjects are `<N> <subject>`, with no `#`, for example `99 Start commit messages with the ticket number`. Git drops lines that start with `#` when it opens a message in the editor, so a `#N` subject would be lost. `hotfix/*` commits have no ticket number, and Dependabot's start with `Dependabot:` (`commit-message.prefix` in `.github/dependabot.yml`). Commits already pushed, in `dev`, `main` or an open PR, keep their `#N` subject. New commits use `N`. If git opens a `#N` message in the editor, restore its subject.
- Commit with the GitHub noreply address (`git config user.email`), never a private one: GitHub refuses pushes that expose a private address (CONTRIBUTING.md's "Your email address").
- Sessions commit and push without asking first.
- A PR's title is `<PREFIX> <branch>: <few words>`: its ticket type's prefix ("Tickets and sessions"), its branch name, a colon and a few words on what it changes, for example `BUG 2-peers-stuck-connecting: reconnect peers that get stuck`. A hotfix PR takes the prefix of what it changes, with its `hotfix/<name>` branch. The promote PR from `dev` into `staging` is titled `Promote <date>` and the release PR from `staging` into `main` `Release <date>`, and Dependabot's PRs keep their own titles.
- Every PR into `dev` links an open issue with `Closes #N`, `Fixes #N` or `Resolves #N`, unless it's a hotfix or Dependabot PR as CONTRIBUTING.md defines them; the `PR rules` check fails otherwise. Linked issues get a `PR Opened` label and close when the PR merges into `dev`, the default branch. A ready PR that closes a `bug` issue also needs its "Reproduction" section (below).
- Open a draft PR as soon as work on a ticket starts, with an empty commit if there's nothing to commit yet, linking the ticket and saying what's planned and what's done. Push often, at least at every meaningful step, and keep the body current.
- Source commits are pushed first, so the maintainer can start reviewing early: once a change is written (code, tests, docs, workflows), the session commits and pushes it, then runs the checks from "Commands" and pushes what they need fixed as further commits. A bug's PR keeps the order of the bug fix rule below (the tests-only commit, its finished, failed run, then the fix), and pushes early only after that.
- A PR is a draft whenever its session still has a check to run or a change to make, or waits for the maintainer's answer, so the maintainer can't merge or auto-merge work in progress. A bug's PR is a draft while its tests-only run is pending. Before starting any change on a ready PR, such as a CI fix, a review fix, a branch update or a follow-up, including one Auto-fix wakes it for, the session runs `gh pr ready --undo`.
- A bug fix comes in one PR, on `<N>-<name>`, cut from `origin/dev`, with `Closes #N`, which proves the bug before it fixes it:
  1. The PR's first commit holds only the new tests, which fail without the fix: `<N> Add failing tests for <bug>`. They're unit tests, or end-to-end tests in `packages/e2e` for a bug that only shows in a browser. The commit replaces the empty "Start" commit. The session pushes it and opens the PR as a draft.
  2. The session waits until CI's run on that push has finished, failed in the new tests and nowhere else: the `pnpm test` step of `Lint, format, typecheck, test & build`, or the `End-to-end tests` jobs of the browsers the bug shows in. Until then it commits and pushes no fix. Then the PR body gets a "Reproduction" section linking that commit (`https://github.com/jEnbuska/paranoid/commit/<sha>`) and the finished, failed run (`https://github.com/jEnbuska/paranoid/actions/runs/<id>`). The red CI is the proof of the bug, not a failure to fix.
  3. Only then come the fix commits. CI goes green and the PR is marked ready, as for any PR.
  - A test for the bug that's added or changed later goes into a tests-only commit too, before the fix commits, and the same wait applies: its run finishes failed in the new tests before any fix commit comes after it, and that run is linked in the "Reproduction" section. Only tests that can't exist without the fix, such as ones for new API, go in with the fix.
  - A dependency vulnerability that the audit found (`audit.yml`'s `bug` issue) has no test to write: the audit is its reproduction. The "Reproduction" section links the audit's failing run, which the issue links, and the commit that run audited (the run's head commit), and the fix is the PR's first commit.
  - The links keep working after the merge: `dev` gets only the PR's squash commit, never the red tests-only commit, and GitHub keeps the PR's own commits. If an update changes the tests-only commit's SHA, the links keep pointing to the original. Don't rewrite them.
  - `PR rules` fails a PR that is ready and closes a `bug` issue unless its "Reproduction" section has both links. It can't tell whether the run failed: the session checks that.
- Sessions never delete a remote branch, by any route (`git push --delete`, `gh api`, `gh pr close --delete-branch`): GitHub deletes a PR's branch when it merges, and the maintainer deletes any other.
- Right after opening its PR, a session turns on PR monitoring if its environment has it (in the Claude desktop app, the PR's Auto-fix switch), without waiting to be asked. On a bug's PR, it wakes the session when the tests-only commit's run fails, which is expected: link the finished run, then fix the bug. Without it, the session checks its PR's comments and reviews whenever it's resumed and before marking the PR ready.
- A session answers every comment a developer leaves on its PR (a review comment on a line, a review, or a plain PR comment) on GitHub, in that comment's own thread, without asking first: questions right away, a requested change once it's solved. Answers about code link a pushed commit or a permalink with its SHA, never a branch. Then it lists its replies in its chat, with links.
- A session fixes a CI failure its PR's change caused. One in something the PR didn't touch, such as a flaky test or the CI setup, it reports first, in a PR comment and to the developer, saying which check failed and why it isn't the PR's change, and works on it only once they say so.
- If CI's end-to-end tests fail in any browser on a ready PR, the session moves it back to draft (`gh pr ready --undo`) with a comment saying which browser and test failed and that this is why it's a draft.
- A PR into `dev` that adds a known vulnerability of high severity or worse fixes it itself, by updating to the fixed version. A finding from the full audit before `main`, or `audit.yml`'s issue, is fixed in `dev` first, in its own PR (closing that issue), never in an unrelated one, and then promoted to `staging` and released, like any other change. What each audit checks, and when, is in `.github/CLAUDE.md`.
- CodeQL is required, so a new alert blocks a PR's merge (what it checks, and how each ruleset requires it: `.github/CLAUDE.md`). A new CodeQL alert on a PR is fixed in that PR. One the PR didn't cause is reported first, like other CI failures. Dismiss an alert only with the user's OK, as "false positive" or "won't fix", with the reason in the PR.
- PRs into `dev` land with "Squash and merge": one commit on `dev`, titled with the PR's title and described by its body, whatever the branch's history. The promote PR into `staging` and the release PR into `main` are never squashed: the `staging` and `main` rulesets allow only "Rebase and merge", and neither PR is merged with a button. The promote fast-forwards `staging` to `dev`, and the release `main` to `staging`, so each branch gets the exact commits `dev` has (CONTRIBUTING.md's "Releases"). The "Create a merge commit" method is off for all three. The `<N> <subject>` rule above still holds for the commits on a branch.
- A session updates its own PR's branch only when it's needed: when GitHub reports a conflict, when the maintainer asks, or when the PR below it in a stack moved. It merges `origin/<base>` (`dev`, or the PR below it in a stack) into the branch and pushes with a plain `git push`. That's also how Auto-fix resolves a conflict, so let it. Rebasing onto `origin/<base>` instead is allowed, never required. The `dev` ruleset doesn't require a PR to be up to date, so one that is only behind `dev` stays as it is. Two PRs that are each green can then break `dev` together: CI on the push to `dev` shows it, and a hotfix PR fixes it. The session force-pushes only its own branch, without asking, and never updates another PR's branch in any way. Nobody else updates a Dependabot PR: comment `@dependabot rebase`. The PR is a draft while the session updates its branch (above), so neither the merge's push nor a force-push waits for the checks, which run before `gh pr ready`. A force-push is a plain `git push --force-with-lease`, never `--force`, and never forces a push that was rejected. The `pull-requests` skill has the steps.
- `.claude/settings.json` allows exactly `git push --force-with-lease` without a prompt, and its hook, `scripts/guard-force-push.mts`, denies every other force-push. If the hook denies a push, its message says why: fix that, don't work around it. Any other force-push needs the user's OK in the session's chat.
- The session runs `gh pr ready` only once every change is pushed and the checks from "Commands" pass, without waiting for CI. Before it, the ticket's definition of done holds, apart from CI, and work the PR leaves undone has moved to a sub-issue or a separate ticket. Checks that can only run after merging don't block it: list them in the PR and do them after the merge. A session that stops to ask the maintainer something marks the PR ready once the answer is handled. Every later change, a CI fix or a review fix alike, follows the same steps: `gh pr ready --undo`, push the change, run the checks, `gh pr ready`. A session's work ends when its PR is ready and its CI has passed.
- After the user merges a PR, the session that made it checks that the ticket closed (`gh issue close` if not). Other PRs aren't updated because of the merge: one that now conflicts gets `origin/dev` merged in by its own session.

## Merging and releasing

- Only the user merges. A session never merges a PR or turns on auto-merge unless the user tells it to for that specific PR, and approval for one PR doesn't carry over to another. Sessions use the user's GitHub login, so GitHub can't enforce this for them.
- Only the user promotes and releases, from Actions → Promote to staging and Actions → Release. Sessions never promote or release, and never run the Promote to staging (`promote.yml`) or Release (`release.yml`) workflow. The one exception is a `dry_run` run of either, which pushes nothing, and only when the user asks for one.
- Sessions change rulesets and environments only when the user asks (`.github/CLAUDE.md`'s "Repository settings"). A session that needs one changed otherwise writes the exact settings for the user to apply, in its PR.
