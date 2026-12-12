// Unit tests for check-secret-prints.mts, run by `pnpm test` with Node's own
// test runner. The fixtures hold only variable names, never a value that
// looks like a token.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  checkSecretPrints,
  EXCEPTION,
  isCredentialName,
  type Files,
  type Finding,
} from "./check-secret-prints.mts";

const SCRIPT = "deploy/example/script.sh";
const WORKFLOW = ".github/workflows/deploy-example.yml";

/** The findings for one script, as `line rule` */
function script(text: string): string[] {
  return summary(checkSecretPrints(new Map([[SCRIPT, text]])));
}

/** The findings for one workflow, as `line rule` */
function workflow(text: string): string[] {
  return summary(checkSecretPrints(new Map([[WORKFLOW, text]])));
}

function summary(findings: Finding[]): string[] {
  return findings.map(({ line, rule }) => `${line} ${rule}`);
}

/** A workflow with one step that runs `body`, indented under `run: |` */
function step(body: string, env = "", extra = ""): string {
  const indent = (text: string, spaces: number) =>
    text
      .split("\n")
      .map((line) => (line ? " ".repeat(spaces) + line : line))
      .join("\n");
  return [
    "name: Example",
    "on: workflow_dispatch",
    "jobs:",
    "  deploy:",
    "    runs-on: ubuntu-latest",
    "    steps:",
    "      - name: Step",
    ...(env ? ["        env:", indent(env, 10)] : []),
    ...(extra ? [indent(extra, 8)] : []),
    "        run: |",
    indent(body, 10),
    "",
  ].join("\n");
}

describe("credential-like names", () => {
  it("counts TOKEN, PASSWORD, PASSWD, SECRET, CREDENTIAL, CREDS and _KEY", () => {
    for (const name of [
      "HCLOUD_TOKEN",
      "token",
      "DB_PASSWORD",
      "PASSWD",
      "CLIENT_SECRET",
      "GOOGLE_CREDENTIALS",
      "creds",
      "SSH_PRIVATE_KEY",
      "api_key",
    ]) {
      assert.ok(isCredentialName(name), name);
    }
  });

  it("leaves out names that hold no credential", () => {
    for (const name of [
      "HAS_TOKEN",
      "is_secret",
      "NO_PASSWORD",
      "SECRET_NAME",
      "AWS_ACCESS_KEY_ID",
      "ROLE_ARN",
      "TOKEN_COUNT",
      "TOKEN_LENGTH",
      "TOKEN_SET",
      "TOKEN_FILE",
      "CREDENTIALS_PATH",
      "KEYBOARD",
      "MONKEY",
    ]) {
      assert.ok(!isCredentialName(name), name);
    }
  });

  it("counts a _FILE or _PATH name for a command that reads the file", () => {
    assert.ok(isCredentialName("TOKEN_FILE", new Set(), true));
  });
});

describe("shell tracing", () => {
  for (const [name, text] of [
    ["set -x", "set -x"],
    ["set -euxo pipefail", "set -euxo pipefail"],
    ["set -o xtrace", "set -o xtrace"],
    ["bash -x", 'bash -x "$here/create.sh"'],
    ["sh -x", "sh -x ./create.sh"],
    ["a wrapped shell", "env FOO=1 bash -ex ./create.sh"],
    ["after &&", 'cd "$dir" && set -x'],
  ]) {
    it(`fails on ${name}`, () => {
      assert.deepEqual(script(`#!/usr/bin/env bash\n${text}\n`), ["2 trace"]);
    });
  }

  it("fails on a -x shebang", () => {
    assert.deepEqual(script("#!/bin/bash -x\necho hi\n"), ["1 trace"]);
  });

  it("fails on a step's shell with -x", () => {
    assert.deepEqual(workflow(step("echo hi", "", "shell: bash -x {0}")), [
      "8 trace",
    ]);
  });

  for (const [name, text] of [
    ["set -euo pipefail", "set -euo pipefail"],
    ["set +x", "set +x"],
    ["a script named like an option", "bash ./x.sh -x"],
    ["bash -c", "bash -c 'true'"],
    ["tar -x", 'tar -xzf "$archive"'],
    ["a .sh file", "./create.sh -x"],
    ["a comment", "# set -x would print the token"],
    ["a quoted word", 'echo "set -x"'],
  ]) {
    it(`passes ${name}`, () => {
      assert.deepEqual(script(`#!/usr/bin/env bash\n${text}\n`), []);
    });
  }
});

describe("secrets in workflows", () => {
  it("passes a secret in env:", () => {
    assert.deepEqual(
      workflow(
        step(
          "upctl server list\n",
          "UPCLOUD_TOKEN: ${{ secrets.UPCLOUD_TOKEN }}",
        ),
      ),
      [],
    );
  });

  it("passes a secret in a with: input of a pinned action", () => {
    const text = [
      "on: workflow_dispatch",
      "jobs:",
      "  deploy:",
      "    runs-on: ubuntu-latest",
      "    steps:",
      "      - uses: example/login@0123456789abcdef0123456789abcdef01234567 # v1.0.0",
      "        with:",
      "          password: ${{ secrets.EXAMPLE_PASSWORD }}",
      "      - uses: ./.github/actions/setup-example",
      "        with:",
      "          token: ${{ secrets.EXAMPLE_TOKEN }}",
      "",
    ].join("\n");
    assert.deepEqual(workflow(text), []);
  });

  it("fails on a secret in a with: input of an action pinned to a tag", () => {
    const text = [
      "on: workflow_dispatch",
      "jobs:",
      "  deploy:",
      "    runs-on: ubuntu-latest",
      "    steps:",
      "      - uses: example/login@v1",
      "        with:",
      "          password: ${{ secrets.EXAMPLE_PASSWORD }}",
      "",
    ].join("\n");
    assert.deepEqual(workflow(text), ["8 secret-expression"]);
  });

  it("fails on a secret in the env: of a step using an action pinned to a tag", () => {
    const text = [
      "on: workflow_dispatch",
      "jobs:",
      "  deploy:",
      "    runs-on: ubuntu-latest",
      "    steps:",
      "      - uses: example/setup@main",
      "        env:",
      "          EXAMPLE_TOKEN: ${{ secrets.EXAMPLE_TOKEN }}",
      "",
    ].join("\n");
    assert.deepEqual(workflow(text), ["8 secret-expression"]);
  });

  it("fails on a secret in run:", () => {
    assert.deepEqual(
      workflow(
        step('upctl server list --token "${{ secrets.UPCLOUD_TOKEN }}"'),
      ),
      ["9 secret-expression"],
    );
  });

  it("fails on a secret in a one-line run:", () => {
    const text = [
      "on: workflow_dispatch",
      "jobs:",
      "  deploy:",
      "    runs-on: ubuntu-latest",
      "    steps:",
      "      - run: echo ${{ secrets.EXAMPLE_TOKEN }}",
      "",
    ].join("\n");
    assert.deepEqual(workflow(text), ["6 secret-expression"]);
  });

  it("fails on a credential's expression in run:", () => {
    assert.deepEqual(
      workflow(
        step(
          'curl -H "Authorization: Bearer ${{ steps.auth.outputs.access_token }}" "$url"',
        ),
      ),
      ["9 secret-expression"],
    );
    assert.deepEqual(
      workflow(step('gh api user --header "${{ github.token }}"')),
      ["9 secret-expression"],
    );
  });

  it("passes an expression with no credential in run:", () => {
    assert.deepEqual(
      workflow(
        step(
          'echo "${{ steps.check.outputs.has_token }} ${{ github.run_id }}"',
        ),
      ),
      [],
    );
  });

  it("fails on a secret anywhere else", () => {
    const text = [
      "on: workflow_dispatch",
      "jobs:",
      "  deploy:",
      "    runs-on: ubuntu-latest",
      "    steps:",
      "      - name: Step",
      "        if: ${{ secrets.EXAMPLE_TOKEN != '' }}",
      "        run: true",
      "",
    ].join("\n");
    assert.deepEqual(workflow(text), ["7 secret-expression"]);
  });
});

describe("printing a credential", () => {
  for (const [name, text] of [
    ["echo", 'echo "$HCLOUD_TOKEN"'],
    ["echo with braces", 'echo "token: ${UPCLOUD_TOKEN}"'],
    ["a substring", 'echo "${API_TOKEN:0:4}"'],
    ["a default", 'echo "${API_TOKEN:-none}"'],
    ["printf", "printf '%s\\n' \"$DB_PASSWORD\""],
    ["printf to stderr", "printf '%s' \"$client_secret\" >&2"],
    ["base64", 'printf %s "$API_TOKEN" | base64'],
    ["tee", 'echo "$API_TOKEN" | tee "$out"'],
    ["a filter chain", 'echo "$creds" | jq . | head -n 5'],
    ["cat of a credential's file", 'cat "$GOOGLE_APPLICATION_CREDENTIALS"'],
    ["cat of a _FILE", 'cat "$TOKEN_FILE"'],
    ["a here-string", 'base64 <<< "$API_TOKEN"'],
    ["printenv", "printenv HCLOUD_TOKEN"],
    ["declare -p", "declare -p API_TOKEN"],
    ["every variable: env", "env"],
    ["every variable: printenv", "printenv | sort"],
    ["every variable: export -p", "export -p"],
    ["every variable: set", "set"],
    [
      "a variable assigned from one",
      'header="Bearer $API_TOKEN"\necho "$header"',
    ],
    ["a credential command", "gcloud auth print-access-token"],
    ["gh auth token", "gh auth token"],
    ["az's access token", "az account get-access-token --output json"],
    ["aws sts", "aws sts get-session-token"],
    ["a credential command in echo", 'echo "$(gh auth token)"'],
    ["a continued line", 'printf "%s %s" \\\n  "$name" "$API_TOKEN"'],
    ["a pipe on the next line", 'printf %s "$API_TOKEN" |\n  base64'],
  ]) {
    it(`fails on ${name}`, () => {
      const findings = script(`${text}\n`);
      assert.ok(
        findings.length > 0 && findings.every((f) => f.endsWith(" print")),
        `${text}: ${findings.join(", ")}`,
      );
    });
  }

  for (const [name, text, file] of [
    ["echo", 'echo "token=$API_TOKEN" >> "$GITHUB_ENV"', "GITHUB_ENV"],
    [
      "printf",
      'printf "t=%s\\n" "$API_TOKEN" >>"$GITHUB_OUTPUT"',
      "GITHUB_OUTPUT",
    ],
    [
      "the summary",
      'echo "$API_TOKEN" >> $GITHUB_STEP_SUMMARY',
      "GITHUB_STEP_SUMMARY",
    ],
    [
      "jq",
      'jq -n --arg t "$API_TOKEN" \'{t: $t}\' >> "$GITHUB_OUTPUT"',
      "GITHUB_OUTPUT",
    ],
    ["a credential command", 'gh auth token >> "$GITHUB_ENV"', "GITHUB_ENV"],
  ]) {
    it(`fails on writing one to ${file} with ${name}`, () => {
      const findings = checkSecretPrints(new Map([[SCRIPT, `${text}\n`]]));
      assert.equal(findings.length, 1, text);
      assert.equal(findings[0].rule, "print");
      assert.match(findings[0].message, new RegExp(file));
    });
  }

  it("fails on to_env with a credential", () => {
    assert.deepEqual(script('to_env API_TOKEN "$API_TOKEN"\n'), ["1 print"]);
  });

  it("fails on a heredoc printed or written to a GitHub file", () => {
    assert.deepEqual(script("cat <<EOF\ntoken: $API_TOKEN\nEOF\n"), [
      "2 print",
    ]);
    assert.deepEqual(
      script(
        'cat >> "$GITHUB_OUTPUT" <<EOF\nname=$name\ntoken=${API_TOKEN}\nEOF\n',
      ),
      ["3 print"],
    );
  });

  it("fails on a name an env: entry gets from a secret", () => {
    assert.deepEqual(
      workflow(step('echo "$LOGIN"', "LOGIN: ${{ secrets.EXAMPLE }}")),
      ["11 print"],
    );
  });

  for (const [name, text] of [
    ["a name that's only text", 'echo "TOKEN_FILE=$path"'],
    ["a yes-or-no", 'echo "Has a token: $HAS_TOKEN"'],
    ["a path", 'echo "Credentials in $CREDENTIALS_PATH"'],
    ["a secret's name", 'echo "Reading $SECRET_NAME"'],
    ["a key's ID", 'echo "$AWS_ACCESS_KEY_ID"'],
    ["single quotes", "echo 'Set $API_TOKEN in the environment'"],
    ["a length", 'echo "${#API_TOKEN} characters"'],
    ["whether it's set", 'echo "token ${API_TOKEN:+is set}"'],
    ["a mask", 'echo "::add-mask::$API_TOKEN"'],
    [
      "a pipe into a command that reads it",
      'printf %s "$DB_PASSWORD" | docker login --password-stdin -u me',
    ],
    ["a file", 'printf %s "$API_TOKEN" > "$RUNNER_TEMP/token"'],
    ["/dev/null", 'echo "$API_TOKEN" > /dev/null'],
    ["printf -v", 'printf -v header "Bearer %s" "$API_TOKEN"'],
    ["a test", '[ -n "$API_TOKEN" ] || exit 1'],
    [
      "a captured credential command",
      "token=$(gcloud auth print-access-token)",
    ],
    [
      "a command substitution",
      'echo "$(printf %s "$API_TOKEN" | wc -c) characters"',
    ],
    [
      "a heredoc into a command",
      "gcloud secrets create x --data-file=- <<EOF\n$API_TOKEN\nEOF",
    ],
    ["a quoted heredoc", "cat <<'EOF'\n$API_TOKEN\nEOF"],
    ["env with a command", "env FOO=1 ./create.sh"],
    ["a CLI reading its token", "hcloud server list --output json"],
    ["a comment", '# echo "$API_TOKEN"'],
    [
      "a non-credential to GITHUB_ENV",
      'echo "RUN_ID=$RUN_ID" >> "$GITHUB_ENV"',
    ],
  ]) {
    it(`passes ${name}`, () => {
      assert.deepEqual(script(`${text}\n`), [], text);
    });
  }
});

describe("debug logging", () => {
  for (const [name, text] of [
    ["upctl --debug", "upctl --debug server list"],
    ["hcloud --debug", "hcloud server list --debug"],
    ["aws --debug", "aws ec2 describe-instances --debug"],
    ["gcloud --log-http", "gcloud compute instances list --log-http"],
    [
      "gcloud --verbosity debug",
      "gcloud compute instances list --verbosity=debug",
    ],
    [
      "gcloud --verbosity info",
      "gcloud compute instances list --verbosity info",
    ],
    ["az --verbose", "az vm list --verbose"],
    ["az --debug in $( )", 'ids=$(az vm list --debug --query "[].id")'],
    ["a full path", "/usr/local/bin/aws s3 ls --debug"],
    ["a continued line", "aws ec2 run-instances \\\n  --debug"],
    ["curl -v", 'curl -v -H "Authorization: Bearer $x" "$url"'],
    ["curl -sSv", 'curl -sSv "$url"'],
    ["curl --trace-ascii", 'curl --trace-ascii - "$url"'],
    ["gcloud's setting", "gcloud config set core/log_http true"],
    ["HCLOUD_DEBUG", "HCLOUD_DEBUG=1 hcloud server list"],
    ["CLOUDSDK_CORE_LOG_HTTP", "export CLOUDSDK_CORE_LOG_HTTP=true"],
  ]) {
    it(`fails on ${name}`, () => {
      const findings = script(`${text}\n`);
      assert.ok(
        findings.length > 0 && findings.every((f) => f.endsWith(" debug")),
        `${text}: ${findings.join(", ")}`,
      );
    });
  }

  it("fails on a debug switch in env:", () => {
    assert.deepEqual(
      workflow(
        step("gcloud compute instances list", "CLOUDSDK_CORE_VERBOSITY: debug"),
      ),
      ["9 debug"],
    );
  });

  for (const [name, text] of [
    ["--quiet", "gcloud compute instances list --quiet"],
    ["--verbosity error", "gcloud compute instances list --verbosity=error"],
    ["--output", "aws ec2 describe-instances --output text"],
    ["a word that holds the name", "echo 'debug: see the logs'"],
    ["curl -sS", 'curl -sS --max-time 10 -o "$body" -w "%{http_code}" "$url"'],
    ["another command's -v", "grep -v '^#' list"],
    ["HCLOUD_DEBUG off", "HCLOUD_DEBUG=0 hcloud server list"],
    ["CLOUDSDK_CORE_LOG_HTTP off", "export CLOUDSDK_CORE_LOG_HTTP=false"],
  ]) {
    it(`passes ${name}`, () => {
      assert.deepEqual(script(`${text}\n`), [], text);
    });
  }
});

describe("exceptions", () => {
  it("excuses a finding with a reason on the same line", () => {
    assert.deepEqual(
      script(
        `echo "$API_TOKEN_HINT" # ${EXCEPTION} holds only the first character\n`,
      ),
      [],
    );
  });

  it("excuses a continued command from its last line", () => {
    assert.deepEqual(
      script(
        `printf "%s" \\\n  "$API_TOKEN_HINT" # ${EXCEPTION} holds only the first character\n`,
      ),
      [],
    );
  });

  it("excuses a finding in a workflow", () => {
    assert.deepEqual(
      workflow(
        step(
          `echo "$API_TOKEN_HINT" # ${EXCEPTION} holds only the first character`,
        ),
      ),
      [],
    );
  });

  it("fails on an exception without a reason", () => {
    const files: Files = new Map([
      [SCRIPT, `echo "$API_TOKEN" # ${EXCEPTION} fine\n`],
    ]);
    assert.deepEqual(summary(checkSecretPrints(files)), [
      "1 print",
      "1 exception",
    ]);
  });

  it("fails on an exception that excuses nothing", () => {
    assert.deepEqual(
      script(`echo "$name" # ${EXCEPTION} it is only a name\n`),
      ["1 exception"],
    );
  });

  it("doesn't excuse another line", () => {
    assert.deepEqual(
      script(`# ${EXCEPTION} the next line is fine\necho "$API_TOKEN"\n`),
      ["1 exception", "2 print"],
    );
  });
});
