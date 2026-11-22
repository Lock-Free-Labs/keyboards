# Instructions for Claude

## The default keyboard is the wireless Sofle with the trackpad

When I do not name a keyboard, I mean the wireless Sofle with the trackpad.
Do not ask me which keyboard I mean.

- The wireless Sofle runs ZMK. Its ZMK config is in this repository
  (`config/sofle.keymap`).
- The trackpad is the Azoteq TPS43 on the right half.
- "The keyboard", "the keymap", "the firmware", and "the trackpad" all mean
  this keyboard.
- Read [`notes/sofle.md`](notes/sofle.md) before a change. For a home row mod
  change, read [`notes/home-row-mods.md`](notes/home-row-mods.md) too.

Change a different keyboard only when I name it. The table in
[`README.md`](README.md#which-repository-do-i-want) gives the place of
each keyboard.

## Keep the keyboards in sync

I always want my keyboards to behave the same, in their keymaps and in their
settings, as far as each firmware lets them. A setting such as a home row mod
rule is a change to every keyboard that can carry it, not to one keyboard.

- When I name one keyboard for a change of a keymap or a setting, make the
  same change on each other keyboard that can carry it, in the same piece of
  work. Tell me which keyboards the change touches before you start.
- If a firmware cannot carry a setting, tell me, and write the reason in the
  note of that keyboard: `notes/corne.md` or `notes/sofle.md`.
- The wireless Sofle and the wireless Corne keep their home row mods in one
  file, `config/homerow-mods.dtsi`. Each keyboard gives its own key positions
  in one more file: `config/sofle-homerow-mods.dtsi` or
  `config/corne-homerow-mods.dtsi`. The keymap and the hrm tests of that
  keyboard include it. Each `tests/hrm-*` case runs on both keyboards.
- The keymap and the settings of the wired Sofle change only through the Vial
  GUI. Give me the steps, and ask me to export a new `.vil` file into `vial/`.
  A rule that Vial cannot hold, such as the hand of each key for Chordal Hold,
  changes in `vial-qmk/keyboards/sofle/rev1/keyboard.json`. That change needs a
  build and a flash. Give me those steps too.
- Run `./check-parity.sh` after each change. It compares the keymaps of the
  wired Sofle, the wireless Sofle, and the wireless Corne, and the rules of
  their home row mods. It also compares the hand of each key in the firmware of
  the wired Sofle. A difference that it reports is a keyboard to bring in
  line, not a check to change.
