# Notes on this setup

These are my notes, not the vendor ones. `README.md` came from KeyboardHoarders.
Only its flash lines and its lines about the trackpad gestures are mine. The
flash lines point to this file. Read this file instead. This file records what
my wireless Sofle actually is, and why.

Three parts of `README.md` are wrong for this keyboard:

- The Keymap image shows the vendor layers and the vendor combos. This port
  replaces them. See [The layers](#the-layers). To see the keymap of a
  firmware as an image, see
  [Procedure: see the keymap of a firmware](#procedure-see-the-keymap-of-a-firmware).
- The trackpad section gives RDY on D0. The vendor confirmed D4 on 2026-09-29.
  See [The trackpad](#the-trackpad).
- The Bluetooth image shows the vendor `ADJUST` layer, with 5 profiles on the
  number row and an `EP TOG` key. This port has 3 profiles on the bottom row of
  `ADJ`, and no `EP TOG` key. See
  [Where the special keys are](#where-the-special-keys-are).

## Hardware

| Part | What I use |
| --- | --- |
| Vendor | KeyboardHoarders. The vendor config is [`KeyboardHoarders/Sofle2enc-TPS`](https://github.com/KeyboardHoarders/Sofle2enc-TPS), and the `upstream` remote points to it. |
| Controller | A nice!nano v2, one in each half. The board target is `nice_nano@2.0.0//zmk` |
| Display | None. `build.yaml` builds no `nice_view` shield |
| Shields | `sofle_left` and `sofle_right`, from ZMK `5b51501` |
| Layout | 4 rows of 6 keys and 5 thumb keys on each half, 58 keys in all |
| Encoders | One on each half, at the inner end of the bottom row. The push of each encoder is a key position too, so each layer holds 60 positions. |
| Trackpad | An Azoteq TPS43 on the right half, on the display header |
| Bluetooth name | `SofleWireless`. The vendor firmware uses `Sofle`. |

The right half is the central half. It reads the trackpad, runs the keymap,
holds the Bluetooth profiles, and talks to ZMK Studio. The left half is the
peripheral half. It sends its keys and its encoder to the right half.
[The right half is the central half](#the-right-half-is-the-central-half) gives
the reason. Before timmattison/keyboards#15, the left half was the central half.

### The right half is the central half

The sofle shield of ZMK makes the left half central by default.
`config/sofle_right.conf` sets `CONFIG_ZMK_SPLIT_ROLE_CENTRAL=y`, and
`config/sofle_left.conf` sets it to `n`. timmattison/keyboards#15 holds the
decisions.

The reason is the lag of the trackpad. The cursor got slow and lagged at
random. A USB log of the right half found the cause (timmattison/keyboards#8):

| Measure | Result, in 658 s of normal use on 2026-10-02 |
| --- | --- |
| Report interval of the trackpad during a touch | Median 13.1 ms, 95% within 13.9 ms |
| Events to the link between the halves | 9494, two for each report |
| Events that the split queue of the right half discarded | 675, which is 7.1% |
| The worst second | 116 events, and 115 of them discarded |

The trackpad read its reports on time. The link between the halves stalled at
random. Each stall filled the queue of 32 events on the right half, and ZMK
then discarded the oldest event. Thus the cursor lagged, and it moved less than
the finger. A USB cable on either half made the lag worse.

As the central half, the right half sends the trackpad events to the computer
directly. They never use the link between the halves. Only the keys and the
encoder of the left half use that link, and they give a few events each second.

The switch has three costs:

- The right half uses more battery. It holds the connection to the computer and
  the trackpad.
- The trackpad events use the link from the right half to the computer. The log
  did not measure that link.
- The keys of the left half use the link between the halves, and a stall delays
  them. Before the switch, the keys of the right half used that link.

The build cases `tests/sofle-right-central` and `tests/sofle-left-peripheral`
test the roles. Each one configures one half with the real ZMK build and reads
`zephyr/.config`. See [Procedure: run the firmware tests](#procedure-run-the-firmware-tests).

The switch needs a flash of both halves and erases every pairing. See
[Procedure: switch the central half to the right half](#procedure-switch-the-central-half-to-the-right-half).
Record each board test of the switch here:

| Date | Firmware | Halves connect | Left keys type | Studio over USB | Lag in 10 minutes of trackpad use |
| --- | --- | --- | --- | --- | --- |
| Not done yet | Not done yet | Not done yet | Not done yet | Not done yet | Not done yet |

Add a row for each test. Keep the old rows.

## Build targets

`build.yaml` makes three firmware files through GitHub Actions:

| Target | Purpose |
| --- | --- |
| `sofle_left` | The left half, which is the peripheral half. It has no Studio snippet. |
| `sofle_right` | The right half, which is the central half. It holds the trackpad driver and the trackpad listener. It adds the `studio-rpc-usb-uart` snippet, so ZMK Studio works over USB. |
| `settings_reset` | A recovery image. It erases every saved pairing. Flash it only for the switch of the central half, or when the halves do not connect. |

The `firmware` artifact of a green run holds these three files:

| File | Flash it to |
| --- | --- |
| `sofle_left-nice_nano@2.0.0__zmk-zmk.uf2` | The left half. Flash it after each move of the ZMK pin, and after a change of the left half. |
| `sofle_right-nice_nano@2.0.0__zmk-zmk.uf2` | The right half |
| `settings_reset-nice_nano@2.0.0__zmk-zmk.uf2` | Nothing, for a keymap change. Read the caution before the flash procedure. |

The workflow writes each `/` of the board name as `_`. Thus the board
`nice_nano@2.0.0//zmk` gives `nice_nano@2.0.0__zmk` in each file name.

The files of a `v0.3` build hold `nice_nano_v2`, for example
`sofle_left-nice_nano_v2-zmk.uf2`. A file name thus tells which ZMK it holds.

A vendor build names its left file
`sofle_left nice_view_adapter nice_view-nice_nano_v2-zmk.uf2`, because the
vendor built the left half with a display. A file with `nice_view` in its name
is thus a vendor file.

Four builds matter:

| Run | Commit | What it holds |
| --- | --- | --- |
| 36633652406, attempt 2 | `2d3502e`, the last vendor commit | The vendor keymap. It is the baseline of the vendor config before any change. |
| 36655846388 | `8db1882`, on the port branch `issue-4` | The first green build of this port, on ZMK `v0.3` |
| 37015940433 | `f459a85`, on the branch `zmk-main` | The first green build on ZMK `main`. All jobs are green. |
| 37066915260 | `be268bf`, on the branch `issue-15` | The right half as the central half, on top of #5. All jobs are green. |

Run 37015940433 made these files, in the `firmware` artifact:

| File | Size |
| --- | --- |
| `sofle_left-nice_nano@2.0.0__zmk-zmk.uf2` | 538624 bytes |
| `sofle_right-nice_nano@2.0.0__zmk-zmk.uf2` | 417280 bytes |
| `settings_reset-nice_nano@2.0.0__zmk-zmk.uf2` | 105472 bytes |

Each target has `CONFIG_ZMK_BOARD_COMPAT=y`, so the board reports explicit ZMK
compatibility. These values are in the build log of that run:

| Value | Left half | Right half |
| --- | --- | --- |
| RAM | 80374 bytes (30.66%) | 40032 bytes (15.27%) |
| Flash | 269216 bytes (33.20%) | 208424 bytes (25.70%) |
| `CONFIG_ZMK_STUDIO` | `y` | `y` |
| `CONFIG_INPUT_THREAD_STACK_SIZE` | `2048` | `2048` |
| `CONFIG_ZMK_INPUT_SPLIT_MSG_QUEUE_SIZE` | `32` | `32` |
| `CONFIG_ZMK_BEHAVIORS_QUEUE_SIZE` | `256` | Not set |
| `CONFIG_INPUT_TPS43` | Not set | `y` |

In run 37015940433, the left half was the central half. Run 37066915260 builds
the right half as the central half. Run 37060765320 built the same change before
the rebase onto #5, as `1faf206`, with the same sizes and values. Run
37066915260 made these files:

| File | Size |
| --- | --- |
| `sofle_left-nice_nano@2.0.0__zmk-zmk.uf2` | 386048 bytes |
| `sofle_right-nice_nano@2.0.0__zmk-zmk.uf2` | 567296 bytes |
| `settings_reset-nice_nano@2.0.0__zmk-zmk.uf2` | 105472 bytes |

These values are in the build log of run 37066915260. A value that the log does
not print is not set.

| Value | Left half | Right half |
| --- | --- | --- |
| RAM | 39376 bytes (15.02%) | 80566 bytes (30.73%) |
| Flash | 192972 bytes (23.79%) | 283416 bytes (34.95%) |
| `CONFIG_ZMK_SPLIT_ROLE_CENTRAL` | Not set | `y` |
| `CONFIG_ZMK_USB` | Not set | `y` |
| `CONFIG_ZMK_STUDIO_TRANSPORT_UART` | Not set | `y` |
| `CONFIG_ZMK_STUDIO` | `y` | `y` |
| `CONFIG_INPUT_THREAD_STACK_SIZE` | `2048` | `2048` |
| `CONFIG_ZMK_INPUT_SPLIT_MSG_QUEUE_SIZE` | Not set | Not set |
| `CONFIG_ZMK_BEHAVIORS_QUEUE_SIZE` | `64`, the default | `256` |
| `CONFIG_INPUT_TPS43` | Not set | `y` |

Until timmattison/keyboards#10, this config gave two build warnings: the
deprecated `label` and `global-quick-tap` properties of the old `hm` node. The
home row mods in `config/homerow-mods.dtsi` hold neither property.

Two warnings come from ZMK and not from this config. The first is
"Deprecated symbol KSCAN is enabled". The second is on the peripheral half:
"ZMK_USB was assigned the value 'y' but got the value 'n'". ZMK sets
`CONFIG_ZMK_USB=y` in `nice_nano_nrf52840_zmk_2_0_0_defconfig`, and a peripheral
half has no USB HID. Run 37066915260 gives it on `sofle_left`. Before the switch
of the central half, it was on `sofle_right`.

### ZMK and Zephyr versions

This repository builds the fork timmattison/zmk, pinned at commit `128d801` on
its `main` branch. That commit is `5b51501` with one fix of the hold-tap and its
tests, from timmattison/zmk#1. See [The fork of ZMK](#the-fork-of-zmk).
`5b51501` is the merge of
zmkfirmware/zmk#3110, "Use our managed queue for input report to avoid
deadlock". The old `v0.3` build could freeze the right half. The input thread
waited for a Bluetooth TX context, and the system work queue waited for the
input thread. The fix sends the input reports of a peripheral from a queue of
its own. timmattison/keyboards#8 gives the cause of the freeze. The decisions
of the move are in timmattison/keyboards#9. The table below records them.

| Topic | Decision | Reason |
| --- | --- | --- |
| ZMK | Pin `128d801693cd986eeb4b941b6fcf5177c88e41d7`, on `main` of the fork timmattison/zmk | It is `5b51501` (the head of `main` on 2026-10-01, the merge of zmkfirmware/zmk#3110) plus the fix of the hold-tap. A pin keeps a new ZMK commit from changing the firmware with no change in this repository. The modules follow the same rule. The Corne pins `a3df7cd`, which builds the same source. |
| Zephyr | Keep the branch that ZMK names, `v4.1.0+zmk-fixes`. Record its tip on the day of each build. | An override in `config/west.yml` must copy the import list of `app/west.yml`. Each move of the ZMK pin can make that copy stale. |
| Workflow | `timmattison/zmk/.github/workflows/build-user-config.yml@128d801…` | The build tools then match the source. The workflow names the same hash as `config/west.yml`. `@main` can change the build with no change here. |
| Board | `nice_nano@2.0.0//zmk` | It is the Zephyr 4.1 name, and the Corne uses it. `nice_nano_v2` does not resolve on `main`. The revision is written out, so a new default revision cannot build firmware for another controller. |
| Modules | Keep both pins | They build on Zephyr 4.1 (run 37015940433). |
| Input stack | Keep `CONFIG_INPUT_THREAD_STACK_SIZE` at 2048 | zmkfirmware/zmk#3212. |
| Encoder | Keep speed 94, `tap-ms` 24, `steps` 60, and 30 triggers each rotation | See [The encoders](#the-encoders). |
| Flash | Flash both halves with `./scripts/flash.ts both`, with the files of one build. See [Procedure: flash both halves](#procedure-flash-both-halves). | The two halves must run the same ZMK. |

`config/west.yml` pins `zmk` to the full hash. It has no default revision.
Zephyr comes from the import of `app/west.yml` at that pin. That file names the
branch `v4.1.0+zmk-fixes`, and not a commit. Thus the Zephyr code can change
with no change in this repository. This table records the tip on the day of
each build:

| Date | Zephyr tip | What the tip is |
| --- | --- | --- |
| 2026-10-02 | `10ba6d0cb`, committed 2026-08-14 | "Bluetooth: Controller: Fix prepare pipeline overflow". It fixes the lockup of an nRF52840 split central in zmkfirmware/zmk#3480. |
| 2026-10-09 | `10ba6d0cb`, no change | The same tip. Run 37978044483 built the pin `a3df7cd`. |
| 2026-10-10 | `10ba6d0cb`, no change | The same tip. Run 38009441335 built `0f9af6c`, the last head of the branch of the fork. Its tree is the tree of the pin `128d801`. The firmware tests on `128d801` got the same tip. |

The workflow `.github/workflows/build.yml` names the same hash. The build tools
then match the source.

#### The fork of ZMK

ZMK `5b51501` has a defect in the hold-tap. The home row mods use
`hold-trigger-on-release`. In `app/src/behaviors/behavior_hold_tap.c`, lines
737 to 743, ZMK counted the release of a key that went down before the home row
key. That is a roll into the home row key. For example, "use?" typed "usef/".
`E` went down first, and `F` went down while `E` was still down. `E` came up
while `F` was down. ZMK counted that release as the first other key, and `F`
became a hold when `/` came next.

The fix: with `hold-trigger-on-release`, a release counts only when the hold-tap
captured the press of that key. Thus only a key that went down after the
hold-tap counts. This is the rule of QMK Chordal Hold. Only hold-taps with
`hold-trigger-on-release` change.

| Item | Value |
| --- | --- |
| Fork | https://github.com/timmattison/zmk, a fork of zmkfirmware/zmk |
| Pull request | timmattison/zmk#1. On 2026-10-10, it squash-merged into `main` of the fork as `128d801`. GitHub then deleted the branch `hold-trigger-on-release-rollover`. The branch had five commits on `5b51501`: the test commit, the fix, two more test commits, and a record commit. `refs/pull/1/head` of the fork keeps them. |
| Test commit | `6272b64`, "test(hold-tap): add rollover cases for hold-trigger-on-release" |
| Fix commit | `a3df7cd`, "fix(hold-tap): count only releases of keys pressed after the hold-tap". The Corne pins it. The tag `corne-zmk-pin` of the fork points at it, so the fork keeps it. |
| Later test commits | `ad9dee9` and `1f0a6d3`. They add more rollover cases, and they change only `app/tests/hold-tap`. |
| Pin | `128d801`. Its tree is the tree of `0f9af6c`, the last head of the branch. It differs from `a3df7cd` only in `app/tests/hold-tap`. |

The commits of the fork change only `app/` and `docs/`. Thus the workflow file
of the fork is the workflow file of `5b51501`.

The ZMK tests of the fork are `on-release-rollover-trigger` and
`on-release-rollover-no-trigger`. The fix also changed the snapshot of
`on-release-no-trigger`. That test released a trigger key that never went down.
At `a3df7cd`, the full `app/tests/hold-tap` suite of the fork passes (84 of 84).

These 5 cases of this repository fail without the fix:
`hrm-rollover-then-shift`, `hrm-right-rollover-then-shift`,
`hrm-rollover-then-same-hand-stays-letters`,
`hrm-right-rollover-then-same-hand-stays-letters`, and
`hrm-rollover-then-held-shift`.

No pull request to zmkfirmware/zmk exists yet. When ZMK takes the same fix,
move the pin back to zmkfirmware/zmk, and remove the remote `timmattison` from
`config/west.yml`.

To move the ZMK pin, do these steps:

1. Merge the new ZMK commit of zmkfirmware/zmk into `main` of the fork
   timmattison/zmk.
2. Run the ZMK hold-tap tests of the fork (`app/tests/hold-tap`). All must
   pass.
3. Push `main` of the fork. The new hash is the head of `main`.
4. Change the hash in `config/west.yml`.
5. Change the hash in `.github/workflows/build.yml` to the same value.
6. Push, and wait for a green build.
7. Run `scripts/firmware-test.ts`. The 5 rollover cases fail when the fix is
   missing.
8. Read the Zephyr tip in the build log. Add a row to the table above.
9. Flash both halves. See [Procedure: flash both halves](#procedure-flash-both-halves).
10. Move the pin of `zmk-config-corne` to the same hash. "The fork of ZMK" in
    its `NOTES.md` gives the steps.

`zmk-config-corne` pins the commit `a3df7cd` of `timmattison/zmk`, in
`config/west.yml` and in its build workflow. `a3df7cd` and `128d801` differ only
in `app/tests/hold-tap`, so the two pins build the same firmware source. Both
repositories use the same board name:

| Repository | ZMK | Board |
| --- | --- | --- |
| `zmk-config-sofle` | `timmattison/zmk`, pinned at `128d801` (`5b51501`, the fix of the hold-tap, and its tests) | `nice_nano@2.0.0//zmk` |
| `zmk-config-corne` | `timmattison/zmk`, pinned at `a3df7cd` (`5b51501` and the fix of the hold-tap) | `nice_nano@2.0.0//zmk` |

The Corne `NOTES.md` explains the Zephyr 4.1 board names. The old name
`nice_nano_v2` does not build on ZMK `main`.

## Configuration and the reason for each option

`config/sofle.conf` applies to both halves:

| Option | Value | Reason |
| --- | --- | --- |
| `CONFIG_EC11` | `y` | The encoder driver. Each half has an encoder. |
| `CONFIG_EC11_TRIGGER_GLOBAL_THREAD` | `y` | The encoder interrupts run on the global work queue. The ZMK encoder docs give this pair of options. |
| `CONFIG_ZMK_SLEEP` | `y` | Deep sleep, to save the battery. |
| `CONFIG_ZMK_IDLE_SLEEP_TIMEOUT` | `900000` | Deep sleep after 15 minutes with no activity. This is the ZMK default. The vendor wrote it out. |
| `CONFIG_BT_CTLR_TX_PWR_PLUS_8` | `y` | Radio power of +8 dBm, for range. +8 dBm is the maximum of the nRF52840. The vendor set it. The Corne uses the same value. |
| `CONFIG_BT_CTLR_PHY_2M` | `n` | Each link uses the 1M PHY, not the 2M PHY. The 1M PHY gives about 3 dB more margin, so a leg between the halves delays fewer keys of the left half. See [The link between the halves uses the 1M PHY](#the-link-between-the-halves-uses-the-1m-phy). |
| `CONFIG_ZMK_KEYBOARD_NAME` | `"SofleWireless"` | It matches `CorneWireless`. It differs from the wired Sofle and from the vendor name `Sofle`. |
| `CONFIG_ZMK_STUDIO` | `yes` | Lets me edit the keymap live. Kconfig reads only the first letter, so `yes` gives `y`. The build log shows `CONFIG_ZMK_STUDIO=y`. |
| `CONFIG_ZMK_POINTING` | `y` | Pointing support. The mouse buttons, the scroll encoder, and the trackpad need it. |
| `CONFIG_ZMK_MOUSE` | `y` | The old name of `CONFIG_ZMK_POINTING`. ZMK `5b51501` keeps it as "(Deprecated) Mouse Support" in `app/src/pointing/Kconfig`, and it adds nothing here. The vendor wrote it. |
| `CONFIG_INPUT_THREAD_STACK_SIZE` | `2048` | A larger stack for the input thread. The trackpad events and their processors run in this thread on the right half, which is the central half. The default at `5b51501` is 1024 on each half. zmkfirmware/zmk#3212 says that the behavior processors need more than the default on the central half. The left half has no input device, and the value costs it 1 KB of RAM. |

`config/sofle_right.conf` applies to the right half only:

| Option | Value | Reason |
| --- | --- | --- |
| `CONFIG_ZMK_SPLIT_ROLE_CENTRAL` | `y` | The right half is the central half. The sofle shield of ZMK makes the left half central by default, and this value overrides that default. See [The right half is the central half](#the-right-half-is-the-central-half). |
| `CONFIG_I2C` | `y` | The bus of the trackpad. |
| `CONFIG_INPUT_TPS43` | `y` | The trackpad driver, from `zmk_driver_azoteq`. It compiles into `sofle_right` only. |
| `CONFIG_ZMK_BEHAVIORS_QUEUE_SIZE` | `256` | The queue of the encoder taps. The keymap runs on the central half, so the queue does too. The default of 64 items holds about one rotation of the right encoder. A full queue can drop the release of a scroll, and the page then scrolls with no end. 256 items hold about 4 rotations, in about 6 KB of RAM. See [The encoders](#the-encoders). |

`config/sofle_left.conf` applies to the left half only:

| Option | Value | Reason |
| --- | --- | --- |
| `CONFIG_ZMK_SPLIT_ROLE_CENTRAL` | `n` | The left half is the peripheral half. The sofle shield of ZMK makes the left half central by default, and this value overrides that default. |

`config/sofle_left.overlay` held only the split proxy of the trackpad. The
switch of the central half removed it.

No half has an input-split node, so ZMK builds no
`CONFIG_ZMK_INPUT_SPLIT_MSG_QUEUE_SIZE` queue. zmkfirmware/zmk#3110 added that
queue for the input events of a peripheral half. When it was full, it discarded
the oldest event. Before the switch of the central half, this queue held each
trackpad event of the right half, and it discarded 7.1% of them in the log of
timmattison/keyboards#8.

### The link between the halves uses the 1M PHY

With a leg between the halves, the keys of the left half arrived late. They
came out after the keys of the right half. The keys `W E M O` could give
`M O W E`. timmattison/keyboards#20 holds the decisions.

The cause is that a key event has no time. The left half is the peripheral half.
Its key event holds only the key position and the press state
(`key_position_event` in `app/include/zmk/split/transport/types.h` at ZMK
`5b51501`). When a leg blocks the radio, the left half sends the packet again at
each connection event, every 7.5 ms. The right half gives each key the time at
which it arrives. Thus a late key comes after the keys that the right half read
in that time.

The 1M PHY gives more margin. `ZMK_SPLIT_BLE` selects `BT_AUTO_PHY_UPDATE`, so
the Zephyr host asks for the 2M PHY on each connection
(`subsys/bluetooth/host/conn.c`). The nRF52840 datasheet gives a sensitivity of
about −92 dBm at 2M and −95 dBm at 1M. Thus the 1M PHY gives about 3 dB more
margin, in both directions.

`CONFIG_BT_CTLR_PHY_2M=n` in `config/sofle.conf` removes the 2M PHY from the
controller. The host does not ask for it. The controller refuses a 2M request
from the other half or from the computer. On the nRF52840, nothing selects
`BT_CTLR_PHY_2M`. The only `select` of it is `BT_CTLR_PHY_2M_NRF`, which is for
the nRF51. Thus Kconfig keeps `n` with no warning.

The option names the PHY, not `CONFIG_ZMK_BLE_EXPERIMENTAL_CONN`. At `5b51501`,
that option only changes the default of `BT_CTLR_PHY_2M` to `n` (`app/Kconfig`).
Its help says that it holds settings "planned to be default in future versions".
A later move of the ZMK pin can thus add more changes, with no change in this
repository.

The change has two costs. The link to the computer also uses the 1M PHY. The
trackpad sends a small report about every 13 ms, and the 1M PHY has sufficient
capacity for that rate. Each packet also stays on the air about twice as long,
so both halves use a little more battery.

The issue rejected these options:

- More transmit power. +8 dBm is the maximum, and both halves use it.
- A shorter connection interval. `CONFIG_ZMK_SPLIT_BLE_PREF_INT` is 6, which is
  7.5 ms. That is the minimum of Bluetooth LE.
- A time in each key event. The split protocol of ZMK has no field for it, so
  that is a change to ZMK.
- The coded PHY. It gives about 11 dB more than the 2M PHY (−103 dBm), but ZMK
  has no option for it. It needs a C module in this repository, and it uses more
  battery.

3 dB can be too small, because a leg absorbs much of the signal at 2.4 GHz.
[The leg test](#procedure-the-leg-test) shows the result. If the delays stay,
timmattison/keyboards#21 tries the coded PHY.

The build cases `tests/sofle-left-radio` and `tests/sofle-right-radio` read
`CONFIG_BT_CTLR_PHY_2M` and `CONFIG_BT_CTLR_TX_PWR_DBM` from the build of each
half. The power value is in each case, so a later change cannot lower it with no
failure. See [Procedure: run the firmware tests](#procedure-run-the-firmware-tests).

The option compiles into both halves. Flash both halves, with files of the same
build. See [Procedure: flash both halves](#procedure-flash-both-halves). The
pairings stay, because the two halves agree on the PHY again at each
connection. Do not flash `settings_reset`.

### The trackpad gestures send macOS shortcuts

`config/tps43-listener.dtsi` turns the trackpad events into mouse movement,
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

The four swipe rows do nothing now, because the right half sends no swipe. See
[The swipes are off](#the-swipes-are-off). The swipe keys stay in
`config/tps43-listener.dtsi` for timmattison/keyboards#14.

Nobody knows yet if the TPS43 sends `INPUT_BTN_EAST` for a swipe to the right.
The tests of timmattison/keyboards#14 find out.

This file compiles into the right half, so a change to it needs a flash of the
right half only.

### No displays

The keyboard has no displays. `build.yaml` builds the left half without
`nice_view_adapter nice_view`. The right half already builds without them,
because the trackpad uses the display header.

### The driver modules are pinned

`config/west.yml` pins each driver module to a full commit hash. With a branch
name, a new commit of a module changes the firmware with no change in this
repository. To move a pin, change the hash and get a green build. Then flash
the half that the module acts on. Both modules act on the right half.

| Module | Pin | Purpose |
| --- | --- | --- |
| `beekeeb/zmk_driver_azoteq` | `c329f309b7481e5723603550b15f48e24d0c8a6a`, "Add three_finger_swipe throttle", 2026-07-11 | The TPS43 driver. It compiles into `sofle_right` only. |
| `beekeeb/zmk-input-zoom` | `91bbe0c0e02145da50c9df798489479d28be1804`, "Initial commit", 2026-06-23 | The zoom processor of `tps43-listener.dtsi`. It acts on the right half. |

Both modules build on Zephyr 4.1 at these pins, as the log of run 37015940433
shows. `tps43.c` compiles into `sofle_right`. Nobody patched a module. The first
test of these pins on Zephyr 4.1 is that run.

Each target compiles `input_processor_zoom.c`, as the log of run 37015940433
shows. Only `config/tps43-listener.dtsi` has a zoom node, and the module makes a
device only for a zoom node. Thus the zoom code does nothing in the half without
the listener, and in `settings_reset`. In those two logs, the warning
`'zoom_driver_api' defined but not used` shows this. The same warning was in the
logs on `v0.3`. In run 37015940433, the half without the listener was
`sofle_right`. Since the switch of the central half, it is `sofle_left`.

These are the commits that the vendor builds used. The vendor `west.yml` named
the branch `main` for both modules. The logs of vendor run 35932323567
(2026-09-23) and of the baseline run 36633652406 both say
`HEAD is now at c329f30 Add three_finger_swipe throttle` and
`HEAD is now at 91bbe0c Initial commit`. Run 36655846388 of this port fetched
the same two commits, and so did run 37015940433.

CAUTION: DO NOT PIN THE DRIVER TO `52fcfe5`. ISSUE 4 OF `timmattison/keyboards`
NAMES THAT HASH, BUT NO VENDOR BUILD USED IT. IT IS THE HEAD OF `master`, THE
DEFAULT BRANCH OF THE MODULE.

`c329f30` is 5 commits ahead of `52fcfe5`. Those commits (2026-06-23 to
2026-07-11) change `drivers/input/tps43.c` and add a three-finger swipe.

## The layers

Four layers, defined in `config/sofle.keymap`. To see them as an image, run
`./scripts/keymap-image.ts --commit HEAD`. See
[Procedure: see the keymap of a firmware](#procedure-see-the-keymap-of-a-firmware).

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

Four hold-tap behaviors give a modifier on hold and a letter on tap. They live
in `config/homerow-mods.dtsi`. `sofle.keymap` includes that file, and each
`tests/hrm-*` case includes it too.

| Hand | Node | Keys | Flavor |
| --- | --- | --- | --- |
| Left | `hml` | `A` = Control, `S` = Alt, `D` = GUI | `tap-preferred` |
| Left | `hsl` | `F` = Shift | `balanced` |
| Right | `hsr` | `J` = Shift | `balanced` |
| Right | `hmr` | `K` = GUI, `L` = Alt, `;` = Control | `tap-preferred` |

The four nodes have the same values, except the flavor and the trigger
positions.

| Property | Value | Reason |
| --- | --- | --- |
| `flavor` of `hsl` and `hsr` | `balanced` | A key that goes down and comes up while `F` or `J` is down makes Shift. Thus `F` held over a tap of `/` gives `?`, even when `F` is down for less than the tapping term. A roll, where the home row key comes up first, stays two letters. |
| `flavor` of `hml` and `hmr` | `tap-preferred` | Control, Alt, and GUI give their modifier only when the key stays down for the tapping term. A key that goes down and comes up under them does not make a hold. Thus a fast "smile" types "smile", not Alt+M. The next section gives the reason. |
| `hold-trigger-key-positions` | `hml` and `hsl`: each key of the right hand and each thumb key. `hmr` and `hsr`: each key of the left hand and each thumb key. | Only a key of the other hand or a thumb key makes a hold. A fast sequence on one hand stays letters. A thumb key gives the modifier, so Shift+Space works, and Alt+Backspace works after the tapping term. ZMK takes one list for each node, so each hand has its own nodes. |
| `hold-trigger-on-release` | On | ZMK reads the trigger position at the first release after the home row key, not at the first press. A second home row key of the same hand is still down at that time, so it does not count. Thus `D`+`F`+`P` gives GUI+Shift+P, and `L`+`;` gives Control+Alt. Only the release of a key that went down after the home row key counts. ZMK `5b51501` also counted a key that went down before it (a roll into the home row key). The fork fixes this: see [The fork of ZMK](#the-fork-of-zmk). Thus "use?" types "use?". |
| `tapping-term-ms` | 200 | A home row key that stays down for 200 ms gives the modifier, with no other key. |
| `quick-tap-ms` | 180 | A second press of the same key less than 180 ms after the first press is a tap at once. A hold of it repeats the letter. |
| Idle rule | None | No `global-quick-tap` and no `require-prior-idle-ms`. [Why the home row mods have no idle rule](#why-the-home-row-mods-have-no-idle-rule) gives the reason. |

The positions of the trigger lists are the Sofle positions: the left hand is
0–5, 12–17, 24–29, and 36–42, the right hand is 6–11, 18–23, 30–35, and
43–49, and the thumbs are 50–59. 42 and 43 are the encoder pushes.

`config/homerow-mods.dtsi` of `zmk-config-corne` holds the same four nodes,
with the Corne positions. Keep the two files the same, except the positions.

The wired Sofle has the same rules after its Vial steps in `TODO.md` of
timmattison/keyboards. It needs firmware from the `vial` branch of `vial-qmk`
that holds PR timmattison/vial-qmk#10 (branch `issue-35`), Permissive Hold and
Chordal Hold on, and no Flow Tap. Vial holds
one Permissive Hold switch for the whole keyboard. The `bertotrackpad` keymap,
which the wired Sofle builds, defines `PERMISSIVE_HOLD_SHIFT_ONLY` in its
`config.h`. Then `get_permissive_hold` gives the switch to the Shift mod-taps
only (`is_permissive_hold_key` in `quantum/permissive_hold_shift_only.h`). So Shift acts like `hsl` and `hsr`, and Control, Alt,
and GUI act like `hml` and `hmr`. The parity check knows this rule. See
[The parity check](#the-parity-check).

The same firmware gives each thumb the hand `*` for Chordal Hold, so each thumb
key is a trigger of both hands on all three keyboards.

A change of `config/homerow-mods.dtsi` is a keymap change, so flash the
right half only. A move of the ZMK pin needs a flash of both halves. See
[Procedure: flash both halves](#procedure-flash-both-halves).

#### Why Shift and the other modifiers have different flavors

Issue timmattison/keyboards#11 gave each home row key the `balanced` flavor, so
that a fast `J`+`1` types "!". It left one decision open: what to do when a
roll across the hands gives a modifier too often. On 2026-11-17, a fast "smile"
typed Alt+M on this keyboard, about once in a few tries. `M` went down and came
up while `S` was still down, and `balanced` made that a hold. The wireless
Corne still ran the old `tap-preferred` rules at that time, and it never typed
Alt+M.

Each fault that issue timmattison/keyboards#11 and issue
timmattison/keyboards#10 fixed came from Shift or from the idle rule. The Alt+M
fault came from Control, Alt, and GUI. So each group got the flavor that suits
it:

- Shift stays `balanced`. "why?", "use?", and a fast "!" still give Shift.
- Control, Alt, and GUI went back to `tap-preferred`, with no idle rule. They
  give their modifier only after the 200 ms tapping term, as the old Corne did.

The tests `hrm-alt-over-a-fast-tap-stays-letters` and
`hrm-right-gui-over-a-fast-tap-stays-letters` hold the new rule.
`hrm-alt-held-over-a-tap` proves that Alt still works after the tapping term.
`hrm-right-gui-held-over-a-tap` proves the same for GUI.
`hrm-shift-over-a-tap` holds the Shift rule.

#### Why the home row mods have no idle rule

Until issue timmattison/keyboards#10, the `hm` node held `global-quick-tap`
with `quick-tap-ms = <180>`. ZMK reads that deprecated property as
`require-prior-idle-ms` with the same value. Thus a home row key was a tap at
once when it came less than 180 ms after the press of another key.

Two things broke on that rule:

- "why?" typed "whyf/". `F` came soon after the `y`, so `F` was a tap, and a
  hold of `F` repeated the `f`.
- `L` and `;` held together for Control+Alt typed "l;". Control+Alt starts my
  dictation software.

The wired Sofle has no idle rule either. Its Flow Tap term, Vial setting 27,
is 0.

#### The costs of these rules

The first cost: Control, Alt, and GUI need the full 200 ms. A fast Alt+Backspace
types "s" and Backspace, and a fast Cmd+C with `K` types "kc". Hold the key for 200 ms
before the other key comes up. The test `hrm-alt-over-a-fast-thumb-stays-letters`
pins this cost.

The second cost: Shift still gives Shift when a key of the other hand goes down
and comes up while `F` or `J` is down, also in a fast word. For example, "je"
with `J` still down when `E` comes up gives "E". A small
`require-prior-idle-ms` can decrease this, but it brings back "whyf/" for a key
that comes sooner than its value.

The third cost: NAV puts the arrows, Home, End, and the numbers 1 thru 5 on
left-hand positions. When such a key comes up less than 200 ms after a
left-hand home row key goes down, the keyboard types the letter and then the
key. This is also true with a layer key down. For example, `S`, then NAV, then
a fast tap of the left arrow gives "s" and the left arrow, not Alt and the left
arrow. If the arrows move to the right hand, the cost of the arrows goes away,
but the keymap then no longer matches the wired Sofle. The test
`hrm-same-hand-arrow-types-the-letter` pins this cost.

The same occurs for `hmr` and `hsr` with the right-hand numbers of NAV, and
with each key of SYM. SYM puts all of its keys on right-hand positions. For
example, `K`, then SYM, then a fast tap of `=` gives "k=", not Cmd+= (zoom in).

To get the modifier, hold the home row key for 200 ms before the other key
comes up. Shift of the other hand gives Shift also when it is down for less
than 200 ms. Press that home row key before the layer key. On NAV, the home
row positions type other keys: `J` types 4, and `D` types the up arrow. Thus
for Shift and an arrow, press `J`, then NAV, then the arrow. For Cmd+= on SYM,
hold `D`, the Cmd of the left hand, for 200 ms, because the left-hand keys of
SYM are transparent.

The fourth cost: each thumb key is in both trigger lists, so a thumb key of the
same half can make a hold. With Shift, this occurs at once: Space with `J`
gives Shift+Space, and Backspace with `F` gives Shift+Backspace. With Control,
Alt, and GUI, it occurs only after the 200 ms tapping term. Thus a fast Space
with `K` types "k" and a space, and Spotlight does not open. A roll, where the
home row key comes up first, stays a letter and the thumb key. The tests
`hrm-thumb-gives-the-mod`, `hrm-right-thumb-gives-the-mod`,
`hrm-shift-thumb-gives-the-mod`, and `hrm-right-gui-thumb-gives-the-mod` pin
this rule.

[Procedure: run the firmware tests](#procedure-run-the-firmware-tests) names
the test of each rule.

#### How to go back to the old rules

Two tags of this repository mark the rules before issue
timmattison/keyboards#35. A tag keeps the rules in git. This repository also
keeps a build of each in `firmware/`.

| Tag | Commit | Rules | A build with these rules |
| --- | --- | --- | --- |
| `hrm-original` | `e86a645` | One `hm` node for all eight keys: `tap-preferred`, `global-quick-tap` with `quick-tap-ms = <180>`, and no trigger positions. ZMK is pinned at `5b51501`. | `firmware/2026-10-09-8b50040`, which `firmware/last-known-good` points at |
| `hrm-before-split` | `1c4ac48` | `hml` and `hmr` for all eight keys: `balanced`, the trigger lists of each hand, `hold-trigger-on-release`, and no idle rule. ZMK comes from the fork, pinned at `128d801`. | `firmware/2026-10-12-0e6bfa6`. Both halves ran it from 2026-10-12. |

Both builds have the right half as the central half.

**Try the old rules with a saved build.** This way needs no commit, and it
is the fast way to compare the rules for a day.

- For the rules of `hrm-original`: run `scripts/flash.ts both --firmware
  firmware/2026-10-09-8b50040`. That build has another ZMK pin, so flash both
  halves. See [Procedure: flash both halves](#procedure-flash-both-halves).
- For the rules of `hrm-before-split`: run `scripts/flash.ts right --firmware
  firmware/2026-10-12-0e6bfa6`. That build has the same ZMK pin as the split
  rules, so the right half is sufficient.

To go back to the current rules after a trial:

1. Run `./scripts/get-firmware.ts --branch main`. It gets the newest build of
   `main` and points `firmware/latest` at it.
2. Run `./scripts/flash.ts both` after a trial of `hrm-original`, because the
   ZMK pin moves back. Run `./scripts/flash.ts right` after a trial of
   `hrm-before-split`.

Do not skip step 1. Without a `--firmware` value, `flash.ts` flashes
`firmware/latest`. On 2026-11-19, that link named `2026-10-12-0e6bfa6`, the
build of `hrm-before-split`, and no build in `firmware/` held the current
rules.

A saved build also holds the keymap of its day. A keymap change after that day
is not in the build.

**Go back to the old rules for good.**

1. Make a worktree from `main`.
2. Change `config/homerow-mods.dtsi`. Keep the four nodes, the keymap, and the
   ZMK pin.
   - For the rules of `hrm-before-split`: set the flavor of `hml` and `hmr` to
     `"balanced"`.
   - For the rules of `hrm-original`: set the flavor of each node to
     `"tap-preferred"`, add `require-prior-idle-ms = <180>;` to each node, and
     remove `hold-trigger-key-positions` and `hold-trigger-on-release`. ZMK
     reads the old `global-quick-tap` as `require-prior-idle-ms`.
   - For a part of the rules: set the flavor of `hsl` and `hsr` to
     `"tap-preferred"`. Then all eight keys use time alone, and a fast `J`+`1`
     types "j1" again.

   `git show hrm-before-split:config/homerow-mods.dtsi` and
   `git show hrm-original:config/sofle.keymap` show the old nodes.
3. Change the `tests/hrm-*` cases. They hold the current rules, so some of
   them fail. Each case that fails names a behavior that comes back.

   Change the text that states the current rules too: the header of
   `config/homerow-mods.dtsi`, and [Home row mods](#home-row-mods) in this
   file, with its tables and its subsections. For the rules of
   `hrm-original`, remove the paragraph of the header that forbids
   `global-quick-tap` and `require-prior-idle-ms`.
4. Make the same change on the wireless Corne and on the wired Sofle.
   "How to go back to the old rules" in `zmk-config-corne/NOTES.md` gives the
   wired steps.
5. Run `./check-parity.sh` in timmattison/keyboards. It must exit 0.
6. Flash the right half. A change of `config/homerow-mods.dtsi` alone needs no
   flash of the left half.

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

In ZMK `5b51501`, `&msc` runs one tick every 16 ms, at a constant speed. Each
tick adds the speed × 16 / 1000 to a remainder and sends the whole part. A
release stops the ticks and discards the remainder. `behavior_input_two_axis.c`
and `mouse_scroll.dtsi` are the same at `v0.3` and at `5b51501`, so this
analysis holds. Only a `(double)` cast in a log line changed. At 94 units each
second, the first tick comes at 16 ms and sends one unit. The release at 24 ms
comes before the second tick at 32 ms. Thus each trigger sends exactly one
unit, as `KC_WH_U` does on the wired Sofle.

| Value | The range that sends one unit each trigger | The middle |
| --- | --- | --- |
| Speed | 62.5 or more, and less than 125 units each second | 94 |
| `tap-ms` | More than 16 ms, and less than 32 ms | 24 |

For each trigger, `scroll_encoder` puts a press and a release in the behavior
queue. The press holds the queue for `tap-ms`, and the volume taps of the left
encoder wait in the same queue. With 24 ms, the queue sends about 41 triggers
each second, or about 1.4 rotations. A faster spin makes a backlog. The default
queue of 64 items holds about one rotation of backlog. `config/sofle_right.conf`
sets 256 items, which hold about 4 rotations. The longest backlog is then about
3 seconds.

CAUTION: DO NOT MAKE `tap-ms` LONGER. A LONG TAP FILLS THE QUEUE. A FULL QUEUE
CAN KEEP A PRESS AND DROP ITS RELEASE. THE PAGE THEN SCROLLS WITH NO END UNTIL
A RESET.

`&sensors { triggers-per-rotation = <30>; }` and `steps = <60>` on each encoder
are the vendor values. Each trigger of the right encoder is one tap of
`scroll_encoder`. zmkfirmware/zmk#3084 changed the sensor remainder on `main`.
The value 360 / 60 gives whole degrees, so this encoder has no remainder. The
tests after the flash check the encoders all the same.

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

The overlay turns on scroll, zoom, single tap, two-finger tap, and
press-and-hold. It turns on no swipe. See [The swipes are off](#the-swipes-are-off).
The overlay also sets `switch-xy`. The axis properties `switch-xy`, `invert-x`,
`invert-y`, and `invert-scroll-y` compile into the right half. A change to them
needs a flash of the right half.

### The swipes are off

`config/sofle_right.overlay` does not set `swipes`. That property turns on the
one-finger swipe of the TPS43 (`drivers/input/tps43.c` lines 599 to 606, at
`c329f30`). The TPS43 calls a movement a swipe when the finger travels a set
distance within a set time. The overlay sets neither value, and a fast
one-finger flick of the cursor meets the default values of the chip. The left
half then sent Control+Up (Mission Control) or Control+Down (application
windows). No value of `swipe-initial-distance` or `swipe-initial-time` can
separate a fast flick from a one-finger swipe, because they are the same
movement.

The overlay does not set `three-finger-swipe` either. The stock code of that
swipe sends a swipe for one count of movement, can send two directions at
once, and sends the swipe again after 300 ms. timmattison/keyboards#14 patches
the driver and turns on the three-finger swipe.

The devicetree case `tests/tps43-gestures` tests the gesture properties of the
right half. It fails if `swipes` or `three-finger-swipe` comes back. See
[Procedure: run the firmware tests](#procedure-run-the-firmware-tests).

A change of these properties needs a flash of the right half. See
[Procedure: flash the right half](#procedure-flash-the-right-half).

### The scroll speed

A two-finger movement scrolls. For each report, the driver on the right half
sends the movement as `INPUT_REL_WHEEL`, or as `INPUT_REL_HWHEEL` when the
movement is mostly horizontal. It multiplies the movement by
`scroll-sensitivity` / 100 first. `config/sofle_right.overlay` sets 100, so each
report sends all of the movement. macOS reads each unit as one click of a mouse
wheel, and Google Maps zooms one step for each click. Thus a short movement
zoomed the map to the end of its range.

`tps43_listener` in `config/tps43-listener.dtsi` holds
`<&zip_scroll_scaler 1 8>`, after `<&zip_xy_scaler 100 100>`. It divides each
vertical and horizontal wheel value by 8.

The processors of `tps43_listener`, in order, are `touch_stopper`,
`zip_xy_scaler`, `zip_scroll_scaler`, `zip_zoom_mapper`, and
`swipe_button_mapper`. `touch_stopper` is first. The driver sends
`INPUT_BTN_TOUCH` at the first contact and at the last lift. ZMK `main` presses
mouse button 0 for that code, and `v0.3` ignored it. Without `touch_stopper`,
each touch holds the left button, so a cursor movement is a drag. The stopper
binds the code to `&none`. Tap-to-click and press-and-hold still click, because
the driver sends `INPUT_BTN_0` and `INPUT_BTN_1` for those. The case
`tests/tps43-touch` tests that the touch code stops and that a tap and a
two-finger tap still click.

| Value | File | Now | Reason |
| --- | --- | --- | --- |
| Divisor | `tps43-listener.dtsi` | 8 | It passed the scroll tests of [The tests after the flash](#the-tests-after-the-flash) on 2026-10-02, on the firmware of run 37012990402. That build is ZMK `v0.3` from before the move to ZMK `main`. The board tests on a `5b51501` build are not done yet. `tests/tps43-scroll` passes on `5b51501`. Google Maps zooms at a usable speed, and a slow movement still scrolls. |
| Multiplier | `tps43-listener.dtsi` | 1 | `scale_val` in `app/src/pointing/input_processor_scaler.c` multiplies in 16-bit math. A large multiplier can overflow. |
| `scroll-sensitivity` | `sofle_right.overlay` | 100 | The driver divides with no remainder. A lower value gives 0 for a small movement, and the scroll then jumps. The driver default is 50. |

The scaler has `track-remainders`. It keeps the part that each division
discards, and it adds that part to the next value. Thus small movements add up,
and a slow movement still scrolls. The listener keeps one remainder for the
vertical wheel and one for the horizontal wheel.

The scaler and the driver both compile into the right half, which is the
central half. A change of the divisor or of `scroll-sensitivity` needs a flash
of the right half only.

The scaler touches neither the right encoder nor the pinch zoom. The `&msc`
bindings of the encoder go through `msc_input_listener` of ZMK, not through
`tps43_listener`. The pinch zoom comes as `INPUT_REL_MISC`, which
`zip_zoom_mapper` reads.

A lower scrolling speed in the macOS settings does not slow the zoom of Google
Maps. I tried it.

This repository moved to ZMK `main` at `5b51501` (timmattison/keyboards#9).
`input_processor_scaler.c` and `scaler.dtsi` are the same at `v0.3` and at
`5b51501`. A byte-for-byte comparison showed this. Thus the divisor result of
the `v0.3` board test holds for the scaler. The listener that the scaler feeds
did change. ZMK `main` presses the left button for `INPUT_BTN_TOUCH`, and
`touch_stopper` now stops that code. The paragraph about `touch_stopper` above
gives the details.

## Procedure: get the firmware

`scripts/get-firmware.ts` gets the firmware of a branch from GitHub Actions.
Do these steps in a checkout of this repository, on the branch to flash. A
worktree is a checkout too.

1. Push the branch to GitHub. The Actions workflow builds the three files.
2. Wait for the build. `gh run watch` shows it, and it stops when the build
   ends. A build takes about 3 to 4 minutes.
3. Run `./scripts/get-firmware.ts`.
4. Read the last line that the tool prints. It states whether this firmware
   holds the commit that the checkout stands on.

| Command | Result |
| --- | --- |
| `./scripts/get-firmware.ts` | Get the newest green firmware of the branch of the checkout |
| `./scripts/get-firmware.ts --branch main` | Get the newest green firmware of `main`, from any checkout |
| `./scripts/get-firmware.ts --self-test` | Run the tests for the tool itself |

The tool writes the three files into `firmware/<date>-<short hash>/` of the
checkout, under short names. It points `firmware/latest` at that directory.

| The tool writes | ZMK wrote | Flash it to |
| --- | --- | --- |
| `sofle_left.uf2` | `sofle_left-nice_nano@2.0.0__zmk-zmk.uf2` | The left half, only for a change that acts on the left half |
| `sofle_right.uf2` | `sofle_right-nice_nano@2.0.0__zmk-zmk.uf2` | The right half |
| `settings_reset.uf2` | `settings_reset-nice_nano@2.0.0__zmk-zmk.uf2` | Nothing, for a firmware change. It erases every pairing. |

`MANIFEST.md` in each directory holds the whole commit hash, the commit
subject, the branch, the run, the SHA-256 of each file, and the two flash
cautions. Thus no `.uf2` file here is a firmware of unknown age. It also keeps
the name that ZMK wrote for each file, and that name tells which ZMK the file
holds.

The tool reads the build jobs of each run, and it reads them alone. A red test
of the tool thus never hides good firmware. When the newest run of the branch
still builds, the tool gets the newest green run before it. It then prints a
line for each newer run. Wait for the build, and run the tool again.

The tool skips the run of a pull request. That run builds a merge commit of the
branch and its base, not the commit of the branch. The tool takes the runs of a
push or of a manual dispatch alone.

A detached HEAD names no branch, so the tool then needs `--branch`. A branch
with no run stops the tool, and the message says to push it.

`firmware/latest` is a link, and the tool replaces a link alone. A directory of
that name stops the run, because a firmware directory that a person built by
hand is a thing to keep.

The tool is a copy of `scripts/get-firmware.ts` in `zmk-config-corne`. This
copy adds three parts:

- The branch (`--branch`).
- The skip of pull request runs (`judgeEvent`).
- `parseManifest`.

`scripts/keymap-image.ts` reads each manifest with `parseManifest`. A sync from
the Corne copy must keep it. A fix to a part that both copies share belongs in
both.

Git tracks none of it. `.gitignore` keeps `firmware/` out.

Before the first flash, also download the vendor baseline. It lets you go back
to the vendor keymap:

```sh
gh run download 36633652406 -R timmattison/zmk-config-sofle -n firmware -D firmware/2d3502e-vendor
```

GitHub deletes the artifact of that run on 2026-12-28. Nobody knows if its left
file is the same file that came on the board. It holds the vendor keymap all
the same.

Before the flash of the move to ZMK `main`, also download the `v0.3` build of
`6ff5669`. It lets you go back to `v0.3`. The tool cannot get this build. The
tool takes the newest green run of a branch, and `main` moved past `6ff5669`.

```sh
gh run download 36797392166 -R timmattison/zmk-config-sofle -n firmware -D firmware/6ff5669
```

The command keeps the file names that ZMK wrote, and it writes no `MANIFEST.md`.
In a checkout that already holds `firmware/6ff5669/`, skip the command. GitHub
deletes the artifact of that run on 2026-12-30.

## Procedure: see the keymap of a firmware

`scripts/keymap-image.ts` shows the keymap of a firmware as an image in the
terminal. It works for each firmware in `firmware/`, for a `.uf2` file in a
different directory, and for a commit with no firmware.

1. Open a terminal that shows images, for example iTerm2. `ic` draws the image.
2. Run `./scripts/keymap-image.ts`, and name the firmware to look at.
3. Read the header above the image. It names the commit, and the route that
   the tool used to find that commit.

| Command | Result |
| --- | --- |
| `./scripts/keymap-image.ts` | The keymap of `firmware/latest` |
| `./scripts/keymap-image.ts firmware/2026-10-02-c588d45` | The keymap of one firmware directory |
| `./scripts/keymap-image.ts ~/Downloads/sofle_right.uf2` | The keymap of the `.uf2` file of the central half, in a different directory |
| `./scripts/keymap-image.ts --commit 6ff5669` | The keymap of a commit, with no firmware |
| `./scripts/keymap-image.ts --layer NavNum` | One layer only. Give `--layer` one time for each layer. |
| `./scripts/keymap-image.ts --out keymap.png` | The same image, and keep the PNG |
| `./scripts/keymap-image.ts --self-test` | Run the tests for the tool itself |

The tool reads the `firmware/` directory and the git history of the checkout
that holds the tool, not of the current directory. Thus it works from
`~/code/keyboards` too. A path that you give is relative to the current
directory.

### How the tool finds the keymap

A `.uf2` file holds no keymap that a tool can read. ZMK compiles the keymap
into devicetree structs. The file also holds no commit of this repository.
Thus the tool finds the commit first, and it draws `config/sofle.keymap` at
that commit. It parses the keymap with the other files of `config/` at that
commit and with each local file that the keymap includes outside `config/`
(the files that the proof compares), so a local `#include` resolves:

| You give | The tool finds the commit in | The route in the header |
| --- | --- | --- |
| `--commit <rev>` | `git rev-parse` | `--commit` |
| Nothing | `firmware/latest/MANIFEST.md` | `manifest` |
| A directory with a `MANIFEST.md` | That manifest | `manifest` |
| A `.uf2` file | The manifest that holds the SHA-256 of the file | `SHA-256` |
| A directory with no `MANIFEST.md` | The short hash at the start of its name | `directory name` |

The three directories `2d3502e-vendor`, `6ff5669`, and `f459a85` have no
manifest. A manual `gh run download` made them before `get-firmware.ts`
existed. The name of each one starts with its commit.

A `.uf2` file beside a `MANIFEST.md` must have a SHA-256 that the manifest
holds. A `.uf2` file in a different directory has no manifest beside it, thus
the tool finds its SHA-256 in each `firmware/*/MANIFEST.md` of the checkout.

ZMK compiles the keymap into the central half only. Thus a `.uf2` file proves
a keymap only when it is the file of the central half at its commit. The file
`settings_reset.uf2` and the file of the peripheral half hold no keymap. Their
bytes stay the same across builds that hold different keymaps, thus the tool
refuses them in both routes.

The tool finds the central half from the text of the conf files at the commit.
It reads `CONFIG_ZMK_SPLIT_ROLE_CENTRAL` in `config/sofle_left.conf` and in
`config/sofle_right.conf`. A file that does not name the symbol gives `y` for
the left half and `n` for the right half, because the ZMK sofle shield makes
the left half central by default. Exactly one half must be central. Commit
`b2122d6` moved the central role from the left half to the right half. Thus the
central half is not the same at all commits. The tool does not run a ZMK build
for each commit, because a build needs Docker and minutes.

Two builds can give the same file. For example, the left file of `c588d45`,
`65c1aa3`, and `96964e1` is the same. At those commits the left half is
central, and each commit holds the same `config/sofle.keymap` and the same
local files that it includes. The tool then
shows that keymap and names each commit.

The tool reads `MANIFEST.md` with `parseManifest` of `get-firmware.ts`, the
inverse of the function that writes it. A round-trip test in the self-test of
`get-firmware.ts` keeps the two functions together.

### When the tool stops

Exit code 1 means that the tool cannot prove which keymap the firmware holds.
It then shows no image:

- No manifest holds the SHA-256 of the file. The message gives the SHA-256.
  If you know the commit, give it with `--commit`. When the name of the
  directory of the file starts with a commit hash that git knows, the message
  also tells you to give that directory.
- A `MANIFEST.md` does not parse. The message names it. The tool reads a
  manifest in the directory that you give, beside the `.uf2` file, and in
  `firmware/` for the scan. The scan does not skip a bad manifest.
- The file stands beside a manifest that does not hold its SHA-256. The file
  is not the firmware that the manifest names.
- The manifests of two commits hold the SHA-256, and the keymaps, or the local
  files that they include, are different. Give the firmware directory, or `--commit`.
- The file is `settings_reset.uf2` or the file of the peripheral half. Those
  files hold no keymap. Give the file of the central half of the same build,
  the firmware directory, or `--commit`. The message names the central half
  and the path of its file for each build that the file matches. A copy of
  `settings_reset.uf2` matches every build, thus the message lists them all.
  A build whose commit this repository does not hold stays in the list. Its
  line says that the script cannot name its central half.
- The config of the commit names no single central half. The shared file
  `config/sofle.conf` names `CONFIG_ZMK_SPLIT_ROLE_CENTRAL`, or the two
  halves do not give exactly one central half. Use `--commit`.
- A directory has no manifest, and its name starts with no commit hash.
- A manifest names a commit that this repository does not hold. A squash
  merge removes the commits of a branch from every branch, thus `git fetch`
  with no hash does not get them. The message names every missing commit and
  gives one `git fetch origin <hash>...` command. If the fetch fails, use
  `--commit` with the commit that the branch merged as.
- The commit holds no `config/sofle.keymap`.

Exit code 2 means that the tool could not run. A bad argument, a path that
does not exist, a missing tool, a missing `keymap-drawer.yaml`, an unknown
`--layer`, or a failure of keymap-drawer, `rsvg-convert`, or `ic` gives it.
The message names the cause. With `--out`, the PNG stays even when `ic`
fails.

### What the image does not show

- **A change that ZMK Studio saved.** That change lives in the settings of the
  right half, not in the firmware. The image shows the keymap of the build. See
  [Procedure: change the keymap with ZMK Studio](#procedure-change-the-keymap-with-zmk-studio).
- **The encoder rotations.** The `sensor-bindings` of the encoders do not show.
- **The trackpad gestures.** The gestures of `config/tps43-listener.dtsi` do
  not show.

### The tools and the label map

| Tool | Install it with | Its job |
| --- | --- | --- |
| `uvx` | `brew install uv` | Runs keymap-drawer `0.23.0`. The pin keeps a new release from changing the image. |
| `rsvg-convert` | `brew install librsvg` | Makes a PNG on a white background. `ic` cannot open an SVG. |
| `ic` | `cargo install --path src/ic`, in `~/code/tools` | Shows the PNG in the terminal |

The tool finds the three tools before it starts, and it names each one that is
missing.

`keymap-drawer.yaml` at the root of this repository is the label map. It gives
a short label to each binding that keymap-drawer cannot name, for example
`&studio_unlock`. The tool reads the label map of its own checkout for each
commit. Thus an old firmware gets the new labels too.

When you add a behavior that keymap-drawer cannot name, add its label to
`keymap-drawer.yaml`. The self-test parses `config/sofle.keymap` with each local
file that it includes, and it fails on each raw binding that shows.

timmattison/keyboards#5 parses this keymap with keymap-drawer too. It must use
`keymap-drawer.yaml`, so that the two images agree.

The image is in light mode on a white background. With dark mode, the SVG has
no background, and the layer titles draw badly. The light image reads
correctly in a dark terminal.

## Procedure: run the firmware tests

Each case is a directory in `tests/`. `scripts/firmware-test.ts` runs three
kinds of case, with no flash:

| Kind | Marker file | What it tests |
| --- | --- | --- |
| Snapshot case | `native_sim.keymap` | The real listener chain of the trackpad, or the real home row mods. ZMK builds the firmware code for the `native_sim` board, feeds mock events to `config/tps43-listener.dtsi` or `config/homerow-mods.dtsi`, and compares the log with a saved snapshot. |
| Devicetree case | `devicetree.json` | The trackpad settings that the driver of the right half compiles in. The script configures the real build of one shield, as GitHub Actions does, and stops after CMake. It then compares the properties of one node in the generated devicetree header with the values in the file. |
| Build case | `build-case.json` | The Kconfig values of one half. The script configures the shield with the real ZMK build (`west build --cmake-only`), with the board and the snippet that `build.yaml` gives it. It then compares `zephyr/.config` with the expected values. |

`tests/tps43-gestures` is a devicetree case. The build cases
`tests/sofle-right-central` and `tests/sofle-left-peripheral` test which half is
the central half. Only the build knows the role, so the case asks the build and
reads no source text. The build cases `tests/sofle-right-radio` and
`tests/sofle-left-radio` test the PHY and the transmit power of each half. A
configure step compiles nothing, so each devicetree case and each build case
takes a few seconds.

Each `tests/hrm-*` case is a snapshot case of the home row mods. Each one
includes `tests/hrm-keymap.dtsi`. That file holds the DEF and NAV layers of
`config/sofle.keymap`. It sets the mock matrix to 1 row of 60 columns, so the
column of each mock event is a Sofle key position, and a trigger position
means the same key as on the keyboard. The snapshots hold the key codes that
go to the computer, and nothing else.

| Case | What it proves |
| --- | --- |
| `hrm-shift-over-a-tap` | `F` held over a tap of `/` gives `?`, also when `F` is down for less than the tapping term |
| `hrm-shift-soon-after-a-letter` | "why?" types "why?", not "whyf/", when `F` comes 80 ms after the `y` |
| `hrm-right-shift-soon-after-a-letter` | The same rule on `J` |
| `hrm-chord-soon-after-a-letter` | `L`+`;` 80 ms after a letter gives Control+Alt, not "l;" |
| `hrm-same-hand-stays-letters` | `F` held over a tap of `E`, on the same hand, gives "fe" |
| `hrm-right-same-hand-stays-letters` | `J` held over a tap of `/`, on the same hand, gives "j/" |
| `hrm-right-gui-same-hand-stays-letters` | `K` held for 300 ms over a tap of `/`, on the same hand, that comes up before the tapping term gives "k/" |
| `hrm-thumb-gives-the-mod` | `S` held for 270 ms over a tap of Backspace gives Alt+Backspace |
| `hrm-right-thumb-gives-the-mod` | `J` held over a tap of Space gives Shift+Space |
| `hrm-shift-thumb-gives-the-mod` | `F` held for 100 ms over a tap of Backspace gives Shift+Backspace |
| `hrm-right-gui-thumb-gives-the-mod` | `K` held for 270 ms over a tap of Space gives GUI+Space |
| `hrm-two-mods-on-one-hand` | `D` and `F` held for the tapping term over a tap of `P` give GUI+Shift+P |
| `hrm-right-two-mods-on-one-hand` | `K` and `J` held for the tapping term over a tap of `E` give GUI+Shift+E |
| `hrm-alt-over-a-fast-tap-stays-letters` | `S` held for 100 ms over a tap of `M` gives "sm", not Alt+M |
| `hrm-right-gui-over-a-fast-tap-stays-letters` | `K` held for 100 ms over a tap of `E` gives "ke", not GUI+E |
| `hrm-alt-held-over-a-tap` | `S` held for 250 ms over a tap of `M` that comes before the tapping term gives Alt+M. It is a guard |
| `hrm-right-gui-held-over-a-tap` | `K` held for 250 ms over a tap of `E` that comes before the tapping term gives GUI+E. It is a guard |
| `hrm-alt-over-a-fast-thumb-stays-letters` | `S` held for 100 ms over a tap of Backspace gives "s" and Backspace. It pins a known cost |
| `hrm-rollover-then-shift` | A roll from `E` into `F`, then a tap of `/` inside `F`, gives "e?". The release of `E` does not count as a key tapped inside `F` |
| `hrm-right-rollover-then-shift` | The same rule on `J`: a roll from `P` into `J`, then a tap of `E`, gives "pE" |
| `hrm-rollover-then-same-hand-stays-letters` | A roll from `P` into `F`, then a tap of `E` on the same hand, gives "pfe". The rolled `P` does not make `F` a hold |
| `hrm-right-rollover-then-same-hand-stays-letters` | The same rule on `J`: a roll from `E` into `J`, then a tap of `/`, gives "ej/" |
| `hrm-rollover-then-held-shift` | A roll from `E` into `F`, a hold of `F` for 400 ms, then a tap of `/`, gives "e?". The roll does not change a long hold |
| `hrm-roll-stays-letters` | A roll from `F` to `/` gives "f/" |
| `hrm-tap-again-to-repeat` | A second `F` press 130 ms after the first is a tap at once |
| `hrm-same-hand-arrow-types-the-letter` | `S` held with NAV, and a tap of the left arrow that comes up 110 ms after `S` goes down, give "s" and the left arrow. It pins a known cost |

Each case failed on the commit before the change that it tests, or it is a
guard that the comment of its keymap names. A mutation that removed the thumbs
from the trigger list of `hml` made `hrm-thumb-gives-the-mod` fail. Before the
split, `J` was on `hmr`, and a mutation that removed the thumbs from the
trigger list of `hmr` made `hrm-right-thumb-gives-the-mod` fail. The split
moved `J` to `hsr`, so that case now guards the thumbs of `hsr`.
The four guards `hrm-right-gui-same-hand-stays-letters`,
`hrm-right-gui-held-over-a-tap`, `hrm-right-gui-thumb-gives-the-mod`, and
`hrm-shift-thumb-gives-the-mod` came from the reviews of issue
timmattison/keyboards#35. Each one targets one mutant: no
`hold-trigger-key-positions` in `hmr` (GUI+/), no `HRM_LEFT_HAND` in `hmr`
("ke"), no `HRM_THUMBS` in `hmr` ("k" and a space), and no `HRM_THUMBS` in
`hsl` ("f" and Backspace).
The cases `hrm-alt-over-a-fast-tap-stays-letters` and
`hrm-alt-over-a-fast-thumb-stays-letters` failed on the `balanced` flavor of
`hml`: "sm" gave Alt+M. A mutation that gave `hmr` the `balanced` flavor made
`hrm-right-gui-over-a-fast-tap-stays-letters` fail with GUI+E.
`hrm-alt-held-over-a-tap` is a guard: it passes on both flavors.
The case `hrm-same-hand-arrow-types-the-letter` pins a cost, not a rule. It
passed at once. A mutation that removed `hold-trigger-key-positions` from
`hml` made it fail.

The `tests/hrm-*` cases of `zmk-config-corne` are these cases, file for file.
Only `tests/hrm-keymap.dtsi` differs, because it holds the positions. Keep the
cases of the two repositories the same. Name each key of a new case with a
`POS_` macro of `tests/hrm-keymap.dtsi`, so the case runs on both keyboards.
Write the snapshot of a home row case by hand, from the rule that the case
proves, and not with `--accept`. A snapshot from a run records a fault as the
correct answer.

Run the tests before each flash. Run them again after each move of the ZMK pin
or of a driver pin in `config/west.yml`. A ZMK change can change what the
listener does with the same overlay, or which value a half gets.

1. Start Docker. Colima works. The tests need the `docker` command.
   Docker must share the path of the checkout. If it does not, the run stops
   with a message that says so.
2. Do these steps from the root of a checkout of this repository.
3. Run `scripts/firmware-test.ts`. To run one case, add its path, for example
   `scripts/firmware-test.ts tests/tps43-scroll`.
4. Wait. The first run pulls the image `zmkfirmware/zmk-build-arm:4.1`
   (about 6 GB). It also fills a Docker volume with the west workspace (a few
   GB). Later runs reuse both.
5. Read the result. Each case prints `PASS: tests/<name>` or
   `FAILED: tests/<name>`. A last line gives the number of cases that passed.
   The command exits with 0 when every case passes, and with 1 when one fails.
6. If a case fails, read the diff above the `FAILED` line. A line that starts
   with `-` is the expected log. A line that starts with `+` is the new log.
   A devicetree case prints one line for each wrong property, for example
   `swipes of azoteq,tps43 in sofle_right is 1, expected 0`.
   If the build fails, the script prints the last 100 lines of the build log.
7. To write a new snapshot case, make `tests/<name>/` with `native_sim.keymap`,
   `native_sim.conf`, and `events.patterns`. Run
   `scripts/firmware-test.ts --accept tests/<name>` once to write
   `keycode_events.snapshot`. Check each line of the snapshot by hand. Never use
   `--accept` to make a failing case pass. A case fails when its snapshot is
   missing or has no non-blank line, because such a case tests nothing.
   `--accept` does not change a devicetree case or a build case.
8. To write a new devicetree case, make `tests/<name>/devicetree.json` with
   the keys `board`, `shield`, `compatible`, and `properties`. Copy the
   board and the shield from `build.yaml`. Name each property as the binding of
   its driver names it, and give `true`, `false`, or an integer. Run the case
   before the change that it tests, and make sure that it fails. An unknown key,
   a misspelt property, and an empty `properties` each make the case fail.
9. To write a new build case, make `tests/<name>/build-case.json`. It holds a
   `description`, the `shield`, and `kconfig`, an object of symbol names and
   expected values. The value `n` means that the symbol is not set. Kconfig
   leaves a symbol out of `.config` when its dependencies are not met, and the
   script reads that as `n`. A case with no expected value fails, because it
   tests nothing. A failing build case prints each value that differs.
10. To test the script itself, run `scripts/firmware-test.ts --self-test`.

The name of the Docker volume is `zmk-config-sofle-west-` and 12 hex digits of
the hash of `config/west.yml`. A new manifest gives a new volume. A volume runs
`west update` only once, and it keeps the commits of that run. Thus the script
stops before the first case when a project of `config/west.yml` names a branch,
a tag, or a short hash. Pin each project to a full commit hash.

The script does not look in the files of an import. `app/west.yml` of ZMK names
the Zephyr branch `v4.1.0+zmk-fixes`, so a push to that branch gives no new
volume. A new ZMK pin gives a new volume, and that volume gets the Zephyr
commit of that time.

Old volumes stay on the disk. Each volume holds about 3 GB, and each move of a
pin adds one.

1. List the volumes with `docker volume ls --filter name=zmk-config-sofle-west-`.
2. Remove an old volume with `docker volume rm <name>`.

## Procedure: the test before the flash

CAUTION: THIS PROCEDURE IS FOR THE FIRST FLASH OF THE PORT ONLY, WHEN THE LEFT
HALF WAS THE CENTRAL HALF. SINCE timmattison/keyboards#15, THE RIGHT HALF IS THE
CENTRAL HALF, AND IT ALWAYS TAKES THE FIRMWARE OF THIS REPOSITORY. DO NOT USE
THIS TEST TO SKIP A FLASH OF THE RIGHT HALF.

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
| 2026-10-01 | Moves | None | Pass. The test ran before the first flash of the left half, with firmware `6ff5669`. |

Add a row for each test. Keep the old rows.

The pairing that this test makes stays after the flash of the left half.

## Procedure: the freeze test

The right half of the `v0.3` build can freeze. timmattison/keyboards#8 gives the
cause. The ZMK change zmkfirmware/zmk#3110 fixes it, and the move to ZMK
`main` brings that fix. This test tells if the fix works. Do it twice: once
before the flash of the move, and once after it.

CAUTION: WHEN THE KEYBOARD FREEZES, PRESS THE RESET BUTTON OF THE RIGHT HALF ONE
TIME ONLY. TWO PRESSES IN A ROW OPEN THE BOOTLOADER.

1. Open a text editor on the computer.
2. With one hand, move a finger fast on the trackpad. With the other hand, type
   on the keys of the right half.
3. If no freeze comes in 10 minutes, move the two halves farther apart. Do step
   2 again. A weak link sends more retries.
4. When the keyboard freezes, write down the time to the freeze and the
   distance between the halves. Press the reset button of the right half one
   time. Start again.

The baseline (red) runs on `v0.3`, before the flash of the move. Do the
procedure until it gives 3 freezes. Record the times and the distance. If no
freeze comes in 30 minutes at each distance, stop. The cause is then not proven.

After the move (green), do the procedure at the same distance. The test passes
when no freeze comes in 3 times the longest baseline time, and in no less than
30 minutes. Then use the keyboard for one week with no freeze.

Until a fix ships, press the reset button of the right half one time when the
keyboard freezes.

### The result of the freeze test

| Date | Firmware | Distance | Time to each freeze | Verdict |
| --- | --- | --- | --- | --- |
| 2026-10-02 | `v0.3`, the baseline | Not done yet | Not done yet | Not done yet. Do the test before the flash of the move. |
| 2026-10-02 | `5b51501`, after the move | Not done yet | Not done yet | Not done yet. Do the test after the flash of the move. |

Add a row for each test. Keep the old rows.

## Procedure: the leg test

This test shows if the 1M PHY of timmattison/keyboards#20 stops the keys of the
left half from arriving late. Do it before the flash of #20 and after it. Use the
same position of the halves, the same position of the leg, and the same USB
cables each time.

1. Put the halves where a leg between them caused the fault.
2. Open a text editor.
3. Put your leg between the halves.
4. Type `wemo` and a space, 50 times, at your usual speed. The keys `w` and `e`
   are on the left half. The keys `m` and `o` are on the right half.
5. Count the words that are not `wemo`.
6. Record the date, the firmware, and the count in the table below.

The test passes when the count after the flash is less than the count before it.
If the count does not decrease, try the coded PHY in timmattison/keyboards#21.
See
[The link between the halves uses the 1M PHY](#the-link-between-the-halves-uses-the-1m-phy).

### The result of the leg test

| Date | Firmware | Words that are not wemo, of 50 | Verdict |
| --- | --- | --- | --- |
| Not done yet | The 2M PHY, before the flash of timmattison/keyboards#20 | Not done yet | Not done yet. Do the test before the flash. |
| 2026-10-09 | The 1M PHY, `firmware/2026-10-09-8b50040/`, from run 37941628828 | 0. Both legs were between the halves, and they blocked the line of sight. The number of words typed is not recorded. | Pass. No word came out of order, with two legs. The procedure uses one leg. No count before the flash exists, but before the flash one leg changed the order of the keys. |

Add a row for each test. Keep the old rows.

## Which method reaches which half

`app/src/behaviors/behavior_reset.c` of ZMK `5b51501` sets
`.locality = BEHAVIOR_LOCALITY_EVENT_SOURCE` for `&bootloader`.
`app/src/behavior.c` runs such a behavior on the half that holds the key. The
`bootloader` key of `ADJ` sits on the right half, so it restarts the right half
only. It never reaches the left half.

`app/dts/behaviors/reset.dtsi` of ZMK defines `&bootloader` in each build. At
`5b51501`, that file adds a `bootloader;` property, and the behavior uses the
retention boot mode. The `settings_reset` image has no keymap, so no key reaches
the bootloader of a half that runs it.

| Half | Method |
| --- | --- |
| Right | The `bootloader` key of `ADJ`, or double-tap the reset button of the right half. After a flash of `settings_reset`, only the reset button. |
| Left | Double-tap the reset button of the left half. The `bootloader` key cannot reach it. |

The reset button of each half is on its inner side.
A double-tap of the reset button opens the `NICENANO` drive of that half.

## Procedure: flash the right half

In a ZMK split, the central half runs the keymap. The right half is the central
half. See [The right half is the central half](#the-right-half-is-the-central-half).
The [ZMK split docs](https://zmk.dev/docs/features/split-keyboards) say: "for
keymap changes it will typically be enough to flash the controller of the
central half." These changes act on the right half:

- The keymap, the Bluetooth keys, the encoder behaviors, and the removed combos.
- The Bluetooth name. Only the right half advertises to a computer.
- The trackpad: the driver properties in `sofle_right.overlay`, and the gesture
  mode, the swipe keys, and the scroll divisor in `tps43-listener.dtsi`.
- The size of the behavior queue, in `sofle_right.conf`.
- ZMK Studio.

A move of the ZMK pin changes the ZMK code of both halves. Thus it needs a flash
of both halves, with files of the same build. Never run the two halves on
different ZMK commits. See [ZMK and Zephyr versions](#zmk-and-zephyr-versions)
and [Procedure: flash both halves](#procedure-flash-both-halves).

The `steps` of each encoder compiles into the half that holds that encoder. A
change of `steps` thus needs a flash of both halves. See
[Procedure: flash both halves](#procedure-flash-both-halves).

The radio options of `sofle.conf`, such as `CONFIG_BT_CTLR_PHY_2M`, compile into
both halves. A change of one thus needs a flash of both halves. See
[Procedure: flash both halves](#procedure-flash-both-halves).

Each module pin names the commit that the vendor builds already fetched. A
later move of a module pin needs a flash of the half that its module acts on.
Both modules act on the right half. See
[The driver modules are pinned](#the-driver-modules-are-pinned).

A flash never changes the bootloader. A double-tap of the reset button always
opens the `NICENANO` drive, so a bad firmware cannot stop the board.

CAUTION: DO NOT FLASH `settings_reset` FOR A NORMAL FLASH, SUCH AS A KEYMAP
CHANGE. IT ERASES THE PAIRING BETWEEN THE HALVES, AND EACH PAIRING WITH A
COMPUTER. AFTER THAT, YOU MUST FLASH BOTH HALVES AND PAIR EACH COMPUTER AGAIN.

CAUTION: IF THE HALVES DO NOT CONNECT AFTER A FLASH OF BOTH HALVES, FLASH
`settings_reset` TO BOTH HALVES, THEN FLASH BOTH HALVES AGAIN. `settings_reset`
ERASES EVERY PAIRING, SO YOU MUST THEN PAIR EACH COMPUTER AGAIN.

A firmware flash keeps the saved settings, so it keeps the pairing between the
halves. It needs no `settings_reset`.

CAUTION: BOTH HALVES OPEN A DRIVE WITH THE SAME NAME, `NICENANO`.
CONNECT ONE HALF AT A TIME, AND FLASH `sofle_right` TO THE RIGHT HALF ONLY.

For a change that needs a flash of both halves, do
[Procedure: flash both halves](#procedure-flash-both-halves), not this
procedure.

1. [Get the firmware](#procedure-get-the-firmware).
2. Turn on both halves.
3. Connect the right half to the computer with a USB cable.
4. Hold `NAV`, then hold the right inner thumb key, to reach `ADJ`. Press the
   `/` position key. The right half restarts into its bootloader. If the key
   does not work, double-tap the reset button of the right half.
5. Flash the right file, and record the flash:

   ```sh
   ./scripts/flash.ts right
   ```

   The tool waits for the `NICENANO` drive, copies
   `firmware/latest/sofle_right.uf2` to it, and waits for the drive to close.
   Then it adds a row to [the flash log](#the-flash-log). Each wait shows
   what the tool waits for. See [What the tool shows](#what-the-tool-shows).
   macOS can show a message that the disk did not eject correctly. Ignore it.
6. Wait for the right half to restart and to connect to the left half.
7. Do [the tests after the flash](#the-tests-after-the-flash).

The computer keeps its pairing.

To flash a build other than `firmware/latest`, add `--firmware` and the name of
its directory, for example `./scripts/flash.ts right --firmware last-known-good`.

## Procedure: flash the left half

The left half is the peripheral half. Flash it in these cases:

- A change of `sofle_left.conf`.
- The switch of the central half. See
  [Procedure: switch the central half to the right half](#procedure-switch-the-central-half-to-the-right-half).

A move of the ZMK pin, a change of the `steps` of an encoder, and a change of
the radio options in `sofle.conf` need a flash of both halves. For them, do
[Procedure: flash both halves](#procedure-flash-both-halves), not this
procedure.

CAUTION: BOTH HALVES OPEN A DRIVE WITH THE SAME NAME, `NICENANO`.
CONNECT ONE HALF AT A TIME, AND FLASH `sofle_left` TO THE LEFT HALF ONLY.

1. [Get the firmware](#procedure-get-the-firmware).
2. Turn on both halves.
3. Connect the left half to the computer with a USB cable.
4. Double-tap the reset button of the left half.
5. Flash the left file, and record the flash:

   ```sh
   ./scripts/flash.ts left
   ```

   The tool waits for the `NICENANO` drive, copies
   `firmware/latest/sofle_left.uf2` to it, and waits for the drive to close.
   Then it adds a row to [the flash log](#the-flash-log). Each wait shows
   what the tool waits for. See [What the tool shows](#what-the-tool-shows).
   Ignore a message that the disk did not eject correctly.
6. Wait for the left half to restart and to connect to the right half.
7. Do [the tests after the flash](#the-tests-after-the-flash).

## Procedure: flash both halves

Flash both halves in these cases:

- A move of the ZMK pin. Never run the two halves on different ZMK commits.
  See [ZMK and Zephyr versions](#zmk-and-zephyr-versions).
- A change of the radio options in `sofle.conf`, such as
  `CONFIG_BT_CTLR_PHY_2M`.
- A change of the `steps` of an encoder.

`./scripts/flash.ts both` flashes the left half, then the right half, with the
files of one build. It finds the build directory one time, at the start. Thus a
new `firmware/latest` during the run does not change the file of the right
half. The tool never waits for a key press. The `NICENANO` drive of each half
starts the flash of that half, so no key is necessary while a half is in its
bootloader.

The left half is first. The right half is the central half, so it still types
during the flash of the left half. During the flash of the right half, the
keyboard types nothing, and the tool needs no key.

Before the copy to the left half, the tool does every check for both halves.
Both files must agree with `MANIFEST.md`. The log must be writable. Neither
half can have a row later than the clock. Thus a fault in the right file stops
the tool before the left half changes, and the halves never run two builds
because of it.

`both` refuses `--settings-reset` and `--already-flashed`. `settings_reset`
erases every pairing, and
[Procedure: switch the central half to the right half](#procedure-switch-the-central-half-to-the-right-half)
gives its steps. `--already-flashed` records one flash of one half.

CAUTION: BOTH HALVES OPEN A DRIVE WITH THE SAME NAME, `NICENANO`. THE TOOL
CANNOT TELL WHICH HALF OPENED THE DRIVE. CONNECT ONLY THE HALF THAT THE TOOL
NAMES.

1. [Get the firmware](#procedure-get-the-firmware).
2. Turn on both halves.
3. Flash both halves, and record each flash:

   ```sh
   ./scripts/flash.ts both
   ```

   To flash a build other than `firmware/latest`, add `--firmware` and the name
   of its directory, for example `./scripts/flash.ts both --firmware last-known-good`.
4. When the tool tells you, connect the left half to the computer with a USB
   cable. Double-tap the reset button of the left half.

   The tool waits up to 60 seconds for the `NICENANO` drive. It copies
   `sofle_left.uf2` to the drive, waits up to 30 seconds for the drive to
   close, and adds the row of the left half to [the flash log](#the-flash-log).
   Ignore a message that the disk did not eject correctly.
5. When the tool tells you, disconnect the left half. Connect the right half
   to the computer with a USB cable. Double-tap the reset button of the right
   half.

   The right half gets its own 60 seconds, from the time that the drive of the
   left half closed. The tool copies `sofle_right.uf2` and adds the row of the
   right half.
6. Wait for the right half to restart and to connect to the left half.
7. Do [the tests after the flash](#the-tests-after-the-flash).

At the end, the tool shows the row of each half. The computer keeps its
pairing.

### When `both` stops

- If the message does not tell which half runs the build, no half changed and
  the log did not change. The tool stopped before the copy to the left half,
  or the drive of the left half did not close. Correct the cause, and run
  `./scripts/flash.ts both` again.
- If the message tells which half runs the build, it gives the command that
  finishes the work, for example
  `./scripts/flash.ts right --firmware 2026-10-12-0e6bfa6`. Do the work that
  the message gives first, then run that command. It flashes the right half
  from the same build. When the left half took its file and the tool wrote its
  row, the log keeps that row.

The tool exits 2 for each stop. [When the tool stops](#when-the-tool-stops-1)
gives each message.

### What the tool shows

The tool shows each line at the time of the event, not after the end of the
command. For a flash of the right half, the lines are these:

```text
waiting up to 60 s for the NICENANO drive of the right half. Double-tap the reset button of the right half.
still waiting for the NICENANO drive of the right half. 50 s remain.
copied sofle_right.uf2 to /Volumes/NICENANO. Waiting up to 30 s for the drive to close.
the drive closed. The right half took sofle_right.uf2.
```

The tool shows a `still waiting` line each 10 seconds until the drive opens.
`both` shows the same lines for each half. Before the left half, it also shows
the build and the line that tells you to connect the left half. After the left
half, it shows the line that tells you to change the halves.

## Procedure: switch the central half to the right half

Do this procedure one time: the first flash of a build that holds
timmattison/keyboards#15. It changes the role of both halves. Each half keeps
the Bluetooth bonds of its old role. The left half keeps the bond with each
computer and the bond with the right half. Those bonds do not fit the new
roles, so the procedure erases them first.

CAUTION: THIS PROCEDURE ERASES EVERY PAIRING. EACH COMPUTER ON EACH OF THE 3
BLUETOOTH PROFILES MUST PAIR AGAIN.

CAUTION: BOTH HALVES OPEN A DRIVE WITH THE SAME NAME, `NICENANO`.
CONNECT ONE HALF AT A TIME. FLASH EACH FILE TO ITS OWN HALF ONLY.

1. [Get the firmware](#procedure-get-the-firmware) of a build that holds
   timmattison/keyboards#15. Its `MANIFEST.md` names the commit.
2. On each computer, remove `SofleWireless` from the Bluetooth devices.
3. Connect the right half to the computer with a USB cable.
4. Double-tap the reset button of the right half.
5. Flash the reset file to the right half, and record the flash:

   ```sh
   ./scripts/flash.ts right --settings-reset
   ```

6. When the tool shows the flash, disconnect the right half.
7. Connect the left half to the computer with a USB cable.
8. Double-tap the reset button of the left half.
9. Flash the reset file to the left half, and record the flash:

   ```sh
   ./scripts/flash.ts left --settings-reset
   ```

10. When the tool shows the flash, disconnect the left half.
11. Connect the right half. Double-tap its reset button.
12. Flash the right file, and record the flash:

    ```sh
    ./scripts/flash.ts right
    ```

13. When the tool shows the flash, disconnect the right half.
14. Connect the left half. Double-tap its reset button.
15. Flash the left file, and record the flash:

    ```sh
    ./scripts/flash.ts left
    ```

16. When the tool shows the flash, disconnect the left half.
17. Wait about 10 seconds, so that the halves find each other.
18. Pair the computer with `SofleWireless`. The keyboard starts on profile 0.
19. For each other computer, hold `NAV`, then hold the right inner thumb key, to
    reach `ADJ`. Press `BT_SEL 1` or `BT_SEL 2`, then pair that computer.
20. Do [the tests after the flash](#the-tests-after-the-flash). Then add a row to
    the table in [The right half is the central half](#the-right-half-is-the-central-half).

If the left keys do not type after step 18, the halves did not connect. Do steps
3 to 16 again.

To go back to a firmware from before timmattison/keyboards#15, do this procedure
with the files of that build. Add `--firmware` and the name of its directory to
each `./scripts/flash.ts` command, for example
`./scripts/flash.ts right --firmware 6ff5669`. In those builds, the left half is
the central half. Never run a half of each era together: the two halves then
have the same role, and they never connect.

| Build | Directory |
| --- | --- |
| `main` at `96964e1` (#5), the last build before the switch | `firmware/2026-10-02-96964e1/` in the main checkout. Run 37062518737 built it. Do not use `./scripts/get-firmware.ts --branch main` for this build. After the switch merges, the newest `main` holds the switch. |
| ZMK `v0.3` at `6ff5669` | `firmware/6ff5669/`. [Get the firmware](#procedure-get-the-firmware) gives the command that writes it. |
| The vendor keymap | `firmware/2d3502e-vendor/`. Its left file is `sofle_left nice_view_adapter nice_view-nice_nano_v2-zmk.uf2`. |

`firmware/6ff5669/` and `firmware/2d3502e-vendor/` have no `MANIFEST.md`. The
tool finds the file of each half by the start of the name that ZMK wrote, and
the row says `no manifest` in place of the commit.

## The flash log

`firmware/flash-log.md` records each flash of each half. Each row gives the UTC
time, the half, the image, the firmware directory, the commit of the build, the
SHA-256 of the file, and the source of the row. The last row of a half records
the firmware that the half runs now. The two halves often run different builds,
because most changes need a flash of the right half only.

A row is a record, not a proof. A row is wrong when a person flashes with `cp`
and adds no row, puts a different file on the drive, or writes a `by hand` row
from memory. To read the firmware from the half itself, obey
[Procedure: find the firmware on a half](#procedure-find-the-firmware-on-a-half).

The source of a row is `tool` or `by hand`. The tool writes a row with the
source `tool` when it flashes the half. It writes a row with the source
`by hand` later, when a person runs `--already-flashed`.

`./scripts/flash.ts` adds a row after each flash. It adds each row at the end
of the table, and it never changes a row. It does not commit the log. Commit
`firmware/flash-log.md` after each flash.

Each checkout of the repository has its own copy of the log. A flash in a
worktree records its row on the branch of that worktree. The row reaches `main`
when that branch merges. Until then, the log of a different worktree does not
show the flash. `--status` reads the logs of the other worktrees and warns about
this case.

### Read the log

Run `./scripts/flash.ts --status`. It shows the last row of each half:

```text
left   2026-10-09  sofle_left  2026-10-09-8b50040  8b50040  by hand
right  2026-10-09  sofle_right  2026-10-09-8b50040  8b50040  by hand
```

It also gives a warning for each of these conditions:

| Warning | What to do |
| --- | --- |
| The log has no row for a half. | Add a row for that half with `--already-flashed`. See [Add a row for a flash that has no row](#add-a-row-for-a-flash-that-has-no-row). |
| A half runs `settings_reset`. That half runs no keymap. | Flash the firmware of that half. |
| The halves run builds with different ZMK pins. The tool reads the pin from `config/west.yml` at the commit of each build. | Flash both halves from one build. See [Procedure: flash both halves](#procedure-flash-both-halves). "Never run the two halves on different ZMK commits." See [ZMK and Zephyr versions](#zmk-and-zephyr-versions). |
| The ZMK pin of a half is not known. A build with no manifest names no commit, and a commit that this checkout does not hold gives no `config/west.yml`. | Run `git fetch`, or make sure by hand that both halves run the same ZMK commit. |
| `firmware/latest` is newer than the build on a half. | Flash that half if it needs the newer build. The left half often runs an older build, and that is correct when the change acts on the right half only. |
| A half does not run `firmware/last-known-good`. | Do [the tests after the flash](#the-tests-after-the-flash). If they pass, move the link to that build. |
| The flash log of a different worktree holds a newer row of a half. The warning names the worktree, its branch, and the row. | Merge that branch, or run `./scripts/flash.ts --status` in that worktree. |
| The flash log of a different worktree holds a different row of a half, and the times do not tell which flash came last. A date only and a full time on the same day cause this. The warning names the worktree, its branch, and the row. | Find which flash came last. Then merge that branch, or run `./scripts/flash.ts --status` in that worktree. |
| The flash log of a different worktree does not parse. | Fix that log in its own checkout. See "A flash log line does not parse" in [When the tool stops](#when-the-tool-stops-1). |
| `--status` cannot list the worktrees of the repository. | Git failed. The message tells why. |

The tool never moves `firmware/last-known-good`. A flash does not prove that a
build works. The tests after the flash do. Move the link by hand:

```sh
ln -sfn 2026-10-09-8b50040 firmware/last-known-good
```

| Exit code | Meaning |
| --- | --- |
| 0 | No warning. |
| 1 | At least one warning. |
| 2 | The tool cannot read the log, or a build that a link points at. The message tells why. |

### Add a row for a flash that has no row

A flash with `cp`, with the Finder, or on a different computer leaves no row.
A flash of the tool whose row the tool could not write also has no row. Add the
row with `--already-flashed`. The tool copies nothing, and the source of
the row is `by hand`:

```sh
./scripts/flash.ts right --already-flashed --firmware 2026-10-09-8b50040
```

- Name the half, as for a flash. Add `--settings-reset` for a flash of
  `settings_reset.uf2`.
- Name the build with `--firmware`. Without it, the tool uses `firmware/latest`.
- The time of the row is now. For an earlier flash, add `--flashed-at` with the
  UTC date or time, for example `--flashed-at 2026-10-09` or
  `--flashed-at 2026-10-09T14:30:00Z`. The tool refuses a time in the future,
  and a time before any row of the same half. Thus the last row of a half
  always shows its newest flash.

The tool calculates the SHA-256 of the file in the build directory, and it does
the same check of the manifest as for a flash. The row records that file, not
the file on the half. Thus name the directory that holds the file that went to
the half.

The first two rows of the log come from this command, with
`--flashed-at 2026-10-09`. On 2026-10-09 the owner
said that the board runs `firmware/last-known-good`, which is
`2026-10-09-8b50040`. The time of that flash is not known, thus the rows give
the date only.

### When the tool stops

The tool writes a row only after the drive closes. When a flash of one half
stops, the log does not change. When `both` stops after the tool wrote the row
of the left half, the log keeps that row. Each stop exits with code 2.

| Message | Cause | What to do |
| --- | --- | --- |
| The file does not agree with its manifest | The SHA-256 of the file differs from the value in `MANIFEST.md`. The file is a firmware of unknown origin. | Do not flash the file. Git tracks `firmware/`, thus `git restore firmware/<directory>` gives back the file of the commit. Else get the firmware again with `./scripts/get-firmware.ts`. |
| More than one drive starts with `NICENANO` | Two halves are in the bootloader, or macOS kept an old mount point. macOS gives the second drive a name such as `NICENANO 1`. | Disconnect one half. Look in `/Volumes` for an old `NICENANO` directory. |
| No drive that starts with `NICENANO` appeared | The half did not open its drive in 60 seconds. | Double-tap the reset button of the half, and run the tool again. |
| The drive has no `INFO_UF2.TXT` | A directory named `NICENANO` is in `/Volumes`, but it is not an open bootloader drive. | Find the half, double-tap its reset button, and run the tool again. |
| The drive did not close after the copy | The drive stayed open for 30 seconds after the copy. The half did not take the file. | Double-tap the reset button, and run the tool again. |
| The copy failed | The write to the drive failed. The half can have taken part of the file. | Do [the tests after the flash](#the-tests-after-the-flash). If they pass, add a row with `--already-flashed`. Else flash again. |
| The half took the file, but the script cannot write the row | The write to `firmware/flash-log.md` failed after the drive closed, for example because the disk is full. The half runs the new firmware. The log does not change, because the tool writes a temporary file and renames it over the log only when the write is complete. | Correct the cause, then run the command that the message gives. It adds the row with `--already-flashed`, the time of the flash, and the source `by hand`. |
| A flash log line does not parse | A person changed `firmware/flash-log.md` by hand. A merge of two branches can also put the rows of a half out of time order. | Fix the line. Put the rows of each half in time order, or restore the file with git. The tool refuses to flash a half that it cannot record. |
| The script cannot write the log | `firmware/` does not let the user write, or the log `firmware/flash-log.md` exists and does not let the user write. The tool writes a new log in `firmware/` and renames it over the old one, thus the rename needs a writable `firmware/`. The rename does not need a writable log, but the tool refuses a read-only log, because a read-only log tells that the log must not change. | Make them writable, for example `chmod u+w firmware firmware/flash-log.md`, and run the tool again. |
| The clock time is earlier than a row of the half | The clock of the computer is wrong. Or a row came from a computer with a clock that was ahead. | If the clock of the computer is wrong, correct the clock. If the clock is correct, wait until the clock passes the time that the message names, and run the tool again. Do not change the row. A row of a half cannot stand before an earlier row. The last row of a half must show its newest flash. |
| The left half runs `<directory>` now, and the right half does not | `both` stopped after the left half took its file. The right half did not open its drive in 60 seconds, its drive did not close, or the tool cannot write the row of the left half. The halves now run different builds. | If the message also gives an `--already-flashed` command for the left half, correct the cause and run that command first. Then run the command at the end of the message, for example `./scripts/flash.ts right --firmware 2026-10-12-0e6bfa6`. It flashes the right half from the same build. |
| The left half runs `<directory>` now. If the tests of the right half fail, flash the right half again | `both` stopped because the copy to the drive of the right half failed. The right half can have taken part of its file. | Do [the tests after the flash](#the-tests-after-the-flash). If they pass, add the row of the right half with `--already-flashed`. Else run the command at the end of the message. |
| Both halves run `<directory>` now | `both` stopped because the tool cannot write the row of the right half. Both halves took their files. The log holds the row of the left half. | Correct the cause, then run the `--already-flashed` command that the message gives for the right half. |
| The right half does not run `<directory>`. When the left half runs `<directory>`, flash the right half | `both` stopped because the copy to the drive of the left half failed. The left half can have taken part of its file. The tool did not flash the right half. | Do [the tests after the flash](#the-tests-after-the-flash). If they pass, add the row of the left half with `--already-flashed`. Else flash the left half again with `./scripts/flash.ts left --firmware <directory>`. Then run the command at the end of the message. |
| `--settings-reset` cannot stand with `both` | `settings_reset` erases every pairing. Its procedure flashes each half with its own command. | See [Procedure: switch the central half to the right half](#procedure-switch-the-central-half-to-the-right-half). |
| `--already-flashed` cannot stand with `both` | A row by hand records one flash of one half. | Run `--already-flashed` one time for each half, with `left` or `right`. |

The tool waits for `INFO_UF2.TXT` on the drive. The UF2 standard puts this file
on each bootloader drive, and the file also shows that macOS completed the
mount. On 2026-10-12 the tool flashed both halves of this board, and the log
holds a `tool` row for each one. If an open drive of this board shows no
`INFO_UF2.TXT`, flash with `cp`, add a row with `--already-flashed`, and open
an issue.

Run `./scripts/flash.ts --self-test` to run the tests of the tool. They use a
temporary directory for the drive and for `firmware/`. They never touch
`/Volumes` or the `firmware/` of the checkout.

## Procedure: find the firmware on a half

The flash log records each flash, but it does not read the half.
`./scripts/flash.ts --identify` reads the firmware back from a half in the
bootloader. It compares the bytes with each image of each build in
`firmware/`, and it names each build that the half holds. The bytes on the chip
are the proof (timmattison/keyboards#27).

The procedure does not flash, and it does not change the log or the drive. Do
it for one half at a time.

1. Connect the half to the computer with USB. Connect one half only.
2. Double-tap the reset button of the half. The `NICENANO` drive opens. See
   [Which method reaches which half](#which-method-reaches-which-half).
3. Run the tool, and name the half that you connected in step 1. For the left
   half, run the first command. For the right half, run the second command.

   ```sh
   ./scripts/flash.ts left --identify
   ./scripts/flash.ts right --identify
   ```

   The tool waits 60 seconds for the drive, thus you can also do step 3 before
   step 2. During the wait, it shows the seconds that remain each 10 seconds.
   The lines name the half that you named.
4. Read the output. See [Read the output of `--identify`](#read-the-output-of---identify).
5. Press the reset button of the half one time, or disconnect the half. The
   half stays in the bootloader until then.
6. Do steps 1 to 5 for the other half.

When you name the half, the tool also finds a half that runs the image of the
other half.

With no half, `./scripts/flash.ts --identify` takes the half from the image.
`sofle_left` gives the left half, and `sofle_right` gives the right half. Thus
a left half that runs `sofle_right` reads as the right half, and the tool gives
no warning. Use the form with no half only for a half whose side you do not
know. Its wait lines say "the half". The image `settings_reset` does not name
a half. For that image, the tool tells you to run it again with `left` or
`right`.

### Read the output of `--identify`

This is the output for the right half on 2026-10-12, after the flash of that
day:

```text
read CURRENT.UF2 from /Volumes/NICENANO: 2752 blocks, 0x1000 to 0xAD000
match  sofle_right  2026-10-10-54d3b06  54d3b06
match  sofle_right  2026-10-12-0e6bfa6  0e6bfa6  (latest)
log    right  2026-10-12T22:23:56Z  sofle_right  2026-10-12-0e6bfa6  tool  (agrees)
Press the reset button of the half one time, or disconnect the half. The half stays in the bootloader until then.
```

This is the output of `./scripts/flash.ts left --identify` for the left half.
The read-back is the copy of the drive of the half in
`backup/sofle-pre-2026-11-18/left/` of `timmattison/keyboards`. The log has no
flash after 2026-10-12, thus the copy holds the bytes that the chip holds.
`<copy>` replaces the temporary directory that held the copy.

```text
read CURRENT.UF2 from <copy>/NICENANO: 2752 blocks, 0x1000 to 0xAD000
match  sofle_left  2026-10-09-8b50040  8b50040  (last-known-good)
match  sofle_left  2026-10-10-54d3b06  54d3b06
match  sofle_left  2026-10-12-0e6bfa6  0e6bfa6  (latest)
log    left  2026-10-12T22:23:21Z  sofle_left  2026-10-12-0e6bfa6  tool  (agrees)
Press the reset button of the half one time, or disconnect the half. The half stays in the bootloader until then.
```

Both halves run the build `2026-10-12-0e6bfa6`, and `firmware/flash-log.md`
agrees with each half. Both halves have bootloader 0.6.0 (`INFO_UF2.TXT`:
`UF2 Bootloader 0.6.0`, `SoftDevice: S140 version 6.1.1`, `Date: Jun 19 2021`).

- The `read` line gives the range of the flash that `CURRENT.UF2` covers.
- Each `match` line gives an image, a build directory that holds it, the short
  commit, and the links that point to that directory. A link such as `latest`
  is never a line of its own.
- Different builds often hold the same bytes, and the tool names each one. The
  `sofle_right` of `54d3b06` and `0e6bfa6` is the same. The `sofle_left` of
  `8b50040`, `54d3b06`, and `0e6bfa6` is the same. `settings_reset` is the same
  in nine directories.
- The `log` line gives the last row of the half in `firmware/flash-log.md`.
  `(agrees)` means that a match has the image and the directory of the row.
  `(differs)` means that no match has them. `no row` means that the log has no
  row for the half.

Each warning starts with `warning: `. The warnings come after the other lines,
and the line that tells you to press the reset button comes last.

| Exit code | Meaning | What to do |
| --- | --- | --- |
| 0 | A build matches, and the last row of the half agrees. | Nothing. |
| 1 | The match does not agree with the last row of the half, or the half has no row. | Run the `--already-flashed` command that the warning gives. It adds the correct row. Add `--flashed-at` with the time of the flash when you know it. Else the row gets the clock time. See [Add a row for a flash that has no row](#add-a-row-for-a-flash-that-has-no-row). |
| 1 | The half runs the image of the other half. Both halves then try to be the same half. | Flash the half with its own image, with the command that the warning gives. |
| 1 | The bytes do not tell which half this is. The half runs `settings_reset`. | Run the tool again with `left` or `right`. |
| 1 | The bytes match no build in `firmware/`. | The half runs a build that `firmware/` does not hold. Get that build with `./scripts/get-firmware.ts` and run the tool again, or flash the half. |
| 2 | The tool stopped. It wrote nothing. | See [When `--identify` stops](#when---identify-stops). |

The tool never adds a row. A read is not a flash, and a read does not know the
time of the flash. Thus a person decides each row, the same as for
`--already-flashed`.

### When `--identify` stops

The tool checks each file of `firmware/` and the log before it waits for the
drive. Thus a bad file stops the tool before you put the half in the
bootloader.

| Message | Cause | What to do |
| --- | --- | --- |
| No drive that starts with `NICENANO` appeared | The half did not open its drive in 60 seconds. | Double-tap the reset button of the half, and run the tool again. |
| More than one drive starts with `NICENANO` | Two halves are in the bootloader, or macOS kept an old mount point. | Disconnect one half. Look in `/Volumes` for an old `NICENANO` directory. |
| The drive has no `INFO_UF2.TXT` | A directory named `NICENANO` is in `/Volumes`, but it is not an open bootloader drive. | Find the half, double-tap its reset button, and run the tool again. |
| The drive has no `CURRENT.UF2` | The bootloader does not show the flash as a file. | Record the version of the bootloader from `INFO_UF2.TXT`, and open an issue. The tool cannot read this half. |
| A block of a file: a magic number is wrong, the family flag is not set, the family ID is not the ID of that file (`0x239a00b3` in `CURRENT.UF2`, `0xada52840` in an image), the payload is not 256 bytes, the address is not a multiple of 256, an address stands twice, or the file is not a whole number of 512-byte blocks | `CURRENT.UF2` or an image of `firmware/` does not have the UF2 form of the nRF52840 that the tool reads. The tool cannot prove "no match" against a file that it cannot read. | For an image of `firmware/`: `git restore firmware/<directory>`, or get the build again. For `CURRENT.UF2`: run the tool again. If the stop stays, record the version of the bootloader, and open an issue. |
| `CURRENT.UF2` does not cover an image | No image that `CURRENT.UF2` covers matches, and `CURRENT.UF2` does not cover all of one or more images. A partial cover cannot prove "no match". An older bootloader can size `CURRENT.UF2` from the last flash. | Record the size of `CURRENT.UF2` and the version of the bootloader, and open an issue. |
| The read did not end in 30000 ms | The drive did not give the bytes in 30 seconds. | Disconnect the half. Connect it, double-tap the reset button, and run the tool again. |
| The file holds more than 4194304 bytes | `CURRENT.UF2` is larger than two times a UF2 file of the whole flash of the nRF52840 (2 MiB). The drive is not the bootloader of a nice!nano. | Make sure that the drive is the drive of the half. |
| `cat` could not read the file | The read failed. A reset of the half during the read causes this. | Double-tap the reset button of the half, and run the tool again. |
| The file does not agree with its manifest | A file of `firmware/` differs from its `MANIFEST.md`. | `git restore firmware/<directory>`, or get the build again. |
| A file is not an image that this tool knows | A `.uf2` file of `firmware/` maps to none of `sofle_left`, `sofle_right`, and `settings_reset`. A file that the tool skips can hide a match. | Remove the file, or move it out of `firmware/`. |
| A flash log line does not parse | See "A flash log line does not parse" in [When the tool stops](#when-the-tool-stops). | Fix the line. |
| `--identify` cannot stand with `both` | `--identify` reads the drive of one half. | Name `left` or `right`. Do the procedure one time for each half. |

### How the tool compares the bytes

The bootloader of the nice!nano is a fork of the Adafruit nRF52 bootloader.
When the computer reads `CURRENT.UF2`, the bootloader makes each block of the
file from the flash. In `src/usb/uf2/ghostfat.c` and `src/usb/uf2/uf2cfg.h` of
that bootloader at `master`, the file covers `0x1000` (`USER_FLASH_START`) to
`0xED000` (`USER_FLASH_END`). That is 3776 blocks, or 1,933,312 bytes.
Bootloader 0.6.0 on this board gives a smaller file: 2752 blocks, or 1,409,024
bytes, from `0x1000` to `0xAD000`. That range holds each image of `firmware/`,
because the longest image ends at `0x82D00`. See
[Read the output of `--identify`](#read-the-output-of---identify).

The bootloader writes its board ID, `0x239A00B3`, in the family ID field of
each block of `CURRENT.UF2`. The board ID is `CFG_UF2_BOARD_APP_ID`: the USB
VID `0x239A` and the PID `0x00B3`. Each image in `firmware/` carries the family
ID of the nRF52840, `0xADA52840`. The tool requires the correct ID in each
file. Any other ID stops it.

The ZMK board `nice_nano` at `5b51501` puts the partitions here:

| Partition | Start | End |
| --- | --- | --- |
| `sd_partition` (the SoftDevice) | `0x00000` | `0x26000` |
| `code_partition` (ZMK) | `0x26000` | `0xEC000` |
| `storage_partition` (the settings and the Bluetooth bonds) | `0xEC000` | `0xF4000` |
| `boot_partition` | `0xF4000` | `0x100000` |

Each image in `firmware/` starts at `0x26000`, with the family ID
`0xADA52840` and payloads of 256 bytes. Three facts come from this layout:

1. `CURRENT.UF2` and an image do not start at the same address, and their block
   headers are different. Thus `cmp` or a SHA-256 of the two files can never
   match. The tool compares the payload bytes, address by address.
2. A UF2 flash writes only the pages of the new image. The bytes after the end
   of the image keep the old firmware. Thus the tool compares only the
   addresses that an image covers.
3. At `master`, `CURRENT.UF2` holds the first page of `storage_partition`
   (`0xEC000` to `0xED000`). That page can hold Bluetooth bond keys.
   Bootloader 0.6.0 on this board stops at `0xAD000`, thus its `CURRENT.UF2`
   does not hold that page. A newer bootloader does.

An image matches when each of its blocks stands in `CURRENT.UF2` at the same
address with the same 256 bytes. An image that `CURRENT.UF2` does not cover
fully is never compared, and it never counts as "no match". The tool compares
each `.uf2` file of each directory of `firmware/`. It resolves the links, thus
`latest` and `last-known-good` name a directory and never add one.

### The limits of `--identify`

| Limit | Reason |
| --- | --- |
| The tool keeps the bytes of `CURRENT.UF2` in memory only. It never writes them to a file, to the log, or to the output. | The `CURRENT.UF2` of a newer bootloader holds the first page of `storage_partition`. That page can hold Bluetooth bond keys. |
| The tool never adds a row. When the match does not agree with the last row of the half, it gives the `--already-flashed` command, with `--firmware`, that adds the correct row. | A read is not a flash, and a read does not know the time of the flash. |
| The tool never writes to the drive. | A write to the drive is a flash. |
| The half must be in the bootloader. | In normal mode, the USB descriptors of ZMK give no build ID. The left half is the peripheral, thus it does not connect as a USB keyboard at all. A build ID in the firmware is a different change. |
| The tool names only the builds that `firmware/` holds. | It compares bytes with files. A build that is not in `firmware/` gives no match. |
| The read has a bound of 30 seconds. The tool reads `CURRENT.UF2` through a child `cat` process, and it kills that process at the bound. | A read in the thread pool of Node also blocks the exit of the process. On 2026-10-12 a read of a FIFO with no writer showed this: `process.exit()` did not end the process. A child process does not hold the parent. |
| The tool reads the wireless Sofle only. | `zmk-config-corne` has no `flash.ts`. |

Run `./scripts/flash.ts --self-test` to run the tests. Each test makes a fake
`CURRENT.UF2` in a new temporary directory. The fake starts at `0x1000`, and it
holds other bytes before and after the image.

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
- [ ] After the move to ZMK `main`: do [the freeze test](#procedure-the-freeze-test)
      again, and add a row to its result table.
- [ ] After the change to the 1M PHY (timmattison/keyboards#20): do
      [the leg test](#procedure-the-leg-test) again, and add a row to its
      result table.
- [ ] After the move to ZMK `main`: click a mouse button on the trackpad, and
      release it. Do this while the halves are far apart, and while you type
      fast. The click must end. If a click stays held until the next click, a
      release was lost. The ZMK change zmkfirmware/zmk#3110 discards the oldest
      event when its queue of 32 events is full, and a long radio fault can lose
      a release. Since timmattison/keyboards#15, the trackpad events do not use
      the link between the halves, so this check applies only to a build from
      before #15.
- [ ] After the switch of the central half: each key of the left half types.
      Thus the halves connect.
- [ ] After the switch of the central half: ZMK Studio connects over USB to the
      right half. See [Procedure: change the keymap with ZMK Studio](#procedure-change-the-keymap-with-zmk-studio).
- [ ] After the switch of the central half: use the trackpad for 10 minutes,
      with no USB cable on either half. The cursor does not lag. Add a row to
      the table in [The right half is the central half](#the-right-half-is-the-central-half).
- [ ] Turn the right encoder one detent at a time. Each detent scrolls one
      unit, the same distance as one detent of the wired Sofle.
- [ ] Open Google Maps in a browser. Move two fingers slowly up the trackpad,
      about 1 cm. The map zooms by about one level, not to the end of its range.
- [ ] Open a long web page. Move two fingers slowly a short distance. The page
      scrolls. There is no dead zone.
- [ ] Open a page that is wider than its window. Move two fingers to the left
      and to the right. The page scrolls sideways at about the speed of the
      vertical scroll.
- [ ] With one finger, move the cursor over text in a text editor. The cursor
      moves and no text gets selected.
- [ ] Open Google Maps in a browser. A two-finger scroll zooms the map and does
      not pan it.
- [ ] A pinch on the trackpad zooms a browser page. Command+Minus and
      Command+Equal do this on macOS.
- [ ] Flick one finger fast across the trackpad, 20 times in each direction.
      Only the cursor moves. Mission Control, the application windows, and the
      Spaces do not change.
- [ ] After a change of the home row mods, do these home row checks in a
      text editor, with Karabiner-EventViewer open to see the modifiers. Stop
      the dictation software first.
  - [ ] Type "smile", "dump", "sun", "keep", and "lever" at normal speed, 20
        times each. The count of words that give a modifier is 0. On macOS,
        Option+M types "µ".
  - [ ] Hold `D` for one second and tap `C`. Cmd+C shows.
  - [ ] Hold `D`, then `F`, and tap `P`. Hold both keys for one second.
        GUI+Shift+P shows.
  - [ ] Hold `S` for one second, then tap Backspace. Alt+Backspace shows.
  - [ ] Type "why?" fast, 20 times. The count of "whyf/" is 0.
  - [ ] Type "use?" fast, 20 times. The count of "usef/" is 0.
  - [ ] Type "!mosh" at normal speed, 20 times. The count of "j1" is 0.
  - [ ] Type `jk`, `kl`, `as`, and `df` fast, 20 times each. Release the
        first key after the second key. The count of modifiers is 0.
  - [ ] Type `asdf` fast. Directly after the `f`, hold `L` and `;` together for
        one second. Do this 20 times. The count of "l;" is 0, and Control+Alt
        shows each time.
  - [ ] Tap `L`. Less than 180 ms later, press and hold `L`. The `l` repeats.
  - [ ] Hold `J` and tap Space. Shift+Space shows.
  - [ ] Type "back " fast, 20 times. Release `K` before Space comes up. The
        count of Spotlight windows is 0.

The scroll tests are the five checks of timmattison/keyboards#7, on the items
above:

- A slow two-finger movement of about 1 cm zooms Google Maps by about one level.
- A slow, short two-finger movement scrolls a long web page.
- A horizontal two-finger movement scrolls sideways at a similar speed.
- The right encoder still sends one unit for each detent.
- Pinch zoom operates as before.

The last check compares with the firmware before the change. When
timmattison/keyboards#7 merged, the last check also covered the swipes. They are off now. See
[The swipes are off](#the-swipes-are-off).

If the right encoder scrolls too little, set `ZMK_POINTING_DEFAULT_SCRL_VAL` to
156 in `config/sofle.keymap`, and keep `tap-ms` at 24. A speed of 125 or more,
and less than 187.5, sends two units each detent. 156 is the middle of that
range. If it scrolls too much, lower the scroll speed in the Mouse settings of
macOS. One unit each detent is the minimum, so the keymap cannot scroll less. A
change of either value needs a flash of the right half only.

One divisor sets both the Google Maps zoom and the page scroll. Set it for the
zoom only, because that zoom is the goal of timmattison/keyboards#7. The
divisor is the last number of `zip_scroll_scaler` in
`config/tps43-listener.dtsi`. Keep the multiplier at 1. Divisor 1 zooms too
fast, because that is the defect of timmattison/keyboards#7.

1. Do the scroll tests. Write down the divisor on the board. Write down if
   Google Maps zooms too fast, too slowly, or at a usable speed.
2. If Google Maps zooms at a usable speed, go to step 5.
3. Find F, the largest divisor that zooms too fast. Find S, the smallest
   divisor that zooms too slowly. If S is F + 1 or less, set the divisor to S,
   flash the right half only, and go to step 5. No integer is between F and S,
   and a zoom that is too slow is better than the defect.
4. If no divisor zooms too slowly, set the divisor to 2 × F. If not, set it to
   (F + S) / 2, and round down. For example, F 8 and S 11 give 9. Flash the
   right half only, and go to step 1.
5. Write the last divisor and the reason in these places:
   - The comment of `tps43_listener` in `config/tps43-listener.dtsi`.
   - [The scroll speed](#the-scroll-speed).
   - The row of timmattison/keyboards#7 in
     [The history of the decisions](#the-history-of-the-decisions).

If a page then scrolls too slowly, do not change the divisor. Increase the
scroll speed in the Mouse settings of macOS. That setting also changes the
right encoder and each mouse on the computer. No one did a test of a higher
setting on the board. If Google Maps then zooms too fast, or the right encoder
scrolls too much, set the earlier speed again. Then accept the slower page
scroll.

After timmattison/keyboards#14 turns the swipes on again: if a swipe does
nothing, open System Settings > Keyboard > Keyboard Shortcuts >
Mission Control. Turn on "Mission Control", "Application windows", "Move left a
space", and "Move right a space". If the Space moves in the wrong direction,
swap `LC(RIGHT)` and `LC(LEFT)` in `config/tps43-listener.dtsi`. If a swipe up
shows the application windows, swap `LC(UP)` and `LC(DOWN)`. Then flash the right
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

The script maps the Shift home row keys of the `.vil` (`LSFT_T` and `RSFT_T`)
to `hsl` and `hsr`, and the other home row keys to `hml` and `hmr`. It reads
`PERMISSIVE_HOLD_SHIFT_ONLY` from the `config.h` of the wired keymap with the C
preprocessor. With that flag, only the Shift nodes need `balanced`. Issue
timmattison/keyboards#35 made that change in the script, and the same split in
this repository. The check of `main` passes only when the script and this
keymap both hold the split.

On 2026-09-29, `--check` exits 0 for the keymap of this port. On 2026-10-02,
`--check` exits 0 against this keymap with the layer model of ZMK `5b51501`.
That model has a lock on each layer (zmkfirmware/zmk#2717). `&tog` and `&to`
lock a layer, and `&mo` does not. This keymap uses only `&mo 1`, `&mo 2`, and the
conditional layer `adj_layer`, so no layer locks. The route to `ADJ` is the
same. Run the check after each change of `config/sofle.keymap`.

CAUTION: A GREEN CHECK MEANS THAT THE FILES AGREE, NOT THE KEYBOARD IN MY HANDS.
IT KNOWS NOTHING ABOUT THE FIRMWARE ON EACH HALF, A SAVED STUDIO CHANGE, OR THE
TRACKPAD.

## Procedure: change the keymap with ZMK Studio

1. Open `zmk.studio`.
2. Connect the **right** half to the computer with a USB cable. ZMK Studio
   talks to the central half, which is the right half.
3. Select USB.
4. Select `SofleWireless` from the list of devices.
5. Hold `NAV`, then hold the right inner thumb key, to reach the `ADJ` layer.
6. Press the `G` position key to unlock the keyboard.

CAUTION: ZMK STUDIO WRITES THE KEYMAP TO THE KEYBOARD, NOT TO THIS REPOSITORY.
A SAVED STUDIO CHANGE STAYS AFTER A FIRMWARE FLASH, AND IT HIDES THE KEYMAP OF
THE NEW FIRMWARE AT EACH POSITION THAT IT CHANGED.

To keep a change, edit `config/sofle.keymap`, commit it, and flash the right
half. Then select "Restore Stock Settings" in ZMK Studio, so that the keymap of
the firmware applies again. The ZMK Studio docs and `zmk_keymap_reset_settings` in
`app/src/keymap.c` of `5b51501` give this behavior.

## The history of the decisions

The commit messages and the issues of timmattison/keyboards are the record.

| Source | Decision |
| --- | --- |
| `2d3502e` | The last vendor commit. It sets RDY to D4. This port starts here. |
| The port, timmattison/keyboards#4 | Replace the vendor keymap with the wired Sofle keymap, take `ADJ` from the Corne, and remove the vendor combos. Remove the nice!view shields. Send macOS shortcuts from the trackpad gestures, with the Mission Control and Spaces shortcuts on the swipes. Name the keyboard `SofleWireless`. Pin the two driver modules. |
| The move to ZMK `main`, timmattison/keyboards#9 | Move from ZMK `v0.3` to `main`, pinned at `5b51501`, to get zmkfirmware/zmk#3110. That fix stops the freeze of the right half that timmattison/keyboards#8 describes. Use the board `nice_nano@2.0.0//zmk`, and keep both driver modules and the keymap. Flash both halves, the left half first. The result of the freeze test is in [The result of the freeze test](#the-result-of-the-freeze-test). |
| The scroll speed, timmattison/keyboards#7 | Divide the trackpad scroll by 8 on the left half, with `zip_scroll_scaler`. 8 passed the scroll tests on 2026-10-02, on the firmware of run 37012990402. That build is ZMK `v0.3` from before the move to ZMK `main`. The board tests on a `5b51501` build are not done yet. Keep `scroll-sensitivity` at 100 on the right half. Stop `INPUT_BTN_TOUCH` before the listener, because ZMK main presses the left button for it. |
| The one-finger swipe, timmattison/keyboards#14 | Remove `swipes` from `config/sofle_right.overlay`, because a fast one-finger flick of the cursor opened Mission Control. Keep the swipe keys of `tps43-listener.dtsi` for the three-finger swipes of timmattison/keyboards#14. Add devicetree cases to `scripts/firmware-test.ts`, and add `tests/tps43-gestures`. Flash the right half. |
| The central half, timmattison/keyboards#15 | Make the right half the central half, so that the trackpad events go to the computer directly and never use the link between the halves. A USB log showed that link stall at random, and the split queue of the right half discarded 7.1% of the trackpad events (timmattison/keyboards#8). Close #8, because the driver read the trackpad on time. Test the role of each half with build cases that read `zephyr/.config`. Erase every pairing one time, with `settings_reset` on both halves. |
| The 1M PHY, timmattison/keyboards#20 | Turn off the 2M PHY on both halves with `CONFIG_BT_CTLR_PHY_2M=n`. The change gives about 3 dB more margin on the link between the halves. A leg between the halves delayed the keys of the left half, and they came out after the keys of the right half. Name the PHY, not `CONFIG_ZMK_BLE_EXPERIMENTAL_CONN`. Test each half with a build case that reads `zephyr/.config`. Flash both halves, the right half first, with no `settings_reset`. |
| The keymap image, timmattison/keyboards#18 | Show the keymap of a firmware with `scripts/keymap-image.ts`. Find the commit through `MANIFEST.md`, because a `.uf2` file holds no readable keymap and no commit. Draw with keymap-drawer `0.23.0` through `uvx`, with the label map `keymap-drawer.yaml`, in light mode. When two commits give the same file, accept the match only if their keymaps are the same. |
| The home row mods, timmattison/keyboards#10 and #11 | Remove the idle rule from each home row key, so that "why?" and the `L`+`;` chord work directly after a letter. Use the `balanced` flavor, with the keys of the other hand and the thumbs as trigger positions, and `hold-trigger-on-release`. Move the ZMK pin to the fork timmattison/zmk, whose fix counts only the release of a key that went down after the home row key. Replace `hm` with `hml` and `hmr`, and move them into `config/homerow-mods.dtsi`. Test the timing with `tests/hrm-*`, which run the real ZMK hold-tap code. Make the same change on the wireless Corne. Flash both halves, the right half first, because the ZMK pin moves. |
| The flash log, timmattison/keyboards#24 | Flash each half with `scripts/flash.ts`. The copy and the record are one step, thus no flash leaves no record. Record each flash as one row at the end of `firmware/flash-log.md`. The row gives the SHA-256 of the file, because that value names the file exactly. Compare the file with `MANIFEST.md` before the copy, and write the row only after the drive closes. A person names the half, because both halves open a drive with the same name. Each checkout keeps its own log, and a flash records its row on the branch of its checkout. `--status` gives a warning when a different worktree holds a newer row of a half. It also gives a warning when that row is a different row and the times cannot order it, for example a date only and a full time on the same day. The parser refuses rows of a half that stand out of time order. `--status` gives a warning when the halves run different ZMK pins. The tool never moves `firmware/last-known-good`, and it never commits the log. |
| The split home row mods, timmattison/keyboards#35 | A fast "smile" typed Alt+M, because `balanced` gave Alt when `M` went down and came up under `S`. Give Control, Alt, and GUI (`hml` and `hmr`) the `tap-preferred` flavor, so that they give their modifier only after the 200 ms tapping term. Move Shift to `hsl` and `hsr`, and keep them `balanced`, so that "why?" and a fast "!" still work. Add no idle rule. Make the same change on the wireless Corne, and give Permissive Hold to the Shift keys only on the wired Sofle. Flash the right half only. |
| The flash of both halves, timmattison/keyboards#28 | Add `./scripts/flash.ts both`. It flashes the left half, then the right half, with the files of one build, and it never waits for a key press, because a person cannot type while a half is in its bootloader. The left half is first, because the right half is the central half and still types during the flash of the left half. Do every check for both halves before the first copy, so a fault in the right file cannot leave the halves on two builds. After a stop that follows the copy to the left half, keep the row of the left half when the tool wrote it. If the left half took its file, or part of it, tell which half runs the build, and give the command that finishes the work. If the drive of the left half does not close, no half changed, thus give only the message of the stop. Refuse `--settings-reset` and `--already-flashed` with `both`. Show each wait at the time of the wait: the drive, the half, the reset button, and the bound, then the seconds that remain each 10 seconds, then the wait for the drive to close. |
| The read-back, timmattison/keyboards#27 | Prove the firmware of a half from the bytes on the chip, not from the log. `./scripts/flash.ts --identify` reads `CURRENT.UF2` from the bootloader drive, and it compares the payload of each image of each build in `firmware/` address by address, over the addresses that the image covers. It names every directory that matches, because different builds often hold the same bytes. It fails closed: a block that does not parse, or an image that the read-back does not cover when nothing matches, stops it. It keeps the read-back in memory only, because the read-back holds the first page of the settings. It never adds a row and never writes to the drive. It reads through a child `cat` with a bound of 30 seconds, because a read in the thread pool of Node also blocks the exit of the process. |

Each change merges into `main` as one commit, so this table names the issue of
each change and no commit of its branch. `git log --oneline 2d3502e..main`
shows the commit of each change. The issue of each row gives the reasons for
its decisions.
