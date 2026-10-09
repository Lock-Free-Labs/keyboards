#!/usr/bin/env -S npx tsx
/**
 * Run the key timing tests in `tests/` against the real ZMK firmware code.
 *
 * A home row mod is a timing rule, and a fault in a timing rule shows only in
 * the hands. The `hm` behavior once typed a held F as the letter F when the F
 * came less than 180 ms after the last letter. Thus "what?" became "whatf/".
 * Nothing caught that fault, because nothing ran the rule.
 *
 * Each test is a ZMK test case, in the form that the tests of ZMK itself use:
 *
 *   native_sim.keymap        A keymap, and the key presses at fixed times.
 *   events.patterns          A sed script that keeps the lines to compare.
 *   keycode_events.snapshot  The lines that must come out of the run.
 *
 * ZMK builds each case for its `native_sim` test board and runs the result as a
 * program. Each keymap includes `config/homerow-mods.dtsi`, the file that the
 * firmware includes, so a case tests the real timing and not a copy.
 *
 * The script runs `run-test.sh` of ZMK in `zmkfirmware/zmk-build-arm:stable`,
 * the image that builds the firmware, through Docker. The same command runs on
 * a Mac and in GitHub Actions. Each run takes the image of the processor of the
 * Docker server, so no case runs through emulation.
 *
 * Usage:
 *   scripts/zmk-test.ts              Run every test case.
 *   scripts/zmk-test.ts --list       Print the test cases, run nothing.
 *   scripts/zmk-test.ts --self-test  Run the tests for this script.
 *
 * The exit code is the answer, and each code means one thing:
 *   0  Every case passed.
 *   1  A case failed. The diff of each failed case stands above the summary.
 *   2  The script could not answer. Bad usage, no case, no Docker, a failed
 *      setup, or a case with no verdict.
 */
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join, posix } from "node:path";
import assert from "node:assert/strict";

/** The image that builds the firmware. ZMK runs its own tests in the same image. */
const IMAGE = "zmkfirmware/zmk-build-arm:stable";

/**
 * The Docker volume that keeps the west workspace between runs. A new
 * workspace downloads Zephyr and its modules, and that takes minutes.
 */
const WORKSPACE_VOLUME = "zmk-config-corne-west";

/** The directories that the container gets. `config/` holds the manifest and the behavior. */
const SHIPPED_DIRECTORIES = ["config", "tests"] as const;

/** The directory that holds the test cases. */
const TESTS_DIRECTORY = "tests";

/** The file that makes a directory a test case, for `run-test.sh` too. */
const CASE_KEYMAP = "native_sim.keymap";

/** Every file that `run-test.sh` reads from a case. */
const CASE_FILES = [CASE_KEYMAP, "events.patterns", "keycode_events.snapshot"] as const;

/**
 * `run-test.sh` reports a failed case as a pass when the case holds this file.
 * A red case that reads as green is the worst answer, so this file stops a run.
 */
const PENDING_FILE = "pending";

/** The characters that a shipped path can hold. The container script quotes no others. */
const SAFE_PATH = /^[A-Za-z0-9._/-]+$/;

/** The characters that a run ID can hold. */
const SAFE_RUN_ID = /^[A-Za-z0-9-]+$/;

/**
 * The hard limit of one run, in seconds. The container stops itself at this
 * limit, so it stops even when this script is gone.
 */
const RUN_TIMEOUT_SECONDS = 3600;

/** The first word of each verdict line that the container prints. */
const VERDICT_MARK = "ZMK-TEST-VERDICT";

/** The paths of the workspace inside the container. */
const REPO_IN_CONTAINER = "/repo";
const WEST_IN_CONTAINER = "/west";

/** The platforms that Docker Hub lists for the image. */
const IMAGE_PLATFORMS = ["linux/amd64", "linux/arm64"] as const;

/** One platform of the image, in the form that `docker run --platform` takes. */
export type ImagePlatform = (typeof IMAGE_PLATFORMS)[number];

/** The path of one test case, relative to the repository root, with `/` between the parts. */
export type CasePath = string & { readonly __brand: "CasePath" };

/** One file that the container gets, with its path relative to the repository root. */
export interface ShippedFile {
  readonly path: string;
  readonly content: Buffer;
}

/** What the verdict lines of one run say about the cases. */
export interface Outcome {
  readonly passed: readonly CasePath[];
  readonly failed: readonly CasePath[];
  /** The cases with no verdict line. The run stopped before them, or never started. */
  readonly missing: readonly CasePath[];
  /** The cases with more than one verdict line. */
  readonly repeated: readonly CasePath[];
  /** The verdict lines that name no known case. */
  readonly unknown: readonly string[];
  /** The exit status of the container. */
  readonly status: number;
}

/** Stop when a path holds a character that the container script cannot hold. */
function requireSafePath(path: string): void {
  if (!SAFE_PATH.test(path)) {
    throw new Error(`${path}: the path holds a character outside ${SAFE_PATH}`);
  }
}

/** Make a case path from a checked string. */
function asCasePath(path: string): CasePath {
  requireSafePath(path);
  return path as CasePath;
}

/** Compare two names by their code units, so the order is the same on every machine. */
function byName(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Visit every entry below `relative`, in name order, depth first.
 *
 * @param root The repository root.
 * @param relative The directory to walk, relative to `root`.
 * @param visit Gets the path of each entry, relative to `root`, and its kind.
 * @throws When a path holds an unsafe character, or when an entry is not a
 *   plain file or a directory. The script sends plain files only.
 */
function walk(root: string, relative: string, visit: (path: string, kind: "file" | "directory") => void): void {
  const entries = readdirSync(join(root, relative), { withFileTypes: true }).sort((a, b) => byName(a.name, b.name));
  for (const entry of entries) {
    const path = posix.join(relative, entry.name);
    requireSafePath(path);
    if (entry.isDirectory()) {
      visit(path, "directory");
      walk(root, path, visit);
    } else if (entry.isFile()) {
      visit(path, "file");
    } else {
      throw new Error(`${path}: not a plain file or a directory. The script sends plain files only.`);
    }
  }
}

/**
 * Find every test case under `tests/`.
 *
 * A directory is a case when it holds `native_sim.keymap`, which is the rule of
 * `run-test.sh` too. The walk reads the disk, not a list, so a new case needs
 * no entry anywhere and cannot go unseen.
 *
 * @param root The repository root.
 * @returns The cases, sorted.
 * @throws When `tests/` is missing or holds no case, when a case lacks a file
 *   that `run-test.sh` reads, when a case holds `pending`, when a case holds
 *   another case, or when a path holds an unsafe character.
 */
export function discoverCases(root: string): CasePath[] {
  if (!existsSync(join(root, TESTS_DIRECTORY))) {
    throw new Error(`${TESTS_DIRECTORY}/ does not exist under ${root}`);
  }

  const files = new Set<string>();
  const directories: string[] = [];
  walk(root, TESTS_DIRECTORY, (path, kind) => {
    if (kind === "file") {
      files.add(path);
    } else {
      directories.push(path);
    }
  });

  if (files.has(posix.join(TESTS_DIRECTORY, CASE_KEYMAP))) {
    throw new Error(`${TESTS_DIRECTORY}/ holds ${CASE_KEYMAP}. run-test.sh names a case by its path below ${TESTS_DIRECTORY}/.`);
  }

  const cases = directories.filter((dir) => files.has(posix.join(dir, CASE_KEYMAP))).sort(byName);
  if (cases.length === 0) {
    throw new Error(`${TESTS_DIRECTORY}/ holds no test case. A case is a directory that holds ${CASE_KEYMAP}.`);
  }

  for (const dir of cases) {
    for (const name of CASE_FILES) {
      if (!files.has(posix.join(dir, name))) {
        throw new Error(`${dir}: ${name} is missing. run-test.sh reads it.`);
      }
    }
    if (files.has(posix.join(dir, PENDING_FILE))) {
      throw new Error(`${dir}: holds ${PENDING_FILE}. run-test.sh reports a failed case with that file as a pass.`);
    }
    const inner = cases.find((other) => other.startsWith(`${dir}/`));
    if (inner !== undefined) {
      throw new Error(
        `${dir}: holds another case, ${inner}. run-test.sh runs every case below a path, so one verdict covers both.`,
      );
    }
  }

  return cases.map(asCasePath);
}

/**
 * Read every file of `config/` and `tests/`, for the container.
 *
 * The container gets the files through its standard input, not through a
 * mount. A mount depends on the settings of Docker, and a directory that
 * Docker cannot see mounts as an empty directory without a word.
 *
 * @param root The repository root.
 * @returns The files, in name order.
 * @throws When a directory is missing, or when `walk` refuses an entry.
 */
export function shippedFiles(root: string): ShippedFile[] {
  const paths: string[] = [];
  for (const dir of SHIPPED_DIRECTORIES) {
    if (!existsSync(join(root, dir))) {
      throw new Error(`${dir}/ does not exist under ${root}`);
    }
    walk(root, dir, (path, kind) => {
      if (kind === "file") {
        paths.push(path);
      }
    });
  }
  return paths.map((path) => ({ path, content: readFileSync(join(root, path)) }));
}

/**
 * Write the shell script that the container runs.
 *
 * The script writes the shipped files into `/repo`. It brings the west
 * workspace up to date under an exclusive lock, and then it runs each case
 * under a shared lock. The locks let two runs share one workspace: an update
 * never runs under a build of another run. Each run builds into a directory of
 * its own, and removes it at the end.
 *
 * The whole script is one function, and the last line calls it with its input
 * from `/dev/null`. The shell reads a function to its end before it runs it, so
 * no command in the script can read the rest of the script from the input.
 *
 * Each case ends with one verdict line, `ZMK-TEST-VERDICT pass <case>` or
 * `ZMK-TEST-VERDICT fail <case>`. A newline comes first, because the output of
 * a case can end in the middle of a line. A stop signal ends the shell through
 * `exit`, so the build directory goes away on a stop too.
 *
 * @param files The files to write into `/repo`.
 * @param cases The cases to run, in order.
 * @param runId The name of the build directory of this run.
 * @throws When there is no case, or when a path or the run ID is unsafe.
 */
export function containerScript(files: readonly ShippedFile[], cases: readonly CasePath[], runId: string): string {
  if (cases.length === 0) {
    throw new Error("no test case to run. A run that runs nothing reports nothing.");
  }
  if (!SAFE_RUN_ID.test(runId)) {
    throw new Error(`${runId}: a run ID holds letters, digits, and hyphens only`);
  }
  for (const file of files) {
    requireSafePath(file.path);
  }
  for (const path of cases) {
    requireSafePath(path);
  }

  const directories = [...new Set(files.map((file) => posix.dirname(file.path)))].sort(byName);
  const repo = REPO_IN_CONTAINER;
  const west = WEST_IN_CONTAINER;

  return [
    "run_case() {",
    `  if ZMK_SRC_DIR=${west}/zmk/app ZMK_BUILD_DIR="$build" ${west}/zmk/app/run-test.sh "${repo}/$1"; then`,
    `    printf '\\n%s\\n' "${VERDICT_MARK} pass $1"`,
    "  else",
    `    printf '\\n%s\\n' "${VERDICT_MARK} fail $1"`,
    "  fi",
    "}",
    "",
    "main() {",
    "set -eu",
    "",
    "# The files of the repository.",
    ...directories.map((dir) => `mkdir -p '${repo}/${dir}'`),
    ...files.map((file) => `printf '%s' '${file.content.toString("base64")}' | base64 -d > '${repo}/${file.path}'`),
    "",
    "# The west workspace. An update must never run under a build of another run.",
    `mkdir -p ${west}/config ${west}/build`,
    `touch ${west}/.lock`,
    `exec 9<${west}/.lock`,
    "flock -x 9",
    `cp ${repo}/config/west.yml ${west}/config/west.yml`,
    `cd ${west}`,
    "if [ ! -d .west ]; then west init -l config; fi",
    "west update --fetch-opt=--filter=tree:0",
    "flock -s 9",
    "west zephyr-export",
    "",
    "# The cases.",
    `build=${west}/build/${runId}`,
    `trap 'rm -rf "$build"' EXIT`,
    "trap 'exit 143' INT TERM",
    ...cases.map((path) => `run_case '${path}'`),
    "}",
    "",
    "main </dev/null",
    "",
  ].join("\n");
}

/**
 * Read the verdict lines of one run.
 *
 * A verdict line is the whole line, from its first character. A mark in the
 * middle of a line, such as in a command that the output repeats, is not a
 * verdict.
 *
 * @param cases The cases that the run ran.
 * @param output The standard output of the container.
 * @param status The exit status of the container.
 */
export function judge(cases: readonly CasePath[], output: string, status: number): Outcome {
  const known = new Set<string>(cases);
  const verdicts = new Map<string, string[]>();
  const unknown: string[] = [];
  const pattern = new RegExp(`^${VERDICT_MARK} (pass|fail) (\\S+)$`);

  for (const line of output.split(/\r?\n/)) {
    const match = pattern.exec(line);
    if (match === null) {
      continue;
    }
    const [, verdict, path] = match;
    if (!known.has(path)) {
      unknown.push(line);
      continue;
    }
    verdicts.set(path, [...(verdicts.get(path) ?? []), verdict]);
  }

  const of = (path: CasePath): string[] => verdicts.get(path) ?? [];
  return {
    passed: cases.filter((path) => of(path).length === 1 && of(path)[0] === "pass"),
    failed: cases.filter((path) => of(path).length === 1 && of(path)[0] === "fail"),
    missing: cases.filter((path) => of(path).length === 0),
    repeated: cases.filter((path) => of(path).length > 1),
    unknown,
    status,
  };
}

/**
 * Pick the platform of the image that matches the Docker server.
 *
 * The ZMK test board builds a 64-bit program for the processor that runs the
 * build, so the image of the same processor needs no emulation. A Mac with
 * Apple silicon builds for arm64, and GitHub Actions builds for amd64. Both
 * build the same ZMK code from the same image tag.
 *
 * The script names the platform every time. Without a name, Docker takes the
 * image of the tag that it holds, even an image of the other processor.
 *
 * Emulation is no answer. The amd64 image ran through the qemu of colima on
 * an arm64 Mac, and gcc crashed with a segmentation fault in 2 of 3 cases.
 *
 * @param server The output of `docker version` for `{{.Server.Os}}/{{.Server.Arch}}`.
 * @throws When the server is not one of the platforms of the image.
 */
export function imagePlatform(server: string): ImagePlatform {
  const platform = server.trim();
  const match = IMAGE_PLATFORMS.find((known) => known === platform);
  if (match === undefined) {
    throw new Error(
      `the Docker server is ${JSON.stringify(platform)}. The image has the platform ${IMAGE_PLATFORMS.join(" and ")} only.`,
    );
  }
  return match;
}

/**
 * Turn an outcome into the exit code of the script.
 *
 * A run that did not answer for every case gives 2, even when a case failed.
 * A failure among the answers is real, but the silence is the larger fault.
 */
export function exitCode(outcome: Outcome): 0 | 1 | 2 {
  if (outcome.missing.length > 0 || outcome.repeated.length > 0 || outcome.unknown.length > 0) {
    return 2;
  }
  if (outcome.failed.length > 0) {
    return 1;
  }
  return outcome.status === 0 ? 0 : 2;
}

// ---------------------------------------------------------------------------
// Docker
// ---------------------------------------------------------------------------

/**
 * Ask the Docker server for its platform.
 *
 * @returns The platform, such as `linux/arm64`.
 * @throws When Docker does not answer.
 */
function dockerServerPlatform(): string {
  const probe = spawnSync("docker", ["version", "--format", "{{.Server.Os}}/{{.Server.Arch}}"], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  });
  if (probe.error !== undefined || probe.status !== 0) {
    throw new Error("Docker does not answer. Start it first, for example with `colima start`.");
  }
  return probe.stdout;
}

/** A name for the build directory of this run, unique among runs at the same time. */
function newRunId(): string {
  return `${process.pid}-${process.hrtime.bigint()}`;
}

/**
 * Run the script in the container, and show its output as it comes.
 *
 * `timeout` wraps the script inside the container, so the container stops at
 * the limit even when this process is gone. `--rm` then removes it. `--init`
 * gives the container a first process that passes each signal on.
 *
 * @param script The script from `containerScript`.
 * @param platform The platform from `imagePlatform`.
 */
function runInDocker(script: string, platform: ImagePlatform): Promise<{ status: number; output: string }> {
  return runWithScript(
    "docker",
    [
      "run",
      "--rm",
      "--interactive",
      "--init",
      "--platform",
      platform,
      "--volume",
      `${WORKSPACE_VOLUME}:${WEST_IN_CONTAINER}`,
      IMAGE,
      "timeout",
      String(RUN_TIMEOUT_SECONDS),
      "sh",
      "-s",
    ],
    script,
  );
}

/**
 * Start a command, send it a script on standard input, and show its output as it comes.
 *
 * The standard error of the command goes to the standard error of this process.
 *
 * @param command The program to start.
 * @param args The arguments of the program.
 * @param script The text to write to the standard input of the program.
 * @returns A promise for the exit status of the program (128 when a signal
 *   stopped it) and all of its standard output. It rejects when the program
 *   does not start.
 */
function runWithScript(
  command: string,
  args: readonly string[],
  script: string,
): Promise<{ status: number; output: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ["pipe", "pipe", "inherit"] });
    const chunks: Buffer[] = [];
    child.stdout.on("data", (chunk: Buffer) => {
      chunks.push(chunk);
      process.stdout.write(chunk);
    });
    child.on("error", reject);
    child.on("close", (code) => {
      resolve({ status: code ?? 128, output: Buffer.concat(chunks).toString("utf8") });
    });
    // A child that stops before it reads the whole script closes the pipe.
    // The close handler then gives its status. The judge gives exit 2,
    // because no case has a verdict.
    child.stdin.on("error", (error: NodeJS.ErrnoException) => {
      if (error.code !== "EPIPE") {
        reject(error);
      }
    });
    child.stdin.end(script);
  });
}

/** Print one line for each case that did not pass, then the summary. */
function report(outcome: Outcome): void {
  for (const path of outcome.failed) {
    console.error(`FAIL ${path}`);
  }
  for (const path of outcome.missing) {
    console.error(`NO VERDICT ${path}`);
  }
  for (const path of outcome.repeated) {
    console.error(`MORE THAN ONE VERDICT ${path}`);
  }
  for (const line of outcome.unknown) {
    console.error(`VERDICT FOR NO KNOWN CASE: ${line}`);
  }
  const total = outcome.passed.length + outcome.failed.length + outcome.missing.length + outcome.repeated.length;
  console.log(
    `${total} cases: ${outcome.passed.length} passed, ${outcome.failed.length} failed, ` +
      `container status ${outcome.status}`,
  );
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

/**
 * Make a directory tree for one test, run the test, and remove the tree.
 *
 * Each tree gets a new directory with the process ID in its name, so two runs
 * of these tests at the same time never touch the same files.
 */
function withFixture(tree: Record<string, string>, body: (root: string) => void): void {
  const root = mkdtempSync(join(tmpdir(), `zmk-test-${process.pid}-`));
  try {
    for (const [path, content] of Object.entries(tree)) {
      mkdirSync(join(root, posix.dirname(path)), { recursive: true });
      writeFileSync(join(root, path), content);
    }
    body(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

/** Every file of one complete test case, as part of a fixture tree. */
function caseTree(dir: string): Record<string, string> {
  return Object.fromEntries(CASE_FILES.map((name) => [`${dir}/${name}`, `${name}\n`]));
}

/** One verdict line, as the container prints it. */
function verdictLine(verdict: "pass" | "fail", path: string): string {
  return `${VERDICT_MARK} ${verdict} ${path}`;
}

async function selfTest(): Promise<void> {
  // Discovery finds every case, in order, and steps over a shared file.
  withFixture({ ...caseTree("tests/suite/b"), ...caseTree("tests/a"), "tests/suite/keymap.dtsi": "" }, (root) => {
    assert.deepEqual(discoverCases(root), ["tests/a", "tests/suite/b"], "every case, sorted");
  });

  // MUTATION TEST: no case, or no tests directory, stops the run. A run that
  // finds nothing must never print a clean report.
  withFixture({ "tests/suite/keymap.dtsi": "" }, (root) => {
    assert.throws(() => discoverCases(root), /no test case/, "a tests directory with no case fails");
  });
  withFixture({ "config/west.yml": "" }, (root) => {
    assert.throws(() => discoverCases(root), /does not exist/, "a missing tests directory fails");
  });

  // Each file that run-test.sh reads must exist.
  for (const name of CASE_FILES.filter((file) => file !== CASE_KEYMAP)) {
    const tree = caseTree("tests/a");
    delete tree[`tests/a/${name}`];
    withFixture(tree, (root) => {
      assert.throws(() => discoverCases(root), new RegExp(name), `a case without ${name} fails`);
    });
  }

  // MUTATION TEST: run-test.sh reports a failed pending case as a pass, so a
  // pending case stops the run.
  withFixture({ ...caseTree("tests/a"), [`tests/a/${PENDING_FILE}`]: "" }, (root) => {
    assert.throws(() => discoverCases(root), /pending/, "a pending case fails");
  });

  // A case inside a case stops the run, and so does a case at the top.
  withFixture({ ...caseTree("tests/a"), ...caseTree("tests/a/b") }, (root) => {
    assert.throws(() => discoverCases(root), /another case/, "a nested case fails");
  });
  withFixture({ ...caseTree("tests/a"), [`tests/${CASE_KEYMAP}`]: "" }, (root) => {
    assert.throws(() => discoverCases(root), /names a case by its path/, "a case at the top fails");
  });

  // A path that the container script cannot hold stops the run.
  withFixture(caseTree("tests/a b"), (root) => {
    assert.throws(() => discoverCases(root), /character/, "a space in a case path fails");
  });
  withFixture({ ...caseTree("tests/a"), "config/it's.dtsi": "" }, (root) => {
    assert.throws(() => shippedFiles(root), /character/, "a quote in a shipped path fails");
  });

  // The shipped files are every file of config/ and tests/, with the content,
  // and nothing else.
  withFixture({ ...caseTree("tests/a"), "config/west.yml": "manifest\n", "scripts/other.ts": "" }, (root) => {
    const files = shippedFiles(root);
    assert.deepEqual(
      files.map((file) => file.path),
      ["config/west.yml", ...[...CASE_FILES].sort(byName).map((name) => `tests/a/${name}`)],
      "config and tests, in order, and nothing else",
    );
    assert.equal(files[0].content.toString("utf8"), "manifest\n", "the content comes along");
  });
  withFixture(caseTree("tests/a"), (root) => {
    assert.throws(() => shippedFiles(root), /config\/ does not exist/, "a missing config directory fails");
  });

  // The script writes each file, runs each case once and in order, and
  // builds in a directory of its own.
  const manifest = Buffer.from("manifest\n");
  const shipped: ShippedFile[] = [
    { path: "config/west.yml", content: manifest },
    { path: "tests/a/native_sim.keymap", content: Buffer.from("") },
  ];
  const two = [asCasePath("tests/a"), asCasePath("tests/b")];
  const lines = containerScript(shipped, two, "123-456").split("\n");
  assert.deepEqual(
    lines.filter((line) => line.startsWith("run_case ")),
    ["run_case 'tests/a'", "run_case 'tests/b'"],
    "each case runs once, in order",
  );
  assert.ok(
    lines.includes(`printf '%s' '${manifest.toString("base64")}' | base64 -d > '/repo/config/west.yml'`),
    "each file arrives with its content",
  );
  assert.ok(lines.includes("mkdir -p '/repo/tests/a'"), "each directory exists before its files");
  assert.ok(lines.includes("build=/west/build/123-456"), "the run builds in a directory of its own");
  assert.ok(lines.includes("trap 'exit 143' INT TERM"), "a stopped run removes its build directory");
  assert.equal(lines.filter((line) => line !== "").at(-1), "main </dev/null", "no command reads the script");

  // The update runs under the exclusive lock, and the cases run under the
  // shared lock.
  const exclusive = lines.indexOf("flock -x 9");
  const update = lines.indexOf("west update --fetch-opt=--filter=tree:0");
  const shared = lines.indexOf("flock -s 9");
  const firstCase = lines.indexOf("run_case 'tests/a'");
  assert.ok(exclusive >= 0 && exclusive < update, "the update holds the exclusive lock");
  assert.ok(update < shared && shared < firstCase, "the cases hold the shared lock");

  // MUTATION TEST: a script with no case, an unsafe run ID, or an unsafe path
  // is refused.
  assert.throws(() => containerScript(shipped, [], "1"), /no test case/, "no case fails");
  assert.throws(() => containerScript(shipped, two, "1; rm -rf /"), /run ID/, "an unsafe run ID fails");
  assert.throws(
    () => containerScript([{ path: "config/a'b", content: manifest }], two, "1"),
    /character/,
    "an unsafe file path fails",
  );

  // Every case passed.
  const allPass = judge(two, ["noise", verdictLine("pass", "tests/a"), verdictLine("pass", "tests/b")].join("\n"), 0);
  assert.deepEqual(allPass.passed, two, "both cases passed");
  assert.equal(exitCode(allPass), 0, "every case passed gives 0");

  // One case failed.
  const oneFail = judge(two, [verdictLine("pass", "tests/a"), verdictLine("fail", "tests/b")].join("\n"), 0);
  assert.deepEqual(oneFail.failed, ["tests/b"], "the failed case is named");
  assert.equal(exitCode(oneFail), 1, "a failed case gives 1");

  // MUTATION TEST: a run that printed no verdict never reads as clean, even
  // when the container stopped with status 0.
  const silent = judge(two, "", 0);
  assert.deepEqual(silent.missing, two, "both cases have no verdict");
  assert.equal(exitCode(silent), 2, "no verdict gives 2");
  assert.equal(exitCode(judge(two, "", 1)), 2, "a failed setup gives 2");

  // A missing verdict outranks a failure: the run did not answer for every case.
  const partial = judge(two, verdictLine("fail", "tests/a"), 124);
  assert.deepEqual(partial.missing, ["tests/b"], "the case with no verdict is named");
  assert.equal(exitCode(partial), 2, "a partial run gives 2");

  // A verdict for an unknown case, or two verdicts for one case, is a broken run.
  const extra = judge(
    two,
    [verdictLine("pass", "tests/a"), verdictLine("pass", "tests/b"), verdictLine("pass", "tests/c")].join("\n"),
    0,
  );
  assert.equal(extra.unknown.length, 1, "the unknown verdict is kept");
  assert.equal(exitCode(extra), 2, "an unknown verdict gives 2");
  const twice = judge(
    two,
    [verdictLine("pass", "tests/a"), verdictLine("fail", "tests/a"), verdictLine("pass", "tests/b")].join("\n"),
    0,
  );
  assert.deepEqual(twice.repeated, ["tests/a"], "the case with two verdicts is named");
  assert.equal(exitCode(twice), 2, "two verdicts for one case give 2");

  // A mark in the middle of a line is not a verdict.
  const echoed = judge(two, [`+ echo ${verdictLine("pass", "tests/a")}`, verdictLine("pass", "tests/b")].join("\n"), 0);
  assert.deepEqual(echoed.missing, ["tests/a"], "an echoed mark is not a verdict");
  assert.equal(exitCode(echoed), 2, "an echoed mark gives 2");

  // A container that stopped with an error after every verdict passed did not answer.
  assert.equal(
    exitCode(judge(two, [verdictLine("pass", "tests/a"), verdictLine("pass", "tests/b")].join("\n"), 1)),
    2,
    "an error after the verdicts gives 2",
  );

  // The image matches the processor of the Docker server, so no case runs
  // through emulation.
  assert.equal(imagePlatform("linux/arm64\n"), "linux/arm64", "an arm64 server gets the arm64 image");
  assert.equal(imagePlatform("linux/amd64\n"), "linux/amd64", "an amd64 server gets the amd64 image");

  // MUTATION TEST: a server that the image does not serve stops the run, and
  // never falls back to the image of another processor.
  for (const server of ["linux/arm", "linux/386", "windows/amd64", ""]) {
    assert.throws(() => imagePlatform(server), /platform/, `the server ${JSON.stringify(server)} fails`);
  }

  // A line that ends in a carriage return still reads.
  assert.equal(
    exitCode(judge(two, `${verdictLine("pass", "tests/a")}\r\n${verdictLine("pass", "tests/b")}\r\n`, 0)),
    0,
    "a carriage return does not hide a verdict",
  );

  // A child that stops before it reads the script must not crash the runner.
  // The child gives its own status, and no case has a verdict.
  const early = await runWithScript(process.execPath, ["-e", "process.exit(3)"], "x".repeat(1024 * 1024));
  assert.equal(early.status, 3, "a child that exits before it reads the script gives its own status");
  assert.equal(
    exitCode(judge(two, early.output, early.status)),
    2,
    "a container that reads no script gives 2",
  );

  // A child that reads the whole script gets all of it.
  const reader = await runWithScript(
    process.execPath,
    ["-e", "let n=0;process.stdin.on('data',c=>{n+=c.length}).on('end',()=>process.stdout.write(String(n)+'\\n'))"],
    "x".repeat(1024 * 1024),
  );
  assert.equal(reader.status, 0, "a child that reads the whole script exits with 0");
  assert.equal(reader.output, "1048576\n", "a large script arrives whole");

  console.log("self-test: all assertions passed");
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const mode = args[0] ?? "--run";

  if (args.length > 1 || !["--run", "--list", "--self-test"].includes(mode)) {
    console.error(`unknown arguments: ${args.join(" ")}`);
    console.error("use no argument, --list, or --self-test");
    process.exitCode = 2;
    return;
  }

  if (mode === "--self-test") {
    await selfTest();
    return;
  }

  const root = execFileSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf8" }).trim();
  const cases = discoverCases(root);

  if (mode === "--list") {
    for (const path of cases) {
      console.log(path);
    }
    console.log(`${cases.length} cases`);
    return;
  }

  const platform = imagePlatform(dockerServerPlatform());
  console.log(`image ${IMAGE}, platform ${platform}`);
  const script = containerScript(shippedFiles(root), cases, newRunId());
  const { status, output } = await runInDocker(script, platform);
  const outcome = judge(cases, output, status);
  report(outcome);
  process.exitCode = exitCode(outcome);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 2;
});
