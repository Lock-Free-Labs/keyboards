#!/usr/bin/env -S npx tsx
/**
 * Run the ZMK native_sim tests of the trackpad chain in Docker.
 *
 * The listener of the trackpad turns input events into mouse movement, scroll,
 * zoom, and swipes. Before this script, the only test was a flash of the
 * keyboard. A flash takes minutes, and a human must read the result. A bug in
 * the listener chain therefore had no fast test.
 *
 * ZMK has its own test system. It builds the real firmware code for the
 * `native_sim` board, which runs as a program on the host. A test case feeds
 * mock input events to the code and compares the log of the run with a saved
 * snapshot. Each test case of this repository includes
 * `config/tps43-listener.dtsi`, the same file that the left half uses. Thus a
 * test runs the real listener chain, not a copy of it.
 *
 * ZMK builds and runs these tests on Linux. This script runs them in the
 * Docker image that ZMK itself uses, so it works on a Mac. The west workspace
 * (ZMK, Zephyr, and the modules) lives in a Docker volume. The name of the
 * volume holds a hash of `config/west.yml`. The same manifest gives the same
 * volume, so each run shares the download. A new manifest gives a new volume.
 * Old volumes stay until you remove them. NOTES.md shows how.
 *
 * A test case is a directory under `tests/` that holds `native_sim.keymap`.
 * That is the rule of `app/run-test.sh` in ZMK. A run that finds no test case
 * fails. A run that tests nothing must never print a pass.
 *
 * Usage:
 *   scripts/firmware-test.ts                    Run every test case.
 *   scripts/firmware-test.ts tests/<name> ...   Run only the named cases.
 *   scripts/firmware-test.ts --accept [cases]   Write the new log over each
 *                                               snapshot. Use it only to write
 *                                               a new case.
 *   scripts/firmware-test.ts --self-test        Run the tests of this script.
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

/**
 * The Docker image that runs the tests.
 *
 * The file `.github/workflows/test.yml` of ZMK at the pinned commit 5b51501
 * runs its own tests in this image. The image has an arm64 variant, and the
 * Mac that builds this repository is arm64.
 */
const IMAGE = "zmkfirmware/zmk-build-arm:4.1";

/** The start of the name of the Docker volume that holds the west workspace. */
const VOLUME_PREFIX = "zmk-config-sofle-west-";

/** The number of hex digits of the manifest hash in the volume name. */
const VOLUME_HASH_LENGTH = 12;

/** The west manifest, relative to the root of the repository. */
const MANIFEST_PATH = "config/west.yml";

/** The directory of the test cases, relative to the root of the repository. */
const TESTS_DIR = "tests";

/** The file that makes a directory a test case. This name is a ZMK rule. */
const CASE_MARKER = "native_sim.keymap";

/** The mount point of the volume in the container. */
const WORKSPACE = "/ws";

/** The build directory in the container. It is private to each container. */
const BUILD_DIR = "/tmp/zmk-build";

/** The lock file that keeps two first runs from running `west update` together. */
const LOCK_FILE = `${WORKSPACE}/.west-lock`;

/** The file that marks a complete `west update`. */
const READY_FILE = `${WORKSPACE}/.west-ready`;

/** The file in each case that holds the expected log. This name is a ZMK rule. */
const SNAPSHOT_NAME = "keycode_events.snapshot";

/**
 * The message when the manifest is not in the container.
 *
 * Docker mounts `config/` from the checkout. If Docker does not share the path
 * of the checkout, the mount is empty. The text has no apostrophe, because the
 * container script also holds a single-quoted `bash -c` block.
 */
const MANIFEST_MISSING_MESSAGE =
  "config/west.yml is not in the container. Docker does not share the path of this checkout. " +
  "Add the path to the file sharing of Docker, or to the mounts of Colima.";

/** The number of log lines to print when a build fails. */
const FAILURE_TAIL_LINES = 100;

/** The name of the build log that run-test.sh writes in the build dir of a case. */
const BUILD_LOG_NAME = "build.log";

const FLAG_ACCEPT = "--accept";
const FLAG_SELF_TEST = "--self-test";

/** The parsed command line. */
export interface Options {
  readonly accept: boolean;
  readonly selfTest: boolean;
  readonly cases: readonly string[];
}

/**
 * Find the name of the Docker volume for one manifest.
 *
 * The name depends only on the bytes of the manifest. The same bytes give the
 * same name, so runs share the volume. Other bytes give another name.
 *
 * @param manifest The bytes of `config/west.yml`.
 * @returns The volume name, for example `zmk-config-sofle-west-0123456789ab`.
 */
export function volumeName(manifest: Buffer): string {
  const digest = createHash("sha256").update(manifest).digest("hex");
  return `${VOLUME_PREFIX}${digest.slice(0, VOLUME_HASH_LENGTH)}`;
}

/**
 * Parse the arguments of the command line.
 *
 * @param argv The arguments, without the program name.
 * @returns The options.
 * @throws If an argument starts with a dash and is not a known flag.
 */
export function parseArgs(argv: readonly string[]): Options {
  let accept = false;
  let selfTest = false;
  const cases: string[] = [];
  for (const arg of argv) {
    if (arg === FLAG_ACCEPT) accept = true;
    else if (arg === FLAG_SELF_TEST) selfTest = true;
    else if (arg.startsWith("-")) throw new Error(`unknown flag ${arg}`);
    else cases.push(arg);
  }
  return { accept, selfTest, cases };
}

/**
 * Find every test case under one directory.
 *
 * @param testsDir The absolute path of the `tests` directory.
 * @returns The names of the case directories, sorted.
 * @throws If the directory holds no case. A run of no test must fail, because
 *   it looks exactly like a run in which every test passed.
 */
export function discoverCases(testsDir: string): string[] {
  const found = existsSync(testsDir)
    ? readdirSync(testsDir)
        .filter((name) => existsSync(join(testsDir, name, CASE_MARKER)))
        .sort()
    : [];
  if (found.length === 0) {
    throw new Error(`no test case in ${testsDir}: a case is a directory that holds ${CASE_MARKER}`);
  }
  return found;
}

/**
 * Turn the names on the command line into the cases to run.
 *
 * A name can be `tests/<name>`, `<name>`, or a path with a trailing slash.
 * With no name, every case runs.
 *
 * @param testsDir The absolute path of the `tests` directory.
 * @param requested The names from the command line.
 * @returns The case names to run.
 * @throws If a named case does not hold the marker file, or if no case exists.
 */
export function selectCases(testsDir: string, requested: readonly string[]): string[] {
  const all = discoverCases(testsDir);
  if (requested.length === 0) return all;
  return requested.map((raw) => {
    const name = raw.replace(/\/+$/, "").replace(new RegExp(`^${TESTS_DIR}/`), "");
    if (!all.includes(name)) throw new Error(`${raw} is not a test case: it needs ${TESTS_DIR}/${name}/${CASE_MARKER}`);
    return name;
  });
}

/**
 * Check that the snapshot of one case holds at least one non-blank line.
 *
 * An empty snapshot matches an empty log. An early exit of the run gives an
 * empty log, thus a case with an empty snapshot tests nothing and still
 * passes. This check makes that case fail.
 *
 * @param snapshotPath The absolute path of `keycode_events.snapshot`.
 * @returns The text of the problem, or null if the snapshot has content.
 */
export function snapshotProblem(snapshotPath: string): string | null {
  const reason = !existsSync(snapshotPath)
    ? "is missing"
    : readFileSync(snapshotPath, "utf8").split("\n").every((line) => line.trim() === "")
      ? "has no non-blank line"
      : null;
  return reason === null
    ? null
    : `${snapshotPath} ${reason}: a case with no expected line tests nothing and must not pass`;
}

/**
 * Build the shell script that the container runs for one case.
 *
 * First it makes sure that the manifest is in the container. If Docker does not
 * share the path of the checkout, the mount of `config/` is empty. Without this
 * check, the run fails later with a west error that names no cause.
 * Then it makes sure that the workspace exists, under a lock. Then it runs
 * the test with the `run-test.sh` of ZMK. If the build fails, it prints the end
 * of the build log, because `--rm` discards the log with the container.
 *
 * @param caseName The name of the case directory under `tests/`.
 * @returns The script text for `bash -c`.
 */
export function containerScript(caseName: string): string {
  return [
    "set -u",
    `[ -f ${WORKSPACE}/${MANIFEST_PATH} ] || { echo "${MANIFEST_MISSING_MESSAGE}" >&2; exit 1; }`,
    `flock ${LOCK_FILE} bash -c '`,
    `  set -e; cd ${WORKSPACE}`,
    `  [ -d .west ] || west init -l ${WORKSPACE}/config`,
    `  [ -f ${READY_FILE} ] || { west update --fetch-opt=--filter=tree:0 && touch ${READY_FILE}; }`,
    `' || exit 1`,
    `cd ${WORKSPACE} && west zephyr-export > /dev/null || exit 1`,
    `ZMK_SRC_DIR=${WORKSPACE}/zmk/app ZMK_BUILD_DIR=${BUILD_DIR} ${WORKSPACE}/zmk/app/run-test.sh ${WORKSPACE}/${TESTS_DIR}/${caseName}`,
    "status=$?",
    `log=${BUILD_DIR}/${TESTS_DIR}/${caseName}/${BUILD_LOG_NAME}`,
    `if [ $status -ne 0 ] && [ ! -x "${BUILD_DIR}/${TESTS_DIR}/${caseName}/zephyr/zmk.exe" ] && [ -f "$log" ]; then echo "--- last ${FAILURE_TAIL_LINES} lines of the build log ---"; tail -n ${FAILURE_TAIL_LINES} "$log"; fi`,
    "exit $status",
  ].join("\n");
}

/**
 * Build the `docker run` arguments for one case.
 *
 * The call passes no host environment variable. It sets only the variables
 * that this function names. The repo `config/` mounts read-only. The `tests/`
 * directory mounts read-only, except with `accept`, which writes snapshots.
 *
 * @param root The absolute path of the repository root.
 * @param volume The name of the workspace volume.
 * @param caseName The name of the case directory under `tests/`.
 * @param accept True to write the new log over the snapshot.
 * @returns The arguments after `docker`.
 */
export function dockerArgs(root: string, volume: string, caseName: string, accept: boolean): string[] {
  const testsMode = accept ? "rw" : "ro";
  const args = [
    "run",
    "--rm",
    "-v", `${volume}:${WORKSPACE}`,
    "-v", `${join(root, "config")}:${WORKSPACE}/config:ro`,
    "-v", `${join(root, TESTS_DIR)}:${WORKSPACE}/${TESTS_DIR}:${testsMode}`,
  ];
  if (accept) args.push("-e", "ZMK_TESTS_AUTO_ACCEPT=1");
  args.push(IMAGE, "bash", "-c", containerScript(caseName));
  return args;
}

/**
 * Run one case in its own container.
 *
 * @param root The absolute path of the repository root.
 * @param volume The name of the workspace volume.
 * @param caseName The case to run.
 * @param accept True to write the new log over the snapshot.
 * @returns True if the case passed. A case fails if its snapshot has no
 *   non-blank line, before the run and after an accept run.
 */
function runCase(root: string, volume: string, caseName: string, accept: boolean): boolean {
  console.log(`== ${TESTS_DIR}/${caseName}`);
  const snapshotPath = join(root, TESTS_DIR, caseName, SNAPSHOT_NAME);
  if (!accept) {
    const problem = snapshotProblem(snapshotPath);
    if (problem !== null) {
      console.error(problem);
      console.log(`FAILED: ${TESTS_DIR}/${caseName}`);
      return false;
    }
  }
  const result = spawnSync("docker", dockerArgs(root, volume, caseName, accept), { stdio: "inherit" });
  if (result.error) throw result.error;
  let passed = result.status === 0;
  if (accept) {
    const problem = snapshotProblem(snapshotPath);
    if (problem !== null) {
      console.error(problem);
      passed = false;
    }
  }
  console.log(`${passed ? "PASS" : "FAILED"}: ${TESTS_DIR}/${caseName}`);
  return passed;
}

/**
 * Run the selected cases and print a summary.
 *
 * @param options The parsed command line.
 * @returns The exit code: 0 if every case passed, 1 if not.
 */
function runAll(options: Options): number {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  const cases = selectCases(join(root, TESTS_DIR), options.cases);
  const volume = volumeName(readFileSync(join(root, MANIFEST_PATH)));
  console.log(`workspace volume: ${volume}`);
  let failed = 0;
  for (const name of cases) {
    if (!runCase(root, volume, name, options.accept)) failed += 1;
  }
  console.log(`${cases.length - failed} of ${cases.length} cases passed`);
  return failed === 0 ? 0 : 1;
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

/**
 * Make a temporary directory whose name no other run can share.
 *
 * @returns The absolute path of a new, empty directory.
 */
function uniqueTempDir(): string {
  const base = join(tmpdir(), `firmware-test-${process.pid}-${process.hrtime.bigint()}`);
  mkdirSync(base, { recursive: true });
  return base;
}

/** Run the in-memory tests of the pure functions of this script. */
function selfTest(): void {
  // The volume name.
  const a = Buffer.from("manifest: one\n");
  const b = Buffer.from("manifest: two\n");
  assert.equal(volumeName(a), volumeName(Buffer.from(a)), "same bytes give the same name");
  assert.notEqual(volumeName(a), volumeName(b), "other bytes give another name");
  assert.match(volumeName(a), /^zmk-config-sofle-west-[0-9a-f]{12}$/, "the name has the fixed format");

  // The argument parser.
  assert.deepEqual(parseArgs([]), { accept: false, selfTest: false, cases: [] }, "no argument runs every case");
  assert.deepEqual(
    parseArgs([FLAG_ACCEPT, "tests/x"]),
    { accept: true, selfTest: false, cases: ["tests/x"] },
    "a flag and a case",
  );
  assert.equal(parseArgs([FLAG_SELF_TEST]).selfTest, true, "the self-test flag");
  assert.throws(() => parseArgs(["--bogus"]), /unknown flag --bogus/, "an unknown flag fails");

  // The docker arguments: no host environment, and the right mount modes.
  const plain = dockerArgs("/r", "vol", "c", false);
  assert.ok(!plain.includes("-e"), "a plain run sets no variable");
  assert.ok(plain.includes("/r/tests:/ws/tests:ro"), "tests mount read-only");
  assert.ok(plain.includes("/r/config:/ws/config:ro"), "config mounts read-only");
  const accepting = dockerArgs("/r", "vol", "c", true);
  assert.ok(accepting.includes("ZMK_TESTS_AUTO_ACCEPT=1"), "accept sets the variable");
  assert.ok(accepting.includes("/r/tests:/ws/tests:rw"), "accept mounts tests read-write");
  assert.equal(accepting.filter((arg) => arg === "-e").length, 1, "accept sets only one variable");

  // The container script: the manifest check comes first, with a clear message.
  const script = containerScript("c");
  const manifestTest = `[ -f ${WORKSPACE}/${MANIFEST_PATH} ]`;
  const checkLine = script.split("\n").find((line) => line.includes(manifestTest));
  assert.ok(checkLine !== undefined, "the script tests that the manifest is in the container");
  assert.match(checkLine, /Docker does not share/, "the check names the file sharing of Docker");
  assert.match(checkLine, /exit 1/, "the check exits with 1");
  assert.ok(
    script.indexOf(manifestTest) < script.indexOf("west init"),
    "the check runs before any west command",
  );

  // Discovery, in a temporary directory with a unique name.
  const dir = uniqueTempDir();
  try {
    const tests = join(dir, TESTS_DIR);
    // MUTATION TEST: an empty tests directory must fail, not pass.
    mkdirSync(tests);
    assert.throws(() => discoverCases(tests), /no test case/, "an empty tests directory fails");
    assert.throws(() => discoverCases(join(dir, "missing")), /no test case/, "a missing tests directory fails");

    mkdirSync(join(tests, "has-keymap"));
    writeFileSync(join(tests, "has-keymap", CASE_MARKER), "");
    mkdirSync(join(tests, "no-keymap"));
    writeFileSync(join(tests, "no-keymap", "native_sim.conf"), "");
    writeFileSync(join(tests, "stray-file"), "");
    assert.deepEqual(discoverCases(tests), ["has-keymap"], "discovery keeps only dirs with a keymap");

    // A directory with no keymap alone is not a case, so discovery fails.
    rmSync(join(tests, "has-keymap"), { recursive: true });
    assert.throws(() => discoverCases(tests), /no test case/, "a tests directory with no real case fails");

    mkdirSync(join(tests, "has-keymap"));
    writeFileSync(join(tests, "has-keymap", CASE_MARKER), "");
    assert.deepEqual(selectCases(tests, ["tests/has-keymap/"]), ["has-keymap"], "a named case resolves");
    assert.throws(() => selectCases(tests, ["tests/no-keymap"]), /not a test case/, "a named non-case fails");
    assert.ok(statSync(tests).isDirectory());
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }

  // The snapshot check, in a temporary directory with a unique name.
  const snapDir = uniqueTempDir();
  try {
    const snap = join(snapDir, SNAPSHOT_NAME);
    // MUTATION TEST: a snapshot with no expected line must be refused.
    assert.match(snapshotProblem(snap) ?? "", /is missing/, "a missing snapshot is refused");
    writeFileSync(snap, "");
    assert.match(snapshotProblem(snap) ?? "", /no non-blank line/, "an empty snapshot is refused");
    writeFileSync(snap, "\n  \n\t\n");
    assert.match(snapshotProblem(snap) ?? "", /no non-blank line/, "a blank-lines-only snapshot is refused");
    writeFileSync(snap, "movement_set: Mouse movement set to 10/5\n");
    assert.equal(snapshotProblem(snap), null, "a snapshot with one line is accepted");
  } finally {
    rmSync(snapDir, { recursive: true, force: true });
  }

  console.log("self-test: all assertions passed");
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

/** Run the script. */
function main(): void {
  let options: Options;
  try {
    options = parseArgs(process.argv.slice(2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    console.error(`use ${FLAG_ACCEPT}, ${FLAG_SELF_TEST}, or the names of test cases`);
    process.exitCode = 2;
    return;
  }
  if (options.selfTest) {
    selfTest();
    return;
  }
  try {
    process.exitCode = runAll(options);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}

main();
