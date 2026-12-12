// Unit tests for the provider-neutral scripts in deploy/ci that every
// provider's deploy shares: shared-settings.sh and write-summary.sh. Run by
// `pnpm test` with Node's own test runner. Each script runs in bash, as on
// the runner, with only the environment the test gives it.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

const ci = path.join(import.meta.dirname, "../deploy/ci");
const dir = mkdtempSync(path.join(tmpdir(), "deploy-ci-"));

type Result = {
  status: number | null;
  stdout: string;
  stderr: string;
  /** What the script wrote to GITHUB_ENV or GITHUB_STEP_SUMMARY */
  written: string;
};

let outputs = 0;

/** Runs a bash script with only PATH, HOME and the given environment */
function bash(
  script: string,
  args: string[] = [],
  env: Record<string, string> = {},
): Result {
  const written = path.join(dir, `out-${outputs++}`);
  writeFileSync(written, "");
  const result = spawnSync("bash", [script, ...args], {
    encoding: "utf8",
    env: {
      PATH: process.env.PATH ?? "",
      HOME: dir,
      GITHUB_ENV: written,
      GITHUB_STEP_SUMMARY: written,
      ...env,
    },
  });
  return {
    status: result.status,
    stdout: result.stdout,
    stderr: result.stderr,
    written: readFileSync(written, "utf8"),
  };
}

/** A script in the temporary folder, as a provider's script would be */
function script(name: string, body: string): string {
  const file = path.join(dir, name);
  writeFileSync(file, `#!/usr/bin/env bash\nset -euo pipefail\n${body}\n`);
  return file;
}

describe("shared-settings.sh", () => {
  // As a provider's settings.sh uses it
  const settings = script(
    "settings.sh",
    `. "${ci}/shared-settings.sh"
shared_settings
[[ $ZONE =~ ^[a-z]{2}-[a-z]{3}[0-9]$ ]] || fail "ZONE must be a zone, not '$ZONE'."
to_env ZONE "$ZONE"
check_hostname PARANOID_HOST "$PARANOID_HOST"
to_env PARANOID_HOST "$PARANOID_HOST"
settings_line "zone: $ZONE"`,
  );
  const good = {
    MAX_EGRESS_MBIT: "2",
    DOMAIN: "",
    RUN_ID: "12345678901",
    ZONE: "fi-hel1",
    PARANOID_HOST: "1-2-3-4.sslip.io",
  };

  it("passes the checked settings on and logs them", () => {
    const result = bash(settings, [], good);
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.equal(
      result.written,
      [
        "MAX_EGRESS_MBIT=2",
        "DOMAIN=",
        "RUN_ID=12345678901",
        "ZONE=fi-hel1",
        "PARANOID_HOST=1-2-3-4.sslip.io",
        "",
      ].join("\n"),
    );
    assert.equal(result.stdout, "Outbound limit: 2 Mbit/s, zone: fi-hel1\n");
  });

  it("uses 2 Mbit/s when MAX_EGRESS_MBIT is empty", () => {
    const result = bash(settings, [], { ...good, MAX_EGRESS_MBIT: "" });
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.match(result.written, /^MAX_EGRESS_MBIT=2\n/);
  });

  it("reads whole numbers in decimal, without their leading zeros", () => {
    const result = bash(settings, [], { ...good, MAX_EGRESS_MBIT: "08" });
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.match(result.written, /^MAX_EGRESS_MBIT=8\n/);
  });

  for (const [name, value, message] of [
    ["MAX_EGRESS_MBIT", "0", "MAX_EGRESS_MBIT must be a whole number from 1"],
    ["MAX_EGRESS_MBIT", "51", "from 1 to 50, not '51'"],
    ["MAX_EGRESS_MBIT", "1.5", "not '1.5'"],
    ["DOMAIN", "Chat.Example.com", "DOMAIN must be a lower-case hostname"],
    ["DOMAIN", "chat.example.com/x", "DOMAIN must be"],
    ["RUN_ID", "12a", "The run ID isn't a number"],
    ["RUN_ID", "1 2", "The run ID isn't a number"],
    ["RUN_ID", "", "The run ID isn't a number"],
    ["ZONE", "fi-hel1;", "ZONE must be a zone"],
    ["PARANOID_HOST", "Example.com", "PARANOID_HOST must be a lower-case"],
    ["PARANOID_HOST", "x.sslip.io;reboot", "PARANOID_HOST must be"],
    ["PARANOID_HOST", "-x.sslip.io", "PARANOID_HOST must be"],
  ]) {
    it(`refuses ${name}=${JSON.stringify(value)}`, () => {
      const result = bash(settings, [], { ...good, [name]: value });
      assert.equal(result.status, 1);
      assert.ok(result.stdout.includes("::error::"), result.stdout);
      assert.ok(result.stdout.includes(message), result.stdout);
      // Nothing after the bad value is passed on
      assert.ok(!result.written.includes("PARANOID_HOST="), result.written);
    });
  }

  it("refuses a value with a line break, and escapes it in the error", () => {
    const result = bash(settings, [], {
      ...good,
      MAX_EGRESS_MBIT: "1\nNODE_OPTIONS=--require=/tmp/x",
    });
    assert.equal(result.status, 1);
    assert.ok(!result.written.includes("NODE_OPTIONS"));
    // One annotation, which a value can't end to start another command
    assert.equal(result.stdout.trimEnd().split("\n").length, 1);
    assert.ok(
      result.stdout.includes("not '1%0ANODE_OPTIONS=--require=/tmp/x'"),
      result.stdout,
    );
  });

  it("escapes % and carriage returns in an error", () => {
    const result = bash(settings, [], { ...good, MAX_EGRESS_MBIT: "5%\r" });
    assert.equal(result.status, 1);
    assert.ok(result.stdout.includes("not '5%25%0D'"), result.stdout);
  });

  it("needs the run ID", () => {
    const { RUN_ID: _, ...withoutRunId } = good;
    const result = bash(settings, [], withoutRunId);
    assert.equal(result.status, 1);
    assert.ok(result.stdout.includes("The run ID isn't a number: ''"));
  });

  it("passes the owner's domain on", () => {
    const result = bash(settings, [], { ...good, DOMAIN: "chat.example.com" });
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.ok(result.written.includes("DOMAIN=chat.example.com\n"));
  });

  describe("paranoid_host", () => {
    const host = script(
      "host.sh",
      `. "${ci}/shared-settings.sh"
paranoid_host "$1"
echo "$PARANOID_HOST"`,
    );

    it("uses sslip.io for the reserved address", () => {
      const result = bash(host, ["94.237.1.20"]);
      assert.equal(result.status, 0, result.stdout + result.stderr);
      assert.equal(result.stdout, "94-237-1-20.sslip.io\n");
      assert.equal(result.written, "PARANOID_HOST=94-237-1-20.sslip.io\n");
    });

    it("uses the owner's domain when there is one", () => {
      const result = bash(host, ["94.237.1.20"], {
        DOMAIN: "chat.example.com",
      });
      assert.equal(result.status, 0, result.stdout + result.stderr);
      assert.equal(result.written, "PARANOID_HOST=chat.example.com\n");
    });

    for (const ip of [
      "",
      "1.2.3",
      "1.2.3.256",
      "1.2.3.4\nX=1",
      "::1",
      "a.b.c.d",
    ]) {
      it(`refuses the address ${JSON.stringify(ip)}`, () => {
        const result = bash(host, [ip]);
        assert.equal(result.status, 1);
        assert.ok(
          result.stdout.includes("isn't an IPv4 address"),
          result.stdout,
        );
        assert.equal(result.written, "");
      });
    }
  });

  describe("to_env", () => {
    const toEnv = script(
      "to-env.sh",
      `. "${ci}/shared-settings.sh"
to_env "$1" "$2"`,
    );

    it("writes a name and a value", () => {
      const result = bash(toEnv, ["ZONE", "fi-hel1"]);
      assert.equal(result.status, 0);
      assert.equal(result.written, "ZONE=fi-hel1\n");
    });

    for (const name of ["zone", "ZONE=X", "ZONE<<EOF", "1ZONE", ""]) {
      it(`refuses the name ${JSON.stringify(name)}`, () => {
        const result = bash(toEnv, [name, "x"]);
        assert.equal(result.status, 1);
        assert.ok(result.stdout.includes("isn't a name for GITHUB_ENV"));
        assert.equal(result.written, "");
      });
    }

    for (const value of ["a\nB=1", "a\rB=1", "\n"]) {
      it(`refuses the value ${JSON.stringify(value)}`, () => {
        const result = bash(toEnv, ["ZONE", value]);
        assert.equal(result.status, 1);
        assert.ok(result.stdout.includes("ZONE holds a line break"));
        assert.equal(result.written, "");
      });
    }
  });
});

describe("write-summary.sh", () => {
  const summary = path.join(ci, "write-summary.sh");
  const args = {
    "--url": "https://1-2-3-4.sslip.io",
    "--size": "cx23",
    "--region": "nbg1",
    "--stop": "Stop Hetzner",
  };
  const argv = (values: Record<string, string>, ...extra: string[]) => [
    ...Object.entries(values).flat(),
    ...extra,
  ];

  it("writes the summary", () => {
    const result = bash(summary, argv(args));
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.equal(
      result.written,
      [
        "## Paranoid is running",
        "",
        "**<https://1-2-3-4.sslip.io>**",
        "",
        "- Size: cx23, in nbg1. It runs until the next deploy replaces it, or Stop Hetzner deletes it.",
        "",
      ].join("\n"),
    );
  });

  it("adds the provider's extra lines last", () => {
    const result = bash(
      summary,
      argv(
        { ...args, "--size": "e2-micro", "--region": "europe-north1-b" },
        "--extra",
        "The server costs about $7 a month.",
        "--extra",
        "A second line.",
      ),
    );
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.ok(result.written.includes("- Size: e2-micro, in europe-north1-b."));
    assert.match(
      result.written,
      /deletes it\.\n- The server costs about \$7 a month\.\n- A second line\.\n$/,
    );
  });

  for (const [name, value, message] of [
    ["--url", "http://1-2-3-4.sslip.io", "The URL isn't"],
    ["--url", "https://x.sslip.io/path", "The URL isn't"],
    ["--url", "https://x.sslip.io>**<a", "The URL isn't"],
    ["--size", "cx23 [x](y)", "The size isn't"],
    ["--size", "Standard_B2ats_v2\n<b>", "The size isn't"],
    ["--region", "NBG1", "The region isn't"],
    ["--region", "", "The region isn't"],
    ["--stop", "Restart Hetzner", "The stop workflow's name isn't"],
    ["--stop", "Stop [x](y)", "The stop workflow's name isn't"],
  ]) {
    it(`refuses ${name} ${JSON.stringify(value)}`, () => {
      const result = bash(summary, argv({ ...args, [name]: value }));
      assert.equal(result.status, 1);
      assert.ok(result.stdout.includes(`::error::${message}`), result.stdout);
      assert.equal(result.written, "");
    });
  }

  for (const extra of ["`code`", "See [this](https://example.com).", "<b>"]) {
    it(`refuses the extra line ${JSON.stringify(extra)}`, () => {
      const result = bash(summary, argv(args, "--extra", extra));
      assert.equal(result.status, 1);
      assert.ok(result.stdout.includes("::error::Each --extra line must be"));
      assert.equal(result.written, "");
    });
  }

  for (const extra of [["--colour", "red"], ["--url"]]) {
    it(`refuses ${JSON.stringify(extra)} with the usage`, () => {
      const result = bash(summary, argv(args, ...extra));
      assert.equal(result.status, 2);
      assert.ok(result.stderr.includes("Usage: "));
    });
  }

  it("needs every value", () => {
    const { "--stop": _, ...withoutStop } = args;
    const result = bash(summary, argv(withoutStop));
    assert.equal(result.status, 1);
    assert.ok(result.stdout.includes("::error::The stop workflow's name"));
  });
});
