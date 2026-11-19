# Sofle Choc or MX with 2 encoders.  Testing repo for trackpad wireless build

Flash firmware:
Flash each half with `./scripts/flash.ts`, or flash both halves, the left half first, with `./scripts/flash.ts both`. The tool copies the file to the half and adds a row to `firmware/flash-log.md`.
Obey [Procedure: flash the right half](NOTES.md#procedure-flash-the-right-half), [Procedure: flash the left half](NOTES.md#procedure-flash-the-left-half), and [Procedure: flash both halves](NOTES.md#procedure-flash-both-halves).
To find the build that a half runs, read it from the half with `./scripts/flash.ts left --identify` or `./scripts/flash.ts right --identify`. Obey [Procedure: find the firmware on a half](NOTES.md#procedure-find-the-firmware-on-a-half).

*My shops https://keyboard-hoarders.com & https://keyboardhoarders.etsy.com
![IMG_0823](https://github.com/user-attachments/assets/2ea9dfec-71c9-428f-aef8-a898e3273b3d)


## Keymap
![sofle2enc](https://github.com/user-attachments/assets/97862878-3886-4d13-90c4-bc0ee6767be2)


## Trackpad (Azoteq TPS43)

The right half has an Azoteq TPS43 trackpad instead of a nice!view display
(`sofle_right` is built without `nice_view_adapter nice_view` in `build.yaml`,
which frees the OLED header's I2C pins and the nice!view CS pad).

| TPS43 pin | nice!nano pad |
|---|---|
| VDD | 3V (OLED header) |
| GND | GND (OLED header) |
| SDA | D2 (OLED header "SDA/MOSI" pad) |
| SCL | D3 (OLED header "SCL/SCK" pad) |
| RDY | D0 |
| RST | D1 (nice!view CS pad) |

Note: RDY is on **D0**, not D21 as on the lily58/corne trackpad builds - on the
Sofle, D20/D21 are the right encoder's A/B pins, so D21 isn't available. D4
can't be used either: the PCB routes it to the first matrix row, so RDY there
makes the trackpad type "6789" instead of moving the cursor. Both encoders keep
working with this wiring.

After changing `config/west.yml` you'll need to run `west update` (or let the
GitHub Action do it) to pull in the trackpad driver module before building.

Cursor movement, scrolling, tap-to-click, two-finger right-click,
press-and-hold drag, and pinch-to-zoom all work out of the
box. If the cursor is inverted or the axes are swapped once you flash it,
adjust the `switch-xy` / `invert-x` / `invert-y` / `invert-scroll-y` properties
in `config/sofle_right.overlay` to match how the module ends up mounted.
The swipes are off. With them on, a fast one-finger movement of the cursor
opened Mission Control. timmattison/keyboards#14 brings them back as
three-finger swipes.
The zoom gesture sends macOS shortcuts by default, and so do the swipes when
they come back. For the Windows and Linux shortcuts, remove the `//` before
`#define TRACKPAD_WIN_MODE` at the top of `config/tps43-listener.dtsi`.


## Bluetooth
![soflebluetooth](https://github.com/user-attachments/assets/6c6c1d46-74e9-4e91-8191-667fd3f0ec6d)
