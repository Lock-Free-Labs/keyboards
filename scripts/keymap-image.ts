#!/usr/bin/env -S npx tsx
/**
 * Show the keymap of a wireless Corne or wireless Sofle firmware as an image in
 * the terminal.
 *
 * A `.uf2` file holds no keymap that a person can read. It also holds no
 * commit hash of this repository. Thus the file alone cannot give the image.
 * The `MANIFEST.md` that `scripts/get-firmware.ts <keyboard>` writes beside each
 * build gives the link. It holds the full commit hash and the SHA-256 of each
 * `.uf2` file. This script uses that link.
 *
 * The keyboard comes first:
 *   - A path names its keyboard. A `firmware/<keyboard>/` part of its real path
 *     names it, and so does a file name that starts with `<keyboard>_left` or
 *     `<keyboard>_right`. For a path in the checkout, only the part below the
 *     root counts. When the two name different keyboards, the script
 *     stops. A path that names no keyboard gets the Sofle.
 *   - With no path, the word `corne` or `sofle` names the keyboard. The word
 *     can stand with `--commit`, and the Sofle is the default. A path and a word
 *     cannot stand together. For a directory with the name `corne`, write
 *     `./corne`.
 *   - Each manifest that the lookup reads must name the files of that keyboard.
 *     Each commit since the merge of the two configs holds both keymaps. Thus a
 *     manifest of the other keyboard can prove a commit, and the script must
 *     not draw the wrong keymap from it.
 *
 * The route has 5 steps:
 *   1. The firmware gives the commit.
 *   2. The commit gives its `config/` directory, with `git archive`. It also
 *      gives each local file that the keymap includes outside `config/`.
 *      keymap-drawer parses `config/<keyboard>.keymap` there, thus each local
 *      `#include` resolves against the files of the same commit.
 *   3. keymap-drawer makes an SVG from the keymap, with the physical layout of
 *      the keyboard (`keymap draw -z <keyboard>`).
 *   4. `rsvg-convert` makes a PNG from the SVG, because `ic` cannot open an SVG.
 *   5. `ic` shows the PNG in the terminal.
 *
 * The script proves the commit. It never guesses. The lookup order:
 *   - `--commit REV`: git resolves REV. The script needs no firmware.
 *   - No path: the directory `firmware/<keyboard>/latest`.
 *   - A directory with a `MANIFEST.md`: the manifest names the commit. Each
 *     `.uf2` file in the directory must have a SHA-256 that the manifest holds.
 *   - A directory with no manifest: the name of the directory must start with
 *     a commit hash, such as `2d3502e-vendor`. Git must know that hash.
 *   - A `.uf2` file: the manifest in the same directory decides. If the
 *     directory has no manifest, the script looks for the SHA-256 of the file in
 *     every `firmware/<keyboard>/*\/MANIFEST.md`. Builds of different commits can
 *     share a file. The script then accepts the match only if keymap-drawer
 *     parses the same keymap from each commit, thus each commit gives the same
 *     image. When each commit holds the same text of `config/<keyboard>.keymap`
 *     and of the local files that it includes, the script needs no parse for
 *     that proof. The file must be the file of the central half at its commit.
 *     ZMK compiles the keymap into the central half only. The file of the other
 *     half and `settings_reset.uf2` hold no keymap, and their bytes stay the
 *     same across builds that hold different keymaps. The script finds the
 *     central half from the text of `config/<keyboard>_left.conf` and
 *     `config/<keyboard>_right.conf` at the commit. The symbol is
 *     `CONFIG_ZMK_SPLIT_ROLE_CENTRAL`, and the left half is central when no file
 *     names it. The Corne has only `config/corne.conf`, thus its left half is
 *     central at each commit.
 *
 * The script finds the root from its own place on the disk. It uses the
 * checkout that holds the script, not the checkout of the current directory.
 * Thus it works from any directory. A path on the command line starts at the
 * current directory.
 *
 * Usage:
 *   scripts/keymap-image.ts                              Show firmware/sofle/latest.
 *   scripts/keymap-image.ts corne                        Show firmware/corne/latest.
 *   scripts/keymap-image.ts firmware/sofle/2026-10-02-c588d45  Show a firmware directory.
 *   scripts/keymap-image.ts ~/Downloads/corne_left.uf2   Show the .uf2 file of the central half, in a different directory.
 *   scripts/keymap-image.ts --commit 6ff5669             Show the Sofle keymap of any commit. No firmware is needed.
 *   scripts/keymap-image.ts corne --commit f1773d9       Show the Corne keymap of any commit.
 *   scripts/keymap-image.ts --layer NavNum               Show one layer only. Repeat the option for more layers.
 *   scripts/keymap-image.ts --out keymap.png             Also save the PNG to a file.
 *   scripts/keymap-image.ts --self-test                  Run the tests for this script.
 *
 * The exit code is the answer, and each code means one thing:
 *   0  The image shows.
 *   1  The input names no keymap that this script can prove. The commit is
 *      unknown, the file is in no manifest, the commits disagree, the file
 *      holds no keymap (`settings_reset.uf2` or the file of the peripheral
 *      half), the config of a commit names no single central half, a
 *      `MANIFEST.md` does not parse, a manifest names a file of the other
 *      keyboard, a path names two keyboards, or the commit holds no keymap of
 *      the keyboard.
 *   2  The script could not run. A bad argument, a keyboard word with a path, a
 *      path that does not exist, a missing tool, a missing label map, an
 *      unknown layer, or a failure of keymap-drawer, `rsvg-convert`, or `ic`.
 *
 * The option `--out` copies the PNG to the file before `ic` runs, and prints
 * `saved   <path>`. The file stays when `ic` fails. The script removes every
 * other file that it makes.
 *
 * The image shows the keymap in the commit. It does not show:
 *   - A keymap change that ZMK Studio saved on the keyboard.
 *   - The rotations of the encoders of the Sofle.
 *   - The gestures of the trackpad of the Sofle.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  accessSync,
  chmodSync,
  constants,
  copyFileSync,
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { basename, delimiter, dirname, isAbsolute, join, posix, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

import { parseKconfig, runsAsEntryPoint, YAML_TO_JSON } from "./firmware-test.ts";
import {
  CORNE,
  firmwareDir,
  FIRMWARE_ROOT,
  isKeyboard,
  KEYBOARDS,
  LATEST_LINK,
  MANIFEST_FILE,
  firmwareNames,
  parseManifest,
  renderManifest,
  scratchName,
  shortSha,
  SOFLE,
  type FileFact,
  type FirmwareName,
  type FirmwareNamesOf,
  type Keyboard,
  type Manifest,
} from "./get-firmware.ts";

/** The directory of the Sofle builds that the fixtures of the tests make. The test names it in full. */
const TEST_FIRMWARE_DIR = "firmware/sofle";

/** The directory of the Corne builds that the fixtures of the tests make. The test names it in full. */
const TEST_CORNE_FIRMWARE_DIR = "firmware/corne";

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

/** The label map of keymap-drawer, at the root of the checkout. */
export const LABEL_MAP_FILE = "keymap-drawer.yaml";

/** The package that `uvx --from` installs. The version is fixed. */
export const KEYMAP_DRAWER = "keymap-drawer==0.23.0";

/** The keyboard that the tool shows when the command names no keyboard. It is the Sofle. */
export const DEFAULT_KEYBOARD: Keyboard = SOFLE;

/** The directory of the config files in a commit of this repository. */
export const CONFIG_DIR = "config";

/**
 * The prefix that makes a git pathspec match one file by its exact name.
 * Without it, git reads a leading dash as an option, a leading colon as pathspec
 * magic, and `*` or `?` as a glob.
 */
const LITERAL_PATHSPEC = ":(literal)";

/** The Kconfig symbol that makes a half the central half of the split keyboard. */
export const CENTRAL_SYMBOL = "CONFIG_ZMK_SPLIT_ROLE_CENTRAL";

/**
 * A local include at the start of a line, `#include "file"`. The group is the
 * file. An `<file>` include is not local. A directive at the start of a line
 * inside a block comment also matches, which only makes `prove` refuse.
 */
export const LOCAL_INCLUDE = /^[ \t]*#[ \t]*include[ \t]*"([^"\n]+)"/gm;

/** The width of the PNG in pixels. */
export const PNG_WIDTH = 1600;

/** The background of the PNG. The SVG has none. */
export const PNG_BACKGROUND = "white";

/** The programs that the drawing needs, in the order that the tool check reports them. */
export const TOOLS = ["uvx", "rsvg-convert", "ic"] as const;

/** The option that names a commit. */
export const COMMIT_OPTION = "--commit";

/** The option that names a layer. It can repeat. */
export const LAYER_OPTION = "--layer";

/** The option that names the file for the PNG. */
export const OUT_OPTION = "--out";

/** The option that runs the tests of this script. */
export const SELF_TEST_OPTION = "--self-test";

/** The suffix of a firmware file. */
export const FIRMWARE_SUFFIX = ".uf2";

/** The sentence that tells why a file of the other half holds no keymap. It ends with a space. */
const CENTRAL_ONLY = "ZMK compiles the keymap into the central half only. ";

/** The short hash at the start of a directory name. The group is the hash. */
export const HASH_START = /^([0-9a-f]{7,40})(?![0-9a-f])/;

/** A label that is a raw ZMK binding. The `&` symbol key alone is not one. */
export const RAW_BINDING = /^&[A-Za-z_]/;

/** The prefix of every environment key that a child must not see. */
export const GIT_KEY_PREFIX = "GIT_";

/** The most output, in bytes, that one child can write. */
export const CHILD_MAX_BUFFER = 64 * 1024 * 1024;

/** The most characters in one word of a key label. A longer word does not fit in a key. */
export const MAX_LABEL_WORD = 6;

// ---------------------------------------------------------------------------
// The types
// ---------------------------------------------------------------------------

/**
 * The input names no keymap that this script can prove. This is exit code 1.
 * Every other error is exit code 2.
 */
export class NoKeymap extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NoKeymap";
  }
}

/** A half of a keyboard, such as `sofle_left`. Only the central half holds the keymap. */
export type Half = `${Keyboard}_left` | `${Keyboard}_right`;

/** The files of one keyboard in a commit of this repository, and the directory of its builds. */
export interface KeyboardFiles {
  readonly keyboard: Keyboard;
  /** The keymap, `config/<keyboard>.keymap`. It is also the name that `keymap draw -z` reads. */
  readonly keymapPath: string;
  /** The conf file that both halves share, `config/<keyboard>.conf`. */
  readonly sharedConfPath: string;
  /** The left half, `<keyboard>_left`. */
  readonly left: Half;
  /** The right half, `<keyboard>_right`. */
  readonly right: Half;
  /** The directory of the builds, `firmware/<keyboard>`. */
  readonly firmwareDir: string;
  /** The names of the three firmware files of the keyboard. */
  readonly names: readonly FirmwareName[];
}

/** What the person wants to see. A `latest` target and a `commit` target name their keyboard. */
export type Target =
  | { readonly kind: "latest"; readonly keyboard: Keyboard }
  | { readonly kind: "commit"; readonly rev: string; readonly keyboard: Keyboard }
  | { readonly kind: "path"; readonly path: string }; // as typed

/** What the command line asks for. */
export type Command =
  | { readonly kind: "self-test" }
  | {
      readonly kind: "show";
      readonly target: Target;
      readonly layers: readonly string[];
      readonly out: string | null;
    };

/** How the lookup found the commits. */
export type Route =
  | { readonly kind: "commit"; readonly rev: string }
  | { readonly kind: "manifest"; readonly manifest: string } // real path of the MANIFEST.md
  | {
      readonly kind: "sha256";
      readonly file: string; // real path of the .uf2 file
      readonly sha256: string;
      readonly manifests: readonly string[]; // real paths, sorted
    }
  | { readonly kind: "directory name"; readonly directory: string; readonly hash: string };

/** The answer of the lookup. */
export interface Found {
  /**
   * Full hashes, one or more. keymap-drawer parses the same keymap of
   * `keyboard` from each one, thus each one gives the same image.
   */
  readonly commits: readonly string[];
  /** The keyboard whose keymap the commits hold. */
  readonly keyboard: Keyboard;
  readonly route: Route;
}

/**
 * Name the files of one keyboard in a commit of this repository.
 *
 * This function is pure. It reads no file and starts no process.
 *
 * @param keyboard The keyboard.
 * @returns The paths of its keymap and shared conf, its two halves, the
 *   directory of its builds, and the names of its firmware files.
 */
export function filesOf(keyboard: Keyboard): KeyboardFiles {
  return {
    keyboard,
    keymapPath: `${CONFIG_DIR}/${keyboard}.keymap`,
    sharedConfPath: `${CONFIG_DIR}/${keyboard}.conf`,
    left: `${keyboard}_left`,
    right: `${keyboard}_right`,
    firmwareDir: firmwareDir(keyboard),
    names: firmwareNames(keyboard),
  };
}

// ---------------------------------------------------------------------------
// The root
// ---------------------------------------------------------------------------

/**
 * Find the root of the checkout that holds this script.
 *
 * @returns The real path of the directory above `scripts/`.
 */
export function repoRoot(): string {
  return resolve(dirname(realpathSync(fileURLToPath(import.meta.url))), "..");
}

// ---------------------------------------------------------------------------
// Child processes
// ---------------------------------------------------------------------------

/** How a child process runs. */
export interface ChildOptions {
  /** The working directory of the child. */
  readonly cwd?: string;
  /** Text for the standard input of the child. */
  readonly input?: string;
  /** Give the child the terminal. `ic` needs this, because it writes the image there. */
  readonly inherit?: boolean;
  /** Return a non-zero exit status to the caller, instead of an error. */
  readonly acceptStatus?: boolean;
  /**
   * More environment keys for the child. They go on top of `childEnv()`. A key
   * that starts with `GIT_` is an error, because no child may see one.
   */
  readonly extraEnv?: Readonly<Record<string, string>>;
}

/** What a child process gave back. With `inherit`, both texts are empty. */
export interface ChildResult {
  readonly status: number;
  readonly stdout: string;
  readonly stderr: string;
}

/**
 * Copy the environment of this process for a child, without any `GIT_` key.
 *
 * A git hook exports `GIT_DIR` and `GIT_INDEX_FILE`. Those keys point git at a
 * different repository than the working directory. The filter works by prefix,
 * because a list of names goes stale.
 *
 * @returns A copy of `process.env` with every key that starts with `GIT_` removed.
 */
export function childEnv(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (!key.startsWith(GIT_KEY_PREFIX)) env[key] = value;
  }
  return env;
}

/**
 * Start a child process. Every child process of this file starts here.
 *
 * The child always gets `childEnv()`, plus the keys of `options.extraEnv`. This
 * one function is the only place that calls `spawnSync`, so no child can see a
 * `GIT_` key.
 *
 * @param command The program to run.
 * @param args The arguments of the program.
 * @param options How to run it.
 * @returns The exit status and the output of the child.
 * @throws Error When `options.extraEnv` holds a key that starts with `GIT_`,
 *   when the program is not installed, or when it exits with a
 *   non-zero status and `acceptStatus` is not set. The message names the
 *   command and the standard error of the child.
 */
export function runChild(command: string, args: readonly string[], options: ChildOptions = {}): ChildResult {
  const extraEnv = options.extraEnv ?? {};
  const gitKey = Object.keys(extraEnv).find((key) => key.startsWith(GIT_KEY_PREFIX));
  if (gitKey !== undefined) {
    throw new Error(`extraEnv holds the key ${gitKey}. No child may get a key that starts with ${GIT_KEY_PREFIX}.`);
  }
  const done = spawnSync(command, [...args], {
    cwd: options.cwd,
    input: options.input,
    encoding: "utf8",
    env: { ...childEnv(), ...extraEnv },
    stdio: options.inherit === true ? "inherit" : undefined,
    maxBuffer: CHILD_MAX_BUFFER,
  });
  if (done.error !== undefined) {
    const code = (done.error as NodeJS.ErrnoException).code;
    if (code === "ENOENT") throw new Error(`${command} is not installed`);
    throw new Error(`${command} did not run: ${done.error.message}`);
  }
  const stderr = done.stderr ?? "";
  if (done.status === null) {
    throw new Error(`${command} ${args.join(" ")} stopped on signal ${String(done.signal)}`);
  }
  if (done.status !== 0 && options.acceptStatus !== true) {
    throw new Error(`${command} ${args.join(" ")} failed with exit status ${done.status}: ${stderr.trim()}`);
  }
  return { status: done.status, stdout: done.stdout ?? "", stderr };
}

// ---------------------------------------------------------------------------
// The lookup
// ---------------------------------------------------------------------------

/** The rule that tells which keyboard a path names. Each message about a keyboard of a path ends with it. */
const KEYBOARD_RULE =
  `A path names its keyboard through a ${FIRMWARE_ROOT}/<keyboard>/ part, ` +
  `or through a file name that starts with <keyboard>_left or <keyboard>_right. ` +
  `For a path in the checkout, only the part below the root of the checkout counts. ` +
  `A path that names no keyboard gets the ${DEFAULT_KEYBOARD}.`;

/**
 * Tell which keyboard a real path names.
 *
 * This function is pure. It reads no file and starts no process.
 *
 * Rule A: two parts of the path that follow each other name a keyboard when the
 * first is `firmware` and the second is the name of a keyboard. `firmwares/corne`
 * and `firmware/cornea` name nothing.
 *
 * Rule B, for a file only: a base name that starts with `<keyboard>_left` or
 * `<keyboard>_right` names that keyboard. `corne_left.uf2` and
 * `sofle_right-nice_nano_v2-zmk.uf2` are examples. `settings_reset.uf2` names
 * nothing. A directory never names a keyboard by its own name.
 *
 * For a path in the checkout, rule A reads only the part below the root. Thus a
 * checkout at `~/firmware/corne/keyboards` does not make each path in it name
 * the Corne. A path outside the checkout keeps all of its parts.
 *
 * @param real The real path.
 * @param isFile True when the path is a regular file.
 * @param root The real path of the checkout.
 * @returns The keyboard that the rules name. When no rule names a keyboard,
 *   the default keyboard.
 * @throws NoKeymap When the rules name more than one keyboard.
 */
export function keyboardOfPath(real: string, isFile: boolean, root: string): Keyboard {
  const below = relative(root, real);
  const outside = below === ".." || below.startsWith(`..${sep}`) || isAbsolute(below);
  const parts = (outside ? real : below).split(sep);
  const named = new Set<Keyboard>();
  parts.forEach((part, index) => {
    const next = parts[index + 1];
    if (part === FIRMWARE_ROOT && next !== undefined && isKeyboard(next)) named.add(next);
  });
  if (isFile) {
    const name = basename(real);
    for (const keyboard of KEYBOARDS) {
      const { left, right } = filesOf(keyboard);
      if (name.startsWith(left) || name.startsWith(right)) named.add(keyboard);
    }
  }
  const names = KEYBOARDS.filter((keyboard) => named.has(keyboard));
  if (names.length > 1) {
    throw new NoKeymap(
      `${real} names more than one keyboard: ${names.join(" and ")}. ` +
        `The script cannot tell the keyboard of the firmware. ${KEYBOARD_RULE}`,
    );
  }
  return names[0] ?? DEFAULT_KEYBOARD;
}

/**
 * Find the commits whose keymap the firmware holds, and prove each one.
 *
 * The lookup order is in the header of this file. Every route ends in the same
 * check. Each commit must exist, and each commit must hold the keymap of the
 * keyboard (`config/<keyboard>.keymap`). A `latest` target and a `commit` target
 * name their keyboard. A `path` target names its keyboard through its path
 * (`keyboardOfPath`). A path that names no keyboard gets the Sofle.
 * When a `.uf2` file matches the manifests of more than one commit, keymap-drawer
 * must parse the same keymap from each commit (`prove`). If the parses differ,
 * the script cannot tell which keymap the file holds, and it stops. A `.uf2`
 * file must also be the file of the central half at each commit that it
 * matches. Any other file holds no keymap, and the script stops.
 *
 * @param target What the person named.
 * @param root The root of the checkout. The function resolves symbolic links in
 *   it, and in every path of the target.
 * @returns The full hashes of the commits, the keyboard, and the route that found them.
 * @throws NoKeymap When the input names no keymap that the function can prove.
 *   A `.uf2` file that holds no keymap is one such case. A path that names more
 *   than one keyboard is another.
 * @throws Error When the input is not usable: a path that does not exist, a
 *   file that is not a `.uf2` file, a missing `firmware/<keyboard>/latest`, or
 *   a failure of keymap-drawer in the proof.
 */
export function findKeymap(target: Target, root: string): Found {
  const realRoot = realpathSync(root);
  switch (target.kind) {
    case "commit": {
      const commit = requireCommit(
        realRoot,
        target.rev,
        `${target.rev} names no commit in this repository. Give a commit or a branch that git knows.`,
      );
      return prove(realRoot, target.keyboard, [{ commit, manifests: [] }], { kind: "commit", rev: target.rev });
    }
    case "latest": {
      const link = join(realRoot, filesOf(target.keyboard).firmwareDir, LATEST_LINK);
      if (!existsSync(link)) {
        throw new Error(
          `${link} does not exist. Run scripts/get-firmware.ts ${target.keyboard} first, or name a firmware directory or a ${FIRMWARE_SUFFIX} file.`,
        );
      }
      return fromExistingPath(realpathSync(link), realRoot, target.keyboard);
    }
    case "path": {
      const full = resolve(target.path);
      if (!existsSync(full)) throw new Error(`${full} does not exist.`);
      const real = realpathSync(full);
      return fromExistingPath(real, realRoot, keyboardOfPath(real, statSync(real).isFile(), realRoot));
    }
  }
}

/** A manifest that holds the SHA-256 of a file. */
interface ManifestMatch {
  readonly manifestPath: string;
  readonly manifest: Manifest;
}

/** One commit and the manifests that name it. A commit from a revision has no manifest. */
interface Candidate {
  readonly commit: string;
  readonly manifests: readonly string[];
}

/**
 * Resolve a revision to a full commit hash.
 *
 * @param root The real path of the checkout.
 * @param rev A revision, such as a short hash or `HEAD~2`.
 * @returns The full hash, or null when git knows no commit with that name.
 * @throws Error When git fails for a reason other than an unknown revision.
 */
function commitOf(root: string, rev: string): string | null {
  return verifiedObject(root, `${rev}^{commit}`);
}

/**
 * Ask git for an object, and tell an unknown name from a git failure.
 *
 * `git rev-parse --verify --quiet` exits with 1 for a name that git does not
 * know. Any other non-zero exit status is a real failure, such as a directory
 * that is no repository.
 *
 * @param root The real path of the checkout.
 * @param name What to resolve, such as `<commit>^{commit}`.
 * @returns The full object hash, or null when git knows no object with that name.
 * @throws Error When git exits with a status other than 0 and 1.
 */
function verifiedObject(root: string, name: string): string | null {
  const done = runChild("git", ["rev-parse", "--verify", "--quiet", name], { cwd: root, acceptStatus: true });
  if (done.status === 0) return done.stdout.trim();
  if (done.status === 1) return null;
  throw new Error(`git rev-parse ${name} failed with exit status ${done.status}: ${done.stderr.trim()}`);
}

/**
 * Resolve a revision, or refuse.
 *
 * @param root The real path of the checkout.
 * @param rev The revision.
 * @param problem The message for the refusal.
 * @returns The full hash.
 * @throws NoKeymap With the message `problem` when git knows no such commit.
 */
function requireCommit(root: string, rev: string, problem: string): string {
  const commit = commitOf(root, rev);
  if (commit === null) throw new NoKeymap(problem);
  return commit;
}

/**
 * Give the path of the conf file of one half.
 *
 * @param half The half.
 * @returns The path in a commit, such as `config/sofle_left.conf`.
 */
function confPathOf(half: Half): string {
  return `${CONFIG_DIR}/${half}.conf`;
}

/**
 * Decide the central half from the text of the conf files.
 *
 * This function is pure. It reads no file and starts no process.
 *
 * ZMK sets the role of a half with the symbol `CONFIG_ZMK_SPLIT_ROLE_CENTRAL`.
 * The ZMK shields of both keyboards make the left half central by default. Thus
 * a conf file that does not name the symbol gives `y` for the left half and `n`
 * for the right half. Exactly one half must be central. The Corne has no conf
 * file for each half, thus its caller gives null for both.
 *
 * The shared file `config/<keyboard>.conf` must not name the symbol. If it does,
 * the value of a half depends on the order in which ZMK merges the files, and
 * this function cannot tell that order.
 *
 * @param keyboard The keyboard. It decides the names in the messages.
 * @param commit The full hash of the commit, for the messages.
 * @param shared The text of `config/<keyboard>.conf`, or null when the commit has no such file.
 * @param left The text of `config/<keyboard>_left.conf`, or null.
 * @param right The text of `config/<keyboard>_right.conf`, or null.
 * @returns The central half.
 * @throws NoKeymap When the shared file names the symbol, or when the number of
 *   central halves is not one.
 */
export function chooseCentralHalf(
  keyboard: Keyboard,
  commit: string,
  shared: string | null,
  left: string | null,
  right: string | null,
): Half {
  const files = filesOf(keyboard);
  const valueOf = (text: string | null, fallback: string): string =>
    (text === null ? undefined : parseKconfig(text).get(CENTRAL_SYMBOL)) ?? fallback;
  if (shared !== null && parseKconfig(shared).has(CENTRAL_SYMBOL)) {
    throw new NoKeymap(
      `${files.sharedConfPath} names ${CENTRAL_SYMBOL} at ${shortSha(commit)}. ` +
        `The script cannot tell the merge order of the conf files, thus it cannot tell the central half. ` +
        `Use ${COMMIT_OPTION} to name the commit.`,
    );
  }
  const leftValue = valueOf(left, "y");
  const rightValue = valueOf(right, "n");
  if (leftValue === "y" && rightValue !== "y") return files.left;
  if (rightValue === "y" && leftValue !== "y") return files.right;
  throw new NoKeymap(
    `The config at ${shortSha(commit)} names no single central half. ` +
      `${CENTRAL_SYMBOL} is ${leftValue} for ${files.left} and ${rightValue} for ${files.right}. ` +
      `Use ${COMMIT_OPTION} to name the commit.`,
  );
}

/**
 * Read one file of a commit.
 *
 * @param root The real path of the checkout.
 * @param commit The full hash of the commit.
 * @param path The path of the file in the commit, with no `..` part.
 * @returns The text of the file, or null when the commit holds no such file.
 * @throws Error When git fails.
 */
function readAt(root: string, commit: string, path: string): string | null {
  const blob = verifiedObject(root, `${commit}:${path}`);
  return blob === null ? null : runChild("git", ["cat-file", "blob", blob], { cwd: root }).stdout;
}

/**
 * Find the keymap of a keyboard and each local file that it includes, at any depth.
 *
 * The function reads no file itself. The caller gives the reader. A local
 * include names a path relative to the file that holds it, as the C
 * preprocessor reads it. The walk normalizes each path, because git does not
 * read `config/../x`. A path that leaves the repository stands with null and is
 * never read. A cycle ends because each path is read once.
 *
 * @param keyboard The keyboard. The walk starts at `config/<keyboard>.keymap`.
 * @param read Gives the text of a path in the repository, or null when there is no such file.
 * @returns The text of each file by path (null for a missing file), sorted by
 *   path, so that the sources of two commits compare by value.
 */
export function keymapSources(
  keyboard: Keyboard,
  read: (path: string) => string | null,
): ReadonlyMap<string, string | null> {
  const found = new Map<string, string | null>();
  const queue: string[] = [filesOf(keyboard).keymapPath];
  for (let path = queue.shift(); path !== undefined; path = queue.shift()) {
    if (found.has(path)) continue;
    const text = read(path);
    found.set(path, text);
    if (text === null) continue;
    for (const match of text.matchAll(LOCAL_INCLUDE)) {
      const file = match[1];
      const target = posix.normalize(posix.isAbsolute(file) ? file : posix.join(posix.dirname(path), file));
      if (posix.isAbsolute(target) || target === ".." || target.startsWith("../")) {
        found.set(target, null);
      } else {
        queue.push(target);
      }
    }
  }
  return new Map([...found].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
}

/**
 * Read the conf files of a commit and decide the central half.
 *
 * This function reads source text. The tool needs the role of a past commit.
 * Only a build can tell the role for sure (see `scripts/firmware-test.ts`, which
 * tests a config that way). But a build for each commit needs Docker and
 * minutes. Thus this function reads the three conf files of the keyboard, and
 * it fails closed: when the text does not name one central half, the tool
 * stops. A file that the commit does not hold reads as null, as the Corne has
 * no conf file for each half.
 *
 * @param root The real path of the checkout.
 * @param commit The full hash of the commit.
 * @param keyboard The keyboard.
 * @returns The central half at that commit.
 * @throws NoKeymap When the conf files name no single central half.
 * @throws Error When git fails.
 */
export function centralHalfAt(root: string, commit: string, keyboard: Keyboard): Half {
  const read = (path: string): string | null => readAt(root, commit, path);
  const files = filesOf(keyboard);
  return chooseCentralHalf(
    keyboard,
    commit,
    read(files.sharedConfPath),
    read(confPathOf(files.left)),
    read(confPathOf(files.right)),
  );
}

/**
 * Refuse every matched file that is not the file of the central half.
 *
 * ZMK compiles the keymap into the central half only. The file of the other
 * half and `settings_reset.uf2` hold no keymap. Their bytes stay the same across
 * builds that hold different keymaps, thus a byte match proves nothing. The
 * lookup of a `.uf2` file calls this function in both routes, after it looks up
 * the commits and before `prove`.
 *
 * The function checks every build before it throws. A file can match more than
 * one build, and the central half can differ from build to build. One message
 * names every matched build that is not central, in the order of `entries`.
 *
 * A build whose commit this repository does not hold has no known central
 * half. A matched `settings_reset` fact is never central, thus the function
 * refuses it without the commit, and its line says that the script cannot name
 * the central half. A matched half file at a missing commit is undecided. A
 * refusal of another build comes first, because a fetch cannot change it. When
 * only undecided facts remain, the function throws one `missingCommits` message
 * for all of them.
 *
 * @param root The real path of the checkout.
 * @param keyboard The keyboard of the build. It decides the central half.
 * @param file The real path of the `.uf2` file.
 * @param entries Each commit that the manifests name, in scan order. `named` is
 *   the hash from the manifest, `commit` is the full hash or null when this
 *   repository does not hold it, and `matches` are the manifests of that commit
 *   that hold the SHA-256 of the file.
 * @param sha256 The SHA-256 of the file.
 * @returns The entries with their commits, which are all known here.
 * @throws NoKeymap When a matched fact is not the file of the central half at
 *   its commit, when a commit names no single central half, or when a commit
 *   that decides the file is missing from this repository.
 */
function requireCentralFile(
  root: string,
  keyboard: Keyboard,
  file: string,
  entries: readonly {
    readonly named: string;
    readonly commit: string | null;
    readonly matches: readonly ManifestMatch[];
  }[],
  sha256: string,
): { readonly commit: string; readonly matches: readonly ManifestMatch[] }[] {
  const files = filesOf(keyboard);
  const refusals: { name: string; manifestPath: string; named: string; central: Half | null }[] = [];
  const undecided: { commit: string; manifests: string[] }[] = [];
  for (const { named, commit, matches } of entries) {
    const central = commit === null ? null : centralHalfAt(root, commit, keyboard);
    for (const { manifestPath, manifest } of matches) {
      for (const fact of manifest.files) {
        if (fact.sha256 !== sha256) continue;
        if (central === null && (fact.name === files.left || fact.name === files.right)) {
          const known = undecided.find((entry) => entry.commit === named);
          if (known === undefined) undecided.push({ commit: named, manifests: [manifestPath] });
          else known.manifests.push(manifestPath);
        } else if (fact.name !== central) {
          refusals.push({ name: fact.name, manifestPath, named, central });
        }
      }
    }
  }
  if (refusals.length === 1) {
    const { name, manifestPath, named, central } = refusals[0];
    const reason =
      central === null
        ? `This repository does not hold ${shortSha(named)}, thus the script cannot name the central half of that build. ` +
          `Give the file of its central half, the firmware directory, or ${COMMIT_OPTION}.`
        : `At ${shortSha(named)} the central half is ${central}. ` +
          `Give the ${central}${FIRMWARE_SUFFIX} file of that build, the firmware directory, or ${COMMIT_OPTION}.`;
    throw new NoKeymap(
      `${file} is the ${name} file of ${manifestPath}, and that file holds no keymap. ` + CENTRAL_ONLY + reason,
    );
  }
  if (refusals.length > 1) {
    const lines = refusals.map(({ name, manifestPath, named, central }) =>
      central === null
        ? `  - ${manifestPath}: the file is ${name}. This repository does not hold ${shortSha(named)}, thus the script cannot name its central half.`
        : `  - ${manifestPath}: the file is ${name}. At ${shortSha(named)} the central half is ${central}. ` +
          `Give ${join(dirname(manifestPath), central + FIRMWARE_SUFFIX)}.`,
    );
    throw new NoKeymap(
      `${file} holds no keymap. It matches a file that is not the central half in ${refusals.length} manifests. ` +
        CENTRAL_ONLY +
        `Give the file of the central half of one of these builds, the firmware directory, or ${COMMIT_OPTION}:\n` +
        lines.join("\n"),
    );
  }
  if (undecided.length > 0) throw missingCommits(undecided);
  return entries.map(({ named, commit, matches }) => {
    if (commit === null) throw new Error(`unreachable: ${named} matched no fact, but its entry exists`);
    return { commit, matches };
  });
}

/** The SHA-256 of some bytes, in hex. */
function sha256Hex(data: string | Uint8Array): string {
  return createHash("sha256").update(data).digest("hex");
}

/** The SHA-256 of a file on the disk, in hex. */
function sha256OfFile(path: string): string {
  return sha256Hex(readFileSync(path));
}

/**
 * Read and parse one manifest.
 *
 * @param manifest The path of a `MANIFEST.md`.
 * @param keyboard The keyboard that the path of the manifest names. Each fact
 *   of the manifest must name a firmware file of this keyboard.
 * @returns Its facts.
 * @throws NoKeymap When the manifest does not parse. A manifest that fails to
 *   parse can be the one that names the file, so the lookup must not skip it.
 * @throws NoKeymap When a fact names a file that the keyboard does not have.
 *   The manifest then belongs to another keyboard. The first such fact is in
 *   the message.
 */
function readManifest(manifest: string, keyboard: Keyboard): Manifest {
  let parsed: Manifest;
  try {
    parsed = parseManifest(readFileSync(manifest, "utf8"));
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new NoKeymap(`${manifest} does not parse: ${reason}`);
  }
  const names: readonly string[] = filesOf(keyboard).names;
  const stranger = parsed.files.find((fact) => !names.includes(fact.name));
  if (stranger !== undefined) {
    throw new NoKeymap(
      `${manifest} names ${stranger.name}${FIRMWARE_SUFFIX}, which is no file of the ${keyboard}. ${KEYBOARD_RULE}`,
    );
  }
  return parsed;
}

/** Tell whether a manifest holds a SHA-256 for one of its files. */
function holdsSha256(manifest: Manifest, sha256: string): boolean {
  return manifest.files.some((file) => file.sha256 === sha256);
}

/** The refusal for a `.uf2` file that its own manifest does not know. */
function standsBeside(file: string, manifest: string, sha256: string): NoKeymap {
  return new NoKeymap(
    `${file} stands beside ${manifest}, and that manifest does not hold its SHA-256 ${sha256}. ` +
      `This file is not the firmware that the manifest names.`,
  );
}

/**
 * Find the commits of a path that exists.
 *
 * @param real The real path of a directory or a file.
 * @param root The real path of the checkout.
 * @param keyboard The keyboard whose keymap the path must hold.
 * @returns The commits and the route.
 * @throws Error When the path is neither a directory nor a regular file.
 */
function fromExistingPath(real: string, root: string, keyboard: Keyboard): Found {
  const stat = statSync(real);
  if (stat.isDirectory()) return fromDirectory(real, root, keyboard);
  if (stat.isFile()) return fromFile(real, root, keyboard);
  throw new Error(`${real} is neither a directory nor a file.`);
}

/**
 * Find the commit of a firmware directory.
 *
 * A manifest in the directory names the commit, and each `.uf2` file in the
 * directory must be in that manifest. Without a manifest, the name of the
 * directory must start with a commit hash.
 *
 * @param directory The real path of the directory.
 * @param root The real path of the checkout.
 * @param keyboard The keyboard whose keymap the commit must hold.
 * @returns The commit and the route.
 * @throws NoKeymap When no route proves a commit.
 */
function fromDirectory(directory: string, root: string, keyboard: Keyboard): Found {
  const manifestLink = join(directory, MANIFEST_FILE);
  if (existsSync(manifestLink)) {
    const manifestPath = realpathSync(manifestLink);
    const manifest = readManifest(manifestPath, keyboard);
    for (const name of readdirSync(directory).sort()) {
      const file = join(directory, name);
      if (!name.endsWith(FIRMWARE_SUFFIX) || !statSync(file).isFile()) continue;
      const sha256 = sha256OfFile(file);
      if (!holdsSha256(manifest, sha256)) throw standsBeside(file, manifestPath, sha256);
    }
    const commit = requireManifestCommit(root, manifest.commit, [manifestPath]);
    return prove(root, keyboard, [{ commit, manifests: [manifestPath] }], { kind: "manifest", manifest: manifestPath });
  }

  const match = HASH_START.exec(basename(directory));
  if (match === null) {
    throw new NoKeymap(
      `${directory} holds no ${MANIFEST_FILE}, and its name starts with no commit hash. ` +
        `Use ${COMMIT_OPTION} to name the commit.`,
    );
  }
  const hash = match[1];
  const commit = requireCommit(
    root,
    hash,
    `The name of ${directory} starts with ${hash}, and git knows no commit with that hash. ` +
      `Run git fetch, or use ${COMMIT_OPTION} to name the commit.`,
  );
  return prove(root, keyboard, [{ commit, manifests: [] }], { kind: "directory name", directory, hash });
}

/**
 * Find the commits of a `.uf2` file.
 *
 * The manifest in the same directory decides, when there is one. Otherwise the
 * SHA-256 of the file is looked up in every manifest of the firmware tree.
 * In both routes, each manifest fact that matches the SHA-256 must be the file
 * of the central half at the commit of its manifest (`requireCentralFile`).
 * The scan route looks up every matched commit first, thus one refusal names
 * every matched build that is not central. A commit that this repository does
 * not hold blocks the lookup only when it decides the file: the refusal of
 * `settings_reset.uf2` needs no commit.
 *
 * @param file The real path of the file.
 * @param root The real path of the checkout.
 * @param keyboard The keyboard whose keymap the commits must hold. The scan reads
 *   the manifests of its builds.
 * @returns The commits and the route.
 * @throws Error When the name of the file does not end in `.uf2`.
 * @throws NoKeymap When no manifest proves a commit for the file, when the file
 *   is not the file of the central half, when a commit names no single central
 *   half, or when this repository does not hold a commit that decides the file.
 */
function fromFile(file: string, root: string, keyboard: Keyboard): Found {
  if (!basename(file).endsWith(FIRMWARE_SUFFIX)) {
    throw new Error(
      `${file} is not a ${FIRMWARE_SUFFIX} file. Give a ${FIRMWARE_SUFFIX} file, a firmware directory, or ${COMMIT_OPTION}.`,
    );
  }
  const sha256 = sha256OfFile(file);

  const siblingLink = join(dirname(file), MANIFEST_FILE);
  if (existsSync(siblingLink)) {
    const sibling = realpathSync(siblingLink);
    const manifest = readManifest(sibling, keyboard);
    if (!holdsSha256(manifest, sha256)) throw standsBeside(file, sibling, sha256);
    const [{ commit }] = requireCentralFile(
      root,
      keyboard,
      file,
      [{ named: manifest.commit, commit: commitOf(root, manifest.commit), matches: [{ manifestPath: sibling, manifest }] }],
      sha256,
    );
    return prove(root, keyboard, [{ commit, manifests: [sibling] }], {
      kind: "sha256",
      file,
      sha256,
      manifests: [sibling],
    });
  }

  const byCommit = new Map<string, ManifestMatch[]>();
  for (const scanned of scanManifests(root, keyboard)) {
    if (!holdsSha256(scanned.manifest, sha256)) continue;
    byCommit.set(scanned.manifest.commit, [...(byCommit.get(scanned.manifest.commit) ?? []), scanned]);
  }
  if (byCommit.size === 0) {
    const directory = dirname(file);
    const named = HASH_START.exec(basename(directory));
    // The directory has no manifest here. A name that starts with a hash still proves a commit,
    // but only when git knows that hash. A date such as 20261009 looks like a hash and is not one.
    const directoryHint =
      named === null || commitOf(root, named[1]) === null
        ? ""
        : `, or give the directory ${directory}, because its name starts with the commit hash ${named[1]}`;
    throw new NoKeymap(
      `no manifest in ${join(root, filesOf(keyboard).firmwareDir)} names the SHA-256 ${sha256} of ${file}. ` +
        `Use ${COMMIT_OPTION} to name the commit of this firmware${directoryHint}.`,
    );
  }
  // Look up every commit first, so that one refusal can name every build that the file matches.
  const resolved = requireCentralFile(
    root,
    keyboard,
    file,
    [...byCommit].map(([named, matches]) => ({ named, commit: commitOf(root, named), matches })),
    sha256,
  );
  const candidates: Candidate[] = resolved.map(({ commit, matches }) => ({
    commit,
    manifests: matches.map((match) => match.manifestPath),
  }));
  const manifests = candidates.flatMap((candidate) => candidate.manifests).sort();
  return prove(root, keyboard, candidates, { kind: "sha256", file, sha256, manifests });
}

/**
 * Read every manifest of the firmware tree.
 *
 * The scan skips the `latest` link, every entry with a name that starts with a
 * dot (the scratch directories of `get-firmware.ts`), and every entry that is
 * not a directory. A missing firmware directory holds nothing.
 *
 * @param root The real path of the checkout.
 * @param keyboard The keyboard. The scan reads `firmware/<keyboard>/` only.
 * @returns The path and the facts of each manifest, in the order of the directory names.
 * @throws NoKeymap When a manifest does not parse.
 */
function scanManifests(
  root: string,
  keyboard: Keyboard,
): { readonly manifestPath: string; readonly manifest: Manifest }[] {
  const firmware = join(root, filesOf(keyboard).firmwareDir);
  if (!existsSync(firmware)) return [];
  const found: { manifestPath: string; manifest: Manifest }[] = [];
  for (const name of readdirSync(firmware).sort()) {
    const directory = join(firmware, name);
    if (name === LATEST_LINK || name.startsWith(".") || !lstatSync(directory).isDirectory()) continue;
    const link = join(directory, MANIFEST_FILE);
    if (!existsSync(link)) continue;
    const manifestPath = realpathSync(link);
    found.push({ manifestPath, manifest: readManifest(manifestPath, keyboard) });
  }
  return found;
}

/**
 * Resolve the commit that a manifest names.
 *
 * @param root The real path of the checkout.
 * @param commit The full hash from the manifest.
 * @param manifests The manifests that name it, for the message.
 * @returns The full hash.
 * @throws NoKeymap When this repository does not hold the commit. The message
 *   comes from `missingCommits`.
 */
function requireManifestCommit(root: string, commit: string, manifests: readonly string[]): string {
  const held = commitOf(root, commit);
  if (held === null) throw missingCommits([{ commit, manifests }]);
  return held;
}

/**
 * Build the refusal for commits that manifests name and this repository does not hold.
 *
 * A squash merge removes the commits of a branch from every branch. A plain
 * `git fetch` does not get them, but a fetch by full hash can. The message
 * names every missing commit at once and gives one `git fetch origin` command.
 *
 * @param missing Each missing commit, in scan order, with the manifests that name it.
 * @returns The refusal.
 */
function missingCommits(missing: readonly { readonly commit: string; readonly manifests: readonly string[] }[]): NoKeymap {
  const advice =
    `A squash merge removes the commits of a branch from every branch, thus git fetch with no hash does not get them. ` +
    `Run git fetch origin ${missing.map(({ commit }) => commit).join(" ")}, then run this script again. ` +
    `If the fetch fails, use ${COMMIT_OPTION} to name the commit that the branch merged as.`;
  if (missing.length === 1) {
    const { commit, manifests } = missing[0];
    return new NoKeymap(`${manifests.join(", ")} names the commit ${commit}, and this repository does not hold it. ${advice}`);
  }
  const lines = missing.map(({ commit, manifests }) => `  - ${commit}: ${manifests.join(", ")}`);
  return new NoKeymap(
    `this repository does not hold ${missing.length} commits that the manifests name:\n${lines.join("\n")}\n${advice}`,
  );
}

/**
 * Build the tail of the refusal for a commit that holds the keymap of another keyboard.
 *
 * A person who gives `--commit` and no keyboard word gets the Sofle. The commit
 * can hold only the Corne keymap, and the tail tells the person which word to give.
 * The other routes name a firmware directory or a file of a keyboard, thus they get no tail.
 *
 * @param root The real path of the checkout.
 * @param keyboard The keyboard whose keymap the commit lacks.
 * @param commit The full hash of the commit.
 * @param route How the lookup found the commit.
 * @returns A sentence that starts with a space, or the empty string when the
 *   route is not `commit` or the commit holds no keymap of another keyboard.
 * @throws Error When git fails.
 */
function otherKeymapHint(root: string, keyboard: Keyboard, commit: string, route: Route): string {
  if (route.kind !== "commit") return "";
  for (const candidate of KEYBOARDS) {
    if (candidate === keyboard) continue;
    const other = filesOf(candidate);
    if (readAt(root, commit, other.keymapPath) === null) continue;
    return ` It holds ${other.keymapPath}. Give the word ${other.keyboard} with ${COMMIT_OPTION} to show that keymap.`;
  }
  return "";
}

/**
 * Check that each commit holds the keymap, and that each commit gives the same image.
 *
 * The proof first compares the text of the keymap and of the local files that
 * it includes (`keymapSources`). When the text differs, keymap-drawer parses the
 * keymap of each commit (`sameParse`), and the parses must be the same. The text
 * can change while the image stays the same, for example through a renamed
 * include, a comment, or a tapping term.
 *
 * When a commit of the `commit` route holds no keymap of the keyboard, but it
 * holds the keymap of another keyboard, the message says so (`otherKeymapHint`).
 *
 * @param root The real path of the checkout.
 * @param keyboard The keyboard whose keymap each commit must hold.
 * @param candidates The commits, each with the manifests that name it.
 * @param route How the lookup found them.
 * @returns The commits, the keyboard, and the route.
 * @throws NoKeymap When a commit holds no keymap of the keyboard, or when the
 *   parses differ.
 * @throws Error When git or keymap-drawer fails in the parse.
 */
function prove(root: string, keyboard: Keyboard, candidates: readonly Candidate[], route: Route): Found {
  const firstOfGroup = new Map<string, string>();
  for (const { commit } of candidates) {
    const sources = keymapSources(keyboard, (path) => readAt(root, commit, path));
    const keymapPath = filesOf(keyboard).keymapPath;
    if (sources.get(keymapPath) === null) {
      throw new NoKeymap(`the commit ${commit} holds no ${keymapPath}.${otherKeymapHint(root, keyboard, commit, route)}`);
    }
    const key = JSON.stringify([...sources]);
    if (!firstOfGroup.has(key)) firstOfGroup.set(key, commit);
  }
  if (firstOfGroup.size > 1 && !sameParse(root, keyboard, [...firstOfGroup.values()])) {
    const lines = candidates.map(({ commit, manifests }) => `  ${commit}  ${manifests.join(", ")}`);
    throw new NoKeymap(
      [
        `The file matches the manifests of ${candidates.length} commits, and the keymaps that keymap-drawer parses from them differ:`,
        ...lines,
        `The script cannot tell which keymap the file holds.`,
        `Give the firmware directory, or use ${COMMIT_OPTION} to name the commit.`,
      ].join("\n"),
    );
  }
  return { commits: candidates.map(({ commit }) => commit), keyboard, route };
}

/**
 * Tell whether keymap-drawer parses the same keymap from each commit.
 *
 * The parse is the parse that draws the image (`parseKeymap`), with the label
 * map of the checkout that holds the script, as `main` uses it. Thus the same
 * parse gives the same image.
 *
 * @param root The real path of the checkout.
 * @param keyboard The keyboard. The parse reads `config/<keyboard>.keymap`.
 * @param commits The full hashes of the commits, two or more.
 * @returns True when the YAML text of each parse is the same.
 * @throws Error When the label map is missing, or when git, tar, or keymap-drawer fails.
 */
function sameParse(root: string, keyboard: Keyboard, commits: readonly string[]): boolean {
  const labelMap = requireLabelMap(repoRoot());
  const scratch = mkdtempSync(join(tmpdir(), scratchName("keymap-image-proof") + "-"));
  try {
    const parses = commits.map((commit, index) => {
      const directory = join(scratch, String(index));
      mkdirSync(directory);
      return readFileSync(parseKeymap(root, commit, keyboard, labelMap, directory), "utf8");
    });
    return parses.every((parse) => parse === parses[0]);
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

// ---------------------------------------------------------------------------
// The header
// ---------------------------------------------------------------------------

/**
 * Show a path in the shortest form that is still exact.
 *
 * @param path An absolute path.
 * @param root The real path of the checkout.
 * @returns The path relative to the root when the path is inside the root,
 *   else the absolute path.
 */
export function shown(path: string, root: string): string {
  const inside = relative(root, path);
  if (inside === "" || inside === ".." || inside.startsWith(`..${sep}`) || isAbsolute(inside)) return path;
  return inside;
}

/**
 * Build the lines that tell the person which commits the image shows, and why.
 *
 * This function is pure. It reads no file and starts no process.
 *
 * @param found The answer of `findKeymap`.
 * @param root The real path of the checkout.
 * @param subjects The subject line of each commit, by full hash.
 * @returns A `keymap` line that names the keymap of the keyboard, one `commit`
 *   line for each commit, a `note` line when there is more than one commit, and
 *   a `route` line.
 * @throws Error When `subjects` holds no subject for a commit.
 */
export function describe(found: Found, root: string, subjects: ReadonlyMap<string, string>): string[] {
  const keymapPath = filesOf(found.keyboard).keymapPath;
  const lines = [`keymap  ${keymapPath}`];
  for (const commit of found.commits) {
    const subject = subjects.get(commit);
    if (subject === undefined) throw new Error(`no subject for the commit ${commit}`);
    lines.push(`commit  ${shortSha(commit)}  ${subject}`);
  }
  if (found.commits.length > 1) {
    lines.push(`note    these commits give the same image of ${keymapPath}`);
  }

  const route = found.route;
  switch (route.kind) {
    case "commit":
      lines.push(`route   ${COMMIT_OPTION} ${route.rev}`);
      break;
    case "manifest":
      lines.push(`route   manifest ${shown(route.manifest, root)}`);
      break;
    case "sha256": {
      const manifests = route.manifests.map((manifest) => shown(manifest, root)).join(", ");
      lines.push(`route   SHA-256 ${route.sha256} of ${shown(route.file, root)}, in ${manifests}`);
      break;
    }
    case "directory name":
      lines.push(`route   directory name ${basename(route.directory)}, through git rev-parse ${route.hash}`);
      break;
  }
  return lines;
}

// ---------------------------------------------------------------------------
// The tool check
// ---------------------------------------------------------------------------

/**
 * Find the programs of `TOOLS` that a search path does not hold.
 *
 * A program is there when an entry of the path holds a regular file with the
 * execute permission. A directory with the right name does not count.
 *
 * @param pathValue A search path, such as the value of `PATH`.
 * @returns The names that the path does not hold, in the order of `TOOLS`.
 */
export function missingTools(pathValue: string): string[] {
  const directories = pathValue.split(delimiter).filter((entry) => entry !== "");
  return TOOLS.filter((tool) => !directories.some((directory) => isExecutableFile(join(directory, tool))));
}

/**
 * Tell whether a path is a regular file that this process can run.
 *
 * `accessSync` alone is not enough, because a directory has the execute
 * permission too.
 *
 * @param path The path to test.
 * @returns True for a regular file with the execute permission, else false.
 */
function isExecutableFile(path: string): boolean {
  try {
    if (!statSync(path).isFile()) return false;
    accessSync(path, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// keymap-drawer
// ---------------------------------------------------------------------------

/**
 * Give the path of the label map in a checkout.
 *
 * @param root The root of the checkout that holds the script.
 * @returns `<root>/keymap-drawer.yaml`.
 * @throws Error When that file does not exist. The message names the path.
 */
export function requireLabelMap(root: string): string {
  const labelMap = join(root, LABEL_MAP_FILE);
  if (!existsSync(labelMap)) {
    throw new Error(`the label map ${labelMap} does not exist. keymap-drawer needs it to name each key.`);
  }
  return labelMap;
}

/**
 * Run keymap-drawer. Every call of keymap-drawer goes through this function.
 *
 * The command is `uvx --from <KEYMAP_DRAWER> <args...>`. The pinned version
 * makes every run draw the same image.
 *
 * @param args The arguments after the package, such as `keymap`, `-c`, and so on.
 * @param input Text for the standard input of the command.
 * @returns The standard output of the command.
 * @throws Error When `uvx` is not installed or when the command fails.
 */
export function keymapDrawer(args: readonly string[], input?: string): string {
  return runChild("uvx", ["--from", KEYMAP_DRAWER, ...args], { input }).stdout;
}

/**
 * Parse the keymap of a commit into the YAML of keymap-drawer.
 *
 * The `config/` directory of the commit goes to `<scratch>/config/` first. Each
 * local file that the keymap includes outside `config/` goes to the same place
 * in the scratch directory. These are the files that the proof compares. Thus
 * each local `#include` resolves against the files of the same commit.
 * keymap-drawer takes the physical layout from the name of the keymap file. The
 * YAML goes to `<scratch>/keymap.yaml`.
 *
 * @param root The real path of the checkout.
 * @param commit The full hash of the commit.
 * @param keyboard The keyboard. The parse reads `config/<keyboard>.keymap`.
 * @param labelMap The path of the label map.
 * @param scratch A directory for the files. It must exist.
 * @returns The path of the YAML file.
 * @throws Error When git, tar, or keymap-drawer fails.
 */
export function parseKeymap(
  root: string,
  commit: string,
  keyboard: Keyboard,
  labelMap: string,
  scratch: string,
): string {
  const archive = join(scratch, "config.tar");
  const outside = [...keymapSources(keyboard, (path) => readAt(root, commit, path))]
    .filter(([path, text]) => text !== null && !path.startsWith(`${CONFIG_DIR}/`))
    .map(([path]) => `${LITERAL_PATHSPEC}${path}`);
  runChild("git", ["archive", "--format=tar", "-o", archive, commit, CONFIG_DIR, ...outside], { cwd: root });
  runChild("tar", ["-x", "-f", archive, "-C", scratch]);
  const yaml = keymapDrawer(["keymap", "-c", labelMap, "parse", "-z", join(scratch, filesOf(keyboard).keymapPath)]);
  const yamlPath = join(scratch, "keymap.yaml");
  writeFileSync(yamlPath, yaml);
  return yamlPath;
}

/**
 * Read a YAML file and give its content as plain data.
 *
 * Python runs inside the keymap-drawer environment, which holds PyYAML.
 *
 * @param yamlPath The path of the YAML file.
 * @returns The parsed content.
 * @throws Error When Python fails or when its output is not JSON.
 */
export function keymapJson(yamlPath: string): unknown {
  const output = keymapDrawer(["python", "-c", YAML_TO_JSON], readFileSync(yamlPath, "utf8"));
  try {
    return JSON.parse(output) as unknown;
  } catch {
    throw new Error(`the YAML in ${yamlPath} did not turn into JSON`);
  }
}

/**
 * Give the names of the layers in a parsed keymap, in the order of the keymap.
 *
 * @param json The parsed keymap, as `keymapJson` gives it.
 * @returns The keys of `json.layers`.
 * @throws Error When `json` is not an object, or when `layers` is missing, is
 *   not an object, or holds no key. The message says that the parsed keymap
 *   holds no layers.
 */
export function layerNames(json: unknown): string[] {
  const layers = isRecord(json) ? json.layers : undefined;
  const names = isRecord(layers) ? Object.keys(layers) : [];
  if (names.length === 0) throw new Error("the parsed keymap holds no layers");
  return names;
}

/**
 * Tell whether a value is a plain object. An array is not one.
 *
 * @param value The value to test.
 * @returns True for a non-null object that is not an array.
 */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Find each raw ZMK binding in a parsed keymap.
 *
 * keymap-drawer prints a raw binding, such as `&studio_unlock`, for a behavior
 * that it cannot name. A raw binding is too wide for a key. The walk covers
 * every value under `layers` and `combos`, at any depth. A string outside those
 * two keys, such as `layout.zmk_keyboard`, never counts.
 *
 * @param json The parsed keymap, as `keymapJson` gives it.
 * @returns The strings that match `RAW_BINDING`, without duplicates, sorted.
 */
export function rawBindings(json: unknown): string[] {
  const found = new Set<string>();
  if (isRecord(json)) {
    collectRawBindings(json.layers, found);
    collectRawBindings(json.combos, found);
  }
  return [...found].sort();
}

/**
 * Add each string under a value that matches `RAW_BINDING` to a set.
 *
 * @param value A string, an array, an object, or any other value.
 * @param found The set that receives the matches.
 */
function collectRawBindings(value: unknown, found: Set<string>): void {
  if (typeof value === "string") {
    if (RAW_BINDING.test(value)) found.add(value);
  } else if (Array.isArray(value)) {
    for (const item of value) collectRawBindings(item, found);
  } else if (isRecord(value)) {
    for (const item of Object.values(value)) collectRawBindings(item, found);
  }
}

// ---------------------------------------------------------------------------
// The image
// ---------------------------------------------------------------------------

/**
 * Draw the SVG of a parsed keymap with keymap-drawer.
 *
 * The option `-s` takes one or more values. Thus it stands last, and no
 * positional argument follows it.
 *
 * @param yamlPath The YAML file that `parseKeymap` wrote.
 * @param labelMap The path of the label map.
 * @param keyboard The keyboard. Its name is the ZMK keyboard for `keymap draw -z`,
 *   and it decides the physical layout of the keys.
 * @param layers The layers to draw. An empty list draws every layer.
 * @param svgPath The SVG file to write.
 * @throws Error When keymap-drawer fails.
 */
export function drawSvg(
  yamlPath: string,
  labelMap: string,
  keyboard: Keyboard,
  layers: readonly string[],
  svgPath: string,
): void {
  const base = ["keymap", "-c", labelMap, "draw", "-z", keyboard, yamlPath, "-o", svgPath];
  keymapDrawer(layers.length > 0 ? [...base, "-s", ...layers] : base);
}

/**
 * Turn an SVG into a PNG with `rsvg-convert`. `ic` cannot open an SVG.
 *
 * @param svgPath The SVG file to read.
 * @param pngPath The PNG file to write.
 * @throws Error When `rsvg-convert` is not installed or when it fails.
 */
export function toPng(svgPath: string, pngPath: string): void {
  runChild("rsvg-convert", ["-b", PNG_BACKGROUND, "-w", String(PNG_WIDTH), "-o", pngPath, svgPath]);
}

/**
 * Show a PNG in the terminal with `ic`. `ic` gets the terminal, because it
 * writes the image there.
 *
 * @param pngPath The PNG file to show.
 * @throws Error When `ic` is not installed or when it fails.
 */
export function showImage(pngPath: string): void {
  runChild("ic", [pngPath], { inherit: true });
}

/**
 * Check that the keymap holds each layer that the person asked for.
 *
 * @param json The parsed keymap, as `keymapJson` gives it.
 * @param layers The layer names from the command line.
 * @param commit The full hash of the commit that holds the keymap.
 * @throws Error When a name is not a layer of the keymap. The message names
 *   every unknown layer, in the order given, and lists the layers of the keymap.
 */
export function requireLayers(json: unknown, layers: readonly string[], commit: string): void {
  const known = layerNames(json);
  const unknown = layers.filter((name) => !known.includes(name));
  if (unknown.length > 0) {
    throw new Error(
      `the keymap of ${shortSha(commit)} has no layer ${unknown.join(", ")}. Its layers are: ${known.join(", ")}`,
    );
  }
}

// ---------------------------------------------------------------------------
// The command line
// ---------------------------------------------------------------------------

/**
 * Read the command line.
 *
 * A word that `isKeyboard` accepts (`corne` or `sofle`) names the keyboard. It
 * can stand at any place. Each other argument without a dash is a path, thus
 * `./corne` is a path. With no word, the keyboard is `DEFAULT_KEYBOARD`.
 *
 * @param args The command line after the name of the script.
 * @returns The work that the command line asks for.
 * @throws Error When an option is unknown, when an option has no value or
 *   stands twice (`--layer` can repeat), when more than one path stands there,
 *   when a path and `--commit` stand together, when `--self-test` does not
 *   stand alone, when the keyboard word stands twice, or when the keyboard word
 *   and a path stand together.
 */
export function parseArgs(args: readonly string[]): Command {
  if (args.length === 1 && args[0] === SELF_TEST_OPTION) return { kind: "self-test" };

  let commit: string | null = null;
  let path: string | null = null;
  let word: Keyboard | null = null;
  let out: string | null = null;
  const layers: string[] = [];

  /** Read the value after the option at `index`. */
  const valueOf = (option: string, index: number): string => {
    const value = args[index + 1];
    if (value === undefined || value === "" || value.startsWith("-")) {
      throw new Error(`${option} carries no value. Give it a value that does not start with a dash.`);
    }
    return value;
  };

  for (let index = 0; index < args.length; index++) {
    const arg = args[index];
    if (arg === SELF_TEST_OPTION) {
      throw new Error(`${SELF_TEST_OPTION} must stand alone`);
    } else if (arg === COMMIT_OPTION) {
      if (commit !== null) throw new Error(`${COMMIT_OPTION} stands twice`);
      commit = valueOf(arg, index);
      index += 1;
    } else if (arg === OUT_OPTION) {
      if (out !== null) throw new Error(`${OUT_OPTION} stands twice`);
      out = valueOf(arg, index);
      index += 1;
    } else if (arg === LAYER_OPTION) {
      layers.push(valueOf(arg, index));
      index += 1;
    } else if (arg.startsWith("-")) {
      throw new Error(
        `unknown option ${arg}. This script reads ${COMMIT_OPTION}, ${LAYER_OPTION}, ${OUT_OPTION}, and ${SELF_TEST_OPTION}.`,
      );
    } else if (arg === "") {
      throw new Error("an argument is empty. Give a path, or leave the argument out.");
    } else if (isKeyboard(arg)) {
      if (word !== null) {
        throw new Error(`the command names a keyboard twice. Give ${KEYBOARDS.join(" or ")} one time.`);
      }
      word = arg;
    } else {
      if (path !== null) throw new Error(`more than one path stands there (${path} and ${arg}). Give one path.`);
      path = arg;
    }
  }

  if (path !== null && commit !== null) {
    throw new Error(`a path and ${COMMIT_OPTION} cannot stand together. Use one of them.`);
  }
  if (path !== null && word !== null) {
    throw new Error(
      `a path names its own keyboard, through a firmware/<keyboard>/ part or its file name. Give ${KEYBOARDS.join(" or ")} only with no path, or with ${COMMIT_OPTION}.`,
    );
  }
  const keyboard = word ?? DEFAULT_KEYBOARD;
  const target: Target =
    commit !== null
      ? { kind: "commit", rev: commit, keyboard }
      : path !== null
        ? { kind: "path", path }
        : { kind: "latest", keyboard };
  return { kind: "show", target, layers, out };
}

// ---------------------------------------------------------------------------
// The self-test
// ---------------------------------------------------------------------------

/** The git settings of each commit in the fixture. They keep the commit independent of the user. */
const FIXTURE_COMMIT_FLAGS = [
  "-c",
  "user.name=keymap-image-test",
  "-c",
  "user.email=keymap-image-test@example.invalid",
  "-c",
  "commit.gpgsign=false",
  "-c",
  "core.hooksPath=/dev/null",
] as const;

/** The keymap of the Sofle in a commit. The tests name it in full. */
const SOFLE_KEYMAP_PATH = "config/sofle.keymap";

/** The keymap of the Corne in a commit. The tests name it in full. */
const CORNE_KEYMAP_PATH = "config/corne.keymap";

/** The conf file that both halves of the Sofle share. The tests name it in full. */
const SOFLE_SHARED_CONF_PATH = "config/sofle.conf";

/** The conf file of the Corne in a commit. The tests name it in full. */
const CORNE_CONF_PATH = "config/corne.conf";

/** The left half of the Sofle. The tests name it in full. */
const SOFLE_LEFT = "sofle_left" as const;

/** The right half of the Sofle. The tests name it in full. */
const SOFLE_RIGHT = "sofle_right" as const;

/** The conf file of the left half in a commit. */
const LEFT_CONF = confPathOf(SOFLE_LEFT);

/** The conf file of the right half in a commit. */
const RIGHT_CONF = confPathOf(SOFLE_RIGHT);

/** The left conf of the fixture before the role is set. It copies the real history before b2122d6. */
const OLD_LEFT_CONF = "CONFIG_ZMK_BEHAVIORS_QUEUE_SIZE=256\n";

/** The right conf of the fixture before the role is set. */
const OLD_RIGHT_CONF = "CONFIG_I2C=y\n";

/** The bytes of the three firmware files of one fixture build of the keyboard `K`. */
type FirmwareBytes<K extends Keyboard> = Readonly<Record<FirmwareNamesOf<K>, string>>;

/**
 * Write the three firmware files of one build and the manifest beside them.
 *
 * The manifest comes from `renderManifest`, with the real SHA-256 and size of
 * each file. The name of the directory is the title of the manifest.
 *
 * @param directory The directory to create.
 * @param commit The full hash that the manifest names. It need not exist.
 * @param keyboard The keyboard of the build. It decides the names of the three files.
 * @param bytes The content of each file.
 */
function writeBuild<K extends Keyboard>(directory: string, commit: string, keyboard: K, bytes: FirmwareBytes<K>): void {
  mkdirSync(directory, { recursive: true });
  const files: FileFact[] = firmwareNames(keyboard).map((name) => {
    writeFileSync(join(directory, `${name}${FIRMWARE_SUFFIX}`), bytes[name]);
    return {
      name,
      original: `${name}-nice_nano_v2-zmk${FIRMWARE_SUFFIX}`,
      bytes: Buffer.byteLength(bytes[name]),
      sha256: sha256Hex(bytes[name]),
    };
  });
  const manifest: Manifest = {
    directory: basename(directory),
    repo: "timmattison/zmk-config-sofle",
    commit,
    subject: "fixture commit",
    branch: "main",
    runId: 1,
    runUrl: "https://example.invalid/runs/1",
    builtAt: "2026-01-01T00:00:00Z",
    artifactId: 1,
    files,
    head: commit,
  };
  writeFileSync(join(directory, MANIFEST_FILE), renderManifest(manifest));
}

/** The one file of `Fixture.cornePlain`. Its name is the name that the CI gives to a Corne build. */
const CORNE_PLAIN_FILE = "corne_left nice_view_adapter nice_view-nice_nano@2.0.0__zmk-zmk.uf2";

/** A git repository with three commits and a firmware tree, in a temporary directory. */
interface Fixture {
  /** The real path of the temporary directory that holds everything. */
  readonly base: string;
  /** The real path of the git repository. */
  readonly root: string;
  /** The firmware directory of the repository. */
  readonly firmware: string;
  /** The keymap of the real checkout. Commit c3 holds it. Every commit also holds the local files that it includes. */
  readonly keymap: string;
  /** The keymap with `Old` in front of each layer name. Commits c1 and c2 hold it. */
  readonly oldKeymap: string;
  /** The full hashes of the three commits. */
  readonly c1: string;
  readonly c2: string;
  readonly c3: string;
  /** The firmware directories that hold a manifest, for c1, c2, and c3. */
  readonly builds: { readonly c1: string; readonly c2: string; readonly c3: string };
  /** The keymap of the real checkout for the Corne. Commit c3 holds it. */
  readonly corneKeymap: string;
  /** The Corne keymap with `Old` in front of each layer name. Commits c1 and c2 hold it. */
  readonly oldCorneKeymap: string;
  /** The Corne firmware directories that hold a manifest, for c1, c2, and c3. */
  readonly corneBuilds: { readonly c1: string; readonly c2: string; readonly c3: string };
  /** `<c1 short>-vendor`, a directory with no manifest. */
  readonly vendor: string;
  /** `<c3 short>`, a directory with no manifest. */
  readonly plain: string;
  /** `firmware/corne/<c3 short>`, a Corne directory with no manifest. */
  readonly cornePlain: string;
}

/** Read a file of the real checkout, for `keymapSources`. Null when it is no file. */
function readRealFile(path: string): string | null {
  const file = join(repoRoot(), path);
  return existsSync(file) && statSync(file).isFile() ? readFileSync(file, "utf8") : null;
}

/** Run git in the fixture repository and give back its output without the final newline. */
function fixtureGit(root: string, args: readonly string[]): string {
  return runChild("git", args, { cwd: root }).stdout.trim();
}

/** Commit the staged files of the fixture repository and give back the new hash. */
function fixtureCommit(root: string, message: string): string {
  fixtureGit(root, [...FIXTURE_COMMIT_FLAGS, "commit", "-q", "-m", message]);
  return fixtureGit(root, ["rev-parse", "HEAD"]);
}

/**
 * Build the fixture of the self-test.
 *
 * Commit c1 holds `K_old`, `README.md`, and the two conf files of the halves. They
 * name no central half, thus the left half is central (the ZMK default). Commit c2
 * changes `README.md`, so its keymap blob equals the blob of c1, and the left half
 * is central there too. Commit c1 also holds each local file that the real keymap
 * includes, so the parse of `K` and `K_old` resolves them. Commit c3 holds `K`, the keymap of the real checkout. It
 * sets the right half central, like commit b2122d6 of the real history. Every git
 * call goes through `runChild`, so no `GIT_` key reaches it.
 *
 * @returns The fixture. Pass it to `dropFixture` when the test ends.
 * @throws Error When `git init` does not make the repository that the fixture
 *   needs, or when `K_old` equals `K`.
 */
function makeFixture(): Fixture {
  const base = realpathSync(mkdtempSync(join(tmpdir(), scratchName("keymap-image-test") + "-")));
  try {
    const keymap = readFileSync(join(repoRoot(), SOFLE_KEYMAP_PATH), "utf8");
    const oldKeymap = keymap.replaceAll('display-name = "', 'display-name = "Old');
    assert.notEqual(oldKeymap, keymap, "K_old must differ from K");
    const corneKeymap = readFileSync(join(repoRoot(), CORNE_KEYMAP_PATH), "utf8");
    const oldCorneKeymap = corneKeymap.replaceAll('display-name = "', 'display-name = "Old');
    assert.notEqual(oldCorneKeymap, corneKeymap, "the old Corne keymap must differ from the Corne keymap");
    const corneConf = readFileSync(join(repoRoot(), CORNE_CONF_PATH), "utf8");

    const root = join(base, "root");
    mkdirSync(join(root, "config"), { recursive: true });
    fixtureGit(root, ["init", "-q", "-b", "main"]);
    assert.equal(
      realpathSync(fixtureGit(root, ["rev-parse", "--show-toplevel"])),
      realpathSync(root),
      "git must work in the fixture, and not in a different repository",
    );

    const includes = new Set<string>();
    for (const [keyboard, keymapPath] of [
      [SOFLE, SOFLE_KEYMAP_PATH],
      [CORNE, CORNE_KEYMAP_PATH],
    ] as const) {
      for (const [path, text] of keymapSources(keyboard, readRealFile)) {
        if (text === null || path === keymapPath) continue;
        mkdirSync(dirname(join(root, path)), { recursive: true });
        writeFileSync(join(root, path), text);
        includes.add(path);
      }
    }
    writeFileSync(join(root, SOFLE_KEYMAP_PATH), oldKeymap);
    writeFileSync(join(root, CORNE_KEYMAP_PATH), oldCorneKeymap);
    writeFileSync(join(root, CORNE_CONF_PATH), corneConf);
    writeFileSync(join(root, "README.md"), "one");
    writeFileSync(join(root, LEFT_CONF), OLD_LEFT_CONF);
    writeFileSync(join(root, RIGHT_CONF), OLD_RIGHT_CONF);
    fixtureGit(root, [
      "add",
      SOFLE_KEYMAP_PATH,
      CORNE_KEYMAP_PATH,
      CORNE_CONF_PATH,
      "README.md",
      LEFT_CONF,
      RIGHT_CONF,
      ...includes,
    ]);
    const c1 = fixtureCommit(root, "c1");
    writeFileSync(join(root, "README.md"), "two");
    fixtureGit(root, ["add", "README.md"]);
    const c2 = fixtureCommit(root, "c2");
    writeFileSync(join(root, SOFLE_KEYMAP_PATH), keymap);
    writeFileSync(join(root, CORNE_KEYMAP_PATH), corneKeymap);
    writeFileSync(join(root, LEFT_CONF), `${OLD_LEFT_CONF}${CENTRAL_SYMBOL}=n\n`);
    writeFileSync(join(root, RIGHT_CONF), `${OLD_RIGHT_CONF}${CENTRAL_SYMBOL}=y\n`);
    fixtureGit(root, ["add", SOFLE_KEYMAP_PATH, CORNE_KEYMAP_PATH, LEFT_CONF, RIGHT_CONF]);
    const c3 = fixtureCommit(root, "c3");

    const firmware = join(root, TEST_FIRMWARE_DIR);
    const builds = {
      c1: join(firmware, `2026-01-01-${shortSha(c1)}`),
      c2: join(firmware, `2026-01-02-${shortSha(c2)}`),
      c3: join(firmware, `2026-01-03-${shortSha(c3)}`),
    };
    writeBuild(builds.c1, c1, SOFLE, { sofle_left: "left 1", sofle_right: "right 1", settings_reset: "reset" });
    writeBuild(builds.c2, c2, SOFLE, { sofle_left: "left 1", sofle_right: "right 2", settings_reset: "reset" });
    writeBuild(builds.c3, c3, SOFLE, { sofle_left: "left 3", sofle_right: "right 3", settings_reset: "reset" });
    symlinkSync(basename(builds.c3), join(firmware, LATEST_LINK));

    const corneFirmware = join(root, TEST_CORNE_FIRMWARE_DIR);
    const corneBuilds = {
      c1: join(corneFirmware, `2026-01-01-${shortSha(c1)}`),
      c2: join(corneFirmware, `2026-01-02-${shortSha(c2)}`),
      c3: join(corneFirmware, `2026-01-03-${shortSha(c3)}`),
    };
    const corneOld = { corne_left: "corne left 1", corne_right: "corne right", settings_reset: "reset" } as const;
    writeBuild(corneBuilds.c1, c1, CORNE, corneOld);
    writeBuild(corneBuilds.c2, c2, CORNE, corneOld);
    writeBuild(corneBuilds.c3, c3, CORNE, { ...corneOld, corne_left: "corne left 3" });
    symlinkSync(basename(corneBuilds.c3), join(corneFirmware, LATEST_LINK));

    const vendor = join(firmware, `${shortSha(c1)}-vendor`);
    mkdirSync(vendor);
    writeFileSync(join(vendor, "sofle_right-nice_nano_v2-zmk.uf2"), "vendor right");
    const plain = join(firmware, shortSha(c3));
    mkdirSync(plain);
    writeFileSync(join(plain, "sofle_right-nice_nano_v2-zmk.uf2"), "old right");

    const cornePlain = join(corneFirmware, shortSha(c3));
    mkdirSync(cornePlain);
    writeFileSync(join(cornePlain, CORNE_PLAIN_FILE), "old corne left");

    return {
      base,
      root,
      firmware,
      keymap,
      oldKeymap,
      c1,
      c2,
      c3,
      builds,
      corneKeymap,
      oldCorneKeymap,
      corneBuilds,
      vendor,
      plain,
      cornePlain,
    };
  } catch (error) {
    rmSync(base, { recursive: true, force: true });
    throw error;
  }
}

/**
 * Remove the temporary directory of a fixture.
 *
 * @param fixture The fixture from `makeFixture`.
 */
function dropFixture(fixture: Fixture): void {
  rmSync(fixture.base, { recursive: true, force: true });
}

/**
 * Make an empty directory outside the repository of the fixture.
 *
 * Each test case that changes a file works in a directory of its own. The cases
 * then stay independent of each other.
 *
 * @param fixture The fixture.
 * @param name The name of the directory. It must be new.
 * @returns The path of the directory.
 */
function outsideDir(fixture: Fixture, name: string): string {
  const directory = join(fixture.base, "outside", name);
  mkdirSync(directory, { recursive: true });
  return directory;
}


/**
 * Run a function that must throw a plain `Error`, which is exit code 2.
 *
 * @param run The function to run.
 * @param pattern The text that the message of the error must match.
 * @returns The error.
 */
function plainError(run: () => unknown, pattern: RegExp): Error {
  const error = thrown(run);
  assert.ok(!(error instanceof NoKeymap), `expected a plain Error, but got NoKeymap: ${error.message}`);
  assert.match(error.message, pattern);
  return error;
}

/**
 * Run a function and give back the error that it throws.
 *
 * @param run The function to run.
 * @returns The error.
 * @throws AssertionError When the function throws nothing.
 */
function thrown(run: () => unknown): Error {
  try {
    run();
  } catch (error) {
    assert.ok(error instanceof Error, `a non-Error value was thrown: ${String(error)}`);
    return error;
  }
  return assert.fail("expected an error, but none came");
}

/** Test `parseArgs`, one assertion for each rule of the command line. */
function testParseArgs(): void {
  const showLatest: Command = { kind: "show", target: { kind: "latest", keyboard: "sofle" }, layers: [], out: null };
  assert.deepEqual(parseArgs([]), showLatest);
  assert.deepEqual(parseArgs([SELF_TEST_OPTION]), { kind: "self-test" });
  assert.deepEqual(parseArgs([COMMIT_OPTION, "6ff5669"]), {
    kind: "show",
    target: { kind: "commit", rev: "6ff5669", keyboard: "sofle" },
    layers: [],
    out: null,
  });
  assert.deepEqual(parseArgs(["~/Downloads/sofle_right.uf2"]), {
    kind: "show",
    target: { kind: "path", path: "~/Downloads/sofle_right.uf2" },
    layers: [],
    out: null,
  });
  assert.deepEqual(parseArgs([OUT_OPTION, "keymap.png"]), { ...showLatest, out: "keymap.png" });
  assert.deepEqual(parseArgs([LAYER_OPTION, "NavNum"]), { ...showLatest, layers: ["NavNum"] });
  assert.deepEqual(parseArgs([LAYER_OPTION, "NavNum", LAYER_OPTION, "Base"]), {
    ...showLatest,
    layers: ["NavNum", "Base"],
  });
  assert.deepEqual(parseArgs(["firmware/x", LAYER_OPTION, "A", OUT_OPTION, "o.png"]), {
    kind: "show",
    target: { kind: "path", path: "firmware/x" },
    layers: ["A"],
    out: "o.png",
  });

  // --self-test must stand alone.
  plainError(() => parseArgs([SELF_TEST_OPTION, LAYER_OPTION, "Base"]), /--self-test/);
  plainError(() => parseArgs(["firmware/x", SELF_TEST_OPTION]), /--self-test/);

  // --commit and --out stand once.
  plainError(() => parseArgs([COMMIT_OPTION, "a", COMMIT_OPTION, "b"]), /--commit/);
  plainError(() => parseArgs([OUT_OPTION, "a.png", OUT_OPTION, "b.png"]), /--out/);

  // A value that is missing, empty, or starts with a dash is an error that names the option.
  for (const option of [COMMIT_OPTION, LAYER_OPTION, OUT_OPTION]) {
    plainError(() => parseArgs([option]), new RegExp(option));
    plainError(() => parseArgs([option, ""]), new RegExp(option));
    plainError(() => parseArgs([option, "-x"]), new RegExp(option));
    plainError(() => parseArgs([option, OUT_OPTION]), new RegExp(option));
  }

  // One path at most, and not with --commit.
  plainError(() => parseArgs(["a", "b"]), /one path/);
  plainError(() => parseArgs(["a", COMMIT_OPTION, "b"]), /--commit/);
  plainError(() => parseArgs([COMMIT_OPTION, "b", "a"]), /--commit/);
  plainError(() => parseArgs([""]), /empty/);

  // An unknown option is an error that names it.
  plainError(() => parseArgs(["--frobnicate"]), /--frobnicate/);
  plainError(() => parseArgs(["-x"]), /-x/);

  // The keyboard word, corne or sofle, stands at any place. The Sofle is the default.
  const latestOf = (keyboard: string, layers: string[] = []): Command => ({
    kind: "show",
    target: { kind: "latest", keyboard } as Target,
    layers,
    out: null,
  });
  const commitOf = (keyboard: string): Command => ({
    kind: "show",
    target: { kind: "commit", rev: "f1773d9", keyboard } as Target,
    layers: [],
    out: null,
  });
  assert.deepEqual(parseArgs([]), latestOf("sofle"));
  assert.deepEqual(parseArgs(["corne"]), latestOf("corne"));
  assert.deepEqual(parseArgs(["sofle"]), latestOf("sofle"));
  assert.deepEqual(parseArgs(["corne", COMMIT_OPTION, "f1773d9"]), commitOf("corne"));
  assert.deepEqual(parseArgs([COMMIT_OPTION, "f1773d9", "corne"]), commitOf("corne"));
  assert.deepEqual(parseArgs(["corne", LAYER_OPTION, "Symbols"]), latestOf("corne", ["Symbols"]));
  assert.deepEqual(parseArgs(["./corne"]), {
    kind: "show",
    target: { kind: "path", path: "./corne" },
    layers: [],
    out: null,
  });
  // The word stands once, and not with a path.
  plainError(() => parseArgs(["corne", "sofle"]), /twice/);
  plainError(() => parseArgs(["corne", "corne"]), /twice/);
  plainError(() => parseArgs(["corne", "firmware/x"]), /names its own keyboard/);
  plainError(() => parseArgs(["firmware/x", "sofle"]), /names its own keyboard/);
}

/** Test `childEnv` and `runChild`: no `GIT_` key reaches a child. */
function testChildProcesses(): void {
  process.env.GIT_KEYMAP_IMAGE_PROBE = "x";
  try {
    const env = childEnv();
    assert.equal(env.GIT_KEYMAP_IMAGE_PROBE, undefined);
    assert.ok(!Object.keys(env).some((key) => key.startsWith("GIT_")));
    assert.equal(env.PATH, process.env.PATH);

    const seen = runChild("sh", ["-c", 'printf %s "[$GIT_KEYMAP_IMAGE_PROBE]"']);
    assert.equal(seen.stdout, "[]");
  } finally {
    delete process.env.GIT_KEYMAP_IMAGE_PROBE;
  }

  assert.deepEqual(runChild("sh", ["-c", "printf %s out; printf %s err >&2"]), {
    status: 0,
    stdout: "out",
    stderr: "err",
  });
  assert.equal(runChild("cat", [], { input: "from stdin" }).stdout, "from stdin");
  assert.equal(runChild("pwd", [], { cwd: realpathSync(tmpdir()) }).stdout.trim(), realpathSync(tmpdir()));

  plainError(() => runChild("keymap-image-no-such-tool", []), /keymap-image-no-such-tool is not installed/);
  const failed = plainError(() => runChild("sh", ["-c", "echo oops >&2; exit 3"]), /sh/);
  assert.match(failed.message, /oops/);
  assert.match(failed.message, /3/);
  const accepted = runChild("sh", ["-c", "exit 3"], { acceptStatus: true });
  assert.equal(accepted.status, 3);
  assert.equal(runChild("true", [], { inherit: true }).stdout, "");

  // extraEnv adds keys on top of childEnv(). It never passes a GIT_ key.
  assert.match(
    runChild("/usr/bin/env", [], { extraEnv: { KEYMAP_IMAGE_PROBE: "y" } }).stdout,
    /^KEYMAP_IMAGE_PROBE=y$/m,
  );
  process.env.GIT_KEYMAP_IMAGE_PROBE = "x";
  try {
    const output = runChild("/usr/bin/env", [], { extraEnv: { KEYMAP_IMAGE_PROBE: "y" } }).stdout;
    assert.match(output, /^KEYMAP_IMAGE_PROBE=y$/m);
    assert.ok(!output.includes("GIT_KEYMAP_IMAGE_PROBE"));
  } finally {
    delete process.env.GIT_KEYMAP_IMAGE_PROBE;
  }
  plainError(() => runChild("/usr/bin/env", [], { extraEnv: { GIT_DIR: "x" } }), /GIT_DIR/);
}

/** Test `missingTools` against a search path of two temporary directories. */
function testMissingTools(): void {
  const base = mkdtempSync(join(tmpdir(), scratchName("keymap-image-test") + "-"));
  try {
    const first = join(base, "first");
    const second = join(base, "second");
    mkdirSync(first);
    mkdirSync(second);
    writeFileSync(join(first, "uvx"), "#!/bin/sh\n");
    chmodSync(join(first, "uvx"), 0o755);
    writeFileSync(join(first, "ic"), "#!/bin/sh\n");
    chmodSync(join(first, "ic"), 0o644);
    mkdirSync(join(first, "rsvg-convert"));
    const search = `${first}${delimiter}${second}`;

    // A non-executable file and a directory do not count.
    assert.deepEqual(missingTools(search), ["rsvg-convert", "ic"]);

    writeFileSync(join(second, "ic"), "#!/bin/sh\n");
    chmodSync(join(second, "ic"), 0o755);
    writeFileSync(join(second, "rsvg-convert"), "#!/bin/sh\n");
    chmodSync(join(second, "rsvg-convert"), 0o755);
    assert.deepEqual(missingTools(search), []);

    // Empty entries and an empty path hold nothing.
    assert.deepEqual(missingTools(`${delimiter}${delimiter}${second}`), ["uvx"]);
    assert.deepEqual(missingTools(""), ["uvx", "rsvg-convert", "ic"]);
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
}

/** The label of the hold-tap behavior in the fixture include. A raw binding of it is easy to find. */
const FIXTURE_HOLD_TAP = "fixture_ht";

/** The name of a root-level file that the keymap of case W8 includes with `../`. */
const TOP_INCLUDE = "top-hold-tap.dtsi";

/** Like `TOP_INCLUDE`, but the name starts with a dash (case W9). Git reads such a name as an option. */
const DASH_TOP_INCLUDE = `-${TOP_INCLUDE}`;

/** The file name of the local include of the fixture. */
const FIXTURE_INCLUDE = "fixture-hold-tap.dtsi";

/** The text of the fixture include. It holds one hold-tap behavior. */
const FIXTURE_HOLD_TAP_DTSI = `/ {
    behaviors {
        ${FIXTURE_HOLD_TAP}: fixture_hold_tap {
            compatible = "zmk,behavior-hold-tap";
            #binding-cells = <2>;
            tapping-term-ms = <200>;
            bindings = <&kp>, <&kp>;
        };
    };
};
`;

/**
 * The fixture include, with one combo more. keymap-drawer shows a combo, thus
 * its parse differs from the parse of `FIXTURE_HOLD_TAP_DTSI`.
 */
const FIXTURE_HOLD_TAP_COMBO_DTSI = `/ {
    behaviors {
        ${FIXTURE_HOLD_TAP}: fixture_hold_tap {
            compatible = "zmk,behavior-hold-tap";
            #binding-cells = <2>;
            tapping-term-ms = <200>;
            bindings = <&kp>, <&kp>;
        };
    };
    combos {
        compatible = "zmk,combos";
        fixture_combo {
            timeout-ms = <50>;
            key-positions = <0 1>;
            bindings = <&kp ESC>;
        };
    };
};
`;

/** A second file name for the fixture include, as a renamed include. */
const RENAMED_INCLUDE = "renamed-hold-tap.dtsi";

/**
 * Change the first key of a keymap to the hold-tap of the fixture include, and
 * add a local include at the end of the text.
 *
 * @param keymap The text of a keymap. It must hold `keymap {` and a `&kp ` after it.
 * @param include The file name for the `#include "..."` line.
 * @returns The new text.
 * @throws Error When the keymap holds no `keymap {` or no `&kp ` after it.
 */
function holdTapKeymap(keymap: string, include: string): string {
  const start = keymap.indexOf("keymap {");
  assert.ok(start >= 0, "the keymap holds no `keymap {`");
  const key = keymap.indexOf("&kp ", start);
  assert.ok(key >= 0, "the keymap holds no `&kp ` after `keymap {`");
  const changed = `${keymap.slice(0, key)}&${FIXTURE_HOLD_TAP} LCTRL ${keymap.slice(key + "&kp ".length)}`;
  return `${changed}\n#include "${include}"\n`;
}

/**
 * Make a commit that is on no branch, with the tree of c1 and some changed files.
 *
 * The commit uses git plumbing only. Thus it never changes the branch `main`,
 * the index, or the working tree that later tests see.
 *
 * @param f The fixture.
 * @param changes The new text of some files in `config/`, by file name.
 * @param top The text of some files at the root of the tree, by file name. Each
 *   entry adds a file or replaces the file of the same name.
 * @param drop The names of some files in `config/` that the new commit does not hold.
 * @returns The full hash of the new commit.
 */
function sideCommit(
  f: Fixture,
  changes: Readonly<Record<string, string>>,
  top: Readonly<Record<string, string>> = {},
  drop: readonly string[] = [],
): string {
  const entries = new Map<string, string>();
  for (const line of fixtureGit(f.root, ["ls-tree", `${f.c1}:${CONFIG_DIR}`]).split("\n")) {
    entries.set(line.slice(line.indexOf("\t") + 1), line);
  }
  for (const [name, text] of Object.entries(changes)) {
    const blob = runChild("git", ["hash-object", "-w", "--stdin"], { cwd: f.root, input: text }).stdout.trim();
    entries.set(name, `100644 blob ${blob}\t${name}`);
  }
  for (const name of drop) entries.delete(name);
  const configTree = runChild("git", ["mktree"], { cwd: f.root, input: `${[...entries.values()].join("\n")}\n` })
    .stdout.trim();
  const rootEntries = new Map<string, string>();
  for (const line of fixtureGit(f.root, ["ls-tree", f.c1]).split("\n")) {
    const name = line.slice(line.indexOf("\t") + 1);
    rootEntries.set(name, name === CONFIG_DIR ? `040000 tree ${configTree}\t${CONFIG_DIR}` : line);
  }
  for (const [name, text] of Object.entries(top)) {
    const blob = runChild("git", ["hash-object", "-w", "--stdin"], { cwd: f.root, input: text }).stdout.trim();
    rootEntries.set(name, `100644 blob ${blob}\t${name}`);
  }
  const rootTree = runChild("git", ["mktree"], { cwd: f.root, input: `${[...rootEntries.values()].join("\n")}\n` })
    .stdout.trim();
  return fixtureGit(f.root, [...FIXTURE_COMMIT_FLAGS, "commit-tree", rootTree, "-m", "side"]);
}

/** Test `chooseCentralHalf` on hand-made conf texts, and `centralHalfAt` against the fixture. */
function testCentralHalf(f: Fixture): void {
  const commit = "0123456789abcdef0123456789abcdef01234567";
  const refuse = (run: () => unknown, pattern: RegExp): NoKeymap => {
    const error = thrown(run);
    assert.ok(error instanceof NoKeymap, `expected NoKeymap, but got: ${error.message}`);
    assert.match(error.message, pattern);
    return error;
  };

  // No file: the left half is central, the ZMK default of the sofle shield.
  assert.equal(chooseCentralHalf(SOFLE, commit, null, null, null), SOFLE_LEFT);
  assert.equal(chooseCentralHalf(SOFLE, commit, null, OLD_LEFT_CONF, OLD_RIGHT_CONF), SOFLE_LEFT);
  // The right half takes the role from the left half.
  assert.equal(chooseCentralHalf(SOFLE, commit, null, `${CENTRAL_SYMBOL}=n\n`, `${CENTRAL_SYMBOL}=y\n`), SOFLE_RIGHT);
  // The right half alone is not enough. The left half is still central by default.
  const both = refuse(() => chooseCentralHalf(SOFLE, commit, null, null, `${CENTRAL_SYMBOL}=y\n`), /central half/);
  assert.match(both.message, /0123456/);
  // The left half off, and the right half silent: no half is central.
  refuse(() => chooseCentralHalf(SOFLE, commit, null, `${CENTRAL_SYMBOL}=n\n`, null), /central half/);
  // The shared conf sets the symbol: the tool cannot tell the merge order.
  const shared = refuse(
    () => chooseCentralHalf(SOFLE, commit, `${CENTRAL_SYMBOL}=y\n`, `${CENTRAL_SYMBOL}=n\n`, `${CENTRAL_SYMBOL}=y\n`),
    /sofle\.conf/,
  );
  assert.match(shared.message, /0123456/);
  refuse(() => chooseCentralHalf(SOFLE, commit, `# ${CENTRAL_SYMBOL} is not set\n`, null, null), /sofle\.conf/);
  // A shared conf without the symbol does not matter.
  assert.equal(chooseCentralHalf(SOFLE, commit, "CONFIG_X=y\n", null, null), SOFLE_LEFT);
  // "is not set" reads as n.
  assert.equal(
    chooseCentralHalf(SOFLE, commit, null, `# ${CENTRAL_SYMBOL} is not set\n`, `${CENTRAL_SYMBOL}=y\n`),
    SOFLE_RIGHT,
  );
  // The last assignment in a file wins.
  assert.equal(
    chooseCentralHalf(SOFLE, commit, null, `${CENTRAL_SYMBOL}=y\n${CENTRAL_SYMBOL}=n\n`, `${CENTRAL_SYMBOL}=n\n${CENTRAL_SYMBOL}=y\n`),
    SOFLE_RIGHT,
  );
  // Two central halves are an error too.
  refuse(() => chooseCentralHalf(SOFLE, commit, null, `${CENTRAL_SYMBOL}=y\n`, `${CENTRAL_SYMBOL}=y\n`), /central half/);

  // The Corne: the left half is central by default, and the shared conf must not name the symbol.
  assert.equal(chooseCentralHalf(CORNE, commit, null, null, null), "corne_left");
  const corneShared = refuse(() => chooseCentralHalf(CORNE, commit, `${CENTRAL_SYMBOL}=y\n`, null, null), /corne\.conf/);
  assert.match(corneShared.message, /0123456/);
  assert.doesNotMatch(corneShared.message, /sofle/);
  const corneSplit = refuse(
    () => chooseCentralHalf(CORNE, commit, null, `${CENTRAL_SYMBOL}=n\n`, null),
    /central half/,
  );
  assert.doesNotMatch(corneSplit.message, /sofle/);

  // The reader gives the role of each commit of the fixture.
  assert.equal(centralHalfAt(f.root, f.c1, CORNE), "corne_left");
  assert.equal(centralHalfAt(f.root, f.c2, CORNE), "corne_left");
  assert.equal(centralHalfAt(f.root, f.c3, CORNE), "corne_left");
  assert.equal(centralHalfAt(f.root, f.c1, SOFLE), SOFLE_LEFT);
  assert.equal(centralHalfAt(f.root, f.c2, SOFLE), SOFLE_LEFT);
  assert.equal(centralHalfAt(f.root, f.c3, SOFLE), SOFLE_RIGHT);
  // A commit with no conf file at all: the default.
  const bare = fixtureGit(f.root, [
    ...FIXTURE_COMMIT_FLAGS,
    "commit-tree",
    "4b825dc642cb6eb9a060e54bf8d69288fbee4904",
    "-m",
    "bare",
  ]);
  assert.equal(centralHalfAt(f.root, bare, SOFLE), SOFLE_LEFT);
  // A side commit with a shared conf that sets the symbol stops the reader.
  const ambiguous = sideCommit(f, { "sofle.conf": `${CENTRAL_SYMBOL}=y\n` });
  assert.equal(fixtureGit(f.root, ["cat-file", "-e", `${ambiguous}:${SOFLE_SHARED_CONF_PATH}`]), "");
  refuse(() => centralHalfAt(f.root, ambiguous, SOFLE), /sofle\.conf/);
}

/** Test the fixture itself: git works inside it, and the two keymaps differ. */
function testFixture(f: Fixture): void {
  assert.equal(realpathSync(fixtureGit(f.root, ["rev-parse", "--show-toplevel"])), f.root);
  assert.notEqual(f.oldKeymap, f.keymap);
  assert.equal(new Set([f.c1, f.c2, f.c3]).size, 3);
  const blob = (commit: string): string => fixtureGit(f.root, ["rev-parse", `${commit}:${SOFLE_KEYMAP_PATH}`]);
  assert.equal(blob(f.c1), blob(f.c2));
  assert.notEqual(blob(f.c1), blob(f.c3));
}

/** Test `findKeymap` against the fixture, one case for each route and each refusal. */
function testFindKeymap(f: Fixture): void {
  const find = (target: Target, root: string = f.root): Found => findKeymap(target, root);
  const path = (value: string): Target => ({ kind: "path", path: value });
  const manifestOf = (directory: string): string => join(directory, MANIFEST_FILE);
  /** Run a function that must throw `NoKeymap`, which is exit code 1. */
  const noKeymap = (run: () => unknown, pattern: RegExp): NoKeymap => {
    const error = thrown(run);
    assert.ok(error instanceof NoKeymap, `expected NoKeymap, but got: ${error.message}`);
    assert.match(error.message, pattern);
    return error;
  };
  /** Make a copy of a manifest directory outside the root, and change its right file. */
  const tamperedCopy = (name: string): string => {
    const copy = join(outsideDir(f, name), "copy");
    cpSync(f.builds.c1, copy, { recursive: true });
    writeFileSync(join(copy, "sofle_right.uf2"), "other bytes");
    return copy;
  };
  /** Write a .uf2 file with some bytes in a directory of its own. */
  const outsideFile = (name: string, bytes: string): string => {
    const file = join(outsideDir(f, name), "file.uf2");
    writeFileSync(file, bytes);
    return file;
  };

  // 1, 2, 3: the commit route.
  assert.deepEqual(find({ kind: "commit", rev: shortSha(f.c1), keyboard: SOFLE }), {
    commits: [f.c1],
    keyboard: "sofle",
    route: { kind: "commit", rev: shortSha(f.c1) },
  });
  assert.deepEqual(find({ kind: "commit", rev: "HEAD~2", keyboard: SOFLE }).commits, [f.c1]);
  noKeymap(() => find({ kind: "commit", rev: "nosuchrev", keyboard: SOFLE }), /nosuchrev/);

  // 4, 5: latest.
  assert.deepEqual(find({ kind: "latest", keyboard: SOFLE }), {
    commits: [f.c3],
    keyboard: "sofle",
    route: { kind: "manifest", manifest: manifestOf(f.builds.c3) },
  });
  plainError(
    () => find({ kind: "latest", keyboard: SOFLE }, outsideDir(f, "no-latest")),
    /scripts\/get-firmware\.ts sofle/,
  );

  // 5b: the Corne has its own latest link and its own commit route.
  assert.deepEqual(find({ kind: "latest", keyboard: CORNE }), {
    commits: [f.c3],
    keyboard: "corne",
    route: { kind: "manifest", manifest: manifestOf(f.corneBuilds.c3) },
  });
  assert.deepEqual(find({ kind: "commit", rev: shortSha(f.c1), keyboard: CORNE }), {
    commits: [f.c1],
    keyboard: "corne",
    route: { kind: "commit", rev: shortSha(f.c1) },
  });
  plainError(
    () => find({ kind: "latest", keyboard: CORNE }, outsideDir(f, "no-corne-latest")),
    /scripts\/get-firmware\.ts corne/,
  );

  // 6, 7: a directory with a manifest.
  assert.deepEqual(find(path(f.builds.c1)), {
    commits: [f.c1],
    keyboard: "sofle",
    route: { kind: "manifest", manifest: manifestOf(f.builds.c1) },
  });
  noKeymap(() => find(path(tamperedCopy("tampered-directory"))), /does not hold its SHA-256/);

  // 8, 9, 10, 11: a directory with no manifest.
  assert.deepEqual(find(path(f.vendor)), {
    commits: [f.c1],
    keyboard: "sofle",
    route: { kind: "directory name", directory: f.vendor, hash: shortSha(f.c1) },
  });
  assert.deepEqual(find(path(f.plain)), {
    commits: [f.c3],
    keyboard: "sofle",
    route: { kind: "directory name", directory: f.plain, hash: shortSha(f.c3) },
  });
  noKeymap(() => find(path(outsideDir(f, "notahash"))), /--commit/);
  noKeymap(() => find(path(outsideDir(f, "deadbee"))), /deadbee/);

  // 12: the sibling manifest decides, and a path through `latest` shows the real path.
  assert.deepEqual(find(path(join(f.firmware, LATEST_LINK, "sofle_right.uf2"))), {
    commits: [f.c3],
    keyboard: "sofle",
    route: {
      kind: "sha256",
      file: join(f.builds.c3, "sofle_right.uf2"),
      sha256: sha256Hex("right 3"),
      manifests: [manifestOf(f.builds.c3)],
    },
  });

  // 13: the sibling manifest does not hold the SHA-256.
  noKeymap(() => find(path(join(tamperedCopy("tampered-file"), "sofle_right.uf2"))), /does not hold its SHA-256/);

  // 14: a file alone. The scan skips the `latest` link, so the manifest stands once.
  const alone = join(outsideDir(f, "alone"), "sofle_right.uf2");
  copyFileSync(join(f.builds.c3, "sofle_right.uf2"), alone);
  assert.deepEqual(find(path(alone)), {
    commits: [f.c3],
    keyboard: "sofle",
    route: { kind: "sha256", file: alone, sha256: sha256Hex("right 3"), manifests: [manifestOf(f.builds.c3)] },
  });

  // 15: no manifest names the file.
  const nobody = outsideFile("nobody", "nobody");
  const unknown = noKeymap(() => find(path(nobody)), /--commit/);
  assert.match(unknown.message, new RegExp(sha256Hex("nobody")));
  assert.doesNotMatch(unknown.message, /give the directory/);

  // 16: two manifests of two commits, and one keymap blob.
  const left = outsideFile("left-one", "left 1");
  assert.deepEqual(find(path(left)), {
    commits: [f.c1, f.c2],
    keyboard: "sofle",
    route: {
      kind: "sha256",
      file: left,
      sha256: sha256Hex("left 1"),
      manifests: [manifestOf(f.builds.c1), manifestOf(f.builds.c2)],
    },
  });

  // 17: the file settings_reset holds no keymap, even when the bytes match a manifest.
  const reset = noKeymap(() => find(path(outsideFile("reset", "reset"))), /holds no keymap/);
  assert.match(reset.message, /settings_reset/);
  assert.match(reset.message, /--commit/);

  // 18, 19: a path that is no .uf2 file, and a path that does not exist.
  const notes = join(outsideDir(f, "notes"), "notes.txt");
  writeFileSync(notes, "notes");
  plainError(() => find(path(notes)), /\.uf2/);
  const missing = join(f.base, "outside", "missing", "sofle_right.uf2");
  assert.ok(thrown(() => find(path(missing))).message.includes(missing));
  plainError(() => find(path(missing)), /exist/);

  // 20: a manifest names a commit that the repository does not hold.
  const unknownCommit = outsideDir(f, "unknown-commit");
  writeBuild(unknownCommit, "0".repeat(40), SOFLE, { sofle_left: "l", sofle_right: "r", settings_reset: "s" });
  const unknownError = noKeymap(() => find(path(unknownCommit)), /git fetch/);
  assert.ok(unknownError.message.includes(`git fetch origin ${"0".repeat(40)}`), unknownError.message);
  assert.match(unknownError.message, /squash merge/);
  assert.match(unknownError.message, /--commit/);

  // 21: a manifest in the scan that does not parse stops the scan.
  const garbageRoot = outsideDir(f, "garbage-root");
  const garbageManifest = join(garbageRoot, TEST_FIRMWARE_DIR, "x", MANIFEST_FILE);
  mkdirSync(dirname(garbageManifest), { recursive: true });
  writeFileSync(garbageManifest, "garbage");
  noKeymap(() => find(path(outsideFile("garbage-target", "anything")), garbageRoot), new RegExp(garbageManifest));

  // 22: a commit with no keymap.
  const empty = fixtureGit(f.root, [
    ...FIXTURE_COMMIT_FLAGS,
    "commit-tree",
    "4b825dc642cb6eb9a060e54bf8d69288fbee4904",
    "-m",
    "empty",
  ]);
  noKeymap(() => find({ kind: "commit", rev: empty, keyboard: SOFLE }), /config\/sofle\.keymap/);

  // 22b: a commit that holds the keymap of the other keyboard gets a hint with the keyboard word.
  const corneOnly = sideCommit(f, {}, {}, ["sofle.keymap"]);
  const hint = noKeymap(() => find({ kind: "commit", rev: corneOnly, keyboard: SOFLE }), /holds no config\/sofle\.keymap/);
  assert.match(hint.message, /It holds config\/corne\.keymap\. Give the word corne with --commit/);
  const sofleOnly = sideCommit(f, {}, {}, ["corne.keymap"]);
  const reverse = noKeymap(() => find({ kind: "commit", rev: sofleOnly, keyboard: CORNE }), /holds no config\/corne\.keymap/);
  assert.match(reverse.message, /It holds config\/sofle\.keymap\. Give the word sofle with --commit/);
  // A commit that holds neither keymap gets no hint. A commit that holds the keymap gets none either.
  assert.doesNotMatch(
    noKeymap(() => find({ kind: "commit", rev: empty, keyboard: CORNE }), /holds no config\/corne\.keymap/).message,
    /It holds/,
  );
  assert.deepEqual(find({ kind: "commit", rev: corneOnly, keyboard: CORNE }).commits, [corneOnly]);
  // The hint belongs to the commit route. A firmware directory that names the same commit gets none.
  const corneOnlyBuild = outsideDir(f, "corne-only-build");
  writeBuild(corneOnlyBuild, corneOnly, SOFLE, { sofle_left: "l", sofle_right: "r", settings_reset: "s" });
  assert.doesNotMatch(noKeymap(() => find(path(corneOnlyBuild)), /holds no config\/sofle\.keymap/).message, /It holds/);

  // 23: the file of the central half is the only file that proves a keymap.
  assert.deepEqual(find(path(join(f.builds.c1, "sofle_left.uf2"))).commits, [f.c1]);
  const peripheralRight = noKeymap(() => find(path(join(f.builds.c3, "sofle_left.uf2"))), /holds no keymap/);
  assert.match(peripheralRight.message, /sofle_left file of/);
  assert.ok(peripheralRight.message.includes(manifestOf(f.builds.c3)));
  assert.match(peripheralRight.message, new RegExp(shortSha(f.c3)));
  assert.match(peripheralRight.message, /central half is sofle_right/);
  assert.match(peripheralRight.message, /sofle_right\.uf2/);
  assert.match(peripheralRight.message, /--commit/);

  // 24: the right file is the peripheral file at c1, where the left half is central.
  const peripheralLeft = noKeymap(() => find(path(join(f.builds.c1, "sofle_right.uf2"))), /holds no keymap/);
  assert.match(peripheralLeft.message, /sofle_right file of/);
  assert.match(peripheralLeft.message, /central half is sofle_left/);
  assert.match(peripheralLeft.message, /sofle_left\.uf2/);

  // 25: the sibling route refuses settings_reset.
  const siblingReset = noKeymap(() => find(path(join(f.builds.c1, "settings_reset.uf2"))), /holds no keymap/);
  assert.match(siblingReset.message, /settings_reset file of/);

  // 26: the scan refuses a copy of the peripheral file of c3.
  const copiedPeripheral = noKeymap(() => find(path(outsideFile("peripheral-copy", "left 3"))), /holds no keymap/);
  assert.match(copiedPeripheral.message, /central half is sofle_right/);

  // 27: keymaps that differ still stop the scan, now through central files only.
  // Commit c4 holds K with the conf files of c1, thus the left half is central there too.
  const c4 = sideCommit(f, { "sofle.keymap": f.keymap });
  const c4Build = join(f.firmware, `2026-01-04-${shortSha(c4)}`);
  writeBuild(c4Build, c4, SOFLE, { sofle_left: "left 1", sofle_right: "right 4", settings_reset: "reset" });
  try {
    const differ = noKeymap(() => find(path(outsideFile("differ", "left 1"))), /differ/);
    for (const commit of [f.c1, f.c2, c4]) assert.match(differ.message, new RegExp(shortSha(commit)));
    for (const build of [f.builds.c1, f.builds.c2, c4Build]) assert.ok(differ.message.includes(manifestOf(build)));
    assert.ok(!differ.message.includes(manifestOf(f.builds.c3)));
    assert.match(differ.message, /--commit/);
  } finally {
    rmSync(c4Build, { recursive: true, force: true });
  }

  // 28: a file in a directory with no manifest, and a name that starts with a hash.
  // The message tells the person to give the directory. It keeps the hint for --commit.
  for (const [directory, commit] of [
    [f.plain, f.c3],
    [f.vendor, f.c1],
  ] as const) {
    const named = noKeymap(() => find(path(join(directory, "sofle_right-nice_nano_v2-zmk.uf2"))), /--commit/);
    assert.ok(named.message.includes(`give the directory ${directory}`), named.message);
    assert.match(named.message, new RegExp(shortSha(commit)));
  }

  // 29: a directory name that starts with hex digits that git does not know gets no directory hint.
  const dated = join(outsideDir(f, "date-named"), "20261009-downloads");
  mkdirSync(dated, { recursive: true });
  const datedFile = join(dated, "file.uf2");
  writeFileSync(datedFile, "date-named");
  const datedError = noKeymap(() => find(path(datedFile)), /--commit/);
  assert.ok(!datedError.message.includes("give the directory"), datedError.message);

  // 30: a file that matches more than one build names the central file of each build.
  const resetCopy = noKeymap(() => find(path(outsideFile("reset-all", "reset"))), /holds no keymap/);
  for (const build of [f.builds.c1, f.builds.c2, f.builds.c3]) {
    assert.ok(resetCopy.message.includes(manifestOf(build)), resetCopy.message);
  }
  assert.ok(resetCopy.message.includes(join(f.builds.c1, "sofle_left.uf2")), resetCopy.message);
  assert.ok(resetCopy.message.includes(join(f.builds.c2, "sofle_left.uf2")), resetCopy.message);
  assert.ok(resetCopy.message.includes(join(f.builds.c3, "sofle_right.uf2")), resetCopy.message);
  assert.match(resetCopy.message, /central half is sofle_right/);
  assert.match(resetCopy.message, /--commit/);

  // 31: the sibling route refuses settings_reset beside a manifest of a missing commit.
  // The script needs no commit to know that the file holds no keymap.
  const missingReset = noKeymap(() => find(path(join(unknownCommit, "settings_reset.uf2"))), /holds no keymap/);
  assert.match(missingReset.message, /settings_reset file of/);
  assert.match(missingReset.message, /does not hold 0000000/);

  // 32: a build whose commit the repository does not hold stays in the refusal of settings_reset.
  const missing9 = "9".repeat(40);
  const missing9Build = join(f.firmware, "2026-01-09-9999999");
  writeBuild(missing9Build, missing9, SOFLE, { sofle_left: "left 9", sofle_right: "right 9", settings_reset: "reset" });
  try {
    const resetMissing = noKeymap(() => find(path(outsideFile("reset-missing", "reset"))), /holds no keymap/);
    for (const build of [f.builds.c1, f.builds.c2, f.builds.c3, missing9Build]) {
      assert.ok(resetMissing.message.includes(manifestOf(build)), resetMissing.message);
    }
    assert.ok(resetMissing.message.includes(join(f.builds.c1, "sofle_left.uf2")), resetMissing.message);
    assert.match(resetMissing.message, /does not hold 9999999/);
  } finally {
    rmSync(missing9Build, { recursive: true, force: true });
  }

  // 33: a half file that only missing builds match gets one refusal that names every missing commit.
  const missing8 = "8".repeat(40);
  const missing8Build = join(f.firmware, "2026-01-08-8888888");
  const missing89Build = join(f.firmware, "2026-01-09-9999999");
  writeBuild(missing8Build, missing8, SOFLE, { sofle_left: "left 89", sofle_right: "right 8", settings_reset: "reset" });
  writeBuild(missing89Build, missing9, SOFLE, { sofle_left: "left 89", sofle_right: "right 9", settings_reset: "reset" });
  try {
    const missingBoth = noKeymap(() => find(path(outsideFile("missing-both", "left 89"))), /--commit/);
    assert.ok(missingBoth.message.includes(missing8), missingBoth.message);
    assert.ok(missingBoth.message.includes(missing9), missingBoth.message);
    assert.ok(missingBoth.message.includes(`git fetch origin ${missing8} ${missing9}`), missingBoth.message);
    assert.match(missingBoth.message, /squash merge/);
  } finally {
    rmSync(missing8Build, { recursive: true, force: true });
    rmSync(missing89Build, { recursive: true, force: true });
  }

  /** Make two builds of two commits. They share the left bytes, and their right bytes differ. */
  const twinBuilds = (commits: readonly [string, string], left: string): string[] => {
    const builds = commits.map((commit, index) => join(f.firmware, `2026-01-0${5 + index}-${shortSha(commit)}`));
    builds.forEach((build, index) => {
      writeBuild(build, commits[index], SOFLE, { sofle_left: left, sofle_right: `right ${left} ${index}`, settings_reset: "reset" });
    });
    return builds;
  };
  const shorterTerm = FIXTURE_HOLD_TAP_DTSI.replace("<200>", "<150>");
  assert.notEqual(shorterTerm, FIXTURE_HOLD_TAP_DTSI);

  // 34: two commits with one keymap blob and includes that differ only in the
  // tapping term. The image shows no tapping term, thus keymap-drawer parses the
  // same keymap, and the scan accepts both commits.
  const htKeymap = holdTapKeymap(f.keymap, FIXTURE_INCLUDE);
  const htA = sideCommit(f, { "sofle.keymap": htKeymap, [FIXTURE_INCLUDE]: FIXTURE_HOLD_TAP_DTSI });
  const htB = sideCommit(f, { "sofle.keymap": htKeymap, [FIXTURE_INCLUDE]: shorterTerm });
  const htBuilds = twinBuilds([htA, htB], "left ht");
  try {
    assert.deepEqual(find(path(outsideFile("ht-same", "left ht"))).commits, [htA, htB]);
  } finally {
    for (const build of htBuilds) rmSync(build, { recursive: true, force: true });
  }

  // 35: the walk follows a nested include. The inner file differs, the outer
  // file does not. The inner file of B adds a combo, thus the parses differ, and
  // the scan refuses.
  const nestedKeymap = holdTapKeymap(f.keymap, "outer.dtsi");
  const nestedA = sideCommit(f, {
    "sofle.keymap": nestedKeymap,
    "outer.dtsi": '#include "inner.dtsi"\n',
    "inner.dtsi": FIXTURE_HOLD_TAP_DTSI,
  });
  const nestedB = sideCommit(f, {
    "sofle.keymap": nestedKeymap,
    "outer.dtsi": '#include "inner.dtsi"\n',
    "inner.dtsi": FIXTURE_HOLD_TAP_COMBO_DTSI,
  });
  const nestedBuilds = twinBuilds([nestedA, nestedB], "left nested");
  try {
    const nestedDiffer = noKeymap(() => find(path(outsideFile("nested-differ", "left nested"))), /differ/);
    for (const commit of [nestedA, nestedB]) assert.match(nestedDiffer.message, new RegExp(shortSha(commit)));
  } finally {
    for (const build of nestedBuilds) rmSync(build, { recursive: true, force: true });
  }

  // 36: a conf file that differs is no reason to refuse. The proof compares the keymap and its includes only.
  const confKeymap = holdTapKeymap(f.keymap, FIXTURE_INCLUDE);
  const confA = sideCommit(f, { "sofle.keymap": confKeymap, [FIXTURE_INCLUDE]: FIXTURE_HOLD_TAP_DTSI });
  const confB = sideCommit(f, {
    "sofle.keymap": confKeymap,
    [FIXTURE_INCLUDE]: FIXTURE_HOLD_TAP_DTSI,
    "sofle.conf": "CONFIG_ZMK_SLEEP=y\n",
  });
  const confBuilds = twinBuilds([confA, confB], "left conf");
  try {
    assert.deepEqual(find(path(outsideFile("conf-differ", "left conf"))).commits, [confA, confB]);
  } finally {
    for (const build of confBuilds) rmSync(build, { recursive: true, force: true });
  }

  // 37: two commits whose keymaps include one hold-tap under two file names, as
  // beb32b9 and 16eebbf did on the Corne. The text of the keymaps differs, the parse does not.
  const renamedA = sideCommit(f, {
    "sofle.keymap": holdTapKeymap(f.keymap, FIXTURE_INCLUDE),
    [FIXTURE_INCLUDE]: FIXTURE_HOLD_TAP_DTSI,
  });
  const renamedB = sideCommit(f, {
    "sofle.keymap": holdTapKeymap(f.keymap, RENAMED_INCLUDE),
    [RENAMED_INCLUDE]: FIXTURE_HOLD_TAP_DTSI,
  });
  const renamedBuilds = twinBuilds([renamedA, renamedB], "left renamed");
  try {
    assert.deepEqual(find(path(outsideFile("renamed-same", "left renamed"))).commits, [renamedA, renamedB]);
  } finally {
    for (const build of renamedBuilds) rmSync(build, { recursive: true, force: true });
  }
}

/** Test `keyboardOfPath` alone. It reads no file, so the paths here need not exist. */
function testKeyboardOfPath(): void {
  const zmkCorne = "corne_right nice_view_adapter nice_view-nice_nano@2.0.0__zmk-zmk.uf2";
  // Rule A reads only the part below the root of the checkout. A path outside the root keeps all of its parts.
  const below = "/h/firmware/corne/keyboards";
  assert.equal(keyboardOfPath(`${below}/firmware/sofle/latest`, false, below), "sofle");
  assert.equal(keyboardOfPath(`${below}/firmware/sofle/b/x.uf2`, true, below), "sofle");
  assert.equal(keyboardOfPath(`${below}/config`, false, below), DEFAULT_KEYBOARD);
  assert.equal(keyboardOfPath(below, false, below), DEFAULT_KEYBOARD, "the root itself names nothing");
  assert.equal(keyboardOfPath("/d/firmware/corne/x/corne_left.uf2", true, "/h/r"), "corne");
  assert.equal(keyboardOfPath("/h/r2/firmware/corne/x", false, "/h/r"), "corne", "a sibling with the same prefix is outside");
  const outside = thrown(() => keyboardOfPath("/d/firmware/corne/firmware/sofle/b", false, "/h/r"));
  assert.ok(outside instanceof NoKeymap, "expected NoKeymap for a path outside the root");
  assert.match(outside.message, /names more than one keyboard: corne and sofle/);
  // Rule A: a `firmware/<keyboard>` pair names the keyboard, for a file and for a directory.
  assert.equal(keyboardOfPath("/r/firmware/corne/2026-01-01-abc", false, "/r"), "corne");
  assert.equal(keyboardOfPath("/r/firmware/sofle/2026-01-01-abc/x.uf2", true, "/r"), "sofle");
  assert.equal(keyboardOfPath("/r/firmware/corne", false, "/r"), "corne");
  // Rule B: a file name that starts with `<keyboard>_left` or `<keyboard>_right`.
  assert.equal(keyboardOfPath("/t/corne_left.uf2", true, "/t"), "corne");
  assert.equal(keyboardOfPath(`/t/${zmkCorne}`, true, "/t"), "corne");
  assert.equal(keyboardOfPath("/t/sofle_right-nice_nano_v2-zmk.uf2", true, "/t"), "sofle");
  assert.equal(keyboardOfPath("/t/sofle_left.uf2", true, "/t"), "sofle");
  // Names that tell nothing give the default keyboard.
  assert.equal(keyboardOfPath("/t/settings_reset.uf2", true, "/t"), DEFAULT_KEYBOARD);
  assert.equal(keyboardOfPath("/t/file.uf2", true, "/t"), DEFAULT_KEYBOARD);
  assert.equal(keyboardOfPath("/t/corne_left", false, "/t"), DEFAULT_KEYBOARD, "a directory never names a keyboard by its name");
  assert.equal(keyboardOfPath("/t/firmwares/corne", false, "/t"), DEFAULT_KEYBOARD);
  assert.equal(keyboardOfPath("/t/firmware/cornea", false, "/t"), DEFAULT_KEYBOARD);
  assert.equal(keyboardOfPath("/t/firmware", false, "/t"), DEFAULT_KEYBOARD);
  // A conflict throws NoKeymap, and the message names the keyboards in the order of KEYBOARDS.
  for (const [path, isFile] of [
    ["/t/firmware/sofle/b/corne_left.uf2", true],
    ["/t/firmware/corne/firmware/sofle/b", false],
    ["/t/firmware/sofle/firmware/corne", false],
  ] as const) {
    const error = thrown(() => keyboardOfPath(path, isFile, "/t"));
    assert.ok(error instanceof NoKeymap, `expected NoKeymap for ${path}`);
    assert.match(error.message, /names more than one keyboard: corne and sofle\. The script cannot tell/);
    assert.match(error.message, /A path names its keyboard/);
  }
  // The same keyboard from two rules is no conflict.
  assert.equal(keyboardOfPath("/t/firmware/corne/b/corne_left.uf2", true, "/t"), "corne");
  assert.equal(keyboardOfPath("/t/firmware/corne/firmware/corne", false, "/t"), "corne");
}

/** Test that a path names its keyboard, through `firmware/<keyboard>/` or its file name. */
function testFindCorneKeymap(f: Fixture): void {
  const find = (target: Target, root: string = f.root): Found => findKeymap(target, root);
  const path = (value: string): Target => ({ kind: "path", path: value });
  const manifestOf = (directory: string): string => join(directory, MANIFEST_FILE);
  /** Run a function that must throw `NoKeymap`, which is exit code 1. */
  const noKeymap = (run: () => unknown, pattern: RegExp): NoKeymap => {
    const error = thrown(run);
    assert.ok(error instanceof NoKeymap, `expected NoKeymap, but got: ${error.message}`);
    assert.match(error.message, pattern);
    return error;
  };
  /** Write a file with some bytes in a directory of its own, outside the root. */
  const outsideFile = (directory: string, name: string, bytes: string): string => {
    const file = join(outsideDir(f, directory), name);
    writeFileSync(file, bytes);
    return file;
  };
  const corneLatest = join(f.root, TEST_CORNE_FIRMWARE_DIR, LATEST_LINK);

  // A Corne directory with a manifest, and the link to it.
  assert.deepEqual(find(path(f.corneBuilds.c1)), {
    commits: [f.c1],
    keyboard: "corne",
    route: { kind: "manifest", manifest: manifestOf(f.corneBuilds.c1) },
  });
  assert.deepEqual(find(path(corneLatest)), {
    commits: [f.c3],
    keyboard: "corne",
    route: { kind: "manifest", manifest: manifestOf(f.corneBuilds.c3) },
  });

  // A Corne file beside its manifest.
  assert.deepEqual(find(path(join(corneLatest, "corne_left.uf2"))), {
    commits: [f.c3],
    keyboard: "corne",
    route: {
      kind: "sha256",
      file: join(f.corneBuilds.c3, "corne_left.uf2"),
      sha256: sha256Hex("corne left 3"),
      manifests: [manifestOf(f.corneBuilds.c3)],
    },
  });
  const peripheral = noKeymap(() => find(path(join(corneLatest, "corne_right.uf2"))), /corne_right/);
  assert.match(peripheral.message, /the central half is corne_left/);
  noKeymap(() => find(path(join(corneLatest, "settings_reset.uf2"))), /the central half is corne_left/);

  // A Corne file alone. The file name names the keyboard.
  const lone = outsideFile("corne-lone-3", "corne_left.uf2", "corne left 3");
  assert.deepEqual(find(path(lone)), {
    commits: [f.c3],
    keyboard: "corne",
    route: { kind: "sha256", file: lone, sha256: sha256Hex("corne left 3"), manifests: [manifestOf(f.corneBuilds.c3)] },
  });
  const loneOld = outsideFile("corne-lone-1", "corne_left.uf2", "corne left 1");
  assert.deepEqual(find(path(loneOld)), {
    commits: [f.c1, f.c2],
    keyboard: "corne",
    route: {
      kind: "sha256",
      file: loneOld,
      sha256: sha256Hex("corne left 1"),
      manifests: [manifestOf(f.corneBuilds.c1), manifestOf(f.corneBuilds.c2)],
    },
  });
  const nobody = noKeymap(() => find(path(outsideFile("corne-nobody", "corne_left.uf2", "nobody corne"))), /firmware\/corne/);
  assert.match(nobody.message, new RegExp(sha256Hex("nobody corne")));

  // A Corne directory whose file the manifest does not hold.
  const tampered = join(outsideDir(f, "corne-tampered"), "copy");
  cpSync(f.corneBuilds.c3, tampered, { recursive: true });
  writeFileSync(join(tampered, "corne_left.uf2"), "other corne bytes");
  noKeymap(() => find(path(join(tampered, "corne_left.uf2"))), /stands beside/);

  // A Corne directory with no manifest. Its name starts with a commit hash.
  assert.deepEqual(find(path(f.cornePlain)), {
    commits: [f.c3],
    keyboard: "corne",
    route: { kind: "directory name", directory: f.cornePlain, hash: shortSha(f.c3) },
  });

  // Two rules name two keyboards.
  const conflict = join(outsideDir(f, "firmware/sofle/b"), "corne_left.uf2");
  writeFileSync(conflict, "corne left 3");
  noKeymap(() => find(path(conflict)), /names more than one keyboard: corne and sofle/);

  // A Corne manifest in a path with no keyboard. The manifest names files that the Sofle has not.
  const wrong = join(outsideDir(f, "corne-no-keyboard"), "copy");
  cpSync(f.corneBuilds.c1, wrong, { recursive: true });
  const wrongDirectory = noKeymap(() => find(path(wrong)), /corne_left\.uf2, which is no file of the sofle/);
  assert.match(wrongDirectory.message, /A path names its keyboard/);
  const wrongFile = noKeymap(() => find(path(join(wrong, "settings_reset.uf2"))), /which is no file of the sofle/);
  assert.match(wrongFile.message, /A path names its keyboard/);

  // A path with no keyboard still gives the Sofle.
  assert.equal(find(path(outsideFile("plain-sofle", "file.uf2", "right 3"))).keyboard, "sofle");
  const sofleCopy = join(outsideDir(f, "sofle-copy"), "copy");
  cpSync(f.builds.c3, sofleCopy, { recursive: true });
  assert.equal(find(path(sofleCopy)).keyboard, "sofle");
}

/** Test `shown` and `describe` against the fixture. */
function testDescribe(f: Fixture): void {
  assert.equal(shown(join(f.builds.c1, MANIFEST_FILE), f.root), `firmware/sofle/2026-01-01-${shortSha(f.c1)}/MANIFEST.md`);
  const outside = join(outsideDir(f, "shown"), "a.uf2");
  assert.equal(shown(outside, f.root), outside);
  assert.equal(shown(f.root, f.root), f.root);

  const subjects = new Map([
    [f.c1, "first subject"],
    [f.c2, "second subject"],
    [f.c3, "third subject"],
  ]);

  // The route is a commit.
  assert.deepEqual(describe(findKeymap({ kind: "commit", rev: shortSha(f.c1), keyboard: SOFLE }, f.root), f.root, subjects), [
    `keymap  config/sofle.keymap`,
    `commit  ${shortSha(f.c1)}  first subject`,
    `route   --commit ${shortSha(f.c1)}`,
  ]);

  // The route is a manifest.
  assert.deepEqual(describe(findKeymap({ kind: "latest", keyboard: SOFLE }, f.root), f.root, subjects), [
    `keymap  config/sofle.keymap`,
    `commit  ${shortSha(f.c3)}  third subject`,
    `route   manifest firmware/sofle/2026-01-03-${shortSha(f.c3)}/MANIFEST.md`,
  ]);

  // The route is a SHA-256 with two commits.
  const left = join(outsideDir(f, "describe-left"), "sofle_left.uf2");
  writeFileSync(left, "left 1");
  assert.deepEqual(describe(findKeymap({ kind: "path", path: left }, f.root), f.root, subjects), [
    `keymap  config/sofle.keymap`,
    `commit  ${shortSha(f.c1)}  first subject`,
    `commit  ${shortSha(f.c2)}  second subject`,
    "note    these commits give the same image of config/sofle.keymap",
    `route   SHA-256 ${sha256Hex("left 1")} of ${left}, in firmware/sofle/2026-01-01-${shortSha(f.c1)}/MANIFEST.md, ` +
      `firmware/sofle/2026-01-02-${shortSha(f.c2)}/MANIFEST.md`,
  ]);

  // The route is a directory name.
  assert.deepEqual(describe(findKeymap({ kind: "path", path: f.vendor }, f.root), f.root, subjects), [
    `keymap  config/sofle.keymap`,
    `commit  ${shortSha(f.c1)}  first subject`,
    `route   directory name ${shortSha(f.c1)}-vendor, through git rev-parse ${shortSha(f.c1)}`,
  ]);

  // The Corne: the first line names the keymap of the Corne, and so does the note.
  assert.deepEqual(describe(findKeymap({ kind: "latest", keyboard: CORNE }, f.root), f.root, subjects), [
    `keymap  config/corne.keymap`,
    `commit  ${shortSha(f.c3)}  third subject`,
    `route   manifest firmware/corne/2026-01-03-${shortSha(f.c3)}/MANIFEST.md`,
  ]);
  // c1 and c2 hold the same Corne keymap, thus the result can name both.
  const corneTwo = { ...findKeymap({ kind: "commit", rev: shortSha(f.c1), keyboard: CORNE }, f.root), commits: [f.c1, f.c2] };
  const corneSame = describe(corneTwo, f.root, subjects);
  assert.deepEqual(corneSame.slice(0, 4), [
    `keymap  config/corne.keymap`,
    `commit  ${shortSha(f.c1)}  first subject`,
    `commit  ${shortSha(f.c2)}  second subject`,
    "note    these commits give the same image of config/corne.keymap",
  ]);

  // A commit with no subject is an error.
  plainError(() => describe({ commits: [f.c1], route: { kind: "commit", rev: "x" }, keyboard: SOFLE }, f.root, new Map()), /subject/);
}

/** Test `keymapSources` on hand-made files. The reader is a map, and no tool runs. */
function testKeymapSources(): void {
  const walk = (files: Readonly<Record<string, string>>): { keys: string[]; asked: string[]; sources: ReadonlyMap<string, string | null> } => {
    const asked: string[] = [];
    const sources = keymapSources(SOFLE, (path) => {
      asked.push(path);
      return path in files ? files[path] : null;
    });
    return { keys: [...sources.keys()], asked, sources };
  };
  const keymap = (...lines: string[]): Record<string, string> => ({ [SOFLE_KEYMAP_PATH]: `${lines.join("\n")}\n` });

  // No include gives the keymap only.
  assert.deepEqual(walk(keymap("/ {};")).keys, [SOFLE_KEYMAP_PATH]);

  // A system include is not followed.
  assert.deepEqual(walk(keymap("#include <behaviors.dtsi>")).asked, [SOFLE_KEYMAP_PATH]);

  // A local include is followed, relative to the file that holds it.
  assert.deepEqual(walk({ ...keymap('#include "a.dtsi"'), "config/a.dtsi": "x" }).keys, ["config/a.dtsi", SOFLE_KEYMAP_PATH]);
  assert.deepEqual(
    walk({ ...keymap('#include "a.dtsi"'), "config/a.dtsi": '#include "sub/b.dtsi"', "config/sub/b.dtsi": "x" }).keys,
    ["config/a.dtsi", SOFLE_KEYMAP_PATH, "config/sub/b.dtsi"],
  );

  // Spaces in the directive do not hide it.
  assert.deepEqual(walk({ ...keymap('  #  include   "c.dtsi"'), "config/c.dtsi": "x" }).keys, ["config/c.dtsi", SOFLE_KEYMAP_PATH]);

  // A line comment hides the directive.
  assert.deepEqual(walk(keymap('// #include "d.dtsi"')).asked, [SOFLE_KEYMAP_PATH]);

  // A path with `..` is normalized, and it stays inside the repository.
  assert.deepEqual(walk({ ...keymap('#include "../top.dtsi"'), "top.dtsi": "x" }).keys, [SOFLE_KEYMAP_PATH, "top.dtsi"]);

  // A missing file stands with null.
  assert.equal(walk(keymap('#include "gone.dtsi"')).sources.get("config/gone.dtsi"), null);

  // A path that leaves the repository stands with null, and the reader never sees it.
  const outside = walk(keymap('#include "../../out.dtsi"', '#include "/etc/x.dtsi"'));
  assert.equal(outside.sources.get("../out.dtsi"), null);
  assert.equal(outside.sources.get("/etc/x.dtsi"), null);
  assert.deepEqual(outside.asked, [SOFLE_KEYMAP_PATH]);

  // A cycle ends, and each path is read once.
  const cycle = walk({ ...keymap('#include "a.dtsi"'), "config/a.dtsi": '#include "sofle.keymap"' });
  assert.deepEqual(cycle.asked, [SOFLE_KEYMAP_PATH, "config/a.dtsi"]);

  // The walk starts at the keymap of the keyboard that it gets.
  const corneAsked: string[] = [];
  const corneSources = keymapSources(CORNE, (path) => {
    corneAsked.push(path);
    return path === CORNE_KEYMAP_PATH ? '#include "corne-only.dtsi"\n' : path === "config/corne-only.dtsi" ? "x" : null;
  });
  assert.deepEqual(corneAsked, [CORNE_KEYMAP_PATH, "config/corne-only.dtsi"]);
  assert.deepEqual([...corneSources.keys()], ["config/corne-only.dtsi", CORNE_KEYMAP_PATH]);

  // The keys come out sorted.
  const sorted = walk({ ...keymap('#include "z.dtsi"', '#include "b.dtsi"'), "config/z.dtsi": "x", "config/b.dtsi": "x" }).keys;
  assert.deepEqual(sorted, [...sorted].sort());
}

/** Test `layerNames` and `rawBindings` on hand-made objects. No tool runs. */
function testKeymapDrawerShapes(): void {
  const parsed = {
    layout: { zmk_keyboard: "&notcounted" },
    layers: {
      A: ["&mkp LCLK", "Q", "&", null, { t: "&studio_unlock" }, { t: "X", h: "&bootloader" }, { type: "held" }],
      B: ["&mkp LCLK"],
    },
    combos: [{ p: [1, 2], k: "&caps_word" }],
  };
  assert.deepEqual(rawBindings(parsed), ["&bootloader", "&caps_word", "&mkp LCLK", "&studio_unlock"]);
  assert.deepEqual(rawBindings({ layers: { A: ["&mkp LCLK", "Q"] } }), ["&mkp LCLK"]);
  assert.deepEqual(rawBindings({ layers: { A: ["&", "Q", null] } }), []);

  assert.deepEqual(layerNames({ layers: { Base: [], NavNum: [] } }), ["Base", "NavNum"]);
  plainError(() => layerNames({}), /no layers/);
  plainError(() => layerNames({ layers: {} }), /no layers/);
  plainError(() => layerNames({ layers: [] }), /no layers/);
  plainError(() => layerNames(null), /no layers/);

  // requireLayers accepts known names and names every unknown one.
  const sample = { layers: { Base: [], NavNum: [] } };
  const commit = "0123456789abcdef0123456789abcdef01234567";
  requireLayers(sample, ["NavNum"], commit);
  requireLayers(sample, [], commit);
  const unknown = plainError(() => requireLayers(sample, ["Nope", "Base", "Gone"], commit), /has no layer Nope, Gone/);
  assert.match(unknown.message, /the keymap of 0123456 /);
  assert.match(unknown.message, /Its layers are: Base, NavNum/);
}

/**
 * Run a function with a new scratch directory, then remove the directory.
 *
 * @param run The function to run. It gets the directory.
 * @returns What the function gives.
 */
function withScratch<T>(run: (scratch: string) => T): T {
  const scratch = mkdtempSync(join(tmpdir(), scratchName("keymap-image-test") + "-"));
  try {
    return run(scratch);
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

/**
 * Give the map from raw binding to label in a parsed label map.
 *
 * @param json The parsed label map.
 * @returns The object at `parse_config.raw_binding_map`.
 * @throws AssertionError When that object is missing.
 */
function rawBindingMap(json: unknown): Record<string, unknown> {
  assert.ok(typeof json === "object" && json !== null, "the label map is not an object");
  const parseConfig: unknown = (json as Record<string, unknown>).parse_config;
  assert.ok(typeof parseConfig === "object" && parseConfig !== null, "the label map has no parse_config");
  const map: unknown = (parseConfig as Record<string, unknown>).raw_binding_map;
  assert.ok(typeof map === "object" && map !== null, "the label map has no raw_binding_map");
  return map as Record<string, unknown>;
}

/**
 * The macros that only old commits of `config/corne.keymap` hold, each with the
 * key of the current Corne keymap that the fixture changes to it. `f1773d9`
 * holds `&browsertab`, and `c0657e1` holds `&adob`.
 */
const OLD_CORNE_MACROS = [
  ["&kp TAB ", "&browsertab "],
  ["&kp Q ", "&adob "],
] as const;

/** Test the label map and keymap-drawer for each keyboard, with the real `uvx`. */
function testLabelMap(f: Fixture): void {
  const root = repoRoot();
  const labelMap = requireLabelMap(root);

  const labels = rawBindingMap(keymapJson(labelMap));
  // No current keymap holds the old macros of the Corne, thus a side commit puts
  // each one on a key of the Corne keymap.
  const macroKeymap = OLD_CORNE_MACROS.reduce((text, [key, macro]) => {
    assert.ok(text.includes(key), `the Corne keymap holds no ${key}`);
    return text.replace(key, macro);
  }, f.corneKeymap);
  const cases = [
    ...KEYBOARDS.map((keyboard) => ({ name: `the ${keyboard} keymap`, keyboard, commit: f.c3, needed: [] as string[] })),
    {
      name: "the corne keymap with the old macros",
      keyboard: CORNE,
      commit: sideCommit(f, { "corne.keymap": macroKeymap }),
      needed: OLD_CORNE_MACROS.map(([, macro]) => macro.trim()),
    },
  ];
  for (const { name, keyboard, commit, needed } of cases) {
    // The acceptance test: the keymap shows no raw binding.
    const raw = withScratch((scratch) =>
      rawBindings(keymapJson(parseKeymap(f.root, commit, keyboard, labelMap, scratch))),
    );
    assert.deepEqual(
      raw,
      [],
      `${name} shows these bindings raw. Add a label for each one to ${LABEL_MAP_FILE}: ${raw.join(", ")}`,
    );

    // The guard can fail: with an empty map, raw bindings show. The label map names each one.
    const bare = withScratch((scratch) => {
      const emptyMap = join(scratch, "empty-labels.yaml");
      writeFileSync(emptyMap, "parse_config:\n  raw_binding_map: {}\n");
      return rawBindings(keymapJson(parseKeymap(f.root, commit, keyboard, emptyMap, scratch)));
    });
    assert.ok(bare.length > 0, `an empty label map must show raw bindings of ${name}`);
    for (const binding of needed) {
      assert.ok(bare.includes(binding), `with an empty label map, ${name} must show ${binding} raw`);
    }
    for (const binding of bare) {
      assert.ok(binding in labels, `${LABEL_MAP_FILE} has no label for ${binding} of ${name}`);
    }
  }

  // The labels are short. A key is narrow.
  for (const [binding, label] of Object.entries(labels)) {
    assert.equal(typeof label, "string", `the label of ${binding} is not text`);
    for (const word of String(label).split(" ")) {
      assert.ok(word.length <= MAX_LABEL_WORD && word.length > 0, `the label ${String(label)} of ${binding} is too wide`);
    }
  }

  // The parse reads the keymap of the commit that it gets.
  const oldNames = withScratch((scratch) => layerNames(keymapJson(parseKeymap(f.root, f.c1, SOFLE, labelMap, scratch))));
  assert.ok(oldNames.every((name) => name.startsWith("Old")), `old layers: ${oldNames.join(", ")}`);
  const newNames = withScratch((scratch) => layerNames(keymapJson(parseKeymap(f.root, f.c3, SOFLE, labelMap, scratch))));
  assert.ok(newNames.length > 0);
  assert.ok(newNames.every((name) => !name.startsWith("Old")), `new layers: ${newNames.join(", ")}`);

  // A checkout with no label map is an error that names the file.
  withScratch((scratch) => {
    plainError(() => requireLabelMap(scratch), /keymap-drawer\.yaml/);
  });
}

/** Test the parse and the drawing of the Corne keymap, with the real `uvx`. */
function testCorneDrawing(f: Fixture): void {
  const labelMap = requireLabelMap(repoRoot());
  const layersAt = (commit: string): string[] =>
    withScratch((scratch) => layerNames(keymapJson(parseKeymap(f.root, commit, CORNE, labelMap, scratch))));

  // The parse reads the Corne keymap of the commit that it gets.
  assert.deepEqual(layersAt(f.c3), ["Base", "NavNum", "Symbols", "System", "Extra"]);
  const oldNames = layersAt(f.c1);
  assert.ok(oldNames.length > 0 && oldNames.every((name) => name.startsWith("Old")), `old layers: ${oldNames.join(", ")}`);

  // The drawing uses the layout of the Corne, and it draws every layer when none is named.
  withScratch((scratch) => {
    const yamlPath = parseKeymap(f.root, f.c3, CORNE, labelMap, scratch);
    const svgPath = join(scratch, "corne.svg");
    drawSvg(yamlPath, labelMap, CORNE, [], svgPath);
    const svg = readFileSync(svgPath, "utf8");
    for (const name of ["Base", "NavNum", "Symbols", "System", "Extra"]) {
      assert.ok(svg.includes(`${name}:`), `the SVG holds no title for the layer ${name}`);
    }
    // A named layer draws that layer alone.
    const oneSvgPath = join(scratch, "corne-one.svg");
    drawSvg(yamlPath, labelMap, CORNE, ["Base"], oneSvgPath);
    const one = readFileSync(oneSvgPath, "utf8");
    assert.ok(one.includes("Base:"));
    assert.ok(!one.includes("NavNum:"), "a named layer draws that layer alone");
  });
}

/** The shim `rsvg-convert`. It logs the call and copies the SVG to the file after `-o`. */
const RSVG_SHIM = `#!/bin/sh
printf 'rsvg-convert %s\\n' "$*" >> "$SHIM_LOG"
out=""
prev=""
for arg in "$@"; do
  if [ "$prev" = "-o" ]; then out="$arg"; fi
  prev="$arg"
  last="$arg"
done
cp "$last" "$out"
`;

/** The shim `ic`. It logs the call, keeps a copy of the file that it got, and exits with a chosen status. */
const IC_SHIM = `#!/bin/sh
printf 'ic %s\\n' "$*" >> "$SHIM_LOG"
cp "$1" "$SHIM_SHOWN"
exit "\${SHIM_IC_STATUS:-0}"
`;

/** What one whole run of the tool did. */
interface WholeRun {
  readonly status: number;
  readonly stdout: string;
  readonly stderr: string;
  /** One line for each call of a shim. Empty when no shim ran. */
  readonly log: readonly string[];
  /** The content of the file that `ic` got. Empty when `ic` never ran. */
  readonly shown: string;
}

/**
 * Put a copy of the tool in the fixture, and make the shim directory.
 *
 * The copy stays untracked. Its `repoRoot()` is the fixture, thus it reads the
 * git history and the `firmware/` tree of the fixture.
 *
 * @param f The fixture.
 */
function installTool(f: Fixture): void {
  const real = repoRoot();
  mkdirSync(join(f.root, "scripts"), { recursive: true });
  for (const name of ["keymap-image.ts", "get-firmware.ts", "firmware-test.ts"]) {
    copyFileSync(join(real, "scripts", name), join(f.root, "scripts", name));
  }
  copyFileSync(join(real, LABEL_MAP_FILE), join(f.root, LABEL_MAP_FILE));
  const bin = join(f.base, "bin");
  mkdirSync(bin, { recursive: true });
  writeFileSync(join(bin, "rsvg-convert"), RSVG_SHIM);
  writeFileSync(join(bin, "ic"), IC_SHIM);
  chmodSync(join(bin, "rsvg-convert"), 0o755);
  chmodSync(join(bin, "ic"), 0o755);
}

/**
 * Run the whole tool in a child process, against the shim `rsvg-convert` and
 * the shim `ic`. The real `uvx` runs.
 *
 * @param f The fixture, with the tool installed by `installTool`.
 * @param args The command line after the name of the script.
 * @param options The working directory, and the exit status of the shim `ic`.
 * @returns The status, the output, the calls of the shims, and the shown file.
 */
function wholeRun(f: Fixture, args: readonly string[], options: { cwd: string; icStatus?: number }): WholeRun {
  const runDir = mkdtempSync(join(f.base, "run-"));
  const log = join(runDir, "calls.log");
  const shownPath = join(runDir, "shown.txt");
  const done = runChild("npx", ["--yes", "tsx", join(f.root, "scripts", "keymap-image.ts"), ...args], {
    cwd: options.cwd,
    acceptStatus: true,
    extraEnv: {
      PATH: `${join(f.base, "bin")}${delimiter}${process.env.PATH ?? ""}`,
      SHIM_LOG: log,
      SHIM_SHOWN: shownPath,
      SHIM_IC_STATUS: String(options.icStatus ?? 0),
    },
  });
  return {
    status: done.status,
    stdout: done.stdout,
    stderr: done.stderr,
    log: existsSync(log) ? readFileSync(log, "utf8").split("\n").filter((line) => line !== "") : [],
    shown: existsSync(shownPath) ? readFileSync(shownPath, "utf8") : "",
  };
}

/** Give the layer names of the keymap of a commit, as keymap-drawer parses it. */
function layersOf(root: string, commit: string, keyboard: Keyboard, labelMap: string): string[] {
  return withScratch((scratch) => layerNames(keymapJson(parseKeymap(root, commit, keyboard, labelMap, scratch))));
}

/** Test the whole tool, with the real `uvx` and a shim `rsvg-convert` and `ic`. */
function testWholeRuns(f: Fixture): void {
  installTool(f);
  const labelMap = join(f.root, LABEL_MAP_FILE);
  const newLayers = layersOf(f.root, f.c3, SOFLE, labelMap);
  const oldLayers = layersOf(f.root, f.c1, SOFLE, labelMap);
  const callsOf = (run: WholeRun, tool: string): string[] => run.log.filter((line) => line.startsWith(`${tool} `));

  // W1: no argument shows firmware/sofle/latest, from any directory.
  const w1 = wholeRun(f, [], { cwd: outsideDir(f, "w1") });
  assert.equal(w1.status, 0, w1.stderr);
  const w1Lines = w1.stdout.split("\n");
  assert.ok(w1Lines.includes("keymap  config/sofle.keymap"), w1.stdout);
  assert.ok(w1Lines.includes(`commit  ${shortSha(f.c3)}  c3`), w1.stdout);
  assert.ok(w1Lines.includes(`route   manifest firmware/sofle/2026-01-03-${shortSha(f.c3)}/MANIFEST.md`), w1.stdout);
  const w1Rsvg = callsOf(w1, "rsvg-convert");
  assert.equal(w1Rsvg.length, 1);
  assert.match(w1Rsvg[0], new RegExp(`-b ${PNG_BACKGROUND} -w ${PNG_WIDTH}`));
  const w1Ic = callsOf(w1, "ic");
  assert.equal(w1Ic.length, 1);
  assert.match(w1Ic[0], /\.png$/);
  assert.match(w1.shown, /^\s*(<\?xml[\s\S]*?\?>\s*)?<svg/);
  for (const name of newLayers) assert.ok(w1.shown.includes(`${name}:`), `the image holds no layer ${name}`);
  for (const name of oldLayers) assert.ok(!w1.shown.includes(`${name}:`), `the image holds the old layer ${name}`);
  assert.ok(!existsSync(w1Ic[0].slice("ic ".length)), "the scratch directory must be gone");

  // W2: --commit, one --layer, and --out.
  const w2Dir = outsideDir(f, "w2");
  const w2 = wholeRun(f, [COMMIT_OPTION, shortSha(f.c1), LAYER_OPTION, oldLayers[0], OUT_OPTION, "k.png"], { cwd: w2Dir });
  assert.equal(w2.status, 0, w2.stderr);
  assert.ok(w2.stdout.split("\n").includes(`saved   ${join(w2Dir, "k.png")}`), w2.stdout);
  assert.equal(readFileSync(join(w2Dir, "k.png"), "utf8"), w2.shown);
  assert.ok(w2.shown.includes(`${oldLayers[0]}:`));
  if (oldLayers.length >= 2) assert.ok(!w2.shown.includes(`${oldLayers[1]}:`));

  // W3: an unknown layer stops the run before any image work.
  const w3 = wholeRun(f, [LAYER_OPTION, "Nope"], { cwd: outsideDir(f, "w3") });
  assert.equal(w3.status, 2);
  assert.match(w3.stderr, /Nope/);
  for (const name of newLayers) assert.ok(w3.stderr.includes(name), `stderr does not list ${name}`);
  assert.equal(callsOf(w3, "ic").length, 0);
  assert.equal(callsOf(w3, "rsvg-convert").length, 0);

  // W4: a file that no manifest names gives exit 1 and no image work.
  const w4Dir = outsideDir(f, "w4");
  writeFileSync(join(w4Dir, "nobody.uf2"), "nobody");
  const w4 = wholeRun(f, ["nobody.uf2"], { cwd: w4Dir });
  assert.equal(w4.status, 1, w4.stderr);
  assert.ok(w4.stderr.includes(sha256Hex("nobody")));
  assert.ok(w4.stderr.includes(realpathSync(join(w4Dir, "nobody.uf2"))));
  assert.deepEqual(w4.log, []);

  // W4b: a file of the peripheral half gives exit 1 and no image work.
  const w4b = wholeRun(f, [join(TEST_FIRMWARE_DIR, LATEST_LINK, "sofle_left.uf2")], { cwd: f.root });
  assert.equal(w4b.status, 1, w4b.stderr);
  assert.match(w4b.stderr, /holds no keymap/);
  assert.match(w4b.stderr, /sofle_right\.uf2/);
  assert.deepEqual(w4b.log, []);

  // W5: a missing label map stops the run before the lookup.
  const aside = join(f.root, `${LABEL_MAP_FILE}.aside`);
  renameSync(labelMap, aside);
  let w5: WholeRun;
  try {
    w5 = wholeRun(f, [], { cwd: outsideDir(f, "w5") });
  } finally {
    renameSync(aside, labelMap);
  }
  assert.equal(w5.status, 2);
  assert.match(w5.stderr, /keymap-drawer\.yaml/);
  assert.deepEqual(w5.log, []);
  assert.ok(!w5.stdout.includes("commit  "), w5.stdout);

  // W6: when ic fails, the PNG of --out stays.
  const w6Dir = outsideDir(f, "w6");
  const w6 = wholeRun(f, [OUT_OPTION, "k.png"], { cwd: w6Dir, icStatus: 1 });
  assert.equal(w6.status, 2);
  assert.ok(existsSync(join(w6Dir, "k.png")), "the PNG must stay when ic fails");

  // W7: a local include of the keymap reaches the parse. The hold-tap of the include does not show raw.
  const ht = sideCommit(f, {
    "sofle.keymap": holdTapKeymap(f.keymap, FIXTURE_INCLUDE),
    [FIXTURE_INCLUDE]: FIXTURE_HOLD_TAP_DTSI,
  });
  const w7 = wholeRun(f, [COMMIT_OPTION, ht], { cwd: outsideDir(f, "w7") });
  assert.equal(w7.status, 0, w7.stderr);
  assert.ok(!w7.shown.includes(FIXTURE_HOLD_TAP), "the hold-tap of the local include shows raw");

  // W8 and W9: a local include outside config/ reaches the parse too. W8 includes a root-level
  // file with "../". W9 does the same with a name that starts with a dash.
  for (const [label, name] of [
    ["w8", TOP_INCLUDE],
    ["w9", DASH_TOP_INCLUDE],
  ] as const) {
    const top = sideCommit(f, { "sofle.keymap": holdTapKeymap(f.keymap, `../${name}`) }, {
      [name]: FIXTURE_HOLD_TAP_DTSI,
    });
    const run = wholeRun(f, [COMMIT_OPTION, top], { cwd: outsideDir(f, label) });
    assert.equal(run.status, 0, run.stderr);
    assert.ok(!run.shown.includes(FIXTURE_HOLD_TAP), `${label}: the hold-tap of the include outside config/ shows raw`);
  }
}

/** Test the whole tool on the Corne, with the real `uvx` and a shim `rsvg-convert` and `ic`. */
function testCorneWholeRuns(f: Fixture): void {
  installTool(f);
  const labelMap = join(f.root, LABEL_MAP_FILE);
  const newLayers = layersOf(f.root, f.c3, CORNE, labelMap);
  const oldLayers = layersOf(f.root, f.c1, CORNE, labelMap);
  assert.ok(oldLayers.length >= 2, `old Corne layers: ${oldLayers.join(", ")}`);

  // C1: the word corne shows firmware/corne/latest, from any directory.
  const c1 = wholeRun(f, ["corne"], { cwd: outsideDir(f, "c1") });
  assert.equal(c1.status, 0, c1.stderr);
  const c1Lines = c1.stdout.split("\n");
  assert.ok(c1Lines.includes("keymap  config/corne.keymap"), c1.stdout);
  assert.ok(c1Lines.includes(`commit  ${shortSha(f.c3)}  c3`), c1.stdout);
  assert.ok(c1Lines.includes(`route   manifest firmware/corne/2026-01-03-${shortSha(f.c3)}/MANIFEST.md`), c1.stdout);
  for (const name of newLayers) assert.ok(c1.shown.includes(`${name}:`), `the image holds no layer ${name}`);
  assert.ok(!c1.shown.includes("Old"), "the image holds an old layer of the Corne");

  // C2: the word with --commit and one --layer.
  const c2 = wholeRun(f, ["corne", COMMIT_OPTION, shortSha(f.c1), LAYER_OPTION, oldLayers[0]], {
    cwd: outsideDir(f, "c2"),
  });
  assert.equal(c2.status, 0, c2.stderr);
  assert.ok(c2.shown.includes(`${oldLayers[0]}:`), "the image holds no title of the named layer");
  assert.ok(!c2.shown.includes(`${oldLayers[1]}:`), "the image holds the second old layer");

  // C3: a file of the peripheral half of the Corne gives exit 1 and no image work.
  const c3 = wholeRun(f, [join("firmware", "corne", LATEST_LINK, "corne_right.uf2")], { cwd: f.root });
  assert.equal(c3.status, 1, c3.stderr);
  assert.match(c3.stderr, /holds no keymap/);
  assert.match(c3.stderr, /corne_left/);
  assert.deepEqual(c3.log, []);

  // C4: the word and a path stand together. That is exit 2 and no image work.
  const c4 = wholeRun(f, ["sofle", join("firmware", "corne", LATEST_LINK)], { cwd: f.root });
  assert.equal(c4.status, 2, c4.stderr);
  assert.match(c4.stderr, /names its own keyboard/);
  assert.deepEqual(c4.log, []);
}

/** Run every test of this script. */
function selfTest(): void {
  testParseArgs();
  testChildProcesses();
  testMissingTools();
  testKeymapDrawerShapes();
  testKeymapSources();
  testKeyboardOfPath();
  const fixture = makeFixture();
  try {
    testFixture(fixture);
    testCentralHalf(fixture);
    testFindKeymap(fixture);
    testFindCorneKeymap(fixture);
    testDescribe(fixture);
    testLabelMap(fixture);
    testCorneDrawing(fixture);
    testWholeRuns(fixture);
    testCorneWholeRuns(fixture);
  } finally {
    dropFixture(fixture);
  }
  console.log("self-test: all assertions passed");
}

// ---------------------------------------------------------------------------
// main
// ---------------------------------------------------------------------------

/** Run the command that the command line asks for. */
function main(): void {
  const command = parseArgs(process.argv.slice(2));
  if (command.kind === "self-test") {
    selfTest();
    return;
  }

  const missing = missingTools(process.env.PATH ?? "");
  if (missing.length > 0) {
    throw new Error(`these tools are missing: ${missing.join(", ")}. Install them, then run this script again.`);
  }

  const root = repoRoot();
  const labelMap = requireLabelMap(root);
  const found = findKeymap(command.target, root);
  const subjects = new Map<string, string>();
  for (const commit of found.commits) {
    subjects.set(commit, runChild("git", ["log", "-1", "--format=%s", commit], { cwd: root }).stdout.trim());
  }
  for (const line of describe(found, root, subjects)) console.log(line);

  const commit = found.commits[0];
  const scratch = mkdtempSync(join(tmpdir(), scratchName("keymap-image") + "-"));
  try {
    const yamlPath = parseKeymap(root, commit, found.keyboard, labelMap, scratch);
    if (command.layers.length > 0) requireLayers(keymapJson(yamlPath), command.layers, commit);
    const svgPath = join(scratch, "keymap.svg");
    const pngPath = join(scratch, "keymap.png");
    drawSvg(yamlPath, labelMap, found.keyboard, command.layers, svgPath);
    toPng(svgPath, pngPath);
    if (command.out !== null) {
      const target = resolve(command.out);
      try {
        copyFileSync(pngPath, target);
      } catch (error) {
        throw new Error(`the PNG did not save to ${target}: ${error instanceof Error ? error.message : String(error)}`);
      }
      console.log(`saved   ${target}`);
    }
    showImage(pngPath);
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

if (runsAsEntryPoint(import.meta.url, process.argv[1])) {
  try {
    main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    if (process.env.KEYMAP_IMAGE_STACK === "1" && error instanceof Error) {
      console.error(error.stack);
    }
    process.exitCode = error instanceof NoKeymap ? 1 : 2;
  }
}
