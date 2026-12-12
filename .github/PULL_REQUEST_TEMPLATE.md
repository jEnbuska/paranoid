<!-- Title: `<PREFIX> <branch>: <few words>`, the prefix from the issue's type: BUG, FEATURE, DOCS, TEST or CHORE (CONTRIBUTING.md's "Opening a pull request"). Keep the PR a draft while work is left. -->

Closes #

## What changes

<!-- What this PR changes, and why, in a few sentences. -->

## Reproduction

<!-- For a bug fix only; delete this section otherwise. The PR's first commit has only the failing tests. Link it and its CI run once that run has finished failing, before any fix is committed (CONTRIBUTING.md's "Fixing a bug"). For a vulnerability the audit found, link the audit's failing run and the commit it audited. -->

- Failing tests: https://github.com/jEnbuska/paranoid/commit/<sha>
- Failing run: https://github.com/jEnbuska/paranoid/actions/runs/<id>

## Checks

<!-- CI runs these too. See the README's "Scripts" and CLAUDE.md's "Commands". -->

- [ ] `pnpm typecheck`, `pnpm lint`, `pnpm knip`, `pnpm format:check` and `pnpm test`
- [ ] `pnpm build` and `pnpm test:e2e`, for client or signaling changes
- [ ] `pnpm check:deploy-docs`, for deploy workflow or `docs/deploy/` changes
- [ ] No secret or token in any file, commit or log
- [ ] Docs (README, CONTRIBUTING.md, `docs/` and the `CLAUDE.md` files) match the change
