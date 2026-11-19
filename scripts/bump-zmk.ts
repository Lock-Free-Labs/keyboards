#!/usr/bin/env -S npx tsx
/**
 * Move the ZMK pin of both wireless keyboards to one commit of the fork.
 *
 * The wireless Corne (`zmk-config-corne`) and the wireless Sofle
 * (`zmk-config-sofle`) build ZMK from the fork
 * https://github.com/timmattison/zmk.
 * Each repository pins ZMK at two places, and the two places must name the
 * same full hash:
 *
 * - `config/west.yml`: the `revision` of the project `zmk`. West gets the ZMK
 *   source from it.
 * - `.github/workflows/build.yml`: the ref after `@` in the `uses:` value of
 *   the job that calls `timmattison/zmk/.github/workflows/build-user-config.yml`.
 *   GitHub Actions gets the build workflow from it, so the build tools match
 *   the source.
 *
 * A full hash holds the firmware still: a new commit of the fork changes no
 * build until a person moves the pin. This script makes that move one command.
 * It reads the head of a branch of the fork, `main` by default, and it writes
 * that full hash into all four places. Both keyboards then build the same ZMK.
 *
 * The script changes the four values and nothing else. Each file keeps every
 * other byte, the comments too. A YAML parser finds each value, and the script
 * replaces the source text of that value alone. Then it parses the result
 * again, and it stops if the new value does not read back as the hash. A hash
 * of digits alone reads as a number in YAML, so the script puts such a hash in
 * quotes.
 *
 * The script commits nothing and pushes nothing. After a bump, commit and push
 * each repository, and get a green build of each one. The script changes no
 * comment. A comment that names the old pin is the job of a person.
 *
 * The script refuses each of these. It then writes no file, in either
 * repository:
 *
 * - A pin that does not come from the fork, such as one of `zmkfirmware/zmk`.
 *   A bump moves a pin inside the fork. A move to the fork is a decision, so a
 *   person makes it by hand.
 * - A file to change that holds changes that are not committed. Thus the bump
 *   is the only change of each file, and its diff is easy to read.
 * - A move backward: the new commit is an ancestor of an old pin. The new pin
 *   then drops commits that the old pin holds.
 *
 * A new commit that is not a descendant of an old pin is no refusal, because a
 * squash merge of the branch of an old pin gives that result. The script prints
 * a note, and a person makes sure that the new commit holds the changes of the
 * old pin. The `zmk-tests` job of `zmk-config-corne` runs the real ZMK tests of
 * the home row mods on the new pin, and it fails when the fix is absent.
 * An old pin that the fork does not give, such as a deleted branch, also gives
 * a note and no refusal, because the script cannot find its order. Each other
 * failure to fetch an old pin, such as a failure of the network, stops the run.
 *
 * To find the order of two commits, the script fetches the commits of the fork
 * with no trees and no files into a temporary bare repository. That fetch is
 * about 1 MB. The temporary repository goes away again after the run.
 *
 * The parser is the package `yaml`. Run `pnpm install` once in the directory
 * that holds `package.json`, before the first run.
 *
 * Usage:
 *   scripts/bump-zmk.ts               Move each pin to the head of main.
 *   scripts/bump-zmk.ts --check       Say whether each pin is at the head of
 *                                     main, and change nothing.
 *   scripts/bump-zmk.ts --self-test   Run the tests for this script.
 *
 * Four options change what the script reads. Each one takes the value that
 * follows it:
 *
 *   --branch NAME   The branch of the fork whose head is the new pin. It
 *                   defaults to `main`.
 *   --root DIR      The directory that holds `zmk-config-corne/` and
 *                   `zmk-config-sofle/`. It defaults to the parent directory
 *                   of this script.
 *   --corne DIR     The checkout of `zmk-config-corne` to change, for example
 *                   a worktree. It replaces the one below `--root`.
 *   --sofle DIR     The checkout of `zmk-config-sofle` to change. It replaces
 *                   the one below `--root`.
 *
 * The exit code is the answer, and each code means one thing:
 *
 *   0   Each pin names the hash now. For --check: each pin is at the head.
 *   1   For --check only: a pin is not at the head. Each one is on stdout.
 *   2   The script could not do it. The reason is on stderr as one line. The
 *       script wrote no file, unless the line names the files that it wrote.
 *
 * Git runs with no `GIT_` variable of the caller. A git hook exports `GIT_DIR`
 * and `GIT_INDEX_FILE`, and either one sends git to a repository that is not
 * the checkout. Set `BUMP_ZMK_STACK` to see the stack of a failure.
 *
 * Each argument that the script does not read stops the run with exit code 2:
 * an unknown option, a second mode, a word that follows no option, and an
 * option that stands twice. A skipped argument is a request that nobody
 * carries out. A skipped `--brnach fix` moves each pin to `main`.
 */

import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { inspect } from "node:util";
import assert from "node:assert/strict";
import type { Document, Scalar, YAMLMap } from "yaml";

// ---------------------------------------------------------------------------
// The names
// ---------------------------------------------------------------------------

const ZMK_CORNE_DIR = "zmk-config-corne";
const ZMK_SOFLE_DIR = "zmk-config-sofle";

/** The file of each checkout that gives West the ZMK source. */
const WEST_FILE = "config/west.yml";

/** The file of each checkout that gives GitHub Actions the build workflow. */
const WORKFLOW_FILE = ".github/workflows/build.yml";

/** The owner of the fork, as GitHub names it. */
const FORK_OWNER = "timmattison";

/** The name of the ZMK project in `west.yml`, and the name of the repository. */
const ZMK_PROJECT = "zmk";

/** The fork that each pin must come from. */
const FORK_URL = `https://github.com/${FORK_OWNER}/${ZMK_PROJECT}`;

/** The path of the build workflow inside the repository of ZMK. */
const BUILD_WORKFLOW = ".github/workflows/build-user-config.yml";

/**
 * A `uses:` value that calls the build workflow of a ZMK repository. The first
 * group is the owner, and the second group is the ref after `@`. This is a
 * pattern on the text of one scalar, not on the YAML. The parser found the
 * scalar before this pattern sees it.
 */
const BUILD_CALL = new RegExp(`^([^/]+)/${ZMK_PROJECT}/${BUILD_WORKFLOW.replaceAll(".", "\\.")}@(.+)$`);

/** The branch of the fork whose head is the new pin, when no option names one. */
const DEFAULT_BRANCH = "main";

/** The prefix of each branch ref, on the fork. */
const BRANCH_REF_PREFIX = "refs/heads/";

/** The length of a hash in the messages. */
const SHORT_HASH_LENGTH = 7;

/** A full commit hash, as git writes it. */
const COMMIT_HASH_FORM = /^[0-9a-f]{40}$/;

/** The prefix of each git variable that the caller can export. */
const GIT_PREFIX = "GIT_";

/** The longest time that one git command can run, so no run waits forever. */
const GIT_TIMEOUT_MS = 120_000;

/** The scalar styles that the script can write back with no change of meaning. */
const PLAIN = "PLAIN";
const QUOTE_DOUBLE = "QUOTE_DOUBLE";
const QUOTE_SINGLE = "QUOTE_SINGLE";
type ScalarStyle = typeof PLAIN | typeof QUOTE_DOUBLE | typeof QUOTE_SINGLE;
const SCALAR_STYLES: readonly string[] = [PLAIN, QUOTE_DOUBLE, QUOTE_SINGLE];

/** The package of the YAML parser. */
const YAML_PARSER_PACKAGE = "yaml";

/** The command that installs the parser. */
const INSTALL_COMMAND = "pnpm install";

type YamlModule = typeof import("yaml");

/**
 * The YAML parser, or the reason that it did not load.
 *
 * No mode can do its work without the parser. So the import happens here, and
 * `main` reports a failure of it with exit code 2. `yaml` throws the same error
 * when a library caller uses it.
 */
const yamlModule: YamlModule | Error = await import(YAML_PARSER_PACKAGE).then(
  (module: YamlModule) => module,
  (cause: unknown) =>
    new Error(
      `the YAML parser "${YAML_PARSER_PACKAGE}" did not load — run "${INSTALL_COMMAND}" in ` +
        `${resolve(dirname(fileURLToPath(import.meta.url)), "..")}, the directory that holds package.json`,
      { cause },
    ),
);

/** The YAML parser. It throws the reason when the parser did not load. */
function yaml(): YamlModule {
  if (yamlModule instanceof Error) throw yamlModule;
  return yamlModule;
}

// ---------------------------------------------------------------------------
// The types
// ---------------------------------------------------------------------------

declare const commitHashBrand: unique symbol;

/** A full commit hash of 40 lower case hex characters. Only `commitHash` makes one. */
export type CommitHash = string & { readonly [commitHashBrand]: true };

/**
 * Make a `CommitHash` from text.
 *
 * @param text The text that must be a full hash.
 * @returns The same text, as a `CommitHash`.
 * @throws If the text is not 40 lower case hex characters.
 */
export function commitHash(text: string): CommitHash {
  if (!COMMIT_HASH_FORM.test(text)) {
    throw new Error(`${JSON.stringify(text)} is not a full commit hash of 40 lower case hex characters`);
  }
  return text as CommitHash;
}

/**
 * Shorten a ref for a message. A full hash gives its first 7 characters, and
 * each other ref stays as it is.
 *
 * @param ref A full hash, an abbreviated hash, a branch name, or a tag.
 * @returns The text that a message shows.
 */
export function shortRef(ref: string): string {
  return COMMIT_HASH_FORM.test(ref) ? ref.slice(0, SHORT_HASH_LENGTH) : ref;
}

/** One pin in the source text of one file. */
export interface Pin {
  /** The ref that the pin names now: a full hash, a branch name, or a tag. */
  readonly ref: string;
  /** The offset of the first character of the scalar, its quote included. */
  readonly start: number;
  /** The offset after the last character of the scalar, its quote included. */
  readonly end: number;
  /** How the source writes the scalar. */
  readonly style: ScalarStyle;
}

/** One of the two places of a checkout that hold the ZMK pin. */
export interface PinKind {
  /** The path of the file, relative to the checkout. */
  readonly file: string;
  /**
   * Find the pin in the source text of the file.
   *
   * @throws If the file does not parse, holds no pin or more than one, or
   *   names a ZMK that is not the fork.
   */
  readonly find: (source: string) => Pin;
  /** The value of the scalar that names the hash. */
  readonly value: (hash: CommitHash) => string;
}

/** One checkout of one wireless keyboard. */
export interface Keyboard {
  /** The name of the repository, such as `zmk-config-corne`. */
  readonly name: string;
  /** The directory of the checkout. */
  readonly dir: string;
  /** The option of the command line that names this checkout, such as `--corne`. */
  readonly option: string;
}

/** The change that a bump makes to one file. */
export interface FilePlan {
  /** The path of the file, relative to the checkout. */
  readonly file: string;
  /** The full path of the file. */
  readonly path: string;
  /** The ref that the file names now. */
  readonly from: string;
  /** The text of the file now. */
  readonly source: string;
  /** The text of the file after the bump. It equals `source` when the pin is at the hash. */
  readonly result: string;
}

/** The changes that a bump makes to one checkout. */
export interface KeyboardPlan {
  readonly keyboard: Keyboard;
  /** One plan for each place of the pin, in the order of `PIN_KINDS`. */
  readonly files: readonly FilePlan[];
}

/** How a new pin stands to an old pin, in the history of the fork. */
export type MoveKind = "forward" | "backward" | "diverged" | "unknown";

/** The order of the old pin and the new pin. */
export interface Move {
  /** The old pin, as the file names it. */
  readonly from: string;
  readonly kind: MoveKind;
  /**
   * For `backward` and `diverged`: the count of the commits that the old pin
   * holds and the new pin does not. For `forward`: the count of the commits
   * that the new pin adds. For `unknown`: 0.
   */
  readonly count: number;
  /** For `unknown`: the reason that git gave. Empty for each other kind. */
  readonly reason: string;
}

/** What one run asks for. */
export interface RunOptions {
  /** The checkouts to read, and to change for a bump. */
  readonly keyboards: readonly Keyboard[];
  /** The branch of the fork whose head is the new pin. */
  readonly branch: string;
  /** Where git reads the fork. The command line always gives `FORK_URL`. A test gives a local repository. */
  readonly forkUrl: string;
}

/** What one run says, and its exit code. */
export interface Report {
  readonly code: number;
  /** The lines for stdout. */
  readonly lines: readonly string[];
}

// ---------------------------------------------------------------------------
// The pins
// ---------------------------------------------------------------------------

/** The `revision` of the project `zmk` in `config/west.yml`. */
const WEST_PIN: PinKind = { file: WEST_FILE, find: findWestPin, value: (hash) => hash };

/** The ref of the job that calls the build workflow, in `.github/workflows/build.yml`. */
const WORKFLOW_PIN: PinKind = {
  file: WORKFLOW_FILE,
  find: findWorkflowPin,
  value: (hash) => `${FORK_OWNER}/${ZMK_PROJECT}/${BUILD_WORKFLOW}@${hash}`,
};

/** Each place of a checkout that holds the ZMK pin. */
export const PIN_KINDS: readonly PinKind[] = [WEST_PIN, WORKFLOW_PIN];

/**
 * Find the `revision` of the project `zmk` in the text of a `west.yml`.
 *
 * @param source The text of `config/west.yml`.
 * @returns The pin, with the place of its scalar in `source`.
 * @throws If the file does not parse, holds no project `zmk` or more than one,
 *   names no revision, or gets the project from a repository that is not the
 *   fork.
 */
export function findWestPin(source: string): Pin {
  const { isMap, isSeq } = yaml();
  const manifest = parseYaml(source, WEST_FILE).get("manifest", true);
  if (!isMap(manifest)) throw new Error(`${WEST_FILE} holds no manifest map`);
  const projects = manifest.get("projects", true);
  if (!isSeq(projects)) throw new Error(`${WEST_FILE} holds no projects list`);
  const named = projects.items.filter((item): item is YAMLMap => isMap(item) && item.get("name") === ZMK_PROJECT);
  if (named.length === 0) throw new Error(`${WEST_FILE} holds no project named ${ZMK_PROJECT}`);
  if (named.length > 1) throw new Error(`${WEST_FILE} holds ${named.length} projects named ${ZMK_PROJECT} — keep one`);
  const [project] = named;
  const url = projectUrl(manifest, project);
  if (normalUrl(url) !== FORK_URL) {
    throw new Error(
      `the ${ZMK_PROJECT} project of ${WEST_FILE} comes from ${url}, not from the fork ${FORK_URL}. ` +
        "A bump moves a pin inside the fork. Move the project to the fork by hand first",
    );
  }
  const revision = project.get("revision", true);
  if (revision === undefined) throw new Error(`the ${ZMK_PROJECT} project of ${WEST_FILE} names no revision — add one`);
  return scalarPin(revision, `the revision of the ${ZMK_PROJECT} project of ${WEST_FILE}`, (value) => value);
}

/**
 * Find the URL that West clones a project from.
 *
 * West takes the `url` of the project when it has one. Otherwise it joins the
 * `url-base` of the remote of the project and the `repo-path` of the project,
 * which defaults to its name. A project with no remote takes the remote of
 * `defaults`.
 *
 * @param manifest The `manifest` map of `west.yml`.
 * @param project The map of the project.
 * @returns The URL, as the manifest writes it.
 * @throws If the manifest does not give a URL for the project.
 */
function projectUrl(manifest: YAMLMap, project: YAMLMap): string {
  const { isMap, isSeq } = yaml();
  const direct = project.get("url");
  if (typeof direct === "string") return direct;
  const defaults = manifest.get("defaults", true);
  const remote = project.get("remote") ?? (isMap(defaults) ? defaults.get("remote") : undefined);
  if (typeof remote !== "string") {
    throw new Error(`the ${ZMK_PROJECT} project of ${WEST_FILE} names no url and no remote, and the manifest names no default remote`);
  }
  const remotes = manifest.get("remotes", true);
  const matches = isSeq(remotes) ? remotes.items.filter((item): item is YAMLMap => isMap(item) && item.get("name") === remote) : [];
  if (matches.length !== 1) {
    throw new Error(
      `the ${ZMK_PROJECT} project of ${WEST_FILE} names the remote ${remote}, and the remotes list holds ` +
        `${matches.length === 0 ? "no remote" : `${matches.length} remotes`} of that name`,
    );
  }
  const base = matches[0].get("url-base");
  if (typeof base !== "string") throw new Error(`the remote ${remote} of ${WEST_FILE} names no url-base`);
  const repoPath = project.get("repo-path") ?? ZMK_PROJECT;
  if (typeof repoPath !== "string") throw new Error(`the repo-path of the ${ZMK_PROJECT} project of ${WEST_FILE} is not a string`);
  return `${base.replace(/\/+$/, "")}/${repoPath}`;
}

/** A URL with no slash and no `.git` at its end, so two spellings of one repository compare equal. */
function normalUrl(url: string): string {
  return url.replace(/\/+$/, "").replace(/\.git$/, "");
}

/**
 * Parse the text of a YAML file, and stop on each error of the parser.
 *
 * The parser recovers from an error and gives a document anyway. A pin found
 * in such a document can be a pin of the wrong node, so an error stops the run.
 *
 * @param source The text of the file.
 * @param file The path of the file, for the message.
 * @returns The document.
 * @throws If the parser reports an error.
 */
function parseYaml(source: string, file: string): Document.Parsed {
  const document = yaml().parseDocument(source);
  const [first] = document.errors;
  if (first !== undefined) {
    throw new Error(`${file} does not parse as YAML: ${first.message.split("\n")[0]} — fix the file first`);
  }
  return document;
}

/** Say whether a scalar style is one that the script can write back. */
function isScalarStyle(style: string | undefined): style is ScalarStyle {
  return style !== undefined && SCALAR_STYLES.includes(style);
}

/**
 * Make a pin from the node of its scalar.
 *
 * @param node The node of the value.
 * @param what The name of the value, for the message.
 * @param refOf Takes the ref out of the text of the value.
 * @returns The pin.
 * @throws If the node is not a scalar of one line, or its value is not a string.
 */
function scalarPin(node: unknown, what: string, refOf: (value: string) => string): Pin {
  const { isScalar } = yaml();
  if (!isScalar(node) || !node.range) throw new Error(`${what} is not a scalar`);
  if (typeof node.value !== "string") throw new Error(`${what} is not a string — write it in quotes`);
  if (!isScalarStyle(node.type)) throw new Error(`${what} is a ${node.type ?? "strange"} scalar — write it on one line`);
  return { ref: refOf(node.value), start: node.range[0], end: node.range[1], style: node.type };
}

/**
 * Find the ref of the job that calls the build workflow of ZMK, in the text of
 * a workflow file.
 *
 * Only the `uses:` value of a job counts. A `uses:` value of a step, such as
 * `actions/checkout@v4`, calls an action, not a workflow.
 *
 * @param source The text of `.github/workflows/build.yml`.
 * @returns The pin, with the place of its scalar in `source`.
 * @throws If the file does not parse, holds no such job or more than one, or
 *   calls the workflow of a ZMK that is not the fork.
 */
export function findWorkflowPin(source: string): Pin {
  const { isMap, isScalar } = yaml();
  const jobs = parseYaml(source, WORKFLOW_FILE).get("jobs", true);
  if (!isMap(jobs)) throw new Error(`${WORKFLOW_FILE} holds no jobs map`);
  const calls: { readonly job: string; readonly node: Scalar; readonly owner: string; readonly ref: string }[] = [];
  for (const pair of jobs.items) {
    if (!isMap(pair.value)) continue;
    const uses = pair.value.get("uses", true);
    if (!isScalar(uses) || typeof uses.value !== "string") continue;
    const call = BUILD_CALL.exec(uses.value);
    if (call === null) continue;
    calls.push({ job: String(isScalar(pair.key) ? pair.key.value : pair.key), node: uses, owner: call[1], ref: call[2] });
  }
  if (calls.length === 0) {
    throw new Error(
      `${WORKFLOW_FILE} holds no job that calls the build workflow of ZMK, <owner>/${ZMK_PROJECT}/${BUILD_WORKFLOW}@<ref>`,
    );
  }
  if (calls.length > 1) {
    throw new Error(
      `${WORKFLOW_FILE} holds ${calls.length} jobs that call the build workflow (${calls.map((call) => call.job).join(", ")}) — keep one`,
    );
  }
  const [call] = calls;
  if (call.owner !== FORK_OWNER) {
    throw new Error(
      `the job ${call.job} of ${WORKFLOW_FILE} calls the build workflow of ${call.owner}/${ZMK_PROJECT}, not of the fork ${FORK_URL}. ` +
        "A bump moves a pin inside the fork. Move the job to the fork by hand first",
    );
  }
  return scalarPin(call.node, `the uses value of the job ${call.job} of ${WORKFLOW_FILE}`, () => call.ref);
}

/**
 * Give the text of a file with its pin at a hash.
 *
 * Only the source text of the scalar changes. The new text keeps the quote of
 * the old text. A plain scalar that does not read back as the hash, such as a
 * hash of digits alone, goes in double quotes.
 *
 * @param source The text of the file.
 * @param kind The place of the pin in the file.
 * @param hash The new pin.
 * @returns The new text. It is `source` itself when the pin is at the hash.
 * @throws If `kind.find` throws, or if no new text reads back as the hash.
 */
export function repin(source: string, kind: PinKind, hash: CommitHash): string {
  const pin = kind.find(source);
  if (pin.ref === hash) return source;
  const value = kind.value(hash);
  const styles: readonly ScalarStyle[] = pin.style === PLAIN ? [PLAIN, QUOTE_DOUBLE] : [pin.style];
  for (const style of styles) {
    const result = source.slice(0, pin.start) + written(value, style) + source.slice(pin.end);
    let back: Pin;
    try {
      back = kind.find(result);
    } catch {
      continue;
    }
    if (back.ref === hash && back.start === pin.start) return result;
  }
  throw new Error(`the new pin of ${kind.file} does not read back as ${hash} — the script changed no file`);
}

/**
 * Write a value as a scalar of a style. Each value of a pin holds only hex
 * characters, letters, `/`, `.`, `-`, and `@`, so no quote needs an escape.
 */
function written(value: string, style: ScalarStyle): string {
  switch (style) {
    case PLAIN:
      return value;
    case QUOTE_DOUBLE:
      return `"${value}"`;
    case QUOTE_SINGLE:
      return `'${value}'`;
  }
}

// ---------------------------------------------------------------------------
// Git
// ---------------------------------------------------------------------------

/** What one run of git gave back. */
interface Ran {
  readonly status: number;
  readonly stdout: string;
  readonly stderr: string;
}

/**
 * Run git with no `GIT_` variable of the caller.
 *
 * @param args The arguments of git.
 * @param options The directory to run in, and the variables to add after the
 *   `GIT_` variables of the caller are gone.
 * @returns The exit status and the two streams.
 * @throws If git does not start, or runs longer than `GIT_TIMEOUT_MS`.
 */
function git(args: readonly string[], options: { readonly cwd?: string; readonly env?: Readonly<Record<string, string>> } = {}): Ran {
  const inherited = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith(GIT_PREFIX)));
  const result = spawnSync("git", [...args], {
    cwd: options.cwd,
    // No prompt for a password: a run with no terminal must fail, not wait.
    env: { ...inherited, GIT_TERMINAL_PROMPT: "0", ...options.env },
    encoding: "utf8",
    timeout: GIT_TIMEOUT_MS,
  });
  if (result.error) throw new Error(`the run of git ${args.join(" ")} failed: ${result.error.message}`);
  return { status: result.status ?? 1, stdout: result.stdout ?? "", stderr: result.stderr ?? "" };
}

/**
 * Give the line of git that says why it failed: its last `fatal:` or `error:`
 * line, or else its last line.
 */
function gitReason(ran: Ran): string {
  const lines = ran.stderr.split("\n").map((line) => line.trim()).filter((line) => line.length > 0);
  const fatal = lines.filter((line) => line.startsWith("fatal:") || line.startsWith("error:"));
  return fatal.at(-1) ?? lines.at(-1) ?? `git stopped with exit status ${ran.status}`;
}

/** Run git in a directory, and stop the whole run when it fails. */
function mustGit(args: readonly string[], cwd: string, what: string): string {
  const ran = git(args, { cwd });
  if (ran.status !== 0) throw new Error(`git could not ${what}: ${gitReason(ran)}`);
  return ran.stdout;
}

/**
 * Find the head of a branch of the fork.
 *
 * The full ref goes to `git ls-remote`, because git matches a pattern by its
 * tail: `main` alone also matches a branch `x/main`.
 *
 * @param url Where git reads the fork.
 * @param branch The name of the branch, such as `main`.
 * @returns The full hash of the head.
 * @throws If git cannot read the fork, or if the fork has no such branch.
 */
export function resolveBranch(url: string, branch: string): CommitHash {
  const ref = `${BRANCH_REF_PREFIX}${branch}`;
  const ran = git(["ls-remote", "--refs", url, ref]);
  if (ran.status !== 0) throw new Error(`git could not read the branches of ${url}: ${gitReason(ran)}`);
  const heads = ran.stdout
    .split("\n")
    .map((line) => line.split("\t"))
    .filter(([, name]) => name === ref);
  if (heads.length === 0) throw new Error(`the fork ${url} has no branch ${branch}`);
  return commitHash(heads[0][0]);
}

/** The name of the fork in the temporary repository of `compareMoves`. */
const PROBE_REMOTE = "fork";

/**
 * Find how a new pin stands to each old pin, in the history of the fork.
 *
 * The commits come into a temporary bare repository with no trees and no
 * files, which is the history and nothing more. The repository goes away
 * again, whether the run passes or fails.
 *
 * @param url Where git reads the fork.
 * @param olds The old pins, each one a full hash, an abbreviated hash, a branch
 *   name, or a tag.
 * @param hash The new pin.
 * @returns One move for each distinct old pin that is not the hash, in the
 *   order of `olds`. An old pin that the fork does not give is `unknown`.
 * @throws If the fork does not give the new pin. Also if git cannot fetch an
 *   old pin for another reason, such as a failure of the network.
 */
export function compareMoves(url: string, olds: readonly string[], hash: CommitHash): Move[] {
  const distinct = [...new Set(olds)].filter((old) => old !== hash);
  if (distinct.length === 0) return [];
  const probe = mkdtempSync(join(tmpdir(), `bump-zmk-probe-${process.pid}-`));
  try {
    mustGit(["init", "-q", "--bare"], probe, "make a temporary repository");
    mustGit(["remote", "add", PROBE_REMOTE, url], probe, "name the fork in the temporary repository");
    const fetched = fetchHistory(probe, hash);
    if (fetched.status !== 0) throw new Error(`the fork ${url} does not give the new pin ${hash}: ${gitReason(fetched)}`);
    return distinct.map((old) => moveOf(probe, old, hash));
  } finally {
    rmSync(probe, { recursive: true, force: true });
  }
}

/** The namespace in the temporary repository that holds the branches and the tags of the fork. */
const PROBE_NAMESPACE = "refs/probe";

/** Abbreviated hashes. Git accepts 4 characters as the shortest abbreviation. */
const ABBREVIATED_HASH_FORM = /^[0-9a-f]{4,39}$/;

/**
 * The messages of a failed fetch that mean the fork does not hold the pin: a
 * name that no branch and no tag has, and a full hash that no ref reaches.
 */
const MISSING_REF_MESSAGES = [/couldn't find remote ref /, /not our ref /];

/** Tell if a failed fetch failed because the fork does not hold the ref. */
function holdsNoRef(ran: Ran): boolean {
  return MISSING_REF_MESSAGES.some((message) => message.test(ran.stderr));
}

/**
 * Fetch the commits of some refs of the fork, with no trees and no files.
 *
 * `--end-of-options` comes before the remote name. A pin that starts with a
 * dash is then a ref and never an option such as `--upload-pack`.
 *
 * Git translates its messages. `LC_ALL=C` keeps them in English, so that
 * `MISSING_REF_MESSAGES` match them.
 *
 * @param probe The temporary repository.
 * @param refs The refs or the refspecs to fetch, as the user wrote them.
 * @returns The result of git. The last ref fetched is `FETCH_HEAD`.
 */
function fetchHistory(probe: string, ...refs: string[]): Ran {
  return git(["fetch", "-q", "--no-tags", "--filter=tree:0", "--end-of-options", PROBE_REMOTE, ...refs], {
    cwd: probe,
    env: { LC_ALL: "C" },
  });
}

/**
 * Find the commit of an old pin, the way West finds the commit of a revision.
 *
 * A full hash is its own commit. Any other pin is fetched as written, so git
 * matches a tag, a branch, or a full ref name in its own order, and the commit
 * of an annotated tag comes out of the tag. Git cannot fetch an abbreviated
 * hash. For that case, every branch and every tag come into a private
 * namespace, and git finds the one commit that starts with the pin.
 *
 * @param probe The temporary repository.
 * @param old The old pin.
 * @returns The full hash of the commit, or the reason that the fork does not give one.
 * @throws If a fetch fails for a reason other than a ref that the fork does not
 *   hold, such as a failure of the network.
 */
function commitOf(probe: string, old: string): { commit: string } | { reason: string } {
  const fetched = fetchHistory(probe, old);
  if (fetched.status === 0) {
    if (COMMIT_HASH_FORM.test(old)) return { commit: old };
    return { commit: mustGit(["rev-parse", "--verify", "FETCH_HEAD^{commit}"], probe, `find the commit of ${old}`).trim() };
  }
  if (!holdsNoRef(fetched)) throw new Error(`git could not fetch the old pin ${old} from the fork: ${gitReason(fetched)}`);
  if (!ABBREVIATED_HASH_FORM.test(old)) return { reason: gitReason(fetched) };
  const all = fetchHistory(
    probe,
    `+refs/heads/*:${PROBE_NAMESPACE}/heads/*`,
    `+refs/tags/*:${PROBE_NAMESPACE}/tags/*`,
  );
  if (all.status !== 0) throw new Error(`git could not fetch the branches and the tags of the fork: ${gitReason(all)}`);
  const found = git(["rev-parse", "--verify", "--quiet", `${old}^{commit}`], { cwd: probe });
  if (found.status !== 0) return { reason: `the fork holds no single commit that starts with ${old}` };
  return { commit: found.stdout.trim() };
}

/** Count the commits of a range, such as `a..b`, in the temporary repository. */
function commitCount(probe: string, range: string): number {
  return Number(mustGit(["rev-list", "--count", range], probe, `count the commits of ${range}`).trim());
}

/**
 * Find how a new pin stands to one old pin. The history of the new pin is in `probe`.
 * An old pin that the fork does not give is `unknown`.
 */
function moveOf(probe: string, old: string, hash: CommitHash): Move {
  const resolved = commitOf(probe, old);
  if ("reason" in resolved) return { from: old, kind: "unknown", count: 0, reason: resolved.reason };
  const oldHash = resolved.commit;
  const dropped = commitCount(probe, `${hash}..${oldHash}`);
  const added = commitCount(probe, `${oldHash}..${hash}`);
  if (dropped === 0) return { from: old, kind: "forward", count: added, reason: "" };
  if (added === 0) return { from: old, kind: "backward", count: dropped, reason: "" };
  return { from: old, kind: "diverged", count: dropped, reason: "" };
}

/**
 * Find the files that hold changes that are not committed.
 *
 * @param dir The directory of the checkout.
 * @param files The paths to read, relative to `dir`.
 * @returns Each path of `files` with a change, with no commit at all, or with
 *   no file, in the order of `files`.
 * @throws If `dir` is not the top of a git checkout.
 */
export function uncommittedFiles(dir: string, files: readonly string[]): string[] {
  // `git status` names each path from the top of the repository. Below the top, a path would never match.
  const top = git(["rev-parse", "--show-prefix"], { cwd: dir });
  if (top.status !== 0) throw new Error(`git could not read the status of ${dir}: ${gitReason(top)}`);
  const prefix = top.stdout.trim();
  if (prefix !== "") {
    throw new Error(`${dir} is not the top of a git checkout: git names it ${prefix} inside its repository. Name the top of the checkout`);
  }
  const ran = git(["status", "--porcelain=v1", "-z", "--untracked-files=all", "--", ...files], { cwd: dir });
  if (ran.status !== 0) throw new Error(`git could not read the status of ${dir}: ${gitReason(ran)}`);
  const changed = new Set<string>();
  const entries = ran.stdout.split("\0");
  for (let i = 0; i < entries.length; i += 1) {
    const entry = entries[i];
    // Each entry is two status letters, a space, and a path.
    if (entry.length < 4) continue;
    changed.add(entry.slice(3));
    // A rename or a copy gives the old path as the next entry.
    if (entry[0] === "R" || entry[0] === "C") {
      changed.add(entries[i + 1] ?? "");
      i += 1;
    }
  }
  return files.filter((file) => changed.has(file));
}

// ---------------------------------------------------------------------------
// The run
// ---------------------------------------------------------------------------

/**
 * Read each checkout, and find the change that a bump to a hash makes.
 *
 * @param keyboard The checkout.
 * @param hash The new pin.
 * @returns The plan of each file. It reads files and writes none.
 * @throws If a file is absent, or a `find` throws. The message names the file.
 */
export function planKeyboard(keyboard: Keyboard, hash: CommitHash): KeyboardPlan {
  const files = PIN_KINDS.map((kind): FilePlan => {
    const path = join(keyboard.dir, kind.file);
    let source: string;
    try {
      source = readFileSync(path, "utf8");
    } catch (cause) {
      if (isAbsent(cause)) {
        throw new Error(
          `${keyboard.name}: ${path} is absent — name the checkout of ${keyboard.name} with ${keyboard.option} DIR, or name ${ROOT_OPTION} DIR`,
          { cause },
        );
      }
      throw new Error(`${keyboard.name}: ${path} cannot be read: ${messageOf(cause)}`, { cause });
    }
    try {
      return { file: kind.file, path, from: kind.find(source).ref, source, result: repin(source, kind, hash) };
    } catch (cause) {
      throw new Error(`${keyboard.name}: ${messageOf(cause)}`, { cause });
    }
  });
  return { keyboard, files };
}

/** The error codes of a file that is not there. */
const ABSENT_CODES: readonly unknown[] = ["ENOENT", "ENOTDIR"];

/** Say whether a failure of a read means that the file is not there. */
function isAbsent(error: unknown): boolean {
  return error instanceof Error && "code" in error && ABSENT_CODES.includes(error.code);
}

/** The words of a failure, whatever was thrown. */
function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : inspect(error);
}

/** Say whether a bump changes a file. */
function changes(file: FilePlan): boolean {
  return file.result !== file.source;
}

/** A count and a noun, with the plural form when the count is not 1. */
function counted(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

/**
 * Say whether each pin is at the head of the branch, and change nothing.
 *
 * @param options What the run reads.
 * @returns Code 0 and one line when each pin is at the head. Code 1 and one
 *   line for each pin that is not, and a last line that names the command.
 * @throws If the script cannot answer.
 */
export function check(options: RunOptions): Report {
  const hash = resolveBranch(options.forkUrl, options.branch);
  const plans = options.keyboards.map((keyboard) => planKeyboard(keyboard, hash));
  const stale = plans.flatMap((plan) =>
    plan.files
      .filter(changes)
      .map((file) => `${file.path} pins ${shortRef(file.from)}, not ${shortRef(hash)}, the head of ${options.branch}`),
  );
  if (stale.length === 0) {
    return { code: EXIT_DONE, lines: [`Each pin is at ${hash}, the head of ${options.branch} of ${options.forkUrl}.`] };
  }
  return {
    code: EXIT_STALE,
    lines: [...stale, `To move each pin to ${shortRef(hash)}, run scripts/bump-zmk.ts with the same options and no ${CHECK_MODE}.`],
  };
}

/** The note for a move that does not simply come after its old pin. */
function noteOf(move: Move, hash: CommitHash): string[] {
  const from = shortRef(move.from);
  const to = shortRef(hash);
  switch (move.kind) {
    case "diverged":
      return [
        `note: ${from} is not an ancestor of ${to}, and the new pin does not hold ${counted(move.count, "commit")} of it. ` +
          `A squash merge of the branch of the old pin gives this result. Make sure that ${to} holds the changes of ${from}.`,
      ];
    case "unknown":
      return [
        `note: the fork does not give the old pin ${from} (${move.reason}), ` +
          "so the script cannot tell whether the move goes backward.",
      ];
    case "forward":
    case "backward":
      return [];
  }
}

/**
 * Write the new text of each file. Each file gets a temporary file beside it
 * first, and a rename puts the temporary file in its place. Thus no file is
 * ever half written.
 *
 * @throws If a write fails. The message names each file that the run wrote
 *   before the failure.
 */
function writeAll(files: readonly FilePlan[]): void {
  const done: string[] = [];
  for (const file of files) {
    try {
      writeAtomically(file.path, file.result);
    } catch (cause) {
      const before = done.length === 0 ? "The script wrote no file" : `The script wrote ${done.join(", ")}`;
      throw new Error(`the write of ${file.path} failed: ${messageOf(cause)}. ${before}`, { cause });
    }
    done.push(file.path);
  }
}

/** Replace a file with a rename, and keep its mode. */
function writeAtomically(path: string, text: string): void {
  const mode = statSync(path).mode & 0o777;
  const temporary = join(dirname(path), `.${basename(path)}.bump-zmk-${process.pid}-${process.hrtime.bigint()}`);
  writeFileSync(temporary, text, { mode });
  try {
    renameSync(temporary, path);
  } catch (error) {
    rmSync(temporary, { force: true });
    throw error;
  }
}

/**
 * Move each pin of each checkout to the head of the branch.
 *
 * The run reads everything and decides everything before it writes the first
 * file. Thus a refusal leaves each file of each checkout as it was.
 *
 * @param options What the run reads and changes.
 * @returns Code 0, a line for each change, a note for each move that does not
 *   come after its old pin, and the next steps.
 * @throws If the script refuses the bump or cannot do it.
 */
export function bump(options: RunOptions): Report {
  const hash = resolveBranch(options.forkUrl, options.branch);
  const head = `${hash}, the head of ${options.branch} of ${options.forkUrl}`;
  const plans = options.keyboards.map((keyboard) => planKeyboard(keyboard, hash));
  const changed = plans.flatMap((plan) => plan.files.filter(changes));
  if (changed.length === 0) return { code: EXIT_DONE, lines: [`Each pin is at ${head}. Nothing changed.`] };

  const dirty = plans.flatMap((plan) => {
    const files = plan.files.filter(changes).map((file) => file.file);
    if (files.length === 0) return [];
    return uncommittedFiles(plan.keyboard.dir, files).map((file) => join(plan.keyboard.dir, file));
  });
  if (dirty.length > 0) {
    throw new Error(
      `these files hold changes that are not committed: ${dirty.join(", ")}. ` +
        "Commit the changes or remove them first, so that the bump is the only change of each file. The script changed no file",
    );
  }

  const moves = compareMoves(options.forkUrl, changed.map((file) => file.from), hash);
  const backward = moves.filter((move) => move.kind === "backward");
  if (backward.length > 0) {
    const drops = backward.map((move) => `${counted(move.count, "commit")} of ${shortRef(move.from)}`);
    const olds = backward.length === 1 ? "the old pin" : "each old pin";
    throw new Error(
      `the move to ${shortRef(hash)} goes backward: ${shortRef(hash)} is an ancestor of ${olds}, ` +
        `and the new pin drops ${drops.join(" and ")}. Merge those commits into ${options.branch} of the fork first, ` +
        `or name the branch that holds them with ${BRANCH_OPTION}. The script changed no file`,
    );
  }

  writeAll(changed);
  return {
    code: EXIT_DONE,
    lines: [
      ...changed.map((file) => `${file.path}: ${shortRef(file.from)} → ${shortRef(hash)}`),
      ...moves.flatMap((move) => noteOf(move, hash)),
      `Each pin is at ${head} now.`,
      "Next: commit and push each repository that changed, and get a green build of each one.",
      "Then flash both halves of each keyboard from one build. " +
        `For the wireless Sofle, run ./scripts/flash.ts both in ${ZMK_SOFLE_DIR}, which flashes the left half first. ` +
        "The two halves must run the same ZMK.",
    ],
  };
}

// ---------------------------------------------------------------------------
// The command line
// ---------------------------------------------------------------------------

const OPTION_PREFIX = "--";

const BUMP_MODE = "--bump";
const CHECK_MODE = "--check";
const SELF_TEST_MODE = "--self-test";
const BRANCH_OPTION = "--branch";
const ROOT_OPTION = "--root";
const CORNE_OPTION = "--corne";
const SOFLE_OPTION = "--sofle";

/** The options that take a value, so the mode is never one of them. */
const VALUE_OPTIONS = [BRANCH_OPTION, ROOT_OPTION, CORNE_OPTION, SOFLE_OPTION];

/** The modes, so a second one gets a message of its own. */
const MODES = [BUMP_MODE, CHECK_MODE, SELF_TEST_MODE];

/**
 * The three answers of this script, as exit codes. A caller reads these, so
 * they are a contract: each one means one thing and nothing else.
 */
const EXIT_DONE = 0;
const EXIT_STALE = 1;
const EXIT_BROKEN = 2;

/** Set this variable to any value to see the stack of a failure, not the line. */
const STACK_VARIABLE = "BUMP_ZMK_STACK";

/** What stands before a thrown value that no `catch` can read as an Error. */
const NOT_AN_ERROR = "the run threw a value that is not an Error:";

/** The lines that name the whole command line, for each usage error. */
const USAGE = [
  `use ${BUMP_MODE} (the default), ${CHECK_MODE}, or ${SELF_TEST_MODE}, ` +
    `with ${BRANCH_OPTION} NAME, ${ROOT_OPTION} DIR, ${CORNE_OPTION} DIR, or ${SOFLE_OPTION} DIR`,
  `exit ${EXIT_DONE}: each pin names the hash. ` +
    `exit ${EXIT_STALE}: ${CHECK_MODE} found a pin that is not at the head. ` +
    `exit ${EXIT_BROKEN}: the script could not do it.`,
  `set ${STACK_VARIABLE} to see the stack of a failure.`,
].join("\n");

/** One command line, as written, before a path is resolved against anything. */
export interface Arguments {
  /** The mode that the command line asks for, such as `--check`. */
  readonly mode: string;
  readonly branch: string | undefined;
  readonly root: string | undefined;
  readonly corne: string | undefined;
  readonly sofle: string | undefined;
}

/**
 * Read one command line.
 *
 * The mode is the first argument that starts with `--` and takes no value, so
 * an option and its value can stand before the mode. A command line that names
 * no mode means `--bump`. An unknown first mode comes back as it is, and `main`
 * names it.
 *
 * This function resolves no path, reads no file, and ends no process, so a test
 * can give it any command line.
 *
 * @param args The arguments that follow the name of the script.
 * @returns The mode and the option values, as the command line writes them.
 * @throws If an option that takes a value has none, or if an argument is a
 *   second mode, an unknown option, a word that follows no option, or an
 *   option that stands twice.
 */
export function parseArguments(args: readonly string[]): Arguments {
  let mode: string | undefined;
  const values = new Map<string, string>();
  for (let i = 0; i < args.length; i += 1) {
    const argument = args[i];
    if (VALUE_OPTIONS.includes(argument)) {
      const value = args[i + 1];
      if (value === undefined || value.length === 0 || value.startsWith(OPTION_PREFIX)) {
        throw new Error(`${argument} takes a value, and none follows it — write ${argument} <value>`);
      }
      if (values.has(argument)) throw new Error(`${argument} stands twice — give each option once`);
      values.set(argument, value);
      i += 1;
    } else if (!argument.startsWith(OPTION_PREFIX)) {
      throw new Error(`${argument} follows no option that takes a value — remove it, or put an option before it`);
    } else if (mode === undefined) {
      mode = argument;
    } else if (!MODES.includes(mode)) {
      throw new Error(`${mode} is no mode and no option of this script — use ${MODES.join(", ")}`);
    } else if (MODES.includes(argument)) {
      throw new Error(`${argument} is a second mode, and ${mode} is the mode already — give one mode`);
    } else {
      throw new Error(
        `${argument} is no option of this script, and ${mode} is the mode already — ` +
          `give one mode and the options ${VALUE_OPTIONS.join(", ")}`,
      );
    }
  }
  return {
    mode: mode ?? BUMP_MODE,
    branch: values.get(BRANCH_OPTION),
    root: values.get(ROOT_OPTION),
    corne: values.get(CORNE_OPTION),
    sofle: values.get(SOFLE_OPTION),
  };
}

/**
 * Turn a caught failure into the text that stands on stderr.
 *
 * @param error What the run threw.
 * @param wantStack True to give the stack under the words.
 * @returns The text to print. Never empty, whatever was thrown.
 */
export function failureReport(error: unknown, wantStack: boolean): string {
  if (!(error instanceof Error)) return `${NOT_AN_ERROR} ${inspect(error)}`;
  if (wantStack) return error.stack || error.message || inspect(error);
  return error.message || error.stack || inspect(error);
}

/**
 * Say whether this module is the program that was run, and not one that was
 * imported. The two paths are compared through the files that they name,
 * because `/Users/timmattison/code` and `/Volumes/SamsungSSDs/code` are one
 * directory here. Anything that this function cannot resolve is a yes.
 *
 * @param entry The path that the program started with, `process.argv[1]`.
 * @param modulePath The path of this module.
 * @param real Resolves a path to the file that it names. The tests give their own.
 * @returns False only when both paths resolve and name different files.
 */
export function runsAsEntryPoint(
  entry: string | undefined,
  modulePath: string,
  real: (path: string) => string = realpathSync,
): boolean {
  if (entry === undefined) return true;
  try {
    return real(entry) === real(modulePath);
  } catch {
    return true;
  }
}

/**
 * Find the checkouts of a run.
 *
 * @param root The directory that holds both checkouts.
 * @param corne The checkout of the Corne, when the command line names one.
 * @param sofle The checkout of the Sofle, when the command line names one.
 * @returns The Corne first, then the Sofle.
 */
export function keyboardsOf(root: string, corne: string | undefined, sofle: string | undefined): Keyboard[] {
  return [
    { name: ZMK_CORNE_DIR, dir: corne !== undefined ? resolve(corne) : join(root, ZMK_CORNE_DIR), option: CORNE_OPTION },
    { name: ZMK_SOFLE_DIR, dir: sofle !== undefined ? resolve(sofle) : join(root, ZMK_SOFLE_DIR), option: SOFLE_OPTION },
  ];
}

// ---------------------------------------------------------------------------
// The self-test
// ---------------------------------------------------------------------------

/** The commit hash of the old pin of the Corne fixture. */
const CORNE_PIN = "a3df7cd660b7e881c979e1cdfee05ec3e9b9ee45";

/** A hash that is new to each fixture. */
const NEW_PIN = commitHash("0f9af6c706a6b3216b3a2f9d01d3aaa57d78bb6b");

/** The branch that the Sofle fixture names. */
const SOFLE_BRANCH = "hold-trigger-on-release-rollover";

/** A `west.yml` of the shape of the wireless Corne. */
function corneWest(revision: string = CORNE_PIN): string {
  return [
    "manifest:",
    "  remotes:",
    "    - name: timmattison",
    "      url-base: https://github.com/timmattison",
    "    # Additional modules containing boards/shields/custom code can be listed here as well",
    "  projects:",
    "    # Pin ZMK to a full hash of the fork.",
    "    - name: zmk",
    "      remote: timmattison",
    `      revision: ${revision}`,
    "      import: app/west.yml",
    "  self:",
    "    path: config",
    "",
  ].join("\n");
}

/** A `west.yml` of the shape of the wireless Sofle, with the two driver modules. */
function sofleWest(revision: string = SOFLE_BRANCH, zmkRemote: string = "timmattison"): string {
  return [
    "manifest:",
    "  remotes:",
    "    - name: timmattison",
    "      url-base: https://github.com/timmattison",
    "    - name: zmkfirmware",
    "      url-base: https://github.com/zmkfirmware",
    "    - name: beekeeb",
    "      url-base: https://github.com/beekeeb",
    "  projects:",
    "    # Pin ZMK to the branch of the fork.",
    "    #",
    "    # Zephyr comes from the import of app/west.yml at this pin.",
    "    - name: zmk",
    `      remote: ${zmkRemote}`,
    `      revision: ${revision}`,
    "      import: app/west.yml",
    "    # Pin each driver module to the commit of the last green vendor build.",
    "    - name: zmk_driver_azoteq",
    "      remote: beekeeb",
    "      # This commit is on main.",
    "      revision: c329f309b7481e5723603550b15f48e24d0c8a6a",
    "    - name: zmk-input-zoom",
    "      remote: beekeeb",
    "      revision: 91bbe0c0e02145da50c9df798489479d28be1804",
    "  self:",
    "    path: config",
    "",
  ].join("\n");
}

/** A workflow file of the shape of both keyboards. */
function workflow(ref: string, owner: string = FORK_OWNER): string {
  return [
    "on: [push, pull_request, workflow_dispatch]",
    "",
    "jobs:",
    "  tool-test:",
    "    name: The tests of the scripts",
    "    runs-on: ubuntu-latest",
    "    steps:",
    "      - uses: actions/checkout@v4",
    "      - name: Test",
    "        run: npx --yes tsx scripts/zmk-test.ts --self-test",
    "",
    "  # This job waits for no other job.",
    "  build:",
    "    # The same hash as the zmk project in config/west.yml.",
    `    uses: ${owner}/zmk/.github/workflows/build-user-config.yml@${ref}`,
    "",
  ].join("\n");
}

/** Replace the one occurrence of a text, and fail when it does not stand once. */
function replaceOnce(source: string, from: string, to: string): string {
  const first = source.indexOf(from);
  assert.ok(first >= 0, `the fixture holds ${from}`);
  assert.equal(source.indexOf(from, first + 1), -1, `the fixture holds ${from} once`);
  return source.slice(0, first) + to + source.slice(first + from.length);
}

/**
 * Run git for a fixture, with no global config, no system config, no hook,
 * and no signature. A fixture commit then never reads the config of the person.
 */
function fixtureGit(cwd: string, args: readonly string[]): string {
  const ran = git(
    [
      "-c", "user.name=bump-zmk self-test",
      "-c", "user.email=bump-zmk@example.invalid",
      "-c", "commit.gpgsign=false",
      "-c", "core.hooksPath=/dev/null",
      "-c", "init.defaultBranch=main",
      ...args,
    ],
    { cwd, env: { GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" } },
  );
  if (ran.status !== 0) throw new Error(`fixture git ${args.join(" ")} failed: ${ran.stderr.trim()}`);
  return ran.stdout.trim();
}

/** Make a temporary directory whose name no other run can share. */
function freshDir(label: string): string {
  return mkdtempSync(join(tmpdir(), `bump-zmk-${label}-${process.pid}-`));
}

/** What the git shim of `withFailingFetch` prints when it fails a fetch. */
const SHIM_FAILURE = "fatal: unable to access 'https://github.com/timmattison/zmk/': Could not resolve host: github.com";

/**
 * Run an action with a git shim first on `PATH`. The shim fails each fetch that
 * has `failing` as one of its arguments, with the error of a network that is
 * down. It passes every other call to the real git. `PATH` comes back after the
 * action, and the shim goes away.
 *
 * @param failing The argument of the fetch to fail.
 * @param action What to run while the shim is in place.
 */
function withFailingFetch<T>(failing: string, action: () => T): T {
  const realGit = (process.env.PATH ?? "")
    .split(":")
    .map((dir) => join(dir, "git"))
    .find((candidate) => existsSync(candidate));
  assert.ok(realGit !== undefined, "the self-test finds the real git");
  const shimDir = freshDir("git-shim");
  const savedPath = process.env.PATH;
  try {
    const shim = join(shimDir, "git");
    writeFileSync(
      shim,
      `#!/bin/sh\nif [ "$1" = fetch ]; then\n  for arg in "$@"; do\n    if [ "$arg" = '${failing}' ]; then\n      echo "${SHIM_FAILURE}" >&2\n      exit 128\n    fi\n  done\nfi\nexec '${realGit}' "$@"\n`,
    );
    chmodSync(shim, 0o755);
    process.env.PATH = `${shimDir}:${savedPath ?? ""}`;
    return action();
  } finally {
    if (savedPath === undefined) delete process.env.PATH;
    else process.env.PATH = savedPath;
    rmSync(shimDir, { recursive: true, force: true });
  }
}

/** Make a commit with one file, and give back its hash. */
function commitFile(repo: string, file: string, text: string, message: string): CommitHash {
  mkdirSync(dirname(join(repo, file)), { recursive: true });
  writeFileSync(join(repo, file), text);
  fixtureGit(repo, ["add", "--", file]);
  fixtureGit(repo, ["commit", "-q", "-m", message]);
  return commitHash(fixtureGit(repo, ["rev-parse", "HEAD"]));
}

/**
 * The commits of the fork fixture. The annotated tag `pin-third` names `third`,
 * and the lightweight tag `pin-second` names `second`.
 */
interface ForkFixture {
  readonly url: string;
  /** main: first, second, third. */
  readonly first: CommitHash;
  readonly second: CommitHash;
  readonly third: CommitHash;
  /** The branch `side` comes from `first`, and holds one commit of its own. */
  readonly side: CommitHash;
}

/**
 * Make a fork: `main` holds three commits, `side` comes from the first, `old`
 * points at the first, and `a/main` points at the second. `a/main` ends in
 * `main`, and `git ls-remote` takes a pattern by its tail. `a/main` also sorts
 * before `main`, so the first match of a tail is the wrong branch. The
 * annotated tag `pin-third` names the third commit, and the lightweight tag
 * `pin-second` names the second commit.
 */
function makeFork(): ForkFixture {
  const url = freshDir("fork");
  fixtureGit(url, ["init", "-q"]);
  fixtureGit(url, ["config", "uploadpack.allowFilter", "true"]);
  const first = commitFile(url, "f", "1\n", "first");
  const second = commitFile(url, "f", "2\n", "second");
  const third = commitFile(url, "f", "3\n", "third");
  fixtureGit(url, ["branch", "old", first]);
  fixtureGit(url, ["branch", "a/main", second]);
  fixtureGit(url, ["tag", "-a", "-m", "pin", "pin-third", third]);
  fixtureGit(url, ["tag", "pin-second", second]);
  fixtureGit(url, ["checkout", "-q", "-b", "side", first]);
  const side = commitFile(url, "g", "s\n", "side");
  fixtureGit(url, ["checkout", "-q", "main"]);
  return { url, first, second, third, side };
}

/** Make a checkout that holds a committed `west.yml` and a committed workflow. */
function makeCheckout(label: string, west: string, flow: string): string {
  const dir = freshDir(label);
  fixtureGit(dir, ["init", "-q"]);
  mkdirSync(join(dir, "config"), { recursive: true });
  mkdirSync(join(dir, ".github", "workflows"), { recursive: true });
  writeFileSync(join(dir, WEST_FILE), west);
  writeFileSync(join(dir, WORKFLOW_FILE), flow);
  fixtureGit(dir, ["add", "--", WEST_FILE, WORKFLOW_FILE]);
  fixtureGit(dir, ["commit", "-q", "-m", "fixture"]);
  return dir;
}

/** The two files of a checkout, as text. */
function filesOf(dir: string): readonly [string, string] {
  return [readFileSync(join(dir, WEST_FILE), "utf8"), readFileSync(join(dir, WORKFLOW_FILE), "utf8")];
}

/** The state of a repository that no test may change. */
function repositoryState(repo: string): string {
  return [
    readFileSync(join(repo, ".git", "config"), "utf8"),
    fixtureGit(repo, ["for-each-ref", "--format=%(refname) %(objectname)"]),
    fixtureGit(repo, ["status", "--porcelain=v1", "--untracked-files=all"]),
    fixtureGit(repo, ["config", "--local", "--get-regexp", "."]),
  ].join("\n---\n");
}

/** Run an action, and remove each directory after it, whether it passes or fails. */
function withDirs<T>(dirs: readonly string[], action: () => T): T {
  try {
    return action();
  } finally {
    for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
  }
}

/** Run the tests of this script. It throws at the first failure. */
function selfTest(): void {
  // --- The hash type. ---
  assert.equal(commitHash(CORNE_PIN), CORNE_PIN, "a full hash is a hash");
  for (const bad of ["a3df7cd", CORNE_PIN.toUpperCase(), `${CORNE_PIN}0`, "", SOFLE_BRANCH]) {
    assert.throws(() => commitHash(bad), /is not a full commit hash/, `${bad} is no hash`);
  }
  assert.equal(shortRef(CORNE_PIN), "a3df7cd", "a hash shortens to 7 characters");
  assert.equal(shortRef(SOFLE_BRANCH), SOFLE_BRANCH, "a branch name stays whole");

  // --- The pin of west.yml, in each form that a project can take. ---
  const corne = corneWest();
  const cornePin = findWestPin(corne);
  assert.equal(cornePin.ref, CORNE_PIN, "the Corne pin");
  assert.equal(corne.slice(cornePin.start, cornePin.end), CORNE_PIN, "the place of the Corne pin");
  assert.equal(cornePin.style, PLAIN, "the Corne pin is plain");

  const sofle = sofleWest();
  const soflePin = findWestPin(sofle);
  assert.equal(soflePin.ref, SOFLE_BRANCH, "the Sofle pin is the branch name, not a driver module");
  assert.equal(sofle.slice(soflePin.start, soflePin.end), SOFLE_BRANCH, "the place of the Sofle pin");

  const doubleQuoted = corneWest(`"${CORNE_PIN}"`);
  const doublePin = findWestPin(doubleQuoted);
  assert.equal(doublePin.ref, CORNE_PIN, "a double-quoted pin");
  assert.equal(doublePin.style, QUOTE_DOUBLE, "the double quote");
  assert.equal(doubleQuoted.slice(doublePin.start, doublePin.end), `"${CORNE_PIN}"`, "the place holds the quotes");

  const singleQuoted = corneWest(`'${CORNE_PIN}'`);
  assert.equal(findWestPin(singleQuoted).style, QUOTE_SINGLE, "the single quote");

  const trailing = corneWest(`${CORNE_PIN}   # the fix`);
  const trailingPin = findWestPin(trailing);
  assert.equal(trailing.slice(trailingPin.start, trailingPin.end), CORNE_PIN, "a comment after the pin is no part of it");

  const flow = [
    "manifest:",
    "  remotes: [{ name: timmattison, url-base: https://github.com/timmattison }]",
    `  projects: [{ name: zmk, remote: timmattison, revision: ${CORNE_PIN}, import: app/west.yml }]`,
    "",
  ].join("\n");
  const flowPin = findWestPin(flow);
  assert.equal(flow.slice(flowPin.start, flowPin.end), CORNE_PIN, "a pin of a flow mapping");

  const direct = replaceOnce(corne, "      remote: timmattison\n", "      url: https://github.com/timmattison/zmk.git\n");
  assert.equal(findWestPin(direct).ref, CORNE_PIN, "a project with a url of its own, with .git at the end");

  const byDefault = replaceOnce(
    replaceOnce(corne, "      remote: timmattison\n", ""),
    "  projects:\n",
    "  defaults:\n    remote: timmattison\n  projects:\n",
  );
  assert.equal(findWestPin(byDefault).ref, CORNE_PIN, "a project that takes the default remote");

  const slash = replaceOnce(corne, "url-base: https://github.com/timmattison\n", "url-base: https://github.com/timmattison/\n");
  assert.equal(findWestPin(slash).ref, CORNE_PIN, "a url-base with a slash at the end");

  // MUTATION: each manifest that does not pin the fork must stop the run.
  assert.throws(() => findWestPin(sofleWest(SOFLE_BRANCH, "zmkfirmware")), /https:\/\/github\.com\/zmkfirmware\/zmk, not from the fork/);
  assert.throws(
    () => findWestPin(replaceOnce(corne, "      import: app/west.yml\n", "      repo-path: zmk-other\n      import: app/west.yml\n")),
    /timmattison\/zmk-other, not from the fork/,
    "a repo-path names another repository",
  );
  assert.throws(() => findWestPin(replaceOnce(corne, "remote: timmattison\n      revision", "remote: nobody\n      revision")), /remote nobody/);
  assert.throws(() => findWestPin(replaceOnce(corne, `      revision: ${CORNE_PIN}\n`, "")), /names no revision/);
  assert.throws(() => findWestPin(replaceOnce(corne, "    - name: zmk\n", "    - name: zmk-fork\n")), /no project named zmk/);
  assert.throws(
    () => findWestPin(replaceOnce(corne, "  self:\n", `    - name: zmk\n      remote: timmattison\n      revision: ${CORNE_PIN}\n  self:\n`)),
    /2 projects named zmk/,
  );
  assert.throws(() => findWestPin(corneWest("1234567890123456789012345678901234567890")), /is not a string/, "a pin that reads as a number");
  assert.throws(() => findWestPin("manifest:\n  projects: [\n"), /does not parse as YAML/, "a file that does not parse");
  assert.throws(() => findWestPin("other: 1\n"), /holds no manifest/);

  // --- The pin of the workflow. ---
  const flowFile = workflow(SOFLE_BRANCH);
  const flowFilePin = findWorkflowPin(flowFile);
  assert.equal(flowFilePin.ref, SOFLE_BRANCH, "the ref of the build job");
  assert.equal(
    flowFile.slice(flowFilePin.start, flowFilePin.end),
    `timmattison/zmk/.github/workflows/build-user-config.yml@${SOFLE_BRANCH}`,
    "the place of the whole uses value",
  );
  const quotedFlow = replaceOnce(flowFile, `uses: timmattison/zmk/.github/workflows/build-user-config.yml@${SOFLE_BRANCH}`, `uses: "timmattison/zmk/.github/workflows/build-user-config.yml@${SOFLE_BRANCH}"`);
  assert.equal(findWorkflowPin(quotedFlow).style, QUOTE_DOUBLE, "a quoted uses value");

  // MUTATION: each workflow that does not call the build workflow of the fork once must stop the run.
  assert.throws(() => findWorkflowPin(workflow("5b51501fead672c41b5cfb396f3dafe0894bf4e9", "zmkfirmware")), /zmkfirmware\/zmk, not of the fork/);
  assert.throws(() => findWorkflowPin(workflow(SOFLE_BRANCH).replace("build-user-config.yml", "other.yml")), /holds no job that calls/);
  assert.throws(
    () => findWorkflowPin(`${flowFile}  again:\n    uses: timmattison/zmk/.github/workflows/build-user-config.yml@main\n`),
    /2 jobs that call the build workflow \(build, again\)/,
  );
  assert.throws(() => findWorkflowPin("jobs:\n  build: [\n"), /does not parse as YAML/);
  assert.throws(() => findWorkflowPin("on: push\n"), /holds no jobs/);

  // --- The edit keeps every other byte. ---
  assert.equal(repin(corne, WEST_PIN, NEW_PIN), replaceOnce(corne, CORNE_PIN, NEW_PIN), "the Corne edit");
  assert.equal(repin(sofle, WEST_PIN, NEW_PIN), replaceOnce(sofle, `revision: ${SOFLE_BRANCH}`, `revision: ${NEW_PIN}`), "the Sofle edit leaves the driver modules");
  assert.equal(repin(doubleQuoted, WEST_PIN, NEW_PIN), replaceOnce(doubleQuoted, CORNE_PIN, NEW_PIN), "the double quote stays");
  assert.equal(repin(singleQuoted, WEST_PIN, NEW_PIN), replaceOnce(singleQuoted, CORNE_PIN, NEW_PIN), "the single quote stays");
  assert.equal(repin(trailing, WEST_PIN, NEW_PIN), replaceOnce(trailing, CORNE_PIN, NEW_PIN), "the comment after the pin stays");
  assert.equal(
    repin(flowFile, WORKFLOW_PIN, NEW_PIN),
    replaceOnce(flowFile, `@${SOFLE_BRANCH}`, `@${NEW_PIN}`),
    "the workflow edit",
  );
  assert.equal(repin(corneWest(NEW_PIN), WEST_PIN, NEW_PIN), corneWest(NEW_PIN), "a pin at the hash stays as it is");

  // A hash of digits alone, or of digits and one e, reads as a number. It goes in quotes.
  for (const numeric of ["1234567890123456789012345678901234567890", "1234567890123456789e12345678901234567890"]) {
    const hash = commitHash(numeric);
    const edited = repin(corne, WEST_PIN, hash);
    assert.equal(edited, replaceOnce(corne, CORNE_PIN, `"${numeric}"`), `${numeric} goes in double quotes`);
    assert.equal(findWestPin(edited).ref, numeric, `${numeric} reads back as text`);
  }

  // --- Git, against a fork on this disk. ---
  const fork = makeFork();
  const decoy = freshDir("decoy");
  const checkouts: string[] = [];
  withDirs([fork.url, decoy], () => {
    fixtureGit(decoy, ["init", "-q"]);
    commitFile(decoy, "decoy", "decoy\n", "decoy");
    const decoyBefore = repositoryState(decoy);

    // A git hook exports GIT_DIR and GIT_INDEX_FILE. Each git call of the
    // script must still read the repository that it names, not the decoy.
    const saved = { dir: process.env.GIT_DIR, index: process.env.GIT_INDEX_FILE, tree: process.env.GIT_WORK_TREE };
    process.env.GIT_DIR = join(decoy, ".git");
    process.env.GIT_INDEX_FILE = join(decoy, ".git", "index");
    process.env.GIT_WORK_TREE = decoy;
    try {
      assert.equal(resolveBranch(fork.url, "main"), fork.third, "the head of main");
      assert.equal(resolveBranch(fork.url, "side"), fork.side, "the head of side");
      assert.throws(() => resolveBranch(fork.url, "absent"), /has no branch absent/);
      assert.throws(() => resolveBranch(fork.url, "ain"), /has no branch ain/, "the end of a branch name is no branch");
      assert.equal(resolveBranch(fork.url, "a/main"), fork.second, "a branch whose name ends in main");
      assert.throws(() => resolveBranch(join(decoy, "absent"), "main"), /git could not read the branches of/);

      const moves = compareMoves(fork.url, [fork.second, fork.third, "side", fork.first, "0123456789abcdef0123456789abcdef01234567", fork.third], fork.third);
      assert.deepEqual(
        moves.map((move) => [move.from, move.kind, move.count]),
        [
          [fork.second, "forward", 1],
          ["side", "diverged", 1],
          [fork.first, "forward", 2],
          ["0123456789abcdef0123456789abcdef01234567", "unknown", 0],
        ],
        "one move for each distinct old pin that is not the hash",
      );
      assert.ok(moves[3].reason.length > 0, "an unknown move gives the reason of git");
      assert.deepEqual(
        compareMoves(fork.url, [fork.third], fork.second).map((move) => [move.from, move.kind, move.count]),
        [[fork.third, "backward", 1]],
        "a move to an ancestor goes backward",
      );
      assert.throws(() => compareMoves(fork.url, [fork.first], commitHash("0123456789abcdef0123456789abcdef01234567")), /does not give the new pin/);

      const movesOf = (olds: readonly string[], hash: CommitHash) =>
        compareMoves(fork.url, olds, hash).map((move) => [move.from, move.kind, move.count]);
      assert.deepEqual(movesOf(["pin-third"], fork.second), [["pin-third", "backward", 1]], "an annotated tag pin goes backward");
      const abbreviated = fork.first.slice(0, 7);
      assert.deepEqual(
        movesOf(["pin-second", abbreviated], fork.third),
        [["pin-second", "forward", 1], [abbreviated, "forward", 2]],
        "a lightweight tag pin and an abbreviated hash pin",
      );
      assert.deepEqual(movesOf(["main"], fork.second), [["main", "backward", 1]], "main is the branch main, not a/main");
      const unmatched = compareMoves(fork.url, ["0123456"], fork.third);
      assert.equal(unmatched[0].kind, "unknown", "an abbreviated hash that no commit has");
      assert.ok(unmatched[0].reason.length > 0, "an unknown move gives a reason");

      // A pin as written can start with a dash. Git must not read it as an option.
      const injection = freshDir("injection");
      try {
        const marker = join(injection, "ran");
        const script = join(injection, "upload-pack.sh");
        writeFileSync(script, `#!/bin/sh\ntouch '${marker}'\n`);
        chmodSync(script, 0o755);
        const injected = compareMoves(fork.url, [`--upload-pack=${script}`], fork.third);
        assert.equal(injected[0].kind, "unknown", "an option is no pin");
        assert.equal(existsSync(marker), false, "git did not run the script of an option");
      } finally {
        rmSync(injection, { recursive: true, force: true });
      }

      // A failed fetch that is not a missing ref stops the run. It is no unknown move.
      assert.throws(
        () => withFailingFetch(fork.third, () => compareMoves(fork.url, [fork.third], fork.second)),
        /could not fetch the old pin .*Could not resolve host/,
        "a failed fetch of a full hash pin that goes backward",
      );
      assert.throws(
        () => withFailingFetch("pin-third", () => compareMoves(fork.url, ["pin-third"], fork.second)),
        /could not fetch the old pin .*Could not resolve host/,
        "a failed fetch of a tag pin",
      );
      assert.throws(
        () => withFailingFetch(`+refs/heads/*:${PROBE_NAMESPACE}/heads/*`, () => compareMoves(fork.url, [fork.first.slice(0, 7)], fork.third)),
        /could not fetch the branches and the tags/,
        "a failed fetch of all branches and tags for an abbreviated pin",
      );

      // Git translates its messages. The script must still know a missing ref.
      const savedLocale = { all: process.env.LC_ALL, lang: process.env.LANG, language: process.env.LANGUAGE };
      process.env.LC_ALL = "de_DE.UTF-8";
      process.env.LANG = "de_DE.UTF-8";
      process.env.LANGUAGE = "de";
      try {
        const translated = compareMoves(fork.url, ["absent-branch", "0123456789abcdef0123456789abcdef01234567"], fork.third);
        assert.deepEqual(translated.map((move) => move.kind), ["unknown", "unknown"], "a missing ref in a translated locale");
      } finally {
        for (const [name, value] of [["LC_ALL", savedLocale.all], ["LANG", savedLocale.lang], ["LANGUAGE", savedLocale.language]] as const) {
          if (value === undefined) delete process.env[name];
          else process.env[name] = value;
        }
      }

      const dirty = makeCheckout("dirty", corneWest(), workflow(CORNE_PIN));
      checkouts.push(dirty);
      assert.deepEqual(uncommittedFiles(dirty, [WEST_FILE, WORKFLOW_FILE]), [], "a clean checkout");
      writeFileSync(join(dirty, WEST_FILE), `${corneWest()}# more\n`);
      assert.deepEqual(uncommittedFiles(dirty, [WEST_FILE, WORKFLOW_FILE]), [WEST_FILE], "a changed file");
      rmSync(join(dirty, WORKFLOW_FILE));
      writeFileSync(join(dirty, "new.yml"), "a: 1\n");
      assert.deepEqual(uncommittedFiles(dirty, [WEST_FILE, WORKFLOW_FILE, "new.yml"]), [WEST_FILE, WORKFLOW_FILE, "new.yml"], "a removed file and a new file");
      const plain = freshDir("plain");
      checkouts.push(plain);
      assert.throws(() => uncommittedFiles(plain, [WEST_FILE]), /git could not read the status of/);
      const nested = freshDir("nested");
      checkouts.push(nested);
      fixtureGit(nested, ["init", "-q"]);
      commitFile(nested, join("sub", WEST_FILE), corneWest(), "fixture");
      writeFileSync(join(nested, "sub", WEST_FILE), `${corneWest()}# more\n`);
      assert.throws(() => uncommittedFiles(join(nested, "sub"), [WEST_FILE]), /is not the top of a git checkout/, "a directory below the top of a checkout");
    } finally {
      for (const [name, value] of [["GIT_DIR", saved.dir], ["GIT_INDEX_FILE", saved.index], ["GIT_WORK_TREE", saved.tree]] as const) {
        if (value === undefined) delete process.env[name];
        else process.env[name] = value;
      }
      for (const dir of checkouts.splice(0)) rmSync(dir, { recursive: true, force: true });
    }
    assert.equal(repositoryState(decoy), decoyBefore, "no git call reached the decoy");

    // --- The whole run. Each case gets checkouts of its own. ---
    const scenario = (corneSource: readonly [string, string], sofleSource: readonly [string, string], branch: string = "main") => {
      const corneDir = makeCheckout("corne", ...corneSource);
      const sofleDir = makeCheckout("sofle", ...sofleSource);
      checkouts.push(corneDir, sofleDir);
      const options: RunOptions = {
        keyboards: keyboardsOf("/nowhere", corneDir, sofleDir),
        branch,
        forkUrl: fork.url,
      };
      return { corneDir, sofleDir, options };
    };
    try {
      // A bump moves all four places to the head, and a second bump changes nothing.
      const ahead = scenario([corneWest(fork.second), workflow(fork.second)], [sofleWest(fork.first), workflow(fork.first)]);
      const stale = check(ahead.options);
      assert.equal(stale.code, EXIT_STALE, "the check finds the stale pins");
      assert.equal(stale.lines.filter((line) => line.includes(`not ${shortRef(fork.third)}`)).length, 4, "the check names each of the four places");
      const before = [filesOf(ahead.corneDir), filesOf(ahead.sofleDir)];
      const done = bump(ahead.options);
      assert.equal(done.code, EXIT_DONE, "the bump is done");
      assert.deepEqual(filesOf(ahead.corneDir), [corneWest(fork.third), workflow(fork.third)], "the Corne files");
      assert.deepEqual(filesOf(ahead.sofleDir), [sofleWest(fork.third), workflow(fork.third)], "the Sofle files");
      assert.equal(done.lines.filter((line) => line.includes(`→ ${shortRef(fork.third)}`)).length, 4, "a line for each change");
      assert.ok(done.lines.some((line) => line.includes(fork.third)), "the summary names the full hash");
      assert.ok(done.lines.some((line) => /flash both halves/i.test(line)), "the next steps name the flash of both halves");
      assert.ok(
        done.lines.some((line) => line.includes("./scripts/flash.ts both") && /left half first/.test(line)),
        "the next steps name the command that flashes both halves of the Sofle, and its order",
      );
      assert.ok(!done.lines.some((line) => /right half[^.]*first/i.test(line)), "the next steps give no right-first order");
      assert.notDeepEqual([filesOf(ahead.corneDir), filesOf(ahead.sofleDir)], before, "the files changed");
      assert.equal(check(ahead.options).code, EXIT_DONE, "the check passes after the bump");
      fixtureGit(ahead.corneDir, ["commit", "-q", "-a", "-m", "bump"]);
      fixtureGit(ahead.sofleDir, ["commit", "-q", "-a", "-m", "bump"]);
      const again = bump(ahead.options);
      assert.equal(again.code, EXIT_DONE, "a second bump is done");
      assert.ok(again.lines.some((line) => /Nothing changed/.test(line)), "a second bump changes nothing");

      // A branch pin that a squash merge left behind gives a note, not a refusal.
      const squashed = scenario([corneWest(fork.second), workflow(fork.second)], [sofleWest("side"), workflow("side")]);
      const noted = bump(squashed.options);
      assert.equal(noted.code, EXIT_DONE, "a diverged pin is no refusal");
      assert.ok(noted.lines.some((line) => line.startsWith("note:") && line.includes("side") && /squash merge/.test(line)), "the note names the old pin");
      assert.deepEqual(filesOf(squashed.sofleDir), [sofleWest(fork.third), workflow(fork.third)], "the Sofle moved");

      // MUTATION: each refusal leaves every file of both checkouts as it was.
      const refusals: readonly [string, ReturnType<typeof scenario>, RegExp][] = [
        [
          "a move backward",
          scenario([corneWest(fork.second), workflow(fork.second)], [sofleWest(fork.first), workflow(fork.first)], "old"),
          /goes backward: .* drops 1 commit/,
        ],
        [
          "a tag pin that goes backward",
          scenario([corneWest("pin-third"), workflow("pin-third")], [sofleWest(fork.first), workflow(fork.first)], "a/main"),
          /goes backward: .* drops 1 commit of pin-third/,
        ],
        [
          "a pin of upstream ZMK",
          scenario([corneWest(fork.second), workflow(fork.second)], [sofleWest(fork.first, "zmkfirmware"), workflow(fork.first, "zmkfirmware")]),
          /zmk-config-sofle: .*not from the fork/,
        ],
        [
          "a branch that the fork does not hold",
          scenario([corneWest(fork.second), workflow(fork.second)], [sofleWest(fork.first), workflow(fork.first)], "absent"),
          /has no branch absent/,
        ],
      ];
      for (const [name, refused, message] of refusals) {
        const was = [filesOf(refused.corneDir), filesOf(refused.sofleDir)];
        assert.throws(() => bump(refused.options), message, name);
        assert.deepEqual([filesOf(refused.corneDir), filesOf(refused.sofleDir)], was, `${name} changes no file`);
      }

      // A failed fetch of an old pin that goes backward stops the run and writes no file.
      const offline = scenario([corneWest(fork.third), workflow(fork.third)], [sofleWest(fork.third), workflow(fork.third)], "a/main");
      const offlineWas = [filesOf(offline.corneDir), filesOf(offline.sofleDir)];
      assert.throws(() => withFailingFetch(fork.third, () => bump(offline.options)), /could not fetch the old pin/, "a failed fetch of an old pin");
      assert.deepEqual([filesOf(offline.corneDir), filesOf(offline.sofleDir)], offlineWas, "a failed fetch changes no file");

      // Two old pins that both go backward give one sentence, not two that run together.
      const twice = scenario([corneWest(fork.third), workflow(fork.third)], [sofleWest(fork.second), workflow(fork.second)], "old");
      assert.throws(
        () => bump(twice.options),
        (error: unknown) => {
          const words = messageOf(error);
          assert.match(
            words,
            new RegExp(`goes backward: ${shortRef(fork.first)} is an ancestor of each old pin, and the new pin drops ` +
              `2 commits of ${shortRef(fork.third)} and 1 commit of ${shortRef(fork.second)}\\. Merge`),
          );
          assert.doesNotMatch(words, /\. [a-z]/, "each sentence starts with a capital letter");
          return true;
        },
        "two moves backward",
      );

      const dirtyRun = scenario([corneWest(fork.second), workflow(fork.second)], [sofleWest(fork.first), workflow(fork.first)]);
      writeFileSync(join(dirtyRun.corneDir, WEST_FILE), `${corneWest(fork.second)}# work in progress\n`);
      const dirtyWas = [filesOf(dirtyRun.corneDir), filesOf(dirtyRun.sofleDir)];
      assert.throws(() => bump(dirtyRun.options), /not committed: .*config\/west\.yml/, "a file with changes that are not committed");
      assert.deepEqual([filesOf(dirtyRun.corneDir), filesOf(dirtyRun.sofleDir)], dirtyWas, "a dirty checkout changes no file");

      // A checkout below the top of its repository reads as clean in `git status`, so the run refuses it.
      const belowTop = freshDir("below-top");
      const belowSofle = makeCheckout("sofle", sofleWest(fork.first), workflow(fork.first));
      checkouts.push(belowTop, belowSofle);
      fixtureGit(belowTop, ["init", "-q"]);
      commitFile(belowTop, join("sub", WEST_FILE), corneWest(fork.second), "west");
      commitFile(belowTop, join("sub", WORKFLOW_FILE), workflow(fork.second), "workflow");
      const belowCorne = join(belowTop, "sub");
      writeFileSync(join(belowCorne, WEST_FILE), `${corneWest(fork.second)}# work in progress\n`);
      const belowWas = [filesOf(belowCorne), filesOf(belowSofle)];
      const belowOptions: RunOptions = { keyboards: keyboardsOf("/nowhere", belowCorne, belowSofle), branch: "main", forkUrl: fork.url };
      assert.throws(() => bump(belowOptions), /is not the top of a git checkout/, "a checkout below the top of its repository");
      assert.deepEqual([filesOf(belowCorne), filesOf(belowSofle)], belowWas, "a checkout below the top changes no file");

      const absent = scenario([corneWest(fork.second), workflow(fork.second)], [sofleWest(fork.first), workflow(fork.first)]);
      rmSync(join(absent.sofleDir, WORKFLOW_FILE));
      assert.throws(() => bump(absent.options), /zmk-config-sofle: .*build\.yml is absent/, "an absent file");
      assert.deepEqual(filesOf(absent.corneDir), [corneWest(fork.second), workflow(fork.second)], "an absent file changes no file");

      // A write that fails names each file that the run wrote before it, so exit 2 does not hide a partial bump.
      const failLate = scenario([corneWest(fork.second), workflow(fork.second)], [sofleWest(fork.first), workflow(fork.first)]);
      const lateDirectory = join(failLate.sofleDir, ".github", "workflows");
      const lateFile = join(failLate.sofleDir, WORKFLOW_FILE);
      chmodSync(lateDirectory, 0o555);
      try {
        assert.throws(
          () => bump(failLate.options),
          (error: unknown) => {
            const words = messageOf(error);
            assert.ok(words.includes(`the write of ${lateFile} failed`), "the message names the failed write");
            const wrote = words.slice(words.indexOf("The script wrote "));
            assert.ok(wrote.startsWith("The script wrote "), "the message says what the script wrote");
            assert.ok(!wrote.startsWith("The script wrote no file"), "the script wrote three files");
            const written = [join(failLate.corneDir, WEST_FILE), join(failLate.corneDir, WORKFLOW_FILE), join(failLate.sofleDir, WEST_FILE)];
            assert.equal(wrote, `The script wrote ${written.join(", ")}`, "the message names the three files, in order, and not the failed one");
            return true;
          },
          "a write that fails after three writes",
        );
      } finally {
        chmodSync(lateDirectory, 0o755);
      }
      assert.deepEqual(filesOf(failLate.corneDir), [corneWest(fork.third), workflow(fork.third)], "the Corne keeps the files that the run wrote");
      assert.deepEqual(filesOf(failLate.sofleDir), [sofleWest(fork.third), workflow(fork.first)], "the Sofle workflow keeps its old text");

      const failFirst = scenario([corneWest(fork.second), workflow(fork.second)], [sofleWest(fork.first), workflow(fork.first)]);
      const firstDirectory = join(failFirst.corneDir, "config");
      const firstFile = join(failFirst.corneDir, WEST_FILE);
      const firstWas = [filesOf(failFirst.corneDir), filesOf(failFirst.sofleDir)];
      chmodSync(firstDirectory, 0o555);
      try {
        assert.throws(
          () => bump(failFirst.options),
          (error: unknown) => {
            const words = messageOf(error);
            assert.ok(words.includes(`the write of ${firstFile} failed`), "the message names the failed write");
            assert.ok(words.endsWith("The script wrote no file"), "the script wrote no file");
            return true;
          },
          "a write that fails at the first write",
        );
      } finally {
        chmodSync(firstDirectory, 0o755);
      }
      assert.deepEqual([filesOf(failFirst.corneDir), filesOf(failFirst.sofleDir)], firstWas, "a first write that fails changes no file");
    } finally {
      for (const dir of checkouts) rmSync(dir, { recursive: true, force: true });
    }
  });

  // --- The command line. ---
  assert.deepEqual(parseArguments([]), { mode: BUMP_MODE, branch: undefined, root: undefined, corne: undefined, sofle: undefined }, "no argument means a bump");
  assert.deepEqual(
    parseArguments([BRANCH_OPTION, "fix", CHECK_MODE, ROOT_OPTION, "/r", CORNE_OPTION, "/c", SOFLE_OPTION, "/s"]),
    { mode: CHECK_MODE, branch: "fix", root: "/r", corne: "/c", sofle: "/s" },
    "each option, with the mode between them",
  );
  assert.equal(parseArguments([SELF_TEST_MODE]).mode, SELF_TEST_MODE, "the self-test mode");
  const usageErrors: readonly [string, RegExp, readonly string[]][] = [
    ["a value is missing", /--branch takes a value/, [BRANCH_OPTION]],
    ["a value is an option", /--root takes a value/, [ROOT_OPTION, CHECK_MODE]],
    ["an option stands twice", /--sofle stands twice/, [SOFLE_OPTION, "/a", SOFLE_OPTION, "/b"]],
    ["a word follows no option", /stray follows no option/, ["stray"]],
    ["a second mode", /--check is a second mode, and --bump is the mode already/, [BUMP_MODE, CHECK_MODE]],
    ["an unknown option after the mode", /--brnach is no option of this script/, [CHECK_MODE, "--brnach"]],
    ["an unknown first mode and more", /--brnach is no mode and no option/, ["--brnach", CHECK_MODE]],
  ];
  for (const [name, message, args] of usageErrors) {
    assert.throws(() => parseArguments(args), message, name);
  }
  assert.deepEqual(
    keyboardsOf("/root", undefined, undefined).map((keyboard) => keyboard.dir),
    ["/root/zmk-config-corne", "/root/zmk-config-sofle"],
    "the checkouts below the root",
  );
  assert.equal(keyboardsOf("/root", undefined, "/elsewhere/sofle")[1].dir, "/elsewhere/sofle", "--sofle replaces the checkout");
  assert.equal(failureReport(new Error("words"), false), "words", "a failure gives its words");
  assert.match(failureReport("text", false), /is not an Error/, "a thrown value that is not an Error");
  assert.equal(runsAsEntryPoint("/a", "/b", (path) => path), false, "two files");
  assert.equal(runsAsEntryPoint("/a", "/b", () => { throw new Error("no"); }), true, "a path that does not resolve");

  console.log("bump-zmk self-test: every test passed");
}

// ---------------------------------------------------------------------------
// The entry point
// ---------------------------------------------------------------------------

/**
 * Read the command line, do what it asks, and set the exit code.
 *
 * Each failure of the script itself lands in one `catch` here. Without it, a
 * throw leaves through Node, which prints the stack over the message and exits
 * 1 — the code that means a stale pin.
 */
function main(): void {
  const wantStack = process.env[STACK_VARIABLE] !== undefined;
  if (yamlModule instanceof Error) {
    console.error(failureReport(yamlModule, wantStack));
    process.exitCode = EXIT_BROKEN;
    return;
  }
  let given: Arguments;
  try {
    given = parseArguments(process.argv.slice(2));
  } catch (error) {
    console.error(failureReport(error, wantStack));
    console.error(USAGE);
    process.exitCode = EXIT_BROKEN;
    return;
  }

  try {
    const here = resolve(dirname(fileURLToPath(import.meta.url)), "..");
    const root = given.root !== undefined ? resolve(given.root) : here;
    const options: RunOptions = {
      keyboards: keyboardsOf(root, given.corne, given.sofle),
      branch: given.branch ?? DEFAULT_BRANCH,
      forkUrl: FORK_URL,
    };
    let report: Report;
    switch (given.mode) {
      case SELF_TEST_MODE:
        selfTest();
        process.exitCode = EXIT_DONE;
        return;
      case CHECK_MODE:
        report = check(options);
        break;
      case BUMP_MODE:
        report = bump(options);
        break;
      default:
        console.error(`unknown mode ${given.mode}`);
        console.error(USAGE);
        process.exitCode = EXIT_BROKEN;
        return;
    }
    for (const line of report.lines) console.log(line);
    process.exitCode = report.code;
  } catch (error) {
    console.error(failureReport(error, wantStack));
    process.exitCode = EXIT_BROKEN;
  }
}

// An import must not set an exit code or change a checkout, so the run happens
// only when this file is the program.
if (runsAsEntryPoint(process.argv[1], fileURLToPath(import.meta.url))) main();
