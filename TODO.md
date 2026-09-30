# TODO

Tasks for this map and for the keyboards below it. A task that belongs to one
child repository alone still lives here, because the child repositories are
gitignored and a reader starts at this file.

## Confirm the controller of the wired Corne

Opened 2026-08-17. Open.

`build-my-keyboard.sh` builds the wired Corne with `CONVERT_TO=rp2040_ce`. That
value came from an answer in a chat. Nobody read the board.

A build proves nothing here. `rp2040_ce` and `sparkfun_pm2040` both compile,
both link, and both write a UF2 file of the same size. The two differ in the
RGB pin and in the VBUS pin. Thus the wrong value gives a Corne that types
correctly and lights incorrectly.

**Read the board first.** A SparkFun Pro Micro RP2040 carries the SparkFun
name on it. An Elite-Pi, a Helios, a Liatris, or a generic clone takes
`rp2040_ce`.

**Or flash one half and watch the LEDs.**

| What the keyboard does | What it means |
| --- | --- |
| The keys work, and the LEDs light | `rp2040_ce` is correct. Close this task. |
| The keys work, and no LED lights | Try `sparkfun_pm2040`. |

**The change is one line**, in `get_converter` of
`vial-qmk/build-my-keyboard.sh`:

```bash
crkbd) echo "rp2040_ce" ;;
```

Change the row of the Corne in `README.md` with it.

### Why the Corne converts at all

A stock ATmega32U4 Pro Micro holds 28672 bytes. The Vial keymap of the Corne
takes 48094 bytes, which is 68% over. So the wired Corne cannot be an AVR
board, whichever RP2040 board it is.

## Fit the Lotus58 and the Lily58 into an ATmega32U4

Opened 2026-08-17. Parked.

`avrdude` and `dfu-programmer` are installed now, so that half of this task is
done. The flash still fails, and the programmer is no longer the reason. The
firmware of each keyboard is too large for its board.

An ATmega32U4 holds 32768 bytes. The `caterina` bootloader and the `atmel-dfu`
bootloader each take 4096 of them, so the firmware limit is 28672 bytes. I built
both keyboards with the toolchain on `PATH`, and both builds are over that
limit:

| Keyboard | Build | Size | Over the limit |
| --- | --- | --- | --- |
| Lotus58 | `tweetydabird/lotus58:vial` | 32428 | 3756 bytes, which is 13% |
| Lily58 | `lily58/r2g:vial` | 47586 | 18914 bytes, which is 66% |

**The `make` command never reaches the programmer.** `check-size` is a
prerequisite of the `flash` target, the `avrdude` target, and the `dfu` target
in `vial-qmk/platforms/avr/flash.mk`. So `make <path>:<keymap>:flash` stops at
the size, and the programmer never runs.

**The easy reductions are gone.** `LTO_ENABLE=yes` changes neither number. The
Lotus58 keymap disables `TAP_DANCE`, `QMK_SETTINGS`, `KEY_OVERRIDE`, `COMBO`,
`MAGIC`, and `MOUSEKEY` when `CONVERT_TO` is empty. It is over the limit all the
same.

**This is the wall that the wired Corne hit.** The Vial keymap of the Corne
takes 48094 bytes, which is 68% over. The entry above holds that number. An
RP2040 board was the answer there. The 47586 bytes of the Lily58 come from
almost the same keymap.

**One of the two boards has an RP2040 revision already.**
`keyboards/tweetydabird/lotus58/rp2040_ce/` stands in the tree, and it sets
`development_board: promicro_rp2040`. `lily58/r2g` has no RP2040 revision.

**This task is parked.** `README.md` documents the wired Corne alone now, and
both of these keyboards stand outside that scope. Take the task up again with
an RP2040 board, or with a keymap that fits an ATmega32U4.

**No other keyboard waits on this task.** The Totem, the wired Corne, and the
wired Sofle are RP2040 boards. Each one takes a `.uf2` file, and the build
copies it to the drive.
