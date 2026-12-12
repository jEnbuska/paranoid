---
name: pull-requests
description: Steps and gh commands for working a ticket's PR in this repository, from the draft to ready. Use when opening a PR, pushing to or updating one, turning on Auto-fix, answering a review comment, review or PR comment, handling a CI failure or merge conflict on it, merging dev into it or rebasing it, proving a bug with failing tests, marking it ready, or after the user merges it.
---

# Working a PR

The rules are in the root `CLAUDE.md`, under "Tickets and sessions", "Branches, commits and PRs" and "Merging and releasing". This skill has the steps and commands for following them. Where the two seem to differ, `CLAUDE.md` wins.

## 1. Start

1. Title the session `<PREFIX> #<N> <description>`, for example `BUG #2 Peers stuck connecting`, unless it already is. The prefix comes from the ticket's type label, as the root's "Tickets and sessions" says. It keeps that title: the PR's number never goes in it. In the Claude desktop app it's the `set_session_title` tool with `session_id: "self"`.
2. Check the ticket against `origin/dev` as it is now, and handle what's out of date, as the root's "Tickets and sessions" says.
3. Set the ticket's status label: `gh issue edit <N> --add-label "in progress" --remove-label todo`.
4. Open a draft PR into `dev` as soon as work starts, so the PR list shows what's being worked on. For a bug, the first commit is the failing tests instead (section 9). Otherwise, if there's nothing to commit yet, start with an empty commit:

   ```bash
   git commit --allow-empty -m "<N> Start"
   git push -u origin <branch>
   gh pr create --draft --base dev --title "<PREFIX> <branch>: <few words>" --body-file <file>
   ```

   - The title is the ticket type's prefix, the branch name, a colon and a few words on what the PR changes, as the root's "Branches, commits and PRs" says: `CHORE 165-adopt-yielded-rules: yielded's PR rules and ways of working`.
   - The body follows `.github/PULL_REQUEST_TEMPLATE.md`: it links the ticket with `Closes #N` from the start, and says what's planned and what's done so far.

## 2. Turn on PR monitoring

Right after opening the PR, turn on PR monitoring if the environment has it. Only the session itself can, so don't wait to be asked.

- In the Claude desktop app it's the PR's Auto-fix switch: the `set_monitor` tool with `auto_fix: true` and `address_comments: true`. It wakes the session on review comments, CI failures and merge conflicts. If the tool is refused, say so.
- Without PR monitoring, check the PR's comments and reviews whenever the session is resumed and before marking the PR ready (section 4 has the commands).
- `gh event listen` is a GitHub preview, so don't rely on it.

## 3. While working

- Commit and push each change as soon as it's written, before running the checks, as the root says. Then run the checks from the root's "Commands" and push what they need fixed as further commits. The fast checks come first; `pnpm test:e2e` runs last, after they're pushed. On a bug's PR, push no fix before the reproduction is linked (section 9).
- If the PR is ready, run `gh pr ready --undo` before starting the change (section 7).
- Push often and keep the PR body current, as the root says.
- Commit subjects follow the root's commit format. If git opens a `#N` message in the editor, for example when a merge or rebase stops on a conflict, restore its subject before saving, because git drops lines that start with `#`.

## 4. Answering comments

The root's rule says which comments to answer, when, and what to link. The commands:

1. List review comments and their ids: `gh api repos/{owner}/{repo}/pulls/<PR>/comments`.
2. Reply to a review comment in its thread: `gh api repos/{owner}/{repo}/pulls/<PR>/comments/<ID>/replies -f body='...'`. `<ID>` is the thread's first comment, because GitHub doesn't take replies to replies, so for a reply use its `in_reply_to_id`.
3. Reviews and plain PR comments have no threads: `gh pr view <PR> --comments` shows them, and `gh pr comment <PR> --body '...'` answers them, quoting the comment being answered.
4. Push the commit before linking it. Link it as `https://github.com/<owner>/<repo>/commit/<sha>`, or a line as `https://github.com/<owner>/<repo>/blob/<sha>/<path>#L<n>` (`#L<n>-L<m>` for a range).
5. List the replies in the session's chat, linking each one.

## 5. CI failures

What to do about each kind of failure is in the root's "Branches, commits and PRs": one the PR caused, one it didn't, end-to-end tests on a ready PR, the dependency check, the full audit and CodeQL. `.github/CLAUDE.md` says what CI runs for which changes, and what the audits and CodeQL check. On a ready PR, run `gh pr ready --undo` before the fix (section 7). The commands:

- A bug's PR has red tests on purpose after its tests-only commit: wait for the run to finish, link it, then fix the bug (section 9).
- See why a run failed: `gh pr checks <PR>`, then `gh run view <run-id> --log-failed`. The dependency check's log and job summary name the package, the advisory and the fixed version.
- Move a ready PR back to draft when an end-to-end test fails: `gh pr ready --undo <PR>`, then `gh pr comment <PR> --body '...'` with the browser and test that failed.
- List the PR's open CodeQL alerts: `gh api "repos/{owner}/{repo}/code-scanning/alerts?ref=refs/pull/<PR>/merge&state=open"`.
- Dismiss an alert, only with the user's OK: `gh api -X PATCH repos/{owner}/{repo}/code-scanning/alerts/<number> -f state=dismissed -f dismissed_reason='false positive' -f dismissed_comment='...'` (or `won't fix`), and put the reason in the PR.

## 6. Updating the branch

The rules are the root's (only the PR's own branch, with `origin/<base>` merged in; rebasing allowed, never required). Update it only when it's needed:

- GitHub reports a conflict with the base (`gh pr view <PR> --json mergeable` says `CONFLICTING`, or Auto-fix wakes the session for one);
- the maintainer asks;
- the PR below it in a stack moved.

A PR that's only behind `dev` can merge as it is: the `dev` ruleset doesn't require it to be up to date. Don't update it just because `dev` moved.

Merge the base in and push normally, as section 3 says for any change:

```bash
git fetch origin
git merge origin/<base> -m "<N> Merge origin/<base>"
# resolve any conflict and commit, then
git push
```

Auto-fix resolves a conflict the same way, so let it. The squash merge puts only the PR's changes on `dev`, so the merge commit never reaches it.

Never update another PR's branch. For a Dependabot PR, comment `@dependabot rebase` instead.

### Rebasing instead

Rebasing onto `origin/<base>` is still allowed, for example to put a bug's tests-only commit back on top (section 9). It needs a force-push. Before every force-push:

```bash
git fetch origin
git rebase origin/<base>
git merge-base --is-ancestor origin/<base> HEAD   # must succeed
git log --oneline origin/<base>..HEAD             # only the PR's own commits
```

The PR is a draft by now (run `gh pr ready --undo` if it isn't), so don't wait for the checks: they run before `gh pr ready` (section 7). Push with `git push --force-with-lease`, never `--force`. Run it exactly like that, on its own, with no `cd`, `&&`, pipe, `2>&1` or refspec: `.claude/settings.json` lets that command run without a prompt, and the hook `scripts/guard-force-push.mts` checks it first. The hook denies the push unless the branch is the current one, isn't `dev`, `staging` or `main`, has an open PR, and has `origin/<base>` as an ancestor after it fetches the base, and its message says which check failed. Fix that and push again; don't rephrase the push to get around it.

When the user updates the PR's branch on GitHub ("Update branch"), the next push is rejected. Never force it. Put the local commits on top of the updated branch and push again:

```bash
git fetch origin
git rebase origin/<branch>
git push
```

With no local commits that aren't pushed, `git reset --hard origin/<branch>` replaces the rebase.

## 7. Marking it ready

Mark it ready once no check or change is left, as the root says, without waiting for CI. For a bug, once the fix is pushed and the "Reproduction" section links the failing run (section 9).

1. If it conflicts with its base, merge `origin/<base>` in (section 6). If it's only behind, leave it.
2. Check that every change is pushed, then what the root requires before `gh pr ready`: the checks from "Commands" pass on what's pushed, `pnpm test:e2e` included for client or signaling changes, the ticket's definition of done apart from CI, undone work moved to a sub-issue or a separate ticket (the command is in the root's "Tickets and sessions"), and, without PR monitoring, every comment answered.
3. Run `gh pr ready`. List the checks that can only run after merging in the PR body.
4. Tell the user the PR is ready, with its full link.

Afterwards, every change goes through the same steps, whatever its size: a CI fix, a review fix, merging the base in, a follow-up, and one Auto-fix wakes the session for.

```bash
gh pr ready --undo
# make the change, commit and push it, then run the checks and push their fixes
gh pr ready
```

## 8. After the user merges

Only the user merges (the root's "Merging and releasing"). After they do, check that the ticket is closed, and close it with `gh issue close <N>` if it isn't, for example when a different PR resolved it or no PR was needed.

Don't update other PRs: one that's only behind `dev` can still merge, and one that now conflicts gets `origin/dev` merged in by its own session. Never delete the branch: GitHub deletes it on merge.

## 9. A bug's PR

A bug's PR proves the bug before it fixes it, as the root's "Branches, commits and PRs" says: one PR on `<N>-<name>`, cut from `origin/dev`, whose first commit, pushed alone, holds only the failing tests. No fix comes before that push's CI run has finished, failed in the new tests.

A vulnerability the audit found (`audit.yml`'s `bug` issue) is the exception: it has no test to write. Its "Reproduction" section links the audit's failing run, which the issue links, and the commit that run audited (`gh run view <id> --json headSha`), and the fix is the first commit.

### The tests-only commit

It's the PR's first commit, in place of section 1's empty "Start" commit:

```bash
# add only the new tests, which fail without the fix, then
git commit -m "<N> Add failing tests for <bug>"
git push -u origin <N>-<name>
gh pr create --draft --base dev --title "BUG <N>-<name>: <few words>" --body-file <file>
```

- They're unit tests in the package with the bug, or end-to-end tests in `packages/e2e` for a bug that only shows in a browser. A new end-to-end test makes CI run the browsers its changed files call for (`.github/CLAUDE.md`).
- The body says `Closes #N`, what the tests show (the expected and the actual result), and that the fix comes next.
- Check that the tests fail for the bug's reason, with the assertion the ticket describes, and that everything else passes: `pnpm typecheck`, `pnpm lint`, `pnpm knip`, `pnpm format:check` and `pnpm build`.

### Linking the failing run

Wait until CI's run on that push has finished: Auto-fix wakes the session when it fails. Don't commit or push any fix before then, not even locally. The run must have failed in the new tests and only there: the `pnpm test` step of `Lint, format, typecheck, test & build` (`gh run view <id> --log-failed` shows which step), or the `End-to-end tests` jobs of the browsers the bug shows in. A failure anywhere else, such as lint, typecheck or the secret scan, is a real one: fix it in a new tests-only commit and push again. Find the run of the tests-only commit:

```bash
gh pr checks <PR>
gh run list --commit <sha> --workflow ci.yml --json databaseId,conclusion,url
```

Then add the section to the PR body with `gh pr edit <PR> --body-file <file>`:

```markdown
## Reproduction

- Failing tests: https://github.com/jEnbuska/paranoid/commit/<sha>
- Failing run: https://github.com/jEnbuska/paranoid/actions/runs/<id>
```

`PR rules` checks that both links are there once the PR is ready. It can't tell whether the run failed, so link only a run that did.

### The fix

Only once the run is finished and linked, commit the fix, push, and mark the PR ready as section 7 says. CI has to go green like on any PR.

### A test added or changed later

Before any fix commit exists, commit it as another tests-only commit and push it. Once its run has finished, failed in the new tests, add the commit and run links to the "Reproduction" section, beside the first, and only then commit the fix.

Once fix commits exist, put the new tests-only commit before them, so its run fails, and bring them back only after that run has finished. If the branch has `origin/<base>` merged in, rebase it onto `origin/<base>` first (section 6), so that the tests-only commit sits on the base, which the force-push hook checks, and the cherry-pick below has no merge commit to pick. With nothing uncommitted:

```bash
gh pr ready --undo   # if the PR is ready
fix=$(git rev-parse HEAD)
git reset --hard <last tests-only commit>
# change the tests, then
git commit -m "<N> Add failing tests for <case>"
git push --force-with-lease
# wait until its run has finished, failed in the new tests, link it as above, then
git cherry-pick <last tests-only commit>..$fix
git push
```

The PR is a draft throughout, so the `--force-with-lease` doesn't wait for the checks. Run them once the fix is back, before `gh pr ready` (section 7). Only tests that can't exist without the fix, such as ones for new API, go in with the fix instead.

### Updating the branch

Merge `origin/<base>` in as section 6 says. If a rebase changes the tests-only commit's SHA, leave the "Reproduction" links as they are: GitHub keeps the original commit for the PR, and `dev` never gets it, only the squash commit.
