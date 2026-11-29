#!/usr/bin/env -S npx tsx
/**
 * Pair a wireless keyboard, the Corne or the Sofle, with this Mac when System
 * Settings > Bluetooth shows the keyboard with no Connect button.
 *
 * On 2026-11-28, macOS 27.2 showed `SofleWireless` with no Connect button. The
 * keyboard had no bond, and it advertised as a connectable keyboard. "Forget
 * This Device", `BT_CLR`, a restart of `bluetoothd`, and a flash of
 * `settings_reset` did not help. A small Swift program paired the keyboard in
 * 4 seconds.
 *
 * `scripts/pair/pair-ble.swift` is that program. It connects to the keyboard
 * with CoreBluetooth and reads the RPC value of the ZMK Studio service. That
 * value has `BT_GATT_PERM_READ_ENCRYPT`, thus macOS must pair to read it, and
 * macOS shows its "Just Works" pairing dialog. The program also reads the
 * Battery Level value `2A19` and prints it. It writes nothing to the keyboard,
 * and it reads no other value. When the Mac already holds a bond, the read
 * works with no dialog.
 *
 * Each command names the keyboard, `corne` or `sofle`. The script picks no
 * keyboard, the same as `scripts/flash.ts`. It reads the Bluetooth name from
 * `CONFIG_ZMK_KEYBOARD_NAME` in `config/<keyboard>.conf`, thus the name has
 * one source.
 *
 * The script compiles the program into a directory under the temporary
 * directory of the OS. The name of that directory holds the SHA-256 of
 * `pair-ble.swift` and `Info.plist`. Thus a change of either file gives a new
 * compile, and the next run with the same files uses the same program. The
 * compile embeds `Info.plist` in the program, because macOS stops a program
 * that uses Bluetooth with no `NSBluetoothAlwaysUsageDescription`.
 *
 * macOS gives the Bluetooth permission (TCC) to the app that is responsible
 * for a process. Under Zellij, no app with a window is responsible, because
 * the parent of the Zellij server is `launchd`. CoreBluetooth then gives
 * `.unauthorized`, and macOS shows no prompt. Thus the script writes a
 * `.command` file and opens it with `open -a Terminal`. Terminal is then the
 * responsible app, and macOS asks one time for the permission of Terminal. The
 * `.command` file copies the output of the program to a log with `tee`. The
 * last line of the log is `exit code <N>`. The script waits at most 150 seconds
 * for that line, prints the log, and exits with the code of the program.
 *
 * `--here` runs the program as a child of this process, with no Terminal
 * window. Use it in a terminal app that has the Bluetooth permission.
 *
 * Usage (`<kb>` is `corne` or `sofle`):
 *   scripts/pair.ts <kb>           Pair the keyboard through a Terminal window.
 *   scripts/pair.ts <kb> --here    Pair the keyboard from this terminal.
 *   scripts/pair.ts --self-test    Run the tests of this script.
 *
 * The exit code is the answer, and each code means one thing:
 *   0  The encrypted read worked. The Mac and the keyboard are paired.
 *   1  The tool failed: the usage, the compile, `open`, or no last log line in
 *      150 s. A code of the program that is not in this table also gives 1,
 *      and the message names that code.
 *   2  The keyboard connected, but the connection, the service discovery, or
 *      the Studio service failed.
 *   3  No Bluetooth permission, or Bluetooth is off.
 *   4  No pairing in 120 s. The message tells if the program found the
 *      keyboard.
 */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

import { parseKconfig, runsAsEntryPoint } from "./firmware-test.ts";
import { isKeyboard, type Keyboard, KEYBOARDS, SOFLE } from "./get-firmware.ts";
import { repoRoot, runChild } from "./keymap-image.ts";

/** The option that runs the tests of this script. */
export const SELF_TEST_OPTION = "--self-test";

/** The option that runs the program in this process, with no Terminal window. */
export const HERE_OPTION = "--here";

/** The command that a person types, for the messages. */
const SCRIPT_COMMAND = "./scripts/pair.ts";

/** The exit code of each failure of the tool itself. */
export const TOOL_FAILED = 1;

/** The line that tells a person how to run this script. */
const USAGE = `Usage: ${SCRIPT_COMMAND} <${KEYBOARDS.join("|")}> [${HERE_OPTION}], or ${SCRIPT_COMMAND} ${SELF_TEST_OPTION}.`;

/** What the command line asks for. */
export type Command =
  | { readonly kind: "self-test" }
  | { readonly kind: "pair"; readonly keyboard: Keyboard; readonly here: boolean };

/**
 * Read the command line.
 *
 * @param args The arguments after the name of the script.
 * @returns The command.
 * @throws Error When the arguments name no keyboard, an unknown keyboard, two
 *   keyboards, an unknown option, or an option two times, or when
 *   `--self-test` does not stand alone. The message names each keyboard.
 */
export function parseArgs(args: readonly string[]): Command {
  const keyboards = KEYBOARDS.join(" or ");
  let keyboard: Keyboard | null = null;
  let here = false;
  let selfTest = false;
  for (const arg of args) {
    if (arg === SELF_TEST_OPTION || arg === HERE_OPTION) {
      const seen = arg === SELF_TEST_OPTION ? selfTest : here;
      if (seen) throw new Error(`${arg} stands two times. ${USAGE}`);
      if (arg === SELF_TEST_OPTION) selfTest = true;
      else here = true;
      continue;
    }
    if (arg.startsWith("-")) throw new Error(`${arg} is not an option of this script. ${USAGE}`);
    if (!isKeyboard(arg)) throw new Error(`"${arg}" is not a keyboard. Name ${keyboards}. ${USAGE}`);
    if (keyboard !== null) throw new Error(`the command names two keyboards, ${keyboard} and ${arg}. Name one. ${USAGE}`);
    keyboard = arg;
  }
  if (selfTest) {
    if (args.length !== 1) throw new Error(`${SELF_TEST_OPTION} stands alone. ${USAGE}`);
    return { kind: "self-test" };
  }
  if (keyboard === null) throw new Error(`the command names no keyboard. Name ${keyboards}. ${USAGE}`);
  return { kind: "pair", keyboard, here };
}

// ---------------------------------------------------------------------------
// The Bluetooth name
// ---------------------------------------------------------------------------

/** The Kconfig symbol that holds the Bluetooth name of a keyboard. */
export const NAME_SYMBOL = "CONFIG_ZMK_KEYBOARD_NAME";

/**
 * Find the `.conf` file of a keyboard.
 *
 * @param root The root of the checkout.
 * @param keyboard The keyboard.
 * @returns The path of `config/<keyboard>.conf`.
 */
export function confPathOf(root: string, keyboard: Keyboard): string {
  return join(root, "config", `${keyboard}.conf`);
}

/**
 * Read the Bluetooth name of a keyboard from its `.conf` file.
 *
 * The value of `CONFIG_ZMK_KEYBOARD_NAME` is the name that the keyboard
 * advertises. This function is the one source of the name in this script.
 *
 * @param root The root of the checkout.
 * @param keyboard The keyboard.
 * @returns The Bluetooth name, with no quotes.
 * @throws Error When the file is missing, when it does not set the symbol,
 *   when the name is empty, or when the name holds a quote or a backslash.
 *   Kconfig reads those two characters as an escape, and this script does not.
 */
export function bluetoothNameOf(root: string, keyboard: Keyboard): string {
  const path = confPathOf(root, keyboard);
  const shown = relative(root, path);
  let text: string;
  try {
    text = readFileSync(path, "utf8");
  } catch (error) {
    throw new Error(`cannot read ${shown}, which gives the Bluetooth name: ${messageOf(error)}`);
  }
  const name = parseKconfig(text).get(NAME_SYMBOL);
  if (name === undefined) throw new Error(`${shown} sets no ${NAME_SYMBOL}, thus the Bluetooth name is not known`);
  if (name === "") throw new Error(`${shown} gives an empty ${NAME_SYMBOL}`);
  if (/["\\]/.test(name)) {
    throw new Error(`the ${NAME_SYMBOL} of ${shown} holds a quote or a backslash. This script does not read the escapes of Kconfig.`);
  }
  return name;
}

// ---------------------------------------------------------------------------
// The program and its compile
// ---------------------------------------------------------------------------

/** The directory of the Swift program, relative to the root of the checkout. */
export const PAIR_DIR = join("scripts", "pair");

/** The source of the program. */
export const SWIFT_FILE = "pair-ble.swift";

/** The property list that the compile embeds in the program. */
export const PLIST_FILE = "Info.plist";

/** The name of the compiled program. */
export const PROGRAM_NAME = "pair-ble";

/** The start of the name of each cache directory. The SHA-256 comes after it. */
export const CACHE_PREFIX = "keyboards-pair-ble-";

/** The start of the name of each directory where one compile runs. */
const BUILD_PREFIX = "keyboards-pair-build-";

/** The bytes of the two files that make the program. */
export interface Sources {
  readonly swift: Buffer;
  readonly plist: Buffer;
}

/**
 * Read the two files that make the program.
 *
 * @param root The root of the checkout.
 * @returns The bytes of `pair-ble.swift` and `Info.plist`.
 */
export function readSources(root: string): Sources {
  return {
    swift: readFileSync(join(root, PAIR_DIR, SWIFT_FILE)),
    plist: readFileSync(join(root, PAIR_DIR, PLIST_FILE)),
  };
}

/**
 * Name the cache directory of the program.
 *
 * @param sources The bytes of the two files.
 * @returns `keyboards-pair-ble-` and the SHA-256 of both files, in hex.
 */
export function cacheDirName(sources: Sources): string {
  const hash = createHash("sha256");
  // The name and the length of each file go into the hash before its bytes.
  // Thus a byte that moves from one file to the other changes the hash.
  for (const [name, bytes] of [
    [SWIFT_FILE, sources.swift],
    [PLIST_FILE, sources.plist],
  ] as const) {
    hash.update(`${name}\0${bytes.length}\0`);
    hash.update(bytes);
  }
  return `${CACHE_PREFIX}${hash.digest("hex")}`;
}

/**
 * Give the arguments of `swiftc` for one compile.
 *
 * @param swift The path of `pair-ble.swift`.
 * @param plist The path of `Info.plist`.
 * @param out The path of the program to write.
 * @returns The arguments, after `swiftc`.
 */
export function compileArgs(swift: string, plist: string, out: string): string[] {
  return ["-O", "-o", out, swift, "-Xlinker", "-sectcreate", "-Xlinker", "__TEXT", "-Xlinker", "__info_plist", "-Xlinker", plist];
}

/** Run one compile. The tool gives `swiftc`, and the tests give a fake. */
export type Compile = (args: readonly string[]) => void;

/** What {@link ensureProgram} needs. */
export interface ProgramPlace {
  /** The root of the checkout, which holds `scripts/pair/`. */
  readonly root: string;
  /** The directory that holds each cache directory. The tool gives the temporary directory of the OS. */
  readonly cacheBase: string;
  readonly compile: Compile;
  readonly say: (text: string) => void;
}

/**
 * Find the compiled program, and compile it when its cache directory has no
 * program.
 *
 * The compile runs in a directory of its own, on copies of the bytes that gave
 * the hash. Thus the program always holds the files that its name gives. The
 * program then moves into the cache directory with one rename, thus a second
 * run at the same time never sees half a program.
 *
 * @param place The checkout, the cache, and the compile.
 * @returns The path of the program, and whether this call compiled it.
 * @throws Error When the compile fails, or when it writes no program.
 */
export function ensureProgram(place: ProgramPlace): { readonly program: string; readonly compiled: boolean } {
  const sources = readSources(place.root);
  const dir = join(place.cacheBase, cacheDirName(sources));
  const program = join(dir, PROGRAM_NAME);
  if (existsSync(program)) return { program, compiled: false };

  place.say(`compiling ${join(PAIR_DIR, SWIFT_FILE)} into ${dir}`);
  const build = mkdtempSync(join(place.cacheBase, BUILD_PREFIX));
  try {
    const swift = join(build, SWIFT_FILE);
    const plist = join(build, PLIST_FILE);
    const built = join(build, PROGRAM_NAME);
    writeFileSync(swift, sources.swift);
    writeFileSync(plist, sources.plist);
    place.compile(compileArgs(swift, plist, built));
    if (!existsSync(built)) throw new Error(`the compile of ${SWIFT_FILE} wrote no program`);
    mkdirSync(dir, { recursive: true });
    renameSync(built, program);
  } finally {
    rmSync(build, { recursive: true, force: true });
  }
  return { program, compiled: true };
}

// ---------------------------------------------------------------------------
// The `.command` file
// ---------------------------------------------------------------------------

/**
 * Quote one word for `sh`.
 *
 * @param value Any text. It can hold a space, a quote, or a newline.
 * @returns The text in single quotes. Each single quote of the text becomes `'\''`.
 */
export function shellQuote(value: string): string {
  return `'${value.replaceAll("'", `'\\''`)}'`;
}

/**
 * Give the text of the `.command` file that Terminal runs.
 *
 * The file is POSIX `sh`. It runs the program with the name, and the output
 * and the errors of the program go to `tee`, which copies them to the log. A
 * line `exit code <N>` comes after the program stops, and it goes through the
 * same `tee`. Thus that line is the last line of the log.
 *
 * @param program The path of the compiled program.
 * @param name The Bluetooth name of the keyboard.
 * @param log The path of the log.
 * @returns The text of the file.
 */
export function commandFileText(program: string, name: string, log: string): string {
  return [
    "#!/bin/sh",
    `# ${SCRIPT_COMMAND} wrote this file. It runs the program, and tee copies the output to the log.`,
    `{ ${shellQuote(program)} ${shellQuote(name)} 2>&1; echo "exit code $?"; } | tee ${shellQuote(log)}`,
    "",
  ].join("\n");
}

// ---------------------------------------------------------------------------
// The log
// ---------------------------------------------------------------------------

/** The form of the last line of each log. The `.command` file writes it after the program stops. */
const EXIT_LINE = /^exit code (\d+)$/;

/**
 * Read the exit code of the program from the last line of its log.
 *
 * The line counts only when its newline stands after it. Before that, the
 * read can see a part of the line, for example `exit code 13` of
 * `exit code 137`.
 *
 * @param log The text of the log, as far as `tee` wrote it.
 * @returns The exit code, or `null` while the log has no complete last line
 *   `exit code <N>`.
 */
export function exitCodeOf(log: string): number | null {
  if (!log.endsWith("\n")) return null;
  const last = log.slice(0, -1).split("\n").at(-1) ?? "";
  const match = EXIT_LINE.exec(last);
  return match === null ? null : Number(match[1]);
}

// ---------------------------------------------------------------------------
// The run in Terminal
// ---------------------------------------------------------------------------

/** The bound of the wait for the last line of the log. The program stops itself after 120 s. */
export const WAIT_BOUND_MS = 150_000;

/** The time between two reads of the log. */
export const POLL_MS = 250;

/** The time between two lines that show the seconds that remain. */
export const TICK_MS = 10_000;

/** The name of the `.command` file in the run directory. */
export const COMMAND_FILE = "pair-ble.command";

/** The name of the log in the run directory. */
export const LOG_FILE = "pair-ble.log";

/** The codes of the program that the table of the header names. Each other code gives 1. */
export const PROGRAM_CODES: ReadonlySet<number> = new Set([0, 2, 3, 4]);

/** What {@link runInTerminal} needs. */
export interface TerminalRun {
  /** The path of the compiled program. */
  readonly program: string;
  /** The Bluetooth name of the keyboard. */
  readonly name: string;
  /** An empty directory for the `.command` file and the log. */
  readonly runDir: string;
  /** Open the `.command` file. The tool gives `open -a Terminal`, and the tests give a fake. */
  readonly open: (commandFile: string) => void;
  readonly boundMs: number;
  readonly pollMs: number;
  readonly tickMs: number;
  readonly say: (text: string) => void;
}

/** What one run in Terminal gave. */
export interface TerminalOutcome {
  /** The exit code of the program, or `null` when the bound expired first. */
  readonly programCode: number | null;
  /** The text of the log, as far as `tee` wrote it. */
  readonly log: string;
  /** The path of the log. */
  readonly logPath: string;
}

/**
 * Write the `.command` file, open it, and wait for the last line of the log.
 *
 * @param run The program, the name, the directory, the opener, and the bounds.
 * @returns The exit code of the program and the log, or no code when the
 *   bound expired.
 * @throws Error When the opener fails.
 */
export async function runInTerminal(run: TerminalRun): Promise<TerminalOutcome> {
  const commandFile = join(run.runDir, COMMAND_FILE);
  const logPath = join(run.runDir, LOG_FILE);
  // Terminal runs a .command file through its shebang, thus the file must be executable.
  writeFileSync(commandFile, commandFileText(run.program, run.name, logPath), { mode: 0o700 });
  run.say(`Terminal runs ${PROGRAM_NAME} for ${run.name}. The wait for the last line of the log has a bound of ${seconds(run.boundMs)} s.`);
  run.open(commandFile);

  const deadline = Date.now() + run.boundMs;
  let nextTick = Date.now() + run.tickMs;
  for (;;) {
    const log = readLog(logPath);
    const programCode = exitCodeOf(log);
    const now = Date.now();
    if (programCode !== null || now >= deadline) return { programCode, log, logPath };
    if (now >= nextTick) {
      run.say(`${seconds(deadline - now)} s remain`);
      nextTick += run.tickMs;
    }
    await sleep(Math.min(run.pollMs, deadline - now));
  }
}

/** Whole seconds, rounded up, for a message. */
function seconds(ms: number): number {
  return Math.ceil(ms / 1000);
}

/** Read the log, or give an empty text while `tee` has not made it. */
function readLog(path: string): string {
  try {
    return readFileSync(path, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return "";
    throw error;
  }
}

/**
 * Give the exit code of the tool for an exit code of the program.
 *
 * @param code The exit code of the program.
 * @param io Where the message goes.
 * @returns The code when the table of the header names it. Otherwise 1, with
 *   a message that names the code.
 */
function programExitCode(code: number, io: Io): number {
  if (PROGRAM_CODES.has(code)) return code;
  io.err(`the program exited with code ${code}, which is not in the table of exit codes in the header of ${SCRIPT_COMMAND}`);
  return TOOL_FAILED;
}

/**
 * Print the log, and give the exit code of the tool.
 *
 * @param outcome What the run in Terminal gave.
 * @param boundMs The bound of the wait, for the message.
 * @param io Where the text goes.
 * @returns The code of the program when the table names it. Otherwise 1, with
 *   a message that names the reason.
 */
export function finishTerminalRun(outcome: TerminalOutcome, boundMs: number, io: Io): number {
  if (outcome.log !== "") io.out(outcome.log.replace(/\n$/, ""));
  if (outcome.programCode === null) {
    io.err(
      `the log has no last line "exit code <N>" after ${seconds(boundMs)} s. ` +
        `The program can still run in Terminal. The log is ${outcome.logPath}.`,
    );
    return TOOL_FAILED;
  }
  return programExitCode(outcome.programCode, io);
}

// ---------------------------------------------------------------------------
// The run
// ---------------------------------------------------------------------------

/** Where the script writes its text. The tests give their own. */
export interface Io {
  readonly out: (text: string) => void;
  readonly err: (text: string) => void;
}

/** The text of an error, with no stack. */
function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** The app that runs the `.command` file, and that holds the Bluetooth permission. */
const TERMINAL_APP = "Terminal";

/** The start of the name of each run directory, which holds the `.command` file and the log. */
const RUN_PREFIX = "keyboards-pair-run-";

/** Compile with `swiftc`. */
const swiftc: Compile = (args) => {
  try {
    runChild("swiftc", args);
  } catch (error) {
    throw new Error(`the compile of ${SWIFT_FILE} failed. swiftc comes with the Xcode command line tools: xcode-select --install. ${messageOf(error)}`);
  }
};

/** Open a `.command` file in Terminal. */
function openInTerminal(commandFile: string): void {
  runChild("open", ["-a", TERMINAL_APP, commandFile]);
}

/**
 * Pair one keyboard: compile the program, run it, and give its exit code.
 *
 * @param keyboard The keyboard.
 * @param here True to run the program as a child of this process, with no Terminal window.
 * @param io Where the text goes.
 * @returns The exit code of the tool.
 * @throws Error When this is not macOS, or when the name, the compile, or `open` fails.
 */
async function pair(keyboard: Keyboard, here: boolean, io: Io): Promise<number> {
  if (process.platform !== "darwin") throw new Error(`${SCRIPT_COMMAND} runs only on macOS, because the program uses CoreBluetooth`);
  const root = repoRoot();
  const name = bluetoothNameOf(root, keyboard);
  const { program } = ensureProgram({ root, cacheBase: tmpdir(), compile: swiftc, say: io.out });
  const app = here ? "this terminal app" : TERMINAL_APP;
  io.out(`pairing ${name}. If macOS asks for the Bluetooth permission of ${app}, click "Allow". When macOS asks to pair ${name}, click "Connect".`);

  if (here) {
    const done = runChild(program, [name], { inherit: true, acceptStatus: true });
    return programExitCode(done.status, io);
  }

  const runDir = mkdtempSync(join(tmpdir(), RUN_PREFIX));
  let outcome: TerminalOutcome;
  try {
    outcome = await runInTerminal({ program, name, runDir, open: openInTerminal, boundMs: WAIT_BOUND_MS, pollMs: POLL_MS, tickMs: TICK_MS, say: io.out });
  } catch (error) {
    rmSync(runDir, { recursive: true, force: true });
    throw error;
  }
  const code = finishTerminalRun(outcome, WAIT_BOUND_MS, io);
  // The program stopped, and the log is printed. When the bound expired, the
  // program can still write the log, thus the directory stays.
  if (outcome.programCode !== null) rmSync(runDir, { recursive: true, force: true });
  return code;
}

/**
 * Run the command that the arguments name.
 *
 * @param args The arguments after the name of the script.
 * @param io Where the text goes.
 * @returns The exit code. Each failure of the tool gives 1, with its message
 *   on `io.err`.
 */
export async function main(args: readonly string[], io: Io): Promise<number> {
  try {
    const command = parseArgs(args);
    if (command.kind === "self-test") {
      await selfTest();
      io.out("self-test: all assertions passed");
      return 0;
    }
    return await pair(command.keyboard, command.here, io);
  } catch (error) {
    io.err(messageOf(error));
    return TOOL_FAILED;
  }
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

/** An `Io` that keeps the text, for a test. */
function memoryIo(): Io & { readonly outText: () => string; readonly errText: () => string } {
  const out: string[] = [];
  const err: string[] = [];
  return {
    out: (text) => out.push(text),
    err: (text) => err.push(text),
    outText: () => out.join("\n"),
    errText: () => err.join("\n"),
  };
}

/** The tests of the parse of the arguments. */
async function parseTest(): Promise<void> {
  assert.deepEqual(parseArgs(["sofle"]), { kind: "pair", keyboard: "sofle", here: false }, "sofle parses");
  assert.deepEqual(parseArgs(["corne"]), { kind: "pair", keyboard: "corne", here: false }, "corne parses");
  assert.deepEqual(parseArgs(["corne", HERE_OPTION]), { kind: "pair", keyboard: "corne", here: true }, "--here parses");
  assert.deepEqual(parseArgs([HERE_OPTION, "sofle"]), { kind: "pair", keyboard: "sofle", here: true }, "--here goes at each place");
  assert.deepEqual(parseArgs([SELF_TEST_OPTION]), { kind: "self-test" }, "--self-test parses");

  const eachKeyboard = (message: string): void => {
    for (const keyboard of KEYBOARDS) assert.match(message, new RegExp(`\\b${keyboard}\\b`), `the message names ${keyboard}`);
  };
  const refused = (args: readonly string[], pattern: RegExp): string => {
    let message = "";
    assert.throws(
      () => parseArgs(args),
      (error: unknown) => {
        message = messageOf(error);
        return pattern.test(message);
      },
      `${JSON.stringify(args)} is refused with ${String(pattern)}`,
    );
    return message;
  };

  // No default keyboard: a command with no keyboard stops, and names each one.
  eachKeyboard(refused([], /names no keyboard/));
  eachKeyboard(refused([HERE_OPTION], /names no keyboard/));
  eachKeyboard(refused(["lily58"], /"lily58" is not a keyboard/));
  refused(["sofle", "corne"], /two keyboards/);
  refused(["sofle", "--hre"], /--hre is not an option/);
  refused(["sofle", HERE_OPTION, HERE_OPTION], /--here stands two times/);
  refused([SELF_TEST_OPTION, "sofle"], /--self-test stands alone/);

  // The tool exits 1 for a bad usage, and the message names each keyboard.
  for (const args of [[], ["lily58"]]) {
    const io = memoryIo();
    assert.equal(await main(args, io), TOOL_FAILED, `${JSON.stringify(args)} exits 1`);
    eachKeyboard(io.errText());
    assert.equal(io.outText(), "", `${JSON.stringify(args)} writes nothing to stdout`);
  }
}

/**
 * Make a directory that is unique to this process and this call.
 *
 * @param label The start of the name. It can hold a space.
 * @returns The path of the new, empty directory. The caller removes it.
 */
function uniqueDir(label: string): string {
  const dir = join(tmpdir(), `${label}-${process.pid}-${process.hrtime.bigint()}`);
  mkdirSync(dir, { recursive: true });
  return dir;
}

/** The tests of the read of the Bluetooth name. */
function nameTest(): void {
  const root = uniqueDir("pair-conf");
  try {
    mkdirSync(join(root, "config"));
    const conf = confPathOf(root, SOFLE);
    assert.equal(conf, join(root, "config", "sofle.conf"), "the path is config/<keyboard>.conf");

    const readWith = (text: string): string => {
      writeFileSync(conf, text);
      return bluetoothNameOf(root, SOFLE);
    };
    const fixture = [
      "# A comment names CONFIG_ZMK_KEYBOARD_NAME=\"Not This\"",
      "CONFIG_ZMK_SLEEP=y",
      `${NAME_SYMBOL}="Test Board"`,
      "CONFIG_ZMK_STUDIO=y",
      "",
    ].join("\n");
    assert.equal(readWith(fixture), "Test Board", "the name comes from the symbol, with no quotes");

    // Kconfig takes the last value of a symbol, and so does this script.
    assert.equal(readWith(`${NAME_SYMBOL}="First"\n${NAME_SYMBOL}="Last"\n`), "Last", "the last value wins");

    const refused = (text: string, pattern: RegExp, what: string): void => {
      assert.throws(() => readWith(text), pattern, what);
    };
    refused("CONFIG_ZMK_SLEEP=y\n", new RegExp(`sofle\\.conf sets no ${NAME_SYMBOL}`), "a file with no name stops");
    refused(`${NAME_SYMBOL}=""\n`, /empty/, "an empty name stops");
    refused(`${NAME_SYMBOL}="A\\"B"\n`, /quote or a backslash/, "an escape stops");

    rmSync(conf);
    assert.throws(() => bluetoothNameOf(root, SOFLE), /sofle\.conf/, "a missing file stops, and names the file");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }

  // The real files give one name for each keyboard. The test does not write
  // the names: config/<keyboard>.conf is their one source.
  const names = KEYBOARDS.map((keyboard) => bluetoothNameOf(repoRoot(), keyboard));
  for (const name of names) assert.ok(name.length > 0, "each real keyboard has a name");
  assert.equal(new Set(names).size, KEYBOARDS.length, "each keyboard has its own name");
}

/** The tests of the cache name and of the compile. */
function compileTest(): void {
  const sources = (swift: string, plist: string): Sources => ({ swift: Buffer.from(swift), plist: Buffer.from(plist) });
  const name = cacheDirName(sources("a swift file", "a plist"));
  assert.match(name, new RegExp(`^${CACHE_PREFIX}[0-9a-f]{64}$`), "the name holds a SHA-256 in hex");
  assert.equal(cacheDirName(sources("a swift file", "a plist")), name, "the same bytes give the same name");
  assert.notEqual(cacheDirName(sources("a swift file!", "a plist")), name, "a change of the Swift file gives a new name");
  assert.notEqual(cacheDirName(sources("a swift file", "a plist!")), name, "a change of Info.plist gives a new name");
  assert.notEqual(
    cacheDirName(sources("ab", "c")),
    cacheDirName(sources("a", "bc")),
    "a byte that moves from one file to the other gives a new name",
  );
  assert.match(cacheDirName(readSources(repoRoot())), new RegExp(`^${CACHE_PREFIX}[0-9a-f]{64}$`), "the real files give a name");

  // The command of issue #57, which compiled the program that paired the Sofle.
  assert.deepEqual(
    compileArgs("/s/pair-ble.swift", "/s/Info.plist", "/o/pair-ble"),
    ["-O", "-o", "/o/pair-ble", "/s/pair-ble.swift", "-Xlinker", "-sectcreate", "-Xlinker", "__TEXT", "-Xlinker", "__info_plist", "-Xlinker", "/s/Info.plist"],
    "the compile embeds Info.plist in the __info_plist section",
  );

  const root = uniqueDir("pair-compile-root");
  const cacheBase = uniqueDir("pair-compile-cache");
  try {
    mkdirSync(join(root, PAIR_DIR), { recursive: true });
    const write = (swift: string, plist: string): void => {
      writeFileSync(join(root, PAIR_DIR, SWIFT_FILE), swift);
      writeFileSync(join(root, PAIR_DIR, PLIST_FILE), plist);
    };
    const compiles: { swift: string; plist: string }[] = [];
    const fakeCompile: Compile = (args) => {
      const out = args[args.indexOf("-o") + 1];
      const swift = args.find((arg) => arg.endsWith(SWIFT_FILE));
      const plist = args.at(-1);
      assert.ok(out !== undefined && swift !== undefined && plist !== undefined, "the compile gets each path");
      compiles.push({ swift: readFileSync(swift, "utf8"), plist: readFileSync(plist, "utf8") });
      writeFileSync(out, "#!/bin/sh\nexit 0\n", { mode: 0o755 });
    };
    const said: string[] = [];
    const place: ProgramPlace = { root, cacheBase, compile: fakeCompile, say: (text) => said.push(text) };

    write("one", "plist one");
    const first = ensureProgram(place);
    assert.equal(first.compiled, true, "the first run compiles");
    assert.equal(first.program, join(cacheBase, cacheDirName(sources("one", "plist one")), PROGRAM_NAME), "the program is in the cache directory");
    assert.ok(existsSync(first.program), "the program stands in the cache directory");
    assert.deepEqual(compiles, [{ swift: "one", plist: "plist one" }], "the compile reads the bytes that gave the hash");
    assert.ok(said.some((line) => line.includes(SWIFT_FILE)), "the tool tells that it compiles");

    const second = ensureProgram(place);
    assert.deepEqual(second, { program: first.program, compiled: false }, "a second run uses the same program");
    assert.equal(compiles.length, 1, "a second run does not compile");

    write("one", "plist two");
    const third = ensureProgram(place);
    assert.equal(third.compiled, true, "a change of Info.plist compiles again");
    assert.notEqual(third.program, first.program, "the new program has its own directory");
    assert.equal(compiles.length, 2, "the change gave one more compile");

    // Each compile cleans up after itself. Only the cache directories stay.
    assert.deepEqual(
      readdirSync(cacheBase).sort(),
      [cacheDirName(sources("one", "plist one")), cacheDirName(sources("one", "plist two"))].sort(),
      "no build directory stays",
    );

    // MUTATION TEST: a failed compile and a compile that writes nothing both
    // stop the run, and neither leaves a program that a later run takes.
    write("broken", "plist");
    const failing: ProgramPlace = { ...place, compile: () => { throw new Error("swiftc failed with exit status 1"); } };
    assert.throws(() => ensureProgram(failing), /swiftc failed/, "a failed compile stops the run");
    const silent: ProgramPlace = { ...place, compile: () => {} };
    assert.throws(() => ensureProgram(silent), /wrote no program/, "a compile that writes nothing stops the run");
    assert.ok(!existsSync(join(cacheBase, cacheDirName(sources("broken", "plist")))), "no cache directory for a failed compile");
    assert.equal(readdirSync(cacheBase).length, 2, "a failed compile leaves no build directory");
  } finally {
    rmSync(root, { recursive: true, force: true });
    rmSync(cacheBase, { recursive: true, force: true });
  }
}

/** The tests of the parse of the last log line. */
function exitLineTest(): void {
  assert.equal(exitCodeOf("scanning for X\nexit code 0\n"), 0, "the last line gives the code");
  assert.equal(exitCodeOf("exit code 4\n"), 4, "a log of one line gives the code");
  assert.equal(exitCodeOf("exit code 137\n"), 137, "a code of more digits parses");
  assert.equal(exitCodeOf(""), null, "an empty log has no code");
  assert.equal(exitCodeOf("scanning for X\n"), null, "a log with no last line has no code");
  assert.equal(exitCodeOf("scanning for X\nexit code 13"), null, "a line with no newline can be a part of a line");
  assert.equal(exitCodeOf("exit code 0\nconnected\n"), null, "the code line must be the last line");
  assert.equal(exitCodeOf("exit code 0\n\n"), null, "a blank line after the code line is not the form");
  assert.equal(exitCodeOf("exit code \n"), null, "a line with no number has no code");
  assert.equal(exitCodeOf("the exit code 0\n"), null, "the line must start with the form");
}

/** The text of a fake program: it prints its arguments and an error, and exits with a code. */
function fakeProgramText(code: number): string {
  return ["#!/bin/sh", `for arg in "$@"; do echo "argument: $arg"; done`, `echo "an error" >&2`, `exit ${code}`, ""].join("\n");
}

/** The tests of the text of the `.command` file. */
function commandFileTest(): void {
  assert.equal(shellQuote("plain"), "'plain'", "a plain word gets quotes");
  assert.equal(shellQuote("it's"), `'it'\\''s'`, "a single quote closes, escapes, and opens the quote");

  // The real text runs in sh, from a directory whose path holds a space, with
  // a name that holds a space and a quote.
  const dir = uniqueDir("pair command test");
  try {
    const program = join(dir, "fake program");
    writeFileSync(program, fakeProgramText(4), { mode: 0o755 });
    const log = join(dir, "the log.txt");
    const commandFile = join(dir, "pair it.command");
    const name = "Test's Board";
    writeFileSync(commandFile, commandFileText(program, name, log), { mode: 0o755 });

    // runChild throws when the file does not start, thus the shebang works.
    const done = runChild(commandFile, [], { acceptStatus: true });
    assert.equal(done.status, 0, "the .command file exits 0, because tee wrote the log");
    const expected = `argument: ${name}\nan error\nexit code 4\n`;
    assert.equal(readFileSync(log, "utf8"), expected, "the log holds the output, the errors, and the exit code");
    assert.equal(done.stdout, expected, "the Terminal window shows the same lines");
    assert.equal(exitCodeOf(readFileSync(log, "utf8")), 4, "the last line gives the code of the program");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** The tests of the wait for the log and of the exit code of the tool. */
async function terminalTest(): Promise<void> {
  const dir = uniqueDir("pair terminal test");
  try {
    const programOf = (code: number): string => {
      const program = join(dir, `fake program ${code}`);
      writeFileSync(program, fakeProgramText(code), { mode: 0o755 });
      return program;
    };
    // The fake opener runs the file through its shebang, as Terminal does. Thus
    // the file must be executable.
    const runFile: TerminalRun["open"] = (commandFile) => {
      runChild(commandFile, [], { acceptStatus: true });
    };
    const runOf = (program: string, open: TerminalRun["open"], boundMs: number, said: string[]): TerminalRun => {
      const runDir = join(dir, `run ${said.length}-${process.hrtime.bigint()}`);
      mkdirSync(runDir);
      return { program, name: "Test Board", runDir, open, boundMs, pollMs: 10, tickMs: 50, say: (text) => said.push(text) };
    };

    // A run that ends gives the code of the program, and the tool prints the log.
    const said: string[] = [];
    const done = await runInTerminal(runOf(programOf(3), runFile, 5_000, said));
    assert.equal(done.programCode, 3, "the run gives the code of the program");
    assert.equal(done.log, "argument: Test Board\nan error\nexit code 3\n", "the run gives the log");
    assert.equal(done.logPath.endsWith(LOG_FILE), true, "the log is in the run directory");
    assert.ok(said.some((line) => line.includes("a bound of 5 s")), "the tool tells the bound before the wait");
    const io = memoryIo();
    assert.equal(finishTerminalRun(done, 5_000, io), 3, "a code of the table is the exit code of the tool");
    assert.equal(io.outText(), "argument: Test Board\nan error\nexit code 3", "the tool prints the log");

    // A code that the table does not name gives 1, and the message names the code.
    const odd = await runInTerminal(runOf(programOf(7), runFile, 5_000, []));
    const oddIo = memoryIo();
    assert.equal(finishTerminalRun(odd, 5_000, oddIo), TOOL_FAILED, "a code out of the table gives 1");
    assert.match(oddIo.errText(), /code 7/, "the message names the code of the program");

    // MUTATION TEST: an opener that runs nothing leaves no last line. The bound
    // expires, and the tool exits 1. It does not wait past the bound.
    const quiet: string[] = [];
    const started = Date.now();
    const expired = await runInTerminal(runOf(programOf(0), () => {}, 300, quiet));
    const waited = Date.now() - started;
    assert.equal(expired.programCode, null, "no last line gives no code");
    assert.ok(waited >= 300 && waited < 3_000, `the wait stops at the bound (it took ${waited} ms)`);
    assert.ok(quiet.some((line) => /remain/.test(line)), "the tool shows the time that remains");
    const expiredIo = memoryIo();
    assert.equal(finishTerminalRun(expired, 300, expiredIo), TOOL_FAILED, "the expired bound gives exit 1");
    assert.match(expiredIo.errText(), /exit code <N>/, "the message names the missing line");
    assert.ok(expiredIo.errText().includes(expired.logPath), "the message gives the path of the log");

    // A failed opener stops the run.
    await assert.rejects(
      runInTerminal(runOf(programOf(0), () => { throw new Error("open failed with exit status 1"); }, 300, [])),
      /open failed/,
      "a failed opener stops the run",
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** The workflow that holds the compile job of CI, relative to the root. */
const WORKFLOW_FILE = join(".github", "workflows", "build.yml");

/** The job of the workflow that compiles the program on macOS. */
const COMPILE_JOB = "pair-compile";

/** The step of that job that runs `swiftc`. */
const COMPILE_STEP = "Compile scripts/pair/pair-ble.swift";

/** The output path that the compile step of CI gives, as the text of the step. */
const CI_PROGRAM = `"$RUNNER_TEMP/${PROGRAM_NAME}"`;

/**
 * The test that CI compiles with the arguments of {@link compileArgs}.
 *
 * The workflow holds a copy of the compile command, because the job runs no
 * Node. This test keeps the copy equal to the command of this script.
 */
async function workflowTest(): Promise<void> {
  // The parser loads here only, thus a pair run needs no node_modules/.
  const { parse } = await import("yaml");
  const workflow: unknown = parse(readFileSync(join(repoRoot(), WORKFLOW_FILE), "utf8"));
  const field = (value: unknown, key: string): unknown => {
    assert.ok(typeof value === "object" && value !== null && !Array.isArray(value), `the parent of ${key} is a map`);
    return (value as Record<string, unknown>)[key];
  };
  const job = field(field(workflow, "jobs"), COMPILE_JOB);
  assert.equal(field(job, "runs-on"), "macos-latest", `the job ${COMPILE_JOB} runs on macOS`);
  const steps = field(job, "steps");
  assert.ok(Array.isArray(steps), `the job ${COMPILE_JOB} has steps`);
  const step: unknown = steps.find((each: unknown) => typeof each === "object" && each !== null && field(each, "name") === COMPILE_STEP);
  assert.ok(step !== undefined, `the job ${COMPILE_JOB} has the step "${COMPILE_STEP}"`);
  assert.equal(field(step, "working-directory"), PAIR_DIR, `the step runs in ${PAIR_DIR}`);
  const run = field(step, "run");
  assert.ok(typeof run === "string", "the step runs a command");
  assert.deepEqual(
    run.trim().split(/\s+/),
    ["swiftc", ...compileArgs(SWIFT_FILE, PLIST_FILE, CI_PROGRAM)],
    `the compile of CI is the compile of ${SCRIPT_COMMAND}`,
  );
}

/** Run the tests of this script. They need no radio and no Mac. */
async function selfTest(): Promise<void> {
  await parseTest();
  nameTest();
  compileTest();
  exitLineTest();
  commandFileTest();
  await terminalTest();
  await workflowTest();
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

if (runsAsEntryPoint(import.meta.url, process.argv[1])) {
  const consoleIo: Io = { out: (text) => console.log(text), err: (text) => console.error(text) };
  main(process.argv.slice(2), consoleIo).then(
    (code) => {
      process.exitCode = code;
    },
    (error: unknown) => {
      console.error(messageOf(error));
      process.exitCode = TOOL_FAILED;
    },
  );
}
