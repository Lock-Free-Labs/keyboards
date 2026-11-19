#!/usr/bin/env -S npx tsx
/**
 * Keep the ASCII art in config/corne.keymap true to the bindings under it.
 *
 * The art in this repository went stale once. It described the upstream
 * default keymap, not mine, and nothing caught it. This script derives the
 * art from the bindings, so the two cannot disagree.
 *
 * Usage:
 *   scripts/keymap-art.ts --check [keymap]   Exit 1 if the art is stale.
 *   scripts/keymap-art.ts --write [keymap]   Rewrite the art in place.
 *   scripts/keymap-art.ts --print [keymap]   Print the art, change nothing.
 *   scripts/keymap-art.ts --self-test        Run the tests for this script.
 *
 * The keymap path defaults to config/corne.keymap.
 */
import { readFileSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";

const DEFAULT_KEYMAP = "config/corne.keymap";

const CELL_WIDTH = 8;
const COLUMNS_PER_HALF = 6;
const ROWS = 3;
const THUMBS_PER_HALF = 3;
const BINDINGS_PER_LAYER = ROWS * COLUMNS_PER_HALF * 2 + THUMBS_PER_HALF * 2;
const HALF_GAP = "   ";

/** The layer at each index, for the label of a `&mo` binding. */
const LAYER_SHORT_NAMES = ["DEF", "NAV", "SYM", "ADJ", "EXTRA"] as const;

const KEYCODE_LABELS: Record<string, string> = {
  TAB: "TAB",
  ESCAPE: "ESC",
  GRAVE: "`",
  BSLH: "\\",
  SQT: "'",
  SEMI: ";",
  COMMA: ",",
  DOT: ".",
  FSLH: "/",
  ENTER: "ENT",
  SPACE: "SPC",
  BACKSPACE: "BKSP",
  LCMD: "LCMD",
  RIGHT_GUI: "RGUI",
  LEFT_SHIFT: "LSFT",
  UP_ARROW: "↑",
  DOWN_ARROW: "↓",
  DOWN: "↓",
  LEFT_ARROW: "←",
  LEFT: "←",
  RIGHT_ARROW: "→",
  PAGE_UP: "PGUP",
  PAGE_DOWN: "PGDN",
  EXCL: "!",
  AT: "@",
  HASH: "#",
  DLLR: "$",
  PRCNT: "%",
  CARET: "^",
  AMPS: "&",
  ASTRK: "*",
  LEFT_PARENTHESIS: "(",
  RIGHT_PARENTHESIS: ")",
  RPAR: ")",
  MINUS: "-",
  EQUAL: "=",
  LBKT: "[",
  RBKT: "]",
  UNDER: "_",
  PLUS: "+",
  LBRC: "{",
  RBRC: "}",
  PIPE: "|",
  TILDE: "~",
  LESS_THAN: "<",
  GREATER_THAN: ">",
};

const MOD_LABELS: Record<string, string> = {
  LCTRL: "CTL",
  RCTRL: "CTL",
  LEFT_ALT: "ALT",
  RIGHT_ALT: "ALT",
  LEFT_GUI: "GUI",
  RIGHT_GUI: "GUI",
  LEFT_SHIFT: "SFT",
  RIGHT_SHIFT: "SFT",
};

const POINTER_LABELS: Record<string, string> = {
  MOVE_UP: "MS ↑",
  MOVE_DOWN: "MS ↓",
  MOVE_LEFT: "MS ←",
  MOVE_RIGHT: "MS →",
  SCRL_UP: "SCRL ↑",
  SCRL_DOWN: "SCRL ↓",
};

/**
 * Turn one ZMK keycode into a short label.
 *
 * @param code A keycode such as `TAB`, `N4`, or `LBKT`.
 * @returns The label to print in a cell.
 */
export function keycodeLabel(code: string): string {
  const known = KEYCODE_LABELS[code];
  if (known !== undefined) return known;
  const numberMatch = /^N([0-9])$/.exec(code);
  if (numberMatch) return numberMatch[1];
  return code;
}

/**
 * Turn one binding into a short label.
 *
 * @param binding A binding without its leading `&`, such as `hml LCTRL A`.
 * @returns The label to print in a cell.
 */
export function bindingLabel(binding: string): string {
  const [behavior, ...args] = binding.split(/\s+/);
  switch (behavior) {
    case "trans":
      return "▽";
    case "none":
      return "✗";
    case "kp":
      return keycodeLabel(args[0]);
    case "hml":
    case "hmr":
    case "hsl":
    case "hsr":
      return `${MOD_LABELS[args[0]] ?? args[0]}/${keycodeLabel(args[1])}`;
    case "mo":
      return `MO ${LAYER_SHORT_NAMES[Number(args[0])] ?? args[0]}`;
    case "to":
      return `TO ${LAYER_SHORT_NAMES[Number(args[0])] ?? args[0]}`;
    case "bt":
      if (args[0] === "BT_SEL") return `BT ${args[1]}`;
      if (args[0] === "BT_CLR") return "BT CLR";
      if (args[0] === "BT_CLR_ALL") return "BT CLRA";
      return args.join(" ");
    case "mmv":
    case "msc":
      return POINTER_LABELS[args[0]] ?? args[0];
    case "mkp":
      return args[0];
    case "studio_unlock":
      return "STUDIO";
    case "bootloader":
      return "BOOTLDR";
    case "sys_reset":
      return "RESET";
    case "caps_word":
      return "CAPSWRD";
    default:
      return [behavior, ...args].join(" ");
  }
}

/** Center a label in one cell. Truncate a label that does not fit. */
function cell(label: string): string {
  const text = [...label].length > CELL_WIDTH ? [...label].slice(0, CELL_WIDTH).join("") : label;
  const pad = CELL_WIDTH - [...text].length;
  const left = Math.floor(pad / 2);
  return " ".repeat(left) + text + " ".repeat(pad - left);
}

function border(kind: "top" | "middle" | "bottom", cells: number, offset = 0): string {
  const [start, join, end] =
    kind === "top" ? ["╭", "┬", "╮"] : kind === "bottom" ? ["╰", "┴", "╯"] : ["├", "┼", "┤"];
  const half =
    start + Array.from({ length: cells }, () => "─".repeat(CELL_WIDTH)).join(join) + end;
  return " ".repeat(offset) + half + HALF_GAP + half;
}

function row(labels: string[], cells: number, offset = 0): string {
  const left = labels.slice(0, cells).map(cell).join("│");
  const right = labels.slice(cells).map(cell).join("│");
  return `${" ".repeat(offset)}│${left}│${HALF_GAP}│${right}│`;
}

/** The indent that puts the thumb keys under the columns they sit below. */
const THUMB_OFFSET = (COLUMNS_PER_HALF - THUMBS_PER_HALF) * (CELL_WIDTH + 1) + 1;

/**
 * Render the art for one layer.
 *
 * @param bindings The layer's bindings, without their leading `&`.
 * @returns The art, one string for each line, with no comment prefix.
 */
export function renderLayer(bindings: string[]): string[] {
  if (bindings.length !== BINDINGS_PER_LAYER) {
    throw new Error(`expected ${BINDINGS_PER_LAYER} bindings, got ${bindings.length}`);
  }
  const labels = bindings.map(bindingLabel);
  const width = COLUMNS_PER_HALF * 2;
  const lines = [border("top", COLUMNS_PER_HALF)];
  for (let r = 0; r < ROWS; r += 1) {
    lines.push(row(labels.slice(r * width, (r + 1) * width), COLUMNS_PER_HALF));
    lines.push(border(r === ROWS - 1 ? "bottom" : "middle", COLUMNS_PER_HALF));
  }
  lines.push(border("top", THUMBS_PER_HALF, THUMB_OFFSET));
  lines.push(row(labels.slice(ROWS * width), THUMBS_PER_HALF, THUMB_OFFSET));
  lines.push(border("bottom", THUMBS_PER_HALF, THUMB_OFFSET));
  return lines;
}

/**
 * A layer node found in the keymap, with the span this script owns.
 *
 * `between` is everything from the end of `display-name` to `bindings = <`.
 * That span holds the art, and this script replaces all of it.
 */
interface Layer {
  readonly name: string;
  readonly bindings: string[];
  readonly between: string;
  readonly bodyIndent: string;
}

const LAYER_PATTERN =
  /([ \t]*)(\w+)\s*\{\s*display-name = "([^"]+)";([\s\S]*?)bindings = <([\s\S]*?)>;/g;

/**
 * Find every layer in the keymap.
 *
 * @param source The whole text of the keymap file.
 * @returns One entry for each layer, in file order.
 */
export function parseLayers(source: string): Layer[] {
  const keymapStart = source.indexOf('compatible = "zmk,keymap"');
  if (keymapStart < 0) throw new Error("no zmk,keymap node found");
  const layers: Layer[] = [];
  for (const match of source.slice(keymapStart).matchAll(LAYER_PATTERN)) {
    const bindings = match[5]
      .replace(/\/\/.*$/gm, "")
      .split("&")
      .map((chunk) => chunk.trim())
      .filter((chunk) => chunk.length > 0);
    layers.push({
      name: match[2],
      bindings,
      between: match[4],
      bodyIndent: `${match[1]}    `,
    });
  }
  if (layers.length === 0) throw new Error("no layers found — did the file format change?");
  return layers;
}

/**
 * Return the keymap with every layer's art rebuilt from its bindings.
 *
 * This function is the single definition of correct. `--check` reports the
 * art as stale exactly when this function changes the file.
 *
 * @param source The whole text of the keymap file.
 * @returns The text with correct art.
 */
export function rewrite(source: string): string {
  const keymapStart = source.indexOf('compatible = "zmk,keymap"');
  if (keymapStart < 0) throw new Error("no zmk,keymap node found");
  const head = source.slice(0, keymapStart);
  const tail = source.slice(keymapStart).replace(
    LAYER_PATTERN,
    (whole, indent: string, name: string, display: string, _between: string, body: string) => {
      const bindings = body
        .replace(/\/\/.*$/gm, "")
        .split("&")
        .map((chunk) => chunk.trim())
        .filter((chunk) => chunk.length > 0);
      const bodyIndent = `${indent}    `;
      const art = renderLayer(bindings)
        .map((line) => `${bodyIndent}// ${line}`)
        .join("\n");
      return (
        `${indent}${name} {\n${bodyIndent}display-name = "${display}";\n\n` +
        `${art}\n\n${bodyIndent}bindings = <${body}>;`
      );
    },
  );
  return head + tail;
}

/** Report which layers have art that does not match their bindings. */
function staleLayers(source: string): string[] {
  const before = parseLayers(source);
  const after = parseLayers(rewrite(source));
  return before.filter((layer, i) => layer.between !== after[i].between).map((layer) => layer.name);
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

/** Build a keymap fixture with one layer and the given art between the parts. */
function fixture(bindings: string[], art = ""): string {
  const body = bindings.map((b) => `&${b}`).join(" ");
  return [
    "/ {",
    '    keymap {',
    '        compatible = "zmk,keymap";',
    "",
    "        DEF {",
    '            display-name = "Base";',
    art,
    `            bindings = <\n${body}\n            >;`,
    "        };",
    "    };",
    "};",
    "",
  ].join("\n");
}

const FILLER = Array.from({ length: BINDINGS_PER_LAYER }, () => "trans");

function selfTest(): void {
  // One fixture for each syntactic form a binding arrives in.
  assert.equal(bindingLabel("kp TAB"), "TAB", "plain keycode");
  assert.equal(bindingLabel("kp N4"), "4", "number keycode");
  assert.equal(bindingLabel("kp LBKT"), "[", "symbol keycode");
  assert.equal(bindingLabel("trans"), "▽", "transparent");
  assert.equal(bindingLabel("hml LCTRL A"), "CTL/A", "left home row mod with two arguments");
  assert.equal(bindingLabel("hsl LEFT_SHIFT F"), "SFT/F", "left home row Shift, on its own node");
  assert.equal(bindingLabel("hsr RIGHT_SHIFT J"), "SFT/J", "right home row Shift, on its own node");
  assert.equal(bindingLabel("hmr RCTRL SEMI"), "CTL/;", "right home row mod onto a symbol");
  assert.equal(bindingLabel("mo 2"), "MO SYM", "momentary layer by number");
  assert.equal(bindingLabel("bt BT_SEL 0"), "BT 0", "bluetooth select");
  assert.equal(bindingLabel("bt BT_CLR"), "BT CLR", "bluetooth clear");
  assert.equal(bindingLabel("bt BT_CLR_ALL"), "BT CLRA", "bluetooth clear all");
  assert.equal(bindingLabel("mmv MOVE_LEFT"), "MS ←", "mouse move");
  assert.equal(bindingLabel("msc SCRL_UP"), "SCRL ↑", "mouse scroll");
  assert.equal(bindingLabel("studio_unlock"), "STUDIO", "studio unlock");
  assert.equal(bindingLabel("bootloader"), "BOOTLDR", "bootloader");
  assert.equal(bindingLabel("kp F11"), "F11", "unmapped code falls through");

  // Every cell is exactly one cell wide, including the multi-byte labels.
  for (const label of ["▽", "MS ←", "SCRL ↑", "MO EXTRA", "CTL/;"]) {
    assert.equal([...cell(label)].length, CELL_WIDTH, `cell width for ${label}`);
  }

  // A layer with the wrong binding count must throw, not render a broken grid.
  assert.throws(() => renderLayer(["trans"]), /expected 42 bindings, got 1/);

  // Writing art into a file that has none produces art.
  const bare = fixture(FILLER);
  const written = rewrite(bare);
  assert.ok(written.includes("╭────────┬"), "write inserts art");
  assert.equal(staleLayers(bare).length, 1, "a file with no art is stale");

  // Writing is idempotent, so --check passes right after --write.
  assert.equal(rewrite(written), written, "rewrite is idempotent");
  assert.deepEqual(staleLayers(written), [], "correct art is not stale");

  // Bindings must survive a rewrite untouched.
  assert.deepEqual(
    parseLayers(written)[0].bindings,
    parseLayers(bare)[0].bindings,
    "rewrite does not touch bindings",
  );

  // MUTATION TEST: prove --check can actually fail. A guard that cannot fail
  // is green forever and worth nothing.
  const mutated = written.replace("│   ▽    │", "│   X    │");
  assert.notEqual(mutated, written, "the mutation changed the text");
  assert.deepEqual(staleLayers(mutated), ["DEF"], "check catches a wrong cell");

  // The art must track the bindings. Change a binding, and the art goes stale.
  // This is the failure the repository actually had.
  const withTab = rewrite(fixture([...FILLER.slice(0, 41), "kp TAB"]));
  assert.ok(withTab.includes("TAB"), "the last binding reaches the art");
  assert.deepEqual(staleLayers(withTab), [], "the fresh fixture is clean");
  const bindingChanged = withTab.replace("&kp TAB", "&kp ENTER");
  assert.deepEqual(staleLayers(bindingChanged), ["DEF"], "a changed binding is caught");

  console.log("self-test: all assertions passed");
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

function main(): void {
  const args = process.argv.slice(2);
  const mode = args.find((a) => a.startsWith("--")) ?? "--check";
  const path = args.find((a) => !a.startsWith("--")) ?? DEFAULT_KEYMAP;

  if (mode === "--self-test") {
    selfTest();
    return;
  }

  const source = readFileSync(path, "utf8");

  switch (mode) {
    case "--print":
      for (const layer of parseLayers(source)) {
        console.log(`### ${layer.name}`);
        console.log(renderLayer(layer.bindings).join("\n"));
        console.log();
      }
      return;

    case "--write": {
      const next = rewrite(source);
      if (next === source) {
        console.log(`${path}: art is already correct`);
        return;
      }
      writeFileSync(path, next);
      console.log(`${path}: art rewritten`);
      return;
    }

    case "--check": {
      const stale = staleLayers(source);
      if (stale.length === 0) {
        console.log(`${path}: art matches the bindings`);
        return;
      }
      console.error(`${path}: art is stale on ${stale.length} layer(s): ${stale.join(", ")}`);
      console.error("Run: scripts/keymap-art.ts --write");
      process.exitCode = 1;
      return;
    }

    default:
      console.error(`unknown mode ${mode}`);
      console.error("use --check, --write, --print, or --self-test");
      process.exitCode = 2;
  }
}

main();
