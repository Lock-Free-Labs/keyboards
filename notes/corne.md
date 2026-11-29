# Notes on this setup

These are my notes, not the upstream ones. The upstream is KeyboardHoarders.
This file records what my wireless Corne actually is, and why. The notes of the
wireless Sofle are in [`sofle.md`](sofle.md). [`home-row-mods.md`](home-row-mods.md)
holds the home row mods of both keyboards. This repository holds both keyboards.
[The upstream of this keyboard](#the-upstream-of-this-keyboard) tells how to
take a change of the upstream.

## Hardware

| Part | What I use |
| --- | --- |
| Controller | A nice!nano v2, one in each half. The board target is `nice_nano@2.0.0//zmk` |
| Display | `nice_view`, through `nice_view_adapter`, on both halves |
| Shields | `corne_left` and `corne_right` |
| Layout | 3 rows of 6 columns for each half, plus 3 thumb keys for each half |
| Bluetooth name | `CorneWireless` |

## Build targets

`build.yaml` holds the build targets of both wireless keyboards, and one
`settings_reset` target serves both. It makes these three firmware files of the
Corne through GitHub Actions:

| Target | Purpose |
| --- | --- |
| `corne_left` | The left half. It adds the `studio-rpc-usb-uart` snippet, so ZMK Studio works over USB. |
| `corne_right` | The right half. It has no Studio snippet. |
| `settings_reset` | A recovery image. Flash it to erase the saved Bluetooth profiles and every ZMK Studio change. |

Only the **left** half talks to ZMK Studio. Plug the left half into the computer.

### The board name carries a revision and a variant

`config/west.yml` followed ZMK `main`, so the Corne took Zephyr 4.1 when ZMK
did. It now pins a commit of a fork, which is ZMK `main` plus one fix. One pin
serves both keyboards. See [The fork of ZMK](#the-fork-of-zmk). A board name now reads as
`board@revision/soc/variant`, and the old name `nice_nano_v2` no longer
resolves.

| Was | Is |
| --- | --- |
| `nice_nano_v2` | `nice_nano@2.0.0//zmk` |

The empty field between the two slashes is the SoC, which one board of this
kind does not need. `nice_nano//zmk` also works, because 2.0.0 is the default
revision today. I write the revision out, because a new default builds
firmware for another controller without a word.

Only boards changed. `corne_left`, `corne_right`, `nice_view`,
`nice_view_adapter`, `settings_reset`, and the `studio-rpc-usb-uart` snippet
all keep their names.

The artifact names hold the board name, so they changed too. The `firmware`
artifact of a green run holds the two files of the Sofle as well. The
`settings_reset` file serves both keyboards. The artifact holds these three
files of the Corne:

| File | Flash it to |
| --- | --- |
| `corne_left nice_view_adapter nice_view-nice_nano@2.0.0__zmk-zmk.uf2` | The left half |
| `corne_right nice_view_adapter nice_view-nice_nano@2.0.0__zmk-zmk.uf2` | The right half |
| `settings_reset-nice_nano@2.0.0__zmk-zmk.uf2` | Either half, to erase the Bluetooth profiles and every Studio change |

Each `/` of the board name becomes one `_` in a file name. This board name holds
two slashes, because the SoC field between them is empty, so a file name holds
`__`. Read the shield at the front of the name to tell the two halves apart.

### The fork of ZMK

`config/west.yml` pins ZMK to the commit `timmattison/zmk@128d801`, on `main` of
https://github.com/timmattison/zmk, a fork of zmkfirmware/zmk. That commit is
ZMK `main` plus a fix of the hold-tap and its tests. This repository holds one
pin, and it builds both keyboards. Only `config/west.yml` and the `build` job
hold the hash of the pin. `scripts/bump-zmk.ts` changes both. Before the
move into this repository, the Corne pinned `timmattison/zmk@a3df7cd`, the same
fix with fewer tests. The two commits differ only in `app/tests/hold-tap`, so
the Corne builds the same firmware source. [The fork of ZMK](sofle.md#the-fork-of-zmk)
in the notes of the Sofle gives the commits of the fork.

The reason: ZMK has a defect in the hold-tap. The home row mods use
`hold-trigger-on-release`. ZMK counted the release of a key that went down
before the home row key. That is a roll into the home row key. For example,
"use?" typed "usef/". `E` went down first, and `F` went down while `E` was
still down. `E` came up while `F` was down. ZMK counted that release as the
first other key, and `F` became a hold when `/` came next. The fix: a release
counts only when the hold-tap captured the press of that key, so only a key
that went down after the hold-tap counts. The 5 rollover cases in `tests/` fail
without the fix. See [The tests of the rules](home-row-mods.md#the-tests-of-the-rules).

The pin is a full hash, not a branch name. With a branch name, a new commit of
the fork changes the firmware with no change in this repository. The `build`
job in `.github/workflows/build.yml` takes the workflow file of the fork at the
same hash, so the build tools match the source.

The pin does not hold Zephyr. `app/west.yml` of ZMK names the Zephyr branch
`v4.1.0+zmk-fixes`, not a commit. Thus a new commit on that branch can change
the firmware and the tests with no change here.

To follow upstream `main`:

1. Merge zmkfirmware/zmk `main` into `main` of the fork.
2. Run the ZMK hold-tap tests of the fork, then push `main` of the fork.
3. Run `./scripts/bump-zmk.ts`. It puts the full hash of the new head in
   `config/west.yml` and in the `uses:` line of the `build` job in
   `.github/workflows/build.yml`.
4. Run `./scripts/firmware-test.ts`, and get a green build.

Step 3 moves the pin of both keyboards, so no second pin needs a change.

No pull request to zmkfirmware/zmk exists yet. When ZMK takes the same fix, this
repository can go back to zmkfirmware/zmk. Set the remote and the revision of
`zmk` in `config/west.yml` back, and remove the remote `timmattison`. Set the
`uses:` line of the `build` job back to the workflow file of zmkfirmware/zmk.

## Configuration and the reason for each option

`config/corne.conf`:

| Option | Value | Reason |
| --- | --- | --- |
| `CONFIG_BT_CTLR_TX_PWR_PLUS_8` | `y` | Radio power of +8 dBm. It fixed a disconnect problem. |
| `CONFIG_BT_CTLR_PHY_2M` | `n` | The 2M PHY trades range for speed. I turned it off for range. |
| `CONFIG_ZMK_SLEEP` | `y` | Deep sleep, to save the battery. |
| `CONFIG_ZMK_KEYBOARD_NAME` | `"CorneWireless"` | The name to look for in ZMK Studio and in the Bluetooth menu. |
| `CONFIG_ZMK_STUDIO` | `y` | Lets me edit the keymap live. |
| `CONFIG_ZMK_POINTING` | `y` | Mouse move and scroll keys. The EXTRA layer needs this option. |

## The layers

Five layers, defined in `config/corne.keymap`.

| Number | Name | Display name | Contents |
| --- | --- | --- | --- |
| 0 | `DEF` | Base | QWERTY, with home row mods |
| 1 | `NAV` | NavNum | Numbers, a numpad on the right hand, arrows on the left hand |
| 2 | `SYM` | Symbols | Shifted numbers, brackets, braces, operators |
| 3 | `ADJ` | System | Function keys, Bluetooth, bootloader, Studio unlock |
| 4 | `EXTRA` | Extra | Mouse move and scroll |

### How to reach each layer

The thumb keys on the base layer, from left to right:

`LCMD` | `BACKSPACE` | `MO(NAV)` — `MO(SYM)` | `SPACE` | `RIGHT_GUI`

- To reach `NAV`, hold the left inner thumb key.
- To reach `SYM`, hold the right inner thumb key.
- To reach `ADJ`, hold `NAV`, then hold the right inner thumb key.
- To reach `EXTRA`, hold `SYM`, then hold the left inner thumb key.

No key holds `&mo 3`. The conditional layer `l3` turns on `ADJ` when `NAV` and
`SYM` are both on. The right inner thumb key is `&trans` on `NAV`, so it falls
through to `&mo 2` on `DEF`, and `SYM` comes on beside `NAV`. The gesture and
the route are the same as on the wireless Sofle.

A `&mo 3` key on `NAV` gives no `ADJ`. ZMK turns `ADJ` on, and then the
conditional layer turns it off again at once, because `SYM` is off. Until
Lock-Free-Labs/keyboards#34, the right inner thumb key of `NAV` held `&mo 3`, and
no key reached `ADJ`.

CAUTION: THE CONDITIONAL LAYER IS THE ONLY ROUTE TO `ADJ` AND THE BLUETOOTH KEYS.
IF YOU REMOVE IT, NO KEY REACHES THEM. A KEY AT THE RIGHT INNER THUMB OF `NAV`
THAT DOES NOT TURN ON `SYM` ALSO REMOVES THE ROUTE. THE PARITY CHECK FAILS WHEN
NO ROUTE REACHES `ADJ`.

### Home row mods

Four hold-tap behaviors give a modifier on hold and a letter on tap. They live
in `config/homerow-mods.dtsi`, the one file that the wireless Sofle uses too.
The Corne positions are: the left hand is 0–5, 12–17, and 24–29, the right hand
is 6–11, 18–23, and 30–35, and the thumbs are 36–41.
`config/corne-homerow-mods.dtsi` defines them as `HRM_LEFT_HAND`,
`HRM_RIGHT_HAND`, and `HRM_THUMBS`, and then it includes the shared file.
`config/corne.keymap` includes `corne-homerow-mods.dtsi`.

[Home row mods](home-row-mods.md) gives the rules, the reason for each value,
the costs, the tests, the board test of this keyboard, and the way back to the
old rules.

`L` sends Left Alt, not Right Alt, as on the wireless Sofle. By default,
WezTerm on macOS sends Alt for Left Option, and it types a special character
for Right Option. Thus `L`+`X` with Right Alt typed `≈`, not Alt+X. The Corne
has no thumb Alt key, so no key of the Corne sends Right Alt. [Why `L` sends
Left Alt](home-row-mods.md#why-l-sends-left-alt) gives the details.

The wired Sofle still sends Right Alt on `L` (`RALT_T(KC_L)`) until the Vial
step. The follow-up issue of issue Lock-Free-Labs/keyboards#45 holds that step:
the Vial export with `LALT_T(KC_L)` (step 7), and the change of the name of the
export in `config/sofle.keymap`, `notes/sofle.md`, and this file (step 8).
Issue Lock-Free-Labs/keyboards#45 gives the number of the follow-up issue.

### The keys that are not on a normal Corne

The outer columns hold `TAB`, `ESCAPE`, and `GRAVE` on the left. They hold
`BSLH`, `SQT`, and `ENTER` on the right.

`ENTER` sits on the big right key. `BACKSPACE` sits on a left thumb key.
`SPACE` sits on a right thumb key.

## Where the special keys are

| Key | Layer | Position |
| --- | --- | --- |
| `studio_unlock` | `ADJ` | Home row, left hand, the `G` position |
| `bootloader` | `ADJ` | Bottom row, right hand, the `/` position |
| `bt BT_SEL 0` | `ADJ` | Bottom row, left hand, the `Z` position |
| `bt BT_SEL 1` | `ADJ` | Bottom row, left hand, the `X` position |
| `bt BT_SEL 2` | `ADJ` | Bottom row, left hand, the `C` position |
| `bt BT_CLR` | `ADJ` | Bottom row, left hand, the `V` position |
| `bt BT_CLR_ALL` | `ADJ` | Bottom row, left hand, the `B` position |

I bound only 3 Bluetooth profiles. ZMK gives 5 by default.

## The wired Sofle sets this keymap

`vial/2026-08-14-wired.vil` is the Vial export of my wired
Sofle. The name carries the date of the export. On 2026-08-17 I made this
keymap match that file at every key position the two keyboards share.

The Sofle holds 58 keys and 2 encoders. The Corne holds 42 keys. So 126
positions are shared, which is 42 positions on each of 3 layers. Sofle layer 0
maps onto `DEF`, layer 2 maps onto `NAV`, and layer 3 maps onto `SYM`.

I took the keymap only. I did not take the timing. Only the `layout` block of
the `.vil` file is the keymap:

- The `settings` block holds the QMK timing values.
- The `tap_dance` block holds 8 entries that repeat the home row mods at 150 ms.
  No Sofle layer binds one of them.
- The `combo`, `key_override`, `alt_repeat_key`, and `macro` blocks are empty.

The ZMK timing lives in `config/homerow-mods.dtsi` and in `corne.conf`. After
Lock-Free-Labs/keyboards#19, `scripts/keymap-parity.ts`
compares the rules of the home row mods with the `settings` block of the
export: Permissive Hold, Hold On Other Key Press, Retro Tapping, Chordal Hold,
and Flow Tap. It compares no millisecond
value, because QMK and ZMK count the times in different ways. Until the Vial
steps of Lock-Free-Labs/keyboards#19, settings 22 and 26 of the export are off.
Thus that check gives exit 1 with 12 differences: 6 against this keymap and 6
against the keymap of the wireless Sofle.

### What this keymap keeps that the Sofle does not have

The Sofle holds `KC_TRNS` at 20 shared positions where this keymap holds a real
key. I kept all 20. One of them carries the only route to a layer:

| Position | Binding | Reason |
| --- | --- | --- |
| `SYM`, left inner thumb | `&mo 4` | The only route to `EXTRA` |

The other 19 are the `SYM` layer content that the Sofle leaves empty: the
shifted number row, the left hand arrows, `LSFT`, `` ` ``, `~`, `\`, and `|`.

The right inner thumb of `NAV` is `&trans` on both keyboards. The conditional
layer `l3` turns on `ADJ`, as
[How to reach each layer](#how-to-reach-each-layer) tells. Until
Lock-Free-Labs/keyboards#34, this keymap held `&mo 3` there, which gave no `ADJ`,
and the count of kept keys was 21.

CAUTION: A LITERAL COPY OF THE SOFLE KEYMAP ERASES `&mo 4`.
THAT LEAVES NO KEY THAT REACHES THE MOUSE KEYS OF `EXTRA`.

### What the Sofle holds and this Corne cannot

| Sofle item | Result |
| --- | --- |
| The number row on layer 0 | The `NAV` top row already holds `1` thru `0` |
| `F1` thru `F11` on layer 2 | `ADJ` already holds `F1` thru `F12` |
| `KC_BTN1` and `KC_BTN2` | No home. `EXTRA` has mouse move and scroll, no click |
| The outer thumbs, 4 modifier keys | No home. The home row mods give all 4 |
| The encoder volume keys | No home |
| The encoder wheel keys | `EXTRA` already holds `&msc SCRL_UP` and `&msc SCRL_DOWN` |
| The trackpad | No home |
| Layer 1, a Colemak-DH alphabet | Dead on the Sofle. No Sofle key binds it |

The Sofle uses the keypad codes `KC_KP_MINUS`, `KC_KP_PLUS`, and `KC_KP_EQUAL`
on its symbol layer. This keymap uses `&kp MINUS`, `&kp PLUS`, and `&kp EQUAL`.
The characters are the same. An application that reads the keypad keys apart
from the main row sees a difference.

## Procedure: change the keymap with ZMK Studio

1. Open `zmk.studio`.
2. Connect the **left** half to the computer with a USB cable.
3. Select USB.
4. Select `CorneWireless` from the list of devices.
5. Hold `NAV`, then hold the right inner thumb key. `NAV` and `SYM` are then
   both on, and the conditional layer `l3` turns on the `ADJ` layer.
6. Press the `G` position key to unlock the keyboard.

CAUTION: ZMK STUDIO WRITES THE KEYMAP TO THE KEYBOARD, NOT TO THIS REPOSITORY.
A FLASH OF `corne_left.uf2` OR `corne_right.uf2` KEEPS EVERY STUDIO CHANGE.
A KEY THAT STUDIO CHANGED IGNORES `config/corne.keymap` UNTIL YOU DO
"RESTORE STOCK SETTINGS" IN ZMK STUDIO. A FLASH OF `settings_reset` ERASES
EVERY STUDIO CHANGE.

To keep a change, edit `config/corne.keymap` and commit it. Then do
[Procedure: flash the firmware](#procedure-flash-the-firmware), step 6 included.

## Why keymap-editor is not used

The README of the old repository `zmk-config-corne` came from KeyboardHoarders.
My commit `3e51d42` put a link to keymap-editor in that README:
<https://nickcoutsos.github.io/keymap-editor/>. On 2026-11-22, I decided not
to connect keymap-editor to this repository, and I did no test of it. Thus
nobody knows if it reads a repository with two keymaps. The reasons:

- Its maintainer wrote that its GitHub link can stop. The wiki page
  "Discontinuing GitHub Integration" of `nickcoutsos/keymap-editor`, changed on
  2026-10-29, says: "maybe I'll shut down the server at the end of this year."
- A save commits straight to the branch that you select. No PR opens, so the
  parity check, the review, and the merge gate never see the change.
- A save changes one keyboard only. `CLAUDE.md` makes a change of one keyboard
  a change of each keyboard that can carry it.
- It reads and writes the repository through a GitHub App. Thus a server of a
  third party can write to this repository.

To change a key, edit `config/corne.keymap` and the keymap of each other
keyboard. To try a key before that, use
[Procedure: change the keymap with ZMK Studio](#procedure-change-the-keymap-with-zmk-studio).

## Procedure: flash the firmware

`scripts/flash.ts` copies each file to the drive, and it records each flash in
`firmware/corne/flash-log.md`. The same script flashes the Sofle, thus each
command names the keyboard: `corne`. [The flash log](sofle.md#the-flash-log)
in the notes of the Sofle gives the log, `--status`, and `--already-flashed`.
They work the same for both keyboards.

1. Push the change to GitHub. The Actions workflow builds the `.uf2` files.
2. Run `./scripts/get-firmware.ts corne`. It writes the three files into
   `firmware/corne/<date>-<short hash>/`, and it points `firmware/corne/latest`
   at them.
3. Read the last line that the tool prints. It states whether this firmware
   holds the commit that the checkout stands on.
4. Connect the left half with a USB cable, and run:

   ```sh
   ./scripts/flash.ts corne left
   ```

5. Press the `bootloader` key on the `ADJ` layer, or double-tap the reset
   button of the left half. The tool waits up to 60 seconds for the
   `NICENANO` drive. It then copies `corne_left.uf2`, and it adds a row to the
   log.
6. If ZMK Studio ever saved a change to this keyboard, do steps 1 thru 6 of
   [Procedure: change the keymap with ZMK Studio](#procedure-change-the-keymap-with-zmk-studio).
   Then do the "Restore Stock Settings" action of ZMK Studio.
7. Connect the right half, run `./scripts/flash.ts corne right`, and do step 5
   for the right half.

If the change touches `config/corne.keymap`, `config/corne-homerow-mods.dtsi`,
or `config/homerow-mods.dtsi` alone, steps 1 thru 6 are sufficient. The left
half is the central half, and ZMK processes the keymap on the central half. A
change to `corne.conf` needs both halves.

A move of the ZMK pin changes the ZMK code of both halves. Thus it needs a flash
of both halves, with files of the same build. Never run the two halves on
different ZMK commits. See [The fork of ZMK](#the-fork-of-zmk).

To flash both halves from one build, run `./scripts/flash.ts corne both` in
place of steps 4, 5, and 7. It flashes the right half first and the left half
last, because the left half is the central half. Thus the left half types
during the flash of the right half. The tool tells when to connect each half,
and it never waits for a key press.
[Procedure: flash both halves](sofle.md#procedure-flash-both-halves) in the
notes of the Sofle gives the stops of `both` and their messages.

"Restore Stock Settings" erases only the keymap changes of ZMK Studio. The
Bluetooth profiles stay.

CAUTION: CONNECT ONLY THE HALF THAT THE COMMAND NAMES, ONE HALF AT A TIME.
THE TOOL PICKS THE FILE FROM THE HALF THAT THE COMMAND NAMES. THE WRONG HALF
MIRRORS ONE SIDE OF THE KEYBOARD.

CAUTION: FLASH `settings_reset` TO BOTH HALVES BEFORE YOU DEBUG A PAIRING FAULT.
`settings_reset` ERASES EVERY SAVED BLUETOOTH PROFILE AND EVERY STUDIO CHANGE.
TO KEEP A STUDIO CHANGE, PUT IT IN `config/corne.keymap` FIRST.

To flash `settings_reset`, run `./scripts/flash.ts corne left --settings-reset`
and `./scripts/flash.ts corne right --settings-reset`, one half at a time.

### A half of the Sofle on the drive

Each half of both wireless keyboards shows the same `NICENANO` drive with the
same board ID. Before each copy, `./scripts/flash.ts corne` reads `CURRENT.UF2`
from the drive. When the half runs the left or the right image of a build in
`firmware/sofle/`, the tool stops before the copy, and the half does not
change. Connect a half of the Corne, or run the command with `sofle`. See
[The guard against a half of the other keyboard](sofle.md#the-guard-against-a-half-of-the-other-keyboard).

To find the build that a half of the Corne runs, run
`./scripts/flash.ts corne --identify`, and put the half in the bootloader.
[Procedure: find the firmware on a half](sofle.md#procedure-find-the-firmware-on-a-half)
gives the output. The tool compares the half with the builds of both
keyboards.

## Procedure: pair when macOS shows no Connect button

Do this procedure when System Settings > Bluetooth shows `CorneWireless` with no
Connect button. The same tool pairs the Sofle.
[How the tool pairs](sofle.md#how-the-tool-pairs) in the notes of the Sofle
gives the reasons for each step.

1. Turn on both halves. Hold `NAV`, then hold the right inner thumb key, to
   reach `ADJ`. Press the `BT_SEL` key of the profile for this Mac. If that
   profile holds the bond of a different computer, press `BT_CLR`.
2. In a terminal of this Mac, in the checkout, run:

   ```sh
   ./scripts/pair.ts corne
   ```

   The first run compiles the program, and that takes some seconds.
3. Terminal opens a window and runs the program. On the first run only, macOS
   asks for the Bluetooth permission of Terminal. Click "Allow".
4. macOS asks to pair `CorneWireless`. Click "Connect".
5. Read the log that the tool prints. The tool waits at most 150 seconds for
   the last line of the log, and it exits with the code of the program:

| Code | Meaning |
| --- | --- |
| 0 | The encrypted read worked. The Mac and the keyboard are paired. |
| 1 | The tool failed: the usage, the compile, `open`, or no last log line in 150 s. |
| 2 | The keyboard connected, but the connection, the service discovery, or the Studio service failed. |
| 3 | No Bluetooth permission, or Bluetooth is off. |
| 4 | No pairing in 120 s. The message tells if the program found the keyboard. |

A code of the program that the table does not give also gives exit code 1, and
the message names that code. After exit code 1 for the bound of 150 seconds,
the log stays in its directory, and the message gives its path.

When the Mac already holds a bond, the read works with no dialog, and the tool
exits 0. Thus a second run does no harm.

`./scripts/pair.ts corne --here` runs the program in the current terminal, with
no Terminal window. Use it only in a terminal app that has the Bluetooth
permission. Under Zellij, macOS refuses the permission with no prompt, and the
program exits 3.

The Bluetooth permission of Terminal stays after the pairing. To remove it, open
System Settings > Privacy & Security > Bluetooth, and turn off Terminal.

The tool reads the name `CorneWireless` from `CONFIG_ZMK_KEYBOARD_NAME` in
`config/corne.conf`. The program reads the encrypted value of the ZMK Studio
service, and `config/corne.conf` turns on `CONFIG_ZMK_STUDIO`. The program
writes nothing to the keyboard.

## Traps that the keymap file held

The file held three traps. I removed all three. Read this section before you
put any of them back.

- **The ASCII art was stale, and now it is correct.** The old art above `DEF`,
  `NAV`, and `SYM` came from the upstream default keymap. It did not match the
  bindings under it. Every layer now carries art that states its real bindings.
  `ADJ` and `EXTRA` had no art at all. They have art now.
- **A misspelled property did nothing.** The `hm` behavior held
  `quick_tap_ms = <0>` next to `quick-tap-ms = <180>`. Devicetree property
  names are literal, so the name with underscores was an unknown property, and
  Zephyr ignored it. The effective value was always 180 ms. I removed the dead
  line, and the timing did not change.
- **Four behaviors were dead, and I deleted them.** `para` (a tap dance for
  parentheses), `caps` (caps word), `paraless`, and `paragreat` (two mod
  morphs) sat in the `behaviors` block. No layer bound any of them. Commit
  `05b389d` in the history restores them if I want one later.
- **The empty `combos` node is gone.** I define no combos.

## The tool that keeps the art true

`scripts/keymap-art.ts` derives the art from the bindings. Do not edit the art
by hand. Edit a binding, then run the tool.

| Command | Result |
| --- | --- |
| `./scripts/keymap-art.ts --check` | Exit 1 if any layer's art is stale |
| `./scripts/keymap-art.ts --write` | Rewrite the art from the bindings |
| `./scripts/keymap-art.ts --print` | Print the art, change nothing |
| `./scripts/keymap-art.ts --self-test` | Run the tests for the tool itself |

CAUTION: EDIT A BINDING AND THE ART ABOVE IT GOES STALE.
RUN `--write` IN THE SAME COMMIT, OR THE FILE LIES ABOUT ITSELF.

`--write` never touches a binding. It replaces only the comment block between
`display-name` and `bindings`.

Two facts the tool depends on:

- Every layer holds 42 bindings. That is 3 rows of 12, then 6 thumb keys.
  The tool refuses to render a layer with any other count.
- The art uses `▽` for `&trans`, and `MO <layer>` for a momentary layer key.

I proved that `--check` can fail. I corrupted a cell, changed a binding,
deleted a line, moved the art sideways, and removed the block. `--check`
caught all five. A guard that cannot fail is worth nothing.

### GitHub Actions runs the check

The `keymap-art` job in `.github/workflows/build.yml` runs `--self-test` and
then `--check` on every push. Stale art turns the build red.

The `build` job does not wait for the `keymap-art` job. The art is a comment,
so stale art must never stop me from getting firmware. A red art check and a
good `.uf2` file can happen together, and that is correct.

## The tool that keeps the prose plain

I write the prose in this repository in ASD-STE100 Simplified Technical
English. Rule 3.4 of that standard approves three modal verbs: `can`, `will`,
and `must`. `scripts/ste-check.ts` reads the tracked files of the Corne config
and reports each unapproved modal, with its line and its column.

| Word | Write this instead |
| --- | --- |
| `should` | `must`, or a plain instruction |
| `may` | `can`, for permission and for ability |
| `might` | `can`, or state the condition |
| `would` | `will`, or write the sentence in the present tense |
| `shall` | `must` |

| Command | Result |
| --- | --- |
| `./scripts/ste-check.ts --check` | Exit 1 if a file in the list holds one of the five |
| `./scripts/ste-check.ts --list` | Print every hit, exit 0 |
| `./scripts/ste-check.ts --self-test` | Run the tests for the tool itself |

A contraction fires too. `wouldn't`, `shouldn't`, and `shan't` each hold an
unapproved modal, and rule 4.2 bans every contraction.

The tool skips quoted technical text, because the standard does not cover it. A
fenced code block and a backtick span are both quoted text, so a keycode name
and a command in this file stay silent. The tool blanks each quoted span in
place, so every reported column still points at the right character.

The tool also steps over a symlink, because a symlink is not prose. It steps
over bytes that are not text, and over an empty file.

The tool tests the closed list of five words and nothing else. It makes no
judgement about voice, about sentence length, or about the other rules of the
standard. A text matcher cannot judge those honestly, and a guard that guesses
is worse than no guard at all.

The tool reads a fixed list of pathspecs: the files of the Corne config, at
their paths in this repository. `CORNE_PATHSPECS` in `scripts/ste-check.ts`
holds the list. The reason is the decision of issue 38. That issue moved the
Corne repository into this one, and each tool keeps the files that it read
before the move. A wider scope is a separate decision. The prose of the Sofle
and the other files of this repository get no check from this tool.

The list still comes from git. The tool runs
`git ls-files -z --error-unmatch -- <pathspecs>`, thus a new file under
`tests/hrm-*` or `tests/keyboards/corne` is in scope with no change to the tool.
A pathspec that matches no tracked file stops the run with exit code 2, and the
message names the pathspec. A list that matches nothing never reports a clean
result. The tool also stops with an error if a listed file does not open.

Each git command of the tool runs with no `GIT_` variable. A git hook exports
`GIT_DIR` and `GIT_INDEX_FILE`, and either one sends git to another repository.

### GitHub Actions runs this check too

The `ste` job in `.github/workflows/build.yml` runs `--self-test` and then
`--check` on every push. The order matters: a broken tool and a real violation
fail in the same way, so the tool proves itself first. The job reads the same
list of files as a run on this machine.

The `build` job does not wait for the `ste` job either. Prose is not firmware.

## The tool that keeps the commit hashes true

The table at the end of this file cites a commit for each decision. One row of
the traps section tells me to follow a commit to get four deleted behaviors
back. That row is a recovery instruction, and an instruction that names nothing
helps nobody.

A squash merge gives the merged work a new hash. A citation that I write on a
branch then names a commit that `main` never holds. That happened twice in
one day. Both times the file kept its confident tone, and both times the hash
reached nothing.

`scripts/hash-check.ts` reads `notes/corne.md` and `notes/home-row-mods.md`,
finds each hash in a backtick span, and asks git four questions about it:

| Question | A bad answer means |
| --- | --- |
| Does an object of that name exist? | `unknown`. I mistyped it, or a rebase dropped it. |
| Does one object of that name exist? | `ambiguous`. The prefix is too short. |
| Is the object a commit? | `not a commit`. I cited a tree or a blob. |
| Does HEAD reach the commit? | `unreachable`. A squash or a rebase replaced it. |

Git gives every answer. The pattern finds the candidates only, because a hash
in prose is a lexical thing, and the verdict is a fact about the repository.

| Command | Result |
| --- | --- |
| `./scripts/hash-check.ts --check` | Exit 1 if a citation reaches nothing |
| `./scripts/hash-check.ts --list` | Print every citation and its verdict, exit 0 |
| `./scripts/hash-check.ts --self-test` | Run the tests for the tool itself |

The exit code separates a rotten citation from a broken tool. Exit 1 is prose to
fix. Exit 2 is the tool, a shallow checkout, a file that the tool cannot read,
or a pathspec of the list that matches no tracked file.

I proved that `--check` can fail. It found the rotten citation in this file
before I fixed it, without a fixture and without a hint. The tests also walk all
four bad answers and confirm that each one keeps its own name, because a guard
that fails with the wrong reason sends a reader to the wrong fix.

The tool reads a fixed list of two files. `NOTES_PATHSPECS` in
`scripts/hash-check.ts` holds the list. The reason is the decision of issue 38:
each tool keeps the files that it read before the move, and a wider scope is a
separate decision. The other notes cite commits of other repositories, such as
the ZMK fork and vial-qmk, and this repository does not hold those commits. The
tool lists its files with `git ls-files -z --error-unmatch`, thus a pathspec
that matches no tracked file stops the run with exit code 2. Its git commands
run with no `GIT_` variable.

CAUTION: THE TOOL ASKS GIT ABOUT THIS REPOSITORY ONLY. A HASH IN `notes/sofle.md`,
`README.md`, OR ANOTHER FILE OUTSIDE THE LIST GETS NO CHECK.

### GitHub Actions runs this check too, and it needs the whole history

The `hashes` job in `.github/workflows/build.yml` runs `--self-test` and then
`--check` on every push. The job reads the same two files as a run on this
machine.

That job sets `fetch-depth: 0` on `actions/checkout`. The default clones one
commit, and git then answers "no object of that name" for every hash in the
table. The tool refuses a shallow checkout for that reason. A guard that cannot
see the history reports a clean repository for the wrong reason, and this one
stops instead.

The `build` job does not wait for the `hashes` job. A rotten hash is prose.

## The tool that gets the firmware

`scripts/get-firmware.ts corne` downloads the newest green firmware of the
Corne, for the branch of the checkout, into a directory that names the build.
The same script serves the Sofle: `scripts/get-firmware.ts sofle`. See
[Procedure: get the firmware](sofle.md#procedure-get-the-firmware).

| Command | Result |
| --- | --- |
| `./scripts/get-firmware.ts corne` | Get the firmware of the branch of the checkout into `firmware/corne/<date>-<short hash>/` |
| `./scripts/get-firmware.ts corne --branch main` | Get the firmware of `main`, from any checkout |
| `./scripts/get-firmware.ts --self-test` | Run the tests for the tool itself |

The directory name carries the day of the build and 7 characters of the commit
hash, so two builds never take one name. `firmware/corne/latest` points at the
newest download. `MANIFEST.md` in each directory holds the whole hash, the commit
subject, the run, the SHA-256 of each file, and the ZMK name that each short
name came from. Thus no `.uf2` file here is a firmware of unknown age.

Git tracks `firmware/corne/`, as it tracks `firmware/sofle/`, because the
flash log names each build that a half ran. `--identify` and the guard of
`scripts/flash.ts` also compare each half with the builds on the disk. Commit
each build that a half of the Corne runs, with its rows in the log. Before
issue Lock-Free-Labs/keyboards#38, `.gitignore` kept `firmware/corne/` out. The
first tracked build is `2026-11-19-a328685`, which both halves got on
2026-11-19.

`firmware/corne/latest` is a link, and the tool replaces a link alone. A directory of
that name stops the run, because a firmware directory that a person built by
hand is a thing to keep.

The tool renames the three files, because ZMK writes a board name and two
spaces into each one, and the three differ by one word in the middle:

| The tool writes | ZMK wrote |
| --- | --- |
| `corne_left.uf2` | `corne_left nice_view_adapter nice_view-nice_nano@2.0.0__zmk-zmk.uf2` |
| `corne_right.uf2` | `corne_right nice_view_adapter nice_view-nice_nano@2.0.0__zmk-zmk.uf2` |
| `settings_reset.uf2` | `settings_reset-nice_nano@2.0.0__zmk-zmk.uf2` |

CAUTION: A FILE THAT THE TOOL CANNOT PLACE STOPS THE RUN.
A RENAME THAT GUESSES IS HOW THE WRONG HALF GETS FLASHED.

**The conclusion of the run is not the test.** The tool reads the `build /` jobs
of each run, and it reads them alone. The merge job needs every build, so a red
build of either keyboard skips it. The run then reads `build not green`, and
neither keyboard downloads from it. A red `keymap-art`, `ste`, `hashes`,
`tool-test`, or `firmware-tests` job turns the whole run red, but the build jobs
alone decide whether the run gave firmware. This is the rule that keeps the
`build` job free of the other checks.

**The tool names every newer run that gave it nothing.** A push whose build
still runs is the common case, and the tool takes the firmware below it. Two
lines catch that: a warning for each newer run, and the last line.

Each warning names its own reason, and a build in flight never reads as a red
one. A newer run whose build still runs reads `build still runs`, and a newer
run whose build failed reads `build not green`. One reason for both sends a
person to open the log of a red build that does not exist.

The last line reads the local `HEAD` and the working tree:

| The line says | It means |
| --- | --- |
| `HEAD is this commit, and the working tree is clean` | The firmware holds what you read |
| `HEAD is this commit, but the working tree holds changes...` | An edit of yours is not in this firmware |
| `HEAD is <hash>, which is not this firmware` | The firmware carries another commit |
| `..., and the working tree holds changes as well` | Both faults together |

### GitHub Actions runs the tests of this tool

The `tool-test` job in `.github/workflows/build.yml`, the one workflow of this
repository, runs `scripts/get-firmware.ts --self-test`. That job runs no
download. A download needs the API, a token, and a disk, and none of the
three belongs in a check of a push.

## Procedure: see the keymap of a firmware

`scripts/keymap-image.ts` shows the keymap of a firmware as an image in the
terminal. It works for each firmware in `firmware/corne/`, for a `.uf2` file in
a different directory, and for a commit with no firmware. The same tool serves
the Sofle, and the Sofle is its default keyboard. Thus each command for the
Corne names the Corne, with the word `corne` or with a path that names it.

1. Open a terminal that shows images, for example iTerm2. `ic` draws the image.
2. Run `./scripts/keymap-image.ts corne`, or give the firmware to look at.
3. Read the header above the image. It names the keymap, the commit, and the
   route that the tool used to find that commit.

| Command | Result |
| --- | --- |
| `./scripts/keymap-image.ts corne` | The keymap of `firmware/corne/latest` |
| `./scripts/keymap-image.ts firmware/corne/2026-11-22-b17b378` | The keymap of one firmware directory |
| `./scripts/keymap-image.ts ~/Downloads/corne_left.uf2` | The keymap of the `.uf2` file of the left half, in a different directory |
| `./scripts/keymap-image.ts corne --commit f1773d9` | The keymap of a commit, with no firmware |
| `./scripts/keymap-image.ts corne --layer Symbols` | One layer only. Give `--layer` one time for each layer. |
| `./scripts/keymap-image.ts corne --out keymap.png` | The same image, and keep the PNG |

[Procedure: see the keymap of a firmware](sofle.md#procedure-see-the-keymap-of-a-firmware)
in the notes of the Sofle gives the routes, the exit codes, the tools, and the
label map. These facts are different on the Corne:

- **The keyboard.** A path names the Corne through a `firmware/corne/` part, or
  through a file name that starts with `corne_left` or `corne_right`. For a
  path in the checkout, only the part below the root counts. With no
  path, give the word `corne`. Without the word, the tool shows the Sofle.
  Thus `./scripts/keymap-image.ts --commit f1773d9` stops with exit code 1,
  because that commit holds no `config/sofle.keymap`. The message tells you to
  give the word `corne`.
- **A copy outside `firmware/corne/`.** Give the `corne_left.uf2` file of the
  copy, not the directory. The name of a directory names no keyboard. Thus the
  tool reads the copy as a build of the Sofle, and it stops at the manifest.
- **The central half.** The left half is central at each commit. The
  repository has only `config/corne.conf`, with no conf file for each half, and
  the ZMK corne shield makes the left half central by default. Thus
  `corne_right.uf2` and `settings_reset.uf2` hold no keymap. The tool stops
  with exit code 1, and the message names `corne_left`.
- **Two builds with one left file.** The left file of `2026-11-19-a328685` and
  of `2026-11-22-b17b378` is the same. Between the two builds, commits
  `beb32b9` and `16eebbf` gave the key positions of the home row mods their own
  file, `config/corne-homerow-mods.dtsi`. The bytes of the build did not
  change, but the text of the keymap files did. keymap-drawer parses the same
  keymap from both commits. Thus a copy of that left file shows the keymap, and
  the header names both commits.
- **The old keymaps.** 51 commits change `config/corne.keymap`, and 48 of them
  parse. None of the 48 shows a raw binding. Some old keymaps name no layer.
  At `f1773d9`, keymap-drawer names the layers `0`, `1`, `2`, and `3`, thus
  `--layer 1` draws one of them. Three commits do not parse. The tool stops
  with exit code 2 and shows the message of keymap-drawer:
  - `d368572` and `4fa1f52` hold no `zmk,keymap` node.
  - In `1659507`, layer `3` has 85 keys, and each other layer has 42.
- **The labels.** `keymap-drawer.yaml` holds the labels of both keyboards. The
  mouse keys show `MS ↑`, `MS ↓`, `MS ←`, `MS →`, `SCRL ↑`, and `SCRL ↓`, the
  labels of `scripts/keymap-art.ts`. Thus the art in `config/corne.keymap` and
  the image show one label for one key. `&studio_unlock` and `&bootloader`
  show `Unlock` and `Boot`, as on the Sofle. Old keymaps add `Ctrl Tab` for
  `&browsertab`, `Caps Word` for `&caps_word`, and `Alt 132` for `&adob`. The
  `&` key of `Symbols` shows `&`.
- **The art stays.** The image does not replace the art in
  `config/corne.keymap`.
  [The tool that keeps the art true](#the-tool-that-keeps-the-art-true) keeps
  that art correct.

The `tool-test` job in `.github/workflows/build.yml` runs
`scripts/keymap-image.ts --self-test`. The self-test parses
`config/corne.keymap` and `config/sofle.keymap`. It also parses a copy of the
Corne keymap with `&browsertab` and `&adob` on two keys, because only old
commits hold those macros. It runs each route of both
keyboards against a fixture repository.

## The tests that run the real ZMK

`scripts/firmware-test.ts` runs the key timing tests in `tests/`, in Docker.
The script serves both keyboards. It replaced `scripts/zmk-test.ts`, the old
runner of the Corne. Each test is a ZMK test case: a keymap with key presses at
fixed times, and the key events that must come out. ZMK builds each case for its
`native_sim` test board and runs the result as a program.

The Corne takes part through the home row mod cases. Each `tests/hrm-*` case
exists one time, and the script runs it once for each keyboard. The Corne key
positions come from `config/corne-homerow-mods.dtsi`, the file that
`config/corne.keymap` includes. `tests/keyboards/corne/hrm-keymap.dtsi` includes
it too, so the tests run the positions and the timing that the firmware uses,
not a copy. That test keymap holds the DEF and NAV layers of
`config/corne.keymap`. It sets the mock matrix to 1 row of 42 columns, so the
column of each mock event is a Corne key position. [The tests of the
rules](home-row-mods.md#the-tests-of-the-rules) gives each case and how to add
one. The cases that test the trackpad and the roles of the halves run on the
Sofle only.

One more case runs on the Corne only: `tests/corne-nav-then-sym-thumb-gives-adj`.
It includes `config/corne.keymap` itself, because the test keymap of the home
row mod cases holds no `SYM` layer, no `ADJ` layer, and no conditional layer.
It holds the left inner thumb key, then the right inner thumb key, and then it
taps the `Q` position. It expects `F1` from `ADJ`. A `&mo 3` key at the right
inner thumb of `NAV` gives `1` from `NAV`, which is the fault of
Lock-Free-Labs/keyboards#34.

| Command | Result |
| --- | --- |
| `./scripts/firmware-test.ts` | Run every test case in Docker |
| `./scripts/firmware-test.ts tests/<name>` | Run one case. A home row case runs on each keyboard. |
| `./scripts/firmware-test.ts --self-test` | Run the tests for the tool itself |

[Procedure: run the firmware tests](sofle.md#procedure-run-the-firmware-tests)
gives what a run needs, the exit codes, and the Docker volume. These facts are
new for the Corne:

- One Docker volume keeps the west workspace for both keyboards. Its name is
  `keyboards-west-` and 12 hex digits of the hash of `config/west.yml`. The
  old Corne runner used the volume `zmk-config-corne-west`, and the old Sofle
  runner used volumes named `zmk-config-sofle-west-` with a hash. Issue
  timmattison/keyboards#39 removed those volumes on 2026-11-22.
- The `firmware-tests` job in `.github/workflows/build.yml` runs `--self-test`
  and then every case, on every push. The `build` job does not wait for it. A
  red `firmware-tests` job is a real fault, but a new commit of the Zephyr
  branch that ZMK names can also turn it red. A firmware to try by hand is worth
  more than no firmware.

## The history of the decisions

The commit messages are the record. The important ones:

| Commit | Decision |
| --- | --- |
| `78e6b4d` | Match the Glove80 with TailorKey v4.2h for macOS, as far as possible |
| `5ac1224` | Add home row mods |
| `09512bb` | Change the thumb keys, to work without a mouse |
| `ad9c384` | Move `ENTER` and the command keys, to make fewer mistakes |
| `296f4cf` | Move `ENTER` to the big key |
| `263a4ea` | Move `SPACE` and `BACKSPACE` |
| `ec2b9b5` | Add `SHIFT` to the symbol layer, for use with an IDE |
| `3f1edcd` | Raise the Bluetooth power, because of a disconnect problem |
| `58dec5b` | Turn off the 2M PHY, to get better range |
| `05b389d` | Remove the upstream files I do not use |
| `7a5cf04` | Match the wired Sofle keymap at every shared key position |
| `1f1cdb3` | Give each home row key the `balanced` flavor and no idle rule, so that "what?" and a fast "!" give Shift (issues Lock-Free-Labs/keyboards#10 and #11) |
| issue Lock-Free-Labs/keyboards#35 | Give Control, Alt, and GUI the `tap-preferred` flavor again, and move Shift to `hsl` and `hsr` with `balanced`, because a fast "smile" typed Alt+M on the wireless Sofle |
| issue Lock-Free-Labs/keyboards#34 | Put `&trans` at the right inner thumb of `NAV`, where `3938193` (2025-10-28) put `&mo 3`. `&mo 3` turned `ADJ` on, and the conditional layer `l3` turned it off again at once, because `SYM` was off. Thus no key reached the Bluetooth keys, `bootloader`, or `studio_unlock`. Now the key falls through to `&mo 2`, and `l3` turns on `ADJ`, as on the wireless Sofle. The parity check now looks for a route to the `ADJ` of the Corne too, and `tests/corne-nav-then-sym-thumb-gives-adj` presses the gesture in the real ZMK. The firmware with the fault cannot reach `bootloader`, so double-tap the reset button of the left half to flash the fix |
| issue Lock-Free-Labs/keyboards#23 | Show the keymap of a Corne firmware with `scripts/keymap-image.ts corne`. One script and one label map serve both keyboards, and the Sofle is the default. A path names its keyboard through `firmware/<keyboard>/` or its file name, and each manifest must name the files of that keyboard. The mouse keys get the labels of the art. |

## The upstream of this keyboard

This keyboard started from the config of KeyboardHoarders. The kept history
holds the commits of that config, so a change of the upstream can come into
this repository.

| Item | Value |
| --- | --- |
| Remote | `corne-upstream` |
| URL | `https://github.com/KeyboardHoarders/zmk-config-corne.git` |
| Branch | `master` |
| Fork point | `0222908` |

On 2026-11-18, the upstream had 10 commits after `0222908`. A clone of this
repository has no `corne-upstream` remote, so add it before the first fetch.
To take a change of the upstream:

1. Run `git remote add corne-upstream https://github.com/KeyboardHoarders/zmk-config-corne.git`.
   If `git remote` already lists `corne-upstream`, skip this step.
2. Run `git fetch corne-upstream`.
3. Run `git log --oneline 0222908..corne-upstream/master` to see the new
   commits.
4. To take one change, run `git cherry-pick <commit>`. To take each change after
   the fork point, run `git merge corne-upstream/master`. The kept history holds
   the fork point, so git finds the common ancestor and applies only the newer
   upstream changes. `config/corne.keymap` stands at the path of the upstream,
   so a change of the keymap applies with no move.
5. Resolve each conflict:
   - A change to the removed `README.md`: run `git rm README.md`.
   - A change to `build.yaml`, `config/west.yml`, or
     `.github/workflows/build.yml`: resolve it by hand. This repository has one
     of each for both keyboards, and each one holds the entries of the Sofle too.
6. Run `./check-parity.sh` and `./scripts/keymap-art.ts --check`. Each one must
   exit 0.

To check the fork point, run `git merge-base HEAD corne-upstream/master`. The
output starts with `0222908`.

## Related repositories

One separate repository stands in `~/code/keyboards` beside the files of this
repository: `vial-qmk`, the fork of Vial that builds the wired keyboards. It
holds no keymap of mine for the wireless Corne. It has the `vial` and
`vial5col` crkbd keymaps that Vial ships, for the wired Corne. The wireless
Corne uses the ZMK files of this repository only. The wireless Sofle uses the
same files. See [`sofle.md`](sofle.md).
