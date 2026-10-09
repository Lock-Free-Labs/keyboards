#!/usr/bin/env -S npx tsx
/**
 * Get the newest green wireless Corne firmware, into a directory that names it.
 *
 * GitHub Actions builds this firmware. `NOTES.md` gave the download as one
 * line, "Download the artifacts from the workflow run", which is a browser, a
 * scroll, and a guess. The three files that come down carry the board name and
 * two spaces each, and nothing on the disk records the commit they came from.
 * A `.uf2` file in a downloads directory is a firmware of unknown age.
 *
 * This script answers the question that the file name cannot. It finds the
 * newest run of the default branch whose firmware is real, and it writes the
 * three files into `firmware/<date>-<short hash>/` with a `MANIFEST.md` beside
 * them. The directory name is the answer at a glance, and the manifest is the
 * proof.
 *
 * The run conclusion is not the test. `build.yml` runs three prose checks next
 * to the build, and a red prose check must never stop a firmware download. So
 * the script reads the `build /` jobs of each run, and it reads them alone.
 *
 * The script fails closed. An archive of other than the three known files stops
 * the run, because a silent rename is how the wrong half gets flashed.
 *
 * Usage:
 *   scripts/get-firmware.ts             Get the firmware.
 *   scripts/get-firmware.ts --self-test Run the tests for this script.
 *
 * The exit code is the answer, and each code means one thing:
 *   0  The firmware stands in `firmware/<date>-<short hash>/`.
 *   2  The script could not answer. No `gh`, no green run, an expired
 *      artifact, or an archive it does not understand.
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

/** The three files of one green build, under the names that this script writes. */
export const FIRMWARE_NAMES = ["corne_left", "corne_right", "settings_reset"] as const;

/** One of the three names above. */
export type FirmwareName = (typeof FIRMWARE_NAMES)[number];

/** Where each file goes. The manifest prints this table beside the files. */
export const FLASH_TARGET: Record<FirmwareName, string> = {
  corne_left: "The left half",
  corne_right: "The right half",
  settings_reset: "Either half, to erase the Bluetooth profiles and every Studio change",
};

/** The directory that holds every build, under the root of the repository. */
export const FIRMWARE_DIR = "firmware";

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
 */
export type Verdict =
  | "usable"
  | "no build job"
  | "build not green"
  | "build still runs"
  | "no firmware artifact"
  | "firmware artifact expired";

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
 * Judge one run by its build jobs and its artifacts.
 *
 * The conclusion of the run as a whole answers a different question. It goes
 * red when a prose check goes red, and prose has nothing to do with the
 * firmware that the build produced.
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
 * @param facts The jobs and the artifacts of one run.
 * @returns `usable` when the run holds firmware to download, or the reason.
 */
export function judge(facts: RunFacts): Verdict {
  const build = facts.jobs.filter((job) => job.name.startsWith(BUILD_JOB_PREFIX));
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

/**
 * Take the newest run that holds firmware.
 *
 * The sort is the script's own. GitHub gives the runs in order today, and an
 * order that arrives by luck is an order that changes without a word.
 *
 * `look` runs once for each candidate, newest first, and it stops at the
 * winner. So the common case reads one run, not thirty.
 *
 * @param runs The runs to consider, in any order.
 * @param look A function that gives the jobs and the artifacts of one run.
 * @returns The winner, or a null winner, and the reason for every run above it.
 */
export function search(runs: readonly Run[], look: (run: Run) => RunFacts): Search {
  const order = [...runs].sort((left, right) => {
    if (left.createdAt !== right.createdAt) return left.createdAt < right.createdAt ? 1 : -1;
    return right.databaseId - left.databaseId;
  });

  const skipped: Rejection[] = [];
  for (const candidate of order) {
    const facts = look(candidate);
    const verdict = judge(facts);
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
  return (FIRMWARE_NAMES as readonly string[]).includes(value);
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
export function mapFirmware(fileNames: readonly string[]): Record<FirmwareName, string> {
  const found = new Map<FirmwareName, string>();

  for (const fileName of fileNames) {
    if (!fileName.endsWith(".uf2")) {
      throw new Error(`the artifact holds ${fileName}, which is not a .uf2 file`);
    }
    const shield = shieldOf(fileName);
    if (!isFirmwareName(shield)) {
      throw new Error(
        `the artifact holds ${fileName}, and ${shield} is none of ${FIRMWARE_NAMES.join(", ")}`,
      );
    }
    const already = found.get(shield);
    if (already !== undefined) {
      throw new Error(`two files claim the name ${shield}: ${already} and ${fileName}`);
    }
    found.set(shield, fileName);
  }

  const mapped = {} as Record<FirmwareName, string>;
  for (const name of FIRMWARE_NAMES) {
    const original = found.get(name);
    if (original === undefined) throw new Error(`the artifact holds no ${name} file`);
    mapped[name] = original;
  }
  return mapped;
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
    `CAUTION: FLASH THE LEFT FILE TO THE LEFT HALF ONLY.`,
    `THE WRONG HALF MIRRORS ONE SIDE OF THE KEYBOARD.`,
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

/** How many runs of the default branch the script reads before it gives up. */
const RUN_LIMIT = 30;

/** How many jobs or artifacts of one run the script reads in one page. */
const PAGE_SIZE = 100;

/** The fields of a run that the choice needs. */
const RUN_FIELDS = "databaseId,headSha,headBranch,createdAt";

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

/** The repository, and the branch that carries the firmware to flash. */
interface RepoFacts {
  readonly repo: string;
  readonly branch: string;
}

/**
 * Ask GitHub which repository this is, and which branch is the default one.
 *
 * The branch comes from GitHub, not from a constant. This repository is on
 * `master` today, and a rename of the default branch must not turn this script
 * into a script that finds nothing.
 */
function repoFacts(root: string): RepoFacts {
  const view = ghJson<{ nameWithOwner: string; defaultBranchRef: { name: string } | null }>(root, [
    "repo",
    "view",
    "--json",
    "nameWithOwner,defaultBranchRef",
  ]);
  if (view.defaultBranchRef === null) throw new Error(`${view.nameWithOwner} has no default branch`);
  return { repo: view.nameWithOwner, branch: view.defaultBranchRef.name };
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

const LEFT_FILE = "corne_left nice_view_adapter nice_view-nice_nano@2.0.0__zmk-zmk.uf2";
const RIGHT_FILE = "corne_right nice_view_adapter nice_view-nice_nano@2.0.0__zmk-zmk.uf2";
const RESET_FILE = "settings_reset-nice_nano@2.0.0__zmk-zmk.uf2";
const REAL_FILES = [LEFT_FILE, RIGHT_FILE, RESET_FILE];

const FULL_SHA = "a201dcae8b3a8ba41122cbde790639e1159e7624";
const OTHER_SHA = "3da96cce2f53131813ae6599ef3b2edb073c614d";

function run(id: number, createdAt: string, sha = FULL_SHA): Run {
  return {
    databaseId: id,
    headSha: sha,
    headBranch: "master",
    createdAt,
  };
}

function artifact(over: Partial<Artifact> = {}): Artifact {
  return {
    id: 9305744863,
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
  { name: "build / Build (nice_nano@2.0.0//zmk, settings_reset)", conclusion: "success" },
  { name: "build / Merge Output Artifacts", conclusion: "success" },
];

function tempRoot(): string {
  return mkdtempSync(join(tmpdir(), scratchName("get-firmware-test") + "-"));
}

function selfTest(): void {
  // --- judge ---------------------------------------------------------------
  assert.equal(judge({ jobs: GREEN_JOBS, artifacts: [artifact()] }), "usable", "a green build is usable");

  assert.equal(
    judge({
      jobs: [{ name: "Simplified Technical English", conclusion: "failure" }, ...GREEN_JOBS],
      artifacts: [artifact()],
    }),
    "usable",
    "a red prose check never hides good firmware",
  );

  assert.equal(
    judge({
      jobs: GREEN_JOBS.map((job) =>
        job.name === "build / Merge Output Artifacts" ? { ...job, conclusion: "failure" } : job,
      ),
      artifacts: [artifact()],
    }),
    "build not green",
    "a failed build job is not usable",
  );

  assert.equal(
    judge({
      jobs: GREEN_JOBS.map((job) =>
        job.name === "build / Merge Output Artifacts" ? { ...job, conclusion: null } : job,
      ),
      artifacts: [artifact()],
    }),
    "build still runs",
    "a build job that still runs is not usable",
  );

  assert.equal(
    judge({
      jobs: [
        { name: "build / Fetch Build Keyboards", conclusion: "success" },
        { name: "build / Build (nice_nano@2.0.0//zmk, settings_reset)", conclusion: "failure" },
        { name: "build / Merge Output Artifacts", conclusion: null },
      ],
      artifacts: [artifact()],
    }),
    "build not green",
    "a failed build job outranks a build job that still runs",
  );

  assert.equal(
    judge({ jobs: [{ name: "Keymap art", conclusion: "success" }], artifacts: [artifact()] }),
    "no build job",
    "a run without a build job is not usable",
  );

  assert.equal(
    judge({ jobs: GREEN_JOBS, artifacts: [artifact({ name: "keymap-art" })] }),
    "no firmware artifact",
    "another artifact is not the firmware",
  );

  assert.equal(
    judge({ jobs: GREEN_JOBS, artifacts: [] }),
    "no firmware artifact",
    "a run with no artifact is not usable",
  );

  assert.equal(
    judge({ jobs: GREEN_JOBS, artifacts: [artifact({ expired: true })] }),
    "firmware artifact expired",
    "an expired artifact is not usable",
  );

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

  const picked = search([oldest, newest, middle], look);
  assert.ok(picked.choice !== null, "a usable run is found");
  assert.equal(picked.choice.run.databaseId, 2, "the newest usable run wins, whatever the input order");
  assert.equal(picked.choice.artifact.name, FIRMWARE_ARTIFACT, "the firmware artifact comes back");
  assert.deepEqual(
    picked.skipped.map((skip) => [skip.run.databaseId, skip.verdict]),
    [[3, "firmware artifact expired"]],
    "every run above the winner is named, with its reason",
  );

  const twoArtifacts = search([newest], () => ({
    jobs: GREEN_JOBS,
    artifacts: [artifact({ id: 1, name: "keymap-art" }), artifact()],
  }));
  assert.ok(twoArtifacts.choice !== null, "another artifact beside the firmware is fine");
  assert.equal(twoArtifacts.choice.artifact.id, 9305744863, "the firmware artifact is the one taken");

  const tie = search([run(10, "2026-08-18T00:02:19Z"), run(11, "2026-08-18T00:02:19Z")], () => ({
    jobs: GREEN_JOBS,
    artifacts: [artifact()],
  }));
  assert.ok(tie.choice !== null, "a tie still gives a run");
  assert.equal(tie.choice.run.databaseId, 11, "the higher run id breaks a tie on the timestamp");

  const none = search([newest, middle], () => ({ jobs: GREEN_JOBS, artifacts: [] }));
  assert.equal(none.choice, null, "no usable run gives no choice");
  assert.deepEqual(
    none.skipped.map((skip) => [skip.run.databaseId, skip.verdict]),
    [
      [3, "no firmware artifact"],
      [2, "no firmware artifact"],
    ],
    "a search that finds nothing still gives the reason for every run it read",
  );

  const empty = search([], () => ({ jobs: [], artifacts: [] }));
  assert.equal(empty.choice, null, "an empty list gives no choice");
  assert.deepEqual(empty.skipped, [], "an empty list gives no reason");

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
  assert.equal(shieldOf(LEFT_FILE), "corne_left", "a shield ends at the first space");
  assert.equal(shieldOf(RIGHT_FILE), "corne_right", "the right half keeps its own name");
  assert.equal(shieldOf(RESET_FILE), "settings_reset", "a shield ends at the first hyphen");

  assert.deepEqual(
    mapFirmware(REAL_FILES),
    { corne_left: LEFT_FILE, corne_right: RIGHT_FILE, settings_reset: RESET_FILE },
    "the three real names map onto the three short names",
  );
  assert.deepEqual(
    mapFirmware([RESET_FILE, LEFT_FILE, RIGHT_FILE]),
    { corne_left: LEFT_FILE, corne_right: RIGHT_FILE, settings_reset: RESET_FILE },
    "the order of the archive does not matter",
  );

  assert.throws(() => mapFirmware([LEFT_FILE, RIGHT_FILE]), /settings_reset/, "a missing file fires");
  assert.throws(() => mapFirmware([]), /corne_left/, "an empty archive fires");
  assert.throws(
    () => mapFirmware([...REAL_FILES, "corne_top nice_view-nice_nano@2.0.0__zmk-zmk.uf2"]),
    /corne_top/,
    "an unknown shield fires, and the message names it",
  );
  assert.throws(
    () => mapFirmware([...REAL_FILES, "corne_left other-nice_nano@2.0.0__zmk-zmk.uf2"]),
    /corne_left/,
    "two files that claim one name fire",
  );
  assert.throws(
    () => mapFirmware([...REAL_FILES, "corne_left.hex"]),
    /corne_left\.hex/,
    "a file that is not a uf2 fires",
  );

  // --- shortSha, dayOf, buildName ------------------------------------------
  assert.equal(shortSha(FULL_SHA), "a201dca", "7 characters come back");
  assert.throws(() => shortSha("a201dc"), /a201dc/, "6 characters fire");
  assert.throws(() => shortSha("A201DCAE"), /A201DCAE/, "upper case fires");
  assert.throws(() => shortSha(""), /hash/, "an empty hash fires");

  assert.equal(dayOf("2026-08-18T00:05:28Z"), "2026-08-18", "the UTC day comes back");
  assert.throws(() => dayOf("2026-08-18"), /2026-08-18/, "a day with no time fires");
  assert.throws(() => dayOf("2026-08-18T00:05:28+02:00"), /\+02:00/, "a local time fires");
  assert.throws(() => dayOf(""), /timestamp/, "an empty timestamp fires");

  assert.equal(buildName("2026-08-18T00:05:28Z", FULL_SHA), "2026-08-18-a201dca", "the directory name reads as one build");

  // --- headLine ------------------------------------------------------------
  const clean = headLine({ head: FULL_SHA, dirty: false }, FULL_SHA);
  assert.match(clean, /clean/, "a clean tree at the same commit says so");
  assert.doesNotMatch(clean, /not/, "a match never reads as a warning");

  const dirty = headLine({ head: FULL_SHA, dirty: true }, FULL_SHA);
  assert.match(dirty, /changes/, "a dirty tree at the same commit names the changes");

  const behind = headLine({ head: OTHER_SHA, dirty: false }, FULL_SHA);
  assert.match(behind, /3da96cc/, "another commit is named, in short form");
  assert.match(behind, /not this firmware/, "another commit reads as a warning");

  const both = headLine({ head: OTHER_SHA, dirty: true }, FULL_SHA);
  assert.match(both, /3da96cc/, "the two faults together still name the commit");
  assert.match(both, /changes/, "the two faults together still name the changes");

  // --- renderManifest ------------------------------------------------------
  const files: FileFact[] = [
    { name: "corne_left", original: LEFT_FILE, bytes: 861184, sha256: "a".repeat(64) },
    { name: "corne_right", original: RIGHT_FILE, bytes: 644096, sha256: "b".repeat(64) },
    { name: "settings_reset", original: RESET_FILE, bytes: 105472, sha256: "c".repeat(64) },
  ];
  const text = renderManifest({
    directory: "2026-08-18-a201dca",
    repo: "timmattison/zmk-config-corne",
    commit: FULL_SHA,
    subject: "feat: get the firmware",
    branch: "master",
    runId: 32082921331,
    runUrl: "https://github.com/timmattison/zmk-config-corne/actions/runs/32082921331",
    builtAt: "2026-08-18T00:05:28Z",
    artifactId: 9305744863,
    files,
    head: "HEAD is this commit, and the working tree is clean",
  });

  assert.match(text, /^# Firmware 2026-08-18-a201dca/, "the manifest opens with the directory name");
  assert.ok(text.includes(FULL_SHA), "the manifest holds the whole hash, not the short form");
  assert.ok(text.includes("32082921331"), "the manifest holds the run");
  assert.ok(text.includes("2026-08-18T00:05:28Z"), "the manifest holds the build time");
  assert.ok(text.includes("feat: get the firmware"), "the manifest holds the commit subject");
  assert.ok(text.includes("working tree is clean"), "the manifest holds the state of the checkout");
  for (const file of files) {
    assert.ok(text.includes(`${file.name}.uf2`), `the manifest names ${file.name}.uf2`);
    assert.ok(text.includes(file.original), `the manifest keeps the ZMK name of ${file.name}`);
    assert.ok(text.includes(file.sha256), `the manifest holds the checksum of ${file.name}`);
    assert.ok(text.includes(FLASH_TARGET[file.name]), `the manifest says where ${file.name} goes`);
  }

  // settings_reset erases the whole settings partition, so the Studio changes go too.
  const resetRow = text.split("\n").find((line) => line.startsWith("| `settings_reset.uf2` |")) ?? "";
  assert.match(resetRow, /every Studio change/, "the manifest says that settings_reset erases every Studio change");

  // A pipe closes a cell of a Markdown table, so every value that this script
  // neither builds nor proves must carry an escape into the manifest.
  const pipedLines = renderManifest({
    directory: "2026-08-18-a201dca",
    repo: "timmattison/zmk-config-corne",
    commit: FULL_SHA,
    subject: "fix: read a|b from the buffer",
    branch: "feature/a|b",
    runId: 32082921331,
    runUrl: "https://github.com/timmattison/zmk-config-corne/actions/runs/32082921331",
    builtAt: "2026-08-18T00:05:28Z",
    artifactId: 9305744863,
    files: [{ name: "corne_left", original: "corne_left a|b-nice_nano_v2.uf2", bytes: 861184, sha256: "a".repeat(64) }],
    head: "HEAD is this commit, and the working tree is clean",
  }).split("\n");

  assert.ok(
    pipedLines.includes("| Subject | fix: read a\\|b from the buffer |"),
    "a pipe in the commit subject stays inside the Subject cell",
  );
  assert.ok(
    pipedLines.includes("| Branch | `feature/a\\|b` |"),
    "a pipe in the branch name stays inside the Branch cell",
  );
  assert.ok(
    pipedLines.includes("| `corne_left.uf2` | `corne_left a\\|b-nice_nano_v2.uf2` |"),
    "a pipe in the ZMK file name stays inside its cell",
  );

  // --- scratchName ---------------------------------------------------------
  assert.ok(scratchName("x").includes(String(process.pid)), "a scratch name holds the process id");
  assert.notEqual(scratchName("x"), scratchName("x"), "two scratch names differ");

  // --- placeDirectory ------------------------------------------------------
  const root = tempRoot();
  try {
    const first = join(root, scratchName("scratch"));
    mkdirSync(first, { recursive: true });
    writeFileSync(join(first, "corne_left.uf2"), "one");
    const target = join(root, "2026-08-18-a201dca");
    placeDirectory(first, target);
    assert.equal(readFileSync(join(target, "corne_left.uf2"), "utf8"), "one", "the files arrive");
    assert.ok(!existsSync(first), "the scratch directory is gone");

    writeFileSync(join(target, "stale.uf2"), "old");
    const second = join(root, scratchName("scratch"));
    mkdirSync(second, { recursive: true });
    writeFileSync(join(second, "corne_left.uf2"), "two");
    placeDirectory(second, target);
    assert.equal(readFileSync(join(target, "corne_left.uf2"), "utf8"), "two", "a second run replaces the first");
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
    writeFileSync(join(doomed, "corne_left.uf2"), "three");
    chmodSync(holder, 0o500);
    try {
      assert.throws(() => placeDirectory(doomed, target), /EACCES/, "a swap that cannot finish throws");
    } finally {
      chmodSync(holder, 0o700);
    }
    assert.ok(existsSync(target), "the failed swap puts the old directory back");
    assert.equal(
      readFileSync(join(target, "corne_left.uf2"), "utf8"),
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
    pointLatest(root, "2026-08-18-a201dca");
    assert.equal(readlinkSync(join(root, LATEST_LINK)), "2026-08-18-a201dca", "the link is relative");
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
          () => pointLatest(root, "2026-08-18-a201dca"),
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
    writeFileSync(join(root, LATEST_LINK, "corne_left.uf2"), "somebody made this by hand");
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
      existsSync(join(root, LATEST_LINK, "corne_left.uf2")),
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

/** Get the firmware, and print what arrived. */
function getFirmware(): void {
  const root = git(process.cwd(), ["rev-parse", "--show-toplevel"]);
  const firmwareRoot = join(root, FIRMWARE_DIR);
  refuseForeignLatest(firmwareRoot);

  const { repo, branch } = repoFacts(root);

  const runs = listRuns(root, branch);
  if (runs.length === 0) {
    throw new Error(`${repo} has no run of ${WORKFLOW_FILE} on ${branch}`);
  }

  const { choice, skipped } = search(runs, (candidate) => runFacts(root, repo, candidate.databaseId));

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
    const mapped = mapFirmware(readdirSync(scratch));

    const files: readonly FileFact[] = FIRMWARE_NAMES.map((name) => {
      const short = join(scratch, `${name}.uf2`);
      renameSync(join(scratch, mapped[name]), short);
      return { name, original: mapped[name], bytes: statSync(short).size, sha256: sha256(short) };
    });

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
    console.log(`  where   ${FIRMWARE_DIR}/${dirName}, and ${FIRMWARE_DIR}/${LATEST_LINK} points at it`);
    for (const file of files) {
      console.log(`  flash   ${file.name}.uf2  ${kib(file.bytes)}  ${FLASH_TARGET[file.name]}`);
    }
    console.log(`  local   ${head}`);
  } catch (error) {
    rmSync(scratch, { recursive: true, force: true });
    throw error;
  }
}

function main(): void {
  const args = process.argv.slice(2);

  if (args[0] === "--self-test") {
    selfTest();
    return;
  }

  if (args.length > 0) {
    console.error(`unknown option ${args[0]}`);
    console.error("run the script with no option to get the firmware, or with --self-test");
    process.exitCode = 2;
    return;
  }

  getFirmware();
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
