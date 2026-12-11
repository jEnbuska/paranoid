/**
 * Fails when a deploy script or a workflow could print a secret. The
 * repository is public, so its Actions logs are too, and GitHub masks only
 * the exact value of a `secrets.*` secret: a transformed one (base64, a
 * substring, a token inside a CLI's JSON) gets through, and so do the
 * short-lived credentials the login actions make. CI runs it from the
 * repository root:
 *
 *   node scripts/check-secret-prints.mts [<root>]
 *
 * It reads `deploy/**\/*.sh`, the workflows in `.github/workflows` and
 * everything in `.github/actions` (action files and scripts), and reports:
 *
 * - trace: shell tracing, which prints every command with its values:
 *   `set -x`, `set -o xtrace`, `bash -x`, `sh -x`, a `-x` shebang or a step's
 *   `shell: bash -x {0}`.
 * - secret-expression: `${{ secrets.* }}` anywhere but an `env:` value or a
 *   `with:` input, and those only for an action pinned to a commit (or a
 *   local one) when the step uses one, and any
 *   `${{ }}` inside `run:` that holds a secret or a credential-like name,
 *   because GitHub shows the script, with its expressions filled in, in the
 *   log.
 * - print: printing a credential-like variable with echo, printf, cat, tee,
 *   a filter such as base64 or a heredoc, when the output reaches the log;
 *   writing one to GITHUB_ENV, GITHUB_OUTPUT or GITHUB_STEP_SUMMARY (also
 *   with the shared `to_env`); printing every variable (`env`, `printenv`,
 *   `export -p`, `declare -p`, a bare `set`); and running a command that
 *   prints a credential (`gh auth token`, `gcloud auth print-access-token`,
 *   `az account get-access-token`, `aws sts get-session-token` and the like)
 *   without capturing its output.
 * - debug: a provider CLI's debug or HTTP logging (`--debug`, `--verbose`,
 *   `--log-http`, `--trace`, `--verbosity debug` for upctl, hcloud, aws,
 *   gcloud, gsutil, bq and az, their environment switches, and curl's `-v`
 *   and `--trace`), which can print request headers.
 *
 * A credential-like name holds TOKEN, PASSWORD, PASSWD, SECRET, CREDENTIAL
 * or CREDS, or ends in _KEY, in any case. Names that hold no credential
 * don't count: HAS_, IS_ and NO_ at the start, or _NAME, _ID, _ARN, _COUNT,
 * _LENGTH or _SET at the end, and _FILE, _PATH or _DIR, except for cat,
 * which prints the file. So do the names of `env:` entries set from a
 * secret, and a shell variable assigned from a credential.
 *
 * An exception is an inline comment on the same line, `# secret-print-ok:`
 * and at least three words saying why it's safe, so every exception shows in
 * review. A comment that excuses nothing fails too.
 *
 * It's a pattern check, line by line, not a shell parser: it doesn't follow
 * a value through functions, files or a `{ ...; } >> "$GITHUB_ENV"` group,
 * and it misses what a script prints in ways it has no pattern for. It
 * doesn't repeat the other checks: gitleaks finds committed secrets, CodeQL
 * the workflows' injection, permissions and `toJSON(secrets)` problems and
 * the TypeScript's clear-text logging, and check-deploy-docs which secrets
 * each workflow uses.
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import type { Node, YAMLMap } from "yaml";
import {
  isMap,
  isPair,
  isScalar,
  LineCounter,
  parseDocument,
  visit,
} from "yaml";

/** Repository files by their path from the root, with `/` separators. */
export type Files = Map<string, string>;

export type Rule = "trace" | "secret-expression" | "print" | "debug";

export interface Finding {
  file: string;
  /** 1-based */
  line: number;
  rule: Rule | "exception";
  message: string;
}

/** The marker of an inline exception, after `#`. */
export const EXCEPTION = "secret-print-ok:";
const EXCEPTION_COMMENT = /#\s*secret-print-ok:(.*)$/;
const EXCEPTION_WORDS = 3;

// ---------------------------------------------------------------------------
// Names

const CREDENTIAL = /TOKEN|PASSWORD|PASSWD|SECRET|CREDENTIAL|CREDS|_KEY$/;
const NO_VALUE_PREFIX = /^(HAS|IS|NO)_/;
const NO_VALUE_SUFFIX = /_(NAME|NAMES|ID|IDS|ARN|COUNT|LENGTH|SET)$/;
const PATH_SUFFIX = /_(FILE|PATH|DIR)$/;

/**
 * Whether a variable's name says it holds a credential. `readsFile` is for
 * cat, which prints the file a _FILE or _PATH variable names. `extra` holds
 * names known to hold one whatever they're called.
 */
export function isCredentialName(
  name: string,
  extra: ReadonlySet<string> = new Set(),
  readsFile = false,
): boolean {
  if (extra.has(name)) return true;
  const upper = name.toUpperCase();
  if (!CREDENTIAL.test(upper)) return false;
  if (NO_VALUE_PREFIX.test(upper) || NO_VALUE_SUFFIX.test(upper)) return false;
  return readsFile || !PATH_SUFFIX.test(upper);
}

// ---------------------------------------------------------------------------
// Shell tokens

type Token =
  | { kind: "word"; text: string }
  | { kind: "op"; text: string }
  | { kind: "redirect"; text: string; fd: string; target?: string };

interface Tokens {
  tokens: Token[];
  /** The text without comments */
  code: string;
  /** Whether a quote, `$(`, `${` or backquote is still open at the end */
  open: boolean;
}

const OPERATORS = ["&&", "||", "|&", ";;", "|", ";", "&", "(", ")"];
const REDIRECT = /^([0-9]*)(&>>|&>|>>|>&|>\||<<<|<<-|<<|<&|<>|>|<)/;

/**
 * Splits shell text into words, operators and redirects, closely enough for
 * the patterns here: quotes, `$( )`, `${ }`, backquotes, comments and
 * backslash-newline. Words keep their quotes.
 */
function tokenize(text: string): Tokens {
  const tokens: Token[] = [];
  let code = "";
  let word = "";
  let wordStarted = false;
  let open = false;
  let i = 0;
  const flush = () => {
    if (wordStarted) tokens.push({ kind: "word", text: word });
    word = "";
    wordStarted = false;
  };

  /** The end of a quoted or bracketed part starting at `start`. */
  const skip = (start: number): number => {
    const first = text[start];
    if (first === "'") {
      const end = text.indexOf("'", start + 1);
      if (end < 0) {
        open = true;
        return text.length;
      }
      return end + 1;
    }
    if (first === "`") {
      let j = start + 1;
      while (j < text.length && text[j] !== "`") j += text[j] === "\\" ? 2 : 1;
      if (j >= text.length) open = true;
      return Math.min(j + 1, text.length);
    }
    if (first === '"') {
      let j = start + 1;
      while (j < text.length && text[j] !== '"') {
        if (text[j] === "\\") j += 2;
        else if (
          text[j] === "$" &&
          (text[j + 1] === "(" || text[j + 1] === "{")
        )
          j = skip(j);
        else if (text[j] === "`") j = skip(j);
        else j++;
      }
      if (j >= text.length) open = true;
      return Math.min(j + 1, text.length);
    }
    // $( ... ) or ${ ... }
    const close = text[start + 1] === "(" ? ")" : "}";
    const opening = text[start + 1];
    let depth = 1;
    let j = start + 2;
    while (j < text.length && depth > 0) {
      const c = text[j];
      if (c === "\\") j += 2;
      else if (c === "'" || c === '"' || c === "`") j = skip(j);
      else {
        if (c === opening) depth++;
        else if (c === close) depth--;
        j++;
      }
    }
    if (depth > 0) open = true;
    return Math.min(j, text.length);
  };

  while (i < text.length) {
    const c = text[i];
    if (c === "\\" && text[i + 1] === "\n") {
      code += " ";
      i += 2;
      flush();
      continue;
    }
    if (c === " " || c === "\t") {
      code += c;
      i++;
      flush();
      continue;
    }
    if (c === "\n") {
      flush();
      // A line that ends in |, && or || goes on to the next one
      const last = tokens.at(-1);
      if (!(last?.kind === "op" && ["|", "|&", "&&", "||"].includes(last.text)))
        tokens.push({ kind: "op", text: ";" });
      code += c;
      i++;
      continue;
    }
    if (c === "#" && !wordStarted) {
      const end = text.indexOf("\n", i);
      i = end < 0 ? text.length : end;
      continue;
    }
    if (!wordStarted) {
      const redirect = REDIRECT.exec(text.slice(i));
      if (redirect) {
        tokens.push({ kind: "redirect", text: redirect[2], fd: redirect[1] });
        code += redirect[0];
        i += redirect[0].length;
        continue;
      }
      const operator = OPERATORS.find((op) => text.startsWith(op, i));
      if (operator) {
        tokens.push({ kind: "op", text: operator });
        code += operator;
        i += operator.length;
        continue;
      }
    } else if (
      c === ">" ||
      c === "<" ||
      c === "|" ||
      c === ";" ||
      c === "&" ||
      c === "(" ||
      c === ")"
    ) {
      // `a>b`, `a|b`: the word ends here
      flush();
      continue;
    }
    let end = i + 1;
    if (c === "\\") end = Math.min(i + 2, text.length);
    else if (c === "'" || c === '"' || c === "`") end = skip(i);
    else if (c === "$" && (text[i + 1] === "(" || text[i + 1] === "{"))
      end = skip(i);
    word += text.slice(i, end);
    code += text.slice(i, end);
    wordStarted = true;
    i = end;
  }
  flush();

  // A redirect's target is the word after it
  const merged: Token[] = [];
  for (let k = 0; k < tokens.length; k++) {
    const token = tokens[k];
    const next = tokens[k + 1];
    if (token.kind === "redirect" && next?.kind === "word") {
      merged.push({ ...token, target: next.text });
      k++;
    } else merged.push(token);
  }
  return { tokens: merged, code, open };
}

/**
 * The variables a word expands, outside single quotes and outside `$( )`.
 * `${#NAME}` (a length), `${NAME:+word}` and `${NAME+word}` (a word, not
 * the value) and `${!NAME}` don't count.
 */
function expansions(word: string): string[] {
  const names: string[] = [];
  let single = false;
  let double = false;
  for (let i = 0; i < word.length; i++) {
    const c = word[i];
    if (c === "\\" && !single) {
      i++;
      continue;
    }
    if (c === "'" && !double) single = !single;
    else if (c === '"' && !single) double = !double;
    else if (c === "$" && !single) {
      if (word[i + 1] === "(") {
        // Skip the command substitution
        let depth = 0;
        let j = i + 1;
        for (; j < word.length; j++) {
          if (word[j] === "(") depth++;
          else if (word[j] === ")" && --depth === 0) break;
        }
        i = j;
        continue;
      }
      if (word[i + 1] === "{") {
        const match = /^\$\{([A-Za-z_][A-Za-z0-9_]*)(:?\+)?/.exec(
          word.slice(i),
        );
        if (match && !match[2]) names.push(match[1]);
        continue;
      }
      const match = /^\$([A-Za-z_][A-Za-z0-9_]*)/.exec(word.slice(i));
      if (match) names.push(match[1]);
    }
  }
  return names;
}

// ---------------------------------------------------------------------------
// Commands

interface Command {
  /** The words, with assignments and wrappers such as `command` removed */
  words: string[];
  /** Leading `NAME=value` words, and `export`/`declare` ones */
  assignments: string[];
  redirects: { text: string; fd: string; target?: string }[];
}

const KEYWORDS = new Set([
  "{",
  "}",
  "!",
  "if",
  "then",
  "else",
  "elif",
  "fi",
  "do",
  "done",
  "while",
  "until",
  "time",
]);
const WRAPPERS = new Set(["command", "builtin", "exec", "nohup", "sudo"]);
const ASSIGNMENT = /^[A-Za-z_][A-Za-z0-9_]*\+?=/;

/** Pipelines, each a list of commands joined by `|`. */
function pipelines(tokens: Token[]): Command[][] {
  const result: Command[][] = [];
  let pipeline: Command[] = [];
  let command: Command = { words: [], assignments: [], redirects: [] };
  const endCommand = () => {
    pipeline.push(command);
    command = { words: [], assignments: [], redirects: [] };
  };
  const endPipeline = () => {
    endCommand();
    result.push(pipeline);
    pipeline = [];
  };
  for (const token of tokens) {
    if (token.kind === "op") {
      if (token.text === "|" || token.text === "|&") endCommand();
      else endPipeline();
    } else if (token.kind === "redirect") command.redirects.push(token);
    else if (command.words.length === 0 && KEYWORDS.has(token.text)) continue;
    else if (command.words.length === 0 && ASSIGNMENT.test(token.text))
      command.assignments.push(token.text);
    else if (command.words.length === 0 && WRAPPERS.has(token.text)) continue;
    else command.words.push(token.text);
  }
  endPipeline();
  for (const commands of result) {
    for (const one of commands) {
      // env A=b cmd: the command is cmd
      if (one.words[0] === "env") {
        let k = 1;
        while (one.words[k]?.startsWith("-")) k++;
        while (k < one.words.length && ASSIGNMENT.test(one.words[k])) {
          one.assignments.push(one.words[k]);
          k++;
        }
        if (k < one.words.length) one.words = one.words.slice(k);
      }
      if (
        ["export", "declare", "local", "readonly", "typeset"].includes(
          one.words[0],
        )
      ) {
        one.assignments.push(
          ...one.words.slice(1).filter((w) => ASSIGNMENT.test(w)),
        );
      }
    }
  }
  return result.filter((commands) =>
    commands.some((c) => c.words.length > 0 || c.assignments.length > 0),
  );
}

/** Commands whose stdout carries their input on, changed or not */
const FILTERS = new Set([
  "cat",
  "tee",
  "base64",
  "base32",
  "basenc",
  "jq",
  "yq",
  "sed",
  "awk",
  "gawk",
  "tr",
  "cut",
  "head",
  "tail",
  "rev",
  "xxd",
  "od",
  "hexdump",
  "sort",
  "uniq",
  "grep",
  "fold",
  "column",
  "paste",
  "openssl",
  "gzip",
  "envsubst",
]);

const GITHUB_FILE = /GITHUB_(ENV|OUTPUT|STEP_SUMMARY)/;
type Sink = "log" | "github" | "elsewhere";

const unquote = (word: string) => word.replace(/^["']|["']$/g, "");
const commandName = (word: string | undefined) =>
  word === undefined ? "" : unquote(word).replace(/^.*\//, "");

/** Where a command's stdout goes, if it's redirected. */
function redirected(command: Command): Sink | "github-file" | undefined {
  let sink: Sink | "github-file" | undefined;
  for (const { text, fd, target = "" } of command.redirects) {
    if (!/^(>|>>|>\||&>|&>>|>&)$/.test(text)) continue;
    // 2> and the like leave stdout alone
    if (fd !== "" && fd !== "1") continue;
    const name = unquote(target);
    if (text === ">&")
      sink = name === "2" || name === "1" ? "log" : "elsewhere";
    else if (GITHUB_FILE.test(name)) sink = "github-file";
    else if (/^\/dev\/(stdout|stderr|tty)$/.test(name)) sink = "log";
    else sink = "elsewhere";
  }
  return sink;
}

/**
 * Where the output of the pipeline's command at `index` ends up: in the log,
 * in a GitHub file, or somewhere else (a file, or a command that takes it
 * as input, such as `docker login --password-stdin`).
 */
function sinkOf(pipeline: Command[], index: number): Sink {
  for (let i = index; i < pipeline.length; i++) {
    const own = redirected(pipeline[i]);
    if (own === "github-file") return "github";
    if (own) return own;
    if (i === pipeline.length - 1) return "log";
    if (!FILTERS.has(commandName(pipeline[i + 1].words[0]))) return "elsewhere";
  }
  return "log";
}

/** Commands that print a credential to stdout */
const TOKEN_COMMANDS = [
  /\bgh\s+auth\s+token\b/,
  /\bgcloud\s+auth\s+(application-default\s+)?print-(access|identity)-token\b/,
  /\bgcloud\s+secrets\s+versions\s+access\b/,
  /\baz\s+account\s+get-access-token\b/,
  /\baz\s+keyvault\s+secret\s+show\b/,
  /\baws\s+(ecr|ecr-public)\s+get-login-password\b/,
  /\baws\s+sts\s+(get-session-token|get-federation-token|assume-role[a-z-]*)\b/,
  /\baws\s+configure\s+(get|export-credentials)\b/,
  /\baws\s+secretsmanager\s+get-secret-value\b/,
];

const CLIS = "upctl|hcloud|aws|gcloud|gsutil|bq|az";
const DEBUG_FLAG = new RegExp(
  `(?:^|[\\s;&|(\`])(?:[\\w./-]*/)?(${CLIS})\\s(?:[^;&|\\n)]*\\s)?(--(?:debug|verbose|log-http|trace)\\b|--verbosity[=\\s]+['"]?(?:debug|info)\\b)`,
);
const CURL_VERBOSE = new RegExp(
  `(?:^|[\\s;&|(\`])curl\\s(?:[^;&|\\n)]*\\s)?(-[A-Za-z]*v[A-Za-z]*|--verbose|--trace(?:-ascii)?)(?=[\\s;&|)]|$)`,
);
const GCLOUD_DEBUG_CONFIG =
  /\bgcloud\s+config\s+set\s+(?:core\/)?(?:log_http\s+['"]?true|verbosity\s+['"]?(?:debug|info))\b/;

/** An environment switch for a CLI's debug or HTTP logging. */
function debugSwitch(name: string, value: string): boolean {
  const v = unquote(value.trim()).toLowerCase();
  if (name === "HCLOUD_DEBUG") return v !== "" && v !== "false" && v !== "0";
  if (name === "CLOUDSDK_CORE_LOG_HTTP")
    return v !== "" && v !== "false" && v !== "0";
  if (name === "CLOUDSDK_CORE_VERBOSITY") return v === "debug" || v === "info";
  return false;
}

const TRACE_OPTION = /^-[A-Za-z]*x[A-Za-z]*$/;
const SHELLS = new Set(["bash", "sh", "zsh", "dash", "ksh"]);

/** Whether a command turns on shell tracing. */
function traces(words: string[]): boolean {
  const name = commandName(words[0]);
  const args = words.slice(1).map(unquote);
  if (name === "set") {
    return args.some(
      (a, i) =>
        TRACE_OPTION.test(a) || (a === "-o" && args[i + 1] === "xtrace"),
    );
  }
  if (SHELLS.has(name)) {
    for (let i = 0; i < args.length; i++) {
      const a = args[i];
      if (!a.startsWith("-") || a === "--" || a === "-") return false;
      if (TRACE_OPTION.test(a)) return true;
      if (a === "-o" && args[i + 1] === "xtrace") return true;
      if (a === "-o" || a === "-c") i++;
    }
  }
  return false;
}

// ---------------------------------------------------------------------------
// Checking shell text

interface Line {
  /** The text, without any YAML indentation */
  text: string;
  /** The line in the file, 1-based */
  number: number;
}

interface RawFinding {
  rule: Rule;
  message: string;
  /** Every physical line of the command, the first one reported */
  lines: number[];
}

/**
 * Checks shell lines: a script, or a `run:` block. `extra` holds names
 * known to hold a credential, and gains the variables assigned from one.
 */
function checkShell(
  lines: Line[],
  extra: Set<string> = new Set(),
): RawFinding[] {
  const found: RawFinding[] = [];
  let i = 0;
  while (i < lines.length) {
    // A logical line: continued by `\`, an open quote, or a trailing
    // `|`, `&&` or `||`
    const start = i;
    let text = lines[i].text;
    let tokens = tokenize(text);
    while (
      i + 1 < lines.length &&
      (tokens.open ||
        /\\$/.test(text) ||
        /(\||&&|\|\|)\s*$/.test(tokens.code.replace(/\s+$/, "")))
    ) {
      i++;
      text += "\n" + lines[i].text;
      tokens = tokenize(text);
    }
    const numbers = lines.slice(start, i + 1).map((line) => line.number);
    const report = (rule: Rule, message: string) =>
      found.push({ rule, message, lines: numbers });
    i++;

    const heredocs: {
      delimiter: string;
      expands: boolean;
      sink: Sink;
      strip: boolean;
    }[] = [];
    for (const pipeline of pipelines(tokens.tokens)) {
      pipeline.forEach((command, index) => {
        const { words, assignments } = command;
        const name = commandName(words[0]);
        const args = words.slice(1);
        const sink = sinkOf(pipeline, index);
        const where =
          sink === "github"
            ? `writes it to ${githubFile(command, pipeline, index)}`
            : "prints it in the log";

        if (traces(words)) {
          report(
            "trace",
            `\`${words.slice(0, 2).join(" ")}\` turns on shell tracing, which prints every command with its values.`,
          );
        }

        // Assignments: debug switches, and names that now hold a credential
        for (const assignment of assignments) {
          const [, variable, value] =
            /^([A-Za-z_][A-Za-z0-9_]*)\+?=(.*)$/s.exec(assignment) ?? [];
          if (!variable) continue;
          if (debugSwitch(variable, value)) {
            report(
              "debug",
              `${variable} turns on a CLI's debug logging, which can print request headers.`,
            );
          }
          if (expansions(value).some((n) => isCredentialName(n, extra))) {
            extra.add(variable);
          }
        }

        // Every variable at once
        const everything =
          (name === "env" && args.length === 0 && assignments.length === 0) ||
          (name === "printenv" && args.length === 0) ||
          (name === "set" && args.length === 0) ||
          ((name === "export" || name === "declare" || name === "typeset") &&
            args.length > 0 &&
            args.every((a) => /^-[a-zA-Z]*p[a-zA-Z]*$/.test(a)));
        if (everything && sink !== "elsewhere") {
          report(
            "print",
            `\`${words.join(" ")}\` ${sink === "github" ? `writes every variable to ${githubFile(command, pipeline, index)}` : "prints every variable"}, credentials included.`,
          );
        }

        // Values a printing command prints
        let printed: string[] = [];
        if ((name === "echo" || name === "printf") && !args.includes("-v")) {
          if (!args.some((a) => a.includes("::add-mask::"))) {
            printed = args
              .flatMap(expansions)
              .filter((n) => isCredentialName(n, extra));
          }
          for (const arg of args) {
            const token = TOKEN_COMMANDS.find((p) => p.test(arg));
            if (token && sink !== "elsewhere") {
              report(
                "print",
                `\`${name}\` of a command that prints a credential ${where}.`,
              );
            }
          }
        } else if (name === "cat") {
          printed = args
            .filter((a) => !a.startsWith("-"))
            .flatMap(expansions)
            .filter((n) => isCredentialName(n, extra, true));
        } else if (
          (name === "declare" || name === "typeset") &&
          args.some((a) => /^-[a-zA-Z]*p/.test(a))
        ) {
          printed = args
            .filter((a) => !a.startsWith("-"))
            .map(unquote)
            .filter((n) => isCredentialName(n, extra));
        } else if (name === "printenv") {
          printed = args.map(unquote).filter((n) => isCredentialName(n, extra));
        } else if (name === "to_env") {
          // deploy/ci/shared-settings.sh's to_env <name> <value>
          printed = args
            .slice(1)
            .flatMap(expansions)
            .filter((n) => isCredentialName(n, extra));
          if (printed.length > 0) {
            report(
              "print",
              `\`to_env\` writes ${printed.map((n) => `$${n}`).join(", ")} to GITHUB_ENV.`,
            );
          }
          printed = [];
        } else if (sink === "github") {
          // Anything else written to a GitHub file
          printed = args
            .flatMap(expansions)
            .filter((n) => isCredentialName(n, extra));
        }
        // A here-string fed to a command that prints its input
        for (const { text: op, target } of command.redirects) {
          if (op === "<<<" && target !== undefined && FILTERS.has(name)) {
            printed.push(
              ...expansions(target).filter((n) => isCredentialName(n, extra)),
            );
          }
        }
        if (printed.length > 0 && sink !== "elsewhere") {
          report(
            "print",
            `\`${name}\` of ${[...new Set(printed)].map((n) => `$${n}`).join(", ")} ${where}.`,
          );
        }

        // A command that prints a credential itself
        const commandText = words.map(unquote).join(" ");
        if (
          TOKEN_COMMANDS.some((p) => p.test(commandText)) &&
          sink !== "elsewhere"
        ) {
          report(
            "print",
            `\`${words.slice(0, 3).map(unquote).join(" ")}\` prints a credential, and its output ${sink === "github" ? `goes to ${githubFile(command, pipeline, index)}` : "isn't captured"}.`,
          );
        }

        // Heredocs, whose bodies follow this logical line
        for (const { text: op, target } of command.redirects) {
          if ((op === "<<" || op === "<<-") && target !== undefined) {
            heredocs.push({
              delimiter: unquote(target.replace(/\\/g, "")),
              expands: !/['"\\]/.test(target),
              sink: FILTERS.has(name) || sink === "github" ? sink : "elsewhere",
              strip: op === "<<-",
            });
          }
        }
      });
    }

    // Debug flags, anywhere in the code, $( ) included: their output goes to
    // stderr, which a $( ) doesn't capture
    const flag = DEBUG_FLAG.exec(tokens.code);
    if (flag)
      report(
        "debug",
        `\`${flag[1]} ${flag[2]}\` turns on debug or HTTP logging, which can print request headers.`,
      );
    const curl = CURL_VERBOSE.exec(tokens.code);
    if (curl)
      report("debug", `\`curl ${curl[1]}\` prints the request headers.`);
    if (GCLOUD_DEBUG_CONFIG.test(tokens.code))
      report(
        "debug",
        "This gcloud setting turns on debug or HTTP logging, which can print request headers.",
      );

    // Heredoc bodies
    for (const heredoc of heredocs) {
      while (i < lines.length) {
        const line = lines[i];
        i++;
        const body = heredoc.strip ? line.text.replace(/^\t+/, "") : line.text;
        if (body.trim() === heredoc.delimiter) break;
        if (!heredoc.expands || heredoc.sink === "elsewhere") continue;
        const names = expansions(`"${body.replace(/"/g, "")}"`).filter((n) =>
          isCredentialName(n, extra),
        );
        if (names.length > 0) {
          found.push({
            rule: "print",
            message: `A heredoc with ${names.map((n) => `$${n}`).join(", ")} ${heredoc.sink === "github" ? "is written to a GitHub file" : "is printed in the log"}.`,
            lines: [line.number],
          });
        }
      }
    }
  }
  return found;
}

function githubFile(
  command: Command,
  pipeline: Command[],
  index: number,
): string {
  for (const one of [command, ...pipeline.slice(index + 1)]) {
    for (const { target = "" } of one.redirects) {
      const match = GITHUB_FILE.exec(target);
      if (match) return match[0];
    }
  }
  return "a GitHub file";
}

// ---------------------------------------------------------------------------
// Checking files

const SECRETS = /\bsecrets\s*(\.|\[)/;
const EXPRESSION = /\$\{\{([\s\S]*?)\}\}/g;
const PINNED = /@[0-9a-f]{40}$/;

/** Checks a shell script. */
function checkScript(text: string): RawFinding[] {
  const lines = text
    .split("\n")
    .map((t, index) => ({ text: t, number: index + 1 }));
  const found = checkShell(lines);
  if (/^#!.*\s-[A-Za-z]*x/.test(lines[0]?.text ?? "")) {
    found.push({
      rule: "trace",
      message:
        "The shebang turns on shell tracing, which prints every command with its values.",
      lines: [1],
    });
  }
  return found;
}

/** The scalar under `key` in a map, as a string */
function get(map: unknown, key: string): string | undefined {
  if (!isMap(map)) return undefined;
  const value = (map as YAMLMap).get(key, true);
  return isScalar(value) ? String(value.value) : undefined;
}

/** Checks a workflow or an action's file. */
function checkYaml(text: string): RawFinding[] {
  const counter = new LineCounter();
  const doc = parseDocument(text, { lineCounter: counter });
  const found: RawFinding[] = [];
  const lineOf = (offset: number) => counter.linePos(offset).line;
  const sourceLines = text.split("\n");

  // Names of env: entries set from a secret, and debug switches in env:
  const extra = new Set<string>();
  visit(doc, {
    Pair(_, pair, path) {
      const parent = path.at(-2);
      if (
        !isPair(parent) ||
        !isScalar(parent.key) ||
        parent.key.value !== "env"
      )
        return;
      if (!isScalar(pair.key) || !isScalar(pair.value)) return;
      const name = String(pair.key.value);
      const value = String(pair.value.value ?? "");
      if (SECRETS.test(value)) extra.add(name);
      if (debugSwitch(name, value)) {
        found.push({
          rule: "debug",
          message: `${name} turns on a CLI's debug logging, which can print request headers.`,
          lines: [lineOf(pair.key.range?.[0] ?? 0)],
        });
      }
    },
  });

  visit(doc, {
    Pair(_, pair, path) {
      if (!isScalar(pair.key) || !isScalar(pair.value)) return;
      const key = String(pair.key.value);
      const value = pair.value as Node & {
        value: unknown;
        range?: [number, number, number];
      };
      const [start, end] = value.range ?? [0, 0];
      const source = text.slice(start, end);

      if (key === "run" && typeof value.value === "string") {
        // The lines of the run block, without the block's header and indentation
        const first = lineOf(start);
        const last = lineOf(Math.max(start, end - 1));
        let lines: Line[] = [];
        for (let n = first; n <= last; n++)
          lines.push({ text: sourceLines[n - 1], number: n });
        if (/^[|>]/.test(source)) lines = lines.slice(1);
        else
          lines[0] = {
            ...lines[0],
            text: lines[0].text.slice(
              lines[0].text.indexOf(source.split("\n")[0]),
            ),
          };
        const indent = Math.min(
          ...lines
            .filter((l) => l.text.trim() !== "")
            .map((l) => /^ */.exec(l.text)![0].length),
        );
        lines = lines.map((l) => ({
          ...l,
          text: l.text.slice(Number.isFinite(indent) ? indent : 0),
        }));

        // ${{ }} in the script, which the log shows filled in
        lines = lines.map((line) => ({
          ...line,
          text: line.text.replace(EXPRESSION, (whole, expression: string) => {
            const names = expression.match(/[A-Za-z_][A-Za-z0-9_-]*/g) ?? [];
            if (SECRETS.test(expression)) {
              found.push({
                rule: "secret-expression",
                message: `\`${whole.trim()}\` puts a secret into the script, which the log shows. Pass it through the step's env: instead.`,
                lines: [line.number],
              });
            } else if (
              names.some((n) => isCredentialName(n.replace(/-/g, "_")))
            ) {
              found.push({
                rule: "secret-expression",
                message: `\`${whole.trim()}\` puts a credential into the script, which the log shows. Pass it through the step's env: instead.`,
                lines: [line.number],
              });
            }
            return "GITHUB_EXPRESSION";
          }),
        }));
        found.push(...checkShell(lines, new Set(extra)));
        return;
      }

      if (key === "shell" && typeof value.value === "string") {
        const words = value.value.split(/\s+/);
        if (traces(words)) {
          found.push({
            rule: "trace",
            message: `\`shell: ${value.value}\` turns on shell tracing, which prints every command with its values.`,
            lines: [lineOf(start)],
          });
        }
      }

      if (typeof value.value !== "string" || !SECRETS.test(value.value)) return;
      // An env: value, or a with: input of a pinned or local action
      const parent = path.at(-2);
      const parentKey =
        isPair(parent) && isScalar(parent.key) ? String(parent.key.value) : "";
      // The step, job or workflow that holds the env: or with:
      const uses = get(path.at(-3), "uses");
      const pinned =
        uses === undefined || PINNED.test(uses) || uses.startsWith("./");
      if ((parentKey === "env" || parentKey === "with") && pinned) return;
      const match = SECRETS.exec(source);
      found.push({
        rule: "secret-expression",
        message:
          parentKey === "env" || parentKey === "with"
            ? `A secret goes only to an action pinned to a commit SHA, or a local one, not to ${uses}.`
            : `A secret in \`${key}:\`. Secrets go only in env: values and the with: inputs of pinned actions.`,
        lines: [lineOf(start + (match?.index ?? 0))],
      });
    },
  });
  return found;
}

/** Checks every file the check reads. */
export function checkSecretPrints(files: Files): Finding[] {
  const findings: Finding[] = [];
  for (const [file, text] of files) {
    const raw = file.endsWith(".sh") ? checkScript(text) : checkYaml(text);
    const lines = text.split("\n");
    const used = new Set<number>();
    for (const one of raw) {
      const excused = one.lines.find((n) => {
        const comment = EXCEPTION_COMMENT.exec(lines[n - 1] ?? "");
        return (
          comment &&
          comment[1].trim().split(/\s+/).filter(Boolean).length >=
            EXCEPTION_WORDS
        );
      });
      if (excused !== undefined) {
        used.add(excused);
        continue;
      }
      findings.push({
        file,
        line: one.lines[0],
        rule: one.rule,
        message: one.message,
      });
    }
    lines.forEach((line, index) => {
      const comment = EXCEPTION_COMMENT.exec(line);
      if (!comment) return;
      const words = comment[1].trim().split(/\s+/).filter(Boolean).length;
      if (words < EXCEPTION_WORDS) {
        findings.push({
          file,
          line: index + 1,
          rule: "exception",
          message: `An exception says why it's safe, in at least ${EXCEPTION_WORDS} words: # ${EXCEPTION} <why>`,
        });
      } else if (!used.has(index + 1)) {
        findings.push({
          file,
          line: index + 1,
          rule: "exception",
          message: "This exception excuses nothing on its line. Remove it.",
        });
      }
    });
  }
  return findings.sort(
    (a, b) => a.file.localeCompare(b.file) || a.line - b.line,
  );
}

/** The files the check reads, from the repository at `root`. */
function readFiles(root: string): Files {
  const files: Files = new Map();
  const walk = (dir: string, take: (path: string) => boolean) => {
    const full = join(root, dir);
    if (!existsSync(full)) return;
    for (const name of readdirSync(full).sort()) {
      const path = `${dir}/${name}`;
      if (statSync(join(root, path)).isDirectory()) walk(path, take);
      else if (take(path))
        files.set(path, readFileSync(join(root, path), "utf8"));
    }
  };
  walk("deploy", (path) => path.endsWith(".sh"));
  walk(".github/workflows", (path) => /\.ya?ml$/.test(path));
  walk(".github/actions", (path) => /\.(ya?ml|sh)$/.test(path));
  return files;
}

if (import.meta.main) {
  const root = process.argv[2] ?? process.cwd();
  const files = readFiles(root);
  const findings = checkSecretPrints(files);
  if (findings.length > 0) {
    for (const { file, line, rule, message } of findings) {
      // GitHub Actions shows ::error lines as annotations on the file
      console.error(
        process.env.GITHUB_ACTIONS
          ? `::error file=${file},line=${line},title=${rule}::${message}`
          : `${file}:${line}: ${message} (${rule})`,
      );
    }
    console.error(
      `\n${findings.length} place${findings.length > 1 ? "s" : ""} that could print a secret. Fix ${findings.length > 1 ? "them" : "it"}, or, if it's safe, say why on the same line: # ${EXCEPTION} <why>. See "Scripts and workflows" in deploy/CLAUDE.md.`,
    );
    process.exit(1);
  }
  console.log(
    `No deploy script or workflow prints a secret (${files.size} files checked).`,
  );
}
