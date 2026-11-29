#!/usr/bin/env -S npx tsx
/**
 * Run the firmware tests of this repository in Docker, with no flash.
 *
 * The listener of the trackpad turns input events into mouse movement, scroll,
 * zoom, and swipes. Before this script, the only test was a flash of the
 * keyboard. A flash takes minutes, and a human must read the result. A bug in
 * the listener chain or in the role of a half therefore had no fast test.
 *
 * A test case is a directory under `tests/`. It is one of three kinds. A
 * snapshot case whose name starts with `hrm-` is an **hrm case**, and it runs
 * in another way (see below):
 *
 * - A **snapshot case** holds `native_sim.keymap`. That is the rule of
 *   `app/run-test.sh` in ZMK. ZMK builds the real firmware code for the
 *   `native_sim` board, which runs as a program on the host. The case feeds
 *   mock input events to the code and compares the log of the run with a saved
 *   snapshot. Each snapshot case of this repository includes
 *   `config/tps43-listener.dtsi`, `config/<keyboard>-homerow-mods.dtsi` (the
 *   home row cases through `tests/keyboards/<keyboard>/hrm-keymap.dtsi`), or
 *   `config/corne.keymap`, the same files that the firmware uses. Thus a test
 *   runs the real listener chain, the real home row mods, or the layers of a
 *   real keymap, not a copy of them.
 * - A **devicetree case** holds `devicetree.json`. It names a board, a shield,
 *   a compatible, and the value that each property of that node must have. The
 *   script configures the real build of the shield and reads the devicetree
 *   header that Zephyr generates. That header holds the value that the driver
 *   compiles in. Thus a case can test the trackpad settings of the right half,
 *   which no `native_sim` build can run. A key of the form `name[index].cell`
 *   names one cell of a phandle array, for example `rst-gpios[0].flags`.
 * - A **build case** holds `build-case.json`. The file names a shield and the
 *   Kconfig values that its build must have. The script configures that shield
 *   with the real ZMK build (`west build --cmake-only`), with the board, the
 *   snippet, and the CMake arguments that `build.yaml` gives the shield. It
 *   then compares `zephyr/.config` with the expected values. Only the build
 *   knows which half is the central half, so a build case asks the build and
 *   reads no source text. A configure step takes a few seconds, because it
 *   compiles nothing.
 *
 * ZMK builds and runs these tests on Linux. This script runs them in the
 * Docker image that ZMK itself uses, so it works on a Mac. The west workspace
 * (ZMK, Zephyr, and the modules) lives in a Docker volume. The name of the
 * volume holds a hash of `config/west.yml`. The same manifest gives the same
 * volume, so each run shares the download. A new manifest gives a new volume.
 * A volume runs `west update` only once, so the script stops when a project of
 * the manifest names a branch or a tag, and not a full commit hash. Old volumes
 * stay until you remove them. `notes/sofle.md` shows how.
 *
 * Each hrm case exists once, and it runs once for each keyboard. The keyboards
 * are the directories under `tests/keyboards/` that hold `hrm-keymap.dtsi`.
 * That file includes the key positions of the firmware, and it holds the mock
 * key scan and the keymap of one keyboard. One container for each keyboard runs
 * all the selected hrm cases in parallel, because one container for each case
 * is too slow. Each result prints as `PASS: tests/<case> on <keyboard>`, and
 * each pair of case and keyboard counts as one case in the summary. The
 * snapshots hold keycodes and no key positions, so one snapshot is right for
 * each keyboard. With `--accept`, only the first keyboard in sorted order
 * writes the snapshots. Each other keyboard runs the same cases with no accept,
 * so a case whose log differs between the keyboards fails.
 *
 * A snapshot case that holds a file named `pending` stops the run. The
 * `run-test.sh` of ZMK reports a failed pending case as a pass.
 *
 * A run that finds no test case fails. A run that finds hrm cases and no
 * keyboard also fails. A run that tests nothing must never print a pass.
 *
 * Usage:
 *   scripts/firmware-test.ts                    Run every test case.
 *   scripts/firmware-test.ts tests/<name> ...   Run only the named cases. An
 *                                               hrm case runs on each keyboard.
 *   scripts/firmware-test.ts --accept [cases]   Write the new log over the
 *                                               snapshot of each snapshot case.
 *                                               Only the first keyboard writes
 *                                               the snapshot of an hrm case.
 *                                               Each other keyboard must match
 *                                               it. Use it only to write a new
 *                                               snapshot case. A devicetree
 *                                               case or a build case has no
 *                                               snapshot, and runs as usual.
 *   scripts/firmware-test.ts --self-test        Run the tests of this script.
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import assert from "node:assert/strict";

/**
 * The Docker image that runs the tests.
 *
 * The file `.github/workflows/test.yml` of ZMK, at the commit that
 * `config/west.yml` pins, runs its own tests in this image. The image has an
 * arm64 variant, and the Mac that builds this repository is arm64.
 */
const IMAGE = "zmkfirmware/zmk-build-arm:4.1";

/** The start of the name of the Docker volume that holds the west workspace. */
const VOLUME_PREFIX = "keyboards-west-";

/** The number of hex digits of the manifest hash in the volume name. */
const VOLUME_HASH_LENGTH = 12;

/** The west manifest, relative to the root of the repository. */
const MANIFEST_PATH = "config/west.yml";

/** The build matrix of GitHub Actions, relative to the root of the repository. */
const BUILD_YAML_PATH = "build.yaml";

/** The directory of the test cases, relative to the root of the repository. */
const TESTS_DIR = "tests";

/** The file that makes a directory a snapshot case. This name is a ZMK rule. */
const SNAPSHOT_MARKER = "native_sim.keymap";

/** The file that makes a directory a devicetree case. This name is a rule of this script. */
const DEVICETREE_MARKER = "devicetree.json";

/** The file that makes a directory a build case. This name is a rule of this script. */
const BUILD_CASE_MARKER = "build-case.json";

/** The marker files of the three kinds of case, for the error messages. */
const MARKER_LIST = `${SNAPSHOT_MARKER}, ${DEVICETREE_MARKER}, or ${BUILD_CASE_MARKER}`;

/** The keys that a build case file can hold. */
const BUILD_CASE_KEYS = ["description", "shield", "kconfig"] as const;

/** The form of a Kconfig symbol name in a build case. */
const KCONFIG_NAME = /^CONFIG_[A-Z0-9_]+$/;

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

/** The ZMK application, which `west build` configures for a build case. */
const ZMK_APP_DIR = `${WORKSPACE}/zmk/app`;

/** The build directory in the container. It is private to each container. */
const BUILD_DIR = "/tmp/zmk-build";

/**
 * The shell line that makes the build directory. The shell opens the build log
 * inside this directory. The script must stop when mkdir fails. If it does not,
 * the error names a missing log instead of the real failure.
 */
const MAKE_BUILD_DIR = `mkdir -p ${BUILD_DIR} || exit 1`;

/** The lock file that keeps two first runs from running `west update` together. */
const LOCK_FILE = `${WORKSPACE}/.west-lock`;

/** The file that marks a complete `west update`. */
const READY_FILE = `${WORKSPACE}/.west-ready`;

/** The file in each case that holds the expected log. This name is a ZMK rule. */
const SNAPSHOT_NAME = "keycode_events.snapshot";

/** The line before the `.config` text in the output of a build case. */
const CONFIG_BEGIN = "=== BEGIN zephyr/.config ===";

/** The line after the `.config` text in the output of a build case. */
const CONFIG_END = "=== END zephyr/.config ===";

/**
 * The Python program that turns YAML into JSON.
 *
 * The program reads YAML on standard input and writes JSON on standard output.
 * Thus a run needs no mount. `firmware-test.ts` runs it in the ZMK image to
 * read `build.yaml`. West needs PyYAML, so the image holds a YAML parser.
 * `keymap-image.ts` runs it in the keymap-drawer environment, which holds
 * PyYAML too.
 */
export const YAML_TO_JSON = "import json, sys, yaml; json.dump(yaml.safe_load(sys.stdin), sys.stdout)";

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

/** The most bytes that the output of one build case can hold. */
const MAX_BUILD_OUTPUT_BYTES = 64 * 1024 * 1024;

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
  /**
   * Each property, by its devicetree name, and the value that it must have. A
   * name of the form `name[index].cell` names one cell of a phandle array.
   */
  readonly properties: ReadonlyMap<string, boolean | number>;
}

/**
 * One test case: a directory under `tests/`.
 *
 * A build case holds no parsed file, because the run of the case reads
 * `build-case.json` and the matrix entry of its shield.
 */
export type TestCase =
  | { readonly name: string; readonly kind: "snapshot" }
  | { readonly name: string; readonly kind: "devicetree"; readonly spec: DevicetreeSpec }
  | { readonly name: string; readonly kind: "build" };

/** The parsed `build-case.json` of one build case. */
export interface BuildCase {
  readonly shield: string;
  /** Each Kconfig symbol and its expected value. `n` means that the symbol is not set. */
  readonly kconfig: Readonly<Record<string, string>>;
}

/** The entry of the `build.yaml` matrix for one shield. */
export interface MatrixEntry {
  readonly board: string;
  readonly shield: string;
  readonly snippet: string | undefined;
  readonly cmakeArgs: readonly string[];
}

/**
 * Find the name of the Docker volume for one manifest.
 *
 * The name depends only on the bytes of the manifest. The same bytes give the
 * same name, so runs share the volume. Other bytes give another name.
 *
 * @param manifest The bytes of `config/west.yml`.
 * @returns The volume name, for example `keyboards-west-0123456789ab`.
 */
export function volumeName(manifest: Buffer): string {
  const digest = createHash("sha256").update(manifest).digest("hex");
  return `${VOLUME_PREFIX}${digest.slice(0, VOLUME_HASH_LENGTH)}`;
}

/** The form of a full commit hash. West fetches such a revision as it is. */
const FULL_COMMIT_HASH = /^[0-9a-f]{40}$/;

/** The revision of a project when the project and `defaults` name none. This is the rule of west 1.5. */
const WEST_DEFAULT_REVISION = "master";

/** A project of the manifest whose revision is not a full commit hash. */
interface UnpinnedProject {
  readonly name: string;
  readonly revision: string;
}

/**
 * Read a string key of a manifest object.
 *
 * @param object The object.
 * @param key The key.
 * @param what The words that name the value in an error.
 * @returns The value, or undefined if the key is absent.
 * @throws If the value is present and is not text.
 */
function optionalText(object: Record<string, unknown>, key: string, what: string): string | undefined {
  const value = object[key];
  if (value === undefined) return undefined;
  if (typeof value !== "string") throw new Error(`${what} is not text`);
  return value;
}

/**
 * Find each project of a west manifest whose revision is not a full hash.
 *
 * The revision comes from the same keys as in west: `revision`, or the default
 * revision, or `master`. A project that an `import` brings in is not in the
 * list. Its revision comes from a file of the importing project, at the commit
 * of that project.
 *
 * @param parsed The parsed `config/west.yml`.
 * @returns The projects that name a branch, a tag, or a short hash, in the order of the file.
 * @throws If the manifest has a form that this function cannot read.
 */
function unpinnedProjects(parsed: unknown): UnpinnedProject[] {
  if (!isJsonObject(parsed) || !isJsonObject(parsed.manifest)) throw new Error(`${MANIFEST_PATH} has no manifest key`);
  const manifest = parsed.manifest;
  const defaults = manifest.defaults ?? {};
  if (!isJsonObject(defaults)) throw new Error(`the defaults of ${MANIFEST_PATH} are not an object`);
  const projectList = manifest.projects ?? [];
  if (!Array.isArray(projectList)) throw new Error(`the projects of ${MANIFEST_PATH} are not a list`);
  const unpinned: UnpinnedProject[] = [];
  for (const project of projectList) {
    if (!isJsonObject(project)) throw new Error(`a project of ${MANIFEST_PATH} is not an object`);
    const name = optionalText(project, "name", "the name of a project");
    if (name === undefined) throw new Error(`a project of ${MANIFEST_PATH} has no name`);
    const revision =
      optionalText(project, "revision", `the revision of the project ${name}`) ??
      optionalText(defaults, "revision", "the default revision") ??
      WEST_DEFAULT_REVISION;
    if (FULL_COMMIT_HASH.test(revision)) continue;
    unpinned.push({ name, revision });
  }
  return unpinned;
}

/**
 * Find the Docker volume for the manifest of this run.
 *
 * A volume runs `west update` once, on its first run, and it keeps the commits
 * of that run. A project that names a branch or a tag would keep the commit of
 * the first run, and the tests would pass on old code. Thus the function
 * refuses such a manifest.
 *
 * @param manifestBytes The bytes of `config/west.yml`.
 * @param manifest The parsed `config/west.yml`.
 * @returns The volume name.
 * @throws If a project does not name a full commit hash, or if the manifest has
 *   a form that this script cannot read.
 */
export function workspaceVolume(manifestBytes: Buffer, manifest: unknown): string {
  const unpinned = unpinnedProjects(manifest);
  if (unpinned.length === 0) return volumeName(manifestBytes);
  const names = unpinned.map((project) => `${project.name} names "${project.revision}"`).join(", ");
  throw new Error(
    `${MANIFEST_PATH} must pin each project to a full commit hash. ` +
      `A volume runs west update only once, so a branch or a tag keeps the commit of the first run, ` +
      `and the tests then pass on old code. These projects do not: ${names}. ` +
      `notes/sofle.md gives the rule in "ZMK and Zephyr versions".`,
  );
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
 * that file. Thus a bad file fails here, before any Docker run. A directory
 * that holds `build-case.json` is a build case. The run of that case reads
 * its file.
 *
 * @param testsDir The absolute path of the `tests` directory.
 * @returns The cases, sorted by name.
 * @throws If the directory holds no case. A run of no test must fail, because
 *   it looks exactly like a run in which every test passed. Also if a directory
 *   holds more than one marker file, because only one of its kinds then runs,
 *   or if a `devicetree.json` is not valid.
 */
export function discoverCases(testsDir: string): TestCase[] {
  const names = existsSync(testsDir) ? readdirSync(testsDir).sort() : [];
  const found: TestCase[] = [];
  for (const name of names) {
    const isSnapshot = existsSync(join(testsDir, name, SNAPSHOT_MARKER));
    const specPath = join(testsDir, name, DEVICETREE_MARKER);
    const isDevicetree = existsSync(specPath);
    const isBuild = existsSync(join(testsDir, name, BUILD_CASE_MARKER));
    const markers = [
      ...(isSnapshot ? [SNAPSHOT_MARKER] : []),
      ...(isDevicetree ? [DEVICETREE_MARKER] : []),
      ...(isBuild ? [BUILD_CASE_MARKER] : []),
    ];
    if (markers.length > 1) {
      throw new Error(`${TESTS_DIR}/${name} holds ${markers.join(" and ")}: a case is one kind only`);
    }
    if (isSnapshot && existsSync(join(testsDir, name, PENDING_FILE))) {
      throw new Error(
        `${TESTS_DIR}/${name} holds a file named ${PENDING_FILE}: run-test.sh reports a failed pending case as a pass, ` +
          "so remove the file",
      );
    }
    if (isSnapshot) found.push({ name, kind: "snapshot" });
    else if (isDevicetree) {
      found.push({ name, kind: "devicetree", spec: parseDevicetreeSpec(readFileSync(specPath, "utf8"), specPath) });
    } else if (isBuild) found.push({ name, kind: "build" });
  }
  if (found.length === 0) {
    throw new Error(`no test case in ${testsDir}: a case is a directory that holds ${MARKER_LIST}`);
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
      throw new Error(`${raw} is not a test case: it needs ${TESTS_DIR}/${name}/${MARKER_LIST}`);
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

/** The form of a key that names one cell of a phandle array, for example `rst-gpios[0].flags`. */
const PHANDLE_CELL = /^([^[\]]+)\[(\d+)\]\.([A-Za-z0-9_-]+)$/;

/**
 * Turn a property key of `devicetree.json` into the part of the macro name after `<node>_P_`.
 *
 * A plain key, for example `three-finger-swipe`, names a property. Its part is
 * the token of the name. A key of the form `name[index].cell`, for example
 * `rst-gpios[0].flags`, names one cell of one entry of a phandle array. Zephyr
 * writes that cell as `<name>_IDX_<index>_VAL_<cell>`, and `DT_INST_GPIO_FLAGS`
 * reads that macro.
 *
 * @param property The key from `devicetree.json`.
 * @returns The part of the macro name, for example `rst_gpios_IDX_0_VAL_flags`.
 * @throws If the key holds `[` or `]` but does not have the form `name[index].cell`.
 *   Such a key would give a macro that no header holds, and that failure names no cause.
 */
export function propertyMacroSuffix(property: string): string {
  const cell = PHANDLE_CELL.exec(property);
  if (cell !== null) {
    return `${devicetreeToken(cell[1])}_IDX_${cell[2]}_VAL_${devicetreeToken(cell[3])}`;
  }
  if (/[[\]]/.test(property)) {
    throw new Error(`the property ${property} must have the form name[index].cell, for example rst-gpios[0].flags`);
  }
  return devicetreeToken(property);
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
    try {
      propertyMacroSuffix(property);
    } catch (error) {
      throw new Error(`${source}: ${error instanceof Error ? error.message : String(error)}`);
    }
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
 * For a key of the form `name[index].cell`, the second macro is
 * `<node>_P_<name>_IDX_<index>_VAL_<cell>`, which `DT_INST_GPIO_PIN` and
 * `DT_INST_GPIO_FLAGS` read. {@link propertyMacroSuffix} gives that name.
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
    const macro = `${node}_P_${propertyMacroSuffix(property)}`;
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
    MAKE_BUILD_DIR,
    `west build -p always -d ${buildDir} -s ${ZMK_APP_DIR} -b ${spec.board} --cmake-only ` +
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
    `ZMK_SRC_DIR=${ZMK_APP_DIR} ZMK_BUILD_DIR=${BUILD_DIR} ${ZMK_APP_DIR}/run-test.sh ${WORKSPACE}/${TESTS_DIR}/${caseName}`,
    "status=$?",
    `log=${BUILD_DIR}/${TESTS_DIR}/${caseName}/${BUILD_LOG_NAME}`,
    `if [ $status -ne 0 ] && [ ! -x "${BUILD_DIR}/${TESTS_DIR}/${caseName}/zephyr/zmk.exe" ] && [ -f "$log" ]; then echo "--- last ${FAILURE_TAIL_LINES} lines of the build log ---"; tail -n ${FAILURE_TAIL_LINES} "$log"; fi`,
    "exit $status",
  ].join("\n");
}

/** The start of the name of an hrm case directory. */
const HRM_PREFIX = "hrm-";

/** The directory of the keyboards, relative to `tests/`. */
const KEYBOARDS_DIR = "keyboards";

/** The directory of the firmware config, relative to the repository root. */
const CONFIG_DIR = "config";

/** The end of the name of the file that holds the key positions of one keyboard. */
const POSITIONS_SUFFIX = "-homerow-mods.dtsi";

/** The names that only the file of the key positions may define. */
const POSITION_DEFINES: readonly string[] = ["HRM_LEFT_HAND", "HRM_RIGHT_HAND", "HRM_THUMBS"];

/** The test keymap of one keyboard. It includes the file of the key positions. Each hrm case includes `../hrm-keymap.dtsi`. */
const HRM_KEYMAP_NAME = "hrm-keymap.dtsi";

/** The file that marks a snapshot case as pending. run-test.sh reports a failed pending case as a pass. */
const PENDING_FILE = "pending";

/** The line before the `pass-fail.log` text in the output of an hrm batch. */
const PASS_FAIL_BEGIN = "=== BEGIN pass-fail ===";

/** The line after the `pass-fail.log` text in the output of an hrm batch. */
const PASS_FAIL_END = "=== END pass-fail ===";

/** The form of the name of a keyboard. The name goes into a shell script and into a path. */
const KEYBOARD_NAME = /^[a-z0-9_-]+$/;

/** The form of the name of an hrm case. The name goes into a shell script. */
const HRM_CASE_NAME = /^[A-Za-z0-9_-]+$/;

/** The directory in the container that holds the copies of the hrm cases and the shim. */
const HRM_DIR = "/hrm/tests";

/** The most bytes that the standard output of an hrm batch can hold. */
const MAX_HRM_OUTPUT_BYTES = 64 * 1024 * 1024;

/** The form of one line of `pass-fail.log`: the verdict word, and the rest of the line. */
const VERDICT_LINE = /^(PASS|FAILED|PENDING): (.*)$/;

/** The result of one hrm case on one keyboard. */
export interface HrmResult {
  readonly name: string;
  readonly passed: boolean;
  /** Why the case failed. Empty when it passed. */
  readonly reason: string;
}

/**
 * Tell if a case name is an hrm case.
 *
 * @param name The name of a case directory under `tests/`.
 * @returns True if the name starts with `hrm-`.
 */
export function isHrmCase(name: string): boolean {
  return name.startsWith(HRM_PREFIX);
}

/**
 * Find the keyboards that have a test keymap for the hrm cases.
 *
 * @param testsDir The absolute path of the `tests` directory.
 * @returns The sorted names of the directories under `tests/keyboards/` that
 *   hold `hrm-keymap.dtsi`. The list is empty when the directory is missing.
 * @throws If the name of such a directory is not lower case letters, digits,
 *   `_`, and `-`, because the name goes into a shell script.
 */
export function discoverKeyboards(testsDir: string): string[] {
  const dir = join(testsDir, KEYBOARDS_DIR);
  const names = existsSync(dir) ? readdirSync(dir).sort() : [];
  const keyboards = names.filter((name) => existsSync(join(dir, name, HRM_KEYMAP_NAME)));
  for (const name of keyboards) {
    if (!KEYBOARD_NAME.test(name)) {
      throw new Error(`the keyboard name ${JSON.stringify(name)} must match ${KEYBOARD_NAME}`);
    }
  }
  return keyboards;
}

/**
 * Refuse a keyboard whose key positions do not come from the firmware file.
 *
 * `config/<keyboard>-homerow-mods.dtsi` holds the positions of one keyboard.
 * `config/<keyboard>.keymap` and `tests/keyboards/<keyboard>/hrm-keymap.dtsi`
 * must both include that file and must define no position themselves. Else a
 * change of a position in the keymap leaves each hrm case green. The check
 * reads the directives line by line, as the C preprocessor does.
 *
 * @param testsDir The absolute path of the `tests` directory.
 * @param keyboard The keyboard name.
 * @throws If a file defines a position, if a file does not include the file
 *   of positions, if the file of positions is missing, or if the keymap is
 *   missing. The message names the file and the rule.
 */
export function assertPositionsFromFirmware(testsDir: string, keyboard: string): void {
  const configDir = join(dirname(testsDir), CONFIG_DIR);
  const positionsFile = join(configDir, `${keyboard}${POSITIONS_SUFFIX}`);
  const files = [join(configDir, `${keyboard}.keymap`), join(testsDir, KEYBOARDS_DIR, keyboard, HRM_KEYMAP_NAME)];
  for (const file of files) {
    if (!existsSync(file)) throw new Error(`${file} does not exist, and the keyboard ${keyboard} needs it`);
    const lines = readFileSync(file, "utf8").split("\n");
    const defined = lines.map((line) => /^\s*#\s*define\s+(\w+)/.exec(line)?.[1]).filter((name) => name !== undefined && POSITION_DEFINES.includes(name));
    if (defined.length > 0) {
      throw new Error(`${file} defines ${defined.join(", ")}: the key positions belong in ${positionsFile} only`);
    }
    const includes = lines
      .map((line) => /^\s*#\s*include\s+"([^"]+)"/.exec(line)?.[1])
      .filter((path): path is string => path !== undefined)
      .map((path) => resolve(dirname(file), path));
    if (!includes.includes(positionsFile)) {
      throw new Error(`${file} must include ${positionsFile}, so that the key positions come from the firmware file`);
    }
    if (!existsSync(positionsFile)) throw new Error(`${positionsFile} does not exist, and ${file} includes it`);
  }
}

/**
 * Find the keyboards that a run needs.
 *
 * @param testsDir The absolute path of the `tests` directory.
 * @param cases The selected cases.
 * @returns The keyboards, or an empty list when no selected case is an hrm case.
 * @throws If a selected case is an hrm case and no keyboard exists. A run that
 *   tests nothing must never pass. Also throws if a keyboard fails
 *   {@link assertPositionsFromFirmware}.
 */
export function keyboardsFor(testsDir: string, cases: readonly TestCase[]): string[] {
  if (!cases.some((testCase) => isHrmCase(testCase.name))) return [];
  const keyboards = discoverKeyboards(testsDir);
  if (keyboards.length === 0) {
    throw new Error(
      `no keyboard in ${join(testsDir, KEYBOARDS_DIR)}: a keyboard is a directory that holds ${HRM_KEYMAP_NAME}, ` +
        "and the hrm cases need at least one",
    );
  }
  for (const keyboard of keyboards) assertPositionsFromFirmware(testsDir, keyboard);
  return keyboards;
}

/**
 * Find the one keyboard that writes the new snapshots.
 *
 * Each other keyboard runs the same cases with no accept. A case whose log
 * differs between the keyboards then fails.
 *
 * @param keyboards The sorted keyboard names.
 * @param accept True if the run has the accept flag.
 * @returns The first keyboard, or null when the run does not accept.
 */
export function acceptingKeyboard(keyboards: readonly string[], accept: boolean): string | null {
  return accept ? (keyboards[0] ?? null) : null;
}

/**
 * Build the shell script that the container runs for one hrm batch.
 *
 * One container runs all the selected hrm cases for one keyboard, in parallel,
 * with the `run-test.sh` of ZMK. One container for each case is too slow.
 *
 * Each case includes `../hrm-keymap.dtsi`. The script copies each case to
 * `/hrm/tests/<case>`, and it writes a shim at `/hrm/tests/hrm-keymap.dtsi`.
 * The shim includes the file of the keyboard by its absolute path in the mount.
 * That file includes `../../../config/<keyboard>-homerow-mods.dtsi`, which
 * resolves to the real file in `/ws/config`. Thus each include path in the
 * repository stays true. A bind mount over a file inside the read-only `tests`
 * mount cannot work. A symbolic link makes `..` resolve to the wrong place.
 *
 * The logs go to standard error. Only the verdict block goes to standard
 * output, between two marker lines.
 *
 * @param keyboard The keyboard name.
 * @param caseNames The names of the hrm case directories under `tests/`.
 * @param accept True to copy each new snapshot back to the mounted `tests/`.
 * @returns The script text for `bash -c`.
 * @throws If a name holds a character that the shell can read.
 */
export function hrmBatchScript(keyboard: string, caseNames: readonly string[], accept: boolean): string {
  if (!KEYBOARD_NAME.test(keyboard)) throw new Error(`the keyboard name ${JSON.stringify(keyboard)} must match ${KEYBOARD_NAME}`);
  for (const name of caseNames) {
    if (!HRM_CASE_NAME.test(name)) throw new Error(`the case name ${JSON.stringify(name)} must match ${HRM_CASE_NAME}`);
  }
  const shim = `#include "${WORKSPACE}/${TESTS_DIR}/${KEYBOARDS_DIR}/${keyboard}/${HRM_KEYMAP_NAME}"`;
  const buildTests = `${BUILD_DIR}/${TESTS_DIR}`;
  return [
    "set -u",
    "exec 3>&1 1>&2",
    ...workspaceLines(),
    `mkdir -p ${HRM_DIR} || exit 1`,
    ...caseNames.map((name) => `cp -R ${WORKSPACE}/${TESTS_DIR}/${name} ${HRM_DIR}/${name} || exit 1`),
    `printf '%s\\n' '${shim}' > ${HRM_DIR}/${HRM_KEYMAP_NAME} || exit 1`,
    `ZMK_SRC_DIR=${ZMK_APP_DIR} ZMK_BUILD_DIR=${BUILD_DIR} J=$(nproc) ${ZMK_APP_DIR}/run-test.sh ${HRM_DIR}`,
    "status=$?",
    `for c in ${caseNames.join(" ")}; do`,
    `  if [ ! -x "${buildTests}/$c/zephyr/zmk.exe" ] && [ -f "${buildTests}/$c/${BUILD_LOG_NAME}" ]; then`,
    `    echo "--- last ${FAILURE_TAIL_LINES} lines of the build log of $c ---"; tail -n ${FAILURE_TAIL_LINES} "${buildTests}/$c/${BUILD_LOG_NAME}"`,
    "  fi",
    "done",
    ...(accept
      ? caseNames.map(
          (name) =>
            `cp ${HRM_DIR}/${name}/${SNAPSHOT_NAME} ${WORKSPACE}/${TESTS_DIR}/${name}/${SNAPSHOT_NAME} || status=1`,
        )
      : []),
    `echo "${PASS_FAIL_BEGIN}" >&3`,
    `cat ${buildTests}/pass-fail.log >&3 || true`,
    `echo "${PASS_FAIL_END}" >&3`,
    "exit $status",
  ].join("\n");
}

/**
 * Build the `docker run` arguments for one hrm batch.
 *
 * The call passes no host environment variable. Only a batch that accepts
 * mounts `tests/` read-write and sets `ZMK_TESTS_AUTO_ACCEPT`.
 *
 * @param root The absolute path of the repository root.
 * @param volume The name of the workspace volume.
 * @param keyboard The keyboard name.
 * @param caseNames The names of the hrm cases.
 * @param accept True if this keyboard accepts.
 * @returns The arguments after `docker`.
 */
export function hrmDockerArgs(
  root: string,
  volume: string,
  keyboard: string,
  caseNames: readonly string[],
  accept: boolean,
): string[] {
  const args = [
    "run",
    "--rm",
    "-v", `${volume}:${WORKSPACE}`,
    "-v", `${join(root, "config")}:${WORKSPACE}/config:ro`,
    "-v", `${join(root, TESTS_DIR)}:${WORKSPACE}/${TESTS_DIR}:${accept ? "rw" : "ro"}`,
  ];
  if (accept) args.push("-e", "ZMK_TESTS_AUTO_ACCEPT=1");
  args.push(IMAGE, "bash", "-c", hrmBatchScript(keyboard, caseNames, accept));
  return args;
}

/**
 * Read the verdicts of one hrm batch.
 *
 * A case passes only when the verdict block holds exactly one line for it, and
 * that line is `PASS: <case>`. Each other state fails the case: a `FAILED`
 * line, no line, two lines, and a `PENDING` line. A line for a case that the
 * run did not select fails each case, because the run is not what it must be.
 * With no complete marker block, each case fails. A non-zero status with no
 * `FAILED` line also fails each case, because the container then stopped for a
 * reason that no case shows.
 *
 * @param stdout The standard output of the container.
 * @param caseNames The names of the selected cases.
 * @param status The exit status of the container.
 * @returns One result for each name, in the order of the names.
 */
export function hrmVerdicts(stdout: string, caseNames: readonly string[], status: number): HrmResult[] {
  const failAll = (reason: string): HrmResult[] => caseNames.map((name) => ({ name, passed: false, reason }));
  const lines = stdout.split("\n").map((line) => line.trimEnd());
  const begin = lines.indexOf(PASS_FAIL_BEGIN);
  const end = begin === -1 ? -1 : lines.indexOf(PASS_FAIL_END, begin + 1);
  if (begin === -1 || end === -1) return failAll("the container printed no verdicts");
  const verdicts = new Map<string, string[]>();
  for (const line of lines.slice(begin + 1, end).filter((text) => text.trim() !== "")) {
    const match = VERDICT_LINE.exec(line);
    const token = match?.[2]?.split(" ")[0] ?? "";
    if (match === null || !caseNames.includes(token)) {
      return failAll(`the container printed a line for no selected case: ${line}`);
    }
    verdicts.set(token, [...(verdicts.get(token) ?? []), line]);
  }
  const results = caseNames.map((name): HrmResult => {
    const own = verdicts.get(name) ?? [];
    const [only] = own;
    if (only === undefined) return { name, passed: false, reason: "no verdict line for the case" };
    if (own.length > 1) return { name, passed: false, reason: `more than one verdict line: ${own.join(" | ")}` };
    if (only === `PASS: ${name}`) return { name, passed: true, reason: "" };
    if (only.startsWith("PENDING:")) return { name, passed: false, reason: `the case is pending: ${only}` };
    return { name, passed: false, reason: only };
  });
  const anyFailedLine = [...verdicts.values()].some((own) => own.some((line) => line.startsWith("FAILED:")));
  if (status !== 0 && !anyFailedLine) return failAll(`the container exited ${status} and no case failed`);
  return results;
}

/**
 * Parse the text of one `build-case.json`.
 *
 * @param text The text of the file.
 * @param source The path of the file, for the error messages.
 * @returns The shield and the expected Kconfig values.
 * @throws If the text is not JSON, if it holds an unknown key, if the shield
 *   is missing, or if a Kconfig name or value has the wrong form. Also throws
 *   if the case expects no value, because such a case tests nothing.
 */
export function parseBuildCase(text: string, source: string): BuildCase {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (error) {
    throw new Error(`${source} is not valid JSON: ${error instanceof Error ? error.message : String(error)}`);
  }
  if (!isJsonObject(data)) throw new Error(`${source} must hold a JSON object`);
  for (const key of Object.keys(data)) {
    if (!(BUILD_CASE_KEYS as readonly string[]).includes(key)) {
      throw new Error(`${source} holds the unknown key ${key}: the keys are ${BUILD_CASE_KEYS.join(", ")}`);
    }
  }
  if (data.description !== undefined && typeof data.description !== "string") {
    throw new Error(`${source}: description must be a string`);
  }
  const shield = data.shield;
  if (typeof shield !== "string" || shield === "") throw new Error(`${source}: shield must be a non-empty string`);
  const kconfig = data.kconfig;
  if (!isJsonObject(kconfig)) throw new Error(`${source}: kconfig must be an object of symbol names and values`);
  const entries = Object.entries(kconfig);
  if (entries.length === 0) {
    throw new Error(`${source} expects no Kconfig value: a case with no expected value tests nothing and must not pass`);
  }
  const expected: Record<string, string> = {};
  for (const [name, value] of entries) {
    if (!KCONFIG_NAME.test(name)) throw new Error(`${source}: ${name} is not a Kconfig symbol name such as CONFIG_ZMK_USB`);
    if (typeof value !== "string" || value === "") throw new Error(`${source}: the value of ${name} must be a non-empty string`);
    expected[name] = value;
  }
  return { shield, kconfig: expected };
}

/**
 * The one character that `cmake-args` may hold: a word character or a separator.
 *
 * The ZMK workflow `zmkfirmware/zmk/.github/workflows/build-user-config.yml`
 * at commit `5b51501` runs the build step with `shell: sh -x {0}`. It writes
 * `${{ matrix.cmake-args }}` into the command line, so `sh` reads the raw value.
 * `sh` removes quotes, reads backslashes, expands `$`, backticks, globs, and `~`,
 * and reads `;`, `|`, `&`, `#`, and other characters as syntax. This script
 * cannot copy `sh`. An allow list fails closed: each character that is not on
 * the list throws, even one that nobody thought of. Word characters are ASCII
 * letters, digits, and `_ - = . , : / + @ %`. Separators are space, tab, and
 * newline, which is the default IFS of `sh`. Other white space, such as
 * U+00A0, is not a separator for `sh`, so it is not allowed.
 */
const CMAKE_ARGS_CHARACTER = /^[A-Za-z0-9_=.,:/+@%\t\n -]$/;

/**
 * Find the entry of the `build.yaml` matrix for one shield.
 *
 * The case must build exactly what GitHub Actions builds, so it takes the
 * board, the snippet, and the CMake arguments from the matrix.
 *
 * @param matrix The parsed `build.yaml`.
 * @param shield The shield of the case.
 * @returns The board, the snippet, and the CMake arguments of that shield.
 * @throws If the matrix is not an `include` list, or if it names the shield
 *   no time or more than one time. With two entries, the case cannot know
 *   which build to test. Also throws if the cmake-args hold a character that
 *   `sh` changes, because GitHub Actions passes them through `sh` and this
 *   script splits on white space only.
 */
export function matrixEntryFor(matrix: unknown, shield: string): MatrixEntry {
  if (!isJsonObject(matrix)) throw new Error(`${BUILD_YAML_PATH} must hold a mapping`);
  if (matrix.board !== undefined || matrix.shield !== undefined) {
    throw new Error(`${BUILD_YAML_PATH} has a top-level board or shield list: this script reads only the include list`);
  }
  const include = matrix.include;
  if (!Array.isArray(include)) throw new Error(`${BUILD_YAML_PATH} has no include list`);
  const matches = include.filter((entry) => isJsonObject(entry) && entry.shield === shield);
  if (matches.length !== 1) {
    throw new Error(`${BUILD_YAML_PATH} names ${shield} ${matches.length} times: a build case needs exactly one entry`);
  }
  const entry = matches[0] as Record<string, unknown>;
  const board = entry.board;
  if (typeof board !== "string" || board === "") throw new Error(`${BUILD_YAML_PATH}: the entry of ${shield} has no board`);
  const snippet = entry.snippet;
  if (snippet !== undefined && (typeof snippet !== "string" || snippet === "")) {
    throw new Error(`${BUILD_YAML_PATH}: the snippet of ${shield} must be a non-empty string`);
  }
  const cmakeArgs = entry["cmake-args"];
  if (cmakeArgs !== undefined && typeof cmakeArgs !== "string") {
    throw new Error(`${BUILD_YAML_PATH}: the cmake-args of ${shield} must be a string`);
  }
  const badCharacter = cmakeArgs === undefined ? undefined : [...cmakeArgs].find((char) => !CMAKE_ARGS_CHARACTER.test(char));
  if (badCharacter !== undefined) {
    throw new Error(
      `${BUILD_YAML_PATH}: the cmake-args of ${shield} hold ${JSON.stringify(badCharacter)}. ` +
        "GitHub Actions passes cmake-args through sh, which changes that character, and this script cannot copy sh. " +
        "Write each argument with letters, digits, and _-=.,:/+@% only.",
    );
  }
  return {
    board,
    shield,
    snippet,
    cmakeArgs: cmakeArgs === undefined ? [] : cmakeArgs.split(/[ \t\n]+/).filter((arg) => arg !== ""),
  };
}

/**
 * Parse the text of a Zephyr `.config` file.
 *
 * `.config` is a line format that Kconfig writes, not source code. A line
 * `CONFIG_X=value` sets a symbol. A line `# CONFIG_X is not set` gives `n`.
 * The quotes around a string value are removed.
 *
 * @param text The text of `.config`.
 * @returns Each symbol that the file names, and its value.
 */
export function parseKconfig(text: string): Map<string, string> {
  const values = new Map<string, string>();
  for (const line of text.split("\n")) {
    const set = /^(CONFIG_[A-Za-z0-9_]+)=(.*)$/.exec(line.trim());
    if (set !== null) {
      const raw = set[2];
      values.set(set[1], raw.length >= 2 && raw.startsWith('"') && raw.endsWith('"') ? raw.slice(1, -1) : raw);
      continue;
    }
    const unset = /^# (CONFIG_[A-Za-z0-9_]+) is not set$/.exec(line.trim());
    if (unset !== null) values.set(unset[1], "n");
  }
  return values;
}

/**
 * Compare the expected Kconfig values with the values of a build.
 *
 * Kconfig leaves a symbol out of `.config` when its dependencies are not met.
 * For a bool, that means `n`. Thus a symbol that is not in the file has the
 * value `n` here.
 *
 * @param expected Each symbol and its expected value.
 * @param actual The values of the build, from {@link parseKconfig}.
 * @returns One line for each problem. An empty list means a pass.
 */
export function kconfigProblems(expected: Readonly<Record<string, string>>, actual: ReadonlyMap<string, string>): string[] {
  if (Object.keys(expected).length === 0) {
    return ["the case expects no Kconfig value: a case with no expected value tests nothing and must not pass"];
  }
  if (actual.size === 0) return ["the build gave a .config with no symbol: the configure step did not run"];
  const problems: string[] = [];
  for (const [name, want] of Object.entries(expected)) {
    const got = actual.get(name);
    if ((got ?? "n") !== want) problems.push(`${name}: expected ${want}, the build gives ${got ?? "n (not set)"}`);
  }
  return problems;
}

/**
 * Take the `.config` text out of the output of a build case.
 *
 * @param output The standard output of the container.
 * @returns The text between the two marker lines, or null if a marker is missing.
 */
export function extractConfig(output: string): string | null {
  const lines = output.split("\n");
  const begin = lines.indexOf(CONFIG_BEGIN);
  const end = lines.indexOf(CONFIG_END);
  if (begin === -1 || end === -1 || end < begin) return null;
  return lines.slice(begin + 1, end).join("\n");
}

/**
 * Put one word in single quotes for a POSIX shell.
 *
 * @param word Any text.
 * @returns The text, quoted, so that the shell reads it as one word.
 */
export function shellQuote(word: string): string {
  return `'${word.replace(/'/g, `'\\''`)}'`;
}

/**
 * Build the shell script that the container runs for one build case.
 *
 * After the lines of `workspaceLines`, it configures the shield with `west
 * build --cmake-only`, with the board, the snippet, and the CMake arguments of
 * the matrix entry. If the step fails, it prints the end of the log and exits
 * with the status of west. If not, it prints `zephyr/.config` between two
 * marker lines.
 *
 * @param caseName The name of the case directory under `tests/`.
 * @param entry The matrix entry of the shield of the case.
 * @returns The script text for `bash -c`.
 */
export function buildScript(caseName: string, entry: MatrixEntry): string {
  const dir = `${BUILD_DIR}/${caseName}`;
  const log = `${BUILD_DIR}/${caseName}.log`;
  const command = [
    "west", "build", "-p", "always", "-d", dir, "-s", ZMK_APP_DIR, "-b", entry.board,
    ...(entry.snippet === undefined ? [] : ["-S", entry.snippet]),
    "--cmake-only", "--",
    `-DSHIELD=${entry.shield}`, `-DZMK_CONFIG=${WORKSPACE}/config`, ...entry.cmakeArgs,
  ];
  return [
    "set -u",
    ...workspaceLines(),
    MAKE_BUILD_DIR,
    `${command.map(shellQuote).join(" ")} > ${log} 2>&1`,
    "status=$?",
    `if [ $status -ne 0 ]; then echo "--- last ${FAILURE_TAIL_LINES} lines of the build log ---"; tail -n ${FAILURE_TAIL_LINES} ${log}; exit $status; fi`,
    `echo ${shellQuote(CONFIG_BEGIN)}`,
    `cat ${dir}/zephyr/.config || exit 1`,
    `echo ${shellQuote(CONFIG_END)}`,
  ].join("\n");
}

/**
 * Build the `docker run` arguments for one snapshot case or devicetree case.
 *
 * The call passes no host environment variable. It sets only the variables
 * that this function names. The repo `config/` mounts read-only. For a
 * snapshot case, the `tests/` directory mounts read-only, except with
 * `accept`, which writes snapshots. A devicetree case reads nothing from
 * `tests/`, so `tests/` does not mount, and `accept` changes nothing. A build
 * case needs its matrix entry, so {@link buildDockerArgs} gives its arguments.
 *
 * @param root The absolute path of the repository root.
 * @param volume The name of the workspace volume.
 * @param testCase The case to run.
 * @param accept True to write the new log over the snapshot.
 * @returns The arguments after `docker`.
 */
export function dockerArgs(
  root: string,
  volume: string,
  testCase: Exclude<TestCase, { kind: "build" }>,
  accept: boolean,
): string[] {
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
 * Build the `docker run` arguments for one build case.
 *
 * The call passes no host environment variable. The repo `config/` mounts
 * read-only. The case needs no other mount, because the script got the matrix
 * entry before the run.
 *
 * @param root The absolute path of the repository root.
 * @param volume The name of the workspace volume.
 * @param caseName The name of the case directory under `tests/`.
 * @param entry The matrix entry of the shield of the case.
 * @returns The arguments after `docker`.
 */
export function buildDockerArgs(root: string, volume: string, caseName: string, entry: MatrixEntry): string[] {
  return [
    "run",
    "--rm",
    "-v", `${volume}:${WORKSPACE}`,
    "-v", `${join(root, "config")}:${WORKSPACE}/config:ro`,
    IMAGE, "bash", "-c", buildScript(caseName, entry),
  ];
}

/**
 * Parse a YAML file of this repository with the YAML parser of the image.
 *
 * @param text The bytes of the file.
 * @param source The path of the file, for the error message.
 * @returns The parsed value.
 * @throws If Docker or the parser fails, or if the output is not JSON.
 */
function parseYaml(text: Buffer, source: string): unknown {
  const result = spawnSync("docker", ["run", "--rm", "-i", IMAGE, "python3", "-c", YAML_TO_JSON], {
    input: text,
    encoding: "utf8",
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`the parse of ${source} failed: ${result.stderr}`);
  return JSON.parse(result.stdout);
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
 * Run one build case in its own container.
 *
 * @param root The absolute path of the repository root.
 * @param volume The name of the workspace volume.
 * @param caseName The case to run.
 * @param matrix The parsed `build.yaml`.
 * @returns True if the configure step passed and each expected value matched.
 */
function runBuildCase(root: string, volume: string, caseName: string, matrix: unknown): boolean {
  const source = join(root, TESTS_DIR, caseName, BUILD_CASE_MARKER);
  let entry: MatrixEntry;
  let buildCase: BuildCase;
  try {
    buildCase = parseBuildCase(readFileSync(source, "utf8"), source);
    entry = matrixEntryFor(matrix, buildCase.shield);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    return false;
  }
  console.log(`shield ${entry.shield}, board ${entry.board}, snippet ${entry.snippet ?? "none"}`);
  const result = spawnSync("docker", buildDockerArgs(root, volume, caseName, entry), {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "inherit"],
    maxBuffer: MAX_BUILD_OUTPUT_BYTES,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    process.stdout.write(result.stdout);
    return false;
  }
  const config = extractConfig(result.stdout);
  if (config === null) {
    console.error("the run printed no .config between the marker lines");
    return false;
  }
  const problems = kconfigProblems(buildCase.kconfig, parseKconfig(config));
  for (const problem of problems) console.error(`  ${problem}`);
  return problems.length === 0;
}

/**
 * Run one case and print its result.
 *
 * @param root The absolute path of the repository root.
 * @param volume The name of the workspace volume.
 * @param testCase The case to run.
 * @param accept True to write the new log over the snapshot of a snapshot case.
 * @param matrix The parsed `build.yaml`. Only a build case reads it.
 * @returns True if the case passed.
 */
function runCase(root: string, volume: string, testCase: TestCase, accept: boolean, matrix: unknown): boolean {
  console.log(`== ${TESTS_DIR}/${testCase.name} (${testCase.kind} case)`);
  const passed =
    testCase.kind === "devicetree"
      ? runDevicetreeCase(root, volume, testCase)
      : testCase.kind === "build"
        ? runBuildCase(root, volume, testCase.name, matrix)
        : runSnapshotCase(root, volume, testCase, accept);
  console.log(`${passed ? "PASS" : "FAILED"}: ${TESTS_DIR}/${testCase.name}`);
  return passed;
}

/**
 * Run the hrm cases for one keyboard in one container, and print each result.
 *
 * @param root The absolute path of the repository root.
 * @param volume The name of the workspace volume.
 * @param keyboard The keyboard name.
 * @param caseNames The names of the hrm cases.
 * @param accept True to write the new log over the snapshot of each case.
 * @returns The number of cases that failed.
 */
function runHrmBatch(
  root: string,
  volume: string,
  keyboard: string,
  caseNames: readonly string[],
  accept: boolean,
): number {
  const label = (name: string): string => `${TESTS_DIR}/${name} on ${keyboard}`;
  const results = new Map<string, HrmResult>();
  const runnable: string[] = [];
  for (const name of caseNames) {
    const problem = accept ? null : snapshotProblem(join(root, TESTS_DIR, name, SNAPSHOT_NAME));
    if (problem === null) runnable.push(name);
    else results.set(name, { name, passed: false, reason: problem });
  }
  console.log(`== ${keyboard}: ${runnable.length} hrm cases in one container`);
  if (runnable.length > 0) {
    const result = spawnSync("docker", hrmDockerArgs(root, volume, keyboard, runnable, accept), {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "inherit"],
      maxBuffer: MAX_HRM_OUTPUT_BYTES,
    });
    if (result.error) throw result.error;
    for (const verdict of hrmVerdicts(result.stdout, runnable, result.status ?? 1)) {
      const problem = accept && verdict.passed ? snapshotProblem(join(root, TESTS_DIR, verdict.name, SNAPSHOT_NAME)) : null;
      results.set(verdict.name, problem === null ? verdict : { name: verdict.name, passed: false, reason: problem });
    }
  }
  let failed = 0;
  for (const name of caseNames) {
    const result = results.get(name) ?? { name, passed: false, reason: "no result" };
    if (result.passed) console.log(`PASS: ${label(name)}`);
    else {
      failed += 1;
      console.log(`FAILED: ${label(name)}: ${result.reason}`);
    }
  }
  return failed;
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
  const manifestBytes = readFileSync(join(root, MANIFEST_PATH));
  const volume = workspaceVolume(manifestBytes, parseYaml(manifestBytes, MANIFEST_PATH));
  console.log(`workspace volume: ${volume}`);
  const matrix = cases.some((testCase) => testCase.kind === "build")
    ? parseYaml(readFileSync(join(root, BUILD_YAML_PATH)), BUILD_YAML_PATH)
    : undefined;
  const keyboards = keyboardsFor(join(root, TESTS_DIR), cases);
  const accepting = acceptingKeyboard(keyboards, options.accept);
  const hrmNames = cases.filter((testCase) => isHrmCase(testCase.name)).map((testCase) => testCase.name);
  let total = 0;
  let failed = 0;
  for (const testCase of cases.filter((candidate) => !isHrmCase(candidate.name))) {
    total += 1;
    if (!runCase(root, volume, testCase, options.accept, matrix)) failed += 1;
  }
  for (const keyboard of keyboards) {
    total += hrmNames.length;
    failed += runHrmBatch(root, volume, keyboard, hrmNames, keyboard === accepting);
  }
  console.log(`${total - failed} of ${total} cases passed`);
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
  assert.match(volumeName(a), /^keyboards-west-[0-9a-f]{12}$/, "the name has the fixed format");

  // The workspace volume. The sample manifest names ZMK on a revision that the
  // test chooses, and a driver module on a full hash.
  const HEAD = "a3df7cd660b7e881c979e1cdfee05ec3e9b9ee45";
  const branch = "hold-trigger-on-release-rollover";
  const sampleManifest = (zmkRevision: string): unknown => ({
    manifest: {
      projects: [
        { name: "zmk", revision: zmkRevision, import: "app/west.yml" },
        { name: "zmk_driver_azoteq", revision: "c329f309b7481e5723603550b15f48e24d0c8a6a" },
      ],
      self: { path: "config" },
    },
  });
  const branchBytes = Buffer.from(`revision: ${branch}\n`);
  const refusal = /must pin each project to a full commit hash/;

  const onBranch = (): unknown => workspaceVolume(branchBytes, sampleManifest(branch));
  assert.throws(onBranch, refusal, "a manifest that names a branch is refused");
  assert.throws(onBranch, new RegExp(`zmk names "${branch}"`), "the refusal names the project and its branch");
  assert.throws(
    () => workspaceVolume(branchBytes, sampleManifest("corne-zmk-pin")),
    /zmk names "corne-zmk-pin"/,
    "a manifest that names a tag is refused",
  );
  assert.throws(
    () => workspaceVolume(branchBytes, sampleManifest("a3df7cd")),
    /zmk names "a3df7cd"/,
    "a short hash is refused, because west fetches it as a name",
  );
  assert.throws(
    () => workspaceVolume(branchBytes, { manifest: { projects: [{ name: "d" }] } }),
    /d names "master"/,
    "with no revision anywhere, west uses master, and the refusal says so",
  );
  const withDefault = { manifest: { defaults: { revision: "main" }, projects: [{ name: "c" }, { name: "h", revision: HEAD }] } };
  assert.throws(() => workspaceVolume(branchBytes, withDefault), /c names "main"/, "the default revision applies to a project with no revision");
  assert.throws(
    () => workspaceVolume(branchBytes, withDefault),
    (error: unknown) => error instanceof Error && !/h names/.test(error.message),
    "the refusal does not name a project that has a full hash",
  );
  assert.throws(
    () =>
      workspaceVolume(
        branchBytes,
        { manifest: { projects: [{ name: "a", revision: "b1" }, { name: "h", revision: HEAD }, { name: "b", revision: "b2" }] } },
      ),
    /a names "b1", b names "b2"/,
    "the refusal names each project that is not pinned, in the order of the file",
  );

  const pinnedBytes = Buffer.from(`revision: ${HEAD}\n`);
  assert.equal(
    workspaceVolume(pinnedBytes, sampleManifest(HEAD)),
    `keyboards-west-${createHash("sha256").update(pinnedBytes).digest("hex").slice(0, 12)}`,
    "a manifest of full hashes gives the name of its bytes alone, so the volumes of those manifests stay valid",
  );

  assert.throws(() => workspaceVolume(branchBytes, {}), /has no manifest key/, "a file with no manifest key fails");
  assert.throws(
    () => workspaceVolume(branchBytes, { manifest: { projects: [{ name: "g", revision: 7 }] } }),
    /the revision of the project g is not text/,
    "a revision that YAML reads as a number fails",
  );
  assert.throws(
    () => workspaceVolume(branchBytes, { manifest: { projects: [{ revision: HEAD }] } }),
    /has no name/,
    "a project with no name fails",
  );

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
  const entry: MatrixEntry = {
    board: "nice_nano@2.0.0//zmk",
    shield: "sofle_right",
    snippet: "studio-rpc-usb-uart",
    cmakeArgs: ["-DCONFIG_A=y"],
  };
  const buildArgs = buildDockerArgs("/r", "vol", "c", entry);
  assert.ok(buildArgs.includes("/r/config:/ws/config:ro"), "a build case mounts config read-only");
  assert.ok(!buildArgs.includes("-e"), "a build case sets no variable");

  // The container scripts: the manifest check comes first, with a clear message.
  const manifestTest = `[ -f ${WORKSPACE}/${MANIFEST_PATH} ]`;
  for (const [kind, script] of [
    ["snapshot", snapshotScript("c")],
    ["devicetree", devicetreeScript(sampleSpec)],
    ["build", buildScript("c", entry)],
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

  // The scripts that make a build directory stop when mkdir fails, before any west build.
  // The build script quotes each word of the command, so the pattern allows quotes.
  for (const [kind, script] of [
    ["devicetree", devicetreeScript(sampleSpec)],
    ["build", buildScript("c", entry)],
  ] as const) {
    const lines = script.split("\n");
    const mkdirLine = `mkdir -p ${BUILD_DIR} || exit 1`;
    assert.ok(lines.includes(mkdirLine), `the ${kind} script stops when it cannot make the build directory`);
    const buildLine = lines.findIndex((line) => /west'? '?build/.test(line));
    assert.ok(
      buildLine >= 0 && lines.indexOf(mkdirLine) < buildLine,
      `the ${kind} script makes the build directory before the first west build`,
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

  // The script of a build case builds what the matrix entry names, and it
  // only configures.
  const build = buildScript("c", entry);
  assert.ok(build.includes("'--cmake-only'"), "a build case only configures");
  assert.ok(build.includes("'-b' 'nice_nano@2.0.0//zmk'"), "the board comes from the entry");
  assert.ok(build.includes("'-S' 'studio-rpc-usb-uart'"), "the snippet comes from the entry");
  assert.ok(build.includes("'-DSHIELD=sofle_right'"), "the shield comes from the entry");
  assert.ok(build.includes("'-DCONFIG_A=y'"), "the CMake arguments come from the entry");
  assert.ok(build.indexOf("'--'") < build.indexOf("'-DSHIELD=sofle_right'"), "the CMake arguments follow --");
  assert.ok(build.includes(CONFIG_BEGIN) && build.includes(CONFIG_END), "the script prints both markers");
  const noSnippet = buildScript("c", { ...entry, snippet: undefined, cmakeArgs: [] });
  assert.ok(!noSnippet.includes("'-S'"), "an entry with no snippet gives no -S");
  assert.equal(shellQuote("it's"), `'it'\\''s'`, "a quote in a word stays in that word");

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
  assert.deepEqual(
    [...parseDevicetreeSpec(sampleWith({ properties: { "rst-gpios[0].flags": 6 } }), "x.json").properties],
    [["rst-gpios[0].flags", 6]],
    "a cell of a phandle array is a property",
  );
  // MUTATION TEST: a cell with a bad form must fail when the file is read. It must not become a
  // macro name that the header does not hold, because that failure names no cause.
  for (const bad of ["rst-gpios[0]", "rst-gpios[x].flags", "rst-gpios[0].", "rst-gpios]0[.flags"]) {
    assert.throws(
      () => parseDevicetreeSpec(sampleWith({ properties: { [bad]: 6 } }), "x.json"),
      /name\[index\]\.cell/,
      `the bad cell ${bad} is refused`,
    );
  }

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
    `#define ${node}_P_rst_gpios_IDX_0_VAL_pin 6`,
    `#define ${node}_P_rst_gpios_IDX_0_VAL_flags 6`,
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
  // Lock-Free-Labs/keyboards#14.
  const wrongSwipes = devicetreeProblems(header, expecting({ swipes: false, scroll: true }));
  assert.equal(wrongSwipes.length, 1, "one wrong value gives one problem");
  assert.match(wrongSwipes[0] ?? "", /swipes .*is 1, expected 0/, "the problem names the property and both values");
  assert.match(
    devicetreeProblems(header, expecting({ sensitivity: 50 }))[0] ?? "",
    /sensitivity .*is 100, expected 50/,
    "a wrong number fails",
  );
  assert.deepEqual(
    devicetreeProblems(header, expecting({ "rst-gpios[0].flags": 6, "rst-gpios[0].pin": 6 })),
    [],
    "a cell of a phandle array that matches passes",
  );
  // MUTATION TEST: a cell with the wrong value must fail. A reset pin with no open-drain flag is
  // the defect that drained the battery of the right half in deep sleep.
  assert.match(
    devicetreeProblems(header, expecting({ "rst-gpios[0].flags": 0 }))[0] ?? "",
    /rst-gpios\[0\]\.flags .*is 6, expected 0/,
    "a wrong cell fails, and the problem names the cell and both values",
  );
  // MUTATION TEST: a cell that the header does not hold must fail. It must not pass.
  assert.match(
    devicetreeProblems(header, expecting({ "rst-gpios[1].flags": 6 }))[0] ?? "",
    /no property rst-gpios\[1\]\.flags/,
    "a cell at an index that the header does not hold fails",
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
    writeFileSync(join(tests, "has-keymap", SNAPSHOT_MARKER), "");
    mkdirSync(join(tests, "no-keymap"));
    writeFileSync(join(tests, "no-keymap", "native_sim.conf"), "");
    writeFileSync(join(tests, "stray-file"), "");
    assert.deepEqual(
      discoverCases(tests),
      [{ name: "has-keymap", kind: "snapshot" }],
      "discovery keeps only dirs with a marker",
    );

    // A directory with no marker alone is not a case, so discovery fails.
    rmSync(join(tests, "has-keymap"), { recursive: true });
    assert.throws(() => discoverCases(tests), /no test case/, "a tests directory with no real case fails");

    mkdirSync(join(tests, "has-keymap"));
    writeFileSync(join(tests, "has-keymap", SNAPSHOT_MARKER), "");
    mkdirSync(join(tests, "has-build"));
    writeFileSync(join(tests, "has-build", BUILD_CASE_MARKER), "{}");
    assert.deepEqual(
      discoverCases(tests),
      [
        { name: "has-build", kind: "build" },
        { name: "has-keymap", kind: "snapshot" },
      ],
      "discovery finds a build case and a snapshot case",
    );
    assert.deepEqual(
      selectCases(tests, ["tests/has-keymap/"]),
      [{ name: "has-keymap", kind: "snapshot" }],
      "a named case resolves",
    );
    assert.deepEqual(selectCases(tests, ["has-build"]), [{ name: "has-build", kind: "build" }], "a build case resolves");
    assert.throws(() => selectCases(tests, ["tests/no-keymap"]), /not a test case/, "a named non-case fails");

    // A devicetree case.
    mkdirSync(join(tests, "has-devicetree"));
    writeFileSync(join(tests, "has-devicetree", DEVICETREE_MARKER), sampleJson);
    assert.deepEqual(
      discoverCases(tests).map((testCase) => [testCase.name, testCase.kind]),
      [["has-build", "build"], ["has-devicetree", "devicetree"], ["has-keymap", "snapshot"]],
      "discovery finds the three kinds of case",
    );
    const named = selectCases(tests, ["has-devicetree"])[0];
    assert.ok(
      named !== undefined && named.kind === "devicetree" && named.spec.shield === "sofle_right",
      "a devicetree case holds its parsed expectations",
    );
    // A bad devicetree.json fails at discovery, before any Docker run.
    writeFileSync(join(tests, "has-devicetree", DEVICETREE_MARKER), "{");
    assert.throws(() => discoverCases(tests), /not valid JSON/, "a bad devicetree case fails at discovery");

    // MUTATION TEST: a directory with two markers must fail, because one kind
    // of its tests then never runs.
    writeFileSync(join(tests, "has-devicetree", DEVICETREE_MARKER), sampleJson);
    writeFileSync(join(tests, "has-devicetree", SNAPSHOT_MARKER), "");
    assert.throws(
      () => discoverCases(tests),
      /has-devicetree holds native_sim\.keymap and devicetree\.json/,
      "a directory with a keymap and a devicetree file fails",
    );
    rmSync(join(tests, "has-devicetree", SNAPSHOT_MARKER));
    writeFileSync(join(tests, "has-build", SNAPSHOT_MARKER), "");
    assert.throws(
      () => discoverCases(tests),
      /has-build holds native_sim\.keymap and build-case\.json/,
      "a directory with a keymap and a build case file fails",
    );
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

  // The build case file.
  const good = JSON.stringify({ description: "d", shield: "sofle_right", kconfig: { CONFIG_ZMK_USB: "y" } });
  assert.deepEqual(
    parseBuildCase(good, "f"),
    { shield: "sofle_right", kconfig: { CONFIG_ZMK_USB: "y" } },
    "a good case parses",
  );
  assert.throws(() => parseBuildCase("{", "f"), /not valid JSON/, "bad JSON fails");
  assert.throws(() => parseBuildCase("[]", "f"), /JSON object/, "an array fails");
  assert.throws(
    () => parseBuildCase(JSON.stringify({ shield: "s", kconfg: {} }), "f"),
    /unknown key kconfg/,
    "a misspelled key fails, and does not pass with no expected value",
  );
  assert.throws(() => parseBuildCase(JSON.stringify({ kconfig: { CONFIG_A: "y" } }), "f"), /shield/, "no shield fails");
  // MUTATION TEST: a case that expects nothing must be refused.
  assert.throws(
    () => parseBuildCase(JSON.stringify({ shield: "s", kconfig: {} }), "f"),
    /tests nothing/,
    "a case with no expected value fails",
  );
  assert.throws(
    () => parseBuildCase(JSON.stringify({ shield: "s", kconfig: { ZMK_USB: "y" } }), "f"),
    /not a Kconfig symbol name/,
    "a name without CONFIG_ fails",
  );
  assert.throws(
    () => parseBuildCase(JSON.stringify({ shield: "s", kconfig: { CONFIG_A: true } }), "f"),
    /non-empty string/,
    "a value that is not a string fails",
  );

  // The matrix entry.
  const matrix = {
    include: [
      { board: "nice_nano@2.0.0//zmk", shield: "sofle_left" },
      { board: "nice_nano@2.0.0//zmk", shield: "sofle_right", snippet: "studio-rpc-usb-uart", "cmake-args": " -DA=1  -DB=2 " },
    ],
  };
  assert.deepEqual(
    matrixEntryFor(matrix, "sofle_right"),
    { board: "nice_nano@2.0.0//zmk", shield: "sofle_right", snippet: "studio-rpc-usb-uart", cmakeArgs: ["-DA=1", "-DB=2"] },
    "the entry of a shield gives its board, snippet, and CMake arguments",
  );
  assert.equal(matrixEntryFor(matrix, "sofle_left").snippet, undefined, "an entry with no snippet gives none");
  assert.throws(() => matrixEntryFor(matrix, "corne_left"), /0 times/, "a shield that the matrix does not build fails");
  assert.throws(
    () => matrixEntryFor({ include: [...matrix.include, matrix.include[0]] }, "sofle_left"),
    /2 times/,
    "a shield with two entries fails",
  );
  assert.throws(() => matrixEntryFor({ board: ["x"], shield: ["y"] }, "y"), /include list/, "a cross-product matrix fails");
  assert.throws(() => matrixEntryFor({ include: [{ shield: "s" }] }, "s"), /no board/, "an entry with no board fails");
  const shellSyntaxForms: ReadonlyArray<readonly [string, string]> = [
    ["a double quote", '-DCONFIG_ZMK_KEYBOARD_NAME="Sofle W"'],
    ["a single quote", "-DA='b c'"],
    ["a backslash", "-DA=b\\ c"],
    ["a dollar sign", "-DA=$HOME"],
    ["a backtick", "-DA=`id`"],
    ["a glob", "-DA=*"],
    ["a semicolon", "-DA=1;-DB=2"],
    ["a tilde", "-DA=~"],
    ["a hash", "-DA=1 #x"],
    ["a no-break space", "-DA=1\u00a0-DB=2"],
  ];
  for (const [form, value] of shellSyntaxForms) {
    assert.throws(
      () => matrixEntryFor({ include: [{ board: "b", shield: "s", "cmake-args": value }] }, "s"),
      /through sh/,
      `cmake-args with ${form} fails, because sh changes it`,
    );
  }
  assert.deepEqual(
    matrixEntryFor(
      { include: [{ board: "b", shield: "s", "cmake-args": "-DA=1\t-DB=x/y:z,w+v@u%t\n-DC=a.b_c-d" }] },
      "s",
    ).cmakeArgs,
    ["-DA=1", "-DB=x/y:z,w+v@u%t", "-DC=a.b_c-d"],
    "cmake-args with tab, newline, and all allowed characters split on that white space",
  );

  // The .config parser.
  const parsed = parseKconfig(
    [
      "#",
      "# Automatically generated file; DO NOT EDIT.",
      "CONFIG_ZMK_SPLIT=y",
      "# CONFIG_ZMK_SPLIT_ROLE_CENTRAL is not set",
      'CONFIG_ZMK_KEYBOARD_NAME="SofleWireless"',
      "CONFIG_ZMK_BEHAVIORS_QUEUE_SIZE=256",
      "",
    ].join("\n"),
  );
  assert.equal(parsed.get("CONFIG_ZMK_SPLIT"), "y", "a set bool reads as y");
  assert.equal(parsed.get("CONFIG_ZMK_SPLIT_ROLE_CENTRAL"), "n", "a not-set line reads as n");
  assert.equal(parsed.get("CONFIG_ZMK_KEYBOARD_NAME"), "SofleWireless", "a string loses its quotes");
  assert.equal(parsed.get("CONFIG_ZMK_BEHAVIORS_QUEUE_SIZE"), "256", "an int reads as its digits");
  assert.equal(parsed.size, 4, "comments and blank lines give no symbol");

  // The comparison.
  assert.deepEqual(kconfigProblems({ CONFIG_ZMK_SPLIT: "y" }, parsed), [], "a match gives no problem");
  assert.deepEqual(
    kconfigProblems({ CONFIG_ZMK_SPLIT_ROLE_CENTRAL: "n", CONFIG_ZMK_USB: "n" }, parsed),
    [],
    "a not-set line and an absent symbol both match n",
  );
  // MUTATION TEST: each kind of mismatch must give a problem.
  assert.match(
    kconfigProblems({ CONFIG_ZMK_SPLIT_ROLE_CENTRAL: "y" }, parsed).join(),
    /expected y, the build gives n/,
    "an expected y that is not set fires",
  );
  assert.match(
    kconfigProblems({ CONFIG_ZMK_USB: "y" }, parsed).join(),
    /expected y, the build gives n \(not set\)/,
    "an expected y that is absent fires",
  );
  assert.match(kconfigProblems({ CONFIG_ZMK_SPLIT: "n" }, parsed).join(), /expected n/, "an expected n that is set fires");
  assert.match(
    kconfigProblems({ CONFIG_ZMK_BEHAVIORS_QUEUE_SIZE: "64" }, parsed).join(),
    /expected 64, the build gives 256/,
    "a wrong number fires",
  );
  assert.match(kconfigProblems({}, parsed).join(), /tests nothing/, "an empty expectation fires");
  assert.match(kconfigProblems({ CONFIG_ZMK_USB: "n" }, new Map()).join(), /no symbol/, "an empty .config fires");

  // The markers.
  assert.equal(extractConfig(`noise\n${CONFIG_BEGIN}\nCONFIG_A=y\n${CONFIG_END}\n`), "CONFIG_A=y", "the text between the markers");
  assert.equal(extractConfig(`${CONFIG_BEGIN}\nCONFIG_A=y\n`), null, "a missing end marker gives null");
  assert.equal(extractConfig("CONFIG_A=y\n"), null, "no marker gives null");

  // The hrm cases and the keyboards.
  assert.equal(isHrmCase("hrm-shift-over-a-tap"), true, "a name that starts with hrm- is an hrm case");
  assert.equal(isHrmCase("tps43-scroll"), false, "another name is not an hrm case");
  assert.equal(isHrmCase("xhrm-a"), false, "hrm- inside a name is not an hrm case");
  const touch = (path: string, text = "x\n"): void => {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, text);
  };
  // A keyboard whose positions come from one file: the keymap and the test keymap both include it.
  const writeGoodKeyboard = (root: string, name: string, test = "", keymap = ""): void => {
    touch(join(root, "config", `${name}-homerow-mods.dtsi`), "#include \"homerow-mods.dtsi\"\n");
    touch(join(root, "config", `${name}.keymap`), `${keymap}#include "${name}-homerow-mods.dtsi"\n`);
    touch(join(root, "tests", "keyboards", name, HRM_KEYMAP_NAME), `${test}#include "../../../config/${name}-homerow-mods.dtsi"\n`);
  };
  const hrmRoot = uniqueTempDir();
  try {
    const t = join(hrmRoot, "tests");
    touch(join(t, "hrm-a", SNAPSHOT_MARKER));
    touch(join(t, "hrm-b", SNAPSHOT_MARKER));
    touch(join(t, "tps43-x", SNAPSHOT_MARKER));
    writeGoodKeyboard(hrmRoot, "sofle");
    writeGoodKeyboard(hrmRoot, "corne");
    touch(join(t, "keyboards", "no-keymap", "readme.txt"));
    assert.deepEqual(discoverKeyboards(t), ["corne", "sofle"], "the keyboards are the sorted directories that hold the keymap");
    const everyCase = discoverCases(t);
    assert.deepEqual(keyboardsFor(t, everyCase), ["corne", "sofle"], "a run with hrm cases uses each keyboard");
    assert.deepEqual(
      keyboardsFor(t, everyCase.filter((testCase) => !isHrmCase(testCase.name))),
      [],
      "a run with no hrm case needs no keyboard",
    );

    // The positions must come from the one file of the keyboard.
    const hrmCases = discoverCases(t).filter((testCase) => isHrmCase(testCase.name));
    const testKeymap = join(t, "keyboards", "sofle", HRM_KEYMAP_NAME);
    const keymap = join(hrmRoot, "config", "sofle.keymap");
    const keymapGuardRoot = (): string[] => keyboardsFor(t, hrmCases);
    writeGoodKeyboard(hrmRoot, "sofle", "#define HRM_RIGHT_HAND 6 7\n");
    assert.throws(keymapGuardRoot, (error: Error) => error.message.includes(testKeymap), "a test keymap that defines a position fails");
    writeGoodKeyboard(hrmRoot, "sofle", "", "#define HRM_THUMBS 50\n");
    assert.throws(keymapGuardRoot, (error: Error) => error.message.includes(keymap), "a keymap that defines a position fails");
    writeGoodKeyboard(hrmRoot, "sofle");
    touch(testKeymap, '#include "../../../config/homerow-mods.dtsi"\n');
    assert.throws(keymapGuardRoot, (error: Error) => error.message.includes(testKeymap), "a test keymap that includes the shared nodes directly fails");
    writeGoodKeyboard(hrmRoot, "sofle");
    touch(keymap, '#include "homerow-mods.dtsi"\n');
    assert.throws(keymapGuardRoot, (error: Error) => error.message.includes(keymap), "a keymap that includes the shared nodes directly fails");
    writeGoodKeyboard(hrmRoot, "sofle");
    rmSync(join(hrmRoot, "config", "sofle-homerow-mods.dtsi"));
    assert.throws(keymapGuardRoot, /sofle-homerow-mods\.dtsi/, "a missing file of positions fails");
    writeGoodKeyboard(hrmRoot, "sofle");
    rmSync(keymap);
    assert.throws(keymapGuardRoot, /sofle\.keymap/, "a missing keymap fails");
    writeGoodKeyboard(hrmRoot, "sofle");
    assert.deepEqual(keymapGuardRoot(), ["corne", "sofle"], "the good tree passes the guard");

    touch(join(t, "keyboards", "Bad Name", HRM_KEYMAP_NAME));
    assert.throws(() => discoverKeyboards(t), /Bad Name/, "a keyboard name with a bad character fails");
    rmSync(join(t, "keyboards", "Bad Name"), { recursive: true });

    touch(join(t, "hrm-p", SNAPSHOT_MARKER));
    touch(join(t, "hrm-p", PENDING_FILE));
    assert.throws(() => discoverCases(t), /hrm-p.*pending/, "a snapshot case with a pending file stops the discovery");
    rmSync(join(t, "hrm-p"), { recursive: true });

    rmSync(join(t, "keyboards"), { recursive: true });
    assert.throws(
      () => keyboardsFor(t, discoverCases(t)),
      /no keyboard/,
      "hrm cases with no keyboard fail, because a run that tests nothing must not pass",
    );
  } finally {
    rmSync(hrmRoot, { recursive: true, force: true });
  }

  // The real repository takes its key positions from one file for each keyboard.
  const realRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  const realTests = join(realRoot, TESTS_DIR);
  assert.deepEqual(
    keyboardsFor(realTests, discoverCases(realTests).filter((testCase) => isHrmCase(testCase.name))),
    ["corne", "sofle"],
    "the real repository passes the guard of the key positions",
  );

  // The keyboard that accepts.
  assert.equal(acceptingKeyboard(["corne", "sofle"], true), "corne", "the first keyboard accepts");
  assert.equal(acceptingKeyboard(["corne", "sofle"], false), null, "no keyboard accepts without the flag");
  assert.equal(acceptingKeyboard([], true), null, "no keyboard gives no accept");

  // The script of an hrm batch.
  const batch = hrmBatchScript("sofle", ["hrm-a", "hrm-b"], false);
  const batchLines = batch.split("\n");
  assert.equal(batchLines[0], "set -u", "the script starts with set -u");
  assert.equal(batchLines[1], "exec 3>&1 1>&2", "the logs go to standard error");
  assert.ok(batch.includes("west zephyr-export"), "the script holds the workspace lines");
  assert.ok(batchLines.includes("mkdir -p /hrm/tests || exit 1"), "the script makes the case directory");
  assert.ok(batchLines.includes("cp -R /ws/tests/hrm-a /hrm/tests/hrm-a || exit 1"), "the script copies the first case");
  assert.ok(batchLines.includes("cp -R /ws/tests/hrm-b /hrm/tests/hrm-b || exit 1"), "the script copies the second case");
  assert.ok(
    batch.includes(`'#include "/ws/tests/keyboards/sofle/hrm-keymap.dtsi"'`) && batch.includes("/hrm/tests/hrm-keymap.dtsi"),
    "the shim includes the keymap of the keyboard by its absolute path",
  );
  assert.match(batch, /printf '%s\\n' '#include/, "the shim line is an argument of printf, not its format");
  assert.match(
    batch,
    /ZMK_SRC_DIR=\/ws\/zmk\/app ZMK_BUILD_DIR=\/tmp\/zmk-build J=\$\(nproc\) \/ws\/zmk\/app\/run-test\.sh \/hrm\/tests\n/,
    "the script runs run-test.sh on the copies, with one job for each core",
  );
  assert.ok(batchLines.includes("status=$?"), "the script keeps the status");
  assert.match(batch, /tail -n 100/, "the script prints the end of the log of a case that did not build");
  assert.ok(batch.includes(`echo "${PASS_FAIL_BEGIN}" >&3`), "the begin marker goes to fd 3");
  assert.ok(batch.includes(`echo "${PASS_FAIL_END}" >&3`), "the end marker goes to fd 3");
  assert.ok(batch.includes("/tmp/zmk-build/tests/pass-fail.log"), "the script prints the log of the verdicts");
  assert.equal(batchLines[batchLines.length - 1], "exit $status", "the script ends with the status");
  assert.ok(!batch.includes("keycode_events.snapshot"), "a run with no accept copies no snapshot back");
  const acceptBatch = hrmBatchScript("sofle", ["hrm-a", "hrm-b"], true);
  assert.ok(
    acceptBatch.includes("cp /hrm/tests/hrm-a/keycode_events.snapshot /ws/tests/hrm-a/keycode_events.snapshot || status=1"),
    "an accept run copies the snapshot back",
  );
  assert.throws(() => hrmBatchScript("sofle", ["hrm-a; rm -rf /"], false), /hrm-a; rm/, "a case name with a bad character fails");
  assert.throws(() => hrmBatchScript("so fle", ["hrm-a"], false), /so fle/, "a keyboard name with a bad character fails");

  // The arguments of an hrm batch.
  const hrmPlain = hrmDockerArgs("/r", "vol", "sofle", ["hrm-a"], false);
  assert.deepEqual(
    hrmPlain.slice(0, 9),
    ["run", "--rm", "-v", "vol:/ws", "-v", "/r/config:/ws/config:ro", "-v", "/r/tests:/ws/tests:ro", IMAGE],
    "a plain batch mounts config and tests read-only",
  );
  assert.deepEqual(hrmPlain.slice(9, 11), ["bash", "-c"], "the container runs bash -c");
  assert.equal(hrmPlain[11], hrmBatchScript("sofle", ["hrm-a"], false), "the script is the batch script");
  assert.ok(!hrmPlain.includes("-e"), "a plain batch passes no environment variable");
  const hrmAccept = hrmDockerArgs("/r", "vol", "sofle", ["hrm-a"], true);
  assert.ok(hrmAccept.includes("/r/tests:/ws/tests:rw"), "an accept batch mounts tests read-write");
  assert.ok(!hrmAccept.includes("/r/tests:/ws/tests:ro"), "an accept batch has no read-only tests mount");
  assert.equal(hrmAccept.filter((arg) => arg === "-e").length, 1, "an accept batch passes one environment variable");
  assert.equal(hrmAccept[hrmAccept.indexOf("-e") + 1], "ZMK_TESTS_AUTO_ACCEPT=1", "and it is the accept variable");

  // The verdicts of an hrm batch.
  const block = (...lines: string[]): string => `noise\n${PASS_FAIL_BEGIN}\n${lines.join("\n")}\n${PASS_FAIL_END}\n`;
  const names = ["hrm-a", "hrm-b"];
  assert.deepEqual(
    hrmVerdicts(block("PASS: hrm-b", "PASS: hrm-a"), names, 0),
    [
      { name: "hrm-a", passed: true, reason: "" },
      { name: "hrm-b", passed: true, reason: "" },
    ],
    "a PASS line for each case passes, in the order of the names",
  );
  const failed = hrmVerdicts(block("PASS: hrm-a", "FAILED: hrm-b"), names, 1);
  assert.equal(failed[0]?.passed, true, "a failed case does not fail its neighbor");
  assert.equal(failed[1]?.passed, false, "a FAILED line fails the case");
  assert.match(failed[1]?.reason ?? "", /FAILED/, "the reason holds the line");
  const noBuild = hrmVerdicts(block("PASS: hrm-a", "FAILED: hrm-b did not build (see /x/build.log)"), names, 1);
  assert.match(noBuild[1]?.reason ?? "", /did not build/, "a build failure keeps its text");
  assert.match(
    hrmVerdicts(block("PASS: hrm-a"), names, 0)[1]?.reason ?? "",
    /no verdict line/,
    "a case with no line fails as missing",
  );
  assert.equal(hrmVerdicts(block("PASS: hrm-a"), names, 0)[1]?.passed, false, "and it is not a pass");
  assert.match(
    hrmVerdicts(block("PASS: hrm-a", "PASS: hrm-a", "PASS: hrm-b"), names, 0)[0]?.reason ?? "",
    /more than one/,
    "a case with two lines fails as repeated",
  );
  assert.equal(
    hrmVerdicts(block("PASS: hrm-a", "FAILED: hrm-a", "PASS: hrm-b"), names, 1)[0]?.passed,
    false,
    "a PASS line and a FAILED line for one case fail it",
  );
  assert.match(
    hrmVerdicts(block("PENDING: hrm-a", "PASS: hrm-b"), names, 0)[0]?.reason ?? "",
    /pending/,
    "a PENDING line fails the case",
  );
  const unknown = hrmVerdicts(block("PASS: hrm-a", "PASS: hrm-b", "PASS: hrm-z"), names, 0);
  assert.deepEqual(unknown.map((result) => result.passed), [false, false], "a line for no selected case fails the run");
  assert.match(unknown[0]?.reason ?? "", /hrm-z/, "and the reason names the line");
  const noBlock = hrmVerdicts("noise\n", names, 0);
  assert.deepEqual(noBlock.map((result) => result.passed), [false, false], "no marker block fails every case");
  assert.match(noBlock[0]?.reason ?? "", /printed no verdicts/, "and the reason says so");
  assert.match(
    hrmVerdicts(`${PASS_FAIL_BEGIN}\nPASS: hrm-a\nPASS: hrm-b\n`, names, 0)[0]?.reason ?? "",
    /printed no verdicts/,
    "a block with no end marker is no block",
  );
  const crashed = hrmVerdicts(block("PASS: hrm-a", "PASS: hrm-b"), names, 3);
  assert.deepEqual(crashed.map((result) => result.passed), [false, false], "a non-zero status with no FAILED line fails every case");
  assert.match(crashed[0]?.reason ?? "", /exited 3 and no case failed/, "and the reason names the status");
  assert.equal(
    hrmVerdicts(block("PASS: hrm-a", "FAILED: hrm-b"), names, 1)[0]?.passed,
    true,
    "a non-zero status with a FAILED line keeps the other verdicts",
  );

  // The entry-point guard.
  const entryDir = join(tmpdir(), `firmware-test-entry-${process.pid}-${process.hrtime.bigint()}`);
  mkdirSync(entryDir, { recursive: true });
  try {
    const modulePath = join(entryDir, "module.ts");
    const otherPath = join(entryDir, "other.ts");
    const linkPath = join(entryDir, "link.ts");
    writeFileSync(modulePath, "export {};\n");
    writeFileSync(otherPath, "export {};\n");
    symlinkSync(modulePath, linkPath);
    const moduleUrl = pathToFileURL(modulePath).href;
    assert.equal(runsAsEntryPoint(moduleUrl, modulePath), true, "the command line names the module");
    assert.equal(runsAsEntryPoint(moduleUrl, linkPath), true, "the command line names a link to the module");
    assert.equal(runsAsEntryPoint(pathToFileURL(linkPath).href, modulePath), true, "the module URL goes through a link");
    assert.equal(runsAsEntryPoint(moduleUrl, otherPath), false, "the command line names another file");
    assert.equal(runsAsEntryPoint(moduleUrl, join(entryDir, "missing.ts")), false, "a missing path gives false");
    assert.equal(runsAsEntryPoint(import.meta.url, undefined), false, "no path gives false, also for the module that runs");
  } finally {
    rmSync(entryDir, { recursive: true, force: true });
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

/**
 * Tell if the command line named the module of `moduleUrl`.
 *
 * A script exports its parts, so another file can import them. An import must
 * run nothing. Only the run from the command line does the work, and this
 * guard is the line between the two.
 *
 * Both sides go through `realpathSync`, because this repository stands behind a
 * symbolic link. An unresolved comparison holds two names of one file apart,
 * and the tool then runs for nobody.
 *
 * Each script passes its own `import.meta.url` and `process.argv[1]`. The
 * second argument has no default value, because an explicit `undefined` would
 * take the default and hide the case of a command line without a path.
 *
 * @param moduleUrl The `import.meta.url` of the module that asks.
 * @param invoked The path that the command line named. Each caller gives
 *   `process.argv[1]`. It is undefined when the command line named no path.
 * @returns True when both name one file, and false in every other case, an
 *   unreadable path among them.
 */
export function runsAsEntryPoint(moduleUrl: string, invoked: string | undefined): boolean {
  if (invoked === undefined) return false;
  try {
    return realpathSync(invoked) === realpathSync(fileURLToPath(moduleUrl));
  } catch {
    return false;
  }
}

if (runsAsEntryPoint(import.meta.url, process.argv[1])) main();
