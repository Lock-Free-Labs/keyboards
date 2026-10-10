#!/usr/bin/env -S npx tsx
/**
 * Say whether the claims of the README match the tree.
 *
 * `README.md` names the wired keyboards that it documents, the bootloader of
 * each one, and the firmware file that each build leaves.
 * `vial-qmk/build-my-keyboard.sh` holds the truth. Nothing else holds the two
 * together, so a change to the build script leaves the README wrong in silence.
 *
 * The README also names files of `zmk-config-corne` and `zmk-config-sofle`, in
 * the lists of the wireless Corne section and the wireless Sofle section. Those
 * repositories hold the truth for those. A parser reads the README as
 * CommonMark, as GitHub renders it. A code span of a list is a path when it
 * holds a slash, and holds no `<`, no `@`, and no empty segment. Each path must
 * stand in the working tree of the repository of its section. A pointer into a
 * child repository goes stale the same way a keyboard claim does, and the lists
 * come from the README, so a new path arrives at this check with no help from
 * anybody. A file at the root of a repository holds no slash, so the lists must
 * not rely on this check for it. A code span inside a relative link is the one
 * exception: GitHub resolves that link against this repository. The span claims
 * the path of the URL, the file that GitHub opens, and that file must stand
 * beside `README.md`. The text of the span is a second claim when it names
 * another file.
 *
 * The parser is the package `mdast-util-from-markdown`. Run `pnpm install` once
 * in the directory that holds `package.json`, before the first run.
 *
 * The build script builds more keyboards than the keyboard table holds, and two
 * lists in this script say which keyboard takes which part.
 * `DOCUMENTED_KEYBOARDS` names the keyboards with a row in the keyboard table.
 * `OUT_OF_SCOPE_KEYBOARDS` names the keyboards that the table leaves out, and
 * it gives the reason for each one. Together the two lists must hold every
 * keyboard of the build script. A keyboard in neither list stops the run, so a
 * new keyboard never goes undocumented in silence.
 *
 * The two lists govern the keyboard table alone. This script reads every
 * keyboard of the build script, because other claims of the README reach wider
 * than the table. The two-file count is one of them: it counts every keyboard
 * that gives a left file and a right file, with a row or without one.
 *
 * The two-file count also holds the wireless Corne and the wireless Sofle,
 * which are no keyboards of the build script. Each one runs ZMK, and GitHub
 * Actions builds it. The `build.yaml` of `zmk-config-corne` and the one of
 * `zmk-config-sofle` give the shields of each build. A ZMK keyboard gives two
 * files when its own `build.yaml` holds the shield of each half. The wired
 * Sofle, `sofle` in the build script, gives one file. So each Sofle bullet
 * says "wired" or "wireless", and a bare "Sofle" stops the run.
 *
 * One difference matters more than the rest. "Two builds" and "two files" are
 * different properties. A ChibiOS board compiles the side into the firmware, so
 * the two halves hold different bytes and the build keeps a file for each half.
 * An AVR board sends the side through the programmer, so both halves take one
 * file. The wired Corne needs two builds and leaves one file. A README that
 * names `crkbd_rev1_vial_left.hex` sends the reader after a file that no build
 * writes.
 *
 * The script compiles no firmware. It puts a fake `make` on `PATH`, runs the
 * real `build-my-keyboard.sh`, and reads the target that the script chose.
 * `vial-qmk/test-build-my-keyboard.sh` invented that trick, and this script
 * reuses it. The QMK CLI answers for the bootloader, because QMK resolves
 * `development_board` into a processor and a bootloader. This script repeats no
 * part of that table.
 *
 * The `vial-qmk` part of the run happens in a temporary detached worktree of the
 * branch. `vial-qmk` often holds work in flight on another branch, and the
 * claims describe the `vial` branch. So this script reads the branch through a
 * worktree of its own, and it never touches the working tree or the index of
 * `vial-qmk`. The worktree goes away again, whether the run passes, fails, or
 * stops.
 *
 * The `zmk-config-corne` and `zmk-config-sofle` parts read the working tree, and
 * they read no branch. `build.yaml` came from there before the paths did, and
 * the two stay together. A reader who follows a path of the README opens the
 * working tree as well.
 *
 * Usage:
 *   scripts/readme-claims.ts --check      Compare, and say only what differs.
 *   scripts/readme-claims.ts --self-test  Run the tests for this script.
 *
 * Two options change what the script reads. Each one takes the value that
 * follows it:
 *
 *   --root DIR      The directory that holds `vial-qmk/`, `zmk-config-corne/`,
 *                   and `zmk-config-sofle/`. It defaults to the parent
 *                   directory of this script.
 *   --branch NAME   The `vial-qmk` branch that the claims describe. It defaults
 *                   to `vial`.
 *
 * The script always reads the `README.md` beside this script, never one below
 * `--root`. A worktree holds the README to check, and the child repositories
 * are gitignored. So a run from a worktree needs `--root ~/code/keyboards`, and
 * it still checks the README of the worktree.
 *
 * The exit code is the answer, and each code means one thing:
 *
 *   0   Every claim matches the tree.
 *   1   A claim differs. The claims stand on stderr, each with its README line.
 *   2   The script could not answer, so nobody knows whether the claims match.
 *       Bad usage, a missing repository, a `build.yaml` that is absent or that
 *       cannot be read, a branch that does not resolve, a keyboard of the build
 *       script in neither list of the scope, a bootloader with no known
 *       firmware format, a table of another shape, a wireless section of
 *       another shape, a Markdown parser that is not installed. The reason
 *       stands on stderr as one line.
 *
 * A caller must be able to tell 1 from 2: a wrong README is a README to fix,
 * and a script that could not answer is a script to fix. So no failure of the
 * script itself may leave through Node, which would print a stack over the
 * message and exit 1. Set `README_CLAIMS_STACK` to see the stack as well.
 *
 * The script fails closed. It reports "clean" for nothing that it could not
 * read. A keyboard in neither list of the scope, a row for a keyboard that
 * nobody builds, a bootloader that maps to no firmware format, a `build.yaml`
 * that is absent, cannot be read, or names no shield, a table of another shape,
 * a wireless section with no list, lists with no path, a code span of a
 * list that wraps to the next line: each one stops the run with exit code 2 and
 * names what it could not resolve. A Markdown parser that is not installed
 * stops the whole run with exit code 2, before any mode starts.
 *
 * The message of a `build.yaml` failure names `--root`, because the wrong root
 * is the usual cause.
 *
 * Each argument that the script does not read also stops the run with exit
 * code 2: an unknown option, a second mode, a word that follows no option, and
 * an option that stands twice. A skipped argument is a request that nobody
 * carries out.
 */
import { spawnSync, type SpawnSyncReturns } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, posix, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { inspect } from "node:util";
import assert from "node:assert/strict";
import type { Nodes, Root } from "mdast";

/** The child repositories, and the files this script reads from each one. */
const VIAL_QMK_DIR = "vial-qmk";
const ZMK_CORNE_DIR = "zmk-config-corne";
const ZMK_SOFLE_DIR = "zmk-config-sofle";
const BUILD_SCRIPT = "build-my-keyboard.sh";
const BUILD_YAML = "build.yaml";
const README_NAME = "README.md";

/** The `vial-qmk` branch that the README describes. */
const DEFAULT_BRANCH = "vial";

/** The extensions that a QMK build writes, and that the README names. */
const FIRMWARE_EXTENSIONS = ["uf2", "hex", "bin"] as const;

/**
 * The firmware format of each bootloader that this repository can reach.
 *
 * QMK sets the format in three places. platforms/avr/bootloader.mk:40 defaults
 * the AVR boards to hex. platforms/chibios/bootloader.mk:40 defaults the
 * ChibiOS boards to bin, and lines 118 and 124 raise tinyuf2 and uf2boot to
 * uf2. platforms/chibios/mcu_selection.mk:176 raises every RP2040 board to uf2,
 * which covers the rp2040 bootloader.
 *
 * The keys are the keys of the same case block in `build-my-keyboard.sh`, which
 * maps a bootloader to a split flash target. A bootloader outside this table
 * stops the run. A guess here would name a file that no build writes.
 */
const BOOTLOADER_FORMATS: Record<string, string> = {
  rp2040: "uf2",
  tinyuf2: "uf2",
  uf2boot: "uf2",
  caterina: "hex",
  "atmel-dfu": "hex",
  "lufa-dfu": "hex",
  "qmk-dfu": "hex",
  "stm32-dfu": "bin",
  "apm32-dfu": "bin",
  "gd32v-dfu": "bin",
};

/**
 * The firmware files that the README names, and that no build writes.
 *
 * Commit `bc15637ae9` brought these two files from KeyboardHoarders upstream on
 * 2025-11-05. They hold the keymap of somebody else. The README names them to
 * warn the reader away from them, so the name check must let them through.
 *
 * The tree must still hold both files. A file that went away takes its warning
 * with it, and this list is then out of date. So an absent file stops the run.
 */
const UPSTREAM_FIRMWARE = ["totem_vial_left.uf2", "totem_vial_right.uf2"] as const;

/**
 * What the keyboard table of `README.md` holds, and what it leaves out.
 *
 * `build-my-keyboard.sh` builds more keyboards than the table holds. The two
 * lists below say which keyboard takes which part, and every keyboard of the
 * build script stands in one list and in one list only.
 *
 * The scope answers for the keyboard table alone. The other claims of the
 * README, such as the two-file count, read every keyboard of the build script.
 */
export interface Scope {
  /** The keyboards that the table documents. Each one needs a row. */
  readonly documented: readonly string[];
  /** The keyboards that the table leaves out, each one with its reason. */
  readonly outOfScope: Readonly<Record<string, string>>;
}

/**
 * The keyboards that the keyboard table of `README.md` documents.
 *
 * The table holds the wired Corne alone. It holds one row for each name here,
 * and every cell of that row must match the tree. A name outside this list can
 * still stand in another claim of the README.
 */
const DOCUMENTED_KEYBOARDS: readonly string[] = ["crkbd"];

/**
 * The keyboards that `build-my-keyboard.sh` builds and the keyboard table of
 * `README.md` leaves out.
 *
 * A keyboard here takes no row on purpose, and the reason says why. That is the
 * difference between a keyboard nobody documents and a keyboard nobody
 * remembered. The build script still builds every one of them, and it stays the
 * place the reader looks.
 *
 * This list governs the keyboard table, and it governs nothing else. A keyboard
 * here still stands in the other claims of the README: the two-file section
 * counts it and names it when its build leaves a file for each half.
 *
 * A name leaves this list for one of two reasons: the table documents that
 * keyboard now, or the build script builds it no more. Both cases stop the run.
 */
const OUT_OF_SCOPE_KEYBOARDS: Readonly<Record<string, string>> = {
  totem:
    "The Totem takes a left build and a right build. build-my-keyboard.sh holds that build, and no procedure here flashes it.",
  sofle:
    "The Sofle keymap stays in this README, in the parity section. The firmware build of the Sofle stays in build-my-keyboard.sh.",
  lotus58:
    "The Lotus58 is an AVR board. Its flash needs avr-gcc, avrdude, and a bare make command that no script gives.",
  lily58:
    "The Lily58 is an AVR board. Its flash needs avr-gcc, dfu-programmer, and a bare make command that no script gives.",
};

/** The scope of the README, as the two lists above give it. */
const README_SCOPE: Scope = { documented: DOCUMENTED_KEYBOARDS, outOfScope: OUT_OF_SCOPE_KEYBOARDS };

/** The columns of the keyboard table, in the order the README writes them. */
const TABLE_COLUMNS = ["Name", "Keyboard path", "Keymap", "Builds", "Bootloader", "Firmware"] as const;

/** The column that each check reads, by index into a table row. */
const NAME_COLUMN = 0;
const PATH_COLUMN = 1;
const KEYMAP_COLUMN = 2;
const BUILDS_COLUMN = 3;
const BOOTLOADER_COLUMN = 4;
const FIRMWARE_COLUMN = 5;

/** The two words that the Builds cell holds. */
const TWO_BUILDS = "Two";
const ONE_BUILD = "One";

/** The sentence that carries the count of keyboards that give two files. */
const TWO_FILE_ANCHOR = /^(\S+) of my keyboards give two files:$/;

/**
 * Give the heading of the section that names the files of one wireless
 * keyboard.
 *
 * The section holds lists, and those lists name the files of the child
 * repository of the keyboard that the reader goes to. The parser matches this
 * pattern against the source text of each heading of the README. A heading of
 * another shape stops the run, because a section that nobody found is a section
 * that nobody checked.
 *
 * @param keyboard The ZMK keyboard whose section the pattern finds.
 * @returns The pattern for the heading, such as
 *   `## The wireless Corne — \`zmk-config-corne/\``.
 */
function wirelessHeading(keyboard: ZmkKeyboard): RegExp {
  return new RegExp(`^##\\s+The ${keyboard.title}\\s+—\\s+\`${keyboard.repository}/\`\\s*$`);
}

/** The mark that makes a backticked word a path: a directory and a name. */
const PATH_SEPARATOR = "/";

/** The mark that makes a backticked word a template, and no path at all. */
const TEMPLATE_MARK = "<";

/** Two separators together: an empty segment, which no path holds. */
const EMPTY_SEGMENT = PATH_SEPARATOR.repeat(2);

/** The mark that gives the revision of a Zephyr board name, and no path. */
const REVISION_MARK = "@";

/** The mark that makes a code span a command: a run of spaces, tabs, or line ends. */
const COMMAND_MARK = /\s+/;

/** The start of a URL that names its scheme, such as `https:` or `mailto:`. */
const URL_SCHEME = /^[a-z][a-z0-9+.-]*:/i;

/** The start of a URL that names a host and no scheme. */
const URL_HOST_MARK = "//";

/** The start of a URL that names a heading of the same page. */
const URL_FRAGMENT_MARK = "#";

/** What every bullet of a Markdown list starts with. */
const BULLET_MARK = "- ";

/** The npm package that reads Markdown as CommonMark does, as GitHub renders it. */
const MARKDOWN_PARSER_PACKAGE = "mdast-util-from-markdown";

/** The command that installs `MARKDOWN_PARSER_PACKAGE`. */
const INSTALL_COMMAND = "pnpm install";

/** The function that turns the text of a Markdown file into a syntax tree. */
type MarkdownParser = (markdown: string) => Root;

/**
 * The Markdown parser, or the error that says why it did not load.
 *
 * A static import of a package that is absent would fail before `main` runs.
 * Node would print a stack and exit 1, and exit 1 means a claim differs. So the
 * import happens here, and `main` reports a failure of it with exit code 2.
 * `parseWirelessPaths` throws the same error when a library caller uses it.
 */
const markdownParser: MarkdownParser | Error = await import("mdast-util-from-markdown").then(
  (module) => module.fromMarkdown,
  (cause: unknown) =>
    new Error(
      `the Markdown parser "${MARKDOWN_PARSER_PACKAGE}" did not load — run "${INSTALL_COMMAND}" in ` +
        `${resolve(dirname(fileURLToPath(import.meta.url)), "..")}, the directory that holds package.json`,
      { cause },
    ),
);

/** The number words that the count sentence can hold, from one upward. */
const NUMBER_WORDS = ["One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"] as const;

/**
 * The wireless Corne and the wireless Sofle, which are no keyboards of
 * `build-my-keyboard.sh`. Each one runs ZMK, and GitHub Actions builds it.
 *
 * Neither name is the name of a keyboard of the build script. The wired Sofle
 * is `sofle` there, so the wireless Sofle takes `zmk-sofle` here, and the two
 * never share a bullet or a difference. The self-test proves it.
 */
const ZMK_CORNE = "zmk-corne";
const ZMK_SOFLE = "zmk-sofle";

/** One ZMK keyboard, and the repository whose build matrix gives its files. */
export interface ZmkKeyboard {
  /** The name that `BULLET_NAMES` maps a bullet onto, such as `zmk-corne`. */
  readonly name: string;
  /** The words of the README heading for this keyboard, such as `wireless Corne`. */
  readonly title: string;
  /** The child repository whose `build.yaml` holds the build matrix. */
  readonly repository: string;
  /** The shield of the left half, and the shield of the right half. */
  readonly halves: readonly [string, string];
}

/**
 * Every ZMK keyboard, in the order that the two-file count gives them.
 *
 * The `build.yaml` of each repository holds the shields that GitHub Actions
 * builds. A keyboard gives a file for each half when its own matrix holds both
 * of its halves. A shield in the matrix of another repository counts for
 * nothing.
 */
const WIRELESS_CORNE: ZmkKeyboard = {
  name: ZMK_CORNE,
  title: "wireless Corne",
  repository: ZMK_CORNE_DIR,
  halves: ["corne_left", "corne_right"],
};
const WIRELESS_SOFLE: ZmkKeyboard = {
  name: ZMK_SOFLE,
  title: "wireless Sofle",
  repository: ZMK_SOFLE_DIR,
  halves: ["sofle_left", "sofle_right"],
};
const ZMK_KEYBOARDS: readonly ZmkKeyboard[] = [WIRELESS_CORNE, WIRELESS_SOFLE];

/** The build matrix of one ZMK keyboard, as its `build.yaml` gives it. */
export interface ZmkMatrix {
  /** The keyboard that the matrix builds. */
  readonly keyboard: ZmkKeyboard;
  /** Every shield of the matrix, with no repeats. */
  readonly shields: readonly string[];
}

/**
 * The name that each bullet of the two-file section writes in bold, mapped onto
 * the keyboard that it names. A bold name outside this table stops the run,
 * because a bullet that nobody can resolve is a bullet that nobody checked.
 *
 * I own two Cornes and two Sofles. So each of those names carries "wired" or
 * "wireless", and a bare "Corne" or "Sofle" stops the run. The wired Sofle
 * gives one file, and the wireless Sofle gives two.
 */
const BULLET_NAMES: Record<string, string> = {
  "wireless Corne": ZMK_CORNE,
  "wireless Sofle": ZMK_SOFLE,
  Totem: "totem",
  "wired Corne": "crkbd",
  "wired Sofle": "sofle",
  Lotus58: "lotus58",
  Lily58: "lily58",
};

/**
 * The stand-in for `make`. It records the argv, and it writes the firmware file
 * that the real make writes. It compiles nothing, and it reaches no network.
 *
 * QMK names the firmware in builddefs/build_keyboard.mk lines 29 to 44: the
 * keyboard path with each slash as an underscore, then the keymap, then the
 * converter when the build names one. This shim writes the same name, because
 * `build-my-keyboard.sh` renames that file after the build.
 *
 * `MAKE_FORMAT` holds the extension. An empty value writes no file at all,
 * which is what the first pass over each keyboard wants.
 */
const FAKE_MAKE = `#!/usr/bin/env bash
set -u
printf '%s' "$*" > "$MAKE_ARGV_FILE"
if [ -z "$MAKE_FORMAT" ]; then exit 0; fi
target=""
converter=""
for arg in "$@"; do
    case "$arg" in
        CONVERT_TO=*) converter=$(printf '%s' "$arg" | cut -d= -f2) ;;
        *=*)          ;;
        -*)           ;;
        *)            if [ -z "$target" ]; then target="$arg"; fi ;;
    esac
done
keyboard=$(printf '%s' "$target" | cut -d: -f1)
keymap=$(printf '%s' "$target" | cut -d: -f2)
base=$(printf '%s_%s' "$keyboard" "$keymap" | tr / _)
if [ -n "$converter" ]; then base=$(printf '%s_%s' "$base" "$converter"); fi
: > "$base.$MAKE_FORMAT"
`;

/** The line of `build-my-keyboard.sh` that refuses a build with no side. */
const EE_HANDS_REFUSAL = "defines EE_HANDS";

// ---------------------------------------------------------------------------
// The truth, as the tree gives it
// ---------------------------------------------------------------------------

/** What one keyboard of `build-my-keyboard.sh` really does. */
export interface Truth {
  /** The name that the script maps, such as `totem`. */
  readonly name: string;
  /** The keyboard path that the build names, such as `geigeigeist/totem`. */
  readonly keyboardPath: string;
  /** The keymap that the build names, such as `vial`. */
  readonly keymap: string;
  /** The `CONVERT_TO` value, or undefined when the build names none. */
  readonly converter: string | undefined;
  /** True when the script asks for a side, so each half needs a build. */
  readonly buildsTwo: boolean;
  /** The bootloader that flashes the board, such as `rp2040`. */
  readonly bootloader: string;
  /** The firmware extension, without its dot: `uf2`, `hex`, or `bin`. */
  readonly format: string;
  /** Every firmware file that the build leaves in the repository root. */
  readonly firmware: readonly string[];
}

/** One claim of the README that does not match the tree. */
export interface Difference {
  /** The line of `README.md` that carries the claim, from 1. */
  readonly line: number;
  /** What differs, in one sentence. */
  readonly message: string;
  /**
   * The keyboard that the claim belongs to, such as `crkbd`.
   *
   * The field stays undefined when the claim belongs to no one keyboard, and
   * when this script cannot find the keyboard of the claim.
   *
   * The summary line of each keyboard reads this field. Each producer below
   * writes its own sentence, so a read of the message text answers for one
   * producer alone.
   */
  readonly keyboard?: string;
}

/** One row of the keyboard table, as the README writes it. */
export interface TableRow {
  /** The line of `README.md` that holds the row, from 1. */
  readonly line: number;
  /** The cells of the row, trimmed, without the outer bars. */
  readonly cells: readonly string[];
}

/** One firmware file name that the README writes between backticks. */
export interface NamedFirmware {
  readonly line: number;
  readonly name: string;
}

/** A path of a wireless list that names a file of the child repository of the keyboard. */
const CHILD_REPOSITORY = "child";

/** A path of a wireless list that names a file of the repository that holds `README.md`. */
const README_REPOSITORY = "readme";

/**
 * A base for the URL parser, which needs an absolute URL. The `.invalid` TLD is
 * reserved, so the base never names a real host.
 */
const README_LINK_BASE = "https://readme.invalid/";

/** The words that name the repository of the README in a difference. */
const README_REPOSITORY_NAME = "this repository";

/** The repository whose tree must hold one path of a wireless list. */
export type PathRepository = typeof CHILD_REPOSITORY | typeof README_REPOSITORY;

/**
 * Say whether one repository holds one path.
 *
 * @param path The path, as the README writes it, below the repository.
 * @param repository The repository that must hold the path.
 * @returns True when the tree of that repository holds the path.
 */
export type Holds = (path: string, repository: PathRepository) => boolean;

/** One file that a wireless list of the README names between backticks. */
export interface NamedPath {
  /** The line of `README.md` that carries the claim, from 1. */
  readonly line: number;
  /**
   * The path below its repository. It is the path as the README writes it in a
   * code span, or the path that a relative link opens.
   */
  readonly path: string;
  /** The repository whose tree must hold the path. */
  readonly repository: PathRepository;
}

/** The count sentence of the two-file section, and the bullets below it. */
export interface TwoFileSection {
  /** The line of the count sentence, from 1. */
  readonly line: number;
  /** The number word of the count sentence, such as `Three`. */
  readonly word: string;
  /** The count that the word gives. */
  readonly count: number;
  /** The bold name of each bullet, in the order the README writes them. */
  readonly bullets: readonly NamedFirmware[];
}

// ---------------------------------------------------------------------------
// The readers
// ---------------------------------------------------------------------------

/**
 * Find every keyboard name that `build-my-keyboard.sh` maps.
 *
 * The names come from the script itself, so a new keyboard arrives here with no
 * help from anybody. A keyboard that the script maps and the README skips is
 * then a keyboard that this run stops on.
 *
 * @param source The whole text of `build-my-keyboard.sh`.
 * @returns The keyboard names, in the order the script writes them.
 * @throws If the script holds no `get_keyboard_path` function, or if the
 *   function maps no name. A silent empty list checks nothing at all.
 */
export function mappedKeyboardNames(source: string): string[] {
  const start = source.indexOf("get_keyboard_path()");
  if (start < 0) throw new Error(`${BUILD_SCRIPT} holds no get_keyboard_path function — did it change shape?`);
  const body = source.slice(start).split(/^\}/m)[0];
  const names: string[] = [];
  for (const match of body.matchAll(/^\s*([a-z0-9][a-z0-9_-]*)\)\s*echo "[^"]*"/gm)) {
    names.push(match[1]);
  }
  if (names.length === 0) {
    throw new Error(`get_keyboard_path in ${BUILD_SCRIPT} maps no keyboard — did it change shape?`);
  }
  return names;
}

/**
 * Stop the run when the scope and `build-my-keyboard.sh` name different
 * keyboards.
 *
 * The scope is a promise about every keyboard of the build script: the keyboard
 * table documents it, or somebody wrote down why the table leaves it out. A
 * keyboard in neither list breaks that promise, and it then goes undocumented in
 * silence. The README says nothing about it, and this script says nothing
 * either, so the two agree for the worst reason. That silence is the failure
 * this check exists for.
 *
 * @param mapped Every keyboard name that `build-my-keyboard.sh` maps.
 * @param scope The keyboards that the keyboard table documents, and the ones it
 *   leaves out.
 * @throws If a mapped keyboard stands in neither list, or a listed keyboard is
 *   no keyboard of the build script, or one keyboard stands in both lists.
 */
export function assertScopeCoversBuildScript(mapped: readonly string[], scope: Scope): void {
  const outOfScope = Object.keys(scope.outOfScope);
  for (const name of scope.documented) {
    if (!outOfScope.includes(name)) continue;
    throw new Error(
      `${name} stands in DOCUMENTED_KEYBOARDS and in OUT_OF_SCOPE_KEYBOARDS — a keyboard takes one list`,
    );
  }
  for (const name of mapped) {
    if (scope.documented.includes(name) || outOfScope.includes(name)) continue;
    throw new Error(
      `${BUILD_SCRIPT} maps ${name}, and neither DOCUMENTED_KEYBOARDS nor OUT_OF_SCOPE_KEYBOARDS holds it — ` +
        `give ${name} a row in ${README_NAME} and a place in DOCUMENTED_KEYBOARDS, ` +
        "or write down in OUT_OF_SCOPE_KEYBOARDS why the keyboard table leaves it out",
    );
  }
  const lists: readonly (readonly [string, readonly string[]])[] = [
    ["DOCUMENTED_KEYBOARDS", scope.documented],
    ["OUT_OF_SCOPE_KEYBOARDS", outOfScope],
  ];
  for (const [list, names] of lists) {
    for (const name of names) {
      if (mapped.includes(name)) continue;
      throw new Error(
        `${list} holds ${name}, and ${BUILD_SCRIPT} maps no such keyboard — remove ${name} from ${list}`,
      );
    }
  }
}

/** What one `make` command line asks the build for. */
export interface MakeCall {
  readonly keyboardPath: string;
  readonly keymap: string;
  /** The split flash target, or undefined when the build names no side. */
  readonly splitTarget: string | undefined;
  /** The `CONVERT_TO` value, or undefined when the build names none. */
  readonly converter: string | undefined;
}

/**
 * Read the `make` command line that `build-my-keyboard.sh` chose.
 *
 * @param argv The arguments of the make call, as one line of text.
 * @returns The keyboard path, the keymap, the split target, and the converter.
 * @throws If the line holds no target, or a target with no keymap. Such a line
 *   comes from a build script of another shape, and nobody can read it.
 */
export function parseMakeArgv(argv: string): MakeCall {
  const words = argv.trim().split(/\s+/).filter((word) => word.length > 0);
  let target = "";
  let converter: string | undefined;
  for (const word of words) {
    const conversion = /^CONVERT_TO=(.+)$/.exec(word);
    if (conversion) {
      converter = conversion[1];
      continue;
    }
    if (word.includes("=") || word.startsWith("-")) continue;
    if (target.length === 0) target = word;
  }
  const parts = target.split(":");
  if (target.length === 0 || parts.length < 2 || parts[0].length === 0 || parts[1].length === 0) {
    throw new Error(`the build script called make with [${argv}], which names no keyboard and keymap`);
  }
  return {
    keyboardPath: parts[0],
    keymap: parts[1],
    splitTarget: parts.length > 2 ? parts[2] : undefined,
    converter,
  };
}

/**
 * Give the firmware format of one bootloader.
 *
 * @param bootloader The bootloader name, such as `rp2040`.
 * @returns The extension without its dot: `uf2`, `hex`, or `bin`.
 * @throws If the table holds no such bootloader. A guess would name a file that
 *   no build writes, and the README would then send the reader after it.
 */
export function firmwareFormat(bootloader: string): string {
  const known = BOOTLOADER_FORMATS[bootloader];
  if (known === undefined) {
    throw new Error(
      `the ${bootloader} bootloader maps to no firmware format — add it to BOOTLOADER_FORMATS`,
    );
  }
  return known;
}

/**
 * Read the bootloader of a QMK converter.
 *
 * A converter changes the controller of a board, so it changes the bootloader
 * as well. `builddefs/converters.mk:19` finds the converter directory from the
 * `pin_compatible` value of the keyboard and the `CONVERT_TO` value.
 *
 * @param source The whole text of a `converter.mk`.
 * @returns The bootloader that the converter sets.
 * @throws If the file sets no bootloader.
 */
export function converterBootloader(source: string): string {
  const match = /^\s*BOOTLOADER\s*:?=\s*(\S+)/m.exec(source);
  if (!match) throw new Error("the converter.mk sets no BOOTLOADER — did QMK change shape?");
  return match[1];
}

/**
 * Read one field of the `qmk info -f text` report.
 *
 * @param source The whole report.
 * @param field The field name, such as `bootloader`.
 * @returns The value, or undefined when the report holds no such field.
 */
export function qmkField(source: string, field: string): string | undefined {
  for (const line of source.split("\n")) {
    const mark = `${field}: `;
    if (line.startsWith(mark)) return line.slice(mark.length).trim();
  }
  return undefined;
}

/**
 * Read every shield name of one ZMK build matrix.
 *
 * @param source The whole text of a `build.yaml`, such as
 *   `zmk-config-sofle/build.yaml`.
 * @param file The path of that `build.yaml`, for the message of a failure.
 * @returns Every word of every `shield:` line, with no repeats.
 * @throws If the file names no shield. A build matrix that nobody read gives
 *   its keyboard no place in the two-file count.
 */
export function shieldNames(source: string, file: string): string[] {
  const found = new Set<string>();
  for (const match of source.matchAll(/^\s*-?\s*shield:\s*(.+)$/gm)) {
    for (const word of match[1].trim().replace(/^["']|["']$/g, "").split(/\s+/)) {
      if (word.length > 0) found.add(word);
    }
  }
  if (found.size === 0) throw new Error(`${file} names no shield — did it change shape?`);
  return [...found];
}

/**
 * Say whether a ZMK build matrix gives its keyboard a file for each half.
 *
 * @param matrix The build matrix of one ZMK keyboard.
 * @returns True when the matrix holds both halves of its own keyboard.
 */
export function zmkGivesTwoFiles(matrix: ZmkMatrix): boolean {
  return matrix.keyboard.halves.every((shield) => matrix.shields.includes(shield));
}

/** The error codes of a read that finds no file at the path. */
const ABSENT_CODES = ["ENOENT", "ENOTDIR"];

/**
 * Read the build matrix of every ZMK keyboard.
 *
 * The wrong `--root` is the usual cause of a failure here. A worktree of this
 * repository holds no child repository, so a run from a worktree without
 * `--root` finds no `build.yaml`. So each message names `--root`.
 *
 * @param root The directory that holds `zmk-config-corne/` and
 *   `zmk-config-sofle/`.
 * @returns One build matrix for each keyboard of `ZMK_KEYBOARDS`, in that
 *   order.
 * @throws If a `build.yaml` is absent, if it cannot be read, or if it names no
 *   shield. A matrix that nobody read gives its keyboard no place in the count,
 *   and the check then reports clean for the wrong reason.
 */
export function readZmkMatrices(root: string): ZmkMatrix[] {
  return ZMK_KEYBOARDS.map((keyboard) => {
    const path = join(root, keyboard.repository, BUILD_YAML);
    let source: string;
    try {
      source = readFileSync(path, "utf8");
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code ?? "an unknown error";
      if (ABSENT_CODES.includes(code)) {
        throw new Error(`${path} is absent — give the directory that holds ${keyboard.repository} with ${ROOT_OPTION}`);
      }
      throw new Error(
        `${path} cannot be read (${code}) — give the directory that holds a readable ${keyboard.repository} ` +
          `with ${ROOT_OPTION}`,
      );
    }
    return { keyboard, shields: shieldNames(source, join(keyboard.repository, BUILD_YAML)) };
  });
}

// ---------------------------------------------------------------------------
// The README
// ---------------------------------------------------------------------------

/** Cut one Markdown table line into its cells. An empty answer is no row. */
function splitRow(line: string): string[] {
  const trimmed = line.trim();
  if (!trimmed.startsWith("|") || !trimmed.endsWith("|") || trimmed.length < 2) return [];
  return trimmed.slice(1, -1).split("|").map((cell) => cell.trim());
}

/** Say whether every cell of a row is the dashes below a table header. */
function isSeparator(cells: readonly string[]): boolean {
  return cells.length > 0 && cells.every((cell) => /^:?-{3,}:?$/.test(cell));
}

/** Take the words of a cell, without the backticks and the bold marks. */
export function plainCell(cell: string): string {
  return cell.replace(/[`*]/g, "").trim();
}

/** Take every backticked word of a cell, in the order the cell writes them. */
export function backtickedTokens(cell: string): string[] {
  return [...cell.matchAll(/`([^`\n]+)`/g)].map((match) => match[1]);
}

/**
 * Read the keyboard table of the README.
 *
 * @param readme The whole text of `README.md`.
 * @returns Every row below the header, each one with its line number.
 * @throws If the README holds no such table, or more than one, or a table with
 *   no dashes below the header, or a row of another width, or no row at all. A
 *   table that nobody could read is a table that nobody checked.
 */
export function parseKeyboardTable(readme: string): TableRow[] {
  const lines = readme.split("\n");
  const headers: number[] = [];
  for (const [index, line] of lines.entries()) {
    const cells = splitRow(line);
    if (cells.length === TABLE_COLUMNS.length && cells.every((cell, i) => cell === TABLE_COLUMNS[i])) {
      headers.push(index);
    }
  }
  if (headers.length === 0) {
    throw new Error(`${README_NAME} holds no table with the columns ${TABLE_COLUMNS.join(", ")}`);
  }
  if (headers.length > 1) {
    throw new Error(
      `${README_NAME} holds ${headers.length} tables with the columns ${TABLE_COLUMNS.join(", ")} — ` +
        "the script cannot tell which one holds the keyboards",
    );
  }
  const header = headers[0];
  if (!isSeparator(splitRow(lines[header + 1] ?? ""))) {
    throw new Error(`${README_NAME} line ${header + 2}: the keyboard table has no dashes below its header`);
  }
  const rows: TableRow[] = [];
  for (let index = header + 2; index < lines.length; index += 1) {
    const cells = splitRow(lines[index]);
    if (cells.length === 0) break;
    if (cells.length !== TABLE_COLUMNS.length) {
      throw new Error(
        `${README_NAME} line ${index + 1}: the row holds ${cells.length} cells, and the table holds ${TABLE_COLUMNS.length}`,
      );
    }
    rows.push({ line: index + 1, cells });
  }
  if (rows.length === 0) throw new Error(`${README_NAME}: the keyboard table holds no row`);
  return rows;
}

/**
 * Find every firmware file name that the README writes between backticks.
 *
 * A cell such as `.uf2` names an extension, not a file, so the name must start
 * with a letter or a digit.
 *
 * @param readme The whole text of `README.md`.
 * @returns Each name, with the line that carries it. A repeated name comes back
 *   once for each line, because each line is a claim of its own.
 */
export function firmwareNames(readme: string): NamedFirmware[] {
  const pattern = new RegExp(`^[A-Za-z0-9][A-Za-z0-9_.-]*\\.(?:${FIRMWARE_EXTENSIONS.join("|")})$`);
  const found: NamedFirmware[] = [];
  for (const [index, line] of readme.split("\n").entries()) {
    for (const token of backtickedTokens(line)) {
      if (pattern.test(token)) found.push({ line: index + 1, name: token });
    }
  }
  return found;
}

/**
 * Give the count that a number word holds.
 *
 * @param word A number word, such as `Three`. The case does not matter.
 * @returns The count, from 1.
 * @throws If the word is no number word that this script knows.
 */
export function numberWord(word: string): number {
  const index = NUMBER_WORDS.findIndex((known) => known.toLowerCase() === word.toLowerCase());
  if (index < 0) throw new Error(`"${word}" is no number word — the count sentence must start with one`);
  return index + 1;
}

/**
 * Give the number word of a count.
 *
 * @param count A count, from 1.
 * @returns The word, such as `Three`.
 * @throws If the count is outside the words that this script knows.
 */
export function wordForNumber(count: number): string {
  const word = NUMBER_WORDS[count - 1];
  if (word === undefined) throw new Error(`${count} has no number word — add it to NUMBER_WORDS`);
  return word;
}

/**
 * Read the section that counts the keyboards which give two files.
 *
 * The section starts at one sentence, and this function anchors on that
 * sentence alone. It reads no other English.
 *
 * @param readme The whole text of `README.md`.
 * @returns The count sentence, and the bold name of each bullet below it.
 * @throws If the README holds no such sentence, or more than one, or a count
 *   that is no number word, or a bullet with no bold name, or no bullet.
 */
export function parseTwoFileSection(readme: string): TwoFileSection {
  const lines = readme.split("\n");
  const anchors: number[] = [];
  for (const [index, line] of lines.entries()) {
    if (TWO_FILE_ANCHOR.test(line.trim())) anchors.push(index);
  }
  if (anchors.length === 0) {
    throw new Error(`${README_NAME} holds no sentence of the form "<Count> of my keyboards give two files:"`);
  }
  if (anchors.length > 1) {
    throw new Error(`${README_NAME} holds ${anchors.length} two-file count sentences, and the script reads one`);
  }
  const anchor = anchors[0];
  const word = (TWO_FILE_ANCHOR.exec(lines[anchor].trim()) as RegExpExecArray)[1];
  const bullets: NamedFirmware[] = [];
  let index = anchor + 1;
  while (index < lines.length && lines[index].trim().length === 0) index += 1;
  for (; index < lines.length; index += 1) {
    const line = lines[index].trim();
    if (!line.startsWith(BULLET_MARK)) break;
    const bold = /\*\*([^*]+)\*\*/.exec(line);
    if (!bold) {
      throw new Error(`${README_NAME} line ${index + 1}: the bullet names no keyboard in bold`);
    }
    bullets.push({ line: index + 1, name: bold[1].trim() });
  }
  if (bullets.length === 0) {
    throw new Error(`${README_NAME} line ${anchor + 1}: the two-file count sentence has no bullet below it`);
  }
  return { line: anchor + 1, word, count: numberWord(word), bullets };
}

/**
 * Say whether one code span of a list names a file.
 *
 * The word is a path when it holds a slash, and holds no `<`, no `@`, and no
 * empty segment. The slash keeps a plain board, the shield, and the Bluetooth
 * name out, because a plain name holds no slash. The `<` keeps a template out,
 * because the angle marks stand where each run writes a value of its own, and
 * no file carries the word itself.
 *
 * A Zephyr board name holds a slash as well, and the two other marks keep it
 * out. The `@` keeps `nice_nano@2.0.0/nrf52840/zmk` out, because the revision
 * of a board stands after it. The empty segment keeps `nice_nano//zmk` out:
 * its SoC part stands empty, and that puts two slashes together.
 *
 * @param token One word between backticks, without the backticks.
 * @returns True when the word names a file below a child repository.
 */
function namesPath(token: string): boolean {
  return (
    token.includes(PATH_SEPARATOR) &&
    !token.includes(TEMPLATE_MARK) &&
    !token.includes(REVISION_MARK) &&
    !token.includes(EMPTY_SEGMENT)
  );
}

/**
 * Give the path that one code span of a list claims, or nothing.
 *
 * A code span that holds whitespace is a command, such as
 * `./scripts/flash.ts --status`. Its first word is the claim, and only when that
 * word passes `namesPath`. So the program that a command runs gets a check. The
 * command `git -C zmk-config-sofle status` gives no claim, because `git` holds
 * no slash. The template `firmware/<date>-<short hash>/` gives no claim, because
 * its first word holds a `<`. Whitespace at the start or the end of the span is
 * no word, because CommonMark keeps it in some spans.
 *
 * @param value The text of the code span, without the backticks.
 * @returns The path that the span claims, or undefined when it claims none.
 */
function pathClaimOf(value: string): string | undefined {
  const word = value.trim().split(COMMAND_MARK)[0];
  return namesPath(word) ? word : undefined;
}

/**
 * Answer whether GitHub resolves one link against the repository that holds
 * `README.md`.
 *
 * GitHub resolves a relative URL against the repository of the README. So
 * `scripts/bump-zmk.ts`, `scripts/bump-zmk.ts#L10`, and `/scripts/bump-zmk.ts`
 * each name a file of that repository. A URL with a scheme, a URL that starts
 * with two slashes, a fragment of the same page, and an empty URL name no file
 * of it. A code span inside one of those links stays a claim of the child
 * repository. Thus the check stays strict when it cannot tell.
 *
 * @param url The URL of the link. It is undefined when the README defines no
 *   URL for a reference.
 * @returns True when the URL is relative.
 */
function resolvesInReadme(url: string | undefined): boolean {
  return (
    url !== undefined &&
    url !== "" &&
    !URL_SCHEME.test(url) &&
    !url.startsWith(URL_HOST_MARK) &&
    !url.startsWith(URL_FRAGMENT_MARK)
  );
}

/** A Markdown node with the position that the parser gave it. */
type PlacedNode = Nodes & { position: NonNullable<Nodes["position"]> };

/**
 * Give the position of one node, and fail when the parser gave it none.
 *
 * The parser sets a position on each node that it reads from text. A node with
 * none would get a line of zero or a guess, and a guess hides a claim.
 *
 * @param node A node of the syntax tree.
 * @returns The same node, typed with its position.
 * @throws If the node holds no position.
 */
function placed(node: Nodes): PlacedNode {
  if (node.position === undefined) {
    throw new Error(`${README_NAME}: the Markdown parser gave a ${node.type} node no position`);
  }
  return node as PlacedNode;
}

/**
 * Read every path that the lists of the wireless section of one keyboard name.
 *
 * The parser reads the README as CommonMark, as GitHub renders it. The section
 * is the top-level nodes between the heading of the keyboard and the next
 * heading of any depth. Each list of the section holds claims, whatever its
 * mark, and wherever it stands: at the top level, in a block quote, or inside
 * another list. Each code span of a list is a claim. A fenced code block, an
 * indented code block, and a line of prose are no claim. So a `#` line, a `- `
 * line, or a backtick inside a fence changes nothing.
 *
 * The prose around the list names the remote of the repository, which holds a
 * slash as well, and a remote is no file.
 *
 * A code span of a list is a path when it holds a slash, and holds no `<`, no
 * `@`, and no empty segment. So the template `firmware/<date>-<short hash>/`
 * and the board name `nice_nano@2.0.0//zmk` stay out. `namesPath` gives the
 * reason for each mark. A code span that holds whitespace is a command, and its
 * first word is the claim when that word is a path. `pathClaimOf` gives the rule.
 *
 * A path names a file of the child repository of the keyboard. A code span
 * inside a relative link is the exception. GitHub resolves that link against
 * the repository that holds `README.md`. The span claims the path of the URL,
 * the file that GitHub opens, in that repository. `linkedPath` removes the
 * fragment and the query. The text of the span is a second claim when it names
 * another file. `resolvesInReadme` gives the rule for each form of URL. Each
 * form of link counts: an inline link, and a full, a collapsed, or a shortcut
 * reference. The definition of a reference can stand anywhere in the README.
 *
 * The list comes from the README, so a new path (a word with a slash) arrives
 * here with no help from anybody. A file at the root of the child repository,
 * such as `build.yaml`, holds no slash, and it does not arrive here.
 *
 * @param readme The whole text of `README.md`.
 * @param keyboard The ZMK keyboard whose section the parser reads.
 * @returns Each path, with the line that carries it and the repository that
 *   must hold it. A path stands here once for each code span, because each span
 *   is a claim of its own.
 *
 * @throws If the Markdown parser did not load. Also if the README holds no
 *   section of the keyboard, or more than one, or a section with no list, or
 *   lists with no path of the child repository. Each one of those checks
 *   nothing in the child repository, and it reports clean for that reason. It
 *   also throws when a code span of a list wraps to the next line, because a
 *   path that the author split by chance goes unchecked. It also throws when
 *   the URL of a relative link holds a percent escape that does not decode.
 */
export function parseWirelessPaths(readme: string, keyboard: ZmkKeyboard): NamedPath[] {
  if (markdownParser instanceof Error) throw markdownParser;
  const document = markdownParser(readme);
  const top = document.children;
  const heading = wirelessHeading(keyboard);
  const headings: number[] = [];
  for (const [index, node] of top.entries()) {
    if (node.type !== "heading") continue;
    const { start, end } = placed(node).position;
    if (start.offset === undefined || end.offset === undefined) {
      throw new Error(`${README_NAME} line ${start.line}: the Markdown parser gave a heading no offset`);
    }
    if (heading.test(readme.slice(start.offset, end.offset).trim())) headings.push(index);
  }
  if (headings.length === 0) {
    throw new Error(`${README_NAME} holds no ${keyboard.title} section — did the heading change shape?`);
  }
  if (headings.length > 1) {
    throw new Error(`${README_NAME} holds ${headings.length} ${keyboard.title} sections, and the script reads one`);
  }
  const headingLine = placed(top[headings[0]]).position.start.line;
  const after = top.slice(headings[0] + 1);
  const next = after.findIndex((node) => node.type === "heading");
  const section = next === -1 ? after : after.slice(0, next);

  // CommonMark keeps the first definition of a label, as GitHub does, so a
  // later one changes nothing.
  const definitions = new Map<string, string>();
  const define = (node: Nodes): void => {
    if (node.type === "definition" && !definitions.has(node.identifier)) definitions.set(node.identifier, node.url);
    if ("children" in node) {
      for (const child of node.children) define(child);
    }
  };
  define(document);

  let lists = 0;
  const spans: { readonly span: PlacedNode; readonly link: string | undefined }[] = [];
  // Depth first, so the spans stand in the order of the README. A relative
  // link gives its URL to each span below it. Links do not nest.
  const visit = (node: Nodes, inList: boolean, link: string | undefined): void => {
    const insideList = inList || node.type === "list";
    const url =
      node.type === "link" ? node.url : node.type === "linkReference" ? definitions.get(node.identifier) : undefined;
    const holder = url !== undefined && resolvesInReadme(url) ? url : link;
    if (node.type === "list") lists += 1;
    if (node.type === "inlineCode" && insideList) spans.push({ span: placed(node), link: holder });
    if ("children" in node) {
      for (const child of node.children) visit(child, insideList, holder);
    }
  };
  for (const node of section) visit(node, false, undefined);

  if (lists === 0) {
    throw new Error(`${README_NAME} line ${headingLine}: the ${keyboard.title} section has no list below it`);
  }
  const found: NamedPath[] = [];
  for (const { span, link } of spans) {
    const { start, end } = span.position;
    if (start.line !== end.line) {
      throw new Error(
        `${README_NAME} line ${start.line}: a code span of the ${keyboard.title} list wraps to the next line — ` +
          "keep each code span on one line",
      );
    }
    const own = span.type === "inlineCode" ? pathClaimOf(span.value) : undefined;
    if (link === undefined) {
      if (own !== undefined) found.push({ line: start.line, path: own, repository: CHILD_REPOSITORY });
      continue;
    }
    const opened = linkedPath(link, start.line);
    found.push({ line: start.line, path: opened, repository: README_REPOSITORY });
    // The text of the span is a claim too, when it names another file.
    if (own !== undefined && posix.normalize(own).replace(/^\/+/, "") !== opened) {
      found.push({ line: start.line, path: own, repository: README_REPOSITORY });
    }
  }
  if (!found.some((claim) => claim.repository === CHILD_REPOSITORY)) {
    throw new Error(
      `${README_NAME} line ${headingLine}: the ${keyboard.title} list names no file of ${keyboard.repository} — ` +
        "did it change shape?",
    );
  }
  return found;
}

/** The paths that the lists of one wireless section name, and the keyboard they belong to. */
export interface WirelessList {
  /** The ZMK keyboard whose section holds the lists. */
  readonly keyboard: ZmkKeyboard;
  /** Each path of the lists, with its line. */
  readonly paths: NamedPath[];
}

/**
 * Read the paths of the lists of the wireless section of each ZMK keyboard.
 *
 * @param readme The whole text of `README.md`.
 * @returns One entry for each keyboard of `ZMK_KEYBOARDS`, in that order.
 * @throws What `parseWirelessPaths` throws for the first keyboard whose section
 *   has the wrong shape.
 */
export function readWirelessLists(readme: string): WirelessList[] {
  return ZMK_KEYBOARDS.map((keyboard) => ({ keyboard, paths: parseWirelessPaths(readme, keyboard) }));
}

/**
 * Give the count of the paths that the wireless lists name, for the summary
 * line of the run.
 *
 * Each path counts under the repository that must hold it. A path of a
 * relative link counts under this repository, whatever list holds it.
 *
 * @param lists The paths of the lists of each wireless keyboard.
 * @returns The counts, such as `5 path(s) of zmk-config-corne, 7 path(s) of
 *   zmk-config-sofle, 1 path(s) of this repository`.
 */
export function describePathCounts(lists: readonly WirelessList[]): string {
  const inChild = lists.map(
    ({ keyboard, paths }) =>
      `${paths.filter((claim) => claim.repository === CHILD_REPOSITORY).length} path(s) of ${keyboard.repository}`,
  );
  const inReadme = lists.flatMap(({ paths }) => paths).filter((claim) => claim.repository === README_REPOSITORY);
  return [...inChild, `${inReadme.length} path(s) of ${README_REPOSITORY_NAME}`].join(", ");
}

// ---------------------------------------------------------------------------
// The comparison
// ---------------------------------------------------------------------------

/**
 * Give the words that the Bootloader cell of one keyboard must hold.
 *
 * A converter changes the controller of the board, so the cell names the
 * bootloader of the converter and the converter itself.
 *
 * @param bootloader The bootloader that flashes the board.
 * @param converter The `CONVERT_TO` value, or undefined when there is none.
 * @returns The words, sorted, as the cell must hold them between backticks.
 */
export function expectedBootloaderTokens(bootloader: string, converter: string | undefined): string[] {
  const tokens = [bootloader];
  if (converter !== undefined) tokens.push(`CONVERT_TO=${converter}`);
  return tokens.sort();
}

/**
 * Say whether a build keeps a file for each half.
 *
 * @param firmware Every firmware file that the build leaves.
 * @returns True when a name carries a side. Only the ChibiOS split targets
 *   rename, because only they compile the side into the firmware.
 */
export function hasSidedName(firmware: readonly string[]): boolean {
  return firmware.some((name) => /_(?:left|right)\.[a-z0-9]+$/.test(name));
}

/**
 * Give every keyboard that leaves a file for each half.
 *
 * Each ZMK keyboard comes from the build matrix of its own repository, and each
 * wired keyboard comes from its own build. Every keyboard of
 * `build-my-keyboard.sh` reaches this list, because the count sentence of the
 * README counts the keyboards that give two files. A keyboard with no row in
 * the keyboard table gives two files all the same, and the reader who
 * remembers two files needs its name.
 *
 * @param matrices The build matrix of each ZMK keyboard, as `readZmkMatrices`
 *   gives them.
 * @param truths What the build really does, for each keyboard that ran.
 * @returns Each ZMK keyboard whose matrix holds both of its halves, in the
 *   order of the matrices, then each keyboard whose build renames the firmware
 *   per side.
 */
export function keyboardsWithTwoFiles(matrices: readonly ZmkMatrix[], truths: readonly Truth[]): string[] {
  return [
    ...matrices.filter(zmkGivesTwoFiles).map((matrix) => matrix.keyboard.name),
    ...truths.filter((truth) => hasSidedName(truth.firmware)).map((truth) => truth.name),
  ];
}

/**
 * Compare the keyboard table against the tree.
 *
 * The table must hold the documented keyboards, and those alone. A row for a
 * keyboard that the table leaves out differs, and the reason of that keyboard
 * stands in the message. A documented keyboard with no row differs as well,
 * because the README then documents a keyboard that the reader finds nowhere.
 * The truths hold every keyboard of the build script, so this check reads the
 * documented ones alone.
 *
 * @param rows Every row of the table, each one with its line number.
 * @param truths What the build really does, for every keyboard of the build
 *   script.
 * @param scope The keyboards that the keyboard table documents, and the ones it
 *   leaves out.
 * @returns Each cell that differs, and each row that the scope answers for,
 *   with the line that carries it.
 * @throws If a row names a keyboard that the build script maps no more, or if a
 *   keyboard takes more than one row. Such a table gives an answer for a
 *   keyboard that nobody builds, or two answers for one that somebody does.
 */
export function compareTable(rows: readonly TableRow[], truths: readonly Truth[], scope: Scope): Difference[] {
  const byName = new Map<string, TableRow[]>();
  for (const row of rows) {
    const name = plainCell(row.cells[NAME_COLUMN]);
    byName.set(name, [...(byName.get(name) ?? []), row]);
  }
  const differences: Difference[] = [];
  for (const [name, found] of byName) {
    if (found.length > 1) {
      throw new Error(
        `${README_NAME}: the keyboard table holds ${found.length} rows for ${name}, and the script maps it once`,
      );
    }
    if (scope.documented.includes(name)) continue;
    const reason = scope.outOfScope[name];
    if (reason === undefined) {
      throw new Error(
        `${README_NAME} line ${found[0].line}: the table names ${name}, and ${BUILD_SCRIPT} maps no such keyboard`,
      );
    }
    differences.push({
      line: found[0].line,
      message: `the table holds a row for ${name}, and the README leaves ${name} out: ${reason}`,
      keyboard: name,
    });
  }
  // A row that nobody wrote carries no line, so it takes the line of the first
  // row of the table. That line puts the reader at the table to fix.
  const tableLine = rows[0]?.line ?? 1;
  for (const truth of truths) {
    if (!scope.documented.includes(truth.name)) continue;
    const found = byName.get(truth.name);
    if (found === undefined) {
      differences.push({
        line: tableLine,
        message: `the README documents ${truth.name}, and the keyboard table holds no row for it`,
        keyboard: truth.name,
      });
      continue;
    }
    const row = found[0];
    const claims: readonly (readonly [number, string, string])[] = [
      [PATH_COLUMN, plainCell(row.cells[PATH_COLUMN]), truth.keyboardPath],
      [KEYMAP_COLUMN, plainCell(row.cells[KEYMAP_COLUMN]), truth.keymap],
      [BUILDS_COLUMN, plainCell(row.cells[BUILDS_COLUMN]), truth.buildsTwo ? TWO_BUILDS : ONE_BUILD],
      [
        BOOTLOADER_COLUMN,
        backtickedTokens(row.cells[BOOTLOADER_COLUMN]).sort().join(", "),
        expectedBootloaderTokens(truth.bootloader, truth.converter).join(", "),
      ],
      [FIRMWARE_COLUMN, plainCell(row.cells[FIRMWARE_COLUMN]), `.${truth.format}`],
    ];
    for (const [column, claim, tree] of claims) {
      if (claim === tree) continue;
      differences.push({
        line: row.line,
        message: `the ${TABLE_COLUMNS[column]} cell of ${truth.name} says ${claim || "nothing"}, and the tree says ${tree}`,
        keyboard: truth.name,
      });
    }
  }
  return differences;
}

/**
 * Add the upstream files to the names that a build writes.
 *
 * @param produced Every firmware file that the builds leave.
 * @param present Every firmware file that stands in the tree already.
 * @returns The names that the README may write, with no repeats.
 * @throws If the tree holds no such upstream file. The README warns the reader
 *   away from those two files. A file that went away takes its warning with it,
 *   and `UPSTREAM_FIRMWARE` is then out of date.
 */
export function acceptedFirmwareNames(produced: readonly string[], present: readonly string[]): string[] {
  for (const name of UPSTREAM_FIRMWARE) {
    if (!present.includes(name)) {
      throw new Error(
        `${UPSTREAM_FIRMWARE.join(" and ")} stand in UPSTREAM_FIRMWARE, and the tree holds no ${name} — ` +
          "the warning in the README and this list both need an edit",
      );
    }
  }
  return [...new Set([...produced, ...UPSTREAM_FIRMWARE])];
}

/**
 * Find the keyboard that a firmware file name belongs to.
 *
 * QMK names each firmware file after the keyboard path, with each slash as an
 * underscore, then the keymap. `FAKE_MAKE` writes the same name, and
 * `build-my-keyboard.sh` adds the side to it. So the keyboard path of a truth,
 * in that form, is the first part of every firmware file name of that keyboard.
 * A name that starts with it belongs to that keyboard, and a name that the
 * README got wrong still belongs to the keyboard of its path.
 *
 * The longest keyboard path wins, because one keyboard path can start another
 * one. Two keyboards of one keyboard path give no answer at all, because a
 * guess between them marks the wrong keyboard.
 *
 * @param name The firmware file name, such as `crkbd_rev1_vial_left.hex`.
 * @param truths What the build really does, for every keyboard of the build
 *   script.
 * @returns The keyboard name, or undefined when no keyboard path fits. The
 *   upstream files fit no keyboard path, because no build of this tree writes
 *   them.
 */
export function keyboardOfFirmwareName(name: string, truths: readonly Truth[]): string | undefined {
  let found: string | undefined;
  let longest = 0;
  for (const truth of truths) {
    const start = `${truth.keyboardPath.split("/").join("_")}_`;
    if (!name.startsWith(start)) continue;
    if (start.length > longest) {
      longest = start.length;
      found = truth.name;
      continue;
    }
    if (start.length === longest) found = undefined;
  }
  return found;
}

/**
 * Compare every firmware file name of the README against the tree.
 *
 * @param named Each name that the README writes, with its line.
 * @param accepted Every name that a build writes, and the upstream files.
 * @param truths What the build really does, for every keyboard of the build
 *   script. Each difference takes the keyboard of its file name from these.
 * @returns Each name that no build writes, with the line that carries it.
 */
export function compareFirmwareNames(
  named: readonly NamedFirmware[],
  accepted: readonly string[],
  truths: readonly Truth[],
): Difference[] {
  const differences: Difference[] = [];
  for (const claim of named) {
    if (accepted.includes(claim.name)) continue;
    differences.push({
      line: claim.line,
      message: `the README names ${claim.name}, and no build writes a file of that name`,
      keyboard: keyboardOfFirmwareName(claim.name, truths),
    });
  }
  return differences;
}

/** Give the bold name that the README writes for one keyboard. */
function bulletNameOf(keyboard: string): string {
  for (const [bold, name] of Object.entries(BULLET_NAMES)) {
    if (name === keyboard) return bold;
  }
  return keyboard;
}

/**
 * Compare the two-file section against the tree.
 *
 * The keyboard table holds the documented keyboards alone, and this section
 * reaches wider. It answers one question of the reader: which keyboard gave a
 * left file and a right file? So it names every keyboard that gives two files,
 * with a row in the table or without one.
 *
 * @param section The count sentence, and the bullets below it.
 * @param twoFileKeyboards Every keyboard that gives a file for each half, the
 *   ZMK keyboards too.
 * @returns The count and the bullets that differ, each with its line. A bullet
 *   belongs to the keyboard that it names, and the count belongs to the
 *   section, so the count carries no keyboard.
 * @throws If a bullet names a keyboard that this script cannot resolve. A
 *   bullet that nobody read is a bullet that nobody checked.
 */
export function compareTwoFileSection(
  section: TwoFileSection,
  twoFileKeyboards: readonly string[],
): Difference[] {
  const differences: Difference[] = [];
  const named: string[] = [];
  for (const bullet of section.bullets) {
    const keyboard = BULLET_NAMES[bullet.name];
    if (keyboard === undefined) {
      throw new Error(
        `${README_NAME} line ${bullet.line}: the bullet names the ${bullet.name}, ` +
          "and BULLET_NAMES maps no such keyboard",
      );
    }
    named.push(keyboard);
    if (!twoFileKeyboards.includes(keyboard)) {
      differences.push({
        line: bullet.line,
        message: `the bullet names the ${bullet.name}, and that keyboard gives one file`,
        keyboard,
      });
    }
  }
  for (const keyboard of twoFileKeyboards) {
    if (named.includes(keyboard)) continue;
    differences.push({
      line: section.line,
      message: `the ${bulletNameOf(keyboard)} gives two files, and no bullet below this line names it`,
      keyboard,
    });
  }
  if (section.count !== twoFileKeyboards.length) {
    differences.push({
      line: section.line,
      message:
        `the count says ${section.word}, and ${twoFileKeyboards.length} keyboards give two files — ` +
        `the word is ${wordForNumber(twoFileKeyboards.length)}`,
    });
  }
  return differences;
}

/**
 * Give the file that GitHub opens for a relative link of the README.
 *
 * The URL parser removes the fragment and the query, and it resolves `./` and
 * `../`. A leading slash means the root of the repository, so it goes away. The
 * percent escapes decode.
 *
 * @param url The URL of a relative link, as the README writes it.
 * @param line The line of the link, for the message of an error.
 * @returns The path of the file below the repository that holds `README.md`.
 * @throws If a percent escape of the URL does not decode.
 */
function linkedPath(url: string, line: number): string {
  const path = new URL(url, README_LINK_BASE).pathname.replace(/^\/+/, "");
  try {
    return decodeURIComponent(path);
  } catch {
    throw new Error(`${README_NAME} line ${line}: the link ${url} holds a percent escape that does not decode`);
  }
}

/**
 * Compare every path of the lists of one wireless keyboard against the tree.
 *
 * @param claims Each path that the README names, with its line and its
 *   repository.
 * @param keyboard The ZMK keyboard whose lists name the paths.
 * @param holds Says whether the repository of a claim holds its path.
 *   `treeHolds` reads the working tree, and a test passes its own.
 * @returns Each path that its repository does not hold, with the line that
 *   carries it. Every one of them belongs to the keyboard.
 */
export function compareWirelessPaths(claims: readonly NamedPath[], keyboard: ZmkKeyboard, holds: Holds): Difference[] {
  const differences: Difference[] = [];
  for (const claim of claims) {
    if (holds(claim.path, claim.repository)) continue;
    differences.push({
      line: claim.line,
      message:
        `the README names ${claim.path} in ` +
        `${claim.repository === README_REPOSITORY ? README_REPOSITORY_NAME : keyboard.repository}, ` +
        "and the tree holds no such file",
      keyboard: keyboard.name,
    });
  }
  return differences;
}

/**
 * Give the function that reads the working tree for the paths of one wireless
 * keyboard.
 *
 * The child repository of the keyboard stands below the root, on the branch
 * that stands there. A path of a relative link stands beside the README that
 * the run reads. A run from a worktree reads the README of the worktree, and
 * that README stands outside the root.
 *
 * @param root The directory that holds the child repository of the keyboard.
 * @param keyboard The ZMK keyboard whose lists name the paths.
 * @param readmeDirectory The directory that holds the `README.md` of the run.
 * @returns The function that says whether a repository holds a path.
 */
export function treeHolds(root: string, keyboard: ZmkKeyboard, readmeDirectory: string): Holds {
  return (path, repository) =>
    existsSync(join(repository === README_REPOSITORY ? readmeDirectory : join(root, keyboard.repository), path));
}

/**
 * Answer whether one keyboard carries a difference.
 *
 * The summary line of each keyboard reads this. It reads the keyboard field of
 * each difference, because that field says which keyboard the claim belongs to.
 * The message text says the same thing in the sentence of one producer alone,
 * so a read of the text marks the keyboard for that producer and for no other.
 *
 * @param differences Every difference that the run found.
 * @param keyboard The keyboard name, such as `crkbd`.
 * @returns True when one difference or more belongs to that keyboard.
 */
export function keyboardHasDifference(differences: readonly Difference[], keyboard: string): boolean {
  return differences.some((difference) => difference.keyboard === keyboard);
}

// ---------------------------------------------------------------------------
// The command line
// ---------------------------------------------------------------------------

/** Every argument that names a mode or an option starts with these two marks. */
const OPTION_PREFIX = "--";

const CHECK_MODE = "--check";
const SELF_TEST_MODE = "--self-test";
const ROOT_OPTION = "--root";
const BRANCH_OPTION = "--branch";

/** The options that take a value, so the mode is never one of them. */
const VALUE_OPTIONS = [ROOT_OPTION, BRANCH_OPTION];

/** The modes, so a second one gets a message of its own. */
const MODES = [CHECK_MODE, SELF_TEST_MODE];

/**
 * The three answers this script gives, as exit codes. A caller reads these, so
 * they are a contract: every one of them means one thing and nothing else.
 *
 * The whole point of the third one is that a caller can tell a wrong README
 * from a broken tool. A run that dies on its own would otherwise take the code
 * that means "a claim differs", and a caller would edit the README to please a
 * broken script.
 */
const EXIT_MATCH = 0;
const EXIT_DIFFER = 1;
const EXIT_BROKEN = 2;

/** Set this variable to any value to see the stack of a failure, not the line. */
const STACK_VARIABLE = "README_CLAIMS_STACK";

/** What stands before a thrown value that no `catch` can read as an Error. */
const NOT_AN_ERROR = "the run threw a value that is not an Error:";

/** The lines that name the whole command line, for every usage error. */
const USAGE = [
  `use ${CHECK_MODE} or ${SELF_TEST_MODE}, with ${ROOT_OPTION} DIR or ${BRANCH_OPTION} NAME`,
  `exit ${EXIT_MATCH}: every claim matches. ` +
    `exit ${EXIT_DIFFER}: a claim differs. ` +
    `exit ${EXIT_BROKEN}: the script could not answer.`,
  `set ${STACK_VARIABLE} to see the stack of a failure.`,
].join("\n");

/** One command line, as written, before a path is resolved against anything. */
export interface Arguments {
  /** The mode the command line asks for, such as `--check`. */
  readonly mode: string;
  /** The `--root` value, or undefined when the command line gives none. */
  readonly root: string | undefined;
  /** The `--branch` value, or undefined when the command line gives none. */
  readonly branch: string | undefined;
}

/**
 * Read one command line.
 *
 * The mode is the first argument that starts with `--` and takes no value, so
 * an option and its value can stand before the mode. A command line that names
 * no mode means `--check`. An unknown first mode comes back as it is, and
 * `main` names it.
 *
 * Every other argument must be an option that takes a value, or the value that
 * follows such an option. The function stops on each other argument, because a
 * skipped argument is a request that nobody carries out. A skipped
 * `--branchh main` checks the `vial` branch and reports the README clean.
 *
 * This function resolves no path, reads no file, and ends no process, so a test
 * can hand it any command line.
 *
 * @param args The arguments that follow the name of the script.
 * @returns The mode and the option values, as the command line writes them.
 * @throws If an option that takes a value carries none. `--check --root` would
 *   otherwise fall back to the default root and check a README that nobody
 *   asked about.
 * @throws If an argument is a second mode, an unknown option, a word that
 *   follows no option, or an option that stands twice.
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
      if (values.has(argument)) {
        throw new Error(`${argument} stands twice — give each option once`);
      }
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
    mode: mode ?? CHECK_MODE,
    root: values.get(ROOT_OPTION),
    branch: values.get(BRANCH_OPTION),
  };
}

/**
 * Turn a caught failure into the text that stands on stderr.
 *
 * Every message this script writes says what went wrong and what to do about
 * it, and a stack buries all of it. So the report gives the words alone. The
 * stack is not thrown away: `README_CLAIMS_STACK` brings it back for the
 * failure that needs it, which is the failure nobody wrote a message for.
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
 * are one directory here.
 *
 * The answer leans toward yes, because the two mistakes are not the same size.
 * A yes on an import runs a check that nobody asked for and says so out loud. A
 * no when the script is the program runs nothing, prints nothing, and exits 0,
 * which is this script reporting "clean" for the wrong reason. So anything this
 * function cannot resolve is a yes.
 *
 * @param entry The path the program was started with, `process.argv[1]`. It is
 *   undefined when nothing was started from a file, as under `node --eval`.
 * @param modulePath The path of this module.
 * @param real Resolves a path to the file it names. The tests pass their own.
 * @returns True to run the check. False only when both paths resolve and name
 *   different files, which is the one case that is certainly an import.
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
// The tree
// ---------------------------------------------------------------------------

/** What one run of a command gave back. */
interface Ran {
  readonly status: number;
  readonly stdout: string;
  readonly stderr: string;
}

/** Run one command, and give back what each stream held. */
function run(command: string, args: readonly string[], options: { cwd?: string; env?: NodeJS.ProcessEnv }): Ran {
  const result = spawnSync(command, [...args], {
    cwd: options.cwd,
    env: options.env ?? process.env,
    encoding: "utf8",
  });
  if (result.error) {
    throw new Error(`the run of ${command} failed: ${result.error.message}`);
  }
  return { status: result.status ?? 0, stdout: result.stdout ?? "", stderr: result.stderr ?? "" };
}

/** Run one command, and stop the whole run when it fails. */
function mustRun(command: string, args: readonly string[], options: { cwd?: string }): string {
  const ran = run(command, args, options);
  if (ran.status !== 0) {
    throw new Error(`${command} ${args.join(" ")} failed with ${ran.status}: ${ran.stderr.trim() || ran.stdout.trim()}`);
  }
  return ran.stdout;
}

/** Every firmware file that stands in one directory, sorted by name. */
function firmwareAt(directory: string): string[] {
  return readdirSync(directory)
    .filter((name) => FIRMWARE_EXTENSIONS.some((extension) => name.endsWith(`.${extension}`)))
    .sort();
}

/** Everything that the tree says, for one branch of `vial-qmk`. */
export interface Tree {
  readonly branch: string;
  readonly truths: readonly Truth[];
  readonly produced: readonly string[];
  readonly present: readonly string[];
  readonly twoFileKeyboards: readonly string[];
}

/**
 * Read the whole truth from the tree.
 *
 * The run happens in a temporary detached worktree of the branch, so it reads
 * the branch that the README describes and it changes nothing in `vial-qmk`.
 * The worktree goes away again in every case, and `git worktree prune` then
 * clears the record of it.
 *
 * The run reads every keyboard that the build script maps, because the README
 * claims something about each one. The keyboard table answers for the
 * documented keyboards, and the two-file section counts every keyboard that
 * leaves a file for each half. The run stops when a name stands outside both
 * lists of the scope.
 *
 * The run reads the build matrix of each ZMK keyboard before it makes the
 * worktree and before any build. So a wrong `--root` stops the run at once.
 *
 * @param root The directory that holds `vial-qmk/`, `zmk-config-corne/`, and
 *   `zmk-config-sofle/`.
 * @param branch The `vial-qmk` branch that the claims describe.
 * @param scope The keyboards that the keyboard table documents, and the ones it
 *   leaves out.
 * @returns What each build does, and which keyboards give two files.
 * @throws If a repository is absent, or a `build.yaml` is absent, cannot be
 *   read, or names no shield, or the branch does not resolve, or a keyboard of
 *   the build script stands in neither list of the scope, or a bootloader maps
 *   to no format, or a build gives an answer nobody can read.
 */
export function readTree(root: string, branch: string, scope: Scope): Tree {
  const vialQmk = join(root, VIAL_QMK_DIR);
  if (!existsSync(join(vialQmk, ".git"))) {
    throw new Error(`${vialQmk} is no git repository — give the directory that holds it with ${ROOT_OPTION}`);
  }
  const matrices = readZmkMatrices(root);
  const branches = run("git", ["-C", vialQmk, "rev-parse", "--verify", "--quiet", `refs/heads/${branch}`], {});
  if (branches.status !== 0) {
    throw new Error(`${VIAL_QMK_DIR} holds no branch ${branch} — name the branch of the claims with ${BRANCH_OPTION}`);
  }

  const stamp = `${process.pid}-${process.hrtime.bigint()}`;
  const sandbox = join(tmpdir(), `readme-claims-${stamp}`);
  const worktree = join(sandbox, "tree");
  const fakeBin = join(sandbox, "bin");
  let cleaned = false;
  const cleanUp = (): void => {
    if (cleaned) return;
    cleaned = true;
    rmSync(sandbox, { recursive: true, force: true });
    spawnSync("git", ["-C", vialQmk, "worktree", "prune"], { encoding: "utf8" });
  };
  process.on("exit", cleanUp);
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const) {
    process.on(signal, () => {
      cleanUp();
      process.exit(EXIT_BROKEN);
    });
  }

  try {
    mkdirSync(fakeBin, { recursive: true });
    const makePath = join(fakeBin, "make");
    writeFileSync(makePath, FAKE_MAKE);
    chmodSync(makePath, 0o755);
    mustRun("git", ["-C", vialQmk, "worktree", "add", "--detach", worktree, branch], {});

    const argvFile = join(sandbox, "make-argv.txt");
    const environment: NodeJS.ProcessEnv = {
      ...process.env,
      PATH: `${fakeBin}:${process.env.PATH ?? ""}`,
      MAKE_ARGV_FILE: argvFile,
      QMK_HOME: worktree,
    };

    /** Run the build script once, and give back the argv that make received. */
    const build = (args: readonly string[], format: string): { ran: Ran; argv: string } => {
      rmSync(argvFile, { force: true });
      const ran = run(`./${BUILD_SCRIPT}`, args, {
        cwd: worktree,
        env: { ...environment, MAKE_FORMAT: format },
      });
      const argv = existsSync(argvFile) ? readFileSync(argvFile, "utf8") : "";
      return { ran, argv };
    };

    /** Ask the QMK CLI for one field of one keyboard. */
    const askQmk = (keyboardPath: string, field: string): string | undefined => {
      const ran = run("qmk", ["info", "-kb", keyboardPath, "-f", "text"], { cwd: worktree, env: environment });
      return qmkField(ran.stdout, field);
    };

    const present = firmwareAt(worktree);
    const mapped = mappedKeyboardNames(readFileSync(join(worktree, BUILD_SCRIPT), "utf8"));
    assertScopeCoversBuildScript(mapped, scope);
    const truths: Truth[] = [];

    for (const name of mapped) {
      const plain = build([name], "");
      let call: MakeCall;
      let buildsTwo: boolean;
      if (plain.ran.status === 0 && plain.argv.length > 0) {
        call = parseMakeArgv(plain.argv);
        buildsTwo = false;
      } else if (plain.ran.stderr.includes(EE_HANDS_REFUSAL)) {
        const sided = build([name, "left"], "");
        if (sided.argv.length === 0) {
          throw new Error(`${BUILD_SCRIPT} ${name} left called no make: ${sided.ran.stderr.trim()}`);
        }
        call = parseMakeArgv(sided.argv);
        buildsTwo = true;
      } else {
        throw new Error(`${BUILD_SCRIPT} ${name} gave no build: ${plain.ran.stderr.trim() || plain.ran.stdout.trim()}`);
      }

      let bootloader = askQmk(call.keyboardPath, "bootloader");
      if (bootloader === undefined) {
        throw new Error(
          `the QMK CLI named no bootloader for ${call.keyboardPath} — ` +
            `run 'qmk info -kb ${call.keyboardPath} -f text' in ${worktree} and read the error`,
        );
      }
      if (call.converter !== undefined) {
        const pinCompatible = askQmk(call.keyboardPath, "pin_compatible");
        if (pinCompatible === undefined) {
          throw new Error(
            `${call.keyboardPath} converts to ${call.converter}, and the QMK CLI gives it no pin_compatible value`,
          );
        }
        const converterMk = join("converters", `${pinCompatible}_to_${call.converter}`, "converter.mk");
        const platforms = readdirSync(join(worktree, "platforms"))
          .map((platform) => join(worktree, "platforms", platform, converterMk))
          .filter((path) => existsSync(path));
        if (platforms.length !== 1) {
          throw new Error(
            `${platforms.length} converters answer for ${pinCompatible}_to_${call.converter}, and QMK takes one`,
          );
        }
        bootloader = converterBootloader(readFileSync(platforms[0], "utf8"));
      }
      const format = firmwareFormat(bootloader);

      for (const stale of firmwareAt(worktree)) unlinkSync(join(worktree, stale));
      const sides = buildsTwo ? [["left"], ["right"]] : [[]];
      for (const side of sides) {
        const made = build([name, ...side], format);
        if (made.ran.status !== 0) {
          throw new Error(`${BUILD_SCRIPT} ${[name, ...side].join(" ")} failed: ${made.ran.stderr.trim()}`);
        }
      }
      const firmware = firmwareAt(worktree);
      if (firmware.length === 0) {
        throw new Error(`the build of ${name} left no firmware file, so nobody can name it`);
      }

      truths.push({
        name,
        keyboardPath: call.keyboardPath,
        keymap: call.keymap,
        converter: call.converter,
        buildsTwo,
        bootloader,
        format,
        firmware,
      });
    }

    return {
      branch,
      truths,
      produced: truths.flatMap((truth) => truth.firmware),
      present,
      twoFileKeyboards: keyboardsWithTwoFiles(matrices, truths),
    };
  } finally {
    cleanUp();
  }
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

/** One truth, with every field set, for a test to change one field of. */
function truthFixture(over: Partial<Truth> = {}): Truth {
  return {
    name: "totem",
    keyboardPath: "geigeigeist/totem",
    keymap: "vial",
    converter: undefined,
    buildsTwo: true,
    bootloader: "rp2040",
    format: "uf2",
    firmware: ["geigeigeist_totem_vial_left.uf2", "geigeigeist_totem_vial_right.uf2"],
    ...over,
  };
}

/** A keyboard table with one row for each cell text that a test gives. */
function tableFixture(rows: readonly string[]): string {
  return [
    "# Keyboards",
    "",
    `| ${TABLE_COLUMNS.join(" | ")} |`,
    `| ${TABLE_COLUMNS.map(() => "---").join(" | ")} |`,
    ...rows,
    "",
    "The wired Corne is `crkbd`.",
  ].join("\n");
}

/** The row that the Totem takes when every cell of it matches the tree. */
const TOTEM_ROW = "| `totem` | `geigeigeist/totem` | `vial` | **Two** | `rp2040` | `.uf2` |";

/** The row that the wired Corne takes when every cell of it matches the tree. */
const CRKBD_ROW = "| `crkbd` | `crkbd/rev1` | `vial` | **Two** | `rp2040` through `CONVERT_TO=rp2040_ce` | `.uf2` |";

/**
 * A scope for one test: the keyboards it documents, and the ones it leaves out.
 *
 * The reason of each out-of-scope keyboard stands in the message of a
 * difference, so a test reads the reason back.
 */
function scopeFixture(documented: readonly string[], outOfScope: readonly string[] = []): Scope {
  return {
    documented,
    outOfScope: Object.fromEntries(outOfScope.map((name) => [name, `The tests leave the ${name} out.`])),
  };
}

/** A two-file section with the given count word and bullets. */
function twoFileFixture(word: string, bullets: readonly string[]): string {
  return [
    "### I remember a left file and a right file. Which keyboard was that?",
    "",
    `${word} of my keyboards give two files:`,
    "",
    ...bullets.map((name) => `- The **${name}** gives two files.`),
    "",
    "The Sofle takes one build for both halves.",
  ].join("\n");
}

/** A ZMK build matrix with one entry for each shield list that a test gives. */
function buildYamlFixture(shields: readonly string[]): string {
  return ["---", "include:", ...shields.flatMap((shield) => ["  - board: nice_nano_v2", `    shield: ${shield}`])].join(
    "\n",
  );
}

/**
 * Give the ZMK keyboard of one name, as `ZMK_KEYBOARDS` holds it.
 *
 * @param name The name of the keyboard, such as `zmk-corne`.
 * @returns The keyboard.
 * @throws An assertion error if `ZMK_KEYBOARDS` holds no keyboard of that name.
 */
function zmkKeyboardFixture(name: string): ZmkKeyboard {
  const found = ZMK_KEYBOARDS.find((keyboard) => keyboard.name === name);
  assert.ok(found, `ZMK_KEYBOARDS holds ${name}`);
  return found;
}

/**
 * Run one test against a root of its own, and remove the root after the test.
 *
 * The name of the root holds the process ID and a clock reading in
 * nanoseconds. So two runs of the self-test at the same time never share a
 * root.
 *
 * @param files The text of each `build.yaml`, by the name of its repository.
 * @param action The test. It gets the path of the root.
 * @returns What the test returns.
 */
function withZmkRoot<T>(files: Readonly<Record<string, string>>, action: (root: string) => T): T {
  const root = join(tmpdir(), `readme-claims-test-${process.pid}-${process.hrtime.bigint()}`);
  mkdirSync(root, { recursive: true });
  try {
    for (const [repository, source] of Object.entries(files)) {
      mkdirSync(join(root, repository), { recursive: true });
      writeFileSync(join(root, repository, BUILD_YAML), source);
    }
    return action(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

/**
 * Run a copy of this script where no `node_modules` directory can be found.
 *
 * The copy stands in a directory of its own below the temporary directory, with
 * a `package.json` that makes it an ES module, as the real one is. No parent
 * directory holds `node_modules`, so the Markdown parser cannot load. The run
 * uses `--check` against an empty root. The name of the directory holds the
 * process ID and a clock reading in nanoseconds, so two runs never share one.
 * The child gets no `GIT_` variable, so it never reaches the repository of the
 * caller.
 *
 * @returns The result of the run, with its exit status and its standard error.
 */
function runWithoutParser(): SpawnSyncReturns<string> {
  const base = join(tmpdir(), `readme-claims-no-parser-${process.pid}-${process.hrtime.bigint()}`);
  const scripts = join(base, "scripts");
  const emptyRoot = join(base, "root");
  mkdirSync(scripts, { recursive: true });
  mkdirSync(emptyRoot, { recursive: true });
  try {
    writeFileSync(join(base, "package.json"), JSON.stringify({ type: "module" }));
    const copy = join(scripts, "readme-claims.ts");
    writeFileSync(copy, readFileSync(fileURLToPath(import.meta.url)));
    const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith("GIT_")));
    return spawnSync(process.execPath, [...process.execArgv, copy, "--check", "--root", emptyRoot], {
      encoding: "utf8",
      timeout: 60_000,
      env,
    });
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
}

/**
 * The wireless section of one keyboard, with the lines that a test gives.
 *
 * The prose above the lines names the remote of the repository, which holds a
 * slash and is no file. The line below them names `NOTES.md` through a
 * Markdown link. Both stand outside every list, so neither is a claim.
 */
function wirelessFixture(bullets: readonly string[], keyboard: ZmkKeyboard = WIRELESS_CORNE): string {
  return [
    "# Keyboards",
    "",
    `## The ${keyboard.title} — \`${keyboard.repository}/\``,
    "",
    `ZMK, not QMK. Remote is \`git@github.com:timmattison/${keyboard.repository}.git\`.`,
    "",
    ...bullets,
    "",
    `[\`NOTES.md\`](${keyboard.repository}/NOTES.md) in that repository gives the layers.`,
  ].join("\n");
}

/** The bullet lines that the wireless Corne section holds today. */
const WIRELESS_BULLETS: readonly string[] = [
  "- Controllers are nice!nano v2, and `build.yaml` names the board",
  "  `nice_nano@2.0.0//zmk`. Displays are `nice_view`.",
  "- The Bluetooth name is `CorneWireless`.",
  "- ZMK Studio is on, and only the **left** half talks to it over USB.",
  "- GitHub Actions builds the firmware. I do not build it on this machine.",
  "- `scripts/get-firmware.ts` in that repository gets the newest green firmware",
  "  into `firmware/<date>-<short hash>/`, with a manifest that names the commit.",
  "- The keymap is `config/corne.keymap`. The options are `config/corne.conf`.",
];

/**
 * The paths this script really arrives under. `SCRIPT_REAL` is what both sides
 * read as when the script runs from its own directory. The other three are what
 * `process.argv[1]` reads as when the script is reached another way.
 */
const SCRIPT_REAL = "/Volumes/SamsungSSDs/code/keyboards/scripts/readme-claims.ts";
const SCRIPT_ALIAS = "/Users/timmattison/code/keyboards/scripts/readme-claims.ts";
const SCRIPT_LINK = "/Users/timmattison/.local/bin/readme-claims";
const IMPORTER = "/Users/timmattison/code/keyboards/scripts/readme-claims.test.ts";

/**
 * A file system that stands only in the test: path to the file it names.
 *
 * `SCRIPT_ALIAS` is a second mount of one disk, and `SCRIPT_LINK` is a symlink
 * with no extension. Both resolve onto `SCRIPT_REAL`. A path this map does not
 * hold throws the way `realpathSync` throws.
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

function selfTest(): void {
  // The keyboard names come from the build script, so a new keyboard needs no
  // edit here. One fixture for each form the case block arrives in.
  const caseBlock = [
    "get_keyboard_path() {",
    '    case "$1" in',
    '        totem)   echo "geigeigeist/totem" ;;',
    '        crkbd)   echo "crkbd/rev1" ;;',
    '        lily58)  echo "lily58/r2g" ;;',
    '        *)       echo "" ;;',
    "    esac",
    "}",
    "",
    "get_keymap() {",
    '    case "$1" in',
    '        sofle) echo "bertotrackpad" ;;',
    "    esac",
    "}",
  ].join("\n");
  assert.deepEqual(mappedKeyboardNames(caseBlock), ["totem", "crkbd", "lily58"], "the mapped names");

  // MUTATION: a build script of another shape must stop the run. An empty list
  // checks no keyboard at all, and it reports clean for that reason.
  assert.throws(() => mappedKeyboardNames("nothing here"), /holds no get_keyboard_path function/);
  assert.throws(
    () => mappedKeyboardNames('get_keyboard_path() {\n    case "$1" in\n    esac\n}\n'),
    /maps no keyboard/,
  );

  // The scope of the README is a promise about every keyboard of the build
  // script: the keyboard table documents it, or somebody wrote down why it
  // stays out.
  const unionScope = scopeFixture(["crkbd"], ["totem"]);
  assert.doesNotThrow(
    () => assertScopeCoversBuildScript(["totem", "crkbd"], unionScope),
    "the two lists together hold every keyboard of the build script",
  );

  // MUTATION: a keyboard in neither list must stop the run. This is the failure
  // that lets a new keyboard of the build script go undocumented in silence.
  assert.throws(
    () => assertScopeCoversBuildScript(["totem", "crkbd", "planck"], unionScope),
    /maps planck, and neither DOCUMENTED_KEYBOARDS nor OUT_OF_SCOPE_KEYBOARDS holds it/,
  );

  // MUTATION: a list that names a keyboard the build script dropped must stop
  // the run as well. Such a name gives an answer for a keyboard nobody builds.
  assert.throws(
    () => assertScopeCoversBuildScript(["totem"], unionScope),
    /DOCUMENTED_KEYBOARDS holds crkbd, and build-my-keyboard\.sh maps no such keyboard/,
  );
  assert.throws(
    () => assertScopeCoversBuildScript(["crkbd"], unionScope),
    /OUT_OF_SCOPE_KEYBOARDS holds totem, and build-my-keyboard\.sh maps no such keyboard/,
  );

  // MUTATION: one keyboard in both lists is a contradiction. The answer for it
  // then depends on an order that nobody wrote down.
  assert.throws(
    () =>
      assertScopeCoversBuildScript(["crkbd"], {
        documented: ["crkbd"],
        outOfScope: { crkbd: "The tests put the wired Corne in both lists." },
      }),
    /crkbd stands in DOCUMENTED_KEYBOARDS and in OUT_OF_SCOPE_KEYBOARDS/,
  );

  // One fixture for each form a make command line arrives in.
  assert.deepEqual(
    { ...parseMakeArgv("lily58/r2g:vial") },
    { keyboardPath: "lily58/r2g", keymap: "vial", splitTarget: undefined, converter: undefined },
    "a plain build",
  );
  assert.deepEqual(
    { ...parseMakeArgv("sofle/rev1:bertotrackpad CONVERT_TO=rp2040_ce") },
    { keyboardPath: "sofle/rev1", keymap: "bertotrackpad", splitTarget: undefined, converter: "rp2040_ce" },
    "a build with a converter",
  );
  assert.deepEqual(
    { ...parseMakeArgv("geigeigeist/totem:vial:uf2-split-left") },
    { keyboardPath: "geigeigeist/totem", keymap: "vial", splitTarget: "uf2-split-left", converter: undefined },
    "a sided ChibiOS build",
  );
  assert.deepEqual(
    { ...parseMakeArgv("crkbd/rev1:vial:avrdude-split-right") },
    { keyboardPath: "crkbd/rev1", keymap: "vial", splitTarget: "avrdude-split-right", converter: undefined },
    "a sided AVR build",
  );

  // MUTATION: a command line that names no keyboard and keymap must stop the
  // run. One fixture for each form that a line of no use arrives in.
  for (const [what, argv] of [
    ["an empty line", ""],
    ["a target with no keymap", "lily58/r2g"],
    ["a variable and nothing else", "CONVERT_TO=rp2040_ce"],
    ["a keymap with no keyboard", ":vial"],
  ] as const) {
    assert.throws(() => parseMakeArgv(argv), /names no keyboard and keymap/, `${what} stops the run`);
  }

  // The firmware format follows the bootloader. One fixture for each family.
  assert.equal(firmwareFormat("rp2040"), "uf2", "an RP2040 board writes a uf2");
  assert.equal(firmwareFormat("tinyuf2"), "uf2", "a tinyuf2 board writes a uf2");
  assert.equal(firmwareFormat("caterina"), "hex", "a caterina board writes a hex");
  assert.equal(firmwareFormat("atmel-dfu"), "hex", "an atmel-dfu board writes a hex");
  assert.equal(firmwareFormat("stm32-dfu"), "bin", "an stm32-dfu board writes a bin");

  // MUTATION: an unknown bootloader must stop the run, never take a default.
  assert.throws(() => firmwareFormat("wb32-dfu"), /the wb32-dfu bootloader maps to no firmware format/);

  // A converter carries its own bootloader, because it changes the controller.
  assert.equal(
    converterBootloader("MCU := RP2040\nBOARD := QMK_PM2040\nBOOTLOADER := rp2040\n"),
    "rp2040",
    "the converter names its bootloader",
  );
  assert.throws(() => converterBootloader("MCU := RP2040\n"), /sets no BOOTLOADER/);

  // The QMK CLI answers in plain lines of `field: value`.
  const report = "bootloader: caterina\ndevelopment_board: promicro\npin_compatible: promicro\n";
  assert.equal(qmkField(report, "bootloader"), "caterina", "the bootloader field");
  assert.equal(qmkField(report, "pin_compatible"), "promicro", "the pin_compatible field");
  assert.equal(qmkField(report, "processor"), undefined, "a field that the report skips");

  // The ZMK build matrix names the shields of each half.
  const matrix = [
    "include:",
    '  - board: "nice_nano@2.0.0//zmk"',
    "    shield: corne_left nice_view_adapter nice_view",
    '  - board: "nice_nano@2.0.0//zmk"',
    "    shield: corne_right nice_view_adapter nice_view",
    '  - board: "nice_nano@2.0.0//zmk"',
    "    shield: settings_reset",
  ].join("\n");
  const corneYaml = join(ZMK_CORNE_DIR, BUILD_YAML);
  const corneKeyboard = zmkKeyboardFixture(ZMK_CORNE);
  assert.deepEqual(
    shieldNames(matrix, corneYaml).sort(),
    ["corne_left", "corne_right", "nice_view", "nice_view_adapter", "settings_reset"],
    "every shield of the matrix",
  );
  assert.equal(
    zmkGivesTwoFiles({ keyboard: corneKeyboard, shields: shieldNames(matrix, corneYaml) }),
    true,
    "both halves have a shield",
  );
  assert.equal(
    zmkGivesTwoFiles({ keyboard: corneKeyboard, shields: ["corne_left"] }),
    false,
    "one half alone gives one file",
  );

  // MUTATION: a build matrix that nobody read must stop the run.
  assert.throws(() => shieldNames("include:\n", corneYaml), /zmk-config-corne\/build\.yaml names no shield/);

  // The wireless Sofle runs ZMK too, and the build.yaml of its own repository
  // gives it a file for each half. The run reads each build.yaml from the root,
  // so these fixtures do the same. One fixture for each form that a matrix of
  // the Sofle arrives in.
  const corneBoth = buildYamlFixture([
    "corne_left nice_view_adapter nice_view",
    "corne_right nice_view_adapter nice_view",
    "settings_reset",
  ]);
  const twoFilesUnder = (files: Readonly<Record<string, string>>): string[] =>
    withZmkRoot(files, (root) => keyboardsWithTwoFiles(readZmkMatrices(root), []));
  assert.deepEqual(
    twoFilesUnder({
      [ZMK_CORNE_DIR]: corneBoth,
      [ZMK_SOFLE_DIR]: buildYamlFixture(["sofle_left", "sofle_right", "settings_reset"]),
    }),
    [ZMK_CORNE, ZMK_SOFLE],
    "a Sofle build matrix with both shields gives the wireless Sofle two files",
  );
  assert.deepEqual(
    twoFilesUnder({
      [ZMK_CORNE_DIR]: corneBoth,
      [ZMK_SOFLE_DIR]: buildYamlFixture(["sofle_left nice_view_adapter nice_view", "sofle_right", "settings_reset"]),
    }),
    [ZMK_CORNE, ZMK_SOFLE],
    "a left shield that carries the display shields of the vendor still counts",
  );
  assert.deepEqual(
    twoFilesUnder({
      [ZMK_CORNE_DIR]: buildYamlFixture(["corne_left", "settings_reset"]),
      [ZMK_SOFLE_DIR]: buildYamlFixture(["sofle_left", "sofle_right"]),
    }),
    [ZMK_SOFLE],
    "the matrix of the Sofle counts when the matrix of the Corne does not",
  );

  // MUTATION: one half alone gives one file. So a Sofle matrix with the left
  // shield alone gives the wireless Sofle no place in the count.
  assert.deepEqual(
    twoFilesUnder({
      [ZMK_CORNE_DIR]: corneBoth,
      [ZMK_SOFLE_DIR]: buildYamlFixture(["sofle_left", "settings_reset"]),
    }),
    [ZMK_CORNE],
    "a Sofle build matrix with sofle_left alone gives the wireless Sofle one file",
  );

  // MUTATION: a shield counts only in the repository of its own keyboard. A
  // count over the shields of both repositories together would give each
  // keyboard the files of the other one.
  assert.deepEqual(
    twoFilesUnder({
      [ZMK_CORNE_DIR]: buildYamlFixture(["sofle_left", "sofle_right"]),
      [ZMK_SOFLE_DIR]: buildYamlFixture(["corne_left", "corne_right"]),
    }),
    [],
    "each build matrix answers for its own keyboard alone",
  );

  // MUTATION: a Sofle matrix that the script cannot read must stop the run, and
  // the message must name --root. A matrix that nobody read gives the wireless
  // Sofle no place in the count, and the check then reports clean for the wrong
  // reason. One fixture for each form that an unreadable matrix arrives in.
  const absent =
    /zmk-config-sofle\/build\.yaml is absent — give the directory that holds zmk-config-sofle with --root/;
  const unreadable =
    /zmk-config-sofle\/build\.yaml cannot be read \(E[A-Z]+\) — give the directory that holds a readable zmk-config-sofle with --root/;
  const unreadableSofle: [string, (repository: string) => void, RegExp][] = [
    ["the repository is absent", () => undefined, absent],
    ["the repository holds no build.yaml", (repository) => mkdirSync(repository), absent],
    ["the repository is a file", (repository) => writeFileSync(repository, ""), absent],
    [
      "the build.yaml is a directory",
      (repository) => mkdirSync(join(repository, BUILD_YAML), { recursive: true }),
      unreadable,
    ],
    [
      "the build.yaml names no shield",
      (repository) => {
        mkdirSync(repository);
        writeFileSync(join(repository, BUILD_YAML), "include:\n");
      },
      /zmk-config-sofle\/build\.yaml names no shield/,
    ],
  ];
  // The owner of a file can read it after a chmod to 000 when the owner is
  // root, so this fixture proves nothing for root.
  if (process.getuid?.() !== 0) {
    unreadableSofle.push([
      "nobody may read the build.yaml",
      (repository) => {
        mkdirSync(repository);
        writeFileSync(join(repository, BUILD_YAML), buildYamlFixture(["sofle_left", "sofle_right"]));
        chmodSync(join(repository, BUILD_YAML), 0o000);
      },
      unreadable,
    ]);
  }
  for (const [what, prepare, message] of unreadableSofle) {
    assert.throws(
      () =>
        withZmkRoot({ [ZMK_CORNE_DIR]: corneBoth }, (root) => {
          prepare(join(root, ZMK_SOFLE_DIR));
          return readZmkMatrices(root);
        }),
      message,
      `${what}, so the run stops`,
    );
  }

  // The table comes back with a line number for every row, so a difference
  // names the line that carries it.
  const table = parseKeyboardTable(tableFixture([TOTEM_ROW]));
  assert.equal(table.length, 1, "one row");
  assert.equal(table[0].line, 5, "the row names its line");
  assert.equal(plainCell(table[0].cells[NAME_COLUMN]), "totem", "the name cell");
  assert.equal(plainCell(table[0].cells[BUILDS_COLUMN]), TWO_BUILDS, "the bold Builds cell");

  // MUTATION: a table that nobody could read must stop the run. One fixture for
  // each form that an unreadable table arrives in.
  assert.throws(() => parseKeyboardTable("# Keyboards\n"), /holds no table with the columns/);
  assert.throws(
    () => parseKeyboardTable(`${tableFixture([TOTEM_ROW])}\n${tableFixture([TOTEM_ROW])}`),
    /holds 2 tables with the columns/,
  );
  assert.throws(
    () => parseKeyboardTable(`| ${TABLE_COLUMNS.join(" | ")} |\n| \`totem\` | a | b | c | d | e |\n`),
    /has no dashes below its header/,
  );
  assert.throws(
    () => parseKeyboardTable(tableFixture(["| `totem` | `geigeigeist/totem` |"])),
    /the row holds 2 cells, and the table holds 6/,
  );
  assert.throws(() => parseKeyboardTable(tableFixture([])), /the keyboard table holds no row/);

  // Every firmware file name of the README comes back with its line. One
  // fixture for each form a backticked word arrives in.
  const prose = [
    "The script renames each firmware, for example",
    "`geigeigeist_totem_vial_left.uf2` and `crkbd_rev1_vial_left.hex`.",
    "The table above gives the extension, `.uf2` or `.hex`.",
    "The AVR target writes `eeprom-lefthand.eep`, and the shield is `corne_left`.",
    "A name outside backticks, such as lily58_r2g_vial.hex, is no claim.",
  ].join("\n");
  assert.deepEqual(
    firmwareNames(prose).map((found) => [found.line, found.name]),
    [
      [2, "geigeigeist_totem_vial_left.uf2"],
      [2, "crkbd_rev1_vial_left.hex"],
    ],
    "the file names alone, each with its line",
  );

  // The count sentence carries a number word, and the words go both ways.
  assert.equal(numberWord("Three"), 3, "a count word");
  assert.equal(numberWord("two"), 2, "the case does not matter");
  assert.equal(wordForNumber(2), TWO_BUILDS, "the word of a count");
  assert.throws(() => numberWord("Several"), /"Several" is no number word/);
  assert.throws(() => wordForNumber(11), /11 has no number word/);

  // The two-file section anchors on one sentence, and it reads no other
  // English.
  const section = parseTwoFileSection(twoFileFixture("Three", ["wireless Corne", "Totem", "wired Corne"]));
  assert.equal(section.count, 3, "the count of the sentence");
  assert.equal(section.word, "Three", "the word of the sentence");
  assert.equal(section.line, 3, "the line of the sentence");
  assert.deepEqual(
    section.bullets.map((bullet) => [bullet.line, bullet.name]),
    [
      [5, "wireless Corne"],
      [6, "Totem"],
      [7, "wired Corne"],
    ],
    "every bullet, each with its line",
  );

  // MUTATION: a section that nobody could read must stop the run. One fixture
  // for each form that an unreadable section arrives in.
  assert.throws(() => parseTwoFileSection("# Keyboards\n"), /holds no sentence of the form/);
  assert.throws(
    () =>
      parseTwoFileSection(
        `${twoFileFixture("Three", ["Totem"])}\n${twoFileFixture("Two", ["Totem"])}`,
      ),
    /holds 2 two-file count sentences/,
  );
  assert.throws(() => parseTwoFileSection(twoFileFixture("Several", ["Totem"])), /is no number word/);
  assert.throws(
    () => parseTwoFileSection("Three of my keyboards give two files:\n\n- The Totem gives two files.\n"),
    /the bullet names no keyboard in bold/,
  );
  assert.throws(
    () => parseTwoFileSection("Three of my keyboards give two files:\n\nThe Sofle takes one build.\n"),
    /has no bullet below it/,
  );

  // The wireless Corne section names the files of `zmk-config-corne` between
  // backticks. A word with a slash, no `<`, no `@`, and no empty segment is a
  // path, and every other word of the list is a name. One fixture for each form
  // a backticked word arrives in: a board name on a line that continues a
  // bullet, a file with no slash, a shield, a Bluetooth name, a template, a
  // path, and a path on a line that continues a bullet.
  assert.deepEqual(
    parseWirelessPaths(wirelessFixture(WIRELESS_BULLETS), WIRELESS_CORNE).map((claim) => [claim.line, claim.path]),
    [
      [12, "scripts/get-firmware.ts"],
      [14, "config/corne.keymap"],
      [14, "config/corne.conf"],
    ],
    "every path of the list, each with its line",
  );

  // A Zephyr board name holds a slash, and it is no file. Its SoC part can
  // stand empty, and that puts two slashes together. A path holds no empty
  // segment, so the word is a name.
  assert.deepEqual(
    parseWirelessPaths(
      wirelessFixture(["- The board is `nice_nano//zmk`. The keymap is `config/corne.keymap`."]),
      WIRELESS_CORNE,
    ).map((claim) => claim.path),
    ["config/corne.keymap"],
    "a board name with an empty segment is no path",
  );

  // A Zephyr board name can give its revision after `@` and give each part of
  // its SoC, and then it holds no empty segment. The `@` alone makes the word a
  // name.
  assert.deepEqual(
    parseWirelessPaths(
      wirelessFixture(["- The board is `nice_nano@2.0.0/nrf52840/zmk`. The keymap is `config/corne.keymap`."]),
      WIRELESS_CORNE,
    ).map((claim) => claim.path),
    ["config/corne.keymap"],
    "a board name with a revision is no path",
  );

  // The prose above the list names the remote of the repository, and a
  // remote holds a slash as well. The list alone carries the claims.
  assert.deepEqual(
    parseWirelessPaths(wirelessFixture(WIRELESS_BULLETS), WIRELESS_CORNE).map((claim) => claim.path),
    ["scripts/get-firmware.ts", "config/corne.keymap", "config/corne.conf"],
    "the remote of the repository is no path",
  );

  // A loose list keeps its paths, because a blank line between two bullets ends
  // no list. A section that stops at the first blank line would drop them.
  assert.deepEqual(
    parseWirelessPaths(
      wirelessFixture(["- The keymap is `config/corne.keymap`.", "", "- The options are `config/corne.conf`."]),
      WIRELESS_CORNE,
    ).map((claim) => [claim.line, claim.path]),
    [
      [7, "config/corne.keymap"],
      [9, "config/corne.conf"],
    ],
    "a blank line between two bullets ends no list",
  );

  // MUTATION: a section that nobody could read must stop the run. One fixture
  // for each form that an unreadable section arrives in. Each one of these
  // checks no path at all, and it reports clean for that reason.
  assert.throws(() => parseWirelessPaths("# Keyboards\n", WIRELESS_CORNE), /holds no wireless Corne section/);
  assert.throws(
    () => parseWirelessPaths(`${wirelessFixture(WIRELESS_BULLETS)}\n${wirelessFixture(WIRELESS_BULLETS)}`, WIRELESS_CORNE),
    /holds 2 wireless Corne sections/,
  );
  assert.throws(
    () => parseWirelessPaths(wirelessFixture(["The keymap is `config/corne.keymap`."]), WIRELESS_CORNE),
    /has no list below it/,
  );
  assert.throws(
    () => parseWirelessPaths(wirelessFixture(["- The Bluetooth name is `CorneWireless`."]), WIRELESS_CORNE),
    /names no file of zmk-config-corne/,
  );

  // MUTATION: a break in the list must not hide a path. The parser reads the
  // list as CommonMark does, so a path after the break is still checked. One
  // fixture for each form that the break arrives in.
  assert.deepEqual(
    parseWirelessPaths(
      wirelessFixture([
        "- The keymap is `config/corne.keymap`.",
        "",
        "Some prose.",
        "",
        "- The options are `config/missing.conf`.",
      ]),
      WIRELESS_CORNE,
    ).map((claim) => claim.path),
    ["config/corne.keymap", "config/missing.conf"],
    "a bullet below prose",
  );
  assert.deepEqual(
    parseWirelessPaths(
      wirelessFixture([
        "- The keymap is `config/corne.keymap`.",
        "The options come next.",
        "- The options are `config/corne.conf`.",
      ]),
      WIRELESS_CORNE,
    ).map((claim) => claim.path),
    ["config/corne.keymap", "config/corne.conf"],
    "a lazy continuation line",
  );
  assert.deepEqual(
    parseWirelessPaths(
      wirelessFixture([
        "- The keymap is `config/corne.keymap`.",
        "",
        "Some prose.",
        "",
        "* The options are `config/missing.conf`.",
      ]),
      WIRELESS_CORNE,
    ).map((claim) => claim.path),
    ["config/corne.keymap", "config/missing.conf"],
    "an item with a star mark",
  );
  assert.deepEqual(
    parseWirelessPaths(
      wirelessFixture(["- The keymap is `config/corne.keymap`.", "", "1. The options are `config/missing.conf`."]),
      WIRELESS_CORNE,
    ).map((claim) => claim.path),
    ["config/corne.keymap", "config/missing.conf"],
    "an ordered item",
  );
  // MUTATION: a code span that wraps to the next line must stop the run. The
  // parser gives such a span a start line and an end line that differ. A wrapped
  // span is a path that the author may have split by chance, so the run stops.
  assert.throws(
    () =>
      parseWirelessPaths(
        wirelessFixture(["- The keymap is `config/", "  corne.keymap`. The options are `config/corne.conf`."]),
        WIRELESS_CORNE,
      ),
    /wraps to the next line/,
    "a code span that wraps to the next line",
  );
  assert.throws(
    () =>
      parseWirelessPaths(
        wirelessFixture(["- The board is `nice_view`, and the keymap is `config/", "  corne.keymap`."]),
        WIRELESS_CORNE,
      ),
    /wraps to the next line/,
    "a wrapped code span on a bullet that also holds a full span",
  );
  // A nested item with another mark continues the bullet above it. That is no
  // new list, and the parser must give both paths once.
  assert.deepEqual(
    parseWirelessPaths(
      wirelessFixture(["- The keymap is `config/corne.keymap`.", "  * The options are `config/corne.conf`."]),
      WIRELESS_CORNE,
    ).map((claim) => claim.path),
    ["config/corne.keymap", "config/corne.conf"],
    "a nested item with another mark is a continuation",
  );
  // MUTATION: a `#` line inside a fenced code block is a shell comment, and no
  // heading. A fence after the list holds one, and a bullet stands below it.
  // The bullet is a second list, and its path is a claim.
  assert.deepEqual(
    parseWirelessPaths(
      wirelessFixture([
        "- The keymap is `config/corne.keymap`.",
        "",
        "```sh",
        "# get it",
        "./scripts/get-firmware.ts",
        "```",
        "",
        "- The script is `scripts/missing.ts`.",
      ]),
      WIRELESS_CORNE,
    ).map((claim) => claim.path),
    ["config/corne.keymap", "scripts/missing.ts"],
    "a # line in a fence after the list",
  );
  // A fence in the prose above the list holds a `#` line.
  assert.deepEqual(
    parseWirelessPaths(
      wirelessFixture(["```sh", "# get it", "git clone x", "```", "", "- The keymap is `config/corne.keymap`."]),
      WIRELESS_CORNE,
    ).map((claim) => claim.path),
    ["config/corne.keymap"],
    "a fence in the prose above the list",
  );
  // An indented fence inside a bullet holds a `#` line, a `- ` line, and a line
  // with one backtick. The fence is code, so none of the three is a finding.
  assert.deepEqual(
    parseWirelessPaths(
      wirelessFixture([
        "- The keymap is `config/corne.keymap`. Get the firmware with:",
        "",
        "  ```sh",
        "  # get it",
        "  - no bullet",
        "  echo `x",
        "  ```",
        "",
        "- The options are `config/corne.conf`.",
      ]),
      WIRELESS_CORNE,
    ).map((claim) => claim.path),
    ["config/corne.keymap", "config/corne.conf"],
    "an indented fence inside a bullet",
  );
  // A tilde fence is a fence as well.
  assert.deepEqual(
    parseWirelessPaths(
      wirelessFixture(["~~~sh", "# get it", "git clone x", "~~~", "", "- The keymap is `config/corne.keymap`."]),
      WIRELESS_CORNE,
    ).map((claim) => claim.path),
    ["config/corne.keymap"],
    "a tilde fence in the prose above the list",
  );
  // A fence that never closes runs to the end of the document. GitHub renders it
  // that way, so the lines below the opener are code and hold no claim.
  assert.deepEqual(
    parseWirelessPaths(wirelessFixture(["- The keymap is `config/corne.keymap`.", "", "```sh", "# get it"]), WIRELESS_CORNE).map(
      (claim) => claim.path,
    ),
    ["config/corne.keymap"],
    "a fence that never closes",
  );
  // MUTATION: a fence can open on a bullet line. The opener then stands after
  // the list mark, and a scan of line starts misses it. Its closing line then
  // opens a false fence, and that fence takes in the bullets below it as code.
  // One fixture for each mark.
  assert.deepEqual(
    parseWirelessPaths(
      wirelessFixture([
        "- The keymap is `config/corne.keymap`.",
        "- ~~~sh",
        "  ./scripts/get-firmware.ts",
        "  ~~~",
        "- The options are `config/missing.conf`.",
        "",
        "~~~sh",
        "git clone x",
        "~~~",
      ]),
      WIRELESS_CORNE,
    ).map((claim) => claim.path),
    ["config/corne.keymap", "config/missing.conf"],
    "a tilde fence that opens on a bullet line",
  );
  assert.deepEqual(
    parseWirelessPaths(
      wirelessFixture([
        "- The keymap is `config/corne.keymap`.",
        "- ````sh",
        "  ./scripts/get-firmware.ts",
        "  ````",
        "- The options are `config/missing.conf`.",
        "",
        "````sh",
        "git clone x",
        "````",
      ]),
      WIRELESS_CORNE,
    ).map((claim) => claim.path),
    ["config/corne.keymap", "config/missing.conf"],
    "a four-backtick fence that opens on a bullet line",
  );
  // MUTATION: a list in a block quote is a list of the section. Its paths are
  // claims, and a scan of line starts gives them no check.
  assert.deepEqual(
    parseWirelessPaths(
      wirelessFixture(["- The keymap is `config/corne.keymap`.", "", "> - The options are `config/missing.conf`."]),
      WIRELESS_CORNE,
    ).map((claim) => claim.path),
    ["config/corne.keymap", "config/missing.conf"],
    "a list in a block quote after the list",
  );
  // A code span of two backticks can hold one backtick. It is a valid span, and
  // it is no wrapped span.
  assert.deepEqual(
    parseWirelessPaths(
      wirelessFixture(["- The keymap is `config/corne.keymap`, and the prompt shows `` ` ``."]),
      WIRELESS_CORNE,
    ).map((claim) => claim.path),
    ["config/corne.keymap"],
    "a valid double-backtick span that holds one backtick",
  );
  // The check reads the list of each wireless keyboard, not the Corne list
  // alone. The Sofle section stands below the Corne section, so its lines start
  // after the lines of the Corne fixture.
  const corneSection = wirelessFixture(["- The keymap is `config/corne.keymap`."], WIRELESS_CORNE);
  const sofleSection = wirelessFixture(
    ["- The keymap is `config/sofle.keymap`.", "- `scripts/flash.ts` flashes one half."],
    WIRELESS_SOFLE,
  );
  const sofleOffset = corneSection.split("\n").length;
  const bothSections = `${corneSection}\n${sofleSection}`;
  const readLists = readWirelessLists(bothSections);
  const sofleList = readLists.find((list) => list.keyboard.name === ZMK_SOFLE);
  assert.ok(sofleList, "readWirelessLists returns an entry for the wireless Sofle");
  assert.deepEqual(
    sofleList.paths,
    [
      { line: sofleOffset + 7, path: "config/sofle.keymap", repository: CHILD_REPOSITORY },
      { line: sofleOffset + 8, path: "scripts/flash.ts", repository: CHILD_REPOSITORY },
    ],
    "every path of the Sofle list, each with its line",
  );
  assert.deepEqual(
    readLists.find((list) => list.keyboard.name === ZMK_CORNE)?.paths,
    [{ line: 7, path: "config/corne.keymap", repository: CHILD_REPOSITORY }],
    "the Corne list stays beside the Sofle list",
  );

  // MUTATION: a README with the Corne section and no Sofle section checks
  // nothing for the Sofle, and it must not report clean for that reason.
  assert.throws(() => readWirelessLists(corneSection), /holds no wireless Sofle section/);

  // MUTATION: a code span that wraps to the next line in the Sofle list stops
  // the run, as it does in the Corne list.
  assert.throws(
    () =>
      readWirelessLists(
        `${corneSection}\n${wirelessFixture(["- The tool is `./scripts/flash.ts", "  --status` here."], WIRELESS_SOFLE)}`,
      ),
    /a code span of the wireless Sofle list wraps to the next line/,
  );

  // A code span of a list that holds whitespace is a command. Its first word is
  // the claim, and only when that word is a path. The program that a command
  // runs must stand in the repository, so the check does not skip the span.
  assert.deepEqual(
    parseWirelessPaths(
      wirelessFixture(["- Run `./scripts/flash.ts --status` now.", "- The keymap is `config/sofle.keymap`."], WIRELESS_SOFLE),
      WIRELESS_SOFLE,
    ).map((claim) => [claim.line, claim.path]),
    [
      [7, "./scripts/flash.ts"],
      [8, "config/sofle.keymap"],
    ],
    "the first word of a command is the claim",
  );
  assert.deepEqual(
    parseWirelessPaths(
      wirelessFixture(["- Run `git -C zmk-config-sofle status` now.", "- The keymap is `config/sofle.keymap`."], WIRELESS_SOFLE),
      WIRELESS_SOFLE,
    ).map((claim) => claim.path),
    ["config/sofle.keymap"],
    "a command whose first word holds no slash gives no claim",
  );
  assert.deepEqual(
    parseWirelessPaths(
      wirelessFixture(["- Firmware is in `firmware/<date>-<short hash>/`.", "- The keymap is `config/sofle.keymap`."], WIRELESS_SOFLE),
      WIRELESS_SOFLE,
    ).map((claim) => claim.path),
    ["config/sofle.keymap"],
    "a template whose first word holds a mark gives no claim",
  );

  // MUTATION: a span that starts with whitespace still claims its first word.
  // CommonMark keeps a leading space when the span has no trailing space, and
  // it strips one space only from each side of a span with two.
  assert.deepEqual(
    parseWirelessPaths(
      wirelessFixture(["- Run ` ./scripts/missing.ts --status` now.", "- The keymap is `config/sofle.keymap`."], WIRELESS_SOFLE),
      WIRELESS_SOFLE,
    ).map((claim) => [claim.line, claim.path]),
    [
      [7, "./scripts/missing.ts"],
      [8, "config/sofle.keymap"],
    ],
    "a span with a leading space and no trailing space still claims its first word",
  );
  assert.deepEqual(
    parseWirelessPaths(
      wirelessFixture(["- Run `  ./scripts/missing.ts  ` now.", "- The keymap is `config/sofle.keymap`."], WIRELESS_SOFLE),
      WIRELESS_SOFLE,
    ).map((claim) => [claim.line, claim.path]),
    [
      [7, "./scripts/missing.ts"],
      [8, "config/sofle.keymap"],
    ],
    "a span with two spaces on each side still claims its first word",
  );

  // A code span inside a relative link claims the path of the URL: the file
  // that GitHub opens, in the repository that holds README.md. One fixture for each form that a link arrives in: an inline
  // link, a link with a fragment, a link from the root, a span below emphasis,
  // a command, and a full, a collapsed, and a shortcut reference. A span beside
  // the link stays a claim of the child repository.
  assert.deepEqual(
    parseWirelessPaths(
      wirelessFixture(
        [
          "- [`scripts/bump-zmk.ts`](scripts/bump-zmk.ts) moves a pin. The keymap is `config/sofle.keymap`.",
          "- [`scripts/keymap-parity.ts`](scripts/keymap-parity.ts#L10) compares the keymaps.",
          "- [`scripts/readme-claims.ts`](/scripts/readme-claims.ts) reads this file.",
          "- [**`scripts/one.ts`**](scripts/one.ts) stands below emphasis.",
          "- [`./scripts/two.ts --check`](scripts/two.ts) is a command.",
          "- [`scripts/three.ts`][three] is a full reference.",
          "- [`scripts/four.ts`][] is a collapsed reference.",
          "- [`scripts/five.ts`] is a shortcut reference.",
          "",
          "[three]: scripts/three.ts",
          "[`scripts/four.ts`]: scripts/four.ts",
          "[`scripts/five.ts`]: scripts/five.ts",
        ],
        WIRELESS_SOFLE,
      ),
      WIRELESS_SOFLE,
    ).map((claim) => [claim.line, claim.path, claim.repository]),
    [
      [7, "scripts/bump-zmk.ts", README_REPOSITORY],
      [7, "config/sofle.keymap", CHILD_REPOSITORY],
      [8, "scripts/keymap-parity.ts", README_REPOSITORY],
      [9, "scripts/readme-claims.ts", README_REPOSITORY],
      [10, "scripts/one.ts", README_REPOSITORY],
      [11, "scripts/two.ts", README_REPOSITORY],
      [12, "scripts/three.ts", README_REPOSITORY],
      [13, "scripts/four.ts", README_REPOSITORY],
      [14, "scripts/five.ts", README_REPOSITORY],
    ],
    "a span inside a relative link names a file of the repository of the README",
  );

  // MUTATION: the link must open a file, not only the text of the span. The
  // text names a file that exists, and the URL names one that does not. Both
  // are claims, the URL first, and the run must report the URL.
  const mismatchedLinks = parseWirelessPaths(
    wirelessFixture(
      ["- [`scripts/bump-zmk.ts`](scripts/bump-zmkk.ts) moves a pin.", "- The keymap is `config/sofle.keymap`."],
      WIRELESS_SOFLE,
    ),
    WIRELESS_SOFLE,
  );
  assert.deepEqual(
    mismatchedLinks.map((claim) => [claim.line, claim.path, claim.repository]),
    [
      [7, "scripts/bump-zmkk.ts", README_REPOSITORY],
      [7, "scripts/bump-zmk.ts", README_REPOSITORY],
      [8, "config/sofle.keymap", CHILD_REPOSITORY],
    ],
    "a link that opens another file than the text of its span names gives two claims",
  );
  const mismatchedDifferences = compareWirelessPaths(
    mismatchedLinks,
    WIRELESS_SOFLE,
    (path, repository) => repository === CHILD_REPOSITORY || path === "scripts/bump-zmk.ts",
  );
  assert.equal(mismatchedDifferences.length, 1, "caught the link that opens a file the repository does not hold");
  assert.equal(mismatchedDifferences[0].line, 7, "the difference stands on the line of the link");
  assert.match(mismatchedDifferences[0].message, /names scripts\/bump-zmkk\.ts in this repository/);

  // A span with no path inside a relative link still gives the claim of the
  // URL. The query and the fragment stay out, and a percent escape decodes.
  assert.deepEqual(
    parseWirelessPaths(
      wirelessFixture(
        [
          "- [`the flash tool`](scripts/flash%20tool.ts?plain=1#L3) flashes a half.",
          "- The keymap is `config/sofle.keymap`.",
        ],
        WIRELESS_SOFLE,
      ),
      WIRELESS_SOFLE,
    ).map((claim) => [claim.line, claim.path, claim.repository]),
    [
      [7, "scripts/flash tool.ts", README_REPOSITORY],
      [8, "config/sofle.keymap", CHILD_REPOSITORY],
    ],
    "a span with no path inside a relative link gives the path of the URL, with no query and no fragment",
  );

  // MUTATION: a percent escape that does not decode stops the run.
  assert.throws(
    () =>
      parseWirelessPaths(
        wirelessFixture(
          ["- [`scripts/x.ts`](scripts/x%zz.ts) is a script.", "- The keymap is `config/sofle.keymap`."],
          WIRELESS_SOFLE,
        ),
        WIRELESS_SOFLE,
      ),
    /line 7.*percent escape/,
  );

  // MUTATION: a link that GitHub does not resolve against the repository of the
  // README leaves its span a claim of the child repository. One fixture for each
  // form: a URL with a scheme, a URL that starts with two slashes, a fragment of
  // the same page, and an empty URL.
  assert.deepEqual(
    parseWirelessPaths(
      wirelessFixture(
        [
          "- [`config/sofle.keymap`](https://github.com/timmattison/zmk-config-sofle) is the keymap.",
          "- [`config/sofle.conf`](//github.com/timmattison/zmk-config-sofle) holds the options.",
          "- [`scripts/flash.ts`](#the-wireless-sofle) flashes one half.",
          "- [`scripts/get-firmware.ts`]() gets the firmware.",
        ],
        WIRELESS_SOFLE,
      ),
      WIRELESS_SOFLE,
    ).map((claim) => [claim.line, claim.path, claim.repository]),
    [
      [7, "config/sofle.keymap", CHILD_REPOSITORY],
      [8, "config/sofle.conf", CHILD_REPOSITORY],
      [9, "scripts/flash.ts", CHILD_REPOSITORY],
      [10, "scripts/get-firmware.ts", CHILD_REPOSITORY],
    ],
    "a span inside a link that names no file of the repository of the README stays a claim of the child repository",
  );

  // MUTATION: CommonMark keeps the first definition of a label, as GitHub does.
  // A second definition of the same label changes nothing, in each direction.
  assert.deepEqual(
    parseWirelessPaths(
      wirelessFixture(
        [
          "- [`scripts/bump-zmk.ts`][bump] moves a pin.",
          "- [`config/sofle.keymap`][keymap] is the keymap.",
          "",
          "[bump]: scripts/bump-zmk.ts",
          "[bump]: https://github.com/timmattison/zmk-config-sofle",
          "[keymap]: https://github.com/timmattison/zmk-config-sofle",
          "[keymap]: config/sofle.keymap",
        ],
        WIRELESS_SOFLE,
      ),
      WIRELESS_SOFLE,
    ).map((claim) => [claim.line, claim.path, claim.repository]),
    [
      [7, "scripts/bump-zmk.ts", README_REPOSITORY],
      [8, "config/sofle.keymap", CHILD_REPOSITORY],
    ],
    "the first definition of a label gives the URL of each reference",
  );

  // MUTATION: a list whose only path stands in a relative link names no file of
  // the child repository. It checks nothing there, and it must not report clean
  // for that reason.
  assert.throws(
    () =>
      parseWirelessPaths(
        wirelessFixture(["- [`scripts/bump-zmk.ts`](scripts/bump-zmk.ts) moves a pin."], WIRELESS_SOFLE),
        WIRELESS_SOFLE,
      ),
    /the wireless Sofle list names no file of zmk-config-sofle/,
  );

  // The summary line counts each path under the repository that must hold it.
  // A path of a relative link is no path of the child repository.
  assert.equal(
    describePathCounts(
      readWirelessLists(
        `${corneSection}\n${wirelessFixture(
          ["- [`scripts/bump-zmk.ts`](scripts/bump-zmk.ts) moves a pin. The keymap is `config/sofle.keymap`."],
          WIRELESS_SOFLE,
        )}`,
      ),
    ),
    "1 path(s) of zmk-config-corne, 1 path(s) of zmk-config-sofle, 1 path(s) of this repository",
    "the summary counts a path of a relative link under this repository",
  );

  // MUTATION: the program of a command that the repository does not hold is a
  // claim that differs.
  const absentProgram = compareWirelessPaths(
    [{ line: 99, path: "./scripts/flash.ts", repository: CHILD_REPOSITORY }],
    WIRELESS_SOFLE,
    (path) => path === "config/sofle.keymap",
  );
  assert.equal(absentProgram.length, 1, "caught the program that the repository does not hold");
  assert.match(absentProgram[0].message, /the README names \.\/scripts\/flash\.ts in zmk-config-sofle/);
  assert.equal(absentProgram[0].keyboard, ZMK_SOFLE, "the program belongs to the wireless Sofle");

  // MUTATION: a Markdown parser that is not installed must give exit code 2 and
  // a message that names `pnpm install`. A static import would exit 1 with a
  // stack, and exit 1 means a claim differs.
  const withoutParser = runWithoutParser();
  assert.equal(withoutParser.status, EXIT_BROKEN, "a missing Markdown parser keeps exit code 2");
  assert.match(withoutParser.stderr, /pnpm install/, "a missing Markdown parser tells the reader to install it");

  // A build that renames its firmware per side gives two files. A build that
  // keeps one name gives one, whatever the count of builds is.
  assert.equal(hasSidedName(["geigeigeist_totem_vial_left.uf2"]), true, "a sided name");
  assert.equal(hasSidedName(["crkbd_rev1_vial.hex"]), false, "a plain .hex name carries no side");
  assert.equal(hasSidedName([]), false, "no file, no side");

  // The Bootloader cell of a converter keyboard names both the bootloader of
  // the converter and the converter itself.
  assert.deepEqual(expectedBootloaderTokens("rp2040", undefined), ["rp2040"], "a board with no converter");
  assert.deepEqual(
    expectedBootloaderTokens("rp2040", "rp2040_ce"),
    ["CONVERT_TO=rp2040_ce", "rp2040"],
    "a board with a converter",
  );

  // A table that matches the tree holds no difference.
  assert.deepEqual(
    compareTable(parseKeyboardTable(tableFixture([TOTEM_ROW])), [truthFixture()], scopeFixture(["totem"])),
    [],
    "a row that matches the tree",
  );

  // The table must hold one row for each documented keyboard, and no other row.
  const crkbd = truthFixture({
    name: "crkbd",
    keyboardPath: "crkbd/rev1",
    converter: "rp2040_ce",
    firmware: ["crkbd_rev1_vial_rp2040_ce_left.uf2", "crkbd_rev1_vial_rp2040_ce_right.uf2"],
  });
  const trimmed = scopeFixture(["crkbd"], ["totem"]);
  assert.deepEqual(
    compareTable(parseKeyboardTable(tableFixture([CRKBD_ROW])), [crkbd], trimmed),
    [],
    "a table that holds the documented keyboard alone",
  );

  // The truths hold every keyboard of the build script, and the table holds the
  // documented keyboards alone. So a truth for a keyboard outside the table asks
  // for no row.
  assert.deepEqual(
    compareTable(parseKeyboardTable(tableFixture([CRKBD_ROW])), [crkbd, truthFixture()], trimmed),
    [],
    "a keyboard with no table row asks for none",
  );

  // MUTATION: a row for a keyboard that the keyboard table leaves out is a
  // claim that differs. The reason stands in the message, so the reader learns
  // why the row goes away.
  const extraRow = compareTable(parseKeyboardTable(tableFixture([CRKBD_ROW, TOTEM_ROW])), [crkbd], trimmed);
  assert.equal(extraRow.length, 1, "caught the row of a keyboard outside the keyboard table");
  assert.equal(extraRow[0].line, 6, "named the line of the row");
  assert.equal(extraRow[0].keyboard, "totem", "the row of a keyboard outside the table belongs to that keyboard");
  assert.match(
    extraRow[0].message,
    /the table holds a row for totem, and the README leaves totem out: The tests leave the totem out\./,
  );

  // MUTATION: one fixture for each cell that can drift. Every one of these is a
  // claim that this script exists to catch. A guard that cannot fail is green
  // forever and worth nothing.
  const drifts: readonly (readonly [string, string, RegExp])[] = [
    [
      "the keyboard path",
      "| `totem` | `geigeigeist/tote` | `vial` | **Two** | `rp2040` | `.uf2` |",
      /Keyboard path cell of totem says geigeigeist\/tote, and the tree says geigeigeist\/totem/,
    ],
    [
      "the keymap",
      "| `totem` | `geigeigeist/totem` | `default` | **Two** | `rp2040` | `.uf2` |",
      /Keymap cell of totem says default, and the tree says vial/,
    ],
    [
      "the count of builds",
      "| `totem` | `geigeigeist/totem` | `vial` | One | `rp2040` | `.uf2` |",
      /Builds cell of totem says One, and the tree says Two/,
    ],
    [
      "the bootloader",
      "| `totem` | `geigeigeist/totem` | `vial` | **Two** | `caterina` | `.uf2` |",
      /Bootloader cell of totem says caterina, and the tree says rp2040/,
    ],
    [
      "the firmware extension",
      "| `totem` | `geigeigeist/totem` | `vial` | **Two** | `rp2040` | `.hex` |",
      /Firmware cell of totem says \.hex, and the tree says \.uf2/,
    ],
    [
      "a bootloader outside backticks",
      "| `totem` | `geigeigeist/totem` | `vial` | **Two** | rp2040 | `.uf2` |",
      /Bootloader cell of totem says nothing, and the tree says rp2040/,
    ],
  ];
  for (const [what, row, message] of drifts) {
    const found = compareTable(parseKeyboardTable(tableFixture([row])), [truthFixture()], scopeFixture(["totem"]));
    assert.equal(found.length, 1, `caught ${what}`);
    assert.equal(found[0].line, 5, `named the line of ${what}`);
    assert.equal(found[0].keyboard, "totem", `the cell of ${what} belongs to its keyboard`);
    assert.match(found[0].message, message, `named ${what}`);
  }

  // The converter keyboard needs both words in its Bootloader cell.
  const sofle = truthFixture({
    name: "sofle",
    keyboardPath: "sofle/rev1",
    keymap: "bertotrackpad",
    converter: "rp2040_ce",
    buildsTwo: false,
    firmware: ["sofle_rev1_bertotrackpad_rp2040_ce.uf2"],
  });
  assert.deepEqual(
    compareTable(
      parseKeyboardTable(
        tableFixture([
          "| `sofle` | `sofle/rev1` | `bertotrackpad` | One | `rp2040` through `CONVERT_TO=rp2040_ce` | `.uf2` |",
        ]),
      ),
      [sofle],
      scopeFixture(["sofle"]),
    ),
    [],
    "the converter cell names the bootloader and the converter",
  );
  assert.equal(
    compareTable(
      parseKeyboardTable(
        tableFixture(["| `sofle` | `sofle/rev1` | `bertotrackpad` | One | `rp2040` | `.uf2` |"]),
      ),
      [sofle],
      scopeFixture(["sofle"]),
    ).length,
    1,
    "a converter cell that names no converter differs",
  );

  // MUTATION: a documented keyboard with no row is a claim that differs. The
  // README then documents a keyboard that the reader finds nowhere.
  const absentRow = compareTable(
    parseKeyboardTable(tableFixture([TOTEM_ROW])),
    [truthFixture(), crkbd],
    scopeFixture(["totem", "crkbd"]),
  );
  assert.equal(absentRow.length, 1, "caught the documented keyboard with no row");
  assert.equal(absentRow[0].line, 5, "the absent row takes the line of the first row of the table");
  assert.equal(absentRow[0].keyboard, "crkbd", "the absent row belongs to the keyboard that lost it");
  assert.match(absentRow[0].message, /the README documents crkbd, and the keyboard table holds no row for it/);

  // MUTATION: a row for a keyboard that the build script maps no more must stop
  // the run. Neither side can check the other one.
  assert.throws(
    () =>
      compareTable(
        parseKeyboardTable(tableFixture([TOTEM_ROW])),
        [truthFixture({ name: "crkbd" })],
        scopeFixture(["crkbd"]),
      ),
    /the table names totem, and build-my-keyboard\.sh maps no such keyboard/,
  );
  assert.throws(
    () => compareTable(parseKeyboardTable(tableFixture([TOTEM_ROW, TOTEM_ROW])), [truthFixture()], scopeFixture(["totem"])),
    /holds 2 rows for totem/,
  );

  // The upstream files stand in the tree, and the README names them to warn the
  // reader away from them. So the name check lets them through.
  const inTree = [...UPSTREAM_FIRMWARE, "crkbd_rev1_vial.hex"];
  assert.deepEqual(
    acceptedFirmwareNames(["crkbd_rev1_vial.hex"], inTree).sort(),
    ["crkbd_rev1_vial.hex", ...UPSTREAM_FIRMWARE].sort(),
    "the builds and the upstream files together",
  );

  // MUTATION: an upstream file that went away must stop the run. Its warning
  // went away with it, and this list is then out of date.
  assert.throws(
    () => acceptedFirmwareNames([], [UPSTREAM_FIRMWARE[0]]),
    new RegExp(`the tree holds no ${UPSTREAM_FIRMWARE[1]}`),
  );

  // Every firmware name of the README must be a name that a build writes.
  const accepted = acceptedFirmwareNames(
    ["geigeigeist_totem_vial_left.uf2", "geigeigeist_totem_vial_right.uf2", "crkbd_rev1_vial.hex"],
    inTree,
  );
  const bothTruths = [truthFixture(), crkbd];
  assert.deepEqual(
    compareFirmwareNames(
      [
        { line: 129, name: "geigeigeist_totem_vial_left.uf2" },
        { line: 131, name: UPSTREAM_FIRMWARE[0] },
      ],
      accepted,
      bothTruths,
    ),
    [],
    "a name that a build writes, and a name that the caution carries",
  );

  // MUTATION: the headline claim. The wired Corne needs two builds, and both
  // halves take one file. A README that names a sided AVR file sends the reader
  // after a file that no build writes.
  const missing = compareFirmwareNames([{ line: 129, name: "crkbd_rev1_vial_left.hex" }], accepted, bothTruths);
  assert.equal(missing.length, 1, "caught the file that no build writes");
  assert.equal(missing[0].line, 129, "named the line of the claim");
  assert.equal(missing[0].keyboard, "crkbd", "the file name belongs to the keyboard of its keyboard path");
  assert.match(missing[0].message, /crkbd_rev1_vial_left\.hex, and no build writes a file of that name/);

  // The keyboard path of each truth is the first part of every firmware file
  // name of that keyboard. So a name that no build writes still belongs to a
  // keyboard, and the summary line of that keyboard then reads DIFFERS. One
  // fixture for each form a name arrives in.
  const owners: readonly (readonly [string, string | undefined])[] = [
    ["crkbd_rev1_vial_bogus_left.uf2", "crkbd"],
    ["geigeigeist_totem_vial_right.uf2", "totem"],
    [UPSTREAM_FIRMWARE[0], undefined],
    ["planck_rev6_vial.hex", undefined],
    ["crkbd_rev1.uf2", undefined],
  ];
  for (const [name, owner] of owners) {
    assert.equal(keyboardOfFirmwareName(name, bothTruths), owner, `the keyboard of ${name}`);
  }

  // MUTATION: one keyboard path can start another one, and two keyboards can
  // share one keyboard path. The longest path wins, and a tie marks nobody.
  const nested = truthFixture({ name: "crkbd-nested", keyboardPath: "crkbd/rev1/nice" });
  assert.equal(
    keyboardOfFirmwareName("crkbd_rev1_nice_vial.uf2", [crkbd, nested]),
    "crkbd-nested",
    "the longest keyboard path wins",
  );
  assert.equal(
    keyboardOfFirmwareName("crkbd_rev1_vial.hex", [crkbd, truthFixture({ name: "crkbd-twin", keyboardPath: "crkbd/rev1" })]),
    undefined,
    "two keyboards of one keyboard path mark nobody",
  );

  // The count of two-file keyboards follows the tree, not the keyboard table.
  // The Totem gives two files, and it counts while the table leaves it out. One
  // fixture for each side that the count comes from.
  const corneMatrix: ZmkMatrix = { keyboard: corneKeyboard, shields: ["corne_left", "corne_right"] };
  assert.deepEqual(
    keyboardsWithTwoFiles([corneMatrix], [truthFixture(), crkbd]),
    [ZMK_CORNE, "totem", "crkbd"],
    "a keyboard with no table row still gives two files",
  );
  assert.deepEqual(
    keyboardsWithTwoFiles([{ keyboard: corneKeyboard, shields: ["corne_left"] }], [crkbd]),
    ["crkbd"],
    "a build matrix with one shield gives the wireless Corne no place",
  );
  assert.deepEqual(
    keyboardsWithTwoFiles([corneMatrix], [sofle]),
    [ZMK_CORNE],
    "a build that keeps one name gives one file",
  );

  // A two-file section that matches the tree holds no difference.
  assert.deepEqual(
    compareTwoFileSection(
      parseTwoFileSection(twoFileFixture("Two", ["wireless Corne", "Totem"])),
      [ZMK_CORNE, "totem"],
    ),
    [],
    "a section that matches the tree",
  );

  // A bullet may name a keyboard that the keyboard table leaves out. The Totem
  // gives two files, and this section counts every keyboard that does.
  assert.deepEqual(
    compareTwoFileSection(
      parseTwoFileSection(twoFileFixture("Three", ["wireless Corne", "Totem", "wired Corne"])),
      [ZMK_CORNE, "totem", "crkbd"],
    ),
    [],
    "a bullet for a keyboard with no table row",
  );

  // MUTATION: a keyboard that gives two files and carries no bullet is a claim
  // that differs, whether the table holds a row for it or not.
  const outside = compareTwoFileSection(
    parseTwoFileSection(twoFileFixture("Two", ["wireless Corne", "Totem"])),
    [ZMK_CORNE, "totem", "crkbd"],
  );
  assert.equal(outside.length, 2, "caught the wired Corne with no bullet, and the count");
  assert.match(outside[0].message, /the wired Corne gives two files, and no bullet below this line names it/);
  assert.equal(outside[0].keyboard, "crkbd", "the keyboard with no bullet keeps its own difference");
  assert.match(outside[1].message, /the count says Two, and 3 keyboards give two files — the word is Three/);
  assert.equal(outside[1].keyboard, undefined, "the count belongs to the section, and to no one keyboard");

  // MUTATION: the second headline claim. Three bullets stand under the count
  // today, and the wired Corne gives one file. So the count and the bullet both
  // differ, and each one names its own line.
  const wrong = compareTwoFileSection(
    parseTwoFileSection(twoFileFixture("Three", ["wireless Corne", "Totem", "wired Corne"])),
    [ZMK_CORNE, "totem"],
  );
  assert.equal(wrong.length, 2, "caught the bullet and the count");
  assert.equal(wrong[0].line, 7, "named the line of the bullet");
  assert.equal(wrong[0].keyboard, "crkbd", "the bullet belongs to the keyboard that it names");
  assert.match(wrong[0].message, /the bullet names the wired Corne, and that keyboard gives one file/);
  assert.equal(wrong[1].line, 3, "named the line of the count");
  assert.match(wrong[1].message, /the count says Three, and 2 keyboards give two files — the word is Two/);

  // A keyboard that gives two files and has no bullet is a claim that differs.
  const dropped = compareTwoFileSection(
    parseTwoFileSection(twoFileFixture("One", ["Totem"])),
    [ZMK_CORNE, "totem"],
  );
  assert.equal(dropped.length, 2, "caught the keyboard with no bullet, and the count");
  assert.match(dropped[0].message, /the wireless Corne gives two files, and no bullet below this line names it/);
  assert.equal(dropped[0].line, 3, "a keyboard with no bullet takes the line of the count");
  assert.equal(dropped[0].keyboard, ZMK_CORNE, "the wireless Corne owns its difference, with no row in the table");

  // MUTATION: a bullet that this script cannot resolve must stop the run.
  assert.throws(
    () => compareTwoFileSection(parseTwoFileSection(twoFileFixture("One", ["Planck"])), ["totem"]),
    /the bullet names the Planck, and BULLET_NAMES maps no such keyboard/,
  );

  // The wireless Sofle takes a bullet of its own, and the count holds it.
  const fourBullets = ["wireless Corne", "wireless Sofle", "Totem", "wired Corne"];
  const fourKeyboards = [ZMK_CORNE, ZMK_SOFLE, "totem", "crkbd"];
  assert.deepEqual(
    compareTwoFileSection(parseTwoFileSection(twoFileFixture("Four", fourBullets)), fourKeyboards),
    [],
    "a bullet for the wireless Sofle, and a count that holds it",
  );

  // MUTATION: a bullet for the wireless Sofle, when its build matrix gives it
  // one file, is a claim that differs. The count differs with it.
  const soflePromised = compareTwoFileSection(
    parseTwoFileSection(twoFileFixture("Four", fourBullets)),
    [ZMK_CORNE, "totem", "crkbd"],
  );
  assert.equal(soflePromised.length, 2, "caught the bullet of the wireless Sofle, and the count");
  assert.equal(soflePromised[0].line, 6, "named the line of the bullet");
  assert.equal(soflePromised[0].keyboard, ZMK_SOFLE, "the bullet belongs to the wireless Sofle");
  assert.match(soflePromised[0].message, /the bullet names the wireless Sofle, and that keyboard gives one file/);
  assert.match(soflePromised[1].message, /the count says Four, and 3 keyboards give two files — the word is Three/);

  // MUTATION: the wireless Sofle gives two files, and no bullet names it.
  const sofleForgotten = compareTwoFileSection(
    parseTwoFileSection(twoFileFixture("Three", ["wireless Corne", "Totem", "wired Corne"])),
    fourKeyboards,
  );
  assert.equal(sofleForgotten.length, 2, "caught the wireless Sofle with no bullet, and the count");
  assert.equal(sofleForgotten[0].line, 3, "a keyboard with no bullet takes the line of the count");
  assert.equal(sofleForgotten[0].keyboard, ZMK_SOFLE, "the wireless Sofle owns its difference");
  assert.match(sofleForgotten[0].message, /the wireless Sofle gives two files, and no bullet below this line names it/);
  assert.match(sofleForgotten[1].message, /the count says Three, and 4 keyboards give two files — the word is Four/);

  // MUTATION: the count word must follow the wireless Sofle, also when each
  // bullet is correct.
  const staleCount = compareTwoFileSection(parseTwoFileSection(twoFileFixture("Three", fourBullets)), fourKeyboards);
  assert.equal(staleCount.length, 1, "caught the count alone");
  assert.equal(staleCount[0].keyboard, undefined, "the count belongs to the section");
  assert.match(staleCount[0].message, /the count says Three, and 4 keyboards give two files — the word is Four/);

  // MUTATION: I own two Sofles, and each bullet names one of them. The wired
  // Sofle gives one file, and a bullet must never take one Sofle for the other.
  // One fixture for each direction of the mistake.
  const sofles: readonly (readonly [string, string, string])[] = [
    ["wired Sofle", "sofle", ZMK_SOFLE],
    ["wireless Sofle", ZMK_SOFLE, "sofle"],
  ];
  for (const [bullet, named, gives] of sofles) {
    const crossed = compareTwoFileSection(parseTwoFileSection(twoFileFixture("One", [bullet])), [gives]);
    assert.equal(crossed.length, 2, `caught the ${bullet} bullet, and the Sofle that it left out`);
    assert.equal(crossed[0].keyboard, named, `the ${bullet} bullet belongs to ${named}`);
    assert.match(crossed[0].message, new RegExp(`the bullet names the ${bullet}, and that keyboard gives one file`));
    assert.equal(crossed[1].keyboard, gives, `the Sofle that gives two files is ${gives}`);
    assert.match(crossed[1].message, /Sofle gives two files, and no bullet below this line names it/);
  }

  // MUTATION: a bare "Sofle" can name either Sofle, so it stops the run.
  assert.throws(
    () => compareTwoFileSection(parseTwoFileSection(twoFileFixture("One", ["Sofle"])), [ZMK_SOFLE]),
    /the bullet names the Sofle, and BULLET_NAMES maps no such keyboard/,
  );

  // Every path of the wireless Corne section must stand in `zmk-config-corne`.
  const inChild = (path: string): boolean => ["config/corne.keymap", "config/corne.conf"].includes(path);
  assert.deepEqual(
    compareWirelessPaths(
      [
        { line: 51, path: "config/corne.keymap", repository: CHILD_REPOSITORY },
        { line: 51, path: "config/corne.conf", repository: CHILD_REPOSITORY },
      ],
      WIRELESS_CORNE,
      inChild,
    ),
    [],
    "a path that stands in the child repository",
  );

  // MUTATION: a path that the child repository does not hold is a claim that
  // differs. The README then sends the reader after a file that is not there.
  const absentPath = compareWirelessPaths(
    [
      { line: 49, path: "scripts/get-firmware.ts", repository: CHILD_REPOSITORY },
      { line: 51, path: "config/corne.keymap", repository: CHILD_REPOSITORY },
    ],
    WIRELESS_CORNE,
    inChild,
  );
  assert.equal(absentPath.length, 1, "caught the path that the child repository does not hold");
  assert.equal(absentPath[0].line, 49, "named the line of the claim");
  assert.equal(absentPath[0].keyboard, ZMK_CORNE, "the path belongs to the wireless Corne");
  assert.match(
    absentPath[0].message,
    /the README names scripts\/get-firmware\.ts in zmk-config-corne, and the tree holds no such file/,
  );

  // A path of a relative link must stand in the repository that holds
  // README.md. The comparison asks that repository, not the child repository.
  const linkedClaim: NamedPath = { line: 96, path: "scripts/bump-zmk.ts", repository: README_REPOSITORY };
  assert.deepEqual(
    compareWirelessPaths([linkedClaim], WIRELESS_SOFLE, (path, repository) => repository === README_REPOSITORY),
    [],
    "a path of a relative link that the repository of the README holds",
  );

  // MUTATION: a path of a relative link that the repository of the README does
  // not hold is a claim that differs, and the message names that repository.
  const absentLinked = compareWirelessPaths(
    [linkedClaim],
    WIRELESS_SOFLE,
    (path, repository) => repository === CHILD_REPOSITORY,
  );
  assert.equal(absentLinked.length, 1, "caught the path of a relative link that the repository of the README does not hold");
  assert.equal(absentLinked[0].keyboard, ZMK_SOFLE, "the path of a relative link belongs to the keyboard of its list");
  assert.match(
    absentLinked[0].message,
    /the README names scripts\/bump-zmk\.ts in this repository, and the tree holds no such file/,
  );

  // `treeHolds` reads a path of the child repository below the root, and a path
  // of a relative link beside README.md. The README of a worktree stands outside
  // the root, so the fixture gives the two directories different places.
  withZmkRoot({}, (root) => {
    const readmeDirectory = join(root, "worktree");
    for (const file of [join(root, ZMK_SOFLE_DIR, "config/sofle.keymap"), join(readmeDirectory, "scripts/bump-zmk.ts")]) {
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, "");
    }
    const holds = treeHolds(root, WIRELESS_SOFLE, readmeDirectory);
    assert.equal(holds("config/sofle.keymap", CHILD_REPOSITORY), true, "the child repository holds its own path");
    assert.equal(holds("scripts/bump-zmk.ts", README_REPOSITORY), true, "the repository of the README holds its own path");
    // MUTATION: each repository answers for its own tree alone.
    assert.equal(holds("scripts/bump-zmk.ts", CHILD_REPOSITORY), false, "the child repository does not hold a path of the README");
    assert.equal(holds("config/sofle.keymap", README_REPOSITORY), false, "the README does not hold a path of the child repository");
  });

  // The summary line of each keyboard reads the keyboard field of a difference.
  // A difference of no keyboard, such as the count, marks nobody.
  const carried: readonly Difference[] = [
    {
      line: 126,
      message: "the README names crkbd_rev1_vial_bogus_left.uf2, and no build writes a file of that name",
      keyboard: "crkbd",
    },
    { line: 3, message: "the count says Two, and 3 keyboards give two files — the word is Three" },
  ];
  assert.equal(keyboardHasDifference(carried, "crkbd"), true, "the keyboard that the claim belongs to");
  assert.equal(keyboardHasDifference(carried, "totem"), false, "a keyboard that no claim belongs to");

  // MUTATION: the message of a difference can name a keyboard that the claim
  // does not belong to. The field answers, and the text answers nothing.
  const textOnly: readonly Difference[] = [
    { line: 5, message: "the Firmware cell of totem says .hex, and the tree says .uf2", keyboard: "crkbd" },
  ];
  assert.equal(keyboardHasDifference(textOnly, "crkbd"), true, "the field marks the keyboard of the claim");
  assert.equal(keyboardHasDifference(textOnly, "totem"), false, "the message text marks no keyboard");

  // The mode is the first `--` argument that takes no value of its own, so an
  // option and its value can stand before it. One fixture for each place the
  // mode arrives in.
  const modes: readonly (readonly [string, string, readonly string[]])[] = [
    ["an empty command line means a check", CHECK_MODE, []],
    ["the mode stands alone", CHECK_MODE, [CHECK_MODE]],
    ["the self-test is a mode too", SELF_TEST_MODE, [SELF_TEST_MODE]],
    ["an option and its value stand before the mode", SELF_TEST_MODE, [ROOT_OPTION, "/r", SELF_TEST_MODE]],
    ["the mode stands before an option", CHECK_MODE, [CHECK_MODE, BRANCH_OPTION, "vial"]],
    ["an option alone still means a check", CHECK_MODE, [ROOT_OPTION, "/r"]],
    ["an unknown mode comes back for main to name", "--wat", ["--wat"]],
  ];
  for (const [what, mode, args] of modes) {
    assert.equal(parseArguments(args).mode, mode, what);
  }

  // MUTATION: every argument must mean something, or the run stops. An
  // argument that the script skips is a request that nobody carries out. A
  // misspelled `--branchh main` would check the `vial` branch and report the
  // README clean for a branch that nobody asked about. One fixture for each
  // form a skipped argument takes.
  const unreadArguments: readonly (readonly [string, RegExp, readonly string[]])[] = [
    ["an unknown option follows the mode", /--no-such-option is no option of this script/, [CHECK_MODE, "--no-such-option", "x"]],
    ["an unknown option follows a value", /--bogus is no option of this script/, [CHECK_MODE, ROOT_OPTION, "/r", "--bogus"]],
    ["a misspelled option follows the mode", /--branchh is no option of this script/, [CHECK_MODE, "--branchh", "main"]],
    ["an unknown option stands before the mode", /--bogus is no mode and no option of this script/, ["--bogus", CHECK_MODE]],
    ["a second mode follows the first", /--self-test is a second mode, and --check is the mode already/, [CHECK_MODE, SELF_TEST_MODE]],
    ["a word follows the mode", /extra follows no option that takes a value/, [CHECK_MODE, "extra"]],
    ["a word follows a value", /extra follows no option that takes a value/, [ROOT_OPTION, "/r", "extra"]],
    ["a word stands alone", /extra follows no option that takes a value/, ["extra"]],
    ["an option stands twice", /--root stands twice/, [ROOT_OPTION, "/a", CHECK_MODE, ROOT_OPTION, "/b"]],
    ["the branch option stands twice", /--branch stands twice/, [BRANCH_OPTION, "vial", BRANCH_OPTION, "main"]],
  ];
  for (const [what, message, args] of unreadArguments) {
    assert.throws(() => parseArguments(args), message, `the run stops when ${what}`);
  }

  // The values come back as the command line writes them. Nothing here touches
  // the file system, so a test may name any path.
  assert.deepEqual(
    { ...parseArguments([CHECK_MODE, ROOT_OPTION, "/r", BRANCH_OPTION, "vial"]) },
    { mode: CHECK_MODE, root: "/r", branch: "vial" },
    "both option values, and the mode before them",
  );
  assert.deepEqual(
    { ...parseArguments([]) },
    { mode: CHECK_MODE, root: undefined, branch: undefined },
    "an option nobody wrote has no value",
  );

  // MUTATION: an option that takes a value must stop the run when none follows
  // it. `--check --root` would otherwise check the default root, which is a
  // check that nobody asked for. One fixture for each form a missing value
  // takes.
  const missingValues: readonly (readonly [string, string, readonly string[]])[] = [
    ["nothing follows the option", ROOT_OPTION, [CHECK_MODE, ROOT_OPTION]],
    ["the option stands alone", ROOT_OPTION, [ROOT_OPTION]],
    ["another option follows", ROOT_OPTION, [ROOT_OPTION, CHECK_MODE]],
    ["an empty value follows", ROOT_OPTION, [ROOT_OPTION, ""]],
    ["the other option holds nothing", BRANCH_OPTION, [CHECK_MODE, BRANCH_OPTION]],
    ["the mode follows the other option", BRANCH_OPTION, [BRANCH_OPTION, SELF_TEST_MODE]],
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
    failureReport({ code: "ENOENT", path: "/vial-qmk" }, false),
    /ENOENT[\s\S]*vial-qmk/,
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
  // for the wrong reason. So it must say yes to every path the script really
  // arrives under, and it must say yes again whenever it cannot tell.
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

  // MUTATION: the tables that stand here by hand must hold the shape that the
  // rest of the script assumes. Nothing else reads them, and each one fails in
  // silence: a bullet name that maps onto no keyboard names a keyboard that
  // nobody builds, and a bootloader with no format stops every run.
  for (const [bold, keyboard] of Object.entries(BULLET_NAMES)) {
    assert.equal(typeof keyboard, "string", `the bullet name ${bold} maps onto a keyboard`);
    assert.ok(keyboard.length > 0, `the bullet name ${bold} maps onto a keyboard with a name`);
  }
  for (const [bootloader, format] of Object.entries(BOOTLOADER_FORMATS)) {
    assert.ok(
      (FIRMWARE_EXTENSIONS as readonly string[]).includes(format),
      `the ${bootloader} bootloader maps onto a firmware extension that this script knows`,
    );
  }
  assert.equal(new Set(Object.values(BULLET_NAMES)).size, Object.keys(BULLET_NAMES).length, "one bold name per keyboard");

  // MUTATION: the table of ZMK keyboards must hold its shape as well. A ZMK
  // keyboard with the name of a keyboard of the build script hides one behind
  // the other, as the wired Sofle and the wireless Sofle could. A ZMK keyboard
  // that no bullet can name cannot pass the check, whatever the README says.
  const wiredNames = [...DOCUMENTED_KEYBOARDS, ...Object.keys(OUT_OF_SCOPE_KEYBOARDS)];
  for (const keyboard of ZMK_KEYBOARDS) {
    assert.notEqual(keyboard.halves[0], keyboard.halves[1], `${keyboard.name} takes a different shield for each half`);
    assert.ok(Object.values(BULLET_NAMES).includes(keyboard.name), `a bullet can name ${keyboard.name}`);
    assert.ok(!wiredNames.includes(keyboard.name), `${keyboard.name} is no name of a keyboard of ${BUILD_SCRIPT}`);
  }
  assert.equal(new Set(ZMK_KEYBOARDS.map((k) => k.name)).size, ZMK_KEYBOARDS.length, "one name per ZMK keyboard");
  assert.equal(
    new Set(ZMK_KEYBOARDS.map((k) => k.repository)).size,
    ZMK_KEYBOARDS.length,
    "one repository per ZMK keyboard",
  );

  // MUTATION: the two lists of the scope must hold their shape as well. An
  // empty list of documented keyboards checks no row at all, a repeated name
  // hides one keyboard behind another, and a reason of no words leaves the
  // reader with "not here" and no "why".
  assert.ok(DOCUMENTED_KEYBOARDS.length > 0, "the keyboard table documents at least one keyboard");
  assert.equal(
    new Set(DOCUMENTED_KEYBOARDS).size,
    DOCUMENTED_KEYBOARDS.length,
    "DOCUMENTED_KEYBOARDS names each keyboard once",
  );
  for (const [name, reason] of Object.entries(OUT_OF_SCOPE_KEYBOARDS)) {
    assert.ok(
      reason.trim().split(/\s+/).length >= 5,
      `the reason of ${name} tells the reader why the keyboard table leaves it out`,
    );
  }
  assert.doesNotThrow(
    () => assertScopeCoversBuildScript([...DOCUMENTED_KEYBOARDS, ...Object.keys(OUT_OF_SCOPE_KEYBOARDS)], README_SCOPE),
    "the two lists of this script hold no repeat and no contradiction",
  );

  console.log("self-test: all assertions passed");
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

/**
 * Read the tree and the README, and compare every claim.
 *
 * @param root The directory that holds `vial-qmk/`, `zmk-config-corne/`, and
 *   `zmk-config-sofle/`.
 * @param readmePath The `README.md` to check.
 * @param branch The `vial-qmk` branch that the claims describe.
 * @param scope The keyboards that the keyboard table documents, and the ones it
 *   leaves out.
 * @returns `EXIT_MATCH` when every claim matches, and `EXIT_DIFFER` when one
 *   differs.
 * @throws If the check cannot be made: a missing repository, a branch that does
 *   not resolve, a keyboard in neither list of the scope, a bootloader with no
 *   format, a table of another shape, a wireless section of another shape.
 *   The caller turns any of these into `EXIT_BROKEN`, which is never
 *   `EXIT_DIFFER`: a broken script must not read as a wrong README.
 */
function check(root: string, readmePath: string, branch: string, scope: Scope): number {
  const tree = readTree(root, branch, scope);
  const readme = readFileSync(readmePath, "utf8");

  // Each wireless keyboard stands in the working tree of its own repository, on
  // the branch that stands there. `readTree` reads `build.yaml` of that same
  // tree. A path of a relative link stands beside the README.
  const lists = readWirelessLists(readme);
  const differences = [
    ...compareTable(parseKeyboardTable(readme), tree.truths, scope),
    ...compareFirmwareNames(firmwareNames(readme), acceptedFirmwareNames(tree.produced, tree.present), tree.truths),
    ...compareTwoFileSection(parseTwoFileSection(readme), tree.twoFileKeyboards),
    ...lists.flatMap(({ keyboard, paths }) =>
      compareWirelessPaths(paths, keyboard, treeHolds(root, keyboard, dirname(readmePath))),
    ),
  ].sort((a, b) => a.line - b.line);

  console.log(`README claims vs. ${VIAL_QMK_DIR} (branch ${tree.branch})`);
  console.log("");
  const nameWidth = Math.max(0, ...tree.truths.map((truth) => truth.name.length));
  const bootWidth = Math.max(0, ...tree.truths.map((truth) => truth.bootloader.length));
  for (const truth of tree.truths) {
    const differs = keyboardHasDifference(differences, truth.name);
    console.log(
      `  ${truth.name.padEnd(nameWidth)}  builds=${truth.buildsTwo ? 2 : 1}` +
        `  boot=${truth.bootloader.padEnd(bootWidth)}` +
        `  fw=.${truth.format}` +
        `  sided-name=${hasSidedName(truth.firmware) ? "yes" : "no "}` +
        `  ${differs ? "DIFFERS" : "OK"}`,
    );
  }
  const outOfScope = Object.keys(scope.outOfScope);
  if (outOfScope.length > 0) {
    console.log("");
    console.log(
      `  the keyboard table leaves ${outOfScope.length} keyboard(s) of ${BUILD_SCRIPT} out: ${outOfScope.join(", ")}`,
    );
  }
  console.log("");
  console.log(
    `checked ${tree.truths.length} keyboard(s) of ${BUILD_SCRIPT}, ${firmwareNames(readme).length} firmware name(s), ` +
      `${tree.twoFileKeyboards.length} keyboard(s) that give two files, ` +
      `and ${describePathCounts(lists)}`,
  );

  if (differences.length === 0) {
    console.log(`every claim in ${readmePath} matches the tree`);
    return EXIT_MATCH;
  }
  console.error(`\n${differences.length} claim(s) differ:`);
  for (const difference of differences) {
    console.error(`   ${README_NAME}:${String(difference.line).padStart(3)}  ${difference.message}`);
  }
  return EXIT_DIFFER;
}

/**
 * Read the command line, do what it asks, and set the exit code.
 *
 * Every failure of the script itself lands in one `catch` here, which is what
 * makes `EXIT_DIFFER` mean a wrong README and nothing else. Without it, a throw
 * leaves through Node, which prints the stack over the message the script wrote
 * and exits 1 — the code that already means a claim differs.
 */
function main(): void {
  const wantStack = process.env[STACK_VARIABLE] !== undefined;
  // No mode can answer without the parser, so the run stops before it starts.
  if (markdownParser instanceof Error) {
    console.error(failureReport(markdownParser, wantStack));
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
    const branch = given.branch ?? DEFAULT_BRANCH;

    switch (given.mode) {
      case SELF_TEST_MODE:
        selfTest();
        process.exitCode = EXIT_MATCH;
        return;
      case CHECK_MODE:
        process.exitCode = check(root, join(here, README_NAME), branch, README_SCOPE);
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

// This module exports the pieces of the check, so a file may one day import
// `compareTable` or `firmwareFormat` to test them from the outside. An import
// must not set an exit code or read a repository, so the check runs only when
// this file is the program. `runsAsEntryPoint` answers yes whenever it cannot
// tell, so the worst it can do is check when nobody asked — never stay quiet
// and exit 0 when somebody did.
if (runsAsEntryPoint(process.argv[1], fileURLToPath(import.meta.url))) main();
