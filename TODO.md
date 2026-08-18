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
