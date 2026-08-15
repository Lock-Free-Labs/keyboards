# Notes on this setup

These are my notes, not the upstream ones. `README.md` came from KeyboardHoarders.
This file records what my wireless Corne actually is, and why.

## Hardware

| Part | What I use |
| --- | --- |
| Controller | `nice_nano_v2`, one in each half |
| Display | `nice_view`, through `nice_view_adapter`, on both halves |
| Shields | `corne_left` and `corne_right` |
| Layout | 3 rows of 6 columns for each half, plus 3 thumb keys for each half |
| Bluetooth name | `CorneWireless` |

## Build targets

`build.yaml` makes three firmware files through GitHub Actions:

| Target | Purpose |
| --- | --- |
| `corne_left` | The left half. It adds the `studio-rpc-usb-uart` snippet, so ZMK Studio works over USB. |
| `corne_right` | The right half. It has no Studio snippet. |
| `settings_reset` | A recovery image. Flash it to erase the saved Bluetooth profiles. |

Only the **left** half talks to ZMK Studio. Plug the left half into the computer.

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

A conditional layer also turns on `ADJ` when `NAV` and `SYM` are both on.

### Home row mods

The `hm` hold-tap behavior gives a modifier on hold and a letter on tap.

| Hand | Keys |
| --- | --- |
| Left | `A` = Control, `S` = Alt, `D` = GUI, `F` = Shift |
| Right | `J` = Shift, `K` = GUI, `L` = Alt, `;` = Control |

The timing is 200 ms for the tapping term, the `tap-preferred` flavor, and
`global-quick-tap` with 180 ms.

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

## Procedure: change the keymap with ZMK Studio

1. Open `zmk.studio`.
2. Connect the **left** half to the computer with a USB cable.
3. Select USB.
4. Select `CorneWireless` from the list of devices.
5. Hold `NAV`, then hold the right inner thumb key, to reach the `ADJ` layer.
6. Press the `G` position key to unlock the keyboard.

CAUTION: ZMK STUDIO WRITES THE KEYMAP TO THE KEYBOARD, NOT TO THIS REPOSITORY.
A LATER FIRMWARE FLASH OVERWRITES EVERY STUDIO CHANGE.

To keep a change, edit `config/corne.keymap` and commit it.

## Procedure: flash the firmware

1. Push the change to GitHub. The Actions workflow builds the `.uf2` files.
2. Download the artifacts from the workflow run.
3. Press the `bootloader` key on the `ADJ` layer, or double-tap the reset button.
4. Wait for the `NICENANO` drive to appear.
5. Copy the correct `.uf2` file to that drive.
6. Do the same steps for the other half.

CAUTION: FLASH `settings_reset` TO BOTH HALVES BEFORE YOU DEBUG A PAIRING FAULT.
`settings_reset` ERASES EVERY SAVED BLUETOOTH PROFILE.

## Traps in the keymap file

- **The ASCII art comments are stale.** The comment blocks above the `DEF`,
  `NAV`, and `SYM` layers came from the upstream default keymap. They do not
  match the bindings below them. Read the bindings, not the comments.
- **`quick_tap_ms = <0>` on line 19 does nothing.** The ZMK property name uses
  hyphens. The real value comes from `quick-tap-ms = <180>` on line 23.
- **Four behaviors are defined but unused.** `para`, `caps`, `paraless`, and
  `paragreat` appear in the `behaviors` block. No layer binds them.
- **The `combos` block is empty.** I define no combos.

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

## Related repositories

`~/code/keyboards` also holds `qmk_firmware` and `vial-qmk`. Neither one holds a
keymap of mine for the Corne. `qmk_firmware` has only the `default` crkbd
keymap. `vial-qmk` has the `vial` and `vial5col` crkbd keymaps that Vial ships.
The wireless Corne uses this ZMK repository only.
