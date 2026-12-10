#!/usr/bin/env -S npx tsx
/**
 * Flash one half or both halves of a wireless keyboard, the Corne or the
 * Sofle, and write down what each half now runs.
 *
 * `scripts/get-firmware.ts <keyboard>` puts a build in
 * `firmware/<keyboard>/<date>-<short hash>/`. Before this script, a person
 * copied a `.uf2` file to the `NICENANO` drive with `cp`. Nothing on the disk
 * recorded which file went to which half, and the question "which firmware
 * does each half run now?" had no answer.
 *
 * Each command names the keyboard, `corne` or `sofle`, at any place on the
 * command line. The script picks no keyboard for the person, because a default
 * keyboard is how a half gets the firmware of the other keyboard. A command
 * reads and writes `firmware/<keyboard>/` of its keyboard, and each command
 * that the script prints names that keyboard too.
 *
 * This script copies one firmware file to the `NICENANO` drive of one half. It
 * then adds one row to `firmware/<keyboard>/flash-log.md`. The row holds the
 * time, the half, the image, the build directory, the commit, and the SHA-256
 * of the file. The last row of a half records the firmware that the half runs
 * now. A row is a record, not a proof. `--identify` gives the proof.
 *
 * Each half of both keyboards shows the same `NICENANO` drive with the same
 * board ID, thus the drive does not tell the keyboard. Before each copy, a
 * guard reads `CURRENT.UF2` from the drive, and it stops the flash when the
 * half runs a left or a right image of a build of the other keyboard. When the
 * other keyboard has no build in `firmware/`, the guard says that it cannot
 * tell, and the flash continues.
 *
 * `both` flashes the peripheral half first and the central half last, with
 * the files of one build: the left half, then the right half on the Sofle, and
 * the right half, then the left half on the Corne. Thus the central half types
 * during the first flash. It never waits for a key press, because a person
 * cannot type while a half is in its bootloader: the drive of each half starts
 * the flash of that half. It does every check for both halves before the first
 * copy. When it stops after the first half took its file, or part of it, the
 * message tells which half runs the build, and it gives the command that
 * finishes the work. When the drive of the first half does not close, no half
 * changed, and the message tells only why the script stopped.
 *
 * The script tells the person what it waits for, at the time it waits. Before
 * the wait for a drive, it names the half, the reset button, the drive, and the
 * bound. During the wait, it shows the seconds that remain each 10 seconds.
 * Before the read of the guard, it tells that it reads the half. After the
 * copy, it tells that it waits for the drive to close.
 *
 * Each checkout of the repository keeps its own logs. A flash records its row
 * on the branch of its checkout. `--status` reads the log of the same keyboard
 * in the other worktrees. It warns when a different worktree holds a newer row
 * of a half, or a different row that the times cannot order with the last row
 * here.
 *
 * The script fails closed. A person cannot select the left file for the right
 * half, because the half decides the image. A log that the script cannot read
 * or write stops the run before the copy, because a flash that the script
 * cannot record must not happen. A file of either keyboard that does not agree
 * with its manifest stops the run before the wait. When the write of the row
 * fails after the copy all the same, the message gives the row and the command
 * that adds it. Every wait has a bound.
 *
 * `--identify` does not flash and does not add a row. It reads `CURRENT.UF2`
 * from the drive of a half in the bootloader, and it compares the bytes with
 * each image of each build in `firmware/<keyboard>/`, and with each left and
 * right image of the other keyboard. The bytes on the chip are the proof. It
 * never writes a file, a row, or a byte to the drive. The bytes of
 * `CURRENT.UF2` stay in memory, because they can hold the first page of the
 * settings, and that page can hold Bluetooth bond keys. The read has a bound
 * of 30 seconds. When the match does not agree with the log, the output gives
 * the `--already-flashed` command that adds the correct row.
 *
 * Usage (`<kb>` is `corne` or `sofle`):
 *   scripts/flash.ts <kb> right                    Flash firmware/<kb>/latest/<kb>_right.uf2.
 *   scripts/flash.ts <kb> left                     Flash firmware/<kb>/latest/<kb>_left.uf2.
 *   scripts/flash.ts <kb> right --settings-reset   Flash settings_reset.uf2 to the right half.
 *   scripts/flash.ts <kb> left --settings-reset    Flash settings_reset.uf2 to the left half.
 *   scripts/flash.ts <kb> both                     Flash the peripheral half, then the central
 *                                                  half, from firmware/<kb>/latest. No key
 *                                                  press between them.
 *   scripts/flash.ts <kb> right --firmware DIR     Use a build other than firmware/<kb>/latest.
 *   scripts/flash.ts <kb> both --firmware DIR      Flash both halves from that build.
 *   scripts/flash.ts <kb> right --already-flashed [--flashed-at TIME]
 *                                                  Write a "by hand" row. Copy nothing.
 *   scripts/flash.ts <kb> --status                 Show the last row of each half.
 *   scripts/flash.ts <kb> [left|right] --identify  Read the half in the bootloader. Name the
 *                                                  build it runs.
 *   scripts/flash.ts --self-test                   Run the tests of this script.
 *
 * The exit code is the answer, and each code means one thing:
 *   0  The flash or the record is done. For --status: no warning. For
 *      --identify: a build matches, and it agrees with the last row of the half.
 *   1  --status: the status shows at least one warning. --identify: the bytes
 *      match no build, or the match does not agree with the log, or the half
 *      is not known, or the half runs the image of the other half, or the half
 *      runs an image of the other keyboard.
 *   2  The script stopped. It did not do the work, or it cannot answer.
 *      The message tells why. The guard stops before the copy, and the half
 *      does not change. One stop comes after the copy: the half took the
 *      file, and the log did not take the row. The message then gives the
 *      command that adds the row. A stop of `both` after the first half took
 *      its file, or part of it, also tells which half runs the build, and
 *      gives the command that finishes the work.
 */
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import {
  accessSync,
  chmodSync,
  closeSync,
  constants,
  cpSync,
  existsSync,
  fchmodSync,
  fsyncSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
  writeSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

import { runsAsEntryPoint } from "./firmware-test.ts";
import { repoRoot, runChild } from "./keymap-image.ts";
import {
  CORNE,
  FIRMWARE_ROOT,
  firmwareDir,
  isKeyboard,
  type Keyboard,
  KEYBOARDS,
  LATEST_LINK,
  MANIFEST_FILE,
  firmwareNames,
  parseManifest,
  pointLatest,
  renderManifest,
  scratchName,
  shieldOf,
  shortSha,
  SETTINGS_RESET,
  SOFLE,
  type FileFact,
  type FirmwareName,
  type FirmwareNamesOf,
} from "./get-firmware.ts";

/** The directory of the Sofle builds that the fixtures of the tests make. The test names it in full. */
const TEST_FIRMWARE_DIR = "firmware/sofle";

/** The name of each keyboard in a sentence. */
const KEYBOARD_NAME: Readonly<Record<Keyboard, string>> = { corne: "Corne", sofle: "Sofle" };

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

/** The command that runs this script, as a person types it from the root of the checkout. */
const SCRIPT_COMMAND = "./scripts/flash.ts";

/** The option that shows the last row of each half. */
export const STATUS_OPTION = "--status";

/** The option that runs the tests of this script. */
export const SELF_TEST_OPTION = "--self-test";

/** The option that selects `settings_reset.uf2` for either half. */
export const SETTINGS_RESET_OPTION = "--settings-reset";

/** The option that selects a build other than `firmware/<keyboard>/latest`. */
export const FIRMWARE_OPTION = "--firmware";

/** The option that adds a row for a flash that has no row. */
export const ALREADY_FLASHED_OPTION = "--already-flashed";

/** The option that gives the time of the flash that an `--already-flashed` row records. */
export const FLASHED_AT_OPTION = "--flashed-at";

/** The option that reads the bytes of a half in the bootloader and names the build that the half runs. */
export const IDENTIFY_OPTION = "--identify";

/** The name of the log, in the `firmware/<keyboard>/` directory. */
export const FLASH_LOG_FILE = "flash-log.md";

/** Where macOS mounts each drive. */
export const VOLUMES_DIR = "/Volumes";

/** The most time to wait for the drive to open, in milliseconds. */
export const OPEN_TIMEOUT_MS = 60_000;

/** The most time to wait for the drive to close after the copy, in milliseconds. */
export const CLOSE_TIMEOUT_MS = 30_000;

/** The most time to read `CURRENT.UF2` from the drive, in milliseconds. */
export const READ_TIMEOUT_MS = 30_000;

/** The time between two looks at the drive, in milliseconds. */
export const POLL_MS = 250;

/** The time between two lines during the wait for the drive to open, in milliseconds. */
export const TICK_MS = 10_000;

/** Each bootloader drive of the nice!nano starts with this name. */
export const DRIVE_PREFIX = "NICENANO";

/** The UF2 standard file that each UF2 bootloader drive shows. */
export const UF2_INFO_FILE = "INFO_UF2.TXT";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** One half of a keyboard. */
export type Half = "left" | "right";

/** How the row came to the log: the tool wrote it at the flash, or a person added it later. */
export type Source = "tool" | "by hand";

/** A flash that the script does. */
export interface FlashCommand {
  readonly kind: "flash";
  /** The keyboard that the command names. */
  readonly keyboard: Keyboard;
  readonly half: Half;
  readonly image: FirmwareName;
  /** The `--firmware` value as typed, or null. */
  readonly firmware: string | null;
}

/** A row to add for a flash that has no row. */
export interface AlreadyFlashedCommand {
  readonly kind: "already-flashed";
  /** The keyboard that the command names. */
  readonly keyboard: Keyboard;
  readonly half: Half;
  readonly image: FirmwareName;
  readonly firmware: string | null;
  /** The `--flashed-at` value, or null for now. */
  readonly flashedAt: string | null;
}

/** A flash of both halves of one keyboard, with the files of one build. */
export interface BothCommand {
  readonly kind: "both";
  /** The keyboard that the command names. */
  readonly keyboard: Keyboard;
  /** The `--firmware` value as typed, or null. */
  readonly firmware: string | null;
}

/** A read of the chip: find the build that the half in the bootloader runs. */
export interface IdentifyCommand {
  readonly kind: "identify";
  /** The keyboard that the command names. */
  readonly keyboard: Keyboard;
  /** The half that the person named, or null when the image must name it. */
  readonly half: Half | null;
}

/** A look at the flash log of one keyboard. */
export interface StatusCommand {
  readonly kind: "status";
  /** The keyboard that the command names. */
  readonly keyboard: Keyboard;
}

/** What the command line asks for. */
export type Command =
  | { readonly kind: "self-test" }
  | StatusCommand
  | IdentifyCommand
  | FlashCommand
  | BothCommand
  | AlreadyFlashedCommand;

/** One row of the flash log. */
export interface FlashRow {
  /** `YYYY-MM-DD` or `YYYY-MM-DDTHH:MM:SSZ`. */
  readonly time: string;
  readonly half: Half;
  readonly image: FirmwareName;
  /** The build directory, relative to the `firmware/<keyboard>/` directory. */
  readonly directory: string;
  /** 40 hex characters, or `no manifest`. */
  readonly commit: string;
  /** 64 hex characters. */
  readonly sha256: string;
  readonly source: Source;
}

/** A different checkout of the repository: a worktree that is not this one. */
export interface OtherCheckout {
  /** The path of the checkout. */
  readonly path: string;
  /** The branch of the checkout, or null for a detached HEAD. */
  readonly branch: string | null;
}

/** The world that the commands act on. Only `main` builds the real one. */
export interface Place {
  /** The `firmware/` directory. It holds one directory for each keyboard. */
  readonly firmwareRoot: string;
  /** The working directory, to resolve a --firmware path. */
  readonly cwd: string;
  /** Where macOS mounts each drive. */
  readonly volumes: string;
  /** The most time to wait for the drive to open. */
  readonly openTimeoutMs: number;
  /** The most time to wait for the drive to close after the copy. */
  readonly closeTimeoutMs: number;
  /** The most time to read `CURRENT.UF2` from the drive. */
  readonly readTimeoutMs: number;
  /** The time between two looks at the drive. */
  readonly pollMs: number;
  /** Prints one line at once, at the time of the event. */
  readonly say: (line: string) => void;
  /** The time between two lines during the wait for the drive to open. */
  readonly tickMs: number;
  /** The UTC time now, as YYYY-MM-DDTHH:MM:SSZ. */
  readonly now: () => string;
  /** The text of config/west.yml at a commit, or null when git cannot give it. */
  readonly westAt: (commit: string) => string | null;
  /**
   * Each worktree of the repository except this one. It throws when git
   * cannot list the worktrees.
   */
  readonly otherCheckouts: () => readonly OtherCheckout[];
}

/**
 * The files of one keyboard: `firmware/<keyboard>/`, with its builds, its
 * links, and its flash log. A command acts on the board of the keyboard that
 * it names.
 */
interface Board {
  readonly keyboard: Keyboard;
  /** The path of `firmware/<keyboard>/`. */
  readonly root: string;
  /** `firmware/<keyboard>`, as a message names it, and as it stands under each checkout. */
  readonly label: string;
}

/**
 * Give the board of one keyboard in a place.
 *
 * @param keyboard The keyboard.
 * @param place The world to act on.
 * @returns The board of the keyboard.
 */
function boardOf(keyboard: Keyboard, place: Place): Board {
  return { keyboard, root: join(place.firmwareRoot, keyboard), label: firmwareDir(keyboard) };
}

/** The word that names the left half. */
const LEFT_WORD = "left";

/** The word that names the right half. */
const RIGHT_WORD = "right";

/**
 * Give the image of one half of a keyboard.
 *
 * @param keyboard The keyboard.
 * @param half The half.
 * @returns `<keyboard>_left` or `<keyboard>_right`.
 */
function imageOf(keyboard: Keyboard, half: Half): FirmwareName {
  const [left, right] = firmwareNames(keyboard);
  return half === LEFT_WORD ? left : right;
}

/**
 * Give the start of each command that the script prints for a keyboard. Each
 * command names its keyboard, thus a person who copies it acts on that keyboard.
 *
 * @param keyboard The keyboard.
 * @returns The script and the keyboard word, for example `./scripts/flash.ts sofle`.
 */
function commandOf(keyboard: Keyboard): string {
  return `${SCRIPT_COMMAND} ${keyboard}`;
}

// ---------------------------------------------------------------------------
// The command line
// ---------------------------------------------------------------------------

/** The word that names both halves. */
const BOTH_WORD = "both";

/** The short help in the message of an error. */
const USAGE = `Usage: run the script with a keyboard (${KEYBOARDS.join(" or ")}) and ${LEFT_WORD}, ${RIGHT_WORD}, or ${BOTH_WORD}, or with a keyboard and ${STATUS_OPTION} or ${IDENTIFY_OPTION}, or with ${SELF_TEST_OPTION} alone. Read the header of the script for the options.`;

/** A time: a day, or a day and a UTC time of day. */
const TIME_FORM = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}):(\d{2})Z)?$/;

/**
 * Tell if a text is a real time of the form `YYYY-MM-DD` or
 * `YYYY-MM-DDTHH:MM:SSZ`. A day that is not on the calendar is not real.
 *
 * @param value The text.
 * @returns True when the text has the form and names a real day and time.
 */
export function isRealTime(value: string): boolean {
  const match = TIME_FORM.exec(value);
  if (match === null) return false;
  const [year, month, day, hour, minute, second] = match.slice(1).map((part) => (part === undefined ? 0 : Number(part)));
  const date = new Date(Date.UTC(year, month - 1, day));
  const dayIsReal = date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
  return dayIsReal && hour < 24 && minute < 60 && second < 60;
}

/**
 * Read the command line.
 *
 * Each command except `--self-test` names the keyboard, `corne` or `sofle`,
 * at any place on the line. The script picks no keyboard for the person,
 * because a default keyboard is how a half gets the firmware of the other
 * keyboard. `scripts/get-firmware.ts` obeys the same rule.
 *
 * @param args The command line after the name of the script.
 * @returns The work that the command line asks for. The words `left`,
 *   `right`, and `both` share one slot: the command line names one of them.
 * @throws Error When the keyboard is missing, unknown, or named twice, when an
 *   argument is not one that this script reads, when `--self-test` does not
 *   stand alone, when `--status` stands with more than the keyboard, or when
 *   `both` stands with `--settings-reset`, `--already-flashed`, or `--identify`.
 */
export function parseArgs(args: readonly string[]): Command {
  if (args.length === 0) throw new Error(USAGE);
  if (args.includes(SELF_TEST_OPTION)) {
    if (args.length !== 1) throw new Error(`${SELF_TEST_OPTION} must stand alone`);
    return { kind: "self-test" };
  }

  let keyboard: Keyboard | null = null;
  let status = false;
  let half: Half | typeof BOTH_WORD | null = null;
  let settingsReset = false;
  let firmware: string | null = null;
  let alreadyFlashed = false;
  let flashedAt: string | null = null;
  let identify = false;

  for (let index = 0; index < args.length; index++) {
    const arg = args[index];
    if (isKeyboard(arg)) {
      if (keyboard !== null) throw new Error("the command names a keyboard twice, and it takes one keyboard");
      keyboard = arg;
    } else if (arg === STATUS_OPTION) {
      if (status) throw new Error(`${arg} stands twice`);
      status = true;
    } else if (arg === LEFT_WORD || arg === RIGHT_WORD || arg === BOTH_WORD) {
      if (half !== null) {
        throw new Error(`name one half, ${LEFT_WORD} or ${RIGHT_WORD}, or name ${BOTH_WORD}, and name it once`);
      }
      half = arg;
    } else if (arg === SETTINGS_RESET_OPTION) {
      if (settingsReset) throw new Error(`${arg} stands twice`);
      settingsReset = true;
    } else if (arg === IDENTIFY_OPTION) {
      if (identify) throw new Error(`${arg} stands twice`);
      identify = true;
    } else if (arg === ALREADY_FLASHED_OPTION) {
      if (alreadyFlashed) throw new Error(`${arg} stands twice`);
      alreadyFlashed = true;
    } else if (arg === FIRMWARE_OPTION || arg === FLASHED_AT_OPTION) {
      const current = arg === FIRMWARE_OPTION ? firmware : flashedAt;
      if (current !== null) throw new Error(`${arg} stands twice`);
      index += 1;
      const value = args[index];
      if (value === undefined || value === "" || value.startsWith("-")) {
        throw new Error(`${arg} carries no value`);
      }
      if (arg === FIRMWARE_OPTION) {
        firmware = value;
      } else {
        if (!isRealTime(value)) {
          throw new Error(`${arg} carries ${value}, and that is not a time such as 2026-10-09 or 2026-10-09T20:15:03Z`);
        }
        flashedAt = value;
      }
    } else {
      throw new Error(`unknown argument ${arg}. ${USAGE}`);
    }
  }

  if (keyboard === null) {
    throw new Error(`the command names no keyboard. Name one of ${KEYBOARDS.join(", ")}. ${USAGE}`);
  }
  if (status) {
    if (args.length !== 2) throw new Error(`${STATUS_OPTION} must stand alone with the keyboard`);
    return { kind: "status", keyboard };
  }
  if (identify) {
    if (half === BOTH_WORD) {
      throw new Error(
        `${IDENTIFY_OPTION} cannot stand with ${BOTH_WORD}. It reads one half at a time. Name ${LEFT_WORD} or ${RIGHT_WORD}, or name no half.`,
      );
    }
    const clash = settingsReset
      ? SETTINGS_RESET_OPTION
      : firmware !== null
        ? FIRMWARE_OPTION
        : alreadyFlashed
          ? ALREADY_FLASHED_OPTION
          : flashedAt !== null
            ? FLASHED_AT_OPTION
            : null;
    if (clash !== null) throw new Error(`${IDENTIFY_OPTION} cannot stand with ${clash}`);
    return { kind: "identify", keyboard, half };
  }
  if (half === null) {
    throw new Error(`name the half to flash, ${LEFT_WORD} or ${RIGHT_WORD}, or name ${BOTH_WORD}. ${USAGE}`);
  }
  if (half === BOTH_WORD && settingsReset) {
    throw new Error(
      `${SETTINGS_RESET_OPTION} cannot stand with ${BOTH_WORD}. settings_reset erases every pairing, and its procedure flashes each half with its own command.`,
    );
  }
  if (half === BOTH_WORD && alreadyFlashed) {
    throw new Error(
      `${ALREADY_FLASHED_OPTION} cannot stand with ${BOTH_WORD}. It records one flash of one half. Name ${LEFT_WORD} or ${RIGHT_WORD}.`,
    );
  }
  if (flashedAt !== null && !alreadyFlashed) {
    throw new Error(`${FLASHED_AT_OPTION} needs ${ALREADY_FLASHED_OPTION}`);
  }
  if (half === BOTH_WORD) return { kind: "both", keyboard, firmware };
  const image: FirmwareName = settingsReset ? SETTINGS_RESET : imageOf(keyboard, half);
  return alreadyFlashed
    ? { kind: "already-flashed", keyboard, half, image, firmware, flashedAt }
    : { kind: "flash", keyboard, half, image, firmware };
}

// ---------------------------------------------------------------------------
// The flash log
// ---------------------------------------------------------------------------

/** The value of the commit cell for a build that has no manifest. */
export const NO_MANIFEST = "no manifest";

/** The header line of the table of the log. */
const LOG_TABLE_HEADER = "| Time (UTC) | Half | Image | Firmware directory | Commit | SHA-256 | Source |";

/** The delimiter line of the table of the log. */
const LOG_TABLE_DELIMITER = "| --- | --- | --- | --- | --- | --- | --- |";

/**
 * Give the text of a new log of one keyboard, up to and including the table
 * header. The text names the keyboard and gives its commands.
 *
 * @param keyboard The keyboard of the log.
 * @returns The text.
 */
function flashLogHeader(keyboard: Keyboard): string {
  const command = commandOf(keyboard);
  return [
    `# The flash log of the wireless ${KEYBOARD_NAME[keyboard]}`,
    "",
    "`scripts/flash.ts` writes this file. Each row is one flash of one half. The",
    "tool adds each row at the end of the table, and it never changes a row. The",
    "last row of a half records the firmware that the half runs now. A row is a",
    "record, not a proof. To read the firmware from the half itself, run",
    `\`${command} ${LEFT_WORD} ${IDENTIFY_OPTION}\` or \`${command} ${RIGHT_WORD} ${IDENTIFY_OPTION}\`.`,
    "",
    `Run \`${command} ${STATUS_OPTION}\` to see the last row of each half. The`,
    "tool writes a row with the source `tool` when it flashes the half. It writes a",
    `row with the source \`by hand\` later, when a person runs \`${ALREADY_FLASHED_OPTION}\`.`,
    "",
    LOG_TABLE_HEADER,
    LOG_TABLE_DELIMITER,
    "",
  ].join("\n");
}

/**
 * Write one row of the flash log.
 *
 * @param row The row.
 * @returns One line, without a newline.
 */
export function renderRow(row: FlashRow): string {
  const commit = row.commit === NO_MANIFEST ? NO_MANIFEST : `\`${row.commit}\``;
  return `| ${row.time} | ${row.half} | \`${row.image}\` | \`${row.directory}\` | ${commit} | \`${row.sha256}\` | ${row.source} |`;
}

/** The time of a row and the number of its line, for the test of the time order. */
interface TimedLine {
  readonly time: string;
  readonly line: number;
}

/**
 * Find the first row in a list that is later than a time. The time order of
 * the rows of a half uses this one test, in the parser and in the stop of a
 * new row. The test covers every row, because `isLater` is not transitive
 * when a row has a date only (an equal date is not later).
 *
 * @param rows The earlier rows of one half, in file order.
 * @param time The time of the row to test.
 * @returns The first row that is later than `time`, or undefined when none is.
 */
function firstLaterThan<T extends { readonly time: string }>(rows: readonly T[], time: string): T | undefined {
  return rows.find((row) => isLater(row.time, time));
}

/**
 * The grammar of one row. The groups are the time, the half, the image, the
 * directory, the commit (absent for `no manifest`), the SHA-256, and the source.
 * The parser tests the image against the keyboard of the log.
 */
const ROW_FORM =
  /^\| (\S+) \| (left|right) \| `([a-z0-9_]+)` \| `([^`|]+)` \| (?:`([0-9a-f]{40})`|no manifest) \| `([0-9a-f]{64})` \| (tool|by hand) \|$/;

/**
 * Read the rows of the flash log of one keyboard.
 *
 * The parser fails closed. A free text can stand before the table header.
 * After the delimiter, each line is a row, and empty lines can stand only at
 * the end. Each row holds an image of the keyboard of the log, and the image
 * of the other half never stands on a half. The rows of one half must stand in
 * time order, because the last row
 * of a half shows its newest flash. A row cannot be earlier than any earlier
 * row of its half. The parser tests every earlier row, because a row with a
 * date only can hide the order of the rows around it. A merge of two branches
 * can break this order, and the parser refuses such a log. It does not sort
 * the rows. Rows of different halves never limit each other. Each error names
 * the line number and the line.
 *
 * @param keyboard The keyboard of the log.
 * @param text The text of the file.
 * @returns The rows, in file order.
 * @throws Error When the text is not a flash log, when a row holds an image
 *   that is not an image of the keyboard, or when a row of a half is earlier
 *   than any earlier row of the same half.
 */
export function parseFlashLog(keyboard: Keyboard, text: string): FlashRow[] {
  const images: readonly string[] = firmwareNames(keyboard);
  const lines = text.split("\n");
  const fail = (index: number, why: string): Error =>
    new Error(`flash log line ${index + 1}: ${why}: ${JSON.stringify(lines[index])}`);

  const headers = lines.flatMap((line, index) => (line === LOG_TABLE_HEADER ? [index] : []));
  if (headers.length === 0) throw new Error(`the flash log has no table header: ${LOG_TABLE_HEADER}`);
  if (headers.length > 1) throw fail(headers[1], "the table header stands twice");
  const header = headers[0];
  if (lines[header + 1] !== LOG_TABLE_DELIMITER) {
    throw fail(header + 1, "the delimiter line must stand on the line after the header");
  }
  const secondDelimiter = lines.findIndex((line, index) => line === LOG_TABLE_DELIMITER && index !== header + 1);
  if (secondDelimiter !== -1) throw fail(secondDelimiter, "the table delimiter stands twice");

  const rows: FlashRow[] = [];
  const earlierOfHalf = new Map<Half, TimedLine[]>();
  let blankSeen = false;
  for (let index = header + 2; index < lines.length; index++) {
    const line = lines[index];
    if (line === "") {
      blankSeen = true;
      continue;
    }
    if (blankSeen) throw fail(index, "text follows an empty line, and empty lines can stand only at the end");
    const match = ROW_FORM.exec(line);
    if (match === null) throw fail(index, "this line is not a row of the table");
    const [, time, half, image, directory, commit, sha256, source] = match;
    if (!isRealTime(time)) throw fail(index, "the time is not a real time");
    if (!images.includes(image)) {
      throw fail(index, `the image ${image} is not an image of the ${KEYBOARD_NAME[keyboard]}`);
    }
    if (image === imageOf(keyboard, half === LEFT_WORD ? RIGHT_WORD : LEFT_WORD)) {
      throw fail(index, `the image ${image} does not agree with the ${half} half`);
    }
    const row: FlashRow = {
      time,
      half: half as Half,
      image: image as FirmwareName,
      directory,
      commit: commit ?? NO_MANIFEST,
      sha256,
      source: source as Source,
    };
    const earlier = earlierOfHalf.get(row.half) ?? [];
    const later = firstLaterThan(earlier, row.time);
    if (later !== undefined) {
      throw fail(
        index,
        `the time ${row.time} is earlier than the row of the ${row.half} half on line ${later.line} (${later.time}). The rows of a half must stand in time order, because the last row of a half shows its newest flash`,
      );
    }
    earlier.push({ time: row.time, line: index + 1 });
    earlierOfHalf.set(row.half, earlier);
    rows.push(row);
  }
  return rows;
}

// ---------------------------------------------------------------------------
// The commands
// ---------------------------------------------------------------------------

/**
 * Wait until a look gives a value, for at most a bound of time.
 *
 * @param look Gives the value, or null when the thing is not there yet.
 * @param timeoutMs The most time to wait.
 * @param pollMs The time between two looks.
 * @param tick Optional. Tick k (k = 1, 2, and so on) is due at k times
 *   `everyMs` after the start, and it gives `timeoutMs` minus k times
 *   `everyMs` as the time that remains. Only a tick with a time that remains
 *   above zero exists. After a look that gives no value, `say` runs for each
 *   tick that is due and not yet said, in order. It runs for every due tick,
 *   thus the count of lines stays the same when a timer wakes late. No tick
 *   runs after the look gives a value.
 * @returns The value, or null when the bound ended first.
 * @throws Error When `tick.everyMs` is not a positive finite number.
 */
async function waitUntil<T>(
  look: () => T | null,
  timeoutMs: number,
  pollMs: number,
  tick?: { readonly everyMs: number; readonly say: (remainingMs: number) => void },
): Promise<T | null> {
  if (tick !== undefined && !(Number.isFinite(tick.everyMs) && tick.everyMs > 0)) {
    throw new Error(`the time between two ticks must be a positive finite number, and it is ${tick.everyMs}`);
  }
  const start = Date.now();
  const deadline = start + timeoutMs;
  let ticksSaid = 0;
  for (;;) {
    const value = look();
    if (value !== null) return value;
    if (tick !== undefined) {
      for (;;) {
        const next = ticksSaid + 1;
        const remainingMs = timeoutMs - next * tick.everyMs;
        if (remainingMs <= 0 || Date.now() < start + next * tick.everyMs) break;
        ticksSaid = next;
        tick.say(remainingMs);
      }
    }
    if (Date.now() >= deadline) return null;
    await new Promise((done) => setTimeout(done, pollMs));
  }
}

/** The length of a date, `YYYY-MM-DD`. */
const DATE_LENGTH = 10;

/** A character that cannot stand in the name of a recorded directory: it breaks the table. */
const UNSAFE_NAME = /[|`\r\n]/;

/** A build directory: its real path and its name relative to `firmware/<keyboard>/`. */
interface BuildDir {
  readonly path: string;
  readonly name: string;
}

/**
 * Tell where the firmware of a command stands.
 *
 * A value with no slash is a name in `firmware/<keyboard>/`. A value with a
 * slash is a path from the working directory. The script resolves links, and
 * the recorded name is the real directory, never a link such as `latest`.
 *
 * @param value The `--firmware` value as typed, or null for `latest`.
 * @param board The keyboard that the command names.
 * @param place The world to act on.
 * @returns The real path of the directory and its name relative to `firmware/<keyboard>/`.
 * @throws Error When the directory does not exist, when it stands outside
 *   `firmware/<keyboard>/`, or when its name cannot stand in the log.
 */
function resolveFirmwareDir(value: string | null, board: Board, place: Place): BuildDir {
  const wanted =
    value === null
      ? join(board.root, LATEST_LINK)
      : value.includes("/")
        ? resolve(place.cwd, value)
        : join(board.root, value);
  let path: string;
  try {
    path = realpathSync(wanted);
  } catch {
    throw new Error(`${wanted} does not exist`);
  }
  const name = relative(realpathSync(board.root), path);
  if (name === "" || name.split(sep)[0] === ".." || isAbsolute(name) || !statSync(path).isDirectory()) {
    throw new Error(`${wanted} is not a build directory. The record must name a directory of ${board.label}/.`);
  }
  if (UNSAFE_NAME.test(name)) {
    throw new Error(`the directory name ${JSON.stringify(name)} holds a pipe, a backtick, or a newline, and the log cannot hold it`);
  }
  return { path, name };
}

/**
 * Compute the SHA-256 of some bytes.
 *
 * @param bytes The bytes.
 * @returns 64 lower-case hex characters.
 */
function sha256(bytes: Buffer): string {
  return createHash("sha256").update(bytes).digest("hex");
}

/**
 * The file to flash, and what the log records about it. The SHA-256 is the
 * SHA-256 of `bytes`, and the copy to the drive writes `bytes`. Nothing reads
 * the file again after the check.
 */
interface ChosenFile {
  readonly path: string;
  /** The bytes that the check read. The copy writes these bytes. */
  readonly bytes: Buffer;
  readonly sha256: string;
  readonly commit: string;
}

/**
 * Choose the file of an image in a build directory. The function reads the
 * file one time. It calculates the SHA-256 of the bytes that it read, and it
 * returns those bytes, thus the SHA-256 and the bytes always agree.
 *
 * @param dir The real path of the build directory.
 * @param image The image to flash.
 * @returns The path, the bytes, the SHA-256 of the bytes, and the commit of
 *   the file.
 * @throws Error When the manifest has no row for the image, when the SHA-256
 *   of the file differs from the manifest, or (with no manifest) when the
 *   number of files for the image is not one.
 */
function chooseFile(dir: string, image: FirmwareName): ChosenFile {
  if (!existsSync(join(dir, MANIFEST_FILE))) {
    const found = readdirSync(dir).filter((name) => name.endsWith(".uf2") && shieldOf(name) === image);
    if (found.length !== 1) {
      throw new Error(
        found.length === 0
          ? `${dir} has no manifest and no file for ${image}, thus the script cannot choose a file`
          : `${dir} has no manifest and ${found.length} files for ${image}: ${found.join(", ")}. The script cannot choose one.`,
      );
    }
    const path = join(dir, found[0]);
    const bytes = readFileSync(path);
    return { path, bytes, sha256: sha256(bytes), commit: NO_MANIFEST };
  }
  const manifest = parseManifest(readFileSync(join(dir, MANIFEST_FILE), "utf8"));
  const path = join(dir, `${image}.uf2`);
  const bytes = readFileSync(path);
  const actual = sha256(bytes);
  const fact = manifest.files.find((file) => file.name === image);
  if (fact === undefined) {
    throw new Error(`the manifest in ${dir} has no row for ${image}, thus the origin of ${path} is unknown`);
  }
  if (fact.sha256 !== actual) {
    throw new Error(
      `${path} does not agree with its manifest. The manifest says ${fact.sha256}, and the file has ${actual}. A file that does not agree with its manifest is a firmware of unknown origin.`,
    );
  }
  return { path, bytes, sha256: actual, commit: manifest.commit };
}

/**
 * Write a time in seconds, for a line that the tool says.
 *
 * @param ms The time in milliseconds.
 * @returns The time with the unit, for example `60 s` or `0.5 s`.
 */
function seconds(ms: number): string {
  return `${ms / 1000} s`;
}

/**
 * Wait for the drive of one half to open. Before the first look, the tool says
 * what it waits for and which button the person must press. During the wait,
 * it says the time that remains once for each `place.tickMs`.
 *
 * @param place The world to act on.
 * @param half The half that the person puts in the bootloader, or null when
 *   the person named no half. Then the lines say "the half".
 * @returns The path of the open drive.
 * @throws Error When the bound ends and no single open drive stands.
 */
async function waitForDrive(place: Place, half: Half | null): Promise<string> {
  const whose = half === null ? "the half" : `the ${half} half`;
  place.say(
    `waiting up to ${seconds(place.openTimeoutMs)} for the ${DRIVE_PREFIX} drive of ${whose}. Double-tap the reset button of ${whose}.`,
  );
  const names = (): string[] => {
    try {
      return readdirSync(place.volumes).filter((name) => name.startsWith(DRIVE_PREFIX));
    } catch {
      return [];
    }
  };
  const drive = await waitUntil(
    () => {
      const found = names();
      if (found.length > 1) throw tooManyDrives(found);
      if (found.length !== 1) return null;
      const path = join(place.volumes, found[0]);
      return existsSync(join(path, UF2_INFO_FILE)) ? path : null;
    },
    place.openTimeoutMs,
    place.pollMs,
    {
      everyMs: place.tickMs,
      say: (remainingMs) => {
        place.say(`still waiting for the ${DRIVE_PREFIX} drive of ${whose}. ${seconds(remainingMs)} remain.`);
      },
    },
  );
  if (drive !== null) return drive;
  const found = names();
  if (found.length === 0) {
    throw new Error(`no drive that starts with ${DRIVE_PREFIX} appeared in ${place.volumes}. Put the half in the bootloader and try again.`);
  }
  if (found.length === 1) {
    throw new Error(`${join(place.volumes, found[0])} has no ${UF2_INFO_FILE}, thus it is not an open bootloader drive`);
  }
  throw tooManyDrives(found);
}

/**
 * Make the error for more than one drive that starts with the drive name.
 *
 * @param found The names of the drives.
 * @returns The error. Its message names each drive.
 */
function tooManyDrives(found: readonly string[]): Error {
  return new Error(`more than one drive starts with ${DRIVE_PREFIX}: ${found.join(", ")}. Connect one half at a time.`);
}

/**
 * Give the path of the flash log of a keyboard.
 *
 * @param board The keyboard.
 * @returns The path of `firmware/<keyboard>/flash-log.md`.
 */
function logPathOf(board: Board): string {
  return join(board.root, FLASH_LOG_FILE);
}

/**
 * Read and parse the whole log of a keyboard. A missing log holds no rows.
 *
 * @param board The keyboard.
 * @returns The rows of the log.
 * @throws Error When the log does not parse.
 */
function readLog(board: Board): FlashRow[] {
  const logPath = logPathOf(board);
  return existsSync(logPath) ? parseFlashLog(board.keyboard, readFileSync(logPath, "utf8")) : [];
}

/** The mask of the permission bits of a file mode. */
const MODE_BITS = 0o7777;

/** The number of random bytes in the name of a temporary file. */
const TEMP_RANDOM_BYTES = 6;

/**
 * Add one row to the log. The first row makes the file. The function removes
 * the empty lines at the end of the log before it adds the row, because
 * `parseFlashLog` accepts empty lines only at the end.
 *
 * The function never writes the log itself. It writes the new text to a
 * temporary file in `firmware/<keyboard>/`, writes all bytes to the disk, and
 * renames the file over the log. A rename replaces the log in one step. Thus a
 * write that fails leaves the log as it was, and the function removes the
 * temporary file. The new file gets the mode of the old log.
 *
 * @param board The keyboard of the log.
 * @param row The row.
 * @throws Error When the write, the sync, or the rename fails. The error is the
 *   original error, and the log does not change.
 */
function appendRow(board: Board, row: FlashRow): void {
  const logPath = logPathOf(board);
  const text = existsSync(logPath)
    ? `${readFileSync(logPath, "utf8").replace(/\n*$/, "\n")}${renderRow(row)}\n`
    : `${flashLogHeader(board.keyboard)}${renderRow(row)}\n`;
  const temporary = join(
    board.root,
    `.${FLASH_LOG_FILE}.${process.pid}-${randomBytes(TEMP_RANDOM_BYTES).toString("hex")}.tmp`,
  );
  const fd = openSync(temporary, "wx");
  try {
    try {
      if (existsSync(logPath)) fchmodSync(fd, statSync(logPath).mode & MODE_BITS);
      const bytes = Buffer.from(text, "utf8");
      let done = 0;
      while (done < bytes.length) done += writeSync(fd, bytes, done);
      fsyncSync(fd);
    } finally {
      closeSync(fd);
    }
    renameSync(temporary, logPath);
  } catch (error) {
    rmSync(temporary, { force: true });
    throw error;
  }
}

/**
 * Stop when the script cannot write the log. The script writes a new log in
 * `firmware/<keyboard>/` and renames it over the old log. The rename needs a
 * writable `firmware/<keyboard>/`, thus the script tests that directory
 * always. The rename does not need a writable log. The script also tests the
 * log when it exists, because a read-only log tells that the log must not
 * change. The test runs before the drive wait, because a flash that the script
 * cannot record must not happen.
 *
 * @param board The keyboard of the log.
 * @throws Error When the user cannot write `firmware/<keyboard>/`, or the log
 *   when it exists. The message names the path, gives the reason, and tells the
 *   person to make the path writable.
 */
function assertLogWritable(board: Board): void {
  const logPath = logPathOf(board);
  const tested = existsSync(logPath) ? [board.root, logPath] : [board.root];
  for (const path of tested) {
    try {
      accessSync(path, constants.W_OK);
    } catch (error) {
      throw new Error(
        `the script cannot write ${path}: ${error instanceof Error ? error.message : String(error)}. A flash that the script cannot record must not happen. Make ${path} writable, and run the tool again.`,
      );
    }
  }
}

/** How the stop of `flash` names the time that it tests: the time of the clock. */
const CLOCK_TIME_NAME = "the clock time";

/**
 * Stop when a new row would stand before any row of its half. The last row
 * of a half shows its newest flash, thus a new row cannot be earlier than any
 * row of the half. Rows of the other half never limit the new row.
 *
 * @param rows The rows of the log.
 * @param half The half of the new row.
 * @param time The time of the new row.
 * @param what The words that name the time in the message, for example `--flashed-at`.
 * @throws Error When a row of the half is later than the time. The message
 *   names the last row when it is the later one, and names the later row
 *   otherwise.
 */
function assertNotBeforeAny(rows: readonly FlashRow[], half: Half, time: string, what: string): void {
  const ofHalf = rows.filter((existing) => existing.half === half);
  const later = firstLaterThan(ofHalf, time);
  if (later === undefined) return;
  const which = later === ofHalf.at(-1) ? "the last row" : "a row";
  throw new Error(
    `${what} ${time} is earlier than ${which} of the ${half} half (${later.time}). The last row of a half must show its newest flash.`,
  );
}

/** A flash that passed every check, and what the copy needs. */
interface CheckedFlash {
  readonly command: FlashCommand;
  readonly dir: BuildDir;
  /** The keyboard that the command names. */
  readonly board: Board;
  /** The file to copy, as `chooseFile` read it. */
  readonly file: ChosenFile;
  /** The builds of the other keyboards, for the guard before the copy (see `assertSameKeyboard`). */
  readonly others: readonly OtherBuilds[];
}

/**
 * Do every check that must pass before the first copy. The function chooses
 * the file of each flash, tests the clock against the log, tests that the
 * script can write the log, and reads the builds of the other keyboards for
 * the guard. It copies nothing, waits for no drive, and says no line. A run of
 * more than one flash calls it one time for all flashes, thus a fault in a
 * later file stops the run before the first half takes its file.
 *
 * The function reads the log one time. It tests each flash against the rows
 * of its own half.
 *
 * @param commands The flashes to check, in the order of the run. Each one
 *   names the keyboard of `board`.
 * @param dir The build directory of every flash.
 * @param board The keyboard of every flash.
 * @param place The world to act on.
 * @returns The checked flashes, in the order of `commands`.
 * @throws Error When a file does not agree with its manifest or the manifest
 *   has no row for it, when the log does not parse, when the clock time is
 *   earlier than any row of the half of a flash, when the script cannot write
 *   `firmware/<keyboard>/` or the log, or when a file of another keyboard does
 *   not agree with its manifest or does not parse.
 */
function checkFlashes(commands: readonly FlashCommand[], dir: BuildDir, board: Board, place: Place): CheckedFlash[] {
  const files = commands.map((command) => chooseFile(dir.path, command.image));
  const rows = readLog(board);
  for (const command of commands) assertNotBeforeAny(rows, command.half, place.now(), CLOCK_TIME_NAME);
  assertLogWritable(board);
  const others = otherBuildsOf(board.keyboard, place);
  return commands.map((command, index) => ({ command, dir, board, file: files[index], others }));
}

/**
 * Stop the flash when the half on the drive runs an image of another keyboard.
 *
 * Each half of both keyboards shows the same `NICENANO` drive with the same
 * board ID. Only the bytes on the chip tell the keyboard of a half. Thus the
 * guard reads `CURRENT.UF2` after the drive opens and before the copy, and it
 * compares the bytes with the left and the right images of the other keyboard
 * (see `otherBuildsOf`). It says a line before the read, because the read can
 * take some seconds. The bytes stay in memory, as in `--identify`.
 *
 * The guard finds only a build that stands in `firmware/<other keyboard>/`.
 * When that directory holds no build, the guard says so and lets the flash
 * continue: it cannot tell the keyboard, and a stop there blocks every flash
 * until the other keyboard has a build. A half that runs `settings_reset` or
 * a build that no directory holds passes the guard.
 *
 * @param drive The path of the open drive.
 * @param keyboard The keyboard that the command names.
 * @param others The builds of the other keyboards.
 * @param place The world to act on.
 * @throws Error When the half runs an image of another keyboard, when the
 *   drive has no `CURRENT.UF2`, when the read stops, or when the read-back
 *   does not parse or does not cover an image of another keyboard. The script
 *   copied nothing then.
 */
async function assertSameKeyboard(drive: string, keyboard: Keyboard, others: readonly OtherBuilds[], place: Place): Promise<void> {
  const name = KEYBOARD_NAME[keyboard];
  const compared: OtherBuilds[] = [];
  for (const entry of others) {
    if (entry.builds.some((build) => build.images.length > 0)) {
      compared.push(entry);
    } else {
      place.say(
        `${entry.board.label}/ holds no build, thus the script cannot tell a half of the ${KEYBOARD_NAME[entry.board.keyboard]} from a half of the ${name}.`,
      );
    }
  }
  if (compared.length === 0) return;
  const otherNames = compared.map((entry) => KEYBOARD_NAME[entry.board.keyboard]).join(" or ");
  place.say(`reading ${READBACK_FILE} from ${drive}, to make sure that the half is not a half of the ${otherNames}.`);
  const found = matchOtherBuilds(await readBackOf(drive, place), compared);
  if (found.matches.length > 0) {
    const [first] = found.matches;
    throw new Error(
      `${otherKeyboardText(keyboard, first)} The script copied nothing, and the half did not change. Connect a half of the ${name}, or name ${first.board.keyboard} in the command. ${RESET_REMINDER}`,
    );
  }
  if (found.uncovered.length > 0) {
    throw new Error(
      `${READBACK_FILE} does not cover ${found.uncovered.sort().join(", ")}, thus the script cannot make sure that the half is not a half of the ${otherNames}. The script copied nothing. ${RESET_REMINDER}`,
    );
  }
}

/**
 * What a stop of a flash tells about the half: did the half take the file?
 * `took the file` means the drive closed. `did not take the file` means the
 * copy did not start, or the drive did not close. `can have taken part of the
 * file` means the write to the drive failed, thus the half can run a broken
 * file. A drive that closes after the error tells that the half got every
 * block, but only the tests of the half prove it (see `failedCopyStop`).
 */
type HalfOutcome = "took the file" | "did not take the file" | "can have taken part of the file";

/**
 * A stop of `copyAndRecord` after the wait for the drive. It carries the
 * outcome of the half, thus `flashBoth` can tell the person which half runs
 * which build.
 */
class FlashStop extends Error {
  /** What the stop tells about the half. */
  readonly outcome: HalfOutcome;

  /**
   * @param message The message of the stop.
   * @param outcome What the stop tells about the half.
   */
  constructor(message: string, outcome: HalfOutcome) {
    super(message);
    this.name = "FlashStop";
    this.outcome = outcome;
  }
}

/**
 * Tell the outcome of the half for any stop of `copyAndRecord`. A stop that
 * is not a `FlashStop` comes from the wait for the drive, before any copy,
 * thus the half did not take the file.
 *
 * @param error The error that `copyAndRecord` threw.
 * @returns The outcome of the half.
 */
function outcomeOf(error: unknown): HalfOutcome {
  return error instanceof FlashStop ? error.outcome : "did not take the file";
}

/**
 * Give the words that select an image on the command line of a half:
 * `--settings-reset` for the recovery image, and no words for the image of
 * the half.
 *
 * @param image The image.
 * @returns The words with a space before them, or an empty string.
 */
function imageWords(image: FirmwareName): string {
  return image === RESET_IMAGE ? ` ${SETTINGS_RESET_OPTION}` : "";
}

/**
 * Give the command that flashes an image of a build to a half.
 *
 * @param keyboard The keyboard.
 * @param half The half.
 * @param image The image.
 * @param dirName The name of the build directory.
 * @returns The command line, for example `./scripts/flash.ts sofle right --firmware 2026-10-12-0e6bfa6`.
 */
function flashCommandLine(keyboard: Keyboard, half: Half, image: FirmwareName, dirName: string): string {
  return `${commandOf(keyboard)} ${half}${imageWords(image)} ${FIRMWARE_OPTION} ${dirName}`;
}

/**
 * Give the command that adds the row of a flash with the source `by hand`.
 *
 * @param keyboard The keyboard.
 * @param half The half.
 * @param image The image.
 * @param dirName The name of the build directory.
 * @param time The time of the flash, for `--flashed-at`.
 * @returns The command line.
 */
function alreadyFlashedCommandLine(keyboard: Keyboard, half: Half, image: FirmwareName, dirName: string, time: string): string {
  return `${commandOf(keyboard)} ${half}${imageWords(image)} ${ALREADY_FLASHED_OPTION} ${FIRMWARE_OPTION} ${dirName} ${FLASHED_AT_OPTION} ${time}`;
}

/**
 * Wait for the drive of a half to close: `INFO_UF2.TXT` goes away when the
 * bootloader restarts.
 *
 * @param drive The path of the drive.
 * @param place The world to act on. The wait has the bound `place.closeTimeoutMs`.
 * @returns True when the drive closed in the bound.
 */
async function waitForClose(drive: string, place: Place): Promise<boolean> {
  const closed = await waitUntil(
    () => (existsSync(join(drive, UF2_INFO_FILE)) ? null : true),
    place.closeTimeoutMs,
    place.pollMs,
  );
  return closed !== null;
}

/**
 * Make the stop of a copy that failed. The function first says that it waits
 * for the drive to close, and it waits up to `place.closeTimeoutMs`.
 *
 * The bootloader closes its drive after it gets the last block of the file,
 * and the half then restarts. On macOS 27, the write can fail with EIO at that
 * moment: the FAT driver writes the size of the file after the last block, and
 * the half is already off the USB bus. Thus a drive that closes after the
 * error tells that the half got every block, unless a cable came out or a
 * person pressed the reset button. The message then gives the command that
 * adds the row, after the tests of the half pass. A drive that stays open
 * tells that the bootloader did not get every block. The message then gives
 * the command that copies the file again.
 *
 * @param error The error of the write.
 * @param drive The path of the drive.
 * @param checked The flash, after `checkFlashes`.
 * @param place The world to act on.
 * @returns The stop. Its outcome is `can have taken part of the file` in both
 *   cases, because only the tests of the half can prove the file.
 */
async function failedCopyStop(error: unknown, drive: string, { command, dir, board }: CheckedFlash, place: Place): Promise<FlashStop> {
  const failed = `the copy to ${drive} failed: ${error instanceof Error ? error.message : String(error)}`;
  place.say(`${failed}. Waiting up to ${seconds(place.closeTimeoutMs)} for the drive to close.`);
  if (await waitForClose(drive, place)) {
    const record = alreadyFlashedCommandLine(board.keyboard, command.half, command.image, dir.name, place.now());
    return new FlashStop(
      `${failed}. The drive closed after the error. The bootloader closes its drive after it gets the last block of the file. Thus, if the cable stayed connected and nobody pressed the reset button, the half got every block. On macOS, the write gives an error such as EIO when the half restarts before macOS writes the size of the file. Run the tests of the half. If they pass, run this command to add the row:\n${record}`,
      "can have taken part of the file",
    );
  }
  return new FlashStop(
    `${failed}. The drive did not close in ${seconds(place.closeTimeoutMs)} after the error, thus the bootloader did not get every block of the file. The half stays in its bootloader. Run this command to copy the file again:\n${flashCommandLine(board.keyboard, command.half, command.image, dir.name)}`,
    "can have taken part of the file",
  );
}

/**
 * Copy a checked file to the drive of a half, wait for the drive to close, and
 * add a row to the log.
 *
 * The copy writes the bytes that the SHA-256 check read. It never reads the
 * file again, thus a change of the file during the wait for the drive cannot
 * make the row record a SHA-256 that the copied bytes do not have.
 *
 * After the drive opens and before the copy, the guard stops the flash when
 * the half runs an image of another keyboard (see `assertSameKeyboard`).
 *
 * The script says through `place.say`, at the time of each event, what it
 * waits for, and the time that remains during the wait for the drive to open.
 * It also says when it reads the half for the guard, when the copy ends and
 * the wait for the drive to close starts, and when the drive closed. When the
 * copy fails, it says the error and that it waits for the drive to close (see
 * `failedCopyStop`). It does not say that the half took the file when the
 * drive does not close. These lines do not go into the result of `run`.
 *
 * @param checked The flash, after `checkFlashes`.
 * @param place The world to act on.
 * @returns The row that the script added.
 * @throws FlashStop When the script stops after the copy started. The
 *   `outcome` tells what the half did. The copy failed: `can have taken part of
 *   the file`, and the message tells if the drive closed after the error (see
 *   `failedCopyStop`). The drive did not close: `did not take the file`. The
 *   write of the row failed after the drive closed: `took the file`, and the
 *   message gives the row and the command that adds the row. No row is added
 *   in the first two cases.
 * @throws Error When the wait for the drive stops, or when the guard stops
 *   the flash. The half did not take the file, and the script adds no row.
 */
async function copyAndRecord(checked: CheckedFlash, place: Place): Promise<FlashRow> {
  const { command, dir, board, file, others } = checked;
  const drive = await waitForDrive(place, command.half);
  await assertSameKeyboard(drive, board.keyboard, others, place);
  try {
    writeFileSync(join(drive, `${command.image}.uf2`), file.bytes);
  } catch (error) {
    throw await failedCopyStop(error, drive, checked, place);
  }
  place.say(`copied ${command.image}.uf2 to ${drive}. Waiting up to ${seconds(place.closeTimeoutMs)} for the drive to close.`);
  if (!(await waitForClose(drive, place))) {
    throw new FlashStop(
      `${drive} did not close after the copy, thus the half did not take the file. The script added no row.`,
      "did not take the file",
    );
  }
  place.say(`the drive closed. The ${command.half} half took ${command.image}.uf2.`);
  const row: FlashRow = {
    time: place.now(),
    half: command.half,
    image: command.image,
    directory: dir.name,
    commit: file.commit,
    sha256: file.sha256,
    source: "tool",
  };
  try {
    appendRow(board, row);
  } catch (error) {
    const logPath = logPathOf(board);
    throw new FlashStop(
      `the half took ${row.image}.uf2, but the script cannot write its row to ${logPath}: ${error instanceof Error ? error.message : String(error)}. The script did not write the row at the time of the flash. Thus the command adds this row with the source by hand:\n${renderRow({ ...row, source: "by hand" })}\nCorrect the cause, then run this command to add the row:\n${alreadyFlashedCommandLine(board.keyboard, row.half, row.image, row.directory, row.time)}`,
      "took the file",
    );
  }
  return row;
}

/**
 * Copy a firmware file to the drive of a half, and add a row to the log.
 *
 * The script stops before the drive wait and the copy when the file does not
 * agree with its manifest, when the log does not parse, when the script cannot
 * write `firmware/<keyboard>/` or the log, or when the clock time is earlier than any row
 * of the same half. A flash never writes a row that stands before any row of
 * its half. The checks are those of `checkFlashes`, and the rest is
 * `copyAndRecord`: the lines that the script says, the copy, and the row.
 *
 * @param command The flash to do.
 * @param place The world to act on.
 * @returns The row that the script added.
 * @throws Error When the script stops. It adds no row then. When the write of
 *   the row fails after the half took the file, the message says so, gives the
 *   row, and gives the command that adds the row.
 */
export async function flash(command: FlashCommand, place: Place): Promise<FlashRow> {
  const board = boardOf(command.keyboard, place);
  const [checked] = checkFlashes([command], resolveFirmwareDir(command.firmware, board, place), board, place);
  return copyAndRecord(checked, place);
}

/**
 * The central half of each keyboard. It runs the keymap, and it talks to the
 * computer. `both` flashes it last, thus it types during the flash of the
 * other half. The right half of the Sofle holds the trackpad
 * (Lock-Free-Labs/keyboards#15). The left half of the Corne talks to ZMK Studio.
 */
const CENTRAL_HALF: Readonly<Record<Keyboard, Half>> = { corne: LEFT_WORD, sofle: RIGHT_WORD };

/** The order of the halves in a `both` run of one keyboard. */
interface BothOrder {
  readonly keyboard: Keyboard;
  /** The peripheral half. The run flashes it first. */
  readonly first: Half;
  /** The central half. The run flashes it last. */
  readonly second: Half;
}

/**
 * Give the order of the halves in a `both` run: the peripheral half first,
 * the central half last.
 *
 * @param keyboard The keyboard.
 * @returns The order.
 */
function bothOrderOf(keyboard: Keyboard): BothOrder {
  const second = CENTRAL_HALF[keyboard];
  return { keyboard, first: second === LEFT_WORD ? RIGHT_WORD : LEFT_WORD, second };
}

/**
 * The line that tells the person what a `both` run does.
 *
 * @param order The order of the halves.
 * @param dirName The name of the build directory.
 * @returns The line.
 */
function bothPlanLine(order: BothOrder, dirName: string): string {
  return `this run flashes the ${order.first} half, then the ${order.second} half, with the files of ${dirName}.`;
}

/**
 * The line that tells the person to connect the first half.
 *
 * @param order The order of the halves.
 * @returns The line.
 */
function connectFirstLine(order: BothOrder): string {
  return `connect the ${order.first} half with a USB cable, and double-tap its reset button.`;
}

/**
 * The line that tells the person to swap the halves.
 *
 * @param order The order of the halves.
 * @returns The line.
 */
function swapHalvesLine(order: BothOrder): string {
  return `disconnect the ${order.first} half, connect the ${order.second} half, and double-tap its reset button.`;
}

/**
 * The command that flashes the second half with the files of a build.
 *
 * @param order The order of the halves.
 * @param dirName The name of the build directory.
 * @returns The command line.
 */
function finishSecondCommand(order: BothOrder, dirName: string): string {
  return flashCommandLine(order.keyboard, order.second, imageOf(order.keyboard, order.second), dirName);
}

/**
 * The note for the case that the first half runs the build and the second
 * half does not.
 *
 * @param order The order of the halves.
 * @param dirName The name of the build directory.
 * @returns The note.
 */
function firstRunsNote(order: BothOrder, dirName: string): string {
  return `The ${order.first} half runs ${dirName} now, and the ${order.second} half does not. To finish the work, flash the ${order.second} half:\n${finishSecondCommand(order, dirName)}`;
}

/**
 * The note that a stop of the first half adds to its message. It tells which
 * half runs the build, and how to finish the work.
 *
 * @param order The order of the halves.
 * @param outcome What the first half did.
 * @param dirName The name of the build directory.
 * @returns The note, or null when no half changed. The log did not change
 *   then, and the original message says all.
 */
function firstStopNote(order: BothOrder, outcome: HalfOutcome, dirName: string): string | null {
  switch (outcome) {
    case "did not take the file":
      return null;
    case "took the file":
      return firstRunsNote(order, dirName);
    case "can have taken part of the file":
      return `The ${order.second} half does not run ${dirName}. When the ${order.first} half runs ${dirName}, flash the ${order.second} half:\n${finishSecondCommand(order, dirName)}`;
  }
}

/**
 * The note that a stop of the second half adds to its message. It tells which
 * half runs the build, and how to finish the work.
 *
 * @param order The order of the halves.
 * @param outcome What the second half did.
 * @param dirName The name of the build directory.
 * @returns The note.
 */
function secondStopNote(order: BothOrder, outcome: HalfOutcome, dirName: string): string {
  switch (outcome) {
    case "did not take the file":
      return firstRunsNote(order, dirName);
    case "can have taken part of the file":
      return `The ${order.first} half runs ${dirName} now. If the tests of the ${order.second} half fail, flash the ${order.second} half again:\n${finishSecondCommand(order, dirName)}`;
    case "took the file":
      return `Both halves run ${dirName} now.`;
  }
}

/**
 * Add a note to the message of a stop.
 *
 * @param error The error that stopped the run.
 * @param note The note to add.
 * @returns An `Error` with the original message, a newline, and the note.
 */
function withNote(error: unknown, note: string): Error {
  const message = error instanceof Error ? error.message : String(error);
  return new Error(`${message}\n${note}`);
}

/**
 * Flash both halves of one keyboard with the files of one build: the
 * peripheral half first, then the central half (see `CENTRAL_HALF`). On the
 * Sofle, that is the left half, then the right half. On the Corne, it is the
 * right half, then the left half. The function resolves the build directory
 * one time, thus a new `latest` between the two flashes cannot give the halves
 * two builds. It does every check for both halves before it says a line or
 * copies a file (see `checkFlashes`), thus a fault in the second file stops
 * the run before the first half takes its file. It never waits for a key
 * press: the drive of each half opens when the person double-taps the reset
 * button, and the tool sees that.
 *
 * The function says three lines through `place.say`. The first two come
 * after the checks and before the wait for the first half: what the run does,
 * and how to connect the first half. The third comes after the first half took
 * its file and its row stands in the log: how to swap the halves. Each copy
 * says its own lines (see `copyAndRecord`).
 *
 * @param command The flash of both halves.
 * @param place The world to act on.
 * @returns The row of the first half and the row of the second half, in that order.
 * @throws Error When the script stops (see `flash`). A stop before the script
 *   wrote the row of the first half adds no row. A stop after that write leaves
 *   the row of the first half in the log. A stop of the second half has its
 *   original message, a newline, and a note. The note says which half runs
 *   the build, and gives the command that flashes the second half
 *   (`./scripts/flash.ts <keyboard> <second half> --firmware <dir>`).
 *   When the second half did not take the file, the note says that the second
 *   half does not run the build. When the copy failed, the note says to flash
 *   the second half again if its tests fail. When the second half took the
 *   file and only its row failed, the note says that both halves run the build.
 *   A stop of the first half has a note too, except when the first half did
 *   not take the file (no half changed, and the original error stands). When
 *   only the row of the first half failed, the note says that the first half
 *   runs the build, and gives the command for the second half. When the copy to
 *   the first half failed, the note says that the second half does not run the
 *   build, and gives the command for the second half after the first half runs
 *   the build. The script never says the swap line and never waits for the
 *   second half after a stop of the first half.
 */
export async function flashBoth(command: BothCommand, place: Place): Promise<readonly [FlashRow, FlashRow]> {
  const { keyboard, firmware } = command;
  const order = bothOrderOf(keyboard);
  const board = boardOf(keyboard, place);
  const dir = resolveFirmwareDir(firmware, board, place);
  const [first, second] = checkFlashes(
    [order.first, order.second].map((half) => ({ kind: "flash", keyboard, half, image: imageOf(keyboard, half), firmware })),
    dir,
    board,
    place,
  );
  place.say(bothPlanLine(order, dir.name));
  place.say(connectFirstLine(order));
  let firstRow: FlashRow;
  try {
    firstRow = await copyAndRecord(first, place);
  } catch (error) {
    const note = firstStopNote(order, outcomeOf(error), dir.name);
    throw note === null ? error : withNote(error, note);
  }
  place.say(swapHalvesLine(order));
  let secondRow: FlashRow;
  try {
    secondRow = await copyAndRecord(second, place);
  } catch (error) {
    throw withNote(error, secondStopNote(order, outcomeOf(error), dir.name));
  }
  return [firstRow, secondRow];
}

/**
 * Tell if one time is later than another, on the precision that both have.
 * When either time is a date only, the script compares the dates, and an
 * equal date is not later.
 *
 * @param time The time to test.
 * @param other The time to compare with.
 * @returns True when `time` is later than `other`.
 */
function isLater(time: string, other: string): boolean {
  const shared = time.length === DATE_LENGTH || other.length === DATE_LENGTH ? DATE_LENGTH : time.length;
  return time.slice(0, shared) > other.slice(0, shared);
}

/**
 * Record a flash that has no row. This is a flash with `cp` or the Finder, a
 * flash on a different computer, or a flash of this tool whose row it could
 * not write. The script copies nothing and waits for no drive. The script
 * stops when the time of the row is in the future, or when it is earlier than
 * any row of the same half.
 *
 * @param command The record to make.
 * @param place The world to act on.
 * @returns The row that the script added.
 * @throws Error When the script stops. It adds no row then.
 */
export function recordFlash(command: AlreadyFlashedCommand, place: Place): FlashRow {
  const board = boardOf(command.keyboard, place);
  const dir = resolveFirmwareDir(command.firmware, board, place);
  const file = chooseFile(dir.path, command.image);
  const rows = readLog(board);
  const time = command.flashedAt ?? place.now();
  if (isLater(time, place.now())) {
    throw new Error(`${FLASHED_AT_OPTION} ${time} is later than now (${place.now()}). A flash cannot stand in the future.`);
  }
  assertNotBeforeAny(rows, command.half, time, command.flashedAt === null ? CLOCK_TIME_NAME : FLASHED_AT_OPTION);
  const row: FlashRow = {
    time,
    half: command.half,
    image: command.image,
    directory: dir.name,
    commit: file.commit,
    sha256: file.sha256,
    source: "by hand",
  };
  appendRow(board, row);
  return row;
}

// ---------------------------------------------------------------------------
// The status
// ---------------------------------------------------------------------------

/** What `zmkPin` found in the text of `config/west.yml`. */
export type ZmkPin =
  | { readonly kind: "pin"; readonly pin: string }
  | { readonly kind: "unknown"; readonly reason: string };

/** The name of the project that holds ZMK in `config/west.yml`. */
const ZMK_PROJECT = "zmk";

/** A revision that is a pin: a full commit hash in lower-case hex. */
const FULL_HASH = /^[0-9a-f]{40}$/;

/** One line of the manifest, with its indent and its text without comment. */
interface YamlLine {
  readonly indent: number;
  readonly text: string;
}

/**
 * Cut the lines of a block-style YAML text into indent and text. The function
 * removes a comment (`#` at the start of a line or after a space) and drops
 * the lines that stay empty.
 *
 * @param text The YAML text.
 * @returns The lines that hold content.
 */
function yamlLines(text: string): YamlLine[] {
  const lines: YamlLine[] = [];
  for (const raw of text.split("\n")) {
    const text = raw.replace(/(^|\s)#.*$/, "").trimEnd();
    if (text.trim() === "") continue;
    lines.push({ indent: text.length - text.trimStart().length, text: text.trim() });
  }
  return lines;
}

/**
 * Remove one pair of quotes from a YAML value.
 *
 * @param value The value as written.
 * @returns The value without the quotes around it.
 */
function unquote(value: string): string {
  const quoted = /^(['"])(.*)\1$/.exec(value);
  return quoted === null ? value : quoted[2];
}

/**
 * Read the pin of ZMK from the text of `config/west.yml`.
 *
 * The file is block-style YAML, and no YAML library stands in this repository.
 * The function walks `manifest:`, then `projects:`, then the list items. It
 * fails closed: each form that it cannot read with certainty gives `unknown`
 * and the reason. A branch or a tag is not a pin.
 *
 * @param text The text of `config/west.yml`.
 * @returns The pin (40 lower-case hex characters), or `unknown` with the reason.
 */
export function zmkPin(text: string): ZmkPin {
  const unknown = (reason: string): ZmkPin => ({ kind: "unknown", reason });
  const lines = yamlLines(text);
  const manifestAt = lines.findIndex((line) => line.indent === 0 && line.text === "manifest:");
  const projectsAt = manifestAt === -1 ? -1 : lines.findIndex((line, index) => index > manifestAt && line.text === "projects:");
  if (projectsAt === -1) return unknown("config/west.yml has no manifest with a projects list");
  const projectsIndent = lines[projectsAt].indent;

  // The block of the projects list ends at the first line that stands out of it.
  const block: YamlLine[] = [];
  for (const line of lines.slice(projectsAt + 1)) {
    const inside = line.indent > projectsIndent || (line.indent === projectsIndent && line.text.startsWith("-"));
    if (!inside) break;
    block.push(line);
  }
  if (block.length === 0) return unknown("the projects list of config/west.yml is empty");
  if (block.some((line) => /^-\s*[{[]/.test(line.text))) {
    return unknown("config/west.yml has a list item in flow style, and zmkPin cannot read it with certainty");
  }

  // Each item starts at a dash with the indent of the first dash.
  const itemIndent = block[0].indent;
  const items: Array<Map<string, string>> = [];
  let keyIndent = -1;
  for (const line of block) {
    let content = line.text;
    let indent = line.indent;
    if (indent === itemIndent && content.startsWith("-")) {
      items.push(new Map());
      content = content.replace(/^-\s*/, "");
      indent = line.indent + (line.text.length - content.length);
      keyIndent = indent;
      if (content === "") continue;
    } else if (items.length === 0 || indent !== keyIndent) {
      continue; // A nested line: it is not a key of the item.
    }
    const pair = /^([A-Za-z0-9_.-]+):\s*(.*)$/.exec(content);
    if (pair !== null) items[items.length - 1].set(pair[1], unquote(pair[2]));
  }

  const zmk = items.filter((item) => item.get("name") === ZMK_PROJECT);
  if (zmk.length === 0) return unknown(`config/west.yml has no project named ${ZMK_PROJECT}`);
  if (zmk.length > 1) return unknown(`config/west.yml has more than one project named ${ZMK_PROJECT}`);
  const revision = zmk[0].get("revision");
  if (revision === undefined || revision === "") return unknown(`the ${ZMK_PROJECT} project has no revision`);
  if (!FULL_HASH.test(revision)) {
    return unknown(`the revision of ${ZMK_PROJECT} is ${JSON.stringify(revision)}, which is not a full commit hash, thus it is not a pin`);
  }
  return { kind: "pin", pin: revision };
}

/** The halves, in the order that `status` shows them. */
const HALVES: readonly Half[] = ["left", "right"];

/** The name of the link to the build that the tests proved. */
const LAST_KNOWN_GOOD_LINK = "last-known-good";

/** The image that holds no keymap. Both keyboards share it. */
const RESET_IMAGE: FirmwareName = SETTINGS_RESET;

/** The length of a short ZMK pin in a warning. */
const ZMK_PIN_SHORT = 7;

/** The width of the half column of a line of `status`. */
const HALF_COLUMN_WIDTH = 5;

/** The text of a line of `status` for a half with no row. */
const NO_ROW = "no row";

/** The start of each warning line that `--status` prints. */
const WARNING_PREFIX = "warning: ";

/** The rule that the ZMK pin warning quotes. The note of each keyboard holds it. */
const PIN_RULE = "Never run the two halves on different ZMK commits.";

/** What `status` gives back. */
export interface StatusReport {
  /** One line for each half, left first. */
  readonly lines: readonly string[];
  /** One full sentence for each thing that needs a person. */
  readonly warnings: readonly string[];
}

/**
 * Show the last row of each half of one keyboard, and the warnings.
 *
 * @param keyboard The keyboard that the command names.
 * @param place The world to read.
 * @returns The lines and the warnings.
 * @throws Error When the log does not parse.
 */
export function status(keyboard: Keyboard, place: Place): StatusReport {
  const board = boardOf(keyboard, place);
  const command = commandOf(keyboard);
  const rows = readLog(board);
  const lastOf = (half: Half): FlashRow | undefined => rows.filter((row) => row.half === half).at(-1);
  const lines = HALVES.map((half) => {
    const row = lastOf(half);
    if (row === undefined) return `${half.padEnd(HALF_COLUMN_WIDTH)}  ${NO_ROW}`;
    const commit = row.commit === NO_MANIFEST ? NO_MANIFEST : shortSha(row.commit);
    return `${half.padEnd(HALF_COLUMN_WIDTH)}  ${row.time}  ${row.image}  ${row.directory}  ${commit}  ${row.source}`;
  });
  const warnings: string[] = [];
  for (const half of HALVES) {
    const row = lastOf(half);
    if (row === undefined) {
      warnings.push(
        `The flash log has no row for the ${half} half, thus the log cannot tell what the half runs. Add a row with ${command} ${half} ${ALREADY_FLASHED_OPTION} ${FIRMWARE_OPTION} <directory>.`,
      );
    } else if (row.image === RESET_IMAGE) {
      warnings.push(
        `The ${half} half runs ${RESET_IMAGE} and has no keymap. Flash the half with its firmware: ${command} ${half}.`,
      );
    }
  }
  warnings.push(...pinWarnings(place, keyboard, lastOf("left"), lastOf("right")));
  for (const half of HALVES) {
    const row = lastOf(half);
    if (row !== undefined && row.image !== RESET_IMAGE) warnings.push(...latestWarnings(board, half, row));
  }
  for (const half of HALVES) {
    const row = lastOf(half);
    if (row !== undefined && row.image !== RESET_IMAGE) warnings.push(...goodWarnings(board, half, row));
  }
  warnings.push(...otherCheckoutWarnings(place, board, rows));
  return { lines, warnings };
}

/**
 * Warn when the flash log of a different worktree holds a newer row of a half,
 * or a different row that the times cannot order with the last row here.
 *
 * Each checkout keeps its own log, thus a flash in a worktree records its row
 * on the branch of that worktree only. For each half, the function compares
 * the last row of each other checkout with the last row here. It skips a row
 * that this log also holds, and a row that is strictly earlier than the last
 * row here. A row is newer when its time is later. A row is a tie when the
 * times give no order, for example a date only and a full time on the same
 * day. The function warns once for each half. The newest row wins, and on
 * equal order the first checkout in the list wins. A tie gives a warning only
 * when no row is newer. A checkout with no log holds no rows. A log that does
 * not parse gives a warning. Git that cannot list the checkouts gives one
 * warning.
 *
 * @param place The world to read.
 * @param board The keyboard whose logs the function compares. It reads
 *   `firmware/<keyboard>/flash-log.md` in each other checkout, and no other log.
 * @param rows The rows of the log of this checkout.
 * @returns The warnings, none when no other checkout holds a row that is newer
 * or that the times cannot order.
 */
function otherCheckoutWarnings(place: Place, board: Board, rows: readonly FlashRow[]): string[] {
  let checkouts: readonly OtherCheckout[];
  try {
    checkouts = place.otherCheckouts();
  } catch (error) {
    return [
      `${STATUS_OPTION} cannot list the other checkouts of the repository, thus it cannot compare their flash logs: ${error instanceof Error ? error.message : String(error)}`,
    ];
  }
  const warnings: string[] = [];
  const checkoutLogs: { readonly checkout: OtherCheckout; readonly rows: readonly FlashRow[] }[] = [];
  for (const checkout of checkouts) {
    const logPath = join(checkout.path, board.label, FLASH_LOG_FILE);
    if (!existsSync(logPath)) continue;
    try {
      checkoutLogs.push({ checkout, rows: parseFlashLog(board.keyboard, readFileSync(logPath, "utf8")) });
    } catch (error) {
      warnings.push(
        `The flash log of the checkout ${checkout.path} (${branchText(checkout)}) does not parse, thus ${STATUS_OPTION} cannot compare it with this log: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
  for (const half of HALVES) {
    const here = rows.filter((candidate) => candidate.half === half);
    const mine = here.at(-1);
    const held = new Set(here.map(renderRow));
    let newest: { readonly checkout: OtherCheckout; readonly row: FlashRow } | undefined;
    let tie: { readonly checkout: OtherCheckout; readonly row: FlashRow } | undefined;
    for (const { checkout, rows: theirs } of checkoutLogs) {
      const row = theirs.filter((candidate) => candidate.half === half).at(-1);
      if (row === undefined) continue;
      if (mine !== undefined && (held.has(renderRow(row)) || isLater(mine.time, row.time))) continue;
      if (mine === undefined || isLater(row.time, mine.time)) {
        if (newest === undefined || isLater(row.time, newest.row.time)) newest = { checkout, row };
      } else if (tie === undefined) {
        tie = { checkout, row };
      }
    }
    const rest =
      "A flash that a different branch records does not show in this log until that branch merges.";
    const action = `Merge that branch, or run ${commandOf(board.keyboard)} ${STATUS_OPTION} in that checkout.`;
    if (newest !== undefined) {
      const { checkout, row } = newest;
      warnings.push(
        `The flash log of the checkout ${checkout.path} (${branchText(checkout)}) holds a newer row of the ${half} half: ${row.time}  ${row.image}  ${row.directory}. ${rest} ${action}`,
      );
    } else if (tie !== undefined && mine !== undefined) {
      const { checkout, row } = tie;
      warnings.push(
        `The flash log of the checkout ${checkout.path} (${branchText(checkout)}) holds a different row of the ${half} half: ${row.time}  ${row.image}  ${row.directory}. The time ${row.time} and the time ${mine.time} of the last row here do not tell which flash came last. ${rest} ${action}`,
      );
    }
  }
  return warnings;
}

/**
 * Name the branch of a checkout for a message.
 *
 * @param checkout The checkout.
 * @returns `branch <name>`, or `detached HEAD`.
 */
function branchText(checkout: OtherCheckout): string {
  return checkout.branch === null ? "detached HEAD" : `branch ${checkout.branch}`;
}

/**
 * Warn when a half does not run `firmware/<keyboard>/last-known-good`.
 *
 * The SHA-256 of the file of the image in the link decides. A missing link
 * gives a warning too. The script cannot tell if a build works. The tests
 * after the flash decide, and the owner moves the link by hand.
 *
 * @param board The keyboard of the half.
 * @param half The half.
 * @param row The last row of the half, which does not hold the reset image.
 * @returns The warnings, none when the half runs the known good build.
 * @throws Error When the link holds no usable file for the image.
 */
function goodWarnings(board: Board, half: Half, row: FlashRow): string[] {
  const good = fileOfLink(board, LAST_KNOWN_GOOD_LINK, row.image);
  if (good === null) {
    return [
      `${board.label}/${LAST_KNOWN_GOOD_LINK} does not exist, thus the ${half} half cannot run it. When the tests prove a build, the owner makes the link by hand.`,
    ];
  }
  if (good.file.sha256 === row.sha256) return [];
  return [
    `The ${half} half does not run ${board.label}/${LAST_KNOWN_GOOD_LINK} (${good.name}). The tests after the flash decide if the build works, and the owner moves the link by hand.`,
  ];
}

/**
 * Read the `Built` value of the manifest of a build directory.
 *
 * @param dir The path of the build directory.
 * @returns The value, or null when the directory has no readable manifest.
 */
function builtAtOf(dir: string): string | null {
  try {
    return parseManifest(readFileSync(join(dir, MANIFEST_FILE), "utf8")).builtAt;
  } catch {
    return null;
  }
}

/**
 * Find the file of an image in a link of `firmware/<keyboard>/`, such as `latest`.
 *
 * @param board The keyboard of the link.
 * @param linkName The name of the link.
 * @param image The image to find.
 * @returns The real directory that the link points at, the chosen file, and
 *   the name of that directory. Null when the link does not exist.
 * @throws Error When the directory holds no usable file for the image.
 */
function fileOfLink(
  board: Board,
  linkName: string,
  image: FirmwareName,
): { readonly dir: string; readonly name: string; readonly file: ChosenFile } | null {
  const link = join(board.root, linkName);
  if (!existsSync(link)) return null;
  const dir = realpathSync(link);
  return { dir, name: relative(realpathSync(board.root), dir), file: chooseFile(dir, image) };
}

/**
 * Warn when `firmware/<keyboard>/latest` holds a newer build than a half runs.
 *
 * The check finds the file of the image in `latest`. The same SHA-256 means
 * the same firmware, whatever the directory name is. Else the check compares
 * the `Built` values of the two manifests. A build with no readable manifest
 * counts as older, because every build since `get-firmware.ts` has one. A
 * `latest` with no readable manifest gives no warning, because the check
 * cannot tell that it is newer.
 *
 * @param board The keyboard of the half.
 * @param half The half.
 * @param row The last row of the half, which does not hold the reset image.
 * @returns The warnings, none when the half runs the newest build.
 * @throws Error When `latest` holds no usable file for the image.
 */
function latestWarnings(board: Board, half: Half, row: FlashRow): string[] {
  const latest = fileOfLink(board, LATEST_LINK, row.image);
  if (latest === null || latest.file.sha256 === row.sha256) return [];
  const latestBuilt = builtAtOf(latest.dir);
  if (latestBuilt === null) return [];
  const rowBuilt = builtAtOf(join(board.root, row.directory));
  if (rowBuilt !== null && latestBuilt <= rowBuilt) return [];
  return [
    `${board.label}/${LATEST_LINK} (${latest.name}) is newer than the build of the ${half} half (${row.directory}). Flash the half with ${commandOf(board.keyboard)} ${half} when you want the newer build.`,
  ];
}

/**
 * Find the ZMK pin of the build that a row names.
 *
 * @param place The world to read.
 * @param row The row.
 * @returns The pin, or the reason why the pin is not known.
 */
function pinOfRow(place: Place, row: FlashRow): ZmkPin {
  if (row.commit === NO_MANIFEST) {
    return { kind: "unknown", reason: "the build has no manifest, thus the row names no commit" };
  }
  const text = place.westAt(row.commit);
  if (text === null) {
    return { kind: "unknown", reason: `git cannot give config/west.yml at commit ${shortSha(row.commit)}` };
  }
  return zmkPin(text);
}

/**
 * Compare the ZMK pins of the two halves.
 *
 * The check applies when both halves have a row and neither runs the reset
 * image. Two rows with the same commit have the same pin, and the check does
 * not read git for them.
 *
 * @param place The world to read.
 * @param keyboard The keyboard. The warning quotes its note.
 * @param left The last row of the left half, if any.
 * @param right The last row of the right half, if any.
 * @returns The warnings, none when the pins agree.
 */
function pinWarnings(place: Place, keyboard: Keyboard, left: FlashRow | undefined, right: FlashRow | undefined): string[] {
  if (left === undefined || right === undefined || left.image === RESET_IMAGE || right.image === RESET_IMAGE) return [];
  if (left.commit === right.commit && left.commit !== NO_MANIFEST) return [];
  const pins = { left: pinOfRow(place, left), right: pinOfRow(place, right) };
  const warnings: string[] = [];
  for (const half of HALVES) {
    const pin = pins[half];
    if (pin.kind === "unknown") {
      warnings.push(
        `The ZMK pin of the ${half} half is not known, because ${pin.reason}. Make sure by hand that both halves run the same ZMK commit.`,
      );
    }
  }
  if (pins.left.kind === "pin" && pins.right.kind === "pin" && pins.left.pin !== pins.right.pin) {
    warnings.push(
      `The halves run different ZMK pins: the left half runs ${pins.left.pin.slice(0, ZMK_PIN_SHORT)} and the right half runs ${pins.right.pin.slice(0, ZMK_PIN_SHORT)}. notes/${keyboard}.md says: "${PIN_RULE}" Flash both halves from one build.`,
    );
  }
  return warnings;
}

// ---------------------------------------------------------------------------
// identify: which build does the half in the bootloader run?
// ---------------------------------------------------------------------------

/** The UF2 file that the bootloader makes from the flash, in the drive. */
export const READBACK_FILE = "CURRENT.UF2";

/**
 * The most bytes that the read of `CURRENT.UF2` keeps. The whole flash of the
 * nRF52840 is 1 MiB, and the same flash in 256-byte UF2 blocks is 2 MiB.
 */
const READ_LIMIT_BYTES = 4 * 1024 * 1024;

/** The size of one UF2 block, in bytes. */
const UF2_BLOCK_SIZE = 512;

/** The size of the payload of each block that this tool accepts, in bytes. */
const UF2_PAYLOAD_SIZE = 256;

/** The offset of the payload in a UF2 block. */
const UF2_PAYLOAD_OFFSET = 32;

/** The first magic number of a UF2 block. */
const UF2_MAGIC_START_0 = 0x0a324655;

/** The second magic number of a UF2 block. */
const UF2_MAGIC_START_1 = 0x9e5d5157;

/** The magic number at the end of a UF2 block. */
const UF2_MAGIC_END = 0x0ab16f30;

/** The flag that says the family ID field holds a family ID. */
const UF2_FLAG_FAMILY_ID = 0x00002000;

/** The ID that the family ID field of each block of a UF2 file must hold, and who gives it. */
interface Uf2Family {
  readonly id: number;
  /** The words that name the owner of the ID in the message of a stop. */
  readonly owner: string;
}

/** Each image of `firmware/<keyboard>/` carries the family ID of the nRF52840. */
const IMAGE_FAMILY: Uf2Family = { id: 0xada52840, owner: "an image of the nRF52840 has" };

/**
 * The bootloader of the nice!nano writes its board ID in the family ID field of
 * each block of `CURRENT.UF2`, not the family ID of the nRF52840. The board ID
 * is `CFG_UF2_BOARD_APP_ID` of the Adafruit nRF52 bootloader: the USB VID
 * 0x239A and the PID 0x00B3. Bootloader 0.6.0 on the real board gave it on
 * 2026-10-12.
 */
const READBACK_FAMILY: Uf2Family = { id: 0x239a00b3, owner: "the bootloader of the nice!nano gives" };

/** Where the fields stand in a UF2 block, as byte offsets. */
const UF2_FIELD = { magic0: 0, magic1: 4, flags: 8, address: 12, size: 16, family: 28, magicEnd: UF2_BLOCK_SIZE - 4 } as const;

/** The word that starts the line of a match in the output of `identify`. */
const MATCH_WORD = "match";

/** The word that starts the line about the flash log in the output of `identify`. */
const LOG_WORD = "log";

/** The end of the name of a firmware file. */
const UF2_EXTENSION = ".uf2";

/** The reminder that ends the output. The half stays in the bootloader until the person acts. */
const RESET_REMINDER =
  "Press the reset button of the half one time, or disconnect the half. The half stays in the bootloader until then.";

/** The radix of a hex number. */
const HEX_RADIX = 16;

/** What `identify` gives back. */
export interface IdentifyReport {
  /** The lines for standard output. `run` prints these first, then the warnings, then `RESET_REMINDER`. */
  readonly lines: readonly string[];
  /** One full sentence for each thing that needs a person. */
  readonly warnings: readonly string[];
  /** 0 when a build matches and agrees with the log. 1 for every other answer. */
  readonly exitCode: 0 | 1;
}

/** The blocks of a UF2 file: the payload of each address. */
type Uf2Blocks = ReadonlyMap<number, Buffer>;

/**
 * Parse the bytes of a UF2 file into a map from the address of a block to its
 * payload. The function accepts only the form that the nRF52840 files have.
 *
 * @param bytes The bytes of the file.
 * @param label The name of the file, for the message of a stop.
 * @param family The ID that the family ID field of each block must hold:
 *   `IMAGE_FAMILY` for an image, `READBACK_FAMILY` for `CURRENT.UF2`.
 * @returns The payload of each block, by address.
 * @throws Error When the length is 0 or not a multiple of 512, when a magic
 *   number is wrong, when the family flag is not set or the family ID is not
 *   `family`, when the payload size is not 256, when an address is not a
 *   multiple of 256, or when an address stands twice. The message names the
 *   file and the block.
 */
function parseUf2(bytes: Buffer, label: string, family: Uf2Family): Uf2Blocks {
  if (bytes.length === 0 || bytes.length % UF2_BLOCK_SIZE !== 0) {
    throw new Error(`${label} has ${bytes.length} bytes, and that is not a whole number of ${UF2_BLOCK_SIZE}-byte UF2 blocks`);
  }
  const blocks = new Map<number, Buffer>();
  for (let number = 0; number * UF2_BLOCK_SIZE < bytes.length; number++) {
    const at = number * UF2_BLOCK_SIZE;
    const word = (field: number): number => bytes.readUInt32LE(at + field);
    const fail = (why: string): Error => new Error(`${label}, block ${number}: ${why}`);
    if (
      word(UF2_FIELD.magic0) !== UF2_MAGIC_START_0 ||
      word(UF2_FIELD.magic1) !== UF2_MAGIC_START_1 ||
      word(UF2_FIELD.magicEnd) !== UF2_MAGIC_END
    ) {
      throw fail("a magic number is wrong, thus this is not a UF2 block");
    }
    if ((word(UF2_FIELD.flags) & UF2_FLAG_FAMILY_ID) === 0) throw fail("the family flag is not set");
    if (word(UF2_FIELD.family) !== family.id) {
      throw fail(`the family ID is 0x${word(UF2_FIELD.family).toString(HEX_RADIX)}, and ${family.owner} 0x${family.id.toString(HEX_RADIX)}`);
    }
    if (word(UF2_FIELD.size) !== UF2_PAYLOAD_SIZE) {
      throw fail(`the payload has ${word(UF2_FIELD.size)} bytes, and this tool reads only ${UF2_PAYLOAD_SIZE}`);
    }
    const address = word(UF2_FIELD.address);
    if (address % UF2_PAYLOAD_SIZE !== 0) throw fail(`the address 0x${address.toString(HEX_RADIX)} is not a multiple of ${UF2_PAYLOAD_SIZE}`);
    if (blocks.has(address)) throw fail(`the address 0x${address.toString(HEX_RADIX)} stands twice`);
    blocks.set(address, bytes.subarray(at + UF2_PAYLOAD_OFFSET, at + UF2_PAYLOAD_OFFSET + UF2_PAYLOAD_SIZE));
  }
  return blocks;
}

/** One image of one build directory, with its parsed blocks. */
interface BuildImage {
  readonly image: FirmwareName;
  readonly commit: string;
  readonly blocks: Uf2Blocks;
}

/** One real build directory of `firmware/<keyboard>/`. */
interface BuildEntry {
  /** The name of the directory, relative to `firmware/<keyboard>/`. */
  readonly name: string;
  /** The links of `firmware/<keyboard>/` that point to the directory, sorted. */
  readonly links: string[];
  readonly images: BuildImage[];
}

/**
 * List the build directories of `firmware/<keyboard>/` with their images, and
 * the links that point to each one.
 *
 * A real directory with one or more `.uf2` files is a build. A link is never a
 * build of its own. A link names the build that it points to, when that build
 * stands in `firmware/<keyboard>/`. Each `.uf2` file goes through `chooseFile`,
 * thus a file that disagrees with its manifest stops the tool. A keyboard
 * with no `firmware/<keyboard>/` has no build.
 *
 * @param board The keyboard whose builds the function lists.
 * @returns The builds, sorted by name.
 * @throws Error When a `.uf2` file maps to no image of the keyboard, when a
 *   file does not agree with its manifest, or when a file does not parse as UF2.
 */
function listBuilds(board: Board): BuildEntry[] {
  if (!existsSync(board.root)) return [];
  const known: readonly string[] = firmwareNames(board.keyboard);
  const root = realpathSync(board.root);
  const entries = readdirSync(board.root).sort();
  const builds: BuildEntry[] = [];
  for (const name of entries) {
    const dir = join(board.root, name);
    if (!lstatSync(dir).isDirectory()) continue;
    const files = readdirSync(dir).filter((file) => file.endsWith(UF2_EXTENSION));
    if (files.length === 0) continue;
    const hasManifest = existsSync(join(dir, MANIFEST_FILE));
    const images = new Set<FirmwareName>();
    for (const file of files) {
      const image = hasManifest ? file.slice(0, -UF2_EXTENSION.length) : shieldOf(file);
      if (!known.includes(image)) {
        throw new Error(`${join(dir, file)} is not an image of the ${KEYBOARD_NAME[board.keyboard]}, and a file that the tool skips can hide a match`);
      }
      images.add(image as FirmwareName);
    }
    builds.push({
      name,
      links: [],
      images: [...images].sort().map((image) => {
        const chosen = chooseFile(dir, image);
        return { image, commit: chosen.commit, blocks: parseUf2(chosen.bytes, chosen.path, IMAGE_FAMILY) };
      }),
    });
  }
  for (const name of entries) {
    const path = join(board.root, name);
    if (!lstatSync(path).isSymbolicLink()) continue;
    const target = realPathOrNull(path);
    if (target === null) continue;
    const inside = relative(root, target);
    const build = builds.find((candidate) => candidate.name === inside);
    if (build !== undefined) build.links.push(name);
  }
  return builds;
}

/** One image of one build that the read-back holds. */
interface Match {
  readonly directory: string;
  readonly image: FirmwareName;
  readonly commit: string;
  readonly links: readonly string[];
}

/**
 * Tell if the read-back holds an image: a block at every address of the image,
 * with equal payload bytes. Bytes of the read-back outside the image do not count.
 *
 * @param readBack The blocks of `CURRENT.UF2`.
 * @param image The blocks of the image.
 * @returns "uncovered" when the read-back lacks a block of the image, "match"
 *   when every block is equal, and "differs" otherwise.
 */
function compareImage(readBack: Uf2Blocks, image: Uf2Blocks): "uncovered" | "match" | "differs" {
  for (const address of image.keys()) {
    if (!readBack.has(address)) return "uncovered";
  }
  for (const [address, payload] of image) {
    if (!(readBack.get(address) as Buffer).equals(payload)) return "differs";
  }
  return "match";
}

/** The images of some builds that a read-back holds, and the images that it does not cover. */
interface MatchResult {
  readonly matches: readonly Match[];
  /** `<directory>/<image>` for each image that the read-back does not cover. */
  readonly uncovered: readonly string[];
}

/**
 * Compare a read-back with each image of some builds.
 *
 * @param readBack The blocks of `CURRENT.UF2`.
 * @param builds The builds.
 * @param prefix The text before the name of each build directory, in a match
 *   and in an uncovered image: empty for the keyboard of the command, and
 *   `firmware/<keyboard>/` for another keyboard.
 * @returns The matches and the uncovered images, in the order of the builds.
 */
function matchBuilds(readBack: Uf2Blocks, builds: readonly BuildEntry[], prefix: string): MatchResult {
  const matches: Match[] = [];
  const uncovered: string[] = [];
  for (const build of builds) {
    const directory = `${prefix}${build.name}`;
    for (const image of build.images) {
      const verdict = compareImage(readBack, image.blocks);
      if (verdict === "uncovered") uncovered.push(`${directory}/${image.image}`);
      if (verdict === "match") matches.push({ directory, image: image.image, commit: image.commit, links: build.links });
    }
  }
  return { matches, uncovered };
}

/** The builds of a keyboard that the command does not name. */
interface OtherBuilds {
  readonly board: Board;
  /** The builds, each with the images of that keyboard alone. */
  readonly builds: readonly BuildEntry[];
}

/**
 * List the builds of each keyboard that the command does not name. Each build
 * keeps the left and the right image alone. `settings_reset` is the same file
 * for both keyboards, thus it names no keyboard, and the list leaves it out.
 *
 * Both keyboards use the nice!nano, and each half shows the same `NICENANO`
 * drive with the same board ID. Only the bytes on the chip tell a half of one
 * keyboard from a half of the other. These builds are the bytes of the other
 * keyboard.
 *
 * @param keyboard The keyboard that the command names.
 * @param place The world to read.
 * @returns The builds of each other keyboard. A keyboard with no
 *   `firmware/<keyboard>/` has no build.
 * @throws Error When a file of another keyboard does not agree with its
 *   manifest, maps to no image of that keyboard, or does not parse as UF2.
 */
function otherBuildsOf(keyboard: Keyboard, place: Place): OtherBuilds[] {
  return KEYBOARDS.filter((other) => other !== keyboard).map((other) => {
    const board = boardOf(other, place);
    const builds = listBuilds(board).map((build) => ({
      ...build,
      images: build.images.filter((image) => image.image !== RESET_IMAGE),
    }));
    return { board, builds };
  });
}

/** A match of a read-back with an image of a keyboard that the command does not name. */
interface OtherMatch {
  readonly board: Board;
  readonly match: Match;
}

/**
 * Compare a read-back with the builds of the other keyboards.
 *
 * @param readBack The blocks of `CURRENT.UF2`.
 * @param others The builds of the other keyboards (see `otherBuildsOf`).
 * @returns The matches, each with its keyboard, and the uncovered images. The
 *   directory of each one starts with `firmware/<keyboard>/`.
 */
function matchOtherBuilds(readBack: Uf2Blocks, others: readonly OtherBuilds[]): { readonly matches: OtherMatch[]; readonly uncovered: string[] } {
  const matches: OtherMatch[] = [];
  const uncovered: string[] = [];
  for (const { board, builds } of others) {
    const result = matchBuilds(readBack, builds, `${board.label}/`);
    matches.push(...result.matches.map((match) => ({ board, match })));
    uncovered.push(...result.uncovered);
  }
  return { matches, uncovered };
}

/**
 * Read `CURRENT.UF2` from an open drive, with the bounds of `readWithLimits`,
 * and parse it. The bytes stay in memory.
 *
 * @param drive The path of the open drive.
 * @param place The world to act on.
 * @returns The blocks of the read-back.
 * @throws Error When the drive has no `CURRENT.UF2`, when the read stops, or
 *   when the read-back does not parse.
 */
async function readBackOf(drive: string, place: Place): Promise<Uf2Blocks> {
  const readBackPath = join(drive, READBACK_FILE);
  if (!existsSync(readBackPath)) throw new Error(`${drive} has no ${READBACK_FILE}, thus the script cannot read the half`);
  return parseUf2(await readWithLimits(readBackPath, place.readTimeoutMs), readBackPath, READBACK_FAMILY);
}

/**
 * The words that tell the person that the half runs an image of another keyboard.
 *
 * @param keyboard The keyboard that the command names.
 * @param other The match of the other keyboard.
 * @returns The sentences, with no line break.
 */
function otherKeyboardText(keyboard: Keyboard, other: OtherMatch): string {
  return `The half runs ${other.match.image} of ${other.match.directory}, an image of the ${KEYBOARD_NAME[other.board.keyboard]}, and the command names the ${KEYBOARD_NAME[keyboard]}.`;
}

/** Write a number as `0x` and upper-case hex digits. */
function hexAddress(value: number): string {
  return `0x${value.toString(HEX_RADIX).toUpperCase()}`;
}

/**
 * Read a file through a child `cat` process, with a time limit and a size limit.
 * A file that never ends (a FIFO with no writer, or a drive that hangs) blocks
 * a read for ever. A read in the thread pool of Node also blocks the exit of
 * the process. A child process has no such fault: the function kills it and
 * lets it go, thus the parent holds nothing and exits at once.
 *
 * @param path The path of the file.
 * @param timeoutMs The most time to wait for the end of the file.
 * @returns The bytes of the file. They stay in memory.
 * @throws Error When the time limit ends, when the file holds more than
 *   `READ_LIMIT_BYTES` bytes, when `cat` does not start, or when `cat` exits
 *   with an error. The message names the file.
 */
function readWithLimits(path: string, timeoutMs: number): Promise<Buffer> {
  return new Promise<Buffer>((resolve, reject) => {
    const child = spawn("cat", ["--", path], { stdio: ["ignore", "pipe", "pipe"] });
    const chunks: Buffer[] = [];
    const complaints: Buffer[] = [];
    let kept = 0;
    let settled = false;
    const abandon = (error: Error): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      child.kill("SIGKILL");
      child.stdout.destroy();
      child.stderr.destroy();
      child.unref();
      reject(error);
    };
    const timer = setTimeout(
      () => abandon(new Error(`the read of ${path} did not end in ${timeoutMs} ms, thus the script stops. Disconnect the half and try again.`)),
      timeoutMs,
    );
    child.stdout.on("data", (chunk: Buffer) => {
      kept += chunk.length;
      if (kept > READ_LIMIT_BYTES) {
        abandon(new Error(`${path} holds more than ${READ_LIMIT_BYTES} bytes, and that is more than the flash of the half`));
        return;
      }
      chunks.push(chunk);
    });
    child.stderr.on("data", (chunk: Buffer) => complaints.push(chunk));
    child.on("error", (error) => abandon(new Error(`the script cannot start cat to read ${path}: ${error.message}`)));
    child.on("close", (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (code === 0) {
        resolve(Buffer.concat(chunks));
        return;
      }
      reject(new Error(`cat could not read ${path}: ${Buffer.concat(complaints).toString("utf8").trim() || `exit code ${code}`}`));
    });
  });
}

/**
 * Read `CURRENT.UF2` from the half in the bootloader, and name the builds of
 * `firmware/<keyboard>/` whose images the half holds. The function never
 * writes a file, a row, or a byte to the drive. The read-back stays in memory.
 *
 * @param command The command.
 * @param place The world to act on.
 * @returns The lines, the warnings, and the exit code.
 * @throws Error When a file of `firmware/<keyboard>/` does not agree with its
 *   manifest or does not parse (the check comes before the wait for the drive),
 *   when no single open drive stands, when the drive has no `CURRENT.UF2`, when
 *   the read-back does not parse, when the read-back does not cover an image
 *   and no image matches, or when the log does not parse.
 */
export async function identify(command: IdentifyCommand, place: Place): Promise<IdentifyReport> {
  const { keyboard } = command;
  const board = boardOf(keyboard, place);
  const script = commandOf(keyboard);
  const rows = readLog(board);
  // Read and check every file of firmware/ before the wait. A person must not
  // put the half in the bootloader to learn that a file is bad.
  const builds = listBuilds(board);
  const others = otherBuildsOf(keyboard, place);
  const drive = await waitForDrive(place, command.half);
  const readBack = await readBackOf(drive, place);
  const addresses = [...readBack.keys()];
  const lines = [
    `read ${READBACK_FILE} from ${drive}: ${readBack.size} blocks, ${hexAddress(Math.min(...addresses))} to ${hexAddress(Math.max(...addresses) + UF2_PAYLOAD_SIZE)}`,
  ];
  const warnings: string[] = [];

  const { matches, uncovered: ownUncovered } = matchBuilds(readBack, builds, "");
  const foreign = matchOtherBuilds(readBack, others);
  const uncovered = [...ownUncovered, ...foreign.uncovered];
  if (matches.length === 0 && foreign.matches.length === 0 && uncovered.length > 0) {
    throw new Error(
      `${READBACK_FILE} does not cover ${uncovered.sort().join(", ")}, thus the script cannot say that no build matches`,
    );
  }
  for (const match of [...matches, ...foreign.matches.map((found) => found.match)]) {
    const commit = match.commit === NO_MANIFEST ? NO_MANIFEST : shortSha(match.commit);
    const links = match.links.length > 0 ? `  (${match.links.join(", ")})` : "";
    lines.push(`${MATCH_WORD}  ${match.image}  ${match.directory}  ${commit}${links}`);
  }
  if (foreign.matches.length > 0) {
    const [found] = foreign.matches;
    warnings.push(
      `${otherKeyboardText(keyboard, found)} To read a half of the ${KEYBOARD_NAME[found.board.keyboard]}, run ${commandOf(found.board.keyboard)} ${IDENTIFY_OPTION}.`,
    );
    return { lines, warnings, exitCode: 1 };
  }
  if (matches.length === 0) {
    const searched = [board, ...others.map((entry) => entry.board)].map((entry) => `${entry.label}/`).join(" or in ");
    lines.push(`no build in ${searched} matches the bytes of the half`);
    return { lines, warnings, exitCode: 1 };
  }

  const images = new Set(matches.map((match) => match.image));
  const own = (half: Half): FirmwareName => imageOf(keyboard, half);
  const other = (half: Half): FirmwareName => own(half === LEFT_WORD ? RIGHT_WORD : LEFT_WORD);
  const derived: Half | null =
    images.size !== 1 ? null : images.has(own(LEFT_WORD)) ? LEFT_WORD : images.has(own(RIGHT_WORD)) ? RIGHT_WORD : null;
  const half = command.half ?? derived;
  if (half === null) {
    warnings.push(
      `The bytes do not say which half this is. Run the script again with the half: ${script} ${LEFT_WORD} ${IDENTIFY_OPTION} or ${script} ${RIGHT_WORD} ${IDENTIFY_OPTION}.`,
    );
    return { lines, warnings, exitCode: 1 };
  }
  const usable = matches.filter((match) => match.image !== other(half));
  if (usable.length === 0) {
    warnings.push(
      `The ${half} half runs ${other(half)}, the image of the other half. Flash the half with its own image: ${script} ${half}.`,
    );
    return { lines, warnings, exitCode: 1 };
  }

  const last = rows.filter((row) => row.half === half).at(-1);
  if (last !== undefined && usable.some((match) => match.image === last.image && match.directory === last.directory)) {
    lines.push(`${LOG_WORD}    ${half}  ${last.time}  ${last.image}  ${last.directory}  ${last.source}  (agrees)`);
    return { lines, warnings, exitCode: 0 };
  }

  lines.push(
    last === undefined
      ? `${LOG_WORD}    ${half}  no row`
      : `${LOG_WORD}    ${half}  ${last.time}  ${last.image}  ${last.directory}  ${last.source}  (differs)`,
  );
  const preferred = (names: readonly string[]): Match | undefined =>
    names.flatMap((link) => usable.filter((match) => match.links.includes(link)))[0];
  // The last name is the last in code-unit order. A locale order changes from one machine to another.
  const chosen =
    preferred([LATEST_LINK, LAST_KNOWN_GOOD_LINK]) ??
    [...usable].sort((a, b) => (a.directory < b.directory ? -1 : a.directory > b.directory ? 1 : 0)).at(-1) as Match;
  const inChosen = usable.filter((match) => match.directory === chosen.directory);
  const pick = inChosen.find((match) => match.image === own(half)) ?? inChosen[0];
  const reset = pick.image === RESET_IMAGE ? ` ${SETTINGS_RESET_OPTION}` : "";
  warnings.push(
    `The ${half} half runs ${pick.image} of ${pick.directory}, and the last row of the ${half} half in the flash log does not say so. Add the row with ${script} ${half}${reset} ${ALREADY_FLASHED_OPTION} ${FIRMWARE_OPTION} ${pick.directory}. Add ${FLASHED_AT_OPTION} <time> when you know the time of the flash. The row gets the clock time otherwise.`,
  );
  return { lines, warnings, exitCode: 1 };
}

// ---------------------------------------------------------------------------
// The self-test
// ---------------------------------------------------------------------------

/** A commit hash that the fake builds name. */
const COMMIT_A = "8b50040aa00a0e1c7464482b67ef2607b2f70e53";

/** The time that the test `Place` gives as now. */
const TEST_NOW = "2026-10-09T20:15:03Z";

/** The `Built` value of a fake build, unless a test gives another one. */
const TEST_BUILT_AT = "2026-10-09T14:08:57Z";

/** The time between two looks of the test `Place`. */
const TEST_POLL_MS = 5;

/** The time between two lines during the wait for the drive in the test `Place`. */
const TEST_TICK_MS = 100;

/** The bound of each wait in the test `Place`. */
const TEST_TIMEOUT_MS = 500;

/** The time between two looks of a simulated half. */
const SIM_POLL_MS = 2;

/** A simulated half stops by itself after this time. */
const SIM_BOUND_MS = 5_000;

/** The time that a test waits for a read before it fails the test, in milliseconds. */
const TEST_READ_GUARD_MS = 3_000;

/**
 * Feed an empty file to a FIFO that a blocked reader waits on. The reader then
 * sees the end of the file and returns. A test calls this after it fails, thus
 * the blocked read cannot hold the exit of the self-test.
 *
 * @param fifo The path of the FIFO.
 */
function unblockFifo(fifo: string): void {
  const pause = new Int32Array(new SharedArrayBuffer(4));
  for (let attempt = 0; attempt < 20; attempt++) {
    try {
      closeSync(openSync(fifo, constants.O_WRONLY | constants.O_NONBLOCK));
      return;
    } catch {
      Atomics.wait(pause, 0, 0, 50);
    }
  }
}

/** The directory and the `Place` of one test. */
interface TestRoot {
  readonly root: string;
  /** The `firmware/sofle/` directory of the test. `place.firmwareRoot` is its parent, `firmware/`. */
  readonly firmwareRoot: string;
  readonly volumes: string;
  readonly place: Place;
  /** Each line that the tool said through `place.say`, in the order of the calls. A test also adds markers for events of the simulated half, thus the order shows the time order. */
  readonly events: string[];
}

/**
 * Run one test in its own temporary root, and remove the root after it.
 *
 * @param body The test. It gets the root and a `Place` inside the root.
 */
async function withRoot(body: (t: TestRoot) => Promise<void>): Promise<void> {
  const root = mkdtempSync(join(tmpdir(), scratchName("flash-test") + "-"));
  try {
    const firmwareRoot = join(root, TEST_FIRMWARE_DIR);
    const volumes = join(root, "volumes");
    mkdirSync(firmwareRoot, { recursive: true });
    mkdirSync(volumes);
    const events: string[] = [];
    const place: Place = {
      firmwareRoot: join(root, FIRMWARE_ROOT),
      cwd: root,
      volumes,
      openTimeoutMs: TEST_TIMEOUT_MS,
      closeTimeoutMs: TEST_TIMEOUT_MS,
      readTimeoutMs: TEST_TIMEOUT_MS,
      pollMs: TEST_POLL_MS,
      tickMs: TEST_TICK_MS,
      say: (line) => {
        events.push(line);
      },
      now: () => TEST_NOW,
      westAt: () => null,
      otherCheckouts: () => [],
    };
    await body({ root, firmwareRoot, volumes, place, events });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

/** The SHA-256 of some bytes, in hex. */
function shaOf(bytes: Buffer): string {
  return createHash("sha256").update(bytes).digest("hex");
}

/** A fake build on the disk. */
interface FakeBuild {
  readonly name: string;
  readonly dir: string;
  readonly commit: string;
  readonly bytes: Readonly<Record<FirmwareName, Buffer>>;
}

/**
 * Write a fake build: three small `.uf2` files with different bytes, and a
 * `MANIFEST.md` with the true SHA-256 values.
 *
 * @param firmwareRoot The `firmware/<keyboard>/` directory of the test.
 * @param name The name of the build directory.
 * @param commit The commit that the manifest names.
 * @param builtAt The `Built` value of the manifest.
 * @param keyboard The keyboard of the build. The default is the Sofle.
 * @returns The facts of the build.
 */
function writeFakeBuild(
  firmwareRoot: string,
  name: string,
  commit: string = COMMIT_A,
  builtAt: string = TEST_BUILT_AT,
  keyboard: Keyboard = SOFLE,
): FakeBuild {
  const dir = join(firmwareRoot, name);
  mkdirSync(dir, { recursive: true });
  const bytes = {} as Record<FirmwareName, Buffer>;
  const files: FileFact[] = [];
  for (const image of firmwareNames(keyboard)) {
    const data = Buffer.concat([Buffer.from(`fake ${name} ${image} `), Buffer.from([0, 1, 2, 254, 255])]);
    bytes[image] = data;
    writeFileSync(join(dir, `${image}.uf2`), data);
    files.push({ name: image, original: `${image}-nice_nano@2.0.0__zmk-zmk.uf2`, bytes: data.length, sha256: shaOf(data) });
  }
  writeFileSync(
    join(dir, MANIFEST_FILE),
    renderManifest({
      directory: name,
      repo: "timmattison/zmk-config-sofle",
      commit,
      subject: "test build",
      branch: "main",
      runId: 1,
      runUrl: "https://github.com/timmattison/zmk-config-sofle/actions/runs/1",
      builtAt,
      artifactId: 1,
      files,
      head: "HEAD is this commit, and the working tree is clean",
    }),
  );
  return { name, dir, commit, bytes };
}

/** Make a link in a `firmware/<keyboard>/` directory, as `latest` is. */
function writeLink(firmwareRoot: string, linkName: string, target: string): void {
  symlinkSync(target, join(firmwareRoot, linkName));
}

/** The file names of a build that has no manifest, as `firmware/6ff5669/` has them. */
const NO_MANIFEST_FILE_NAMES: Readonly<Record<FirmwareNamesOf<typeof SOFLE>, string>> = {
  sofle_left: "sofle_left-nice_nano_v2-zmk.uf2",
  sofle_right: "sofle_right-nice_nano_v2-zmk.uf2",
  settings_reset: "settings_reset-nice_nano_v2-zmk.uf2",
};

/**
 * Write a build that has no `MANIFEST.md`: three small `.uf2` files with the
 * original file names of the artifact.
 *
 * @param firmwareRoot The `firmware/sofle/` directory of the test. The Sofle alone has builds with no manifest.
 * @param name The name of the build directory.
 * @param fileNames The file name of each image. The default is the set of `firmware/6ff5669/`.
 * @returns The facts of the build. Its commit is `no manifest`.
 */
function writeNoManifestBuild(
  firmwareRoot: string,
  name: string,
  fileNames: Readonly<Record<FirmwareNamesOf<typeof SOFLE>, string>> = NO_MANIFEST_FILE_NAMES,
): FakeBuild {
  const dir = join(firmwareRoot, name);
  mkdirSync(dir, { recursive: true });
  const bytes = {} as Record<FirmwareName, Buffer>;
  for (const image of firmwareNames(SOFLE)) {
    const data = Buffer.concat([Buffer.from(`old ${name} ${image} `), Buffer.from([0, 1, 2, 254, 255])]);
    bytes[image] = data;
    writeFileSync(join(dir, fileNames[image]), data);
  }
  return { name, dir, commit: NO_MANIFEST, bytes };
}

/** What a simulated half received. */
interface Received {
  readonly name: string;
  readonly bytes: Buffer;
}

/** A simulated half. */
interface SimulatedHalf {
  /** The file that arrived on the drive, or null. */
  readonly received: () => Received | null;
  /** Clear every timer. Call it in a `finally`. */
  readonly stop: () => void;
}

/**
 * Stand in for a half. After `openAfterMs` it makes the drive directory with
 * `INFO_UF2.TXT`. It then calls `onOpen`, if there is one, so that a test can
 * mark the moment the drive opens. When a `.uf2` file arrives, it keeps the bytes. When `closes`
 * is true, it then removes the drive directory, as a bootloader does after a
 * flash. It then calls `onClose`, if there is one, so that a test can change the
 * world at the moment the drive closes. It stops on its own after a bound, and
 * no timer keeps the process alive. With `readBack`, the drive also shows
 * `CURRENT.UF2` with those bytes, as the bootloader does. The file stands on
 * the drive before `INFO_UF2.TXT`, thus the tool never sees an open drive
 * without it.
 *
 * @param drive The path of the drive directory.
 * @param options When the drive opens, if it closes after a file arrives, what
 *   to do right after it opens, what to do right after it closes, and the
 *   bytes of `CURRENT.UF2`, if any.
 * @returns The handle of the simulated half.
 */
function simulateHalf(
  drive: string,
  options: {
    readonly openAfterMs: number;
    readonly closes: boolean;
    readonly onOpen?: () => void;
    readonly onClose?: () => void;
    readonly readBack?: Buffer;
  },
): SimulatedHalf {
  let received: Received | null = null;
  let poller: NodeJS.Timeout | null = null;
  let seen: string | null = null;

  const look = (): void => {
    const names = readdirSync(drive).filter((name) => name.endsWith(".uf2"));
    if (names.length === 0) return;
    // One more tick lets the write finish before the bytes are read.
    if (seen !== names[0]) {
      seen = names[0];
      return;
    }
    received = { name: seen, bytes: readFileSync(join(drive, seen)) };
    if (poller !== null) clearInterval(poller);
    poller = null;
    if (options.closes) {
      rmSync(drive, { recursive: true, force: true });
      options.onClose?.();
    }
  };

  const opener = setTimeout(() => {
    mkdirSync(drive, { recursive: true });
    if (options.readBack !== undefined) writeFileSync(join(drive, "CURRENT.UF2"), options.readBack);
    writeFileSync(join(drive, UF2_INFO_FILE), "UF2 Bootloader\n");
    options.onOpen?.();
    poller = setInterval(look, SIM_POLL_MS);
    poller.unref();
  }, options.openAfterMs);
  opener.unref();

  const stop = (): void => {
    clearTimeout(opener);
    clearTimeout(bound);
    if (poller !== null) clearInterval(poller);
    poller = null;
  };
  const bound = setTimeout(stop, SIM_BOUND_MS);
  bound.unref();

  return { received: () => received, stop };
}

/** The time that the right half waits after the left drive closed, before its drive opens. The tool must see the left drive gone first. */
const SIM_RIGHT_DELAY_MS = 100;

/**
 * The two simulated halves of one `both` run. The names give the order of the
 * Sofle: `left` opens first, and `right` opens second. On the Corne, `left`
 * stands in for the right half, and `right` for the left half.
 */
interface SimulatedBoth {
  /** The half that opens first. */
  readonly left: SimulatedHalf;
  /** The half that opens second, or null while the first drive has not closed yet. */
  readonly right: () => SimulatedHalf | null;
  /** Clear every timer of both halves. Call it in a `finally`. */
  readonly stop: () => void;
}

/**
 * Stand in for the two halves in turn on the one drive path. Both halves open
 * a drive with the same name, thus the right half opens only after the left
 * drive closed. The markers `<the left drive opened>`, `<the left drive
 * closed>`, `<the right drive opened>`, and `<the right drive closed>` go into
 * `t.events` at the moment of each event.
 *
 * @param t The root of the test.
 * @param options What to do right after the left drive closed, before the
 *   right half starts (`onLeftClose`). `startRight` is false when no right
 *   half must stand on the drive after the left drive closed. It is true by
 *   default. `rightCloses` is false when the right drive must stay open after
 *   the file arrives. It is true by default. `onRightClose` runs right after
 *   the right drive closed. `names` gives the words of the markers, first half
 *   first. It is `["left", "right"]` by default. The Corne gives `["right", "left"]`.
 *   `readBacks` gives the bytes of `CURRENT.UF2` on the first and on the
 *   second drive (see `simulateHalf`).
 * @returns The handle of both halves.
 */
function simulateBoth(
  t: TestRoot,
  options: {
    readonly onLeftClose?: () => void;
    readonly startRight?: boolean;
    readonly rightCloses?: boolean;
    readonly onRightClose?: () => void;
    readonly names?: readonly [Half, Half];
    readonly readBacks?: readonly [Buffer | undefined, Buffer | undefined];
  } = {},
): SimulatedBoth {
  const drive = join(t.volumes, DRIVE_PREFIX);
  const [firstName, secondName] = options.names ?? ["left", "right"];
  let right: SimulatedHalf | null = null;
  const left = simulateHalf(drive, {
    openAfterMs: 10,
    readBack: options.readBacks?.[0],
    closes: true,
    onOpen: () => t.events.push(`<the ${firstName} drive opened>`),
    onClose: () => {
      t.events.push(`<the ${firstName} drive closed>`);
      options.onLeftClose?.();
      if (options.startRight === false) return;
      right = simulateHalf(drive, {
        openAfterMs: SIM_RIGHT_DELAY_MS,
        readBack: options.readBacks?.[1],
        closes: options.rightCloses ?? true,
        onOpen: () => t.events.push(`<the ${secondName} drive opened>`),
        onClose: () => {
          t.events.push(`<the ${secondName} drive closed>`);
          options.onRightClose?.();
        },
      });
    },
  });
  return {
    left,
    right: () => right,
    stop: () => {
      left.stop();
      right?.stop();
    },
  };
}

/** A second commit hash that the fake builds name. Its short form is `0e6bfa6`. */
const COMMIT_B = "0e6bfa6b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e6f";

/** The size of one UF2 block in a test file. */
const TEST_UF2_BLOCK = 512;

/** The size of the payload of one block in a test file. */
const TEST_UF2_PAYLOAD = 256;

/** The address where each fake image starts, as the real images do. */
const TEST_IMAGE_START = 0x26000;

/** The first address of a fake `CURRENT.UF2`, as the bootloader gives it. */
const TEST_READBACK_START = 0x1000;

/** The end of the last block of a fake `CURRENT.UF2`, as the bootloader gives it. */
const TEST_READBACK_END = 0xed000;

/**
 * The family ID of each block of a fake `CURRENT.UF2`: the board ID of the
 * nice!nano, as bootloader 0.6.0 on the real board gives it. The test writes
 * the number, and it does not take `READBACK_FAMILY` from the tool.
 */
const TEST_READBACK_FAMILY = 0x239a00b3;

/** The number of blocks of each fake image. The images have different sizes. */
const TEST_IMAGE_BLOCKS: Readonly<Record<FirmwareName, number>> = { corne_left: 3, corne_right: 4, sofle_left: 3, sofle_right: 4, settings_reset: 2 };

/** One block of a fake UF2 file: an address and a payload of 256 bytes. */
interface TestBlock {
  readonly address: number;
  readonly payload: Buffer;
}

/**
 * Make 256 bytes that depend on a seed text. Two seeds give two different payloads.
 *
 * @param seed The text.
 * @returns 256 bytes.
 */
function seededPayload(seed: string): Buffer {
  const parts: Buffer[] = [];
  for (let counter = 0; parts.length * 32 < TEST_UF2_PAYLOAD; counter++) {
    parts.push(createHash("sha256").update(`${seed} ${counter}`).digest());
  }
  return Buffer.concat(parts).subarray(0, TEST_UF2_PAYLOAD);
}

/**
 * Write the bytes of a UF2 file, as the real files have them: flags 0x2000, a
 * family ID, and the number of the block and of all blocks.
 *
 * @param blocks The blocks, in file order.
 * @param family The family ID of each block. The default is 0xADA52840, the
 *   family ID of the nRF52840 that each image carries.
 * @returns The bytes of the file.
 */
function renderTestUf2(blocks: readonly TestBlock[], family: number = 0xada52840): Buffer {
  const file = Buffer.alloc(blocks.length * TEST_UF2_BLOCK);
  blocks.forEach((block, index) => {
    const at = index * TEST_UF2_BLOCK;
    file.writeUInt32LE(0x0a324655, at);
    file.writeUInt32LE(0x9e5d5157, at + 4);
    file.writeUInt32LE(0x2000, at + 8);
    file.writeUInt32LE(block.address, at + 12);
    file.writeUInt32LE(TEST_UF2_PAYLOAD, at + 16);
    file.writeUInt32LE(index, at + 20);
    file.writeUInt32LE(blocks.length, at + 24);
    file.writeUInt32LE(family, at + 28);
    block.payload.copy(file, at + 32);
    file.writeUInt32LE(0x0ab16f30, at + TEST_UF2_BLOCK - 4);
  });
  return file;
}

/**
 * Read the blocks of a fake UF2 file by offset. The test does not use the
 * parser of the tool for this, because the test must not trust the code that it tests.
 *
 * @param file The bytes of a file that `renderTestUf2` wrote.
 * @returns The blocks, in file order.
 */
function testBlocksOf(file: Buffer): TestBlock[] {
  const blocks: TestBlock[] = [];
  for (let at = 0; at < file.length; at += TEST_UF2_BLOCK) {
    blocks.push({
      address: file.readUInt32LE(at + 12),
      payload: Buffer.from(file.subarray(at + 32, at + 32 + TEST_UF2_PAYLOAD)),
    });
  }
  return blocks;
}

/**
 * Write a fake build whose three images are real UF2 files: a few blocks each,
 * starting at 0x26000, with payload bytes that differ between images and
 * between builds. `MANIFEST.md` holds the true SHA-256 values.
 *
 * @param firmwareRoot The `firmware/<keyboard>/` directory of the test.
 * @param name The name of the build directory.
 * @param commit The commit that the manifest names.
 * @param seed A text that the payload bytes depend on. The default is the name
 *   of the build. Two builds with one seed hold equal payloads.
 * @param blockCounts The number of blocks of an image, for each image that the
 *   test names. An image that the test does not name has `TEST_IMAGE_BLOCKS` blocks.
 * @param keyboard The keyboard of the build. The default is the Sofle.
 * @returns The facts of the build. `bytes` holds the UF2 file of each image.
 */
function writeFakeUf2Build(
  firmwareRoot: string,
  name: string,
  commit: string = COMMIT_B,
  seed: string = name,
  blockCounts: Partial<Record<FirmwareName, number>> = {},
  keyboard: Keyboard = SOFLE,
): FakeBuild {
  const dir = join(firmwareRoot, name);
  mkdirSync(dir, { recursive: true });
  const bytes = {} as Record<FirmwareName, Buffer>;
  const files: FileFact[] = [];
  for (const image of firmwareNames(keyboard)) {
    const blocks: TestBlock[] = [];
    for (let index = 0; index < (blockCounts[image] ?? TEST_IMAGE_BLOCKS[image]); index++) {
      blocks.push({
        address: TEST_IMAGE_START + index * TEST_UF2_PAYLOAD,
        payload: seededPayload(`${seed} ${image} ${index}`),
      });
    }
    const data = renderTestUf2(blocks);
    bytes[image] = data;
    writeFileSync(join(dir, `${image}.uf2`), data);
    files.push({ name: image, original: `${image}-nice_nano@2.0.0__zmk-zmk.uf2`, bytes: data.length, sha256: shaOf(data) });
  }
  writeFileSync(
    join(dir, MANIFEST_FILE),
    renderManifest({
      directory: name,
      repo: "timmattison/zmk-config-sofle",
      commit,
      subject: "test build",
      branch: "main",
      runId: 1,
      runUrl: "https://github.com/timmattison/zmk-config-sofle/actions/runs/1",
      builtAt: TEST_BUILT_AT,
      artifactId: 1,
      files,
      head: "HEAD is this commit, and the working tree is clean",
    }),
  );
  return { name, dir, commit, bytes };
}

/**
 * Make a fake `CURRENT.UF2`: one block of 256 bytes for each address from
 * `start` to `end`, with filler bytes that differ from every image, and the
 * payloads of one image laid over the filler at their addresses. Each block
 * carries 0x239A00B3, the board ID that the bootloader of the nice!nano gives.
 *
 * @param images The UF2 file of the image to lay over the filler, or null for filler only.
 *   A list lays its files in order, thus a later file covers an earlier one.
 * @param start The first address. The default is 0x1000.
 * @param end The end of the last block. The default is 0xED000.
 * @returns The bytes of the file.
 */
function makeReadBack(images: Buffer | readonly Buffer[] | null, start: number = TEST_READBACK_START, end: number = TEST_READBACK_END): Buffer {
  const blocks = new Map<number, Buffer>();
  for (let address = start; address < end; address += TEST_UF2_PAYLOAD) {
    blocks.set(address, seededPayload(`filler ${address}`));
  }
  const files = images === null ? [] : Buffer.isBuffer(images) ? [images] : images;
  for (const file of files) {
    for (const block of testBlocksOf(file)) blocks.set(block.address, block.payload);
  }
  return renderTestUf2(
    [...blocks].map(([address, payload]) => ({ address, payload })),
    TEST_READBACK_FAMILY,
  );
}

/**
 * Make the fake drive of a half in the bootloader: `INFO_UF2.TXT` and `CURRENT.UF2`.
 *
 * @param volumes The `volumes` directory of the test.
 * @param readBack The bytes of `CURRENT.UF2`, or null for a drive with no `CURRENT.UF2`.
 * @returns The path of the drive.
 */
function writeFakeDrive(volumes: string, readBack: Buffer | null): string {
  const drive = join(volumes, DRIVE_PREFIX);
  mkdirSync(drive, { recursive: true });
  writeFileSync(join(drive, UF2_INFO_FILE), "UF2 Bootloader\n");
  if (readBack !== null) writeFileSync(join(drive, "CURRENT.UF2"), readBack);
  return drive;
}

/**
 * Make a row of the flash log for an image of a fake build, as the tool writes it.
 *
 * @param build The fake build.
 * @param half The half of the row.
 * @param image The image of the row.
 * @returns The row. Its time is fixed and its source is `tool`.
 */
function testRow(build: FakeBuild, half: Half, image: FirmwareName): FlashRow {
  return {
    time: "2026-10-12T22:23:56Z",
    half,
    image,
    directory: build.name,
    commit: build.commit,
    sha256: shaOf(build.bytes[image]),
    source: "tool",
  };
}

/** The address of the first page of `storage_partition`, where the bond keys stand. */
const TEST_STORAGE_ADDRESS = 0xec000;

/** The address of a filler block that also holds the marker. */
const TEST_MARKER_FILLER_ADDRESS = 0x3000;

/** 16 bytes that are not text. A test looks for them in the output of the tool. */
const TEST_MARKER = Buffer.from([0x5a, 0xc3, 0x96, 0xe1, 0x7d, 0x2b, 0xf4, 0x88, 0x1c, 0xa9, 0x63, 0xd0, 0x3e, 0xb7, 0x45, 0x9f]);

/**
 * Put the marker at the start of the payload of two blocks of a fake
 * `CURRENT.UF2`: the first block of `storage_partition` and one filler block.
 *
 * @param readBack The bytes of a fake `CURRENT.UF2` that holds both addresses.
 * @returns New bytes. The input stays as it is.
 */
function markReadBack(readBack: Buffer): Buffer {
  const blocks = testBlocksOf(readBack).map((block) => {
    if (block.address !== TEST_STORAGE_ADDRESS && block.address !== TEST_MARKER_FILLER_ADDRESS) return block;
    const payload = Buffer.from(block.payload);
    TEST_MARKER.copy(payload, 0);
    return { address: block.address, payload };
  });
  return renderTestUf2(blocks, TEST_READBACK_FAMILY);
}

/**
 * Describe every path under a directory: its type, size, mode, and the SHA-256
 * of a file, or the target text of a link. Two equal lists mean that nothing
 * under the directory changed, and that nothing was added or removed.
 *
 * @param root The directory.
 * @returns One line for each path, sorted by path.
 */
function snapshotTree(root: string): string[] {
  const lines: string[] = [];
  const walk = (dir: string): void => {
    for (const name of readdirSync(dir).sort()) {
      const path = join(dir, name);
      const info = lstatSync(path);
      const where = relative(root, path);
      const mode = (info.mode & 0o7777).toString(8);
      if (info.isSymbolicLink()) {
        lines.push(`${where}\tlink\t${mode}\t${readlinkSync(path)}`);
      } else if (info.isDirectory()) {
        lines.push(`${where}\tdirectory\t${mode}`);
        walk(path);
      } else {
        lines.push(`${where}\tfile\t${info.size}\t${mode}\t${shaOf(readFileSync(path))}`);
      }
    }
  };
  walk(root);
  return lines;
}

/** One stop of the tool, and what the test proves about it. */
interface StopCase {
  /** The flash, the flash of both halves, or the record that must stop. */
  readonly command: FlashCommand | BothCommand | AlreadyFlashedCommand;
  /** What the message of the stop must show. */
  readonly message: RegExp;
  /** The half to simulate, or null when no half stands in for the drive. */
  readonly half: { readonly openAfterMs: number; readonly closes: boolean } | null;
  /** True when the stop comes before the copy: then no `.uf2` file may reach the drive. */
  readonly beforeCopy: boolean;
  /** The text of a log that holds one row. */
  readonly oneRowLog: string;
  /** The words that name the case in the message of a failed assertion. */
  readonly label: string;
}

/** Do a flash, a flash of both halves, or a record, and give a rejected promise when it stops. */
async function runStop(command: FlashCommand | BothCommand | AlreadyFlashedCommand, place: Place): Promise<unknown> {
  switch (command.kind) {
    case "flash":
      return flash(command, place);
    case "both":
      return flashBoth(command, place);
    case "already-flashed":
      return recordFlash(command, place);
  }
}

/**
 * Prove that a flash or a record stops and leaves the log as it was. The proof runs twice:
 * once when the log does not exist (it must stay absent), and once when the log
 * holds one row (it must keep its exact bytes).
 *
 * @param t The root of the test.
 * @param stop The stop to prove.
 * @returns The time that the longest stop took, in milliseconds.
 */
async function assertStopKeepsLog(t: TestRoot, stop: StopCase): Promise<number> {
  const logPath = join(t.firmwareRoot, FLASH_LOG_FILE);
  const drive = join(t.volumes, DRIVE_PREFIX);
  let slowest = 0;
  for (const before of [null, stop.oneRowLog]) {
    rmSync(logPath, { force: true });
    if (before !== null) writeFileSync(logPath, before);
    const state = before === null ? "a log that did not exist" : "a log with one row";
    const half = stop.half === null ? null : simulateHalf(drive, stop.half);
    try {
      const started = Date.now();
      await assert.rejects(runStop(stop.command, t.place), stop.message, `${stop.label}: the tool stops (${state})`);
      slowest = Math.max(slowest, Date.now() - started);
      if (before === null) {
        assert.equal(existsSync(logPath), false, `${stop.label}: the log stays absent`);
      } else {
        assert.equal(readFileSync(logPath, "utf8"), before, `${stop.label}: the log keeps its exact bytes`);
      }
      if (stop.beforeCopy) {
        assert.equal(half === null ? null : half.received(), null, `${stop.label}: no file reached the drive (${state})`);
        const left = existsSync(drive) ? readdirSync(drive).filter((name) => name.endsWith(".uf2")) : [];
        assert.deepEqual(left, [], `${stop.label}: the drive holds no .uf2 file (${state})`);
      }
    } finally {
      if (half !== null) {
        half.stop();
        rmSync(drive, { recursive: true, force: true });
      }
    }
  }
  return slowest;
}

/**
 * Run the tests of this script.
 *
 * @throws AssertionError When a test fails.
 */
async function selfTest(): Promise<void> {
  // --- parseArgs -----------------------------------------------------------
  // Each command names the keyboard, because a default keyboard is how a half
  // of the other keyboard gets the wrong firmware. The keyboard can stand at
  // any place on the command line, as in scripts/get-firmware.ts.
  const flashOf = (keyboard: Keyboard, half: Half, image: FirmwareName, firmware: string | null = null): Command => ({
    kind: "flash",
    keyboard,
    half,
    image,
    firmware,
  });
  assert.deepEqual(parseArgs(["sofle", "right"]), flashOf(SOFLE, "right", "sofle_right"), "right selects the right file of the Sofle");
  assert.deepEqual(parseArgs(["sofle", "left"]), flashOf(SOFLE, "left", "sofle_left"), "left selects the left file of the Sofle");
  assert.deepEqual(parseArgs(["corne", "right"]), flashOf(CORNE, "right", "corne_right"), "right selects the right file of the Corne");
  assert.deepEqual(parseArgs(["corne", "left"]), flashOf(CORNE, "left", "corne_left"), "left selects the left file of the Corne");
  assert.deepEqual(parseArgs(["right", "corne"]), flashOf(CORNE, "right", "corne_right"), "the keyboard can stand after the half");
  assert.deepEqual(
    parseArgs(["sofle", "right", "--settings-reset"]),
    flashOf(SOFLE, "right", "settings_reset"),
    "right with --settings-reset selects the reset file",
  );
  assert.deepEqual(
    parseArgs(["sofle", "left", "--settings-reset"]),
    flashOf(SOFLE, "left", "settings_reset"),
    "left with --settings-reset selects the reset file",
  );
  assert.deepEqual(
    parseArgs(["--settings-reset", "corne", "left"]),
    flashOf(CORNE, "left", "settings_reset"),
    "the options stand in any order, and the Corne takes the reset file too",
  );
  assert.deepEqual(
    parseArgs(["sofle", "right", "--firmware", "last-known-good"]),
    flashOf(SOFLE, "right", "sofle_right", "last-known-good"),
    "--firmware keeps the value as typed",
  );
  assert.deepEqual(
    parseArgs(["--firmware", "firmware/6ff5669", "left", "sofle"]),
    flashOf(SOFLE, "left", "sofle_left", "firmware/6ff5669"),
    "--firmware can stand before the half",
  );
  assert.deepEqual(parseArgs(["sofle", "--status"]), { kind: "status", keyboard: SOFLE }, "--status with the Sofle is a command");
  assert.deepEqual(parseArgs(["--status", "corne"]), { kind: "status", keyboard: CORNE }, "--status with the Corne is a command");
  assert.deepEqual(parseArgs(["--self-test"]), { kind: "self-test" }, "--self-test is a command");

  /** What `parseArgs` gives for a command line, or the text of its refusal, so that a refusal fails at the assertion. */
  const parsed = (args: readonly string[]): unknown => {
    try {
      return parseArgs(args);
    } catch (error) {
      return `refused: ${error instanceof Error ? error.message : String(error)}`;
    }
  };
  assert.deepEqual(parsed(["sofle", "both"]), { kind: "both", keyboard: SOFLE, firmware: null }, "both is a command");
  assert.deepEqual(parsed(["corne", "both"]), { kind: "both", keyboard: CORNE, firmware: null }, "both of the Corne is a command");
  assert.deepEqual(
    parsed(["sofle", "both", "--firmware", "last-known-good"]),
    { kind: "both", keyboard: SOFLE, firmware: "last-known-good" },
    "both keeps the --firmware value as typed",
  );
  assert.deepEqual(
    parsed(["--firmware", "6ff5669", "both", "sofle"]),
    { kind: "both", keyboard: SOFLE, firmware: "6ff5669" },
    "--firmware can stand before both",
  );

  const handOf = (
    keyboard: Keyboard,
    half: Half,
    image: FirmwareName,
    firmware: string | null = null,
    flashedAt: string | null = null,
  ): Command => ({ kind: "already-flashed", keyboard, half, image, firmware, flashedAt });
  assert.deepEqual(
    parseArgs(["sofle", "right", "--already-flashed"]),
    handOf(SOFLE, "right", "sofle_right"),
    "--already-flashed adds a row for a flash that has no row",
  );
  assert.deepEqual(
    parseArgs(["corne", "right", "--already-flashed"]),
    handOf(CORNE, "right", "corne_right"),
    "--already-flashed of the Corne names the image of the Corne",
  );
  assert.deepEqual(
    parseArgs(["sofle", "left", "--already-flashed", "--flashed-at", "2026-10-09"]),
    handOf(SOFLE, "left", "sofle_left", null, "2026-10-09"),
    "--flashed-at takes a date",
  );
  assert.deepEqual(
    parseArgs(["sofle", "left", "--flashed-at", "2026-10-09T08:05:00Z", "--already-flashed", "--firmware", "6ff5669"]),
    handOf(SOFLE, "left", "sofle_left", "6ff5669", "2026-10-09T08:05:00Z"),
    "--flashed-at takes a date and a time, in any order",
  );
  assert.deepEqual(
    parseArgs(["sofle", "right", "--already-flashed", "--settings-reset"]),
    handOf(SOFLE, "right", "settings_reset"),
    "a settings reset can be a record too",
  );

  assert.deepEqual(
    parseArgs(["sofle", "--identify"]),
    { kind: "identify", keyboard: SOFLE, half: null },
    "--identify with the keyboard alone names no half",
  );
  assert.deepEqual(
    parseArgs(["--identify", "corne"]),
    { kind: "identify", keyboard: CORNE, half: null },
    "--identify can name the Corne",
  );
  for (const half of ["left", "right"] as const) {
    assert.deepEqual(
      parseArgs(["sofle", half, "--identify"]),
      { kind: "identify", keyboard: SOFLE, half },
      `${half} before --identify names the ${half} half`,
    );
    assert.deepEqual(
      parseArgs(["--identify", half, "sofle"]),
      { kind: "identify", keyboard: SOFLE, half },
      `${half} after --identify names the ${half} half`,
    );
  }

  const refused: ReadonlyArray<readonly [readonly string[], RegExp, string]> = [
    [[], /usage/i, "no argument"],
    [["right"], /names no keyboard/, "a half with no keyboard"],
    [["both"], /names no keyboard/, "both with no keyboard"],
    [["--status"], /names no keyboard/, "--status with no keyboard"],
    [["--identify"], /names no keyboard/, "--identify with no keyboard"],
    [["right", "--already-flashed"], /names no keyboard/, "--already-flashed with no keyboard"],
    [["Sofle", "right"], /Sofle/, "a keyboard name is exact"],
    [["lily58", "right"], /lily58/, "a keyboard that this tool does not know"],
    [["sofle", "corne", "right"], /keyboard twice/, "two keyboards"],
    [["sofle", "right", "sofle"], /keyboard twice/, "one keyboard twice"],
    [["sofle", "--status", "right"], /--status must stand alone/, "--status with a half"],
    [["sofle", "right", "--status"], /--status must stand alone/, "--status after a half"],
    [["sofle", "--status", "--status"], /--status/, "--status twice"],
    [["--self-test", "--status"], /--self-test must stand alone/, "--self-test with --status"],
    [["--self-test", "left"], /--self-test must stand alone/, "--self-test with a half"],
    [["sofle", "--self-test"], /--self-test must stand alone/, "--self-test with a keyboard"],
    [["sofle", "left", "right"], /one half/, "two halves"],
    [["sofle", "right", "right"], /one half/, "one half twice"],
    [["sofle", "--settings-reset"], /half/, "no half"],
    [["sofle", "right", "--settings-reset", "--settings-reset"], /--settings-reset stands twice/, "--settings-reset twice"],
    [["sofle", "right", "--firmware"], /--firmware carries no value/, "--firmware with no value"],
    [["sofle", "right", "--firmware", "--settings-reset"], /--firmware carries no value/, "--firmware before an option"],
    [["sofle", "right", "--firmware", ""], /--firmware carries no value/, "--firmware with an empty value"],
    [["sofle", "right", "--firmware", "a", "--firmware", "b"], /--firmware stands twice/, "--firmware twice"],
    [["sofle", "right", "--already-flashed", "--already-flashed"], /--already-flashed stands twice/, "--already-flashed twice"],
    [["sofle", "right", "--flashed-at", "2026-10-09"], /--flashed-at needs --already-flashed/, "--flashed-at alone"],
    [["sofle", "right", "--already-flashed", "--flashed-at"], /--flashed-at carries no value/, "--flashed-at with no value"],
    [
      ["sofle", "right", "--already-flashed", "--flashed-at", "2026-10-09", "--flashed-at", "2026-10-08"],
      /--flashed-at stands twice/,
      "--flashed-at twice",
    ],
    [["sofle", "right", "--already-flashed", "--flashed-at", "yesterday"], /yesterday/, "a time in words"],
    [["sofle", "right", "--already-flashed", "--flashed-at", "2026-02-30"], /2026-02-30/, "a day that does not exist"],
    [["sofle", "right", "--already-flashed", "--flashed-at", "2026-13-01"], /2026-13-01/, "a month that does not exist"],
    [["sofle", "right", "--already-flashed", "--flashed-at", "2026-10-09T25:00:00Z"], /25:00:00/, "an hour that does not exist"],
    [["sofle", "right", "--already-flashed", "--flashed-at", "2026-10-09T10:00:00"], /10:00:00/, "a time with no Z"],
    [["sofle", "right", "--already-flashed", "--flashed-at", "2026-10-09T10:00:00+02:00"], /\+02:00/, "a local time"],
    [["sofle", "--identify", "--identify"], /--identify stands twice/, "--identify twice"],
    [["sofle", "--identify", "--settings-reset"], /--identify cannot stand with --settings-reset/, "--identify with --settings-reset"],
    [["sofle", "--identify", "--firmware", "x"], /--identify cannot stand with --firmware/, "--identify with --firmware"],
    [["sofle", "--identify", "--already-flashed"], /--identify cannot stand with --already-flashed/, "--identify with --already-flashed"],
    [
      ["sofle", "--identify", "--flashed-at", "2026-10-09"],
      /--identify cannot stand with --flashed-at/,
      "--identify with --flashed-at",
    ],
    [["sofle", "--identify", "--status"], /--status must stand alone/, "--identify with --status"],
    [["sofle", "--status", "--identify"], /--status must stand alone/, "--status before --identify"],
    [["--identify", "--self-test"], /--self-test must stand alone/, "--identify with --self-test"],
    [["sofle", "left", "right", "--identify"], /one half/, "--identify with two halves"],
    [["sofle", "bogus"], /bogus/, "an unknown word"],
    [["sofle", "right", "--bogus"], /--bogus/, "an unknown option"],
    [["sofle", "both", "left"], /one half/, "both and left"],
    [["sofle", "right", "both"], /one half/, "right and both"],
    [["sofle", "both", "both"], /one half/, "both twice"],
    [["sofle", "both", "--settings-reset"], /--settings-reset cannot stand with both/, "both with --settings-reset"],
    [["sofle", "--settings-reset", "both"], /--settings-reset cannot stand with both/, "--settings-reset before both"],
    [["sofle", "both", "--already-flashed"], /--already-flashed cannot stand with both/, "both with --already-flashed"],
    [["sofle", "--identify", "both"], /--identify cannot stand with both[^]*one half/, "--identify with both"],
    [["sofle", "both", "--identify"], /--identify cannot stand with both[^]*one half/, "both before --identify"],
  ];
  for (const [args, message, label] of refused) {
    assert.throws(() => parseArgs(args), message, `parseArgs refuses ${label}`);
  }

  // --- flash: the right half -------------------------------------------------
  // The log does not exist before the flash. The script creates it with the
  // exact header, and it adds one row. These literals are copies on purpose:
  // the test must not read the constants of the code that it tests. Each
  // keyboard has its own log, and the header names the keyboard and its
  // commands.
  const logHeaderOf = (word: string, name: string): string =>
    [
      `# The flash log of the wireless ${name}`,
      "",
      "`scripts/flash.ts` writes this file. Each row is one flash of one half. The",
      "tool adds each row at the end of the table, and it never changes a row. The",
      "last row of a half records the firmware that the half runs now. A row is a",
      "record, not a proof. To read the firmware from the half itself, run",
      `\`./scripts/flash.ts ${word} left --identify\` or \`./scripts/flash.ts ${word} right --identify\`.`,
      "",
      `Run \`./scripts/flash.ts ${word} --status\` to see the last row of each half. The`,
      "tool writes a row with the source `tool` when it flashes the half. It writes a",
      "row with the source `by hand` later, when a person runs `--already-flashed`.",
      "",
      "| Time (UTC) | Half | Image | Firmware directory | Commit | SHA-256 | Source |",
      "| --- | --- | --- | --- | --- | --- | --- |",
      "",
    ].join("\n");
  const logHeader = logHeaderOf("sofle", "Sofle");
  const corneLogHeader = logHeaderOf("corne", "Corne");
  await withRoot(async (t) => {
    const build = writeFakeBuild(t.firmwareRoot, "2026-10-09-8b50040");
    pointLatest(t.firmwareRoot, build.name);
    const half = simulateHalf(join(t.volumes, DRIVE_PREFIX), { openAfterMs: 20, closes: true });
    try {
      const logPath = join(t.firmwareRoot, FLASH_LOG_FILE);
      assert.equal(existsSync(logPath), false, "the log does not exist before the flash");

      const row = await flash({ kind: "flash", keyboard: SOFLE, half: "right", image: "sofle_right", firmware: null }, t.place);

      const sha = shaOf(build.bytes.sofle_right);
      assert.deepEqual(
        row,
        {
          time: TEST_NOW,
          half: "right",
          image: "sofle_right",
          directory: "2026-10-09-8b50040",
          commit: COMMIT_A,
          sha256: sha,
          source: "tool",
        },
        "the row names the directory that latest points at, not latest",
      );
      const got = half.received();
      assert.ok(got !== null, "a file arrived on the drive");
      assert.equal(got.name, "sofle_right.uf2", "the right half gets the right file");
      assert.ok(got.bytes.equals(build.bytes.sofle_right), "the bytes on the drive equal the source file");
      assert.equal(
        readFileSync(logPath, "utf8"),
        `${logHeader}| ${TEST_NOW} | right | \`sofle_right\` | \`2026-10-09-8b50040\` | \`${COMMIT_A}\` | \`${sha}\` | tool |\n`,
        "the new log holds the exact header and one row",
      );
    } finally {
      half.stop();
    }
  });

  // --- flash: a half of the Corne uses the files and the log of the Corne -----
  await withRoot(async (t) => {
    const corneRoot = join(t.root, "firmware", "corne");
    // The guard parses the builds of the Sofle, thus they are UF2 files.
    const sofleBuild = writeFakeUf2Build(t.firmwareRoot, "2026-10-09-8b50040", COMMIT_A);
    pointLatest(t.firmwareRoot, sofleBuild.name);
    const build = writeFakeBuild(corneRoot, "2026-11-19-a328685", COMMIT_B, TEST_BUILT_AT, CORNE);
    pointLatest(corneRoot, build.name);
    const half = simulateHalf(join(t.volumes, DRIVE_PREFIX), { openAfterMs: 20, closes: true, readBack: makeReadBack(null, TEST_IMAGE_START, TEST_IMAGE_START + 8 * TEST_UF2_PAYLOAD) });
    try {
      const done = await run(["corne", "right"], t.place);
      assert.deepEqual(done.err, [], "a flash of the Corne prints nothing to standard error");
      assert.equal(done.exitCode, 0, "a flash of the Corne exits 0");
      const got = half.received();
      assert.ok(got !== null, "a file arrived on the drive of the Corne half");
      assert.equal(got.name, "corne_right.uf2", "the right half of the Corne gets the right file of the Corne");
      assert.ok(got.bytes.equals(build.bytes.corne_right), "the bytes come from firmware/corne/latest, not from firmware/sofle/latest");
      const sha = shaOf(build.bytes.corne_right);
      assert.equal(
        readFileSync(join(corneRoot, FLASH_LOG_FILE), "utf8"),
        `${corneLogHeader}| ${TEST_NOW} | right | \`corne_right\` | \`2026-11-19-a328685\` | \`${COMMIT_B}\` | \`${sha}\` | tool |\n`,
        "the log of the Corne holds the header of the Corne and one row",
      );
      assert.equal(existsSync(join(t.firmwareRoot, FLASH_LOG_FILE)), false, "a flash of the Corne writes no row to the log of the Sofle");
      assert.equal(done.out.at(-1), `  log        ${join(corneRoot, FLASH_LOG_FILE)}`, "the description names the log of the Corne");

      const record = await run(["corne", "left", "--already-flashed"], t.place);
      assert.equal(record.exitCode, 0, `a record of the Corne exits 0: ${record.err.join("\n")}`);
      const rows = parseFlashLog(CORNE, readFileSync(join(corneRoot, FLASH_LOG_FILE), "utf8"));
      assert.deepEqual(
        rows.map((row) => [row.half, row.image, row.source]),
        [
          ["right", "corne_right", "tool"],
          ["left", "corne_left", "by hand"],
        ],
        "a record of the Corne adds the row of the left image of the Corne to the log of the Corne",
      );
      assert.equal(existsSync(join(t.firmwareRoot, FLASH_LOG_FILE)), false, "a record of the Corne writes no row to the log of the Sofle");

      const stopped = await run(["corne", "right", "--firmware", "2026-10-09-8b50040"], t.place);
      assert.equal(stopped.exitCode, 2, "a build of the Sofle is no build of the Corne");
      assert.match(stopped.err.join("\n"), /firmware\/corne/, "the stop names the directory of the Corne");
    } finally {
      half.stop();
    }
  });

  // --- flash: the left half, a settings reset, and a second row --------------
  await withRoot(async (t) => {
    const build = writeFakeBuild(t.firmwareRoot, "2026-10-09-8b50040");
    pointLatest(t.firmwareRoot, build.name);
    const drive = join(t.volumes, DRIVE_PREFIX);
    const logPath = join(t.firmwareRoot, FLASH_LOG_FILE);

    const leftHalf = simulateHalf(drive, { openAfterMs: 10, closes: true });
    let afterFirst: string;
    try {
      const row = await flash({ kind: "flash", keyboard: SOFLE, half: "left", image: "sofle_left", firmware: null }, t.place);
      assert.equal(row.half, "left", "the row names the left half");
      assert.equal(row.image, "sofle_left", "the left half gets the left image");
      assert.equal(row.sha256, shaOf(build.bytes.sofle_left), "the row holds the SHA-256 of the left file");
      const got = leftHalf.received();
      assert.ok(got !== null && got.name === "sofle_left.uf2", "the left file arrived on the drive");
      assert.ok(got.bytes.equals(build.bytes.sofle_left), "the left bytes on the drive equal the source file");
      afterFirst = readFileSync(logPath, "utf8");
    } finally {
      leftHalf.stop();
    }

    const resetHalf = simulateHalf(drive, { openAfterMs: 10, closes: true });
    try {
      const row = await flash({ kind: "flash", keyboard: SOFLE, half: "right", image: "settings_reset", firmware: null }, t.place);
      assert.equal(row.half, "right", "the reset row names the right half");
      assert.equal(row.image, "settings_reset", "the reset row has the image settings_reset");
      const got = resetHalf.received();
      assert.ok(got !== null && got.name === "settings_reset.uf2", "the reset file arrived on the drive");
      assert.ok(got.bytes.equals(build.bytes.settings_reset), "the reset bytes on the drive equal the source file");

      const afterSecond = readFileSync(logPath, "utf8");
      assert.ok(afterSecond.startsWith(afterFirst), "the second flash keeps the first row byte for byte");
      assert.equal(
        afterSecond.slice(afterFirst.length),
        `| ${TEST_NOW} | right | \`settings_reset\` | \`2026-10-09-8b50040\` | \`${COMMIT_A}\` | \`${shaOf(build.bytes.settings_reset)}\` | tool |\n`,
        "the second flash adds one row at the end",
      );
    } finally {
      resetHalf.stop();
    }
  });

  // --- flash: the --firmware rules -------------------------------------------
  await withRoot(async (t) => {
    const latest = writeFakeBuild(t.firmwareRoot, "2026-10-09-8b50040");
    const older = writeFakeBuild(t.firmwareRoot, "2026-10-02-aaaaaaa", "a".repeat(40));
    pointLatest(t.firmwareRoot, latest.name);
    writeLink(t.firmwareRoot, "last-known-good", older.name);
    const logPath = join(t.firmwareRoot, FLASH_LOG_FILE);

    /** Flash the right file from a build that the --firmware value names. */
    const flashFrom = async (firmware: string): Promise<{ row: FlashRow; bytes: Buffer }> => {
      const half = simulateHalf(join(t.volumes, DRIVE_PREFIX), { openAfterMs: 5, closes: true });
      try {
        const row = await flash({ kind: "flash", keyboard: SOFLE, half: "right", image: "sofle_right", firmware }, t.place);
        const got = half.received();
        assert.ok(got !== null, `a file arrived for --firmware ${firmware}`);
        return { row, bytes: got.bytes };
      } finally {
        half.stop();
      }
    };

    const byName = await flashFrom(older.name);
    assert.equal(byName.row.directory, older.name, "a name with no slash is a directory of firmware/");
    assert.equal(byName.row.commit, older.commit, "the row holds the commit of that build");
    assert.ok(byName.bytes.equals(older.bytes.sofle_right), "the file comes from that build");

    const byPath = await flashFrom(`${TEST_FIRMWARE_DIR}/${older.name}`);
    assert.equal(byPath.row.directory, older.name, "a path with a slash starts at the working directory");
    assert.ok(byPath.bytes.equals(older.bytes.sofle_right), "the file comes from the build that the path names");

    const byLink = await flashFrom("last-known-good");
    assert.equal(byLink.row.directory, older.name, "a link records the directory that it points at");
    assert.ok(byLink.bytes.equals(older.bytes.sofle_right), "the file comes from the target of the link");

    const byLinkPath = await flashFrom(`${TEST_FIRMWARE_DIR}/${LATEST_LINK}`);
    assert.equal(byLinkPath.row.directory, latest.name, "a path to latest records the directory, not latest");

    // A stop happens before the wait, thus no half stands in for the drive.
    const outside = join(t.root, "outside");
    writeFakeBuild(outside, "build");
    writeLink(t.firmwareRoot, "escape", join("..", "..", "outside", "build"));
    writeFakeBuild(t.firmwareRoot, "a|b");
    writeFakeBuild(t.firmwareRoot, "a`b");
    const logBefore = readFileSync(logPath, "utf8");
    const stops: ReadonlyArray<readonly [string, RegExp, string]> = [
      [join("outside", "build"), /directory of firmware\/sofle\//, "a path outside firmware/"],
      ["escape", /directory of firmware\/sofle\//, "a link that leaves firmware/"],
      ["..", /directory of firmware\/sofle\//, "the parent of firmware/"],
      [".", /directory of firmware\/sofle\//, "firmware/ itself"],
      ["a|b", /a\|b/, "a name with a pipe"],
      ["a`b", /a`b/, "a name with a backtick"],
      ["not-there", /not-there/, "a name that does not exist"],
    ];
    for (const [firmware, message, label] of stops) {
      await assert.rejects(
        flash({ kind: "flash", keyboard: SOFLE, half: "right", image: "sofle_right", firmware }, t.place),
        message,
        `--firmware stops for ${label}`,
      );
    }
    assert.equal(readFileSync(logPath, "utf8"), logBefore, "a stop adds no row");
  });

  // --- flash: the wait line names the half, the reset button, the drive, and the bound ---
  for (const half of ["left", "right"] as const) {
    await withRoot(async (t) => {
      const build = writeFakeBuild(t.firmwareRoot, "2026-10-09-8b50040");
      pointLatest(t.firmwareRoot, build.name);
      const place: Place = { ...t.place, openTimeoutMs: 700 };
      const simulated = simulateHalf(join(t.volumes, DRIVE_PREFIX), {
        openAfterMs: 50,
        closes: true,
        onOpen: () => t.events.push("<the drive opened>"),
      });
      try {
        const image = half === "left" ? "sofle_left" : "sofle_right";
        await flash({ kind: "flash", keyboard: SOFLE, half, image, firmware: null }, place);
        const waitLine = `waiting up to 0.7 s for the NICENANO drive of the ${half} half. Double-tap the reset button of the ${half} half.`;
        assert.equal(t.events[0], waitLine, `${half} half: the first line is the wait line`);
        assert.ok(
          t.events.indexOf(waitLine) < t.events.indexOf("<the drive opened>"),
          `${half} half: the wait line stands before the drive opens`,
        );
      } finally {
        simulated.stop();
      }
    });
  }

  // --- flash: the tool shows the time that remains while it waits for the drive ---
  await withRoot(async (t) => {
    const build = writeFakeBuild(t.firmwareRoot, "2026-10-09-8b50040");
    pointLatest(t.firmwareRoot, build.name);
    const place: Place = { ...t.place, openTimeoutMs: 500, tickMs: 100 };
    await assert.rejects(
      flash({ kind: "flash", keyboard: SOFLE, half: "right", image: "sofle_right", firmware: null }, place),
      /no drive that starts with NICENANO appeared/,
      "no drive: the flash stops",
    );
    assert.deepEqual(
      t.events,
      [
        "waiting up to 0.5 s for the NICENANO drive of the right half. Double-tap the reset button of the right half.",
        "still waiting for the NICENANO drive of the right half. 0.4 s remain.",
        "still waiting for the NICENANO drive of the right half. 0.3 s remain.",
        "still waiting for the NICENANO drive of the right half. 0.2 s remain.",
        "still waiting for the NICENANO drive of the right half. 0.1 s remain.",
      ],
      "no drive: one line for each tick, and none for the end of the bound",
    );
  });

  await withRoot(async (t) => {
    const build = writeFakeBuild(t.firmwareRoot, "2026-10-09-8b50040");
    pointLatest(t.firmwareRoot, build.name);
    const place: Place = { ...t.place, openTimeoutMs: 2_000, tickMs: 200 };
    const simulated = simulateHalf(join(t.volumes, DRIVE_PREFIX), {
      openAfterMs: 500,
      closes: true,
      onOpen: () => t.events.push("<the drive opened>"),
    });
    try {
      await flash({ kind: "flash", keyboard: SOFLE, half: "right", image: "sofle_right", firmware: null }, place);
      const marker = t.events.indexOf("<the drive opened>");
      assert.ok(marker > 0, "the drive opened during the flash");
      const tickLines = (lines: readonly string[]): string[] => lines.filter((line) => line.startsWith("still waiting"));
      const before = tickLines(t.events.slice(0, marker));
      const after = tickLines(t.events.slice(marker));
      assert.ok(before.length >= 1, "at least one tick line stands before the drive opens");
      const expected = ["1.8 s", "1.6 s", "1.4 s", "1.2 s", "1 s"].map(
        (left) => `still waiting for the NICENANO drive of the right half. ${left} remain.`,
      );
      assert.deepEqual(before, expected.slice(0, before.length), "the tick lines before the drive opens count down in order");
      assert.deepEqual(after, [], "no tick line stands after the drive opens");
    } finally {
      simulated.stop();
    }
  });

  // --- flash: the tool says when it waits for the drive to close, and when the half took the file ---
  await withRoot(async (t) => {
    const build = writeFakeBuild(t.firmwareRoot, "2026-10-09-8b50040");
    pointLatest(t.firmwareRoot, build.name);
    const simulated = simulateHalf(join(t.volumes, DRIVE_PREFIX), {
      openAfterMs: 20,
      closes: true,
      onOpen: () => t.events.push("<the drive opened>"),
      onClose: () => t.events.push("<the drive closed>"),
    });
    try {
      await flash({ kind: "flash", keyboard: SOFLE, half: "right", image: "sofle_right", firmware: null }, t.place);
      assert.deepEqual(
        t.events,
        [
          "waiting up to 0.5 s for the NICENANO drive of the right half. Double-tap the reset button of the right half.",
          "<the drive opened>",
          "firmware/corne/ holds no build, thus the script cannot tell a half of the Corne from a half of the Sofle.",
          `copied sofle_right.uf2 to ${join(t.volumes, "NICENANO")}. Waiting up to 0.5 s for the drive to close.`,
          "<the drive closed>",
          "the drive closed. The right half took sofle_right.uf2.",
        ],
        "the lines and the events of the drive stand in the order of the time",
      );
    } finally {
      simulated.stop();
    }
  });

  await withRoot(async (t) => {
    const build = writeFakeBuild(t.firmwareRoot, "2026-10-09-8b50040");
    pointLatest(t.firmwareRoot, build.name);
    const simulated = simulateHalf(join(t.volumes, DRIVE_PREFIX), { openAfterMs: 20, closes: false });
    try {
      await assert.rejects(
        flash({ kind: "flash", keyboard: SOFLE, half: "right", image: "sofle_right", firmware: null }, t.place),
        /did not close/,
        "a drive that does not close stops the flash",
      );
      assert.ok(
        t.events.includes(`copied sofle_right.uf2 to ${join(t.volumes, "NICENANO")}. Waiting up to 0.5 s for the drive to close.`),
        "the close line prints",
      );
      assert.deepEqual(
        t.events.filter((line) => line.startsWith("the drive closed.")),
        [],
        "no took line prints when the drive does not close",
      );
    } finally {
      simulated.stop();
    }
  });

  // --- flash: the guard against a half of the other keyboard -------------------
  // Each half of both keyboards shows the same NICENANO drive with the same
  // board ID. Before the copy, the tool reads CURRENT.UF2, and it stops when
  // the half runs a left or a right image of the other keyboard. These
  // read-backs cover the addresses of the fake images alone, thus they stay small.
  const guardReadBack = (images: Buffer | readonly Buffer[] | null): Buffer =>
    makeReadBack(images, TEST_IMAGE_START, TEST_IMAGE_START + 8 * TEST_UF2_PAYLOAD);
  /** Run a test with a build of the Sofle behind latest, and a UF2 build of the Corne. */
  const withGuard = async (body: (t: TestRoot, sofle: FakeBuild, corne: FakeBuild, drive: string) => Promise<void>): Promise<void> => {
    await withRoot(async (t) => {
      const sofle = writeFakeBuild(t.firmwareRoot, "2026-10-09-8b50040");
      pointLatest(t.firmwareRoot, sofle.name);
      const corne = writeFakeUf2Build(join(t.root, "firmware", "corne"), "2026-11-19-a328685", COMMIT_B, "one run", {}, CORNE);
      await body(t, sofle, corne, join(t.volumes, DRIVE_PREFIX));
    });
  };
  const readingLine = (drive: string, other: string): string =>
    `reading CURRENT.UF2 from ${drive}, to make sure that the half is not a half of the ${other}.`;

  // A half of the Corne under a command of the Sofle: the tool stops before the copy.
  await withGuard(async (t, _sofle, corne, drive) => {
    const half = simulateHalf(drive, { openAfterMs: 20, closes: true, readBack: guardReadBack(corne.bytes.corne_right) });
    try {
      const done = await run(["sofle", "right"], t.place);
      const text = done.err.join("\n");
      assert.equal(done.exitCode, 2, "guard: a half of the Corne stops a flash of the Sofle");
      assert.ok(
        text.includes("The half runs corne_right of firmware/corne/2026-11-19-a328685, an image of the Corne, and the command names the Sofle."),
        `guard: the stop names the image, the build, and both keyboards: ${text}`,
      );
      assert.ok(text.includes("The script copied nothing, and the half did not change."), `guard: the stop says that the half did not change: ${text}`);
      assert.ok(text.includes("Connect a half of the Sofle, or name corne in the command."), `guard: the stop gives the two ways out: ${text}`);
      assert.ok(
        text.endsWith("Press the reset button of the half one time, or disconnect the half. The half stays in the bootloader until then."),
        `guard: the stop tells the person to take the half out of the bootloader: ${text}`,
      );
      assert.equal(half.received(), null, "guard: no file reached the drive of the half of the Corne");
      assert.equal(existsSync(join(t.firmwareRoot, FLASH_LOG_FILE)), false, "guard: the stop adds no row");
      assert.ok(t.events.includes(readingLine(drive, "Corne")), `guard: the tool says that it reads the half: ${JSON.stringify(t.events)}`);
    } finally {
      half.stop();
    }
  });

  // A half of the Sofle passes the guard, and the lines stand in the order of the time.
  await withGuard(async (t, sofle, _corne, drive) => {
    const half = simulateHalf(drive, {
      openAfterMs: 20,
      closes: true,
      readBack: guardReadBack(null),
      onOpen: () => t.events.push("<the drive opened>"),
      onClose: () => t.events.push("<the drive closed>"),
    });
    try {
      const done = await run(["sofle", "right"], { ...t.place, tickMs: 60_000 });
      assert.equal(done.exitCode, 0, `guard: a half that runs no image of the Corne takes its file: ${done.err.join("\n")}`);
      assert.ok(half.received()?.bytes.equals(sofle.bytes.sofle_right), "guard: the half got the right file of the Sofle");
      assert.deepEqual(
        t.events,
        [
          "waiting up to 0.5 s for the NICENANO drive of the right half. Double-tap the reset button of the right half.",
          "<the drive opened>",
          readingLine(drive, "Corne"),
          `copied sofle_right.uf2 to ${drive}. Waiting up to 0.5 s for the drive to close.`,
          "<the drive closed>",
          "the drive closed. The right half took sofle_right.uf2.",
        ],
        "guard: the tool reads the half after the drive opens and before the copy",
      );
    } finally {
      half.stop();
    }
  });

  // settings_reset is the same file for both keyboards, thus a half that runs it passes.
  await withGuard(async (t, sofle, corne, drive) => {
    const half = simulateHalf(drive, { openAfterMs: 20, closes: true, readBack: guardReadBack(corne.bytes.settings_reset) });
    try {
      const done = await run(["sofle", "left"], t.place);
      assert.equal(done.exitCode, 0, `guard: a half that runs settings_reset takes its file: ${done.err.join("\n")}`);
      assert.ok(half.received()?.bytes.equals(sofle.bytes.sofle_left), "guard: the half got the left file of the Sofle");
    } finally {
      half.stop();
    }
  });

  // A drive with no CURRENT.UF2 cannot show the keyboard of the half: the tool stops.
  await withGuard(async (t, _sofle, _corne, drive) => {
    const half = simulateHalf(drive, { openAfterMs: 20, closes: true });
    try {
      const done = await run(["sofle", "right"], t.place);
      assert.equal(done.exitCode, 2, "guard: a drive with no CURRENT.UF2 stops the flash");
      assert.match(done.err.join("\n"), /has no CURRENT\.UF2/, "guard: the stop names the missing file");
      assert.equal(half.received(), null, "guard: no file reached the drive");
    } finally {
      half.stop();
    }
  });

  // A read-back that does not cover an image of the Corne cannot prove that the
  // half runs no image of the Corne: the tool stops.
  await withGuard(async (t, _sofle, _corne, drive) => {
    const half = simulateHalf(drive, { openAfterMs: 20, closes: true, readBack: makeReadBack(null, TEST_READBACK_START, TEST_READBACK_START + 4 * TEST_UF2_PAYLOAD) });
    try {
      const done = await run(["sofle", "right"], t.place);
      assert.equal(done.exitCode, 2, "guard: a read-back that does not cover the images of the Corne stops the flash");
      assert.match(done.err.join("\n"), /does not cover firmware\/corne\/2026-11-19-a328685\/corne_left/, "guard: the stop names the image that it cannot compare");
      assert.equal(half.received(), null, "guard: no file reached the drive");
    } finally {
      half.stop();
    }
  });

  // A bad file of the Corne stops a flash of the Sofle before the wait.
  await withGuard(async (t, sofle, corne, drive) => {
    writeFileSync(join(corne.dir, "corne_right.uf2"), sofle.bytes.sofle_right);
    const half = simulateHalf(drive, { openAfterMs: 5, closes: true, readBack: guardReadBack(null) });
    try {
      const done = await run(["sofle", "right"], t.place);
      assert.equal(done.exitCode, 2, "guard: a bad file of firmware/corne/ stops a flash of the Sofle");
      assert.match(done.err.join("\n"), /corne_right\.uf2 does not agree/, "guard: the stop names the file of the Corne");
      assert.deepEqual(t.events, [], "guard: the stop comes before the wait, thus no line prints");
      assert.equal(half.received(), null, "guard: no file reached the drive");
    } finally {
      half.stop();
    }
  });

  // A half of the Sofle under a command of the Corne: the guard works both ways.
  await withRoot(async (t) => {
    const sofle = writeFakeUf2Build(t.firmwareRoot, "2026-10-09-8b50040", COMMIT_A);
    const corneRoot = join(t.root, "firmware", "corne");
    const corne = writeFakeBuild(corneRoot, "2026-11-19-a328685", COMMIT_B, TEST_BUILT_AT, CORNE);
    pointLatest(corneRoot, corne.name);
    const half = simulateHalf(join(t.volumes, DRIVE_PREFIX), { openAfterMs: 20, closes: true, readBack: guardReadBack(sofle.bytes.sofle_left) });
    try {
      const done = await run(["corne", "left"], t.place);
      assert.equal(done.exitCode, 2, "guard: a half of the Sofle stops a flash of the Corne");
      assert.ok(
        done.err.join("\n").includes("The half runs sofle_left of firmware/sofle/2026-10-09-8b50040, an image of the Sofle, and the command names the Corne."),
        `guard: the stop names the Sofle: ${done.err.join("\n")}`,
      );
      assert.equal(half.received(), null, "guard: no file reached the drive of the half of the Sofle");
    } finally {
      half.stop();
    }
  });

  // both: the second half is a half of the Corne. The first half keeps the
  // build, and the note gives the command that finishes the work.
  await withGuard(async (t, sofle, corne) => {
    const halves = simulateBoth(t, { readBacks: [guardReadBack(null), guardReadBack(corne.bytes.corne_right)] });
    try {
      const stopped = await run(["sofle", "both"], t.place);
      const text = stopped.err.join("\n");
      assert.equal(stopped.exitCode, 2, "guard: a half of the Corne in the second place stops both");
      assert.ok(text.includes("an image of the Corne"), `guard: the stop of both names the Corne: ${text}`);
      assert.ok(
        text.endsWith(
          "The left half runs 2026-10-09-8b50040 now, and the right half does not. To finish the work, flash the right half:\n./scripts/flash.ts sofle right --firmware 2026-10-09-8b50040",
        ),
        `guard: the note gives the command for the right half: ${text}`,
      );
      assert.ok(halves.left.received()?.bytes.equals(sofle.bytes.sofle_left), "guard: the first half took the left file");
      assert.equal(halves.right()?.received() ?? null, null, "guard: the half of the Corne got no file");
      assert.deepEqual(
        parseFlashLog(SOFLE, readFileSync(join(t.firmwareRoot, FLASH_LOG_FILE), "utf8")).map((row) => row.half),
        ["left"],
        "guard: the log holds the row of the left half alone",
      );
    } finally {
      halves.stop();
    }
  });

  // --- both: the left half, then the right half, from one build ---------------
  await withRoot(async (t) => {
    const build = writeFakeBuild(t.firmwareRoot, "2026-10-09-8b50040");
    pointLatest(t.firmwareRoot, build.name);
    const logPath = join(t.firmwareRoot, FLASH_LOG_FILE);
    const drive = join(t.volumes, DRIVE_PREFIX);
    const quiet = { ...t.place, tickMs: 60_000 };
    const halves = simulateBoth(t);
    try {
      assert.equal(existsSync(logPath), false, "the log does not exist before both");
      const done = await run(["sofle", "both"], quiet);
      assert.equal(done.exitCode, 0, "both exits 0");
      assert.deepEqual(done.err, [], "both prints nothing to standard error");
      const leftGot = halves.left.received();
      assert.ok(leftGot !== null && leftGot.name === "sofle_left.uf2", "the left half got the left file");
      assert.ok(leftGot.bytes.equals(build.bytes.sofle_left), "the left bytes equal the left file of the build");
      const rightGot = halves.right()?.received() ?? null;
      assert.ok(rightGot !== null && rightGot.name === "sofle_right.uf2", "the right half got the right file");
      assert.ok(rightGot.bytes.equals(build.bytes.sofle_right), "the right bytes equal the right file of the same build");
      assert.equal(
        readFileSync(logPath, "utf8"),
        `${logHeader}| ${TEST_NOW} | left | \`sofle_left\` | \`2026-10-09-8b50040\` | \`${COMMIT_A}\` | \`${shaOf(build.bytes.sofle_left)}\` | tool |\n` +
          `| ${TEST_NOW} | right | \`sofle_right\` | \`2026-10-09-8b50040\` | \`${COMMIT_A}\` | \`${shaOf(build.bytes.sofle_right)}\` | tool |\n`,
        "the new log holds the exact header and two rows, the left row first",
      );
      assert.equal(done.out.length, 10, "both describes two rows of five lines");
      assert.equal(done.out[0], "flashed sofle_left.uf2 to the left half", "the first description is the left half");
      assert.equal(done.out[5], "flashed sofle_right.uf2 to the right half", "the second description is the right half");
      assert.deepEqual(
        t.events,
        [
          "this run flashes the left half, then the right half, with the files of 2026-10-09-8b50040.",
          "connect the left half with a USB cable, and double-tap its reset button.",
          "waiting up to 0.5 s for the NICENANO drive of the left half. Double-tap the reset button of the left half.",
          "<the left drive opened>",
          "firmware/corne/ holds no build, thus the script cannot tell a half of the Corne from a half of the Sofle.",
          `copied sofle_left.uf2 to ${drive}. Waiting up to 0.5 s for the drive to close.`,
          "<the left drive closed>",
          "the drive closed. The left half took sofle_left.uf2.",
          "disconnect the left half, connect the right half, and double-tap its reset button.",
          "waiting up to 0.5 s for the NICENANO drive of the right half. Double-tap the reset button of the right half.",
          "<the right drive opened>",
          "firmware/corne/ holds no build, thus the script cannot tell a half of the Corne from a half of the Sofle.",
          `copied sofle_right.uf2 to ${drive}. Waiting up to 0.5 s for the drive to close.`,
          "<the right drive closed>",
          "the drive closed. The right half took sofle_right.uf2.",
        ],
        "the lines and the events of both drives stand in the order of the time",
      );
    } finally {
      halves.stop();
    }
  });

  // --- both of the Corne: the right half first, the left half last -------------
  // The left half of the Corne is the central half, and the right half of the
  // Sofle is. `both` flashes the peripheral half first, thus the central half
  // types during the first flash on each keyboard.
  await withRoot(async (t) => {
    const corneRoot = join(t.root, "firmware", "corne");
    const build = writeFakeBuild(corneRoot, "2026-11-19-a328685", COMMIT_B, TEST_BUILT_AT, CORNE);
    pointLatest(corneRoot, build.name);
    const drive = join(t.volumes, DRIVE_PREFIX);
    const quiet = { ...t.place, tickMs: 60_000 };
    // `halves.left` opens first, and it stands in for the right half of the Corne.
    const halves = simulateBoth(t, { names: ["right", "left"] });
    try {
      const done = await run(["corne", "both"], quiet);
      assert.deepEqual(done.err, [], "both of the Corne prints nothing to standard error");
      assert.equal(done.exitCode, 0, "both of the Corne exits 0");
      const firstGot = halves.left.received();
      assert.ok(firstGot !== null && firstGot.name === "corne_right.uf2", "the first half of the Corne gets the right file");
      assert.ok(firstGot.bytes.equals(build.bytes.corne_right), "the first bytes equal the right file of the build");
      const secondGot = halves.right()?.received() ?? null;
      assert.ok(secondGot !== null && secondGot.name === "corne_left.uf2", "the second half of the Corne gets the left file");
      assert.ok(secondGot.bytes.equals(build.bytes.corne_left), "the second bytes equal the left file of the same build");
      assert.equal(
        readFileSync(join(corneRoot, FLASH_LOG_FILE), "utf8"),
        `${corneLogHeader}| ${TEST_NOW} | right | \`corne_right\` | \`2026-11-19-a328685\` | \`${COMMIT_B}\` | \`${shaOf(build.bytes.corne_right)}\` | tool |\n` +
          `| ${TEST_NOW} | left | \`corne_left\` | \`2026-11-19-a328685\` | \`${COMMIT_B}\` | \`${shaOf(build.bytes.corne_left)}\` | tool |\n`,
        "the log of the Corne holds the right row first, then the left row",
      );
      assert.equal(done.out[0], "flashed corne_right.uf2 to the right half", "the first description is the right half of the Corne");
      assert.equal(done.out[5], "flashed corne_left.uf2 to the left half", "the second description is the left half of the Corne");
      assert.deepEqual(
        t.events,
        [
          "this run flashes the right half, then the left half, with the files of 2026-11-19-a328685.",
          "connect the right half with a USB cable, and double-tap its reset button.",
          "waiting up to 0.5 s for the NICENANO drive of the right half. Double-tap the reset button of the right half.",
          "<the right drive opened>",
          "firmware/sofle/ holds no build, thus the script cannot tell a half of the Sofle from a half of the Corne.",
          `copied corne_right.uf2 to ${drive}. Waiting up to 0.5 s for the drive to close.`,
          "<the right drive closed>",
          "the drive closed. The right half took corne_right.uf2.",
          "disconnect the right half, connect the left half, and double-tap its reset button.",
          "waiting up to 0.5 s for the NICENANO drive of the left half. Double-tap the reset button of the left half.",
          "<the left drive opened>",
          "firmware/sofle/ holds no build, thus the script cannot tell a half of the Sofle from a half of the Corne.",
          `copied corne_left.uf2 to ${drive}. Waiting up to 0.5 s for the drive to close.`,
          "<the left drive closed>",
          "the drive closed. The left half took corne_left.uf2.",
        ],
        "both of the Corne flashes the right half first and the central left half last",
      );
    } finally {
      halves.stop();
    }
  });

  // A stop of the Corne after its right half took the file names the command
  // that flashes the left half of the Corne.
  await withRoot(async (t) => {
    const corneRoot = join(t.root, "firmware", "corne");
    const build = writeFakeBuild(corneRoot, "2026-11-19-a328685", COMMIT_B, TEST_BUILT_AT, CORNE);
    pointLatest(corneRoot, build.name);
    const halves = simulateBoth(t, { names: ["right", "left"], startRight: false });
    try {
      const stopped = await run(["corne", "both"], t.place);
      const text = stopped.err.join("\n");
      assert.equal(stopped.exitCode, 2, "both of the Corne with no second drive exits 2");
      assert.ok(
        text.endsWith(
          "The right half runs 2026-11-19-a328685 now, and the left half does not. To finish the work, flash the left half:\n./scripts/flash.ts corne left --firmware 2026-11-19-a328685",
        ),
        `the note names the left half of the Corne and its command: ${text}`,
      );
      assert.deepEqual(
        parseFlashLog(CORNE, readFileSync(join(corneRoot, FLASH_LOG_FILE), "utf8")).map((row) => [row.half, row.image]),
        [["right", "corne_right"]],
        "the log of the Corne holds the row of the right half alone",
      );
    } finally {
      halves.stop();
    }
  });

  await withRoot(async (t) => {
    const latest = writeFakeBuild(t.firmwareRoot, "2026-10-09-8b50040");
    const older = writeFakeBuild(t.firmwareRoot, "2026-10-02-aaaaaaa", "a".repeat(40));
    pointLatest(t.firmwareRoot, latest.name);
    const halves = simulateBoth(t);
    try {
      const done = await run(["sofle", "both", "--firmware", older.name], t.place);
      assert.equal(done.exitCode, 0, "both with --firmware exits 0");
      const rows = parseFlashLog(SOFLE, readFileSync(join(t.firmwareRoot, FLASH_LOG_FILE), "utf8"));
      assert.deepEqual(
        rows.map((row) => row.directory),
        [older.name, older.name],
        "both rows name the build that --firmware names",
      );
      assert.ok(halves.left.received()?.bytes.equals(older.bytes.sofle_left), "the left half got the left file of that build");
      assert.ok(halves.right()?.received()?.bytes.equals(older.bytes.sofle_right), "the right half got the right file of that build");
    } finally {
      halves.stop();
    }
  });

  // The build that latest names at the start is the build of both halves.
  // A new build can arrive while the person swaps the halves.
  await withRoot(async (t) => {
    const first = writeFakeBuild(t.firmwareRoot, "2026-10-09-8b50040");
    const second = writeFakeBuild(t.firmwareRoot, "2026-10-10-bbbbbbb", "b".repeat(40));
    pointLatest(t.firmwareRoot, first.name);
    const halves = simulateBoth(t, { onLeftClose: () => pointLatest(t.firmwareRoot, second.name) });
    try {
      const done = await run(["sofle", "both"], t.place);
      assert.equal(done.exitCode, 0, "both exits 0 when latest moves between the halves");
      assert.ok(halves.right()?.received()?.bytes.equals(first.bytes.sofle_right), "the right half gets the file of the first build");
      const rows = parseFlashLog(SOFLE, readFileSync(join(t.firmwareRoot, FLASH_LOG_FILE), "utf8"));
      assert.deepEqual(
        rows.map((row) => row.directory),
        [first.name, first.name],
        "both rows name the first build, not the build that latest names at the end",
      );
    } finally {
      halves.stop();
    }
  });

  // --- both: --settings-reset and --already-flashed stop the run before any line ---
  for (const option of ["--settings-reset", "--already-flashed"]) {
    await withRoot(async (t) => {
      const build = writeFakeBuild(t.firmwareRoot, "2026-10-09-8b50040");
      pointLatest(t.firmwareRoot, build.name);
      const drive = join(t.volumes, DRIVE_PREFIX);
      const half = simulateHalf(drive, { openAfterMs: 5, closes: true });
      try {
        const done = await run(["sofle", "both", option], t.place);
        assert.equal(done.exitCode, 2, `both with ${option} exits 2`);
        assert.deepEqual(done.out, [], `both with ${option} prints nothing to standard output`);
        assert.match(done.err.join("\n"), new RegExp(`${option} cannot stand with both`), `both with ${option} says why`);
        assert.equal(half.received(), null, `both with ${option}: no file reached the drive`);
        const left = existsSync(drive) ? readdirSync(drive).filter((name) => name.endsWith(".uf2")) : [];
        assert.deepEqual(left, [], `both with ${option}: the drive holds no .uf2 file`);
        assert.equal(existsSync(join(t.firmwareRoot, FLASH_LOG_FILE)), false, `both with ${option}: the log stays absent`);
        assert.deepEqual(t.events, [], `both with ${option}: the tool says no line`);
      } finally {
        half.stop();
      }
    });
  }

  // --- renderRow and parseFlashLog -------------------------------------------
  const sha1 = "95ca3e1d44d85026b0597d7b789f382400ec27331c41cff93e6899f42aab393a";
  const sha2 = "db5460b1392185a007edcc1f81cd63a64055d3f76475c49ac78e45cfe63e18b0";
  const rowTool: FlashRow = {
    time: "2026-10-09T20:15:03Z",
    half: "right",
    image: "sofle_right",
    directory: "2026-10-09-8b50040",
    commit: COMMIT_A,
    sha256: sha1,
    source: "tool",
  };
  const rowHand: FlashRow = {
    time: "2026-10-09",
    half: "left",
    image: "sofle_left",
    directory: "6ff5669",
    commit: "no manifest",
    sha256: sha2,
    source: "by hand",
  };
  const rowReset: FlashRow = { ...rowTool, half: "left", image: "settings_reset", time: "2026-10-10T01:02:03Z" };
  assert.equal(
    renderRow(rowTool),
    `| 2026-10-09T20:15:03Z | right | \`sofle_right\` | \`2026-10-09-8b50040\` | \`${COMMIT_A}\` | \`${sha1}\` | tool |`,
    "a row with a commit prints the commit in a code span",
  );
  assert.equal(
    renderRow(rowHand),
    `| 2026-10-09 | left | \`sofle_left\` | \`6ff5669\` | no manifest | \`${sha2}\` | by hand |`,
    "a row with no manifest prints plain text in the commit cell",
  );

  const rowsText = (rows: readonly FlashRow[]): string => rows.map((row) => `${renderRow(row)}\n`).join("");
  const threeRows = [rowTool, rowHand, rowReset];
  assert.deepEqual(parseFlashLog(SOFLE, logHeader + rowsText(threeRows)), threeRows, "the log makes the round trip");
  assert.deepEqual(parseFlashLog(SOFLE, logHeader), [], "a log with no row holds no rows");
  assert.deepEqual(
    parseFlashLog(SOFLE, `${logHeader}${rowsText(threeRows)}\n\n`),
    threeRows,
    "empty lines at the end are legal",
  );
  assert.deepEqual(
    parseFlashLog(SOFLE, `Free text.\n\n${logHeader}${rowsText([rowHand])}`),
    [rowHand],
    "free text can stand before the header",
  );
  assert.deepEqual(
    parseFlashLog(SOFLE, logHeader + rowsText([rowHand]).trimEnd()),
    [rowHand],
    "the last row needs no newline",
  );

  // The header is on line 13, the delimiter on line 14, the first row on line 15.
  const firstRow = 15;
  const good = renderRow(rowTool);
  const refusedLogs: ReadonlyArray<readonly [string, number, string]> = [
    [`${good}\n| garbage |\n`, firstRow + 1, "a malformed row"],
    [`${good}\n${good.replace("| tool |", "| robot |")}\n`, firstRow + 1, "an unknown source"],
    [`${good.replace(sha1, sha1.slice(1))}\n`, firstRow, "a short SHA-256"],
    [`${good.replace(COMMIT_A, COMMIT_A.slice(1))}\n`, firstRow, "a short commit"],
    [`${good.replace("2026-10-09T20:15:03Z", "2026-02-30")}\n`, firstRow, "a day that does not exist"],
    [`${good.replace("2026-10-09T20:15:03Z", "yesterday")}\n`, firstRow, "a time in words"],
    [`${renderRow({ ...rowTool, image: "sofle_left" })}\n`, firstRow, "the left image on the right half"],
    [`${renderRow({ ...rowTool, half: "left" })}\n`, firstRow, "the right image on the left half"],
    [`${good}\n${LOG_TABLE_HEADER}\n`, firstRow + 1, "a second header"],
    [`${good}\n${LOG_TABLE_DELIMITER}\n`, firstRow + 1, "a second delimiter"],
    [`${good}\n\ntext\n`, firstRow + 2, "text after a blank line at the end"],
    [`${good}\n\n${good}\n`, firstRow + 2, "a row after a blank line"],
    [`${good}\ntext\n`, firstRow + 1, "text after the rows"],
    [
      `${good}\n${renderRow({ ...rowTool, time: "2026-10-09T20:00:00Z" })}\n`,
      firstRow + 1,
      "a row of a half that is earlier than the row before it",
    ],
    [
      `${renderRow({ ...rowTool, time: "2026-10-10" })}\n${renderRow({ ...rowTool, time: "2026-10-09T23:00:00Z" })}\n`,
      firstRow + 1,
      "a row that is earlier than a row with a date only",
    ],
    [
      `${good}\n<<<<<<< HEAD\n${renderRow({ ...rowTool, time: "2026-10-09T21:00:00Z" })}\n=======\n${good}\n>>>>>>> other\n`,
      firstRow + 1,
      "the conflict markers of a merge",
    ],
  ];
  for (const [rest, line, label] of refusedLogs) {
    assert.throws(
      () => parseFlashLog(SOFLE, logHeader + rest),
      (error: unknown) => error instanceof Error && error.message.includes(`line ${line}:`),
      `parseFlashLog refuses ${label}, and names line ${line}`,
    );
  }

  // Each keyboard has its own log. A row of the other keyboard in a log is a
  // log that the tool cannot trust, and settings_reset stands in both logs.
  const corneRows: FlashRow[] = [
    { ...rowTool, image: "corne_right" },
    { ...rowHand, image: "corne_left" },
    rowReset,
  ];
  assert.deepEqual(parseFlashLog(CORNE, corneLogHeader + rowsText(corneRows)), corneRows, "the log of the Corne makes the round trip");
  const wrongKeyboard: ReadonlyArray<readonly [Keyboard, string, string, string]> = [
    [CORNE, corneLogHeader + rowsText([rowTool]), "sofle_right", "a row of the Sofle in the log of the Corne"],
    [SOFLE, logHeader + rowsText([{ ...rowTool, image: "corne_right" }]), "corne_right", "a row of the Corne in the log of the Sofle"],
    [CORNE, corneLogHeader + rowsText([{ ...rowTool, image: "corne_left" }]), "corne_left", "the left image of the Corne on the right half"],
  ];
  for (const [keyboard, text, image, label] of wrongKeyboard) {
    assert.throws(
      () => parseFlashLog(keyboard, text),
      (error: unknown) => error instanceof Error && error.message.includes(`line ${firstRow}:`) && error.message.includes(image),
      `parseFlashLog refuses ${label}, and names the line and the image`,
    );
  }
  assert.throws(
    () => parseFlashLog(SOFLE, logHeader + `${good}\n${renderRow({ ...rowTool, time: "2026-10-09T20:00:00Z" })}\n`),
    (error: unknown) =>
      error instanceof Error &&
      /earlier than the row of the right half on line 15/.test(error.message) &&
      error.message.includes("2026-10-09T20:00:00Z") &&
      error.message.includes("2026-10-09T20:15:03Z") &&
      error.message.includes("time order"),
    "the refusal of rows out of time order names the earlier row, both times, and the rule",
  );
  const hiddenOrder = [
    { ...rowTool, time: "2026-10-09T12:00:00Z" },
    { ...rowTool, time: "2026-10-09" },
    { ...rowTool, time: "2026-10-09T08:00:00Z" },
  ];
  assert.throws(
    () => parseFlashLog(SOFLE, logHeader + rowsText(hiddenOrder)),
    (error: unknown) =>
      error instanceof Error &&
      error.message.includes(`line ${firstRow + 2}:`) &&
      error.message.includes(`on line ${firstRow} (2026-10-09T12:00:00Z)`) &&
      error.message.includes("2026-10-09T08:00:00Z"),
    "parseFlashLog refuses a row that is earlier than a row before a date-only row, and names both lines",
  );
  const otherHalfEarlier = [rowTool, { ...rowReset, time: "2026-10-09T01:00:00Z" }];
  assert.deepEqual(
    parseFlashLog(SOFLE, logHeader + rowsText(otherHalfEarlier)),
    otherHalfEarlier,
    "a row of the other half that is earlier is legal",
  );
  for (const [first, second] of [
    ["2026-10-09", "2026-10-09T12:00:00Z"],
    ["2026-10-09T12:00:00Z", "2026-10-09"],
  ]) {
    const sameDay = [
      { ...rowTool, time: first },
      { ...rowTool, time: second },
    ];
    assert.deepEqual(
      parseFlashLog(SOFLE, logHeader + rowsText(sameDay)),
      sameDay,
      `an equal date is legal when one side is a date only (${first} then ${second})`,
    );
  }
  assert.throws(() => parseFlashLog(SOFLE, "Free text only.\n"), /header/, "a text with no header is no log");
  assert.throws(
    () => parseFlashLog(SOFLE, `${LOG_TABLE_HEADER}\nnot a delimiter\n${LOG_TABLE_DELIMITER}\n`),
    /line 2:/,
    "the delimiter must stand on the line after the header",
  );
  assert.throws(
    () => parseFlashLog(SOFLE, `${LOG_TABLE_HEADER}\n${LOG_TABLE_DELIMITER}\n${LOG_TABLE_HEADER}\n`),
    /line 3:/,
    "a second header fails also when no row stands between",
  );

  // --- flash: a log that does not parse stops the flash before the copy -------
  await withRoot(async (t) => {
    const build = writeFakeBuild(t.firmwareRoot, "2026-10-09-8b50040");
    pointLatest(t.firmwareRoot, build.name);
    const logPath = join(t.firmwareRoot, FLASH_LOG_FILE);
    const badLog = `${logHeader}| garbage |\n`;
    writeFileSync(logPath, badLog);
    const half = simulateHalf(join(t.volumes, DRIVE_PREFIX), { openAfterMs: 5, closes: true });
    try {
      await assert.rejects(
        flash({ kind: "flash", keyboard: SOFLE, half: "right", image: "sofle_right", firmware: null }, t.place),
        /line 15:/,
        "a log that does not parse stops the flash, and the message names the line",
      );
      assert.equal(half.received(), null, "the stop comes before the copy: no file reached the drive");
      assert.equal(readFileSync(logPath, "utf8"), badLog, "the stop leaves the log as it was");
    } finally {
      half.stop();
    }
  });

  // --- flash: a clock before the last row of the half stops the flash before the copy ---
  await withRoot(async (t) => {
    const build = writeFakeBuild(t.firmwareRoot, "2026-10-09-8b50040");
    pointLatest(t.firmwareRoot, build.name);
    const logPath = join(t.firmwareRoot, FLASH_LOG_FILE);
    const seeded = logHeader + rowsText([{ ...rowTool, time: "2026-10-09T21:00:00Z" }]);
    writeFileSync(logPath, seeded);
    const drive = join(t.volumes, DRIVE_PREFIX);
    const half = simulateHalf(drive, { openAfterMs: 5, closes: true });
    try {
      await assert.rejects(
        flash({ kind: "flash", keyboard: SOFLE, half: "right", image: "sofle_right", firmware: null }, t.place),
        /2026-10-09T20:15:03Z.*earlier than the last row of the right half.*2026-10-09T21:00:00Z/s,
        "a clock earlier than the last row of the half stops the flash",
      );
      assert.equal(half.received(), null, "the stop comes before the copy: no file reached the drive");
      assert.equal(readFileSync(logPath, "utf8"), seeded, "the stop leaves the log as it was");
    } finally {
      half.stop();
      rmSync(drive, { recursive: true, force: true });
    }
    const leftHalf = simulateHalf(drive, { openAfterMs: 5, closes: true });
    try {
      const row = await flash({ kind: "flash", keyboard: SOFLE, half: "left", image: "sofle_left", firmware: null }, t.place);
      assert.equal(row.half, "left", "a row of the other half never blocks the flash");
      assert.equal(parseFlashLog(SOFLE, readFileSync(logPath, "utf8")).length, 2, "the log with the new row still parses");
    } finally {
      leftHalf.stop();
    }
  });

  // --- flash: a file that does not agree with its manifest stops the tool -----
  const oneRowLog = logHeader + rowsText([rowTool]);
  await withRoot(async (t) => {
    const build = writeFakeBuild(t.firmwareRoot, "2026-10-09-8b50040");
    pointLatest(t.firmwareRoot, build.name);
    // The file changes after the manifest was written.
    writeFileSync(join(build.dir, "sofle_right.uf2"), Buffer.from("not the bytes of the manifest"));
    await assertStopKeepsLog(t, {
      command: { kind: "flash", keyboard: SOFLE, half: "right", image: "sofle_right", firmware: null },
      message: /does not agree with its manifest.*unknown origin/s,
      half: { openAfterMs: 5, closes: true },
      beforeCopy: true,
      oneRowLog,
      label: "a file that does not agree with its manifest",
    });
  });

  // --- flash: a manifest with no row for the image stops the tool ---------------
  await withRoot(async (t) => {
    const build = writeFakeBuild(t.firmwareRoot, "2026-10-09-8b50040");
    pointLatest(t.firmwareRoot, build.name);
    // Rewrite the manifest with a flash table that holds no row for sofle_right.
    const kept: FileFact[] = firmwareNames(SOFLE).filter((name) => name !== "sofle_right").map((name) => ({
      name,
      original: `${name}-nice_nano@2.0.0__zmk-zmk.uf2`,
      bytes: build.bytes[name].length,
      sha256: shaOf(build.bytes[name]),
    }));
    const manifestPath = join(build.dir, MANIFEST_FILE);
    const manifest = parseManifest(readFileSync(manifestPath, "utf8"));
    writeFileSync(manifestPath, renderManifest({ ...manifest, files: kept }));
    await assertStopKeepsLog(t, {
      command: { kind: "flash", keyboard: SOFLE, half: "right", image: "sofle_right", firmware: null },
      message: /no row for sofle_right/,
      half: { openAfterMs: 5, closes: true },
      beforeCopy: true,
      oneRowLog,
      label: "a manifest with no row for the image",
    });
  });

  // --- both: every check for both halves comes before the first copy ----------
  // A stop after the left half took its file leaves the halves on different
  // builds. Thus a fault in the right file must stop the run before the copy
  // to the left half, and no line may tell the person to connect a half.
  const bothCommand: BothCommand = { kind: "both", keyboard: SOFLE, firmware: null };
  await withRoot(async (t) => {
    const build = writeFakeBuild(t.firmwareRoot, "2026-10-09-8b50040");
    pointLatest(t.firmwareRoot, build.name);
    // The right file changes after the manifest was written.
    writeFileSync(join(build.dir, "sofle_right.uf2"), Buffer.from("not the bytes of the manifest"));
    await assertStopKeepsLog(t, {
      command: bothCommand,
      message: /sofle_right\.uf2 does not agree with its manifest/,
      half: { openAfterMs: 5, closes: true },
      beforeCopy: true,
      oneRowLog,
      label: "both with a right file that does not agree with its manifest",
    });
    assert.deepEqual(t.events, [], "both with a bad right file: no line prints");
  });

  await withRoot(async (t) => {
    const build = writeFakeBuild(t.firmwareRoot, "2026-10-09-8b50040");
    pointLatest(t.firmwareRoot, build.name);
    // Rewrite the manifest with a flash table that holds no row for sofle_right.
    const kept: FileFact[] = firmwareNames(SOFLE).filter((name) => name !== "sofle_right").map((name) => ({
      name,
      original: `${name}-nice_nano@2.0.0__zmk-zmk.uf2`,
      bytes: build.bytes[name].length,
      sha256: shaOf(build.bytes[name]),
    }));
    const manifestPath = join(build.dir, MANIFEST_FILE);
    const manifest = parseManifest(readFileSync(manifestPath, "utf8"));
    writeFileSync(manifestPath, renderManifest({ ...manifest, files: kept }));
    await assertStopKeepsLog(t, {
      command: bothCommand,
      message: /no row for sofle_right/,
      half: { openAfterMs: 5, closes: true },
      beforeCopy: true,
      oneRowLog,
      label: "both with a manifest that has no row for the right image",
    });
    assert.deepEqual(t.events, [], "both with no right row in the manifest: no line prints");
  });

  await withRoot(async (t) => {
    const build = writeFakeBuild(t.firmwareRoot, "2026-10-09-8b50040");
    pointLatest(t.firmwareRoot, build.name);
    // The left file changes after the manifest was written.
    writeFileSync(join(build.dir, "sofle_left.uf2"), Buffer.from("not the bytes of the manifest"));
    await assertStopKeepsLog(t, {
      command: bothCommand,
      message: /sofle_left\.uf2 does not agree/,
      half: { openAfterMs: 5, closes: true },
      beforeCopy: true,
      oneRowLog,
      label: "both with a left file that does not agree with its manifest",
    });
    assert.deepEqual(t.events, [], "both with a bad left file: no line prints");
  });

  // A log with a right row later than the clock stops the run only when the
  // log exists, thus this case seeds the log and does not use `assertStopKeepsLog`.
  await withRoot(async (t) => {
    const build = writeFakeBuild(t.firmwareRoot, "2026-10-09-8b50040");
    pointLatest(t.firmwareRoot, build.name);
    const logPath = join(t.firmwareRoot, FLASH_LOG_FILE);
    const seeded = logHeader + rowsText([{ ...rowTool, time: "2026-10-09T23:00:00Z" }]);
    writeFileSync(logPath, seeded);
    const drive = join(t.volumes, DRIVE_PREFIX);
    const half = simulateHalf(drive, { openAfterMs: 5, closes: true });
    try {
      const done = await run(["sofle", "both"], t.place);
      assert.equal(done.exitCode, 2, "both with a clock before the last right row exits 2");
      assert.match(
        done.err.join("\n"),
        /earlier than the last row of the right half/,
        "the stop names the right half, thus it is the check of the right row",
      );
      assert.equal(half.received(), null, "no file reached the drive");
      assert.equal(readFileSync(logPath, "utf8"), seeded, "the stop leaves the log as it was");
      assert.deepEqual(t.events, [], "both with a clock before the last right row: no line prints");
    } finally {
      half.stop();
      rmSync(drive, { recursive: true, force: true });
    }
  });

  // --- both: a stop after the left half took its file names the command that finishes the work ---
  // The notes below are literals on purpose: the test must not read the
  // constants of the code that it tests.
  const stopLeftRow = (build: FakeBuild): string =>
    `| ${TEST_NOW} | left | \`sofle_left\` | \`2026-10-09-8b50040\` | \`${COMMIT_A}\` | \`${shaOf(build.bytes.sofle_left)}\` | tool |\n`;
  const stopRightRow = (build: FakeBuild): string =>
    `| ${TEST_NOW} | right | \`sofle_right\` | \`2026-10-09-8b50040\` | \`${COMMIT_A}\` | \`${shaOf(build.bytes.sofle_right)}\` | tool |\n`;
  const noteRightNotFlashed =
    "The left half runs 2026-10-09-8b50040 now, and the right half does not. To finish the work, flash the right half:\n./scripts/flash.ts sofle right --firmware 2026-10-09-8b50040";

  // (a) The right drive never opens. The command of the note finishes the work.
  for (const before of [null, oneRowLog] as const) {
    await withRoot(async (t) => {
      const build = writeFakeBuild(t.firmwareRoot, "2026-10-09-8b50040");
      pointLatest(t.firmwareRoot, build.name);
      const logPath = join(t.firmwareRoot, FLASH_LOG_FILE);
      const label = before === null ? "the right drive never opens, no log before" : "the right drive never opens, a log before";
      if (before !== null) writeFileSync(logPath, before);
      const halves = simulateBoth(t, { startRight: false });
      try {
        const stopped = await run(["sofle", "both"], t.place);
        const text = stopped.err.join("\n");
        assert.equal(stopped.exitCode, 2, `${label}: exit code 2`);
        assert.deepEqual(stopped.out, [], `${label}: nothing on stdout`);
        assert.ok(text.includes("no drive that starts with NICENANO appeared"), `${label}: the message keeps the stop: ${text}`);
        assert.ok(text.includes(noteRightNotFlashed), `${label}: the message holds the note of the right half: ${text}`);
        assert.equal(
          readFileSync(logPath, "utf8"),
          (before ?? logHeader) + stopLeftRow(build),
          `${label}: the log holds the old text and the row of the left half`,
        );
        const command = text.split("\n").at(-1) ?? "";
        assert.equal(command, "./scripts/flash.ts sofle right --firmware 2026-10-09-8b50040", `${label}: the last line of the message is the command`);

        // The command finishes the work while the right half stands on the drive.
        const right = simulateHalf(join(t.volumes, DRIVE_PREFIX), { openAfterMs: 5, closes: true });
        try {
          const finished = await run(command.replace("./scripts/flash.ts ", "").split(" "), t.place);
          assert.equal(finished.exitCode, 0, `${label}: the command exits 0: ${finished.err.join("\n")}`);
          assert.ok(right.received()?.bytes.equals(build.bytes.sofle_right), `${label}: the right half got the right file of the same build`);
          assert.equal(
            readFileSync(logPath, "utf8"),
            (before ?? logHeader) + stopLeftRow(build) + stopRightRow(build),
            `${label}: the log holds the left row and the right row of the same build, in that order`,
          );
        } finally {
          right.stop();
        }
      } finally {
        halves.stop();
      }
    });
  }

  // (b) The right drive does not close.
  await withRoot(async (t) => {
    const build = writeFakeBuild(t.firmwareRoot, "2026-10-09-8b50040");
    pointLatest(t.firmwareRoot, build.name);
    const logPath = join(t.firmwareRoot, FLASH_LOG_FILE);
    const halves = simulateBoth(t, { rightCloses: false });
    try {
      const stopped = await run(["sofle", "both"], t.place);
      const text = stopped.err.join("\n");
      assert.equal(stopped.exitCode, 2, "the right drive does not close: exit code 2");
      assert.ok(text.includes("did not close"), `the right drive does not close: the message keeps the stop: ${text}`);
      assert.ok(text.includes(noteRightNotFlashed), `the right drive does not close: the message holds the note: ${text}`);
      assert.equal(readFileSync(logPath, "utf8"), logHeader + stopLeftRow(build), "the right drive does not close: the log holds the left row only");
    } finally {
      halves.stop();
    }
  });

  // (c) The copy to the right drive fails. A directory stands where the right file must go.
  await withRoot(async (t) => {
    const build = writeFakeBuild(t.firmwareRoot, "2026-10-09-8b50040");
    pointLatest(t.firmwareRoot, build.name);
    const logPath = join(t.firmwareRoot, FLASH_LOG_FILE);
    const drive = join(t.volumes, DRIVE_PREFIX);
    // No simulated right half: its poller would read the directory as a file and crash.
    const timers: NodeJS.Timeout[] = [];
    const halves = simulateBoth(t, {
      startRight: false,
      onLeftClose: () => {
        const timer = setTimeout(() => {
          mkdirSync(join(drive, "sofle_right.uf2"), { recursive: true });
          writeFileSync(join(drive, UF2_INFO_FILE), "UF2 Bootloader\n");
        }, 100);
        timer.unref();
        timers.push(timer);
      },
    });
    try {
      const stopped = await run(["sofle", "both"], t.place);
      const text = stopped.err.join("\n");
      assert.equal(stopped.exitCode, 2, "the copy to the right drive fails: exit code 2");
      assert.ok(/the copy to .* failed/.test(text), `the copy to the right drive fails: the message keeps the stop: ${text}`);
      assert.ok(
        text.includes(
          "The left half runs 2026-10-09-8b50040 now. If the tests of the right half fail, flash the right half again:\n./scripts/flash.ts sofle right --firmware 2026-10-09-8b50040",
        ),
        `the copy to the right drive fails: the message holds the note: ${text}`,
      );
      assert.equal(readFileSync(logPath, "utf8"), logHeader + stopLeftRow(build), "the copy to the right drive fails: the log holds the left row only");
    } finally {
      for (const timer of timers) clearTimeout(timer);
      halves.stop();
    }
  });

  // (d) The row of the right half cannot be written. Both halves run the build.
  await withRoot(async (t) => {
    const build = writeFakeBuild(t.firmwareRoot, "2026-10-09-8b50040");
    pointLatest(t.firmwareRoot, build.name);
    const logPath = join(t.firmwareRoot, FLASH_LOG_FILE);
    const halves = simulateBoth(t, {
      onRightClose: () => {
        rmSync(logPath, { force: true });
        mkdirSync(logPath);
      },
    });
    try {
      const stopped = await run(["sofle", "both"], t.place);
      const text = stopped.err.join("\n");
      assert.equal(stopped.exitCode, 2, "the row of the right half fails: exit code 2");
      assert.ok(text.includes("the half took sofle_right.uf2"), `the row of the right half fails: the message keeps the stop: ${text}`);
      assert.ok(
        text.includes("./scripts/flash.ts sofle right --already-flashed --firmware 2026-10-09-8b50040 --flashed-at 2026-10-09T20:15:03Z"),
        `the row of the right half fails: the message keeps the command of the row: ${text}`,
      );
      assert.ok(text.endsWith("\nBoth halves run 2026-10-09-8b50040 now."), `the row of the right half fails: the message ends with the note: ${text}`);
      assert.ok(!text.includes("To finish the work"), `the row of the right half fails: no flash is left to do: ${text}`);
    } finally {
      halves.stop();
    }
  });

  // (e) The left drive never opens. No half changed, thus the message has no note.
  await withRoot(async (t) => {
    const build = writeFakeBuild(t.firmwareRoot, "2026-10-09-8b50040");
    pointLatest(t.firmwareRoot, build.name);
    const logPath = join(t.firmwareRoot, FLASH_LOG_FILE);
    const stopped = await run(["sofle", "both"], t.place);
    assert.equal(stopped.exitCode, 2, "the left drive never opens: exit code 2");
    assert.deepEqual(
      stopped.err,
      [`no drive that starts with NICENANO appeared in ${t.volumes}. Put the half in the bootloader and try again.`],
      "the left drive never opens: the message has no note",
    );
    assert.equal(existsSync(logPath), false, "the left drive never opens: the log stays absent");
    assert.ok(!t.events.includes("disconnect the left half, connect the right half, and double-tap its reset button."), "the left drive never opens: no swap line");
  });

  // (f) The row of the left half cannot be written. The left half runs the build.
  await withRoot(async (t) => {
    const build = writeFakeBuild(t.firmwareRoot, "2026-10-09-8b50040");
    pointLatest(t.firmwareRoot, build.name);
    const logPath = join(t.firmwareRoot, FLASH_LOG_FILE);
    const halves = simulateHalf(join(t.volumes, DRIVE_PREFIX), {
      openAfterMs: 5,
      closes: true,
      onClose: () => {
        rmSync(logPath, { force: true });
        mkdirSync(logPath);
      },
    });
    try {
      const stopped = await run(["sofle", "both"], t.place);
      const text = stopped.err.join("\n");
      assert.equal(stopped.exitCode, 2, "the row of the left half fails: exit code 2");
      assert.ok(
        text.includes("./scripts/flash.ts sofle left --already-flashed --firmware 2026-10-09-8b50040 --flashed-at 2026-10-09T20:15:03Z"),
        `the row of the left half fails: the message keeps the command of the row: ${text}`,
      );
      assert.ok(text.includes(noteRightNotFlashed), `the row of the left half fails: the message holds the note: ${text}`);
      assert.ok(!t.events.includes("disconnect the left half, connect the right half, and double-tap its reset button."), "the row of the left half fails: no swap line");
      assert.ok(
        !t.events.some((line) => line.includes("NICENANO drive of the right half")),
        "the row of the left half fails: the tool does not wait for the right half",
      );
    } finally {
      halves.stop();
    }
  });

  // (g) The copy to the left drive fails. The left half can run a broken file.
  await withRoot(async (t) => {
    const build = writeFakeBuild(t.firmwareRoot, "2026-10-09-8b50040");
    pointLatest(t.firmwareRoot, build.name);
    const logPath = join(t.firmwareRoot, FLASH_LOG_FILE);
    const drive = join(t.volumes, DRIVE_PREFIX);
    // A directory stands where the left file must go. No simulated half: its poller would crash on it.
    mkdirSync(join(drive, "sofle_left.uf2"), { recursive: true });
    writeFileSync(join(drive, UF2_INFO_FILE), "UF2 Bootloader\n");
    const stopped = await run(["sofle", "both"], t.place);
    const text = stopped.err.join("\n");
    assert.equal(stopped.exitCode, 2, "the copy to the left drive fails: exit code 2");
    assert.ok(/the copy to .* failed/.test(text), `the copy to the left drive fails: the message keeps the stop: ${text}`);
    assert.ok(
      text.includes(
        "The right half does not run 2026-10-09-8b50040. When the left half runs 2026-10-09-8b50040, flash the right half:\n./scripts/flash.ts sofle right --firmware 2026-10-09-8b50040",
      ),
      `the copy to the left drive fails: the message holds the note: ${text}`,
    );
    assert.equal(existsSync(logPath), false, "the copy to the left drive fails: the log stays absent");
    assert.ok(!t.events.includes("disconnect the left half, connect the right half, and double-tap its reset button."), "the copy to the left drive fails: no swap line");
  });

  // --- flash: two NICENANO entries stop the tool at once ------------------------
  await withRoot(async (t) => {
    const build = writeFakeBuild(t.firmwareRoot, "2026-10-09-8b50040");
    pointLatest(t.firmwareRoot, build.name);
    const second = `${DRIVE_PREFIX} 1`;
    for (const name of [DRIVE_PREFIX, second]) {
      mkdirSync(join(t.volumes, name));
      writeFileSync(join(t.volumes, name, UF2_INFO_FILE), "UF2 Bootloader\n");
    }
    const slow: Place = { ...t.place, openTimeoutMs: 5_000, closeTimeoutMs: 5_000 };
    const took = await assertStopKeepsLog({ ...t, place: slow }, {
      command: { kind: "flash", keyboard: SOFLE, half: "right", image: "sofle_right", firmware: null },
      message: /NICENANO.*NICENANO 1.*one half at a time/s,
      half: null,
      beforeCopy: true,
      oneRowLog,
      label: "two NICENANO entries",
    });
    assert.ok(took < 1_000, `two NICENANO entries stop the tool at once, not at the end of the bound (took ${took} ms)`);
  });

  // --- flash: a drive that does not open in the bounded time stops the tool -----
  await withRoot(async (t) => {
    const build = writeFakeBuild(t.firmwareRoot, "2026-10-09-8b50040");
    pointLatest(t.firmwareRoot, build.name);
    const command: FlashCommand = { kind: "flash", keyboard: SOFLE, half: "right", image: "sofle_right", firmware: null };
    await assertStopKeepsLog(t, {
      command,
      message: /no drive that starts with NICENANO appeared/,
      half: null,
      beforeCopy: true,
      oneRowLog,
      label: "no NICENANO entry",
    });

    // A stale mount point: the directory stays, and INFO_UF2.TXT is not in it.
    mkdirSync(join(t.volumes, DRIVE_PREFIX));
    await assertStopKeepsLog(t, {
      command,
      message: /NICENANO has no INFO_UF2\.TXT/,
      half: null,
      beforeCopy: true,
      oneRowLog,
      label: "a NICENANO directory with no INFO_UF2.TXT",
    });
  });

  // --- flash: a drive that does not close stops the tool ------------------------
  await withRoot(async (t) => {
    const build = writeFakeBuild(t.firmwareRoot, "2026-10-09-8b50040");
    pointLatest(t.firmwareRoot, build.name);
    await assertStopKeepsLog(t, {
      command: { kind: "flash", keyboard: SOFLE, half: "right", image: "sofle_right", firmware: null },
      message: /did not close.*did not take the file/s,
      half: { openAfterMs: 5, closes: false },
      beforeCopy: false,
      oneRowLog,
      label: "a drive that does not close",
    });
  });

  // --- flash: a copy that fails, and a drive that closes after the error ---------
  // The bootloader closes its drive after it gets the last block. On macOS 27,
  // the write can then give EIO, because the half restarts before macOS writes
  // the size of the file. The message gives the --already-flashed command.
  for (const [half, image, resetWords] of [
    ["right", "sofle_right", []],
    ["left", SETTINGS_RESET, [SETTINGS_RESET_OPTION]],
  ] as const) {
    await withRoot(async (t) => {
      const build = writeFakeBuild(t.firmwareRoot, "2026-10-09-8b50040");
      pointLatest(t.firmwareRoot, build.name);
      const logPath = join(t.firmwareRoot, FLASH_LOG_FILE);
      const drive = join(t.volumes, DRIVE_PREFIX);
      // A directory stands where the file must go, thus the write throws.
      mkdirSync(join(drive, `${image}.uf2`), { recursive: true });
      writeFileSync(join(drive, UF2_INFO_FILE), "UF2 Bootloader\n");
      const failedLine = `the copy to ${drive} failed: `;
      const label = `a copy of ${image}.uf2 to the ${half} half that fails, and a drive that closes after the error`;
      // The half restarts: its drive closes when the tool starts to wait for the close.
      const place: Place = {
        ...t.place,
        say: (line) => {
          t.events.push(line);
          if (line.startsWith(failedLine)) rmSync(drive, { recursive: true, force: true });
        },
      };
      const stopped = await run([SOFLE, half, ...resetWords], place);
      const text = stopped.err.join("\n");
      assert.equal(stopped.exitCode, 2, `${label}: exit code 2`);
      assert.ok(
        t.events.some((line) => line.startsWith(failedLine) && line.endsWith(". Waiting up to 0.5 s for the drive to close.")),
        `${label}: the tool says that it waits for the drive to close: ${t.events.join(" | ")}`,
      );
      assert.ok(text.startsWith(failedLine), `${label}: the message gives the error of the write: ${text}`);
      assert.ok(
        text.includes(
          "The drive closed after the error. The bootloader closes its drive after it gets the last block of the file. Thus, if the cable stayed connected and nobody pressed the reset button, the half got every block.",
        ),
        `${label}: the message tells that the half got every block: ${text}`,
      );
      assert.ok(
        text.includes(
          `Run the tests of the half. If they pass, run this command to add the row:\n./scripts/flash.ts sofle ${half}${resetWords.map((word) => ` ${word}`).join("")} --already-flashed --firmware 2026-10-09-8b50040 --flashed-at 2026-10-09T20:15:03Z`,
        ),
        `${label}: the message gives the --already-flashed command: ${text}`,
      );
      assert.equal(existsSync(logPath), false, `${label}: the log stays absent`);
    });
  }

  // --- flash: a copy that fails, and a drive that stays open: the message gives the flash command again
  await withRoot(async (t) => {
    const build = writeFakeBuild(t.firmwareRoot, "2026-10-09-8b50040");
    pointLatest(t.firmwareRoot, build.name);
    // The drive is open, but a directory stands where the file must go, thus the write throws.
    const drive = join(t.volumes, DRIVE_PREFIX);
    mkdirSync(join(drive, "sofle_right.uf2"), { recursive: true });
    writeFileSync(join(drive, UF2_INFO_FILE), "UF2 Bootloader\n");
    await assertStopKeepsLog(t, {
      command: { kind: "flash", keyboard: SOFLE, half: "right", image: "sofle_right", firmware: null },
      message:
        /copy to .* failed: .*The drive did not close in 0\.5 s after the error, thus the bootloader did not get every block of the file\. .*Run this command to copy the file again:\n\.\/scripts\/flash\.ts sofle right --firmware 2026-10-09-8b50040/s,
      half: null,
      beforeCopy: false,
      oneRowLog,
      label: "a copy that fails, and a drive that stays open",
    });
  });

  // --- flash: a log that the script cannot write stops the flash before the copy ---
  const READ_ONLY_DIRECTORY = `${TEST_FIRMWARE_DIR}/ is read-only`;
  for (const state of [
    `no log, and ${READ_ONLY_DIRECTORY}`,
    "a log that is read-only",
    `a writable log, and ${READ_ONLY_DIRECTORY}`,
  ] as const) {
    await withRoot(async (t) => {
      const build = writeFakeBuild(t.firmwareRoot, "2026-10-09-8b50040");
      pointLatest(t.firmwareRoot, build.name);
      const logPath = join(t.firmwareRoot, FLASH_LOG_FILE);
      const drive = join(t.volumes, DRIVE_PREFIX);
      const noLog = state.startsWith("no log");
      const readOnlyDirectory = noLog || state.endsWith(READ_ONLY_DIRECTORY);
      if (!noLog) writeFileSync(logPath, oneRowLog);
      const readOnlyPath = readOnlyDirectory ? t.firmwareRoot : logPath;
      const half = simulateHalf(drive, { openAfterMs: 5, closes: true });
      try {
        chmodSync(readOnlyPath, readOnlyDirectory ? 0o555 : 0o444);
        assert.throws(
          () => accessSync(readOnlyPath, constants.W_OK),
          `${state}: the mode took effect (file modes bind only for a user that is not root)`,
        );
        await assert.rejects(
          flash({ kind: "flash", keyboard: SOFLE, half: "right", image: "sofle_right", firmware: null }, t.place),
          (error: unknown) => error instanceof Error && /cannot write/.test(error.message) && error.message.includes(readOnlyPath),
          `${state}: the flash stops and the message names the path that is not writable`,
        );
        assert.equal(half.received(), null, `${state}: the half received no file`);
        assert.ok(
          !existsSync(drive) || readdirSync(drive).every((name) => !name.endsWith(".uf2")),
          `${state}: no .uf2 file reached the drive`,
        );
        if (noLog) assert.ok(!existsSync(logPath), `${state}: no log appeared`);
        else assert.equal(readFileSync(logPath, "utf8"), oneRowLog, `${state}: the log keeps its bytes`);
      } finally {
        half.stop();
        rmSync(drive, { recursive: true, force: true });
        chmodSync(t.firmwareRoot, 0o755);
        if (!noLog) chmodSync(logPath, 0o644);
      }
    });
  }

  // --- flash: a write that fails after the drive closed gives the row and the command ---
  for (const flashCase of [
    { half: "right", args: ["sofle", "right"], image: "sofle_right", flag: "", withLog: true },
    { half: "left", args: ["sofle", "left", "--settings-reset"], image: "settings_reset", flag: " --settings-reset", withLog: false },
  ] as const) {
    await withRoot(async (t) => {
      const build = writeFakeBuild(t.firmwareRoot, "2026-10-09-8b50040");
      pointLatest(t.firmwareRoot, build.name);
      const logPath = join(t.firmwareRoot, FLASH_LOG_FILE);
      const before = flashCase.withLog ? oneRowLog : null;
      if (before !== null) writeFileSync(logPath, before);
      const label = `${flashCase.half} half, ${flashCase.image}`;
      const half = simulateHalf(join(t.volumes, DRIVE_PREFIX), {
        openAfterMs: 5,
        closes: true,
        // A directory stands at the log path, thus the write of the row fails for every user.
        onClose: () => {
          rmSync(logPath, { force: true });
          mkdirSync(logPath);
        },
      });
      try {
        const stopped = await run(flashCase.args, t.place);
        const text = stopped.err.join("\n");
        assert.equal(stopped.exitCode, 2, `${label}: exit code 2`);
        assert.deepEqual(stopped.out, [], `${label}: nothing on stdout`);
        assert.deepEqual(
          readdirSync(t.firmwareRoot).filter((name) => name.startsWith(".flash-log.md.")),
          [],
          `${label}: the failed write leaves no temporary file in firmware/`,
        );
        const got = half.received();
        assert.ok(got !== null && got.name === `${flashCase.image}.uf2`, `${label}: the half received the file`);
        assert.ok(got.bytes.equals(build.bytes[flashCase.image]), `${label}: the half received the bytes of the build`);
        assert.ok(text.includes(`${flashCase.image}.uf2`), `${label}: the message says that the half took the file: ${text}`);
        const rowText = `| ${TEST_NOW} | ${flashCase.half} | \`${flashCase.image}\` | \`2026-10-09-8b50040\` | \`${COMMIT_A}\` | \`${shaOf(build.bytes[flashCase.image])}\` | by hand |`;
        assert.ok(text.includes(rowText), `${label}: the message holds the row: ${text}`);
        const command = `./scripts/flash.ts sofle ${flashCase.half}${flashCase.flag} --already-flashed --firmware 2026-10-09-8b50040 --flashed-at ${TEST_NOW}`;
        assert.ok(text.includes(command), `${label}: the message holds the command: ${text}`);

        // The named command must work after the person corrects the cause.
        rmSync(logPath, { recursive: true, force: true });
        if (before !== null) writeFileSync(logPath, before);
        const fixed = await run(command.replace("./scripts/flash.ts ", "").split(" "), t.place);
        assert.equal(fixed.exitCode, 0, `${label}: the named command exits 0: ${fixed.err.join("\n")}`);
        const last = parseFlashLog(SOFLE, readFileSync(logPath, "utf8")).at(-1);
        assert.deepEqual(
          last,
          {
            time: TEST_NOW,
            half: flashCase.half,
            image: flashCase.image,
            directory: "2026-10-09-8b50040",
            commit: COMMIT_A,
            sha256: shaOf(build.bytes[flashCase.image]),
            source: "by hand",
          },
          `${label}: the named command adds the row of the flash, marked by hand`,
        );
        assert.equal(
          readFileSync(logPath, "utf8").split("\n").filter((line) => line !== "").at(-1),
          rowText,
          `${label}: the row that the message gives is the row that the command adds`,
        );
      } finally {
        half.stop();
      }
    });
  }

  // --- flash: a write that fails part way keeps the log as it was ---------------
  // A real partial write: a child process runs the tool under a file-size limit
  // of 4 blocks (at most 4 KiB). The log is larger, thus a write of the whole log
  // fails with EFBIG after some bytes. The copy of the small firmware file fits.
  await withRoot(async (t) => {
    const build = writeFakeBuild(t.firmwareRoot, "2026-10-09-8b50040");
    pointLatest(t.firmwareRoot, build.name);
    const logPath = join(t.firmwareRoot, FLASH_LOG_FILE);
    const bigRows: FlashRow[] = [];
    for (let index = 0; index < 120; index += 1) {
      bigRows.push({
        time: new Date(Date.parse("2026-09-01T00:00:00Z") + index * 60_000).toISOString().replace(".000Z", "Z"),
        half: "left",
        image: "sofle_left",
        directory: "2026-09-01-aaaaaaa",
        commit: COMMIT_A,
        sha256: shaOf(Buffer.from(`row ${index}`)),
        source: "tool",
      });
    }
    writeFileSync(logPath, logHeader + rowsText(bigRows));
    const before = readFileSync(logPath);
    assert.ok(before.length >= 16 * 1024, `the log is at least 16 KiB: ${before.length}`);
    const namesBefore = readdirSync(t.firmwareRoot).sort();
    const drive = join(t.volumes, DRIVE_PREFIX);
    mkdirSync(drive, { recursive: true });
    writeFileSync(join(drive, UF2_INFO_FILE), "UF2 Bootloader\n");
    const probeFile = join(t.root, "probe.ts");
    writeFileSync(
      probeFile,
      [
        `import { existsSync, rmSync } from "node:fs";`,
        `import { join } from "node:path";`,
        `import { run } from ${JSON.stringify(fileURLToPath(import.meta.url))};`,
        `const drive = ${JSON.stringify(drive)};`,
        `const place = {`,
        `  firmwareRoot: ${JSON.stringify(t.place.firmwareRoot)},`,
        `  cwd: ${JSON.stringify(t.root)},`,
        `  volumes: ${JSON.stringify(t.volumes)},`,
        `  openTimeoutMs: ${TEST_TIMEOUT_MS},`,
        `  closeTimeoutMs: ${TEST_TIMEOUT_MS},`,
        `  readTimeoutMs: ${TEST_TIMEOUT_MS},`,
        `  pollMs: ${TEST_POLL_MS},`,
        `  tickMs: ${TEST_TICK_MS},`,
        `  say: () => {},`,
        `  now: () => ${JSON.stringify(TEST_NOW)},`,
        `  westAt: () => null,`,
        `  otherCheckouts: () => [],`,
        `};`,
        `const closer = setInterval(() => {`,
        `  if (existsSync(join(drive, "sofle_right.uf2"))) rmSync(drive, { recursive: true, force: true });`,
        `}, 5);`,
        `run(["sofle", "right"], place).then((result) => {`,
        `  clearInterval(closer);`,
        `  console.log(JSON.stringify(result));`,
        `});`,
        ``,
      ].join("\n"),
    );
    const done = spawnSync(
      "/bin/sh",
      ["-c", 'ulimit -f 4 && exec "$@"', "sh", process.execPath, ...process.execArgv, probeFile],
      { encoding: "utf8", cwd: t.root, env: { ...process.env, TSX_DISABLE_CACHE: "1" } },
    );
    assert.equal(done.status, 0, `the child exits 0: ${done.stderr}`);
    const result = JSON.parse((done.stdout ?? "").trim().split("\n").at(-1) ?? "") as RunResult;
    const text = result.err.join("\n");
    assert.equal(result.exitCode, 2, `a write that fails part way stops the tool: ${text}`);
    assert.ok(text.includes("the half took sofle_right.uf2"), `the message says that the half took the file: ${text}`);
    assert.ok(text.includes("EFBIG"), `the write failed because of the size limit: ${text}`);
    assert.ok(readFileSync(logPath).equals(before), "the failed write keeps the bytes of the log");
    assert.deepEqual(readdirSync(t.firmwareRoot).sort(), namesBefore, "the failed write leaves no temporary file in firmware/");

    // The named command works in a process with no limit.
    const command = (text.split("\n").at(-1) ?? "").trim().replace("./scripts/flash.ts ", "").split(" ");
    const fixed = await run(command, t.place);
    assert.equal(fixed.exitCode, 0, `the named command exits 0: ${fixed.err.join("\n")}`);
    assert.deepEqual(readdirSync(t.firmwareRoot).sort(), namesBefore, "a successful write leaves no temporary file in firmware/");
    const afterText = readFileSync(logPath, "utf8");
    assert.ok(afterText.startsWith(before.toString("utf8")), "the new log holds the old bytes first");
    assert.equal(afterText.slice(before.length).split("\n").filter((line) => line !== "").length, 1, "the named command adds exactly one row");
    const last = parseFlashLog(SOFLE, afterText).at(-1);
    assert.ok(last !== undefined, "the new log has a last row");
    assert.equal(last.half, "right", "the new row is the row of the right half");
    assert.equal(last.image, "sofle_right", "the new row names the image");
    assert.equal(last.directory, "2026-10-09-8b50040", "the new row names the build");
    assert.equal(last.commit, COMMIT_A, "the new row holds the commit of the build");
    assert.equal(last.sha256, shaOf(build.bytes.sofle_right), "the new row holds the SHA-256 of the right file");
    assert.equal(last.time, TEST_NOW, "the new row holds the time of the flash");
    const messageRow = text.split("\n").find((line) => line.startsWith(`| ${TEST_NOW} | right |`));
    assert.ok(messageRow !== undefined, `the message holds the row: ${text}`);
    assert.equal(
      afterText.split("\n").filter((line) => line !== "").at(-1),
      messageRow,
      "the row that the message gives is the row that the command adds",
    );
  });

  // --- flash: the record keeps the mode of the log, because the write replaces the file
  await withRoot(async (t) => {
    const build = writeFakeBuild(t.firmwareRoot, "2026-10-09-8b50040");
    pointLatest(t.firmwareRoot, build.name);
    const logPath = join(t.firmwareRoot, FLASH_LOG_FILE);
    writeFileSync(logPath, oneRowLog);
    chmodSync(logPath, 0o600);
    const later = { ...t.place, now: () => "2026-10-09T20:30:00Z" };
    const done = await run(["sofle", "right", "--already-flashed"], later);
    assert.equal(done.exitCode, 0, `the record exits 0: ${done.err.join("\n")}`);
    assert.equal(statSync(logPath).mode & 0o777, 0o600, "the log keeps its mode after the record");
  });

  // --- flash: a file that changes during the wait for the drive ----------------
  await withRoot(async (t) => {
    const build = writeFakeBuild(t.firmwareRoot, "2026-10-09-8b50040");
    pointLatest(t.firmwareRoot, build.name);
    const half = simulateHalf(join(t.volumes, DRIVE_PREFIX), { openAfterMs: 60, closes: true });
    try {
      const running = flash({ kind: "flash", keyboard: SOFLE, half: "right", image: "sofle_right", firmware: null }, t.place);
      // The check runs before the first await of flash, and the copy runs after it.
      // Thus this change comes after the check and before the copy, on any machine.
      writeFileSync(join(build.dir, "sofle_right.uf2"), Buffer.from("a different firmware that the check never saw"));
      const row = await running;
      const got = half.received();
      assert.ok(got !== null, "a file arrived on the drive");
      assert.ok(got.bytes.equals(build.bytes.sofle_right), "the drive gets the bytes that the check read, not the changed file");
      assert.equal(row.sha256, shaOf(got.bytes), "the row holds the SHA-256 of the bytes that arrived on the drive");
    } finally {
      half.stop();
    }
  });

  // --- flash: a build with no manifest -----------------------------------------
  await withRoot(async (t) => {
    const build = writeNoManifestBuild(t.firmwareRoot, "6ff5669");
    const half = simulateHalf(join(t.volumes, DRIVE_PREFIX), { openAfterMs: 5, closes: true });
    try {
      const row = await flash({ kind: "flash", keyboard: SOFLE, half: "right", image: "sofle_right", firmware: "6ff5669" }, t.place);
      assert.deepEqual(
        row,
        {
          time: TEST_NOW,
          half: "right",
          image: "sofle_right",
          directory: "6ff5669",
          commit: "no manifest",
          sha256: shaOf(build.bytes.sofle_right),
          source: "tool",
        },
        "a build with no manifest records the text no manifest and the SHA-256 of the file",
      );
      const got = half.received();
      assert.ok(got !== null, "a file arrived on the drive");
      assert.equal(got.name, "sofle_right.uf2", "the drive gets the file under the name of the image");
      assert.ok(got.bytes.equals(build.bytes.sofle_right), "the drive gets the bytes of the right file of the build");
    } finally {
      half.stop();
    }
  });

  // --- flash: the vendor file names hold spaces --------------------------------
  await withRoot(async (t) => {
    const build = writeNoManifestBuild(t.firmwareRoot, "2d3502e-vendor", {
      ...NO_MANIFEST_FILE_NAMES,
      sofle_left: "sofle_left nice_view_adapter nice_view-nice_nano_v2-zmk.uf2",
    });
    const half = simulateHalf(join(t.volumes, DRIVE_PREFIX), { openAfterMs: 5, closes: true });
    try {
      const row = await flash({ kind: "flash", keyboard: SOFLE, half: "left", image: "sofle_left", firmware: "2d3502e-vendor" }, t.place);
      assert.equal(row.directory, "2d3502e-vendor", "the row names the vendor build");
      assert.equal(row.commit, "no manifest", "the vendor build has no manifest");
      assert.equal(row.sha256, shaOf(build.bytes.sofle_left), "the row holds the SHA-256 of the left vendor file");
      const got = half.received();
      assert.ok(got !== null, "a file arrived on the drive");
      assert.equal(got.name, "sofle_left.uf2", "the drive gets the file under the name of the image");
      assert.ok(got.bytes.equals(build.bytes.sofle_left), "the drive gets the bytes of the left file with spaces in its name");
    } finally {
      half.stop();
    }
  });

  // --- flash: a build with no manifest needs exactly one file for the image -----
  await withRoot(async (t) => {
    const command: FlashCommand = { kind: "flash", keyboard: SOFLE, half: "right", image: "sofle_right", firmware: "6ff5669" };
    const build = writeNoManifestBuild(t.firmwareRoot, "6ff5669");
    rmSync(join(build.dir, NO_MANIFEST_FILE_NAMES.sofle_right));
    await assertStopKeepsLog(t, {
      command,
      message: /no file for sofle_right/,
      half: { openAfterMs: 5, closes: true },
      beforeCopy: true,
      oneRowLog,
      label: "a build with no file for the image",
    });

    writeFileSync(join(build.dir, "sofle_right-a.uf2"), "first");
    writeFileSync(join(build.dir, "sofle_right-b.uf2"), "second");
    await assertStopKeepsLog(t, {
      command,
      message: /2 files for sofle_right.*sofle_right-a\.uf2.*sofle_right-b\.uf2/s,
      half: { openAfterMs: 5, closes: true },
      beforeCopy: true,
      oneRowLog,
      label: "a build with two files for the image",
    });
  });

  // --- already-flashed: the same file choice, no drive, a row by hand ---------
  await withRoot(async (t) => {
    const build = writeFakeBuild(t.firmwareRoot, "2026-10-09-8b50040");
    pointLatest(t.firmwareRoot, build.name);
    const logPath = join(t.firmwareRoot, FLASH_LOG_FILE);
    const row = recordFlash(
      { kind: "already-flashed", keyboard: SOFLE, half: "right", image: "sofle_right", firmware: null, flashedAt: null },
      t.place,
    );
    const expected: FlashRow = {
      time: TEST_NOW,
      half: "right",
      image: "sofle_right",
      directory: "2026-10-09-8b50040",
      commit: COMMIT_A,
      sha256: shaOf(build.bytes.sofle_right),
      source: "by hand",
    };
    assert.deepEqual(row, expected, "a record gives a row with the source by hand and the time now");
    assert.equal(
      readFileSync(logPath, "utf8"),
      `${logHeader}${renderRow(expected)}\n`,
      "a record adds one row to a new log",
    );
    assert.deepEqual(readdirSync(t.volumes), [], "a record writes nothing to the volumes directory");

    const done = await run(["sofle", "left", "--already-flashed"], t.place);
    assert.equal(done.exitCode, 0, "run exits 0 for a record");
    assert.deepEqual(done.err, [], "a record prints nothing to standard error");
    const out = done.out.join("\n");
    assert.ok(out.includes("left"), "the summary of a record names the half");
    assert.ok(out.includes("2026-10-09-8b50040"), "the summary of a record names the directory");
    assert.ok(out.includes(shaOf(build.bytes.sofle_left)), "the summary of a record shows the SHA-256");
    assert.deepEqual(readdirSync(t.volumes), [], "run copies nothing for a record");
    const rows = parseFlashLog(SOFLE, readFileSync(logPath, "utf8"));
    assert.equal(rows.length, 2, "the second record adds a second row");
    assert.equal(rows[1].source, "by hand", "the second row has the source by hand");
  });

  // --- already-flashed: --flashed-at gives the time of the row ------------------
  await withRoot(async (t) => {
    const build = writeFakeBuild(t.firmwareRoot, "2026-10-09-8b50040");
    pointLatest(t.firmwareRoot, build.name);
    const at = (flashedAt: string): AlreadyFlashedCommand => ({
      kind: "already-flashed",
      keyboard: SOFLE,
      half: "right",
      image: "sofle_right",
      firmware: null,
      flashedAt,
    });
    assert.equal(recordFlash(at("2026-10-09"), t.place).time, "2026-10-09", "a date is recorded as a date");
    assert.equal(
      recordFlash(at("2026-10-09T12:00:00Z"), t.place).time,
      "2026-10-09T12:00:00Z",
      "a full time is recorded as a full time",
    );
    const times = parseFlashLog(SOFLE, readFileSync(join(t.firmwareRoot, FLASH_LOG_FILE), "utf8")).map((row) => row.time);
    assert.deepEqual(times, ["2026-10-09", "2026-10-09T12:00:00Z"], "the log holds the given times");
  });

  // --- already-flashed: the new row follows the last row for each count of newlines at the end of the log ---
  await withRoot(async (t) => {
    const build = writeFakeBuild(t.firmwareRoot, "2026-10-09-8b50040");
    pointLatest(t.firmwareRoot, build.name);
    const logPath = join(t.firmwareRoot, FLASH_LOG_FILE);
    for (const tail of ["", "\n", "\n\n", "\n\n\n"]) {
      const label = `a log that ends in ${JSON.stringify(tail)}`;
      writeFileSync(logPath, `${logHeader}${renderRow(rowHand)}${tail}`);
      const added = recordFlash(
        { kind: "already-flashed", keyboard: SOFLE, half: "right", image: "sofle_right", firmware: null, flashedAt: null },
        t.place,
      );
      assert.deepEqual(
        parseFlashLog(SOFLE, readFileSync(logPath, "utf8")),
        [rowHand, added],
        `the log still parses after a record: ${label}`,
      );
      assert.equal(
        readFileSync(logPath, "utf8"),
        `${logHeader}${renderRow(rowHand)}\n${renderRow(added)}\n`,
        `the new row follows the last row with no empty line between: ${label}`,
      );
      assert.doesNotThrow(() => status(SOFLE, t.place), `status reads the log after a record: ${label}`);
    }
  });

  // --- already-flashed: a time later than now stops the tool --------------------
  await withRoot(async (t) => {
    const build = writeFakeBuild(t.firmwareRoot, "2026-10-09-8b50040");
    pointLatest(t.firmwareRoot, build.name);
    for (const flashedAt of ["2026-10-10", "2026-10-09T20:15:04Z"]) {
      await assertStopKeepsLog(t, {
        command: { kind: "already-flashed", keyboard: SOFLE, half: "right", image: "sofle_right", firmware: null, flashedAt },
        message: new RegExp(`${flashedAt}.*later than now`, "s"),
        half: null,
        beforeCopy: true,
        oneRowLog,
        label: `--flashed-at ${flashedAt}, a time later than now`,
      });
    }
  });

  // --- already-flashed: a time earlier than the last row of the same half stops ---
  await withRoot(async (t) => {
    const build = writeFakeBuild(t.firmwareRoot, "2026-10-09-8b50040");
    pointLatest(t.firmwareRoot, build.name);
    const logPath = join(t.firmwareRoot, FLASH_LOG_FILE);
    const lastLeft: FlashRow = { ...rowHand, time: "2026-10-09T20:00:00Z", source: "tool" };
    const seeded = logHeader + rowsText([lastLeft]);
    writeFileSync(logPath, seeded);
    const record = (half: Half, flashedAt: string): AlreadyFlashedCommand => ({
      kind: "already-flashed",
      keyboard: SOFLE,
      half,
      image: half === "left" ? "sofle_left" : "sofle_right",
      firmware: null,
      flashedAt,
    });
    for (const flashedAt of ["2026-10-08", "2026-10-09T19:00:00Z"]) {
      assert.throws(
        () => recordFlash(record("left", flashedAt), t.place),
        new RegExp(`${flashedAt}.*earlier than the last row of the left half`, "s"),
        `left --flashed-at ${flashedAt} is earlier than the last left row`,
      );
      assert.equal(readFileSync(logPath, "utf8"), seeded, `the stop for ${flashedAt} keeps the log`);
    }
    assert.equal(
      recordFlash(record("left", "2026-10-09"), t.place).time,
      "2026-10-09",
      "an equal date is legal when one time is a date only",
    );
    assert.equal(
      recordFlash(record("right", "2026-10-01"), t.place).time,
      "2026-10-01",
      "a row of the other half never blocks",
    );
    assert.equal(parseFlashLog(SOFLE, readFileSync(logPath, "utf8")).length, 3, "the two legal records added two rows");
  });

  // --- already-flashed: no --flashed-at, and the clock is earlier than the last row ---
  await withRoot(async (t) => {
    const build = writeFakeBuild(t.firmwareRoot, "2026-10-09-8b50040");
    pointLatest(t.firmwareRoot, build.name);
    const logPath = join(t.firmwareRoot, FLASH_LOG_FILE);
    const seeded = logHeader + rowsText([{ ...rowTool, half: "right", time: "2026-10-09T21:00:00Z" }]);
    writeFileSync(logPath, seeded);
    assert.throws(
      () => recordFlash({ kind: "already-flashed", keyboard: SOFLE, half: "right", image: "sofle_right", firmware: null, flashedAt: null }, t.place),
      (error: unknown) =>
        error instanceof Error &&
        error.message.startsWith(`the clock time ${TEST_NOW} is earlier than`) &&
        !error.message.includes(FLASHED_AT_OPTION),
      "a record with no --flashed-at names the clock time, and not the option that the person did not type",
    );
    assert.equal(readFileSync(logPath, "utf8"), seeded, "the stop keeps the log");
  });

  // --- already-flashed: a date-only row does not hide the order of the rows ---
  await withRoot(async (t) => {
    const build = writeFakeBuild(t.firmwareRoot, "2026-10-09-8b50040");
    pointLatest(t.firmwareRoot, build.name);
    const logPath = join(t.firmwareRoot, FLASH_LOG_FILE);
    writeFileSync(logPath, logHeader + rowsText([{ ...rowTool, time: "2026-10-09T12:00:00Z" }]));
    const recordRight = (flashedAt: string): AlreadyFlashedCommand => ({
      kind: "already-flashed",
      keyboard: SOFLE,
      half: "right",
      image: "sofle_right",
      firmware: null,
      flashedAt,
    });
    assert.equal(
      recordFlash(recordRight("2026-10-09"), t.place).time,
      "2026-10-09",
      "an equal date is legal after a full time",
    );
    const afterDateOnly = readFileSync(logPath, "utf8");
    assert.throws(
      () => recordFlash(recordRight("2026-10-09T08:00:00Z"), t.place),
      /2026-10-09T08:00:00Z.*earlier than.*2026-10-09T12:00:00Z/s,
      "a time earlier than a row before the date-only row stops",
    );
    assert.equal(readFileSync(logPath, "utf8"), afterDateOnly, "the stop keeps the log");
  });

  // --- already-flashed: a file that does not agree with its manifest stops -----
  await withRoot(async (t) => {
    const build = writeFakeBuild(t.firmwareRoot, "2026-10-09-8b50040");
    pointLatest(t.firmwareRoot, build.name);
    writeFileSync(join(build.dir, "sofle_right.uf2"), Buffer.from("not the bytes of the manifest"));
    await assertStopKeepsLog(t, {
      command: { kind: "already-flashed", keyboard: SOFLE, half: "right", image: "sofle_right", firmware: null, flashedAt: null },
      message: /does not agree with its manifest.*unknown origin/s,
      half: null,
      beforeCopy: true,
      oneRowLog,
      label: "a record of a file that does not agree with its manifest",
    });
  });

  // --- zmkPin -----------------------------------------------------------------
  const realWest = readFileSync(join(repoRoot(), "config", "west.yml"), "utf8");
  const buildWorkflow = readFileSync(join(repoRoot(), ".github", "workflows", "build.yml"), "utf8");
  // Any owner: the pin moved from zmkfirmware/zmk to the fork timmattison/zmk, and the hash is what must agree.
  const workflowPins = [
    ...buildWorkflow.matchAll(/[A-Za-z0-9-]+\/zmk\/\.github\/workflows\/build-user-config\.yml@([0-9a-f]{40})/g),
  ];
  assert.equal(workflowPins.length, 1, "the build workflow names the ZMK pin exactly one time");
  assert.deepEqual(
    zmkPin(realWest),
    { kind: "pin", pin: workflowPins[0]?.[1] },
    "the ZMK pin of config/west.yml agrees with the pin of the build workflow",
  );
  // A made-up pin for the synthetic cases, so that a move of the real pin never touches them.
  const PIN = "abcdef0123456789abcdef0123456789abcdef01";
  const westOf = (projects: readonly string[]): string =>
    ["manifest:", "  remotes:", "    - name: zmkfirmware", "  projects:", ...projects, "  self:", "    path: config", ""].join("\n");
  const driver = ["    - name: zmk_driver_azoteq", "      remote: beekeeb", "      revision: c329f309b7481e5723603550b15f48e24d0c8a6a"];
  const pinCases: ReadonlyArray<readonly [string, string, string | RegExp]> = [
    ["revision stands before name", westOf([`    - revision: ${PIN}`, "      name: zmk", "      remote: zmkfirmware"]), PIN],
    ["a single-quoted revision", westOf(["    - name: zmk", `      revision: '${PIN}'`]), PIN],
    ["a double-quoted revision", westOf(["    - name: zmk", `      revision: "${PIN}"`]), PIN],
    ["a comment after the revision", westOf(["    - name: zmk", `      revision: ${PIN} # the merge of #3110`]), PIN],
    ["a comment line between the keys", westOf(["    - name: zmk", "      # a note", `      revision: ${PIN}`]), PIN],
    ["a comment after the name", westOf(["    - name: zmk # the firmware", `      revision: ${PIN}`]), PIN],
    ["a quoted name", westOf(['    - name: "zmk"', `      revision: ${PIN}`]), PIN],
    ["a project with the name zmk_driver_azoteq beside zmk", westOf([...driver, "    - name: zmk", `      revision: ${PIN}`]), PIN],
    ["an import key after the revision", westOf(["    - name: zmk", `      revision: ${PIN}`, "      import: app/west.yml"]), PIN],
    ["no zmk item", westOf(["    - name: other", `      revision: ${PIN}`]), /no project named zmk/],
    ["a project named zmk_driver_azoteq is not zmk", westOf(driver), /no project named zmk/],
    ["two zmk items", westOf(["    - name: zmk", `      revision: ${PIN}`, "    - name: zmk", `      revision: ${PIN}`]), /more than one/],
    ["a flow-style item", westOf([`    - { name: zmk, revision: ${PIN} }`]), /flow style/],
    ["a flow-style item for another project", westOf(["    - { name: other, revision: abc }", "    - name: zmk", `      revision: ${PIN}`]), /flow style/],
    ["a branch name as the revision", westOf(["    - name: zmk", "      revision: main"]), /not a full commit hash/],
    ["a short hash as the revision", westOf(["    - name: zmk", `      revision: ${PIN.slice(0, 39)}`]), /not a full commit hash/],
    ["an upper-case hash as the revision", westOf(["    - name: zmk", `      revision: ${PIN.toUpperCase()}`]), /not a full commit hash/],
    ["a zmk item with no revision", westOf(["    - name: zmk", "      remote: zmkfirmware"]), /no revision/],
    [
      "the revision of the next item is not the revision of zmk",
      westOf(["    - name: zmk", "      remote: zmkfirmware", "    - name: other", `      revision: ${PIN}`]),
      /no revision/,
    ],
    [
      "a revision key of a nested map is not the revision of zmk",
      westOf(["    - name: zmk", "      extra:", `        revision: ${PIN}`]),
      /no revision/,
    ],
    ["a comment that holds a revision is not a revision", westOf(["    - name: zmk", `      # revision: ${PIN}`]), /no revision/],
    ["a manifest with no projects list", "manifest:\n  remotes:\n    - name: a\n", /projects/],
    ["an empty text", "", /projects/],
  ];
  for (const [label, text, expected] of pinCases) {
    const found = zmkPin(text);
    if (typeof expected === "string") {
      assert.deepEqual(found, { kind: "pin", pin: expected }, `zmkPin: ${label} gives the pin`);
    } else {
      assert.equal(found.kind, "unknown", `zmkPin: ${label} gives unknown`);
      assert.match(found.kind === "unknown" ? found.reason : "", expected, `zmkPin: ${label} gives the reason`);
    }
  }

  // --- status: the last row of each half --------------------------------------
  const statusRow = (half: Half, build: FakeBuild, time: string, overrides: Partial<FlashRow> = {}): FlashRow => {
    const image: FirmwareName = half === "left" ? "sofle_left" : "sofle_right";
    return { time, half, image, directory: build.name, commit: build.commit, sha256: shaOf(build.bytes[image]), source: "tool", ...overrides };
  };
  const writeLog = (t: TestRoot, rows: readonly FlashRow[]): void => {
    writeFileSync(join(t.firmwareRoot, FLASH_LOG_FILE), logHeader + rowsText(rows));
  };
  /** A `Place` whose `westAt` reads a map of commit to text, and counts its calls. */
  const withWest = (t: TestRoot, texts: Readonly<Record<string, string | null>>): { readonly place: Place; readonly calls: string[] } => {
    const calls: string[] = [];
    return {
      calls,
      place: {
        ...t.place,
        westAt: (commit) => {
          calls.push(commit);
          return texts[commit] ?? null;
        },
      },
    };
  };
  await withRoot(async (t) => {
    const old = writeFakeBuild(t.firmwareRoot, "2026-10-01-1111111", "1".repeat(40));
    const build = writeFakeBuild(t.firmwareRoot, "2026-10-09-8b50040");
    pointLatest(t.firmwareRoot, build.name);
    writeLink(t.firmwareRoot, "last-known-good", build.name);
    writeLog(t, [
      statusRow("left", old, "2026-10-01"),
      statusRow("right", old, "2026-10-02T08:00:00Z"),
      statusRow("left", build, "2026-10-09T20:00:00Z"),
      statusRow("right", build, "2026-10-09T20:05:00Z"),
    ]);
    const west = withWest(t, {});
    const report = status(SOFLE, west.place);
    assert.deepEqual(
      report.lines,
      [
        "left   2026-10-09T20:00:00Z  sofle_left  2026-10-09-8b50040  8b50040  tool",
        "right  2026-10-09T20:05:00Z  sofle_right  2026-10-09-8b50040  8b50040  tool",
      ],
      "status shows the last row of each half, left first",
    );
    assert.deepEqual(report.warnings, [], "the same build on both halves, equal to latest and last-known-good, gives no warning");
    assert.deepEqual(west.calls, [], "the same commit on both halves needs no read of config/west.yml");
  });

  // --- run --status: the exit code is the answer -----------------------------
  await withRoot(async (t) => {
    const build = writeFakeBuild(t.firmwareRoot, "2026-10-09-8b50040");
    pointLatest(t.firmwareRoot, build.name);
    writeLink(t.firmwareRoot, "last-known-good", build.name);
    writeLog(t, [statusRow("left", build, "2026-10-09T20:00:00Z"), statusRow("right", build, "2026-10-09T20:05:00Z")]);
    const clean = await run(["sofle", "--status"], t.place);
    assert.equal(clean.exitCode, 0, "--status with no warning exits 0");
    assert.deepEqual(clean.err, [], "--status with no warning prints nothing to standard error");
    assert.deepEqual(clean.out, status(SOFLE, t.place).lines, "--status prints each line");

    const logPath = join(t.firmwareRoot, FLASH_LOG_FILE);
    const bad = `${logHeader}this line is not a row\n`;
    writeFileSync(logPath, bad);
    const broken = await run(["sofle", "--status"], t.place);
    assert.equal(broken.exitCode, 2, "--status with a log that does not parse exits 2");
    assert.deepEqual(broken.out, [], "--status that cannot answer prints nothing to standard output");
    assert.match(broken.err.join("\n"), /line 15.*this line is not a row/s, "--status that cannot answer names the line");
    assert.equal(readFileSync(logPath, "utf8"), bad, "--status never changes the log");
  });

  // --- run --status: a bad build behind a link stops the tool -----------------
  for (const linkName of [LATEST_LINK, LAST_KNOWN_GOOD_LINK]) {
    await withRoot(async (t) => {
      const build = writeFakeBuild(t.firmwareRoot, "2026-10-09-8b50040");
      const bad = writeFakeBuild(t.firmwareRoot, "2026-10-10-9c61151");
      // The file changes after the manifest was written.
      writeFileSync(join(bad.dir, "sofle_right.uf2"), Buffer.from("not the bytes of the manifest"));
      pointLatest(t.firmwareRoot, linkName === LATEST_LINK ? bad.name : build.name);
      writeLink(t.firmwareRoot, LAST_KNOWN_GOOD_LINK, linkName === LAST_KNOWN_GOOD_LINK ? bad.name : build.name);
      writeLog(t, [statusRow("left", build, "2026-10-09T20:00:00Z"), statusRow("right", build, "2026-10-09T20:05:00Z")]);
      const stopped = await run(["sofle", "--status"], t.place);
      assert.equal(stopped.exitCode, 2, `--status with a bad build behind ${linkName} exits 2`);
      assert.deepEqual(stopped.out, [], `--status with a bad build behind ${linkName} prints nothing to standard output`);
      assert.match(
        stopped.err.join("\n"),
        new RegExp(`${bad.name}/sofle_right\\.uf2 does not agree with its manifest`),
        `--status with a bad build behind ${linkName} names the file that does not agree`,
      );
    });
  }

  // --- status warning 1: a half with no row -----------------------------------
  await withRoot(async (t) => {
    const build = writeFakeBuild(t.firmwareRoot, "2026-10-09-8b50040");
    pointLatest(t.firmwareRoot, build.name);
    writeLink(t.firmwareRoot, "last-known-good", build.name);
    writeLog(t, [statusRow("right", build, "2026-10-09T20:05:00Z")]);
    const report = status(SOFLE, t.place);
    assert.equal(report.lines[0], "left   no row", "a half with no row shows no row");
    assert.equal(report.warnings.length, 1, "one half with no row gives one warning");
    assert.match(report.warnings[0], /no row for the left half.*left --already-flashed/s, "the warning names the half and the way to add a row");

    writeLog(t, []);
    const none = status(SOFLE, t.place);
    assert.deepEqual(none.lines, ["left   no row", "right  no row"], "a log with no row shows no row for both halves");
    assert.equal(none.warnings.length, 2, "a log with no row gives two warnings");

    rmSync(join(t.firmwareRoot, FLASH_LOG_FILE));
    const missing = status(SOFLE, t.place);
    assert.deepEqual(missing.lines, ["left   no row", "right  no row"], "no log file shows no row for both halves");
    assert.equal(missing.warnings.length, 2, "no log file gives two warnings");
    assert.match(missing.warnings[0], /left half/, "the first warning names the left half");
    assert.match(missing.warnings[1], /right half/, "the second warning names the right half");
    const ran = await run(["sofle", "--status"], t.place);
    assert.equal(ran.exitCode, 1, "--status with a warning exits 1");
    assert.deepEqual(ran.out.slice(2), missing.warnings.map((warning) => `warning: ${warning}`), "--status prints each warning after the lines");
  });

  // --- status warning 2: a half that runs settings_reset ----------------------
  await withRoot(async (t) => {
    const build = writeFakeBuild(t.firmwareRoot, "2026-10-09-8b50040");
    pointLatest(t.firmwareRoot, build.name);
    writeLink(t.firmwareRoot, "last-known-good", build.name);
    // The row of the reset half names a different commit and a SHA-256 that no file has.
    // If status did not skip the reset half, warnings 3, 4, and 5 would all fire for it.
    const resetRow = statusRow("left", build, "2026-10-09T20:00:00Z", {
      image: "settings_reset",
      directory: "2026-10-01-2222222",
      commit: "2".repeat(40),
      sha256: "a".repeat(64),
    });
    writeLog(t, [resetRow, statusRow("right", build, "2026-10-09T20:05:00Z")]);
    const west = withWest(t, { [build.commit]: "x", ["2".repeat(40)]: "y" });
    const report = status(SOFLE, west.place);
    assert.equal(report.warnings.length, 1, "a half that runs settings_reset gives only the warning about settings_reset");
    assert.match(report.warnings[0], /left half.*settings_reset.*no keymap.*flash.*left/is, "the warning names the half, the image, and the way out");
    assert.deepEqual(west.calls, [], "a half that runs settings_reset needs no read of config/west.yml");
    assert.match(report.lines[0], /^left {3}2026-10-09T20:00:00Z {2}settings_reset {2}2026-10-01-2222222 {2}2222222 {2}tool$/, "the line shows the reset row");
  });

  // --- status warning 3: different ZMK pins -----------------------------------
  await withRoot(async (t) => {
    const build = writeFakeBuild(t.firmwareRoot, "2026-10-09-8b50040");
    pointLatest(t.firmwareRoot, build.name);
    writeLink(t.firmwareRoot, "last-known-good", build.name);
    const commitL = "a".repeat(40);
    const commitR = "b".repeat(40);
    const pinL = "1".repeat(40);
    const pinR = "2".repeat(40);
    const westPinned = (pin: string): string => westOf(["    - name: zmk", `      revision: ${pin}`]);
    const pinWarnings = (report: StatusReport): string[] => report.warnings.filter((warning) => warning.includes("ZMK pin"));
    const rowsOf = (left: string, right: string): FlashRow[] => [
      statusRow("left", build, "2026-10-09T20:00:00Z", { commit: left }),
      statusRow("right", build, "2026-10-09T20:05:00Z", { commit: right }),
    ];

    writeLog(t, rowsOf(commitL, commitR));
    const differ = withWest(t, { [commitL]: westPinned(pinL), [commitR]: westPinned(pinR) });
    const found = pinWarnings(status(SOFLE, differ.place));
    assert.equal(found.length, 1, "two commits with different pins give one warning");
    assert.match(found[0], /1111111.*2222222/s, "the warning names both short pins");
    assert.ok(found[0].includes('"Never run the two halves on different ZMK commits."'), "the warning quotes notes/sofle.md");
    assert.ok(found[0].includes("notes/sofle.md says:"), "the warning names the note of the Sofle");
    assert.deepEqual([...differ.calls].sort(), [commitL, commitR], "status reads config/west.yml at each commit");

    const same = withWest(t, { [commitL]: westPinned(pinL), [commitR]: westPinned(pinL) });
    assert.deepEqual(pinWarnings(status(SOFLE, same.place)), [], "two commits with the same pin give no warning");
    assert.equal(same.calls.length, 2, "two commits with the same pin need two reads");

    writeLog(t, rowsOf(commitL, commitL));
    const sameCommit = withWest(t, { [commitL]: westPinned(pinL) });
    assert.deepEqual(pinWarnings(status(SOFLE, sameCommit.place)), [], "the same commit gives no warning");
    assert.deepEqual(sameCommit.calls, [], "the same commit needs no read of config/west.yml");

    writeLog(t, rowsOf(NO_MANIFEST, commitR));
    const noManifest = withWest(t, { [commitR]: westPinned(pinR) });
    const noManifestWarnings = pinWarnings(status(SOFLE, noManifest.place));
    assert.equal(noManifestWarnings.length, 1, "a no manifest row gives one warning");
    assert.match(noManifestWarnings[0], /left half.*no manifest/s, "the warning names the half and the reason");
    assert.deepEqual(noManifest.calls, [commitR], "a no manifest row needs no read for its half");

    writeLog(t, rowsOf(commitL, commitR));
    const gone = withWest(t, { [commitL]: westPinned(pinL) });
    const goneWarnings = pinWarnings(status(SOFLE, gone.place));
    assert.equal(goneWarnings.length, 1, "a westAt that gives null gives one warning");
    assert.match(goneWarnings[0], /right half.*cannot give config\/west\.yml at commit bbbbbbb/s, "the warning names the half and the reason");

    const vague = withWest(t, { [commitL]: westPinned(pinL), [commitR]: westOf(["    - name: zmk", "      revision: main"]) });
    const vagueWarnings = pinWarnings(status(SOFLE, vague.place));
    assert.equal(vagueWarnings.length, 1, "a pin that is a branch gives one warning");
    assert.match(vagueWarnings[0], /right half.*not a full commit hash/s, "the warning names the half and the reason of zmkPin");

    const both = withWest(t, {});
    assert.equal(pinWarnings(status(SOFLE, both.place)).length, 2, "two unknown pins give two warnings");
  });

  // The ZMK pin warning quotes the note of each keyboard. The quote must stand
  // in the note, thus the test reads the notes of this checkout.
  const PIN_RULE = "Never run the two halves on different ZMK commits.";
  for (const keyboard of [CORNE, SOFLE] as const) {
    const note = readFileSync(join(repoRoot(), "notes", `${keyboard}.md`), "utf8").replace(/\s+/g, " ");
    assert.ok(note.includes(PIN_RULE), `notes/${keyboard}.md holds the sentence that the ZMK pin warning quotes`);
  }

  // --- status of the Corne: its log, its links, its note, and its checkouts ----
  await withRoot(async (t) => {
    const corneRoot = join(t.root, "firmware", "corne");
    const corneRow = (half: Half, build: FakeBuild, time: string, overrides: Partial<FlashRow> = {}): FlashRow => {
      const image: FirmwareName = half === "left" ? "corne_left" : "corne_right";
      return { time, half, image, directory: build.name, commit: build.commit, sha256: shaOf(build.bytes[image]), source: "tool", ...overrides };
    };
    const writeCorneLog = (dir: string, rows: readonly FlashRow[]): void => {
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, FLASH_LOG_FILE), corneLogHeader + rowsText(rows));
    };
    const older = writeFakeBuild(corneRoot, "2026-10-01-1111111", "a".repeat(40), "2026-10-01T10:00:00Z", CORNE);
    const newer = writeFakeBuild(corneRoot, "2026-11-19-a328685", "b".repeat(40), "2026-11-19T14:00:00Z", CORNE);
    pointLatest(corneRoot, newer.name);
    // The Sofle log holds rows of its own. The status of the Corne must not read them.
    const sofleBuild = writeFakeBuild(t.firmwareRoot, "2026-10-09-8b50040");
    writeLog(t, [statusRow("left", sofleBuild, "2026-10-09T20:00:00Z"), statusRow("right", sofleBuild, "2026-10-09T20:05:00Z")]);

    const empty = status(CORNE, t.place);
    assert.deepEqual(empty.lines, ["left   no row", "right  no row"], "the Corne has no row while the Sofle log holds two");
    assert.ok(
      empty.warnings.some((warning) => warning.includes("./scripts/flash.ts corne left --already-flashed --firmware <directory>.")),
      `the warning of a half with no row gives the command of the Corne: ${empty.warnings.join(" | ")}`,
    );

    writeCorneLog(corneRoot, [corneRow("left", older, "2026-11-19T15:00:00Z"), corneRow("right", older, "2026-11-19T15:05:00Z", { commit: "c".repeat(40) })]);
    const west = withWest(t, {
      ["a".repeat(40)]: westOf(["    - name: zmk", `      revision: ${"1".repeat(40)}`]),
      ["c".repeat(40)]: westOf(["    - name: zmk", `      revision: ${"2".repeat(40)}`]),
    });
    const report = status(CORNE, west.place);
    assert.deepEqual(
      report.lines,
      [
        "left   2026-11-19T15:00:00Z  corne_left  2026-10-01-1111111  aaaaaaa  tool",
        "right  2026-11-19T15:05:00Z  corne_right  2026-10-01-1111111  ccccccc  tool",
      ],
      "the status of the Corne shows the rows of the log of the Corne",
    );
    const pin = report.warnings.filter((warning) => warning.includes("ZMK pin"));
    assert.equal(pin.length, 1, `the two pins of the Corne differ: ${report.warnings.join(" | ")}`);
    assert.ok(pin[0].includes(`notes/corne.md says: "${PIN_RULE}"`), `the warning quotes the note of the Corne: ${pin[0]}`);
    const latest = report.warnings.filter((warning) => warning.includes("firmware/corne/latest"));
    assert.equal(latest.length, 2, `firmware/corne/latest is newer than the build of each half: ${report.warnings.join(" | ")}`);
    assert.ok(latest[0].includes("./scripts/flash.ts corne left "), `the warning gives the command of the Corne: ${latest[0]}`);
    assert.ok(
      report.warnings.some((warning) => warning.startsWith("firmware/corne/last-known-good does not exist")),
      `the link of the Corne decides the last known good build: ${report.warnings.join(" | ")}`,
    );
    assert.ok(report.warnings.every((warning) => !warning.includes("firmware/sofle")), "no warning of the Corne names the Sofle");

    // A different checkout: only its log of the Corne counts.
    const otherCheckout = join(t.root, "others", "corne-branch");
    writeCorneLog(join(otherCheckout, "firmware", "corne"), [corneRow("right", newer, "2026-11-20T09:00:00Z")]);
    mkdirSync(join(otherCheckout, TEST_FIRMWARE_DIR), { recursive: true });
    writeFileSync(
      join(otherCheckout, TEST_FIRMWARE_DIR, FLASH_LOG_FILE),
      logHeader + rowsText([statusRow("left", sofleBuild, "2026-11-21T09:00:00Z")]),
    );
    const others = status(CORNE, { ...t.place, otherCheckouts: () => [{ path: otherCheckout, branch: "corne-branch" }] }).warnings.filter(
      (warning) => warning.includes("checkout"),
    );
    assert.equal(others.length, 1, `only the newer row of the Corne in the other checkout gives a warning: ${others.join(" | ")}`);
    assert.ok(others[0].includes("right half") && others[0].includes("corne_right"), "the warning names the row of the Corne");
    assert.ok(others[0].includes("./scripts/flash.ts corne --status"), "the warning gives the status command of the Corne");

    const ran = await run(["corne", "--status"], t.place);
    assert.equal(ran.exitCode, 1, "--status of the Corne with warnings exits 1");
    assert.ok(ran.out.includes("left   2026-11-19T15:00:00Z  corne_left  2026-10-01-1111111  aaaaaaa  tool"), "run --status of the Corne prints its rows");
  });

  // --- status warning 4: firmware/sofle/latest is newer than the build of a half -----
  await withRoot(async (t) => {
    const older = writeFakeBuild(t.firmwareRoot, "2026-10-01-1111111", "1".repeat(40), "2026-10-01T10:00:00Z");
    const newer = writeFakeBuild(t.firmwareRoot, "2026-10-09-8b50040", COMMIT_A, "2026-10-09T14:08:57Z");
    const newerWarnings = (): string[] => status(SOFLE, t.place).warnings.filter((warning) => warning.includes("firmware/sofle/latest"));
    const bothHalves = (build: FakeBuild, overrides: Partial<FlashRow> = {}): void =>
      writeLog(t, [
        statusRow("left", build, "2026-10-09T20:00:00Z", { commit: COMMIT_A, ...overrides }),
        statusRow("right", build, "2026-10-09T20:05:00Z", { commit: COMMIT_A, ...overrides }),
      ]);

    bothHalves(older);
    assert.deepEqual(newerWarnings(), [], "no latest link gives no warning 4");

    pointLatest(t.firmwareRoot, newer.name);
    const found = newerWarnings();
    assert.equal(found.length, 2, "a build with an older Built value than latest gives a warning for each half");
    assert.match(found[0], /newer than the build of the left half.*2026-10-01-1111111.*flash.*left/is, "the warning names the half, the build, and the way out");
    assert.match(found[1], /right half/, "the second warning names the right half");

    bothHalves(newer);
    assert.deepEqual(newerWarnings(), [], "the build that latest points at gives no warning");

    cpSync(newer.dir, join(t.firmwareRoot, "2026-10-09-copy"), { recursive: true });
    bothHalves(older, { directory: "2026-10-09-copy", sha256: shaOf(newer.bytes.sofle_left) });
    assert.deepEqual(
      newerWarnings().filter((warning) => warning.includes("left half")),
      [],
      "the same SHA-256 as latest gives no warning, even when the row names a different directory",
    );

    pointLatest(t.firmwareRoot, older.name);
    bothHalves(newer);
    assert.deepEqual(newerWarnings(), [], "a latest that is older than the build of the half gives no warning");

    const sameTime = writeFakeBuild(t.firmwareRoot, "2026-10-09-sametim", COMMIT_A, "2026-10-01T10:00:00Z");
    bothHalves(sameTime);
    assert.deepEqual(newerWarnings(), [], "a build with the same Built value as latest, and other bytes, gives no warning");

    pointLatest(t.firmwareRoot, newer.name);
    const bare = writeNoManifestBuild(t.firmwareRoot, "6ff5669");
    bothHalves(bare, { commit: NO_MANIFEST });
    assert.equal(newerWarnings().length, 2, "a build with no manifest counts as older");
    bothHalves(bare, { commit: NO_MANIFEST, directory: "gone-build" });
    assert.equal(newerWarnings().length, 2, "a build whose directory is gone counts as older");

    writeLog(t, [
      statusRow("left", older, "2026-10-09T20:00:00Z", { commit: COMMIT_A, image: "settings_reset" }),
      statusRow("right", older, "2026-10-09T20:05:00Z", { commit: COMMIT_A }),
    ]);
    const skipped = newerWarnings();
    assert.equal(skipped.length, 1, "a half that runs settings_reset gets no warning 4");
    assert.match(skipped[0], /right half/, "the warning stays for the other half");
  });

  // --- status warning 5: a half does not run firmware/sofle/last-known-good ---------
  await withRoot(async (t) => {
    const good = writeFakeBuild(t.firmwareRoot, "2026-10-01-1111111", "1".repeat(40), "2026-10-01T10:00:00Z");
    const fresh = writeFakeBuild(t.firmwareRoot, "2026-10-09-8b50040");
    const goodWarnings = (): string[] => status(SOFLE, t.place).warnings.filter((warning) => warning.includes("last-known-good"));
    const bothHalves = (build: FakeBuild, overrides: Partial<FlashRow> = {}): void =>
      writeLog(t, [
        statusRow("left", build, "2026-10-09T20:00:00Z", { commit: COMMIT_A, ...overrides }),
        statusRow("right", build, "2026-10-09T20:05:00Z", { commit: COMMIT_A, ...overrides }),
      ]);

    bothHalves(fresh);
    const missing = goodWarnings();
    assert.equal(missing.length, 2, "no last-known-good link gives a warning for each half");
    assert.match(missing[0], /last-known-good does not exist.*left half/s, "the warning says that the link is missing and names the half");

    writeLink(t.firmwareRoot, "last-known-good", good.name);
    const differ = goodWarnings();
    assert.equal(differ.length, 2, "a half with other bytes than last-known-good gives a warning for each half");
    assert.match(differ[0], /left half.*2026-10-01-1111111/s, "the warning names the half and the directory of the link");
    assert.match(differ[0], /tests.*decide.*by hand/s, "the warning says that the tests decide and that the owner moves the link by hand");
    assert.match(differ[1], /right half/, "the second warning names the right half");

    bothHalves(good);
    assert.deepEqual(goodWarnings(), [], "a half with the bytes of last-known-good gives no warning");

    cpSync(good.dir, join(t.firmwareRoot, "2026-10-01-copy"), { recursive: true });
    bothHalves(fresh, { directory: "2026-10-01-copy", sha256: shaOf(good.bytes.sofle_left) });
    assert.deepEqual(
      goodWarnings().filter((warning) => warning.includes("left half")),
      [],
      "the same SHA-256 as last-known-good gives no warning, even when the row names another directory",
    );

    writeLog(t, [
      statusRow("left", fresh, "2026-10-09T20:00:00Z", { commit: COMMIT_A, image: "settings_reset" }),
      statusRow("right", good, "2026-10-09T20:05:00Z", { commit: COMMIT_A }),
    ]);
    assert.deepEqual(goodWarnings(), [], "a half that runs settings_reset gets no warning 5");
  });

  // --- status: the flash logs of other worktrees ------------------------------
  /** The warnings of `status` that come from other checkouts. */
  const checkoutWarnings = (report: StatusReport): string[] =>
    report.warnings.filter((warning) => warning.includes("checkout"));
  /**
   * Run a test with a log in the root, and a way to make other checkouts.
   *
   * @param body The test. `other` writes the log of a checkout and gives its path.
   */
  const withOthers = async (
    body: (
      t: TestRoot,
      build: FakeBuild,
      other: (name: string, log: readonly FlashRow[] | string | null) => string,
      placeOf: (checkouts: readonly OtherCheckout[]) => Place,
    ) => Promise<void>,
  ): Promise<void> => {
    await withRoot(async (t) => {
      const build = writeFakeBuild(t.firmwareRoot, "2026-10-09-8b50040");
      pointLatest(t.firmwareRoot, build.name);
      writeLink(t.firmwareRoot, "last-known-good", build.name);
      const other = (name: string, log: readonly FlashRow[] | string | null): string => {
        const dir = join(t.root, "others", name);
        mkdirSync(join(dir, TEST_FIRMWARE_DIR), { recursive: true });
        if (log !== null) {
          writeFileSync(join(dir, TEST_FIRMWARE_DIR, FLASH_LOG_FILE), typeof log === "string" ? log : logHeader + rowsText(log));
        }
        return dir;
      };
      await body(t, build, other, (checkouts) => ({ ...t.place, otherCheckouts: () => checkouts }));
    });
  };
  const leftNow = "2026-10-09T20:00:00Z";
  const rightNow = "2026-10-09T20:05:00Z";
  const rightNewer = "2026-10-10T09:30:00Z";

  await withOthers(async (t, build, other, placeOf) => {
    writeLog(t, [statusRow("left", build, leftNow), statusRow("right", build, rightNow)]);
    const newer = writeFakeBuild(t.firmwareRoot, "2026-10-10-9c61151");
    const a = other("a", [statusRow("left", build, leftNow), statusRow("right", newer, rightNewer)]);
    const b = other("b", null);
    const c = other("c", [statusRow("right", build, "2026-10-09T19:00:00Z")]);
    const place = placeOf([
      { path: a, branch: "hrm-balanced" },
      { path: b, branch: "no-log" },
      { path: c, branch: null },
    ]);
    const found = checkoutWarnings(status(SOFLE, place));
    assert.equal(found.length, 1, `one newer row gives one warning: ${found.join(" | ")}`);
    assert.ok(found[0].includes(a), "the warning names the path of the checkout");
    assert.ok(found[0].includes("branch hrm-balanced"), "the warning names the branch");
    assert.ok(found[0].includes("right half"), "the warning names the half");
    assert.ok(found[0].includes(rightNewer), "the warning names the newer time");
    assert.ok(found[0].includes("2026-10-10-9c61151"), "the warning names the directory");
    const exit = await run(["sofle", "--status"], place);
    assert.equal(exit.exitCode, 1, "--status with a newer row in another checkout exits 1");
    assert.equal(checkoutWarnings(status(SOFLE, t.place)).length, 0, "no other checkout gives no warning");
  });

  await withOthers(async (t, build, other, placeOf) => {
    writeLog(t, [statusRow("left", build, leftNow), statusRow("right", build, rightNow)]);
    const same = other("same", [statusRow("left", build, leftNow), statusRow("right", build, rightNow)]);
    const older = other("older", [statusRow("left", build, "2026-10-08T10:00:00Z"), statusRow("right", build, "2026-10-08T10:05:00Z")]);
    assert.deepEqual(
      checkoutWarnings(status(SOFLE, placeOf([{ path: same, branch: "same" }, { path: older, branch: "older" }]))),
      [],
      "the same last rows and older rows give no warning",
    );
  });

  await withOthers(async (t, build, other, placeOf) => {
    writeLog(t, [statusRow("right", build, rightNow)]);
    const a = other("a", [statusRow("left", build, leftNow)]);
    const report = status(SOFLE, placeOf([{ path: a, branch: "left-flash" }]));
    assert.ok(report.warnings.some((warning) => /no row for the left half/.test(warning)), "the no-row warning stays");
    const found = checkoutWarnings(report);
    assert.equal(found.length, 1, "a left row in another checkout, with no left row here, gives one warning");
    assert.ok(found[0].includes("left half") && found[0].includes(leftNow), "the warning names the left half and its time");
  });

  await withOthers(async (t, build, other, placeOf) => {
    writeLog(t, [statusRow("left", build, leftNow), statusRow("right", build, rightNow)]);
    const a = other("a", [statusRow("right", build, "2026-10-10T09:30:00Z")]);
    const b = other("b", [statusRow("right", build, "2026-10-11T09:30:00Z")]);
    const found = checkoutWarnings(status(SOFLE, placeOf([{ path: a, branch: "first" }, { path: b, branch: "second" }])));
    assert.equal(found.length, 1, "two newer checkouts give one warning for the half");
    assert.ok(found[0].includes(b) && found[0].includes("branch second"), "the warning names the newest checkout");
    assert.ok(!found[0].includes(a), "the warning does not name the older checkout");
  });

  await withOthers(async (t, build, other, placeOf) => {
    writeLog(t, [statusRow("left", build, leftNow), statusRow("right", build, rightNow)]);
    const c = other("c", [statusRow("right", build, "2026-10-11T09:30:00Z")]);
    const found = checkoutWarnings(status(SOFLE, placeOf([{ path: c, branch: null }])));
    assert.equal(found.length, 1, "a detached checkout with a newer row gives one warning");
    assert.ok(found[0].includes("detached HEAD"), "the warning says detached HEAD");
  });

  // A date only and a full time on the same day do not give an order. The
  // warning fails closed on that tie, in both directions.
  const dayOnly = "2026-10-12";
  const dayFull = "2026-10-12T18:00:00Z";
  for (const [label, here, there] of [
    ["a date only here, a full time there", dayOnly, dayFull],
    ["a full time here, a date only there", dayFull, dayOnly],
  ] as const) {
    await withOthers(async (t, build, other, placeOf) => {
      const differ = writeFakeBuild(t.firmwareRoot, "2026-10-12-9c61151");
      writeLog(t, [statusRow("left", build, leftNow), statusRow("right", build, here, { source: "by hand" })]);
      const a = other("a", [statusRow("left", build, leftNow), statusRow("right", differ, there)]);
      const place = placeOf([{ path: a, branch: "tie-branch" }]);
      const found = checkoutWarnings(status(SOFLE, place));
      assert.equal(found.length, 1, `${label}: a different row on the same day gives one warning: ${found.join(" | ")}`);
      assert.ok(found[0].includes(a), `${label}: the warning names the path of the checkout`);
      assert.ok(found[0].includes("branch tie-branch"), `${label}: the warning names the branch`);
      assert.ok(found[0].includes("right half"), `${label}: the warning names the half`);
      assert.ok(found[0].includes(there), `${label}: the warning names the other time`);
      assert.ok(found[0].includes("2026-10-12-9c61151"), `${label}: the warning names the other directory`);
      assert.match(found[0], /do not tell which flash came last/, `${label}: the warning says that the times give no order`);
      const exit = await run(["sofle", "--status"], place);
      assert.equal(exit.exitCode, 1, `${label}: --status exits 1`);
    });
  }

  await withOthers(async (t, build, other, placeOf) => {
    writeLog(t, [statusRow("left", build, leftNow), statusRow("right", build, dayOnly, { source: "by hand" })]);
    const a = other("a", [statusRow("left", build, leftNow), statusRow("right", build, dayOnly, { source: "by hand" })]);
    assert.deepEqual(
      checkoutWarnings(status(SOFLE, placeOf([{ path: a, branch: "same-day" }]))),
      [],
      "the exact same date-only row in another checkout gives no warning",
    );
  });

  // The log of this checkout already orders its own rows. A row of another
  // checkout that this log holds earlier than its last row is old news, even
  // when the times of the two rows cannot order against the last row here.
  await withOthers(async (t, build, other, placeOf) => {
    const evening = "2026-10-12T21:00:00Z";
    writeLog(t, [
      statusRow("left", build, leftNow),
      statusRow("right", build, dayOnly, { source: "by hand" }),
      statusRow("right", build, evening),
    ]);
    const a = other("a", [statusRow("left", build, leftNow), statusRow("right", build, dayOnly, { source: "by hand" })]);
    assert.deepEqual(
      checkoutWarnings(status(SOFLE, placeOf([{ path: a, branch: "held-earlier" }]))),
      [],
      "a date-only row that this log holds before a full-time row of the same day gives no warning",
    );
  });

  await withOthers(async (t, build, other, placeOf) => {
    writeLog(t, [
      statusRow("left", build, leftNow),
      statusRow("right", build, dayFull),
      statusRow("right", build, dayOnly, { source: "by hand" }),
    ]);
    const a = other("a", [statusRow("left", build, leftNow), statusRow("right", build, dayFull)]);
    assert.deepEqual(
      checkoutWarnings(status(SOFLE, placeOf([{ path: a, branch: "held-earlier" }]))),
      [],
      "a full-time row that this log holds before a date-only row of the same day gives no warning",
    );
  });

  await withOthers(async (t, build, other, placeOf) => {
    const second = writeFakeBuild(t.firmwareRoot, "2026-10-12-9c61151");
    writeLog(t, [
      statusRow("left", build, leftNow),
      statusRow("right", build, dayOnly, { source: "by hand" }),
      statusRow("right", second, dayOnly, { source: "by hand" }),
    ]);
    const a = other("a", [statusRow("left", build, leftNow), statusRow("right", build, dayOnly, { source: "by hand" })]);
    assert.deepEqual(
      checkoutWarnings(status(SOFLE, placeOf([{ path: a, branch: "held-earlier" }]))),
      [],
      "a date-only row that this log holds before another date-only row of the same day gives no warning",
    );
  });

  await withOthers(async (t, build, other, placeOf) => {
    const differ = writeFakeBuild(t.firmwareRoot, "2026-10-12-9c61151");
    writeLog(t, [statusRow("left", build, leftNow), statusRow("right", build, dayOnly, { source: "by hand" })]);
    const same = other("same", [statusRow("left", build, leftNow), statusRow("right", build, dayOnly, { source: "by hand" })]);
    const tie = other("tie", [statusRow("left", build, leftNow), statusRow("right", differ, dayFull)]);
    const found = checkoutWarnings(status(SOFLE, placeOf([{ path: same, branch: "same" }, { path: tie, branch: "tie" }])));
    assert.equal(found.length, 1, `a checkout with the same row does not hide a tie in a second checkout: ${found.join(" | ")}`);
    assert.ok(found[0].includes(tie) && found[0].includes("branch tie"), "the warning names the second checkout");
    assert.ok(!found[0].includes(same), "the warning does not name the checkout with the same row");
  });

  await withOthers(async (t, build, other, placeOf) => {
    const differ = writeFakeBuild(t.firmwareRoot, "2026-10-12-9c61151");
    const newer = writeFakeBuild(t.firmwareRoot, "2026-10-13-7d72262");
    writeLog(t, [statusRow("left", build, leftNow), statusRow("right", build, dayOnly, { source: "by hand" })]);
    const tie = other("tie", [statusRow("left", build, leftNow), statusRow("right", differ, dayFull)]);
    const later = other("later", [statusRow("left", build, leftNow), statusRow("right", newer, "2026-10-13T09:30:00Z")]);
    const found = checkoutWarnings(status(SOFLE, placeOf([{ path: tie, branch: "tie" }, { path: later, branch: "later" }])));
    assert.equal(found.length, 1, `a newer row and a tie row give one warning for the half: ${found.join(" | ")}`);
    assert.ok(found[0].includes("holds a newer row"), "the newer row wins over the tie");
    assert.ok(found[0].includes(later) && found[0].includes("branch later"), "the warning names the checkout with the newer row");
    assert.ok(!found[0].includes(tie), "the warning does not name the checkout with the tie");
  });

  await withOthers(async (t, build, other, placeOf) => {
    writeLog(t, [statusRow("left", build, leftNow), statusRow("right", build, rightNow)]);
    const a = other("a", `${logHeader}this line is not a row\n`);
    const found = checkoutWarnings(status(SOFLE, placeOf([{ path: a, branch: "broken" }])));
    assert.equal(found.length, 1, "a log that does not parse gives one warning");
    assert.ok(found[0].includes(a) && found[0].includes("branch broken"), "the warning names the checkout and the branch");
    assert.match(found[0], /line 15/, "the warning holds the line number of the parser message");
  });

  await withOthers(async (t, build, _other, placeOf) => {
    writeLog(t, [statusRow("left", build, leftNow), statusRow("right", build, rightNow)]);
    const place: Place = {
      ...placeOf([]),
      otherCheckouts: () => {
        throw new Error("fatal: not a git repository");
      },
    };
    const found = checkoutWarnings(status(SOFLE, place));
    assert.equal(found.length, 1, "git that cannot list the checkouts gives one warning");
    assert.match(found[0], /cannot list the other checkouts.*not a git repository/s, "the warning says why");
  });

  // --- gitWestAt: a real git repository ----------------------------------------
  await withRoot(async (t) => {
    const repo = join(t.root, "repo");
    mkdirSync(join(repo, "config"), { recursive: true });
    const git = (...args: string[]): string => runChild("git", args, { cwd: repo }).stdout.trim();
    const commitFlags = [
      "-c", "user.name=flash-test", "-c", "user.email=flash-test@example.invalid", "-c", "commit.gpgsign=false", "-c", "core.hooksPath=/dev/null",
    ];
    git("init", "-q", "-b", "main");
    assert.equal(
      realpathSync(git("rev-parse", "--show-toplevel")),
      realpathSync(repo),
      "git acts on the temporary repository and not on a repository that the environment names",
    );
    const commitWest = (pin: string): { readonly text: string; readonly commit: string } => {
      const text = westOf(["    - name: zmk", `      revision: ${pin}`]);
      writeFileSync(join(repo, "config", "west.yml"), text);
      git("add", "config/west.yml");
      git(...commitFlags, "commit", "-q", "-m", `pin ${pin.slice(0, 7)}`);
      return { text, commit: git("rev-parse", "HEAD") };
    };
    const first = commitWest("3".repeat(40));
    const second = commitWest("4".repeat(40));
    const westAt = gitWestAt(repo);
    assert.equal(westAt(first.commit), first.text, "gitWestAt gives config/west.yml of the first commit");
    assert.equal(westAt(second.commit), second.text, "gitWestAt gives config/west.yml of the second commit");
    assert.equal(westAt("0".repeat(40)), null, "gitWestAt gives null for a commit that does not exist");

    writeLog(t, [
      statusRow("left", writeFakeBuild(t.firmwareRoot, "2026-10-09-8b50040"), "2026-10-09T20:00:00Z", { commit: first.commit }),
      statusRow("right", writeFakeBuild(t.firmwareRoot, "2026-10-09-8b50041"), "2026-10-09T20:05:00Z", { commit: second.commit }),
    ]);
    const report = status(SOFLE, { ...t.place, westAt });
    const pinFound = report.warnings.filter((warning) => warning.includes("ZMK pin"));
    assert.equal(pinFound.length, 1, "status with a real repository warns about different pins");
    assert.match(pinFound[0], /3333333.*4444444/s, "the warning names both short pins");
  });

  // --- gitOtherCheckouts: a real git repository with worktrees -----------------
  await withRoot(async (t) => {
    const repo = join(t.root, "repo");
    mkdirSync(repo);
    const git = (cwd: string, ...args: string[]): string => runChild("git", args, { cwd }).stdout.trim();
    const commitFlags = [
      "-c", "user.name=flash-test", "-c", "user.email=flash-test@example.invalid", "-c", "commit.gpgsign=false", "-c", "core.hooksPath=/dev/null",
    ];
    git(repo, "init", "-q", "-b", "main");
    assert.equal(
      realpathSync(git(repo, "rev-parse", "--show-toplevel")),
      realpathSync(repo),
      "git acts on the temporary repository and not on a repository that the environment names",
    );
    writeFileSync(join(repo, "file.txt"), "one\n");
    git(repo, "add", "file.txt");
    git(repo, ...commitFlags, "commit", "-q", "-m", "one");
    const feature = join(t.root, "wt-feature");
    const detached = join(t.root, "wt-detached");
    git(repo, "worktree", "add", "-q", "-b", "feature", feature);
    git(repo, "worktree", "add", "-q", "--detach", detached);
    const real = (path: string): string => realpathSync(path);
    const shown = (checkouts: readonly OtherCheckout[]): readonly (readonly [string, string | null])[] =>
      checkouts.map((checkout) => [real(checkout.path), checkout.branch] as const).sort((x, y) => x[0].localeCompare(y[0]));

    assert.deepEqual(
      shown(gitOtherCheckouts(repo)()),
      [[real(detached), null], [real(feature), "feature"]],
      "the main checkout sees the two worktrees, with the branch and the detached HEAD (sorted by path)",
    );
    assert.deepEqual(
      shown(gitOtherCheckouts(feature)()),
      [[real(repo), "main"], [real(detached), null]],
      "a worktree sees the main checkout and the other worktree, and not itself",
    );

    mkdirSync(join(repo, TEST_FIRMWARE_DIR), { recursive: true });
    mkdirSync(join(feature, TEST_FIRMWARE_DIR), { recursive: true });
    const build = writeFakeBuild(t.firmwareRoot, "2026-10-09-8b50040");
    writeFileSync(
      join(repo, TEST_FIRMWARE_DIR, FLASH_LOG_FILE),
      logHeader + rowsText([statusRow("left", build, leftNow), statusRow("right", build, rightNow)]),
    );
    writeFileSync(
      join(feature, TEST_FIRMWARE_DIR, FLASH_LOG_FILE),
      logHeader + rowsText([statusRow("left", build, leftNow), statusRow("right", build, rightNewer)]),
    );
    const report = status(SOFLE, { ...t.place, firmwareRoot: join(repo, FIRMWARE_ROOT), otherCheckouts: gitOtherCheckouts(repo) });
    const found = checkoutWarnings(report);
    assert.equal(found.length, 1, `status with real worktrees gives one warning: ${found.join(" | ")}`);
    assert.ok(found[0].includes("branch feature") && found[0].includes("right half"), "the warning names the branch and the half");

    // A directory that is not a git repository: git cannot list the checkouts.
    // The listing must fail closed, and status must say that it cannot list.
    const plain = join(t.root, "not-a-repository");
    mkdirSync(plain);
    assert.notEqual(
      runChild("git", ["rev-parse", "--is-inside-work-tree"], { cwd: plain, acceptStatus: true }).status,
      0,
      "git finds no repository in the plain directory, thus the test has its premise",
    );
    assert.throws(
      () => gitOtherCheckouts(plain)(),
      /git worktree list failed/,
      "git that cannot list the worktrees stops the listing, and does not give an empty list",
    );
    const unlisted = checkoutWarnings(status(SOFLE, { ...t.place, otherCheckouts: gitOtherCheckouts(plain) }));
    assert.equal(unlisted.length, 1, `status gives one warning when git cannot list the checkouts: ${unlisted.join(" | ")}`);
    assert.match(unlisted[0], /cannot list the other checkouts/, "the warning says that the listing failed");
  });

  // --- the entry point ---------------------------------------------------------
  // This file exports its parts, so another file can import them. An import
  // must give the parts and nothing more. The test proves it from the outside,
  // in a child process: a plain import exits 0 and prints nothing of the tool.
  const entryRoot = mkdtempSync(join(tmpdir(), scratchName("flash-test") + "-"));
  try {
    const probe = join(entryRoot, "probe.ts");
    writeFileSync(probe, `import ${JSON.stringify(fileURLToPath(import.meta.url))};\nconsole.log("imported");\n`);
    const done = spawnSync("npx", ["--yes", "tsx", probe], { encoding: "utf8", cwd: entryRoot });
    assert.equal(done.status, 0, `an import of this file runs nothing of the tool: ${(done.stderr ?? "").trim()}`);
    assert.equal((done.stdout ?? "").trim(), "imported", "the import prints nothing but the line of the importing file");
  } finally {
    rmSync(entryRoot, { recursive: true, force: true });
  }

  // --- run and realPlace ------------------------------------------------------
  const real = realPlace();
  assert.equal(real.firmwareRoot, join(repoRoot(), "firmware"), "the real firmware root is the firmware/ of the checkout, which holds one directory for each keyboard");
  assert.equal(real.cwd, process.cwd(), "the real working directory is the working directory");
  assert.equal(real.volumes, "/Volumes", "the real drives mount in /Volumes");
  assert.equal(real.openTimeoutMs, 60_000, "the drive gets 60 seconds to open");
  assert.equal(real.readTimeoutMs, 30_000, "the read of CURRENT.UF2 gets 30 seconds");
  assert.equal(real.closeTimeoutMs, 30_000, "the drive gets 30 seconds to close");
  assert.equal(real.pollMs, 250, "the script looks at the drive four times a second");
  assert.equal(real.tickMs, 10_000, "the script says the time that remains every 10 seconds");
  assert.equal(typeof real.say, "function", "the real place can say a line at once");
  if (typeof real.say === "function") {
    const printed: string[] = [];
    const originalLog = console.log;
    console.log = (...parts: unknown[]): void => {
      printed.push(parts.join(" "));
    };
    try {
      real.say("a line at the time of the event");
    } finally {
      console.log = originalLog;
    }
    assert.deepEqual(printed, ["a line at the time of the event"], "the real place prints the line to standard output");
  }
  assert.match(real.now(), /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/, "the real clock gives a UTC time with no milliseconds");
  assert.ok(Math.abs(Date.parse(real.now()) - Date.now()) < 5_000, "the real clock tells the time now");
  assert.match(real.westAt("HEAD") ?? "", /manifest:/, "git gives config/west.yml at a commit");
  assert.equal(real.westAt("0".repeat(40)), null, "git gives null for a commit that does not exist");
  const realOthers = real.otherCheckouts();
  assert.ok(Array.isArray(realOthers), "the real place lists the other checkouts");
  for (const checkout of realOthers) {
    let samePath = false;
    try {
      samePath = realpathSync(checkout.path) === realpathSync(repoRoot());
    } catch {
      samePath = false;
    }
    assert.ok(!samePath, "the other checkouts do not hold this checkout");
  }

  await withRoot(async (t) => {
    const build = writeFakeBuild(t.firmwareRoot, "2026-10-09-8b50040");
    pointLatest(t.firmwareRoot, build.name);
    const half = simulateHalf(join(t.volumes, DRIVE_PREFIX), { openAfterMs: 5, closes: true });
    try {
      const done = await run(["sofle", "right"], t.place);
      assert.equal(done.exitCode, 0, "a flash that is done exits 0");
      assert.deepEqual(done.err, [], "a flash that is done prints nothing to standard error");
      const out = done.out.join("\n");
      assert.ok(out.includes("right"), "the summary names the half");
      assert.ok(out.includes("2026-10-09-8b50040"), "the summary names the directory");
      assert.ok(out.includes(shaOf(build.bytes.sofle_right)), "the summary shows the SHA-256");
    } finally {
      half.stop();
    }

    const refusedRun = await run(["sofle", "left", "right"], t.place);
    assert.equal(refusedRun.exitCode, 2, "a command line that the script cannot read exits 2");
    assert.deepEqual(refusedRun.out, [], "a stop prints nothing to standard output");
    assert.ok(refusedRun.err.join("\n").includes("one half"), "the stop says why");
  });

  // --- identify ------------------------------------------------------------
  // A copy of the reminder line on purpose: the test must not read the constant
  // of the code that it tests.
  const resetReminder =
    "Press the reset button of the half one time, or disconnect the half. The half stays in the bootloader until then.";
  // A read-back that holds the right image of the build that the log names:
  // the match agrees with the last row of the right half, and the exit code is 0.
  await withRoot(async (t) => {
    writeFakeUf2Build(t.firmwareRoot, "2026-10-09-8b50040", COMMIT_A);
    const build = writeFakeUf2Build(t.firmwareRoot, "2026-10-12-0e6bfa6", COMMIT_B);
    writeLink(t.firmwareRoot, LATEST_LINK, build.name);
    const logPath = join(t.firmwareRoot, FLASH_LOG_FILE);
    const rightRow: FlashRow = {
      time: "2026-10-12T22:23:56Z",
      half: "right",
      image: "sofle_right",
      directory: build.name,
      commit: build.commit,
      sha256: shaOf(build.bytes.sofle_right),
      source: "tool",
    };
    writeFileSync(logPath, logHeader + rowsText([rightRow]));
    const readBack = makeReadBack(build.bytes.sofle_right);
    const drive = writeFakeDrive(t.volumes, readBack);
    const logBefore = readFileSync(logPath, "utf8");

    const done = await run(["sofle", "--identify"], t.place);
    assert.deepEqual(done.err, [], "identify: a match that agrees prints nothing to standard error");
    assert.equal(done.exitCode, 0, "identify: a right read-back that agrees with the log exits 0");
    assert.ok(
      done.out.includes("match  sofle_right  2026-10-12-0e6bfa6  0e6bfa6  (latest)"),
      `identify: one match line names the image, the directory, the commit, and the link: ${JSON.stringify(done.out)}`,
    );
    assert.equal(
      done.out.filter((line) => line.startsWith("match ")).length,
      1,
      "identify: the older build, whose bytes differ, gives no match line",
    );
    assert.ok(
      done.out.some((line) => line.startsWith("log    right  2026-10-12T22:23:56Z  sofle_right  2026-10-12-0e6bfa6") && line.endsWith("(agrees)")),
      "identify: a line says that the last row of the right half agrees",
    );
    assert.equal(done.out.at(-1), resetReminder, "identify: the last line tells the person to reset or disconnect the half");
    assert.equal(readFileSync(logPath, "utf8"), logBefore, "identify: the tool does not change the log");
    assert.deepEqual(readFileSync(join(drive, "CURRENT.UF2")), readBack, "identify: the tool does not change the drive");
  });

  // The half comes from the image when no half is named: a sofle_left read-back
  // gives the left half, and the last left row agrees.
  await withRoot(async (t) => {
    const build = writeFakeUf2Build(t.firmwareRoot, "2026-10-12-0e6bfa6", COMMIT_B);
    writeFileSync(join(t.firmwareRoot, FLASH_LOG_FILE), logHeader + rowsText([testRow(build, "left", "sofle_left")]));
    writeFakeDrive(t.volumes, makeReadBack(build.bytes.sofle_left));

    const done = await run(["sofle", "--identify"], t.place);
    assert.deepEqual(done.err, [], "identify: a left read-back prints nothing to standard error");
    assert.equal(done.exitCode, 0, "identify: a left read-back that agrees with the log exits 0");
    assert.deepEqual(
      done.out.filter((line) => line.startsWith("match ")),
      ["match  sofle_left  2026-10-12-0e6bfa6  0e6bfa6"],
      "identify: the left read-back gives one match line, for sofle_left",
    );
    assert.ok(
      done.out.some((line) => line.startsWith("log    left  2026-10-12T22:23:56Z  sofle_left  2026-10-12-0e6bfa6") && line.endsWith("(agrees)")),
      `identify: with no half named, the log line names the left half from the image: ${JSON.stringify(done.out)}`,
    );
  });

  // A settings_reset read-back with a named half: the match line names
  // settings_reset, and the last row of that half agrees.
  await withRoot(async (t) => {
    const build = writeFakeUf2Build(t.firmwareRoot, "2026-10-12-0e6bfa6", COMMIT_B);
    writeFileSync(join(t.firmwareRoot, FLASH_LOG_FILE), logHeader + rowsText([testRow(build, "right", "settings_reset")]));
    writeFakeDrive(t.volumes, makeReadBack(build.bytes.settings_reset));

    const done = await run(["sofle", "right", "--identify"], t.place);
    assert.deepEqual(done.err, [], "identify: a settings_reset read-back prints nothing to standard error");
    assert.equal(done.exitCode, 0, "identify: a settings_reset read-back that agrees with the last right row exits 0");
    assert.deepEqual(
      done.out.filter((line) => line.startsWith("match ")),
      ["match  settings_reset  2026-10-12-0e6bfa6  0e6bfa6"],
      "identify: the match line names settings_reset",
    );
    assert.ok(
      done.out.some((line) => line.startsWith("log    right  ") && line.includes("settings_reset") && line.endsWith("(agrees)")),
      `identify: the log line for settings_reset agrees: ${JSON.stringify(done.out)}`,
    );
  });

  // Old bytes after the end of the image do not stop a match. The old build has
  // a longer sofle_right. The new image lies over the old one, and the tail of
  // the old image stays after the end of the new one.
  await withRoot(async (t) => {
    const old = writeFakeUf2Build(t.firmwareRoot, "2026-10-09-8b50040", COMMIT_A, "old", { sofle_right: 6 });
    const next = writeFakeUf2Build(t.firmwareRoot, "2026-10-12-0e6bfa6", COMMIT_B, "next", { sofle_right: 4 });
    writeFileSync(join(t.firmwareRoot, FLASH_LOG_FILE), logHeader + rowsText([testRow(next, "right", "sofle_right")]));
    writeFakeDrive(t.volumes, makeReadBack([old.bytes.sofle_right, next.bytes.sofle_right]));

    const done = await run(["sofle", "--identify"], t.place);
    assert.deepEqual(done.err, [], "identify: a read-back with an old tail prints nothing to standard error");
    assert.equal(done.exitCode, 0, "identify: a read-back with an old tail after the new image exits 0");
    assert.deepEqual(
      done.out.filter((line) => line.startsWith("match ")),
      ["match  sofle_right  2026-10-12-0e6bfa6  0e6bfa6"],
      "identify: old bytes after the end of the image leave one match line, for the new build",
    );
  });

  // The comparison reads every byte of the image. One changed byte in the first
  // block, or in the last block, gives no match.
  await withRoot(async (t) => {
    const build = writeFakeUf2Build(t.firmwareRoot, "2026-10-12-0e6bfa6", COMMIT_B);
    writeFileSync(join(t.firmwareRoot, FLASH_LOG_FILE), logHeader + rowsText([testRow(build, "right", "sofle_right")]));
    const image = build.bytes.sofle_right;
    const firstPayloadByte = 32;
    const lastPayloadByte = image.length - 512 + 32 + 255;
    for (const [where, offset] of [
      ["first payload byte of the first block", firstPayloadByte],
      ["last payload byte of the last block", lastPayloadByte],
    ] as const) {
      const changed = Buffer.from(image);
      changed[offset] ^= 0xff;
      rmSync(join(t.volumes, DRIVE_PREFIX), { recursive: true, force: true });
      writeFakeDrive(t.volumes, makeReadBack(changed));

      const done = await run(["sofle", "right", "--identify"], t.place);
      assert.deepEqual(done.err, [], `identify: a changed ${where} prints nothing to standard error`);
      assert.equal(done.exitCode, 1, `identify: a changed ${where} exits 1`);
      assert.deepEqual(
        done.out.filter((line) => line.startsWith("match ")),
        [],
        `identify: a changed ${where} gives no match line`,
      );
      assert.ok(
        done.out.some((line) => line.startsWith("no build in ") && line.includes("matches")),
        `identify: a changed ${where} gives a line that says no build matches: ${JSON.stringify(done.out)}`,
      );
    }
  });

  // Two directories with equal bytes both show. A link shows beside its
  // directory, and never as a directory of its own.
  await withRoot(async (t) => {
    const first = writeFakeUf2Build(t.firmwareRoot, "2026-10-09-8b50040", COMMIT_A, "same");
    const second = writeFakeUf2Build(t.firmwareRoot, "2026-10-12-0e6bfa6", COMMIT_B, "same");
    writeLink(t.firmwareRoot, LATEST_LINK, second.name);
    writeLink(t.firmwareRoot, LAST_KNOWN_GOOD_LINK, first.name);
    writeFakeDrive(t.volumes, makeReadBack(first.bytes.sofle_right));
    for (const build of [first, second]) {
      writeFileSync(join(t.firmwareRoot, FLASH_LOG_FILE), logHeader + rowsText([testRow(build, "right", "sofle_right")]));
      const done = await run(["sofle", "--identify"], t.place);
      assert.deepEqual(done.err, [], `identify: equal builds with a row for ${build.name} print nothing to standard error`);
      assert.equal(done.exitCode, 0, `identify: a row for ${build.name} agrees when two directories hold equal bytes`);
      assert.deepEqual(
        done.out.filter((line) => line.startsWith("match ")),
        [
          "match  sofle_right  2026-10-09-8b50040  8b50040  (last-known-good)",
          "match  sofle_right  2026-10-12-0e6bfa6  0e6bfa6  (latest)",
        ],
        "identify: two directories with equal bytes give two match lines, and each link stands beside its directory",
      );
      assert.ok(
        done.out.every((line) => !line.startsWith("match ") || ![LATEST_LINK, LAST_KNOWN_GOOD_LINK].includes(line.split("  ")[2])),
        "identify: no match line names a link in the column of the directory",
      );
    }
  });

  // A file that the tool cannot parse stops the tool. The tool cannot say
  // "no match" about bytes that it cannot read. Each case has one defect in
  // an otherwise good read-back, and the stop names the file and the reason.
  const defectBlock = 5;
  const defectAt = defectBlock * 512;
  const dropLastByte = (file: Buffer): Buffer => file.subarray(0, file.length - 1);
  const patchWord = (offset: number, value: number) => (file: Buffer): Buffer => {
    const copy = Buffer.from(file);
    copy.writeUInt32LE(value, defectAt + offset);
    return copy;
  };
  const copyAddress = (file: Buffer): Buffer => {
    const copy = Buffer.from(file);
    copy.writeUInt32LE(copy.readUInt32LE(defectAt - 512 + 12), defectAt + 12);
    return copy;
  };
  const unparsable: ReadonlyArray<readonly [string, (file: Buffer) => Buffer, RegExp]> = [
    ["the first magic number is wrong", patchWord(0, 0), /block 5: a magic number is wrong/],
    ["the second magic number is wrong", patchWord(4, 0), /block 5: a magic number is wrong/],
    ["the last magic number is wrong", patchWord(508, 0), /block 5: a magic number is wrong/],
    ["the payload size is 255", patchWord(16, 255), /block 5: the payload has 255 bytes/],
    ["the payload size is 512", patchWord(16, 512), /block 5: the payload has 512 bytes/],
    ["an address is not a multiple of 256", patchWord(12, 0x26080), /block 5: the address 0x26080 is not a multiple of 256/],
    ["the family ID is another one", patchWord(28, 0xe48bff56), /block 5: the family ID is 0xe48bff56/],
    ["the family flag is not set", patchWord(8, 0), /block 5: the family flag is not set/],
    ["the length is not a multiple of 512", dropLastByte, /not a whole number of 512-byte UF2 blocks/],
    ["the file is empty", () => Buffer.alloc(0), /has 0 bytes/],
    ["an address stands twice", copyAddress, /block 5: the address 0x[0-9a-f]+ stands twice/],
  ];
  for (const [defect, damage, reason] of unparsable) {
    await withRoot(async (t) => {
      const build = writeFakeUf2Build(t.firmwareRoot, "2026-10-12-0e6bfa6", COMMIT_B);
      writeFileSync(join(t.firmwareRoot, FLASH_LOG_FILE), logHeader + rowsText([testRow(build, "right", "sofle_right")]));
      writeFakeDrive(t.volumes, damage(makeReadBack(build.bytes.sofle_right)));

      const done = await run(["sofle", "--identify"], t.place);
      const message = done.err.join("\n");
      assert.equal(done.exitCode, 2, `identify: a read-back where ${defect} exits 2`);
      assert.deepEqual(done.out, [], `identify: a read-back where ${defect} prints nothing to standard output`);
      assert.ok(message.includes(READBACK_FILE), `identify: the stop for a read-back where ${defect} names ${READBACK_FILE}: ${message}`);
      assert.match(message, reason, `identify: the stop for a read-back where ${defect} says why`);
    });
  }

  // An image of firmware/ that does not parse stops the tool too, when the
  // read-back is good. The manifest agrees with the bad file, thus
  // `chooseFile` accepts the file and the parse is the only guard.
  await withRoot(async (t) => {
    const build = writeFakeUf2Build(t.firmwareRoot, "2026-10-12-0e6bfa6", COMMIT_B);
    const bad = Buffer.from(build.bytes.sofle_left);
    bad.writeUInt32LE(0xe48bff56, 28);
    const imagePath = join(build.dir, "sofle_left.uf2");
    writeFileSync(imagePath, bad);
    const manifestPath = join(build.dir, MANIFEST_FILE);
    writeFileSync(manifestPath, readFileSync(manifestPath, "utf8").replace(shaOf(build.bytes.sofle_left), shaOf(bad)));
    writeFileSync(join(t.firmwareRoot, FLASH_LOG_FILE), logHeader + rowsText([testRow(build, "right", "sofle_right")]));
    writeFakeDrive(t.volumes, makeReadBack(build.bytes.sofle_right));

    const done = await run(["sofle", "--identify"], t.place);
    assert.equal(done.exitCode, 2, "identify: an image of firmware/ that does not parse exits 2");
    assert.deepEqual(done.out, [], "identify: an image that does not parse leaves standard output empty");
    assert.ok(
      done.err.join("\n").includes(imagePath) && /family ID is 0xe48bff56/.test(done.err.join("\n")),
      `identify: the stop names the bad image file and the reason: ${JSON.stringify(done.err)}`,
    );
  });

  // The bootloader of the nice!nano writes its board ID, 0x239A00B3, in the
  // family ID field of each block of CURRENT.UF2. Each image of firmware/
  // carries the family ID of the nRF52840, 0xADA52840. Bootloader 0.6.0 on the
  // real board showed this on 2026-10-12. Each file must carry its own ID.
  const withFamily = (file: Buffer, family: number): Buffer => {
    const copy = Buffer.from(file);
    for (let at = 0; at < copy.length; at += TEST_UF2_BLOCK) copy.writeUInt32LE(family, at + 28);
    return copy;
  };
  const readBackFamilies: ReadonlyArray<readonly [number, 0 | 2, string]> = [
    [TEST_READBACK_FAMILY, 0, "the board ID of the nice!nano"],
    [0xada52840, 2, "the family ID of the nRF52840"],
  ];
  for (const [family, exitCode, what] of readBackFamilies) {
    await withRoot(async (t) => {
      const build = writeFakeUf2Build(t.firmwareRoot, "2026-10-12-0e6bfa6", COMMIT_B);
      writeFileSync(join(t.firmwareRoot, FLASH_LOG_FILE), logHeader + rowsText([testRow(build, "right", "sofle_right")]));
      writeFakeDrive(t.volumes, withFamily(makeReadBack(build.bytes.sofle_right), family));

      const done = await run(["sofle", "--identify"], t.place);
      assert.equal(done.exitCode, exitCode, `identify: a read-back with ${what} exits ${exitCode}: ${JSON.stringify(done.err)}`);
      if (exitCode === 2) {
        assert.match(
          done.err.join("\n"),
          /CURRENT\.UF2, block 0: the family ID is 0xada52840, and the bootloader of the nice!nano gives 0x239a00b3/,
          `identify: the stop for a read-back with ${what} names both IDs`,
        );
      }
    });
  }
  await withRoot(async (t) => {
    const build = writeFakeUf2Build(t.firmwareRoot, "2026-10-12-0e6bfa6", COMMIT_B);
    const bad = withFamily(build.bytes.sofle_left, TEST_READBACK_FAMILY);
    const imagePath = join(build.dir, "sofle_left.uf2");
    writeFileSync(imagePath, bad);
    const manifestPath = join(build.dir, MANIFEST_FILE);
    writeFileSync(manifestPath, readFileSync(manifestPath, "utf8").replace(shaOf(build.bytes.sofle_left), shaOf(bad)));
    writeFileSync(join(t.firmwareRoot, FLASH_LOG_FILE), logHeader + rowsText([testRow(build, "right", "sofle_right")]));
    writeFakeDrive(t.volumes, makeReadBack(build.bytes.sofle_right));

    const done = await run(["sofle", "--identify"], t.place);
    assert.equal(done.exitCode, 2, "identify: an image with the board ID of the nice!nano exits 2");
    assert.match(
      done.err.join("\n"),
      /sofle_left\.uf2, block 0: the family ID is 0x239a00b3, and an image of the nRF52840 has 0xada52840/,
      `identify: the stop for an image with the board ID names both IDs: ${JSON.stringify(done.err)}`,
    );
  });

  // A .uf2 file that maps to no image stops the tool: a file that the tool
  // skips can hide a match.
  await withRoot(async (t) => {
    const build = writeFakeUf2Build(t.firmwareRoot, "2026-10-12-0e6bfa6", COMMIT_B);
    writeFileSync(join(build.dir, "extra.uf2"), build.bytes.sofle_right);
    writeFileSync(join(t.firmwareRoot, FLASH_LOG_FILE), logHeader + rowsText([testRow(build, "right", "sofle_right")]));
    writeFakeDrive(t.volumes, makeReadBack(build.bytes.sofle_right));

    const done = await run(["sofle", "--identify"], t.place);
    assert.equal(done.exitCode, 2, "identify: a .uf2 file that maps to no image exits 2");
    assert.deepEqual(done.out, [], "identify: a .uf2 file that maps to no image leaves standard output empty");
    assert.ok(done.err.join("\n").includes("extra.uf2"), `identify: the stop names the file: ${JSON.stringify(done.err)}`);
  });

  // A read-back that does not cover an image never gives "no match". The stop
  // names each image as directory/image, sorted, and prints nothing to standard output.
  await withRoot(async (t) => {
    const old = writeFakeUf2Build(t.firmwareRoot, "2026-10-09-8b50040", COMMIT_A);
    const next = writeFakeUf2Build(t.firmwareRoot, "2026-10-12-0e6bfa6", COMMIT_B);
    writeFileSync(join(t.firmwareRoot, FLASH_LOG_FILE), logHeader + rowsText([testRow(next, "right", "sofle_right")]));
    writeFakeDrive(t.volumes, makeReadBack(null, 0x1000, 0x26100));

    const done = await run(["sofle", "--identify"], t.place);
    assert.equal(done.exitCode, 2, "identify: a read-back that ends before every image exits 2");
    assert.deepEqual(done.out, [], "identify: a read-back that does not cover the images prints nothing to standard output");
    const expected = [old.name, next.name].flatMap((name) => ["settings_reset", "sofle_left", "sofle_right"].map((image) => `${name}/${image}`));
    assert.ok(
      done.err.join("\n").includes(`does not cover ${expected.join(", ")}`),
      `identify: the stop names each uncovered image as directory/image, sorted: ${JSON.stringify(done.err)}`,
    );
  });

  // An image that the read-back does not cover does not block a match. The
  // read-back ends inside sofle_left and sofle_right, and it holds settings_reset.
  await withRoot(async (t) => {
    const old = writeFakeUf2Build(t.firmwareRoot, "2026-10-09-8b50040", COMMIT_A, "old");
    const next = writeFakeUf2Build(t.firmwareRoot, "2026-10-12-0e6bfa6", COMMIT_B, "next", { settings_reset: 1 });
    writeFileSync(join(t.firmwareRoot, FLASH_LOG_FILE), logHeader + rowsText([testRow(next, "right", "settings_reset")]));
    writeFakeDrive(t.volumes, makeReadBack(next.bytes.settings_reset, 0x1000, 0x26100));

    const done = await run(["sofle", "right", "--identify"], t.place);
    assert.deepEqual(done.err, [], "identify: an uncovered image leaves standard error empty when another image matches");
    assert.equal(done.exitCode, 0, "identify: an uncovered image does not block a match that agrees with the log");
    assert.deepEqual(
      done.out.filter((line) => line.startsWith("match ")),
      ["match  settings_reset  2026-10-12-0e6bfa6  0e6bfa6"],
      "identify: the match shows, and the uncovered images give no line",
    );
  });

  // A bad build directory stops the tool before the wait for the drive. The
  // person must not put the half in the bootloader to learn that a file is bad.
  await withRoot(async (t) => {
    const build = writeFakeUf2Build(t.firmwareRoot, "2026-10-12-0e6bfa6", COMMIT_B);
    const imagePath = join(build.dir, "sofle_left.uf2");
    const changed = Buffer.from(build.bytes.sofle_left);
    changed[40] ^= 0xff;
    writeFileSync(imagePath, changed);
    writeFileSync(join(t.firmwareRoot, FLASH_LOG_FILE), logHeader + rowsText([testRow(build, "right", "sofle_right")]));

    const done = await run(["sofle", "--identify"], t.place);
    const message = done.err.join("\n");
    assert.equal(done.exitCode, 2, "identify: a file that disagrees with its manifest exits 2 when no drive stands");
    assert.deepEqual(done.out, [], "identify: the stop before the wait prints nothing to standard output");
    assert.ok(
      message.includes(imagePath) && message.includes("does not agree with its manifest"),
      `identify: with no drive, the stop names the file that disagrees with its manifest: ${JSON.stringify(done.err)}`,
    );
  });

  // The log and the half. A match that does not agree with the last row of the
  // half gives exit 1 and the command that adds the right row. The command
  // must work: the test runs the words of the warning through `run`.
  const earlierRow = (build: FakeBuild, half: Half, image: FirmwareName): FlashRow => ({
    ...testRow(build, half, image),
    time: "2026-10-09T14:20:00Z",
  });
  const commandOfWarning = (out: readonly string[]): string[] => {
    const found = out.filter((line) => line.startsWith("warning: ") && line.includes("./scripts/flash.ts"));
    assert.equal(found.length, 1, `identify: one warning gives a command: ${JSON.stringify(out)}`);
    const text = /\.\/scripts\/flash\.ts (\S+(?: \S+)*?)\. Add /.exec(found[0]);
    assert.ok(text !== null, `identify: the warning holds a command that ends with a full stop: ${found[0]}`);
    return (text as RegExpExecArray)[1].split(" ");
  };
  await withRoot(async (t) => {
    const older = writeFakeUf2Build(t.firmwareRoot, "2026-10-09-8b50040", COMMIT_A);
    const newer = writeFakeUf2Build(t.firmwareRoot, "2026-10-12-0e6bfa6", COMMIT_B);
    const logPath = join(t.firmwareRoot, FLASH_LOG_FILE);
    writeFileSync(logPath, logHeader + rowsText([earlierRow(older, "right", "sofle_right")]));
    writeFakeDrive(t.volumes, makeReadBack(newer.bytes.sofle_right));

    const done = await run(["sofle", "--identify"], t.place);
    assert.deepEqual(done.err, [], "identify: a disagreement prints nothing to standard error");
    assert.equal(done.exitCode, 1, "identify: a match that differs from the last row of the half exits 1");
    assert.ok(
      done.out.some((line) => line.startsWith("log    right  ") && line.endsWith("(differs)")),
      `identify: the log line says that the row differs: ${JSON.stringify(done.out)}`,
    );
    const warnings = done.out.filter((line) => line.startsWith("warning: "));
    assert.equal(warnings.length, 1, "identify: a disagreement gives one warning");
    assert.ok(
      warnings[0].includes("./scripts/flash.ts sofle right --already-flashed --firmware 2026-10-12-0e6bfa6. "),
      `identify: the warning gives the command with the newer build: ${warnings[0]}`,
    );
    assert.ok(warnings[0].includes("--flashed-at"), "identify: the warning names --flashed-at");
    assert.equal(done.out.at(-1), resetReminder, "identify: a disagreement: the reminder is the last line, after the warning");

    const record = await run(commandOfWarning(done.out), t.place);
    assert.deepEqual(record.err, [], `identify: the command of the warning runs without a stop: ${JSON.stringify(record.err)}`);
    assert.equal(record.exitCode, 0, "identify: the command of the warning exits 0");
    const added = readLog(boardOf(SOFLE, t.place)).at(-1) as FlashRow;
    assert.deepEqual(
      [added.half, added.image, added.directory, added.source],
      ["right", "sofle_right", newer.name, "by hand"],
      "identify: the command adds a right row for the newer build with the source by hand",
    );

    const again = await run(["sofle", "--identify"], t.place);
    assert.equal(again.exitCode, 0, "identify: the read-back agrees after the command adds the row");
    assert.ok(again.out.some((line) => line.endsWith("(agrees)")), "identify: the log line says (agrees) after the command");
  });

  // A half with no row in the log: the log line says so, and the warning gives
  // the command for that half. A row of the other half does not count.
  await withRoot(async (t) => {
    const build = writeFakeUf2Build(t.firmwareRoot, "2026-10-12-0e6bfa6", COMMIT_B);
    writeFileSync(join(t.firmwareRoot, FLASH_LOG_FILE), logHeader + rowsText([earlierRow(build, "left", "sofle_left")]));
    writeFakeDrive(t.volumes, makeReadBack(build.bytes.sofle_right));

    const done = await run(["sofle", "--identify"], t.place);
    assert.deepEqual(done.err, [], "identify: a half with no row prints nothing to standard error");
    assert.equal(done.exitCode, 1, "identify: a half with no row exits 1");
    assert.ok(done.out.includes("log    right  no row"), `identify: the log line says no row: ${JSON.stringify(done.out)}`);
    assert.deepEqual(
      commandOfWarning(done.out),
      ["sofle", "right", "--already-flashed", "--firmware", build.name],
      "identify: the warning gives the command for the half that has no row",
    );
    assert.equal(done.out.at(-1), resetReminder, "identify: a half with no row: the reminder is the last line, after the warning");
  });

  // settings_reset: the command carries --settings-reset, and it works. The row
  // that it adds has the image settings_reset.
  await withRoot(async (t) => {
    const older = writeFakeUf2Build(t.firmwareRoot, "2026-10-09-8b50040", COMMIT_A);
    const newer = writeFakeUf2Build(t.firmwareRoot, "2026-10-12-0e6bfa6", COMMIT_B);
    writeFileSync(join(t.firmwareRoot, FLASH_LOG_FILE), logHeader + rowsText([earlierRow(older, "right", "sofle_right")]));
    writeFakeDrive(t.volumes, makeReadBack(newer.bytes.settings_reset));

    const done = await run(["sofle", "right", "--identify"], t.place);
    assert.deepEqual(done.err, [], "identify: a settings_reset disagreement prints nothing to standard error");
    assert.equal(done.exitCode, 1, "identify: a settings_reset read-back that differs from the last row exits 1");
    const args = commandOfWarning(done.out);
    assert.deepEqual(
      args,
      ["sofle", "right", "--settings-reset", "--already-flashed", "--firmware", newer.name],
      "identify: the command for settings_reset holds --settings-reset",
    );

    const record = await run(args, t.place);
    assert.deepEqual(record.err, [], `identify: the settings_reset command runs without a stop: ${JSON.stringify(record.err)}`);
    assert.equal(record.exitCode, 0, "identify: the settings_reset command exits 0");
    const added = readLog(boardOf(SOFLE, t.place)).at(-1) as FlashRow;
    assert.deepEqual(
      [added.half, added.image, added.directory, added.source],
      ["right", "settings_reset", newer.name, "by hand"],
      "identify: the settings_reset command adds a row with the image settings_reset",
    );
  });

  // The directory of the command. Builds with equal bytes all match. The
  // command names the target of latest first, then the target of
  // last-known-good, then the build whose name sorts last.
  const chooseCases: ReadonlyArray<{
    readonly label: string;
    readonly links: Readonly<Record<string, number>>;
    readonly expected: number;
  }> = [
    { label: "latest beats last-known-good and the order of names", links: { [LATEST_LINK]: 1, [LAST_KNOWN_GOOD_LINK]: 0 }, expected: 1 },
    { label: "last-known-good beats the order of names when no latest stands", links: { [LAST_KNOWN_GOOD_LINK]: 0 }, expected: 0 },
    { label: "the name that sorts last wins when no link stands", links: {}, expected: 2 },
  ];
  for (const chooseCase of chooseCases) {
    await withRoot(async (t) => {
      const builds = ["2026-10-09-aaaaaaa", "2026-10-10-bbbbbbb", "2026-10-11-ccccccc"].map((name) =>
        writeFakeUf2Build(t.firmwareRoot, name, COMMIT_B, "same"),
      );
      const stale = writeFakeUf2Build(t.firmwareRoot, "2026-10-01-ddddddd", COMMIT_A, "other");
      for (const [link, index] of Object.entries(chooseCase.links)) writeLink(t.firmwareRoot, link, builds[index].name);
      writeFileSync(join(t.firmwareRoot, FLASH_LOG_FILE), logHeader + rowsText([earlierRow(stale, "right", "sofle_right")]));
      writeFakeDrive(t.volumes, makeReadBack(builds[0].bytes.sofle_right));

      const done = await run(["sofle", "--identify"], t.place);
      assert.equal(done.exitCode, 1, `identify: ${chooseCase.label}: a row of another build exits 1`);
      assert.deepEqual(
        commandOfWarning(done.out),
        ["sofle", "right", "--already-flashed", "--firmware", builds[chooseCase.expected].name],
        `identify: ${chooseCase.label}`,
      );
    });
  }

  // The last name is the last in code-unit order, not in the order of a locale.
  // `build-B` (0x42) sorts before `build-a` (0x61) in code units. A locale
  // order puts `build-B` last, and it changes from one machine to another.
  await withRoot(async (t) => {
    const upper = writeFakeUf2Build(t.firmwareRoot, "build-B", COMMIT_B, "same");
    const lower = writeFakeUf2Build(t.firmwareRoot, "build-a", COMMIT_B, "same");
    const stale = writeFakeUf2Build(t.firmwareRoot, "build-0", COMMIT_A, "other");
    writeFileSync(join(t.firmwareRoot, FLASH_LOG_FILE), logHeader + rowsText([earlierRow(stale, "right", "sofle_right")]));
    writeFakeDrive(t.volumes, makeReadBack(upper.bytes.sofle_right));

    const done = await run(["sofle", "--identify"], t.place);
    assert.equal(done.exitCode, 1, "identify: builds named by case: a row of another build exits 1");
    assert.deepEqual(
      commandOfWarning(done.out),
      ["sofle", "right", "--already-flashed", "--firmware", lower.name],
      "identify: the last name is the last in code-unit order, thus build-a sorts after build-B",
    );
  });

  // The wrong half: a half that runs the image of the other half gets a
  // warning and the command to flash its own image. No --already-flashed
  // command stands in the output, because that option cannot record the fault.
  for (const [half, wrong, other] of [
    ["left", "sofle_right", "right"],
    ["right", "sofle_left", "left"],
  ] as const) {
    await withRoot(async (t) => {
      const build = writeFakeUf2Build(t.firmwareRoot, "2026-10-12-0e6bfa6", COMMIT_B);
      writeFileSync(join(t.firmwareRoot, FLASH_LOG_FILE), logHeader + rowsText([earlierRow(build, half, wrong === "sofle_left" ? "sofle_right" : "sofle_left")]));
      writeFakeDrive(t.volumes, makeReadBack(build.bytes[wrong]));

      const done = await run(["sofle", half, "--identify"], t.place);
      assert.deepEqual(done.err, [], `identify: the ${half} half with the ${other} image prints nothing to standard error`);
      assert.equal(done.exitCode, 1, `identify: the ${half} half with the image of the ${other} half exits 1`);
      const warnings = done.out.filter((line) => line.startsWith("warning: "));
      assert.equal(warnings.length, 1, `identify: the wrong ${half} half gives one warning`);
      assert.ok(
        warnings[0].includes(`The ${half} half runs ${wrong}, the image of the other half.`) &&
          warnings[0].includes(`./scripts/flash.ts sofle ${half}.`),
        `identify: the warning names the image of the other half and gives the command to flash the ${half} half: ${warnings[0]}`,
      );
      assert.ok(
        done.out.every((line) => !line.includes("--already-flashed")),
        `identify: the wrong ${half} half gives no --already-flashed command: ${JSON.stringify(done.out)}`,
      );
      assert.equal(done.out.at(-1), resetReminder, `identify: the wrong ${half} half: the reminder is the last line, after the warning`);
    });
  }

  // A settings_reset read-back with no half named: the bytes do not say which
  // half this is. The warning gives both commands and no --already-flashed command.
  await withRoot(async (t) => {
    const build = writeFakeUf2Build(t.firmwareRoot, "2026-10-12-0e6bfa6", COMMIT_B);
    writeFileSync(join(t.firmwareRoot, FLASH_LOG_FILE), logHeader + rowsText([earlierRow(build, "right", "sofle_right")]));
    writeFakeDrive(t.volumes, makeReadBack(build.bytes.settings_reset));

    const done = await run(["sofle", "--identify"], t.place);
    assert.deepEqual(done.err, [], "identify: a settings_reset read-back with no half prints nothing to standard error");
    assert.equal(done.exitCode, 1, "identify: a settings_reset read-back with no half exits 1");
    const warnings = done.out.filter((line) => line.startsWith("warning: "));
    assert.equal(warnings.length, 1, "identify: a settings_reset read-back with no half gives one warning");
    assert.ok(
      warnings[0].includes("./scripts/flash.ts sofle left --identify") && warnings[0].includes("./scripts/flash.ts sofle right --identify"),
      `identify: the warning gives the command for each half: ${warnings[0]}`,
    );
    assert.ok(
      done.out.every((line) => !line.includes("--already-flashed")),
      `identify: no output line holds --already-flashed: ${JSON.stringify(done.out)}`,
    );
    assert.equal(done.out.at(-1), resetReminder, "identify: a settings_reset read-back with no half: the reminder is the last line, after the warning");
  });

  // The drive stops the tool. No drive, two drives, and a drive with no
  // CURRENT.UF2 each give exit 2, no standard output, and a message that says why.
  {
    const stops: readonly {
      readonly label: string;
      readonly setup: (t: TestRoot) => void;
      readonly message: RegExp;
    }[] = [
      { label: "no drive", setup: () => undefined, message: /no drive that starts with NICENANO/ },
      {
        label: "two drives",
        setup: (t) => {
          const readBack = makeReadBack(null);
          for (const name of [DRIVE_PREFIX, `${DRIVE_PREFIX} 1`]) {
            const drive = join(t.volumes, name);
            mkdirSync(drive);
            writeFileSync(join(drive, UF2_INFO_FILE), "UF2 Bootloader\n");
            writeFileSync(join(drive, READBACK_FILE), readBack);
          }
        },
        message: /more than one drive[^]*NICENANO, NICENANO 1/,
      },
      {
        label: "a drive with no CURRENT.UF2",
        setup: (t) => {
          writeFakeDrive(t.volumes, null);
        },
        message: /NICENANO has no CURRENT\.UF2, thus the script cannot read the half/,
      },
    ];
    for (const stop of stops) {
      await withRoot(async (t) => {
        writeFakeUf2Build(t.firmwareRoot, "2026-10-12-0e6bfa6", COMMIT_B);
        stop.setup(t);
        const done = await run(["sofle", "--identify"], t.place);
        assert.equal(done.exitCode, 2, `identify: ${stop.label} exits 2`);
        assert.deepEqual(done.out, [], `identify: ${stop.label} prints nothing to standard output`);
        assert.ok(stop.message.test(done.err.join("\n")), `identify: ${stop.label} says why: ${JSON.stringify(done.err)}`);
      });
    }
  }

  // --- identify: the builds of the other keyboard -----------------------------
  // Each half of both keyboards shows the same NICENANO drive. The tool
  // compares the read-back with the builds of both keyboards, and it says when
  // the half runs an image of the other keyboard.
  await withRoot(async (t) => {
    const corneRoot = join(t.root, "firmware", "corne");
    writeFakeUf2Build(t.firmwareRoot, "2026-10-12-0e6bfa6", COMMIT_B);
    const corne = writeFakeUf2Build(corneRoot, "2026-11-19-a328685", COMMIT_A, "2026-11-19-a328685", {}, CORNE);
    writeLink(corneRoot, LATEST_LINK, corne.name);
    writeFakeDrive(t.volumes, makeReadBack(corne.bytes.corne_right));

    const done = await run(["sofle", "--identify"], t.place);
    assert.deepEqual(done.err, [], "identify: a half of the Corne under the Sofle prints nothing to standard error");
    assert.equal(done.exitCode, 1, "identify: a half of the Corne under a command of the Sofle exits 1");
    assert.deepEqual(
      done.out.filter((line) => line.startsWith("match ")),
      ["match  corne_right  firmware/corne/2026-11-19-a328685  8b50040  (latest)"],
      `identify: the match line names the image and the directory of the Corne: ${JSON.stringify(done.out)}`,
    );
    const warnings = done.out.filter((line) => line.startsWith("warning: "));
    assert.equal(warnings.length, 1, `identify: one warning names the other keyboard: ${JSON.stringify(done.out)}`);
    assert.ok(
      warnings[0].includes("an image of the Corne") && warnings[0].includes("./scripts/flash.ts corne --identify"),
      `identify: the warning names the Corne and gives its command: ${warnings[0]}`,
    );
    assert.ok(!done.out.some((line) => line.startsWith("log ")), "identify: no log line, because no log of the Sofle holds a half of the Corne");
    assert.equal(done.out.at(-1), resetReminder, "identify: the last line tells the person to reset or disconnect the half");
  });

  // A half of the Corne under a command of the Corne: the match agrees with the
  // log of the Corne. With no row, the warning gives the record of the Corne.
  await withRoot(async (t) => {
    const corneRoot = join(t.root, "firmware", "corne");
    writeFakeUf2Build(t.firmwareRoot, "2026-10-12-0e6bfa6", COMMIT_B);
    const corne = writeFakeUf2Build(corneRoot, "2026-11-19-a328685", COMMIT_A, "2026-11-19-a328685", {}, CORNE);
    const corneLog = join(corneRoot, FLASH_LOG_FILE);
    writeFileSync(corneLog, corneLogHeader + rowsText([testRow(corne, "left", "corne_left")]));
    writeFakeDrive(t.volumes, makeReadBack(corne.bytes.corne_left));

    const done = await run(["corne", "--identify"], t.place);
    assert.deepEqual(done.err, [], "identify: a half of the Corne prints nothing to standard error");
    assert.equal(done.exitCode, 0, `identify: a left half of the Corne that agrees with the log of the Corne exits 0: ${JSON.stringify(done.out)}`);
    assert.deepEqual(
      done.out.filter((line) => line.startsWith("match ")),
      ["match  corne_left  2026-11-19-a328685  8b50040"],
      "identify: the match of the Corne names the directory in firmware/corne/",
    );
    assert.ok(
      done.out.includes("log    left  2026-10-12T22:23:56Z  corne_left  2026-11-19-a328685  tool  (agrees)"),
      `identify: the log of the Corne agrees: ${JSON.stringify(done.out)}`,
    );

    writeFileSync(corneLog, corneLogHeader);
    const noRow = await run(["corne", "--identify"], t.place);
    assert.equal(noRow.exitCode, 1, "identify: a half of the Corne with no row exits 1");
    assert.ok(
      noRow.out.some((line) => line.startsWith("warning: ") && line.includes("./scripts/flash.ts corne left --already-flashed --firmware 2026-11-19-a328685.")),
      `identify: the warning gives the record command of the Corne: ${JSON.stringify(noRow.out)}`,
    );
  });

  // settings_reset is the same file for both keyboards. It names no keyboard,
  // thus it gives no warning about the other keyboard.
  await withRoot(async (t) => {
    const corneRoot = join(t.root, "firmware", "corne");
    const sofle = writeFakeUf2Build(t.firmwareRoot, "2026-11-19-a328685", COMMIT_A, "one run");
    writeFakeUf2Build(corneRoot, "2026-11-19-a328685", COMMIT_A, "one run", {}, CORNE);
    writeFileSync(join(t.firmwareRoot, FLASH_LOG_FILE), logHeader + rowsText([testRow(sofle, "right", "settings_reset")]));
    writeFakeDrive(t.volumes, makeReadBack(sofle.bytes.settings_reset));

    const done = await run(["sofle", "right", "--identify"], t.place);
    assert.equal(done.exitCode, 0, `identify: a shared settings_reset agrees with the log of the Sofle: ${JSON.stringify(done.out)}`);
    assert.deepEqual(
      done.out.filter((line) => line.startsWith("match ")),
      ["match  settings_reset  2026-11-19-a328685  8b50040"],
      "identify: the settings_reset of the Corne gives no match line",
    );
    assert.deepEqual(done.out.filter((line) => line.startsWith("warning: ")), [], "identify: a shared settings_reset gives no warning");
  });

  // No firmware/corne/ yet: a command of the Corne reads no build of its own,
  // and it does not stop.
  await withRoot(async (t) => {
    writeFakeUf2Build(t.firmwareRoot, "2026-10-12-0e6bfa6", COMMIT_B);
    writeFakeDrive(t.volumes, makeReadBack(null));
    const done = await run(["corne", "--identify"], t.place);
    assert.deepEqual(done.err, [], "identify: a Corne with no firmware/corne/ prints nothing to standard error");
    assert.equal(done.exitCode, 1, "identify: no match exits 1");
    assert.ok(
      done.out.includes("no build in firmware/corne/ or in firmware/sofle/ matches the bytes of the half"),
      `identify: the line names the directories of both keyboards: ${JSON.stringify(done.out)}`,
    );
  });

  // A bad file stops the tool before the wait, in the directory of either keyboard.
  await withRoot(async (t) => {
    const corneRoot = join(t.root, "firmware", "corne");
    const sofle = writeFakeUf2Build(t.firmwareRoot, "2026-10-12-0e6bfa6", COMMIT_B);
    const corne = writeFakeUf2Build(corneRoot, "2026-11-19-a328685", COMMIT_A, "2026-11-19-a328685", {}, CORNE);
    writeFileSync(join(corne.dir, "corne_left.uf2"), sofle.bytes.sofle_left);
    const badCorne = await run(["sofle", "--identify"], t.place);
    assert.equal(badCorne.exitCode, 2, "identify: a file of firmware/corne/ that does not agree with its manifest stops the Sofle too");
    assert.match(badCorne.err.join("\n"), /corne_left\.uf2 does not agree/, "identify: the stop names the file of the Corne");
    assert.deepEqual(badCorne.out, [], "identify: the stop comes before the wait for the drive");

    writeFileSync(join(corne.dir, "corne_left.uf2"), corne.bytes.corne_left);
    writeFileSync(join(sofle.dir, "corne_right.uf2"), corne.bytes.corne_right);
    const foreign = await run(["sofle", "--identify"], t.place);
    assert.equal(foreign.exitCode, 2, "identify: an image of the Corne in firmware/sofle/ stops the tool");
    assert.match(foreign.err.join("\n"), /corne_right\.uf2 is not an image of the Sofle/, "identify: the stop names the file and the keyboard");
  });

  // --- identify: the tool shows the time that remains while it waits for the drive ---
  // The lines name the half only when the person named it. With no half, the
  // image names the half later, thus the lines say "the half".
  for (const named of [null, "left", "right"] as const) {
    await withRoot(async (t) => {
      writeFakeUf2Build(t.firmwareRoot, "2026-10-12-0e6bfa6", COMMIT_B);
      const place: Place = { ...t.place, openTimeoutMs: 500, tickMs: 100 };
      const done = await run(named === null ? ["sofle", "--identify"] : ["sofle", named, "--identify"], place);
      const whose = named === null ? "the half" : `the ${named} half`;
      assert.equal(done.exitCode, 2, `identify ${named ?? "with no half"}: no drive exits 2`);
      assert.deepEqual(
        t.events,
        [
          `waiting up to 0.5 s for the NICENANO drive of ${whose}. Double-tap the reset button of ${whose}.`,
          `still waiting for the NICENANO drive of ${whose}. 0.4 s remain.`,
          `still waiting for the NICENANO drive of ${whose}. 0.3 s remain.`,
          `still waiting for the NICENANO drive of ${whose}. 0.2 s remain.`,
          `still waiting for the NICENANO drive of ${whose}. 0.1 s remain.`,
        ],
        `identify ${named ?? "with no half"}: the wait names ${whose}, with one line for each tick`,
      );
    });
  }

  // The read has a bound. A CURRENT.UF2 that no writer feeds (a FIFO) blocks a
  // read for ever. The tool must give up after the bound, exit 2, and name the
  // file and the bound. The test has its own guard, thus a tool with no bound
  // fails the test and does not hang the self-test.
  await withRoot(async (t) => {
    writeFakeUf2Build(t.firmwareRoot, "2026-10-12-0e6bfa6", COMMIT_B);
    const drive = writeFakeDrive(t.volumes, null);
    const fifo = join(drive, READBACK_FILE);
    assert.equal(spawnSync("mkfifo", [fifo]).status, 0, "identify: mkfifo makes the slow CURRENT.UF2");
    const started = Date.now();
    let guard: NodeJS.Timeout | undefined;
    const done = await Promise.race([
      run(["sofle", "--identify"], t.place),
      new Promise<null>((resolve) => {
        guard = setTimeout(() => resolve(null), TEST_READ_GUARD_MS);
      }),
    ]);
    clearTimeout(guard);
    if (done === null) {
      unblockFifo(fifo);
      assert.fail(`identify: a read that never ends did not stop within ${TEST_READ_GUARD_MS} ms`);
    }
    assert.equal(done.exitCode, 2, "identify: a read that passes its time limit exits 2");
    assert.deepEqual(done.out, [], "identify: a read that passes its time limit prints nothing to standard output");
    const message = done.err.join("\n");
    assert.ok(message.includes(READBACK_FILE), `identify: the stop names ${READBACK_FILE}: ${message}`);
    assert.ok(message.includes(`${TEST_TIMEOUT_MS} ms`), `identify: the stop names the bound of ${TEST_TIMEOUT_MS} ms: ${message}`);
    assert.ok(Date.now() - started < TEST_TIMEOUT_MS * 4, "identify: the stop comes soon after the bound");
  });

  // The read keeps at most 4 MiB. A CURRENT.UF2 of 4 MiB and 512 bytes, which
  // is valid UF2, stops the tool, and the message names the limit.
  await withRoot(async (t) => {
    writeFakeUf2Build(t.firmwareRoot, "2026-10-12-0e6bfa6", COMMIT_B);
    const blocks = (4 * 1024 * 1024) / TEST_UF2_BLOCK + 1;
    const readBack = makeReadBack(null, TEST_READBACK_START, TEST_READBACK_START + blocks * TEST_UF2_PAYLOAD);
    assert.equal(readBack.length, 4 * 1024 * 1024 + TEST_UF2_BLOCK, "identify: the oversize read-back is 4 MiB and one block");
    writeFakeDrive(t.volumes, readBack);

    const done = await run(["sofle", "--identify"], t.place);
    assert.equal(done.exitCode, 2, "identify: a read-back over the size limit exits 2");
    assert.deepEqual(done.out, [], "identify: a read-back over the size limit prints nothing to standard output");
    const message = done.err.join("\n");
    assert.ok(message.includes(READBACK_FILE) && message.includes(String(4 * 1024 * 1024)), `identify: the stop names the file and the limit: ${message}`);
  });

  // A CURRENT.UF2 that cat cannot read (here, a directory) stops the tool with
  // the words of cat.
  await withRoot(async (t) => {
    writeFakeUf2Build(t.firmwareRoot, "2026-10-12-0e6bfa6", COMMIT_B);
    const drive = writeFakeDrive(t.volumes, null);
    mkdirSync(join(drive, READBACK_FILE));

    const done = await run(["sofle", "--identify"], t.place);
    assert.equal(done.exitCode, 2, "identify: a CURRENT.UF2 that cat cannot read exits 2");
    assert.deepEqual(done.out, [], "identify: a CURRENT.UF2 that cat cannot read prints nothing to standard output");
    assert.ok(/cat could not read .*CURRENT\.UF2: .*directory/.test(done.err.join("\n")), `identify: the stop gives the words of cat: ${JSON.stringify(done.err)}`);
  });

  // The tool writes no file, and the read-back never reaches the output. Three
  // worlds: an agreement (exit 0), a disagreement (exit 1), and a stop in the
  // parse (exit 2). In each, nothing under the root changes (the log, the fake
  // drive, and firmware/ included), and no line of the output holds the marker
  // from the first page of storage_partition or from a filler block, in hex,
  // in base64, or as raw bytes.
  {
    const worlds: readonly {
      readonly label: string;
      readonly exitCode: number;
      readonly rows: (build: FakeBuild) => FlashRow[];
      readonly damage: (readBack: Buffer) => Buffer;
    }[] = [
      { label: "an agreement", exitCode: 0, rows: (build) => [testRow(build, "right", "sofle_right")], damage: (readBack) => readBack },
      { label: "a disagreement", exitCode: 1, rows: () => [], damage: (readBack) => readBack },
      {
        label: "a stop in the parse",
        exitCode: 2,
        rows: (build) => [testRow(build, "right", "sofle_right")],
        damage: (readBack) => {
          const bad = Buffer.from(readBack);
          bad.writeUInt32LE(0x12345678, 3 * TEST_UF2_BLOCK + 28);
          return bad;
        },
      },
    ];
    for (const world of worlds) {
      await withRoot(async (t) => {
        const build = writeFakeUf2Build(t.firmwareRoot, "2026-10-12-0e6bfa6", COMMIT_B);
        writeLink(t.firmwareRoot, LATEST_LINK, build.name);
        writeFileSync(join(t.firmwareRoot, FLASH_LOG_FILE), logHeader + rowsText(world.rows(build)));
        const marked = markReadBack(makeReadBack(build.bytes.sofle_right));
        assert.ok(marked.includes(TEST_MARKER), `identify: ${world.label}: the read-back holds the marker`);
        writeFakeDrive(t.volumes, world.damage(marked));
        const before = snapshotTree(t.root);

        const done = await run(["sofle", "--identify"], t.place);
        assert.equal(done.exitCode, world.exitCode, `identify: ${world.label} exits ${world.exitCode}: ${JSON.stringify([...done.out, ...done.err])}`);
        assert.deepEqual(snapshotTree(t.root), before, `identify: ${world.label} writes no file and changes no file`);
        const seen = [...done.out, ...done.err];
        assert.ok(seen.length > 0, `identify: ${world.label} prints a line`);
        const forms = [
          TEST_MARKER.toString("hex"),
          TEST_MARKER.toString("hex").toUpperCase(),
          TEST_MARKER.toString("base64"),
          TEST_MARKER.toString("latin1"),
        ];
        for (const line of seen) {
          for (const form of forms) {
            assert.ok(!line.includes(form), `identify: ${world.label}: no line holds the marker as ${JSON.stringify(form)}: ${JSON.stringify(line)}`);
          }
        }
      });
    }
  }

  console.log("self-test: all assertions passed");
}

/**
 * Build the `westAt` function of a git repository.
 *
 * @param root The root of the repository.
 * @returns A function that gives the text of `config/west.yml` at a commit, or
 *   null when git cannot give it.
 */
export function gitWestAt(root: string): (commit: string) => string | null {
  return (commit) => {
    const done = runChild("git", ["show", `${commit}:config/west.yml`], { cwd: root, acceptStatus: true });
    return done.status === 0 ? done.stdout : null;
  };
}

/**
 * Build the `otherCheckouts` function of a repository.
 *
 * @param root The root of this checkout.
 * @returns A function that lists the other worktrees.
 */
export function gitOtherCheckouts(root: string): () => OtherCheckout[] {
  return () => {
    const done = runChild("git", ["worktree", "list", "--porcelain", "-z"], { cwd: root, acceptStatus: true });
    if (done.status !== 0) {
      throw new Error(`git worktree list failed: ${(done.stderr ?? "").trim() || `exit ${done.status}`}`);
    }
    const here = realPathOrNull(root);
    const checkouts: OtherCheckout[] = [];
    // With -z, git ends each field with NUL and each record with an empty field.
    for (const record of done.stdout.split("\0\0")) {
      const fields = record.split("\0").filter((field) => field !== "");
      if (fields.includes(WORKTREE_BARE_FIELD)) continue;
      const pathField = fields.find((field) => field.startsWith(WORKTREE_PATH_PREFIX));
      if (pathField === undefined) continue;
      const path = pathField.slice(WORKTREE_PATH_PREFIX.length);
      // A path that cannot resolve is a worktree whose directory is gone: it is not this one.
      if (here !== null && realPathOrNull(path) === here) continue;
      const branchField = fields.find((field) => field.startsWith(WORKTREE_BRANCH_PREFIX));
      checkouts.push({
        path,
        branch: branchField === undefined ? null : branchField.slice(WORKTREE_BRANCH_PREFIX.length),
      });
    }
    return checkouts;
  };
}

/** The start of the field that gives the path of a worktree in `git worktree list --porcelain`. */
const WORKTREE_PATH_PREFIX = "worktree ";

/** The start of the field that gives the branch of a worktree. The field is absent for a detached HEAD. */
const WORKTREE_BRANCH_PREFIX = "branch refs/heads/";

/** The field that marks a bare repository, which has no files to compare. */
const WORKTREE_BARE_FIELD = "bare";

/**
 * Resolve a path to its real path.
 *
 * @param path The path.
 * @returns The real path, or null when the path does not resolve.
 */
function realPathOrNull(path: string): string | null {
  try {
    return realpathSync(path);
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// The entry point
// ---------------------------------------------------------------------------

/** What a run of the script gives back. `main` prints it. */
export interface RunResult {
  /** 0 for done, 1 for a warning of --status, 2 for a stop. */
  readonly exitCode: 0 | 1 | 2;
  /** The lines for standard output. */
  readonly out: readonly string[];
  /** The lines for standard error. */
  readonly err: readonly string[];
}

/**
 * Build the real world: the `/Volumes` of macOS, the `firmware/` of this
 * checkout, the real clock, and git. The real `say` prints a line to standard
 * output at once.
 *
 * @returns The `Place` that `main` gives to the commands.
 */
export function realPlace(): Place {
  return {
    firmwareRoot: join(repoRoot(), FIRMWARE_ROOT),
    cwd: process.cwd(),
    volumes: VOLUMES_DIR,
    openTimeoutMs: OPEN_TIMEOUT_MS,
    closeTimeoutMs: CLOSE_TIMEOUT_MS,
    readTimeoutMs: READ_TIMEOUT_MS,
    pollMs: POLL_MS,
    tickMs: TICK_MS,
    say: (line) => console.log(line),
    now: () => new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
    westAt: gitWestAt(repoRoot()),
    otherCheckouts: gitOtherCheckouts(repoRoot()),
  };
}

/**
 * Do the work of one command line, and say what to print.
 *
 * @param args The command line after the name of the script.
 * @param place The world to act on.
 * @returns The exit code and the lines to print.
 */
export async function run(args: readonly string[], place: Place): Promise<RunResult> {
  try {
    const command = parseArgs(args);
    switch (command.kind) {
      case "flash":
        return { exitCode: 0, out: describeRow(await flash(command, place), boardOf(command.keyboard, place), "flashed"), err: [] };
      case "both": {
        const [first, second] = await flashBoth(command, place);
        return {
          exitCode: 0,
          out: [...describeRow(first, boardOf(command.keyboard, place), "flashed"), ...describeRow(second, boardOf(command.keyboard, place), "flashed")],
          err: [],
        };
      }
      case "already-flashed":
        return { exitCode: 0, out: describeRow(recordFlash(command, place), boardOf(command.keyboard, place), "recorded"), err: [] };
      case "status": {
        const report = status(command.keyboard, place);
        const warnings = report.warnings.map((warning) => `${WARNING_PREFIX}${warning}`);
        return { exitCode: report.warnings.length > 0 ? 1 : 0, out: [...report.lines, ...warnings], err: [] };
      }
      case "identify": {
        const report = await identify(command, place);
        const warnings = report.warnings.map((warning) => `${WARNING_PREFIX}${warning}`);
        return { exitCode: report.exitCode, out: [...report.lines, ...warnings, RESET_REMINDER], err: [] };
      }
      case "self-test":
        throw new Error(`${SELF_TEST_OPTION} runs from main, not from run`);
    }
  } catch (error) {
    return { exitCode: 2, out: [], err: [error instanceof Error ? error.message : String(error)] };
  }
}

/**
 * Say what a flash or a record did.
 *
 * @param row The row that the command added.
 * @param board The keyboard that the command acted on.
 * @param verb `flashed` for a flash, or `recorded` for a record by hand.
 * @returns The lines to print.
 */
function describeRow(row: FlashRow, board: Board, verb: "flashed" | "recorded"): string[] {
  return [
    verb === "flashed"
      ? `flashed ${row.image}.uf2 to the ${row.half} half`
      : `recorded ${row.image}.uf2 on the ${row.half} half, with the source by hand`,
    `  directory  ${row.directory}`,
    `  commit     ${row.commit}`,
    `  sha256     ${row.sha256}`,
    `  log        ${logPathOf(board)}`,
  ];
}

/** Run the script. */
async function main(): Promise<void> {
  const args = process.argv.slice(2);
  if (args.length === 1 && args[0] === SELF_TEST_OPTION) {
    await selfTest();
    return;
  }
  const result = await run(args, realPlace());
  for (const line of result.out) console.log(line);
  for (const line of result.err) console.error(line);
  process.exitCode = result.exitCode;
}

if (runsAsEntryPoint(import.meta.url, process.argv[1])) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 2;
  });
}
