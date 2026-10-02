#!/usr/bin/env -S npx tsx
/**
 * Run the firmware tests of the trackpad in Docker, with no flash.
 *
 * The listener of the trackpad turns input events into mouse movement, scroll,
 * zoom, and swipes. Before this script, the only test was a flash of the
 * keyboard. A flash takes minutes, and a human must read the result. A bug in
 * the listener chain therefore had no fast test.
 *
 * A test case is a directory under `tests/`. It is one of two kinds:
 *
 * - A **snapshot case** holds `native_sim.keymap`. That is the rule of
 *   `app/run-test.sh` in ZMK. ZMK builds the real firmware code for the
 *   `native_sim` board, which runs as a program on the host. The case feeds
 *   mock input events to the code and compares the log of the run with a saved
 *   snapshot. Each snapshot case of this repository includes
 *   `config/tps43-listener.dtsi`, the same file that the left half uses. Thus a
 *   test runs the real listener chain, not a copy of it.
 * - A **devicetree case** holds `devicetree.json`. It names a board, a shield,
 *   a compatible, and the value that each property of that node must have. The
 *   script configures the real build of the shield and reads the devicetree
 *   header that Zephyr generates. That header holds the value that the driver
 *   compiles in. Thus a case can test the trackpad settings of the right half,
 *   which no `native_sim` build can run.
 *
 * ZMK builds and runs these tests on Linux. This script runs them in the
 * Docker image that ZMK itself uses, so it works on a Mac. The west workspace
 * (ZMK, Zephyr, and the modules) lives in a Docker volume. The name of the
 * volume holds a hash of `config/west.yml`. The same manifest gives the same
 * volume, so each run shares the download. A new manifest gives a new volume.
 * Old volumes stay until you remove them. NOTES.md shows how.
 *
 * A run that finds no test case fails. A run that tests nothing must never
 * print a pass.
 *
 * Usage:
 *   scripts/firmware-test.ts                    Run every test case.
 *   scripts/firmware-test.ts tests/<name> ...   Run only the named cases.
 *   scripts/firmware-test.ts --accept [cases]   Write the new log over the
 *                                               snapshot of each snapshot case.
 *                                               Use it only to write a new
 *                                               case. A devicetree case has no
 *                                               snapshot, and runs as usual.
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

/** The file that makes a directory a snapshot case. This name is a ZMK rule. */
const CASE_MARKER = "native_sim.keymap";

/** The file that makes a directory a devicetree case. This name is a rule of this script. */
const DEVICETREE_MARKER = "devicetree.json";

/** The devicetree header that a configured build writes, relative to its build directory. */
const DEVICETREE_HEADER = "zephyr/include/generated/zephyr/devicetree_generated.h";

/** The keys of `devicetree.json`. Any other key fails. */
const DEVICETREE_SPEC_KEYS = ["board", "shield", "compatible", "properties"] as const;

/** A board or a shield name. It goes into a shell script, so the shell must read no character of it. */
const SHELL_SAFE_NAME = /^[A-Za-z0-9_@./-]+$/;

/** The largest standard output of a devicetree run. The header of the right half is about 1.3 MB. */
const HEADER_MAX_BYTES = 64 * 1024 * 1024;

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

/** What a devicetree case expects of the one enabled node of a compatible. */
export interface DevicetreeSpec {
  /** The board, as `build.yaml` names it, for example `nice_nano@2.0.0//zmk`. */
  readonly board: string;
  /** The shield, as `build.yaml` names it, for example `sofle_right`. */
  readonly shield: string;
  /** The compatible of the node, for example `azoteq,tps43`. */
  readonly compatible: string;
  /** Each property, by its devicetree name, and the value that it must have. */
  readonly properties: ReadonlyMap<string, boolean | number>;
}

/** One test case: a directory under `tests/`. */
export type TestCase =
  | { readonly name: string; readonly kind: "snapshot" }
  | { readonly name: string; readonly kind: "devicetree"; readonly spec: DevicetreeSpec };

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
 * A directory that holds `native_sim.keymap` is a snapshot case. A directory
 * that holds `devicetree.json` is a devicetree case, and this function parses
 * that file. Thus a bad file fails here, before any Docker run.
 *
 * @param testsDir The absolute path of the `tests` directory.
 * @returns The cases, sorted by name.
 * @throws If the directory holds no case. A run of no test must fail, because
 *   it looks exactly like a run in which every test passed. Also if a directory
 *   holds both files, or if a `devicetree.json` is not valid.
 */
export function discoverCases(testsDir: string): TestCase[] {
  const names = existsSync(testsDir) ? readdirSync(testsDir).sort() : [];
  const found: TestCase[] = [];
  for (const name of names) {
    const isSnapshot = existsSync(join(testsDir, name, CASE_MARKER));
    const specPath = join(testsDir, name, DEVICETREE_MARKER);
    const isDevicetree = existsSync(specPath);
    if (isSnapshot && isDevicetree) {
      throw new Error(`${TESTS_DIR}/${name} holds both ${CASE_MARKER} and ${DEVICETREE_MARKER}: a case is one kind only`);
    }
    if (isSnapshot) found.push({ name, kind: "snapshot" });
    else if (isDevicetree) {
      found.push({ name, kind: "devicetree", spec: parseDevicetreeSpec(readFileSync(specPath, "utf8"), specPath) });
    }
  }
  if (found.length === 0) {
    throw new Error(
      `no test case in ${testsDir}: a case is a directory that holds ${CASE_MARKER} or ${DEVICETREE_MARKER}`,
    );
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
 * @returns The cases to run.
 * @throws If a named case does not hold a marker file, or if no case exists.
 */
export function selectCases(testsDir: string, requested: readonly string[]): TestCase[] {
  const all = discoverCases(testsDir);
  if (requested.length === 0) return all;
  return requested.map((raw) => {
    const name = raw.replace(/\/+$/, "").replace(new RegExp(`^${TESTS_DIR}/`), "");
    const found = all.find((testCase) => testCase.name === name);
    if (found === undefined) {
      throw new Error(`${raw} is not a test case: it needs ${TESTS_DIR}/${name}/${CASE_MARKER} or ${DEVICETREE_MARKER}`);
    }
    return found;
  });
}

/**
 * Turn a devicetree name into the token that Zephyr puts in a macro name.
 *
 * This is the rule of `str2ident` in `scripts/dts/gen_defines.py` of Zephyr:
 * lower case, and an underscore for each `-`, `,`, `.`, `@`, `/`, and `+`.
 *
 * @param name A compatible or a property name, for example `three-finger-swipe`.
 * @returns The token, for example `three_finger_swipe`.
 */
export function devicetreeToken(name: string): string {
  return name.toLowerCase().replace(/[-,.@/+]/g, "_");
}

/**
 * Tell if a JSON value is an object, and not an array or null.
 *
 * @param value A parsed JSON value.
 * @returns True if the value is an object with keys.
 */
function isJsonObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Parse the `devicetree.json` file of a devicetree case.
 *
 * The board and the shield go into the script that the container runs. Thus
 * each one must be a plain name, with no character that the shell reads. An
 * unknown key fails, because a misspelt `properties` must not make a case that
 * checks nothing. A case with no property fails for the same reason.
 *
 * @param text The text of the file.
 * @param source The path of the file, for the error messages.
 * @returns The expectations of the case.
 * @throws If the file is not valid JSON, or if a key or a value is wrong.
 */
export function parseDevicetreeSpec(text: string, source: string): DevicetreeSpec {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (error) {
    throw new Error(`${source} is not valid JSON: ${error instanceof Error ? error.message : String(error)}`);
  }
  if (!isJsonObject(raw)) throw new Error(`${source} must hold a JSON object`);
  const spec = raw;
  const unknownKeys = Object.keys(spec).filter((key) => !(DEVICETREE_SPEC_KEYS as readonly string[]).includes(key));
  if (unknownKeys.length > 0) {
    throw new Error(`${source} has the unknown key ${unknownKeys.join(", ")}: the keys are ${DEVICETREE_SPEC_KEYS.join(", ")}`);
  }
  const plainName = (key: "board" | "shield"): string => {
    const value = spec[key];
    if (typeof value !== "string" || !SHELL_SAFE_NAME.test(value)) {
      throw new Error(`${source}: ${key} must be a name of letters, digits, and the characters _ @ . / - only`);
    }
    return value;
  };
  const compatible = spec["compatible"];
  if (typeof compatible !== "string" || compatible === "") {
    throw new Error(`${source}: compatible must be the compatible of a node, for example azoteq,tps43`);
  }
  const listed = spec["properties"];
  if (!isJsonObject(listed)) throw new Error(`${source}: properties must be a JSON object`);
  const properties = new Map<string, boolean | number>();
  for (const [property, value] of Object.entries(listed)) {
    if (typeof value === "boolean" || (typeof value === "number" && Number.isSafeInteger(value))) {
      properties.set(property, value);
    } else {
      throw new Error(`${source}: the value of ${property} must be true, false, or an integer`);
    }
  }
  if (properties.size === 0) {
    throw new Error(`${source} names no property: a case that checks nothing tests nothing and must not pass`);
  }
  return { board: plainName("board"), shield: plainName("shield"), compatible, properties };
}

/**
 * Read the object-like macros of a generated header.
 *
 * Each line of `devicetree_generated.h` that defines a value has the form
 * `#define NAME VALUE`. A function-like macro has a `(` after its name, so this
 * function skips it.
 *
 * @param header The text of the header.
 * @returns The value of each macro, by name.
 */
function headerMacros(header: string): Map<string, string> {
  const macros = new Map<string, string>();
  for (const line of header.split("\n")) {
    const match = /^#define\s+(\w+)\s+(.*\S)\s*$/.exec(line);
    if (match !== null) macros.set(match[1], match[2]);
  }
  return macros;
}

/**
 * Compare the generated devicetree header of a build with a devicetree case.
 *
 * A driver reads a property with `DT_INST_PROP(0, name)`. That macro expands to
 * `DT_N_INST_0_<compatible>` and then to `<node>_P_<name>`. This function reads
 * the same two macros. Thus it sees the value that the driver compiles in, after
 * the board, the shield, and each overlay of this repository add their parts.
 *
 * @param header The text of `devicetree_generated.h`.
 * @param spec The expectations of the case.
 * @returns One message for each problem. An empty list means that the case passed.
 *   A header with no enabled node of the compatible, or with more than one, gives
 *   one problem. A broken build gives such a header.
 */
export function devicetreeProblems(header: string, spec: DevicetreeSpec): string[] {
  const macros = headerMacros(header);
  const compatible = devicetreeToken(spec.compatible);
  const where = `${spec.compatible} in ${spec.shield}`;
  const count = macros.get(`DT_N_INST_${compatible}_NUM_OKAY`) ?? "0";
  const node = macros.get(`DT_N_INST_0_${compatible}`);
  if (count !== "1" || node === undefined) {
    return [`expected exactly one enabled node with compatible ${where}, found ${count}`];
  }
  const problems: string[] = [];
  for (const [property, expected] of spec.properties) {
    const macro = `${node}_P_${devicetreeToken(property)}`;
    const actual = macros.get(macro);
    const wanted = typeof expected === "boolean" ? (expected ? "1" : "0") : String(expected);
    if (actual === undefined) {
      problems.push(
        `${where} has no property ${property}: the header has no ${macro}. ` +
          "The name is wrong, or the devicetree does not set it.",
      );
    } else if (actual !== wanted) {
      problems.push(`${property} of ${where} is ${actual}, expected ${wanted}`);
    }
  }
  return problems;
}

/**
 * The lines that start each container script.
 *
 * First they make sure that the manifest is in the container. If Docker does
 * not share the path of the checkout, the mount of `config/` is empty. Without
 * this check, the run fails later with a west error that names no cause. Then
 * they make sure that the workspace exists, under a lock, and they export
 * Zephyr for CMake.
 *
 * @returns The lines, for a script that already set `set -u`.
 */
function workspaceLines(): string[] {
  return [
    `[ -f ${WORKSPACE}/${MANIFEST_PATH} ] || { echo "${MANIFEST_MISSING_MESSAGE}" >&2; exit 1; }`,
    `flock ${LOCK_FILE} bash -c '`,
    `  set -e; cd ${WORKSPACE}`,
    `  [ -d .west ] || west init -l ${WORKSPACE}/config`,
    `  [ -f ${READY_FILE} ] || { west update --fetch-opt=--filter=tree:0 && touch ${READY_FILE}; }`,
    `' || exit 1`,
    `cd ${WORKSPACE} && west zephyr-export > /dev/null || exit 1`,
  ];
}

/**
 * Build the shell script that the container runs for one devicetree case.
 *
 * The script configures the build of the shield, with the board and the config
 * of this repository, as GitHub Actions does. It stops after CMake, because the
 * devicetree header is complete at that point. That takes seconds, not minutes.
 * The header goes to the standard output, and nothing else does. Each log, of
 * west and of the build, goes to the standard error.
 *
 * @param spec The expectations of the case.
 * @returns The script text for `bash -c`.
 */
export function devicetreeScript(spec: DevicetreeSpec): string {
  const buildDir = `${BUILD_DIR}/devicetree`;
  const log = `${BUILD_DIR}/devicetree-${BUILD_LOG_NAME}`;
  return [
    "set -u",
    "exec 3>&1 1>&2",
    ...workspaceLines(),
    `mkdir -p ${BUILD_DIR} || exit 1`,
    `west build -p always -d ${buildDir} -s ${WORKSPACE}/zmk/app -b ${spec.board} --cmake-only ` +
      `-- -DSHIELD=${spec.shield} -DZMK_CONFIG=${WORKSPACE}/config > ${log} 2>&1 ` +
      `|| { echo "--- last ${FAILURE_TAIL_LINES} lines of the build log ---"; tail -n ${FAILURE_TAIL_LINES} ${log}; exit 1; }`,
    `cat ${buildDir}/${DEVICETREE_HEADER} >&3`,
  ].join("\n");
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
 * Build the shell script that the container runs for one snapshot case.
 *
 * After the lines of `workspaceLines`, it runs the test with the `run-test.sh`
 * of ZMK. If the build fails, it prints the end of the build log, because
 * `--rm` discards the log with the container.
 *
 * @param caseName The name of the case directory under `tests/`.
 * @returns The script text for `bash -c`.
 */
export function snapshotScript(caseName: string): string {
  return [
    "set -u",
    ...workspaceLines(),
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
 * that this function names. The repo `config/` mounts read-only. For a
 * snapshot case, the `tests/` directory mounts read-only, except with
 * `accept`, which writes snapshots. A devicetree case reads nothing from
 * `tests/`, so `tests/` does not mount, and `accept` changes nothing.
 *
 * @param root The absolute path of the repository root.
 * @param volume The name of the workspace volume.
 * @param testCase The case to run.
 * @param accept True to write the new log over the snapshot.
 * @returns The arguments after `docker`.
 */
export function dockerArgs(root: string, volume: string, testCase: TestCase, accept: boolean): string[] {
  const args = [
    "run",
    "--rm",
    "-v", `${volume}:${WORKSPACE}`,
    "-v", `${join(root, "config")}:${WORKSPACE}/config:ro`,
  ];
  if (testCase.kind === "devicetree") {
    args.push(IMAGE, "bash", "-c", devicetreeScript(testCase.spec));
    return args;
  }
  const testsMode = accept ? "rw" : "ro";
  args.push("-v", `${join(root, TESTS_DIR)}:${WORKSPACE}/${TESTS_DIR}:${testsMode}`);
  if (accept) args.push("-e", "ZMK_TESTS_AUTO_ACCEPT=1");
  args.push(IMAGE, "bash", "-c", snapshotScript(testCase.name));
  return args;
}

/**
 * Run one snapshot case in its own container.
 *
 * @param root The absolute path of the repository root.
 * @param volume The name of the workspace volume.
 * @param testCase The case to run.
 * @param accept True to write the new log over the snapshot.
 * @returns True if the case passed. A case fails if its snapshot has no
 *   non-blank line, before the run and after an accept run.
 */
function runSnapshotCase(
  root: string,
  volume: string,
  testCase: Extract<TestCase, { kind: "snapshot" }>,
  accept: boolean,
): boolean {
  const snapshotPath = join(root, TESTS_DIR, testCase.name, SNAPSHOT_NAME);
  if (!accept) {
    const problem = snapshotProblem(snapshotPath);
    if (problem !== null) {
      console.error(problem);
      return false;
    }
  }
  const result = spawnSync("docker", dockerArgs(root, volume, testCase, accept), { stdio: "inherit" });
  if (result.error) throw result.error;
  let passed = result.status === 0;
  if (accept) {
    const problem = snapshotProblem(snapshotPath);
    if (problem !== null) {
      console.error(problem);
      passed = false;
    }
  }
  return passed;
}

/**
 * Run one devicetree case in its own container.
 *
 * The container prints the generated devicetree header on its standard
 * output. This function compares the header with the case.
 *
 * @param root The absolute path of the repository root.
 * @param volume The name of the workspace volume.
 * @param testCase The case to run.
 * @returns True if the build configured and each property has its expected value.
 */
function runDevicetreeCase(
  root: string,
  volume: string,
  testCase: Extract<TestCase, { kind: "devicetree" }>,
): boolean {
  const result = spawnSync("docker", dockerArgs(root, volume, testCase, false), {
    stdio: ["ignore", "pipe", "inherit"],
    maxBuffer: HEADER_MAX_BYTES,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) return false;
  const { spec } = testCase;
  const problems = devicetreeProblems(result.stdout.toString("utf8"), spec);
  for (const problem of problems) console.error(problem);
  if (problems.length === 0) {
    console.log(`${spec.properties.size} properties of ${spec.compatible} in ${spec.shield} have the expected values`);
  }
  return problems.length === 0;
}

/**
 * Run one case and print its result.
 *
 * @param root The absolute path of the repository root.
 * @param volume The name of the workspace volume.
 * @param testCase The case to run.
 * @param accept True to write the new log over the snapshot of a snapshot case.
 * @returns True if the case passed.
 */
function runCase(root: string, volume: string, testCase: TestCase, accept: boolean): boolean {
  console.log(`== ${TESTS_DIR}/${testCase.name}`);
  const passed =
    testCase.kind === "devicetree"
      ? runDevicetreeCase(root, volume, testCase)
      : runSnapshotCase(root, volume, testCase, accept);
  console.log(`${passed ? "PASS" : "FAILED"}: ${TESTS_DIR}/${testCase.name}`);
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
  for (const testCase of cases) {
    if (!runCase(root, volume, testCase, options.accept)) failed += 1;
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

  // A devicetree case to use in the tests below.
  const sampleJson = JSON.stringify({
    board: "nice_nano@2.0.0//zmk",
    shield: "sofle_right",
    compatible: "azoteq,tps43",
    properties: { swipes: false, scroll: true, sensitivity: 100 },
  });
  const sampleSpec = parseDevicetreeSpec(sampleJson, "x.json");

  // The docker arguments: no host environment, and the right mount modes.
  const snapshotCase: TestCase = { name: "c", kind: "snapshot" };
  const plain = dockerArgs("/r", "vol", snapshotCase, false);
  assert.ok(!plain.includes("-e"), "a plain run sets no variable");
  assert.ok(plain.includes("/r/tests:/ws/tests:ro"), "tests mount read-only");
  assert.ok(plain.includes("/r/config:/ws/config:ro"), "config mounts read-only");
  const accepting = dockerArgs("/r", "vol", snapshotCase, true);
  assert.ok(accepting.includes("ZMK_TESTS_AUTO_ACCEPT=1"), "accept sets the variable");
  assert.ok(accepting.includes("/r/tests:/ws/tests:rw"), "accept mounts tests read-write");
  assert.equal(accepting.filter((arg) => arg === "-e").length, 1, "accept sets only one variable");
  const devicetreeCase: TestCase = { name: "d", kind: "devicetree", spec: sampleSpec };
  const configOnly = dockerArgs("/r", "vol", devicetreeCase, false);
  assert.ok(!configOnly.includes("-e"), "a devicetree run sets no variable");
  assert.ok(configOnly.includes("/r/config:/ws/config:ro"), "a devicetree run mounts config read-only");
  assert.ok(!configOnly.some((arg) => arg.includes(`${WORKSPACE}/${TESTS_DIR}`)), "a devicetree run does not mount tests");
  assert.equal(configOnly.at(-1), devicetreeScript(sampleSpec), "a devicetree run runs the devicetree script");
  assert.deepEqual(dockerArgs("/r", "vol", devicetreeCase, true), configOnly, "accept does not change a devicetree run");

  // The container scripts: the manifest check comes first, with a clear message.
  const manifestTest = `[ -f ${WORKSPACE}/${MANIFEST_PATH} ]`;
  for (const [kind, script] of [
    ["snapshot", snapshotScript("c")],
    ["devicetree", devicetreeScript(sampleSpec)],
  ] as const) {
    const checkLine = script.split("\n").find((line) => line.includes(manifestTest));
    assert.ok(checkLine !== undefined, `the ${kind} script tests that the manifest is in the container`);
    assert.match(checkLine, /Docker does not share/, `the check of the ${kind} script names the file sharing of Docker`);
    assert.match(checkLine, /exit 1/, `the check of the ${kind} script exits with 1`);
    assert.ok(
      script.indexOf(manifestTest) < script.indexOf("west init"),
      `the check of the ${kind} script runs before any west command`,
    );
  }

  // The devicetree script configures the build of the shield, and it prints only the header.
  const configure = devicetreeScript(sampleSpec);
  assert.match(configure, / --cmake-only /, "the devicetree script only configures the build");
  assert.ok(configure.includes(" -b nice_nano@2.0.0//zmk "), "the script uses the board of the case");
  assert.ok(configure.includes(" -DSHIELD=sofle_right "), "the script uses the shield of the case");
  assert.ok(configure.includes(` -DZMK_CONFIG=${WORKSPACE}/config`), "the script uses the config of this repository");
  assert.ok(
    configure.indexOf("exec 3>&1 1>&2") >= 0 && configure.indexOf("exec 3>&1 1>&2") < configure.indexOf("west init"),
    "the logs of west go to the standard error, so that they cannot mix with the header",
  );
  assert.ok(configure.includes(`${DEVICETREE_HEADER} >&3`), "the header goes to the standard output");
  const makeBuildDir = configure.indexOf(`mkdir -p ${BUILD_DIR}`);
  assert.ok(
    makeBuildDir >= 0 && makeBuildDir < configure.indexOf("west build"),
    "the script makes the build directory before the shell opens the build log in it",
  );

  // The devicetree tokens of Zephyr.
  assert.equal(devicetreeToken("three-finger-swipe"), "three_finger_swipe", "a dash becomes an underscore");
  assert.equal(devicetreeToken("azoteq,tps43"), "azoteq_tps43", "a comma becomes an underscore");
  assert.equal(devicetreeToken("Vendor,Part-2"), "vendor_part_2", "a token is lower case");

  // The parser of devicetree.json.
  assert.equal(sampleSpec.board, "nice_nano@2.0.0//zmk", "the board");
  assert.equal(sampleSpec.shield, "sofle_right", "the shield");
  assert.equal(sampleSpec.compatible, "azoteq,tps43", "the compatible");
  assert.deepEqual(
    [...sampleSpec.properties],
    [["swipes", false], ["scroll", true], ["sensitivity", 100]],
    "the properties, in the order of the file",
  );
  const sampleWith = (change: Record<string, unknown>): string =>
    JSON.stringify({ ...(JSON.parse(sampleJson) as Record<string, unknown>), ...change });
  assert.throws(() => parseDevicetreeSpec("{", "x.json"), /x\.json is not valid JSON/, "bad JSON is refused");
  assert.throws(() => parseDevicetreeSpec("[]", "x.json"), /x\.json must hold a JSON object/, "an array is refused");
  assert.throws(() => parseDevicetreeSpec(sampleWith({ board: undefined }), "x.json"), /board/, "a missing board is refused");
  assert.throws(
    () => parseDevicetreeSpec(sampleWith({ shield: "sofle_right; rm -rf /" }), "x.json"),
    /shield/,
    "a shell word in the shield is refused, because the shield goes into a script",
  );
  assert.throws(() => parseDevicetreeSpec(sampleWith({ compatible: "" }), "x.json"), /compatible/, "an empty compatible is refused");
  // MUTATION TEST: a case that checks no property tests nothing and must fail.
  assert.throws(() => parseDevicetreeSpec(sampleWith({ properties: {} }), "x.json"), /no property/, "an empty property list is refused");
  assert.throws(
    () => parseDevicetreeSpec(sampleWith({ properties: { status: "okay" } }), "x.json"),
    /status/,
    "a string value is refused",
  );
  assert.throws(
    () => parseDevicetreeSpec(sampleWith({ properties: { sensitivity: 1.5 } }), "x.json"),
    /sensitivity/,
    "a fraction is refused",
  );
  // MUTATION TEST: a misspelt key must fail. It must not drop the properties and pass.
  assert.throws(() => parseDevicetreeSpec(sampleWith({ propertes: {} }), "x.json"), /propertes/, "an unknown key is refused");

  // The comparison with the generated header.
  const node = "DT_N_S_soc_S_i2c_40003000_S_trackpad_74";
  const header = [
    "#ifndef DEVICETREE_GENERATED_H",
    `#define DT_N_INST_0_azoteq_tps43      ${node}`,
    "#define DT_N_INST_azoteq_tps43_NUM_OKAY 1",
    `#define ${node}_P_swipes 1`,
    `#define ${node}_P_swipes_EXISTS 1`,
    `#define ${node}_P_scroll 1`,
    `#define ${node}_P_sensitivity 100`,
    `#define ${node}_FOREACH_PROP_ELEM(fn) fn(${node}, swipes, 0)`,
  ].join("\n");
  const expecting = (properties: Record<string, boolean | number>): DevicetreeSpec => ({
    ...sampleSpec,
    properties: new Map(Object.entries(properties)),
  });
  assert.deepEqual(
    devicetreeProblems(header, expecting({ swipes: true, scroll: true, sensitivity: 100 })),
    [],
    "values that match pass",
  );
  // MUTATION TEST: a property with the wrong value must fail. A swipe that is on is the defect of
  // timmattison/keyboards#14.
  const wrongSwipes = devicetreeProblems(header, expecting({ swipes: false, scroll: true }));
  assert.equal(wrongSwipes.length, 1, "one wrong value gives one problem");
  assert.match(wrongSwipes[0] ?? "", /swipes .*is 1, expected 0/, "the problem names the property and both values");
  assert.match(
    devicetreeProblems(header, expecting({ sensitivity: 50 }))[0] ?? "",
    /sensitivity .*is 100, expected 50/,
    "a wrong number fails",
  );
  // MUTATION TEST: a misspelt property must fail. It must not pass.
  assert.match(
    devicetreeProblems(header, expecting({ swipez: false }))[0] ?? "",
    /no property swipez/,
    "a property that the header does not hold fails",
  );
  // MUTATION TEST: a header with no such node must fail. A broken build gives an empty header.
  assert.match(devicetreeProblems("", sampleSpec)[0] ?? "", /exactly one enabled node/, "an empty header fails");
  assert.match(
    devicetreeProblems(header.replace("NUM_OKAY 1", "NUM_OKAY 2"), sampleSpec)[0] ?? "",
    /exactly one enabled node/,
    "two enabled nodes fail",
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
    assert.deepEqual(
      discoverCases(tests),
      [{ name: "has-keymap", kind: "snapshot" }],
      "discovery keeps only dirs with a keymap",
    );

    // A directory with no keymap alone is not a case, so discovery fails.
    rmSync(join(tests, "has-keymap"), { recursive: true });
    assert.throws(() => discoverCases(tests), /no test case/, "a tests directory with no real case fails");

    mkdirSync(join(tests, "has-keymap"));
    writeFileSync(join(tests, "has-keymap", CASE_MARKER), "");
    assert.deepEqual(
      selectCases(tests, ["tests/has-keymap/"]),
      [{ name: "has-keymap", kind: "snapshot" }],
      "a named case resolves",
    );
    assert.throws(() => selectCases(tests, ["tests/no-keymap"]), /not a test case/, "a named non-case fails");

    // A devicetree case.
    mkdirSync(join(tests, "has-devicetree"));
    writeFileSync(join(tests, "has-devicetree", DEVICETREE_MARKER), sampleJson);
    assert.deepEqual(
      discoverCases(tests).map((testCase) => [testCase.name, testCase.kind]),
      [["has-devicetree", "devicetree"], ["has-keymap", "snapshot"]],
      "discovery finds both kinds of case",
    );
    const named = selectCases(tests, ["has-devicetree"])[0];
    assert.ok(
      named !== undefined && named.kind === "devicetree" && named.spec.shield === "sofle_right",
      "a devicetree case holds its parsed expectations",
    );
    // A bad devicetree.json fails at discovery, before any Docker run.
    writeFileSync(join(tests, "has-devicetree", DEVICETREE_MARKER), "{");
    assert.throws(() => discoverCases(tests), /not valid JSON/, "a bad devicetree case fails at discovery");
    // A directory with both files is not clear about what it tests.
    writeFileSync(join(tests, "has-devicetree", DEVICETREE_MARKER), sampleJson);
    writeFileSync(join(tests, "has-devicetree", CASE_MARKER), "");
    assert.throws(() => discoverCases(tests), /both/, "a directory with both files fails");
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
