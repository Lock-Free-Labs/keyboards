# Notes on this setup

These are my notes, not the vendor ones. `README.md` came from KeyboardHoarders,
and it is not mine. Read this file instead. This file records what my wireless
Sofle actually is, and why.

Six parts of `README.md` are wrong for this keyboard:

- The flash procedure flashes `settings_reset` to both halves first. Do not do
  that. See [Procedure: flash the left half](#procedure-flash-the-left-half).
- Steps 4 and 5 of the flash procedure name a `nice_view` file for displays.
  This keyboard has no displays, and `build.yaml` builds no `nice_view` file.
  See [Build targets](#build-targets).
- The Keymap image shows the vendor layers and the vendor combos. This port
  replaces them. See [The layers](#the-layers).
- The trackpad section gives RDY on D0. The vendor confirmed D4 on 2026-09-29.
  See [The trackpad](#the-trackpad).
- The trackpad section says that swipe and zoom send the Windows and Linux
  shortcuts by default. This port makes the macOS shortcuts the default. See
  [The trackpad gestures send macOS shortcuts](#the-trackpad-gestures-send-macos-shortcuts).
- The Bluetooth image shows the vendor `ADJUST` layer, with 5 profiles on the
  number row and an `EP TOG` key. This port has 3 profiles on the bottom row of
  `ADJ`, and no `EP TOG` key. See
  [Where the special keys are](#where-the-special-keys-are).

## Hardware

| Part | What I use |
| --- | --- |
| Vendor | KeyboardHoarders. The vendor config is [`KeyboardHoarders/Sofle2enc-TPS`](https://github.com/KeyboardHoarders/Sofle2enc-TPS), and the `upstream` remote points to it. |
| Controller | A nice!nano v2, one in each half. The board target is `nice_nano_v2` |
| Display | None. `build.yaml` builds no `nice_view` shield |
| Shields | `sofle_left` and `sofle_right`, from ZMK `v0.3` |
| Layout | 4 rows of 6 keys and 5 thumb keys on each half, 58 keys in all |
| Encoders | One on each half, at the inner end of the bottom row. The push of each encoder is a key position too, so each layer holds 60 positions. |
| Trackpad | An Azoteq TPS43 on the right half, on the display header |
| Bluetooth name | `SofleWireless`. The vendor firmware uses `Sofle`. |

The left half is the central half. It runs the keymap, holds the Bluetooth
profiles, and talks to ZMK Studio. The right half is the peripheral half. It
reads the trackpad and sends each event to the left half.

## Build targets

`build.yaml` makes three firmware files through GitHub Actions:

| Target | Purpose |
| --- | --- |
| `sofle_left` | The left half. It adds the `studio-rpc-usb-uart` snippet, so ZMK Studio works over USB. |
| `sofle_right` | The right half. It holds the trackpad driver. It has no Studio snippet. |
| `settings_reset` | A recovery image. It erases every saved pairing. Do not flash it for this port. |

The `firmware` artifact of a green run holds these three files:

| File | Flash it to |
| --- | --- |
| `sofle_left-nice_nano_v2-zmk.uf2` | The left half |
| `sofle_right-nice_nano_v2-zmk.uf2` | The right half, only when the test before the flash fails |
| `settings_reset-nice_nano_v2-zmk.uf2` | Nothing, for this port. Read the caution before the flash procedure. |

A vendor build names its left file
`sofle_left nice_view_adapter nice_view-nice_nano_v2-zmk.uf2`, because the
vendor built the left half with a display. A file with `nice_view` in its name
is thus a vendor file.

Two builds matter:

| Run | Commit | What it holds |
| --- | --- | --- |
| 36633652406, attempt 2 | `2d3502e`, the last vendor commit | The vendor keymap. It is the baseline of the vendor config before any change. |
| 36655846388 | `8db1882`, on the port branch `issue-4` | The first green build of this port |

The only build warnings that come from this config are the deprecated `label`
and `global-quick-tap` properties of the `hm` node. That node is a copy of the
Corne `hm` node. A change to either property means the same change in
`zmk-config-corne`.

### Why the board name differs from the Corne

This repository keeps ZMK `v0.3` (`edf5c08`, "release 0.3.0"). `config/west.yml`
names `v0.3` as the default revision, and `.github/workflows/build.yml` uses the
`v0.3` workflow. The last vendor builds on `v0.3` are green, so I kept it.

`v0.3` is older than the board names of Zephyr 4.1. Thus this repository
names the board `nice_nano_v2`, and each file name holds `nice_nano_v2`.

`zmk-config-corne` follows ZMK `main`, which moved to Zephyr 4.1. Its board is
`nice_nano@2.0.0//zmk`, and its file names hold `nice_nano@2.0.0__zmk`. The
Corne `NOTES.md` explains the Zephyr 4.1 board names.

| Repository | ZMK | Board |
| --- | --- | --- |
| `zmk-config-sofle` | The `v0.3` tag | `nice_nano_v2` |
| `zmk-config-corne` | `main` | `nice_nano@2.0.0//zmk` |

A board name of one repository does not build in the other. A move of this
repository to ZMK `main` changes the board name, and the two driver modules then
need a test on Zephyr 4.1.

## Configuration and the reason for each option

`config/sofle.conf` applies to both halves:

| Option | Value | Reason |
| --- | --- | --- |
| `CONFIG_EC11` | `y` | The encoder driver. Each half has an encoder. |
| `CONFIG_EC11_TRIGGER_GLOBAL_THREAD` | `y` | The encoder interrupts run on the global work queue. The ZMK encoder docs give this pair of options. |
| `CONFIG_ZMK_SLEEP` | `y` | Deep sleep, to save the battery. |
| `CONFIG_ZMK_IDLE_SLEEP_TIMEOUT` | `900000` | Deep sleep after 15 minutes with no activity. This is the ZMK default. The vendor wrote it out. |
| `CONFIG_BT_CTLR_TX_PWR_PLUS_8` | `y` | Radio power of +8 dBm, for range. The vendor set it. The Corne uses the same value. |
| `CONFIG_ZMK_KEYBOARD_NAME` | `"SofleWireless"` | It matches `CorneWireless`. It differs from the wired Sofle and from the vendor name `Sofle`. |
| `CONFIG_ZMK_STUDIO` | `yes` | Lets me edit the keymap live. Kconfig reads only the first letter, so `yes` gives `y`. The build log shows `CONFIG_ZMK_STUDIO=y`. |
| `CONFIG_ZMK_POINTING` | `y` | Pointing support. The mouse buttons, the scroll encoder, and the trackpad need it. |
| `CONFIG_ZMK_MOUSE` | `y` | The old name of `CONFIG_ZMK_POINTING`. ZMK `v0.3` keeps it for old configs, and it adds nothing here. The vendor wrote it. |
| `CONFIG_INPUT_THREAD_STACK_SIZE` | `2048` | A larger stack for the input thread. The trackpad events go through this thread on the right half, and again on the left half. The `v0.3` default on the right half is 1024. |

`config/sofle_right.conf` applies to the right half only:

| Option | Value | Reason |
| --- | --- | --- |
| `CONFIG_I2C` | `y` | The bus of the trackpad. |
| `CONFIG_INPUT_TPS43` | `y` | The trackpad driver, from `zmk_driver_azoteq`. It compiles into `sofle_right` only. |

`config/sofle_left.conf` applies to the left half only:

| Option | Value | Reason |
| --- | --- | --- |
| `CONFIG_ZMK_BEHAVIORS_QUEUE_SIZE` | `256` | The queue of the encoder taps. The keymap runs on the left half, so the queue does too. The default of 64 items holds about one rotation of the right encoder. A full queue can drop the release of a scroll, and the page then scrolls with no end. 256 items hold about 4 rotations, in about 6 KB of RAM. See [The encoders](#the-encoders). |

### The trackpad gestures send macOS shortcuts

`config/sofle_left.overlay` turns the trackpad events into mouse movement,
scroll, zoom, and swipe keys. The line `#define TRACKPAD_WIN_MODE` is a
comment, because I use macOS. Thus swipe and zoom send the shortcuts of the
`#else` branches:

| Gesture | This port sends | The macOS action | With `TRACKPAD_WIN_MODE` |
| --- | --- | --- | --- |
| Zoom, each direction | Command+Minus, Command+Equal | Zoom out, zoom in | Control+Minus, Control+Equal |
| Swipe up | Control+Up | Mission Control | GUI+Tab |
| Swipe right | Control+Right | Move right a Space | Control+Page Down |
| Swipe down | Control+Down | Application windows | GUI+D |
| Swipe left | Control+Left | Move left a Space | Control+Page Up |

The vendor `#else` branch sent Control+Command and an arrow for each swipe.
macOS gives those keys no action, so a swipe did nothing. The four keys of this
port are the macOS defaults in System Settings > Keyboard > Keyboard Shortcuts >
Mission Control. These shortcuts must be on. macOS turns them on by default.

Nobody knows yet if the TPS43 sends `INPUT_BTN_EAST` for a swipe to the right.
[The tests after the flash](#the-tests-after-the-flash) find out.

This file compiles into the left half, so a change to it needs a flash of the
left half only.

### No displays

The keyboard has no displays. `build.yaml` builds the left half without
`nice_view_adapter nice_view`. The right half already builds without them,
because the trackpad uses the display header.

### The driver modules are pinned

`config/west.yml` pins each driver module to a full commit hash. With a branch
name, a new commit of a module changes the firmware with no change in this
repository. To move a pin, change the hash and get a green build. Then flash
the half that the module acts on. `zmk_driver_azoteq` acts on the right half,
and `zmk-input-zoom` acts on the left half.

| Module | Pin | Purpose |
| --- | --- | --- |
| `beekeeb/zmk_driver_azoteq` | `c329f309b7481e5723603550b15f48e24d0c8a6a`, "Add three_finger_swipe throttle", 2026-07-11 | The TPS43 driver. It compiles into `sofle_right` only. |
| `beekeeb/zmk-input-zoom` | `91bbe0c0e02145da50c9df798489479d28be1804`, "Initial commit", 2026-06-23 | The zoom processor of `sofle_left.overlay`. It acts on the left half. |

Each target compiles `input_processor_zoom.c`, as the log of run 36704855608
shows. Only `config/sofle_left.overlay` has a zoom node, and the module makes a
device only for a zoom node. Thus the zoom code does nothing in `sofle_right`
and `settings_reset`. In those two logs, the warning
`'zoom_driver_api' defined but not used` shows this.

These are the commits that the vendor builds used. The vendor `west.yml` named
the branch `main` for both modules. The logs of vendor run 35932323567
(2026-09-23) and of the baseline run 36633652406 both say
`HEAD is now at c329f30 Add three_finger_swipe throttle` and
`HEAD is now at 91bbe0c Initial commit`. Run 36655846388 of this port fetched
the same two commits.

CAUTION: DO NOT PIN THE DRIVER TO `52fcfe5`. ISSUE 4 OF `timmattison/keyboards`
NAMES THAT HASH, BUT NO VENDOR BUILD USED IT. IT IS THE HEAD OF `master`, THE
DEFAULT BRANCH OF THE MODULE.

`c329f30` is 5 commits ahead of `52fcfe5`. Those commits (2026-06-23 to
2026-07-11) change `drivers/input/tps43.c` and add a three-finger swipe.

## The layers

Four layers, defined in `config/sofle.keymap`.

| Number | Name | Display name | Source | Contents |
| --- | --- | --- | --- | --- |
| 0 | `DEF` | Base | `.vil` layer 0 | QWERTY with home row mods, the number row, and mouse buttons 1 and 2 on the outer keys of the number row |
| 1 | `NAV` | NavNum | `.vil` layer 2 | `F1` thru `F12`, the numbers, a numpad on the right hand, and arrows, Home, End, Page Up, and Page Down on the left hand |
| 2 | `SYM` | Symbols | `.vil` layer 3 | `-`, `+`, `[`, `]`, `_`, `=`, `{`, and `}` on the right hand. All other keys are transparent. |
| 3 | `ADJ` | System | The Corne `ADJ` | Function keys, Bluetooth, bootloader, Studio unlock |

The `.vil` is `vial/2026-08-14-wired.vil` in `timmattison/keyboards`, the
keymap of my wired Sofle. Its layer 1 is a Colemak-DH alphabet. No key of the
wired Sofle reaches it, so this keymap does not carry it.

The Sofle has no `EXTRA` layer. On the Corne, `EXTRA` holds the mouse move
keys. Here the trackpad replaces them.

`ADJ` holds the Corne `ADJ` layer at the 42 positions that the two keyboards
share. It holds `&trans` at the other 18: the number row, the two encoder
pushes, and the two outer thumb keys of each half. Thus the Bluetooth keys
stand at the same positions on both wireless keyboards.

The bindings name each layer as a number, such as `&mo 1`, and not as `&mo NAV`.
The parity check compares the text of each binding, and the `.vil` gives
numbers.

The `.vil` uses the keypad codes `KC_KP_MINUS`, `KC_KP_PLUS`, and `KC_KP_EQUAL`
on its symbol layer. This keymap uses `&kp MINUS`, `&kp PLUS`, and `&kp EQUAL`,
as the Corne does. The characters are the same. An application that reads the
keypad keys apart from the main row sees a difference.

### How to reach each layer

The rows of each half, from the top, are the number row, the top row, the home
row, the bottom row, and the thumb row. The thumb keys on the base layer, from
left to right:

`LCTRL` | `LALT` | `LCMD` | `BACKSPACE` | `MO(NAV)` — `MO(SYM)` | `SPACE` | `RIGHT_GUI` | `RALT` | `RCTRL`

- To reach `NAV`, hold the left inner thumb key.
- To reach `SYM`, hold the right inner thumb key.
- To reach `ADJ`, hold `NAV`, then hold the right inner thumb key.
- `SYM` and then the left inner thumb key also gives `ADJ`. On the Corne, that
  gesture gives `EXTRA`.

No key holds `&mo 3`. The conditional layer `adj_layer` turns on `ADJ` when
`NAV` and `SYM` are both on. The right inner thumb key is `&trans` on `NAV`, so
it falls through to `&mo 2` on `DEF`. The gesture is the same as on the Corne.

CAUTION: THE CONDITIONAL LAYER IS THE ONLY ROUTE TO `ADJ` AND THE BLUETOOTH KEYS.
IF YOU REMOVE IT, NO KEY REACHES THEM. THE PARITY CHECK FAILS WHEN NO ROUTE
REACHES `ADJ`.

### Home row mods

The `hm` hold-tap behavior gives a modifier on hold and a letter on tap.

| Hand | Keys |
| --- | --- |
| Left | `A` = Control, `S` = Alt, `D` = GUI, `F` = Shift |
| Right | `J` = Shift, `K` = GUI, `L` = Alt, `;` = Control |

The timing is 200 ms for the tapping term, the `tap-preferred` flavor, and
`global-quick-tap` with 180 ms. The `hm` node is a copy of the `hm` node in
`zmk-config-corne/config/corne.keymap`. I use that timing every day. The `.vil`
timing is QMK timing, and it does not translate. Keep the two nodes the same.

### The encoders

| Encoder | Clockwise | Counterclockwise |
| --- | --- | --- |
| Left | Volume up | Volume down |
| Right | Scroll up (`&msc SCRL_UP`) | Scroll down (`&msc SCRL_DOWN`) |

Only `DEF` has `sensor-bindings`. The other layers have none, so each encoder
does the same thing on each layer. This matches the `.vil`, whose other layers
hold `KC_TRNS` for each encoder.

The encoder pushes are `&trans` on each layer, so a push does nothing. The
`.vil` gives them no function.

The right encoder uses the `scroll_encoder` behavior, with `tap-ms = <24>`.
`config/sofle.keymap` also defines `ZMK_POINTING_DEFAULT_SCRL_VAL` as 94,
directly before it includes `pointing.h`. Thus `&msc SCRL_UP` moves the wheel
94 units each second. The bindings keep the names `SCRL_UP` and `SCRL_DOWN`,
because the parity check compares that text with `KC_WH_U` and `KC_WH_D`.

In ZMK `v0.3`, `&msc` runs one tick every 16 ms, at a constant speed. Each tick
adds the speed × 16 / 1000 to a remainder and sends the whole part. A release
stops the ticks and discards the remainder. At 94 units each second, the first
tick comes at 16 ms and sends one unit. The release at 24 ms comes before the
second tick at 32 ms. Thus each trigger sends exactly one unit, as `KC_WH_U`
does on the wired Sofle.

| Value | The range that sends one unit each trigger | The middle |
| --- | --- | --- |
| Speed | 62.5 or more, and less than 125 units each second | 94 |
| `tap-ms` | More than 16 ms, and less than 32 ms | 24 |

For each trigger, `scroll_encoder` puts a press and a release in the behavior
queue. The press holds the queue for `tap-ms`, and the volume taps of the left
encoder wait in the same queue. With 24 ms, the queue sends about 41 triggers
each second, or about 1.4 rotations. A faster spin makes a backlog. The default
queue of 64 items holds about one rotation of backlog. `config/sofle_left.conf`
sets 256 items, which hold about 4 rotations. The longest backlog is then about
3 seconds.

CAUTION: DO NOT MAKE `tap-ms` LONGER. A LONG TAP FILLS THE QUEUE. A FULL QUEUE
CAN KEEP A PRESS AND DROP ITS RELEASE. THE PAGE THEN SCROLLS WITH NO END UNTIL
A RESET.

`&sensors { triggers-per-rotation = <30>; }` and `steps = <60>` on each encoder
are the vendor values. Each trigger of the right encoder is one tap of
`scroll_encoder`.

## Where the special keys are

| Key | Layer | Position | Position number |
| --- | --- | --- | --- |
| `studio_unlock` | `ADJ` | Home row, left hand, the `G` position | 29 |
| `bootloader` | `ADJ` | Bottom row, right hand, the `/` position | 48 |
| `bt BT_SEL 0` | `ADJ` | Bottom row, left hand, the `Z` position | 37 |
| `bt BT_SEL 1` | `ADJ` | Bottom row, left hand, the `X` position | 38 |
| `bt BT_SEL 2` | `ADJ` | Bottom row, left hand, the `C` position | 39 |
| `bt BT_CLR` | `ADJ` | Bottom row, left hand, the `V` position | 40 |
| `bt BT_CLR_ALL` | `ADJ` | Bottom row, left hand, the `B` position | 41 |

These are the same positions as on the Corne. The position number is the ZMK
index, from 0 at the top left.

I bound only 3 Bluetooth profiles. ZMK gives 5 by default.

The `bootloader` key sits on the right half. It restarts the right half only.
See [Which method reaches which half](#which-method-reaches-which-half).

## What the port removed from the vendor config

| Removed | Reason |
| --- | --- |
| The vendor layers `BASE`, `LOWER`, `RAISE`, and `ADJUST` | The wired Sofle keymap replaces them. |
| The combo J+K = Backspace (positions 31 and 32) | The wired Sofle has no combos. J and K are home row mods here, so the combo turns a right-hand Shift+GUI chord into Backspace. |
| The combo D+L = Delete (positions 27 and 33) | D and L are home row mods too, so the combo turns a GUI+Alt chord into Delete. |
| The combo A+B = Escape (positions 25 and 41) | A is a home row mod, so the combo turns a fast Control+B into Escape. |
| The `caps` behavior | No layer bound it. |
| The `ext_power.h` include and the `&ext_power EP_TOG` key | The Corne `ADJ` has no such key. The keyboard has no display and no light for it to switch. |
| `BT_SEL 3`, `BT_SEL 4`, and `&caps_word` on `ADJUST` | The Corne `ADJ` replaces that layer. |
| Mute and Play/Pause on the encoder pushes | The `.vil` gives the pushes no function. |
| The arrow and page keys on the encoders of the other layers | The `.vil` binds the encoders on layer 0 only. |
| `nice_view_adapter nice_view` in the left build | The keyboard has no displays. |

## The trackpad

The TPS43 connects to the display header of the right half, which is free
because the keyboard has no displays. The nice!nano v2 already routes `i2c0` to
D2 and D3, so the overlay needs no pin control. The trackpad answers at I2C
address `0x74`.

| TPS43 pin | nice!nano v2 pad | Wire |
| --- | --- | --- |
| VDD | 3V, on the display header | Red |
| GND | GND, on the display header | Black |
| SDA | D2 (P0.17), on the display header | |
| SCL | D3 (P0.20), on the display header | |
| RDY | D4 (P0.22) | Blue |
| RST | D1 (P0.06), the nice!view CS pad | White |

The vendor answered on 2026-09-29:

```
rst-gpios = <&gpio0 6 GPIO_ACTIVE_HIGH>;
rdy-gpios = <&gpio0 22 GPIO_ACTIVE_HIGH>;
```

RST is on D1, and RDY is on D4. `config/sofle_right.overlay` at `2d3502e`
already holds both values. This port does not change that file.

The Lily58 and Corne trackpad builds put RDY on D21. The Sofle cannot, because
D20 and D21 are the pins of the right encoder.

Before that answer, the vendor repository contradicted itself:

| Vendor commit | RDY pin |
| --- | --- |
| `21f1981` "init commit", 2026-09-22 | D4 (`&gpio0 22`) |
| `14867ca` "fix 6789 error", 2026-09-23 | D0 (`&gpio0 8`). Its comment says that D4 gave phantom 6/7/8/9 presses. |
| `2d3502e` "fix pin issue", 2026-09-23 | D4 again. This is the value that the vendor confirmed. |

CAUTION: THE TRACKPAD SECTION OF `README.md` STILL SAYS D0, AND IT SAYS THAT D4
CANNOT BE USED. THAT TEXT IS OUT OF DATE. `14867ca` CHANGED IT, AND `2d3502e`
CHANGED THE OVERLAY BACK BUT NOT THE README. TRUST D4.

The overlay turns on scroll, zoom, single tap, two-finger tap, press-and-hold,
and swipes. A swipe comes from one finger or from three fingers. The overlay
also sets `switch-xy`. The axis properties `switch-xy`, `invert-x`, `invert-y`,
and `invert-scroll-y` compile into the right half. A change to them needs a
flash of the right half.

## Procedure: get the firmware

Do these steps from the root of a checkout of this repository. For a branch
that is not merged, write its name in place of `main`.

1. Push the change to GitHub. The Actions workflow builds the three files.
2. Find the newest green run and the short hash of its commit:

   ```sh
   gh run list -R timmattison/zmk-config-sofle --branch main --status success --limit 1 \
     --json databaseId,headSha --jq '.[0] | "\(.databaseId) \(.headSha[0:7])"'
   ```

   The command prints the run and the short hash, for example
   `36655846388 8db1882`.
3. Compare the short hash with `git rev-parse --short HEAD`. If they differ, the
   newest green build does not hold your commit. Wait for its build, or read
   its run with `gh run list -R timmattison/zmk-config-sofle --limit 3`.
4. Download the firmware into a directory that names the commit:

   ```sh
   gh run download <run> -R timmattison/zmk-config-sofle -n firmware -D firmware/<short hash>
   ```

5. Make sure that `firmware/<short hash>/` holds the three files of
   [Build targets](#build-targets).

Git tracks none of it. `.gitignore` keeps `firmware/` out.

Before the first flash, also download the vendor baseline. It lets you go back
to the vendor keymap:

```sh
gh run download 36633652406 -R timmattison/zmk-config-sofle -n firmware -D firmware/2d3502e-vendor
```

GitHub deletes the artifact of that run on 2026-12-28. Nobody knows if its left
file is the same file that came on the board. It holds the vendor keymap all
the same.

## Procedure: the test before the flash

Before any flash, do a test of the trackpad and of the right half as they came.
The right half keeps its firmware after the flash of the left half, so this
test tells whether that firmware works with the wiring. Nobody knows which
vendor build is on the right half.

1. Turn on both halves. Do not flash anything before this test.
2. Pair the keyboard with the computer. The vendor firmware uses the Bluetooth
   name `Sofle`.
3. Put one finger on the trackpad and move it. Look for cursor movement.
4. Open a text editor. Type a line with keys of both halves.
5. Keep the text cursor in the editor. For 30 seconds, move a finger on the
   trackpad and tap it, with no key press.
6. Look for `6`, `7`, `8`, or `9` characters that no key press made.
7. Write the date, the two results, and the verdict in the table below.

| Cursor | Phantom `6`, `7`, `8`, `9` | Verdict | Next step |
| --- | --- | --- | --- |
| Moves | None | Pass. The right half firmware works with the wiring. | Flash the left half only. |
| Does not move | Any result | Fail | Flash the left half, then the right half. |
| Any result | One or more | Fail | Flash the left half, then the right half. |

### The result

| Date | Cursor moves | Phantom `6`, `7`, `8`, `9` | Verdict |
| --- | --- | --- | --- |
| 2026-09-29 | Not done yet | Not done yet | Not done yet. Do the test before the first flash. |

Add a row for each test. Keep the old rows.

The pairing that this test makes stays after the flash of the left half.

## Which method reaches which half

`app/src/behaviors/behavior_reset.c` of ZMK `v0.3` sets
`.locality = BEHAVIOR_LOCALITY_EVENT_SOURCE` for `&bootloader`.
`app/src/behavior.c` runs such a behavior on the half that holds the key. The `bootloader` key of
`ADJ` sits on the right half, so it restarts the right half only. It never
reaches the left half.

The vendor firmware on the left half has no `bootloader` key on any layer. The
right half runs `&bootloader` even with the vendor firmware, because
`app/dts/behaviors/reset.dtsi` of `v0.3` defines that behavior in each build.

| Half | First flash | Later flashes |
| --- | --- | --- |
| Left | Double-tap the reset button of the left half. | Double-tap the reset button of the left half. The `bootloader` key cannot reach it. |
| Right | The `bootloader` key of `ADJ`, after the flash of the left half. Or double-tap the reset button of the right half. | The `bootloader` key of `ADJ`, or double-tap the reset button of the right half. |

The reset button of each half is on its inner side, as the vendor README says.
A double-tap of the reset button opens the `NICENANO` drive of that half.

## Procedure: flash the left half

In a ZMK split, the central (left) half runs the keymap. The
[ZMK split docs](https://zmk.dev/docs/features/split-keyboards) say: "for keymap
changes it will typically be enough to flash the controller of the central
half." These changes of this port act on the left half:

- The keymap, the encoders, the Bluetooth keys, and the removed combos.
- The Bluetooth name. Only the left half advertises to a computer.
- The trackpad gesture mode and the swipe keys, in `sofle_left.overlay`.
- The size of the behavior queue, in `sofle_left.conf`.
- The build without displays.

Each module pin names the commit that the vendor builds already fetched. Thus
the pins change the module code of neither half. Each vendor commit uses ZMK
`v0.3`, as this port does, so the new left half and the vendor right half
connect as before. A later move of a pin needs a flash of the half that its
module acts on. See
[The driver modules are pinned](#the-driver-modules-are-pinned).

CAUTION: DO NOT FLASH `settings_reset` FOR THIS PORT.
IT ERASES THE PAIRING BETWEEN THE HALVES, AND EACH PAIRING WITH A COMPUTER.
AFTER THAT, YOU MUST FLASH BOTH HALVES AND PAIR EACH COMPUTER AGAIN.

A firmware flash keeps the saved settings, so it keeps the pairing between the
halves. It needs no `settings_reset`. The vendor README flashes
`settings_reset` first. Do not follow it.

CAUTION: BOTH HALVES OPEN A DRIVE WITH THE SAME NAME, `NICENANO`.
CONNECT ONE HALF AT A TIME, AND FLASH `sofle_left` TO THE LEFT HALF ONLY.

1. Do the test before the flash, and record the result.
2. Get the firmware.
3. Turn on both halves.
4. Connect the left half to the computer with a USB cable.
5. Double-tap the reset button of the left half.
6. Wait for the `NICENANO` drive to appear.
7. Copy the left file to that drive:

   ```sh
   cp firmware/<short hash>/sofle_left-nice_nano_v2-zmk.uf2 /Volumes/NICENANO/
   ```

8. Wait for the drive to close. macOS can show a message that the disk did not
   eject correctly. Ignore it.
9. Wait for the left half to restart and to connect to the right half.
10. Do [the tests after the flash](#the-tests-after-the-flash).

The computer keeps its pairing. Its Bluetooth menu can show the old name
`Sofle` until you pair it again.

To go back to the vendor keymap, flash
`sofle_left nice_view_adapter nice_view-nice_nano_v2-zmk.uf2` from
`firmware/2d3502e-vendor/` to the left half, with the same steps.

## Procedure: flash the right half

Do this procedure only if the test before the flash failed.

1. Flash the left half first.
2. Connect the right half to the computer with a USB cable.
3. Hold `NAV`, then hold the right inner thumb key, to reach `ADJ`.
4. Press the `/` position key. The right half restarts into its bootloader.
   Or double-tap the reset button of the right half.
5. Wait for the `NICENANO` drive to appear.
6. Copy the right file to that drive:

   ```sh
   cp firmware/<short hash>/sofle_right-nice_nano_v2-zmk.uf2 /Volumes/NICENANO/
   ```

7. Wait for the right half to restart and to connect to the left half.
8. Do steps 3 to 7 of the test before the flash again, and add a row to the
   result table.
9. If the test fails again, the fault is not in the firmware. Send the result
   to KeyboardHoarders.

## The tests after the flash

Compare each key with the wired Sofle.

- [ ] Each key of `DEF` gives the same result as on the wired Sofle.
- [ ] Each key of `NAV` gives the same result as on the wired Sofle.
- [ ] Each key of `SYM` gives the same result as on the wired Sofle.
- [ ] A push of each encoder does nothing.
- [ ] Hold `NAV`, then hold the right inner thumb key. `ADJ` comes on.
- [ ] On `ADJ`, press `BT_SEL 1`, the `X` position. The computer loses the
      keyboard. Press `BT_SEL 0`, the `Z` position. The keyboard connects to
      the computer again, on profile 0, and types.
- [ ] The left encoder changes the volume. Clockwise raises it.
- [ ] The right encoder scrolls at a usable speed, in the same direction as on
      the wired Sofle.
- [ ] Spin the right encoder fast for two rotations, then stop it. The scroll
      stops in about one second or less. Then turn the left encoder. The
      volume changes at once.
- [ ] A pinch on the trackpad zooms a browser page. Command+Minus and
      Command+Equal do this on macOS.
- [ ] A swipe up opens Mission Control. A swipe down shows the windows of the
      front application. Press Escape after each swipe.
- [ ] Make two or more Spaces in Mission Control. A swipe right moves one Space
      to the right. A swipe left moves one Space to the left.

If the right encoder scrolls too little, set `ZMK_POINTING_DEFAULT_SCRL_VAL` to
156 in `config/sofle.keymap`, and keep `tap-ms` at 24. A speed of 125 or more,
and less than 187.5, sends two units each detent. 156 is the middle of that
range. If it scrolls too much, lower the scroll speed in the Mouse settings of
macOS. One unit each detent is the minimum, so the keymap cannot scroll less. A
change of either value needs a flash of the left half only.

If a swipe does nothing, open System Settings > Keyboard > Keyboard Shortcuts >
Mission Control. Turn on "Mission Control", "Application windows", "Move left a
space", and "Move right a space". If the Space moves in the wrong direction,
swap `LC(RIGHT)` and `LC(LEFT)` in `config/sofle_left.overlay`. If a swipe up
shows the application windows, swap `LC(UP)` and `LC(DOWN)`. Then flash the left
half only.

If a key gives the vendor binding, or a layer shows a name that
`config/sofle.keymap` does not give, a saved ZMK Studio change hides the new
keymap. Open ZMK Studio and select "Restore Stock Settings". That erases the
saved keymap changes only. The pairings stay.

## The parity check

`scripts/keymap-parity.ts` in `timmattison/keyboards` is the test of this
keymap. It compares 180 positions and 12 encoder directions against the `.vil`,
which is 60 positions and 4 encoder directions on each of `DEF`, `NAV`, and
`SYM`. It compares `ADJ` with the Corne `ADJ` at the 42 shared positions. It
also finds the route to `ADJ`, and it fails when no route exists.

| Command, from `timmattison/keyboards` | Result |
| --- | --- |
| `./scripts/keymap-parity.ts --check` | Check `zmk-config-sofle/config/sofle.keymap` of the main checkout |
| `./scripts/keymap-parity.ts --check --root ~/code/keyboards --sofle-keymap <path>/config/sofle.keymap` | Check the keymap of a worktree, before it merges |
| `./scripts/keymap-parity.ts --self-test` | Run the tests for the script itself |

Exit 0 means that the files match. Exit 1 means that they differ, or that no
route reaches `ADJ`. Exit 2 means that the script cannot answer.

On 2026-09-29, `--check` exits 0 for the keymap of this port. Run it after each
change of `config/sofle.keymap`.

CAUTION: A GREEN CHECK MEANS THAT THE FILES AGREE, NOT THE KEYBOARD IN MY HANDS.
IT KNOWS NOTHING ABOUT THE FIRMWARE ON EACH HALF, A SAVED STUDIO CHANGE, OR THE
TRACKPAD.

## Procedure: change the keymap with ZMK Studio

1. Open `zmk.studio`.
2. Connect the **left** half to the computer with a USB cable.
3. Select USB.
4. Select `SofleWireless` from the list of devices.
5. Hold `NAV`, then hold the right inner thumb key, to reach the `ADJ` layer.
6. Press the `G` position key to unlock the keyboard.

CAUTION: ZMK STUDIO WRITES THE KEYMAP TO THE KEYBOARD, NOT TO THIS REPOSITORY.
A SAVED STUDIO CHANGE STAYS AFTER A FIRMWARE FLASH, AND IT HIDES THE KEYMAP OF
THE NEW FIRMWARE AT EACH POSITION THAT IT CHANGED.

To keep a change, edit `config/sofle.keymap`, commit it, and flash the left
half. Then select "Restore Stock Settings" in ZMK Studio, so that the keymap of
the firmware applies again. The ZMK Studio docs and `zmk_keymap_reset_settings` in
`app/src/keymap.c` of `v0.3` give this behavior.

## The history of the decisions

The commit messages and issue timmattison/keyboards#4 are the record.

| Source | Decision |
| --- | --- |
| `2d3502e` | The last vendor commit. It sets RDY to D4. This port starts here. |
| The port, timmattison/keyboards#4 | Replace the vendor keymap with the wired Sofle keymap, take `ADJ` from the Corne, and remove the vendor combos. Remove the nice!view shields. Send macOS shortcuts from the trackpad gestures, with the Mission Control and Spaces shortcuts on the swipes. Name the keyboard `SofleWireless`. Pin the two driver modules. |

The port merges into `main` as one commit, so this table names no commit of
the port branch. `git log --oneline 2d3502e..main` shows the port commit and
each commit after it. The issue gives the reason for each decision.
