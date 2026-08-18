# Keyboards

This directory holds every keyboard firmware repository that I use.
Start here. The full path is `~/code/keyboards`.

This map is a private repository of its own, `git@github.com:timmattison/keyboards.git`.
It tracks this file, [`TODO.md`](TODO.md), `scripts/`, and the two root scripts
`check-parity.sh` and `check-readme.sh`. Each child directory below keeps its
own history and its own remote, and `.gitignore` excludes every one of them.

[`TODO.md`](TODO.md) holds the open tasks. Read it before every build and
every flash.

A script lives here only when it is about two children at the same time. No
child repository can hold such a script, because no child can see its sibling.
[`scripts/keymap-parity.ts`](scripts/keymap-parity.ts) and
[`scripts/readme-claims.ts`](scripts/readme-claims.ts) are the two scripts of
that kind today.

## Which repository do I want?

| I want to change this | Go to | Read this first |
| --- | --- | --- |
| The **wireless** Corne | `zmk-config-corne/` | [`zmk-config-corne/NOTES.md`](zmk-config-corne/NOTES.md) |
| The firmware of a **wired** keyboard | `vial-qmk/` | `vial-qmk/build-my-keyboard.sh` |
| The **keymap** of the wired Sofle, through the Vial GUI | `vial/` | [`vial/README.md`](vial/README.md) |
| Nothing | `qmk_firmware/` | It is a plain upstream mirror. |

CAUTION: I OWN TWO CORNES, AND EACH ONE USES A DIFFERENT REPOSITORY.
THE WIRELESS CORNE RUNS ZMK. THE WIRED CORNE RUNS QMK.
A CHANGE IN THE WRONG REPOSITORY DOES NOTHING TO THE KEYBOARD IN MY HANDS.

### I remember a left file and a right file. Which keyboard was that?

Three of my keyboards give two files:

- The **wireless Corne** gives `corne_left` and `corne_right`, from GitHub Actions.
- The **wired Corne** gives a left build and a right build. It defines `EE_HANDS`.
- The **Totem** gives a left build and a right build. It defines `EE_HANDS` as well.

## The wireless Corne — `zmk-config-corne/`

ZMK, not QMK. Remote is `git@github.com:timmattison/zmk-config-corne.git`.

- Controllers are `nice_nano_v2`. Displays are `nice_view`.
- The Bluetooth name is `CorneWireless`.
- ZMK Studio is on, and only the **left** half talks to it over USB.
- GitHub Actions builds the firmware. I do not build it on this machine.
- `scripts/get-firmware.ts` in that repository gets the newest green firmware
  into `firmware/<date>-<short hash>/`, with a manifest that names the commit.
- The keymap is `config/corne.keymap`. The options are `config/corne.conf`.

[`NOTES.md`](zmk-config-corne/NOTES.md) in that repository gives the layers, the
thumb keys that reach each layer, the home row mods, the reason for each option,
and the procedures for ZMK Studio and for a firmware flash.

The `README.md` in that repository came from KeyboardHoarders upstream.
It is not mine. Read `NOTES.md` instead.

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

`2026-08-14-wired.vil` is the **Sofle**. I confirmed this from the `uid` field.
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

## The two keymaps that must agree — `scripts/keymap-parity.ts`

The wired Sofle and the wireless Corne must carry the same keymap at every key
position the two keyboards share. The Sofle holds 58 keys and 2 encoders. The
Corne holds 42 keys. So 126 positions are shared, which is 42 positions on each
of 3 layers.

Two repositories hold the two halves of that rule, and neither one can see the
other. This script reads both and reports every position where they part.

`--check` is green. It compares 126 positions and keeps 21 wireless-only keys.

The two keymaps live in their own repositories, `vial/` and `zmk-config-corne/`.
A fix lands in one of those, never here. This script only names the positions.

### The 7 positions that parted, and how each one settled

They parted once, and commit `7a5cf04` in `zmk-config-corne` closed all 7.
The Corne moved, because the Sofle keymap changes only through the Vial app.

| Layer | Position | The keymaps now agree on | It came from |
| --- | --- | --- | --- |
| NAV | top TAB | `kp GRAVE` | The Sofle. The Corne was transparent. |
| NAV | top BSLH | `kp F12` | The Sofle. The Corne was transparent. |
| NAV | home S | `kp HOME` | The Sofle. The Corne was transparent. |
| NAV | home F | `kp END` | The Sofle. The Corne was transparent. |
| NAV | low N | `kp N0` | The Sofle. The Corne was transparent. |
| SYM | home J | `kp PLUS` | The Sofle. The Corne held `kp EQUAL`. |
| SYM | low M | `kp EQUAL` | The Sofle. The Corne held `kp PLUS`. |

`HOME` and `END` take the places of the Alt and Shift home row mods on the Corne
NAV layer. The Sofle already behaves that way. Ctrl on `A` survives on both.

The SYM change puts `-` and `+` side by side on the home row, so the low row
stops being the shifted form of the row above it at that one key. I chose the
same keys on both keyboards over the cleaner pattern on one.

CAUTION: A GREEN `--check` MEANS THE TWO KEYMAP FILES AGREE, NOT THE TWO KEYBOARDS.
THE CORNE CARRIES THE OLD KEYMAP UNTIL I FLASH BOTH HALVES.

Run a command that gives no `--root` from `~/code/keyboards`:

| Command | Result |
| --- | --- |
| `./scripts/keymap-parity.ts --check` | Compare, and name only what differs |
| `./scripts/keymap-parity.ts --print` | The same, and print every position |
| `./scripts/keymap-parity.ts --self-test` | Run the tests for the script itself |
| `./scripts/keymap-parity.ts --check --root ~/code/keyboards` | Compare from a worktree |
| `./scripts/keymap-parity.ts --check --root ~/code/keyboards --keymap PATH` | Compare one keymap file, before it merges |

`--root` names the directory that holds `vial/` and `zmk-config-corne/`. It
defaults to the parent directory of the script. The child repositories are
gitignored, so a worktree of this repository holds no `vial/` directory. Every
run from a worktree needs `--root ~/code/keyboards`. `--keymap` changes the
wireless side alone, so it never removes the need for `--root`.

The script compares the keymap only. It reads no timing value. The Sofle timing
lives in the `settings` and `tap_dance` blocks of the export. The Corne timing
lives in the `hm` behavior and in `corne.conf`. The two firmwares write timing in
forms that no comparison can line up, so the script leaves timing alone.

The exit code is the answer, and each code means one thing:

| Code | Meaning |
| --- | --- |
| 0 | The two keymaps match at every shared position. |
| 1 | They differ. The positions stand on stderr. |
| 2 | The script could not answer. Bad usage, bad input, or a file it cannot read. |

A caller must be able to tell 1 from 2. Parted keymaps are a keyboard to fix, and
a script that could not answer is a script to fix.

The script fails closed. Each of these stops the run with exit code 2:

- A QMK keycode with no translation.
- A keymap that is missing a layer.
- A layer without 42 bindings.
- An export that holds fewer layers than the script compares.
- An export whose `uid` is not the Sofle's.
- A Sofle export whose name does not start with its ISO date.
- A wired keymap that reaches a layer the script does not know.
- An option that carries no value, such as `--root` with nothing after it.

A comparison that quietly skips a key reports "clean" for the wrong reason.

A failure prints one line, and no stack. Set `KEYMAP_PARITY_STACK` to `1` to see
the stack of a failure that needs it.

CAUTION: THE SCRIPT COMPARES ONLY THE NEWEST `.vil` FILE THAT CARRIES THE SOFLE `uid`.
NAME EVERY SOFLE EXPORT `YYYY-MM-DD-*`, BECAUSE THE DATE IS WHAT MAKES IT THE NEWEST.
AN EXPORT OF ANOTHER KEYBOARD IS NEVER COMPARED, BECAUSE THE `uid` KEEPS IT OUT.

A Sofle export with no date stops the run and names the file. An undated name
sorts after every dated one, so it would take the newest place by accident.

The 21 positions where the Sofle is transparent and the Corne holds a key are
correct, and the script prints them as kept. Two of them carry the only route to
a layer. `NOTES.md` in `zmk-config-corne` names them.

## The claims of this README — `scripts/readme-claims.ts`

The keyboard table, the firmware names, and the two-file count are claims about
`vial-qmk`. This script compares every one of them against the tree. It reads
the `vial` branch through a detached worktree of its own, so it changes nothing
in `vial-qmk`. It compiles no firmware. It puts a fake `make` on `PATH` and
reads the target that `build-my-keyboard.sh` chose.

`./check-readme.sh` runs this script against `~/code/keyboards`.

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

## The upstream mirror — `qmk_firmware/`

A fork of upstream QMK on branch `master`. It holds no commit of mine, and it
holds only the `default` crkbd keymap. I build nothing from it. It is a
reference copy. All of my QMK work lives in `vial-qmk`.
