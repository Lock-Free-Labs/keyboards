# TODO

Tasks for this map and for the keyboards below it. A task that belongs to one
child repository alone still lives here, because the child repositories are
gitignored and a reader starts at this file.

## Turn on Permissive Hold and Chordal Hold on the wired Sofle

Opened 2026-10-08. Open. timmattison/keyboards#11.

The wireless Sofle and the wireless Corne now give a modifier when a key of
the other hand goes down and comes up under a home row key, and they have no
idle rule. The wired Sofle must get the same rules, or the three keyboards
behave differently. Until then, `./check-parity.sh` reports each home row node
of both wireless keyboards as different, and exits 1.

No new firmware is necessary. `vial-qmk/builddefs/build_vial.mk` already
compiles both settings.

1. Connect the wired Sofle to the computer with USB.
2. Open the Vial app, and open the QMK Settings tab.
3. On the tap-hold page, select Permissive Hold and Chordal Hold. Keep Flow
   Tap at 0, and keep the tapping term at 250 ms. Keep Hold On Other Key Press
   and Retro Tapping off.
4. Save the settings to the keyboard.
5. Export the layout as `vial/<ISO date>-wired.vil`, for example
   `vial/2026-10-08-wired.vil`. The parity check reads the newest dated export.
6. Change the name of the export in the header comment of
   `zmk-config-sofle/config/sofle.keymap`, and in the "The wired Sofle sets
   this keymap" section of `zmk-config-corne/NOTES.md`.
7. Commit the export in `vial/`, and push it.
8. Run `./check-parity.sh`. It must exit 0.
9. Do the board test of timmattison/keyboards#11 on the wired Sofle. The
   checklist is in "The board test after a flash" in
   `zmk-config-corne/NOTES.md`. Record the counts in the issue.

## Flash the new home row mods, and do the board tests

Opened 2026-10-08. Open. timmattison/keyboards#10 and #11.

The `hrm-balanced` branches of `zmk-config-sofle` and `zmk-config-corne` change
the home row mods. A keyboard keeps its old rules until its flash.

1. Merge the PRs of `zmk-config-sofle` and `zmk-config-corne` first, and then
   the PR of this repository. The parity check of this repository expects the
   `hml` and `hmr` nodes, so it exits 2 on the old keymaps.
2. Flash the right half of the wireless Sofle. If the switch procedure of
   timmattison/keyboards#15 is not done yet, do it first, as the caution in
   `README.md` says.
3. Flash the left half of the wireless Corne.
4. Do the board checks of each keyboard: "The tests after the flash" in
   `zmk-config-sofle/NOTES.md`, and "The board test after a flash" in
   `zmk-config-corne/NOTES.md`. Record the counts there.
5. Use the keyboards for one week. Note each wrong modifier, each "whyf/", and
   each "l;". If a roll across the hands gives a modifier too often,
   timmattison/keyboards#11 names the next decision.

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
