# Keyboards

This directory holds every keyboard firmware repository that I use.
Start here. The full path is `~/code/keyboards`.

This map is a private repository of its own, `git@github.com:timmattison/keyboards.git`.
It tracks this file, [`CLAUDE.md`](CLAUDE.md), [`TODO.md`](TODO.md),
`.review-decisions.md`, `scripts/`, `package.json`, `pnpm-lock.yaml`, and the
two root scripts `check-parity.sh` and `check-readme.sh`.

The child directories are `zmk-config-corne/`, `zmk-config-sofle/`,
`vial-qmk/`, `vial/`, and `qmk_firmware/`. Each one keeps its own history and
its own remote, and `.gitignore` excludes every one of them.

[`TODO.md`](TODO.md) holds the open tasks. Read it before every build and
every flash.

A script lives here only when it is about more than one child at the same time.
No child repository can hold such a script, because no child can see its
siblings. [`scripts/keymap-parity.ts`](scripts/keymap-parity.ts),
[`scripts/readme-claims.ts`](scripts/readme-claims.ts), and
[`scripts/bump-zmk.ts`](scripts/bump-zmk.ts) are the three scripts of that kind
today.

## Which repository do I want?

| I want to change this | Go to | Read this first |
| --- | --- | --- |
| The **wireless** Corne | `zmk-config-corne/` | [`zmk-config-corne/NOTES.md`](zmk-config-corne/NOTES.md) |
| The **wireless** Sofle | `zmk-config-sofle/` | [`zmk-config-sofle/NOTES.md`](zmk-config-sofle/NOTES.md) |
| The firmware of a **wired** keyboard | `vial-qmk/` | `vial-qmk/build-my-keyboard.sh` |
| The **keymap** of the wired Sofle, through the Vial GUI | `vial/` | [`vial/README.md`](vial/README.md) |
| Nothing | `qmk_firmware/` | It is a plain upstream mirror. |

CAUTION: I OWN TWO CORNES, AND EACH ONE USES A DIFFERENT REPOSITORY.
THE WIRELESS CORNE RUNS ZMK. THE WIRED CORNE RUNS QMK.
A CHANGE IN THE WRONG REPOSITORY DOES NOTHING TO THE KEYBOARD IN MY HANDS.

CAUTION: I OWN TWO SOFLES, AND EACH ONE RUNS A DIFFERENT FIRMWARE.
THE WIRELESS SOFLE RUNS ZMK, FROM `zmk-config-sofle`.
THE WIRED SOFLE RUNS VIAL AND QMK, FROM `vial-qmk`. ITS KEYMAP LIVES IN `vial/`.
A CHANGE IN THE WRONG REPOSITORY DOES NOTHING TO THE KEYBOARD IN MY HANDS.

### I remember a left file and a right file. Which keyboard was that?

Four of my keyboards give two files:

- The **wireless Corne** gives `corne_left` and `corne_right`, from GitHub Actions.
- The **wireless Sofle** gives `sofle_left` and `sofle_right`, from GitHub Actions.
- The **wired Corne** gives a left build and a right build. It defines `EE_HANDS`.
- The **Totem** gives a left build and a right build. It defines `EE_HANDS` as well.

The wired Sofle gives one file for both halves.

## The wireless Corne — `zmk-config-corne/`

ZMK, not QMK. Remote is `git@github.com:timmattison/zmk-config-corne.git`.

- Controllers are nice!nano v2, and `build.yaml` names the board
  `nice_nano@2.0.0//zmk`. Displays are `nice_view`.
- The Bluetooth name is `CorneWireless`.
- ZMK Studio is on, and only the **left** half talks to it over USB.
- GitHub Actions builds the firmware. I do not build it on this machine.
- ZMK comes from the fork timmattison/zmk, which holds a fix of the hold-tap.
  `config/west.yml` and `.github/workflows/build.yml` pin the same full hash.
  To move the pin, see
  [The ZMK pin of both wireless keyboards](#the-zmk-pin-of-both-wireless-keyboards--scriptsbump-zmkts).
- `scripts/get-firmware.ts` in that repository gets the newest green firmware
  into `firmware/<date>-<short hash>/`, with a manifest that names the commit.
- The keymap is `config/corne.keymap`. The options are `config/corne.conf`.

[`NOTES.md`](zmk-config-corne/NOTES.md) in that repository gives the layers, the
thumb keys that reach each layer, the home row mods, the reason for each option,
and the procedures for ZMK Studio and for a firmware flash.

The `README.md` in that repository came from KeyboardHoarders upstream.
It is not mine. Read `NOTES.md` instead.

## The wireless Sofle — `zmk-config-sofle/`

ZMK, not QMK. Remote is `https://github.com/timmattison/zmk-config-sofle.git`.
It uses HTTPS, not SSH, because HTTPS works on each of my accounts.

The keyboard came from KeyboardHoarders, with the vendor config
[`KeyboardHoarders/Sofle2enc-TPS`](https://github.com/KeyboardHoarders/Sofle2enc-TPS).
My repository is private. It holds the vendor history, and its `upstream`
remote points to the vendor. Thus a vendor fix can merge in.

- Controllers are nice!nano v2. The keyboard has no displays.
- Each half has one encoder. The right half has an Azoteq TPS43 trackpad.
- The Bluetooth name is `SofleWireless`.
- ZMK Studio is on, and only the **right** half talks to it over USB.
- `config/west.yml` names the fork timmattison/zmk and a full hash, and the
  workflow names the same hash. Each pin holds `128d801`: `5b51501` plus the
  fix of the hold-tap from timmattison/zmk#1. `5b51501` is the merge of
  zmkfirmware/zmk#3110, and it stops the freeze of the right half
  (timmattison/keyboards#9). timmattison/zmk-config-sofle#11 moved the pins to
  the fork. [`scripts/bump-zmk.ts`](scripts/bump-zmk.ts) moves them, as it
  moves the pins of the Corne. See
  [The ZMK pin of both wireless keyboards](#the-zmk-pin-of-both-wireless-keyboards--scriptsbump-zmkts).
  `build.yaml` names the board `nice_nano@2.0.0//zmk`, as the Corne does.
- GitHub Actions builds `sofle_left`, `sofle_right`, and `settings_reset`.
  I do not build it on this machine.
- `scripts/get-firmware.ts` in that repository gets the newest green firmware
  of a branch into `firmware/<date>-<short hash>/`, with a manifest that names
  the commit. With no option, the branch is the branch of the checkout.
- `scripts/flash.ts` in that repository flashes one half or both halves, and
  adds a row for each half to `firmware/sofle/flash-log.md`
  (timmattison/keyboards#24).
  `./scripts/flash.ts both` flashes the left half, then the right half, with
  the files of one build. No key press is necessary between the two halves
  (timmattison/keyboards#28).
  `./scripts/flash.ts --status` shows the last row of each half in that log.
  `./scripts/flash.ts --identify` reads the firmware back from a half in the
  bootloader, and names the build in `firmware/` that the half runs
  (timmattison/keyboards#27).
- The keymap is `config/sofle.keymap`. The options are `config/sofle.conf`.

The right half is the central half (timmattison/keyboards#15). It holds the
trackpad and runs the keymap, so the trackpad events go to the computer
directly. Before timmattison/keyboards#15, the left half was the central half.

CAUTION: FOR THE FIRST FLASH AFTER timmattison/keyboards#15, DO THE SWITCH PROCEDURE IN `NOTES.md`.
THAT PROCEDURE FLASHES `settings_reset` TO BOTH HALVES, AND THEN THE NEW FILES TO BOTH HALVES.
IF YOU FLASH ONLY ONE HALF AT THAT TIME, THE HALVES DO NOT CONNECT.

After the switch, flash these halves:

- After a keymap change or a trackpad change, flash the right half only.
- After a move of the ZMK pin, flash both halves with `./scripts/flash.ts both`.
  It flashes the left half, then the right half, with the files of one build.
  The two halves must run the same ZMK.
- After a change of the left half only, flash the left half.

CAUTION: AFTER THE SWITCH, DO NOT FLASH `settings_reset` FOR A KEYMAP CHANGE.
IT ERASES THE PAIRING BETWEEN THE HALVES, AND EACH PAIRING WITH A COMPUTER.
AFTER THAT, YOU MUST FLASH BOTH HALVES AND PAIR EACH COMPUTER AGAIN.

[`NOTES.md`](zmk-config-sofle/NOTES.md) in that repository gives the layers,
the route to each layer, the Bluetooth keys, the reason for each option, the
trackpad pins, and the flash procedure.

The `README.md` in that repository came from the vendor. It is not mine.
Read `NOTES.md` instead.

`sofle` in `vial-qmk/build-my-keyboard.sh` is the wired Sofle. No script of
`vial-qmk` builds this keyboard.

## The wired keyboards — `vial-qmk/`

Vial and QMK. Remote is `git@github.com:timmattison/vial-qmk.git`.
The branch is `vial`, not `master`.

`build-my-keyboard.sh` is the list of what I actually build. This README
documents one keyboard of that list, the wired Corne:

| Name | Keyboard path | Keymap | Builds | Bootloader | Firmware |
| --- | --- | --- | --- | --- | --- |
| `crkbd` | `crkbd/rev1` | `vial` | **Two** | `rp2040` through `CONVERT_TO=rp2040_ce` | `.uf2` |

The script builds more keyboards than this table holds. Read the script for the
names of the others. No procedure here flashes them.

The wired **Corne** is `crkbd`, not `corne`. The script refuses the name
`corne`. Nobody confirmed the board of the wired Corne yet. See
[`TODO.md`](TODO.md).

### Why the wired Corne takes two builds

The Corne defines `EE_HANDS`, so it keeps its handedness in the EEPROM of each
half. The flash writes that value, so each half needs a firmware of its own.

The definition sits in the keymap, in `keyboards/crkbd/keymaps/vial/config.h`.
It does not sit beside the keyboard, and that place matters.

`crkbd/rev1` holds no `keymaps` directory. QMK looks beside the keyboard, then
in each directory above it, and it takes the first keymap it finds. Thus
`crkbd/rev1:vial` resolves to `keyboards/crkbd/keymaps/vial`.

`build-my-keyboard.sh` resolves the keymap the same way, and it reads the same
`config.h` files that QMK reads. It asks for a side when it finds `EE_HANDS`,
and it refuses a side when it finds none. Thus the script never guesses which
firmware to build. It cannot tell which half is in the bootloader, so the
handedness caution below still applies.

### Procedure: build and flash the wired Corne

CAUTION: FLASH THE LEFT BUILD TO THE LEFT HALF ONLY.
THE WRONG HANDEDNESS MIRRORS ONE HALF OF THE KEYBOARD.

1. Change to the `vial-qmk` directory.
2. Run `./build-my-keyboard.sh crkbd left`.
3. Disconnect the halves from each other.
4. Put the **left** half into the bootloader. Hold the `BOOT` button, then
   connect the half to the computer.
5. Wait. The build copies the `.uf2` to the `RPI-RP2` drive, then it stops.
6. Run `./build-my-keyboard.sh crkbd right`.
7. Disconnect the left half from the computer.
8. Put the **right** half into the bootloader. Hold the `BOOT` button, then
   connect the half to the computer.
9. Wait. The build copies the `.uf2` to the `RPI-RP2` drive, then it stops.
10. Reconnect the halves.
11. Plug one half into the computer.

`QK_BOOT` also reaches the bootloader, but only on the half that you connect
to the computer. That half runs the keymap. On the wired Corne the key sits on
layer 3, at the bottom-right key of the **right** half. So the left half always
needs the `BOOT` button.

The wired Corne does not define `RP2040_BOOTLOADER_DOUBLE_TAP_RESET`. Thus a
double-tap of reset does nothing on the Corne.

The script picks the make target from the bootloader. The Corne reaches
`rp2040`, so it takes `uf2-split-<side>`. That target passes
`-DINIT_EE_HANDS_<SIDE>`, and that flag writes the handedness.

The script renames each firmware to hold the side, for example
`crkbd_rev1_vial_rp2040_ce_left.uf2`. Without that step both builds write one
name, and the second build overwrites the first.

CAUTION: DO NOT FLASH `totem_vial_left.uf2` OR `totem_vial_right.uf2`.
THE TWO FILES STAND IN THE `vial-qmk` ROOT, WHERE THE CORNE BUILD WRITES ITS OWN
FIRMWARE. COMMIT `bc15637ae9` BROUGHT THEM FROM KEYBOARDHOARDERS UPSTREAM ON
2025-11-05. THEY HOLD THE KEYMAP OF SOMEBODY ELSE, NOT MINE.

For a keyboard that `build-my-keyboard.sh` does not map, run
`./build-keyboard.sh <path> [keymap]`. The keymap defaults to `vial`. That
script takes no side.

Both scripts add the Homebrew ARM and AVR toolchains to `PATH`.
A bare `make` command fails without them. Always use a script.

`./test-build-my-keyboard.sh` tests `build-my-keyboard.sh`. It builds no
firmware, because it puts a fake `make` on `PATH` and reads the target. It also
runs every mapped keyboard against the real tree, so a keyboard that changes
its bootloader or its keymap location cannot go unnoticed.

## The Vial GUI backups — `vial/`

A small repository of its own, on branch `main`. It holds the `.vil` files that
I export from the Vial GUI. Each file is a live keymap, saved from the keyboard.

`2026-08-14-wired.vil` is the **wired Sofle**. I confirmed this from the `uid` field.
It matches `VIAL_KEYBOARD_UID` in `vial-qmk/keyboards/sofle/rev1`. The file has
4 layers and 4 encoder entries.

Remember the difference between the two Vial directories:

| Directory | Purpose |
| --- | --- |
| `vial-qmk/` | Builds the firmware. This is C source code. |
| `vial/` | Keeps the keymap that the Vial GUI wrote to the keyboard. |

The remote is `git@github.com:timmattison/vial.git`. The repository is private.

After the Vial GUI writes a keymap to a keyboard, export the `.vil` file into
this directory, then commit it and push it. A keymap that lives only on the
keyboard has no backup.

## The keymaps that must agree — `scripts/keymap-parity.ts`

The wired Sofle is the source of truth. Its keymap is the newest Sofle `.vil`
export in `vial/`. Two wireless keymaps must carry it:

- The wireless Corne, at every key position that the two keyboards share. The
  wired Sofle holds 58 keys and 2 encoders. The Corne holds 42 keys. So 126
  positions are shared, which is 42 positions on each of 3 layers.
- The wireless Sofle, at every position. The push of each encoder is a key of
  the matrix, so each layer holds 60 positions. The script compares 180
  positions, which is 60 on each of `DEF`, `NAV`, and `SYM`. It also compares
  12 encoder directions, which is 2 directions of 2 encoders on each layer.

The `ADJ` layer holds the Bluetooth keys, and the export holds no such layer.
So the script compares the Sofle `ADJ` layer with the Corne `ADJ` layer, at the
42 positions that the two share. This comparison is strict: each position where
the two layers hold different bindings is a difference. Then the script looks
for a route to the Sofle `ADJ`: a sequence of presses and releases that turns
`ADJ` on. The search follows the layer state of ZMK `5b51501`. The wireless
Sofle pins `128d801`, which adds only a fix of the hold-tap to that commit. A
key resolves from the highest layer that is on, a held key cannot be pressed
again, and the conditional layers settle after each change. `&tog` and `&to`
lock their layer, and a release of `&mo` cannot turn a locked layer off. The
search waits after each step, which defeats each combo of two or more positions,
and it never presses a position that a combo of one position takes. So a route
that it finds is real. The search can miss a route, such as a layer key in the
bindings of a combo, and then the check fails loudly. No route is a difference,
because the Bluetooth keys are then out of reach.

Three repositories hold the keymaps of that rule, and none of them can see the
others. This script reads all three and reports every position where they part.
It reads a fourth repository, `vial-qmk/`, for the hand of each key of the wired
Sofle, in `vial-qmk/keyboards/sofle/rev1/keyboard.json`. A fix of a keymap lands
in `vial/`, `zmk-config-corne/`, or `zmk-config-sofle/`. A fix of a wired hand
lands in `vial-qmk/`. A fix never lands here, because this script only names the
positions, the nodes, and the keys that differ.

The Corne comparison is green. It compares 126 positions and keeps 21
wireless-only keys.

The wireless Sofle comparison is green too. It compares 180 positions and 12
encoder directions, and keeps 0 wireless-only bindings.

### The 7 positions that parted, and how each one settled

They parted once, and commit `7a5cf04` in `zmk-config-corne` closed all 7.
The Corne moved, because the wired Sofle keymap changes only through the Vial
app.

| Layer | Position | The keymaps now agree on | It came from |
| --- | --- | --- | --- |
| NAV | top TAB | `kp GRAVE` | The wired Sofle. The wireless Corne was transparent. |
| NAV | top BSLH | `kp F12` | The wired Sofle. The wireless Corne was transparent. |
| NAV | home S | `kp HOME` | The wired Sofle. The wireless Corne was transparent. |
| NAV | home F | `kp END` | The wired Sofle. The wireless Corne was transparent. |
| NAV | low N | `kp N0` | The wired Sofle. The wireless Corne was transparent. |
| SYM | home J | `kp PLUS` | The wired Sofle. The wireless Corne held `kp EQUAL`. |
| SYM | low M | `kp EQUAL` | The wired Sofle. The wireless Corne held `kp PLUS`. |

`HOME` and `END` take the places of the Alt and Shift home row mods on the Corne
NAV layer. The wired Sofle already behaves that way. Ctrl on `A` survives on
both.

The SYM change puts `-` and `+` side by side on the home row, so the low row
stops being the shifted form of the row above it at that one key. I chose the
same keys on both keyboards over the cleaner pattern on one.

CAUTION: A GREEN `--check` MEANS THE KEYMAP FILES AGREE, NOT THE KEYBOARDS.
THE CORNE CARRIES THE OLD KEYMAP UNTIL I FLASH BOTH HALVES.
THE WIRELESS SOFLE CARRIES THE KEYMAP OF ITS LAST FLASH UNTIL I FLASH ITS RIGHT HALF.
FOR THE FIRST FLASH AFTER timmattison/keyboards#15, DO THE SWITCH PROCEDURE IN `zmk-config-sofle/NOTES.md`.
IF I FLASH ONLY ONE HALF AT THAT TIME, THE HALVES DO NOT CONNECT.

Run a command that gives no `--root` from `~/code/keyboards`:

| Command | Result |
| --- | --- |
| `./scripts/keymap-parity.ts --check` | Compare, and name only what differs |
| `./scripts/keymap-parity.ts --print` | The same, and name each wireless-only binding that it keeps |
| `./scripts/keymap-parity.ts --self-test` | Run the tests for the script itself |
| `./scripts/keymap-parity.ts --check --root ~/code/keyboards` | Compare from a worktree |
| `./scripts/keymap-parity.ts --check --root ~/code/keyboards --keymap PATH` | Compare one Corne keymap file, before it merges |
| `./scripts/keymap-parity.ts --check --root ~/code/keyboards --sofle-keymap PATH` | Compare one wireless Sofle keymap file, before it merges |

`--root` names the directory that holds `vial/`, `zmk-config-corne/`,
`zmk-config-sofle/`, and `vial-qmk/`. It defaults to the parent directory of
the script. The child repositories are gitignored, so git puts none of them in
a worktree of this repository. Give `--root ~/code/keyboards` on each run from
a worktree.
`--keymap` changes the Corne keymap alone, and `--sofle-keymap` changes the
wireless Sofle keymap alone. Neither one removes the need for `--root`.

### The rules of the home row mods

I keep the keyboards the same in their settings too, as far as each firmware
lets me. [`CLAUDE.md`](CLAUDE.md#keep-the-keyboards-in-sync) gives that rule.
So the script also checks the rules of the home row mods
(timmattison/keyboards#10 and #11). The wired Sofle keeps its rules in the
`settings` block of the export. Each wireless keyboard keeps them in four nodes
of `config/homerow-mods.dtsi`, which its keymap includes: `hml` and `hmr` for
Control, Alt, and GUI, and `hsl` and `hsr` for Shift.

Vial holds one Permissive Hold switch for the whole keyboard. The
`bertotrackpad` keymap of the wired Sofle defines `PERMISSIVE_HOLD_SHIFT_ONLY`
in its `config.h`. Then the firmware gives the switch to its Shift mod-taps
only (`vial-qmk/quantum/permissive_hold_shift_only.h`). So a fast "smile"
types "smile" on all three keyboards, and a fast `J`+`1` still types "!"
(issue timmattison/keyboards#35). The script reads the flag with the C
preprocessor (`cc -dM -E`), so a define in a comment or under `#if 0` does not
count. `WIRED_PERMISSIVE_HOLD_MOD_TAPS` in the script repeats which mod-taps
the flag keeps.

| Vial setting | The wireless nodes must have |
| --- | --- |
| 23, Hold On Other Key Press, on | `flavor = "hold-preferred"` on each node, which is also the ZMK default of a node with no flavor |
| 22, Permissive Hold, on, with 23 off | With `PERMISSIVE_HOLD_SHIFT_ONLY`: `flavor = "balanced"` on `hsl` and `hsr`, and `flavor = "tap-preferred"` on `hml` and `hmr`. With no flag: `flavor = "balanced"` on each node |
| 22 and 23, both off | `flavor = "tap-preferred"` on each node |
| 24, Retro Tapping, on | `retro-tap` |
| 26, Chordal Hold, on | `hold-trigger-key-positions` with each key of the other hand and each thumb, and no key of the own hand, and `hold-trigger-on-release`. The wired firmware must give each thumb the hand `*`, and each other key the hand of its half, in `vial-qmk/keyboards/sofle/rev1/keyboard.json` |
| 27, Flow Tap, 0 | No `global-quick-tap` and no `require-prior-idle-ms` |

Each rule agrees in both directions. A setting that is off in Vial must be off
in each node too. The hands of the wired firmware are the exception. QMK reads
them only when Chordal Hold is on, so the script compares them only then. A key
with no hand is a difference too, because QMK then guesses the hand from the
geometry. The flavor is one value that the two switches 22 and 23 give,
and the flavor of the node must equal it. So `tap-unless-interrupted` never
agrees. QMK decides Hold On Other Key Press on the press of the next key,
before the release that Permissive Hold waits for. So setting 23 wins when
both are on. The script compares no millisecond value, such as the
tapping term. QMK and ZMK count those times in different ways, so the values
do not translate. The on and off state of each rule does.

The home row check is red until the wired Sofle has Permissive Hold and
Chordal Hold on, and the firmware with the hand `*` on each thumb and the
Shift-only Permissive Hold. The old firmware gives no hand to any key.
[`TODO.md`](TODO.md) gives the steps.

The exit code is the answer, and each code means one thing. The comparisons of
the wireless Sofle did not change the meaning of a code:

| Code | Meaning |
| --- | --- |
| 0 | Each comparison matches, a route reaches the Sofle `ADJ`, each home row mod node agrees with each setting, and each wired hand is right for Chordal Hold. |
| 1 | A comparison differs, no route reaches the Sofle `ADJ`, a home row mod node differs from a setting, or a wired hand is wrong. The positions, the nodes, and the keys stand on stderr. |
| 2 | The script could not answer. Bad usage, bad input, or a file it cannot read. |

A caller must be able to tell 1 from 2. Parted keymaps are a keyboard to fix, and
a script that could not answer is a script to fix.

The script fails closed. Each of these stops the run with exit code 2:

- A QMK keycode with no translation.
- A Corne or wireless Sofle keymap file that the script cannot read.
- A keymap that the devicetree reader cannot read. The reader stops on a
  conditional directive such as `#ifdef`, because it evaluates none.
- A block that changes the keymap, the conditional layers, the combos, or a
  sensor behavior of an encoder from outside the block that holds it, such as
  `&label { ... };` on a layer or a second `/ { keymap { ... }; };`. The
  block can stand in the keymap file or in a file that it includes in quotes.
  The devicetree compiler merges the blocks, but the reader does not, so it
  cannot read the result. Such a node inside a `&label { ... };` block stops
  the run too. A sensor behavior that ZMK builds in, such as `inc_dec_kp`, has
  its node in ZMK. An override of any of its labels, such as
  `&inc_dec_cp { ... };`, or a root block at the path of its node stops the
  run too.
- A keymap, conditional layers, or combos node that stands in a file that the
  keymap includes in quotes. The reader reads these nodes only in the keymap
  file, so a node in an included file is a node that nobody reads.
- A file that the keymap includes in quotes, at any depth, that the script
  cannot read.
- A keymap whose layer names are not the ones that the script expects. The
  vendor keymap of the wireless Sofle is one.
- A Corne layer without 42 bindings, or a wireless Sofle layer without 60.
- A layer of the wireless Sofle whose encoder bindings the script cannot resolve.
- A layer key or a conditional layer that names a layer that the keymap does
  not hold, or a name that no `#define` gives a number.
- A conditional layer or a combo that the script cannot read, such as a key
  position past the last position.
- Conditional layers that never settle, because ZMK then turns layers on and
  off without end.
- A route search that passes its limit of states, because it then has no
  answer.
- An export that holds fewer layers than the script compares.
- An export whose `uid` is not the Sofle's.
- A Sofle export whose name does not start with its ISO date.
- A wired keymap that reaches a layer the script does not know.
- An export with no `settings` block, or with no Vial setting 22, 23, 24, 26,
  or 27, or with a value that is not a whole number. A missing setting must not
  read as off.
- A home row mod node that the script cannot find or read: no node with the
  label `hml`, `hmr`, `hsl`, or `hsr` in the keymap or in a file that it
  includes in quotes,
  a label on two nodes, a node that is not a hold-tap, a block such as
  `&hml { ... };` that changes a node from outside it, a second root block
  `/ { behaviors { ... }; };` at the path of a node, in the keymap or in an
  included file, an override of a node that holds it, or a trigger position
  that no `#define` gives.
- A `keyboard.json` of the wired Sofle firmware that the script cannot read:
  a missing file, a file that is not JSON, no `layouts`, a first layout that
  does not hold the 60 cells of the Sofle once each, a key with no matrix of
  two whole numbers, or a `hand` that is not `L`, `R`, or `*`.
- A `config.h` of the wired keymap
  (`vial-qmk/keyboards/sofle/keymaps/bertotrackpad/config.h`) that is missing,
  or that `cc -dM -E` cannot read. A missing file must not read as "no flag".
- An `#include` that names no file in quotes or in angle brackets.
- An option that carries no value, such as `--root` with nothing after it.
- An argument that the script does not read: an unknown option, a second mode,
  a word that follows no option, or an option that stands twice. A misspelled
  `--sofle-keymaps` thus stops the run and does not skip the Sofle.

A comparison that quietly skips a key reports "clean" for the wrong reason.

A failure prints one line, and no stack. Set `KEYMAP_PARITY_STACK` to `1` to see
the stack of a failure that needs it.

CAUTION: THE SCRIPT COMPARES ONLY THE NEWEST `.vil` FILE THAT CARRIES THE SOFLE `uid`.
NAME EVERY SOFLE EXPORT `YYYY-MM-DD-*`, BECAUSE THE DATE IS WHAT MAKES IT THE NEWEST.
AN EXPORT OF ANOTHER KEYBOARD IS NEVER COMPARED, BECAUSE THE `uid` KEEPS IT OUT.

A Sofle export with no date stops the run and names the file. An undated name
sorts after every dated one, so it would take the newest place by accident.

The 21 positions where the wired Sofle is transparent and the Corne holds a key
are correct, and the script prints them as kept. Two of them are layer keys.
`&mo 4` on the left inner thumb of `SYM` is the only route to `EXTRA`. `&mo 3`
on the right inner thumb of `NAV` is one route to `ADJ`. The other route is a
conditional layer: `NAV` and `SYM` together turn on `ADJ`. `NOTES.md` in
`zmk-config-corne` gives the route to each layer.

## The claims of this README — `scripts/readme-claims.ts`

The keyboard table and the firmware names are claims about `vial-qmk`. The
two-file count is a claim about `vial-qmk`, `zmk-config-corne`, and
`zmk-config-sofle`. The paths of the lists of the wireless Corne section are
claims about `zmk-config-corne`. The paths of the lists of the wireless Sofle
section are claims about `zmk-config-sofle`. A path is a backticked word with a
slash. A backticked word inside a relative link is the exception. It claims the
file that the link opens, in this repository, whatever the word holds. This
script parses the README as CommonMark, as GitHub renders it, and it compares
every path against the tree.

It reads the `vial` branch of `vial-qmk` through a detached worktree of its own,
so it changes nothing in `vial-qmk`. It compiles no firmware. It puts a fake
`make` on `PATH` and reads the target that `build-my-keyboard.sh` chose. It
reads the `build.yaml` of each wireless keyboard for the shields that GitHub
Actions builds. It reads `zmk-config-corne` and `zmk-config-sofle` from the
working tree, on the branch that stands there. It reads a path of a relative
link beside the README that it checks, also when that README stands in a
worktree.

`./check-readme.sh` runs this script against `~/code/keyboards`. Run
`pnpm install` once in `~/code/keyboards` before the first run. The script needs
the Markdown parser that this command installs. Without it, the script stops
with exit code 2 and tells you to run the command.

The exit code is the answer, and each code means one thing:

| Code | Meaning |
| --- | --- |
| 0 | Every claim matches the tree. |
| 1 | A claim differs. Each one stands on stderr. |
| 2 | The script could not answer. |

The script holds two lists: the keyboards with a row in the keyboard table, and
the keyboards that the table leaves out. A keyboard that `build-my-keyboard.sh`
maps and neither list holds stops the run. So a new keyboard never goes
undocumented in silence.

A `build.yaml` that is absent or that cannot be read stops the run with exit
code 2, and the message names `--root`. Each bullet of the two-file section
names its keyboard in bold. A Corne bullet or a Sofle bullet must say "wired"
or "wireless", because I own two of each. A bare "Corne" or "Sofle" stops the
run.

The script keeps no list of the paths. It reads every list of the wireless
Corne section and of the wireless Sofle section, whatever its mark, and wherever
it stands, even in a block quote. It takes each backticked word of a list that
holds a slash, and holds no `<`, no `@`, and no empty segment. Each of those
words must name a file that stands in the repository of its section:
`zmk-config-corne` for the Corne, `zmk-config-sofle` for the Sofle. The slash
keeps `nice_view` and `CorneWireless` out, because a shield and a Bluetooth
name hold no slash. A backticked word that holds whitespace is a command. Its
first word is the claim, and only when that word passes the same rules. So
`./scripts/flash.ts --status` claims `./scripts/flash.ts`, and
`git -C zmk-config-sofle status` claims nothing, because `git` holds no slash.
A backticked word inside a relative link is a claim about this repository,
because GitHub resolves that link against this repository. The claim is the path
of the URL, the file that GitHub opens, with no `#fragment` and no `?query`. The
word is a second claim when it names another file. So the link to
`scripts/bump-zmk.ts` in the Sofle list must open a file beside this README. The
script reads an inline link and each form of reference. A link with a scheme, a
link that starts with `//` or `#`, and an empty link leave the word a claim
about the repository of the section. The `<` keeps
`firmware/<date>-<short hash>/` out, because the first word of that span is a
template and no file carries it. The board name `nice_nano@2.0.0//zmk` holds a
slash, and the two other marks keep it out. The `@` comes before the revision of
a board, and a path holds no empty segment. A section with no list, and lists
with no path of the repository of the section, both stop the run. A code span of
a list that wraps to the next line stops the run as well. A fenced code block
holds no claim, because a `#` line or a `- ` line inside one is code. So a new
backticked word with a slash in a list of those sections never goes unchecked.
Outside a relative link, a file at the root of a repository, such as
`build.yaml`, holds no slash, and the script does not check it. The link to
`NOTES.md` below the list goes unchecked as well, because it stands outside the
list. A section that is absent also stops the run, so a missing Sofle section
never reads as clean.

An argument that the script does not read stops the run with exit code 2, as
in `keymap-parity.ts`. A misspelled `--branchh main` thus stops the run and
does not check the `vial` branch in its place.

## The ZMK pin of both wireless keyboards — `scripts/bump-zmk.ts`

Both wireless keyboards build ZMK from the fork
[timmattison/zmk](https://github.com/timmattison/zmk). The fork holds a fix of
the hold-tap that zmkfirmware/zmk does not hold. The wireless Sofle moved to the
fork with timmattison/zmk-config-sofle#11. Each repository pins ZMK at a full
hash, at two places that must agree:

| File | Value |
| --- | --- |
| `config/west.yml` | The `revision` of the project `zmk`. West gets the ZMK source from it. |
| `.github/workflows/build.yml` | The ref after `@` in the `uses:` value of the `build` job. GitHub Actions gets the build workflow from it. |

A full hash holds the firmware still. A new commit of the fork changes no build
until I move the pin. A branch name changes the next build with no change in
the repository, and the history of the repository no longer tells which ZMK a
build used.

This script moves the four pins in one run:

```bash
./scripts/bump-zmk.ts                  # Move each pin to the head of main of the fork.
./scripts/bump-zmk.ts --check          # Say whether each pin is at that head. Change nothing.
./scripts/bump-zmk.ts --branch NAME    # Use the head of a different branch of the fork.
./scripts/bump-zmk.ts --sofle DIR      # Change the Sofle checkout in DIR, for example a worktree.
```

`--corne DIR` names the Corne checkout in the same way. `--root DIR` names the
directory that holds both checkouts.

The script changes the four values and no other byte. It commits nothing,
pushes nothing, and changes no comment. After a bump:

1. Commit and push each repository that changed.
2. Get a green build of each one. The `zmk-tests` job of `zmk-config-corne`
   runs the real ZMK tests of the home row mods on the new pin.
3. Flash both halves of each keyboard from one build. For the wireless Sofle,
   run `./scripts/flash.ts both` in `zmk-config-sofle`, which flashes the left
   half first.

The script refuses each of these. It then changes no file in either
repository:

- A pin that does not come from the fork. A move from zmkfirmware/zmk to the
  fork is a decision, so I make it by hand.
- A file to change that holds changes that are not committed.
- A move backward. If the new commit is an ancestor of an old pin, the new pin
  drops commits that the old pin holds.

A new commit that is not a descendant of an old pin gives a note, not a
refusal, because a squash merge gives that result. For example, the fix of the
hold-tap merged into `main` of the fork as the squash merge `128d801`. A bump
from `a3df7cd`, the last head of the branch of that fix, gives this note.

An old pin that the fork does not give, such as a deleted branch, also gives a
note, because the script cannot find its order. Each other failure to fetch an
old pin, such as a failure of the network, stops the run. To find the order of
two commits, the script fetches the history of the fork, with no files, into a
temporary repository. That fetch is about 1 MB.

| Code | Meaning |
| --- | --- |
| 0 | Each pin names the hash. For `--check`: each pin is at the head. |
| 1 | For `--check` only: a pin is not at the head. Each one is on stdout. |
| 2 | The script could not do it, and it changed no file. The reason is on stderr. |

The script needs the YAML parser that `pnpm install` installs in
`~/code/keyboards`. `./scripts/bump-zmk.ts --self-test` runs its tests.

## The upstream mirror — `qmk_firmware/`

A fork of upstream QMK on branch `master`. It holds no commit of mine, and it
holds only the `default` crkbd keymap. I build nothing from it. It is a
reference copy. All of my QMK work lives in `vial-qmk`.
