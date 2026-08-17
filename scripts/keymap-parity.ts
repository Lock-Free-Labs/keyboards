#!/usr/bin/env -S npx tsx
/**
 * Say whether the wireless Corne keymap matches the wired Sofle export.
 *
 * The wired Sofle keymap lives in `vial/` as a Vial `.vil` export. The wireless
 * Corne keymap lives in `zmk-config-corne/config/corne.keymap`. The two must
 * carry the same keymap at every key position the two keyboards share. Today
 * they do not, so `--check` is red. The README lists every position that
 * differs. Nothing else holds the two keymaps together, so an edit to either
 * one can part them in silence. This script names every position where they
 * part, and the fix lands in the repository that holds the keymap.
 *
 * The Sofle holds 58 keys and 2 encoders. The Corne holds 42 keys. So 126
 * positions are shared, which is 42 positions on each of 3 layers.
 *
 * The script compares the keymap only. It reads no timing value from either
 * side. The Sofle timing lives in the `settings` and `tap_dance` blocks of the
 * export. The Corne timing lives in the `hm` behavior and in `corne.conf`.
 *
 * Usage:
 *   scripts/keymap-parity.ts --check      Compare, and say only what differs.
 *   scripts/keymap-parity.ts --print      Print every position that differs.
 *   scripts/keymap-parity.ts --self-test  Run the tests for this script.
 *
 * Two options change where the script looks. Each one takes the value that
 * follows it:
 *
 *   --root DIR      The directory that holds `vial/` and `zmk-config-corne/`.
 *                   It defaults to the parent directory of this script.
 *   --keymap FILE   One `corne.keymap` file, instead of the one under `--root`.
 *
 * The exit code is the answer, and each code means one thing:
 *
 *   0   The two keymaps match at every shared position.
 *   1   They differ. The positions stand on stderr.
 *   2   The script could not answer, so nobody knows whether they match. Bad
 *       usage, a keymap of another shape, a missing or unreadable file, a
 *       keycode with no translation. The reason stands on stderr as one line.
 *
 * A caller must be able to tell 1 from 2: parted keymaps are a keyboard to fix,
 * and a script that could not answer is a script to fix. So no failure of the
 * script itself may leave through Node, which would print a stack over the
 * message and exit 1. Set `KEYMAP_PARITY_STACK` to see the stack as well.
 *
 * An option with no value stops the run with a usage error and exit code 2. A
 * value is missing when nothing follows the option, when the next argument is
 * another option, and when the value is empty. `--check --root` would otherwise
 * check the default root, which is a check that nobody asked for.
 *
 * The child repositories are gitignored, so a worktree of this repository holds
 * no `vial/` directory. A run from a worktree needs `--root ~/code/keyboards`.
 * Give `--keymap` the path in a worktree to check a keymap before it merges.
 */
import { readFileSync, readdirSync, realpathSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { inspect } from "node:util";
import assert from "node:assert/strict";

const VIAL_DIR = "vial";
const KEYMAP_PATH = join("zmk-config-corne", "config", "corne.keymap");
const VIL_SUFFIX = ".vil";

/**
 * The Sofle's `VIAL_KEYBOARD_UID`, as the digits that stand in the file.
 *
 * Read this value as text, never through `JSON.parse`. The number is larger
 * than `Number.MAX_SAFE_INTEGER`, so a parse silently rounds it and two
 * different keyboards can round to one value. The self-test proves the loss.
 */
const SOFLE_UID = "12888985424971681029";

/** The ISO date that every Sofle export name must start with: `YYYY-MM-DD`. */
const ISO_DATE_PREFIX = /^\d{4}-\d{2}-\d{2}/;

/** The Sofle matrix: 5 rows of 6 columns for each half, left half first. */
const SOFLE_ROWS = 5;
const SOFLE_COLUMNS = 6;

/** The Sofle matrix rows that the Corne also has, and the thumb row. */
const ALPHA_ROWS = [1, 2, 3] as const;
const THUMB_ROW = 4;

/**
 * The thumb keys of the Sofle that the Corne also has, by index into the
 * physical thumb row. The Sofle carries 5 thumb keys on each half. The Corne
 * carries the inner 3 of each. Index 5 and index 6 are the unused matrix
 * positions between the halves.
 */
const LEFT_THUMBS = [2, 3, 4] as const;
const RIGHT_THUMBS = [7, 8, 9] as const;

const SHARED_PER_LAYER = ALPHA_ROWS.length * SOFLE_COLUMNS * 2 + LEFT_THUMBS.length * 2;

/** Sofle layer number to Corne layer name. Sofle layer 1 has no counterpart. */
const LAYER_PAIRS = [
  [0, "DEF"],
  [2, "NAV"],
  [3, "SYM"],
] as const;

/** Every layer of the keymap, in file order. A missing one is an error. */
const CORNE_LAYERS = ["DEF", "NAV", "SYM", "ADJ", "EXTRA"] as const;

/**
 * The Sofle layers that a Sofle key can reach.
 *
 * Layer 1 holds a Colemak-DH alphabet that no key reaches, so this script
 * ignores it. A new number here means the Sofle grew a layer that the Corne
 * knows nothing about, and the comparison is no longer the whole story.
 */
const SOFLE_REACHABLE_LAYERS = [2, 3] as const;

const TRANSPARENT = "trans";
const KEYMAP_NODE = 'compatible = "zmk,keymap"';

/** The base layer legend of each shared position, in comparison order. */
const POSITION_NAMES: readonly string[] = [
  ...["TAB", "Q", "W", "E", "R", "T", "Y", "U", "I", "O", "P", "BSLH"].map((k) => `top ${k}`),
  ...["ESC", "A", "S", "D", "F", "G", "H", "J", "K", "L", "SEMI", "SQT"].map((k) => `home ${k}`),
  ...["GRAVE", "Z", "X", "C", "V", "B", "N", "M", "COMMA", "DOT", "FSLH", "ENTER"].map(
    (k) => `low ${k}`,
  ),
  "thumb L1",
  "thumb L2",
  "thumb L3",
  "thumb R1",
  "thumb R2",
  "thumb R3",
];

/**
 * QMK keycode to ZMK binding, for every code that stands at a shared position.
 *
 * An unknown code throws. A code that this table skips is a code that nobody
 * compared, and a comparison that skips a key reports "clean" for the wrong
 * reason.
 */
const TRANSLATIONS: Record<string, string> = {
  KC_TRNS: TRANSPARENT,
  KC_NO: "none",
  KC_TAB: "kp TAB",
  KC_ESCAPE: "kp ESCAPE",
  KC_GRAVE: "kp GRAVE",
  KC_BSLASH: "kp BSLH",
  KC_QUOTE: "kp SQT",
  KC_SCOLON: "kp SEMI",
  KC_COMMA: "kp COMMA",
  KC_DOT: "kp DOT",
  KC_SLASH: "kp FSLH",
  KC_ENTER: "kp ENTER",
  KC_SPACE: "kp SPACE",
  KC_BSPACE: "kp BACKSPACE",
  KC_LGUI: "kp LCMD",
  KC_RGUI: "kp RIGHT_GUI",
  KC_HOME: "kp HOME",
  KC_END: "kp END",
  KC_UP: "kp UP_ARROW",
  KC_DOWN: "kp DOWN",
  KC_LEFT: "kp LEFT",
  KC_RIGHT: "kp RIGHT_ARROW",
  KC_PGUP: "kp PAGE_UP",
  KC_PGDOWN: "kp PAGE_DOWN",
  KC_LBRACKET: "kp LBKT",
  KC_RBRACKET: "kp RBKT",
  "LSFT(KC_MINUS)": "kp UNDER",
  "LSFT(KC_LBRACKET)": "kp LBRC",
  "LSFT(KC_RBRACKET)": "kp RBRC",
  // The Sofle symbol layer uses the keypad codes. The Corne uses the main row.
  // Both send the same character, so these three codes compare as equal.
  KC_KP_MINUS: "kp MINUS",
  KC_KP_PLUS: "kp PLUS",
  KC_KP_EQUAL: "kp EQUAL",
  // The home row mods. QMK writes the modifier into the keycode. ZMK writes it
  // into the `hm` hold-tap behavior, which carries the timing.
  "LCTL_T(KC_A)": "hm LCTRL A",
  "LALT_T(KC_S)": "hm LEFT_ALT S",
  "LGUI_T(KC_D)": "hm LEFT_GUI D",
  "LSFT_T(KC_F)": "hm LEFT_SHIFT F",
  "RSFT_T(KC_J)": "hm RIGHT_SHIFT J",
  "RGUI_T(KC_K)": "hm RIGHT_GUI K",
  "RALT_T(KC_L)": "hm RIGHT_ALT L",
  "RCTL_T(KC_SCOLON)": "hm RCTRL SEMI",
};

for (const letter of "ABCDEFGHIJKLMNOPQRSTUVWXYZ") TRANSLATIONS[`KC_${letter}`] = `kp ${letter}`;
for (const [i, digit] of [..."1234567890"].entries()) TRANSLATIONS[`KC_${digit}`] = `kp N${(i + 1) % 10}`;
for (let i = 1; i <= 12; i += 1) TRANSLATIONS[`KC_F${i}`] = `kp F${i}`;

/**
 * The Sofle layer number that each `MO(2)` style keycode reaches, mapped onto
 * the Corne layer index that holds the same layer.
 */
for (const [sofleLayer, corneName] of LAYER_PAIRS) {
  TRANSLATIONS[`MO(${sofleLayer})`] = `mo ${CORNE_LAYERS.indexOf(corneName)}`;
}

/**
 * Turn one QMK keycode into the ZMK binding that means the same thing.
 *
 * @param code A QMK keycode such as `KC_TAB` or `LCTL_T(KC_A)`.
 * @returns The ZMK binding without its leading `&`, such as `kp TAB`.
 * @throws If the code has no translation. A skipped code is a false pass.
 */
export function translate(code: string): string {
  const known = TRANSLATIONS[code];
  if (known === undefined) {
    throw new Error(`no translation for the QMK keycode ${code} — add it to TRANSLATIONS`);
  }
  return known;
}

/** Every QMK keycode that names a layer, in the form the Vial export writes. */
const LAYER_SWITCH = /^(?:MO|TO|TG|TT|DF|OSL)\((\d+)\)$|^(?:LT|LM)\((\d+),/;

/**
 * Find every Sofle layer that a Sofle key reaches.
 *
 * @param layout The `layout` block of the Vial export.
 * @returns The layer numbers, sorted, with no repeats.
 */
export function layerReferences(layout: readonly (readonly (readonly string[])[])[]): number[] {
  const found = new Set<number>();
  for (const layer of layout) {
    for (const row of layer) {
      for (const code of row) {
        const match = LAYER_SWITCH.exec(code);
        if (match) found.add(Number(match[1] ?? match[2]));
      }
    }
  }
  return [...found].sort((a, b) => a - b);
}

/**
 * Lay one Vial layer out the way the keys sit under the hands.
 *
 * The export holds the left half in matrix order and the right half in the
 * mirror of it, so the right half arrives from the outer column inward.
 *
 * @param layer One layer of the `layout` block: 10 rows of 6 keycodes.
 * @returns 5 rows of 12 keycodes, left outer column first.
 * @throws If the layer is missing, or is not the shape a Sofle export has. An
 *   export that holds fewer layers than `LAYER_PAIRS` names arrives here with
 *   nothing, and a layer nobody read is a comparison nobody made.
 */
export function physicalRows(layer: readonly (readonly string[])[]): string[][] {
  if (!Array.isArray(layer)) {
    throw new Error(
      `expected ${SOFLE_ROWS * 2} matrix rows, got ${typeof layer} — the export holds no such layer`,
    );
  }
  if (layer.length !== SOFLE_ROWS * 2) {
    throw new Error(`expected ${SOFLE_ROWS * 2} matrix rows, got ${layer.length}`);
  }
  for (const row of layer) {
    if (row.length !== SOFLE_COLUMNS) {
      throw new Error(`expected ${SOFLE_COLUMNS} columns in every row, got ${row.length}`);
    }
  }
  return Array.from({ length: SOFLE_ROWS }, (_, r) => [
    ...layer[r],
    ...[...layer[r + SOFLE_ROWS]].reverse(),
  ]);
}

/**
 * Take the 42 keys of one Vial layer that the Corne also has.
 *
 * @param layer One layer of the `layout` block.
 * @returns 42 ZMK bindings, in the order the Corne keymap writes them.
 * @throws If the layer is missing or is not the shape a Sofle export has, or if
 *   a keycode has no translation.
 */
export function sharedBindings(layer: readonly (readonly string[])[]): string[] {
  const rows = physicalRows(layer);
  const codes = [
    ...ALPHA_ROWS.flatMap((r) => rows[r]),
    ...LEFT_THUMBS.map((i) => rows[THUMB_ROW][i]),
    ...RIGHT_THUMBS.map((i) => rows[THUMB_ROW][i]),
  ];
  if (codes.length !== SHARED_PER_LAYER) {
    throw new Error(`expected ${SHARED_PER_LAYER} shared keys, got ${codes.length}`);
  }
  return codes.map(translate);
}

/**
 * Read the `uid` field of a Vial export as text.
 *
 * @param text The whole text of the `.vil` file.
 * @returns The digits of the uid.
 * @throws If the file holds no uid.
 */
export function uidOf(text: string): string {
  const match = /"uid":\s*(\d+)/.exec(text);
  if (!match) throw new Error("the export holds no uid field");
  return match[1];
}

/**
 * Find the newest Vial export that belongs to the Sofle.
 *
 * Every Sofle export name must start with its ISO date, which is what makes a
 * lexical sort a date sort. An export that carries no date stops the run: it
 * would sort after every dated name and take the newest place by accident, and
 * the comparison would read a stale keymap and report clean for the wrong
 * reason. The uid keeps an export of another keyboard out of the comparison,
 * and out of the naming rule with it.
 *
 * @param dir The directory that holds the `.vil` files.
 * @param read Reads a file. The tests pass their own.
 * @param list Names the files of a directory. The tests pass their own.
 * @returns The path of the newest Sofle export.
 * @throws If the directory holds no export of the Sofle, or if an export of the
 *   Sofle does not start with its ISO date.
 */
export function sofleExport(
  dir: string,
  read: (path: string) => string,
  list: (path: string) => string[] = (path) => readdirSync(path),
): string {
  const files = list(dir).filter((name) => name.endsWith(VIL_SUFFIX));
  if (files.length === 0) throw new Error(`no ${VIL_SUFFIX} file in ${dir}`);
  const mine = files.filter((name) => uidOf(read(join(dir, name))) === SOFLE_UID);
  if (mine.length === 0) {
    throw new Error(`no export in ${dir} carries the Sofle uid ${SOFLE_UID}`);
  }
  const undated = mine.filter((name) => !ISO_DATE_PREFIX.test(name));
  if (undated.length > 0) {
    throw new Error(
      `the Sofle export ${undated.join(", ")} in ${dir} does not start with its ISO date — ` +
        "an undated name sorts last and takes the newest place, so rename it YYYY-MM-DD-*",
    );
  }
  mine.sort();
  return join(dir, mine[mine.length - 1]);
}

const LAYER_PATTERN = /(\w+)\s*\{\s*display-name = "[^"]+";[\s\S]*?bindings = <([\s\S]*?)>;/g;

/**
 * The two comment forms of devicetree. The block form goes first, so that a
 * line comment marker inside a block comment cannot start a line comment.
 */
const BLOCK_COMMENT = /\/\*[\s\S]*?\*\//g;
const LINE_COMMENT = /\/\/.*$/gm;

/**
 * Read every layer of the ZMK keymap.
 *
 * Comments of both devicetree forms go away before the bindings are read. The
 * keymap draws its layers as line-comment art today, but either form can stand
 * between two bindings, where its text would join a binding or count as one.
 *
 * @param source The whole text of `corne.keymap`, comments and all.
 * @returns The bindings of each layer, by layer name, without a leading `&`.
 * @throws If the layers are not the 5 layers this keyboard has.
 */
export function parseKeymap(source: string): Record<string, string[]> {
  const start = source.indexOf(KEYMAP_NODE);
  if (start < 0) throw new Error(`no ${KEYMAP_NODE} node — did the keymap format change?`);
  const layers: Record<string, string[]> = {};
  const names: string[] = [];
  for (const match of source.slice(start).matchAll(LAYER_PATTERN)) {
    const bindings = match[2]
      .replace(BLOCK_COMMENT, "")
      .replace(LINE_COMMENT, "")
      .split("&")
      .map((chunk) => chunk.trim())
      .filter((chunk) => chunk.length > 0);
    if (bindings.length !== SHARED_PER_LAYER) {
      throw new Error(`layer ${match[1]}: expected ${SHARED_PER_LAYER} bindings, got ${bindings.length}`);
    }
    names.push(match[1]);
    layers[match[1]] = bindings;
  }
  if (names.join(",") !== CORNE_LAYERS.join(",")) {
    throw new Error(`expected the layers ${CORNE_LAYERS.join(", ")}, found ${names.join(", ") || "none"}`);
  }
  return layers;
}

/** One position where the two keyboards hold different keys. */
export interface Difference {
  readonly layer: string;
  readonly position: string;
  readonly wired: string;
  readonly wireless: string;
}

/** What one layer's comparison found. */
export interface Comparison {
  readonly compared: number;
  readonly mismatches: readonly Difference[];
  readonly extras: readonly Difference[];
}

/**
 * Compare one layer of the two keyboards.
 *
 * A position where the wired keyboard holds a key and the wireless keyboard
 * holds something else is a mismatch. A position where the wired keyboard is
 * transparent and the wireless keyboard holds a key is an extra, which is
 * correct: the Corne carries layer keys and symbols that the Sofle has no room
 * for.
 *
 * @param layer The Corne layer name, for the report.
 * @param wired The 42 shared bindings of the Sofle, already translated.
 * @param wireless The 42 bindings of the Corne layer.
 * @returns The count compared, the mismatches, and the extras.
 */
export function compare(
  layer: string,
  wired: readonly string[],
  wireless: readonly string[],
): Comparison {
  for (const [side, bindings] of [
    ["wired", wired],
    ["wireless", wireless],
  ] as const) {
    if (bindings.length !== SHARED_PER_LAYER) {
      throw new Error(
        `layer ${layer}, ${side}: expected ${SHARED_PER_LAYER} bindings, got ${bindings.length}`,
      );
    }
  }

  const mismatches: Difference[] = [];
  const extras: Difference[] = [];
  for (let i = 0; i < SHARED_PER_LAYER; i += 1) {
    if (wired[i] === wireless[i]) continue;
    const difference = {
      layer,
      position: POSITION_NAMES[i],
      wired: wired[i],
      wireless: wireless[i],
    };
    if (wired[i] === TRANSPARENT) extras.push(difference);
    else mismatches.push(difference);
  }
  return { compared: SHARED_PER_LAYER, mismatches, extras };
}

/** Every argument that names a mode or an option starts with these two marks. */
const OPTION_PREFIX = "--";

const CHECK_MODE = "--check";
const PRINT_MODE = "--print";
const SELF_TEST_MODE = "--self-test";
const ROOT_OPTION = "--root";
const KEYMAP_OPTION = "--keymap";

/** The options that take a value, so the mode is never one of them. */
const VALUE_OPTIONS = [ROOT_OPTION, KEYMAP_OPTION];

/**
 * The three answers this script gives, as exit codes. A caller reads these, so
 * they are a contract: every one of them means one thing and nothing else.
 *
 * The whole point of the third one is that a caller can tell the keymaps
 * parting from the tool breaking. A run that dies on its own would otherwise
 * take the code that means "they differ", and a caller would file a keyboard
 * bug against a broken script.
 */
const EXIT_MATCH = 0;
const EXIT_DIFFER = 1;
const EXIT_BROKEN = 2;

/** Set this variable to any value to see the stack of a failure, not the line. */
const STACK_VARIABLE = "KEYMAP_PARITY_STACK";

/** What stands before a thrown value that no `catch` can read as an Error. */
const NOT_AN_ERROR = "the run threw a value that is not an Error:";

/** The lines that name the whole command line, for every usage error. */
const USAGE = [
  `use ${CHECK_MODE}, ${PRINT_MODE}, or ${SELF_TEST_MODE}, with ${ROOT_OPTION} DIR or ${KEYMAP_OPTION} FILE`,
  `exit ${EXIT_MATCH}: the two keymaps match. ` +
    `exit ${EXIT_DIFFER}: they differ. ` +
    `exit ${EXIT_BROKEN}: the script could not answer.`,
  `set ${STACK_VARIABLE} to see the stack of a failure.`,
].join("\n");

/** One command line, as written, before a path is resolved against anything. */
export interface Arguments {
  /** The mode the command line asks for, such as `--check`. */
  readonly mode: string;
  /** The `--root` value, or undefined when the command line gives none. */
  readonly root: string | undefined;
  /** The `--keymap` value, or undefined when the command line gives none. */
  readonly keymap: string | undefined;
}

/**
 * Read one command line.
 *
 * The mode is the first argument that starts with `--` and does not take a
 * value, so an option and its value can stand before the mode. A command line
 * that names no mode means `--check`.
 *
 * This function resolves no path, reads no file, and ends no process, so a test
 * can hand it any command line.
 *
 * @param args The arguments that follow the name of the script.
 * @returns The mode and the option values, as the command line writes them.
 * @throws If an option that takes a value carries none. `--check --root` would
 *   otherwise fall back to the default root and compare the keyboards under it,
 *   which is a check that nobody asked for.
 */
export function parseArguments(args: readonly string[]): Arguments {
  const valueOf = (name: string): string | undefined => {
    const index = args.indexOf(name);
    if (index < 0) return undefined;
    const value = args[index + 1];
    if (value === undefined || value.length === 0 || value.startsWith(OPTION_PREFIX)) {
      throw new Error(`${name} takes a value, and none follows it — write ${name} <value>`);
    }
    return value;
  };
  return {
    mode: args.find((a) => a.startsWith(OPTION_PREFIX) && !VALUE_OPTIONS.includes(a)) ?? CHECK_MODE,
    root: valueOf(ROOT_OPTION),
    keymap: valueOf(KEYMAP_OPTION),
  };
}

/**
 * Turn a caught failure into the text that stands on stderr.
 *
 * Every message this script writes says what went wrong and what to do about
 * it, and a stack buries all of it. So the report gives the words alone. The
 * stack is not thrown away: `KEYMAP_PARITY_STACK` brings it back for the
 * failure that needs it, which is the failure nobody wrote a message for.
 *
 * A throw carries any value at all, not only an Error, and `String` turns most
 * of those into `[object Object]`. So a value that is not an Error goes through
 * `inspect`, which keeps its fields, and is named for what it is.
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
 * imported.
 *
 * The two paths are compared through the files they name, never as text.
 * `import.meta.url` always carries the resolved path of this module, while
 * `process.argv[1]` carries whatever was typed. So the two disagree as text
 * whenever the script is reached through a symlink, or through a second mount
 * of the same disk — `/Users/timmattison/code` and `/Volumes/SamsungSSDs/code`
 * are one directory here, and the first is the one this machine works through.
 * Both were measured under `npx tsx` and both resolve to one file.
 *
 * The answer leans toward yes, because the two mistakes are not the same size.
 * A yes on an import runs a comparison nobody asked for and says so out loud. A
 * no when the script is the program runs nothing, prints nothing, and exits 0,
 * which is this script reporting "clean" for the wrong reason. So anything this
 * function cannot resolve is a yes.
 *
 * @param entry The path the program was started with, `process.argv[1]`. It is
 *   undefined when nothing was started from a file, as under `node --eval`.
 * @param modulePath The path of this module.
 * @param real Resolves a path to the file it names. The tests pass their own.
 * @returns True to run the comparison. False only when both paths resolve and
 *   name different files, which is the one case that is certainly an import.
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

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

/** A layer of 42 transparent bindings, for a test to change one cell of. */
function blankLayer(): string[] {
  return Array.from({ length: SHARED_PER_LAYER }, () => TRANSPARENT);
}

/** A Vial layer of 10 rows of 6, every cell the same keycode. */
function vilLayer(fill = "KC_TRNS"): string[][] {
  return Array.from({ length: SOFLE_ROWS * 2 }, () =>
    Array.from({ length: SOFLE_COLUMNS }, () => fill),
  );
}

/**
 * A ZMK keymap fixture with the given layer names and 42 bindings each.
 *
 * `comment` stands between the first two bindings of every layer, which is
 * where a comment does the most harm: it can join its text to a binding.
 */
function keymapFixture(
  names: readonly string[] = CORNE_LAYERS,
  bindings = SHARED_PER_LAYER,
  comment = "",
): string {
  const keys = Array.from({ length: bindings }, () => "&trans");
  if (comment.length > 0) keys.splice(1, 0, comment);
  const body = keys.join(" ");
  const layers = names
    .map((n) => `        ${n} {\n            display-name = "${n}";\n\n            bindings = <\n${body}\n            >;\n        };`)
    .join("\n\n");
  return `/ {\n    keymap {\n        ${KEYMAP_NODE};\n\n${layers}\n    };\n};\n`;
}

/**
 * The paths this script really arrives under, measured on 2026-08-17 by
 * printing `process.argv[1]` and `fileURLToPath(import.meta.url)` from a copy
 * of this script under `npx tsx`. `SCRIPT_REAL` is what both sides read as
 * when the script is run from its own directory. The other three are what
 * `process.argv[1]` reads as when the script is reached another way.
 */
const SCRIPT_REAL = "/Volumes/SamsungSSDs/code/keyboards/scripts/keymap-parity.ts";
const SCRIPT_ALIAS = "/Users/timmattison/code/keyboards/scripts/keymap-parity.ts";
const SCRIPT_LINK = "/Users/timmattison/.local/bin/keymap-parity";
const IMPORTER = "/Users/timmattison/code/keyboards/scripts/keymap-parity.test.ts";

/**
 * A file system that stands only in the test: path to the file it names.
 *
 * `SCRIPT_ALIAS` is a second mount of one disk, and `SCRIPT_LINK` is a symlink
 * with no extension. Both were measured, and both resolve onto `SCRIPT_REAL`.
 * A path this map does not hold throws the way `realpathSync` throws.
 */
function fakeLinks(): (path: string) => string {
  const links: Record<string, string> = {
    [SCRIPT_REAL]: SCRIPT_REAL,
    [SCRIPT_ALIAS]: SCRIPT_REAL,
    [SCRIPT_LINK]: SCRIPT_REAL,
    [IMPORTER]: IMPORTER,
  };
  return (path) => {
    const found = links[path];
    if (found === undefined) throw new Error(`ENOENT: no such file or directory, lstat '${path}'`);
    return found;
  };
}

/** The text of a `.vil` export that carries the given uid. */
function vilFile(uid: string): string {
  return `{"version": 1, "uid": ${uid}, "layout": []}`;
}

/** A directory of `.vil` files that stands only in the test, by name to text. */
function fakeVialDir(files: Record<string, string>): {
  read: (path: string) => string;
  list: (path: string) => string[];
} {
  return {
    read: (path) => {
      const text = files[basename(path)];
      if (text === undefined) throw new Error(`the test holds no file named ${basename(path)}`);
      return text;
    },
    list: () => Object.keys(files),
  };
}

function selfTest(): void {
  // One fixture for each form a keycode arrives in.
  assert.equal(translate("KC_TAB"), "kp TAB", "plain keycode");
  assert.equal(translate("KC_5"), "kp N5", "digit keycode");
  assert.equal(translate("KC_0"), "kp N0", "the digit zero");
  assert.equal(translate("KC_F12"), "kp F12", "function keycode");
  assert.equal(translate("KC_SLASH"), "kp FSLH", "a keycode that ZMK spells differently");
  assert.equal(translate("LSFT(KC_LBRACKET)"), "kp LBRC", "a shifted keycode");
  assert.equal(translate("LCTL_T(KC_A)"), "hm LCTRL A", "a home row mod");
  assert.equal(translate("KC_TRNS"), TRANSPARENT, "transparent");
  assert.equal(translate("MO(2)"), "mo 1", "a layer key, renumbered onto NAV");
  assert.equal(translate("MO(3)"), "mo 2", "a layer key, renumbered onto SYM");

  // MUTATION: an unknown keycode must stop the run, never pass as a match.
  assert.throws(() => translate("KC_MUTE"), /no translation for the QMK keycode KC_MUTE/);

  // The right half of the export arrives mirrored, and must come back in order.
  const mirrored = vilLayer();
  mirrored[5] = ["KC_1", "KC_2", "KC_3", "KC_4", "KC_5", "KC_6"];
  assert.deepEqual(
    physicalRows(mirrored)[0].slice(SOFLE_COLUMNS),
    ["KC_6", "KC_5", "KC_4", "KC_3", "KC_2", "KC_1"],
    "the right half is turned around",
  );

  // MUTATION: a layer of the wrong shape must throw, not compare a short row.
  assert.throws(() => physicalRows([]), /expected 10 matrix rows, got 0/);
  const shortRow = vilLayer();
  shortRow[0] = ["KC_A"];
  assert.throws(() => physicalRows(shortRow), /expected 6 columns/);

  // MUTATION: an export that holds fewer layers than LAYER_PAIRS names must
  // stop the run with the message the rest of this script gives, not die on a
  // property of undefined. One fixture for each form a missing layer takes.
  for (const [what, missing] of [
    ["a layer past the end of the export", undefined],
    ["a layer the export writes as null", null],
  ] as const) {
    assert.throws(
      () => physicalRows(missing as unknown as string[][]),
      /the export holds no such layer/,
      `${what} stops the run`,
    );
  }
  assert.throws(
    () => sharedBindings(undefined as unknown as string[][]),
    /the export holds no such layer/,
    "the missing layer is named through sharedBindings too",
  );

  // The shared keys are the 3 alpha rows and the inner 3 thumbs of each half.
  const thumbs = vilLayer();
  thumbs[4] = ["KC_A", "KC_B", "KC_C", "KC_D", "KC_E", "KC_F"];
  thumbs[9] = ["KC_G", "KC_H", "KC_I", "KC_J", "KC_K", "KC_L"];
  assert.deepEqual(
    sharedBindings(thumbs).slice(-6),
    ["kp C", "kp D", "kp E", "kp K", "kp J", "kp I"],
    "the inner 3 thumb keys of each half, the right half turned around",
  );
  assert.equal(sharedBindings(vilLayer()).length, SHARED_PER_LAYER, "42 shared keys");

  // MUTATION: the tables that are written out by hand must hold the shape the
  // derived counts assume. Nothing else reads these, and each one fails in
  // silence: a short POSITION_NAMES leaves compare() naming an undefined
  // position, a repeated name puts the report on the wrong key, a Corne name
  // that no layer carries translates to `mo -1`, and a reachable Sofle layer
  // with no pair is a layer that nobody compares at all.
  assert.equal(POSITION_NAMES.length, SHARED_PER_LAYER, "one name for every shared position");
  assert.equal(
    new Set(POSITION_NAMES).size,
    POSITION_NAMES.length,
    "every position carries its own name, so the report names the key that moved",
  );
  for (const [sofleLayer, corneName] of LAYER_PAIRS) {
    assert.ok(
      CORNE_LAYERS.includes(corneName),
      `LAYER_PAIRS sends Sofle layer ${sofleLayer} to ${corneName}, which is a layer of the keymap`,
    );
  }
  for (const sofleLayer of SOFLE_REACHABLE_LAYERS) {
    assert.ok(
      LAYER_PAIRS.some((pair) => pair[0] === sofleLayer),
      `the reachable Sofle layer ${sofleLayer} has a Corne layer to compare against`,
    );
  }

  // The uid must come from the text. A parse rounds it to another number.
  assert.equal(uidOf(`{"version": 1, "uid": ${SOFLE_UID}, "layout": []}`), SOFLE_UID, "uid as text");
  assert.notEqual(
    String(JSON.parse(`{"uid": ${SOFLE_UID}}`).uid),
    SOFLE_UID,
    "JSON.parse loses the uid, so this script must read it as text",
  );
  assert.throws(() => uidOf("{}"), /holds no uid field/);

  // The newest Sofle export wins, and the newest is the one that sorts last.
  const many = fakeVialDir({
    "2026-01-02-wired.vil": vilFile(SOFLE_UID),
    "2026-08-14-wired.vil": vilFile(SOFLE_UID),
    "2026-03-09-wired.vil": vilFile(SOFLE_UID),
  });
  assert.equal(
    sofleExport(VIAL_DIR, many.read, many.list),
    join(VIAL_DIR, "2026-08-14-wired.vil"),
    "the last name lexically is the newest export",
  );

  // Another keyboard's export may sit in the same directory. The uid keeps it
  // out, whatever it is named, even when its name sorts after every Sofle one.
  const mixed = fakeVialDir({
    "2026-08-14-wired.vil": vilFile(SOFLE_UID),
    "zzz-other-keyboard.vil": vilFile("1"),
  });
  assert.equal(
    sofleExport(VIAL_DIR, mixed.read, mixed.list),
    join(VIAL_DIR, "2026-08-14-wired.vil"),
    "an export with another uid is skipped, and its name is not this rule's business",
  );

  // A file that is not a `.vil` export is never read.
  const noisy = fakeVialDir({
    "2026-08-14-wired.vil": vilFile(SOFLE_UID),
    "README.md": "this file holds no uid, so a read of it would throw",
  });
  assert.equal(
    sofleExport(VIAL_DIR, noisy.read, noisy.list),
    join(VIAL_DIR, "2026-08-14-wired.vil"),
    "a file that is not an export is left alone",
  );

  // MUTATION: a directory with nothing to compare against must stop the run,
  // never hand back a path. Both forms of nothing: no export at all, and no
  // export of this keyboard.
  const bareDir = fakeVialDir({});
  assert.throws(
    () => sofleExport(VIAL_DIR, bareDir.read, bareDir.list),
    new RegExp(`no \\${VIL_SUFFIX} file in ${VIAL_DIR}`),
    "a directory with no export stops the run",
  );
  const foreign = fakeVialDir({ "2026-08-14-other.vil": vilFile("1") });
  assert.throws(
    () => sofleExport(VIAL_DIR, foreign.read, foreign.list),
    new RegExp(`no export in ${VIAL_DIR} carries the Sofle uid ${SOFLE_UID}`),
    "a directory of other keyboards' exports stops the run",
  );

  // MUTATION: a Sofle export named outside the date convention must stop the
  // run. An undated name sorts after every dated one, so it would take the
  // newest place by accident and the comparison would read a stale keymap.
  const undated = fakeVialDir({
    "2026-08-14-wired.vil": vilFile(SOFLE_UID),
    "backup.vil": vilFile(SOFLE_UID),
  });
  assert.throws(
    () => sofleExport(VIAL_DIR, undated.read, undated.list),
    /backup\.vil.*does not start with its ISO date/,
    "an undated Sofle export stops the run",
  );
  const lone = fakeVialDir({ "sofle.vil": vilFile(SOFLE_UID) });
  assert.throws(
    () => sofleExport(VIAL_DIR, lone.read, lone.list),
    /sofle\.vil.*does not start with its ISO date/,
    "the only Sofle export stops the run when it carries no date",
  );

  // MUTATION: a keymap that is not this keyboard's must throw, not compare.
  assert.deepEqual(Object.keys(parseKeymap(keymapFixture())), [...CORNE_LAYERS], "all 5 layers");
  assert.throws(() => parseKeymap("nothing here"), /did the keymap format change/);
  assert.throws(() => parseKeymap(keymapFixture(["DEF", "NAV"])), /expected the layers/);
  assert.throws(() => parseKeymap(keymapFixture(CORNE_LAYERS, 41)), /expected 42 bindings, got 41/);

  // Devicetree holds two comment forms, and the keymap may carry either one.
  // One fixture for each form a block comment arrives in. A comment that
  // survives joins its text to a binding, or counts as a binding of its own.
  // The count is the bindings the fixture writes itself: the last comment
  // carries one binding of its own, between two comments, where a greedy match
  // would swallow it.
  const blockComments: readonly (readonly [string, number, string])[] = [
    ["on one line", SHARED_PER_LAYER, "/* the thumb cluster */"],
    ["over many lines", SHARED_PER_LAYER, "/*\n             * the thumb cluster\n             */"],
    ["holding a line comment", SHARED_PER_LAYER, "/* the cluster // no line comment */"],
    ["holding an ampersand", SHARED_PER_LAYER, "/* &kp SPACE stood here once */"],
    ["on each side of a binding", SHARED_PER_LAYER - 1, "/* the first */ &trans /* the second */"],
  ];
  for (const [what, keys, comment] of blockComments) {
    assert.deepEqual(
      parseKeymap(keymapFixture(CORNE_LAYERS, keys, comment)).DEF,
      blankLayer(),
      `a block comment ${what} is no binding`,
    );
  }

  // A new reachable Sofle layer must show up, so nobody compares half a keymap.
  assert.deepEqual(layerReferences([vilLayer("MO(2)"), vilLayer("MO(3)")]), [2, 3], "layers reached");
  assert.deepEqual(layerReferences([vilLayer("LT(1,KC_A)")]), [1], "a layer tap names a layer");
  assert.deepEqual(layerReferences([vilLayer()]), [], "no layer key, no layer");

  // Two keymaps that agree hold no mismatch and no extra.
  const same = blankLayer();
  same[0] = "kp TAB";
  assert.deepEqual(compare("DEF", same, [...same]), { compared: SHARED_PER_LAYER, mismatches: [], extras: [] }, "equal layers agree");

  // MUTATION: one fixture for each form a binding arrives in. Every one of
  // these is a difference this script exists to catch. A guard that cannot
  // fail is green forever and worth nothing.
  const forms: readonly (readonly [string, string, string])[] = [
    ["a plain key", "kp TAB", "kp ENTER"],
    ["a home row mod", "hm LCTRL A", "kp A"],
    ["a layer key", "mo 1", "mo 2"],
    ["a key the wireless side dropped", "kp HOME", TRANSPARENT],
  ];
  for (const [what, wired, wireless] of forms) {
    const left = blankLayer();
    const right = blankLayer();
    left[7] = wired;
    right[7] = wireless;
    const result = compare("NAV", left, right);
    assert.equal(result.mismatches.length, 1, `caught ${what}`);
    assert.equal(result.extras.length, 0, `${what} is not an extra`);
    assert.deepEqual(
      { ...result.mismatches[0] },
      { layer: "NAV", position: POSITION_NAMES[7], wired, wireless },
      `named the position of ${what}`,
    );
  }

  // A key the Corne holds where the Sofle is transparent is correct, not a
  // mismatch. `&mo 3` on the NAV thumb is the only route to the Bluetooth keys.
  const bare = blankLayer();
  const richer = blankLayer();
  richer[39] = "mo 3";
  const kept = compare("NAV", bare, richer);
  assert.deepEqual(kept.mismatches, [], "an extra is not a mismatch");
  assert.equal(kept.extras.length, 1, "an extra is reported");
  assert.equal(kept.extras[0].position, "thumb R1", "the extra is named");

  // MUTATION: the scan must cover all 42 positions. A comparison that reads
  // none of them reports "clean" for the wrong reason.
  assert.equal(compare("DEF", blankLayer(), blankLayer()).compared, SHARED_PER_LAYER, "42 compared");
  assert.throws(() => compare("DEF", [], blankLayer()), /expected 42 bindings/);
  assert.throws(() => compare("DEF", blankLayer(), []), /expected 42 bindings/);

  // The mode is the first `--` argument that takes no value of its own, so an
  // option and its value can stand before it. One fixture for each place the
  // mode arrives in.
  const modes: readonly (readonly [string, string, readonly string[]])[] = [
    ["an empty command line means a check", CHECK_MODE, []],
    ["the mode stands alone", PRINT_MODE, [PRINT_MODE]],
    ["the self-test is a mode too", SELF_TEST_MODE, [SELF_TEST_MODE]],
    ["an option and its value stand before the mode", PRINT_MODE, [KEYMAP_OPTION, "/k", PRINT_MODE]],
    ["the mode stands before an option", CHECK_MODE, [CHECK_MODE, ROOT_OPTION, "/r"]],
    ["an option alone still means a check", CHECK_MODE, [ROOT_OPTION, "/r"]],
    ["a value that names no option is no mode", CHECK_MODE, [ROOT_OPTION, "/r", "extra"]],
    ["an unknown mode comes back for main to name", "--wat", ["--wat"]],
  ];
  for (const [what, mode, args] of modes) {
    assert.equal(parseArguments(args).mode, mode, what);
  }

  // The values come back as the command line writes them. Nothing here touches
  // the file system, so a test may name any path.
  assert.deepEqual(
    { ...parseArguments([CHECK_MODE, ROOT_OPTION, "/r", KEYMAP_OPTION, "/k"]) },
    { mode: CHECK_MODE, root: "/r", keymap: "/k" },
    "both option values, and the mode between them",
  );
  assert.deepEqual(
    { ...parseArguments([]) },
    { mode: CHECK_MODE, root: undefined, keymap: undefined },
    "an option nobody wrote has no value",
  );

  // MUTATION: an option that takes a value must stop the run when none follows
  // it. `--check --root` would otherwise check the default root, which is a
  // check that nobody asked for, and it would report on the wrong keyboard.
  // One fixture for each form a missing value takes.
  const missingValues: readonly (readonly [string, string, readonly string[]])[] = [
    ["nothing follows the option", ROOT_OPTION, [CHECK_MODE, ROOT_OPTION]],
    ["the option stands alone", ROOT_OPTION, [ROOT_OPTION]],
    ["another option follows", ROOT_OPTION, [ROOT_OPTION, PRINT_MODE]],
    ["an empty value follows", ROOT_OPTION, [ROOT_OPTION, ""]],
    ["the other option holds nothing", KEYMAP_OPTION, [PRINT_MODE, KEYMAP_OPTION]],
    ["the mode follows the other option", KEYMAP_OPTION, [KEYMAP_OPTION, SELF_TEST_MODE]],
  ];
  for (const [what, option, args] of missingValues) {
    assert.throws(
      () => parseArguments(args),
      new RegExp(`${option} takes a value`),
      `${option} stops the run when ${what}`,
    );
  }

  // A failure must reach the user as the line the script wrote, and no failure
  // may take an exit code that means something else. One fixture for each form
  // a thrown value arrives in, because a throw carries any value at all.
  assert.equal(failureReport(new Error("boom"), false), "boom", "an Error gives its own words");
  assert.match(
    failureReport(new Error("boom"), true),
    /boom[\s\S]*\n\s+at /,
    `${STACK_VARIABLE} gives the stack under the words, for a bug that needs it`,
  );
  assert.match(
    failureReport("boom", false),
    /not an Error[\s\S]*boom/,
    "a thrown string is named for what it is, and is still readable",
  );
  assert.match(
    failureReport({ code: "ENOENT", path: "/vial" }, false),
    /ENOENT[\s\S]*\/vial/,
    "a thrown object keeps its fields, instead of reading [object Object]",
  );
  assert.match(failureReport(undefined, false), /not an Error[\s\S]*undefined/, "a thrown undefined");
  assert.match(
    failureReport(new Error(""), false),
    /\S/,
    "an Error with no message still names the place it came from, not a blank line",
  );

  // The guard that keeps `main` from running on an import must never keep it
  // from running when the script is the program. A guard that says no by
  // mistake prints nothing and exits 0, which is this script reporting "clean"
  // for the wrong reason — the one thing it exists to prevent. So it must say
  // yes to every path the script really arrives under, and must say yes again
  // whenever it cannot tell. One fixture for each of those paths.
  const links = fakeLinks();
  const entryPoints: readonly (readonly [string, string | undefined])[] = [
    ["the script runs from its own directory", SCRIPT_REAL],
    ["the script runs through a second mount of the same disk", SCRIPT_ALIAS],
    ["the script runs through a symlink that carries no extension", SCRIPT_LINK],
    ["nothing was started from a file, so nobody can tell", undefined],
    ["the path that started the program names no file, so nobody can tell", "/gone.ts"],
  ];
  for (const [what, entry] of entryPoints) {
    assert.equal(runsAsEntryPoint(entry, SCRIPT_REAL, links), true, `${what}, so run`);
  }

  // MUTATION: the guard must still be able to say no, or it guards nothing.
  assert.equal(
    runsAsEntryPoint(IMPORTER, SCRIPT_REAL, links),
    false,
    "another file was the program and this one was imported, so do not run",
  );

  console.log("self-test: all assertions passed");
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

/**
 * Read both keyboards and compare every layer they share.
 *
 * @param root The directory that holds `vial/` and `zmk-config-corne/`.
 * @param keymapPath The `corne.keymap` file to compare against.
 * @param print True to name every wireless-only key that the comparison keeps.
 * @returns `EXIT_MATCH` when the two keymaps agree at every shared position,
 *   and `EXIT_DIFFER` when any position differs.
 * @throws If the comparison cannot be made: a directory with no export of this
 *   keyboard, a keymap of another shape, a keycode with no translation. The
 *   caller turns any of these into `EXIT_BROKEN`, which is never `EXIT_DIFFER`:
 *   a broken script must not read as parted keymaps.
 */
function run(root: string, keymapPath: string, print: boolean): number {
  const read = (path: string): string => readFileSync(path, "utf8");
  const exportPath = sofleExport(join(root, VIAL_DIR), read);
  const exported = JSON.parse(read(exportPath));
  const keymap = parseKeymap(read(keymapPath));

  const reached = layerReferences(exported.layout);
  if (reached.join(",") !== SOFLE_REACHABLE_LAYERS.join(",")) {
    throw new Error(
      `the wired keymap reaches layers ${reached.join(", ")}, not ${SOFLE_REACHABLE_LAYERS.join(", ")} — ` +
        "a layer appeared or went away, so LAYER_PAIRS is out of date",
    );
  }

  console.log(`wired:    ${exportPath}`);
  console.log(`wireless: ${keymapPath}`);

  let compared = 0;
  const mismatches: Difference[] = [];
  const extras: Difference[] = [];
  for (const [sofleLayer, corneName] of LAYER_PAIRS) {
    const result = compare(corneName, sharedBindings(exported.layout[sofleLayer]), keymap[corneName]);
    compared += result.compared;
    mismatches.push(...result.mismatches);
    extras.push(...result.extras);
    if (print) {
      console.log(`\n${corneName}: ${result.compared} compared, ${result.mismatches.length} differ, ${result.extras.length} kept`);
      for (const e of result.extras) console.log(`   keep ${e.position.padEnd(12)} ${e.wireless}`);
    }
  }

  console.log(`\ncompared ${compared} shared positions on ${LAYER_PAIRS.length} layers`);
  console.log(`${extras.length} wireless-only keys kept, where the wired keymap is transparent`);

  if (mismatches.length === 0) {
    console.log("the two keymaps match at every shared position");
    return EXIT_MATCH;
  }
  console.error(`\n${mismatches.length} position(s) differ:`);
  for (const m of mismatches) {
    console.error(`   ${m.layer.padEnd(4)} ${m.position.padEnd(12)} wired ${m.wired} / wireless ${m.wireless}`);
  }
  return EXIT_DIFFER;
}

/**
 * Read the command line, do what it asks, and set the exit code.
 *
 * Every failure of the script itself lands in one `catch` here, which is what
 * makes `EXIT_DIFFER` mean parted keymaps and nothing else. Without it, a throw
 * leaves through Node, which prints the stack over the message the script
 * wrote and exits 1 — the code that already means the keyboards differ.
 */
function main(): void {
  const wantStack = process.env[STACK_VARIABLE] !== undefined;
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
    const root =
      given.root !== undefined
        ? resolve(given.root)
        : resolve(dirname(fileURLToPath(import.meta.url)), "..");
    const keymapPath = given.keymap !== undefined ? resolve(given.keymap) : join(root, KEYMAP_PATH);

    switch (given.mode) {
      case SELF_TEST_MODE:
        selfTest();
        process.exitCode = EXIT_MATCH;
        return;
      case CHECK_MODE:
        process.exitCode = run(root, keymapPath, false);
        return;
      case PRINT_MODE:
        process.exitCode = run(root, keymapPath, true);
        return;
      default:
        console.error(`unknown mode ${given.mode}`);
        console.error(USAGE);
        process.exitCode = EXIT_BROKEN;
    }
  } catch (error) {
    console.error(failureReport(error, wantStack));
    process.exitCode = EXIT_BROKEN;
  }
}

// This module exports the pieces of the comparison, so a file may one day
// import `translate` or `compare` to test them from the outside. An import must
// not set an exit code or read a keyboard, so the comparison runs only when
// this file is the program. `runsAsEntryPoint` answers yes whenever it cannot
// tell, so the worst it can do is compare when nobody asked — never stay quiet
// and exit 0 when somebody did.
if (runsAsEntryPoint(process.argv[1], fileURLToPath(import.meta.url))) main();
