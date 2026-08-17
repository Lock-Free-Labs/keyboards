# Keyboards

This directory holds every keyboard firmware repository that I use.
Start here. The full path is `~/code/keyboards`.

This map is a private repository of its own, `git@github.com:timmattison/keyboards.git`.
It tracks this file, [`TODO.md`](TODO.md), and `scripts/`. Each child directory
below keeps its own history and its own remote, and `.gitignore` excludes every
one of them.

[`TODO.md`](TODO.md) holds the open tasks. One task is open today: nobody
confirmed which RP2040 board the wired Corne carries.

A script lives here only when it is about two children at the same time. No
child repository can hold such a script, because no child can see its sibling.
[`scripts/keymap-parity.ts`](scripts/keymap-parity.ts) is the one script of
that kind today.

## Which repository do I want?

| I want to change this | Go to | Read this first |
| --- | --- | --- |
| The **wireless** Corne | `zmk-config-corne/` | [`zmk-config-corne/NOTES.md`](zmk-config-corne/NOTES.md) |
| The firmware of a **wired** keyboard: Totem, Corne, Sofle, Lotus58, Lily58 | `vial-qmk/` | `vial-qmk/build-my-keyboard.sh` |
| The **keymap** of the wired Sofle, through the Vial GUI | `vial/` | [`vial/README.md`](vial/README.md) |
| Nothing | `qmk_firmware/` | It is a plain upstream mirror. |

CAUTION: I OWN TWO CORNES, AND EACH ONE USES A DIFFERENT REPOSITORY.
THE WIRELESS CORNE RUNS ZMK. THE WIRED CORNE RUNS QMK.
A CHANGE IN THE WRONG REPOSITORY DOES NOTHING TO THE KEYBOARD IN MY HANDS.

### I remember a left file and a right file. Which keyboard was that?

Two of my keyboards give two files. The wireless Corne gives `corne_left` and
`corne_right`, from GitHub Actions. The wired **Totem** gives a left build and a
right build, because it defines `EE_HANDS`. No other keyboard of mine does.

## The wireless Corne — `zmk-config-corne/`

ZMK, not QMK. Remote is `git@github.com:timmattison/zmk-config-corne.git`.

- Controllers are `nice_nano_v2`. Displays are `nice_view`.
- The Bluetooth name is `CorneWireless`.
- ZMK Studio is on, and only the **left** half talks to it over USB.
- GitHub Actions builds the firmware. I do not build it on this machine.
- The keymap is `config/corne.keymap`. The options are `config/corne.conf`.

[`NOTES.md`](zmk-config-corne/NOTES.md) in that repository gives the layers, the
thumb keys that reach each layer, the home row mods, the reason for each option,
and the procedures for ZMK Studio and for a firmware flash.

The `README.md` in that repository came from KeyboardHoarders upstream.
It is not mine. Read `NOTES.md` instead.

## The wired keyboards — `vial-qmk/`

Vial and QMK. Remote is `git@github.com:timmattison/vial-qmk.git`.
The branch is `vial`, not `master`.

`build-my-keyboard.sh` is the list of what I actually build:

| Name | Keyboard path | Keymap | Builds | Note |
| --- | --- | --- | --- | --- |
| `totem` | `geigeigeist/totem` | `vial` | **Two** | It defines `EE_HANDS`. Read the section below. |
| `crkbd` | `crkbd/rev1` | `vial` | One | The **wired** Corne. Needs `CONVERT_TO=rp2040_ce`, and nobody confirmed that board yet — see [`TODO.md`](TODO.md) |
| `sofle` | `sofle/rev1` | `bertotrackpad` | One | Needs `CONVERT_TO=rp2040_ce` |
| `lotus58` | `tweetydabird/lotus58` | `vial` | One | |
| `lily58` | `lily58/r2g` | `vial` | One | An older `kbh` keymap also exists |

### Why the Totem takes two builds

`keyboards/geigeigeist/totem/config.h` defines `EE_HANDS`. Thus the Totem keeps
its handedness in the emulated EEPROM of each half. The build writes that value,
so each half needs a firmware of its own. This is the keyboard that gives me a
left file and a right file. No other wired keyboard of mine defines `EE_HANDS`.

`build-my-keyboard.sh` reads the same `config.h` files that QMK reads. It asks
for a side when it finds `EE_HANDS`, and it refuses a side when it finds none.
Thus the script never guesses, and I cannot flash a mirrored half by accident.

### Procedure: build a wired keyboard that takes one build

1. Change to the `vial-qmk` directory.
2. Run `./build-my-keyboard.sh <name>`, for example `./build-my-keyboard.sh sofle`.
3. Find the `.uf2` file in the repository root.
4. Put one half into the bootloader, then copy the file to the drive.
5. Do the same steps for the other half.

### Procedure: build and flash the Totem

CAUTION: FLASH THE LEFT BUILD TO THE LEFT HALF ONLY.
THE WRONG HANDEDNESS MIRRORS ONE HALF OF THE KEYBOARD.

1. Change to the `vial-qmk` directory.
2. Run `./build-my-keyboard.sh totem left`.
3. Plug the **left** half into the computer.
4. Double-tap the reset button on the XIAO. The window is 500 ms.
5. Wait. The build copies the firmware to the `RPI-RP2` drive itself.
6. Run `./build-my-keyboard.sh totem right`, then repeat steps 3 thru 5.

A side runs the `uf2-split-left` or the `uf2-split-right` make target. That
target builds the firmware and then flashes it. It waits for the drive, so
step 2 comes before step 3.

`QK_BOOT` also reaches the bootloader. It sits on the `ADJUST` layer, at the
top-left key.

The script renames each firmware to hold the side, for example
`geigeigeist_totem_vial_left.uf2`. Without that step both builds write one name,
and the second build overwrites the first.

CAUTION: DO NOT FLASH `totem_vial_left.uf2` OR `totem_vial_right.uf2`.
COMMIT `bc15637ae9` BROUGHT THEM FROM KEYBOARDHOARDERS UPSTREAM ON 2025-11-05.
THEY HOLD THE KEYMAP OF SOMEBODY ELSE, NOT MINE.

The Totem and the wired Corne define `EE_HANDS`, so each half needs its own
run. Name the side, and run the script twice:

```
./build-my-keyboard.sh crkbd left
./build-my-keyboard.sh crkbd right
```

A sided run also flashes that half, and it waits for the half to appear as a
UF2 drive. The file that it keeps carries the side, such as
`crkbd_rev1_vial_rp2040_ce_left.uf2`.

For a keyboard that is not in the list, run `./build-keyboard.sh <path> [keymap]`.
The keymap defaults to `vial`. That script takes no side.

Both scripts add the Homebrew ARM and AVR toolchains to `PATH`.
A bare `make` command fails without them. Always use a script.

`./test-build-my-keyboard.sh` tests `build-my-keyboard.sh`. It builds no
firmware, because it puts a fake `make` on `PATH` and reads the target.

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
position the two keyboards share. Today they do not. The Sofle holds 58 keys and
2 encoders. The Corne holds 42 keys. So 126 positions are shared, which is 42
positions on each of 3 layers.

Two repositories hold the two halves of that rule, and neither one can see the
other. This script reads both and reports every position where they part.

`--check` is red today. It reports 7 positions that differ:

| Layer | Position | Wired Sofle | Wireless Corne |
| --- | --- | --- | --- |
| NAV | top TAB | `kp GRAVE` | `trans` |
| NAV | top BSLH | `kp F12` | `trans` |
| NAV | home S | `kp HOME` | `trans` |
| NAV | home F | `kp END` | `trans` |
| NAV | low N | `kp N0` | `trans` |
| SYM | home J | `kp PLUS` | `kp EQUAL` |
| SYM | low M | `kp EQUAL` | `kp PLUS` |

The DEF layer matches at all 42 positions, so no row and no half is out of line.
The two keymaps live in their own repositories, `vial/` and `zmk-config-corne/`.
A fix lands in one of those, never here. This script only names the positions.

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

## The upstream mirror — `qmk_firmware/`

A fork of upstream QMK on branch `master`. It holds no commit of mine, and it
holds only the `default` crkbd keymap. I build nothing from it. It is a
reference copy. All of my QMK work lives in `vial-qmk`.
