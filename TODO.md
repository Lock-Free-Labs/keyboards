# TODO

Tasks for this repository and for the keyboards. A task that belongs to
`vial-qmk` alone still lives here, because `vial-qmk` is a separate repository
and a reader starts at this file.

## Turn on Permissive Hold and Chordal Hold on the wired Sofle

Opened 2026-10-08. Changed 2026-11-19. Open. Issue Lock-Free-Labs/keyboards#11.

The wireless Sofle and the wireless Corne give Shift when a key of the other
hand goes down and comes up under `F` or `J`. They give Control, Alt, and GUI
only after the tapping term, and they have no idle rule. The wired Sofle must
get the same rules, or the three keyboards behave differently. Until then,
`./check-parity.sh` reports each home row node of both wireless keyboards as
different, and exits 1.

Vial holds one Permissive Hold switch for the whole keyboard.
timmattison/vial-qmk PR #10 (branch `issue-35`) merged into `vial` on
2026-11-19. The `vial` branch now defines `PERMISSIVE_HOLD_SHIFT_ONLY` in the
`config.h` of the `bertotrackpad` keymap. Then the firmware gives the switch to
the Shift mod-taps only (`quantum/permissive_hold_shift_only.h`, issue
Lock-Free-Labs/keyboards#35). The QMK test
`tests/tap_hold_configurations/permissive_hold_shift_only` tests that rule.
Without this firmware, the Permissive Hold switch gives Alt+M for a fast
"smile". The `vial` branch also
gives each thumb the hand `*` for Chordal Hold, and each other key the hand of
its half. The parity check reads that file, and it reports each wrong or
missing hand when Chordal Hold is on.

The Sofle defines no `EE_HANDS`. So the build takes no side, and it builds one
file for both halves. The file is `sofle_rev1_bertotrackpad_rp2040_ce.uf2` in
the `vial-qmk` directory. The build does not flash it.

CAUTION: DO NOT TURN ON PERMISSIVE HOLD BEFORE THE NEW FIRMWARE IS ON BOTH
HALVES. THE OLD FIRMWARE GIVES PERMISSIVE HOLD TO EACH HOME ROW KEY, AND A
FAST "SMILE" THEN TYPES ALT+M.

1. In `vial-qmk`, check out `vial`, and pull.
2. Run the QMK test in `vial-qmk`. It must end with "4 tests" passed:
   `docker run --rm -v "$PWD":/qmk_firmware -w /qmk_firmware ghcr.io/qmk/qmk_cli:latest make test:tap_hold_configurations/permissive_hold_shift_only SKIP_GIT=yes`.
3. Build the firmware. This Mac has no ARM toolchain on 2026-11-17, so
   `./build-my-keyboard.sh sofle` stops with "arm-none-eabi-gcc: command not
   found". Build it in the QMK image instead, from the `vial-qmk` directory:
   `docker run --rm -v "$PWD":/qmk_firmware -w /qmk_firmware ghcr.io/qmk/qmk_cli:latest make sofle/rev1:bertotrackpad CONVERT_TO=rp2040_ce SKIP_GIT=yes`.
   The last copy to `/qmk_userspace` fails, and that failure does no harm.
4. Disconnect the left half from the computer.
5. Put the left half into the bootloader. Hold the `BOOT` button, then connect
   the half to the computer.
6. Copy the `.uf2` file to the `RPI-RP2` drive. Wait until the drive goes away.
7. Do steps 4 to 6 again for the right half. It takes the same file.
8. Connect the wired Sofle to the computer with USB.
9. Open the Vial app, and open the QMK Settings tab.
10. On the tap-hold page, select Permissive Hold and Chordal Hold. Keep Flow
    Tap at 0, and keep the tapping term at 250 ms. Keep Hold On Other Key Press
    and Retro Tapping off.
11. Save the settings to the keyboard.
12. Export the layout as `vial/<ISO date>-wired.vil`, for example
    `vial/2026-11-20-wired.vil`. The parity check reads the newest dated export.
13. Change the name of the export in the header comment of
    `config/sofle.keymap`, and in the "The wired Sofle sets this keymap"
    section of `notes/corne.md`.
14. Commit the export in `vial/`, and push it.
15. Run `./check-parity.sh`. It must exit 0.
16. Do the board test on the wired Sofle. The checklist is in "The board test
    after a flash" in `notes/home-row-mods.md`. Record the counts in issue
    Lock-Free-Labs/keyboards#11.

## Flash the split home row mods, and do the board tests

Opened 2026-10-08. Changed 2026-11-20. Open. Issues Lock-Free-Labs/keyboards#10,
#11, #35, and #37.

On 2026-11-17, a fast "smile" typed Alt+M on the wireless Sofle, which had the
`balanced` rules since its flash of 2026-10-12. The wireless Corne still had
the old `tap-preferred` rules, and it never typed Alt+M. This was the open
decision of issue Lock-Free-Labs/keyboards#11. The decision: Shift keeps
`balanced`, and Control, Alt, and GUI go back to `tap-preferred`, with no idle
rule. Issue Lock-Free-Labs/keyboards#35 gives the decisions.

Done:

- Four PRs made that change, and each one merged:
  Lock-Free-Labs/keyboards PR #36 (branch `issue-35`),
  timmattison/zmk-config-corne PR #9 (branch `issue-35`),
  timmattison/zmk-config-sofle PR #18 (branch `issue-35`), and
  Lock-Free-Labs/vial-qmk PR #10 (branch `issue-35`). Issue
  Lock-Free-Labs/keyboards#38 then moved the two ZMK repositories into this one.
- On 2026-11-19, both halves of the wireless Sofle got the build
  `firmware/sofle/2026-11-19-829a4e4`. `firmware/sofle/flash-log.md` records
  both flashes.
- On 2026-11-19, both halves of the wireless Corne got the build
  `2026-11-19-a328685` of the old repository `zmk-config-corne`. That build
  is now `firmware/corne/2026-11-19-a328685`, and
  `firmware/corne/flash-log.md` records both flashes with the source `by hand`.
  On 2026-11-20, `scripts/flash.ts` flashed both halves again with the same
  build. The log records these two flashes with the source `tool`. They are
  the first flashes of the Corne through the tool.
- The first push build of branch `issue-38` (run 44563036295) gives the same
  SHA-256 for each file as these two builds. Thus the move of issue #38
  changed no byte of the firmware, and neither keyboard needs a new flash for
  it.

Open:

1. Do the steps of "Turn on Permissive Hold and Chordal Hold on the wired
   Sofle" above.
2. Do the board checks of each keyboard: "The tests after the flash" in
   `notes/sofle.md`, and "The board test after a flash" in
   `notes/home-row-mods.md`. Record the counts there.
3. Use the keyboards for one week. Note each wrong modifier, each "whyf/", and
   each "l;". A Shift roll such as "je" to "E" is a known cost of the
   `balanced` Shift. If it occurs too often, a small `require-prior-idle-ms`
   on `hsl` and `hsr` alone is the next decision.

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
