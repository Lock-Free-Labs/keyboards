#!/usr/bin/env -S npx tsx
/**
 * Say whether the two wireless keymaps match the wired Sofle export.
 *
 * The wired Sofle keymap lives in `vial/` as a Vial `.vil` export. It is the
 * source of truth. Two wireless keyboards must carry the same keymap:
 *
 * - The wireless Corne, in `config/corne.keymap`. It must
 *   match at every key position that the two keyboards share.
 * - The wireless Sofle, in `config/sofle.keymap`. It has the
 *   same positions as the wired Sofle, so it must match at every position.
 *
 * Nothing else holds the keymaps together, so an edit to one of them can part
 * them in silence. This script names every position where they part, and the
 * fix lands in the repository that holds the keymap.
 *
 * The wired Sofle holds 58 keys and 2 encoders. The push of each encoder is a
 * key of the matrix too, so each layer holds 60 key positions. The Corne holds
 * 42 keys. So 126 positions are shared, which is 42 positions on each of 3
 * layers.
 *
 * The wireless Sofle holds the same 60 key positions. `SOFLE_MATRIX_ORDER`
 * gives the Vial matrix cell of each ZMK binding position, and the two encoder
 * pushes are position 42 and position 43. So the script compares 180 positions
 * of the wireless Sofle, which is 60 positions on each of 3 layers: `DEF`,
 * `NAV`, and `SYM`, from the export layers 0, 2, and 3. The wireless Sofle
 * keymap must hold a fourth layer, `ADJ`, which has no layer in the export.
 *
 * The script also compares 12 encoder directions of the wireless Sofle, which
 * is 2 directions of 2 encoders on each of the 3 layers. Vial writes each
 * encoder as `[counterclockwise, clockwise]`, the left encoder first. ZMK
 * writes one `sensor-bindings` binding for each encoder, the left encoder
 * first. A layer with no `sensor-bindings`, and a binding of `&trans`, pass
 * both directions to the next layer down, so they read as transparent.
 * `vialEncoders` and `layerEncoders` give the details.
 *
 * The rule of the comparisons with the export is the same for both keyboards
 * and for each encoder direction. A position where the export holds a key and
 * the wireless keymap holds something else is a difference. A position where
 * the export is transparent and the wireless keymap holds a key is correct,
 * and `--print` names it as kept.
 *
 * The `ADJ` layer holds the Bluetooth keys, and they must stand at the same
 * positions on both wireless keyboards. So the script compares the Sofle `ADJ`
 * layer with the Corne `ADJ` layer, at the 42 positions that the two share.
 * This comparison is strict. Both sides are wireless keymaps that must be the
 * same, so each position where they hold different bindings is a difference.
 * This includes a position where the Corne holds `&trans` and the Sofle holds
 * a key. The script does not compare the 18 positions that only the Sofle has.
 * `compareAdj` gives the details.
 *
 * The Bluetooth keys are of no use when nothing turns `ADJ` on. So the script
 * also looks for a route to `ADJ` on each wireless keyboard, from `DEF`, the
 * base layer. A route is a sequence of presses and releases that turns `ADJ`
 * on. The search follows the layer state of ZMK. A key resolves from the
 * highest layer that is on, a key that is held cannot be pressed again, and
 * the conditional layers settle after each change. A conditional layer turns
 * its then-layer off when its if-layers are not all on, also when `&mo` turned
 * that layer on, as `conditional_layer_deactivate` in
 * `app/src/conditional_layer.c` of ZMK does. The layer state of ZMK `main`
 * holds a lock for each layer, because zmkfirmware/zmk#2717 added it. This
 * model follows ZMK commit `5b51501` on ZMK `main`. This repository pins
 * `128d801` of the fork in `config/west.yml`, which adds only a fix of the
 * hold-tap to `5b51501`. The layer keys are `&mo`, `&lt`, `&tog`, `&to`, and
 * `&sl`. `&tog` and `&to` lock their layer, and `&mo` does not. Neither
 * wireless keyboard has a `&mo 3` key. On each one, a conditional layer turns
 * `ADJ` on when `NAV` and `SYM` are both on: hold the left inner thumb, and
 * then hold the right inner thumb. A `&mo 3` key on `NAV` is no route when
 * that conditional layer exists, because the conditional layer turns `ADJ` off
 * again at once while `SYM` is off. That fault left the Corne with no route
 * (Lock-Free-Labs/keyboards#34). No route on either keyboard is a difference. The
 * search waits after each step, which defeats each combo of two or more
 * positions. It never presses a position that a combo of one position takes.
 * So it never gives a false route. It can give a false "no route", for example
 * when a layer key stands inside a behavior or in the bindings of a combo.
 * `routeTo` gives the details.
 *
 * The script also checks the rules of the home row mods, because I keep the
 * keyboards the same in their settings too, as far as the firmwares let me.
 * The wired Sofle keeps its rules in the `settings` block of the export. Each
 * wireless keyboard keeps them in the `hml`, `hsl`, `hsr`, and `hmr` hold-tap
 * nodes of `config/homerow-mods.dtsi`, which its keymap includes through the
 * file of its key positions. `hsl` and
 * `hsr` hold Shift, and `hml` and `hmr` hold Control, Alt, and GUI. The reader
 * names each quoted `#include`, so the script reads that file too. Each rule
 * must agree in both directions (Lock-Free-Labs/keyboards#10 and #11):
 *
 * - Flow Tap, Vial setting 27, of 0 means no idle rule: no `global-quick-tap`
 *   and no `require-prior-idle-ms` on any node. A term above 0 means one of
 *   the two on each node.
 * - The flavor follows two switches. Hold On Other Key Press, Vial setting 23,
 *   on means `hold-preferred`. Else Permissive Hold, Vial setting 22, on means
 *   one of two flavors. The `config.h` of the `bertotrackpad` keymap of the
 *   wired Sofle (`vial-qmk/keyboards/sofle/keymaps/bertotrackpad/config.h`)
 *   decides which. With `PERMISSIVE_HOLD_SHIFT_ONLY` defined there, the
 *   flavor is `balanced` for `hsl` and `hsr` and `tap-preferred` for `hml`
 *   and `hmr`, because the firmware then gives Permissive Hold to its Shift
 *   mod-taps only (`WIRED_PERMISSIVE_HOLD_MOD_TAPS`). With no flag, the flavor
 *   is `balanced` for each node. With both switches off, the flavor is
 *   `tap-preferred`. The flavor of the node must equal it, and a node with no
 *   flavor has the ZMK default `hold-preferred`. The script reads the flag with
 *   the C preprocessor (`cc -dM -E`), so a define in a comment or under
 *   `#if 0` does not count.
 * - Retro Tapping, Vial setting 24, means `retro-tap` on each node.
 * - Chordal Hold, Vial setting 26, means `hold-trigger-key-positions` and
 *   `hold-trigger-on-release` on each node. Each trigger list must hold each
 *   key of the other hand and each thumb key, and no key of its own hand. The
 *   keys that bind a node give its hand, and `SOFLE_MATRIX_ORDER` gives the
 *   hand of each position, so a wrong number in a list cannot pass.
 * - Chordal Hold on the wired Sofle also needs the right firmware. QMK reads
 *   the hand of each key from `vial-qmk/keyboards/sofle/rev1/keyboard.json`.
 *   Each thumb must have the hand `*`, because a thumb is a trigger of both
 *   hands on the wireless keyboards. Each other key must have the hand of its
 *   half. A key with no hand is a difference too, because QMK then guesses the
 *   hand from the geometry. With Chordal Hold off, QMK does not read the hands,
 *   so the script compares none.
 *
 * The script compares no millisecond value: not the tapping term, and not the
 * quick tap term. QMK and ZMK count those times in different ways, so the
 * values do not translate. The on and off state of each rule does.
 * `homeRowDifferences` gives the details.
 *
 * The script reads the ZMK keymap with a small devicetree reader, never with a
 * pattern over the text. A pattern that looks for `bindings = <` also finds it
 * inside `sensor-bindings = <`, and it reads the wrong property when the order
 * of the properties changes. The reader removes the comments, collects each
 * `#define`, and reads each node and each property with its line. It stops on
 * a conditional directive such as `#ifdef`, because it evaluates none, and on
 * any text that breaks the grammar, with the line. `readDevicetree` gives the
 * details, and `zmkBindings` turns a property into bindings. The reader merges
 * no blocks, but the devicetree compiler does. So a block that changes a node
 * that the script reads, from outside the block of that node, stops the run
 * too. The script reads the keymap, the conditional layers, the combos, each
 * sensor behavior of an encoder, and the home row mod nodes. For each of them,
 * the refusal covers each file that the reader reads, the keymap and each file
 * that it includes in quotes. The keymap, the conditional layers, and the
 * combos must stand in the keymap file itself, so one in an included file stops
 * the run. `refuseMerges` gives the forms of such a block.
 *
 * Usage:
 *   scripts/keymap-parity.ts --check      Compare, and say only what differs.
 *   scripts/keymap-parity.ts --print      Also name each wireless-only key kept.
 *   scripts/keymap-parity.ts --self-test  Run the tests for this script.
 *
 * The report gives the Corne first, and then the wireless Sofle under its own
 * heading. Each line of differences on stderr names its keyboard. For the
 * wireless Sofle, an encoder direction counts as a position, with a name such
 * as `enc L cw`. The comparison of the two `ADJ` layers comes after the
 * wireless Sofle, under its own heading. Each of its lines of differences
 * starts with `Sofle ADJ`, and it names the binding of the Corne and the
 * binding of the Sofle. The route to the `ADJ` of the Corne, and then of the
 * Sofle, follows on stdout, as the key or the conditional layer that turns
 * `ADJ` on. When no route exists on a keyboard, one line on stderr names that
 * keyboard. The check
 * of the home row mods comes last, under its own heading. It gives the five
 * settings, the place of each node, the `keyboard.json` of the wired Sofle, and
 * the `config.h` of the wired keymap with the state of
 * `PERMISSIVE_HOLD_SHIFT_ONLY`, on or off, on stdout. Each of its lines of
 * differences on stderr names the keyboard and the node, and the setting that
 * the node differs from. A wired hand that differs names the wired Sofle and
 * the key.
 *
 * Three options change where the script looks. Each one takes the value that
 * follows it:
 *
 *   --root DIR            The directory that holds `vial-qmk/`. It defaults
 *                         to the parent directory of this script.
 *   --keymap FILE         One `corne.keymap` file, instead of the one in
 *                         the repository that holds this script.
 *   --sofle-keymap FILE   One `sofle.keymap` file of the wireless Sofle,
 *                         instead of the one in the repository that holds
 *                         this script.
 *
 * The exit code is the answer, and each code means one thing:
 *
 *   0   Both wireless keymaps match the export at every compared position, the
 *       two `ADJ` layers match at every shared position, a route reaches the
 *       `ADJ` of each wireless keyboard, each home row mod node agrees with
 *       each setting, and each wired hand is right for Chordal Hold.
 *   1   One of the comparisons differs, or more than one does, no route
 *       reaches the `ADJ` of a wireless keyboard, a home row mod node differs
 *       from a setting, or a wired key has the wrong hand for Chordal Hold. The
 *       positions, the missing route, the nodes, and the keys stand on stderr.
 *   2   The script could not answer, so nobody knows whether they match. Bad
 *       usage, a keymap of another shape, a missing or unreadable file, a
 *       block that changes the keymap, the conditional layers, the combos, a
 *       sensor behavior, or a home row mod node from outside the block that
 *       holds it, in the keymap or in an included file, a keymap, conditional
 *       layers, or combos node that stands in an included file, a keycode with
 *       no translation, a layer name that no `#define` gives a number, a layer
 *       number past the last layer, a conditional layer or a combo that the
 *       script cannot read, conditional layers that never settle, a route
 *       search that does not finish, an export with no valid tap-hold
 *       settings (Vial settings 22 to 24, 26, and 27), a home row mod node that
 *       the script cannot find or read, a `keyboard.json` of the wired Sofle
 *       firmware that is missing or that the script cannot read, or a
 *       `config.h` of the wired keymap that is missing or that `cc -dM -E`
 *       cannot read.
 *       The reason stands on stderr as one line.
 *       The script reads and compares all three keymaps before it prints a
 *       line, so this code never comes after half a report.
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
 * Each other argument that the script does not read also stops the run with
 * exit code 2: an unknown option, a second mode, a word that follows no option,
 * and an option that stands twice. A script that skips an argument gives a green
 * check of something that nobody compared. Before this script knew the wireless
 * Sofle, `--check --sofle-keymap FILE` compared the Corne alone and exited 0.
 *
 * The keymaps and the Vial exports come from the checkout that holds this
 * script, so a worktree checks its own files. `vial-qmk/` is a separate
 * repository, and a worktree does not hold it. A run from a worktree needs
 * `--root ~/code/keyboards` for `vial-qmk/`.
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { inspect } from "node:util";
import assert from "node:assert/strict";

const VIAL_DIR = "vial";
const KEYMAP_PATH = join("config", "corne.keymap");
const SOFLE_KEYMAP_PATH = join("config", "sofle.keymap");
const WIRED_KEYBOARD_JSON_PATH = join("vial-qmk", "keyboards", "sofle", "rev1", "keyboard.json");
// The keymap that `vial-qmk/build-my-keyboard.sh sofle` builds is bertotrackpad.
const WIRED_KEYMAP_CONFIG_PATH = join("vial-qmk", "keyboards", "sofle", "keymaps", "bertotrackpad", "config.h");
const VIL_SUFFIX = ".vil";

/** Where each input of the run stands. */
export interface Locations {
  /** The directory of the Vial exports. */
  readonly vialDir: string;
  /** The `corne.keymap` file. */
  readonly keymapPath: string;
  /** The `sofle.keymap` file of the wireless Sofle. */
  readonly sofleKeymapPath: string;
  /** The `keyboard.json` of the wired Sofle firmware. */
  readonly wiredKeyboardJsonPath: string;
  /** The `config.h` of the wired keymap. */
  readonly wiredKeymapConfigPath: string;
}

/**
 * Give the path of each input of the run.
 *
 * @param repository The directory that holds the script. The keymaps and the
 *   Vial exports stand in it.
 * @param root The directory that holds `vial-qmk/`.
 * @returns The path of each input.
 */
export function locations(repository: string, root: string): Locations {
  return {
    vialDir: join(repository, VIAL_DIR),
    keymapPath: join(repository, KEYMAP_PATH),
    sofleKeymapPath: join(repository, SOFLE_KEYMAP_PATH),
    wiredKeyboardJsonPath: join(root, WIRED_KEYBOARD_JSON_PATH),
    wiredKeymapConfigPath: join(root, WIRED_KEYMAP_CONFIG_PATH),
  };
}

/** The keyboard names that each mismatch line on stderr starts with. */
const CORNE = "Corne";
const SOFLE = "Sofle";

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
 * carries the inner 3 of each. Index 5 and index 6 are the two encoder pushes
 * between the halves, the left one and then the right one. The Corne has no
 * encoder, so the comparison with the Corne skips them.
 */
const LEFT_THUMBS = [2, 3, 4] as const;
const RIGHT_THUMBS = [7, 8, 9] as const;

const SHARED_PER_LAYER = ALPHA_ROWS.length * SOFLE_COLUMNS * 2 + LEFT_THUMBS.length * 2;

/**
 * The Vial matrix cell `[row, column]` of each ZMK binding position of the
 * wireless Sofle, in position order. This table is the one fact that joins the
 * two firmwares of the Sofle, and each other Sofle table derives from it.
 *
 * Source: `layouts.LAYOUT.layout[].matrix` in
 * `vial-qmk/keyboards/sofle/rev1/keyboard.json`. The QMK `LAYOUT` lists the 60
 * cells in the order of the `default_transform` of the `sofle` shield of ZMK
 * `5b51501`, so layout index i is ZMK binding position i. Each line below is one
 * row of the keymap, left half first. Position 42 (`[4, 5]`) and position 43
 * (`[9, 5]`) are the left and the right encoder push. ZMK puts them in the
 * middle of the bottom row of letters, as `RC(4,5) RC(4,6)`.
 */
const SOFLE_MATRIX_ORDER: readonly (readonly [number, number])[] = [
  [0, 0], [0, 1], [0, 2], [0, 3], [0, 4], [0, 5], [5, 5], [5, 4], [5, 3], [5, 2], [5, 1], [5, 0],
  [1, 0], [1, 1], [1, 2], [1, 3], [1, 4], [1, 5], [6, 5], [6, 4], [6, 3], [6, 2], [6, 1], [6, 0],
  [2, 0], [2, 1], [2, 2], [2, 3], [2, 4], [2, 5], [7, 5], [7, 4], [7, 3], [7, 2], [7, 1], [7, 0],
  [3, 0], [3, 1], [3, 2], [3, 3], [3, 4], [3, 5], [4, 5], [9, 5], [8, 5], [8, 4], [8, 3], [8, 2], [8, 1], [8, 0],
  [4, 0], [4, 1], [4, 2], [4, 3], [4, 4], [9, 4], [9, 3], [9, 2], [9, 1], [9, 0],
];

/** The count of binding positions on each layer of the wireless Sofle. */
const SOFLE_KEYS = SOFLE_MATRIX_ORDER.length;

/** A text key for one matrix cell, such as `4,5` for `[4, 5]`. */
function cellKey([row, column]: readonly [number, number]): string {
  return `${row},${column}`;
}

/**
 * A Vial layer whose every cell holds its own cell key. A selection over this
 * layer gives the cells that it reads.
 */
function cellKeyLayer(): string[][] {
  return Array.from({ length: SOFLE_ROWS * 2 }, (_, row) =>
    Array.from({ length: SOFLE_COLUMNS }, (_, column) => cellKey([row, column])),
  );
}

/** Sofle layer number to Corne layer name. Sofle layer 1 has no counterpart. */
const LAYER_PAIRS = [
  [0, "DEF"],
  [2, "NAV"],
  [3, "SYM"],
] as const;

/**
 * The layer that holds the Bluetooth keys, on both wireless keyboards. It has
 * no layer in the export.
 */
const ADJ_LAYER = "ADJ";

/** Every layer of the keymap, in file order. A missing one is an error. */
const CORNE_LAYERS = ["DEF", "NAV", "SYM", ADJ_LAYER, "EXTRA"] as const;

/**
 * Every layer of the wireless Sofle keymap, in file order. A missing one is an
 * error.
 *
 * `DEF`, `NAV`, and `SYM` stand at the same index as in `CORNE_LAYERS`, because
 * one translation of `MO(2)` serves both keyboards. The self-test proves it.
 * The comparison with the export reads the layers that `LAYER_PAIRS` names.
 * `ADJ` has no layer in the export.
 */
const SOFLE_LAYERS = ["DEF", "NAV", "SYM", ADJ_LAYER] as const;

/**
 * The Sofle layers that a Sofle key can reach.
 *
 * Layer 1 holds a Colemak-DH alphabet that no key reaches, so this script
 * ignores it. A new number here means the Sofle grew a layer that the Corne
 * knows nothing about, and the comparison is no longer the whole story.
 */
const SOFLE_REACHABLE_LAYERS = [2, 3] as const;

const TRANSPARENT = "trans";

/** The property that names what a node is, and the value of a keymap node. */
const COMPATIBLE = "compatible";
const KEYMAP_COMPATIBLE = "zmk,keymap";
const KEYMAP_NODE = `${COMPATIBLE} = "${KEYMAP_COMPATIBLE}"`;

/** The property of a layer that holds its key bindings. */
const BINDINGS = "bindings";

/** The property of a layer that holds one binding for each encoder. */
const SENSOR_BINDINGS = "sensor-bindings";

/** The two kinds of sensor behavior that a keymap can define. */
const SENSOR_ROTATE = "zmk,behavior-sensor-rotate";
const SENSOR_ROTATE_VAR = "zmk,behavior-sensor-rotate-var";

/**
 * The `compatible` value of the node that holds the conditional layers, and
 * the two properties of each conditional layer under it.
 */
const CONDITIONAL_LAYERS = "zmk,conditional-layers";
const IF_LAYERS = "if-layers";
const THEN_LAYER = "then-layer";

/**
 * The `compatible` value of the node that holds the combos, and the property
 * of each combo that names its key positions.
 */
const COMBOS = "zmk,combos";
const KEY_POSITIONS = "key-positions";

/** The two kinds of step that turn a layer on: a key, and a conditional layer. */
const KEY_ROUTE = "key";
const CONDITIONAL_ROUTE = "conditional";

/** The question that ends each message about a keymap of another shape. */
const FORMAT_CHANGED = "did the keymap format change?";

/** The words that start each position name: the row, or the kind of key. */
const NUMBER_ROW = "num";
const TOP_ROW = "top";
const HOME_ROW = "home";
const LOW_ROW = "low";
const THUMB = "thumb";
const ENCODER = "enc";
const PUSH = "push";

/** The base layer legends of the three rows of letters, left outer column first. */
const TOP_LEGENDS = ["TAB", "Q", "W", "E", "R", "T", "Y", "U", "I", "O", "P", "BSLH"] as const;
const HOME_LEGENDS = ["ESC", "A", "S", "D", "F", "G", "H", "J", "K", "L", "SEMI", "SQT"] as const;
const LOW_LEGENDS = ["GRAVE", "Z", "X", "C", "V", "B", "N", "M", "COMMA", "DOT", "FSLH", "ENTER"] as const;

/**
 * The two encoders of the Sofle, one on each half, left first. The ZMK shield
 * lists them in this order, as `sensors = <&left_encoder &right_encoder>`, and
 * Vial calls the left one encoder 0.
 */
const ENCODER_SIDES = ["L", "R"] as const;

/** The count of encoders on the Sofle. */
const SOFLE_ENCODERS = ENCODER_SIDES.length;

/** The two directions of an encoder, clockwise first, as their names write them. */
const CLOCKWISE = "cw";
const COUNTERCLOCKWISE = "ccw";
const ENCODER_DIRECTIONS = [CLOCKWISE, COUNTERCLOCKWISE] as const;

/**
 * The name of each encoder direction of the wireless Sofle: the left encoder
 * first, and clockwise first. `vialEncoders` and `parseSofleKeymap` give the
 * directions in this order.
 */
const ENCODER_NAMES: readonly string[] = ENCODER_SIDES.flatMap((side) =>
  ENCODER_DIRECTIONS.map((direction) => `${ENCODER} ${side} ${direction}`),
);

/** One position name for each legend, such as `top TAB`. */
function positionNames(row: string, legends: readonly string[]): string[] {
  return legends.map((legend) => `${row} ${legend}`);
}

/** The base layer legend of each shared position, in comparison order. */
const POSITION_NAMES: readonly string[] = [
  ...positionNames(TOP_ROW, TOP_LEGENDS),
  ...positionNames(HOME_ROW, HOME_LEGENDS),
  ...positionNames(LOW_ROW, LOW_LEGENDS),
  ...positionNames(THUMB, ["L1", "L2", "L3", "R1", "R2", "R3"]),
];

/**
 * The name of each wireless Sofle position, in position order: the row, and
 * then the base layer legend. The shared keys of the rows of letters carry the
 * names that `POSITION_NAMES` gives them. Each thumb carries its own base layer
 * legend, left to right, because the Corne names cannot tell 10 thumbs apart.
 * The two encoder pushes stand in the middle of the bottom row of letters.
 */
const SOFLE_POSITION_NAMES: readonly string[] = [
  ...positionNames(NUMBER_ROW, ["BTN1", "1", "2", "3", "4", "5", "6", "7", "8", "9", "0", "BTN2"]),
  ...positionNames(TOP_ROW, TOP_LEGENDS),
  ...positionNames(HOME_ROW, HOME_LEGENDS),
  ...positionNames(LOW_ROW, LOW_LEGENDS.slice(0, SOFLE_COLUMNS)),
  ...ENCODER_SIDES.map((side) => `${ENCODER} ${side} ${PUSH}`),
  ...positionNames(LOW_ROW, LOW_LEGENDS.slice(SOFLE_COLUMNS)),
  ...positionNames(THUMB, ["LCTRL", "LALT", "LGUI", "BSPC", "NAV", "SYM", "SPACE", "RGUI", "RALT", "RCTRL"]),
];

/**
 * QMK keycode to ZMK binding, for every code that stands at a compared
 * position of either wireless keyboard.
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
  // The outer thumb modifiers of the Sofle. The Corne has no key for them.
  KC_LCTRL: "kp LCTRL",
  KC_LALT: "kp LALT",
  KC_RCTRL: "kp RCTRL",
  KC_RALT: "kp RALT",
  // The mouse keys at the two ends of the Sofle number row. The wireless Sofle
  // sets `CONFIG_ZMK_POINTING=y`, which `mkp` needs.
  KC_BTN1: "mkp LCLK",
  KC_BTN2: "mkp RCLK",
  // The encoder codes of the Sofle: the volume on the left encoder, and the
  // scroll wheel on the right one.
  KC_VOLU: "kp C_VOL_UP",
  KC_VOLD: "kp C_VOL_DN",
  KC_WH_U: "msc SCRL_UP",
  KC_WH_D: "msc SCRL_DOWN",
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
  // into a hold-tap behavior, which carries the timing. Each node takes one
  // list of trigger positions and one flavor, so each hand has two nodes:
  // `hml` and `hmr` for Control, Alt, and GUI, and `hsl` and `hsr` for Shift.
  // Only Shift gets Permissive Hold (`WIRED_PERMISSIVE_HOLD_MOD_TAPS`).
  "LCTL_T(KC_A)": "hml LCTRL A",
  "LALT_T(KC_S)": "hml LEFT_ALT S",
  "LGUI_T(KC_D)": "hml LEFT_GUI D",
  "LSFT_T(KC_F)": "hsl LEFT_SHIFT F",
  "RSFT_T(KC_J)": "hsr RIGHT_SHIFT J",
  "RGUI_T(KC_K)": "hmr RIGHT_GUI K",
  // The wired Sofle still sends right Alt on L until the Vial step of the
  // follow-up issue of issue #45. The wireless keyboards send left Alt, so the
  // export gives a named difference at L. That follow-up issue puts back
  // "LALT_T(KC_L)": "hmr LEFT_ALT L" with the new export.
  "RALT_T(KC_L)": "hmr RIGHT_ALT L",
  "RCTL_T(KC_SCOLON)": "hmr RCTRL SEMI",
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

/** The block of a Vial export that holds the keycodes of each layer. */
const LAYOUT_BLOCK = "layout";

/** The block of a Vial export that holds the two encoders of each layer. */
const ENCODER_LAYOUT_BLOCK = "encoder_layout";

/** The name of a block of a Vial export that this script reads. */
type VialBlockName = typeof LAYOUT_BLOCK | typeof ENCODER_LAYOUT_BLOCK;

/** A JSON object: a value of unknown type for each name. */
type JsonObject = { readonly [name: string]: unknown };

/** One layer of the `layout` block, after `checkVialLayer`: rows of keycodes. */
type VialLayer = readonly (readonly string[])[];

/**
 * Say whether a value is a list.
 *
 * `Array.isArray` narrows an `unknown` value to `any[]`, so each item of the
 * list is `any`. This guard narrows it to `readonly unknown[]`, so the compiler
 * makes the reader check each item before it uses the item.
 *
 * @param value A value from `JSON.parse`.
 * @returns True when the value is a list.
 */
function isList(value: unknown): value is readonly unknown[] {
  return Array.isArray(value);
}

/**
 * Say whether a value is a JSON object: not null, and not a list.
 *
 * @param value A value from `JSON.parse`.
 * @returns True when the value is a JSON object.
 */
function isJsonObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !isList(value);
}

/**
 * Name the kind of a JSON value, for an error message.
 *
 * `typeof` gives `object` for null, for a list, and for a JSON object. This
 * function tells the three apart.
 *
 * @param value A value from `JSON.parse`.
 * @returns `null`, `array`, or the `typeof` of the value.
 */
function jsonKind(value: unknown): string {
  if (value === null) return "null";
  if (isList(value)) return "array";
  return typeof value;
}

/**
 * Stop the run unless one key of a Vial export holds its keycode as a string.
 *
 * A list such as `["KC_A"]` turns into the text `KC_A` when it is used as a
 * name. So without this check, such a key reads as the keycode that it holds.
 *
 * @param code One key of the export.
 * @throws If the key is not a string.
 */
function checkKeycode(code: unknown): asserts code is string {
  if (typeof code !== "string") {
    throw new Error(`expected a QMK keycode string, got ${jsonKind(code)}`);
  }
}

/**
 * Give the layers of one block of a parsed Vial export.
 *
 * `JSON.parse` gives `any`, which the compiler does not check. The caller keeps
 * the parse result as `unknown`, and this function narrows it. It checks only
 * the export and the block, and the reader of each layer checks that layer.
 *
 * @param exported The parsed text of the `.vil` file. It can be any JSON value.
 * @param block The name of the block, such as `layout`.
 * @returns Each layer of the block, in the order of the export. A layer past
 *   the end of the list is undefined, and its reader names it.
 * @throws If the export is not a JSON object, or if the block is missing or is
 *   not a list.
 */
export function vialBlock(exported: unknown, block: VialBlockName): readonly unknown[] {
  if (!isJsonObject(exported)) {
    throw new Error(`expected the Vial export to be a JSON object, got ${jsonKind(exported)}`);
  }
  const layers = exported[block];
  if (!isList(layers)) {
    throw new Error(
      `expected the ${block} block of the Vial export to be a list of layers, got ${jsonKind(layers)}`,
    );
  }
  return layers;
}

/** Every QMK keycode that names a layer, in the form the Vial export writes. */
const LAYER_SWITCH = /^(?:MO|TO|TG|TT|DF|OSL)\((\d+)\)$|^(?:LT|LM)\((\d+),/;

/**
 * Find every Sofle layer that a Sofle key reaches.
 *
 * This function checks the shape of each layer, not only of the layers that
 * `LAYER_PAIRS` names, because a key on any layer can turn on a layer.
 *
 * @param layout The layers of the `layout` block, as `vialBlock` gives them.
 * @returns The layer numbers, sorted, with no repeats.
 * @throws If a layer is not the shape a Sofle export has, or if a key does not
 *   hold its keycode as a string.
 */
export function layerReferences(layout: readonly unknown[]): number[] {
  const found = new Set<number>();
  for (const layer of layout) {
    checkVialLayer(layer);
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
 * Stop the run unless one Vial layer has the shape that a Sofle export has.
 *
 * A row must be a list, not only a value with a length: a string of 6
 * characters has a length of 6 too.
 *
 * @param layer One layer of the `layout` block, not yet checked: it must be 10
 *   rows of 6 keycodes.
 * @throws If the layer is missing, or is not the shape a Sofle export has, or
 *   if a key does not hold its keycode as a string. An export that holds fewer
 *   layers than `LAYER_PAIRS` names arrives here with nothing, and a layer
 *   nobody read is a comparison nobody made.
 */
function checkVialLayer(layer: unknown): asserts layer is VialLayer {
  if (!isList(layer)) {
    throw new Error(
      `expected ${SOFLE_ROWS * 2} matrix rows, got ${jsonKind(layer)} — the export holds no such layer`,
    );
  }
  if (layer.length !== SOFLE_ROWS * 2) {
    throw new Error(`expected ${SOFLE_ROWS * 2} matrix rows, got ${layer.length}`);
  }
  for (const row of layer) {
    if (!isList(row)) {
      throw new Error(`expected ${SOFLE_COLUMNS} columns in every row, got ${jsonKind(row)}`);
    }
    if (row.length !== SOFLE_COLUMNS) {
      throw new Error(`expected ${SOFLE_COLUMNS} columns in every row, got ${row.length}`);
    }
    for (const code of row) checkKeycode(code);
  }
}

/**
 * Lay one Vial layer out the way the keys sit under the hands.
 *
 * The export holds the left half in matrix order and the right half in the
 * mirror of it, so the right half arrives from the outer column inward.
 *
 * @param layer One layer of the `layout` block, not yet checked: it must be 10
 *   rows of 6 keycodes.
 * @returns 5 rows of 12 keycodes, left outer column first.
 * @throws If the layer is missing, or is not the shape a Sofle export has. An
 *   export that holds fewer layers than `LAYER_PAIRS` names arrives here with
 *   nothing, and a layer nobody read is a comparison nobody made.
 */
export function physicalRows(layer: unknown): string[][] {
  checkVialLayer(layer);
  return Array.from({ length: SOFLE_ROWS }, (_, r) => [
    ...layer[r],
    ...[...layer[r + SOFLE_ROWS]].reverse(),
  ]);
}

/**
 * Take the 42 keycodes of one Vial layer that the Corne also has, before any
 * translation.
 *
 * @param layer One layer of the `layout` block, not yet checked.
 * @returns 42 QMK keycodes, in the order the Corne keymap writes them.
 * @throws If the layer is missing or is not the shape a Sofle export has.
 */
function sharedCodes(layer: unknown): string[] {
  const rows = physicalRows(layer);
  const codes = [
    ...ALPHA_ROWS.flatMap((r) => rows[r]),
    ...LEFT_THUMBS.map((i) => rows[THUMB_ROW][i]),
    ...RIGHT_THUMBS.map((i) => rows[THUMB_ROW][i]),
  ];
  if (codes.length !== SHARED_PER_LAYER) {
    throw new Error(`expected ${SHARED_PER_LAYER} shared keys, got ${codes.length}`);
  }
  return codes;
}

/**
 * Take the 42 keys of one Vial layer that the Corne also has.
 *
 * @param layer One layer of the `layout` block, not yet checked.
 * @returns 42 ZMK bindings, in the order the Corne keymap writes them.
 * @throws If the layer is missing or is not the shape a Sofle export has, or if
 *   a keycode has no translation.
 */
export function sharedBindings(layer: unknown): string[] {
  return sharedCodes(layer).map(translate);
}

/**
 * The wireless Sofle position of each of the 42 shared positions, in Corne
 * order. The Corne selection of `sharedCodes` runs over a layer of cell keys,
 * and each cell that it gives goes to its position in `SOFLE_MATRIX_ORDER`. So
 * the Corne order and the Sofle order come from one selection and one table.
 */
const SOFLE_SHARED_POSITIONS: readonly number[] = sharedCodes(cellKeyLayer()).map((key) =>
  SOFLE_MATRIX_ORDER.findIndex((cell) => cellKey(cell) === key),
);

/**
 * Take all 60 keys of one Vial layer, in the order of the wireless Sofle.
 *
 * `SOFLE_MATRIX_ORDER` gives the matrix cell of each position. The encoder
 * pushes are keys too, at position 42 and position 43.
 *
 * @param layer One layer of the `layout` block, not yet checked.
 * @returns 60 ZMK bindings, in the order the wireless Sofle keymap writes them.
 * @throws If the layer is missing or is not the shape a Sofle export has, or if
 *   a keycode has no translation.
 */
export function sofleBindings(layer: unknown): string[] {
  checkVialLayer(layer);
  return SOFLE_MATRIX_ORDER.map(([row, column]) => translate(layer[row][column]));
}

/**
 * Take the 42 bindings of one wireless Sofle layer that the Corne also has.
 *
 * A comparison of a wireless Sofle layer against a Corne layer uses this.
 *
 * @param layer The 60 bindings of one layer of the wireless Sofle keymap.
 * @returns 42 bindings, in the order the Corne keymap writes them.
 * @throws If the layer does not hold 60 bindings.
 */
export function sofleSharedBindings(layer: readonly string[]): string[] {
  if (layer.length !== SOFLE_KEYS) {
    throw new Error(`expected ${SOFLE_KEYS} Sofle bindings, got ${layer.length}`);
  }
  return SOFLE_SHARED_POSITIONS.map((position) => layer[position]);
}

/**
 * Read the two encoders of one layer of the Vial `encoder_layout` block.
 *
 * Vial writes each encoder as `[counterclockwise, clockwise]`: `vial_get_encoder`
 * in `vial-qmk/quantum/vial.c` reads `dynamic_keymap_get_encoder(layer, idx, 0)`
 * first, and the third parameter of that function is `bool clockwise`. Encoder
 * 0 is the left encoder.
 *
 * @param layer One layer of the `encoder_layout` block, not yet checked: it
 *   must be 2 encoders of 2 keycodes.
 * @returns 4 ZMK bindings, in the order of `ENCODER_NAMES`: each encoder,
 *   left first, clockwise first.
 * @throws If the layer is missing, or is not 2 encoders of 2 keycodes, or if a
 *   keycode is not a string or has no translation. An `encoder_layout` block
 *   that holds fewer layers than `LAYER_PAIRS` names sends nothing here, and an
 *   encoder nobody read is a comparison nobody made.
 */
export function vialEncoders(layer: unknown): string[] {
  if (!isList(layer)) {
    throw new Error(
      `expected ${SOFLE_ENCODERS} encoders, got ${jsonKind(layer)} — the export holds no such encoder layer`,
    );
  }
  if (layer.length !== SOFLE_ENCODERS) {
    throw new Error(`expected ${SOFLE_ENCODERS} encoders, got ${layer.length}`);
  }
  return layer.flatMap((encoder) => {
    if (!isList(encoder) || encoder.length !== ENCODER_DIRECTIONS.length) {
      const found = isList(encoder) ? encoder.length : jsonKind(encoder);
      throw new Error(`expected ${ENCODER_DIRECTIONS.length} directions for each encoder, got ${found}`);
    }
    const [counterclockwise, clockwise] = encoder;
    checkKeycode(counterclockwise);
    checkKeycode(clockwise);
    return [translate(clockwise), translate(counterclockwise)];
  });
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

// ---------------------------------------------------------------------------
// Devicetree reader
// ---------------------------------------------------------------------------

/** The markers of the two comment forms of devicetree. */
const LINE_COMMENT_START = "//";
const BLOCK_COMMENT_START = "/*";
const BLOCK_COMMENT_END = "*/";

/** The quotes that start a string and a character literal. */
const QUOTES = `"'`;

/** The mark in a string or a character literal that escapes the next character. */
const ESCAPE = "\\";

/** The patterns for line ends and blank text that the two passes use. */
const WINDOWS_LINE_END = /\r\n/g;
const NOT_NEWLINE = /[^\n]/g;
const BLANK = /\s/;
const WHITESPACE_RUN = /\s+/g;

/** The mark at the end of a line that joins the next line to it. */
const CONTINUATION = "\\";

/**
 * A `\` at the end of a line, with any blanks after it. The C preprocessor
 * joins the next line to such a line, and gives a warning for the blanks.
 */
const SPLICE = /\\[ \t\f\v]*$/;

/** Each character that a property name or a node name can hold. */
const NAME_CHARACTERS = "A-Za-z0-9,._+\\-#?@";
const NAME_CHARACTER = new RegExp(`[${NAME_CHARACTERS}]`);

/** A label, such as `hm` in `hm: homerow_mods { ... };` or `kp` in `&kp`. */
const LABEL = /^[A-Za-z_][A-Za-z0-9_]*$/;

/**
 * The name of a root block, the mark that starts a reference, and the mark
 * before a unit address.
 */
const ROOT_NAME = "/";
const REFERENCE = "&";
const UNIT_ADDRESS_MARK = "@";

/** The mark between two node names of a devicetree path, as in `/wrapper/keymap`. */
const PATH_SEPARATOR = "/";

/**
 * The characters that end a cell array too early when they stand outside the
 * parentheses of a cell. Each one means that a `>` is missing.
 */
const CELL_BREAKERS = '<;{}[]"';

/** A byte string token: one or more pairs of hex digits. */
const HEX_PAIRS = /^(?:[0-9A-Fa-f]{2})+$/;

/** What an error names when the text stops before the reader expected. */
const END_OF_FILE = "the end of the file";
const END_OF_LINE = "the end of the line";

/**
 * A line that can hold a preprocessor directive: `#` as its first non-blank
 * character, then a word that no name character follows. The first group is
 * the word, and the second group is the rest of the line.
 */
const DIRECTIVE_LINE = new RegExp(`^\\s*#\\s*([A-Za-z_]+)(?![${NAME_CHARACTERS}])(.*)$`);

/**
 * The text after `#define`: the macro name, a `(` that makes the macro
 * function-like, and the value.
 */
const DEFINE_BODY = /^\s+([A-Za-z_][A-Za-z0-9_]*)(\()?(.*)$/;

const INCLUDE_DIRECTIVE = "include";

/**
 * The text after `#include` that names a file in quotes, such as
 * ` "homerow-mods.dtsi"`. The preprocessor looks for that file beside the file
 * that includes it.
 */
const QUOTED_INCLUDE = /^\s*"([^"]+)"\s*$/;

/**
 * The text after `#include` that names a file in angle brackets, such as
 * ` <behaviors.dtsi>`. That is a file of ZMK or of Zephyr, which no keyboard
 * repository holds.
 */
const SYSTEM_INCLUDE = /^\s*<[^>]+>\s*$/;
const DEFINE_DIRECTIVE = "define";

/**
 * The directives that change which text counts, or what a name means from one
 * line on. The reader evaluates none of them.
 */
const UNEVALUATED_DIRECTIVES: ReadonlySet<string> = new Set([
  "if",
  "ifdef",
  "ifndef",
  "elif",
  "elifdef",
  "elifndef",
  "else",
  "endif",
  "undef",
]);

/** Every directive name of the C preprocessor. A `#` word outside it is a property. */
const DIRECTIVES: ReadonlySet<string> = new Set([
  INCLUDE_DIRECTIVE,
  DEFINE_DIRECTIVE,
  ...UNEVALUATED_DIRECTIVES,
  "include_next",
  "import",
  "error",
  "warning",
  "pragma",
  "line",
  "ident",
  "sccs",
  "assert",
  "unassert",
]);

/** The three kinds of value that a devicetree property can hold. */
const CELLS = "cells";
const STRING = "string";
const BYTES = "bytes";

/**
 * One value of a devicetree property, as the file writes it.
 *
 * A cell array keeps each cell as a token of text. A parenthesized expression,
 * such as `(GPIO_ACTIVE_HIGH | GPIO_PULL_UP)` or `LC(MINUS)`, is one token. A
 * string keeps its escape sequences as the file writes them. A byte string
 * holds one token of two hex digits for each byte.
 */
export type DevicetreeValue =
  | { readonly kind: typeof CELLS; readonly cells: readonly string[] }
  | { readonly kind: typeof STRING; readonly text: string }
  | { readonly kind: typeof BYTES; readonly bytes: readonly string[] };

/** One property of a devicetree node. */
export interface DevicetreeProperty {
  /** The name, such as `bindings` or `#binding-cells`. */
  readonly name: string;
  /**
   * The values in file order. A boolean property, such as `global-quick-tap;`,
   * holds no value.
   */
  readonly values: readonly DevicetreeValue[];
  /** The line that holds the name. The first line of the file is line 1. */
  readonly line: number;
}

/** One node of a devicetree. A top-level block is a node too. */
export interface DevicetreeNode {
  /**
   * The name without its unit address. A root block has the name `/`. A
   * reference override has the name that the file writes, such as `&sensors`.
   */
  readonly name: string;
  /** The label before the name, such as `hm` in `hm: homerow_mods { ... };`. */
  readonly label: string | undefined;
  /** The text after the `@` of the name, such as `74` in `trackpad@74`. */
  readonly unitAddress: string | undefined;
  /** The properties in file order. */
  readonly properties: readonly DevicetreeProperty[];
  /** The child nodes in file order. */
  readonly children: readonly DevicetreeNode[];
  /** The line that holds the name. The first line of the file is line 1. */
  readonly line: number;
}

/** What the reader found in one devicetree source. */
export interface Devicetree {
  /**
   * Each top-level block, in file order: each root block `/ { ... };` and each
   * reference override `&label { ... };`.
   *
   * The reader does not merge the blocks. The devicetree compiler merges them
   * into one tree, and a merge must decide which of two values wins. The reader
   * decides nothing that the file does not say. So a caller that looks for a
   * node looks through every block.
   */
  readonly blocks: readonly DevicetreeNode[];
  /** Each object-like `#define`, as its name and the text of its value. */
  readonly defines: ReadonlyMap<string, string>;
  /**
   * Each file that a quoted `#include` names, in file order, as the file
   * writes it. The path is relative to the file that includes it.
   */
  readonly includes: readonly string[];
  /**
   * For each entry of `includes`, in the same order, each object-like
   * `#define` that stands before its `#include` line. The preprocessor gives
   * an included file these defines and no define that stands after the line.
   */
  readonly includeDefines: readonly ReadonlyMap<string, string>[];
}

/** The words that start each message of the reader, with the line. */
function atLine(line: number): string {
  return `devicetree line ${line}`;
}

/**
 * Join each line that ends in a `\` to the next line, as the C preprocessor
 * does before it reads a comment.
 *
 * The join removes the `\`, the blanks after it, and the newline, so one
 * logical line can hold the text of many lines of the file. After each logical
 * line, an empty line stands for each newline that the join removed. So each
 * logical line starts on its line of the file. Text from a joined line reads
 * as text of the first line of its logical line.
 *
 * @param text The text of the file, with plain line ends.
 * @returns The joined text, with as many lines as the file.
 * @throws If the last line of the file ends in a `\`, because the line that
 *   the `\` joins is not there.
 */
function joinLines(text: string): string {
  const fileLines = text.split("\n");
  const joinedLines: string[] = [];
  let joined = "";
  let start = 0;
  for (let i = 0; i < fileLines.length; i += 1) {
    const splice = SPLICE.exec(fileLines[i]);
    if (splice === null) {
      joinedLines.push(joined + fileLines[i], ...new Array<string>(i - start).fill(""));
      joined = "";
      start = i + 1;
    } else if (i === fileLines.length - 1) {
      throw new Error(
        `${atLine(start + 1)}: expected a line after the "${CONTINUATION}" at the end of line ${i + 1}, ` +
          `found ${END_OF_FILE}`,
      );
    } else {
      joined += fileLines[i].slice(0, splice.index);
    }
  }
  return joinedLines.join("\n");
}

/**
 * Find the end of a string or a character literal.
 *
 * @param text The text that `joinLines` gives.
 * @param open The position of the quote that starts the literal.
 * @returns The position after the quote that ends the literal. When no quote
 *   of its kind ends it on its line, the position of the newline or of the end
 *   of the text.
 */
function literalEnd(text: string, open: number): number {
  const quote = text[open];
  let pos = open + 1;
  while (pos < text.length && text[pos] !== quote && text[pos] !== "\n") {
    pos += text[pos] === ESCAPE ? 2 : 1;
  }
  return text[pos] === quote ? pos + 1 : pos;
}

/**
 * Read the text from left to right, and put blanks in place of each comment,
 * as the C preprocessor does.
 *
 * The read knows four kinds of text:
 *
 * - A line comment runs from `//` to the end of its line.
 * - A block comment runs from `/*` to the next `*\/`, over many lines when
 *   necessary.
 * - A string starts at `"`, and a character literal starts at `'`. Each one
 *   runs to the next quote of its kind, and a `\` in it escapes the next
 *   character. When no such quote follows on its line, it runs to the end of
 *   the line. The preprocessor for assembler, which reads devicetree, does the
 *   same with no error. So a lone `'`, as in `it's`, starts a literal too.
 * - Each other character is text.
 *
 * So a comment marker in a string, in a character literal, or in a comment
 * starts no comment. A blank takes the place of each character of a comment,
 * and each newline in a block comment stays, so every line keeps its number.
 *
 * @param text The text that `joinLines` gives.
 * @returns The text without its comments, and the number of each line whose
 *   end stands in a block comment.
 * @throws On a block comment with no end, with the line where it starts.
 */
function removeComments(text: string): { text: string; commentLineEnds: ReadonlySet<number> } {
  const parts: string[] = [];
  const commentLineEnds = new Set<number>();
  let line = 1;
  let pos = 0;
  while (pos < text.length) {
    const start = pos;
    let comment = true;
    if (text.startsWith(LINE_COMMENT_START, pos)) {
      pos = text.indexOf("\n", pos);
      if (pos < 0) pos = text.length;
    } else if (text.startsWith(BLOCK_COMMENT_START, pos)) {
      const end = text.indexOf(BLOCK_COMMENT_END, pos + BLOCK_COMMENT_START.length);
      if (end < 0) {
        throw new Error(
          `${atLine(line)}: expected "${BLOCK_COMMENT_END}" to close the comment that starts on this line, ` +
            `found ${END_OF_FILE}`,
        );
      }
      pos = end + BLOCK_COMMENT_END.length;
    } else {
      comment = false;
      pos = QUOTES.includes(text[pos]) ? literalEnd(text, pos) : pos + 1;
    }
    const item = text.slice(start, pos);
    for (const character of item) {
      if (character !== "\n") continue;
      if (comment) commentLineEnds.add(line);
      line += 1;
    }
    parts.push(comment ? item.replace(NOT_NEWLINE, " ") : item);
  }
  return { text: parts.join(""), commentLineEnds };
}

/**
 * The first pass: join the continued lines, and remove the comments and the
 * directives, line for line.
 *
 * The pass follows the order of the C preprocessor. First `joinLines` joins
 * each line that ends in a `\` to the next line. Then `removeComments` reads
 * the text from left to right and removes each comment. Then the pass reads
 * each directive line. The preprocessor reads a block comment as one blank,
 * with its newlines. So a block comment that runs past the end of a directive
 * line carries the directive on to the line where the comment ends.
 *
 * @param source The whole text of the file.
 * @returns The text with blanks in place of each comment and each directive,
 *   so that every line keeps its number, each object-like `#define`, each
 *   file that a quoted `#include` names, and for each of those files the
 *   `#define`s that stand before its line.
 * @throws On a `\` at the end of the file, on a block comment with no end, and
 *   on a directive that the reader does not evaluate or support.
 */
function preprocess(source: string): {
  text: string;
  defines: Map<string, string>;
  includes: string[];
  includeDefines: Map<string, string>[];
} {
  const { text, commentLineEnds } = removeComments(joinLines(source.replace(WINDOWS_LINE_END, "\n")));
  const lines = text.split("\n");
  const defines = new Map<string, string>();
  const includes: string[] = [];
  const includeDefines: Map<string, string>[] = [];
  for (let i = 0; i < lines.length; i += 1) {
    const match = DIRECTIVE_LINE.exec(lines[i]);
    if (match === null || !DIRECTIVES.has(match[1])) continue;
    const line = i + 1;
    let rest = match[2];
    lines[i] = "";
    while (commentLineEnds.has(i + 1)) {
      i += 1;
      rest = `${rest} ${lines[i]}`;
      lines[i] = "";
    }
    readDirective(match[1], rest, line, defines, includes);
    if (includes.length > includeDefines.length) includeDefines.push(new Map(defines));
  }
  return { text: lines.join("\n"), defines, includes, includeDefines };
}

/**
 * Obey one preprocessor directive, or stop the read.
 *
 * @param word The directive name, such as `define`.
 * @param rest The text after the name, with each joined line, and each line
 *   that a block comment carries the directive on to.
 * @param line The line of the directive.
 * @param defines The map that each object-like `#define` goes into.
 * @param includes The list that each file of a quoted `#include` goes into.
 * @throws On each directive except `#include` and an object-like `#define`,
 *   on a `#define` that gives one name a second value, and on an `#include`
 *   that names no file in quotes or in angle brackets.
 */
function readDirective(
  word: string,
  rest: string,
  line: number,
  defines: Map<string, string>,
  includes: string[],
): void {
  if (word === INCLUDE_DIRECTIVE) {
    const quoted = QUOTED_INCLUDE.exec(rest);
    if (quoted !== null) includes.push(quoted[1]);
    else if (!SYSTEM_INCLUDE.test(rest)) {
      throw new Error(
        `${atLine(line)}: the reader cannot read #${INCLUDE_DIRECTIVE} ${rest.trim()}, ` +
          "which names no file in quotes or in angle brackets",
      );
    }
    return;
  }
  if (UNEVALUATED_DIRECTIVES.has(word)) {
    throw new Error(
      `${atLine(line)}: the reader does not evaluate #${word}, and a file read without it is a file that nobody read`,
    );
  }
  if (word !== DEFINE_DIRECTIVE) throw new Error(`${atLine(line)}: the reader does not support #${word}`);

  const match = DEFINE_BODY.exec(rest);
  if (match === null) {
    const next = rest.trim().split(WHITESPACE_RUN)[0];
    throw new Error(
      `${atLine(line)}: expected a macro name after #${DEFINE_DIRECTIVE}, found ${next ? `"${next}"` : END_OF_LINE}`,
    );
  }
  const [, name, parenthesis, body] = match;
  if (parenthesis !== undefined) {
    throw new Error(
      `${atLine(line)}: the reader does not expand macros, so it cannot read the function-like #${DEFINE_DIRECTIVE} ${name}`,
    );
  }
  const value = body.trim().replace(WHITESPACE_RUN, " ");
  const earlier = defines.get(name);
  if (earlier !== undefined && earlier !== value) {
    throw new Error(
      `${atLine(line)}: #${DEFINE_DIRECTIVE} ${name} again, with the value "${value}" in place of "${earlier}" — ` +
        `nobody can tell which value a use of ${name} means`,
    );
  }
  defines.set(name, value);
}

/**
 * Split a node name at its `@` into the name and the unit address.
 *
 * @param word The node name as the file writes it, such as `trackpad@74`.
 * @param line The line of the name, for the error.
 * @returns The name, and the unit address or undefined.
 * @throws If the `@` has no name before it or no unit address after it.
 */
function splitUnitAddress(word: string, line: number): [string, string | undefined] {
  const at = word.indexOf(UNIT_ADDRESS_MARK);
  if (at < 0) return [word, undefined];
  const name = word.slice(0, at);
  const unitAddress = word.slice(at + 1);
  if (name.length === 0 || unitAddress.length === 0) {
    throw new Error(
      `${atLine(line)}: expected a node name and a unit address around "${UNIT_ADDRESS_MARK}", found "${word}"`,
    );
  }
  return [name, unitAddress];
}

/**
 * The second pass: read the grammar of text that holds no comment and no
 * directive.
 *
 * @param text The text that `preprocess` gives.
 * @returns The top-level blocks, in file order.
 * @throws On any text that breaks the grammar, with the line and what the
 *   reader expected there.
 */
function parseBlocks(text: string): DevicetreeNode[] {
  let pos = 0;
  let line = 1;

  const skipSpace = (): void => {
    while (pos < text.length && BLANK.test(text[pos])) {
      if (text[pos] === "\n") line += 1;
      pos += 1;
    }
  };

  const failAt = (where: number, expected: string, found: string): never => {
    throw new Error(`${atLine(where)}: expected ${expected}, found ${found}`);
  };

  /** Stop the read, and name the next word or character after any blank. */
  const fail = (expected: string): never => {
    skipSpace();
    if (pos >= text.length) return failAt(line, expected, END_OF_FILE);
    let end = pos;
    while (end < text.length && NAME_CHARACTER.test(text[end])) end += 1;
    return failAt(line, expected, `"${text.slice(pos, Math.max(end, pos + 1))}"`);
  };

  const expect = (character: string, expected: string): void => {
    skipSpace();
    if (text[pos] !== character) fail(expected);
    pos += 1;
  };

  const readName = (): string => {
    const start = pos;
    while (pos < text.length && NAME_CHARACTER.test(text[pos])) pos += 1;
    return text.slice(start, pos);
  };

  /** One cell. A cell with parentheses runs to its balanced `)`. */
  const readCell = (property: string, openLine: number): string => {
    const start = pos;
    const cellLine = line;
    let depth = 0;
    while (pos < text.length) {
      const character = text[pos];
      if (depth === 0 && (BLANK.test(character) || character === ">")) break;
      if (depth === 0 && CELL_BREAKERS.includes(character)) {
        fail(`">" to close the cell array of ${property} from line ${openLine}`);
      }
      if (character === "(") depth += 1;
      if (character === ")") {
        if (depth === 0) fail(`"(" before ")" in the cell array of ${property}`);
        depth -= 1;
      }
      if (character === "\n") line += 1;
      pos += 1;
    }
    if (depth > 0) fail(`")" to close the parenthesis from line ${cellLine}`);
    return text.slice(start, pos).replace(WHITESPACE_RUN, " ");
  };

  const readCells = (property: string, openLine: number): string[] => {
    const cells: string[] = [];
    for (;;) {
      skipSpace();
      if (pos >= text.length) fail(`">" to close the cell array of ${property} from line ${openLine}`);
      if (text[pos] === ">") {
        pos += 1;
        return cells;
      }
      cells.push(readCell(property, openLine));
    }
  };

  const readString = (property: string, openLine: number): string => {
    const start = pos;
    while (pos < text.length && text[pos] !== '"') {
      if (text[pos] === "\\") pos += 1;
      if (text[pos] === "\n") line += 1;
      pos += 1;
    }
    if (pos >= text.length) fail(`'"' to close the string of ${property} from line ${openLine}`);
    const value = text.slice(start, pos);
    pos += 1;
    return value;
  };

  const readBytes = (property: string, openLine: number): string[] => {
    const start = pos;
    while (pos < text.length && text[pos] !== "]") {
      if (text[pos] === "\n") line += 1;
      pos += 1;
    }
    if (pos >= text.length) fail(`"]" to close the byte string of ${property} from line ${openLine}`);
    const tokens = text.slice(start, pos).split(WHITESPACE_RUN).filter((t) => t.length > 0);
    pos += 1;
    const bytes: string[] = [];
    for (const token of tokens) {
      if (!HEX_PAIRS.test(token)) {
        failAt(openLine, `pairs of hex digits in the byte string of ${property}`, `"${token}"`);
      }
      for (let i = 0; i < token.length; i += 2) bytes.push(token.slice(i, i + 2));
    }
    return bytes;
  };

  const readValue = (property: string): DevicetreeValue => {
    skipSpace();
    const openLine = line;
    const opener = text[pos];
    if (opener !== "<" && opener !== '"' && opener !== "[") {
      return fail(`"<", '"', or "[" to start a value of ${property}`);
    }
    pos += 1;
    if (opener === "<") return { kind: CELLS, cells: readCells(property, openLine) };
    if (opener === '"') return { kind: STRING, text: readString(property, openLine) };
    return { kind: BYTES, bytes: readBytes(property, openLine) };
  };

  /** The body of one node, from after its `{` to after its `};`. */
  const readNode = (
    name: string,
    label: string | undefined,
    unitAddress: string | undefined,
    openLine: number,
  ): DevicetreeNode => {
    const properties: DevicetreeProperty[] = [];
    const children: DevicetreeNode[] = [];
    for (;;) {
      skipSpace();
      if (pos >= text.length) fail(`"}" to close the node ${name} from line ${openLine}`);
      if (text[pos] === "}") {
        pos += 1;
        expect(";", `";" after the "}" of the node ${name}`);
        return { name, label, unitAddress, properties, children, line: openLine };
      }

      const itemLine = line;
      let word = readName();
      if (word.length === 0) fail(`a property, a node, or "}" in the node ${name}`);
      skipSpace();

      let childLabel: string | undefined;
      if (text[pos] === ":") {
        if (!LABEL.test(word)) failAt(itemLine, 'a label of letters, digits, and "_" before ":"', `"${word}"`);
        childLabel = word;
        pos += 1;
        skipSpace();
        word = readName();
        if (word.length === 0) fail(`a node name after the label ${childLabel}`);
        skipSpace();
        if (text[pos] !== "{") fail(`"{" after the node name ${word}`);
      }

      if (text[pos] === "{") {
        pos += 1;
        const [childName, childUnit] = splitUnitAddress(word, itemLine);
        const twin = children.find((c) => c.name === childName && c.unitAddress === childUnit);
        if (twin !== undefined) {
          throw new Error(
            `${atLine(itemLine)}: the node ${name} holds the node ${word} twice, on line ${twin.line} and line ${itemLine}`,
          );
        }
        children.push(readNode(childName, childLabel, childUnit, itemLine));
        continue;
      }

      if (text[pos] !== ";" && text[pos] !== "=") fail(`"=", ";", or "{" after ${word}`);
      const twin = properties.find((p) => p.name === word);
      if (twin !== undefined) {
        throw new Error(
          `${atLine(itemLine)}: the node ${name} holds the property ${word} twice, on line ${twin.line} and line ${itemLine}`,
        );
      }
      const values: DevicetreeValue[] = [];
      if (text[pos] === "=") {
        pos += 1;
        for (;;) {
          values.push(readValue(word));
          skipSpace();
          if (text[pos] === ";") break;
          if (text[pos] !== ",") fail(`"," or ";" after a value of ${word}`);
          pos += 1;
        }
      }
      pos += 1;
      properties.push({ name: word, values, line: itemLine });
    }
  };

  const blocks: DevicetreeNode[] = [];
  for (;;) {
    skipSpace();
    if (pos >= text.length) return blocks;
    const blockLine = line;
    if (text[pos] === ROOT_NAME) {
      pos += 1;
      expect("{", `"{" after "${ROOT_NAME}"`);
      blocks.push(readNode(ROOT_NAME, undefined, undefined, blockLine));
    } else if (text[pos] === REFERENCE) {
      pos += 1;
      const label = readName();
      if (!LABEL.test(label)) {
        const expected = `a label after "${REFERENCE}"`;
        if (label.length > 0) failAt(blockLine, expected, `"${label}"`);
        fail(expected);
      }
      expect("{", `"{" after "${REFERENCE}${label}"`);
      blocks.push(readNode(`${REFERENCE}${label}`, undefined, undefined, blockLine));
    } else {
      fail(`"${ROOT_NAME} {" or "${REFERENCE}label {" to start a block`);
    }
  }
}

/**
 * Read devicetree source, such as a ZMK `.keymap` file or `.overlay` file.
 *
 * The reader works in two passes. The first pass removes the comments as the C
 * preprocessor does. It joins each line that ends in a `\` to the next line.
 * Then it reads the text from left to right, so a comment marker in a string,
 * in a character literal, or in a comment starts no comment. It puts a space
 * in place of each character of a comment and keeps each newline, so every
 * line keeps its number. Text from a joined line reads as text of the first
 * line that the join holds. A block comment with no end stops the read, and a
 * `\` at the end of the file stops it too. `removeComments` gives the details.
 * Then the first pass reads each preprocessor directive and puts an empty line
 * in its place:
 *
 * - `#include` goes away. The reader does not open the file that it names.
 *   It puts each file that a quoted `#include` names into `includes`, so a
 *   caller can read that file. A file in angle brackets belongs to ZMK or to
 *   Zephyr, so it stays out. An `#include` of neither form stops the read.
 * - `#define NAME VALUE` goes into `defines`. The reader puts the value in
 *   place of the name nowhere, so a node name or a cell keeps the text that
 *   the file writes.
 * - `#if`, `#ifdef`, `#ifndef`, `#elif`, `#else`, `#endif`, and `#undef` stop
 *   the read. The reader does not evaluate them, and a file read without them
 *   is a file that nobody read.
 * - Each other directive stops the read too.
 *
 * A directive is a line whose first non-blank character is `#`, and whose next
 * word is the name of a directive, with no name character after it. So
 * `#binding-cells = <2>;` is a property, not a directive, because `binding` is
 * not the name of a directive. The C preprocessor makes the same decision when
 * it reads devicetree source. A directive runs to the end of its joined line.
 * When a block comment runs past that end, the directive runs on to the line
 * where the comment ends, as in the C preprocessor.
 *
 * The second pass reads the grammar:
 *
 * - a root block `/ { ... };` and a reference override `&label { ... };`
 * - a node `[label:] name[@unit] { ... };`
 * - a boolean property `name;`
 * - a property with values `name = value[, value]*;`, where each value is a
 *   cell array `<...>`, a string `"..."`, or a byte string `[...]`
 *
 * A property name or a node name holds letters, digits, and `,._+-#?@`. One
 * node must not hold two properties with one name, or two child nodes with one
 * name, because the devicetree compiler refuses both.
 *
 * @param source The whole text of the file.
 * @returns The top-level blocks in file order, the `#define` values, and the
 *   file of each quoted `#include`.
 * @throws If the text breaks the grammar, with the line and what the reader
 *   expected there. The reader never skips text that it cannot read.
 */
export function readDevicetree(source: string): Devicetree {
  const { text, defines, includes, includeDefines } = preprocess(source);
  return { blocks: parseBlocks(text), defines, includes, includeDefines };
}

/** What an error calls each kind of value. */
const VALUE_NAMES: Readonly<Record<DevicetreeValue["kind"], string>> = {
  [CELLS]: "a cell array",
  [STRING]: "a string",
  [BYTES]: "a byte string",
};

/**
 * Turn a property of cell arrays into ZMK bindings.
 *
 * Each `&` reference starts a binding. The cells after it, up to the next
 * reference, are its parameters. So `<&kp TAB &hm LCTRL A>` gives `kp TAB` and
 * `hm LCTRL A`, and `<&msc SCRL_UP>, <&msc SCRL_DOWN>` gives `msc SCRL_UP` and
 * `msc SCRL_DOWN`. A binding does not continue from one cell array into the
 * next.
 *
 * @param property A property such as `bindings` or `sensor-bindings`.
 * @returns One binding for each reference, without its `&`, with one space
 *   between its words.
 * @throws If the property holds no value, a value that is not a cell array, or
 *   a cell array that does not start with a `&` reference.
 */
export function zmkBindings(property: DevicetreeProperty): string[] {
  return zmkBindingWords(property).map((words) => words.join(" "));
}

/**
 * Turn a property of cell arrays into ZMK bindings, each one as its words.
 *
 * `zmkBindings` gives the same bindings as text. A caller that must tell the
 * label from the parameters uses this, because a parameter in parentheses can
 * hold a space.
 *
 * @param property A property such as `bindings` or `sensor-bindings`.
 * @returns One list of words for each reference: the label without its `&`,
 *   and then each parameter.
 * @throws As `zmkBindings` throws.
 */
function zmkBindingWords(property: DevicetreeProperty): string[][] {
  const where = `${atLine(property.line)}: ${property.name}`;
  if (property.values.length === 0) throw new Error(`${where} holds no value, not a cell array of bindings`);
  const bindings: string[][] = [];
  for (const value of property.values) {
    if (value.kind !== CELLS) throw new Error(`${where} holds ${VALUE_NAMES[value.kind]}, not a cell array`);
    const [first] = value.cells;
    if (first === undefined || !first.startsWith(REFERENCE)) {
      throw new Error(
        `${where} holds a cell array that starts with ${first === undefined ? "nothing" : `"${first}"`}, ` +
          `not with a ${REFERENCE} reference`,
      );
    }
    for (const cell of value.cells) {
      if (cell.startsWith(REFERENCE)) {
        const label = cell.slice(REFERENCE.length);
        if (!LABEL.test(label)) throw new Error(`${where} holds the reference "${cell}", which names no label`);
        bindings.push([label]);
      } else {
        bindings[bindings.length - 1].push(cell);
      }
    }
  }
  return bindings;
}

/** Each node of the blocks and of every node under them, in file order. */
function* eachNode(nodes: readonly DevicetreeNode[]): Generator<DevicetreeNode> {
  for (const node of nodes) {
    yield node;
    yield* eachNode(node.children);
  }
}

/** One node of a devicetree, with the block that holds it and its place in that block. */
interface PlacedNode {
  readonly node: DevicetreeNode;
  /** The top-level block that holds the node. */
  readonly block: DevicetreeNode;
  /**
   * Each node from a child of the block down to the node, the node last. The
   * list is empty when the node is the block.
   */
  readonly lineage: readonly DevicetreeNode[];
}

/**
 * Each node of the blocks and of every node under them, in file order, with
 * its block and its lineage. `eachNode` gives the same nodes without them.
 */
function* eachPlacedNode(blocks: readonly DevicetreeNode[]): Generator<PlacedNode> {
  function* walk(block: DevicetreeNode, node: DevicetreeNode, lineage: DevicetreeNode[]): Generator<PlacedNode> {
    yield { node, block, lineage };
    for (const child of node.children) yield* walk(block, child, [...lineage, child]);
  }
  for (const block of blocks) yield* walk(block, block, []);
}

/** The name of a node with its unit address, as a devicetree path writes it. */
function pathName(node: DevicetreeNode): string {
  return node.unitAddress === undefined ? node.name : `${node.name}${UNIT_ADDRESS_MARK}${node.unitAddress}`;
}

/**
 * Follow a path down from a block, as far as the block holds its nodes.
 *
 * @param block A top-level block.
 * @param path The name of each node below the block, with its unit address,
 *   from the top down.
 * @returns The node of the block at each step of the path, in order. The list
 *   stops at the first step that the block does not hold.
 */
function nodesAlong(block: DevicetreeNode, path: readonly string[]): DevicetreeNode[] {
  const found: DevicetreeNode[] = [];
  let node = block;
  for (const name of path) {
    const next = node.children.find((child) => pathName(child) === name);
    if (next === undefined) break;
    found.push(next);
    node = next;
  }
  return found;
}

/** Say whether a node carries the given `compatible` string, alone or in a list. */
function carriesCompatible(node: DevicetreeNode, compatible: string): boolean {
  return node.properties.some(
    (p) => p.name === COMPATIBLE && p.values.some((v) => v.kind === STRING && v.text === compatible),
  );
}

/**
 * Run an action, and put more words around the message of each error it
 * throws. The first error stays on the new one as its `cause`.
 *
 * @param action The work to run.
 * @param context Gives the new message from the message of the error.
 * @returns What the action returns.
 */
function withContext<T>(action: () => T, context: (message: string) => string): T {
  try {
    return action();
  } catch (error) {
    throw new Error(context(error instanceof Error ? error.message : String(error)), { cause: error });
  }
}

/**
 * The end of each message about a block that changes a node that the reader
 * reads. The devicetree compiler merges the blocks, and the reader does not.
 */
const NO_MERGE = "and the reader merges no blocks, so it cannot read the result";

/** The words that the messages of `refuseMerges` use for the node that it checks. */
interface NodeWords {
  /** The node, such as "keymap". A message puts "the" before it. */
  readonly node: string;
  /**
   * A child of the node, such as "layer". A message puts "the" before it and
   * the name of the child after it, such as "the layer DEF". Without it, a
   * message says "a node under the" node, such as "a node under the behavior
   * scroll".
   */
  readonly child?: string;
}

/**
 * Stop the run when a block other than the block of a node can change the node
 * or a node under it.
 *
 * The devicetree compiler merges the blocks into one tree, and the later value
 * wins. The reader merges no blocks, so it reads the node from the one block
 * that holds it. Each of these blocks can change what that block says, so each
 * one stops the run:
 *
 * - A reference override `&label { ... };` whose label is on the node, on a
 *   node under it, or on a node that holds it, in any root block. An override
 *   of a node that holds the node can hold a node of the same name, and the
 *   compiler merges it into the node.
 * - Another root block that holds a node at the path of the node, before or
 *   after the block of the node. The path is the name of each node from the
 *   root down, with its unit address, such as `/keymap`.
 *
 * The node must be in a root block. The reader cannot tell which node the label
 * of a reference override names, so it cannot tell which blocks change a node
 * in it. Both keymaps put each node that the script reads under `/`.
 *
 * Each reader of a node calls this check, through `soleNode` or directly. The
 * keymap, the conditional layers, the combos, and each sensor behavior go
 * through it. A sensor behavior that ZMK builds in goes through it with the
 * place that `builtInPlaces` gives, in the root block of ZMK. Each reader gives
 * the files of the keymap, so a block in a file that the keymap includes in
 * quotes stops the run too.
 *
 * @param tree The whole keymap file, where the node stands.
 * @param placed The node that the reader reads, with its place.
 * @param words The words that the messages use for the node.
 * @param files Each file that the reader read, when the reader looks through
 *   more than one file. The check then covers the blocks of all the files
 *   together, and each message names the file and the line of the block. By
 *   default only `tree` is checked, and a message names the line only.
 * @throws If the node is in a reference override, or if another block can
 *   change the node or a node under it. The message names the line of the
 *   block.
 */
function refuseMerges(tree: Devicetree, placed: PlacedNode, words: NodeWords, files?: readonly ReadFile[]): void {
  const { node, block: home, lineage } = placed;
  const sources: readonly ReadFile[] = files ?? [{ path: "", tree }];
  const blocks = sources.flatMap((source) => source.tree.blocks);
  /** Say where a block stands: the file and the line, or the line alone. */
  const whereIs = (block: DevicetreeNode): string => {
    const source = sources.find((candidate) => candidate.tree.blocks.includes(block));
    return files === undefined || source === undefined ? atLine(block.line) : `${source.path} line ${block.line}`;
  };
  if (home.name !== ROOT_NAME) {
    throw new Error(
      `${whereIs(home)}: the ${words.node} node is in the override ${home.name}, ` +
        `and the reader merges no blocks, so it cannot tell which blocks change the ${words.node}`,
    );
  }

  const path = lineage.map(pathName);
  const roots = blocks.filter((block) => block.name === ROOT_NAME);
  /** What each reference names, for each label that the check must refuse. */
  const refused = new Map<string, string>();
  const refuse = (target: DevicetreeNode, what: string): void => {
    if (target.label !== undefined) refused.set(`${REFERENCE}${target.label}`, what);
  };
  for (const holder of roots.flatMap((root) => nodesAlong(root, path.slice(0, -1)))) {
    refuse(holder, `a node that holds the ${words.node}`);
  }
  refuse(node, `the ${words.node}`);
  for (const child of node.children) {
    const what = words.child === undefined ? `a node under the ${words.node}` : `the ${words.child} ${child.name}`;
    for (const under of eachNode([child])) refuse(under, what);
  }

  for (const block of blocks) {
    if (block === home) continue;
    if (block.name === ROOT_NAME && nodesAlong(block, path).length === path.length) {
      throw new Error(
        `${whereIs(block)}: another root block holds the ${words.node} node ` +
          `${ROOT_NAME}${path.join(PATH_SEPARATOR)}, ${NO_MERGE}`,
      );
    }
    const what = refused.get(block.name);
    if (what !== undefined) {
      throw new Error(`${whereIs(block)}: an override of ${block.name} changes ${what}, ${NO_MERGE}`);
    }
  }
}

/**
 * The keymap file, and the files that it includes, as a reader of a node sees
 * them.
 */
interface KeymapSource {
  /**
   * The keymap file, where the label of a sensor binding and a `#define`
   * find their node.
   */
  readonly tree: Devicetree;
  /**
   * The keymap file first, and then each file that it includes in quotes, at
   * any depth. `undefined` when the keymap includes no file, so that each
   * message names the line only, in the form `devicetree line N`.
   */
  readonly files: readonly ReadFile[] | undefined;
}

/** Where a keymap file stands, so that the reader finds its includes. */
export interface KeymapPlace {
  /** The path of the keymap file. A quoted include stands beside it. */
  readonly path: string;
  /** Reads a file. The tests pass their own. */
  readonly read: (path: string) => string;
}

/**
 * Read the files that a keymap file includes in quotes, at any depth.
 *
 * @param tree The keymap file, already read.
 * @param place Where the keymap file stands. Without it, the reader sees the
 *   keymap file alone.
 * @returns The keymap file, and each file that it includes, as a source.
 *   `files` is `undefined` when the keymap includes no file.
 * @throws If an included file cannot be read, or is not devicetree that the
 *   reader can read. The message names the file.
 */
function keymapSourceOf(tree: Devicetree, place: KeymapPlace | undefined): KeymapSource {
  if (place === undefined) return { tree, files: undefined };
  const files = readIncludes({ path: place.path, tree }, place.read);
  return { tree, files: files.length > 1 ? files : undefined };
}

/**
 * Find the one node that carries a `compatible` string, in any block of the
 * keymap file or of a file that it includes, and stop the run when another
 * block can change it.
 *
 * This is the entrance for each reader of such a node. It finds the node in
 * each block, also in a reference override, so `refuseMerges` can refuse it
 * there.
 *
 * The reader reads the node only in the keymap file. A node in an included file
 * is a node that nobody reads, which can give a false route. So it stops the
 * run.
 *
 * @param source The keymap file and the files that it includes.
 * @param compatible The `compatible` string, such as "zmk,keymap".
 * @param words The words that the messages of `refuseMerges` use for the node.
 * @param reason The end of the message when two or more nodes carry the
 *   string. It says why the run must not pick one.
 * @returns The node, with its place. `undefined` when no node carries the
 *   string.
 * @throws If two or more nodes carry the string. The message names the place
 *   of each one: the line, or the file and the line when the keymap includes a
 *   file. If the node stands in an included file. If `refuseMerges` throws.
 */
function soleNode(source: KeymapSource, compatible: string, words: NodeWords, reason: string): PlacedNode | undefined {
  const files: readonly ReadFile[] = source.files ?? [{ path: "", tree: source.tree }];
  const found = files.flatMap((file) =>
    [...eachPlacedNode(file.tree.blocks)]
      .filter((placed) => carriesCompatible(placed.node, compatible))
      .map((placed) => ({ file, placed })),
  );
  if (found.length > 1) {
    const places =
      source.files === undefined
        ? `lines ${found.map(({ placed }) => placed.node.line).join(" and ")}`
        : found.map(({ file, placed }) => `${file.path} line ${placed.node.line}`).join(" and ");
    throw new Error(`${found.length} nodes carry ${COMPATIBLE} = "${compatible}", on ${places} — ${reason}`);
  }
  const [sole] = found;
  if (sole === undefined) return undefined;
  if (sole.file.tree !== source.tree) {
    throw new Error(
      `${sole.file.path} line ${sole.placed.node.line}: the ${words.node} node stands in a file that the keymap includes, ` +
        "and the reader reads it only in the keymap file",
    );
  }
  refuseMerges(source.tree, sole.placed, words, source.files);
  return sole.placed;
}

/** What `readKeymapTree` found in one keymap file. */
interface KeymapTree extends KeymapSource {
  /** The layer nodes, in file order. */
  readonly layers: readonly DevicetreeNode[];
  /** The bindings of each layer, by layer name, without a leading `&`. */
  readonly bindings: Record<string, string[]>;
  /**
   * The same bindings, each one as its words: the label without its `&`, and
   * then each parameter.
   */
  readonly words: Record<string, string[][]>;
}

/**
 * Read every layer of a ZMK keymap, for a keyboard of any shape.
 *
 * The keymap is the one node that carries `compatible = "zmk,keymap"`, in a
 * root block of the file. Its layers are its child nodes, in file order. The
 * `bindings` property of each layer gives the bindings of that layer. The
 * other properties, such as `display-name` and `sensor-bindings`, can stand in
 * any order around it.
 *
 * The reader merges no blocks, so it reads the keymap from the one block that
 * holds it. Another block that can change the keymap or a layer stops the run,
 * because the devicetree compiler merges it. The block can stand in the keymap
 * file or in a file that it includes in quotes. `refuseMerges` gives the forms
 * of such a block.
 *
 * The reader expands no macro, so a layer keeps the name that the file writes.
 * The Corne keymap defines `DEF` and names a layer `DEF`, and the layer stays
 * `DEF`.
 *
 * `parseKeymap` reads the Corne through this function, and `parseSofleKeymap`
 * reads the wireless Sofle through it too. A keymap of another keyboard gives
 * its own layer names and its own count.
 *
 * @param source The whole text of the keymap file, comments and all.
 * @param layerNames Every layer name that the keymap must hold, in file order.
 * @param perLayer The count of bindings that each layer must hold.
 * @param place Where the keymap file stands. With it, the reader reads each
 *   file that the keymap includes in quotes too. Without it, the reader sees
 *   the keymap file alone.
 * @returns The whole tree, the files of the keymap, the layer nodes, and the
 *   bindings of each layer.
 * @throws If the file is not devicetree that the reader can read, or holds no
 *   keymap node or more than one, or if the keymap node is in a reference
 *   override or in an included file, or if another block can change the keymap
 *   or a layer, or if a layer holds no `bindings` property, or if the layers or
 *   the counts are not the ones given. If an included file cannot be read.
 */
function readKeymapTree(
  source: string,
  layerNames: readonly string[],
  perLayer: number,
  place?: KeymapPlace,
): KeymapTree {
  const tree = withContext(
    () => readDevicetree(source),
    (message) => `${message} — ${FORMAT_CHANGED}`,
  );
  const keymapSource = keymapSourceOf(tree, place);
  const keymap = soleNode(
    keymapSource,
    KEYMAP_COMPATIBLE,
    { node: "keymap", child: "layer" },
    "a keyboard has one keymap, and the run must not pick one",
  )?.node;
  if (keymap === undefined) throw new Error(`no ${KEYMAP_NODE} node — ${FORMAT_CHANGED}`);

  const layers: Record<string, string[]> = {};
  const words: Record<string, string[][]> = {};
  const names: string[] = [];
  for (const layer of keymap.children) {
    const property = layer.properties.find((p) => p.name === BINDINGS);
    if (property === undefined) throw new Error(`layer ${layer.name}: no ${BINDINGS} property`);
    const layerWords = withContext(
      () => zmkBindingWords(property),
      (message) => `layer ${layer.name}: ${message}`,
    );
    if (layerWords.length !== perLayer) {
      throw new Error(`layer ${layer.name}: expected ${perLayer} bindings, got ${layerWords.length}`);
    }
    names.push(layer.name);
    layers[layer.name] = layerWords.map((binding) => binding.join(" "));
    words[layer.name] = layerWords;
  }
  if (names.join(",") !== layerNames.join(",")) {
    throw new Error(`expected the layers ${layerNames.join(", ")}, found ${names.join(", ") || "none"}`);
  }
  return { ...keymapSource, layers: keymap.children, bindings: layers, words };
}

/** What the Corne keymap holds. */
export interface CorneKeymap {
  /** The 42 bindings of each layer, by layer name, without a leading `&`. */
  readonly layers: Readonly<Record<string, readonly string[]>>;
  /**
   * The last step of a shortest route from `DEF` that turns `ADJ` on: a layer
   * key, or a conditional layer. It is undefined when no sequence of presses
   * and releases turns `ADJ` on, so the Bluetooth keys are out of reach, as far
   * as the search can tell. `routeTo` gives the rules.
   */
  readonly adjRoute: LayerRoute | undefined;
}

/**
 * Read every layer of the Corne keymap, and find a route from `DEF` to `ADJ`.
 *
 * The devicetree reader removes the comments of both forms, as the C
 * preprocessor does, before it reads a binding. The keymap draws its layers as
 * line-comment art today, with `/`, `*`, and `\` in the legends, but either
 * form can stand between two bindings, where its text can join a binding or
 * count as one.
 *
 * The route is a sequence of presses and releases that the keyboard can do,
 * and that turns on `ADJ`, the layer of the Bluetooth keys. The search is the
 * one that the wireless Sofle uses. `routeTo` gives the rules.
 *
 * @param source The whole text of `corne.keymap`, comments and all.
 * @param place Where the keymap file stands. A reader of a real keymap file
 *   must give it, so that a block in a file that the keymap includes in quotes
 *   stops the run too. Without it, the reader sees the source alone, and only
 *   a test of one file does that.
 * @returns The bindings of each layer, and the last step of the route that
 *   turns `ADJ` on.
 * @throws If the layers are not the 5 layers this keyboard has, with 42
 *   bindings each, if the file is not devicetree that the reader can read, or
 *   if another block can change the keymap, a layer, the conditional layers, or
 *   the combos, in the keymap file or in an included file. If the conditional
 *   layers or the combos stand in an included file, or if an included file
 *   cannot be read. If the route search cannot resolve a layer argument or read
 *   a conditional layer or a combo, if the conditional layers never settle, or
 *   if the search does not finish. No route is no error: it gives an undefined
 *   `adjRoute`.
 */
export function parseKeymap(source: string, place?: KeymapPlace): CorneKeymap {
  const keymap = readKeymapTree(source, CORNE_LAYERS, SHARED_PER_LAYER, place);
  return { layers: keymap.bindings, adjRoute: routeTo(keymap, ADJ_LAYER, POSITION_NAMES) };
}

/** One sensor behavior, as a node of the keymap or ZMK itself defines it. */
interface SensorBehavior {
  /** The `compatible` value: `SENSOR_ROTATE` or `SENSOR_ROTATE_VAR`. */
  readonly compatible: string;
  /** The count of parameters that a sensor binding gives to the behavior. */
  readonly parameters: number;
  /** The words of each binding of its `bindings` property, clockwise first. */
  readonly bindings: readonly (readonly string[])[];
  /** Where the behavior stands, for each message about it. */
  readonly where: string;
}

/**
 * The count of parameters that a sensor binding gives to each kind of sensor
 * behavior. A `zmk,behavior-sensor-rotate` node holds the whole binding of each
 * direction, so it takes none. A `zmk,behavior-sensor-rotate-var` node holds
 * one behavior for each direction, and takes the parameter of each one from the
 * sensor binding.
 */
const SENSOR_PARAMETERS: ReadonlyMap<string, number> = new Map([
  [SENSOR_ROTATE, 0],
  [SENSOR_ROTATE_VAR, ENCODER_DIRECTIONS.length],
]);

/** One sensor behavior that ZMK builds in, with the labels and the path of its node. */
interface BuiltInSensorBehavior extends Omit<SensorBehavior, "where"> {
  /**
   * Each label of the node, the main label first. A sensor binding can name
   * the behavior by each label, and each message names it by the first.
   */
  readonly labels: readonly string[];
  /**
   * The name of each node from the root down to the node, such as `behaviors`
   * and then `enc_key_press`.
   */
  readonly path: readonly string[];
}

/**
 * The sensor behaviors that ZMK builds in, in the form that a keymap node
 * writes them.
 *
 * `inc_dec_kp` comes from `app/dts/behaviors/sensor_rotate_key_press.dtsi` at
 * ZMK `5b51501`: the node `/behaviors/enc_key_press`, with the labels
 * `inc_dec_kp` and `inc_dec_cp`. It is a `zmk,behavior-sensor-rotate-var` node
 * with `bindings = <&kp>, <&kp>`. So `&inc_dec_kp A B` sends `kp A` clockwise
 * and `kp B` counterclockwise. ZMK keeps `inc_dec_cp` as an old label of the
 * same node, so `&inc_dec_cp A B` sends the same.
 */
const BUILT_IN_SENSOR_BEHAVIORS: readonly BuiltInSensorBehavior[] = [
  {
    labels: ["inc_dec_kp", "inc_dec_cp"],
    path: ["behaviors", "enc_key_press"],
    compatible: SENSOR_ROTATE_VAR,
    parameters: ENCODER_DIRECTIONS.length,
    bindings: [["kp"], ["kp"]],
  },
];

/**
 * The line of a node that ZMK holds. ZMK holds the node in a file of its own,
 * so the node has no line in the keymap file.
 */
const ZMK_LINE = 0;

/**
 * The node of a behavior that ZMK builds in, with its place, once for each of
 * its labels.
 *
 * ZMK holds the node in a root block of its own, which no keymap file holds.
 * The reader holds one label on a node, so each place carries one label. With
 * these places, `refuseMerges` refuses each block of the keymap file that can
 * change the node: an override of a label, and a root block at the path.
 *
 * @param builtIn The behavior that ZMK builds in.
 * @returns One place for each label, in the order of the labels.
 */
function builtInPlaces(builtIn: BuiltInSensorBehavior): PlacedNode[] {
  const zmkNode = (name: string, label: string | undefined, children: DevicetreeNode[]): DevicetreeNode => ({
    name,
    label,
    unitAddress: undefined,
    properties: [],
    children,
    line: ZMK_LINE,
  });
  const last = builtIn.path.length - 1;
  return builtIn.labels.map((label) => {
    const lineage = builtIn.path.reduceRight<DevicetreeNode[]>(
      (below, name, i) => [zmkNode(name, i === last ? label : undefined, below.slice(0, 1)), ...below],
      [],
    );
    return { node: lineage[last], block: zmkNode(ROOT_NAME, undefined, lineage.slice(0, 1)), lineage };
  });
}

/** The words that a message uses for the `compatible` property of a node. */
function compatibleText(node: DevicetreeNode): string {
  const property = node.properties.find((p) => p.name === COMPATIBLE);
  if (property === undefined) return `no ${COMPATIBLE}`;
  const values = property.values.map((v) => (v.kind === STRING ? `"${v.text}"` : VALUE_NAMES[v.kind]));
  return `${COMPATIBLE} = ${values.join(", ") || "nothing"}`;
}

/**
 * Find the sensor behavior that a label names.
 *
 * The label names a node of the keymap file, in any block, or a behavior that
 * ZMK builds in, by any of its labels. The node must carry one `compatible`
 * string that names a sensor behavior, and a `bindings` property.
 *
 * The reader merges no blocks, so another block that can change the node stops
 * the run. The block can stand in the keymap file or in a file that it includes
 * in quotes. `refuseMerges` gives the forms of such a block. A behavior that
 * ZMK builds in has its node in ZMK, so `builtInPlaces` gives that node to the
 * same check. Then an override of each of its labels, and a root block at its
 * path, stop the run.
 *
 * The node of a behavior must stand in the keymap file. A behavior in an
 * included file is a label that names no behavior, so it stops the run.
 *
 * @param label The label of the sensor binding, without its `&`.
 * @param source The keymap file, where the label finds its node, and the files
 *   that it includes, which the check of blocks covers.
 * @returns The behavior.
 * @throws If the label names no behavior, or more than one. A node of the file
 *   with any label of a behavior that ZMK builds in is one more. If the node is
 *   in a reference override, or if another block can change the node or a
 *   node under it, because the reader merges no blocks and cannot read the
 *   result. This includes the node of a behavior that ZMK builds in. If the
 *   node is not a sensor behavior, or holds no `bindings` property.
 */
function sensorBehaviorOf(label: string, source: KeymapSource): SensorBehavior {
  const builtIn = BUILT_IN_SENSOR_BEHAVIORS.find((behavior) => behavior.labels.includes(label));
  const labels = builtIn?.labels ?? [label];
  const nodes = [...eachPlacedNode(source.tree.blocks)].filter((placed) => labels.some((l) => l === placed.node.label));
  const places = [
    ...(builtIn === undefined ? [] : ["in ZMK itself"]),
    ...nodes.map(({ node }) => `on line ${node.line}${node.label === label ? "" : ` as ${node.label}`}`),
  ];
  if (places.length > 1) {
    throw new Error(
      `the label ${label} names ${places.length} behaviors, ${places.join(" and ")} — ` +
        "the devicetree compiler refuses a label twice, and the run must not pick one",
    );
  }
  if (builtIn !== undefined) {
    const name = `ZMK behavior ${builtIn.labels[0]}`;
    for (const place of builtInPlaces(builtIn)) refuseMerges(source.tree, place, { node: name }, source.files);
    const { compatible, parameters, bindings } = builtIn;
    return { compatible, parameters, bindings, where: `the ${name}` };
  }

  const [placed] = nodes;
  if (placed === undefined) {
    throw new Error(
      `the sensor binding ${REFERENCE}${label} names no behavior of the keymap and no sensor behavior that ZMK builds in`,
    );
  }
  refuseMerges(source.tree, placed, { node: `behavior ${label}` }, source.files);
  const { node } = placed;
  const where = `${atLine(node.line)}: the behavior ${label}`;
  const compatible = node.properties.find((p) => p.name === COMPATIBLE);
  const [value] = compatible?.values ?? [];
  const kind = compatible?.values.length === 1 && value.kind === STRING ? value.text : undefined;
  const parameters = kind === undefined ? undefined : SENSOR_PARAMETERS.get(kind);
  if (kind === undefined || parameters === undefined) {
    throw new Error(
      `${where} carries ${compatibleText(node)}, and a sensor binding needs "${SENSOR_ROTATE}" or "${SENSOR_ROTATE_VAR}"`,
    );
  }
  const property = node.properties.find((p) => p.name === BINDINGS);
  if (property === undefined) throw new Error(`${where}: no ${BINDINGS} property`);
  return { compatible: kind, parameters, bindings: zmkBindingWords(property), where };
}

/**
 * Resolve one sensor binding into what each direction of its encoder sends.
 *
 * - `&trans` passes both directions to the next layer down. ZMK logs a warning
 *   and goes on, so it reads as transparent.
 * - A label that names a `zmk,behavior-sensor-rotate` node sends the first
 *   binding of the node clockwise, and the second one counterclockwise.
 * - A label that names a `zmk,behavior-sensor-rotate-var` node, such as the
 *   built-in `inc_dec_kp`, puts the first parameter of the sensor binding after
 *   the first behavior of the node, clockwise. It puts the second parameter
 *   after the second behavior, counterclockwise.
 *
 * @param words The label and the parameters of the sensor binding.
 * @param source The keymap file, where a label finds its node, and the files
 *   that it includes.
 * @returns The clockwise binding and the counterclockwise binding.
 * @throws If the label names no sensor behavior, if the sensor binding holds
 *   the wrong count of parameters, or if the behavior does not hold one binding
 *   for each direction.
 */
function rotation(words: readonly string[], source: KeymapSource): string[] {
  const [label, ...parameters] = words;
  const expectParameters = (count: number, what: string): void => {
    if (parameters.length !== count) {
      throw new Error(
        `the sensor binding ${REFERENCE}${words.join(" ")} holds ${parameters.length} parameter(s), and ${what} takes ${count}`,
      );
    }
  };
  if (label === TRANSPARENT) {
    expectParameters(0, `${REFERENCE}${TRANSPARENT}`);
    return ENCODER_DIRECTIONS.map(() => TRANSPARENT);
  }

  const behavior = sensorBehaviorOf(label, source);
  expectParameters(behavior.parameters, `a ${behavior.compatible}`);
  if (behavior.bindings.length !== ENCODER_DIRECTIONS.length) {
    throw new Error(
      `${behavior.where}: ${BINDINGS} holds ${behavior.bindings.length} binding(s), ` +
        `and a sensor behavior holds ${ENCODER_DIRECTIONS.length}, clockwise first`,
    );
  }
  if (behavior.compatible === SENSOR_ROTATE) return behavior.bindings.map((binding) => binding.join(" "));
  return behavior.bindings.map((binding, i) => {
    if (binding.length !== 1) {
      throw new Error(
        `${behavior.where}: the binding ${REFERENCE}${binding.join(" ")} holds a parameter, ` +
          `and a ${SENSOR_ROTATE_VAR} takes each parameter from the sensor binding`,
      );
    }
    return `${binding[0]} ${parameters[i]}`;
  });
}

/**
 * Read the two encoders of one layer of a wireless Sofle keymap.
 *
 * The `sensor-bindings` property holds one binding for each encoder, the left
 * encoder first, as the shield lists them in `sensors`. A layer with no such
 * property is transparent for both encoders: `app/src/keymap.c` of ZMK `5b51501`
 * skips a layer whose sensor binding has no behavior.
 *
 * @param layer The layer node.
 * @param source The keymap file, where a label finds its node, and the files
 *   that it includes.
 * @returns 4 bindings, in the order of `ENCODER_NAMES`.
 * @throws If the property does not hold one binding for each encoder, or if a
 *   sensor binding does not resolve. If another block, in the keymap file or in
 *   an included file, can change a sensor behavior.
 */
function layerEncoders(layer: DevicetreeNode, source: KeymapSource): string[] {
  const property = layer.properties.find((p) => p.name === SENSOR_BINDINGS);
  if (property === undefined) return ENCODER_NAMES.map(() => TRANSPARENT);
  const sensors = zmkBindingWords(property);
  if (sensors.length !== SOFLE_ENCODERS) {
    throw new Error(
      `${atLine(property.line)}: ${SENSOR_BINDINGS} holds ${sensors.length} binding(s), ` +
        `and the Sofle has ${SOFLE_ENCODERS} encoders, left first`,
    );
  }
  return sensors.flatMap((binding) => rotation(binding, source));
}

/** One step that turns a layer of a keymap on. */
export type LayerRoute =
  | {
      readonly kind: typeof KEY_ROUTE;
      /** The layer that holds the key. */
      readonly layer: string;
      /** The name of the position of the key. */
      readonly position: string;
      /** The binding of the key, without its `&`, such as `mo 3`. */
      readonly binding: string;
    }
  | {
      readonly kind: typeof CONDITIONAL_ROUTE;
      /** The name of the node of the conditional layer, such as `adj_layer`. */
      readonly node: string;
      /** The name of each layer of its `if-layers`, in file order. */
      readonly ifLayers: readonly string[];
    };

/**
 * What a layer key does to its layer, as the route search models it.
 * `MOMENTARY` turns the layer on at the press and off at the release.
 * `TOGGLE` turns the layer off when it is on, and on when it is off. `TO_LAYER`
 * turns each layer off, and then turns its layer on. `routeTo` gives the rules.
 */
const MOMENTARY = "momentary";
const TOGGLE = "toggle";
const TO_LAYER = "to";
type LayerAction = typeof MOMENTARY | typeof TOGGLE | typeof TO_LAYER;

/** One layer behavior of ZMK: the count of parameters, and what it does. */
interface LayerBehavior {
  readonly parameters: number;
  readonly action: LayerAction;
}

/**
 * The layer behaviors of ZMK, by label, with the count of parameters that
 * each one takes and what it does. The first parameter of each one is the
 * layer. ZMK `5b51501` defines them in `app/dts/behaviors/`: `&mo` (momentary
 * layer), `&lt` (layer tap), `&tog` (toggle layer), `&to` (to layer), and `&sl`
 * (sticky layer). `&tog` and `&to` carry the `locking` property by default,
 * and `&mo` does not. So `&tog` and `&to` lock their layer, and `lockingAction`
 * says which action does.
 */
const LAYER_BEHAVIORS: ReadonlyMap<string, LayerBehavior> = new Map<string, LayerBehavior>([
  ["mo", { parameters: 1, action: MOMENTARY }],
  ["lt", { parameters: 2, action: MOMENTARY }],
  ["tog", { parameters: 1, action: TOGGLE }],
  ["to", { parameters: 1, action: TO_LAYER }],
  ["sl", { parameters: 1, action: MOMENTARY }],
]);

/** A layer number or a key position, as a cell writes it: decimal digits. */
const CELL_NUMBER = /^\d+$/;

/**
 * Gives the index that one cell names: a layer, or a key position. The text
 * of `where` starts each message.
 */
type IndexResolver = (cell: string, where: string) => number;

/**
 * Make the resolver of the cells that name one kind of index.
 *
 * A cell is a number, or a name that a `#define` of the file gives a number.
 * The number must be less than the count of names.
 *
 * @param defines Each `#define` of the file, as its name and its value.
 * @param kind The kind of index, such as "layer". Each message names it.
 * @param names The name of each index, in order. The last one names the last
 *   index in a message.
 * @returns The resolver. It throws if a cell is a name that no `#define` gives
 *   a number, or a number past the last index.
 */
function indexResolver(defines: ReadonlyMap<string, string>, kind: string, names: readonly string[]): IndexResolver {
  return (cell, where) => {
    let digits = cell;
    if (!CELL_NUMBER.test(cell)) {
      const value = defines.get(cell);
      if (value === undefined) {
        throw new Error(
          `${where} names the ${kind} ${cell}, which is no number, and no #${DEFINE_DIRECTIVE} gives it a value`,
        );
      }
      if (!CELL_NUMBER.test(value)) {
        throw new Error(
          `${where} names the ${kind} ${cell}, and #${DEFINE_DIRECTIVE} ${cell} gives "${value}", ` +
            `which is no ${kind} number`,
        );
      }
      digits = value;
    }
    const index = Number(digits);
    if (index >= names.length) {
      const last = names.length - 1;
      const named = digits === cell ? cell : `${cell} (${digits})`;
      throw new Error(`${where} names ${kind} ${named}, and the last ${kind} is ${last} (${names[last]})`);
    }
    return index;
  };
}

/**
 * Read one property of a node as cell arrays, and resolve each cell. A
 * property can hold more than one cell array, as in `<1>, <2>`, because the
 * devicetree compiler joins them into one.
 *
 * @param node The node that holds the property.
 * @param name The name of the property, such as `if-layers`.
 * @param where The words that name the node in each message, such as
 *   "the conditional layer adj_layer".
 * @param what What the cells name, such as "layers". A message about a
 *   property with no value says "a cell array of" it.
 * @param resolve Gives the index that a cell names.
 * @returns The index of each cell, in file order, and the words that start
 *   each message about the property.
 * @throws If the node holds no such property, or the property holds no value
 *   or a value that is not a cell array. If `resolve` throws.
 */
function resolveCells(
  node: DevicetreeNode,
  name: string,
  where: string,
  what: string,
  resolve: IndexResolver,
): [number[], string] {
  const property = node.properties.find((p) => p.name === name);
  if (property === undefined) throw new Error(`${atLine(node.line)}: ${where}: no ${name} property`);
  const at = `${atLine(property.line)}: ${where}: ${name}`;
  if (property.values.length === 0) throw new Error(`${at} holds no value, not a cell array of ${what}`);
  const found = property.values.flatMap((value) => {
    if (value.kind !== CELLS) throw new Error(`${at} holds ${VALUE_NAMES[value.kind]}, not a cell array`);
    return value.cells.map((cell) => resolve(cell, at));
  });
  return [found, at];
}

/** One conditional layer, as `readConditionalLayers` reads it. */
interface ConditionalLayer {
  /** The name of its node. */
  readonly node: string;
  /** The index of each layer of its `if-layers`, in file order. */
  readonly ifLayers: readonly number[];
  /** The index of the one layer that it turns on. */
  readonly thenLayer: number;
}

/**
 * Read the conditional layers of a keymap file.
 *
 * They are the children of the node that carries
 * `compatible = "zmk,conditional-layers"`, in a root block of the file. Each
 * one holds `if-layers`, the layers that must all be on, and `then-layer`, the
 * one layer that it turns on. `resolveCells` reads each property.
 *
 * The reader merges no blocks, so another block that can change the node or a
 * conditional layer stops the run. The block can stand in the keymap file or in
 * a file that it includes in quotes. A missed conditional layer can give a
 * false route, because a conditional layer can turn its then-layer off.
 * `refuseMerges` gives the forms of such a block. The node itself must stand in
 * the keymap file, because the reader does not read it in another file.
 *
 * @param source The keymap file and the files that it includes.
 * @param layerOf Gives the index of the layer that a cell names.
 * @returns Each conditional layer, in file order. None when no node carries
 *   the conditional layers.
 * @throws If two nodes carry the conditional layers, because the run must not
 *   pick one. If the node stands in an included file. If the node is in a
 *   reference override, or if another block can change the node or a node
 *   under it, because the reader merges no blocks.
 *   If a conditional layer holds no `if-layers` or no `then-layer`, a value
 *   that is not a cell array, no if-layer, or a count of then-layers other than
 *   1. If `layerOf` throws.
 */
function readConditionalLayers(source: KeymapSource, layerOf: IndexResolver): ConditionalLayer[] {
  const holder = soleNode(
    source,
    CONDITIONAL_LAYERS,
    { node: "conditional layers", child: "conditional layer" },
    "a keymap holds one, and the run must not pick one",
  )?.node;
  if (holder === undefined) return [];

  return holder.children.map((child) => {
    const where = `the conditional layer ${child.name}`;
    const layersOf = (name: string): [number[], string] => resolveCells(child, name, where, "layers", layerOf);
    const [ifLayers, ifAt] = layersOf(IF_LAYERS);
    const [thenLayers, thenAt] = layersOf(THEN_LAYER);
    if (ifLayers.length === 0) throw new Error(`${ifAt} holds no layer`);
    if (thenLayers.length !== 1) {
      throw new Error(`${thenAt} holds ${thenLayers.length} layer(s), and a conditional layer turns on 1`);
    }
    return { node: child.name, ifLayers, thenLayer: thenLayers[0] };
  });
}

/**
 * Read the key positions that the combos of one position take.
 *
 * The combos are the children of the node that carries
 * `compatible = "zmk,combos"`, in a root block of the file. The
 * `key-positions` of each one names its positions. `resolveCells` reads it.
 *
 * ZMK `5b51501` fires a combo when each of its positions is down
 * (`position_state_down` in `app/src/combo.c`). So a combo of one position
 * fires at its press, and the keymap never sees the press. No wait changes
 * this. A combo of two or more positions fires only when its presses come
 * inside its timeout. The route search waits after each press, so the timeout
 * gives each press back to the keymap.
 *
 * The route search never presses a position that this reader gives, on any
 * layer. It ignores the `layers` and the `require-prior-idle-ms` of a combo,
 * and the order of the combos. Each of them can only stop a combo, so a combo
 * can only hide a route, never make one.
 *
 * The reader merges no blocks, so another block that can change the node or a
 * combo stops the run. The block can stand in the keymap file or in a file that
 * it includes in quotes. A missed combo can give a false route. `refuseMerges`
 * gives the forms of such a block. The node itself must stand in the keymap
 * file, because the reader does not read it in another file.
 *
 * @param source The keymap file and the files that it includes.
 * @param positionOf Gives the index of the key position that a cell names.
 * @returns The position of each combo of one position. None when no node
 *   carries the combos.
 * @throws If two nodes carry the combos, because the run must not pick one. If
 *   the node stands in an included file. If the node is in a reference
 *   override, or if another block can change the node or a node under it,
 *   because the reader merges no blocks. If a combo
 *   holds no `key-positions`, a value that is not a cell array, or no
 *   position. If `positionOf` throws, also for a combo of two positions.
 */
function readComboPositions(source: KeymapSource, positionOf: IndexResolver): Set<number> {
  const holder = soleNode(
    source,
    COMBOS,
    { node: "combos", child: "combo" },
    "a keymap holds one, and the run must not pick one",
  )?.node;
  const taken = new Set<number>();
  for (const child of holder?.children ?? []) {
    const where = `the combo ${child.name}`;
    const [positions, at] = resolveCells(child, KEY_POSITIONS, where, "key positions", positionOf);
    if (positions.length === 0) throw new Error(`${at} holds no key position`);
    if (positions.length === 1) taken.add(positions[0]);
  }
  return taken;
}

/**
 * The most states that the route search visits before it stops. The search
 * stops the run when it passes the limit, because it then has no answer. Each
 * set of held keys is a state, so the count grows fast with the count of layer
 * keys. The wireless Sofle finds its route after a few states. A layer key at
 * each position of a layer passes the limit in less than a second.
 */
const ROUTE_SEARCH_LIMIT = 50_000;

/** The default layer of ZMK. A key resolves through it always. */
const BASE_LAYER = 0;

/**
 * A binding that is no layer key and not `&trans`, such as `&kp A`, `&none`,
 * or a behavior of the keymap. It stops the resolution of its position, and
 * the route search does not press it, because it changes no layer.
 */
const OPAQUE_BINDING = "opaque";

/** One layer key of a keymap, as the route search reads it. */
interface LayerKey {
  /** What the key does to its layer. */
  readonly action: LayerAction;
  /** The index of the layer that the key names. */
  readonly layer: number;
  /** The index of the layer that holds the key. */
  readonly holder: number;
  /** The key, as the report names it when it turns the target on. */
  readonly route: LayerRoute;
}

/** One binding of a layer, as the route search reads it. */
type SearchBinding = LayerKey | typeof TRANSPARENT | typeof OPAQUE_BINDING;

/** One key that the route search holds down. */
interface HeldKey {
  /** The binding position of the key. */
  readonly position: number;
  /** The layer key that the press found. The release lets go of this key. */
  readonly key: LayerKey;
}

/** The layer state of ZMK, as the route search models it. */
interface LayerState {
  /** Bit N is set when layer N is on. */
  readonly layers: number;
  /** Bit N is set when layer N is locked on. A locked layer is also on. */
  readonly locks: number;
  /**
   * Bit N is set when a conditional layer locked layer N. ZMK keeps this in
   * the static `layer_locked_by_conditional` of `app/src/conditional_layer.c`,
   * so it stays across events.
   */
  readonly conditionalLocks: number;
}

/** One state of the keyboard in the route search. */
interface SearchState extends LayerState {
  /** Each key that is held down, in ascending position. */
  readonly held: readonly HeldKey[];
}

/** What the route search needs to change the layer state of a keymap. */
interface LayerRules {
  /** The name of each layer, by index. */
  readonly names: readonly string[];
  /** The conditional layers, in file order. */
  readonly conditionals: readonly ConditionalLayer[];
  /** Each then-layer of the conditional layers once, in ascending order. */
  readonly thenLayers: readonly number[];
}

/** The bit of one layer in a layer state. */
function layerBit(layer: number): number {
  return 1 << layer;
}

/**
 * Say whether a layer is on for a key, as `zmk_keymap_layer_active` in
 * `app/src/keymap.c` of ZMK `5b51501` says: its bit is set, or it is the default
 * layer.
 */
function layerActive(layers: number, layer: number): boolean {
  return layer === BASE_LAYER || (layers & layerBit(layer)) !== 0;
}

/**
 * Say whether a layer is locked, as `zmk_keymap_layer_locked` in
 * `app/src/keymap.c` of ZMK `5b51501` says: its lock bit is set, or it is the
 * default layer.
 */
function layerLocked(locks: number, layer: number): boolean {
  return layer === BASE_LAYER || (locks & layerBit(layer)) !== 0;
}

/**
 * Say whether a layer action locks its layer. `&tog` and `&to` carry the
 * `locking` property by default, and `&mo` does not.
 */
function lockingAction(action: LayerAction): boolean {
  return action !== MOMENTARY;
}

/**
 * Say whether each given layer has its bit set. The conditional layers read
 * the raw layer state, so the default layer counts only when its bit is set.
 */
function bitsSet(layers: number, wanted: readonly number[]): boolean {
  return wanted.every((layer) => (layers & layerBit(layer)) !== 0);
}

/**
 * Write the bit of one layer in a bit set, as `set_layer_state` in
 * `app/src/keymap.c` of ZMK `5b51501` does. It refuses to turn the default
 * layer off. `changeLayer` adds the rules of the locks.
 *
 * @param bits The bit set, such as the layers or the locks.
 * @param layer The layer to write.
 * @param on The new value of the bit.
 * @returns The bit set with the new bit.
 */
function writeLayer(bits: number, layer: number, on: boolean): number {
  if (layer === BASE_LAYER && !on) return bits;
  return on ? bits | layerBit(layer) : bits & ~layerBit(layer);
}

/**
 * Change one layer, as `set_layer_state` in `app/src/keymap.c` of ZMK `5b51501`
 * does. It never turns the default layer off. A change that does not lock
 * never turns a locked layer off. A change that locks writes the lock bit
 * with the layer bit.
 */
function changeLayer(state: LayerState, layer: number, on: boolean, locking: boolean): LayerState {
  if (layer === BASE_LAYER && !on) return state;
  if (!locking && !on && (state.locks & layerBit(layer)) !== 0) return state;
  const layers = writeLayer(state.layers, layer, on);
  const locks = locking ? writeLayer(state.locks, layer, on) : state.locks;
  return layers === state.layers && locks === state.locks ? state : { ...state, layers, locks };
}

/** The text that names a layer state, to find a state that comes back. */
function layerStateKey(state: LayerState): string {
  return `${state.layers}/${state.locks}/${state.conditionalLocks}`;
}

/** The names of the layers whose bit is set, such as `{NAV, SYM}`. */
function layerStateText(layers: number, names: readonly string[]): string {
  return `{${names.filter((_, layer) => (layers & layerBit(layer)) !== 0).join(", ")}}`;
}

/**
 * Apply the conditional layers after a change of the layer state, as
 * `layer_state_changed_listener` in `app/src/conditional_layer.c` of ZMK
 * `5b51501` does.
 *
 * A pass first reads each conditional layer, in file order. A then-layer must
 * be on when any conditional layer with that then-layer has each of its
 * if-layers on in the raw layer state. A then-layer is locked by a conditional
 * layer when each of its if-layers is locked in the raw lock state, and the
 * pass keeps this in `conditionalLocks`. Then the pass visits each then-layer,
 * in ascending order, and reads the live state, which its own changes move.
 * A layer that must be on turns on when it is off, or when it must lock and is
 * not locked. A layer that must be off turns off when it is on and not locked,
 * or when its conditional lock is set. Then the pass clears the conditional
 * lock of that layer. Each change raises a new event, so the passes repeat
 * until a pass changes neither the layers nor the locks.
 *
 * @param state The layer state just after the change.
 * @param rules The layers and the conditional layers of the keymap.
 * @returns The layer state after the last pass, with its conditional locks.
 * @throws If a pass gives a layer state that an earlier pass gave. A pass
 *   follows from its layer state alone, so ZMK then loops without end, and the
 *   script cannot answer.
 */
function settleConditionalLayers(state: LayerState, rules: LayerRules): LayerState {
  const seen = new Set<string>([layerStateKey(state)]);
  for (let current = state; ; ) {
    let conditionalLocks = current.conditionalLocks;
    const wanted = new Set<number>();
    for (const c of rules.conditionals) {
      if (bitsSet(current.layers, c.ifLayers)) wanted.add(c.thenLayer);
      if (bitsSet(current.locks, c.ifLayers)) conditionalLocks |= layerBit(c.thenLayer);
    }
    let next: LayerState = { ...current, conditionalLocks };
    for (const layer of rules.thenLayers) {
      const locking = (next.conditionalLocks & layerBit(layer)) !== 0;
      const active = layerActive(next.layers, layer);
      const locked = layerLocked(next.locks, layer);
      if (wanted.has(layer)) {
        if (!active || (locking && !locked)) next = changeLayer(next, layer, true, locking);
      } else {
        if (active && (!locked || locking)) next = changeLayer(next, layer, false, locking);
        next = { ...next, conditionalLocks: next.conditionalLocks & ~layerBit(layer) };
      }
    }
    if (next.layers === current.layers && next.locks === current.locks) return next;
    if (seen.has(layerStateKey(next))) {
      throw new Error(
        `the conditional layers never settle from the layer state ${layerStateText(state.layers, rules.names)}: ` +
          "each pass changes a layer, and the state comes back, so ZMK loops without end",
      );
    }
    seen.add(layerStateKey(next));
    current = next;
  }
}

/**
 * Change one layer, and settle the conditional layers when the layer state
 * changes. `set_layer_state` raises a layer event only when a bit changes.
 */
function setLayer(state: LayerState, layer: number, on: boolean, locking: boolean, rules: LayerRules): LayerState {
  const next = changeLayer(state, layer, on, locking);
  return next === state ? state : settleConditionalLayers(next, rules);
}

/**
 * Press one layer key, as its behavior in ZMK `5b51501` does, and settle the
 * conditional layers after each change.
 *
 * - `&mo`, `&lt`, and `&sl` turn their layer on without a lock
 *   (`behavior_momentary_layer.c`).
 * - `&tog` carries `locking`. It turns its layer off when the layer is on and
 *   locked, and on with a lock otherwise. So `&tog` locks a layer that is on
 *   without a lock (`behavior_toggle_layer.c` and `zmk_keymap_layer_toggle`).
 * - `&to` carries `locking`. It turns each layer off, from the last layer down
 *   to layer 0, and then turns its layer on with a lock (`zmk_keymap_layer_to`).
 *   Each change raises its own event.
 *
 * @param state The layer state at the press.
 * @param key The layer key that the press found.
 * @param rules The layers and the conditional layers of the keymap.
 * @returns The layer state after the press and the last pass of the
 *   conditional layers.
 */
function pressLayerKey(state: LayerState, key: LayerKey, rules: LayerRules): LayerState {
  const locking = lockingAction(key.action);
  switch (key.action) {
    case MOMENTARY:
      return setLayer(state, key.layer, true, locking, rules);
    case TOGGLE: {
      const off = layerActive(state.layers, key.layer) && layerLocked(state.locks, key.layer);
      return setLayer(state, key.layer, !off, locking, rules);
    }
    case TO_LAYER: {
      let next = state;
      for (let layer = rules.names.length - 1; layer >= BASE_LAYER; layer--) {
        next = setLayer(next, layer, false, locking, rules);
      }
      return setLayer(next, key.layer, true, locking, rules);
    }
  }
}

/**
 * Release one layer key. The release turns the layer of the key off without
 * a lock, as `behavior_momentary_layer.c` of ZMK `5b51501` does, so it cannot
 * turn a locked layer off.
 *
 * @param state The layer state at the release.
 * @param key The layer key that the press found.
 * @param rules The layers and the conditional layers of the keymap.
 * @returns The layer state after the release and the last pass of the
 *   conditional layers.
 */
function releaseLayerKey(state: LayerState, key: LayerKey, rules: LayerRules): LayerState {
  return setLayer(state, key.layer, false, false, rules);
}

/**
 * Find the binding that a press of one position invokes, as
 * `zmk_keymap_position_state_changed` in `app/src/keymap.c` of ZMK `5b51501`
 * does: the first binding that is not `&trans`, from the highest layer that is
 * on down to layer 0.
 *
 * @param layers The layer state at the press.
 * @param position The binding position.
 * @param bindings The bindings of each layer, as the route search reads them.
 * @returns The layer key, or undefined when the binding is no layer key, or
 *   when each layer that is on holds `&trans` at the position.
 */
function resolveLayerKey(
  layers: number,
  position: number,
  bindings: readonly (readonly SearchBinding[])[],
): LayerKey | undefined {
  for (let layer = bindings.length - 1; layer >= BASE_LAYER; layer--) {
    if (!layerActive(layers, layer)) continue;
    const binding = bindings[layer][position];
    if (binding === TRANSPARENT) continue;
    return binding === OPAQUE_BINDING ? undefined : binding;
  }
  return undefined;
}

/** The text that the route search keys a state on, to visit it once. */
function searchStateKey(state: SearchState): string {
  return `${layerStateKey(state)}:${state.held.map((h) => `${h.position}.${h.key.holder}`).join(",")}`;
}

/**
 * Find a route from the base layer of a keymap to one of its layers.
 *
 * A route is a sequence of presses and releases, one key at a time, that turns
 * the target layer on. The search visits the states of the keyboard breadth
 * first. A state is the layer state of ZMK and the keys that are held down,
 * each with the layer key that its press found. The rules come from the source
 * of ZMK `5b51501`:
 *
 * - The layer state starts empty, and no key is held. Layer 0 is the default
 *   layer. A key resolves through it always, and `set_layer_state` refuses to
 *   turn it off. But the conditional layers read the raw layer state, so they
 *   see layer 0 on only after a key turns it on. The layer state also holds a
 *   lock bit for each layer. `changeLayer` gives the rules of the locks: a
 *   change that does not lock cannot turn a locked layer off.
 * - A press resolves its position from the highest layer that is on, down
 *   through `&trans`. `resolveLayerKey` gives the rule. The search presses only
 *   a position that resolves to a layer key, because another key changes no
 *   layer. It does not press a key that is held, or a position that a combo of
 *   one position takes. `readComboPositions` gives the rule.
 * - `&mo N` turns N on at the press and off at the release, without a lock.
 *   `&lt N KEY` does the same when it is held past its tapping term, because
 *   its hold binding is `&mo`. `&sl N` is a sticky key whose binding is `&mo`,
 *   and the search models it as `&mo N`.
 * - `&tog N` turns N off when it is on and locked, and on with a lock
 *   otherwise. So it locks a layer that a held `&mo` turned on. `&to N` turns
 *   each layer off, and then turns N on with a lock. The search taps each one,
 *   because a hold only blocks its position. `pressLayerKey` gives the rules.
 * - After each change of the layer state, the conditional layers settle.
 *   `settleConditionalLayers` gives the rules.
 *
 * From each state, the search tries each press and then each release, both
 * in ascending position. It stops at the first action that turns the target
 * on. So it always gives the same route, and no route is shorter.
 *
 * The keyboard can do each sequence that the search tries: press one key at a
 * time, and wait after each press and each release. The wait is longer than the
 * tapping term of `&lt`, the timeout of a combo, and the `release-after-ms` of
 * `&sl`. So the wait defeats each combo of two or more positions. A combo of
 * one position fires at its press, and no wait changes this. So the search
 * never presses its position. Thus the search never gives a false route, which
 * would pass a keymap whose Bluetooth keys are out of reach. This is true for
 * the layer behaviors with the properties that ZMK gives them, such as
 * `locking`. The search does not read a reference override such as
 * `&sl { lazy; };` or `&tog { /delete-property/ locking; };`. ZMK also holds a
 * limited count of hold-taps and sticky keys at the same time, such as
 * `CONFIG_ZMK_BEHAVIOR_STICKY_KEY_MAX_HELD`, and the search does not count
 * them.
 *
 * The search can miss a route, which gives a false "no route". That stops the
 * check loudly, so a person looks at the keymap:
 *
 * - After the release of `&sl N`, N stays on for up to `release-after-ms`, but
 *   the search turns N off at the release.
 * - A layer key inside a behavior of the keymap, such as a hold-tap whose
 *   `bindings` holds `<&mo>`, or in the `bindings` of a combo or a macro, is
 *   no route. The search does not read those bindings.
 * - The search takes the position of a combo of one position on each layer,
 *   also where the `layers` or the `require-prior-idle-ms` of the combo stops
 *   the combo.
 *
 * A layer argument is a number, or a name that a `#define` of the file gives a
 * number. A key position of a combo is the same. The search reads each layer
 * key, each conditional layer, and each combo before it starts, also on a layer
 * that no key reaches. So an argument that it cannot resolve stops the run
 * wherever it stands.
 *
 * @param keymap The keymap that `readKeymapTree` read, with its files.
 * @param target The name of the layer to reach.
 * @param names The name of each binding position, for the route.
 * @returns The last step of the route. It is the layer key of the last press
 *   when that key names the target. Otherwise it is the first conditional layer,
 *   in file order, whose then-layer is the target and whose if-layers are all
 *   on. It is undefined when no route reaches the target.
 * @throws If a layer argument is a name that no `#define` gives a number, or a
 *   number past the last layer. If a layer behavior holds the wrong count of
 *   parameters. If `readConditionalLayers` or `readComboPositions` throws. If
 *   the conditional layers never settle. If the search passes
 *   `ROUTE_SEARCH_LIMIT` states, because it then has no answer.
 */
function routeTo(keymap: KeymapTree, target: string, names: readonly string[]): LayerRoute | undefined {
  const layerNames = keymap.layers.map((layer) => layer.name);
  const layerOf = indexResolver(keymap.tree.defines, "layer", layerNames);

  const bindings: SearchBinding[][] = keymap.layers.map((layer, holder) =>
    keymap.words[layer.name].map((words, position): SearchBinding => {
      const [label, ...parameters] = words;
      if (label === TRANSPARENT) return TRANSPARENT;
      const behavior = LAYER_BEHAVIORS.get(label);
      if (behavior === undefined) return OPAQUE_BINDING;
      const binding = words.join(" ");
      const where = `layer ${layer.name}, ${names[position]}: the binding ${REFERENCE}${binding}`;
      if (parameters.length !== behavior.parameters) {
        throw new Error(
          `${where} holds ${parameters.length} parameter(s), and ${REFERENCE}${label} takes ${behavior.parameters}`,
        );
      }
      return {
        action: behavior.action,
        layer: layerOf(parameters[0], where),
        holder,
        route: { kind: KEY_ROUTE, layer: layer.name, position: names[position], binding },
      };
    }),
  );
  const conditionals = readConditionalLayers(keymap, layerOf);
  const comboPositions = readComboPositions(keymap, indexResolver(keymap.tree.defines, "position", names));
  const rules: LayerRules = {
    names: layerNames,
    conditionals,
    thenLayers: [...new Set(conditionals.map((c) => c.thenLayer))].sort((a, b) => a - b),
  };
  const goal = layerNames.indexOf(target);

  // The route when an action leaves the target on, or undefined. The start
  // state and each state after an action are states where the conditional
  // layers have settled. So when the target comes on and the press did not
  // name it, a conditional layer of the target has each of its if-layers on.
  const reached = (layers: number, pressed: LayerKey | undefined): LayerRoute | undefined => {
    if ((layers & layerBit(goal)) === 0) return undefined;
    if (pressed !== undefined && pressed.layer === goal) return pressed.route;
    const conditional = conditionals.find((c) => c.thenLayer === goal && bitsSet(layers, c.ifLayers));
    if (conditional === undefined) return undefined;
    return {
      kind: CONDITIONAL_ROUTE,
      node: conditional.node,
      ifLayers: conditional.ifLayers.map((index) => layerNames[index]),
    };
  };

  const start: SearchState = { layers: 0, locks: 0, conditionalLocks: 0, held: [] };
  const queue: SearchState[] = [start];
  const seen = new Set<string>([searchStateKey(start)]);
  const visit = (state: SearchState): void => {
    const key = searchStateKey(state);
    if (seen.has(key)) return;
    if (seen.size >= ROUTE_SEARCH_LIMIT) {
      throw new Error(
        `the route search to ${target} passed ${ROUTE_SEARCH_LIMIT} states of the layers and the held keys, ` +
          `and it did not finish, so nobody knows whether a route reaches ${target}`,
      );
    }
    seen.add(key);
    queue.push(state);
  };

  for (let next = 0; next < queue.length; next++) {
    const state = queue[next];
    const { layers, held } = state;
    for (let position = 0; position < names.length; position++) {
      if (comboPositions.has(position) || held.some((h) => h.position === position)) continue;
      const key = resolveLayerKey(layers, position, bindings);
      if (key === undefined) continue;
      const after = pressLayerKey(state, key, rules);
      const route = reached(after.layers, key);
      if (route !== undefined) return route;
      // A tap of `&tog` or `&to` leaves its position free.
      const stillHeld =
        key.action === MOMENTARY ? [...held, { position, key }].sort((a, b) => a.position - b.position) : held;
      visit({ ...after, held: stillHeld });
    }
    for (const { position, key } of held) {
      const after = releaseLayerKey(state, key, rules);
      const route = reached(after.layers, undefined);
      if (route !== undefined) return route;
      visit({ ...after, held: held.filter((h) => h.position !== position) });
    }
  }
  return undefined;
}

/** What the wireless Sofle keymap holds. */
export interface SofleKeymap {
  /** The 60 bindings of each layer, by layer name, without a leading `&`. */
  readonly layers: Readonly<Record<string, readonly string[]>>;
  /**
   * The 4 encoder directions of each layer, by layer name, in the order of
   * `ENCODER_NAMES`.
   */
  readonly encoders: Readonly<Record<string, readonly string[]>>;
  /**
   * The last step of a shortest route from `DEF` that turns `ADJ` on: a layer
   * key, or a conditional layer. It is undefined when no sequence of presses
   * and releases turns `ADJ` on, so the Bluetooth keys are out of reach, as far
   * as the search can tell. `routeTo` gives the rules.
   */
  readonly adjRoute: LayerRoute | undefined;
}

/**
 * Read every layer of the wireless Sofle keymap, with its encoders.
 *
 * The layers are `DEF`, `NAV`, `SYM`, and `ADJ`, in that order, with 60
 * bindings each, in the order of `SOFLE_MATRIX_ORDER`. The keymap of the vendor
 * names its layers `default_layer`, `lower_layer`, and so on, so it stops the
 * run.
 *
 * The encoders of every layer must resolve, also on `ADJ`, which the export
 * does not compare. A keymap that the script cannot read in full is a keymap
 * that nobody read. `layerEncoders` gives the rules.
 *
 * The reader also finds a route from `DEF` to `ADJ`, the layer of the
 * Bluetooth keys: a sequence of presses and releases that the keyboard can do.
 * `routeTo` gives the rules.
 *
 * @param source The whole text of `sofle.keymap`, comments and all.
 * @param place Where the keymap file stands. A reader of a real keymap file
 *   must give it, so that a block in a file that the keymap includes in quotes
 *   stops the run too. Without it, the reader sees the source alone, and only
 *   a test of one file does that.
 * @returns The bindings and the encoder directions of each layer, and the last
 *   step of the route that turns `ADJ` on.
 * @throws If the layers are not the 4 layers this keyboard has, with 60
 *   bindings each, if the file is not devicetree that the reader can read, if
 *   another block, in the keymap file or in an included file, can change the
 *   keymap, a layer, a sensor behavior, the conditional layers, or the combos,
 *   if the conditional layers or the combos stand in an included file, if an
 *   included file cannot be read, or if an encoder of a layer does not
 *   resolve. Each error about one layer names it. If the route search cannot
 *   resolve a layer argument or read a conditional layer or a combo, if the
 *   conditional layers never settle, or if the search does not finish. No
 *   route is no error: it gives an undefined `adjRoute`.
 */
export function parseSofleKeymap(source: string, place?: KeymapPlace): SofleKeymap {
  const keymap = readKeymapTree(source, SOFLE_LAYERS, SOFLE_KEYS, place);
  const encoders: Record<string, string[]> = {};
  for (const layer of keymap.layers) {
    encoders[layer.name] = withContext(
      () => layerEncoders(layer, keymap),
      (message) => `layer ${layer.name}: ${message}`,
    );
  }
  return {
    layers: keymap.bindings,
    encoders,
    adjRoute: routeTo(keymap, ADJ_LAYER, SOFLE_POSITION_NAMES),
  };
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
 * Compare one layer of the wired Sofle with one layer of a wireless keyboard.
 *
 * A position where the wired keyboard holds a key and the wireless keyboard
 * holds something else is a mismatch. A position where the wired keyboard is
 * transparent and the wireless keyboard holds a key is an extra, which is
 * correct: the Corne carries layer keys and symbols that the Sofle has no room
 * for, and the wireless Sofle can carry a key where the wired one has none.
 *
 * One rule serves the 42 shared positions of the Corne, the 60 positions of the
 * wireless Sofle, and the 4 encoder directions of the wireless Sofle. Only the
 * names change. The count of names is the count of bindings that each side
 * must hold, so a count and a list of names can never disagree.
 *
 * @param layer The layer name, for the report.
 * @param wired The bindings of the wired Sofle, already translated, in the
 *   order of `names`.
 * @param wireless The bindings of the wireless layer, in the order of `names`.
 * @param names The name of each position, for the report. It defaults to the
 *   42 shared positions of the Corne.
 * @returns The count compared, the mismatches, and the extras.
 * @throws If either side does not hold one binding for each name.
 */
export function compare(
  layer: string,
  wired: readonly string[],
  wireless: readonly string[],
  names: readonly string[] = POSITION_NAMES,
): Comparison {
  const count = names.length;
  for (const [side, bindings] of [
    ["wired", wired],
    ["wireless", wireless],
  ] as const) {
    if (bindings.length !== count) {
      throw new Error(`layer ${layer}, ${side}: expected ${count} bindings, got ${bindings.length}`);
    }
  }

  const mismatches: Difference[] = [];
  const extras: Difference[] = [];
  for (let i = 0; i < count; i += 1) {
    if (wired[i] === wireless[i]) continue;
    const difference = {
      layer,
      position: names[i],
      wired: wired[i],
      wireless: wireless[i],
    };
    if (wired[i] === TRANSPARENT) extras.push(difference);
    else mismatches.push(difference);
  }
  return { compared: count, mismatches, extras };
}

/** One position where the Sofle `ADJ` layer and the Corne `ADJ` layer part. */
export interface AdjDifference {
  /** The name of the position, from `POSITION_NAMES`. */
  readonly position: string;
  /** The binding of the Corne, without its `&`. */
  readonly corne: string;
  /** The binding of the wireless Sofle, without its `&`. */
  readonly sofle: string;
}

/** What the comparison of the Sofle `ADJ` layer with the Corne `ADJ` layer found. */
export interface AdjComparison {
  /** The count of positions compared: the 42 shared positions. */
  readonly compared: number;
  /** Each position where the two layers hold different bindings. */
  readonly mismatches: readonly AdjDifference[];
}

/**
 * Compare the `ADJ` layer of the wireless Sofle with the `ADJ` layer of the
 * Corne, at the 42 positions that the two keyboards share.
 *
 * The `ADJ` layer holds the Bluetooth keys, and they must stand at the same
 * positions on both keyboards. Both sides are wireless keymaps that must be
 * the same, so this comparison is strict. Each position where the two hold
 * different bindings is a mismatch, also a position where the Corne holds
 * `&trans` and the Sofle holds a key. The rule of `compare`, which keeps a
 * wireless key where the export is transparent, does not apply here.
 *
 * The comparison does not read the 18 positions that only the Sofle has.
 *
 * @param corne The 42 bindings of the Corne `ADJ` layer, in Corne order.
 * @param sofle The 60 bindings of the Sofle `ADJ` layer, in Sofle order.
 * @returns The count compared, and each mismatch, named from `POSITION_NAMES`.
 * @throws If the Corne layer does not hold 42 bindings, or if the Sofle layer
 *   does not hold 60.
 */
export function compareAdj(corne: readonly string[], sofle: readonly string[]): AdjComparison {
  if (corne.length !== SHARED_PER_LAYER) {
    throw new Error(`layer ${ADJ_LAYER}, ${CORNE}: expected ${SHARED_PER_LAYER} bindings, got ${corne.length}`);
  }
  const shared = withContext(
    () => sofleSharedBindings(sofle),
    (message) => `layer ${ADJ_LAYER}, ${SOFLE}: ${message}`,
  );
  const mismatches: AdjDifference[] = [];
  POSITION_NAMES.forEach((position, i) => {
    if (corne[i] !== shared[i]) mismatches.push({ position, corne: corne[i], sofle: shared[i] });
  });
  return { compared: POSITION_NAMES.length, mismatches };
}

// ---------------------------------------------------------------------------
// The home row mods against the tap-hold settings of the wired Sofle
// ---------------------------------------------------------------------------

/**
 * The part of a keyboard that a key position belongs to.
 *
 * Each thumb key is a side of its own. A home row key of either hand takes
 * every thumb key as a trigger, so a thumb belongs to neither hand here.
 *
 * The firmware of the wired Sofle must agree. Its `keyboard.json` gives each
 * thumb the hand `*`, and `wiredHandDifferences` compares it.
 */
type Side = "left" | "right" | "thumb";
const LEFT_SIDE: Side = "left";
const RIGHT_SIDE: Side = "right";
const THUMB_SIDE: Side = "thumb";

/**
 * The Vial matrix column of the encoder push in the thumb row of each half:
 * `[4, 5]` on the left half and `[9, 5]` on the right half. `SOFLE_MATRIX_ORDER`
 * puts them at position 42 and position 43. An encoder push is no thumb key,
 * so it belongs to its hand, as Lock-Free-Labs/keyboards#11 decides.
 */
const ENCODER_PUSH_COLUMN = SOFLE_COLUMNS - 1;

/**
 * Give the side of one Vial matrix cell of the Sofle.
 *
 * @param cell The `[row, column]` of the cell. Rows 0 to 4 are the left half,
 *   and rows 5 to 9 are the right half.
 * @returns `thumb` for a key of the thumb row other than the encoder push,
 *   else the hand of the half.
 */
function cellSide([row, column]: readonly [number, number]): Side {
  if (row % SOFLE_ROWS === THUMB_ROW && column !== ENCODER_PUSH_COLUMN) return THUMB_SIDE;
  return row < SOFLE_ROWS ? LEFT_SIDE : RIGHT_SIDE;
}

/** The side of each wireless Sofle position, in position order. */
const SOFLE_SIDES: readonly Side[] = SOFLE_MATRIX_ORDER.map(cellSide);

/**
 * The side of each Corne position, in position order. Each Corne position is a
 * Sofle position too, so the side comes from the same table.
 */
const CORNE_SIDES: readonly Side[] = SOFLE_SHARED_POSITIONS.map((position) => SOFLE_SIDES[position]);

/** A QMK mod-tap keycode, such as `LCTL_T(KC_A)`. */
const MOD_TAP_CODE = /^[A-Z]+_T\(/;

/**
 * The label of each hold-tap behavior that a QMK mod-tap maps to. The labels
 * come from `TRANSLATIONS`, so a new node of a mod-tap cannot go unchecked.
 */
const HOME_ROW_LABELS: readonly string[] = [
  ...new Set(
    Object.entries(TRANSLATIONS)
      .filter(([code]) => MOD_TAP_CODE.test(code))
      .map(([, binding]) => binding.split(" ")[0]),
  ),
].sort();

/** The block of a Vial export that holds the QMK settings, by Vial number. */
const SETTINGS_BLOCK = "settings";

/**
 * The Vial numbers of the five QMK settings that decide when a home row key
 * gives its modifier. Source: the `protos` table of
 * `vial-qmk/quantum/qmk_settings.c`, and `vial-qmk/quantum/action_tapping.c`
 * for what each one does. Setting 22 is the Permissive Hold bit of
 * `tapping_v2`, setting 26 is its Chordal Hold bit, and setting 27 is
 * `flow_tap_term`. Settings 23 and 24 are the Hold On Other Key Press and
 * Retro Tapping switches (lines 71 and 72 of the table). Hold On Other Key
 * Press decides on the press of the next key, before the release that
 * Permissive Hold waits for. So it wins when both are on.
 */
const PERMISSIVE_HOLD_SETTING = "22";
const HOLD_ON_OTHER_KEY_PRESS_SETTING = "23";
const RETRO_TAPPING_SETTING = "24";
const CHORDAL_HOLD_SETTING = "26";
const FLOW_TAP_SETTING = "27";

/** The name of each setting, for the messages. */
const SETTING_NAMES: Readonly<Record<string, string>> = {
  [PERMISSIVE_HOLD_SETTING]: "Permissive Hold",
  [HOLD_ON_OTHER_KEY_PRESS_SETTING]: "Hold On Other Key Press",
  [RETRO_TAPPING_SETTING]: "Retro Tapping",
  [CHORDAL_HOLD_SETTING]: "Chordal Hold",
  [FLOW_TAP_SETTING]: "Flow Tap",
};

/**
 * The QMK mod-taps that keep Permissive Hold when the wired keymap defines
 * `SHIFT_ONLY_FLAG`: Shift alone, of either hand. Vial holds one Permissive
 * Hold switch for the whole keyboard. With the flag, `get_permissive_hold` in
 * `vial-qmk/quantum/qmk_settings.c` also asks `is_permissive_hold_key` of
 * `vial-qmk/quantum/permissive_hold_shift_only.h`, which takes the switch away
 * from each other mod-tap. The QMK test
 * `tests/tap_hold_configurations/permissive_hold_shift_only` tests that
 * function. Thus a fast "sm" types "sm" on all three keyboards, and a fast J+1
 * still types "!" (issue Lock-Free-Labs/keyboards#35).
 *
 * The script reads whether the flag is defined, but it cannot read that C
 * function, so this list repeats its rule. When the function changes, change
 * this list too.
 */
const WIRED_PERMISSIVE_HOLD_MOD_TAPS: readonly string[] = ["LSFT_T", "RSFT_T"];

/** The define of the wired keymap that limits Permissive Hold to Shift. */
const SHIFT_ONLY_FLAG = "PERMISSIVE_HOLD_SHIFT_ONLY";

/** The C preprocessor that reads the `config.h` of the wired keymap. */
const PREPROCESSOR = "cc";

/**
 * Ask the C preprocessor for each macro that a `config.h` defines.
 *
 * The preprocessor gives the answer, so nothing is matched in the text: a
 * define in a comment, under `#if 0`, or after an `#undef` does not count.
 * The run gives no define of the QMK build, so a define inside an `#ifdef` of
 * a build option, such as `OLED_ENABLE`, reads as absent. `-undef` and
 * `-nostdinc` keep the macros of the compiler and of the system out.
 *
 * @param path The `config.h`.
 * @returns The output of `cc -dM -E`: one `#define` line for each macro.
 * @throws If the file does not exist, if the preprocessor cannot run, or if
 *   it exits with an error. A missing file must not read as "no flag".
 */
export function preprocessorDefines(path: string): string {
  if (!existsSync(path)) {
    throw new Error(`${path} does not exist, so nobody knows whether ${SHIFT_ONLY_FLAG} is defined`);
  }
  const run = spawnSync(PREPROCESSOR, ["-dM", "-E", "-undef", "-nostdinc", "-x", "c", path], { encoding: "utf8" });
  if (run.error !== undefined) throw new Error(`cannot run ${PREPROCESSOR}: ${run.error.message}`);
  if (run.status !== 0) {
    throw new Error(`${PREPROCESSOR} -dM -E ${path} exited with ${run.status}: ${run.stderr.trim()}`);
  }
  return run.stdout;
}

/**
 * Say whether the output of `cc -dM -E` defines one macro.
 *
 * @param defines The output of `preprocessorDefines`.
 * @param name The name of the macro, such as `PERMISSIVE_HOLD_SHIFT_ONLY`.
 * @returns True when a line defines exactly that name.
 */
export function definesMacro(defines: string, name: string): boolean {
  return defines.split("\n").some((line) => {
    const [directive, macro] = line.trim().split(WHITESPACE_RUN);
    return directive === "#define" && macro === name;
  });
}

/**
 * The QMK mod-tap kinds that map to one home row mod node, such as `LSFT_T`
 * for `hsl`.
 *
 * @param label The label of the node.
 * @param translations The QMK translations. The tests pass their own.
 * @returns The kind of each mod-tap that `translations` maps to the label.
 */
function modTapKinds(label: string, translations: Readonly<Record<string, string>> = TRANSLATIONS): string[] {
  return Object.entries(translations)
    .filter(([code, binding]) => MOD_TAP_CODE.test(code) && binding.split(" ")[0] === label)
    .map(([code]) => code.slice(0, code.indexOf("(")));
}

/**
 * Say whether the firmware of the wired Sofle gives Permissive Hold to the keys
 * of one home row mod node. The self-test proves that the mod-taps of each
 * node all get it or all do not, because one node has one flavor.
 *
 * @param label The label of the node, such as `hsl`.
 * @returns True when each mod-tap that maps to the node gets Permissive Hold.
 */
function wiredPermissiveHold(label: string): boolean {
  const kinds = modTapKinds(label);
  return kinds.length > 0 && kinds.every((kind) => WIRED_PERMISSIVE_HOLD_MOD_TAPS.includes(kind));
}

/** The value of a switch of the Vial settings that is on. 0 is off. */
const SWITCH_ON = 1;

/**
 * The tap-hold settings of the wired Sofle that the home row mods of both
 * wireless keyboards must agree with.
 */
export interface TapHoldSettings {
  /** A key that goes down and comes up under a mod-tap makes a hold. */
  readonly permissiveHold: boolean;
  /** A key that goes down under a mod-tap makes a hold at once. It wins over Permissive Hold. */
  readonly holdOnOtherKeyPress: boolean;
  /** A mod-tap that is held alone, with no other key, still makes a tap on release. */
  readonly retroTapping: boolean;
  /** Only a key of the other hand makes that hold. */
  readonly chordalHold: boolean;
  /** A mod-tap that comes sooner than this after a key is a tap. 0 is off. */
  readonly flowTapMs: number;
}

/** The name of a setting and its Vial number, such as `Flow Tap (Vial setting 27)`. */
function settingText(setting: string): string {
  return `${SETTING_NAMES[setting]} (Vial setting ${setting})`;
}

/**
 * Read one setting of the `settings` block as a whole number.
 *
 * @param settings The `settings` block.
 * @param setting The Vial number of the setting, as the block writes it.
 * @returns The value.
 * @throws If the block does not hold the setting, or if the value is not a
 *   whole number of 0 or more. A missing setting must not read as off.
 */
function settingValue(settings: JsonObject, setting: string): number {
  const value = settings[setting];
  if (value === undefined) {
    throw new Error(
      `the ${SETTINGS_BLOCK} block of the export holds no ${settingText(setting)} — ` +
        "a missing setting must not read as off",
    );
  }
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0) {
    throw new Error(`${settingText(setting)} is ${JSON.stringify(value)}, not a whole number of 0 or more`);
  }
  return value;
}

/**
 * Read one switch of the `settings` block.
 *
 * @param settings The `settings` block.
 * @param setting The Vial number of the switch.
 * @returns True when the switch is on.
 * @throws If the block does not hold the switch, or if its value is not 0 or 1.
 */
function settingSwitch(settings: JsonObject, setting: string): boolean {
  const value = settingValue(settings, setting);
  if (value !== 0 && value !== SWITCH_ON) throw new Error(`${settingText(setting)} is ${value}, not 0 or 1`);
  return value === SWITCH_ON;
}

/**
 * Read the tap-hold settings of a Vial export.
 *
 * The milliseconds of the tapping term and of the quick tap term stay out.
 * QMK and ZMK count those times in different ways, so the values do not
 * translate. The on and off state of each rule does.
 *
 * @param exported The parsed `.vil` file.
 * @returns Permissive Hold, Hold On Other Key Press, Retro Tapping, Chordal
 *   Hold, and the Flow Tap term.
 * @throws If the export holds no `settings` block, if the block is not an
 *   object, or if one of the five settings is missing or not valid.
 */
export function tapHoldSettings(exported: unknown): TapHoldSettings {
  if (!isJsonObject(exported)) {
    throw new Error(`expected the Vial export to be a JSON object, got ${jsonKind(exported)}`);
  }
  const settings = exported[SETTINGS_BLOCK];
  if (settings === undefined) {
    throw new Error(`the export holds no ${SETTINGS_BLOCK} block, so nobody knows its tap-hold settings`);
  }
  if (!isJsonObject(settings)) {
    throw new Error(`expected the ${SETTINGS_BLOCK} block of the Vial export to be a JSON object, got ${jsonKind(settings)}`);
  }
  return {
    permissiveHold: settingSwitch(settings, PERMISSIVE_HOLD_SETTING),
    holdOnOtherKeyPress: settingSwitch(settings, HOLD_ON_OTHER_KEY_PRESS_SETTING),
    retroTapping: settingSwitch(settings, RETRO_TAPPING_SETTING),
    chordalHold: settingSwitch(settings, CHORDAL_HOLD_SETTING),
    flowTapMs: settingValue(settings, FLOW_TAP_SETTING),
  };
}

/** The `compatible` of a ZMK hold-tap behavior. */
const HOLD_TAP_COMPATIBLE = "zmk,behavior-hold-tap";

/** The properties of a hold-tap node that the comparison reads. */
const FLAVOR_PROPERTY = "flavor";
const TRIGGER_POSITIONS_PROPERTY = "hold-trigger-key-positions";
const TRIGGER_ON_RELEASE_PROPERTY = "hold-trigger-on-release";
const RETRO_TAP_PROPERTY = "retro-tap";

/** The three flavors that the switches of the wired Sofle can give. */
const HOLD_PREFERRED_FLAVOR = "hold-preferred";
const BALANCED_FLAVOR = "balanced";
const TAP_PREFERRED_FLAVOR = "tap-preferred";

/**
 * The flavor of a hold-tap node that names none. Source: the binding
 * `zmk,behavior-hold-tap.yaml` of ZMK `5b51501`.
 */
const DEFAULT_FLAVOR = HOLD_PREFERRED_FLAVOR;

/**
 * The two properties that give a hold-tap node an idle rule. ZMK reads the
 * deprecated `global-quick-tap` as `require-prior-idle-ms` with the value of
 * `quick-tap-ms` (`behavior_hold_tap.c` of ZMK `5b51501`).
 */
const IDLE_PROPERTIES = ["global-quick-tap", "require-prior-idle-ms"] as const;

/** One home row mod node of a wireless keymap, as far as the comparison reads it. */
export interface HomeRowNode {
  /** The label, such as `hml`. */
  readonly label: string;
  /** The file and the line of the node, for the report. */
  readonly where: string;
  /** The flavor, or the default of ZMK when the node names none. */
  readonly flavor: string;
  /** Each property of `IDLE_PROPERTIES` that the node holds. */
  readonly idle: readonly string[];
  /** The trigger positions, with each `#define` spread, or undefined if none. */
  readonly triggers: readonly number[] | undefined;
  /** True when the node holds `hold-trigger-on-release`. */
  readonly onRelease: boolean;
  /** True when the node holds `retro-tap`. */
  readonly retroTap: boolean;
}

/** One devicetree file that the reader read, with its path. */
interface ReadFile {
  readonly path: string;
  readonly tree: Devicetree;
  /**
   * Each `#define` that the files on the include chain give before the
   * `#include` line that leads to this file. `readIncludes` sets it. A file
   * that nothing includes has none.
   */
  readonly inherited?: ReadonlyMap<string, string>;
}

/**
 * Stop the run when an included file gives a name a value that differs from
 * the value that the chain of includes gave it. The reader already refuses a
 * second value for one name in one file. This is the same rule across files.
 *
 * @param inherited Each `#define` that stands before the `#include` line.
 * @param own Each `#define` of the included file.
 * @param includer The file that holds the `#include` line.
 * @param included The included file.
 * @throws If a name has two values.
 */
function refuseSecondValues(
  inherited: ReadonlyMap<string, string>,
  own: ReadonlyMap<string, string>,
  includer: string,
  included: string,
): void {
  for (const [name, value] of own) {
    const earlier = inherited.get(name);
    if (earlier !== undefined && earlier !== value) {
      throw new Error(
        `#define ${name} has the value "${earlier}" before the #include of ${included} in ${includer}, ` +
          `and the value "${value}" in that file — nobody can tell which value a use of ${name} means`,
      );
    }
  }
}

/**
 * The names that a node of a file can use in a cell: each `#define` of the
 * file, and each `#define` that the include chain gives before the line that
 * leads to the file.
 *
 * @param file The file that holds the node.
 * @returns The names and their values.
 */
function visibleDefines(file: ReadFile): ReadonlyMap<string, string> {
  return new Map([...(file.inherited ?? []), ...file.tree.defines]);
}

/**
 * Read each file that a file includes in quotes, at any depth.
 *
 * The preprocessor looks for a quoted file beside the file that includes it,
 * so this function does the same. A file that two files include is read once.
 * Each file that it reads gets the `#define`s that stand before the `#include`
 * line that leads to it, as the preprocessor gives them.
 *
 * @param first The file that the walk starts from, already read.
 * @param read Reads a file. The tests pass their own.
 * @returns The first file, then each included file in the order found.
 * @throws If an included file cannot be read, if it is not devicetree that
 *   the reader can read, or if it gives a name a second value. The message
 *   names the file.
 */
function readIncludes(first: ReadFile, read: (path: string) => string): ReadFile[] {
  const files: ReadFile[] = [];
  const pending: { path: string; from: string; defines: ReadonlyMap<string, string> }[] = [];
  const seen = new Set<string>();
  const visit = (file: ReadFile): void => {
    seen.add(file.path);
    files.push(file);
    file.tree.includes.forEach((name, index) => {
      // The file gives its includes each define that it got, and each define
      // that stands before the line of the include.
      const defines = new Map([...(file.inherited ?? []), ...file.tree.includeDefines[index]]);
      pending.push({ path: join(dirname(file.path), name), from: file.path, defines });
    });
  };
  visit(first);
  for (let next = pending.shift(); next !== undefined; next = pending.shift()) {
    if (seen.has(next.path)) continue;
    const { path, from, defines } = next;
    const tree = readFileTree(path, read);
    refuseSecondValues(defines, tree.defines, from, path);
    visit({ path, tree, inherited: defines });
  }
  return files;
}

/**
 * Read one devicetree file.
 *
 * @param path The file.
 * @param read Reads a file. The tests pass their own.
 * @returns The tree of the file.
 * @throws If the file cannot be read, or if it is not devicetree that the
 *   reader can read. The message names the file.
 */
function readFileTree(path: string, read: (path: string) => string): Devicetree {
  return withContext(
    () => readDevicetree(read(path)),
    (message) => `${path}: ${message}`,
  );
}

/**
 * Read a keymap, and each file that it includes in quotes, at any depth.
 * `readIncludes` gives the rules.
 *
 * @param path The keymap.
 * @param read Reads a file. The tests pass their own.
 * @returns The keymap first, then each included file in the order found.
 * @throws If a file cannot be read, or if it is not devicetree that the reader
 *   can read. The message names the file.
 */
function readWithIncludes(path: string, read: (path: string) => string): ReadFile[] {
  return readIncludes({ path, tree: readFileTree(path, read) }, read);
}

/**
 * Turn one cell of a trigger list into key positions.
 *
 * A cell is a number, or the name of an object-like `#define` whose value is
 * numbers or such names. The `#define` stands in the file of the node, or in a
 * file on its include chain before the `#include` line that leads to it. Both
 * wireless keyboards name their lists, for example
 * `#define HRM_THUMBS 50 51 52`.
 *
 * @param cell One cell of the property.
 * @param defines Each `#define` that the file of the node sees.
 * @param names The names that the expansion passed through, outermost first.
 * @returns The positions, in the order that the cell gives them.
 * @throws If a name has no `#define`, if a `#define` is empty, or if a
 *   `#define` names itself, directly or through other names.
 */
function cellPositions(cell: string, defines: ReadonlyMap<string, string>, names: readonly string[] = []): number[] {
  if (CELL_NUMBER.test(cell)) return [Number(cell)];
  const value = defines.get(cell);
  if (value === undefined) throw new Error(`the cell ${cell} is not a number, and no #define of its file gives it one`);
  if (names.includes(cell)) throw new Error(`#define ${names[0]} names itself: ${[...names, cell].join(", ")}`);
  if (value === "") throw new Error(`#define ${cell} is empty, so it gives no position`);
  return value.split(WHITESPACE_RUN).flatMap((word) => cellPositions(word, defines, [...names, cell]));
}

/**
 * Read the trigger positions of a hold-tap node.
 *
 * @param property The `hold-trigger-key-positions` property.
 * @param defines Each `#define` that the file of the node sees.
 * @returns The positions, in file order.
 * @throws If a value is not a cell array, or if a cell gives no position.
 */
function triggerPositions(property: DevicetreeProperty, defines: ReadonlyMap<string, string>): number[] {
  return property.values.flatMap((value) => {
    if (value.kind !== CELLS) throw new Error(`${property.name} holds ${VALUE_NAMES[value.kind]}, not a cell array`);
    return value.cells.flatMap((cell) => cellPositions(cell, defines));
  });
}

/**
 * Read the text of a property that holds one string, such as `flavor`.
 *
 * @param property The property.
 * @returns The text of the string.
 * @throws If the property does not hold exactly one string.
 */
function oneString(property: DevicetreeProperty): string {
  const [value, ...more] = property.values;
  if (value === undefined || value.kind !== STRING || more.length > 0) {
    throw new Error(`${property.name} is not one string`);
  }
  return value.text;
}

/**
 * Read one home row mod node.
 *
 * @param label The label of the node.
 * @param node The node.
 * @param defines Each `#define` that the file of the node sees.
 * @param where The file and the line of the node.
 * @returns What the comparison reads of the node.
 * @throws If the node is not a hold-tap, or if a property that the comparison
 *   reads is not in the form that ZMK reads.
 */
function readHomeRowNode(
  label: string,
  node: DevicetreeNode,
  defines: ReadonlyMap<string, string>,
  where: string,
): HomeRowNode {
  if (!carriesCompatible(node, HOLD_TAP_COMPATIBLE)) {
    throw new Error(`the node is not a ${HOLD_TAP_COMPATIBLE} behavior`);
  }
  const named = (name: string): DevicetreeProperty | undefined => node.properties.find((p) => p.name === name);
  const flavor = named(FLAVOR_PROPERTY);
  const triggers = named(TRIGGER_POSITIONS_PROPERTY);
  return {
    label,
    where,
    flavor: flavor === undefined ? DEFAULT_FLAVOR : oneString(flavor),
    idle: IDLE_PROPERTIES.filter((name) => named(name) !== undefined),
    triggers: triggers === undefined ? undefined : triggerPositions(triggers, defines),
    onRelease: named(TRIGGER_ON_RELEASE_PROPERTY) !== undefined,
    retroTap: named(RETRO_TAP_PROPERTY) !== undefined,
  };
}

/**
 * Read the home row mod nodes of a wireless keymap: one node for each label of
 * `HOME_ROW_LABELS`.
 *
 * Both wireless keyboards keep the nodes in `config/homerow-mods.dtsi`, which
 * the keymap includes in quotes through `config/<keyboard>-homerow-mods.dtsi`.
 * So the reader looks through the keymap and
 * through each file that it includes in quotes, at any depth.
 *
 * @param keymapPath The keymap.
 * @param read Reads a file. The tests pass their own.
 * @returns One node for each label, in the order of `HOME_ROW_LABELS`.
 * @throws If a file cannot be read, if no node or more than one node carries
 *   a label, if a block of any file that the reader read changes a node from
 *   outside it (`refuseMerges` gives the forms), or if a node is not a
 *   hold-tap that the reader can read. A node that nobody read is a comparison
 *   that nobody made.
 */
export function homeRowNodes(keymapPath: string, read: (path: string) => string): HomeRowNode[] {
  const files = readWithIncludes(keymapPath, read);
  return HOME_ROW_LABELS.map((label) => {
    // The first check gives a short message for the most common form. The
    // check of `refuseMerges`, below, covers every other form in every file.
    for (const file of files) {
      const override = file.tree.blocks.find((block) => block.name === `${REFERENCE}${label}`);
      if (override !== undefined) {
        throw new Error(`${file.path} line ${override.line}: a block changes ${label} from outside its node, ${NO_MERGE}`);
      }
    }
    const found = files.flatMap((file) =>
      [...eachPlacedNode(file.tree.blocks)].filter((placed) => placed.node.label === label).map((placed) => ({ file, placed })),
    );
    if (found.length === 0) {
      throw new Error(
        `no node carries the label ${label} in ${files.map((file) => file.path).join(", ")}, ` +
          "so nobody can read the rules of its home row mods",
      );
    }
    if (found.length > 1) {
      const places = found.map(({ file, placed }) => `${file.path} line ${placed.node.line}`);
      throw new Error(`the label ${label} stands on ${found.length} nodes: ${places.join(", ")}`);
    }
    const [{ file, placed }] = found;
    const { node } = placed;
    refuseMerges(file.tree, placed, { node: `home row mod ${label}` }, files);
    const where = `${file.path} line ${node.line}`;
    return withContext(
      () => readHomeRowNode(label, node, visibleDefines(file), where),
      (message) => `${where}: ${label}: ${message}`,
    );
  });
}

/** One way in which a home row mod node does not agree with the settings. */
export interface HomeRowDifference {
  /** The wireless keyboard, such as `Corne`. */
  readonly keyboard: string;
  /** The label of the node. */
  readonly label: string;
  /** What differs, and the setting that it differs from. */
  readonly text: string;
}

/**
 * Find each position that binds a node, on any layer.
 *
 * @param label The label of the node.
 * @param layers The bindings of each layer, in position order.
 * @returns The positions, sorted.
 */
function boundPositions(label: string, layers: Readonly<Record<string, readonly string[]>>): number[] {
  const positions = new Set<number>();
  for (const bindings of Object.values(layers)) {
    bindings.forEach((binding, position) => {
      if (binding.split(" ")[0] === label) positions.add(position);
    });
  }
  return [...positions].sort((a, b) => a - b);
}

/**
 * Compare the trigger list of one node with the hand of its keys.
 *
 * The list must hold each position of the other hand and each thumb, and no
 * position of its own hand. That is the ZMK form of Chordal Hold.
 *
 * @param node The node, with a trigger list.
 * @param triggers The trigger list of the node.
 * @param layers The bindings of each layer, in position order.
 * @param sides The side of each position.
 * @param names The name of each position.
 * @returns The text of each difference.
 */
function triggerDifferences(
  node: HomeRowNode,
  triggers: readonly number[],
  layers: Readonly<Record<string, readonly string[]>>,
  sides: readonly Side[],
  names: readonly string[],
): string[] {
  const past = triggers.filter((position) => position >= sides.length);
  if (past.length > 0) {
    return [`${TRIGGER_POSITIONS_PROPERTY} holds ${past.join(", ")}, past the last position ${sides.length - 1}`];
  }
  const bound = boundPositions(node.label, layers);
  if (bound.length === 0) return [`no key of the keymap binds ${REFERENCE}${node.label}, so nobody knows its hand`];
  const hands = new Set(bound.map((position) => sides[position]));
  const [own] = hands;
  if (hands.size > 1 || own === THUMB_SIDE) {
    return [
      `binds keys of more than one hand or a thumb: ${bound.map((p) => names[p]).join(", ")} — ` +
        "each hand needs its own node",
    ];
  }
  const have = new Set(triggers);
  const ownHand = [...have].filter((position) => sides[position] === own).sort((a, b) => a - b);
  const missing = sides.flatMap((side, position) => (side === own || have.has(position) ? [] : [position]));
  const found: string[] = [];
  if (ownHand.length > 0) {
    found.push(
      `${TRIGGER_POSITIONS_PROPERTY} holds ${ownHand.length} position(s) of its own hand: ` +
        ownHand.map((p) => names[p]).join(", "),
    );
  }
  if (missing.length > 0) {
    found.push(
      `${TRIGGER_POSITIONS_PROPERTY} lacks ${missing.length} position(s) of the other hand and the thumbs: ` +
        missing.map((p) => names[p]).join(", "),
    );
  }
  return found;
}

/**
 * Compare one home row mod node with the tap-hold settings of the wired Sofle.
 *
 * Each rule agrees in both directions: a rule that is on in Vial must be on in
 * the node, and a rule that is off in Vial must be off in the node. The
 * flavor is one value, and the node must equal it, so it agrees in both
 * directions too.
 *
 * - Flow Tap of 0 means no idle rule. A term above 0 means an idle rule
 *   (Lock-Free-Labs/keyboards#10).
 * - The flavor is one value. Hold On Other Key Press (Vial setting 23) on
 *   means `hold-preferred`. Else Permissive Hold (Vial setting 22) on means
 *   `balanced` for a node whose keys get Permissive Hold on the wired Sofle.
 *   With `SHIFT_ONLY_FLAG`, those are the Shift nodes only
 *   (`wiredPermissiveHold`). With no flag, they are all nodes. Else the flavor
 *   is `tap-preferred`. The flavor of the node must equal it, so
 *   `tap-unless-interrupted`, and the ZMK default of a node with no flavor,
 *   differ where they do not equal it (Lock-Free-Labs/keyboards#11 and #35).
 * - Retro Tapping (Vial setting 24) means `retro-tap` on the node.
 * - Chordal Hold means `hold-trigger-key-positions` and
 *   `hold-trigger-on-release`, with each key of the other hand and each thumb
 *   in the list, and no key of the own hand (Lock-Free-Labs/keyboards#11). The
 *   wired side of that rule is the hand of each key in the firmware. See
 *   `wiredHandDifferences`.
 *
 * @param shiftOnly True when the wired keymap defines `SHIFT_ONLY_FLAG`.
 * @returns The text of each difference.
 */
function nodeDifferences(
  node: HomeRowNode,
  layers: Readonly<Record<string, readonly string[]>>,
  settings: TapHoldSettings,
  sides: readonly Side[],
  names: readonly string[],
  shiftOnly: boolean,
): string[] {
  const found: string[] = [];
  const flowTap = settingText(FLOW_TAP_SETTING);
  if (settings.flowTapMs === 0) {
    for (const name of node.idle) found.push(`holds ${name}, but ${flowTap} is 0, so the wired Sofle has no idle rule`);
  } else if (node.idle.length === 0) {
    found.push(`has no idle rule, but ${flowTap} is ${settings.flowTapMs} ms — add require-prior-idle-ms`);
  }

  const permissive = settingText(PERMISSIVE_HOLD_SETTING);
  const holdOnOther = settingText(HOLD_ON_OTHER_KEY_PRESS_SETTING);
  let needs: string;
  let because: string;
  if (settings.holdOnOtherKeyPress) {
    needs = HOLD_PREFERRED_FLAVOR;
    because = `${holdOnOther} is on`;
  } else if (settings.permissiveHold && (!shiftOnly || wiredPermissiveHold(node.label))) {
    needs = BALANCED_FLAVOR;
    because = `${permissive} is on and ${holdOnOther} is off`;
  } else if (settings.permissiveHold) {
    needs = TAP_PREFERRED_FLAVOR;
    because =
      `the wired ${SOFLE} defines ${SHIFT_ONLY_FLAG}, so it gives ${permissive} to its Shift mod-taps only, ` +
      `and ${holdOnOther} is off`;
  } else {
    needs = TAP_PREFERRED_FLAVOR;
    because = `${permissive} and ${holdOnOther} are off`;
  }
  if (node.flavor !== needs) found.push(`has the flavor "${node.flavor}", but ${because}, which needs "${needs}"`);

  const retro = settingText(RETRO_TAPPING_SETTING);
  if (settings.retroTapping && !node.retroTap) found.push(`has no ${RETRO_TAP_PROPERTY}, but ${retro} is on`);
  if (!settings.retroTapping && node.retroTap) found.push(`has ${RETRO_TAP_PROPERTY}, but ${retro} is off`);

  const chordal = settingText(CHORDAL_HOLD_SETTING);
  if (settings.chordalHold) {
    if (node.triggers === undefined) found.push(`has no ${TRIGGER_POSITIONS_PROPERTY}, but ${chordal} is on`);
    else found.push(...triggerDifferences(node, node.triggers, layers, sides, names));
    if (!node.onRelease) found.push(`has no ${TRIGGER_ON_RELEASE_PROPERTY}, but ${chordal} is on`);
  } else {
    if (node.triggers !== undefined) found.push(`has ${TRIGGER_POSITIONS_PROPERTY}, but ${chordal} is off`);
    if (node.onRelease) found.push(`has ${TRIGGER_ON_RELEASE_PROPERTY}, but ${chordal} is off`);
  }
  return found;
}

/**
 * Compare the home row mod nodes of one wireless keyboard with the tap-hold
 * settings of the wired Sofle.
 *
 * @param keyboard The wireless keyboard, for the report.
 * @param nodes The nodes of `homeRowNodes`.
 * @param layers The bindings of each layer of the keyboard, in position order.
 *   The positions that bind a node give the hand of the node.
 * @param settings The settings of `tapHoldSettings`.
 * @param sides The side of each position of the keyboard.
 * @param names The name of each position of the keyboard, for the report.
 * @param shiftOnly True when the wired keymap defines `SHIFT_ONLY_FLAG`.
 * @returns Each difference, node by node.
 */
export function homeRowDifferences(
  keyboard: string,
  nodes: readonly HomeRowNode[],
  layers: Readonly<Record<string, readonly string[]>>,
  settings: TapHoldSettings,
  sides: readonly Side[],
  names: readonly string[],
  shiftOnly: boolean,
): HomeRowDifference[] {
  return nodes.flatMap((node) =>
    nodeDifferences(node, layers, settings, sides, names, shiftOnly).map((text) => ({ keyboard, label: node.label, text })),
  );
}

/** The hand that QMK gives a key for Chordal Hold: left, right, or both (`*`). */
export type Hand = "L" | "R" | "*";

const LEFT_HAND: Hand = "L";
const RIGHT_HAND: Hand = "R";
const EITHER_HAND: Hand = "*";

/** The `keyboard.json` property that holds the layouts, and the one of a key's hand. */
const LAYOUTS_PROPERTY = "layouts";
const LAYOUT_LIST_PROPERTY = "layout";
const MATRIX_PROPERTY = "matrix";
const HAND_PROPERTY = "hand";

/** The name of the keyboard in the report lines about the firmware of the wired Sofle. */
const WIRED_SOFLE = `wired ${SOFLE}`;

/** Say whether a value is a hand that QMK knows. */
function isHand(value: unknown): value is Hand {
  return value === LEFT_HAND || value === RIGHT_HAND || value === EITHER_HAND;
}

/** Say whether a value is a matrix cell: two whole numbers of 0 or more. */
function isCell(value: unknown): value is readonly [number, number] {
  return (
    isList(value) &&
    value.length === 2 &&
    value.every((part) => typeof part === "number" && Number.isInteger(part) && part >= 0)
  );
}

/**
 * Read the hand of each wireless Sofle position from the `keyboard.json` of the
 * wired Sofle firmware.
 *
 * With Chordal Hold on, QMK reads the hand of each key from the `hand` field of
 * the key in `keyboard.json`. A key with no `hand` gets a guess from its
 * geometry. QMK reads only the first layout of `layouts`
 * (`_gen_chordal_hold_layout`), so this reader does the same. The reader
 * gives each hand at the position of its matrix cell, through
 * `SOFLE_MATRIX_ORDER`, not at its index in the file.
 *
 * @param keyboardJson The parsed `keyboard.json`.
 * @returns The hand of each position, in position order. A key with no `hand`
 *   gives `undefined`.
 * @throws If the file is not a JSON object, if it holds no layout, if a key is
 *   not an object or has no matrix of two whole numbers, if the cells of the
 *   layout are not the 60 cells of `SOFLE_MATRIX_ORDER`, or if a `hand` is
 *   not `L`, `R`, or `*`.
 */
export function wiredHands(keyboardJson: unknown): readonly (Hand | undefined)[] {
  if (!isJsonObject(keyboardJson)) {
    throw new Error(`expected keyboard.json of the wired ${SOFLE} to be a JSON object, got ${jsonKind(keyboardJson)}`);
  }
  const layouts = keyboardJson[LAYOUTS_PROPERTY];
  if (layouts === undefined) {
    throw new Error(`the file holds no ${LAYOUTS_PROPERTY}, so nobody knows the hand of a key`);
  }
  if (!isJsonObject(layouts)) {
    throw new Error(`expected ${LAYOUTS_PROPERTY} to be a JSON object, got ${jsonKind(layouts)}`);
  }
  const first = Object.entries(layouts)[0];
  if (first === undefined) throw new Error(`${LAYOUTS_PROPERTY} holds no layout`);
  const [name, layout] = first;
  if (!isJsonObject(layout)) {
    throw new Error(`expected the layout ${name} to be a JSON object, got ${jsonKind(layout)}`);
  }
  const keys = layout[LAYOUT_LIST_PROPERTY];
  if (!isList(keys)) throw new Error(`the layout ${name} holds no ${LAYOUT_LIST_PROPERTY} list`);

  const byCell = new Map<string, Hand | undefined>();
  const twice: string[] = [];
  keys.forEach((key, index) => {
    const where = `key ${index} of the layout ${name}`;
    if (!isJsonObject(key)) throw new Error(`${where}: expected a JSON object, got ${jsonKind(key)}`);
    const cell = key[MATRIX_PROPERTY];
    if (!isCell(cell)) throw new Error(`${where}: ${MATRIX_PROPERTY} is not two whole numbers`);
    const hand = key[HAND_PROPERTY];
    if (hand !== undefined && !isHand(hand)) {
      throw new Error(
        `${where}: the ${HAND_PROPERTY} is ${JSON.stringify(hand)}, not ` +
          `"${LEFT_HAND}", "${RIGHT_HAND}", or "${EITHER_HAND}"`,
      );
    }
    const id = cellKey(cell);
    if (byCell.has(id)) twice.push(id);
    byCell.set(id, hand);
  });

  const wanted = SOFLE_MATRIX_ORDER.map(cellKey);
  const missing = wanted.filter((id) => !byCell.has(id));
  const extra = [...byCell.keys()].filter((id) => !wanted.includes(id));
  if (missing.length > 0 || extra.length > 0 || twice.length > 0) {
    const parts = [
      missing.length > 0 ? `missing ${missing.join(", ")}` : "",
      extra.length > 0 ? `extra ${extra.join(", ")}` : "",
      twice.length > 0 ? `duplicate ${twice.join(", ")}` : "",
    ].filter((part) => part !== "");
    throw new Error(`the layout ${name} does not hold the ${SOFLE_KEYS} cells of the wireless ${SOFLE}: ${parts.join("; ")}`);
  }
  return wanted.map((id) => byCell.get(id));
}

/**
 * Compare the hand of each wired key with the hand that the home row mods need.
 *
 * With Chordal Hold (Vial setting 26) on, QMK reads the hand of each key from
 * the firmware. Each thumb is a trigger of both hands on the wireless
 * keyboards, so it needs the hand `*`. Each other key needs the hand of its
 * half. A key with no hand is a difference too: QMK then guesses the hand from
 * the geometry, and this script does not copy that rule. With Chordal Hold
 * off, QMK does not read the hands, so nothing differs.
 *
 * @param hands The hand of each position, from `wiredHands`.
 * @param settings The settings of `tapHoldSettings`.
 * @returns One difference for each position with a wrong or missing hand.
 */
export function wiredHandDifferences(
  hands: readonly (Hand | undefined)[],
  settings: TapHoldSettings,
): HomeRowDifference[] {
  if (!settings.chordalHold) return [];
  const chordal = settingText(CHORDAL_HOLD_SETTING);
  return hands.flatMap((hand, position) => {
    const side = SOFLE_SIDES[position];
    const needs = side === THUMB_SIDE ? EITHER_HAND : side === LEFT_SIDE ? LEFT_HAND : RIGHT_HAND;
    if (hand === needs) return [];
    const cell = `(Vial cell ${cellKey(SOFLE_MATRIX_ORDER[position])})`;
    const text =
      hand === undefined
        ? `${cell} has no ${HAND_PROPERTY} in keyboard.json, so QMK guesses it from the geometry, ` +
          `but ${chordal} is on, which needs "${needs}"`
        : `${cell} has the ${HAND_PROPERTY} "${hand}" in keyboard.json, but ${chordal} is on, and ` +
          `${
            side === THUMB_SIDE
              ? "each thumb is a trigger of both hands on the wireless keyboards"
              : `the key is on the ${side} half`
          }, which needs "${needs}"`;
    return [{ keyboard: WIRED_SOFLE, label: SOFLE_POSITION_NAMES[position], text }];
  });
}

/**
 * The `keyboard.json` of the wired Sofle firmware, its path for the report, and
 * the flag that the `config.h` of the wired keymap defines.
 */
export interface WiredFirmware {
  readonly path: string;
  readonly json: unknown;
  /** The `config.h` of the wired keymap, for the report. */
  readonly configPath: string;
  /** True when that `config.h` defines `SHIFT_ONLY_FLAG`. */
  readonly permissiveHoldShiftOnly: boolean;
}

/**
 * The words that start each error about the `keyboard.json` of the wired
 * Sofle.
 */
const WIRED_FIRMWARE_WORDS = `the wired ${SOFLE} firmware`;

/** The words that start each error about the Vial export. */
const VIAL_EXPORT_WORDS = "the Vial export";

/**
 * Read a JSON file. `JSON.parse` gives `any`. This function keeps the value as
 * `unknown`, so that each read of it goes through a reader that checks its
 * shape.
 *
 * @param path The file to read.
 * @param read Gives the text of a file.
 * @param what The words that start each error, such as `the Vial export`.
 * @returns The parsed value.
 * @throws If the file is missing or is not JSON. The message starts with the
 *   words and the path.
 */
function readJson(path: string, read: (path: string) => string, what: string): unknown {
  return withContext(
    () => JSON.parse(read(path)) as unknown,
    (message) => `${what} ${path}: ${message}`,
  );
}

/** One wireless keyboard for the check of the home row mods. */
interface HomeRowKeyboard {
  /** The keymap file. */
  readonly path: string;
  /** The bindings of each layer, in position order. */
  readonly layers: Readonly<Record<string, readonly string[]>>;
}

/** What the check of the home row mods found, for both wireless keyboards. */
export interface HomeRowCheck {
  readonly settings: TapHoldSettings;
  readonly nodes: readonly (readonly [string, readonly HomeRowNode[]])[];
  readonly differences: readonly HomeRowDifference[];
}

/**
 * Check the home row mods of both wireless keyboards against the tap-hold
 * settings of the wired Sofle.
 *
 * Each keyboard uses its own sides and its own position names. A check that
 * used the sides of one keyboard for the other would read the wrong hand.
 *
 * @param exported The parsed export of the wired Sofle.
 * @param corne The Corne keymap and its layers.
 * @param sofle The wireless Sofle keymap and its layers.
 * @param read Reads a file. The tests pass their own.
 * @param wiredFirmware The parsed `keyboard.json` of the wired Sofle firmware,
 *   and its path for the messages. With Chordal Hold on, each hand in it must
 *   agree with the sides of the wireless Sofle. It also holds the `config.h`
 *   path of the wired keymap and the state of `PERMISSIVE_HOLD_SHIFT_ONLY`.
 *   That state decides which nodes need `balanced` when Permissive Hold is on.
 * @returns The settings, the nodes of each keyboard, and each difference. The
 *   differences of the wired hands come last.
 * @throws If the export holds no valid tap-hold settings, if the nodes of a
 *   keyboard cannot be read, or if the `keyboard.json` cannot be used. The
 *   message names the keyboard or the file.
 */
export function checkHomeRowMods(
  exported: unknown,
  corne: HomeRowKeyboard,
  sofle: HomeRowKeyboard,
  read: (path: string) => string,
  wiredFirmware: WiredFirmware,
): HomeRowCheck {
  const settings = tapHoldSettings(exported);
  const keyboards = [
    { name: CORNE, keyboard: corne, sides: CORNE_SIDES, names: POSITION_NAMES },
    { name: SOFLE, keyboard: sofle, sides: SOFLE_SIDES, names: SOFLE_POSITION_NAMES },
  ];
  const checked = keyboards.map(({ name, keyboard, sides, names }) => {
    const nodes = withContext(
      () => homeRowNodes(keyboard.path, read),
      (message) => `the wireless ${name} home row mods: ${message}`,
    );
    const shiftOnly = wiredFirmware.permissiveHoldShiftOnly;
    return { name, nodes, differences: homeRowDifferences(name, nodes, keyboard.layers, settings, sides, names, shiftOnly) };
  });
  const hands = withContext(
    () => wiredHands(wiredFirmware.json),
    (message) => `${WIRED_FIRMWARE_WORDS} ${wiredFirmware.path}: ${message}`,
  );
  return {
    settings,
    nodes: checked.map(({ name, nodes }) => [name, nodes] as const),
    differences: [...checked.flatMap(({ differences }) => differences), ...wiredHandDifferences(hands, settings)],
  };
}

/** Every argument that names a mode or an option starts with these two marks. */
const OPTION_PREFIX = "--";

const CHECK_MODE = "--check";
const PRINT_MODE = "--print";
const SELF_TEST_MODE = "--self-test";
const ROOT_OPTION = "--root";
const KEYMAP_OPTION = "--keymap";
const SOFLE_KEYMAP_OPTION = "--sofle-keymap";

/** The options that take a value, so the mode is never one of them. */
const VALUE_OPTIONS = [ROOT_OPTION, KEYMAP_OPTION, SOFLE_KEYMAP_OPTION];

/** The modes, so a second one gets a message of its own. */
const MODES = [CHECK_MODE, PRINT_MODE, SELF_TEST_MODE];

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
  `use ${CHECK_MODE}, ${PRINT_MODE}, or ${SELF_TEST_MODE}, ` +
    `with ${ROOT_OPTION} DIR, ${KEYMAP_OPTION} FILE, and ${SOFLE_KEYMAP_OPTION} FILE as you need`,
  `exit ${EXIT_MATCH}: both wireless keymaps match the wired keymap, the two ${ADJ_LAYER} layers match, ` +
    `a route reaches the ${ADJ_LAYER} of each wireless keyboard, each home row mod node agrees with each setting, ` +
    `and each wired hand is right for Chordal Hold. ` +
    `exit ${EXIT_DIFFER}: a comparison differs, no route reaches the ${ADJ_LAYER} of a wireless keyboard, ` +
    `a home row mod node differs from a setting, or a wired hand is wrong. ` +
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
  /** The `--sofle-keymap` value, or undefined when the command line gives none. */
  readonly sofleKeymap: string | undefined;
}

/**
 * Read one command line.
 *
 * The mode is the first argument that starts with `--` and does not take a
 * value, so an option and its value can stand before the mode. A command line
 * that names no mode means `--check`. An unknown first mode comes back as it
 * is, and `main` names it.
 *
 * Every other argument must be an option that takes a value, or the value that
 * follows such an option. The function stops on each other argument, because a
 * skipped argument is a request that nobody carries out. A script that skipped
 * `--sofle-keymap FILE` compared the Corne alone and exited 0.
 *
 * This function resolves no path, reads no file, and ends no process, so a test
 * can hand it any command line.
 *
 * @param args The arguments that follow the name of the script.
 * @returns The mode and the option values, as the command line writes them.
 * @throws If an option that takes a value carries none. `--check --root` would
 *   otherwise fall back to the default root and compare the keyboards under it,
 *   which is a check that nobody asked for.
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
    keymap: values.get(KEYMAP_OPTION),
    sofleKeymap: values.get(SOFLE_KEYMAP_OPTION),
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

/** A Vial layer of 10 rows of 6 whose first row is the given value. */
function vilLayerWithRow(row: unknown): unknown[] {
  const layer: unknown[] = vilLayer();
  layer[0] = row;
  return layer;
}

/** A Vial layer of 10 rows of 6 whose first key is the given value. */
function vilLayerWithKey(code: unknown): unknown[][] {
  const layer: unknown[][] = vilLayer();
  layer[0][0] = code;
  return layer;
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

/** One transparent binding, as a keymap writes it. */
const TRANSPARENT_CELL = `&${TRANSPARENT}`;

/** The given count of transparent bindings, as the cells of a cell array. */
function transparentCells(count: number): string {
  return Array.from({ length: count }, () => TRANSPARENT_CELL).join(" ");
}

/** A `bindings` property of the given count of transparent bindings. */
function transparentBindings(count = SHARED_PER_LAYER): string {
  return `bindings = <${transparentCells(count)}>;`;
}

/**
 * A ZMK keymap fixture whose layers hold the text that `layer` gives.
 *
 * @param layer Gives the property text of the layer with the given name.
 * @param before The text before the root block, such as directives.
 * @param after The text after the root block, such as another block.
 * @param names The layer names, in file order.
 */
function keymapWithLayers(
  layer: (name: string) => string,
  before = "",
  after = "",
  names: readonly string[] = CORNE_LAYERS,
): string {
  const layers = names.map((n) => `        ${n} {\n${layer(n)}\n        };`).join("\n\n");
  return `${before}/ {\n    keymap {\n        ${KEYMAP_NODE};\n\n${layers}\n    };\n};\n${after}`;
}

/** The first property of the first node of the first block of the source. */
function firstProperty(source: string): DevicetreeProperty {
  const property = readDevicetree(source).blocks[0]?.children[0]?.properties[0];
  if (property === undefined) throw new Error(`the test source holds no property: ${source}`);
  return property;
}

/** One value of a property, as the source writes it. */
function valueText(value: DevicetreeValue): string {
  if (value.kind === CELLS) return `<${value.cells.join(" ")}>`;
  if (value.kind === STRING) return `"${value.text}"`;
  return `[${value.bytes.join(" ")}]`;
}

/**
 * What a read of the source holds, one entry for each item, so that a test can
 * compare it with the output of the C preprocessor.
 *
 * @param source The whole text of a devicetree file.
 * @returns Each `#define` first, as `#define NAME VALUE`. Then each node as
 *   `LINE NAME` and each property as `LINE NAME = VALUES`, depth first, with
 *   the properties of a node before its child nodes.
 */
function outline(source: string): string[] {
  const read = readDevicetree(source);
  const entries = [...read.defines].map(([name, value]) => `#define ${name} ${value}`);
  const visit = (node: DevicetreeNode): void => {
    entries.push(`${node.line} ${node.name}`);
    for (const property of node.properties) {
      entries.push(`${property.line} ${property.name} = ${property.values.map(valueText).join(", ")}`);
    }
    node.children.forEach(visit);
  };
  read.blocks.forEach(visit);
  return entries;
}

/** The property of the node with the given name. A missing one throws. */
function propertyNamed(node: DevicetreeNode, name: string): DevicetreeProperty {
  const property = node.properties.find((p) => p.name === name);
  if (property === undefined) throw new Error(`the test node ${node.name} holds no ${name}`);
  return property;
}

/**
 * A `bindings` property of transparent bindings, with the given binding at
 * each given position.
 *
 * @param changes The binding without its `&`, by position.
 * @param count The count of bindings. It defaults to the 60 of the wireless
 *   Sofle.
 */
function sofleLayer(changes: Readonly<Record<number, string>> = {}, count = SOFLE_KEYS): string {
  const cells = Array.from({ length: count }, (_, i) =>
    changes[i] === undefined ? TRANSPARENT_CELL : `${REFERENCE}${changes[i]}`,
  );
  return `${BINDINGS} = <${cells.join(" ")}>;`;
}

/**
 * A wireless Sofle keymap fixture whose layers hold the text that `layer`
 * gives. Each layer holds 60 transparent bindings when `layer` is not given.
 */
function sofleKeymap(
  layer: (name: string) => string = () => sofleLayer(),
  before = "",
  after = "",
  names: readonly string[] = SOFLE_LAYERS,
): string {
  return keymapWithLayers(layer, before, after, names);
}

/**
 * A wireless Sofle keymap fixture of transparent layers, with the label `km` on
 * the keymap node and the label `def` on the layer `DEF`.
 *
 * @param after The text after the block of the keymap, such as another block.
 * @param around The head of a node that holds the keymap node: its name, with
 *   any label. "" puts the keymap node straight in the block.
 * @param open The head of the block of the keymap: `/` for a root block, or a
 *   reference such as `&wrap` for a reference override.
 */
function labeledSofleKeymap(after = "", around = "", open = ROOT_NAME): string {
  const layers = SOFLE_LAYERS.map((n) => `${n === "DEF" ? "def: " : ""}${n} {\n${sofleLayer()}\n};`);
  const keymap = [`km: keymap {`, `${KEYMAP_NODE};`, ...layers, "};"].join("\n");
  const body = around.length > 0 ? `${around} {\n${keymap}\n};` : keymap;
  return `${open} {\n${body}\n};\n${after}`;
}

/**
 * A Vial layer of 60 keycodes that translate to 60 different bindings, so each
 * binding names the cell that it came from.
 */
function uniqueVilLayer(): string[][] {
  const codes = [
    ...[..."ABCDEFGHIJKLMNOPQRSTUVWXYZ1234567890"].map((c) => `KC_${c}`),
    ...Array.from({ length: 12 }, (_, i) => `KC_F${i + 1}`),
    ...["TAB", "ESCAPE", "GRAVE", "BSLASH", "QUOTE", "SCOLON", "COMMA", "DOT", "SLASH", "ENTER", "SPACE", "BSPACE"].map(
      (c) => `KC_${c}`,
    ),
  ];
  return Array.from({ length: SOFLE_ROWS * 2 }, (_, row) =>
    codes.slice(row * SOFLE_COLUMNS, (row + 1) * SOFLE_COLUMNS),
  );
}

/**
 * A root block that defines one behavior in a `behaviors` node, for a sensor
 * binding to name.
 *
 * @param label The label of the behavior.
 * @param compatible The value of its `compatible` property as the file writes
 *   it, or "" for no such property.
 * @param bindings The value of its `bindings` property as the file writes it,
 *   or "" for no such property.
 */
function behaviorBlock(label: string, compatible: string, bindings: string): string {
  return [
    "/ {",
    "    behaviors {",
    `        ${label}: ${label}_behavior {`,
    ...(compatible.length > 0 ? [`            ${COMPATIBLE} = ${compatible};`] : []),
    ...(bindings.length > 0 ? [`            ${BINDINGS} = ${bindings};`] : []),
    "        };",
    "    };",
    "};",
    "",
  ].join("\n");
}

/**
 * The property text of one conditional layer.
 *
 * @param ifLayers The cells of its `if-layers`, as the file writes them.
 * @param thenLayer The cells of its `then-layer`, as the file writes them.
 */
function conditionalLayer(ifLayers: string, thenLayer: string): string {
  return `${IF_LAYERS} = <${ifLayers}>; ${THEN_LAYER} = <${thenLayer}>;`;
}

/**
 * A root block that holds one `zmk,conditional-layers` node, with one
 * conditional layer under it.
 *
 * @param properties The property text of the conditional layer, such as the
 *   text that `conditionalLayer` gives.
 * @param child The head of the conditional layer: its name, with any label.
 * @param parent The head of the node that holds it: its name, with any label.
 */
function conditionalBlock(properties: string, child = "adj_layer", parent = "conditional_layers"): string {
  return conditionalBlockOf([[child, properties]], parent);
}

/**
 * A root block that holds one `zmk,conditional-layers` node, with the given
 * conditional layers under it, in the given order.
 *
 * @param children The head and the property text of each conditional layer.
 * @param parent The head of the node that holds them: its name, with any label.
 */
function conditionalBlockOf(
  children: readonly (readonly [head: string, properties: string])[],
  parent = "conditional_layers",
): string {
  return [
    "/ {",
    `    ${parent} {`,
    `        ${COMPATIBLE} = "${CONDITIONAL_LAYERS}";`,
    ...children.flatMap(([head, properties]) => [`        ${head} {`, `            ${properties}`, "        };"]),
    "    };",
    "};",
    "",
  ].join("\n");
}

/**
 * A root block that holds one `zmk,combos` node, with one combo under it.
 *
 * @param properties The property text of the combo, such as
 *   `key-positions = <55>; bindings = <&kp A>;`.
 * @param child The head of the combo: its name, with any label.
 * @param parent The head of the node that holds it: its name, with any label.
 */
function comboBlock(properties: string, child = "combo_a", parent = "combos"): string {
  return [
    "/ {",
    `    ${parent} {`,
    `        ${COMPATIBLE} = "${COMBOS}";`,
    `        ${child} {`,
    `            ${properties}`,
    "        };",
    "    };",
    "};",
    "",
  ].join("\n");
}

/** What one call wrote on stdout and on stderr, and the value that it gave. */
interface Captured<T> {
  readonly value: T;
  /** Each line of `console.log`, joined with a newline. */
  readonly out: string;
  /** Each line of `console.error`, joined with a newline. */
  readonly err: string;
}

/**
 * Run one call with `console.log` and `console.error` caught, so a test can
 * read what a report writes, and the self-test prints none of it.
 *
 * @param action The call to run.
 * @returns The value of the call, and what it wrote on each stream.
 * @throws What the call throws. The console comes back first.
 */
function captured<T>(action: () => T): Captured<T> {
  const { log, error } = console;
  const out: string[] = [];
  const err: string[] = [];
  console.log = (...parts: unknown[]): void => {
    out.push(parts.join(" "));
  };
  console.error = (...parts: unknown[]): void => {
    err.push(parts.join(" "));
  };
  try {
    const value = action();
    return { value, out: out.join("\n"), err: err.join("\n") };
  } finally {
    console.log = log;
    console.error = error;
  }
}

/**
 * Read a wireless Sofle keymap fixture whose one layer holds the given
 * `sensor-bindings` text, and whose other layers hold none.
 *
 * @param sensor The property text, or "" for no `sensor-bindings`.
 * @param before The text before the keymap block, such as a behavior.
 * @param after The text after the keymap block, such as an override.
 * @param layer The layer that holds the text.
 */
function sensorKeymap(sensor: string, before = "", after = "", layer = "DEF"): SofleKeymap {
  return parseSofleKeymap(
    sofleKeymap((n) => (n === layer ? `${sofleLayer()}\n${sensor}` : sofleLayer()), before, after),
  );
}

/**
 * Say whether a table of matrix cells holds each cell of the Sofle matrix
 * exactly once, and no other cell.
 */
function coversEachCellOnce(table: readonly (readonly [number, number])[]): boolean {
  const cells = cellKeyLayer().flat();
  const keys = table.map(cellKey);
  return (
    keys.length === cells.length && new Set(keys).size === keys.length && cells.every((cell) => keys.includes(cell))
  );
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
  assert.equal(translate("LCTL_T(KC_A)"), "hml LCTRL A", "a home row mod of the left hand");
  assert.equal(translate("RGUI_T(KC_K)"), "hmr RIGHT_GUI K", "a home row mod of the right hand");
  // The wireless keyboards send left Alt on L (issue Lock-Free-Labs/keyboards#45),
  // but the wired Sofle still sends right Alt (RALT_T(KC_L)) until the Vial
  // step of the follow-up issue of issue #45. Thus the export must give a named
  // difference at L, and the run must continue to the other positions.
  assert.equal(translate("RALT_T(KC_L)"), "hmr RIGHT_ALT L", "right Alt on L, a key of the right hand");
  {
    const wiredLayer = vilLayer();
    wiredLayer[7][2] = "RALT_T(KC_L)";
    const wired = sofleBindings(wiredLayer);
    const wireless = wired.map((binding) => (binding === "hmr RIGHT_ALT L" ? "hmr LEFT_ALT L" : binding));
    assert.deepEqual(
      compare("DEF", wired, wireless, SOFLE_POSITION_NAMES).mismatches,
      [{ layer: "DEF", position: "home L", wired: "hmr RIGHT_ALT L", wireless: "hmr LEFT_ALT L" }],
      "right Alt on L in the export is one named difference at L",
    );
  }
  assert.equal(translate("LSFT_T(KC_F)"), "hsl LEFT_SHIFT F", "the Shift home row mod of the left hand");
  assert.equal(translate("RSFT_T(KC_J)"), "hsr RIGHT_SHIFT J", "the Shift home row mod of the right hand");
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
  // property of undefined. One fixture for each form a missing layer takes. The
  // message names the form: `typeof` gives `object` for null.
  for (const [what, missing, message] of [
    ["a layer past the end of the export", undefined, /expected 10 matrix rows, got undefined — the export holds no such layer/],
    ["a layer the export writes as null", null, /expected 10 matrix rows, got null — the export holds no such layer/],
  ] as const) {
    assert.throws(() => physicalRows(missing), message, `${what} stops the run`);
  }
  assert.throws(
    () => sharedBindings(undefined),
    /the export holds no such layer/,
    "the missing layer is named through sharedBindings too",
  );

  // MUTATION: a row that is not a list, or a key that is not a string, must
  // stop the run with a named error. A string of 6 characters has a length of
  // 6, and a list such as ["KC_A"] turns into the text KC_A as a name. So
  // without the check, each one can read as a match. One fixture for each
  // form, through each reader of a Vial layer.
  const badVialLayers: readonly (readonly [string, unknown, RegExp])[] = [
    ["a row that is a string of 6 characters", vilLayerWithRow("KC_ABC"), /expected 6 columns in every row, got string/],
    ["a row that is null", vilLayerWithRow(null), /expected 6 columns in every row, got null/],
    ["a row that is an object with a length", vilLayerWithRow({ length: SOFLE_COLUMNS }), /expected 6 columns in every row, got object/],
    ["a key that is a number", vilLayerWithKey(5), /expected a QMK keycode string, got number/],
    ["a key that is a list", vilLayerWithKey(["KC_A"]), /expected a QMK keycode string, got array/],
    ["a key that is null", vilLayerWithKey(null), /expected a QMK keycode string, got null/],
  ];
  const vialLayerReaders: readonly (readonly [string, (layer: unknown) => unknown])[] = [
    ["physicalRows", physicalRows],
    ["sharedBindings", sharedBindings],
    ["sofleBindings", sofleBindings],
    ["layerReferences", (layer) => layerReferences([layer])],
  ];
  for (const [what, layer, message] of badVialLayers) {
    for (const [reader, readLayer] of vialLayerReaders) {
      assert.throws(() => readLayer(layer), message, `${what} stops ${reader}`);
    }
  }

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
  const parsedUid: unknown = JSON.parse(`{"uid": ${SOFLE_UID}}`);
  assert.ok(isJsonObject(parsedUid), "the uid fixture parses to a JSON object");
  assert.notEqual(
    String(parsedUid.uid),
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
  assert.deepEqual(Object.keys(parseKeymap(keymapFixture()).layers), [...CORNE_LAYERS], "all 5 layers");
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
      parseKeymap(keymapFixture(CORNE_LAYERS, keys, comment)).layers.DEF,
      blankLayer(),
      `a block comment ${what} is no binding`,
    );
  }

  // The devicetree reader keeps each node and each property the file writes,
  // in file order, with the line that holds it. One fixture holds each form of
  // node and each kind of value.
  const behaviors = readDevicetree(
    [
      "/ {",
      "    behaviors {",
      "        hm: homerow_mods@1 {",
      '            compatible = "zmk,behavior-hold-tap";',
      "            #binding-cells = <2>;",
      "            global-quick-tap;",
      "            bindings = <&kp>, <&kp>;",
      "            data = [00 1f], [a0B1];",
      '            labels = "a", "b";',
      "        };",
      "        second { };",
      "        third { };",
      "    };",
      "};",
    ].join("\n"),
  );
  assert.deepEqual(behaviors.blocks.map((b) => b.name), ["/"], "one root block, with the name /");
  const behaviorsNode = behaviors.blocks[0].children[0];
  assert.deepEqual(
    behaviorsNode.children.map((c) => c.name),
    ["homerow_mods", "second", "third"],
    "the child nodes stand in file order",
  );
  const hm = behaviorsNode.children[0];
  assert.deepEqual(
    { name: hm.name, label: hm.label, unitAddress: hm.unitAddress, line: hm.line },
    { name: "homerow_mods", label: "hm", unitAddress: "1", line: 3 },
    "a node keeps its label, its name, and its unit address apart",
  );
  assert.deepEqual(
    { label: behaviorsNode.label, unitAddress: behaviorsNode.unitAddress },
    { label: undefined, unitAddress: undefined },
    "a node with no label and no unit address holds neither",
  );
  assert.deepEqual(
    hm.properties.map((p) => [p.name, p.line]),
    [
      ["compatible", 4],
      ["#binding-cells", 5],
      ["global-quick-tap", 6],
      ["bindings", 7],
      ["data", 8],
      ["labels", 9],
    ],
    "the properties stand in file order, each with its own line",
  );
  assert.deepEqual(
    hm.properties.map((p) => p.values),
    [
      [{ kind: STRING, text: "zmk,behavior-hold-tap" }],
      [{ kind: CELLS, cells: ["2"] }],
      [],
      [
        { kind: CELLS, cells: ["&kp"] },
        { kind: CELLS, cells: ["&kp"] },
      ],
      [
        { kind: BYTES, bytes: ["00", "1f"] },
        { kind: BYTES, bytes: ["a0", "B1"] },
      ],
      [
        { kind: STRING, text: "a" },
        { kind: STRING, text: "b" },
      ],
    ],
    "a value of each kind, a list of each kind, and a boolean property with no value",
  );

  // Every top-level block stays, in file order. A reference override is a
  // block of its own, with the name the file writes. One fixture for each form
  // an override arrives in: on one line, and over many lines with a child.
  const blocks = readDevicetree(
    [
      "/ { a; };",
      "&sensors { triggers-per-rotation = <30>; };",
      "&i2c0 {",
      '    status = "okay";',
      "    trackpad@74 {",
      "        reg = <0x74>;",
      "    };",
      "};",
      "/ { b; };",
    ].join("\n"),
  ).blocks;
  assert.deepEqual(
    blocks.map((b) => [b.name, b.line, b.properties.map((p) => p.name), b.children.map((c) => c.name)]),
    [
      ["/", 1, ["a"], []],
      ["&sensors", 2, ["triggers-per-rotation"], []],
      ["&i2c0", 3, ["status"], ["trackpad"]],
      ["/", 9, ["b"], []],
    ],
    "the root blocks and the reference overrides stay apart, in file order",
  );
  assert.deepEqual(
    blocks[1].properties[0].values,
    [{ kind: CELLS, cells: ["30"] }],
    "a root-level override on one line keeps its value",
  );
  assert.equal(blocks[2].children[0].unitAddress, "74", "a node inside an override keeps its unit address");

  // A cell array keeps each cell as one token. A parenthesized expression is
  // one token, however many words and lines it spans. One fixture for each
  // form a cell arrives in.
  const cellForms: readonly (readonly [string, string, readonly string[]])[] = [
    ["plain cells", "<&kp TAB>", ["&kp", "TAB"]],
    ["cells over many lines", "<\n&kp TAB\n        &mo 1\n>", ["&kp", "TAB", "&mo", "1"]],
    ["a call", "<&kp LC(MINUS)>", ["&kp", "LC(MINUS)"]],
    ["a call inside a call", "<&kp LC(LG(UP))>", ["&kp", "LC(LG(UP))"]],
    [
      "an expression in parentheses",
      "<&gpio0 5 (GPIO_ACTIVE_HIGH | GPIO_PULL_UP)>",
      ["&gpio0", "5", "(GPIO_ACTIVE_HIGH | GPIO_PULL_UP)"],
    ],
    ["an expression over two lines", "<(GPIO_ACTIVE_HIGH |\n        GPIO_PULL_UP)>", ["(GPIO_ACTIVE_HIGH | GPIO_PULL_UP)"]],
    ["an empty cell array", "<>", []],
  ];
  for (const [what, value, cells] of cellForms) {
    assert.deepEqual(
      firstProperty(`/ { n { p = ${value}; }; };`).values,
      [{ kind: CELLS, cells }],
      what,
    );
  }

  // Each object-like #define goes into the map, and each #include goes away.
  // One fixture for each form a directive arrives in.
  const defineForms: readonly (readonly [string, string, readonly (readonly [string, string])[]])[] = [
    ["a plain define", "#define LOWER 1\n/ { };", [["LOWER", "1"]]],
    ["a tab and extra blanks", "#define\tRAISE   2  \n/ { };", [["RAISE", "2"]]],
    ["a blank between # and the word", "#  define ADJUST 3\n/ { };", [["ADJUST", "3"]]],
    ["an indented define", "    #define DEF 0\n/ { };", [["DEF", "0"]]],
    ["a define with no value", "#define TRACKPAD_WIN_MODE\n/ { };", [["TRACKPAD_WIN_MODE", ""]]],
    ["a value of many words", "#define CHORD LC(LS(A))   B\n/ { };", [["CHORD", "LC(LS(A)) B"]]],
    ["a define over two lines", "#define LONG \\\n    4\n/ { };", [["LONG", "4"]]],
    ["a define inside a node", "/ {\n#define INSIDE 5\n    n { };\n};", [["INSIDE", "5"]]],
    ["the same define twice, with one value", "#define X 1\n#define X 1\n/ { };", [["X", "1"]]],
    ["a define with Windows line ends", "#define CRLF 6\r\n/ { };\r\n", [["CRLF", "6"]]],
    ["an include of each form", '#include <a.dtsi>\n#include "b.h"\n#include<c.h>\n/ { };', []],
  ];
  for (const [what, source, defines] of defineForms) {
    const read = readDevicetree(source);
    assert.deepEqual([...read.defines], defines, `${what}: the defines`);
    assert.deepEqual(read.blocks.map((b) => b.name), ["/"], `${what}: the directive leaves the block alone`);
  }
  assert.deepEqual(
    readDevicetree("#define DEF 0\n/ {\n    DEF { };\n};").blocks[0].children.map((c) => c.name),
    ["DEF"],
    "a node keeps the name the file writes, even when a #define carries that name",
  );

  // MUTATION: a property whose name starts with `#` is a property, not a
  // directive, wherever it stands. A name that starts with the word of a
  // directive is still a property, as long as a name character follows it.
  const hashProperties: readonly (readonly [string, string, string])[] = [
    ["#binding-cells", "#binding-cells = <2>;", "#binding-cells"],
    ["#sensor-binding-cells", "#sensor-binding-cells = <0>;", "#sensor-binding-cells"],
    ["#address-cells", "#address-cells = <1>;", "#address-cells"],
    ["a name that starts with #if", "#if-cells = <1>;", "#if-cells"],
    ["a name that starts with #define", "#define-cells = <1>;", "#define-cells"],
    ["a name after another property on its line", 'compatible = "x"; #binding-cells = <0>;', "#binding-cells"],
  ];
  for (const [what, text, name] of hashProperties) {
    const node = readDevicetree(`/ {\n    n {\n        ${text}\n    };\n};\n`).blocks[0].children[0];
    assert.ok(
      node.properties.some((p) => p.name === name),
      `${what} is a property of the node, not a directive`,
    );
  }

  // MUTATION: the reader evaluates no conditional directive, so each one must
  // stop the read and name its line. A keymap read past an #ifdef is a keymap
  // that nobody read. One fixture for each directive and each form of it.
  const unreadDirectives: readonly (readonly [string, RegExp])[] = [
    ["#if CONFIG_X", /devicetree line 2: the reader does not evaluate #if\b/],
    ["#ifdef TRACKPAD_WIN_MODE", /devicetree line 2: the reader does not evaluate #ifdef/],
    ["#ifndef X", /devicetree line 2: the reader does not evaluate #ifndef/],
    ["#elif 1", /devicetree line 2: the reader does not evaluate #elif/],
    ["#else", /devicetree line 2: the reader does not evaluate #else/],
    ["#endif", /devicetree line 2: the reader does not evaluate #endif/],
    ["#undef X", /devicetree line 2: the reader does not evaluate #undef/],
    ["#if(X)", /devicetree line 2: the reader does not evaluate #if\b/],
    ["        #  ifdef X", /devicetree line 2: the reader does not evaluate #ifdef/],
    ["#pragma once", /devicetree line 2: the reader does not support #pragma/],
    ["#error stop", /devicetree line 2: the reader does not support #error/],
    ["#define TWICE(x) x", /devicetree line 2: .*function-like #define TWICE/],
    ["#define", /devicetree line 2: expected a macro name after #define/],
    ["#define 3 x", /devicetree line 2: expected a macro name after #define, found "3"/],
  ];
  for (const [directive, message] of unreadDirectives) {
    assert.throws(
      () => readDevicetree(`/ {\n${directive}\n    n { };\n};`),
      message,
      `${directive.trim()} stops the read`,
    );
  }
  assert.throws(
    () => readDevicetree("#define X 1\n#define X 2\n/ { };"),
    /devicetree line 2: #define X again/,
    "a second value for one name stops the read, because nobody knows which one a use meant",
  );
  assert.throws(
    () => readDevicetree("/ { };\n#define X \\"),
    /devicetree line 2: expected a line after the "\\"/,
    "a directive that continues past the end of the file stops the read",
  );

  // MUTATION: the reader must remove the comments as the C preprocessor does.
  // It joins each line that ends in a "\" to the next line, and then it reads
  // the text from left to right. A comment marker in a string, in a character
  // literal, or in a comment starts no comment. A reader that finds the
  // comments with a pattern drops or keeps text in silence. One fixture for each
  // form. The comment above each fixture gives the output of
  // `clang -E -P -x assembler-with-cpp`, the preprocessor that Zephyr runs on
  // devicetree, with `-dM` for a #define.
  const cppForms: readonly (readonly [string, string, readonly string[]])[] = [
    // clang: `/ { a { }; b { }; };`
    [
      "a line comment that holds a block comment marker",
      "// KP_SLASH/*: the keypad keys\n/ { a { }; b { }; };\n/* a note */\n",
      ["2 /", "2 a", "2 b"],
    ],
    // clang: `/ {` `    c { };` `};` — the "\" puts `b { };` into the comment.
    [
      'a line comment that ends in a "\\"',
      "/ {\n// art that ends in a backslash \\\n    b { };\n    c { };\n};\n",
      ["1 /", "4 c"],
    ],
    // clang: `/ {` `    url = "http://x";` `    n { };` `};`
    [
      "a line comment marker in a string",
      '/ {\n    url = "http://x";\n    n { };\n};\n',
      ["1 /", '2 url = "http://x"', "3 n"],
    ],
    // clang: `/ {` `    s = "a /* b";` `    t = "c */ d";` `    n { };` `};`
    [
      "a block comment marker in a string",
      '/ {\n    s = "a /* b";\n    t = "c */ d";\n    n { };\n};\n',
      ["1 /", '2 s = "a /* b"', '3 t = "c */ d"', "4 n"],
    ],
    // clang: `/ {` `                    n { };` `    m { };` `};`
    [
      'a line comment marker and a " in a block comment',
      '/ {\n    /* a // b "c */ n { };\n    m { };\n};\n',
      ["1 /", "2 n", "3 m"],
    ],
    // clang: `/ {` `    p = <1 2>;` `    n { };` `};`
    [
      'a value that a "\\" splits over two lines',
      "/ {\n    p = <1 \\\n        2>;\n    n { };\n};\n",
      ["1 /", "2 p = <1 2>", "4 n"],
    ],
    // clang: `/ {` `    p = <1 2>;` `    n { };` `};`, with the warning
    // "backslash and newline separated by space".
    [
      'a "\\" with blanks after it',
      "/ {\n    p = <1 \\  \n        2>;\n    n { };\n};\n",
      ["1 /", "2 p = <1 2>", "4 n"],
    ],
    // clang -dM: `#define X ab`. The splice joins the two parts of one word.
    ["a #define that a \"\\\" splits inside a word", "#define X a\\\nb\n/ { };\n", ["#define X ab", "3 /"]],
    // clang: `/ {` `    p = <'/*'>;` `    q = <1>;` `    n { };` `};`
    [
      "a block comment marker in a character literal",
      "/ {\n    p = <'/*'>;\n    q = <1>; /* a note */\n    n { };\n};\n",
      ["1 /", "2 p = <'/*'>", "3 q = <1>", "4 n"],
    ],
    // clang -dM: `#define TITLE it's /* kept */ x`. A ' with no partner runs to
    // the end of its line, and the comment on the next line goes.
    [
      "a ' with no partner",
      "#define TITLE it's /* kept */ x\n/* gone */ / { };\n",
      ["#define TITLE it's /* kept */ x", "2 /"],
    ],
    // clang -dM: `#define S "open /* kept */ x`. A string with no end runs to
    // the end of its line too.
    [
      'a " with no partner',
      '#define S "open /* kept */ x\n/* gone */ / { };\n',
      ['#define S "open /* kept */ x', "2 /"],
    ],
    // clang -dM: `#define X 1 n { };`, and clang: `/ {` `    m { };` `};`. A
    // block comment over two lines carries the #define on to the next line.
    [
      "a block comment over two lines in a #define",
      "/ {\n#define X 1 /* a\n b */ n { };\n    m { };\n};\n",
      ["#define X 1 n { };", "1 /", "4 m"],
    ],
  ];
  for (const [what, source, expected] of cppForms) {
    assert.deepEqual(outline(source), expected, `${what}: the reader reads what the C preprocessor gives`);
  }
  // clang: "3:5: error: unterminated /* comment", and exit code 1.
  assert.throws(
    () => readDevicetree("/ {\n    n { };\n    /* open\n    m { };\n};\n"),
    /devicetree line 3: expected "\*\/" to close the comment that starts on this line, found the end of the file/,
    "a block comment with no end stops the read and names the line where it starts",
  );
  // clang writes `/ { };` with no error, but a file that ends in a "\" lost
  // the line that the "\" joins, so the reader stops.
  assert.throws(
    () => readDevicetree("/ { };\n// art \\"),
    /devicetree line 2: expected a line after the "\\" at the end of line 2, found the end of the file/,
    'a line comment that ends the file with a "\\" stops the read',
  );

  // MUTATION: text that breaks the grammar must stop the read and name its
  // line. A reader that skips what it cannot read reports "clean" for a keymap
  // nobody read. One fixture for each form a syntax error arrives in.
  const syntaxErrors: readonly (readonly [string, string, RegExp])[] = [
    ["a property with no ;", "/ {\n    a = <1>\n    b = <2>;\n};", /devicetree line 3: expected "," or ";" after a value of a, found "b"/],
    ["a node with no ; after its }", "/ {\n    n {\n    }\n    m { };\n};", /devicetree line 4: expected ";" after the "}" of the node n, found "m"/],
    ["a block with no ; after its }", "/ {\n}\n", /devicetree line 3: expected ";" after the "}" of the node \/, found the end of the file/],
    ["a node with no }", "/ {\n    n {\n        a;\n};\n", /devicetree line 5: expected "}" to close the node \/ from line 1, found the end of the file/],
    ["an extra }", "/ {\n};\n};\n", /devicetree line 3: expected "\/ \{" or "&label \{" to start a block, found "}"/],
    ["text outside every block", "nothing here", /devicetree line 1: expected "\/ \{" or "&label \{" to start a block, found "nothing"/],
    ["a property outside every block", "#binding-cells = <2>;", /devicetree line 1: expected "\/ \{" or "&label \{"/],
    ["a directive of the compiler", "/dts-v1/;\n/ { };", /devicetree line 1: expected "\{" after "\/", found "dts-v1"/],
    ["an & with no label", "& { };", /devicetree line 1: expected a label after "&", found "\{"/],
    ["an override with no {", "&sensors triggers;", /devicetree line 1: expected "\{" after "&sensors", found "triggers"/],
    ["a cell array with no >", "/ {\n    a = <1 2;\n};", /devicetree line 2: expected ">" to close the cell array of a from line 2, found ";"/],
    ["a cell array cut off by the end of the file", "/ {\n    a = <1", /devicetree line 2: expected ">" to close the cell array of a from line 2, found the end of the file/],
    ["a ( with no )", "/ {\n    a = <LC(A>;\n};\n", /devicetree line 4: expected "\)" to close the parenthesis from line 2, found the end of the file/],
    ["a ) with no (", "/ {\n    a = <A)>;\n};", /devicetree line 2: expected "\(" before "\)" in the cell array of a, found "\)"/],
    ["a string with no end", '/ {\n    a = "open;\n};\n', /devicetree line 4: expected '"' to close the string of a from line 2, found the end of the file/],
    ["a byte string with no ]", "/ {\n    a = [00;\n};\n", /devicetree line 4: expected "]" to close the byte string of a from line 2, found the end of the file/],
    ["a byte string of an odd count of digits", "/ {\n    a = [0];\n};", /devicetree line 2: expected pairs of hex digits in the byte string of a, found "0"/],
    ["a byte string that is not hex", "/ {\n    a = [zz];\n};", /devicetree line 2: expected pairs of hex digits in the byte string of a, found "zz"/],
    ["a value of no kind", "/ {\n    a = 3;\n};", /devicetree line 2: expected "<", '"', or "\[" to start a value of a, found "3"/],
    ["a node with no name", "/ {\n    { };\n};", /devicetree line 2: expected a property, a node, or "}" in the node \/, found "\{"/],
    ["a name with no =, ;, or {", "/ {\n    a b;\n};", /devicetree line 2: expected "=", ";", or "\{" after a, found "b"/],
    ["a label that starts with a digit", "/ {\n    1x: n { };\n};", /devicetree line 2: expected a label of letters, digits, and "_" before ":", found "1x"/],
    ["a label with no node name", "/ {\n    l: { };\n};", /devicetree line 2: expected a node name after the label l, found "\{"/],
    ["a label on a property", "/ {\n    l: p = <1>;\n};", /devicetree line 2: expected "\{" after the node name p, found "="/],
    ["an @ with no unit address", "/ {\n    n@ { };\n};", /devicetree line 2: expected a node name and a unit address around "@", found "n@"/],
    ["an @ with no node name", "/ {\n    @1 { };\n};", /devicetree line 2: expected a node name and a unit address around "@", found "@1"/],
    ["one property twice in one node", "/ {\n    a;\n    a = <1>;\n};", /devicetree line 3: the node \/ holds the property a twice, on line 2 and line 3/],
    ["one node twice in one node", "/ {\n    n@1 { };\n    n@1 { };\n};", /devicetree line 3: the node \/ holds the node n@1 twice, on line 2 and line 3/],
    ["an error after a comment of many lines", "/*\n * one\n * two\n */\n// three\n/ {\n    a = <1>\n};", /devicetree line 8: expected "," or ";"/],
    ["an error after a define of two lines", "#define LONG \\\n    4\n/ {\n    a = <1>\n};", /devicetree line 5: expected "," or ";"/],
    ["an error after an include", "#include <a.h>\n/ {\n    a = <1>\n};", /devicetree line 4: expected "," or ";"/],
  ];
  for (const [what, source, message] of syntaxErrors) {
    assert.throws(() => readDevicetree(source), message, `${what} stops the read and names the line`);
  }

  // Two nodes with one name but other unit addresses are two nodes.
  assert.deepEqual(
    readDevicetree("/ {\n    n@1 { };\n    n@2 { };\n};").blocks[0].children.map((c) => c.unitAddress),
    ["1", "2"],
    "a unit address tells two nodes of one name apart",
  );
  assert.deepEqual(
    readDevicetree("/ {\r\n    a = <1>;\r\n};\r\n").blocks[0].properties.map((p) => [p.name, p.line]),
    [["a", 2]],
    "Windows line ends read the same as plain ones",
  );

  // A property of cell arrays turns into ZMK bindings, one for each `&`
  // reference. One fixture for each form a bindings property arrives in.
  const bindingForms: readonly (readonly [string, string, readonly string[]])[] = [
    ["one cell array of many bindings", "<&kp TAB &hm LCTRL A &mo 1>", ["kp TAB", "hm LCTRL A", "mo 1"]],
    ["two cell arrays", "<&msc SCRL_UP>, <&msc SCRL_DOWN>", ["msc SCRL_UP", "msc SCRL_DOWN"]],
    ["bindings over many lines", "<\n&kp TAB     &kp Q\n        &trans\n>", ["kp TAB", "kp Q", "trans"]],
    ["a binding with no parameter in each cell array", "<&kp>, <&kp>", ["kp", "kp"]],
    ["a parameter in parentheses", "<&kp LC(MINUS)>, <&kp LC(LG(UP))>", ["kp LC(MINUS)", "kp LC(LG(UP))"]],
    [
      "two cell arrays over many lines",
      "\n    <&inc_dec_kp LEFT_ARROW RIGHT_ARROW>,\n    <&inc_dec_kp UP_ARROW DOWN_ARROW>",
      ["inc_dec_kp LEFT_ARROW RIGHT_ARROW", "inc_dec_kp UP_ARROW DOWN_ARROW"],
    ],
  ];
  for (const [what, value, bindings] of bindingForms) {
    assert.deepEqual(zmkBindings(firstProperty(`/ { n { p = ${value}; }; };`)), bindings, what);
  }

  // A behavior node of a sensor holds two cell arrays in its `bindings`, one for
  // each direction. Both must read back, and the node's other properties too.
  const scrollEncoder = readDevicetree(
    [
      "/ {",
      "    behaviors {",
      "        scroll_enc: scroll_enc {",
      '            compatible = "zmk,behavior-sensor-rotate";',
      "            #sensor-binding-cells = <0>;",
      "            bindings = <&msc SCRL_UP>, <&msc SCRL_DOWN>;",
      "            tap-ms = <30>;",
      "        };",
      "    };",
      "};",
    ].join("\n"),
  ).blocks[0].children[0].children[0];
  assert.equal(scrollEncoder.label, "scroll_enc", "the behavior keeps its label");
  assert.deepEqual(
    zmkBindings(propertyNamed(scrollEncoder, "bindings")),
    ["msc SCRL_UP", "msc SCRL_DOWN"],
    "a two-array bindings property of a behavior reads back as two bindings",
  );
  assert.deepEqual(
    [propertyNamed(scrollEncoder, "#sensor-binding-cells").values, propertyNamed(scrollEncoder, "tap-ms").values],
    [[{ kind: CELLS, cells: ["0"] }], [{ kind: CELLS, cells: ["30"] }]],
    "the other properties of the behavior read back too",
  );

  // MUTATION: a bindings property that is not a list of `&` references must
  // stop the run. A parameter with no behavior would join the binding before
  // it, and the count would hide the damage. One fixture for each form.
  const badBindings: readonly (readonly [string, string, RegExp])[] = [
    ["a cell array that starts with a parameter", " = <kp TAB>", /holds a cell array that starts with "kp", not with a & reference/],
    ["a cell array that starts with a number", " = <1 2>", /holds a cell array that starts with "1", not with a & reference/],
    ["a second cell array that starts with a parameter", " = <&kp A>, <B>", /holds a cell array that starts with "B", not with a & reference/],
    ["an empty cell array", " = <>", /holds a cell array that starts with nothing, not with a & reference/],
    ["a string", ' = "kp TAB"', /holds a string, not a cell array/],
    ["a byte string", " = [00]", /holds a byte string, not a cell array/],
    ["a boolean property", "", /holds no value/],
    ["an & with no label", " = <& kp TAB>", /holds the reference "&", which names no label/],
    ["an & with a label that starts with a digit", " = <&1x TAB>", /holds the reference "&1x", which names no label/],
  ];
  for (const [what, value, message] of badBindings) {
    assert.throws(
      () => zmkBindings(firstProperty(`/ {\n    n {\n        p${value};\n    };\n};`)),
      new RegExp(`devicetree line 3: p ${message.source}`),
      `${what} is no list of bindings`,
    );
  }

  // The layer properties can stand in any order, and a layer needs no name for
  // display. A layer that holds `sensor-bindings` must still give its own 42
  // bindings, wherever the sensor property stands. One fixture for each form.
  const sensorOnOneLine = "sensor-bindings = <&inc_dec_kp C_VOL_UP C_VOL_DN &inc_dec_kp UP DOWN>;";
  const sensorOnManyLines =
    "sensor-bindings =\n    <&inc_dec_kp LEFT_ARROW RIGHT_ARROW>,\n    <&inc_dec_kp UP_ARROW DOWN_ARROW>;";
  const layerForms: readonly (readonly [string, string])[] = [
    ["sensor-bindings before bindings", `${sensorOnOneLine}\n${transparentBindings()}`],
    ["sensor-bindings of two cell arrays before bindings", `${sensorOnManyLines}\n${transparentBindings()}`],
    ["sensor-bindings after bindings", `${transparentBindings()}\n${sensorOnOneLine}`],
    ["sensor-bindings and bindings on one line", `${sensorOnOneLine} ${transparentBindings()}`],
    ["no display-name", transparentBindings()],
    ["display-name after bindings", `${transparentBindings()}\ndisplay-name = "Base";`],
  ];
  for (const [what, text] of layerForms) {
    const { layers } = parseKeymap(keymapWithLayers(() => text));
    assert.deepEqual(Object.keys(layers), [...CORNE_LAYERS], `${what}: all 5 layers`);
    assert.deepEqual(layers.DEF, blankLayer(), `${what}: the layer gives its own 42 bindings`);
  }

  // A whole keymap file holds more than the keymap node. A behavior before it
  // holds `bindings` of its own, a conditional layer after it holds cells, and
  // directives and overrides stand around it. None of them is a layer.
  const wholeFile = keymapWithLayers(
    () => transparentBindings(),
    [
      "#include <behaviors.dtsi>",
      "#define NAV 1",
      "&sensors { triggers-per-rotation = <30>; };",
      "/ {",
      "    behaviors {",
      "        hm: homerow_mods {",
      '            compatible = "zmk,behavior-hold-tap";',
      "            #binding-cells = <2>;",
      "            bindings = <&kp>, <&kp>;",
      "        };",
      "    };",
      "};",
      "",
    ].join("\n"),
    [
      "/ {",
      "    conditional_layers {",
      '        compatible = "zmk,conditional-layers";',
      "        l3 {",
      "            if-layers = <1 2>;",
      "            then-layer = <3>;",
      "        };",
      "    };",
      "};",
      "",
    ].join("\n"),
  );
  assert.deepEqual(Object.keys(parseKeymap(wholeFile).layers), [...CORNE_LAYERS], "the other nodes of the file are no layers");
  assert.deepEqual(parseKeymap(wholeFile).layers.NAV, blankLayer(), "a #define of a layer name leaves the layer alone");

  // MUTATION: a layer that holds no bindings must stop the run and name the
  // layer. It must never read `sensor-bindings` in place of `bindings`.
  assert.throws(
    () => parseKeymap(keymapWithLayers((n) => (n === "NAV" ? sensorOnOneLine : transparentBindings()))),
    /layer NAV: no bindings property/,
    "a layer with sensor-bindings and no bindings stops the run",
  );
  assert.throws(
    () => parseKeymap(keymapWithLayers((n) => (n === "SYM" ? 'display-name = "Symbols";' : transparentBindings()))),
    /layer SYM: no bindings property/,
    "a layer with no property of bindings at all stops the run",
  );

  // MUTATION: two keymap nodes are two answers, and the run must not pick one.
  const secondKeymapLine = keymapFixture().split("\n").length + 1;
  assert.throws(
    () => parseKeymap(keymapFixture() + keymapFixture()),
    new RegExp(`2 nodes carry ${KEYMAP_NODE}, on lines 2 and ${secondKeymapLine}`),
    "two keymap nodes stop the run",
  );

  // MUTATION: a keymap that the reader cannot read must stop the run with the
  // line, and say that the format changed. One fixture for each place a break
  // can stand: the grammar, a directive, and the bindings of a layer.
  const unreadKeymaps: readonly (readonly [string, string, RegExp])[] = [
    [
      "a layer with no ; after its bindings",
      keymapWithLayers(() => "bindings = <&trans>"),
      /devicetree line \d+: expected "," or ";" .*did the keymap format change/,
    ],
    ["a conditional directive", `#ifdef X\n${keymapFixture()}`, /devicetree line 1: .*#ifdef.*did the keymap format change/],
    [
      "bindings that start with a parameter",
      keymapWithLayers(() => `bindings = <${TRANSPARENT} ${transparentCells(SHARED_PER_LAYER - 1)}>;`),
      /layer DEF: devicetree line \d+: bindings holds a cell array that starts with "trans"/,
    ],
  ];
  for (const [what, source, message] of unreadKeymaps) {
    assert.throws(() => parseKeymap(source), message, `${what} stops the run`);
  }

  // The same reader serves a keymap of another shape, with other layer names
  // and 60 bindings on each layer. The Corne reader and the Sofle reader are
  // two calls of it.
  const wideCount = 60;
  const wide = keymapWithLayers(() => transparentBindings(wideCount), "", "", ["BASE", "LOWER"]);
  assert.deepEqual(
    readKeymapTree(wide, ["BASE", "LOWER"], wideCount).bindings,
    {
      BASE: Array.from({ length: wideCount }, () => TRANSPARENT),
      LOWER: Array.from({ length: wideCount }, () => TRANSPARENT),
    },
    "a keymap of other layers and 60 bindings each",
  );
  assert.throws(
    () => readKeymapTree(wide, ["BASE", "LOWER"], SHARED_PER_LAYER),
    /layer BASE: expected 42 bindings, got 60/,
    "the count is the caller's, not the Corne's",
  );
  assert.throws(
    () => readKeymapTree(wide, CORNE_LAYERS, wideCount),
    /expected the layers DEF, NAV, SYM, ADJ, EXTRA, found BASE, LOWER/,
    "the layer names are the caller's, not the Corne's",
  );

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
  // mismatch. `&mo 4` at the NAV thumb of SYM is the only route to EXTRA.
  const bare = blankLayer();
  const richer = blankLayer();
  richer[38] = "mo 4";
  const kept = compare("SYM", bare, richer);
  assert.deepEqual(kept.mismatches, [], "an extra is not a mismatch");
  assert.equal(kept.extras.length, 1, "an extra is reported");
  assert.equal(kept.extras[0].position, "thumb L3", "the extra is named");

  // MUTATION: the scan must cover all 42 positions. A comparison that reads
  // none of them reports "clean" for the wrong reason.
  assert.equal(compare("DEF", blankLayer(), blankLayer()).compared, SHARED_PER_LAYER, "42 compared");
  assert.throws(() => compare("DEF", [], blankLayer()), /expected 42 bindings/);
  assert.throws(() => compare("DEF", blankLayer(), []), /expected 42 bindings/);

  // MUTATION: the position table of the wireless Sofle must hold each of the
  // 60 matrix cells exactly once. A cell that the table skips is a key that
  // nobody compares, and a cell that it holds twice compares one key at two
  // positions. One fixture for each form a broken table takes.
  assert.equal(SOFLE_KEYS, SOFLE_ROWS * SOFLE_COLUMNS * 2, "60 positions on each Sofle layer");
  assert.ok(coversEachCellOnce(SOFLE_MATRIX_ORDER), "the position table holds each of the 60 matrix cells once");
  const brokenTables: readonly (readonly [string, readonly (readonly [number, number])[]])[] = [
    ["one cell twice", [...SOFLE_MATRIX_ORDER.slice(0, -1), SOFLE_MATRIX_ORDER[0]]],
    ["one cell short", SOFLE_MATRIX_ORDER.slice(0, -1)],
    ["one cell more", [...SOFLE_MATRIX_ORDER, SOFLE_MATRIX_ORDER[0]]],
    ["a cell outside the matrix", [...SOFLE_MATRIX_ORDER.slice(0, -1), [SOFLE_ROWS * 2, 0]]],
  ];
  for (const [what, table] of brokenTables) {
    assert.equal(coversEachCellOnce(table), false, `a table with ${what} does not hold each cell once`);
  }

  // One translation of `MO(2)` serves both keyboards. So each layer that
  // LAYER_PAIRS names must stand at one index in both keymaps, or the Sofle
  // comparison reads each layer key as the wrong layer.
  for (const [, name] of LAYER_PAIRS) {
    assert.ok(SOFLE_LAYERS.includes(name), `the wireless Sofle keymap holds the layer ${name}`);
    assert.equal(
      SOFLE_LAYERS.indexOf(name),
      CORNE_LAYERS.indexOf(name),
      `${name} stands at one index in both keymaps`,
    );
  }

  // The codes that only the wired Sofle holds, one fixture for each form.
  assert.equal(translate("KC_BTN1"), "mkp LCLK", "a mouse click");
  assert.equal(translate("KC_BTN2"), "mkp RCLK", "the other mouse click");
  assert.equal(translate("KC_LCTRL"), "kp LCTRL", "an outer thumb modifier");
  assert.equal(translate("KC_LALT"), "kp LALT", "a left thumb modifier");
  assert.equal(translate("KC_RCTRL"), "kp RCTRL", "a right outer thumb modifier");
  assert.equal(translate("KC_RALT"), "kp RALT", "a right thumb modifier");

  // The 60 Sofle positions are the physical rows, with the two encoder pushes
  // in the middle of the bottom row of letters. This fixture derives the order
  // from `physicalRows`, not from the table, so each one checks the other. The
  // encoder pushes are index 5 (left) and index 6 (right) of the physical
  // thumb row, and the thumb keys stand on each side of them.
  const unique = uniqueVilLayer();
  assert.equal(new Set(unique.flat().map(translate)).size, SOFLE_KEYS, "the fixture gives 60 different bindings");
  const rows = physicalRows(unique).map((row) => row.map(translate));
  const thumbRow = rows[THUMB_ROW];
  const [leftPush, rightPush] = [5, 6];
  assert.deepEqual(
    sofleBindings(unique),
    [
      ...rows[0],
      ...rows[1],
      ...rows[2],
      ...rows[3].slice(0, SOFLE_COLUMNS),
      thumbRow[leftPush],
      thumbRow[rightPush],
      ...rows[3].slice(SOFLE_COLUMNS),
      ...thumbRow.slice(0, leftPush),
      ...thumbRow.slice(rightPush + 1),
    ],
    "the Sofle positions are the physical rows, with the encoder pushes in the middle of the bottom row of letters",
  );

  // The 42 shared bindings of a Sofle layer are the 42 that the Corne compares,
  // in Corne order. The next comparison of a Sofle layer against a Corne layer
  // stands on this.
  assert.deepEqual(
    sofleSharedBindings(sofleBindings(unique)),
    sharedBindings(unique),
    "the shared bindings of a Sofle layer are the Corne selection of the same Vial layer",
  );
  const positionLabels = Array.from({ length: SOFLE_KEYS }, (_, i) => `p${i}`);
  const labelSpan = (from: number, to: number): string[] => positionLabels.slice(from, to);
  assert.deepEqual(
    sofleSharedBindings(positionLabels),
    [...labelSpan(12, 42), ...labelSpan(44, 50), ...labelSpan(52, 58)],
    "the shared positions: the rows of letters without the encoder pushes, and the inner 3 thumbs of each half",
  );
  assert.throws(
    () => sofleSharedBindings(positionLabels.slice(1)),
    /expected 60 Sofle bindings, got 59/,
    "a Sofle layer of the wrong count stops the run",
  );

  // MUTATION: a Vial layer that the Sofle order cannot read must stop the run,
  // and so must a code with no translation, also outside the shared keys.
  assert.throws(
    () => sofleBindings(undefined),
    /the export holds no such layer/,
    "a missing layer stops the Sofle order too",
  );
  assert.throws(() => sofleBindings(shortRow), /expected 6 columns/, "a short row stops the Sofle order");
  const unknownPush = vilLayer();
  unknownPush[THUMB_ROW][SOFLE_COLUMNS - 1] = "KC_MUTE";
  assert.throws(
    () => sofleBindings(unknownPush),
    /no translation for the QMK keycode KC_MUTE/,
    "an encoder push with no translation stops the run, outside the shared keys too",
  );

  // Each Sofle position carries its own name, so a report line names the key
  // that moved. The shared keys carry the names that the Corne gives them.
  const alphaKeys = ALPHA_ROWS.length * SOFLE_COLUMNS * 2;
  assert.equal(SOFLE_POSITION_NAMES.length, SOFLE_KEYS, "one name for every Sofle position");
  assert.equal(new Set(SOFLE_POSITION_NAMES).size, SOFLE_KEYS, "every Sofle position carries its own name");
  assert.deepEqual(
    [SOFLE_POSITION_NAMES[42], SOFLE_POSITION_NAMES[43]],
    ["enc L push", "enc R push"],
    "the encoder pushes stand at position 42 and position 43",
  );
  assert.deepEqual(
    sofleSharedBindings([...SOFLE_POSITION_NAMES]).slice(0, alphaKeys),
    POSITION_NAMES.slice(0, alphaKeys),
    "each shared key of the rows of letters carries one name on both keyboards",
  );
  assert.deepEqual(
    sofleSharedBindings([...SOFLE_POSITION_NAMES]).slice(alphaKeys),
    ["thumb LGUI", "thumb BSPC", "thumb NAV", "thumb SYM", "thumb SPACE", "thumb RGUI"],
    "the shared thumbs carry the names of their base layer legends",
  );

  // The wireless Sofle keymap holds 4 layers of 60 bindings.
  const allTransparent = (): string[] => Array.from({ length: SOFLE_KEYS }, () => TRANSPARENT);
  const plainSofle = parseSofleKeymap(sofleKeymap());
  assert.deepEqual(Object.keys(plainSofle.layers), [...SOFLE_LAYERS], "all 4 Sofle layers");
  assert.deepEqual(plainSofle.layers.ADJ, allTransparent(), "60 bindings on each Sofle layer");

  // MUTATION: a keymap that is not the wireless Sofle's must throw, not
  // compare. One fixture for each form.
  const notSofle: readonly (readonly [string, string, RegExp])[] = [
    [
      "a layer of 59 bindings",
      sofleKeymap((n) => sofleLayer({}, n === "NAV" ? SOFLE_KEYS - 1 : SOFLE_KEYS)),
      /layer NAV: expected 60 bindings, got 59/,
    ],
    [
      "a layer of 61 bindings",
      sofleKeymap((n) => sofleLayer({}, n === "SYM" ? SOFLE_KEYS + 1 : SOFLE_KEYS)),
      /layer SYM: expected 60 bindings, got 61/,
    ],
    [
      "a keymap without ADJ",
      sofleKeymap(undefined, "", "", ["DEF", "NAV", "SYM"]),
      /expected the layers DEF, NAV, SYM, ADJ, found DEF, NAV, SYM$/,
    ],
    [
      "the layer names of the vendor keymap",
      sofleKeymap(undefined, "", "", ["default_layer", "lower_layer", "raise_layer", "adjust_layer"]),
      /expected the layers DEF, NAV, SYM, ADJ, found default_layer, lower_layer, raise_layer, adjust_layer/,
    ],
    ["the Corne keymap", keymapFixture(), /layer DEF: expected 60 bindings, got 42/],
    ["text that is no keymap", "nothing here", /did the keymap format change/],
  ];
  for (const [what, source, message] of notSofle) {
    assert.throws(() => parseSofleKeymap(source), message, `${what} stops the run`);
  }

  // MUTATION: the devicetree compiler merges the blocks, and the later value
  // wins. The reader merges no blocks, so another block that changes the keymap
  // or a layer must stop the run. Else the check compares bindings that the
  // firmware does not hold. One fixture for each form of such a block.
  const zFirst = sofleLayer({ 0: "kp Z" });
  const volumeKnob = "sensor-bindings = <&inc_dec_kp C_VOL_UP C_VOL_DN &trans>;";
  const mergedKeymaps: readonly (readonly [string, string, RegExp])[] = [
    [
      "an override of a layer that changes its bindings",
      labeledSofleKeymap(`&def { ${zFirst} };\n`),
      /devicetree line \d+: an override of &def changes the layer DEF, and the reader merges no blocks, so it cannot read the result/,
    ],
    [
      "a second root block that changes the bindings of a layer",
      labeledSofleKeymap(`/ { keymap { DEF { ${zFirst} }; }; };\n`),
      /devicetree line \d+: another root block holds the keymap node \/keymap, and the reader merges no blocks, so it cannot read the result/,
    ],
    [
      "an override of a layer that changes its sensor bindings",
      labeledSofleKeymap(`&def { ${volumeKnob} };\n`),
      /an override of &def changes the layer DEF,/,
    ],
    [
      "an override of the keymap node",
      labeledSofleKeymap(`&km { DEF { ${zFirst} }; };\n`),
      /an override of &km changes the keymap,/,
    ],
    [
      "an override of a node that holds the keymap node",
      labeledSofleKeymap(`&wrap { keymap { DEF { ${zFirst} }; }; };\n`, "wrap: wrapper"),
      /an override of &wrap changes a node that holds the keymap,/,
    ],
    [
      "an override of a label that another root block puts on a node that holds the keymap node",
      labeledSofleKeymap(`/ { w: wrapper { }; };\n&w { keymap { DEF { ${zFirst} }; }; };\n`, "wrapper"),
      /an override of &w changes a node that holds the keymap,/,
    ],
    [
      "a second root block that adds a layer",
      labeledSofleKeymap(`/ { keymap { EXTRA { ${zFirst} }; }; };\n`),
      /another root block holds the keymap node \/keymap,/,
    ],
    [
      "a second root block that changes a keymap node inside another node",
      labeledSofleKeymap(`/ { wrapper { keymap { DEF { ${zFirst} }; }; }; };\n`, "wrapper"),
      /another root block holds the keymap node \/wrapper\/keymap,/,
    ],
    [
      "a root block before the block of the keymap that adds sensor bindings to a layer",
      `/ { keymap { DEF { ${volumeKnob} }; }; };\n${labeledSofleKeymap()}`,
      /devicetree line 1: another root block holds the keymap node \/keymap,/,
    ],
    [
      "a keymap node inside a reference override",
      labeledSofleKeymap("", "", "&wrap"),
      /devicetree line 1: the keymap node is in the override &wrap, and the reader merges no blocks, so it cannot tell which blocks change the keymap/,
    ],
  ];
  for (const [what, source, message] of mergedKeymaps) {
    assert.throws(() => parseSofleKeymap(source), message, `${what} stops the run`);
  }
  const corneMerge = `/ { keymap { NAV { ${transparentBindings()} }; }; };\n`;
  assert.throws(
    () => parseKeymap(keymapWithLayers(() => transparentBindings(), "", corneMerge)),
    /another root block holds the keymap node \/keymap,/,
    "a second root block that changes a Corne layer stops the run",
  );

  // An override of another label, and a root block of other nodes, change no
  // layer, so the keymap still reads. The node keymap@1 is not the node keymap,
  // because the unit address is a part of the path.
  const unmergedKeymaps: readonly (readonly [string, string])[] = [
    [
      "overrides of other labels and root blocks of other nodes",
      labeledSofleKeymap(
        [
          "&sensors { triggers-per-rotation = <20>; };",
          "/ { chosen { }; keymap@1 { }; };",
          "/ { behaviors { hm: homerow_mods { }; }; };",
          "&hm { tapping-term-ms = <200>; };",
          "",
        ].join("\n"),
      ),
    ],
    [
      "a root block that adds a node beside the keymap node",
      labeledSofleKeymap("/ { wrapper { other { }; }; };\n", "wrap: wrapper"),
    ],
  ];
  for (const [what, source] of unmergedKeymaps) {
    assert.deepEqual(parseSofleKeymap(source).layers.DEF, allTransparent(), `${what} still read`);
  }

  // The comparison takes the names of the positions, and their count is the
  // count that each side must hold. The Corne names stay the default.
  assert.equal(
    compare("DEF", allTransparent(), allTransparent(), SOFLE_POSITION_NAMES).compared,
    SOFLE_KEYS,
    "60 compared on a Sofle layer",
  );
  assert.throws(
    () => compare("DEF", blankLayer(), allTransparent(), SOFLE_POSITION_NAMES),
    /layer DEF, wired: expected 60 bindings, got 42/,
    "a Corne layer is no Sofle layer",
  );
  assert.throws(
    () => compare("DEF", allTransparent(), [], SOFLE_POSITION_NAMES),
    /layer DEF, wireless: expected 60 bindings, got 0/,
    "an empty wireless Sofle layer stops the run",
  );

  // MUTATION: one fixture for each form a binding arrives in, at two positions
  // outside the 42 shared ones and at one inside. Each fixture runs the whole
  // chain: a Vial layer, a Sofle keymap, and the comparison. The right half
  // positions prove that the mirror of the export comes back in order.
  const sofleForms: readonly (readonly [string, string, string, string])[] = [
    ["a plain key", "KC_TAB", "kp TAB", "kp ENTER"],
    ["a home row mod", "LCTL_T(KC_A)", "hml LCTRL A", "kp A"],
    ["a mouse click", "KC_BTN1", "mkp LCLK", "mkp RCLK"],
    ["a layer key", "MO(2)", "mo 1", "mo 2"],
    ["a key the wireless Sofle dropped", "KC_HOME", "kp HOME", TRANSPARENT],
  ];
  const sofleSpots: readonly (readonly [string, readonly [number, number], number, string])[] = [
    ["the number row, outside the shared keys", [0, 0], 0, "num BTN1"],
    ["the outer right thumb, outside the shared keys", [9, 0], 59, "thumb RCTRL"],
    ["the top row of the right half, a shared key", [6, 1], 22, "top P"],
  ];
  for (const [what, code, wired, wrong] of sofleForms) {
    for (const [where, [row, column], position, name] of sofleSpots) {
      const vial = vilLayer();
      vial[row][column] = code;
      const wireless = (binding: string): readonly string[] =>
        parseSofleKeymap(sofleKeymap((n) => sofleLayer(n === "NAV" ? { [position]: binding } : {}))).layers.NAV;
      const agree = compare("NAV", sofleBindings(vial), wireless(wired), SOFLE_POSITION_NAMES);
      assert.deepEqual(
        [agree.mismatches, agree.extras],
        [[], []],
        `${what} at ${where} matches when the wireless Sofle holds it`,
      );
      const parted = compare("NAV", sofleBindings(vial), wireless(wrong), SOFLE_POSITION_NAMES);
      assert.deepEqual(
        parted.mismatches.map((m) => ({ ...m })),
        [{ layer: "NAV", position: name, wired, wireless: wrong }],
        `caught ${what} at ${where}, and named its position`,
      );
      assert.equal(parted.extras.length, 0, `${what} at ${where} is not an extra`);
    }
  }

  // A key the wireless Sofle holds where the wired Sofle is transparent is
  // correct, not a mismatch. The encoder push is one such position.
  const pushKept = compare(
    "DEF",
    sofleBindings(vilLayer()),
    parseSofleKeymap(sofleKeymap((n) => sofleLayer(n === "DEF" ? { 42: "kp C_MUTE" } : {}))).layers.DEF,
    SOFLE_POSITION_NAMES,
  );
  assert.deepEqual(pushKept.mismatches, [], "a Sofle extra is not a mismatch");
  assert.deepEqual(
    pushKept.extras.map((e) => [e.position, e.wireless]),
    [["enc L push", "kp C_MUTE"]],
    "the Sofle extra is reported and named",
  );

  // The four encoder directions carry names of their own, and no position
  // carries one of them, so a report line names the direction that moved.
  assert.deepEqual(
    ENCODER_NAMES,
    ["enc L cw", "enc L ccw", "enc R cw", "enc R ccw"],
    "the four encoder directions: the left encoder first, and clockwise first",
  );
  assert.equal(
    new Set([...SOFLE_POSITION_NAMES, ...ENCODER_NAMES]).size,
    SOFLE_KEYS + 4,
    "the 60 positions and the 4 encoder directions each carry their own name",
  );

  // The encoder codes of the wired Sofle, one fixture for each form.
  assert.equal(translate("KC_VOLU"), "kp C_VOL_UP", "a consumer key");
  assert.equal(translate("KC_VOLD"), "kp C_VOL_DN", "the other consumer key");
  assert.equal(translate("KC_WH_U"), "msc SCRL_UP", "a scroll");
  assert.equal(translate("KC_WH_D"), "msc SCRL_DOWN", "the other scroll");

  // Vial writes each encoder as [counterclockwise, clockwise], the left
  // encoder first. Layer 0 of the wired Sofle export holds these encoders.
  const vialDefEncoders = [
    ["KC_VOLD", "KC_VOLU"],
    ["KC_WH_D", "KC_WH_U"],
  ];
  const vialBlankEncoders = [
    ["KC_TRNS", "KC_TRNS"],
    ["KC_TRNS", "KC_TRNS"],
  ];
  const defEncoders = ["kp C_VOL_UP", "kp C_VOL_DN", "msc SCRL_UP", "msc SCRL_DOWN"];
  const blankEncoders = [TRANSPARENT, TRANSPARENT, TRANSPARENT, TRANSPARENT];
  assert.deepEqual(vialEncoders(vialDefEncoders), defEncoders, "each Vial encoder turns around to clockwise first");
  assert.deepEqual(vialEncoders(vialBlankEncoders), blankEncoders, "a transparent encoder layer");

  // MUTATION: an encoder layer of the export that is not 2 encoders of 2
  // directions must stop the run, not compare half of it. One fixture for each
  // form. The message names the form: `typeof` gives `object` for null.
  const badVialEncoders: readonly (readonly [string, unknown, RegExp])[] = [
    ["a layer past the end of the block", undefined, /expected 2 encoders, got undefined — the export holds no such encoder layer/],
    ["a layer the export writes as null", null, /expected 2 encoders, got null — the export holds no such encoder layer/],
    ["one encoder", [["KC_VOLD", "KC_VOLU"]], /expected 2 encoders, got 1/],
    ["three encoders", [...vialDefEncoders, ["KC_VOLD", "KC_VOLU"]], /expected 2 encoders, got 3/],
    ["an encoder of one direction", [["KC_VOLU"], ["KC_WH_D", "KC_WH_U"]], /expected 2 directions for each encoder, got 1/],
    ["an encoder of three directions", [["KC_VOLD", "KC_VOLU", "KC_MUTE"], ["KC_WH_D", "KC_WH_U"]], /expected 2 directions for each encoder, got 3/],
    ["an encoder that is no list", ["KC_VOLU", ["KC_WH_D", "KC_WH_U"]], /expected 2 directions for each encoder, got string/],
    ["an encoder that is null", [null, ["KC_WH_D", "KC_WH_U"]], /expected 2 directions for each encoder, got null/],
    ["a code with no translation", [["KC_MUTE", "KC_VOLU"], ["KC_WH_D", "KC_WH_U"]], /no translation for the QMK keycode KC_MUTE/],
    ["a counterclockwise code that is a number", [[5, "KC_VOLU"], ["KC_WH_D", "KC_WH_U"]], /expected a QMK keycode string, got number/],
    ["a clockwise code that is a list", [["KC_VOLD", ["KC_VOLU"]], ["KC_WH_D", "KC_WH_U"]], /expected a QMK keycode string, got array/],
    ["a code that is null", [["KC_VOLD", "KC_VOLU"], [null, "KC_WH_U"]], /expected a QMK keycode string, got null/],
  ];
  for (const [what, layer, message] of badVialEncoders) {
    assert.throws(() => vialEncoders(layer), message, `${what} stops the run`);
  }

  // A Vial export gives each block by its name, as a list of layers.
  const layoutBlock = [vilLayer(), vilLayer("MO(2)")];
  const encoderBlock = [vialDefEncoders, vialBlankEncoders];
  const vialExport = { version: 1, [LAYOUT_BLOCK]: layoutBlock, [ENCODER_LAYOUT_BLOCK]: encoderBlock };
  assert.deepEqual(vialBlock(vialExport, LAYOUT_BLOCK), layoutBlock, "the layout block");
  assert.deepEqual(vialBlock(vialExport, ENCODER_LAYOUT_BLOCK), encoderBlock, "the encoder_layout block");

  // MUTATION: an export that is not a JSON object, or a block that is missing
  // or is not a list, must stop the run with a named error. Without the check,
  // the run dies on a TypeError such as "Cannot read properties of null". One
  // fixture for each form that JSON can give.
  const badExports: readonly (readonly [string, unknown, VialBlockName, RegExp])[] = [
    ["an export that is null", null, LAYOUT_BLOCK, /expected the Vial export to be a JSON object, got null/],
    ["an export that is a list", [layoutBlock], LAYOUT_BLOCK, /expected the Vial export to be a JSON object, got array/],
    ["an export that is a number", 1, LAYOUT_BLOCK, /expected the Vial export to be a JSON object, got number/],
    ["an export that is a string", LAYOUT_BLOCK, LAYOUT_BLOCK, /expected the Vial export to be a JSON object, got string/],
    ["an export that is a boolean", true, LAYOUT_BLOCK, /expected the Vial export to be a JSON object, got boolean/],
    [
      "an export with no layout block",
      { version: 1 },
      LAYOUT_BLOCK,
      /expected the layout block of the Vial export to be a list of layers, got undefined/,
    ],
    ["a layout block that is null", { [LAYOUT_BLOCK]: null }, LAYOUT_BLOCK, /the layout block .* got null/],
    ["a layout block that is an object", { [LAYOUT_BLOCK]: { 0: vilLayer() } }, LAYOUT_BLOCK, /the layout block .* got object/],
    ["a layout block that is a string", { [LAYOUT_BLOCK]: "MO(2)" }, LAYOUT_BLOCK, /the layout block .* got string/],
    [
      "an export with no encoder_layout block",
      { [LAYOUT_BLOCK]: layoutBlock },
      ENCODER_LAYOUT_BLOCK,
      /expected the encoder_layout block of the Vial export to be a list of layers, got undefined/,
    ],
    [
      "an encoder_layout block that is an object",
      { [LAYOUT_BLOCK]: layoutBlock, [ENCODER_LAYOUT_BLOCK]: {} },
      ENCODER_LAYOUT_BLOCK,
      /the encoder_layout block .* got object/,
    ],
  ];
  for (const [what, exported, block, message] of badExports) {
    assert.throws(() => vialBlock(exported, block), message, `${what} stops the run`);
  }

  // A layer of the wireless Sofle gives its two encoders, left first, each one
  // clockwise first. One fixture for each form a sensor binding arrives in.
  const quoted = (text: string): string => `"${text}"`;
  const scroll = (bindings = "<&msc SCRL_UP>, <&msc SCRL_DOWN>"): string =>
    behaviorBlock("scroll", quoted(SENSOR_ROTATE), bindings);
  const volume = (bindings = "<&kp>, <&kp>"): string => behaviorBlock("vol", quoted(SENSOR_ROTATE_VAR), bindings);
  const volumeAndScroll = "sensor-bindings = <&inc_dec_kp C_VOL_UP C_VOL_DN &scroll>;";
  const sensorForms: readonly (readonly [string, string, string, string, readonly string[]])[] = [
    ["a layer with no sensor-bindings is transparent", "", "", "", blankEncoders],
    [
      "inc_dec_kp on both encoders, in one cell array",
      "sensor-bindings = <&inc_dec_kp C_VOL_UP C_VOL_DN &inc_dec_kp PG_UP PG_DN>;",
      "",
      "",
      ["kp C_VOL_UP", "kp C_VOL_DN", "kp PG_UP", "kp PG_DN"],
    ],
    [
      "inc_dec_kp on both encoders, in two cell arrays over many lines",
      "sensor-bindings =\n    <&inc_dec_kp C_VOL_UP C_VOL_DN>,\n    <&inc_dec_kp PG_UP PG_DN>;",
      "",
      "",
      ["kp C_VOL_UP", "kp C_VOL_DN", "kp PG_UP", "kp PG_DN"],
    ],
    [
      "inc_dec_cp, the second label of the node of inc_dec_kp",
      "sensor-bindings = <&inc_dec_cp C_VOL_UP C_VOL_DN &inc_dec_kp PG_UP PG_DN>;",
      "",
      "",
      ["kp C_VOL_UP", "kp C_VOL_DN", "kp PG_UP", "kp PG_DN"],
    ],
    ["&trans on both encoders is transparent", "sensor-bindings = <&trans &trans>;", "", "", blankEncoders],
    ["a sensor-rotate behavior before the keymap", volumeAndScroll, scroll(), "", defEncoders],
    ["a sensor-rotate behavior after the keymap", volumeAndScroll, "", scroll(), defEncoders],
    ["a sensor-rotate behavior with its bindings in one cell array", volumeAndScroll, scroll("<&msc SCRL_UP &msc SCRL_DOWN>"), "", defEncoders],
    ["a sensor-rotate-var behavior of the keymap", "sensor-bindings = <&vol C_VOL_UP C_VOL_DN &scroll>;", volume() + scroll(), "", defEncoders],
    [
      "&trans on the left encoder",
      "sensor-bindings = <&trans &scroll>;",
      scroll(),
      "",
      [TRANSPARENT, TRANSPARENT, "msc SCRL_UP", "msc SCRL_DOWN"],
    ],
  ];
  for (const [what, sensor, before, after, encoders] of sensorForms) {
    const read = sensorKeymap(sensor, before, after);
    assert.deepEqual(read.encoders.DEF, encoders, what);
    assert.deepEqual(Object.keys(read.encoders), [...SOFLE_LAYERS], `${what}: each layer gives its encoders`);
    assert.deepEqual(read.encoders.NAV, blankEncoders, `${what}: a layer with no sensor-bindings is transparent`);
  }

  // The encoders of the issue match the export on DEF.
  const rightEncoders = compare(
    "DEF",
    vialEncoders(vialDefEncoders),
    sensorKeymap(volumeAndScroll, scroll()).encoders.DEF,
    ENCODER_NAMES,
  );
  assert.deepEqual([rightEncoders.mismatches, rightEncoders.extras], [[], []], "the DEF encoders match the export");

  // MUTATION: an encoder with its two directions swapped must be caught, in
  // each form a sensor binding arrives in. A layer with no sensor-bindings
  // reads as transparent, so it parts from DEF, whose encoders the export
  // fills.
  const encoderMutations: readonly (readonly [string, string, string, readonly (readonly [string, string, string])[]])[] = [
    [
      "the left encoder swapped, in the inc_dec_kp form",
      "sensor-bindings = <&inc_dec_kp C_VOL_DN C_VOL_UP &scroll>;",
      scroll(),
      [
        ["enc L cw", "kp C_VOL_UP", "kp C_VOL_DN"],
        ["enc L ccw", "kp C_VOL_DN", "kp C_VOL_UP"],
      ],
    ],
    [
      "the right encoder swapped, in the sensor-rotate form",
      volumeAndScroll,
      scroll("<&msc SCRL_DOWN>, <&msc SCRL_UP>"),
      [
        ["enc R cw", "msc SCRL_UP", "msc SCRL_DOWN"],
        ["enc R ccw", "msc SCRL_DOWN", "msc SCRL_UP"],
      ],
    ],
    [
      "the left encoder swapped, in the sensor-rotate-var form",
      "sensor-bindings = <&vol C_VOL_DN C_VOL_UP &scroll>;",
      volume() + scroll(),
      [
        ["enc L cw", "kp C_VOL_UP", "kp C_VOL_DN"],
        ["enc L ccw", "kp C_VOL_DN", "kp C_VOL_UP"],
      ],
    ],
    [
      "the two encoders swapped",
      "sensor-bindings = <&scroll &inc_dec_kp C_VOL_UP C_VOL_DN>;",
      scroll(),
      [
        ["enc L cw", "kp C_VOL_UP", "msc SCRL_UP"],
        ["enc L ccw", "kp C_VOL_DN", "msc SCRL_DOWN"],
        ["enc R cw", "msc SCRL_UP", "kp C_VOL_UP"],
        ["enc R ccw", "msc SCRL_DOWN", "kp C_VOL_DN"],
      ],
    ],
    [
      "no sensor-bindings on DEF",
      "",
      "",
      defEncoders.map((wired, i) => [ENCODER_NAMES[i], wired, TRANSPARENT] as const),
    ],
  ];
  for (const [what, sensor, before, expected] of encoderMutations) {
    const result = compare("DEF", vialEncoders(vialDefEncoders), sensorKeymap(sensor, before).encoders.DEF, ENCODER_NAMES);
    assert.deepEqual(
      result.mismatches.map((m) => ({ ...m })),
      expected.map(([position, wired, wireless]) => ({ layer: "DEF", position, wired, wireless })),
      `caught ${what}, and named each direction`,
    );
    assert.equal(result.extras.length, 0, `${what} holds no extra`);
  }

  // An encoder that the wireless Sofle fills where the export is transparent
  // is correct, not a mismatch.
  const encoderKept = compare(
    "NAV",
    vialEncoders(vialBlankEncoders),
    sensorKeymap("sensor-bindings = <&inc_dec_kp PG_UP PG_DN &trans>;", "", "", "NAV").encoders.NAV,
    ENCODER_NAMES,
  );
  assert.deepEqual(encoderKept.mismatches, [], "an encoder extra is not a mismatch");
  assert.deepEqual(
    encoderKept.extras.map((e) => [e.position, e.wireless]),
    [
      ["enc L cw", "kp PG_UP"],
      ["enc L ccw", "kp PG_DN"],
    ],
    "the encoder extras are reported and named",
  );

  // MUTATION: a sensor binding that the script cannot resolve must stop the
  // run and name the layer. It must never read as transparent. One fixture for
  // each form.
  const caps = behaviorBlock("caps", quoted("zmk,behavior-caps-word"), "");
  const badSensors: readonly (readonly [string, string, string, string, RegExp])[] = [
    [
      "an unknown sensor label",
      "sensor-bindings = <&inc_dec_kp C_VOL_UP C_VOL_DN &nope>;",
      "",
      "",
      /layer DEF: the sensor binding &nope names no behavior of the keymap and no sensor behavior that ZMK builds in/,
    ],
    [
      "one sensor binding",
      "sensor-bindings = <&inc_dec_kp C_VOL_UP C_VOL_DN>;",
      "",
      "",
      /layer DEF: devicetree line \d+: sensor-bindings holds 1 binding\(s\), and the Sofle has 2 encoders/,
    ],
    ["three sensor bindings", "sensor-bindings = <&trans &trans &trans>;", "", "", /sensor-bindings holds 3 binding\(s\), and the Sofle has 2 encoders/],
    ["an empty sensor-bindings", "sensor-bindings = <>;", "", "", /layer DEF: devicetree line \d+: sensor-bindings holds a cell array that starts with nothing/],
    [
      "inc_dec_kp with one parameter",
      "sensor-bindings = <&inc_dec_kp C_VOL_UP &trans>;",
      "",
      "",
      /the sensor binding &inc_dec_kp C_VOL_UP holds 1 parameter\(s\), and a zmk,behavior-sensor-rotate-var takes 2/,
    ],
    [
      "inc_dec_kp with three parameters",
      "sensor-bindings = <&inc_dec_kp C_VOL_UP C_VOL_DN C_MUTE &trans>;",
      "",
      "",
      /holds 3 parameter\(s\), and a zmk,behavior-sensor-rotate-var takes 2/,
    ],
    [
      "a sensor-rotate behavior with a parameter",
      "sensor-bindings = <&trans &scroll SCRL_UP>;",
      scroll(),
      "",
      /the sensor binding &scroll SCRL_UP holds 1 parameter\(s\), and a zmk,behavior-sensor-rotate takes 0/,
    ],
    [
      "&trans with a parameter",
      "sensor-bindings = <&trans X &trans>;",
      "",
      "",
      /the sensor binding &trans X holds 1 parameter\(s\), and &trans takes 0/,
    ],
    [
      "a behavior of another compatible",
      "sensor-bindings = <&trans &caps>;",
      caps,
      "",
      /devicetree line \d+: the behavior caps carries compatible = "zmk,behavior-caps-word", and a sensor binding needs "zmk,behavior-sensor-rotate" or "zmk,behavior-sensor-rotate-var"/,
    ],
    [
      "a behavior of two compatibles",
      "sensor-bindings = <&trans &scroll>;",
      behaviorBlock("scroll", `${quoted(SENSOR_ROTATE)}, "x"`, "<&msc SCRL_UP>, <&msc SCRL_DOWN>"),
      "",
      /the behavior scroll carries compatible = "zmk,behavior-sensor-rotate", "x", and a sensor binding needs/,
    ],
    [
      "a behavior with no compatible",
      "sensor-bindings = <&trans &scroll>;",
      behaviorBlock("scroll", "", "<&msc SCRL_UP>, <&msc SCRL_DOWN>"),
      "",
      /the behavior scroll carries no compatible, and a sensor binding needs/,
    ],
    [
      "a sensor-rotate behavior of one binding",
      volumeAndScroll,
      scroll("<&msc SCRL_UP>"),
      "",
      /devicetree line \d+: the behavior scroll: bindings holds 1 binding\(s\), and a sensor behavior holds 2, clockwise first/,
    ],
    [
      "a sensor-rotate behavior of three bindings",
      volumeAndScroll,
      scroll("<&msc SCRL_UP>, <&msc SCRL_DOWN>, <&kp A>"),
      "",
      /the behavior scroll: bindings holds 3 binding\(s\), and a sensor behavior holds 2/,
    ],
    [
      "a sensor-rotate behavior with no bindings",
      volumeAndScroll,
      behaviorBlock("scroll", quoted(SENSOR_ROTATE), ""),
      "",
      /the behavior scroll: no bindings property/,
    ],
    [
      "a sensor-rotate-var behavior whose binding holds a parameter",
      "sensor-bindings = <&vol C_VOL_UP C_VOL_DN &trans>;",
      volume("<&kp A>, <&kp>"),
      "",
      /the behavior vol: the binding &kp A holds a parameter, and a zmk,behavior-sensor-rotate-var takes each parameter from the sensor binding/,
    ],
    [
      "two behaviors with one label",
      volumeAndScroll,
      scroll() + scroll(),
      "",
      /the label scroll names 2 behaviors, on line \d+ and on line \d+ — .*the run must not pick one/,
    ],
    [
      "a behavior of the keymap with the label of a built-in",
      "sensor-bindings = <&inc_dec_kp C_VOL_UP C_VOL_DN &trans>;",
      behaviorBlock("inc_dec_kp", quoted(SENSOR_ROTATE_VAR), "<&kp>, <&kp>"),
      "",
      /the label inc_dec_kp names 2 behaviors, in ZMK itself and on line \d+/,
    ],
    [
      "an override that changes the bindings of a behavior",
      volumeAndScroll,
      scroll(),
      "&scroll { bindings = <&msc SCRL_DOWN>, <&msc SCRL_UP>; };\n",
      /devicetree line \d+: an override of &scroll changes the behavior scroll, and the reader merges no blocks/,
    ],
    [
      "an override that changes a built-in",
      "sensor-bindings = <&inc_dec_kp C_VOL_UP C_VOL_DN &trans>;",
      "",
      "&inc_dec_kp { bindings = <&kp>, <&mkp>; };\n",
      /an override of &inc_dec_kp changes the ZMK behavior inc_dec_kp,/,
    ],
    [
      "an override of the second label of a built-in",
      "sensor-bindings = <&inc_dec_kp C_VOL_UP C_VOL_DN &trans>;",
      "",
      "&inc_dec_cp { bindings = <&kp>, <&mkp>; };\n",
      /devicetree line \d+: an override of &inc_dec_cp changes the ZMK behavior inc_dec_kp, and the reader merges no blocks/,
    ],
    [
      "a root block that holds a node at the path of a built-in",
      "sensor-bindings = <&inc_dec_kp C_VOL_UP C_VOL_DN &trans>;",
      "",
      "/ { behaviors { enc_key_press { bindings = <&kp>, <&mkp>; }; }; };\n",
      /devicetree line \d+: another root block holds the ZMK behavior inc_dec_kp node \/behaviors\/enc_key_press, and the reader merges no blocks, so it cannot read the result/,
    ],
    [
      "a behavior of the keymap with the second label of a built-in",
      "sensor-bindings = <&inc_dec_kp C_VOL_UP C_VOL_DN &trans>;",
      behaviorBlock("inc_dec_cp", quoted(SENSOR_ROTATE_VAR), "<&kp>, <&kp>"),
      "",
      /the label inc_dec_kp names 2 behaviors, in ZMK itself and on line \d+ as inc_dec_cp — .*the run must not pick one/,
    ],
    [
      "an override that changes the compatible of a behavior",
      volumeAndScroll,
      scroll(),
      `&scroll { compatible = ${quoted(SENSOR_ROTATE_VAR)}; };\n`,
      /an override of &scroll changes the behavior scroll,/,
    ],
    [
      "an override that leaves the bindings alone",
      volumeAndScroll,
      scroll(),
      "&scroll { tap-ms = <10>; };\n",
      /devicetree line \d+: an override of &scroll changes the behavior scroll, and the reader merges no blocks/,
    ],
    [
      "a second root block that changes the bindings of a behavior",
      volumeAndScroll,
      scroll(),
      "/ { behaviors { scroll_behavior { bindings = <&msc SCRL_DOWN>, <&msc SCRL_UP>; }; }; };\n",
      /devicetree line \d+: another root block holds the behavior scroll node \/behaviors\/scroll_behavior, and the reader merges no blocks, so it cannot read the result/,
    ],
    [
      "a behavior inside a reference override",
      volumeAndScroll,
      scroll().replace(ROOT_NAME, "&wrap"),
      "",
      /devicetree line 1: the behavior scroll node is in the override &wrap, and the reader merges no blocks, so it cannot tell which blocks change the behavior scroll/,
    ],
  ];
  for (const [what, sensor, before, after, message] of badSensors) {
    assert.throws(() => sensorKeymap(sensor, before, after), message, `${what} stops the run`);
  }
  assert.throws(
    () => sensorKeymap("sensor-bindings = <&nope &trans>;", "", "", "ADJ"),
    /layer ADJ: the sensor binding &nope names no behavior/,
    "an encoder that the script cannot resolve stops the run on ADJ too, which the export does not compare",
  );

  // The Sofle ADJ layer must hold the Corne ADJ layer at the 42 shared
  // positions, so the Bluetooth keys stand at the same positions on both
  // keyboards. Each fixture gives each binding at its position on its own
  // keyboard, so the Corne order and the Sofle order check each other. Each
  // fixture runs the whole chain: a keymap text, the reader, and the
  // comparison.
  const btSel0 = "bt BT_SEL 0";
  const btSel1 = "bt BT_SEL 1";
  const bootloader = "bootloader";
  const functionKeys = (first: number): Record<number, string> =>
    Object.fromEntries(Array.from({ length: 10 }, (_, i) => [first + i, `kp F${i + 1}`]));
  const corneAdjKeys: Readonly<Record<number, string>> = {
    ...functionKeys(1),
    13: "kp F11",
    14: "kp F12",
    17: "studio_unlock",
    25: btSel0,
    26: btSel1,
    27: "bt BT_SEL 2",
    28: "bt BT_CLR",
    29: "bt BT_CLR_ALL",
    34: bootloader,
  };
  const sofleAdjKeys: Readonly<Record<number, string>> = {
    ...functionKeys(13),
    25: "kp F11",
    26: "kp F12",
    29: "studio_unlock",
    37: btSel0,
    38: btSel1,
    39: "bt BT_SEL 2",
    40: "bt BT_CLR",
    41: "bt BT_CLR_ALL",
    48: bootloader,
  };
  const corneAdjOf = (keys: Readonly<Record<number, string>>): readonly string[] =>
    parseKeymap(
      keymapWithLayers((n) => (n === ADJ_LAYER ? sofleLayer(keys, SHARED_PER_LAYER) : transparentBindings())),
    ).layers[ADJ_LAYER];
  const sofleAdjOf = (keys: Readonly<Record<number, string>>): readonly string[] =>
    parseSofleKeymap(sofleKeymap((n) => sofleLayer(n === ADJ_LAYER ? keys : {}))).layers[ADJ_LAYER];
  const corneAdj = corneAdjOf(corneAdjKeys);
  assert.deepEqual(
    { ...compareAdj(corneAdj, sofleAdjOf(sofleAdjKeys)) },
    { compared: SHARED_PER_LAYER, mismatches: [] },
    "two equal ADJ layers hold no mismatch",
  );

  // The 18 positions that only the Sofle has are not compared: the number row,
  // the two encoder pushes, and the outer 2 thumbs of each half.
  const sofleOnlyPositions = [...Array.from({ length: SOFLE_COLUMNS * 2 }, (_, i) => i), 42, 43, 50, 51, 58, 59];
  assert.equal(new Set(sofleOnlyPositions).size, SOFLE_KEYS - SHARED_PER_LAYER, "18 positions only the Sofle has");
  const keysOutside = Object.fromEntries(sofleOnlyPositions.map((position) => [position, "kp A"]));
  assert.deepEqual(
    compareAdj(corneAdj, sofleAdjOf({ ...sofleAdjKeys, ...keysOutside })).mismatches,
    [],
    "a key at each of the 18 positions that only the Sofle has is no mismatch",
  );

  // MUTATION: one fixture for each form a broken ADJ layer takes. A Bluetooth
  // key that moves is a key that the hand does not find. The comparison is
  // strict, so a key where the other side holds &trans is a mismatch, not a
  // key to keep, from each side.
  const adjMutations: readonly (readonly [
    string,
    Readonly<Record<number, string>>,
    Readonly<Record<number, string>>,
    readonly AdjDifference[],
  ])[] = [
    [
      "&bt BT_SEL 0 moved one position to the right",
      corneAdjKeys,
      { ...sofleAdjKeys, 37: TRANSPARENT, 38: btSel0 },
      [
        { position: "low Z", corne: btSel0, sofle: TRANSPARENT },
        { position: "low X", corne: btSel1, sofle: btSel0 },
      ],
    ],
    [
      "&bt BT_SEL 0 moved to a position that only the Sofle has",
      corneAdjKeys,
      { ...sofleAdjKeys, 37: TRANSPARENT, 50: btSel0 },
      [{ position: "low Z", corne: btSel0, sofle: TRANSPARENT }],
    ],
    [
      "a key where the Corne holds &trans",
      corneAdjKeys,
      { ...sofleAdjKeys, 12: "kp A" },
      [{ position: "top TAB", corne: TRANSPARENT, sofle: "kp A" }],
    ],
    [
      "&bootloader dropped to &trans",
      corneAdjKeys,
      { ...sofleAdjKeys, 48: TRANSPARENT },
      [{ position: "low FSLH", corne: bootloader, sofle: TRANSPARENT }],
    ],
    [
      "&bt BT_SEL 0 moved one position to the left on the Corne",
      { ...corneAdjKeys, 24: btSel0, 25: TRANSPARENT },
      sofleAdjKeys,
      [
        { position: "low GRAVE", corne: btSel0, sofle: TRANSPARENT },
        { position: "low Z", corne: TRANSPARENT, sofle: btSel0 },
      ],
    ],
  ];
  for (const [what, corneKeys, sofleKeys, expected] of adjMutations) {
    const result = compareAdj(corneAdjOf(corneKeys), sofleAdjOf(sofleKeys));
    assert.deepEqual(
      result.mismatches.map((m) => ({ ...m })),
      expected,
      `caught ${what}, and named each position`,
    );
    assert.equal(result.compared, SHARED_PER_LAYER, `${what}: 42 compared`);
  }

  // MUTATION: an ADJ layer of the wrong count must stop the run, never compare
  // part of a layer.
  assert.throws(
    () => compareAdj(corneAdj.slice(1), sofleAdjOf(sofleAdjKeys)),
    /layer ADJ, Corne: expected 42 bindings, got 41/,
    "a Corne ADJ of 41 bindings stops the run",
  );
  assert.throws(
    () => compareAdj(corneAdj, sofleAdjOf(sofleAdjKeys).slice(1)),
    /layer ADJ, Sofle: expected 60 Sofle bindings, got 59/,
    "a Sofle ADJ of 59 bindings stops the run",
  );

  // A route must reach ADJ from DEF, or the Bluetooth keys are out of reach.
  // A route is a sequence of presses and releases that the keyboard can do. A
  // press resolves from the highest layer that is on, a held key cannot be
  // pressed again, and the conditional layers settle after each change. DEF
  // holds &mo 1 and &mo 2 on its inner thumbs, as the port does, unless a
  // fixture says otherwise. One fixture for each form a route arrives in, and
  // for each rule that a route needs: a tap or a release that frees a key, a
  // toggle that turns a layer off, and the passes of the conditional layers.
  const layerDefines = "#define DEF 0\n#define NAV 1\n#define SYM 2\n#define ADJ 3\n";
  const navThumb = 54;
  const symThumb = 55;
  const defKeys: Readonly<Record<number, string>> = { [navThumb]: "mo 1", [symThumb]: "mo 2" };
  const navOnly: Readonly<Record<number, string>> = { [navThumb]: "mo 1" };
  type RouteLayers = Readonly<Record<string, Readonly<Record<number, string>>>>;
  const routeSource = (layers: RouteLayers, before = "", after = ""): string =>
    sofleKeymap((n) => sofleLayer(layers[n] ?? {}), before, after);
  const routeOf = (layers: RouteLayers, before = "", after = ""): LayerRoute | undefined =>
    parseSofleKeymap(routeSource(layers, before, after)).adjRoute;
  const byConditional: LayerRoute = { kind: CONDITIONAL_ROUTE, node: "adj_layer", ifLayers: ["NAV", "SYM"] };
  const byKey = (layer: string, position: string, binding: string): LayerRoute => ({
    kind: KEY_ROUTE,
    layer,
    position,
    binding,
  });
  const navKey = (binding: string): RouteLayers => ({ DEF: defKeys, NAV: { [symThumb]: binding } });
  const adjLayer = conditionalBlock(conditionalLayer("1 2", "3"));
  /** A combo whose bindings hold &kp A, at the given cells, with more property text. */
  const kpCombo = (positions: string, more = ""): string =>
    comboBlock(`${KEY_POSITIONS} = <${positions}>; ${BINDINGS} = <&kp A>;${more}`);
  const routeForms:readonly (readonly [string, RouteLayers, string, string, LayerRoute])[] = [
    ["a conditional layer of numbers", { DEF: defKeys }, "", conditionalBlock(conditionalLayer("1 2", "3")), byConditional],
    [
      "a conditional layer of #define names",
      { DEF: defKeys },
      layerDefines,
      conditionalBlock(conditionalLayer("NAV SYM", "ADJ")),
      byConditional,
    ],
    [
      "a conditional layer before the keymap",
      { DEF: defKeys },
      layerDefines + conditionalBlock(conditionalLayer("NAV SYM", "ADJ")),
      "",
      byConditional,
    ],
    [
      "a conditional layer whose if-layers stand in two cell arrays",
      { DEF: defKeys },
      "",
      conditionalBlock(`${IF_LAYERS} = <1>, <2>; ${THEN_LAYER} = <3>;`),
      byConditional,
    ],
    [
      "a conditional layer whose if-layers turn on through a chain of keys",
      { DEF: navOnly, NAV: { [symThumb]: "tog 2" } },
      "",
      conditionalBlock(conditionalLayer("1 2", "3")),
      byConditional,
    ],
    [
      "a conditional layer of one if-layer",
      { DEF: navOnly },
      "",
      conditionalBlock(conditionalLayer("1", "3")),
      { kind: CONDITIONAL_ROUTE, node: "adj_layer", ifLayers: ["NAV"] },
    ],
    ["&mo 3 on NAV, and no conditional layer", navKey("mo 3"), "", "", byKey("NAV", "thumb SYM", "mo 3")],
    ["&mo ADJ on NAV, a #define name", navKey("mo ADJ"), layerDefines, "", byKey("NAV", "thumb SYM", "mo ADJ")],
    ["&lt 3 SPACE on NAV", navKey("lt 3 SPACE"), "", "", byKey("NAV", "thumb SYM", "lt 3 SPACE")],
    ["&tog 3 on NAV", navKey("tog 3"), "", "", byKey("NAV", "thumb SYM", "tog 3")],
    ["&to 3 on NAV", navKey("to 3"), "", "", byKey("NAV", "thumb SYM", "to 3")],
    ["&sl 3 on NAV", navKey("sl 3"), "", "", byKey("NAV", "thumb SYM", "sl 3")],
    ["&mo 3 on DEF", { DEF: { ...defKeys, 12: "mo 3" } }, "", "", byKey("DEF", "top TAB", "mo 3")],
    [
      "&tog 1 on DEF, a tap that frees the NAV thumb for &mo 3 on NAV",
      { DEF: { [navThumb]: "tog 1" }, NAV: { [navThumb]: "mo 3" } },
      "",
      "",
      byKey("NAV", "thumb NAV", "mo 3"),
    ],
    [
      "&tog 2 on DEF, which turns SYM off again, so SYM no longer masks &mo 3 on NAV",
      { DEF: { [symThumb]: "tog 2" }, NAV: { 12: "mo 3" }, SYM: { [navThumb]: "tog 1", 12: "none" } },
      "",
      "",
      byKey("NAV", "top TAB", "mo 3"),
    ],
    [
      "a release that frees the NAV thumb for &mo 3 on SYM",
      { DEF: navOnly, NAV: { [symThumb]: "tog 2" }, SYM: { [navThumb]: "mo 3" } },
      "",
      "",
      byKey("SYM", "thumb NAV", "mo 3"),
    ],
    [
      "two conditional layers of ADJ, and only the second one has its if-layers on",
      { DEF: { [symThumb]: "mo 2" } },
      "",
      conditionalBlockOf([
        ["nav_adj", conditionalLayer("1", "3")],
        ["sym_adj", conditionalLayer("2", "3")],
      ]),
      { kind: CONDITIONAL_ROUTE, node: "sym_adj", ifLayers: ["SYM"] },
    ],
    [
      "three conditional layers of ADJ, and only the first two have their if-layers on",
      { DEF: { [symThumb]: "mo 2" } },
      "",
      conditionalBlockOf([
        ["sym_adj", conditionalLayer("2", "3")],
        ["sym_adj_too", conditionalLayer("2", "3")],
        ["nav_adj", conditionalLayer("1", "3")],
      ]),
      { kind: CONDITIONAL_ROUTE, node: "sym_adj", ifLayers: ["SYM"] },
    ],
    [
      "a conditional layer that turns on an if-layer of the next one",
      { DEF: navOnly },
      "",
      conditionalBlockOf([
        ["nav_sym", conditionalLayer("1", "2")],
        ["adj_layer", conditionalLayer("1 2", "3")],
      ]),
      byConditional,
    ],
    [
      "&to 0 on DEF, which turns DEF on for a conditional layer whose if-layers hold DEF",
      { DEF: { ...navOnly, 12: "to 0" } },
      "",
      conditionalBlock(conditionalLayer("0 1", "3")),
      { kind: CONDITIONAL_ROUTE, node: "adj_layer", ifLayers: ["DEF", "NAV"] },
    ],
    // At the pin, &tog on a layer that is on but not locked locks it. The held
    // &mo 1 turned NAV on without a lock, so &tog 1 locks NAV. The release of
    // the NAV thumb cannot turn a locked layer off, so NAV stays on, and the
    // press of the NAV thumb resolves &mo 3 on NAV.
    [
      "&tog 1 on NAV while &mo 1 holds NAV, which locks NAV so the release keeps it on",
      { DEF: { [navThumb]: "mo 1" }, NAV: { 12: "tog 1", [navThumb]: "mo 3" } },
      "",
      "",
      byKey("NAV", "thumb NAV", "mo 3"),
    ],
    // At the pin, a conditional layer turns its then-layer off only when that
    // layer is not locked. &tog 2 on NAV locks SYM. The conditional layer
    // nav_sym wants SYM off once NAV is off, but the lock keeps SYM on, and
    // SYM holds &mo 3 at the NAV thumb, which the release of NAV freed.
    [
      "&tog 2 on NAV, which locks SYM so a conditional layer cannot turn SYM off",
      { DEF: { [navThumb]: "mo 1" }, NAV: { 12: "tog 2" }, SYM: { [navThumb]: "mo 3" } },
      "",
      conditionalBlockOf([["nav_sym", conditionalLayer("1", "2")]]),
      byKey("SYM", "thumb NAV", "mo 3"),
    ],
    // At the pin, &to locks its layer. The conditional layer wants ADJ off
    // while NAV and SYM are off, but the lock keeps ADJ on.
    [
      "&to 3 on DEF, which locks ADJ so a conditional layer cannot turn ADJ off",
      { DEF: { 12: "to 3" } },
      "",
      conditionalBlock(conditionalLayer("1 2", "3")),
      byKey("DEF", "top TAB", "to 3"),
    ],
    // ZMK fires a combo only when each of its positions is down. The wait
    // after each press gives the press back to the keymap.
    [
      "a combo of the two thumbs, which the wait after each press defeats",
      { DEF: defKeys },
      "",
      adjLayer + kpCombo(`${navThumb} ${symThumb}`),
      byConditional,
    ],
  ];
  for (const [what, layers, before, after, route] of routeForms) {
    assert.deepEqual(routeOf(layers, before, after), route, `${what} is a route to ADJ, and the run names it`);
  }

  // MUTATION: one fixture for each form a missing route takes. Each one leaves
  // the Bluetooth keys out of reach. A layer that masks a key, a held key, a
  // release, a &to, and a conditional layer that turns ADJ off again each stop
  // a sequence that a set of layers alone would allow. The conditional layers
  // see DEF on only after a key turns it on. A layer key inside a behavior or
  // in the bindings of a combo is no route. That can only give a false "no
  // route", never a false green.
  const combo = comboBlock(`${KEY_POSITIONS} = <${navThumb} ${symThumb}>; ${BINDINGS} = <&mo 3>;`, "combo_adj");
  const noRoutes: readonly (readonly [string, RouteLayers, string, string])[] = [
    ["no conditional layer and no layer key", { DEF: defKeys }, "", ""],
    [
      "a conditional layer whose then-layer names SYM",
      { DEF: defKeys },
      layerDefines,
      conditionalBlock(conditionalLayer("NAV SYM", "SYM")),
    ],
    [
      "a conditional layer whose if-layers name a layer that no key reaches",
      { DEF: navOnly },
      layerDefines,
      conditionalBlock(conditionalLayer("NAV SYM", "ADJ")),
    ],
    ["a conditional layer whose if-layers hold ADJ itself", { DEF: defKeys }, "", conditionalBlock(conditionalLayer("1 3", "3"))],
    ["&mo 3 only on ADJ itself", { DEF: defKeys, ADJ: { [symThumb]: "mo 3" } }, "", ""],
    ["&mo 3 only on a layer that no key reaches", { DEF: navOnly, SYM: { [symThumb]: "mo 3" } }, "", ""],
    ["a key of another behavior with the parameter 3", navKey("kp 3"), "", ""],
    [
      "a hold-tap of the keymap whose bindings hold <&mo>",
      navKey("adj_ht 3 SPACE"),
      behaviorBlock("adj_ht", '"zmk,behavior-hold-tap"', "<&mo>, <&kp>"),
      "",
    ],
    [
      "a behavior of the keymap whose bindings hold &mo 3",
      navKey("adj_td"),
      behaviorBlock("adj_td", '"zmk,behavior-tap-dance"', "<&mo 3>, <&kp A>"),
      "",
    ],
    ["a combo whose bindings hold &mo 3", { DEF: defKeys }, combo, ""],
    [
      "a masked thumb: NAV holds &kp X at the SYM thumb, and SYM holds &kp Y at the NAV thumb",
      { DEF: defKeys, NAV: { [symThumb]: "kp X" }, SYM: { [navThumb]: "kp Y" } },
      "",
      conditionalBlock(conditionalLayer("1 2", "3")),
    ],
    ["a chain on one position: &mo 3 on NAV at the NAV thumb, which is held", { DEF: navOnly, NAV: { [navThumb]: "mo 3" } }, "", ""],
    [
      "&mo 2 on NAV at the NAV thumb: the release turns NAV off before the next press",
      { DEF: navOnly, NAV: { [navThumb]: "mo 2" } },
      "",
      conditionalBlock(conditionalLayer("1 2", "3")),
    ],
    // Without the &none, a release of the NAV thumb and a new press through
    // SYM turn NAV on again beside SYM, which is a real route.
    [
      "&to 2 on NAV, which turns NAV off, and SYM holds &none at the NAV thumb",
      { DEF: navOnly, NAV: { [symThumb]: "to 2" }, SYM: { [navThumb]: "none" } },
      "",
      conditionalBlock(conditionalLayer("1 2", "3")),
    ],
    [
      "&mo 3 on DEF, and a conditional layer of ADJ whose if-layers no key reaches turns ADJ off",
      { DEF: { 12: "mo 3" } },
      "",
      conditionalBlock(conditionalLayer("1 2", "3")),
    ],
    [
      "a conditional layer whose if-layers hold DEF, and no key turns DEF on",
      { DEF: navOnly },
      "",
      conditionalBlock(conditionalLayer("0 1", "3")),
    ],
    // A combo of one position fires at its press, so the keymap never sees
    // the press. Without the combo, each of these is the route adj_layer.
    ["a combo of one position at the SYM thumb, which takes the press of &mo 2", { DEF: defKeys }, "", adjLayer + kpCombo(`${symThumb}`)],
    [
      "a combo of one position at the SYM thumb, as a #define name",
      { DEF: defKeys },
      `#define SYM_THUMB ${symThumb}\n`,
      adjLayer + kpCombo("SYM_THUMB"),
    ],
    [
      "a combo of one position whose layers hold only ADJ: the search ignores layers, so a combo can only hide a route",
      { DEF: defKeys },
      "",
      adjLayer + kpCombo(`${symThumb}`, " layers = <3>;"),
    ],
  ];
  for (const [what, layers, before, after] of noRoutes) {
    assert.equal(routeOf(layers, before, after), undefined, `${what} is no route to ADJ`);
  }

  // MUTATION: a search that cannot finish must stop the run, because it gives
  // no answer. ZMK loops without end when the conditional layers never settle.
  // A search past its limit of states did not look at each state. One fixture
  // for each form.
  const everyKey = (binding: string): Readonly<Record<number, string>> =>
    Object.fromEntries(Array.from({ length: SOFLE_KEYS }, (_, position) => [position, binding]));
  const unfinishedRoutes: readonly (readonly [string, RouteLayers, string, string, RegExp])[] = [
    [
      "two conditional layers that turn each other on and off",
      { DEF: navOnly },
      "",
      conditionalBlockOf([
        ["nav_sym", conditionalLayer("1", "2")],
        ["sym_nav", conditionalLayer("2", "1")],
      ]),
      /the conditional layers never settle from the layer state \{NAV\}: each pass changes a layer, and the state comes back, so ZMK loops without end/,
    ],
    [
      "&mo 1 at each position of DEF, and no key reaches ADJ",
      { DEF: everyKey("mo 1") },
      "",
      "",
      /the route search to ADJ passed \d+ states of the layers and the held keys, and it did not finish, so nobody knows whether a route reaches ADJ/,
    ],
  ];
  for (const [what, layers, before, after, message] of unfinishedRoutes) {
    assert.throws(() => routeOf(layers, before, after), message, `${what} stops the run`);
  }

  // A route must reach the Corne ADJ too, or its Bluetooth keys are out of
  // reach. The search is the same as on the Sofle. The Corne holds &mo 1 and
  // &mo 2 on its inner thumbs, at positions 38 and 39, a conditional layer of
  // NAV and SYM, and &mo 4 at the NAV thumb of SYM, as `config/corne.keymap`
  // does.
  const corneNavThumb = 38;
  const corneSymThumb = 39;
  const corneDef: Readonly<Record<number, string>> = { [corneNavThumb]: "mo 1", [corneSymThumb]: "mo 2" };
  const corneSym: Readonly<Record<number, string>> = { [corneNavThumb]: "mo 4" };
  const corneRouteOf = (layers: RouteLayers, after: string): LayerRoute | undefined =>
    parseKeymap(keymapWithLayers((n) => sofleLayer(layers[n] ?? {}, SHARED_PER_LAYER), "", after)).adjRoute;
  assert.deepEqual(
    corneRouteOf({ DEF: corneDef, SYM: corneSym }, adjLayer),
    byConditional,
    "the Corne with &trans at the SYM thumb of NAV reaches ADJ through the conditional layer, and the run names it",
  );
  assert.deepEqual(
    corneRouteOf({ DEF: corneDef, NAV: { [corneSymThumb]: "mo 3" }, SYM: corneSym }, ""),
    byKey("NAV", "thumb R1", "mo 3"),
    "the Corne with &mo 3 at the SYM thumb of NAV, and no conditional layer, reaches ADJ through that key",
  );
  // MUTATION: the fault of Lock-Free-Labs/keyboards#34. &mo 3 at the SYM thumb of
  // NAV turns ADJ on, and the conditional layer turns it off at once, because
  // SYM is off. &mo 4 at the NAV thumb of SYM turns EXTRA on, not NAV. So no
  // sequence turns NAV and SYM on together, and no key keeps ADJ on.
  assert.equal(
    corneRouteOf({ DEF: corneDef, NAV: { [corneSymThumb]: "mo 3" }, SYM: corneSym }, adjLayer),
    undefined,
    "the Corne with &mo 3 at the SYM thumb of NAV and a conditional layer of NAV and SYM is no route to ADJ",
  );

  // The report of the ADJ layers fails when no route reaches the ADJ of one
  // wireless keyboard, and it names that keyboard. A route on the other
  // keyboard must not hide it, and the report must name the route of the other
  // keyboard and not call it missing. One fixture for each keyboard that can
  // miss its route.
  const sameAdj: AdjComparison = { compared: SHARED_PER_LAYER, mismatches: [] };
  const routeLine = (keyboard: string): string =>
    `route to the ${keyboard} ${ADJ_LAYER}: the conditional layer adj_layer, when NAV and SYM are on`;
  const noRouteLine = (keyboard: string): RegExp =>
    new RegExp(`no key and no conditional layer reaches the ${keyboard} ${ADJ_LAYER} layer`);
  const adjReport = (corne: LayerRoute | undefined, sofle: LayerRoute | undefined): Captured<boolean> =>
    captured(() =>
      reportAdj(KEYMAP_PATH, SOFLE_KEYMAP_PATH, sameAdj, [
        { keyboard: CORNE, route: corne },
        { keyboard: SOFLE, route: sofle },
      ]),
    );
  const bothRoutes = adjReport(byConditional, byConditional);
  assert.equal(bothRoutes.value, true, "a route to the ADJ of each keyboard passes the report");
  for (const keyboard of [CORNE, SOFLE]) {
    assert.ok(bothRoutes.out.includes(routeLine(keyboard)), `the report names the route to the ${keyboard} ${ADJ_LAYER}`);
  }
  assert.equal(bothRoutes.err, "", "a route to the ADJ of each keyboard writes nothing on stderr");
  // Each fixture: the keyboard with no route, the keyboard with a route, and
  // the routes of the Corne and the Sofle.
  const missingRoutes: readonly (readonly [string, string, LayerRoute | undefined, LayerRoute | undefined])[] = [
    [CORNE, SOFLE, undefined, byConditional],
    [SOFLE, CORNE, byConditional, undefined],
  ];
  for (const [keyboard, other, corne, sofle] of missingRoutes) {
    const report = adjReport(corne, sofle);
    assert.equal(report.value, false, `no route to the ${keyboard} ${ADJ_LAYER} fails the report`);
    assert.match(report.err, noRouteLine(keyboard), `the report names the ${keyboard} as the keyboard with no route`);
    // MUTATION: a report that writes the no-route line for each keyboard when
    // one route is missing also names the other keyboard, which has a route.
    assert.doesNotMatch(report.err, noRouteLine(other), `the report does not call the route to the ${other} missing`);
    assert.ok(report.out.includes(routeLine(other)), `the report names the route to the ${other} ${ADJ_LAYER}`);
  }

  // A conditional layer locks its then-layer when each of its if-layers is
  // locked, and then it can turn that layer off again. This table calls the
  // transition functions and not `routeOf`, because no route to a layer of a
  // 4-layer keymap tells this rule apart: the route search stops at the first
  // press that turns the target on, and the end state alone shows the rule.
  // Each case asserts the full layer state: the layers, the locks, and the
  // conditional locks. The layers alone do not show a wrong lock.
  const layerKey = (action: typeof MOMENTARY | typeof TOGGLE, layer: number): LayerKey => ({
    action,
    layer,
    holder: BASE_LAYER,
    route: {
      kind: KEY_ROUTE,
      layer: "DEF",
      position: "top TAB",
      binding: `${action === MOMENTARY ? "mo" : "tog"} ${layer}`,
    },
  });
  const fullStateText = (state: LayerState, names: readonly string[]): string =>
    `layers ${layerStateText(state.layers, names)}, locks ${layerStateText(state.locks, names)}, ` +
    `conditionalLocks ${layerStateText(state.conditionalLocks, names)}`;
  const lockRules: LayerRules = {
    names: ["DEF", "NAV", "SYM"],
    conditionals: [{ node: "nav_sym", ifLayers: [1], thenLayer: 2 }],
    thenLayers: [2],
  };
  const chainRules: LayerRules = {
    names: ["DEF", "NAV", "SYM", "ADJ"],
    conditionals: [
      { node: "nav_sym", ifLayers: [1], thenLayer: 2 },
      { node: "sym_adj", ifLayers: [2], thenLayer: 3 },
    ],
    thenLayers: [2, 3],
  };
  type LockStep = readonly ["press" | "release", typeof MOMENTARY | typeof TOGGLE, number];
  const lockTransitions: readonly (readonly [string, LayerRules, readonly LockStep[], string])[] = [
    [
      // MUTATION: a conditional layer that does not turn its then-layer off
      // with a lock leaves SYM on after the second &tog 1.
      "&tog 1, &tog 2, &tog 1 leave NAV and SYM off: the conditional layer locked SYM, and then turned it off with a lock",
      lockRules,
      [
        ["press", TOGGLE, 1],
        ["press", TOGGLE, 2],
        ["press", TOGGLE, 1],
      ],
      "layers {}, locks {}, conditionalLocks {}",
    ],
    [
      // MUTATION: a conditional layer that turns its then-layer on without
      // `locking` leaves SYM without a lock.
      "&tog 1 locks NAV, and the conditional layer locks SYM",
      lockRules,
      [["press", TOGGLE, 1]],
      "layers {NAV, SYM}, locks {NAV, SYM}, conditionalLocks {SYM}",
    ],
    [
      // MUTATION: a conditional layer that does not lock a then-layer that is
      // on without a lock leaves SYM without a lock.
      "&mo 1 turns SYM on without a lock, and then &tog 1 locks NAV and SYM",
      lockRules,
      [
        ["press", MOMENTARY, 1],
        ["press", TOGGLE, 1],
      ],
      "layers {NAV, SYM}, locks {NAV, SYM}, conditionalLocks {SYM}",
    ],
    [
      // MUTATION: a conditional layer that keeps its conditional lock after it
      // turns SYM off turns SYM off again at the release of &mo 1.
      "the second &tog 1 clears the conditional lock of SYM, so SYM stays on with the lock of &tog 2 after the release of &mo 1",
      lockRules,
      [
        ["press", TOGGLE, 1],
        ["press", TOGGLE, 1],
        ["press", MOMENTARY, 1],
        ["press", TOGGLE, 2],
        ["release", MOMENTARY, 1],
      ],
      "layers {SYM}, locks {SYM}, conditionalLocks {}",
    ],
    [
      // MUTATION: a settle loop that stops when only the locks change does
      // not lock ADJ, the then-layer of the conditional layer that SYM drives.
      "a chain of two conditional layers locks SYM and then ADJ",
      chainRules,
      [
        ["press", MOMENTARY, 1],
        ["press", TOGGLE, 1],
      ],
      "layers {NAV, SYM, ADJ}, locks {NAV, SYM, ADJ}, conditionalLocks {SYM, ADJ}",
    ],
  ];
  for (const [what, rules, steps, expected] of lockTransitions) {
    let state: LayerState = { layers: 0, locks: 0, conditionalLocks: 0 };
    for (const [step, action, layer] of steps) {
      const key = layerKey(action, layer);
      state = step === "press" ? pressLayerKey(state, key, rules) : releaseLayerKey(state, key, rules);
    }
    assert.equal(fullStateText(state, rules.names), expected, what);
  }

  // A second root block of conditional layers. The devicetree compiler merges
  // it into the first block. In one block, sym_gate turns SYM off after each
  // press of &mo 2, so no route reaches ADJ. Without the check, the reader
  // gives the false route adj_layer.
  const symGate = `/ { conditional_layers { sym_gate { ${conditionalLayer("0", "2")} }; }; };\n`;
  const gatedLayers = conditionalBlock(conditionalLayer("1 2", "3")) + symGate;
  const symGateLine = routeSource({ DEF: defKeys }, "", gatedLayers).split("\n").indexOf(symGate.trimEnd()) + 1;
  assert.notEqual(symGateLine, 0, "the fixture holds the second root block on a line of its own");

  // MUTATION: a layer that the script cannot resolve, and a conditional layer
  // that it cannot read, must stop the run. The script cannot reason about a
  // route through them. The script reads each layer key, also on a layer that
  // no key reaches. One fixture for each form.
  const badRoutes: readonly (readonly [string, RouteLayers, string, string, RegExp])[] = [
    [
      "a key that names a layer that no #define gives",
      navKey("mo ADJUST"),
      layerDefines,
      "",
      /layer NAV, thumb SYM: the binding &mo ADJUST names the layer ADJUST, which is no number, and no #define gives it a value/,
    ],
    [
      "if-layers that name a layer that no #define gives",
      { DEF: defKeys },
      layerDefines,
      conditionalBlock(conditionalLayer("NAV RAISE", "ADJ")),
      /devicetree line \d+: the conditional layer adj_layer: if-layers names the layer RAISE, which is no number, and no #define gives it a value/,
    ],
    [
      "a then-layer that names a layer that no #define gives",
      { DEF: defKeys },
      layerDefines,
      conditionalBlock(conditionalLayer("NAV SYM", "ADJUST")),
      /the conditional layer adj_layer: then-layer names the layer ADJUST, which is no number/,
    ],
    [
      "a #define that gives no layer number",
      navKey("mo ADJUST"),
      `#define ADJUST ADJ\n${layerDefines}`,
      "",
      /the binding &mo ADJUST names the layer ADJUST, and #define ADJUST gives "ADJ", which is no layer number/,
    ],
    [
      "a key that names a layer past the last layer",
      navKey("mo 4"),
      "",
      "",
      /layer NAV, thumb SYM: the binding &mo 4 names layer 4, and the last layer is 3 \(ADJ\)/,
    ],
    [
      "a #define that gives a layer past the last layer",
      navKey("tog EXTRA"),
      "#define EXTRA 4\n",
      "",
      /the binding &tog EXTRA names layer EXTRA \(4\), and the last layer is 3 \(ADJ\)/,
    ],
    [
      "a key past the last layer, on a layer that no key reaches",
      { DEF: navOnly, SYM: { 12: "to 9" } },
      "",
      "",
      /layer SYM, top TAB: the binding &to 9 names layer 9, and the last layer is 3/,
    ],
    [
      "a then-layer past the last layer",
      { DEF: defKeys },
      "",
      conditionalBlock(conditionalLayer("1 2", "4")),
      /the conditional layer adj_layer: then-layer names layer 4, and the last layer is 3 \(ADJ\)/,
    ],
    [
      "if-layers past the last layer",
      { DEF: defKeys },
      "",
      conditionalBlock(conditionalLayer("1 7", "3")),
      /the conditional layer adj_layer: if-layers names layer 7, and the last layer is 3/,
    ],
    ["&mo with no layer", navKey("mo"), "", "", /the binding &mo holds 0 parameter\(s\), and &mo takes 1/],
    ["&mo with two parameters", navKey("mo 3 4"), "", "", /the binding &mo 3 4 holds 2 parameter\(s\), and &mo takes 1/],
    ["&lt with no key", navKey("lt 3"), "", "", /the binding &lt 3 holds 1 parameter\(s\), and &lt takes 2/],
    [
      "a conditional layer with no then-layer",
      { DEF: defKeys },
      "",
      conditionalBlock(`${IF_LAYERS} = <1 2>;`),
      /devicetree line \d+: the conditional layer adj_layer: no then-layer property/,
    ],
    [
      "a conditional layer with no if-layers",
      { DEF: defKeys },
      "",
      conditionalBlock(`${THEN_LAYER} = <3>;`),
      /the conditional layer adj_layer: no if-layers property/,
    ],
    [
      "a then-layer of two layers",
      { DEF: defKeys },
      "",
      conditionalBlock(conditionalLayer("1", "2 3")),
      /then-layer holds 2 layer\(s\), and a conditional layer turns on 1/,
    ],
    [
      "an empty then-layer",
      { DEF: defKeys },
      "",
      conditionalBlock(conditionalLayer("1 2", "")),
      /then-layer holds 0 layer\(s\), and a conditional layer turns on 1/,
    ],
    ["empty if-layers", { DEF: defKeys }, "", conditionalBlock(conditionalLayer("", "3")), /if-layers holds no layer/],
    [
      "a then-layer that is a string",
      { DEF: defKeys },
      "",
      conditionalBlock(`${IF_LAYERS} = <1 2>; ${THEN_LAYER} = "ADJ";`),
      /then-layer holds a string, not a cell array/,
    ],
    [
      "if-layers with no value",
      { DEF: defKeys },
      "",
      conditionalBlock(`${IF_LAYERS}; ${THEN_LAYER} = <3>;`),
      /if-layers holds no value, not a cell array of layers/,
    ],
    [
      "two nodes of conditional layers",
      { DEF: defKeys },
      "",
      conditionalBlock(conditionalLayer("1 2", "3")) +
        conditionalBlock(conditionalLayer("1 2", "3"), "adj_layer", "more_layers"),
      /2 nodes carry compatible = "zmk,conditional-layers", on lines \d+ and \d+ — .*the run must not pick one/,
    ],
    [
      "an override of a conditional layer",
      { DEF: defKeys },
      "",
      `${conditionalBlock(conditionalLayer("1 2", "3"), "adj: adj_layer")}&adj { ${THEN_LAYER} = <2>; };\n`,
      /devicetree line \d+: an override of &adj changes the conditional layer adj_layer, and the reader merges no blocks/,
    ],
    [
      "an override of the node that holds the conditional layers",
      { DEF: defKeys },
      "",
      `${conditionalBlock(conditionalLayer("1 2", "3"), "adj_layer", "cl: conditional_layers")}&cl { status = "disabled"; };\n`,
      /an override of &cl changes the conditional layers,/,
    ],
    [
      "an override of a node under a conditional layer",
      { DEF: defKeys },
      "",
      `${conditionalBlock(`${conditionalLayer("1 2", "3")} deep: extra { };`)}&deep { status = "disabled"; };\n`,
      /devicetree line \d+: an override of &deep changes the conditional layer adj_layer, and the reader merges no blocks/,
    ],
    [
      "a second root block that adds a conditional layer",
      { DEF: defKeys },
      "",
      gatedLayers,
      new RegExp(
        `devicetree line ${symGateLine}: another root block holds the conditional layers node /conditional_layers, ` +
          "and the reader merges no blocks, so it cannot read the result",
      ),
    ],
    [
      "a second root block that changes the if-layers of a conditional layer",
      { DEF: defKeys },
      "",
      `${conditionalBlock(conditionalLayer("1 2", "3"))}/ { conditional_layers { adj_layer { ${IF_LAYERS} = <1>; }; }; };\n`,
      /devicetree line \d+: another root block holds the conditional layers node \/conditional_layers,/,
    ],
    // A combo that the script cannot read can take the position of a layer
    // key. One fixture for each form.
    [
      "two nodes of combos",
      { DEF: defKeys },
      "",
      kpCombo(`${symThumb}`) + comboBlock(`${KEY_POSITIONS} = <${navThumb}>;`, "combo_b", "more_combos"),
      /2 nodes carry compatible = "zmk,combos", on lines \d+ and \d+ — .*the run must not pick one/,
    ],
    [
      "a second root block that changes a combo of two positions into a combo of one",
      { DEF: defKeys },
      "",
      `${adjLayer}${kpCombo(`${navThumb} ${symThumb}`)}/ { combos { combo_a { ${KEY_POSITIONS} = <${symThumb}>; }; }; };\n`,
      /devicetree line \d+: another root block holds the combos node \/combos, and the reader merges no blocks/,
    ],
    [
      "an override of a combo",
      { DEF: defKeys },
      "",
      `${adjLayer}${comboBlock(`${KEY_POSITIONS} = <${navThumb} ${symThumb}>;`, "two: combo_a")}` +
        `&two { ${KEY_POSITIONS} = <${symThumb}>; };\n`,
      /devicetree line \d+: an override of &two changes the combo combo_a, and the reader merges no blocks/,
    ],
    [
      "a combo with no key-positions",
      { DEF: defKeys },
      "",
      comboBlock(`${BINDINGS} = <&kp A>;`),
      /devicetree line \d+: the combo combo_a: no key-positions property/,
    ],
    [
      "key-positions that is a string",
      { DEF: defKeys },
      "",
      comboBlock(`${KEY_POSITIONS} = "${symThumb}";`),
      /devicetree line \d+: the combo combo_a: key-positions holds a string, not a cell array/,
    ],
    [
      "key-positions with no value",
      { DEF: defKeys },
      "",
      comboBlock(`${KEY_POSITIONS};`),
      /devicetree line \d+: the combo combo_a: key-positions holds no value, not a cell array of key positions/,
    ],
    [
      "empty key-positions",
      { DEF: defKeys },
      "",
      comboBlock(`${KEY_POSITIONS} = <>;`),
      /devicetree line \d+: the combo combo_a: key-positions holds no key position/,
    ],
    [
      "a position that no #define gives",
      { DEF: defKeys },
      "",
      kpCombo("SYM_THUMB"),
      /devicetree line \d+: the combo combo_a: key-positions names the position SYM_THUMB, which is no number, and no #define gives it a value/,
    ],
    [
      "a #define that gives no position number",
      { DEF: defKeys },
      "#define SYM_THUMB thumb\n",
      kpCombo("SYM_THUMB"),
      /key-positions names the position SYM_THUMB, and #define SYM_THUMB gives "thumb", which is no position number/,
    ],
    [
      "a position past the last position",
      { DEF: defKeys },
      "",
      kpCombo(`${SOFLE_KEYS}`),
      /devicetree line \d+: the combo combo_a: key-positions names position 60, and the last position is 59 \(thumb RCTRL\)/,
    ],
    [
      "a position past the last position, in a combo of two positions",
      { DEF: defKeys },
      "",
      kpCombo(`${navThumb} ${SOFLE_KEYS}`),
      /the combo combo_a: key-positions names position 60, and the last position is 59/,
    ],
  ];
  for (const [what, layers, before, after, message] of badRoutes) {
    assert.throws(() => routeOf(layers, before, after), message, `${what} stops the run`);
  }

  // The mode is the first `--` argument that takes no value of its own, so an
  // option and its value can stand before it. One fixture for each place the
  // mode arrives in.
  const modes: readonly (readonly [string, string, readonly string[]])[] = [
    ["an empty command line means a check", CHECK_MODE, []],
    ["the mode stands alone", PRINT_MODE, [PRINT_MODE]],
    ["the self-test is a mode too", SELF_TEST_MODE, [SELF_TEST_MODE]],
    ["an option and its value stand before the mode", PRINT_MODE, [KEYMAP_OPTION, "/k", PRINT_MODE]],
    ["the Sofle option and its value stand before the mode", PRINT_MODE, [SOFLE_KEYMAP_OPTION, "/s", PRINT_MODE]],
    ["the mode stands before an option", CHECK_MODE, [CHECK_MODE, ROOT_OPTION, "/r"]],
    ["an option alone still means a check", CHECK_MODE, [ROOT_OPTION, "/r"]],
    ["an unknown mode comes back for main to name", "--wat", ["--wat"]],
  ];
  for (const [what, mode, args] of modes) {
    assert.equal(parseArguments(args).mode, mode, what);
  }

  // MUTATION: every argument must mean something, or the run stops. An
  // argument that the script skips is a request that nobody carries out. On
  // `main` before the wireless Sofle, `--check --sofle-keymap FILE` compared the
  // Corne alone, skipped the Sofle option, and exited 0. That is a green check
  // of a keymap that nobody read. One fixture for each form a skipped argument
  // takes.
  const unreadArguments: readonly (readonly [string, RegExp, readonly string[]])[] = [
    ["an unknown option follows the mode", /--no-such-option is no option of this script/, [CHECK_MODE, "--no-such-option", "x"]],
    ["an unknown option follows a value", /--bogus is no option of this script/, [CHECK_MODE, ROOT_OPTION, "/r", "--bogus"]],
    ["a misspelled option follows the mode", /--sofle-keymaps is no option of this script/, [CHECK_MODE, "--sofle-keymaps", "/s"]],
    ["an unknown option stands before the mode", /--bogus is no mode and no option of this script/, ["--bogus", CHECK_MODE]],
    ["a second mode follows the first", /--print is a second mode, and --check is the mode already/, [CHECK_MODE, PRINT_MODE]],
    ["the self-test follows another mode", /--self-test is a second mode/, [PRINT_MODE, SELF_TEST_MODE]],
    ["a word follows the mode", /extra follows no option that takes a value/, [CHECK_MODE, "extra"]],
    ["a word follows a value", /extra follows no option that takes a value/, [ROOT_OPTION, "/r", "extra"]],
    ["a word stands alone", /extra follows no option that takes a value/, ["extra"]],
    ["an option stands twice", /--root stands twice/, [ROOT_OPTION, "/a", CHECK_MODE, ROOT_OPTION, "/b"]],
    ["the Sofle option stands twice", /--sofle-keymap stands twice/, [SOFLE_KEYMAP_OPTION, "/a", SOFLE_KEYMAP_OPTION, "/b"]],
  ];
  for (const [what, message, args] of unreadArguments) {
    assert.throws(() => parseArguments(args), message, `the run stops when ${what}`);
  }

  // The values come back as the command line writes them. Nothing here touches
  // the file system, so a test may name any path.
  assert.deepEqual(
    { ...parseArguments([CHECK_MODE, ROOT_OPTION, "/r", KEYMAP_OPTION, "/k", SOFLE_KEYMAP_OPTION, "/s"]) },
    { mode: CHECK_MODE, root: "/r", keymap: "/k", sofleKeymap: "/s" },
    "every option value, and the mode before them",
  );
  assert.deepEqual(
    { ...parseArguments([SOFLE_KEYMAP_OPTION, "/s", KEYMAP_OPTION, "/k"]) },
    { mode: CHECK_MODE, root: undefined, keymap: "/k", sofleKeymap: "/s" },
    "the Sofle keymap and the Corne keymap are two options, in any order",
  );
  assert.deepEqual(
    { ...parseArguments([]) },
    { mode: CHECK_MODE, root: undefined, keymap: undefined, sofleKeymap: undefined },
    "an option nobody wrote has no value",
  );

  // The keymaps and the exports come from the repository that holds the script,
  // so a worktree checks its own files. Only `vial-qmk/` comes from `--root`.
  assert.deepEqual(
    { ...locations("/repo", "/root") },
    {
      vialDir: join("/repo", "vial"),
      keymapPath: join("/repo", "config", "corne.keymap"),
      sofleKeymapPath: join("/repo", "config", "sofle.keymap"),
      wiredKeyboardJsonPath: join("/root", "vial-qmk", "keyboards", "sofle", "rev1", "keyboard.json"),
      wiredKeymapConfigPath: join("/root", "vial-qmk", "keyboards", "sofle", "keymaps", "bertotrackpad", "config.h"),
    },
    "the keymaps and the exports stand in the repository, and vial-qmk stands under the root",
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
    ["the Sofle option holds nothing", SOFLE_KEYMAP_OPTION, [CHECK_MODE, SOFLE_KEYMAP_OPTION]],
    ["the Corne option follows the Sofle option", SOFLE_KEYMAP_OPTION, [SOFLE_KEYMAP_OPTION, KEYMAP_OPTION, "/k"]],
    ["an empty value follows the Sofle option", SOFLE_KEYMAP_OPTION, [SOFLE_KEYMAP_OPTION, ""]],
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

  // -------------------------------------------------------------------------
  // The home row mods against the tap-hold settings of the wired Sofle
  // (Lock-Free-Labs/keyboards#10 and #11).
  // -------------------------------------------------------------------------

  // The five settings come from the `settings` block, by their Vial numbers.
  const exportWith = (settings: Record<string, unknown>): unknown => ({ settings });
  const allOn = { "22": 1, "23": 0, "24": 0, "26": 1, "27": 0 };
  assert.deepEqual(
    tapHoldSettings(exportWith({ ...allOn, "7": 250, "25": 200 })),
    { permissiveHold: true, holdOnOtherKeyPress: false, retroTapping: false, chordalHold: true, flowTapMs: 0 },
    "Permissive Hold and Chordal Hold on, and no Flow Tap",
  );
  assert.deepEqual(
    tapHoldSettings(exportWith({ "22": 0, "23": 0, "24": 0, "26": 0, "27": 150 })),
    { permissiveHold: false, holdOnOtherKeyPress: false, retroTapping: false, chordalHold: false, flowTapMs: 150 },
    "the switches off, and a Flow Tap term",
  );
  assert.deepEqual(
    tapHoldSettings(exportWith({ "22": 0, "23": 1, "24": 1, "26": 0, "27": 0 })),
    { permissiveHold: false, holdOnOtherKeyPress: true, retroTapping: true, chordalHold: false, flowTapMs: 0 },
    "Hold On Other Key Press and Retro Tapping on",
  );

  // MUTATION: a missing or strange setting must stop the run, never read as off.
  const without = (settings: Record<string, unknown>, setting: string): Record<string, unknown> =>
    Object.fromEntries(Object.entries(settings).filter(([key]) => key !== setting));
  const badSettings: readonly (readonly [string, unknown, RegExp])[] = [
    ["no settings block", { layout: [] }, /holds no settings block/],
    [
      "a settings block that is not an object",
      { settings: [] },
      /expected the settings block of the Vial export to be a JSON object, got array/,
    ],
    ["no Permissive Hold", exportWith(without(allOn, "22")), /no Permissive Hold \(Vial setting 22\)/],
    ["no Hold On Other Key Press", exportWith(without(allOn, "23")), /no Hold On Other Key Press \(Vial setting 23\)/],
    ["no Retro Tapping", exportWith(without(allOn, "24")), /no Retro Tapping \(Vial setting 24\)/],
    ["no Chordal Hold", exportWith(without(allOn, "26")), /no Chordal Hold \(Vial setting 26\)/],
    ["no Flow Tap", exportWith(without(allOn, "27")), /no Flow Tap \(Vial setting 27\)/],
    ["a Flow Tap term that is text", exportWith({ ...allOn, "27": "0" }), /Vial setting 27\) is "0"/],
    ["a negative Flow Tap term", exportWith({ ...allOn, "27": -1 }), /Vial setting 27\) is -1/],
    ["a switch that is not 0 or 1", exportWith({ ...allOn, "22": 2 }), /Vial setting 22\) is 2, not 0 or 1/],
    ["a Hold On Other Key Press that is not 0 or 1", exportWith({ ...allOn, "23": 2 }), /Vial setting 23\) is 2, not 0 or 1/],
    ["a Retro Tapping that is not 0 or 1", exportWith({ ...allOn, "24": 2 }), /Vial setting 24\) is 2, not 0 or 1/],
  ];
  for (const [what, exported, message] of badSettings) {
    assert.throws(() => tapHoldSettings(exported), message, `${what} stops the run`);
  }

  // The reader names each quoted include, in file order, so a caller can read
  // the file. A system include names a file of ZMK or Zephyr, which no
  // keyboard repository holds.
  assert.deepEqual(
    readDevicetree(
      '#include <behaviors.dtsi>\n#include "homerow-mods.dtsi"\n#include<c.h>\n#  include  "sub/x.dtsi"  \n/ { };',
    ).includes,
    ["homerow-mods.dtsi", "sub/x.dtsi"],
    "each quoted include, and no system include",
  );
  assert.throws(
    () => readDevicetree("/ { };\n#include HOME_ROW_MODS\n"),
    /devicetree line 2: the reader cannot read #include HOME_ROW_MODS/,
    "an include that names no file stops the read",
  );

  // The hand of each position comes from the Vial matrix cell of the
  // position. Each thumb key is a side of its own, because a home row key of
  // either hand takes every thumb as a trigger. The encoder pushes belong to
  // their hands.
  const sideCounts = (sides: readonly Side[]): number[] =>
    [LEFT_SIDE, RIGHT_SIDE, THUMB_SIDE].map((side) => sides.filter((s) => s === side).length);
  assert.deepEqual(sideCounts(SOFLE_SIDES), [25, 25, 10], "the Sofle has 25 keys on each hand and 10 thumbs");
  assert.deepEqual([SOFLE_SIDES[42], SOFLE_SIDES[43]], [LEFT_SIDE, RIGHT_SIDE], "each encoder push is on its hand");
  assert.deepEqual(SOFLE_SIDES.slice(50), Array(10).fill(THUMB_SIDE), "positions 50 to 59 are the Sofle thumbs");
  assert.deepEqual(
    SOFLE_SIDES.slice(24, 36),
    [...Array(6).fill(LEFT_SIDE), ...Array(6).fill(RIGHT_SIDE)],
    "the Sofle home row splits in the middle",
  );
  assert.deepEqual(sideCounts(CORNE_SIDES), [18, 18, 6], "the Corne has 18 keys on each hand and 6 thumbs");
  assert.deepEqual(CORNE_SIDES.slice(36), Array(6).fill(THUMB_SIDE), "positions 36 to 41 are the Corne thumbs");
  assert.deepEqual(
    CORNE_SIDES.slice(12, 24),
    [...Array(6).fill(LEFT_SIDE), ...Array(6).fill(RIGHT_SIDE)],
    "the Corne home row splits in the middle",
  );

  // The labels of the home row mods come from the translations of the QMK
  // mod-taps, so a new mod-tap node cannot go unchecked.
  assert.deepEqual(HOME_ROW_LABELS, ["hml", "hmr", "hsl", "hsr"], "each mod-tap maps to hml, hmr, hsl, or hsr");

  // One node has one flavor, so the mod-taps of a node must all get Permissive
  // Hold on the wired Sofle, or all not get it. Else no flavor agrees.
  const oneRule = (kinds: readonly string[]): boolean => {
    const gets = kinds.filter((kind) => WIRED_PERMISSIVE_HOLD_MOD_TAPS.includes(kind));
    return gets.length === 0 || gets.length === kinds.length;
  };
  for (const label of HOME_ROW_LABELS) {
    assert.ok(oneRule(modTapKinds(label)), `the mod-taps of ${label} all get Permissive Hold, or none does: ${modTapKinds(label).join(", ")}`);
  }
  assert.deepEqual(
    HOME_ROW_LABELS.map((label) => [label, wiredPermissiveHold(label)]),
    [["hml", false], ["hmr", false], ["hsl", true], ["hsr", true]],
    "only the Shift nodes get Permissive Hold",
  );
  // MUTATION: a node that holds Shift and Control breaks the rule above.
  const mixedKinds = modTapKinds("hml", { "LCTL_T(KC_A)": "hml LCTRL A", "LSFT_T(KC_F)": "hml LEFT_SHIFT F", KC_A: "kp A" });
  assert.deepEqual(mixedKinds, ["LCTL_T", "LSFT_T"], "the kinds of a node that holds Shift and Control");
  assert.equal(oneRule(mixedKinds), false, "a node that holds Shift and Control has no one rule");

  // The reader of the home row mods: a keymap that includes a file of nodes,
  // as both wireless keyboards do.
  const holdTap = (label: string, body: string): string =>
    `        ${label}: ${label}_node {\n` +
    '            compatible = "zmk,behavior-hold-tap";\n' +
    "            #binding-cells = <2>;\n" +
    "            bindings = <&kp>, <&kp>;\n" +
    `${body}\n` +
    "        };\n";
  // The nodes that agree with every setting on: Control, Alt, and GUI get no
  // Permissive Hold on the wired Sofle, so `hml` and `hmr` are tap-preferred.
  // Shift gets it, so `hsl` and `hsr` are balanced.
  const goodLeft =
    '            flavor = "tap-preferred";\n' +
    "            quick-tap-ms = <180>;\n" +
    "            hold-trigger-key-positions = <RIGHT_HAND THUMBS>;\n" +
    "            hold-trigger-on-release;";
  const goodRight = goodLeft.replace("RIGHT_HAND", "LEFT_HAND");
  const goodLeftShift = goodLeft.replace('"tap-preferred"', '"balanced"');
  const goodRightShift = goodRight.replace('"tap-preferred"', '"balanced"');
  const shiftNodes = holdTap("hsl", goodLeftShift) + holdTap("hsr", goodRightShift);
  const nodesFile = (left = goodLeft, right = goodRight, extra = ""): string =>
    "#define LEFT_HAND 0 1 2\n#define RIGHT_HAND 3 4 5\n#define THUMBS 6 7\n" +
    `/ {\n    behaviors {\n${holdTap("hml", left)}${holdTap("hmr", right)}${shiftNodes}    };\n};\n${extra}`;
  const keymapFile = (include = '#include "nodes.dtsi"', body = ""): string =>
    `#include <behaviors.dtsi>\n${include}\n/ {\n    keymap {\n        compatible = "zmk,keymap";\n    };\n${body}};\n`;
  const fakeRead =
    (files: Readonly<Record<string, string>>) =>
    (path: string): string => {
      const text = files[path];
      if (text === undefined) throw new Error(`ENOENT: no such file, open '${path}'`);
      return text;
    };
  const KEYMAP_FIXTURE = "/kb/config/board.keymap";
  const NODES_FIXTURE = "/kb/config/nodes.dtsi";
  const readNodes = (files: Readonly<Record<string, string>>): HomeRowNode[] =>
    homeRowNodes(KEYMAP_FIXTURE, fakeRead(files));

  const [left, right, leftShift, rightShift] = readNodes({ [KEYMAP_FIXTURE]: keymapFile(), [NODES_FIXTURE]: nodesFile() });
  assert.deepEqual(
    left,
    {
      label: "hml",
      where: `${NODES_FIXTURE} line 6`,
      flavor: "tap-preferred",
      idle: [],
      triggers: [3, 4, 5, 6, 7],
      onRelease: true,
      retroTap: false,
    },
    "the left node, with each #define of its file spread into positions",
  );
  assert.deepEqual(
    [leftShift.label, leftShift.where, leftShift.flavor, leftShift.triggers],
    ["hsl", `${NODES_FIXTURE} line 24`, "balanced", [3, 4, 5, 6, 7]],
    "the Shift node of the left hand",
  );
  assert.deepEqual(
    [rightShift.label, rightShift.where, rightShift.flavor, rightShift.triggers],
    ["hsr", `${NODES_FIXTURE} line 33`, "balanced", [0, 1, 2, 6, 7]],
    "the Shift node of the right hand",
  );
  assert.deepEqual([right.label, right.where, right.triggers], ["hmr", `${NODES_FIXTURE} line 15`, [0, 1, 2, 6, 7]], "the right node");

  const [retroLeft] = readNodes({
    [KEYMAP_FIXTURE]: keymapFile(),
    [NODES_FIXTURE]: nodesFile(`${goodLeft}\n            retro-tap;`),
  });
  assert.equal(retroLeft.retroTap, true, "a node with retro-tap");
  assert.equal(left.retroTap, false, "a node without retro-tap");

  const plainLeft = '            flavor = "tap-preferred";\n            quick-tap-ms = <180>;\n            global-quick-tap;';
  const [oldLeft] = readNodes({ [KEYMAP_FIXTURE]: keymapFile(), [NODES_FIXTURE]: nodesFile(plainLeft) });
  assert.deepEqual(
    [oldLeft.flavor, oldLeft.idle, oldLeft.triggers, oldLeft.onRelease],
    ["tap-preferred", ["global-quick-tap"], undefined, false],
    "a node of the old kind: tap-preferred, an idle rule, and no trigger positions",
  );
  const [noFlavor] = readNodes({
    [KEYMAP_FIXTURE]: keymapFile(),
    [NODES_FIXTURE]: nodesFile("            require-prior-idle-ms = <150>;"),
  });
  assert.deepEqual(
    [noFlavor.flavor, noFlavor.idle],
    ["hold-preferred", ["require-prior-idle-ms"]],
    "a node with no flavor has the default of ZMK, and require-prior-idle-ms is an idle rule",
  );

  // The nodes can stand in the keymap itself, and an include can include
  // another file.
  const inlineKeymap =
    "#define LEFT_HAND 0 1 2\n#define RIGHT_HAND 3 4 5\n#define THUMBS 6 7\n" +
    `/ {\n    behaviors {\n${holdTap("hml", goodLeft)}${holdTap("hmr", goodRight)}${shiftNodes}    };\n` +
    '    keymap {\n        compatible = "zmk,keymap";\n    };\n};\n';
  assert.deepEqual(
    readNodes({ [KEYMAP_FIXTURE]: inlineKeymap }).map((node) => node.where),
    [`${KEYMAP_FIXTURE} line 6`, `${KEYMAP_FIXTURE} line 15`, `${KEYMAP_FIXTURE} line 24`, `${KEYMAP_FIXTURE} line 33`],
    "nodes in the keymap itself",
  );
  assert.deepEqual(
    readNodes({
      [KEYMAP_FIXTURE]: keymapFile('#include "outer.dtsi"'),
      "/kb/config/outer.dtsi": '#include "inner/nodes.dtsi"\n',
      "/kb/config/inner/nodes.dtsi": nodesFile(),
    }).map((node) => node.where),
    [6, 15, 24, 33].map((line) => `/kb/config/inner/nodes.dtsi line ${line}`),
    "an include of an include, beside the file that includes it",
  );

  // The keymap can hold the `#define` lines of the positions, and the file of
  // nodes can use them. The C preprocessor gives an included file each
  // `#define` that stands before the `#include` line. It gives none that
  // stands after the line.
  const DEFINE_LINES = "#define LEFT_HAND 0 1 2\n#define RIGHT_HAND 3 4 5\n#define THUMBS 6 7\n";
  const nodesWithoutDefines = nodesFile().replace(DEFINE_LINES, "");
  assert.notEqual(nodesWithoutDefines, nodesFile(), "the fixture file of nodes held the define lines");
  const keymapAround = (before: string, after: string): string =>
    `${before}#include "nodes.dtsi"\n${after}/ {\n    keymap {\n        compatible = "zmk,keymap";\n    };\n};\n`;
  assert.deepEqual(
    readNodes({ [KEYMAP_FIXTURE]: keymapAround(DEFINE_LINES, ""), [NODES_FIXTURE]: nodesWithoutDefines }).map(
      (node) => node.triggers,
    ),
    [[3, 4, 5, 6, 7], [0, 1, 2, 6, 7], [3, 4, 5, 6, 7], [0, 1, 2, 6, 7]],
    "the defines of the keymap give the positions of a node in the included file",
  );
  assert.deepEqual(
    readNodes({
      [KEYMAP_FIXTURE]: '#include "outer.dtsi"\n/ {\n    keymap {\n        compatible = "zmk,keymap";\n    };\n};\n',
      "/kb/config/outer.dtsi": keymapAround(DEFINE_LINES, ""),
      [NODES_FIXTURE]: nodesWithoutDefines,
    }).length,
    4,
    "a define that the chain gives before each include reaches the file at the end of the chain",
  );
  // MUTATION: a define that stands after the include line is not visible to the
  // included file, and cpp does not see it either.
  assert.throws(
    () => readNodes({ [KEYMAP_FIXTURE]: keymapAround("", DEFINE_LINES), [NODES_FIXTURE]: nodesWithoutDefines }),
    /the cell RIGHT_HAND is not a number, and no #define of its file gives it one/,
    "a define after the include line gives the included file no position",
  );
  // MUTATION: one name with two values along the chain stops the run.
  assert.throws(
    () =>
      readNodes({
        [KEYMAP_FIXTURE]: keymapAround(DEFINE_LINES, ""),
        [NODES_FIXTURE]: nodesFile().replace("#define THUMBS 6 7", "#define THUMBS 6 8"),
      }),
    /#define THUMBS has the value "6 7" before the #include of .*nodes\.dtsi in .*board\.keymap, and the value "6 8" in that file/,
    "an included file that gives a name a second value stops the run",
  );
  assert.equal(
    readNodes({
      [KEYMAP_FIXTURE]: keymapAround(DEFINE_LINES, ""),
      [NODES_FIXTURE]: nodesFile(),
    }).length,
    4,
    "an included file that gives a name the same value is no conflict",
  );
  assert.equal(
    readNodes({
      [KEYMAP_FIXTURE]: keymapAround("", "#define THUMBS 1 2\n"),
      [NODES_FIXTURE]: nodesFile(),
    }).length,
    4,
    "a define after the include line is no conflict, because the included file does not see it",
  );

  // MUTATION: each node that the script cannot read in full stops the run. A
  // node that nobody read is a comparison that nobody made.
  const badNodes: readonly (readonly [string, Readonly<Record<string, string>>, RegExp])[] = [
    ["a missing node", { [KEYMAP_FIXTURE]: keymapFile(), [NODES_FIXTURE]: nodesFile().replace(/hmr/g, "hmx") }, /no node carries the label hmr/],
    [
      "a label on two nodes",
      { [KEYMAP_FIXTURE]: keymapFile(), [NODES_FIXTURE]: nodesFile(goodLeft, goodRight, `/ {\n${holdTap("hml", goodLeft)}};\n`) },
      /the label hml stands on 2 nodes/,
    ],
    [
      "a block that changes a node from outside it",
      { [KEYMAP_FIXTURE]: keymapFile(), [NODES_FIXTURE]: nodesFile(goodLeft, goodRight, '&hml {\n    flavor = "tap-preferred";\n};\n') },
      /changes hml from outside its node/,
    ],
    [
      "a second root block at the path of a node, in the same file",
      {
        [KEYMAP_FIXTURE]: keymapFile(),
        [NODES_FIXTURE]: nodesFile(goodLeft, goodRight, '/ {\n    behaviors {\n        hml_node {\n            flavor = "tap-preferred";\n        };\n    };\n};\n'),
      },
      /\/kb\/config\/nodes\.dtsi line 44: another root block holds the home row mod hml node \/behaviors\/hml_node/,
    ],
    [
      "a second root block at the path of a node, in the keymap",
      {
        [KEYMAP_FIXTURE]: keymapFile(
          '#include "nodes.dtsi"',
          '};\n/ {\n    behaviors {\n        hml_node {\n            flavor = "tap-preferred";\n        };\n    };\n',
        ),
        [NODES_FIXTURE]: nodesFile(),
      },
      /\/kb\/config\/board\.keymap line 8: another root block holds the home row mod hml node \/behaviors\/hml_node/,
    ],
    [
      "an override of a label of a node that holds a node",
      {
        [KEYMAP_FIXTURE]: keymapFile(),
        [NODES_FIXTURE]: nodesFile(goodLeft, goodRight, '&beh {\n    hml_node {\n        flavor = "tap-preferred";\n    };\n};\n').replace(
          "    behaviors {",
          "    beh: behaviors {",
        ),
      },
      /\/kb\/config\/nodes\.dtsi line 44: an override of &beh changes a node that holds the home row mod hml/,
    ],
    [
      "a node inside an override block",
      {
        [KEYMAP_FIXTURE]: keymapFile(),
        [NODES_FIXTURE]: nodesFile().replace("/ {\n    behaviors {", "&other {\n    behaviors {"),
      },
      /\/kb\/config\/nodes\.dtsi line 4: the home row mod hml node is in the override &other/,
    ],
    [
      "a node that is not a hold-tap",
      {
        [KEYMAP_FIXTURE]: keymapFile(),
        // The first compatible of the file is the one of hml.
        [NODES_FIXTURE]: nodesFile().replace('"zmk,behavior-hold-tap"', '"zmk,behavior-mod-morph"'),
      },
      /hml: the node is not a zmk,behavior-hold-tap behavior/,
    ],
    [
      "a position that no #define gives",
      { [KEYMAP_FIXTURE]: keymapFile(), [NODES_FIXTURE]: nodesFile().replace("#define THUMBS 6 7\n", "") },
      /the cell THUMBS is not a number, and no #define of its file gives it one/,
    ],
    [
      "a #define that names itself",
      { [KEYMAP_FIXTURE]: keymapFile(), [NODES_FIXTURE]: nodesFile().replace("#define THUMBS 6 7", "#define THUMBS 6 MORE\n#define MORE THUMBS") },
      /#define THUMBS names itself: THUMBS, MORE, THUMBS/,
    ],
    ["a flavor that is not a string", { [KEYMAP_FIXTURE]: keymapFile(), [NODES_FIXTURE]: nodesFile(goodLeft.replace('"tap-preferred"', "<1>")) }, /hml: flavor is not one string/],
    ["an include that is missing", { [KEYMAP_FIXTURE]: keymapFile() }, /\/kb\/config\/nodes\.dtsi: ENOENT/],
  ];
  for (const [what, files, message] of badNodes) {
    assert.throws(() => readNodes(files), message, `${what} stops the run`);
  }

  // The comparison. The fixture is a Corne base layer with the home row mods
  // where the Corne has them, and nodes that agree with every setting on.
  const corneBase = (): string[] => {
    const layer = Array<string>(SHARED_PER_LAYER).fill("kp X");
    ["hml LCTRL A", "hml LEFT_ALT S", "hml LEFT_GUI D", "hsl LEFT_SHIFT F"].forEach((b, i) => (layer[13 + i] = b));
    ["hsr RIGHT_SHIFT J", "hmr RIGHT_GUI K", "hmr LEFT_ALT L", "hmr RCTRL SEMI"].forEach((b, i) => (layer[19 + i] = b));
    return layer;
  };
  const triggersFor = (own: Side): number[] =>
    CORNE_SIDES.flatMap((side, position) => (side === own ? [] : [position]));
  // The flavor of each node that agrees with every setting on. The wired Sofle
  // gives Permissive Hold to its Shift mod-taps only.
  const FLAVOR_WITH_ALL_ON: Readonly<Record<string, string>> = {
    hml: "tap-preferred",
    hsl: "balanced",
    hsr: "balanced",
    hmr: "tap-preferred",
  };
  const nodeFor = (label: string, own: Side, change: Partial<HomeRowNode> = {}): HomeRowNode => ({
    label,
    where: `fixture ${label}`,
    flavor: FLAVOR_WITH_ALL_ON[label],
    idle: [],
    triggers: triggersFor(own),
    onRelease: true,
    retroTap: false,
    ...change,
  });
  const ON: TapHoldSettings = {
    permissiveHold: true,
    holdOnOtherKeyPress: false,
    retroTapping: false,
    chordalHold: true,
    flowTapMs: 0,
  };
  // `left` changes hml, `right` changes hmr, and `shift` changes hsl and hsr.
  // `shiftOnly` says whether the wired keymap defines PERMISSIVE_HOLD_SHIFT_ONLY.
  const differencesOf = (
    left: Partial<HomeRowNode> = {},
    settings: TapHoldSettings = ON,
    layer: readonly string[] = corneBase(),
    right: Partial<HomeRowNode> = {},
    shift: Partial<HomeRowNode> = {},
    shiftOnly = true,
  ): string[] =>
    homeRowDifferences(
      CORNE,
      [
        nodeFor("hml", LEFT_SIDE, left),
        nodeFor("hsl", LEFT_SIDE, shift),
        nodeFor("hsr", RIGHT_SIDE, shift),
        nodeFor("hmr", RIGHT_SIDE, right),
      ],
      { DEF: layer, NAV: blankLayer() },
      settings,
      CORNE_SIDES,
      POSITION_NAMES,
      shiftOnly,
    ).map((d) => `${d.keyboard} ${d.label}: ${d.text}`);

  assert.deepEqual(differencesOf(), [], "nodes that agree with every setting");

  // The flag of the wired firmware (issue Lock-Free-Labs/keyboards#35). With
  // PERMISSIVE_HOLD_SHIFT_ONLY, only the Shift nodes get Permissive Hold. With
  // no flag, the wired Sofle gives Permissive Hold to each key, so each node
  // needs balanced.
  const allBalanced: Partial<HomeRowNode> = { flavor: "balanced" };
  assert.deepEqual(
    differencesOf(allBalanced, ON, corneBase(), allBalanced, allBalanced, true).map((d) => d.split(":")[0]),
    ["Corne hml", "Corne hmr"],
    "the flag, and each node balanced: Control, Alt, and GUI differ",
  );
  assert.deepEqual(
    differencesOf(allBalanced, ON, corneBase(), allBalanced, allBalanced, false),
    [],
    "no flag, and each node balanced: each node agrees",
  );
  assert.deepEqual(
    differencesOf({}, ON, corneBase(), {}, {}, false),
    ["hml", "hmr"].map(
      (label) =>
        `Corne ${label}: has the flavor "tap-preferred", but Permissive Hold (Vial setting 22) is on and ` +
        'Hold On Other Key Press (Vial setting 23) is off, which needs "balanced"',
    ),
    "no flag, and a tap-preferred node: the wired Sofle gives Permissive Hold to each key",
  );
  assert.deepEqual(
    differencesOf(allBalanced, { ...ON, permissiveHold: false }, corneBase(), allBalanced, allBalanced, true).map(
      (d) => d.split(":")[0],
    ),
    ["Corne hml", "Corne hsl", "Corne hsr", "Corne hmr"],
    "Permissive Hold off, with the flag: each node needs tap-preferred",
  );

  // The reader of the flag asks the C preprocessor, so a define in a comment
  // or under `#if 0` does not count, and a missing file stops the run.
  const flagDir = mkdtempSync(join(tmpdir(), `keymap-parity-flag-${process.pid}-`));
  try {
    const configWith = (name: string, text: string): string => {
      const path = join(flagDir, name);
      writeFileSync(path, text);
      return path;
    };
    const flagCases: readonly (readonly [string, string, boolean])[] = [
      ["the define", `#pragma once\n#define ${SHIFT_ONLY_FLAG}\n`, true],
      ["no define", "#pragma once\n#define OTHER_FLAG\n", false],
      ["a define in a comment", `#pragma once\n// #define ${SHIFT_ONLY_FLAG}\n`, false],
      ["a define under #if 0", `#pragma once\n#if 0\n#define ${SHIFT_ONLY_FLAG}\n#endif\n`, false],
      ["a define that a later #undef removes", `#define ${SHIFT_ONLY_FLAG}\n#undef ${SHIFT_ONLY_FLAG}\n`, false],
      ["a longer name that starts with the flag", `#define ${SHIFT_ONLY_FLAG}_NOT\n`, false],
    ];
    flagCases.forEach(([what, text, wanted], index) => {
      const path = configWith(`config-${index}.h`, text);
      assert.equal(definesMacro(preprocessorDefines(path), SHIFT_ONLY_FLAG), wanted, `the reader of the flag: ${what}`);
    });
    assert.throws(
      () => preprocessorDefines(join(flagDir, "missing.h")),
      /missing\.h does not exist, so nobody knows whether PERMISSIVE_HOLD_SHIFT_ONLY is defined/,
      "a missing config.h stops the run",
    );
  } finally {
    rmSync(flagDir, { recursive: true, force: true });
  }
  const oldKind: Partial<HomeRowNode> = { flavor: "tap-preferred", triggers: undefined, onRelease: false };
  assert.deepEqual(
    differencesOf(oldKind, { ...ON, permissiveHold: false, chordalHold: false }, corneBase(), oldKind, oldKind),
    [],
    "nodes of the old kind agree with the settings of the old wired Sofle",
  );
  const idleRule: Partial<HomeRowNode> = { idle: ["require-prior-idle-ms"] };
  assert.deepEqual(
    differencesOf(idleRule, { ...ON, flowTapMs: 150 }, corneBase(), idleRule, idleRule),
    [],
    "an idle rule agrees with a Flow Tap term",
  );

  // MUTATION: one fixture for each way to break each rule. Each one must name
  // the node and what to change.
  const broken: readonly (readonly [string, Partial<HomeRowNode>, TapHoldSettings, RegExp])[] = [
    // Lock-Free-Labs/keyboards#10: Flow Tap and the idle rule.
    ["global-quick-tap with no Flow Tap", { idle: ["global-quick-tap"] }, ON, /^Corne hml: holds global-quick-tap, but Flow Tap \(Vial setting 27\) is 0/],
    ["require-prior-idle-ms with no Flow Tap", { idle: ["require-prior-idle-ms"] }, ON, /^Corne hml: holds require-prior-idle-ms, but Flow Tap \(Vial setting 27\) is 0/],
    ["no idle rule with a Flow Tap term", {}, { ...ON, flowTapMs: 150 }, /^Corne hml: has no idle rule, but Flow Tap \(Vial setting 27\) is 150 ms/],
    // Lock-Free-Labs/keyboards#11: Permissive Hold and the flavor. The wired Sofle
    // gives Permissive Hold to its Shift mod-taps only, so hml needs
    // tap-preferred also with Permissive Hold on.
    [
      "the balanced flavor on Control, Alt, and GUI with Permissive Hold on",
      { flavor: "balanced" },
      ON,
      /^Corne hml: has the flavor "balanced", but the wired Sofle defines PERMISSIVE_HOLD_SHIFT_ONLY, so it gives Permissive Hold \(Vial setting 22\) to its Shift mod-taps only, and Hold On Other Key Press \(Vial setting 23\) is off, which needs "tap-preferred"$/,
    ],
    [
      "the balanced flavor with Permissive Hold and Hold On Other Key Press off",
      { flavor: "balanced" },
      { ...ON, permissiveHold: false },
      /^Corne hml: has the flavor "balanced", but Permissive Hold \(Vial setting 22\) and Hold On Other Key Press \(Vial setting 23\) are off, which needs "tap-preferred"$/,
    ],
    // Retro Tapping and the retro-tap property.
    ["no retro-tap with Retro Tapping on", {}, { ...ON, retroTapping: true }, /^Corne hml: has no retro-tap, but Retro Tapping \(Vial setting 24\) is on$/],
    ["retro-tap with Retro Tapping off", { retroTap: true }, ON, /^Corne hml: has retro-tap, but Retro Tapping \(Vial setting 24\) is off$/],
    // Lock-Free-Labs/keyboards#11: Chordal Hold and the trigger positions.
    ["no trigger list with Chordal Hold on", { triggers: undefined }, ON, /^Corne hml: has no hold-trigger-key-positions, but Chordal Hold \(Vial setting 26\) is on/],
    ["no hold-trigger-on-release with Chordal Hold on", { onRelease: false }, ON, /^Corne hml: has no hold-trigger-on-release, but Chordal Hold \(Vial setting 26\) is on/],
    ["a trigger list with Chordal Hold off", { onRelease: false }, { ...ON, chordalHold: false }, /^Corne hml: has hold-trigger-key-positions, but Chordal Hold \(Vial setting 26\) is off/],
    ["hold-trigger-on-release with Chordal Hold off", { triggers: undefined }, { ...ON, chordalHold: false }, /^Corne hml: has hold-trigger-on-release, but Chordal Hold \(Vial setting 26\) is off/],
    ["a trigger of the same hand", { triggers: [...triggersFor(LEFT_SIDE), 14] }, ON, /^Corne hml: hold-trigger-key-positions holds 1 position\(s\) of its own hand: home S$/],
    ["a missing trigger of the other hand", { triggers: triggersFor(LEFT_SIDE).filter((p) => p !== 30) }, ON, /^Corne hml: hold-trigger-key-positions lacks 1 position\(s\) of the other hand and the thumbs: low N$/],
    ["a missing thumb", { triggers: triggersFor(LEFT_SIDE).filter((p) => p !== 40) }, ON, /^Corne hml: hold-trigger-key-positions lacks 1 position\(s\) of the other hand and the thumbs: thumb R2$/],
    ["a position past the last one", { triggers: [...triggersFor(LEFT_SIDE), 42] }, ON, /^Corne hml: hold-trigger-key-positions holds 42, past the last position 41$/],
  ];
  for (const [what, change, settings, message] of broken) {
    // hmr stays the same, so a change of the settings can make it differ too.
    // Each fixture breaks hml, so only the lines of hml count.
    const found = differencesOf(change, settings).filter((d) => d.startsWith("Corne hml"));
    assert.equal(found.length, 1, `${what}: one difference, got ${inspect(found)}`);
    assert.match(found[0], message, `${what}: the difference names the node and the rule`);
  }

  // MUTATION: the Shift nodes keep Permissive Hold, so they need balanced.
  assert.deepEqual(
    differencesOf({}, ON, corneBase(), {}, { flavor: "tap-preferred" }),
    ["hsl", "hsr"].map(
      (label) =>
        `Corne ${label}: has the flavor "tap-preferred", but Permissive Hold (Vial setting 22) is on and ` +
        'Hold On Other Key Press (Vial setting 23) is off, which needs "balanced"',
    ),
    "a Shift node with no balanced flavor while Permissive Hold is on",
  );

  // The flavor follows the switches in one order: hold-preferred when Hold On
  // Other Key Press is on, else balanced when Permissive Hold is on and the
  // node is a Shift node, else tap-preferred. Each flavor must equal it, so
  // ZMK default of a node with no flavor (hold-preferred) and
  // tap-unless-interrupted differ where they do not.
  const flavorLines = (label: string, flavor: string, permissiveHold: boolean, holdOnOtherKeyPress: boolean): string[] => {
    const settings = { ...ON, permissiveHold, holdOnOtherKeyPress };
    const lines = label === "hml" ? differencesOf({ flavor }, settings) : differencesOf({}, settings, corneBase(), {}, { flavor });
    return lines.filter((d) => d.startsWith(`Corne ${label}`) && d.includes("has the flavor"));
  };
  const flavorTable: readonly (readonly [string, string, boolean, boolean, string, boolean])[] = [
    // [what, node, 22, 23, node flavor, differs]
    ["Hold On Other Key Press on: balanced", "hsl", true, true, "balanced", true],
    ["Hold On Other Key Press on: hold-preferred", "hsl", true, true, "hold-preferred", false],
    ["Hold On Other Key Press on, Permissive Hold off: hold-preferred", "hsl", false, true, "hold-preferred", false],
    ["Hold On Other Key Press on, Permissive Hold off: balanced", "hsl", false, true, "balanced", true],
    ["both off: balanced", "hsl", false, false, "balanced", true],
    ["both off: hold-preferred", "hsl", false, false, "hold-preferred", true],
    ["both off: tap-unless-interrupted", "hsl", false, false, "tap-unless-interrupted", true],
    ["both off: tap-preferred", "hsl", false, false, "tap-preferred", false],
    ["Permissive Hold on: balanced", "hsl", true, false, "balanced", false],
    ["Permissive Hold on: hold-preferred", "hsl", true, false, "hold-preferred", true],
    ["Permissive Hold on: tap-unless-interrupted", "hsl", true, false, "tap-unless-interrupted", true],
    ["Permissive Hold on: tap-preferred", "hsl", true, false, "tap-preferred", true],
    // Control, Alt, and GUI get no Permissive Hold on the wired Sofle.
    ["Hold On Other Key Press on: hold-preferred on Control, Alt, and GUI", "hml", true, true, "hold-preferred", false],
    ["Hold On Other Key Press on: tap-preferred on Control, Alt, and GUI", "hml", true, true, "tap-preferred", true],
    ["both off: tap-preferred on Control, Alt, and GUI", "hml", false, false, "tap-preferred", false],
    ["both off: balanced on Control, Alt, and GUI", "hml", false, false, "balanced", true],
    ["Permissive Hold on: balanced on Control, Alt, and GUI", "hml", true, false, "balanced", true],
    ["Permissive Hold on: hold-preferred on Control, Alt, and GUI", "hml", true, false, "hold-preferred", true],
    ["Permissive Hold on: tap-unless-interrupted on Control, Alt, and GUI", "hml", true, false, "tap-unless-interrupted", true],
    ["Permissive Hold on: tap-preferred on Control, Alt, and GUI", "hml", true, false, "tap-preferred", false],
  ];
  for (const [what, label, permissive, holdOnOther, flavor, differs] of flavorTable) {
    assert.equal(flavorLines(label, flavor, permissive, holdOnOther).length, differs ? 1 : 0, what);
  }
  assert.match(
    flavorLines("hml", "balanced", false, true)[0],
    /^Corne hml: has the flavor "balanced", but Hold On Other Key Press \(Vial setting 23\) is on, which needs "hold-preferred"$/,
    "the message of Hold On Other Key Press on",
  );
  assert.match(
    flavorLines("hsl", "tap-preferred", true, false)[0],
    /^Corne hsl: has the flavor "tap-preferred", but Permissive Hold \(Vial setting 22\) is on and Hold On Other Key Press \(Vial setting 23\) is off, which needs "balanced"$/,
    "the message of Permissive Hold on alone, on a Shift node",
  );
  assert.match(
    flavorLines("hml", "balanced", true, false)[0],
    /^Corne hml: has the flavor "balanced", but the wired Sofle defines PERMISSIVE_HOLD_SHIFT_ONLY, so it gives Permissive Hold \(Vial setting 22\) to its Shift mod-taps only, and Hold On Other Key Press \(Vial setting 23\) is off, which needs "tap-preferred"$/,
    "the message of Permissive Hold on alone, on Control, Alt, and GUI",
  );
  assert.deepEqual(
    differencesOf({ retroTap: true }, { ...ON, retroTapping: true }, corneBase(), { retroTap: true }, { retroTap: true }),
    [],
    "a node with retro-tap agrees with Retro Tapping on",
  );

  // MUTATION: a node that binds keys of both hands has no own hand, so its
  // trigger list cannot be right. A node that no key binds has no hand either.
  const bothHands = corneBase();
  bothHands[19] = "hml RIGHT_SHIFT J";
  assert.deepEqual(
    differencesOf({}, ON, bothHands).filter((d) => d.startsWith("Corne hml")),
    ["Corne hml: binds keys of more than one hand or a thumb: home A, home S, home D, home J — each hand needs its own node"],
    "a node on both hands",
  );
  const unbound = corneBase().map((b) => (b.startsWith("hml ") ? "kp X" : b));
  assert.deepEqual(
    differencesOf({}, ON, unbound),
    ["Corne hml: no key of the keymap binds &hml, so nobody knows its hand"],
    "a node that no key binds",
  );

  // The paths of the fake files of the home row mod checks.
  const CORNE_KEYMAP_FIXTURE = "/c/config/corne.keymap";
  const CORNE_NODES_FIXTURE = "/c/config/nodes.dtsi";
  const SOFLE_KEYMAP_FIXTURE = "/s/config/sofle.keymap";
  const SOFLE_NODES_FIXTURE = "/s/config/nodes.dtsi";
  const WIRED_JSON_FIXTURE = "/w/keyboard.json";
  const WIRED_CONFIG_FIXTURE = "/w/config.h";
  // Both keyboards together: the export gives the settings, and each keymap
  // gives its nodes. The Sofle fixture holds the trigger lists of the Corne,
  // which are wrong on the Sofle. So only the Sofle differs, and a check that
  // used the sides of one keyboard for the other would fail here.
  const listOf = (sides: readonly Side[], wanted: Side): string =>
    sides.flatMap((side, position) => (side === wanted ? [String(position)] : [])).join(" ");
  const corneNodes =
    `#define LEFT_HAND ${listOf(CORNE_SIDES, LEFT_SIDE)}\n#define RIGHT_HAND ${listOf(CORNE_SIDES, RIGHT_SIDE)}\n` +
    `#define THUMBS ${listOf(CORNE_SIDES, THUMB_SIDE)}\n` +
    `/ {\n    behaviors {\n${holdTap("hml", goodLeft)}${holdTap("hmr", goodRight)}${shiftNodes}    };\n};\n`;
  const sofleBase = Array<string>(SOFLE_KEYS).fill("kp X");
  // The keymap argument of each keyboard, and the four fake files of both.
  const corneKeyboard = () => ({ path: CORNE_KEYMAP_FIXTURE, layers: { DEF: corneBase() } });
  const sofleKeyboard = () => ({ path: SOFLE_KEYMAP_FIXTURE, layers: { DEF: sofleBase } });
  const bothKeyboardFiles = (): Record<string, string> => ({
    [CORNE_KEYMAP_FIXTURE]: keymapFile(),
    [CORNE_NODES_FIXTURE]: corneNodes,
    [SOFLE_KEYMAP_FIXTURE]: keymapFile(),
    [SOFLE_NODES_FIXTURE]: corneNodes,
  });
  ["hml LCTRL A", "hml LEFT_ALT S", "hml LEFT_GUI D", "hsl LEFT_SHIFT F"].forEach((b, i) => (sofleBase[25 + i] = b));
  ["hsr RIGHT_SHIFT J", "hmr RIGHT_GUI K", "hmr LEFT_ALT L", "hmr RCTRL SEMI"].forEach((b, i) => (sofleBase[31 + i] = b));
  // The hand of each wired key, as the firmware source gives it. Each key has
  // the hand that its side needs: `*` for a thumb, else `L` or `R`.
  const handFor = (side: Side): string => (side === THUMB_SIDE ? "*" : side === LEFT_SIDE ? "L" : "R");
  const goodKeys = (): Record<string, unknown>[] =>
    SOFLE_MATRIX_ORDER.map(([row, column], i) => ({ matrix: [row, column], x: i, y: 0, hand: handFor(SOFLE_SIDES[i]) }));
  const keyboardJsonOf = (keys: unknown, name = "LAYOUT"): unknown => ({ layouts: { [name]: { layout: keys } } });
  const withHand = (position: number, hand: unknown): unknown => {
    const keys = goodKeys();
    if (hand === undefined) delete keys[position].hand;
    else keys[position].hand = hand;
    return keyboardJsonOf(keys);
  };
  const wiredFirmware: WiredFirmware = {
    path: WIRED_JSON_FIXTURE,
    json: keyboardJsonOf(goodKeys()),
    configPath: WIRED_CONFIG_FIXTURE,
    permissiveHoldShiftOnly: true,
  };
  const both = checkHomeRowMods(
    exportWith(allOn),
    corneKeyboard(),
    sofleKeyboard(),
    fakeRead(bothKeyboardFiles()),
    wiredFirmware,
  );
  assert.deepEqual(both.settings, ON, "the settings of the export");
  assert.deepEqual(
    both.nodes.map(([keyboard, nodes]) => [keyboard, nodes.map((node) => node.label)]),
    [[CORNE, ["hml", "hmr", "hsl", "hsr"]], [SOFLE, ["hml", "hmr", "hsl", "hsr"]]],
    "the nodes of each keyboard",
  );
  assert.deepEqual(
    both.differences.map((d) => `${d.keyboard} ${d.label}: ${d.text.split(":")[0]}`),
    [
      "Sofle hml: hold-trigger-key-positions holds 6 position(s) of its own hand",
      "Sofle hml: hold-trigger-key-positions lacks 17 position(s) of the other hand and the thumbs",
      "Sofle hmr: hold-trigger-key-positions lacks 11 position(s) of the other hand and the thumbs",
      "Sofle hsl: hold-trigger-key-positions holds 6 position(s) of its own hand",
      "Sofle hsl: hold-trigger-key-positions lacks 17 position(s) of the other hand and the thumbs",
      "Sofle hsr: hold-trigger-key-positions lacks 11 position(s) of the other hand and the thumbs",
    ],
    "the Corne lists agree on the Corne and differ on the Sofle",
  );
  const noFlag = checkHomeRowMods(
    exportWith(allOn),
    corneKeyboard(),
    sofleKeyboard(),
    fakeRead(bothKeyboardFiles()),
    { ...wiredFirmware, permissiveHoldShiftOnly: false },
  );
  assert.deepEqual(
    noFlag.differences
      .filter((d) => d.text.includes('which needs "balanced"'))
      .map((d) => `${d.keyboard} ${d.label}`),
    [`${CORNE} hml`, `${CORNE} hmr`, `${SOFLE} hml`, `${SOFLE} hmr`],
    "with no Shift-only flag, each tap-preferred node needs balanced on both keyboards",
  );
  assert.throws(
    () =>
      checkHomeRowMods(
        exportWith(allOn),
        corneKeyboard(),
        sofleKeyboard(),
        fakeRead({ [CORNE_KEYMAP_FIXTURE]: keymapFile(), [CORNE_NODES_FIXTURE]: corneNodes }),
        wiredFirmware,
      ),
    /the wireless Sofle home row mods: \/s\/config\/sofle\.keymap: ENOENT/,
    "a keymap that cannot be read stops the run, and the message names the keyboard",
  );

  // The wired Sofle firmware. With Chordal Hold on, QMK reads the hand of each
  // key from `keyboard.json`. Each thumb must be `*`, because a thumb is a
  // trigger of both hands on the wireless keyboards.
  const WIRED = `wired ${SOFLE}`;
  const wiredLines = (json: unknown, settings: TapHoldSettings = ON): string[] =>
    wiredHandDifferences(wiredHands(json), settings).map((d) => `${d.keyboard} ${d.label}: ${d.text}`);
  const hands = wiredHands(keyboardJsonOf(goodKeys()));
  assert.equal(hands.length, SOFLE_KEYS, "one hand for each Sofle position");
  assert.deepEqual(
    [hands.filter((h) => h === "*").length, hands.filter((h) => h === "L").length, hands.filter((h) => h === "R").length],
    [10, 25, 25],
    "10 thumbs, and 25 keys on each hand",
  );
  assert.deepEqual(hands.slice(50), Array(10).fill("*"), "positions 50 to 59 are the thumbs");
  assert.deepEqual([hands[42], hands[43]], ["L", "R"], "each encoder push is on its hand");
  const reversed = goodKeys().reverse();
  assert.deepEqual(
    wiredHands(keyboardJsonOf(reversed)),
    hands,
    "the hand follows the matrix cell of the key, not the order of the file",
  );
  assert.equal(wiredHands(withHand(10, undefined))[10], undefined, "a key with no hand reads as no hand");
  assert.deepEqual(
    wiredHands({ layouts: { LAYOUT: { layout: goodKeys() }, OTHER: { layout: [] } } }),
    hands,
    "only the first layout counts",
  );

  // MUTATION: one fixture for each form of a file that the reader cannot use.
  const keysWith = (change: (keys: Record<string, unknown>[]) => unknown): unknown => {
    const keys = goodKeys();
    return keyboardJsonOf(change(keys) ?? keys);
  };
  const badFirmware: readonly (readonly [string, unknown, RegExp])[] = [
    ["a list", [], /expected keyboard\.json of the wired Sofle to be a JSON object, got array/],
    ["null", null, /to be a JSON object, got null/],
    ["no layouts", {}, /holds no layouts, so nobody knows the hand of a key/],
    ["layouts that are a list", { layouts: [] }, /expected layouts to be a JSON object, got array/],
    ["layouts with no layout", { layouts: {} }, /layouts holds no layout/],
    ["a first layout that is a list", { layouts: { LAYOUT: [] } }, /expected the layout LAYOUT to be a JSON object, got array/],
    ["a first layout with no layout list", { layouts: { LAYOUT: {} } }, /the layout LAYOUT holds no layout list/],
    ["a layout list that is text", keyboardJsonOf("x"), /the layout LAYOUT holds no layout list/],
    ["a first layout that is wrong, and a good second one", { layouts: { BAD: { layout: [] }, LAYOUT: { layout: goodKeys() } } }, /the layout BAD does not hold the 60 cells[\s\S]*missing 0,0/],
    ["a key that is text", keysWith((keys) => keys.map((key, i) => (i === 3 ? "x" : key))), /key 3 of the layout LAYOUT: expected a JSON object, got string/],
    ["a key with no matrix", keysWith((keys) => void delete keys[3].matrix), /key 3 of the layout LAYOUT: matrix is not two whole numbers/],
    ["a matrix of one number", keysWith((keys) => void (keys[3].matrix = [1])), /key 3 of the layout LAYOUT: matrix is not two whole numbers/],
    ["a matrix of a fraction", keysWith((keys) => void (keys[3].matrix = [1.5, 2])), /key 3 of the layout LAYOUT: matrix is not two whole numbers/],
    ["a matrix of text", keysWith((keys) => void (keys[3].matrix = ["1", 2])), /key 3 of the layout LAYOUT: matrix is not two whole numbers/],
    ["a missing cell", keysWith((keys) => keys.slice(1)), /does not hold the 60 cells of the wireless Sofle: missing 0,0$/],
    ["an extra cell", keysWith((keys) => [...keys, { matrix: [10, 0], hand: "L" }]), /does not hold the 60 cells of the wireless Sofle: extra 10,0$/],
    ["a cell twice", keysWith((keys) => void (keys[1].matrix = [0, 0])), /does not hold the 60 cells of the wireless Sofle: missing 0,1; duplicate 0,0$/],
    ["a hand of text", withHand(5, "X"), /key 5 of the layout LAYOUT: the hand is "X", not "L", "R", or "\*"/],
    ["a hand in lower case", withHand(5, "l"), /key 5 of the layout LAYOUT: the hand is "l"/],
    ["a hand that is a number", withHand(5, 1), /key 5 of the layout LAYOUT: the hand is 1/],
    ["a hand that is null", withHand(5, null), /key 5 of the layout LAYOUT: the hand is null/],
  ];
  for (const [what, json, message] of badFirmware) {
    assert.throws(() => wiredHands(json), message, `${what} stops the run`);
  }

  // The comparison. With Chordal Hold on, each position needs the hand of its
  // side. With Chordal Hold off, QMK does not read the table.
  assert.deepEqual(wiredLines(keyboardJsonOf(goodKeys())), [], "hands that agree with Chordal Hold on");
  const thumbName = SOFLE_POSITION_NAMES[53];
  assert.deepEqual(
    wiredLines(withHand(53, "L")),
    [
      `${WIRED} ${thumbName}: (Vial cell 4,3) has the hand "L" in keyboard.json, but Chordal Hold (Vial setting 26) is on, ` +
        'and each thumb is a trigger of both hands on the wireless keyboards, which needs "*"',
    ],
    "a thumb of the left hand",
  );
  assert.equal(wiredLines(withHand(58, "R")).length, 1, "a thumb of the right hand");
  assert.match(
    wiredLines(withHand(0, "R")).join("\n"),
    new RegExp(`^${WIRED} ${SOFLE_POSITION_NAMES[0]}: \\(Vial cell 0,0\\) has the hand "R" in keyboard\\.json, but Chordal Hold \\(Vial setting 26\\) is on, and the key is on the left half, which needs "L"$`),
    "a left key with the hand R",
  );
  assert.equal(wiredLines(withHand(43, "L")).length, 1, "the right encoder push with the hand L");
  assert.equal(wiredLines(withHand(42, "*")).length, 1, "the left encoder push with the hand *");
  assert.match(
    wiredLines(withHand(10, undefined)).join("\n"),
    /^wired Sofle .*: \(Vial cell 5,1\) has no hand in keyboard\.json, so QMK guesses it from the geometry, but Chordal Hold \(Vial setting 26\) is on, which needs "R"$/,
    "a key with no hand",
  );
  assert.equal(
    wiredLines(keyboardJsonOf(goodKeys().map((key) => ({ matrix: key.matrix })))).length,
    SOFLE_KEYS,
    "no hand on any key, as in vial-qmk today: one difference for each position",
  );
  const OFF: TapHoldSettings = { ...ON, chordalHold: false };
  assert.deepEqual(wiredLines(withHand(53, "L"), OFF), [], "a wrong hand is no difference with Chordal Hold off");
  assert.deepEqual(wiredLines(withHand(10, undefined), OFF), [], "a missing hand is no difference with Chordal Hold off");

  // Both checks together: the wired differences come after the node differences.
  const withWiredThumb = checkHomeRowMods(
    exportWith(allOn),
    corneKeyboard(),
    sofleKeyboard(),
    fakeRead(bothKeyboardFiles()),
    { ...wiredFirmware, json: withHand(53, "L") },
  );
  assert.equal(withWiredThumb.differences.length, both.differences.length + 1, "one more difference");
  assert.match(
    withWiredThumb.differences[withWiredThumb.differences.length - 1].text,
    /^\(Vial cell 4,3\) has the hand "L"/,
    "the wired difference comes last",
  );
  assert.equal(withWiredThumb.differences[withWiredThumb.differences.length - 1].keyboard, WIRED, "it names the wired Sofle");
  assert.throws(
    () =>
      checkHomeRowMods(
        exportWith(allOn),
        corneKeyboard(),
        sofleKeyboard(),
        fakeRead(bothKeyboardFiles()),
        { ...wiredFirmware, json: {} },
      ),
    /the wired Sofle firmware \/w\/keyboard\.json: the file holds no layouts/,
    "a keyboard.json that the reader cannot use stops the run, and the message names the file",
  );

  // The two JSON files of the run: a read error, or text that is not JSON, must
  // name the file, because the run parses two files.
  const JSON_EXPORT_PATH = "/v/sofle.vil";
  const jsonFiles = fakeRead({
    [WIRED_JSON_FIXTURE]: "{",
    [JSON_EXPORT_PATH]: "[",
    "/v/good.vil": '{"layout": [1, 2]}',
  });
  assert.throws(
    () => readJson(WIRED_JSON_FIXTURE, jsonFiles, WIRED_FIRMWARE_WORDS),
    (error: unknown) =>
      error instanceof Error &&
      /^the wired Sofle firmware \/w\/keyboard\.json: .+/.test(error.message) &&
      error.message !== (error.cause as Error).message,
    "text that is not JSON: the message starts with the words and the path of keyboard.json",
  );
  assert.throws(
    () => readJson(JSON_EXPORT_PATH, jsonFiles, VIAL_EXPORT_WORDS),
    /^Error: the Vial export \/v\/sofle\.vil: .+/,
    "text that is not JSON: the message starts with the words and the path of the export",
  );
  assert.throws(
    () => readJson("/v/none.vil", jsonFiles, VIAL_EXPORT_WORDS),
    /^Error: the Vial export \/v\/none\.vil: ENOENT/,
    "a missing file: the message starts with the words and the path",
  );
  assert.deepEqual(
    readJson("/v/good.vil", jsonFiles, VIAL_EXPORT_WORDS),
    { layout: [1, 2] },
    "valid JSON gives the parsed value",
  );

  // MUTATION: the devicetree compiler merges the blocks of every file that the
  // keymap includes, also the blocks of the keymap, the conditional layers, the
  // combos, and the sensor behaviors. A reader that reads the keymap file alone
  // misses such a block, and the check compares a keymap that the firmware does
  // not hold. One fixture for each node kind, with the block in an included
  // file.
  const INCLUDER_PATH = "/kb/include/board.keymap";
  const INCLUDED_PATH = "/kb/include/extra.dtsi";
  const INCLUDE_EXTRA = '#include "extra.dtsi"\n';
  // The text as a pattern, with each LINE token for any line number.
  const literal = (text: string): RegExp =>
    new RegExp(text.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&").replaceAll("LINE", "\\d+"));
  const NOT_MERGED = "and the reader merges no blocks, so it cannot read the result";
  const KEEPS_ONLY = "the reader reads it only in the keymap file";
  const placeOf = (keymap: string, extra: string | null) => ({
    path: INCLUDER_PATH,
    read: fakeRead(extra === null ? { [INCLUDER_PATH]: keymap } : { [INCLUDER_PATH]: keymap, [INCLUDED_PATH]: extra }),
  });
  const sofleWith = (keymap: string, extra: string | null): SofleKeymap =>
    parseSofleKeymap(keymap, placeOf(keymap, extra));
  const corneWith = (keymap: string, extra: string | null): CorneKeymap =>
    parseKeymap(keymap, placeOf(keymap, extra));
  const expectRefusal = (what: string, run: () => unknown, message: RegExp): void => {
    assert.throws(run, message, `${what} stops the run`);
  };

  const includeZFirst = sofleLayer({ 0: "kp Z" });
  const includeConditional = conditionalBlock(conditionalLayer("1 2", "3"), "adj: adj_layer");
  const includeCombo = comboBlock(`${KEY_POSITIONS} = <5 6>; ${BINDINGS} = <&kp A>;`);
  const includeScroll = (n: string): string =>
    n === "DEF" ? `${sofleLayer()}\n${volumeAndScroll}` : sofleLayer();
  const includeKnob = (sensor: string) => (n: string): string =>
    n === "DEF" ? `${sofleLayer()}\n${sensor}` : sofleLayer();
  const includeVolume = "sensor-bindings = <&inc_dec_cp C_VOL_UP C_VOL_DN &trans>;";
  const includedRefusals: readonly (readonly [string, () => unknown, RegExp])[] = [
    [
      "a second root block in an included file that changes a layer of the wireless Sofle",
      () => sofleWith(INCLUDE_EXTRA + labeledSofleKeymap(), `/ { keymap { DEF { ${includeZFirst} }; }; };\n`),
      literal(`${INCLUDED_PATH} line 1: another root block holds the keymap node /keymap, ${NOT_MERGED}`),
    ],
    [
      "a second root block in an included file that changes a layer of the Corne",
      () =>
        corneWith(
          keymapWithLayers(() => transparentBindings(), INCLUDE_EXTRA),
          `/ { keymap { NAV { ${transparentBindings()} }; }; };\n`,
        ),
      literal(`${INCLUDED_PATH} line 1: another root block holds the keymap node /keymap, ${NOT_MERGED}`),
    ],
    [
      "an override in an included file that changes a conditional layer",
      () => sofleWith(sofleKeymap(undefined, INCLUDE_EXTRA, includeConditional), `&adj { ${THEN_LAYER} = <2>; };\n`),
      literal(`${INCLUDED_PATH} line 1: an override of &adj changes the conditional layer adj_layer, ${NOT_MERGED}`),
    ],
    [
      "a second root block in an included file that changes the combos",
      () =>
        sofleWith(
          sofleKeymap(undefined, INCLUDE_EXTRA, includeCombo),
          `/ { combos { combo_a { ${KEY_POSITIONS} = <1>; }; }; };\n`,
        ),
      literal(`${INCLUDED_PATH} line 1: another root block holds the combos node /combos, ${NOT_MERGED}`),
    ],
    [
      "an override in an included file that changes a sensor behavior of the keymap",
      () =>
        sofleWith(
          sofleKeymap(includeScroll, INCLUDE_EXTRA + scroll()),
          "&scroll { bindings = <&msc SCRL_DOWN>, <&msc SCRL_UP>; };\n",
        ),
      literal(`${INCLUDED_PATH} line 1: an override of &scroll changes the behavior scroll, ${NOT_MERGED}`),
    ],
    [
      "a second root block in an included file that changes a sensor behavior of the keymap",
      () =>
        sofleWith(
          sofleKeymap(includeScroll, INCLUDE_EXTRA + scroll()),
          "/ { behaviors { scroll_behavior { bindings = <&msc SCRL_DOWN>, <&msc SCRL_UP>; }; }; };\n",
        ),
      literal(
        `${INCLUDED_PATH} line 1: another root block holds the behavior scroll node /behaviors/scroll_behavior, ${NOT_MERGED}`,
      ),
    ],
    [
      "an override in an included file that changes a sensor behavior that ZMK builds in",
      () =>
        sofleWith(
          sofleKeymap(includeKnob(includeVolume), INCLUDE_EXTRA),
          "&inc_dec_cp { bindings = <&kp>, <&mkp>; };\n",
        ),
      literal(`${INCLUDED_PATH} line 1: an override of &inc_dec_cp changes the ZMK behavior inc_dec_kp, ${NOT_MERGED}`),
    ],
    [
      "a combos node that stands only in an included file",
      () => sofleWith(sofleKeymap(undefined, INCLUDE_EXTRA), comboBlock(`${KEY_POSITIONS} = <5>;`)),
      literal(`${INCLUDED_PATH} line 2: the combos node stands in a file that the keymap includes, and ${KEEPS_ONLY}`),
    ],
    [
      "a conditional layers node that stands only in an included file",
      () => sofleWith(sofleKeymap(undefined, INCLUDE_EXTRA), conditionalBlock(conditionalLayer("1 2", "3"))),
      literal(
        `${INCLUDED_PATH} line 2: the conditional layers node stands in a file that the keymap includes, and ${KEEPS_ONLY}`,
      ),
    ],
    [
      "a combos node in the keymap and another one in an included file",
      () =>
        sofleWith(
          sofleKeymap(undefined, INCLUDE_EXTRA, comboBlock(`${KEY_POSITIONS} = <5>;`)),
          comboBlock(`${KEY_POSITIONS} = <6>;`, "combo_b", "more_combos"),
        ),
      literal(
        `2 nodes carry compatible = "zmk,combos", on ${INCLUDER_PATH} line LINE and ${INCLUDED_PATH} line 2 — ` +
          "a keymap holds one, and the run must not pick one",
      ),
    ],
    [
      "conditional layers in the keymap and more of them in an included file",
      () =>
        sofleWith(
          sofleKeymap(undefined, INCLUDE_EXTRA, conditionalBlock(conditionalLayer("1 2", "3"))),
          conditionalBlock(conditionalLayer("1 2", "3"), "adj_layer", "more_layers"),
        ),
      literal(`2 nodes carry compatible = "zmk,conditional-layers", on ${INCLUDER_PATH} line LINE and ${INCLUDED_PATH} line 2`),
    ],
    [
      "an included file that cannot be read",
      () => sofleWith(sofleKeymap(undefined, INCLUDE_EXTRA), null),
      literal(`${INCLUDED_PATH}: ENOENT`),
    ],
    [
      "an included file that is not devicetree the reader can read",
      () => corneWith(keymapWithLayers(() => transparentBindings(), INCLUDE_EXTRA), "#ifdef X\n"),
      literal(`${INCLUDED_PATH}: `),
    ],
    // With no quoted include, a message keeps the form that names the line only.
    [
      "a second root block in the keymap file, read with a place and no include",
      () => sofleWith(labeledSofleKeymap(`/ { keymap { DEF { ${includeZFirst} }; }; };\n`), null),
      /devicetree line \d+: another root block holds the keymap node \/keymap,/,
    ],
    [
      "two combos nodes in the keymap file, read with a place and no include",
      () =>
        sofleWith(
          sofleKeymap(undefined, "", includeCombo + comboBlock(`${KEY_POSITIONS} = <6>;`, "combo_b", "more_combos")),
          null,
        ),
      /2 nodes carry compatible = "zmk,combos", on lines \d+ and \d+ — /,
    ],
  ];
  for (const [what, run, message] of includedRefusals) expectRefusal(what, run, message);

  // An included file with no node that the reader reads changes nothing.
  const unrelatedFile = behaviorBlock("other", quoted(SENSOR_ROTATE), "<&msc SCRL_UP>, <&msc SCRL_DOWN>");
  assert.deepEqual(
    sofleWith(sofleKeymap(undefined, INCLUDE_EXTRA), unrelatedFile),
    parseSofleKeymap(sofleKeymap()),
    "an included file of unrelated nodes leaves the wireless Sofle layers as they are",
  );
  assert.deepEqual(
    corneWith(keymapWithLayers(() => transparentBindings(), INCLUDE_EXTRA), unrelatedFile),
    parseKeymap(keymapWithLayers(() => transparentBindings())),
    "an included file of unrelated nodes leaves the Corne layers as they are",
  );

  console.log("self-test: all assertions passed");
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

/** The line that heads the part of the report about the wireless Sofle. */
const SOFLE_HEADING = `--- wireless ${SOFLE} ---`;

/**
 * The line that heads the part of the report about the comparison of the Sofle
 * `ADJ` layer with the Corne `ADJ` layer.
 */
const ADJ_HEADING = `--- wireless ${SOFLE} ${ADJ_LAYER} against the ${CORNE} ${ADJ_LAYER} ---`;

/** The widths of the layer name and of the position name in a report line. */
const LAYER_WIDTH = 4;
const POSITION_WIDTH = 12;

/** What the comparison of one layer found. */
interface LayerResult {
  /** The layer name. */
  readonly layer: string;
  /** The comparison of the key positions. */
  readonly keys: Comparison;
}

/** What the comparison of one layer of the wireless Sofle found. */
interface SofleLayerResult extends LayerResult {
  /** The comparison of the 4 encoder directions. */
  readonly encoders: Comparison;
}

/** Print each extra of a comparison as a line that `--print` keeps. */
function printExtras(extras: readonly Difference[]): void {
  for (const e of extras) console.log(`   keep ${e.position.padEnd(POSITION_WIDTH)} ${e.wireless}`);
}

/**
 * Print each mismatch on stderr. Each line names the keyboard, so a reader can
 * tell a Corne difference from a Sofle one.
 *
 * @param keyboard The wireless keyboard that holds the mismatches.
 * @param mismatches The mismatches of every layer, in layer order.
 */
function printMismatches(keyboard: string, mismatches: readonly Difference[]): void {
  console.error(`\n${mismatches.length} position(s) differ on the wireless ${keyboard}:`);
  for (const m of mismatches) {
    console.error(
      `   ${keyboard} ${m.layer.padEnd(LAYER_WIDTH)} ${m.position.padEnd(POSITION_WIDTH)} ` +
        `wired ${m.wired} / wireless ${m.wireless}`,
    );
  }
}

/**
 * Print what the Corne comparison found. The text on stdout is the text that
 * this script gave before it knew the wireless Sofle, line for line.
 *
 * @param exportPath The Vial export.
 * @param keymapPath The `corne.keymap` file.
 * @param results The comparison of each layer, in `LAYER_PAIRS` order.
 * @param print True to name every wireless-only key that the comparison keeps.
 * @returns True when the Corne matches at every shared position.
 */
function reportCorne(
  exportPath: string,
  keymapPath: string,
  results: readonly LayerResult[],
  print: boolean,
): boolean {
  console.log(`wired:    ${exportPath}`);
  console.log(`wireless: ${keymapPath}`);
  if (print) {
    for (const { layer, keys } of results) {
      console.log(`\n${layer}: ${keys.compared} compared, ${keys.mismatches.length} differ, ${keys.extras.length} kept`);
      printExtras(keys.extras);
    }
  }

  const compared = results.reduce((sum, r) => sum + r.keys.compared, 0);
  const mismatches = results.flatMap((r) => r.keys.mismatches);
  const extras = results.flatMap((r) => r.keys.extras);
  console.log(`\ncompared ${compared} shared positions on ${results.length} layers`);
  console.log(`${extras.length} wireless-only keys kept, where the wired keymap is transparent`);
  if (mismatches.length === 0) {
    console.log("the two keymaps match at every shared position");
    return true;
  }
  printMismatches(CORNE, mismatches);
  return false;
}

/**
 * Print what the wireless Sofle comparison found, under its own heading.
 *
 * In the lines of differences, an encoder direction counts as a position, and
 * its name, such as `enc L cw`, says so.
 *
 * @param exportPath The Vial export.
 * @param sofleKeymapPath The `sofle.keymap` file.
 * @param results The comparison of each layer, in `LAYER_PAIRS` order.
 * @param print True to name every wireless-only binding that the comparison
 *   keeps, the encoder directions too.
 * @returns True when the wireless Sofle matches at every position and every
 *   encoder direction.
 */
function reportSofle(
  exportPath: string,
  sofleKeymapPath: string,
  results: readonly SofleLayerResult[],
  print: boolean,
): boolean {
  const mismatchesOf = (r: SofleLayerResult): Difference[] => [...r.keys.mismatches, ...r.encoders.mismatches];
  const extrasOf = (r: SofleLayerResult): Difference[] => [...r.keys.extras, ...r.encoders.extras];

  console.log(`\n${SOFLE_HEADING}`);
  console.log(`wired:    ${exportPath}`);
  console.log(`wireless: ${sofleKeymapPath}`);
  if (print) {
    for (const r of results) {
      console.log(
        `\n${r.layer}: ${r.keys.compared} positions and ${r.encoders.compared} encoder directions compared, ` +
          `${mismatchesOf(r).length} differ, ${extrasOf(r).length} kept`,
      );
      printExtras(extrasOf(r));
    }
  }

  const positions = results.reduce((sum, r) => sum + r.keys.compared, 0);
  const directions = results.reduce((sum, r) => sum + r.encoders.compared, 0);
  const mismatches = results.flatMap(mismatchesOf);
  const extras = results.flatMap(extrasOf);
  console.log(`\ncompared ${positions} positions and ${directions} encoder directions on ${results.length} layers`);
  console.log(`${extras.length} wireless-only bindings kept, where the wired keymap is transparent`);
  if (mismatches.length === 0) {
    console.log(`the wired and the wireless ${SOFLE} match at every position and every encoder direction`);
    return true;
  }
  printMismatches(SOFLE, mismatches);
  return false;
}

/**
 * The words that name one step that turns a layer on, such as
 * `&mo 3 at thumb SYM on NAV` or
 * `the conditional layer adj_layer, when NAV and SYM are on`.
 */
function routeText(route: LayerRoute): string {
  if (route.kind === KEY_ROUTE) return `${REFERENCE}${route.binding} at ${route.position} on ${route.layer}`;
  const verb = route.ifLayers.length === 1 ? "is" : "are";
  return `the conditional layer ${route.node}, when ${route.ifLayers.join(" and ")} ${verb} on`;
}

/** The route to the `ADJ` layer of one wireless keyboard. */
interface AdjRoute {
  /** The keyboard, such as `Corne`. */
  readonly keyboard: string;
  /** The step that turns its `ADJ` on, or undefined when no route reaches it. */
  readonly route: LayerRoute | undefined;
}

/**
 * Print what the comparison of the Sofle `ADJ` layer with the Corne `ADJ`
 * layer found, and the route to the `ADJ` of each wireless keyboard, under
 * their own heading.
 *
 * Each line of differences on stderr starts with `Sofle ADJ` and names the
 * binding of each keyboard, so a reader can tell it from a line of the two
 * comparisons with the export. A route that exists stands on stdout. A route
 * that does not exist stands on stderr, because it leaves the Bluetooth keys
 * of that keyboard out of reach. Each line of a route names its keyboard.
 *
 * @param keymapPath The `corne.keymap` file.
 * @param sofleKeymapPath The `sofle.keymap` file.
 * @param adj The comparison of the two `ADJ` layers.
 * @param routes The route to the `ADJ` of each wireless keyboard, in the order
 *   of the report.
 * @returns True when the two layers match at every shared position, and a
 *   route reaches the `ADJ` of each keyboard.
 */
function reportAdj(
  keymapPath: string,
  sofleKeymapPath: string,
  adj: AdjComparison,
  routes: readonly AdjRoute[],
): boolean {
  const matches = adj.mismatches.length === 0;
  console.log(`\n${ADJ_HEADING}`);
  console.log(`${CORNE}: ${keymapPath}`);
  console.log(`${SOFLE}: ${sofleKeymapPath}`);
  console.log(`\ncompared ${adj.compared} shared positions on the ${ADJ_LAYER} layer`);
  if (matches) console.log(`the ${SOFLE} ${ADJ_LAYER} and the ${CORNE} ${ADJ_LAYER} match at every shared position`);
  for (const { keyboard, route } of routes) {
    if (route !== undefined) console.log(`route to the ${keyboard} ${ADJ_LAYER}: ${routeText(route)}`);
  }

  if (!matches) {
    console.error(
      `\n${adj.mismatches.length} position(s) differ between the ${SOFLE} ${ADJ_LAYER} and the ${CORNE} ${ADJ_LAYER}:`,
    );
    for (const m of adj.mismatches) {
      console.error(
        `   ${SOFLE} ${ADJ_LAYER.padEnd(LAYER_WIDTH)} ${m.position.padEnd(POSITION_WIDTH)} ` +
          `${CORNE} ${m.corne} / ${SOFLE} ${m.sofle}`,
      );
    }
  }
  const missing = routes.filter(({ route }) => route === undefined);
  for (const { keyboard } of missing) {
    console.error(
      `\nno key and no conditional layer reaches the ${keyboard} ${ADJ_LAYER} layer, ` +
        "so the Bluetooth keys are out of reach",
    );
  }
  return matches && missing.length === 0;
}

/**
 * The line that heads the part of the report about the home row mods and the
 * tap-hold settings of the wired Sofle.
 */
const HOME_ROW_HEADING = `--- home row mods against the Vial settings of the wired ${SOFLE} ---`;

/** The width of the label of a node in a report line. */
const LABEL_WIDTH = 4;

/** The word for a switch of the Vial settings. */
function onOff(on: boolean): string {
  return on ? "on" : "off";
}

/**
 * Print what the check of the home row mods found, under its own heading.
 *
 * The five settings, the file of the wired hands, the `config.h` of the wired
 * keymap with the state of `PERMISSIVE_HOLD_SHIFT_ONLY`, and the place of each
 * node stand on stdout. Each difference stands on stderr, with the keyboard and
 * the label of its node or key, so a reader can tell it from a difference of
 * the keymaps.
 *
 * @param exportPath The Vial export.
 * @param firmware The `keyboard.json` of the wired Sofle firmware, and the flag of
 *   its keymap.
 * @param check What `checkHomeRowMods` found.
 * @returns True when each node of both keyboards and each wired hand agree
 *   with each setting.
 */
function reportHomeRow(exportPath: string, firmware: WiredFirmware, check: HomeRowCheck): boolean {
  const { settings } = check;
  console.log(`\n${HOME_ROW_HEADING}`);
  console.log(`wired: ${exportPath}`);
  console.log(`wired hands: ${firmware.path}`);
  console.log(`wired keymap: ${firmware.configPath}, ${SHIFT_ONLY_FLAG} ${onOff(firmware.permissiveHoldShiftOnly)}`);
  console.log(
    `${settingText(PERMISSIVE_HOLD_SETTING)} ${onOff(settings.permissiveHold)}, ` +
      `${settingText(HOLD_ON_OTHER_KEY_PRESS_SETTING)} ${onOff(settings.holdOnOtherKeyPress)}, ` +
      `${settingText(RETRO_TAPPING_SETTING)} ${onOff(settings.retroTapping)}, ` +
      `${settingText(CHORDAL_HOLD_SETTING)} ${onOff(settings.chordalHold)}, ` +
      `${settingText(FLOW_TAP_SETTING)} ${settings.flowTapMs} ms`,
  );
  for (const [keyboard, nodes] of check.nodes) {
    for (const node of nodes) console.log(`${keyboard} ${node.label.padEnd(LABEL_WIDTH)} ${node.where}`);
  }
  if (check.differences.length === 0) {
    console.log("the home row mods of both wireless keyboards and the wired hands agree with every setting");
    return true;
  }
  console.error(
    `\n${check.differences.length} difference(s) between the home row mods or the wired hands and the Vial settings:`,
  );
  for (const d of check.differences) console.error(`   ${d.keyboard} ${d.label.padEnd(LABEL_WIDTH)} ${d.text}`);
  return false;
}

/**
 * Read the three keymaps and compare each wireless keymap with the wired one.
 * Then compare the Sofle `ADJ` layer with the Corne `ADJ` layer, and look for
 * a route to the `ADJ` of each wireless keyboard. Last, check the home row
 * mods of both wireless keyboards against the tap-hold settings of the export,
 * and the hand of each key in the `keyboard.json` of the wired Sofle firmware.
 *
 * The run reads and compares everything before it prints a line. So a keymap
 * that it cannot read or understand stops the run with one line and no half
 * report.
 *
 * @param where The path of each input: the Vial exports, the two wireless
 *   keymaps, and the two files of the wired firmware.
 * @param print True to name every wireless-only binding that the comparison
 *   keeps.
 * @returns `EXIT_MATCH` when both wireless keymaps agree with the wired keymap
 *   at every compared position, the two `ADJ` layers agree at every shared
 *   position, a route reaches the `ADJ` of each wireless keyboard, and the home
 *   row mods agree with the tap-hold settings, and each wired hand is right for
 *   Chordal Hold. `EXIT_DIFFER` when any position differs, when no route
 *   reaches the `ADJ` of a wireless keyboard, when a home row mod node differs
 *   from a setting, or when a wired hand is wrong.
 * @throws If the comparison cannot be made: a directory with no export of this
 *   keyboard, a keymap of another shape, a keycode with no translation, an
 *   export with no valid tap-hold settings, a home row mod node that the
 *   reader cannot find or read, or a `keyboard.json` that is missing or that
 *   the reader cannot use. The caller turns any of these into `EXIT_BROKEN`,
 *   which is never `EXIT_DIFFER`: a broken script must not read as parted
 *   keymaps.
 */
function run(where: Locations, print: boolean): number {
  const { keymapPath, sofleKeymapPath } = where;
  const read = (path: string): string => readFileSync(path, "utf8");
  const exportPath = sofleExport(where.vialDir, read);
  const exported = readJson(exportPath, read, VIAL_EXPORT_WORDS);
  const layout = vialBlock(exported, LAYOUT_BLOCK);
  const encoderLayout = vialBlock(exported, ENCODER_LAYOUT_BLOCK);
  const keymap = withContext(
    () => parseKeymap(read(keymapPath), { path: keymapPath, read }),
    (message) => `the wireless ${CORNE} keymap: ${message}`,
  );
  const sofle = withContext(
    () => parseSofleKeymap(read(sofleKeymapPath), { path: sofleKeymapPath, read }),
    (message) => `the wireless ${SOFLE} keymap: ${message}`,
  );

  const reached = layerReferences(layout);
  if (reached.join(",") !== SOFLE_REACHABLE_LAYERS.join(",")) {
    throw new Error(
      `the wired keymap reaches layers ${reached.join(", ")}, not ${SOFLE_REACHABLE_LAYERS.join(", ")} — ` +
        "a layer appeared or went away, so LAYER_PAIRS is out of date",
    );
  }

  const corneResults: LayerResult[] = LAYER_PAIRS.map(([sofleLayer, name]) => ({
    layer: name,
    keys: compare(name, sharedBindings(layout[sofleLayer]), keymap.layers[name]),
  }));
  const sofleResults: SofleLayerResult[] = LAYER_PAIRS.map(([sofleLayer, name]) => ({
    layer: name,
    keys: compare(name, sofleBindings(layout[sofleLayer]), sofle.layers[name], SOFLE_POSITION_NAMES),
    encoders: compare(
      name,
      vialEncoders(encoderLayout[sofleLayer]),
      sofle.encoders[name],
      ENCODER_NAMES,
    ),
  }));
  const adj = compareAdj(keymap.layers[ADJ_LAYER], sofle.layers[ADJ_LAYER]);
  const wiredFirmwarePath = where.wiredKeyboardJsonPath;
  const wiredConfigPath = where.wiredKeymapConfigPath;
  const wiredFirmware: WiredFirmware = {
    path: wiredFirmwarePath,
    json: readJson(wiredFirmwarePath, read, WIRED_FIRMWARE_WORDS),
    configPath: wiredConfigPath,
    permissiveHoldShiftOnly: withContext(
      () => definesMacro(preprocessorDefines(wiredConfigPath), SHIFT_ONLY_FLAG),
      (message) => `${WIRED_FIRMWARE_WORDS}: ${message}`,
    ),
  };
  const homeRow = checkHomeRowMods(
    exported,
    { path: keymapPath, layers: keymap.layers },
    { path: sofleKeymapPath, layers: sofle.layers },
    read,
    wiredFirmware,
  );

  const corneMatches = reportCorne(exportPath, keymapPath, corneResults, print);
  const sofleMatches = reportSofle(exportPath, sofleKeymapPath, sofleResults, print);
  const adjMatches = reportAdj(keymapPath, sofleKeymapPath, adj, [
    { keyboard: CORNE, route: keymap.adjRoute },
    { keyboard: SOFLE, route: sofle.adjRoute },
  ]);
  const homeRowMatches = reportHomeRow(exportPath, wiredFirmware, homeRow);
  return corneMatches && sofleMatches && adjMatches && homeRowMatches ? EXIT_MATCH : EXIT_DIFFER;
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
    const repository = resolve(dirname(fileURLToPath(import.meta.url)), "..");
    const root = given.root !== undefined ? resolve(given.root) : repository;
    const found = locations(repository, root);
    const where: Locations = {
      ...found,
      keymapPath: given.keymap !== undefined ? resolve(given.keymap) : found.keymapPath,
      sofleKeymapPath: given.sofleKeymap !== undefined ? resolve(given.sofleKeymap) : found.sofleKeymapPath,
    };

    switch (given.mode) {
      case SELF_TEST_MODE:
        selfTest();
        process.exitCode = EXIT_MATCH;
        return;
      case CHECK_MODE:
        process.exitCode = run(where, false);
        return;
      case PRINT_MODE:
        process.exitCode = run(where, true);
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
