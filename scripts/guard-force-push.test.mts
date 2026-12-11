// Unit tests for guard-force-push.mts, the `PreToolUse` hook that guards the
// `git push --force-with-lease` allow rule in .claude/settings.json, run by
// `pnpm test` with Node's own test runner. Each test pipes the hook's JSON
// input into the script, as Claude Code does, in a clone of a local bare
// repository. A fake `gh` on PATH answers `gh pr view` with the PR given in
// `FAKE_GH_PR`.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { after, before, beforeEach, describe, it } from "node:test";

const root = join(import.meta.dirname, "..");
const script = join(root, "scripts/guard-force-push.mts");
const branch = "42-feature";

const openPr = {
  state: "OPEN",
  baseRefName: "dev",
  headRefName: branch,
  isCrossRepository: false,
};

let dir: string;
let work: string;
let other: string;
let bin: string;

function git(cwd: string, ...args: string[]) {
  return execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

function commit(cwd: string, file: string) {
  writeFileSync(join(cwd, file), file);
  git(cwd, "add", file);
  git(cwd, "commit", "--quiet", "--no-gpg-sign", "-m", file);
}

function clone(name: string) {
  const path = join(dir, name);
  git(dir, "clone", "--quiet", join(dir, "origin.git"), path);
  git(path, "config", "user.name", "Test");
  git(path, "config", "user.email", "test@example.com");
  return path;
}

/**
 * Runs the hook on `command` in `cwd`, with `gh pr view` finding `pr` (none
 * for null), and returns its denial, if any.
 */
function hook(command: string, { cwd = work, pr = openPr as unknown } = {}) {
  const result = spawnSync(process.execPath, [script], {
    input: JSON.stringify({
      hook_event_name: "PreToolUse",
      tool_name: "Bash",
      tool_input: { command },
      cwd,
    }),
    encoding: "utf8",
    env: {
      ...process.env,
      PATH: `${bin}${delimiter}${process.env.PATH}`,
      FAKE_GH_PR: pr === null ? "" : JSON.stringify(pr),
    },
  });
  assert.equal(result.status, 0, result.stderr);
  if (result.stdout === "") return undefined;
  const output = JSON.parse(result.stdout);
  assert.equal(output.hookSpecificOutput.hookEventName, "PreToolUse");
  assert.equal(output.hookSpecificOutput.permissionDecision, "deny");
  return output.hookSpecificOutput.permissionDecisionReason as string;
}

/** Asserts that the hook denies `command` with a reason matching `reason`. */
function denies(
  command: string,
  reason: RegExp,
  options?: Parameters<typeof hook>[1],
) {
  const denial = hook(command, options);
  assert.ok(denial !== undefined, `expected a denial for: ${command}`);
  assert.match(denial, reason, command);
}

/** Asserts that the hook lets `command` through without a decision. */
function allows(command: string, options?: Parameters<typeof hook>[1]) {
  assert.equal(hook(command, options), undefined, command);
}

describe("guard-force-push.mts", () => {
  before(() => {
    dir = mkdtempSync(join(tmpdir(), "guard-force-push-"));
    bin = join(dir, "bin");
    mkdirSync(bin);
    const gh = join(bin, "gh");
    writeFileSync(
      gh,
      [
        `#!${process.execPath}`,
        'if (!process.env.FAKE_GH_PR) { console.error("no pull requests found"); process.exit(1); }',
        "process.stdout.write(process.env.FAKE_GH_PR);",
      ].join("\n"),
    );
    chmodSync(gh, 0o755);

    git(dir, "init", "--quiet", "--bare", "--initial-branch=dev", "origin.git");
    other = clone("other");
    commit(other, "base");
    git(other, "push", "--quiet", "origin", "dev", "dev:main");
    work = clone("work");
  });

  after(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  beforeEach(() => {
    // `work` on its own PR's branch, rebased onto the latest dev and pushed
    git(other, "fetch", "--quiet", "origin");
    git(work, "fetch", "--quiet", "origin");
    git(work, "checkout", "--quiet", "-B", branch, "origin/dev");
    commit(work, `change-${Date.now()}`);
    git(work, "push", "--quiet", "--force", "-u", "origin", branch);
  });

  describe("allows", () => {
    it("a plain push of the session's own PR branch", () => {
      allows("git push --force-with-lease");
    });

    it("the branch named explicitly", () => {
      for (const command of [
        `git push --force-with-lease origin ${branch}`,
        `git push --force-with-lease origin HEAD:${branch}`,
        `git push --force-with-lease=${branch} origin HEAD:refs/heads/${branch}`,
        `git push --force-with-lease --force-if-includes -u origin ${branch}`,
      ]) {
        allows(command);
      }
    });

    it("commands that don't force-push, without checking anything", () => {
      for (const command of [
        "git status",
        "git push",
        `git push -u origin ${branch}`,
        "git log --grep=push",
        'grep -n "git push --force" CLAUDE.md',
      ]) {
        allows(command, { pr: null });
      }
    });

    it("heredocs that only write text about force-pushes", () => {
      for (const command of [
        "cat > notes.md <<'EOF'\nDon't run git push --force here.\nEOF",
        'cat <<"EOF" > notes.md\nit\'s `git push --force`\nEOF',
        "mkdir -p docs && cat > docs/a.md <<'EOF'\nDon't push.\nEOF\necho done",
        "tee notes.md <<-'EOF' >/dev/null\n\tgit push --force, isn't it\n\tEOF",
        "cat > a.md <<EOF\nNo substitution, so it's text: git push -f\nEOF",
        "git commit -m \"$(cat <<'EOF'\n165 Don't force-push\nEOF\n)\"",
      ]) {
        allows(command, { pr: null });
      }
    });
  });

  describe("denies", () => {
    it("--force, -f and + refspecs", () => {
      denies("git push --force", /`--force` forces the push/);
      denies("git push -f", /`-f` forces the push/);
      denies("git push -fu origin HEAD", /`-fu` forces/);
      denies("git push --force-with-lease --force", /`--force` forces/);
      denies(`git push origin +${branch}`, /needs --force-with-lease/);
      denies(
        `git push --force-with-lease origin +${branch}`,
        /pushes `\+42-feature`, not the current branch/,
      );
    });

    it("another branch", () => {
      denies(
        "git push --force-with-lease origin 43-other",
        /pushes `43-other`, not the current branch `42-feature`/,
      );
      denies(
        "git push --force-with-lease origin HEAD:43-other",
        /pushes `HEAD:43-other`/,
      );
      denies(
        "git push --force-with-lease origin 43-other:42-feature",
        /pushes `43-other:42-feature`/,
      );
      denies(
        "git push --force-with-lease origin 42-feature 43-other",
        /more than one refspec/,
      );
      denies("git push --force-with-lease=43-other", /lease is on `43-other`/);
      denies(
        "git push --force-with-lease fork",
        /pushes to `fork`, not `origin`/,
      );
    });

    it("more than one branch", () => {
      for (const flag of [
        "--all",
        "--mirror",
        "--tags",
        "--delete",
        "--prune",
      ]) {
        denies(
          `git push --force-with-lease ${flag}`,
          new RegExp(`may not use \`${flag}\``),
        );
      }
      denies(`git push origin :${branch}`, /needs --force-with-lease/);
    });

    it("push configuration that pushes more than the current branch", () => {
      git(work, "config", "remote.origin.push", "+refs/heads/*:refs/heads/*");
      denies("git push --force-with-lease", /`remote.origin.push`/);
      git(work, "config", "--unset-all", "remote.origin.push");
      git(work, "config", "push.default", "matching");
      denies("git push --force-with-lease", /`matching`/);
      git(work, "config", "--unset", "push.default");
      git(work, "branch", "--quiet", "--set-upstream-to", "origin/dev");
      git(work, "config", "push.default", "upstream");
      denies(
        "git push --force-with-lease",
        /would push `42-feature` to `origin\/dev`/,
      );
      git(work, "config", "--unset", "push.default");
    });

    it("dev, staging and main", () => {
      for (const protectedBranch of ["dev", "staging", "main"]) {
        git(work, "checkout", "--quiet", "-B", protectedBranch, "origin/dev");
        denies(
          "git push --force-with-lease",
          new RegExp(`current branch is \`${protectedBranch}\``),
          { pr: { ...openPr, headRefName: protectedBranch } },
        );
      }
    });

    it("a detached HEAD", () => {
      git(work, "checkout", "--quiet", "--detach");
      denies(
        "git push --force-with-lease origin HEAD:42-feature",
        /HEAD is detached/,
      );
    });

    it("a branch with no open PR from this repository", () => {
      denies("git push --force-with-lease", /`42-feature` has no open PR/, {
        pr: null,
      });
      for (const pr of [
        { ...openPr, state: "MERGED" },
        { ...openPr, state: "CLOSED" },
        { ...openPr, isCrossRepository: true },
        { ...openPr, headRefName: "43-other" },
      ]) {
        denies(
          "git push --force-with-lease",
          /no open PR from this repository/,
          {
            pr,
          },
        );
      }
    });

    it("a branch behind its base, after fetching the base", () => {
      // dev moves on GitHub, and this checkout hasn't fetched it yet
      commit(other, `dev-${Date.now()}`);
      git(other, "push", "--quiet", "origin", "dev");
      assert.equal(
        git(work, "merge-base", "--is-ancestor", "origin/dev", "HEAD"),
        "",
      );
      denies(
        "git push --force-with-lease",
        /`origin\/dev`, the PR's base, isn't an ancestor of HEAD/,
      );
      git(work, "rebase", "--quiet", "--no-gpg-sign", "origin/dev");
      allows("git push --force-with-lease");
    });

    it("a stacked PR behind the PR below it", () => {
      const pr = { ...openPr, baseRefName: "41-below" };
      commit(other, `below-${Date.now()}`);
      git(other, "push", "--quiet", "--force", "origin", "HEAD:41-below");
      denies(
        "git push --force-with-lease",
        /`origin\/41-below`, the PR's base, isn't an ancestor/,
        { pr },
      );
    });

    it("a force-push that isn't a plain command on its own", () => {
      for (const command of [
        "cd ../other && git push --force-with-lease",
        "git checkout dev; git push --force-with-lease",
        "git push --force-with-lease 2>&1 | tail -5",
        "git push --force-with-lease > out.txt",
        "(git push --force-with-lease)",
        "git push --force-with-lease origin $BRANCH",
        'git push --force-with-lease origin "$(git branch --show-current)"',
        "git -C ../other push --force-with-lease",
        "git -c remote.origin.mirror=true push --force-with-lease",
        "GIT_DIR=../other/.git git push --force-with-lease",
        "env GIT_DIR=../other/.git git push --force-with-lease",
        "command git push --force-with-lease",
        "git push --force-with-lease\ngit push --force",
      ]) {
        denies(command, /isn't a plain `git push`/);
      }
    });

    it("a force-push in a heredoc that runs, or after one", () => {
      for (const command of [
        "bash <<'EOF'\ngit push --force\nEOF",
        "cat <<'EOF' | sh\ngit push --force\nEOF",
        "cat > a.md <<EOF\n$(git push --force)\nEOF",
        "cat > a.md <<'EOF'\ntext\nEOF\ngit push --force",
      ]) {
        denies(command, /isn't a plain `git push`|forces the push/);
      }
    });

    it("a command whose quotes don't close", () => {
      denies("git push --force-with-lease 'origin", /quotes don't close/);
    });
  });

  it("is the only allow rule, and runs before every git command", () => {
    const settings = JSON.parse(
      readFileSync(join(root, ".claude/settings.json"), "utf8"),
    );
    // An allow rule without `*` matches only that exact command, so `--force`,
    // other refspecs and compound commands still need the user's OK, and the
    // hook checks every git command before the rule is used.
    assert.deepEqual(settings.permissions.allow, [
      "Bash(git push --force-with-lease)",
    ]);
    const [entry] = settings.hooks.PreToolUse;
    assert.equal(entry.matcher, "Bash");
    assert.equal(entry.hooks[0].if, "Bash(git *)");
    assert.equal(entry.hooks[0].onFailure, "block");
    assert.match(entry.hooks[0].command, /scripts\/guard-force-push\.mts/);
  });
});
