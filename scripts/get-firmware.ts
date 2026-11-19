#!/usr/bin/env -S npx tsx
/**
 * Get the newest green firmware of one wireless keyboard, for a branch, into a
 * directory that names it.
 *
 * One script serves both keyboards. The first argument names the keyboard:
 * `corne` or `sofle`. One run of `build.yml` builds both keyboards, and its
 * `firmware` artifact holds five files: the left and the right half of the
 * Corne, the left and the right half of the Sofle, and one `settings_reset`.
 * The script takes the three files of the keyboard that the argument names, and
 * it leaves the other files in the archive.
 *
 * GitHub Actions builds this firmware. Before this script, the notes gave the
 * download as `gh` commands to find a run, compare a hash, and download into a
 * directory typed by hand. Nothing on the disk recorded the commit that a file
 * came from, and a `.uf2` file of unknown age is a guess at the moment of the
 * flash.
 *
 * This script finds the newest push or manual run of one branch whose firmware
 * is real, and it writes the three files into
 * `firmware/<keyboard>/<date>-<short hash>/` with a `MANIFEST.md` beside them.
 * The directory name is the answer at a glance, and the manifest is the proof.
 * `firmware/<keyboard>/latest` points at the newest download. `notes/sofle.md`
 * and `notes/corne.md` say how to flash each keyboard.
 *
 * The branch is the branch of the checkout, or the branch that `--branch`
 * names. A change goes on the board before it merges, so the default branch
 * is the wrong default.
 *
 * The run conclusion is not the test. `build.yml` runs the tests of this
 * script next to the build, and a red test must never stop a firmware
 * download. So the script reads the `build /` jobs of each run, and it reads
 * them alone. A build job whose name holds a half of the other keyboard, such as
 * `corne_left` for the Sofle, does not count. Thus a red build of the Corne
 * alone does not stop a download of the Sofle. The merge job needs every build
 * though, so a red build of one keyboard leaves no `firmware` artifact, and the
 * run then takes `no firmware artifact`.
 *
 * The script takes the runs of a push or of a manual dispatch alone. The run
 * of a pull request builds a merge commit of the branch and its base. Its
 * manifest then names a commit that the firmware did not come from.
 *
 * The script fails closed. A file in the archive that no keyboard owns stops
 * the run, and so does a missing file of the keyboard. A silent rename is how
 * the wrong half gets flashed. The files of the other keyboard can stand in the
 * archive or not stand there.
 *
 * `scripts/flash.ts` and `scripts/keymap-image.ts` act on the Sofle alone. They
 * import the parts of this script, and each of them names its keyboard.
 *
 * Usage:
 *   scripts/get-firmware.ts <keyboard>                Get the firmware of the checkout's branch.
 *   scripts/get-firmware.ts <keyboard> --branch NAME  Get the firmware of the branch NAME.
 *   scripts/get-firmware.ts --self-test               Run the tests for this script.
 * The keyboard is `corne` or `sofle`.
 *
 * The exit code is the answer, and each code means one thing:
 *   0  The firmware stands in `firmware/<keyboard>/<date>-<short hash>/`.
 *   2  The script could not answer. No keyboard, an unknown keyboard, no `gh`,
 *      no run, no green run, an expired artifact, an archive it does not
 *      understand, a detached HEAD with no `--branch`, or an argument that it
 *      cannot read. A usage line follows an argument that it cannot read.
 *
 * This script compares nothing, so it never exits 1.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// ---------------------------------------------------------------------------
// What a firmware directory holds
// ---------------------------------------------------------------------------

/** The keyboard with the wireless Corne firmware. */
export const CORNE = "corne" as const;

/** The keyboard with the wireless Sofle firmware. */
export const SOFLE = "sofle" as const;

/** Every keyboard that this script knows. The first argument names one of them. */
export const KEYBOARDS = [CORNE, SOFLE] as const;

/** One of the keyboards above. */
export type Keyboard = (typeof KEYBOARDS)[number];

/** The name of the file that erases the settings. Both keyboards share it. */
export const SETTINGS_RESET = "settings_reset" as const;

/** The three names that this script writes for the keyboard `K`. */
export type FirmwareNamesOf<K extends Keyboard> = `${K}_left` | `${K}_right` | typeof SETTINGS_RESET;

/** One of the names of any keyboard. */
export type FirmwareName = FirmwareNamesOf<Keyboard>;

/**
 * Give the three names of the files that this script writes for one keyboard.
 *
 * @param keyboard The keyboard.
 * @returns The left half, the right half, and the settings reset.
 */
export function firmwareNames<K extends Keyboard>(
  keyboard: K,
): readonly [`${K}_left`, `${K}_right`, typeof SETTINGS_RESET] {
  return [`${keyboard}_left`, `${keyboard}_right`, SETTINGS_RESET] as const;
}

/** Every name of every keyboard, each name once. */
export const ALL_FIRMWARE_NAMES: readonly FirmwareName[] = [
  ...new Set(KEYBOARDS.flatMap((keyboard) => firmwareNames(keyboard))),
];

/**
 * Where each file goes. The manifest prints this table beside the files.
 *
 * The right half is the central half (timmattison/keyboards#15). It runs the
 * keymap and the trackpad listener, so most changes need the right file alone.
 * `NOTES.md` names the changes that act on the left half.
 */
export const FLASH_TARGET: Record<FirmwareName, string> = {
  corne_left: "The left half",
  corne_right: "The right half",
  sofle_left: "The left half, only for a change that acts on the left half",
  sofle_right: "The right half",
  settings_reset: "Nothing, for a firmware change. It erases every pairing.",
};

/** The directory that holds the firmware of every keyboard, under the root of the repository. */
export const FIRMWARE_ROOT = "firmware";

/**
 * Name the directory that holds every build of one keyboard.
 *
 * Each caller must name its keyboard. No constant gives the directory of a
 * keyboard by default, because a default is how the wrong half gets flashed.
 *
 * @param keyboard The keyboard.
 * @returns The path under the root of the repository, `firmware/<keyboard>`.
 */
export function firmwareDir(keyboard: Keyboard): string {
  return `${FIRMWARE_ROOT}/${keyboard}`;
}

/** The link beside the build directories that points at the newest one. */
export const LATEST_LINK = "latest";

/** The manifest that stands in every build directory. */
export const MANIFEST_FILE = "MANIFEST.md";

// ---------------------------------------------------------------------------
// The choice of a run
// ---------------------------------------------------------------------------

/** One workflow run, with the fields that the choice reads. */
export interface Run {
  readonly databaseId: number;
  readonly headSha: string;
  readonly headBranch: string;
  readonly createdAt: string;
  /** The event that started the run, such as `push` or `pull_request`. */
  readonly event: string;
}

/** One job of a run. A job that still runs carries a null conclusion. */
export interface Job {
  readonly name: string;
  readonly conclusion: string | null;
}

/** One artifact of a run. */
export interface Artifact {
  readonly id: number;
  readonly name: string;
  readonly expired: boolean;
  readonly sizeInBytes: number;
  readonly createdAt: string;
}

/** The two lists that decide whether one run carries firmware. */
export interface RunFacts {
  readonly jobs: readonly Job[];
  readonly artifacts: readonly Artifact[];
}

/**
 * What one run is worth. Every value except `usable` names a reason to skip.
 *
 * `build not green` and `build still runs` are two answers, not one. A build
 * that failed asks a person to open the log. A build that still runs asks for
 * time alone, and it is the usual answer for the newest run of all. One reason
 * for both makes the usual answer read as a red build that does not exist.
 *
 * `built from a merge commit` and `unknown event` name a run that the script
 * does not read at all. The first is the run of a pull request. The second is
 * a run of an event that the script does not know.
 */
export type Verdict =
  | "usable"
  | "no build job"
  | "build not green"
  | "build still runs"
  | "no firmware artifact"
  | "firmware artifact expired"
  | "built from a merge commit"
  | "unknown event";

/** One run that the choice stepped over, and the reason. */
export interface Rejection {
  readonly run: Run;
  readonly verdict: Verdict;
}

/** The run that won, and its firmware artifact. */
export interface Choice {
  readonly run: Run;
  readonly artifact: Artifact;
}

/**
 * The whole answer of one search: the winner, and every run that gave nothing.
 *
 * The reasons ride beside the winner and beside an empty answer alike. A search
 * that finds nothing and states no reason leaves a person with a repository, a
 * browser, and no idea which of the two is at fault.
 */
export interface Search {
  readonly choice: Choice | null;
  readonly skipped: readonly Rejection[];
}

/** Every job of the reusable build workflow carries this prefix. */
export const BUILD_JOB_PREFIX = "build / ";

/** The merged artifact of a green build carries this name. */
export const FIRMWARE_ARTIFACT = "firmware";

/**
 * Tell whether the name of a job names a half of another keyboard.
 *
 * The workflow writes the shield of each half into the name of its job, such
 * as `build / Build (nice_nano@2.0.0//zmk, corne_left nice_view_adapter nice_view)`.
 * The shield counts as a whole word, so no name of one keyboard matches the
 * name of another. The settings reset job names no keyboard, thus it counts
 * for each keyboard.
 *
 * @param jobName The name of one job.
 * @param keyboard The keyboard whose firmware the run must hold.
 * @returns True when the name holds `<other>_left` or `<other>_right`, for a
 *   keyboard other than `keyboard`.
 */
function namesOtherKeyboard(jobName: string, keyboard: Keyboard): boolean {
  return KEYBOARDS.filter((other) => other !== keyboard).some((other) =>
    firmwareNames(other)
      .filter((shield) => shield !== SETTINGS_RESET)
      .some((shield) => new RegExp(`\\b${shield}\\b`).test(jobName)),
  );
}

/**
 * Judge one run by its build jobs and its artifacts.
 *
 * The conclusion of the run as a whole answers a different question. It goes
 * red when another job goes red, such as the tests of this script, and that
 * job has nothing to do with the firmware that the build produced.
 *
 * A run with no `build /` job is a run that this script does not understand, so
 * it takes a reason of its own. A workflow that renames its build job thus
 * skips every run, and the report names why.
 *
 * A build job carries a null conclusion while it still runs. Such a run takes
 * `build still runs`, and a build job that ended in anything but success takes
 * `build not green`. A failure outranks a job in flight, because a failure is
 * known and a job in flight can still go either way.
 *
 * A build job of another keyboard does not count (see `namesOtherKeyboard`),
 * thus a red build of the Corne alone does not stop the download of the Sofle.
 * Note that the merge job needs every build. A red build of one keyboard thus
 * leaves no `firmware` artifact, and the run then takes `no firmware artifact`.
 * The rule holds for the jobs that stay green, and for the jobs that still run.
 *
 * @param facts The jobs and the artifacts of one run.
 * @param keyboard The keyboard whose firmware the run must hold.
 * @returns `usable` when the run holds firmware to download, or the reason.
 */
export function judge(facts: RunFacts, keyboard: Keyboard): Verdict {
  const build = facts.jobs.filter(
    (job) => job.name.startsWith(BUILD_JOB_PREFIX) && !namesOtherKeyboard(job.name, keyboard),
  );
  if (build.length === 0) return "no build job";
  if (build.some((job) => job.conclusion !== null && job.conclusion !== "success")) {
    return "build not green";
  }
  if (build.some((job) => job.conclusion === null)) return "build still runs";

  const firmware = facts.artifacts.find((item) => item.name === FIRMWARE_ARTIFACT);
  if (firmware === undefined) return "no firmware artifact";
  if (firmware.expired) return "firmware artifact expired";
  return "usable";
}

/** The events whose run checks out `headSha` itself. */
export const HEAD_EVENTS = ["push", "workflow_dispatch"] as const;

/** The event whose run checks out `refs/pull/N/merge`, a merge commit that no branch holds. */
export const MERGE_EVENT = "pull_request";

/**
 * Judge one run by the event that started it, before the script reads its jobs.
 *
 * A run of a pull request builds a merge commit of the branch and its base.
 * The manifest names `headSha`, and the firmware did not come from that commit.
 * GitHub also creates this run after the push run of the same commit, so it is
 * the newer one each time a pull request is open.
 *
 * Only the events in `HEAD_EVENTS` pass. An event that is not in the list takes
 * `unknown event`, so a new event in `build.yml` never passes in silence. This
 * is the same reason as `no build job`.
 *
 * @param event The event that started the run, such as `push`.
 * @returns A null value when the run goes on to `judge`, or the reason to skip it.
 */
export function judgeEvent(event: string): Verdict | null {
  if ((HEAD_EVENTS as readonly string[]).includes(event)) return null;
  if (event === MERGE_EVENT) return "built from a merge commit";
  return "unknown event";
}

/**
 * Take the newest run that holds firmware.
 *
 * The sort is the script's own. GitHub gives the runs in order today, and an
 * order that arrives by luck is an order that changes without a word.
 *
 * `look` runs once for each candidate, newest first, and it stops at the
 * winner. So the common case reads one run, not thirty.
 *
 * A run takes its verdict from its event first, and `look` never runs for a
 * run that fails that test. A run of a pull request thus costs no API call.
 *
 * @param runs The runs to consider, in any order.
 * @param look A function that gives the jobs and the artifacts of one run.
 * @param keyboard The keyboard whose firmware the search wants.
 * @returns The winner, or a null winner, and the reason for every run above it.
 */
export function search(runs: readonly Run[], look: (run: Run) => RunFacts, keyboard: Keyboard): Search {
  const order = [...runs].sort((left, right) => {
    if (left.createdAt !== right.createdAt) return left.createdAt < right.createdAt ? 1 : -1;
    return right.databaseId - left.databaseId;
  });

  const skipped: Rejection[] = [];
  for (const candidate of order) {
    const eventVerdict = judgeEvent(candidate.event);
    if (eventVerdict !== null) {
      skipped.push({ run: candidate, verdict: eventVerdict });
      continue;
    }
    const facts = look(candidate);
    const verdict = judge(facts, keyboard);
    if (verdict !== "usable") {
      skipped.push({ run: candidate, verdict });
      continue;
    }
    const artifact = facts.artifacts.find((item) => item.name === FIRMWARE_ARTIFACT);
    if (artifact === undefined) {
      throw new Error(`run ${candidate.databaseId} is usable and holds no ${FIRMWARE_ARTIFACT} artifact`);
    }
    return { choice: { run: candidate, artifact }, skipped };
  }
  return { choice: null, skipped };
}

// ---------------------------------------------------------------------------
// The names of the three files
// ---------------------------------------------------------------------------

/** The first space or hyphen of a file name. The shield ends there. */
const SHIELD_END = /[ -]/;

/**
 * Read the shield name at the front of one artifact file name.
 *
 * ZMK writes `<shield> <extras>-<board>.uf2`, and a target with no extra shield
 * writes `<shield>-<board>.uf2`. So the shield ends at the first space or at
 * the first hyphen, whichever comes first.
 *
 * @param fileName One file name from the artifact.
 * @returns The text before the first space or hyphen.
 */
export function shieldOf(fileName: string): string {
  const end = fileName.search(SHIELD_END);
  return end === -1 ? fileName : fileName.slice(0, end);
}

/** Tell whether a shield is one of the three names that this script writes. */
function isFirmwareName(value: string): value is FirmwareName {
  return (ALL_FIRMWARE_NAMES as readonly string[]).includes(value);
}

/**
 * Map every file of the artifact onto the name that this script writes.
 *
 * Every test here fails the run. The three files differ by one word in the
 * middle of a long name, and the wrong half gives a mirrored keyboard. So a
 * file that this script cannot place, or a name that two files claim, stops
 * everything. A rename that guesses is worse than no firmware at all.
 *
 * @param fileNames Every entry of the artifact.
 * @returns The original file name of each of the three firmware names.
 * @throws If a file is unknown, if a name arrives twice, or if one is missing.
 */
export function mapFirmware<K extends Keyboard>(
  fileNames: readonly string[],
  keyboard: K,
): Record<FirmwareNamesOf<K>, string> {
  const found = new Map<FirmwareName, string>();

  for (const fileName of fileNames) {
    if (!fileName.endsWith(".uf2")) {
      throw new Error(`the artifact holds ${fileName}, which is not a .uf2 file`);
    }
    const shield = shieldOf(fileName);
    if (!isFirmwareName(shield)) {
      throw new Error(
        `the artifact holds ${fileName}, and ${shield} is none of ${ALL_FIRMWARE_NAMES.join(", ")}`,
      );
    }
    const already = found.get(shield);
    if (already !== undefined) {
      throw new Error(`two files claim the name ${shield}: ${already} and ${fileName}`);
    }
    found.set(shield, fileName);
  }

  const mapped = {} as Record<FirmwareName, string>;
  for (const name of firmwareNames(keyboard)) {
    const original = found.get(name);
    if (original === undefined) throw new Error(`the artifact holds no ${name} file`);
    mapped[name] = original;
  }
  return mapped as Record<FirmwareNamesOf<K>, string>;
}

// ---------------------------------------------------------------------------
// The name of the directory
// ---------------------------------------------------------------------------

/** A commit hash, as the GitHub API writes it. */
const HASH = /^[0-9a-f]{7,40}$/;

/** A UTC timestamp, as the GitHub API writes it. */
const UTC_STAMP = /^(\d{4}-\d{2}-\d{2})T\d{2}:\d{2}:\d{2}Z$/;

/**
 * Cut a commit hash to the 7 characters that this repository writes.
 *
 * @param sha The full hash from GitHub.
 * @returns The first 7 characters.
 * @throws If the value is not 7 or more characters of lower case hex.
 */
export function shortSha(sha: string): string {
  if (!HASH.test(sha)) {
    throw new Error(`${JSON.stringify(sha)} is not a commit hash of 7 or more lower case hex characters`);
  }
  return sha.slice(0, 7);
}

/**
 * Take the UTC day out of a GitHub timestamp.
 *
 * The script reads the day out of the text, and it builds no `Date`. A `Date`
 * carries the time zone of this computer into the name of the directory, and
 * the same build then lands under two names on two computers.
 *
 * @param iso A timestamp such as `2026-08-18T00:05:28Z`.
 * @returns The day, such as `2026-08-18`.
 * @throws If the timestamp is not a UTC timestamp of that exact form.
 */
export function dayOf(iso: string): string {
  const match = UTC_STAMP.exec(iso);
  if (match === null) {
    throw new Error(`${JSON.stringify(iso)} is not a UTC timestamp such as 2026-08-18T00:05:28Z`);
  }
  return match[1];
}

/**
 * Name the directory of one build.
 *
 * @param builtAt The time that the artifact appeared.
 * @param sha The full commit hash of the build.
 * @returns A name such as `2026-08-18-a201dca`.
 */
export function buildName(builtAt: string, sha: string): string {
  return `${dayOf(builtAt)}-${shortSha(sha)}`;
}

// ---------------------------------------------------------------------------
// The state of the checkout
// ---------------------------------------------------------------------------

/** What the local repository holds right now. */
export interface Local {
  readonly head: string;
  readonly dirty: boolean;
}

/**
 * State how the local checkout stands against the firmware.
 *
 * A flash of firmware that predates an uncommitted keymap edit is the mistake
 * that this line catches.
 *
 * @param local The local HEAD, and whether the working tree holds changes.
 * @param commit The full hash that the firmware came from.
 * @returns One sentence for the report and for the manifest.
 */
export function headLine(local: Local, commit: string): string {
  const same = local.head === commit;
  if (same && !local.dirty) return "HEAD is this commit, and the working tree is clean";
  if (same) {
    return "HEAD is this commit, but the working tree holds changes that this firmware does not carry";
  }
  const short = shortSha(local.head);
  if (!local.dirty) return `HEAD is ${short}, which is not this firmware`;
  return `HEAD is ${short}, which is not this firmware, and the working tree holds changes as well`;
}

// ---------------------------------------------------------------------------
// The manifest
// ---------------------------------------------------------------------------

/** One firmware file, as the manifest records it. */
export interface FileFact {
  readonly name: FirmwareName;
  readonly original: string;
  readonly bytes: number;
  readonly sha256: string;
}

/** Every fact that the manifest of one build holds. */
export interface Manifest {
  readonly directory: string;
  readonly repo: string;
  readonly commit: string;
  readonly subject: string;
  readonly branch: string;
  readonly runId: number;
  readonly runUrl: string;
  readonly builtAt: string;
  readonly artifactId: number;
  readonly files: readonly FileFact[];
  readonly head: string;
}

/**
 * Put one value inside a cell of a Markdown table.
 *
 * A pipe ends a cell, and a code span gives it no cover, so a raw pipe splits
 * the row and adds a column that no header names. Every value that this script
 * neither builds nor proves comes through here first.
 *
 * @param value The text of one cell.
 * @returns The same text, with an escape on every pipe.
 */
function cell(value: string): string {
  return value.replaceAll("|", "\\|");
}

/**
 * Write the manifest of one build.
 *
 * The directory name carries the day and 7 characters of the hash, which is
 * enough to tell two builds apart at a glance and not enough to prove anything.
 * This file holds the whole hash, the run, the checksum of each file, and the
 * ZMK name that each short name came from.
 *
 * Three of these values arrive as free text: the commit subject, the branch
 * name, and the name that ZMK gave each file. A person writes the first, git
 * accepts a pipe in the second, and `mapFirmware` proves only the two ends of
 * the third. All three go through `cell`. The rest is a hash, a number, a
 * timestamp, a constant, or a line that this script builds itself.
 *
 * @param manifest The facts of the build.
 * @returns The Markdown of `MANIFEST.md`.
 */
export function renderManifest(manifest: Manifest): string {
  const flashRows = manifest.files.map(
    (file) =>
      `| \`${file.name}.uf2\` | ${FLASH_TARGET[file.name]} | ${file.bytes} | \`${file.sha256}\` |`,
  );
  const nameRows = manifest.files.map(
    (file) => `| \`${file.name}.uf2\` | \`${cell(file.original)}\` |`,
  );

  return [
    `# Firmware ${manifest.directory}`,
    ``,
    `GitHub Actions built this firmware. \`scripts/get-firmware.ts\` wrote this`,
    `file. Git tracks none of it.`,
    ``,
    `| Fact | Value |`,
    `| --- | --- |`,
    `| Commit | \`${manifest.commit}\` |`,
    `| Subject | ${cell(manifest.subject)} |`,
    `| Branch | \`${cell(manifest.branch)}\` |`,
    `| Built | ${manifest.builtAt} |`,
    `| Run | ${manifest.runUrl} |`,
    `| Run id | ${manifest.runId} |`,
    `| Artifact | \`${FIRMWARE_ARTIFACT}\`, id ${manifest.artifactId} |`,
    `| Repository | ${manifest.repo} |`,
    `| The checkout at the download | ${manifest.head} |`,
    ``,
    `## Flash these files`,
    ``,
    `CAUTION: BOTH HALVES OPEN A DRIVE WITH THE SAME NAME, \`NICENANO\`.`,
    `CONNECT ONE HALF AT A TIME. FLASH EACH FILE TO ITS OWN HALF ONLY.`,
    ``,
    `CAUTION: DO NOT FLASH \`settings_reset.uf2\` FOR A FIRMWARE CHANGE.`,
    `IT ERASES THE PAIRING BETWEEN THE HALVES, AND EACH PAIRING WITH A COMPUTER.`,
    `AFTER THAT, YOU MUST FLASH BOTH HALVES AND PAIR EACH COMPUTER AGAIN.`,
    ``,
    `| File | Flash it to | Bytes | SHA-256 |`,
    `| --- | --- | --- | --- |`,
    ...flashRows,
    ``,
    `## The names that ZMK wrote`,
    ``,
    `| File | The name inside the artifact |`,
    `| --- | --- |`,
    ...nameRows,
    ``,
  ].join("\n");
}

/** The title line of a manifest. The first group is the directory name. */
const MANIFEST_TITLE = /^# Firmware (.+)$/;

/** The heading above the table of files to flash. */
const FLASH_HEADING = "## Flash these files";

/** The heading above the table of ZMK names. */
const NAMES_HEADING = "## The names that ZMK wrote";

/** A row of the flash table. It captures the name, the bytes, and the checksum, and skips the cell between. */
const FLASH_ROW = /^\| `([^`]+)\.uf2` \|.* \| ([^|]*) \| `([^`]*)` \|$/;

/** A row of the names table. It captures the name and the name that ZMK wrote. */
const NAMES_ROW = /^\| `([^`]+)\.uf2` \| `(.*)` \|$/;

/** The value of the Artifact row. The group is the identifier. */
const ARTIFACT_VALUE = new RegExp(`^\`${FIRMWARE_ARTIFACT}\`, id (.*)$`);

/** A full commit hash. */
const COMMIT_FORM = /^[0-9a-f]{40}$/;

/** A SHA-256 checksum. */
const SHA256_FORM = /^[0-9a-f]{64}$/;

/** A whole number. */
const WHOLE_NUMBER = /^\d+$/;

/**
 * Read the value of one Fact row.
 *
 * The row is not split on a pipe, because a free-text value can hold an
 * escaped pipe. The key before the value and the last ` |` frame the value.
 *
 * @param lines The lines of the manifest.
 * @param key The text of the first cell of the row.
 * @returns The text between the key and the end of the row.
 * @throws Error When the row is missing or appears twice.
 */
function factValue(lines: readonly string[], key: string): string {
  const prefix = `| ${key} | `;
  const rows = lines.filter((line) => line.startsWith(prefix) && line.endsWith(" |"));
  if (rows.length !== 1) {
    throw new Error(`the manifest has ${rows.length} "${key}" rows, and it must have 1`);
  }
  return rows[0].slice(prefix.length, rows[0].length - " |".length);
}

/**
 * Take the text out of its code span.
 *
 * @param value The cell, with a backtick at each end.
 * @param key The name of the fact, for the error message.
 * @returns The text between the backticks.
 * @throws Error When the cell has no backtick at an end.
 */
function unquote(value: string, key: string): string {
  if (value.length < 2 || !value.startsWith("`") || !value.endsWith("`")) {
    throw new Error(`the "${key}" value is not a code span: ${value}`);
  }
  return value.slice(1, -1);
}

/**
 * Read a whole number.
 *
 * @param value The text of the number.
 * @param key The name of the fact, for the error message.
 * @returns The number.
 * @throws Error When the text is not a whole number that fits a safe integer.
 */
function wholeNumber(value: string, key: string): number {
  const number = Number(value);
  if (!WHOLE_NUMBER.test(value) || !Number.isSafeInteger(number)) {
    throw new Error(`the ${key} is not a whole number: ${value}`);
  }
  return number;
}

/**
 * Undo `cell`. `cell` puts a backslash before each pipe and changes nothing
 * else, so the exact inverse takes out the backslash that stands before a
 * pipe. A backslash in the original text stays, because `cell` never changes it.
 *
 * @param value The text of a cell that went through `cell`.
 * @returns The original text.
 */
function uncell(value: string): string {
  return value.replaceAll("\\|", "|");
}

/**
 * Prove that a file name is one of the firmware names.
 *
 * @param name The name, without the `.uf2` suffix.
 * @param table The name of the table, for the error message.
 * @returns The same name, as a firmware name.
 * @throws Error When the name is none of `ALL_FIRMWARE_NAMES`.
 */
function firmwareName(name: string, table: string): FirmwareName {
  if (!isFirmwareName(name)) {
    throw new Error(`the ${table} table holds ${name}.uf2, and that is none of ${ALL_FIRMWARE_NAMES.join(", ")}`);
  }
  return name;
}

/**
 * Read the manifest of one build.
 *
 * This is the inverse of `renderManifest`. It also reads the manifests that
 * older versions wrote, so it ignores the "Flash it to" cell and every
 * caution line. It takes the name, the bytes, and the checksum of a file from
 * the flash table, and the name that ZMK wrote from the names table.
 *
 * @param text The Markdown of a `MANIFEST.md`.
 * @returns The facts of the build.
 * @throws Error When a fact is missing, appears twice, or has a bad form.
 */
export function parseManifest(text: string): Manifest {
  const lines = text.split("\n");

  const title = lines.map((line) => MANIFEST_TITLE.exec(line)).find((match) => match !== null);
  if (title === undefined || title === null) {
    throw new Error("the manifest has no title line, and the title names the directory");
  }

  const commit = unquote(factValue(lines, "Commit"), "Commit");
  if (!COMMIT_FORM.test(commit)) {
    throw new Error(`the commit is not 40 lower-case hex characters: ${commit}`);
  }
  const artifact = ARTIFACT_VALUE.exec(factValue(lines, "Artifact"));
  if (artifact === null) {
    throw new Error(`the "Artifact" value does not name the ${FIRMWARE_ARTIFACT} artifact and its id`);
  }

  const flash: { name: FirmwareName; bytes: number; sha256: string }[] = [];
  const originals = new Map<FirmwareName, string>();
  let section: "flash" | "names" | null = null;
  for (const line of lines) {
    if (line.startsWith("## ")) {
      section = line === FLASH_HEADING ? "flash" : line === NAMES_HEADING ? "names" : null;
    } else if (section === "flash" && line.startsWith("| `")) {
      const row = FLASH_ROW.exec(line);
      if (row === null) {
        throw new Error(`a row of the flash table has no bytes and no checksum: ${line}`);
      }
      const name = firmwareName(row[1], "flash");
      if (flash.some((file) => file.name === name)) {
        throw new Error(`the flash table holds ${name}.uf2 twice`);
      }
      const sha256 = row[3];
      if (!SHA256_FORM.test(sha256)) {
        throw new Error(`the sha256 of ${name}.uf2 is not 64 lower-case hex characters: ${sha256}`);
      }
      flash.push({ name, bytes: wholeNumber(row[2], `bytes of ${name}.uf2`), sha256 });
    } else if (section === "names" && line.startsWith("| `")) {
      const row = NAMES_ROW.exec(line);
      if (row === null) {
        throw new Error(`a row of the names table has no ZMK name: ${line}`);
      }
      const name = firmwareName(row[1], "names");
      if (originals.has(name)) {
        throw new Error(`the names table holds ${name}.uf2 twice`);
      }
      originals.set(name, uncell(row[2]));
    }
  }

  if (flash.length === 0) {
    throw new Error("the flash table has no rows");
  }
  for (const name of originals.keys()) {
    if (!flash.some((file) => file.name === name)) {
      throw new Error(`the names table holds ${name}.uf2, and the flash table does not`);
    }
  }
  const files: FileFact[] = flash.map((file) => {
    const original = originals.get(file.name);
    if (original === undefined) {
      throw new Error(`the names table has no row for ${file.name}.uf2`);
    }
    return { name: file.name, original, bytes: file.bytes, sha256: file.sha256 };
  });

  return {
    directory: title[1],
    repo: factValue(lines, "Repository"),
    commit,
    subject: uncell(factValue(lines, "Subject")),
    branch: uncell(unquote(factValue(lines, "Branch"), "Branch")),
    runId: wholeNumber(factValue(lines, "Run id"), "Run id"),
    runUrl: factValue(lines, "Run"),
    builtAt: factValue(lines, "Built"),
    artifactId: wholeNumber(artifact[1], "Artifact id"),
    files,
    head: factValue(lines, "The checkout at the download"),
  };
}

// ---------------------------------------------------------------------------
// The disk
// ---------------------------------------------------------------------------

/**
 * Name a scratch file that no other run of this script can hold.
 *
 * Two runs at one time must never write one name. The process id and the clock
 * keep them apart.
 *
 * @param prefix The front of the name.
 * @returns The name, with the process id and a nanosecond count behind it.
 */
export function scratchName(prefix: string): string {
  return `${prefix}-${process.pid}-${process.hrtime.bigint()}`;
}

/**
 * Move a finished directory into its place, over whatever stands there.
 *
 * The download lands in a scratch directory first, so an interrupted run leaves
 * no half-written firmware directory behind. This step is the swap.
 *
 * A directory that already stands there moves aside whole, and it goes away
 * only after the new one arrives. So a failure in the middle keeps the old
 * firmware, and no run ever mixes the files of two builds.
 *
 * @param from The scratch directory that holds the finished files.
 * @param to The place that the directory takes.
 */
export function placeDirectory(from: string, to: string): void {
  const parent = dirname(to);
  mkdirSync(parent, { recursive: true });

  if (!existsSync(to)) {
    renameSync(from, to);
    return;
  }

  const aside = join(parent, scratchName(".old"));
  renameSync(to, aside);
  try {
    renameSync(from, to);
  } catch (error) {
    renameSync(aside, to);
    throw error;
  }
  rmSync(aside, { recursive: true, force: true });
}

/**
 * Point `latest` at one build directory.
 *
 * The link is relative, so the whole `firmware` directory moves or copies
 * without breaking it. A rename over the old link is one operation, so no run
 * ever finds `latest` missing.
 *
 * This script writes `latest` as a link, and it replaces a link alone. A
 * directory or a file of that name belongs to somebody else, and the run stops
 * rather than take it. The system call that follows names an error number, not
 * a cause, and a firmware directory that a person built by hand is a thing to
 * keep.
 *
 * @param root The `firmware` directory that holds the builds.
 * @param dirName The name of the build directory, without a path.
 * @throws If something that is not a link stands at `latest`.
 */
export function pointLatest(root: string, dirName: string): void {
  refuseForeignLatest(root);
  const link = join(root, LATEST_LINK);

  const fresh = join(root, scratchName(`.${LATEST_LINK}`));
  symlinkSync(dirName, fresh);
  try {
    renameSync(fresh, link);
  } catch (error) {
    rmSync(fresh, { force: true });
    throw error;
  }
}

/**
 * Stop the run when something that this script did not write holds `latest`.
 *
 * The download runs this guard before it spends a byte, and `pointLatest` runs
 * it again at the end. A run that gets 1.5 MB of firmware and then refuses to
 * move a link wastes the download and the wait.
 *
 * @param root The `firmware` directory that holds the builds.
 * @throws If something that is not a link stands at `latest`.
 */
export function refuseForeignLatest(root: string): void {
  const link = join(root, LATEST_LINK);
  if (standsAndIsNoLink(link)) {
    throw new Error(`${link} is not a link, and this script replaces a link alone`);
  }
}

/**
 * Tell whether something that is not a link stands at one path.
 *
 * `lstatSync` reads the link itself, so a link that reaches nothing still
 * counts as a link. Nothing at the path is not a fault, and every other fault
 * of the file system throws.
 */
function standsAndIsNoLink(path: string): boolean {
  try {
    return !lstatSync(path).isSymbolicLink();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw error;
  }
}

// ---------------------------------------------------------------------------
// GitHub and git
// ---------------------------------------------------------------------------

/** The workflow file that builds the firmware. */
const WORKFLOW_FILE = "build.yml";

/** How many runs of one branch the script reads before it gives up. */
const RUN_LIMIT = 30;

/** How many jobs or artifacts of one run the script reads in one page. */
const PAGE_SIZE = 100;

/** The fields of a run that the choice needs. */
const RUN_FIELDS = "databaseId,headSha,headBranch,createdAt,event";

/**
 * Stop the run when one page of an answer holds less than the whole answer.
 *
 * GitHub gives a page, and it gives the count of the whole. A script that reads
 * the page and forgets the count judges a run by the jobs that fit. A run of
 * many jobs then looks green because the red one landed on page two.
 *
 * A count that is not a whole number of zero or more stops the run as well.
 * An absent count makes the comparison false and turns the guard off, so the
 * one answer that disables the guard is the one answer it must refuse.
 *
 * @param kind The name of the thing that came back short.
 * @param total The count that GitHub gives. It must be a whole number of zero
 *   or more.
 * @param got The count that arrived.
 * @throws If the count is absent or not a whole number of zero or more, or if
 *   less than the whole answer arrived.
 */
export function refuseTruncation(kind: string, total: number, got: number): void {
  if (!Number.isInteger(total) || total < 0) {
    throw new Error(
      `the run holds no count of its ${kind}, and this script cannot tell a whole answer from a short one`,
    );
  }
  if (got < total) {
    throw new Error(`the run holds ${total} ${kind}, and this script read ${got} of them`);
  }
}

/** Run one git command in the repository, and give its output. */
function git(cwd: string, args: readonly string[]): string {
  const done = spawnSync("git", [...args], { cwd, encoding: "utf8" });
  if (done.error) throw done.error;
  if (done.status !== 0) {
    throw new Error(`git ${args.join(" ")} failed: ${(done.stderr ?? "").trim()}`);
  }
  return (done.stdout ?? "").trim();
}

/** Run one `gh` command, and give its output. */
function gh(cwd: string, args: readonly string[]): string {
  const done = spawnSync("gh", [...args], { cwd, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  if (done.error) {
    const code = (done.error as NodeJS.ErrnoException).code;
    if (code === "ENOENT") {
      throw new Error("gh is not installed. Install the GitHub CLI, then run `gh auth login`.");
    }
    throw done.error;
  }
  if (done.status !== 0) {
    throw new Error(`gh ${args.join(" ")} failed: ${(done.stderr ?? "").trim()}`);
  }
  return done.stdout ?? "";
}

/** Run one `gh` command that gives JSON, and parse it. */
function ghJson<T>(cwd: string, args: readonly string[]): T {
  const text = gh(cwd, args);
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error(`gh ${args.join(" ")} gave no JSON`);
  }
}

/**
 * Ask GitHub which repository this is, as `owner/name`.
 *
 * The name comes from the remote of the checkout, not from a constant. Thus a
 * fork or a rename gets its own firmware.
 */
function repoName(root: string): string {
  return ghJson<{ nameWithOwner: string }>(root, ["repo", "view", "--json", "nameWithOwner"]).nameWithOwner;
}

/**
 * Read the branch that the checkout stands on.
 *
 * A detached HEAD names no branch, and `gh run list` reads an empty `--branch`
 * as no filter. It then gives the newest run of any branch, which can hold the
 * firmware of other work. So an empty name stops the run here.
 *
 * @throws If HEAD is detached.
 */
function currentBranch(root: string): string {
  const branch = git(root, ["branch", "--show-current"]);
  if (branch === "") {
    throw new Error(`HEAD is detached, so it names no branch. Give the branch with ${BRANCH_OPTION} NAME.`);
  }
  return branch;
}

/** Read the newest runs of the build workflow on one branch. */
function listRuns(root: string, branch: string): Run[] {
  return ghJson<Run[]>(root, [
    "run",
    "list",
    "--workflow",
    WORKFLOW_FILE,
    "--branch",
    branch,
    "--limit",
    String(RUN_LIMIT),
    "--json",
    RUN_FIELDS,
  ]);
}

/**
 * Read the subject line of one commit.
 *
 * The run carries a title of its own, and GitHub cuts that title at 72
 * characters and hangs an ellipsis on the end. A manifest that records a cut
 * subject records a subject that no commit holds, so the script reads the
 * commit itself.
 */
function commitSubject(root: string, repo: string, sha: string): string {
  const message = gh(root, ["api", `repos/${repo}/commits/${sha}`, "--jq", ".commit.message"]);
  const subject = message.split("\n")[0].trim();
  if (subject.length === 0) throw new Error(`commit ${shortSha(sha)} carries an empty message`);
  return subject;
}

/** Read the jobs and the artifacts of one run. */
function runFacts(root: string, repo: string, runId: number): RunFacts {
  const jobPage = ghJson<{ total_count: number; jobs: Job[] }>(root, [
    "api",
    `repos/${repo}/actions/runs/${runId}/jobs?per_page=${PAGE_SIZE}`,
    "--jq",
    "{total_count: .total_count, jobs: [.jobs[] | {name, conclusion}]}",
  ]);
  refuseTruncation("jobs", jobPage.total_count, jobPage.jobs.length);
  const jobs = jobPage.jobs;

  const artifactPage = ghJson<{
    total_count: number;
    artifacts: { id: number; name: string; expired: boolean; size_in_bytes: number; created_at: string }[];
  }>(root, ["api", `repos/${repo}/actions/runs/${runId}/artifacts?per_page=${PAGE_SIZE}`]);
  refuseTruncation("artifacts", artifactPage.total_count, artifactPage.artifacts.length);
  const raw = artifactPage.artifacts;

  const artifacts = raw.map((item) => ({
    id: item.id,
    name: item.name,
    expired: item.expired,
    sizeInBytes: item.size_in_bytes,
    createdAt: item.created_at,
  }));

  return { jobs, artifacts };
}

/** Pull the firmware artifact of one run into a directory. */
function downloadArtifact(root: string, repo: string, runId: number, into: string): void {
  mkdirSync(into, { recursive: true });
  gh(root, [
    "run",
    "download",
    String(runId),
    "--repo",
    repo,
    "--name",
    FIRMWARE_ARTIFACT,
    "--dir",
    into,
  ]);
}

/** The SHA-256 of one file, in hex. */
function sha256(path: string): string {
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

/** What the local checkout holds right now. */
function localState(root: string): Local {
  return {
    head: git(root, ["rev-parse", "HEAD"]),
    dirty: git(root, ["status", "--porcelain"]) !== "",
  };
}

/** A size that a person reads, from a size that a computer wrote. */
function kib(bytes: number): string {
  return `${Math.round(bytes / 1024)} KiB`;
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

// A build of ZMK `v0.3` names its board `nice_nano_v2`.
const LEFT_FILE = "sofle_left-nice_nano_v2-zmk.uf2";
const RIGHT_FILE = "sofle_right-nice_nano_v2-zmk.uf2";
const RESET_FILE = "settings_reset-nice_nano_v2-zmk.uf2";
const REAL_FILES = [LEFT_FILE, RIGHT_FILE, RESET_FILE];
const CORNE_LEFT_FILE = "corne_left-nice_nano_v2-zmk.uf2";
const CORNE_RIGHT_FILE = "corne_right-nice_nano_v2-zmk.uf2";
/** The archive of both keyboards: five files, with one settings reset. */
const V03_ARCHIVE = [CORNE_LEFT_FILE, CORNE_RIGHT_FILE, LEFT_FILE, RIGHT_FILE, RESET_FILE];
// The vendor built the left half with displays, so its left file carries two
// more shields, each behind a space.
const VENDOR_LEFT_FILE = "sofle_left nice_view_adapter nice_view-nice_nano_v2-zmk.uf2";

// A build of ZMK `main` names its board `nice_nano@2.0.0//zmk`, and the
// workflow writes each `/` of it as `_`. Run 37017107866 gave these names.
const MAIN_LEFT_FILE = "sofle_left-nice_nano@2.0.0__zmk-zmk.uf2";
const MAIN_RIGHT_FILE = "sofle_right-nice_nano@2.0.0__zmk-zmk.uf2";
const MAIN_RESET_FILE = "settings_reset-nice_nano@2.0.0__zmk-zmk.uf2";
const MAIN_FILES = [MAIN_LEFT_FILE, MAIN_RIGHT_FILE, MAIN_RESET_FILE];
// ZMK `main` writes the two Corne halves with extra shields behind a space.
const MAIN_CORNE_LEFT_FILE = "corne_left nice_view_adapter nice_view-nice_nano@2.0.0__zmk-zmk.uf2";
const MAIN_CORNE_RIGHT_FILE = "corne_right nice_view_adapter nice_view-nice_nano@2.0.0__zmk-zmk.uf2";
/** The archive of both keyboards on ZMK `main`: five files, with one settings reset. */
const MAIN_ARCHIVE = [MAIN_CORNE_LEFT_FILE, MAIN_CORNE_RIGHT_FILE, ...MAIN_FILES];

const FULL_SHA = "6ff5669bd389c96a53150e1c41b62aa1155d382f";
const OTHER_SHA = "8db18824ab19ed4febf10787d38e229eae3aa764";

function run(id: number, createdAt: string, sha = FULL_SHA, event = "push"): Run {
  return {
    databaseId: id,
    headSha: sha,
    headBranch: "main",
    createdAt,
    event,
  };
}

function artifact(over: Partial<Artifact> = {}): Artifact {
  return {
    id: 11072116787,
    name: FIRMWARE_ARTIFACT,
    expired: false,
    sizeInBytes: 610687,
    createdAt: "2026-08-18T00:05:28Z",
    ...over,
  };
}

const GREEN_JOBS: readonly Job[] = [
  { name: "Keymap art", conclusion: "success" },
  { name: "build / Fetch Build Keyboards", conclusion: "success" },
  { name: "build / Build (nice_nano_v2, settings_reset)", conclusion: "success" },
  { name: "build / Merge Output Artifacts", conclusion: "success" },
];

/** The job that builds the left half on ZMK `main`. Its board holds `//`. */
const MAIN_LEFT_JOB = "build / Build (nice_nano@2.0.0//zmk, sofle_left, studio-rpc-usb-uart)";

// Run 37017107866 gave the five `build /` jobs. At that run, the job beside
// them had the name `The tests of get-firmware.ts`. `build.yml` now names it
// `The tests of the scripts`. The tool reads the `build /` jobs alone.
const MAIN_GREEN_JOBS: readonly Job[] = [
  { name: "The tests of get-firmware.ts", conclusion: "success" },
  { name: "build / Fetch Build Keyboards", conclusion: "success" },
  { name: "build / Build (nice_nano@2.0.0//zmk, sofle_right)", conclusion: "success" },
  { name: MAIN_LEFT_JOB, conclusion: "success" },
  { name: "build / Build (nice_nano@2.0.0//zmk, corne_left nice_view_adapter nice_view, studio-rpc-usb-uart)", conclusion: "success" },
  { name: "build / Build (nice_nano@2.0.0//zmk, corne_right nice_view_adapter nice_view)", conclusion: "success" },
  { name: "build / Build (nice_nano@2.0.0//zmk, settings_reset)", conclusion: "success" },
  { name: "build / Merge Output Artifacts", conclusion: "success" },
];

/** The jobs of one run, and the name of each file that ZMK wrote into the archive. */
interface StagedBuild {
  readonly jobs: readonly Job[];
  readonly files: readonly string[];
  /** Set to false for a run with no `firmware` artifact. Absent means one artifact. */
  readonly artifacts?: boolean;
}

const V03_BUILD: StagedBuild = { jobs: GREEN_JOBS, files: V03_ARCHIVE };

const MAIN_BUILD: StagedBuild = { jobs: MAIN_GREEN_JOBS, files: MAIN_ARCHIVE };

// The run in flight: the Sofle builds are done, one Corne build still runs,
// the merge job has not started, and the run has no `firmware` artifact yet.
const CORNE_RIGHT_JOB = "build / Build (nice_nano@2.0.0//zmk, corne_right nice_view_adapter nice_view)";
const MAIN_CORNE_RUNNING_BUILD: StagedBuild = {
  jobs: MAIN_GREEN_JOBS.filter((job) => job.name !== "build / Merge Output Artifacts").map((job) =>
    job.name === CORNE_RIGHT_JOB ? { name: job.name, conclusion: null } : job,
  ),
  files: [],
  artifacts: false,
};

function tempRoot(): string {
  return mkdtempSync(join(tmpdir(), scratchName("get-firmware-test") + "-"));
}

/** What the shim `git` says about the checkout. */
interface Stage {
  /** What `git branch --show-current` prints. An empty value is a detached HEAD. */
  readonly branch: string;
  /** What `gh run list` gives. Absent, it gives one green run. */
  readonly runs?: readonly Run[];
  /** The jobs and the files of that run. Absent, they are a build of ZMK `v0.3`. */
  readonly build?: StagedBuild;
}

/** What one whole run of the tool did. */
interface ToolRun {
  readonly status: number | null;
  readonly stderr: string;
  /** One line for each call of `git` or `gh`, with the tool name first. */
  readonly calls: readonly string[];
  /** The directory of the keyboard, `firmware/<keyboard>`, in the fake checkout. */
  readonly firmware: string;
  /** The temporary directory that holds the fake checkout. */
  readonly base: string;
}

/** The shim `git`. It answers the four questions that the tool asks, and no more. */
const GIT_SHIM = `#!/bin/sh
printf 'git %s\\n' "$*" >> "$SHIM_LOG"
case "$*" in
  "rev-parse --show-toplevel") printf '%s\\n' "$SHIM_ROOT" ;;
  "rev-parse HEAD") printf '%s\\n' "$SHIM_HEAD" ;;
  "status --porcelain") ;;
  "branch --show-current") printf '%s\\n' "$SHIM_BRANCH" ;;
  *) echo "the shim git has no answer for: $*" >&2; exit 1 ;;
esac
`;

/**
 * The shim `gh`. Each answer is the text that the real `gh` prints after its
 * `--jq` filter, and `run download` copies the fake artifact into `--dir`.
 */
const GH_SHIM = `#!/bin/sh
printf 'gh %s\\n' "$*" >> "$SHIM_LOG"
case "$1 $2" in
  "repo view") cat "$SHIM_FIXTURES/repo.json" ;;
  "run list") cat "$SHIM_FIXTURES/runs.json" ;;
  "run download")
    take=0; dir=""
    for arg in "$@"; do
      if [ "$take" = 1 ]; then dir="$arg"; take=0; fi
      if [ "$arg" = "--dir" ]; then take=1; fi
    done
    mkdir -p "$dir" && cp "$SHIM_FIXTURES"/artifact/* "$dir"/ ;;
  "api "*/jobs*) cat "$SHIM_FIXTURES/jobs.json" ;;
  "api "*/artifacts*) cat "$SHIM_FIXTURES/artifacts.json" ;;
  "api "*/commits/*) cat "$SHIM_FIXTURES/message.txt" ;;
  *) echo "the shim gh has no answer for: $*" >&2; exit 1 ;;
esac
`;

/** The day and the hash of the build that the shim `gh` gives. */
const STAGED_BUILD = "2026-09-30-6ff5669";

/**
 * Run the whole tool in a child process, against a shim `git` and a shim `gh`.
 *
 * The shims stand first on `PATH`, so no call reaches a real repository or the
 * network. Every `GIT_` variable stays out of the child, because one of them
 * points git at a repository that `cwd` does not name. The shim `git` answers
 * for a checkout in a temporary directory, so the firmware lands there.
 *
 * @param keyboard The keyboard that the command line names first.
 * @param args The command line after the keyboard.
 * @param stage What the shim `git` says about the checkout.
 * @param options Set `keyboardArgument` to false to leave the keyboard out of the command line.
 * @returns The exit code, the error output, every call, and the firmware path.
 */
function runTool(
  keyboard: Keyboard,
  args: readonly string[],
  stage: Stage,
  options: { readonly keyboardArgument: boolean } = { keyboardArgument: true },
): ToolRun {
  const base = tempRoot();
  const checkout = join(base, "checkout");
  const bin = join(base, "bin");
  const fixtures = join(base, "fixtures");
  const log = join(base, "calls.log");
  for (const dir of [checkout, bin, join(fixtures, "artifact")]) mkdirSync(dir, { recursive: true });

  writeFileSync(join(bin, "git"), GIT_SHIM);
  writeFileSync(join(bin, "gh"), GH_SHIM);
  chmodSync(join(bin, "git"), 0o755);
  chmodSync(join(bin, "gh"), 0o755);

  writeFileSync(
    join(fixtures, "repo.json"),
    JSON.stringify({ nameWithOwner: "timmattison/zmk-config-sofle" }),
  );
  writeFileSync(
    join(fixtures, "runs.json"),
    JSON.stringify(stage.runs ?? [run(36655846388, "2026-09-30T01:30:00Z")]),
  );
  const build = stage.build ?? V03_BUILD;
  writeFileSync(join(fixtures, "jobs.json"), JSON.stringify({ total_count: build.jobs.length, jobs: build.jobs }));
  writeFileSync(
    join(fixtures, "artifacts.json"),
    JSON.stringify({
      total_count: build.artifacts === false ? 0 : 1,
      artifacts:
        build.artifacts === false
          ? []
          : [
              {
                id: 11072116787,
                name: FIRMWARE_ARTIFACT,
                expired: false,
                size_in_bytes: 366289,
                created_at: "2026-09-30T01:38:38Z",
              },
            ],
    }),
  );
  writeFileSync(join(fixtures, "message.txt"), "feat: port the wired Sofle keymap\n\nThe body.\n");
  // Each file holds the short name of its shield, so a test can tell which file arrived.
  for (const file of build.files) writeFileSync(join(fixtures, "artifact", file), shieldOf(file));

  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (!key.startsWith("GIT_")) env[key] = value;
  }
  env.PATH = `${bin}:${process.env.PATH ?? ""}`;
  env.SHIM_LOG = log;
  env.SHIM_FIXTURES = fixtures;
  env.SHIM_ROOT = checkout;
  env.SHIM_HEAD = FULL_SHA;
  env.SHIM_BRANCH = stage.branch;

  const done = spawnSync("npx", ["--yes", "tsx", fileURLToPath(import.meta.url), ...(options.keyboardArgument ? [keyboard] : []), ...args], {
    cwd: checkout,
    encoding: "utf8",
    env,
  });
  const calls = existsSync(log) ? readFileSync(log, "utf8").split("\n").filter((line) => line !== "") : [];
  return { status: done.status, stderr: done.stderr ?? "", calls, firmware: join(checkout, firmwareDir(keyboard)), base };
}

/** The `gh run list` call of one run, or a failure that names every call. */
function runListCall(result: ToolRun): string {
  const call = result.calls.find((line) => line.startsWith("gh run list "));
  assert.ok(call !== undefined, `the tool lists the runs. Calls: ${result.calls.join(" / ")}`);
  return call;
}

/** Remove the temporary directory of one run of `runTool`. */
function dropToolRun(result: ToolRun): void {
  rmSync(result.base, { recursive: true, force: true });
}

/** Judge a run for the Sofle, which most of the cases below use. */
function judgeSofle(facts: RunFacts): Verdict {
  return judge(facts, SOFLE);
}

/** Search for the Sofle, which most of the cases below use. */
function searchSofle(runs: readonly Run[], look: (run: Run) => RunFacts): Search {
  return search(runs, look, SOFLE);
}

function selfTest(): void {
  // --- judge ---------------------------------------------------------------
  assert.equal(judgeSofle({ jobs: GREEN_JOBS, artifacts: [artifact()] }), "usable", "a green build is usable");

  assert.equal(
    judgeSofle({
      jobs: [{ name: "Simplified Technical English", conclusion: "failure" }, ...GREEN_JOBS],
      artifacts: [artifact()],
    }),
    "usable",
    "a red prose check never hides good firmware",
  );

  assert.equal(
    judgeSofle({
      jobs: GREEN_JOBS.map((job) =>
        job.name === "build / Merge Output Artifacts" ? { ...job, conclusion: "failure" } : job,
      ),
      artifacts: [artifact()],
    }),
    "build not green",
    "a failed build job is not usable",
  );

  assert.equal(
    judgeSofle({
      jobs: GREEN_JOBS.map((job) =>
        job.name === "build / Merge Output Artifacts" ? { ...job, conclusion: null } : job,
      ),
      artifacts: [artifact()],
    }),
    "build still runs",
    "a build job that still runs is not usable",
  );

  assert.equal(
    judgeSofle({
      jobs: [
        { name: "build / Fetch Build Keyboards", conclusion: "success" },
        { name: "build / Build (nice_nano_v2, settings_reset)", conclusion: "failure" },
        { name: "build / Merge Output Artifacts", conclusion: null },
      ],
      artifacts: [artifact()],
    }),
    "build not green",
    "a failed build job outranks a build job that still runs",
  );

  // On ZMK `main`, the board in the name of each build job holds `//`. Only
  // the prefix makes a build job, so the rest of the name must never matter.
  assert.equal(
    judgeSofle({ jobs: MAIN_GREEN_JOBS, artifacts: [artifact()] }),
    "usable",
    "a green build of ZMK main is usable",
  );
  assert.equal(
    judgeSofle({
      jobs: MAIN_GREEN_JOBS.map((job) => (job.name === MAIN_LEFT_JOB ? { ...job, conclusion: "failure" } : job)),
      artifacts: [artifact()],
    }),
    "build not green",
    "a failed board job of ZMK main is a build job, though its board holds //",
  );

  assert.equal(
    judgeSofle({ jobs: [{ name: "Keymap art", conclusion: "success" }], artifacts: [artifact()] }),
    "no build job",
    "a run without a build job is not usable",
  );

  assert.equal(
    judgeSofle({ jobs: GREEN_JOBS, artifacts: [artifact({ name: "keymap-art" })] }),
    "no firmware artifact",
    "another artifact is not the firmware",
  );

  assert.equal(
    judgeSofle({ jobs: GREEN_JOBS, artifacts: [] }),
    "no firmware artifact",
    "a run with no artifact is not usable",
  );

  assert.equal(
    judgeSofle({ jobs: GREEN_JOBS, artifacts: [artifact({ expired: true })] }),
    "firmware artifact expired",
    "an expired artifact is not usable",
  );

  // --- judgeEvent ----------------------------------------------------------
  assert.equal(judgeEvent("push"), null, "a push run goes on to the job check");
  assert.equal(judgeEvent("workflow_dispatch"), null, "a manual run goes on to the job check");
  assert.equal(judgeEvent("pull_request"), "built from a merge commit", "a pull_request run builds a merge commit");
  assert.equal(judgeEvent(""), "unknown event", "an empty event is unknown");
  assert.equal(judgeEvent("schedule"), "unknown event", "an event that the script does not know is unknown");

  // --- search --------------------------------------------------------------
  const newest = run(3, "2026-08-18T00:02:19Z");
  const middle = run(2, "2026-08-17T23:24:12Z", OTHER_SHA);
  const oldest = run(1, "2026-08-17T22:00:00Z");

  const facts = new Map<number, RunFacts>([
    [3, { jobs: GREEN_JOBS, artifacts: [artifact({ expired: true })] }],
    [2, { jobs: GREEN_JOBS, artifacts: [artifact()] }],
    [1, { jobs: GREEN_JOBS, artifacts: [artifact()] }],
  ]);
  const look = (candidate: Run): RunFacts => {
    const found = facts.get(candidate.databaseId);
    if (found === undefined) throw new Error(`no facts for run ${candidate.databaseId}`);
    return found;
  };

  const picked = searchSofle([oldest, newest, middle], look);
  assert.ok(picked.choice !== null, "a usable run is found");
  assert.equal(picked.choice.run.databaseId, 2, "the newest usable run wins, whatever the input order");
  assert.equal(picked.choice.artifact.name, FIRMWARE_ARTIFACT, "the firmware artifact comes back");
  assert.deepEqual(
    picked.skipped.map((skip) => [skip.run.databaseId, skip.verdict]),
    [[3, "firmware artifact expired"]],
    "every run above the winner is named, with its reason",
  );

  const twoArtifacts = searchSofle([newest], () => ({
    jobs: GREEN_JOBS,
    artifacts: [artifact({ id: 1, name: "keymap-art" }), artifact()],
  }));
  assert.ok(twoArtifacts.choice !== null, "another artifact beside the firmware is fine");
  assert.equal(twoArtifacts.choice.artifact.id, 11072116787, "the firmware artifact is the one taken");

  const tie = searchSofle([run(10, "2026-08-18T00:02:19Z"), run(11, "2026-08-18T00:02:19Z")], () => ({
    jobs: GREEN_JOBS,
    artifacts: [artifact()],
  }));
  assert.ok(tie.choice !== null, "a tie still gives a run");
  assert.equal(tie.choice.run.databaseId, 11, "the higher run id breaks a tie on the timestamp");

  const none = searchSofle([newest, middle], () => ({ jobs: GREEN_JOBS, artifacts: [] }));
  assert.equal(none.choice, null, "no usable run gives no choice");
  assert.deepEqual(
    none.skipped.map((skip) => [skip.run.databaseId, skip.verdict]),
    [
      [3, "no firmware artifact"],
      [2, "no firmware artifact"],
    ],
    "a search that finds nothing still gives the reason for every run it read",
  );

  const empty = searchSofle([], () => ({ jobs: [], artifacts: [] }));
  assert.equal(empty.choice, null, "an empty list gives no choice");
  assert.deepEqual(empty.skipped, [], "an empty list gives no reason");

  // A pull_request run is newer than the push run of the same commit, and it
  // builds a merge commit. The push run builds the commit itself, so it wins.
  const pushRun = run(37030817726, "2026-10-02T15:59:23Z", FULL_SHA, "push");
  const pullRun = run(37030821965, "2026-10-02T15:59:25Z", FULL_SHA, "pull_request");
  const looked: number[] = [];
  const merged = searchSofle([pullRun, pushRun], (candidate) => {
    looked.push(candidate.databaseId);
    return { jobs: GREEN_JOBS, artifacts: [artifact()] };
  });
  assert.ok(merged.choice !== null, "the push run is found");
  assert.equal(merged.choice.run.databaseId, 37030817726, "the push run wins over a newer pull_request run");
  assert.deepEqual(
    merged.skipped.map((skip) => [skip.run.databaseId, skip.verdict]),
    [[37030821965, "built from a merge commit"]],
    "the pull_request run is named, with its reason",
  );
  assert.ok(!looked.includes(37030821965), "the tool reads no job and no artifact of a pull_request run");

  const dispatched = searchSofle([run(20, "2026-10-02T15:59:23Z", FULL_SHA, "workflow_dispatch")], () => ({
    jobs: GREEN_JOBS,
    artifacts: [artifact()],
  }));
  assert.ok(dispatched.choice !== null, "a workflow_dispatch run is usable");

  const scheduled = searchSofle([run(21, "2026-10-02T15:59:23Z", FULL_SHA, "schedule")], () => ({
    jobs: GREEN_JOBS,
    artifacts: [artifact()],
  }));
  assert.equal(scheduled.choice, null, "a run of an unknown event gives no choice");
  assert.deepEqual(
    scheduled.skipped.map((skip) => [skip.run.databaseId, skip.verdict]),
    [[21, "unknown event"]],
    "a run of an unknown event is named, with its reason",
  );

  // --- refuseTruncation ----------------------------------------------------
  refuseTruncation("jobs", 8, 8);
  refuseTruncation("artifacts", 0, 0);
  assert.throws(() => refuseTruncation("jobs", 120, 100), /jobs/, "a short page of jobs fires");
  assert.throws(() => refuseTruncation("jobs", 120, 100), /120/, "the message names the whole count");
  assert.throws(() => refuseTruncation("jobs", 120, 100), /100/, "the message names the count that arrived");
  assert.throws(() => refuseTruncation("artifacts", 31, 30), /artifacts/, "a short page of artifacts fires");
  assert.throws(
    () => refuseTruncation("jobs", undefined as unknown as number, 100),
    /count/,
    "an answer without a count fires",
  );
  assert.throws(
    () => refuseTruncation("jobs", null as unknown as number, 100),
    /count/,
    "an answer with a null count fires",
  );

  // --- shieldOf and mapFirmware --------------------------------------------
  assert.equal(shieldOf(LEFT_FILE), "sofle_left", "a shield ends at the first hyphen");
  assert.equal(shieldOf(VENDOR_LEFT_FILE), "sofle_left", "a shield ends at the first space");
  assert.equal(shieldOf(RIGHT_FILE), "sofle_right", "the right half keeps its own name");
  assert.equal(shieldOf(RESET_FILE), "settings_reset", "a shield ends at the first hyphen");

  assert.deepEqual(
    mapFirmware(REAL_FILES, SOFLE),
    { sofle_left: LEFT_FILE, sofle_right: RIGHT_FILE, settings_reset: RESET_FILE },
    "the three real names map onto the three short names",
  );
  assert.deepEqual(
    mapFirmware([RESET_FILE, LEFT_FILE, RIGHT_FILE], SOFLE),
    { sofle_left: LEFT_FILE, sofle_right: RIGHT_FILE, settings_reset: RESET_FILE },
    "the order of the archive does not matter",
  );

  assert.throws(() => mapFirmware([LEFT_FILE, RIGHT_FILE], SOFLE), /settings_reset/, "a missing file fires");
  assert.throws(() => mapFirmware([], SOFLE), /sofle_left/, "an empty archive fires");
  assert.throws(
    () => mapFirmware([...REAL_FILES, "sofle_top-nice_nano_v2-zmk.uf2"], SOFLE),
    /sofle_top/,
    "an unknown shield fires, and the message names it",
  );
  assert.throws(
    () => mapFirmware([...REAL_FILES, VENDOR_LEFT_FILE], SOFLE),
    /sofle_left/,
    "two files that claim one name fire",
  );
  assert.throws(
    () => mapFirmware([...REAL_FILES, "sofle_left.hex"], SOFLE),
    /sofle_left\.hex/,
    "a file that is not a uf2 fires",
  );

  // The archive holds the files of both keyboards. Each keyboard takes its own
  // three files, and the other files stay where they are.
  assert.deepEqual(
    mapFirmware(V03_ARCHIVE, SOFLE),
    { sofle_left: LEFT_FILE, sofle_right: RIGHT_FILE, settings_reset: RESET_FILE },
    "the Sofle takes its three files from the archive of both keyboards",
  );
  assert.deepEqual(
    mapFirmware(V03_ARCHIVE, CORNE),
    { corne_left: CORNE_LEFT_FILE, corne_right: CORNE_RIGHT_FILE, settings_reset: RESET_FILE },
    "the Corne takes its three files from the archive of both keyboards",
  );
  assert.deepEqual(
    mapFirmware(MAIN_ARCHIVE, CORNE),
    { corne_left: MAIN_CORNE_LEFT_FILE, corne_right: MAIN_CORNE_RIGHT_FILE, settings_reset: MAIN_RESET_FILE },
    "the Corne files of ZMK main carry extra shields, and the first space ends the shield",
  );
  assert.deepEqual(
    mapFirmware([CORNE_LEFT_FILE, CORNE_RIGHT_FILE, RESET_FILE], CORNE),
    { corne_left: CORNE_LEFT_FILE, corne_right: CORNE_RIGHT_FILE, settings_reset: RESET_FILE },
    "an archive of the three files of one keyboard passes for that keyboard",
  );
  assert.deepEqual(
    mapFirmware(REAL_FILES, SOFLE),
    mapFirmware([...REAL_FILES, CORNE_LEFT_FILE], SOFLE),
    "a file of the other keyboard changes nothing",
  );
  assert.throws(
    () => mapFirmware([CORNE_LEFT_FILE, CORNE_RIGHT_FILE, RESET_FILE], SOFLE),
    /sofle_left/,
    "an archive with the files of the other keyboard alone fires for this keyboard",
  );
  assert.throws(
    () => mapFirmware([CORNE_LEFT_FILE, LEFT_FILE, RIGHT_FILE, RESET_FILE], CORNE),
    /corne_right/,
    "a missing right half of the Corne fires, though the Sofle files stand there",
  );
  assert.throws(
    () => mapFirmware([...V03_ARCHIVE, "pad_left-nice_nano_v2-zmk.uf2"], CORNE),
    /pad_left/,
    "a file of no keyboard fires, whichever keyboard asks",
  );
  assert.throws(
    () => mapFirmware([...V03_ARCHIVE, "corne_left nice_view-nice_nano_v2-zmk.uf2"], CORNE),
    /corne_left/,
    "two files that claim one name of the Corne fire",
  );

  // --- the names of each keyboard ------------------------------------------
  assert.deepEqual(KEYBOARDS, ["corne", "sofle"], "the script knows two keyboards");
  assert.deepEqual(
    firmwareNames(CORNE),
    ["corne_left", "corne_right", "settings_reset"],
    "the Corne writes three names",
  );
  assert.deepEqual(
    firmwareNames(SOFLE),
    ["sofle_left", "sofle_right", "settings_reset"],
    "the Sofle writes three names",
  );
  assert.deepEqual(
    [...ALL_FIRMWARE_NAMES].sort(),
    ["corne_left", "corne_right", "settings_reset", "sofle_left", "sofle_right"],
    "the names of all keyboards hold the settings reset once",
  );
  assert.equal(firmwareDir(CORNE), "firmware/corne", "the Corne files go under firmware/corne");
  assert.equal(firmwareDir(SOFLE), "firmware/sofle", "the Sofle files go under firmware/sofle");
  assert.equal(FIRMWARE_ROOT, "firmware", "the root of the firmware is firmware");

  // --- judge, for each keyboard --------------------------------------------
  // A build job that names a shield of the other keyboard does not count.
  const BOTH_JOBS: readonly Job[] = [
    { name: "build / Fetch Build Keyboards", conclusion: "success" },
    { name: "build / Build (nice_nano@2.0.0//zmk, corne_left nice_view_adapter nice_view, studio-rpc-usb-uart)", conclusion: "success" },
    { name: "build / Build (nice_nano@2.0.0//zmk, corne_right nice_view_adapter nice_view)", conclusion: "success" },
    { name: "build / Build (nice_nano@2.0.0//zmk, sofle_left)", conclusion: "success" },
    { name: "build / Build (nice_nano@2.0.0//zmk, sofle_right, studio-rpc-usb-uart)", conclusion: "success" },
    { name: "build / Build (nice_nano@2.0.0//zmk, settings_reset)", conclusion: "success" },
    { name: "build / Merge Output Artifacts", conclusion: "success" },
  ];
  const withJob = (name: string, conclusion: string | null): readonly Job[] =>
    BOTH_JOBS.map((job) => (job.name.includes(name) ? { ...job, conclusion } : job));
  const verdictOf = (jobs: readonly Job[], keyboard: Keyboard): Verdict =>
    judge({ jobs, artifacts: [artifact()] }, keyboard);

  for (const keyboard of KEYBOARDS) {
    assert.equal(verdictOf(BOTH_JOBS, keyboard), "usable", `a green run is usable for the ${keyboard}`);
    assert.equal(
      verdictOf(withJob("settings_reset", "failure"), keyboard),
      "build not green",
      `a red settings_reset job stops the ${keyboard}`,
    );
    assert.equal(
      verdictOf(withJob("Fetch Build Keyboards", "failure"), keyboard),
      "build not green",
      `a red fetch job stops the ${keyboard}`,
    );
    assert.equal(
      verdictOf(withJob("Merge Output Artifacts", "failure"), keyboard),
      "build not green",
      `a red merge job stops the ${keyboard}`,
    );
  }
  // The merge job needs every build, so a red build skips it and the run has no artifact.
  const redCorneJobs: readonly Job[] = BOTH_JOBS.map((job) => {
    if (job.name.includes("corne_left")) return { ...job, conclusion: "failure" };
    if (job.name.includes("Merge Output Artifacts")) return { ...job, conclusion: "skipped" };
    return job;
  });
  // A build still runs, so the merge job is not in the job list yet.
  const runningCorneJobs: readonly Job[] = BOTH_JOBS.filter((job) => !job.name.includes("Merge Output Artifacts")).map(
    (job) => (job.name.includes("corne_right") ? { ...job, conclusion: null } : job),
  );
  for (const keyboard of KEYBOARDS) {
    assert.equal(
      judge({ jobs: redCorneJobs, artifacts: [] }, keyboard),
      "build not green",
      `a red build of the Corne, with a skipped merge job, stops the ${keyboard}`,
    );
    assert.equal(
      judge({ jobs: runningCorneJobs, artifacts: [] }, keyboard),
      "build still runs",
      `a Corne build that still runs, with no merge job yet, holds the ${keyboard}`,
    );
  }
  assert.equal(
    verdictOf(withJob("corne_left", "failure"), CORNE),
    "build not green",
    "a red build of the Corne stops the Corne",
  );
  assert.equal(
    verdictOf(withJob("sofle_left", "failure"), SOFLE),
    "build not green",
    "a red build of the Sofle stops the Sofle",
  );
  assert.equal(
    verdictOf(withJob("corne_right", null), CORNE),
    "build still runs",
    "a Corne build that still runs holds the Corne",
  );

  // The shield ends at the first hyphen, so the board after it must never
  // matter. ZMK `main` writes `nice_nano@2.0.0__zmk` there.
  assert.deepEqual(
    mapFirmware(MAIN_FILES, SOFLE),
    { sofle_left: MAIN_LEFT_FILE, sofle_right: MAIN_RIGHT_FILE, settings_reset: MAIN_RESET_FILE },
    "the three names of a ZMK main build map onto the three short names",
  );

  // --- shortSha, dayOf, buildName ------------------------------------------
  assert.equal(shortSha(FULL_SHA), "6ff5669", "7 characters come back");
  assert.throws(() => shortSha("6ff566"), /6ff566/, "6 characters fire");
  assert.throws(() => shortSha("6FF5669A"), /6FF5669A/, "upper case fires");
  assert.throws(() => shortSha(""), /hash/, "an empty hash fires");

  assert.equal(dayOf("2026-08-18T00:05:28Z"), "2026-08-18", "the UTC day comes back");
  assert.throws(() => dayOf("2026-08-18"), /2026-08-18/, "a day with no time fires");
  assert.throws(() => dayOf("2026-08-18T00:05:28+02:00"), /\+02:00/, "a local time fires");
  assert.throws(() => dayOf(""), /timestamp/, "an empty timestamp fires");

  assert.equal(buildName("2026-08-18T00:05:28Z", FULL_SHA), "2026-08-18-6ff5669", "the directory name reads as one build");

  // --- headLine ------------------------------------------------------------
  const clean = headLine({ head: FULL_SHA, dirty: false }, FULL_SHA);
  assert.match(clean, /clean/, "a clean tree at the same commit says so");
  assert.doesNotMatch(clean, /not/, "a match never reads as a warning");

  const dirty = headLine({ head: FULL_SHA, dirty: true }, FULL_SHA);
  assert.match(dirty, /changes/, "a dirty tree at the same commit names the changes");

  const behind = headLine({ head: OTHER_SHA, dirty: false }, FULL_SHA);
  assert.match(behind, /8db1882/, "another commit is named, in short form");
  assert.match(behind, /not this firmware/, "another commit reads as a warning");

  const both = headLine({ head: OTHER_SHA, dirty: true }, FULL_SHA);
  assert.match(both, /8db1882/, "the two faults together still name the commit");
  assert.match(both, /changes/, "the two faults together still name the changes");

  // --- renderManifest ------------------------------------------------------
  const files: FileFact[] = [
    { name: "sofle_left", original: LEFT_FILE, bytes: 861184, sha256: "a".repeat(64) },
    { name: "sofle_right", original: RIGHT_FILE, bytes: 644096, sha256: "b".repeat(64) },
    { name: "settings_reset", original: RESET_FILE, bytes: 105472, sha256: "c".repeat(64) },
  ];
  const baseManifest: Manifest = {
    directory: "2026-08-18-6ff5669",
    repo: "timmattison/zmk-config-sofle",
    commit: FULL_SHA,
    subject: "feat: get the firmware",
    branch: "main",
    runId: 36655846388,
    runUrl: "https://github.com/timmattison/zmk-config-sofle/actions/runs/36655846388",
    builtAt: "2026-08-18T00:05:28Z",
    artifactId: 11072116787,
    files,
    head: "HEAD is this commit, and the working tree is clean",
  };
  const text = renderManifest(baseManifest);

  assert.match(text, /^# Firmware 2026-08-18-6ff5669/, "the manifest opens with the directory name");
  assert.ok(text.includes(FULL_SHA), "the manifest holds the whole hash, not the short form");
  assert.ok(text.includes("36655846388"), "the manifest holds the run");
  assert.ok(text.includes("2026-08-18T00:05:28Z"), "the manifest holds the build time");
  assert.ok(text.includes("feat: get the firmware"), "the manifest holds the commit subject");
  assert.ok(text.includes("working tree is clean"), "the manifest holds the state of the checkout");
  for (const file of files) {
    assert.ok(text.includes(`${file.name}.uf2`), `the manifest names ${file.name}.uf2`);
    assert.ok(text.includes(file.original), `the manifest keeps the ZMK name of ${file.name}`);
    assert.ok(text.includes(file.sha256), `the manifest holds the checksum of ${file.name}`);
    assert.ok(text.includes(FLASH_TARGET[file.name]), `the manifest says where ${file.name} goes`);
  }

  // The right half is the central half (timmattison/keyboards#15). It runs the
  // keymap and the trackpad listener, so most changes need the right file
  // alone, and the left file only a change that acts on the left half.
  assert.ok(
    text.includes("| `sofle_right.uf2` | The right half | 644096 |"),
    "the right file goes to the right half, for each change",
  );
  assert.ok(
    text.includes("| `sofle_left.uf2` | The left half, only for a change that acts on the left half | 861184 |"),
    "the left file goes to the left half, only for a change of the left half",
  );

  // The manifest stands beside the files at the moment of the flash, so it
  // carries the caution of the switch procedure in NOTES.md, which names no
  // single file, and the settings_reset caution. The manifest covers both files.
  assert.ok(text.includes("`NICENANO`"), "the manifest warns that both halves open one drive name");
  assert.ok(
    text.includes("CONNECT ONE HALF AT A TIME. FLASH EACH FILE TO ITS OWN HALF ONLY."),
    "the manifest tells to flash each file to its own half",
  );
  assert.doesNotMatch(text, /TO THE LEFT HALF ONLY/, "the manifest does not name one half for all files");
  assert.ok(
    text.includes("DO NOT FLASH `settings_reset.uf2` FOR A FIRMWARE CHANGE"),
    "the manifest warns against settings_reset",
  );
  assert.ok(text.includes("PAIR EACH COMPUTER AGAIN"), "the manifest says what settings_reset costs");
  assert.doesNotMatch(text, /MIRRORS/, "the manifest holds no caution of the Corne");

  // A pipe closes a cell of a Markdown table, so every value that this script
  // neither builds nor proves must carry an escape into the manifest.
  const pipedManifest: Manifest = {
    directory: "2026-08-18-6ff5669",
    repo: "timmattison/zmk-config-sofle",
    commit: FULL_SHA,
    subject: "fix: read a|b from the buffer",
    branch: "feature/a|b",
    runId: 36655846388,
    runUrl: "https://github.com/timmattison/zmk-config-sofle/actions/runs/36655846388",
    builtAt: "2026-08-18T00:05:28Z",
    artifactId: 11072116787,
    files: [{ name: "sofle_left", original: "sofle_left a|b-nice_nano_v2.uf2", bytes: 861184, sha256: "a".repeat(64) }],
    head: "HEAD is this commit, and the working tree is clean",
  };
  const pipedLines = renderManifest(pipedManifest).split("\n");

  assert.ok(
    pipedLines.includes("| Subject | fix: read a\\|b from the buffer |"),
    "a pipe in the commit subject stays inside the Subject cell",
  );
  assert.ok(
    pipedLines.includes("| Branch | `feature/a\\|b` |"),
    "a pipe in the branch name stays inside the Branch cell",
  );
  assert.ok(
    pipedLines.includes("| `sofle_left.uf2` | `sofle_left a\\|b-nice_nano_v2.uf2` |"),
    "a pipe in the ZMK file name stays inside its cell",
  );

  // --- parseManifest -------------------------------------------------------
  // Each function must read what the other writes.
  assert.deepEqual(parseManifest(renderManifest(baseManifest)), baseManifest, "a manifest makes the round trip");
  assert.deepEqual(parseManifest(renderManifest(pipedManifest)), pipedManifest, "a manifest with pipes makes the round trip");

  // A backslash before a pipe and a trailing backslash prove that the unescape is exact.
  const slashManifest: Manifest = { ...baseManifest, subject: "a\\|b and a\\" };
  assert.ok(
    slashManifest.subject.includes("\\|") && slashManifest.subject.endsWith("\\"),
    "the fixture holds a backslash before a pipe and a trailing backslash",
  );
  assert.deepEqual(
    parseManifest(renderManifest(slashManifest)),
    slashManifest,
    "a backslash before a pipe and a trailing backslash make the round trip",
  );

  // An older version wrote other text in the "Flash it to" cell and a caution about one half.
  const olderCommit = "0123456789abcdef0123456789abcdef01234567";
  const olderManifest = [
    "# Firmware 2026-08-01-0123456",
    "",
    "GitHub Actions built this firmware. `scripts/get-firmware.ts` wrote this",
    "file. Git tracks none of it.",
    "",
    "| Fact | Value |",
    "| --- | --- |",
    `| Commit | \`${olderCommit}\` |`,
    "| Subject | feat: an older build |",
    "| Branch | `main` |",
    "| Built | 2026-08-01T00:05:28Z |",
    "| Run | https://github.com/timmattison/zmk-config-sofle/actions/runs/1 |",
    "| Run id | 1 |",
    "| Artifact | `firmware`, id 2 |",
    "| Repository | timmattison/zmk-config-sofle |",
    "| The checkout at the download | HEAD is this commit, and the working tree is clean |",
    "",
    "## Flash these files",
    "",
    "CONNECT ONE HALF AT A TIME, AND FLASH `sofle_left.uf2` TO THE LEFT HALF ONLY.",
    "",
    "| File | Flash it to | Bytes | SHA-256 |",
    "| --- | --- | --- | --- |",
    `| \`sofle_left.uf2\` | The left half | 386048 | \`${"d".repeat(64)}\` |`,
    `| \`sofle_right.uf2\` | The right half, only for a change that acts on the right half | 300000 | \`${"e".repeat(64)}\` |`,
    "",
    "## The names that ZMK wrote",
    "",
    "| File | The name inside the artifact |",
    "| --- | --- |",
    `| \`sofle_left.uf2\` | \`${LEFT_FILE}\` |`,
    `| \`sofle_right.uf2\` | \`${RIGHT_FILE}\` |`,
    "",
  ].join("\n");
  const older = parseManifest(olderManifest);
  assert.equal(older.commit, olderCommit, "an older manifest gives its commit");
  assert.equal(older.subject, "feat: an older build", "an older manifest gives its subject");
  assert.deepEqual(
    older.files.map((file) => file.sha256),
    ["d".repeat(64), "e".repeat(64)],
    "an older manifest gives the checksum of each file",
  );

  // Each edit below must change the text, or the fixture no longer tests its fault.
  const goodText = renderManifest(baseManifest);
  const edit = (from: string, to: string): string => {
    const edited = goodText.replaceAll(from, to);
    assert.notEqual(edited, goodText, `the edit of ${from} changed the manifest`);
    return edited;
  };
  const dropLines = (prefix: string): string => {
    const lines = goodText.split("\n");
    const kept = lines.filter((line) => !line.startsWith(prefix));
    assert.notEqual(kept.length, lines.length, `a line starts with ${prefix}`);
    return kept.join("\n");
  };
  assert.throws(() => parseManifest(dropLines("| Commit | ")), /Commit/, "a manifest without a Commit row fails");
  assert.throws(
    () => parseManifest(edit(`\`${FULL_SHA}\``, `\`${FULL_SHA.slice(0, 7)}\``)),
    /commit/i,
    "a commit of 7 characters fails",
  );
  assert.throws(
    () => parseManifest(edit(`\`${"a".repeat(64)}\``, `\`${"a".repeat(63)}\``)),
    /sha256/,
    "a checksum of 63 characters fails",
  );
  assert.throws(() => parseManifest(""), /title/, "an empty text fails");
  assert.throws(
    () => parseManifest(dropLines("| `sofle_right.uf2` | `")),
    /sofle_right/,
    "a names table without the row of sofle_right fails",
  );
  assert.throws(
    () => parseManifest(edit("sofle_left.uf2", "sofle_middle.uf2")),
    /sofle_middle/,
    "a file name that is not a firmware name fails",
  );

  // --- scratchName ---------------------------------------------------------
  assert.ok(scratchName("x").includes(String(process.pid)), "a scratch name holds the process id");
  assert.notEqual(scratchName("x"), scratchName("x"), "two scratch names differ");

  // --- placeDirectory ------------------------------------------------------
  const root = tempRoot();
  try {
    const first = join(root, scratchName("scratch"));
    mkdirSync(first, { recursive: true });
    writeFileSync(join(first, "sofle_left.uf2"), "one");
    const target = join(root, "2026-08-18-6ff5669");
    placeDirectory(first, target);
    assert.equal(readFileSync(join(target, "sofle_left.uf2"), "utf8"), "one", "the files arrive");
    assert.ok(!existsSync(first), "the scratch directory is gone");

    writeFileSync(join(target, "stale.uf2"), "old");
    const second = join(root, scratchName("scratch"));
    mkdirSync(second, { recursive: true });
    writeFileSync(join(second, "sofle_left.uf2"), "two");
    placeDirectory(second, target);
    assert.equal(readFileSync(join(target, "sofle_left.uf2"), "utf8"), "two", "a second run replaces the first");
    assert.ok(!existsSync(join(target, "stale.uf2")), "nothing of the old directory survives");
    assert.deepEqual(
      readdirSync(root).filter((name) => name.startsWith(".")),
      [],
      "no scratch directory stays behind",
    );

    // A swap that fails in the middle must put the old directory back. The new
    // directory sits in a holder that this test makes read only, so the move
    // aside runs and the move in fails with EACCES. The firmware that already
    // stands there is the thing to keep.
    const holder = join(root, scratchName("holder"));
    mkdirSync(holder, { recursive: true });
    const doomed = join(holder, scratchName("scratch"));
    mkdirSync(doomed, { recursive: true });
    writeFileSync(join(doomed, "sofle_left.uf2"), "three");
    chmodSync(holder, 0o500);
    try {
      assert.throws(() => placeDirectory(doomed, target), /EACCES/, "a swap that cannot finish throws");
    } finally {
      chmodSync(holder, 0o700);
    }
    assert.ok(existsSync(target), "the failed swap puts the old directory back");
    assert.equal(
      readFileSync(join(target, "sofle_left.uf2"), "utf8"),
      "two",
      "the old firmware keeps every file it had",
    );
    assert.deepEqual(
      readdirSync(root).filter((name) => name.startsWith(".")),
      [],
      "the failed swap leaves no scratch directory behind",
    );

    // --- pointLatest -------------------------------------------------------
    mkdirSync(join(root, "2026-08-19-b000000"), { recursive: true });
    pointLatest(root, "2026-08-18-6ff5669");
    assert.equal(readlinkSync(join(root, LATEST_LINK)), "2026-08-18-6ff5669", "the link is relative");
    pointLatest(root, "2026-08-19-b000000");
    assert.equal(readlinkSync(join(root, LATEST_LINK)), "2026-08-19-b000000", "a second run swings the link");
    assert.ok(statSync(join(root, LATEST_LINK)).isDirectory(), "the link reaches a directory");

    // A rename that fails must take the scratch link with it. The rename is the
    // only step that can fail after the link exists, so the test locks the link
    // that stands at `latest` against removal, and leaves the directory
    // writable. `refuseForeignLatest` then passes, `symlinkSync` then runs, and
    // the rename alone fails with EPERM.
    //
    // The `uchg` flag of macOS gives that lock. Linux gives it to the root user
    // alone, and only on some file systems, so this test runs on macOS alone.
    if (process.platform === "darwin") {
      const lock = spawnSync("chflags", ["-h", "uchg", join(root, LATEST_LINK)]);
      assert.equal(lock.status, 0, "the test can lock the link against a rename");
      try {
        assert.throws(
          () => pointLatest(root, "2026-08-18-6ff5669"),
          /EPERM/,
          "a rename that cannot run throws",
        );
        assert.equal(
          readlinkSync(join(root, LATEST_LINK)),
          "2026-08-19-b000000",
          "the failed run keeps the link that stood there",
        );
        assert.deepEqual(
          readdirSync(root).filter((name) => name.startsWith(".")),
          [],
          "the failed run takes its scratch link away",
        );
      } finally {
        spawnSync("chflags", ["-h", "nouchg", join(root, LATEST_LINK)]);
      }
    } else {
      // A silent skip reads as coverage that this run does not have. The line
      // names the test that stayed behind, and it names the machine that runs
      // it, so a person who reads a log of GitHub Actions sees a gap that the
      // author chose.
      console.log(
        `self-test: this platform is ${process.platform}, so the pointLatest rollback test stayed behind. ` +
          `It locks a link with the uchg flag of macOS, and a run of this self-test on macOS covers it.`,
      );
    }

    refuseForeignLatest(root);

    rmSync(join(root, LATEST_LINK), { force: true });
    refuseForeignLatest(root);

    mkdirSync(join(root, LATEST_LINK), { recursive: true });
    writeFileSync(join(root, LATEST_LINK, "sofle_left.uf2"), "somebody made this by hand");
    assert.throws(
      () => refuseForeignLatest(root),
      /is not a link/,
      "the guard fires on a real directory, before any download runs",
    );
    assert.throws(
      () => pointLatest(root, "2026-08-19-b000000"),
      /is not a link/,
      "a real directory named latest fires, and the message says why",
    );
    assert.ok(
      existsSync(join(root, LATEST_LINK, "sofle_left.uf2")),
      "the refused run keeps the directory that stood there",
    );
    assert.deepEqual(
      readdirSync(root).filter((name) => name.startsWith(".")),
      [],
      "the refused run leaves no scratch link behind",
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }

  // --- parseArgs -----------------------------------------------------------
  assert.deepEqual(
    parseArgs(["sofle"]),
    { kind: "get", keyboard: "sofle", branch: null },
    "a keyboard with no option reads the checkout",
  );
  assert.deepEqual(
    parseArgs(["corne"]),
    { kind: "get", keyboard: "corne", branch: null },
    "the Corne is a keyboard",
  );
  assert.deepEqual(
    parseArgs(["sofle", "--branch", "x"]),
    { kind: "get", keyboard: "sofle", branch: "x" },
    "--branch names one",
  );
  assert.deepEqual(
    parseArgs(["--branch", "x", "corne"]),
    { kind: "get", keyboard: "corne", branch: "x" },
    "the keyboard can follow the option",
  );
  assert.deepEqual(parseArgs(["--self-test"]), { kind: "self-test" }, "--self-test runs the tests");

  // The keyboard is required. A run that guesses one flashes the wrong board.
  assert.throws(() => parseArgs([]), /keyboard/, "no keyboard fires");
  assert.throws(() => parseArgs(["--branch", "x"]), /keyboard/, "a branch with no keyboard fires");
  assert.throws(() => parseArgs(["pad"]), /pad/, "an unknown keyboard fires, and the message names it");
  assert.throws(() => parseArgs(["Sofle"]), /Sofle/, "a keyboard name is exact");
  assert.throws(() => parseArgs(["sofle", "corne"]), /twice|one keyboard/, "two keyboards fire");
  assert.throws(() => parseArgs(["sofle", "sofle"]), /twice|one keyboard/, "a keyboard twice fires");
  assert.throws(() => parseArgs(["sofle", "--self-test"]), /--self-test.*alone/, "--self-test with a keyboard fires");

  // An argument that the script cannot read stops the run. A run that skips it
  // gets the firmware of a branch that nobody asked for.
  assert.throws(() => parseArgs(["sofle", "--branch"]), /--branch.*no value/, "--branch with nothing after it fires");
  assert.throws(() => parseArgs(["sofle", "--branch", ""]), /--branch.*no value/, "an empty branch name fires");
  assert.throws(
    () => parseArgs(["sofle", "--branch", "--self-test"]),
    /--branch.*no value/,
    "an option after --branch is not a branch name",
  );
  assert.throws(
    () => parseArgs(["sofle", "--branch", "a", "--branch", "b"]),
    /--branch.*twice/,
    "--branch twice fires, and no branch wins in silence",
  );
  assert.throws(
    () => parseArgs(["--self-test", "--branch", "a"]),
    /--self-test.*alone/,
    "--self-test with another option fires",
  );
  assert.throws(() => parseArgs(["sofle", "issue-7"]), /issue-7/, "a word that is no keyboard fires");
  assert.throws(() => parseArgs(["sofle", "--brnach", "a"]), /--brnach/, "a misspelled option fires");

  // --- a whole run, with a shim git and a shim gh -------------------------
  // The branch decides which firmware arrives. The shim git stands on main
  // here, so a pass proves that the option wins over the checkout.
  const named = runTool(SOFLE, ["--branch", "issue-7"], { branch: "main" });
  try {
    assert.equal(named.status, 0, `a run with --branch gets the firmware: ${named.stderr.trim()}`);
    assert.match(runListCall(named), / --branch issue-7 /, "the branch of the option reaches gh run list");
    const build = join(named.firmware, STAGED_BUILD);
    assert.equal(readFileSync(join(build, "sofle_left.uf2"), "utf8"), "sofle_left", "the left file arrives");
    assert.equal(readFileSync(join(build, "sofle_right.uf2"), "utf8"), "sofle_right", "the right file arrives");
    assert.equal(readFileSync(join(build, "settings_reset.uf2"), "utf8"), "settings_reset", "the reset file arrives");
    assert.deepEqual(
      readdirSync(build).sort(),
      [MANIFEST_FILE, "settings_reset.uf2", "sofle_left.uf2", "sofle_right.uf2"],
      "the Sofle directory holds its three files and the manifest, and no file of the Corne",
    );
    assert.ok(named.firmware.endsWith(join("firmware", "sofle")), "the build lands under firmware/sofle");
    assert.ok(existsSync(join(build, MANIFEST_FILE)), "the manifest stands beside the files");
    assert.equal(readlinkSync(join(named.firmware, LATEST_LINK)), STAGED_BUILD, "latest points at the build");
  } finally {
    dropToolRun(named);
  }

  // With no option, the checkout decides. A person runs the tool in the
  // worktree of the work to flash, and that work is not on main until it merges.
  const current = runTool(SOFLE, [], { branch: "issue-7" });
  try {
    assert.equal(current.status, 0, `a run with no option gets the firmware: ${current.stderr.trim()}`);
    assert.match(runListCall(current), / --branch issue-7 /, "the branch of the checkout reaches gh run list");
  } finally {
    dropToolRun(current);
  }

  // A build of ZMK `main` has other file names and other job names. The same
  // three short files must arrive, and the manifest must keep each ZMK name.
  const zmkMain = runTool(SOFLE, [], { branch: "zmk-main", build: MAIN_BUILD });
  try {
    assert.equal(zmkMain.status, 0, `a run gets a build of ZMK main: ${zmkMain.stderr.trim()}`);
    const build = join(zmkMain.firmware, STAGED_BUILD);
    assert.equal(readFileSync(join(build, "sofle_left.uf2"), "utf8"), "sofle_left", "the left file of ZMK main arrives");
    assert.equal(readFileSync(join(build, "sofle_right.uf2"), "utf8"), "sofle_right", "the right file of ZMK main arrives");
    assert.equal(
      readFileSync(join(build, "settings_reset.uf2"), "utf8"),
      "settings_reset",
      "the reset file of ZMK main arrives",
    );
    const manifest = readFileSync(join(build, MANIFEST_FILE), "utf8");
    for (const [name, original] of [
      ["sofle_left", MAIN_LEFT_FILE],
      ["sofle_right", MAIN_RIGHT_FILE],
      ["settings_reset", MAIN_RESET_FILE],
    ]) {
      assert.ok(
        manifest.includes(`| \`${name}.uf2\` | \`${original}\` |`),
        `the manifest keeps ${original}, the name that ZMK main wrote`,
      );
    }
  } finally {
    dropToolRun(zmkMain);
  }

  // A run with a Corne build that still runs is not ready. The reason is the build, not the artifact.
  const corneRunning = runTool(CORNE, [], { branch: "zmk-main", build: MAIN_CORNE_RUNNING_BUILD });
  try {
    assert.equal(corneRunning.status, 2, `a Corne build that still runs gives exit status 2: ${corneRunning.stderr.trim()}`);
    assert.match(
      corneRunning.stderr,
      /build still runs/,
      `the reason names the Corne build that still runs: ${corneRunning.stderr.trim()}`,
    );
    assert.doesNotMatch(
      corneRunning.stderr,
      /no firmware artifact/,
      "the search judges the run as a run of the Corne, not of the Sofle",
    );
  } finally {
    dropToolRun(corneRunning);
  }

  // The same archive gives the files of the Corne when the command names the Corne.
  const corne = runTool(CORNE, [], { branch: "zmk-main", build: MAIN_BUILD });
  try {
    assert.equal(corne.status, 0, `a run gets the Corne from the archive of both keyboards: ${corne.stderr.trim()}`);
    assert.ok(corne.firmware.endsWith(join("firmware", "corne")), "the build lands under firmware/corne");
    const build = join(corne.firmware, STAGED_BUILD);
    assert.deepEqual(
      readdirSync(build).sort(),
      [MANIFEST_FILE, "corne_left.uf2", "corne_right.uf2", "settings_reset.uf2"],
      "the Corne directory holds its three files and the manifest, and no file of the Sofle",
    );
    assert.equal(readFileSync(join(build, "corne_left.uf2"), "utf8"), "corne_left", "the left file of the Corne arrives");
    const manifest = readFileSync(join(build, MANIFEST_FILE), "utf8");
    assert.ok(
      manifest.includes(`| \`corne_left.uf2\` | \`${MAIN_CORNE_LEFT_FILE}\` |`),
      "the manifest keeps the name that ZMK main wrote for the left half of the Corne",
    );
    assert.equal(readlinkSync(join(corne.firmware, LATEST_LINK)), STAGED_BUILD, "latest points at the build");
  } finally {
    dropToolRun(corne);
  }

  // The merge job needs every build. A red build of the Corne skips it, and the Sofle gets no download.
  const redCorne = runTool(SOFLE, [], {
    branch: "zmk-main",
    build: {
      jobs: MAIN_GREEN_JOBS.map((job) => {
        if (job.name.includes("corne_left")) return { ...job, conclusion: "failure" };
        if (job.name.includes("Merge Output Artifacts")) return { ...job, conclusion: "skipped" };
        return job;
      }),
      files: [],
      artifacts: false,
    },
  });
  try {
    assert.equal(redCorne.status, 2, `a red Corne build stops the Sofle: ${redCorne.stderr.trim()}`);
    assert.match(redCorne.stderr, /build not green/, `the reason is the red build: ${redCorne.stderr.trim()}`);
  } finally {
    dropToolRun(redCorne);
  }

  // A Corne build that still runs holds the Sofle. The reason is the build, not the artifact.
  const corneRunningForSofle = runTool(SOFLE, [], { branch: "zmk-main", build: MAIN_CORNE_RUNNING_BUILD });
  try {
    assert.equal(corneRunningForSofle.status, 2, `a Corne build that still runs holds the Sofle: ${corneRunningForSofle.stderr.trim()}`);
    assert.match(corneRunningForSofle.stderr, /build still runs/, `the reason is the build that runs: ${corneRunningForSofle.stderr.trim()}`);
    assert.doesNotMatch(corneRunningForSofle.stderr, /no firmware artifact/, "the reason is not the missing artifact");
  } finally {
    dropToolRun(corneRunningForSofle);
  }

  // An archive that lacks a file of the keyboard stops the run, and writes no directory.
  const noRight = runTool(CORNE, [], {
    branch: "zmk-main",
    build: { jobs: MAIN_GREEN_JOBS, files: MAIN_ARCHIVE.filter((file) => !file.startsWith("corne_right")) },
  });
  try {
    assert.equal(noRight.status, 2, "an archive with no right half of the Corne stops the run");
    assert.match(noRight.stderr, /corne_right/, "the message names the missing file");
    assert.ok(!existsSync(join(noRight.firmware, STAGED_BUILD)), "no build directory appears");
  } finally {
    dropToolRun(noRight);
  }

  // A pull request is open on the branch. Its run is newer than the push run
  // of the same commit, and it builds a merge commit. The push run must win.
  const withPull = runTool(SOFLE, ["--branch", "issue-7"], {
    branch: "main",
    runs: [
      run(37030817726, "2026-10-02T15:59:23Z", FULL_SHA, "push"),
      run(37030821965, "2026-10-02T15:59:25Z", FULL_SHA, "pull_request"),
    ],
  });
  try {
    assert.equal(withPull.status, 0, `a run with a pull request gets the firmware: ${withPull.stderr.trim()}`);
    const manifest = readFileSync(join(withPull.firmware, STAGED_BUILD, MANIFEST_FILE), "utf8");
    assert.ok(manifest.includes("| Run id | 37030817726 |"), "the manifest names the push run");
    assert.match(withPull.stderr, /37030821965[^\n]*built from a merge commit/, "the report names the pull_request run");
    assert.match(runListCall(withPull), / --json \S*\bevent\b/, "gh run list asks for the event of each run");
  } finally {
    dropToolRun(withPull);
  }

  // A detached HEAD names no branch. An empty name must never reach gh, which
  // reads it as no filter and gives the newest run of any branch.
  const detached = runTool(SOFLE, [], { branch: "" });
  try {
    assert.equal(detached.status, 2, "a detached HEAD with no option is a question the tool cannot answer");
    assert.match(detached.stderr, /--branch/, "the message names the option that answers it");
    assert.ok(
      !detached.calls.some((line) => line.startsWith("gh run ")),
      "the tool lists no run and downloads nothing",
    );
    assert.ok(!existsSync(detached.firmware), "no firmware directory appears");
  } finally {
    dropToolRun(detached);
  }

  // A branch with no run is the usual answer right after a push, or before the
  // first one. The message says what to do, not only what is missing.
  const unbuilt = runTool(SOFLE, ["--branch", "issue-7"], { branch: "main", runs: [] });
  try {
    assert.equal(unbuilt.status, 2, "a branch with no run gives no firmware");
    assert.match(unbuilt.stderr, /no run of build\.yml on issue-7/, "the message names the branch");
    assert.match(unbuilt.stderr, /Push the branch/, "the message says to push the branch");
    assert.match(unbuilt.stderr, /gh run watch/, "the message names the command that waits for the build");
  } finally {
    dropToolRun(unbuilt);
  }

  // A run with no keyboard stops with exit 2 and a usage line, and it calls neither git nor gh.
  const bare = runTool(SOFLE, [], { branch: "main" }, { keyboardArgument: false });
  try {
    assert.equal(bare.status, 2, "a run with no keyboard exits 2");
    assert.match(bare.stderr, /Usage: scripts\/get-firmware\.ts <corne\|sofle>/, "the message holds a usage line");
    assert.deepEqual(bare.calls, [], "a run with no keyboard calls neither git nor gh");
  } finally {
    dropToolRun(bare);
  }

  // --- the entry point -----------------------------------------------------
  // This file exports its parts, so another file can import them. An import
  // must give the parts and nothing more. It must never spend a download, and
  // it must never write into the firmware directory. The test proves this from
  // the outside, in a child process that a shim `git` and a shim `gh` hold away
  // from the network: a run of the tool stops at the first command and exits 2,
  // and a plain import exits 0.
  const entryRoot = tempRoot();
  try {
    const binDir = join(entryRoot, "bin");
    mkdirSync(binDir, { recursive: true });
    for (const tool of ["git", "gh"]) {
      const shim = join(binDir, tool);
      writeFileSync(shim, "#!/bin/sh\nexit 1\n");
      chmodSync(shim, 0o755);
    }

    const probe = join(entryRoot, "probe.ts");
    writeFileSync(
      probe,
      `import ${JSON.stringify(fileURLToPath(import.meta.url))};\nconsole.log("imported");\n`,
    );

    const done = spawnSync("npx", ["--yes", "tsx", probe], {
      encoding: "utf8",
      cwd: entryRoot,
      env: { ...process.env, PATH: `${binDir}:${process.env.PATH}` },
    });

    assert.equal(
      done.status,
      0,
      `an import of this file runs nothing of the tool: ${(done.stderr ?? "").trim()}`,
    );
    assert.ok(
      (done.stdout ?? "").includes("imported"),
      "the import reaches the end of the importing file",
    );
  } finally {
    rmSync(entryRoot, { recursive: true, force: true });
  }

  console.log("self-test: all assertions passed");
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

/** One line for a run that gave no firmware, and the reason. */
function rejectionLine(what: string, skip: Rejection): string {
  return `${what} ${skip.run.databaseId} (${shortSha(skip.run.headSha)}) gives no firmware: ${skip.verdict}`;
}

/**
 * Get the firmware, and print what arrived.
 *
 * @param keyboard The keyboard whose three files to take from the archive.
 * @param branchOption The branch of `--branch`, or null for the branch of the
 *   checkout.
 */
function getFirmware(keyboard: Keyboard, branchOption: string | null): void {
  const root = git(process.cwd(), ["rev-parse", "--show-toplevel"]);
  const firmwareRoot = join(root, firmwareDir(keyboard));
  refuseForeignLatest(firmwareRoot);

  const branch = branchOption ?? currentBranch(root);
  const repo = repoName(root);

  const runs = listRuns(root, branch);
  if (runs.length === 0) {
    throw new Error(
      `${repo} has no run of ${WORKFLOW_FILE} on ${branch}. ` +
        `Push the branch, wait for its build with \`gh run watch\`, and run this script again.`,
    );
  }

  const { choice, skipped } = search(runs, (candidate) => runFacts(root, repo, candidate.databaseId), keyboard);

  if (choice === null) {
    for (const skip of skipped) console.error(rejectionLine("run", skip));
    throw new Error(
      `none of the newest ${runs.length} runs of ${branch} holds firmware to download`,
    );
  }

  // Every run of this list is newer than the one that won, because the search
  // walks the runs from the newest one down. A build that still runs is the
  // common case, and this line is the warning that a newer firmware is coming.
  for (const skip of skipped) console.error(rejectionLine("newer run", skip));

  const dirName = buildName(choice.artifact.createdAt, choice.run.headSha);
  const scratch = join(firmwareRoot, scratchName(".download"));

  try {
    downloadArtifact(root, repo, choice.run.databaseId, scratch);
    const mapped = mapFirmware(readdirSync(scratch), keyboard);

    const files: readonly FileFact[] = firmwareNames(keyboard).map((name): FileFact => {
      const short = join(scratch, `${name}.uf2`);
      renameSync(join(scratch, mapped[name]), short);
      return { name, original: mapped[name], bytes: statSync(short).size, sha256: sha256(short) };
    });

    // The archive holds the files of the other keyboard too. This script does
    // not copy them, so the directory of the build holds one keyboard alone.
    const kept = new Set(files.map((file) => `${file.name}.uf2`));
    for (const entry of readdirSync(scratch)) {
      if (!kept.has(entry)) rmSync(join(scratch, entry), { recursive: true, force: true });
    }

    const runUrl = `https://github.com/${repo}/actions/runs/${choice.run.databaseId}`;
    const subject = commitSubject(root, repo, choice.run.headSha);
    const head = headLine(localState(root), choice.run.headSha);
    writeFileSync(
      join(scratch, MANIFEST_FILE),
      renderManifest({
        directory: dirName,
        repo,
        commit: choice.run.headSha,
        subject,
        branch: choice.run.headBranch,
        runId: choice.run.databaseId,
        runUrl,
        builtAt: choice.artifact.createdAt,
        artifactId: choice.artifact.id,
        files,
        head,
      }),
    );

    placeDirectory(scratch, join(firmwareRoot, dirName));
    pointLatest(firmwareRoot, dirName);

    console.log(`firmware ${dirName}`);
    console.log(`  commit  ${shortSha(choice.run.headSha)}  ${subject}`);
    console.log(`  built   ${choice.artifact.createdAt}`);
    console.log(`  run     ${runUrl}`);
    console.log(`  where   ${firmwareDir(keyboard)}/${dirName}, and ${firmwareDir(keyboard)}/${LATEST_LINK} points at it`);
    for (const file of files) {
      console.log(`  flash   ${file.name}.uf2  ${kib(file.bytes)}  ${FLASH_TARGET[file.name]}`);
    }
    console.log(`  local   ${head}`);
  } catch (error) {
    rmSync(scratch, { recursive: true, force: true });
    throw error;
  }
}

/** What the command line asks for. */
export type Command =
  | { readonly kind: "self-test" }
  | { readonly kind: "get"; readonly keyboard: Keyboard; readonly branch: string | null };

/** The option that names the branch whose firmware to get. */
export const BRANCH_OPTION = "--branch";

/** The option that runs the tests of this script. */
export const SELF_TEST_OPTION = "--self-test";

/** The line that tells a person how to run this script. */
export const USAGE =
  `Usage: scripts/get-firmware.ts <${KEYBOARDS.join("|")}> [${BRANCH_OPTION} NAME]` +
  ` or scripts/get-firmware.ts ${SELF_TEST_OPTION}`;

/** Tell whether a word is the name of a keyboard. */
function isKeyboard(value: string): value is Keyboard {
  return (KEYBOARDS as readonly string[]).includes(value);
}

/**
 * Read the command line.
 *
 * Each argument that this script cannot read stops the run. An empty branch
 * name is the worst of them: `gh run list` reads it as no filter, and it then
 * gives the newest run of any branch. A missing keyboard stops the run too,
 * because a script that picks a keyboard for the person flashes the wrong board.
 *
 * @param args The command line after the name of the script.
 * @returns The work that the command line asks for.
 * @throws If the keyboard is missing, unknown, or given twice, if an argument
 *   is not an option that this script reads, if `--branch` carries no value or
 *   stands twice, or if `--self-test` does not stand alone.
 */
export function parseArgs(args: readonly string[]): Command {
  if (args.length === 1 && args[0] === SELF_TEST_OPTION) return { kind: "self-test" };

  let keyboard: Keyboard | null = null;
  let branch: string | null = null;
  for (let index = 0; index < args.length; index++) {
    const arg = args[index];
    if (arg === SELF_TEST_OPTION) throw new Error(`${SELF_TEST_OPTION} must stand alone`);
    if (arg === BRANCH_OPTION) {
      if (branch !== null) throw new Error(`${BRANCH_OPTION} stands twice`);
      index += 1;
      const value = args[index];
      if (value === undefined || value === "" || value.startsWith("-")) {
        throw new Error(`${BRANCH_OPTION} carries no value. Give it the name of a branch.`);
      }
      branch = value;
    } else if (arg.startsWith("-")) {
      throw new Error(`unknown argument ${arg}.`);
    } else if (!isKeyboard(arg)) {
      throw new Error(`unknown keyboard ${arg}. The keyboards are ${KEYBOARDS.join(", ")}.`);
    } else {
      if (keyboard !== null) throw new Error(`the command names a keyboard twice, and it takes one keyboard`);
      keyboard = arg;
    }
  }
  if (keyboard === null) {
    throw new Error(`the command names no keyboard. Give one of ${KEYBOARDS.join(", ")}.`);
  }
  return { kind: "get", keyboard, branch };
}

function main(): void {
  let command: Command;
  try {
    command = parseArgs(process.argv.slice(2));
  } catch (error) {
    throw new Error(`${error instanceof Error ? error.message : String(error)}\n${USAGE}`);
  }
  if (command.kind === "self-test") {
    selfTest();
    return;
  }
  getFirmware(command.keyboard, command.branch);
}

/**
 * Tell whether this file is the program that the person ran.
 *
 * This file exports its parts, so another file can import them. An import must
 * pay nothing: no download, no new firmware directory, no swing of the `latest`
 * link. Only the run from the command line does that work, and this guard is
 * the line between the two.
 *
 * Both sides go through `realpathSync`, because this repository stands behind a
 * symbolic link. An unresolved comparison holds two names of one file apart,
 * and the tool then runs for nobody.
 *
 * @returns True when the command line named this file, and false in every other
 *   case, an unreadable path among them.
 */
function runsAsEntryPoint(): boolean {
  const invoked = process.argv[1];
  if (invoked === undefined) return false;
  try {
    return realpathSync(invoked) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (runsAsEntryPoint()) {
  try {
    main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    if (process.env.GET_FIRMWARE_STACK === "1" && error instanceof Error) {
      console.error(error.stack);
    }
    process.exitCode = 2;
  }
}
