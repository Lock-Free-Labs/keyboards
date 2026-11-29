# Home row mods

This file holds the home row mods of both wireless keyboards, the Corne and the
Sofle. One file of this repository, `config/homerow-mods.dtsi`, defines them.
Each rule stands here one time. A fact that differs between the keyboards names
its keyboard.

[`corne.md`](corne.md) and [`sofle.md`](sofle.md) hold the other notes of each
keyboard.

## The behaviors

Four hold-tap behaviors give a modifier on hold and a letter on tap. They live
in `config/homerow-mods.dtsi`. `config/corne.keymap` and `config/sofle.keymap`
include that file through the file of the positions of their keyboard (see
[The key positions](#the-key-positions)), and each `tests/hrm-*` case does the
same.

| Hand | Node | Keys | Flavor |
| --- | --- | --- | --- |
| Left | `hml` | `A` = Control, `S` = Alt, `D` = GUI | `tap-preferred` |
| Left | `hsl` | `F` = Shift | `balanced` |
| Right | `hsr` | `J` = Shift | `balanced` |
| Right | `hmr` | `K` = GUI, `L` = Left Alt, `;` = Control | `tap-preferred` |

`L` sends Left Alt, not Right Alt. [Why `L` sends Left Alt](#why-l-sends-left-alt)
gives the reason.

The four nodes have the same values, except the flavor and the trigger
positions.

| Property | Value | Reason |
| --- | --- | --- |
| `flavor` of `hsl` and `hsr` | `balanced` | A key that goes down and comes up while `F` or `J` is down makes Shift. Thus `F` held over a tap of `/` gives `?`, even when `F` is down for less than the tapping term. A roll, where the home row key comes up first, stays two letters. |
| `flavor` of `hml` and `hmr` | `tap-preferred` | Control, Alt, and GUI give their modifier only when the key stays down for the tapping term. A key that goes down and comes up under them does not make a hold. Thus a fast "smile" types "smile", not Alt+M. [Why Shift and the other modifiers have different flavors](#why-shift-and-the-other-modifiers-have-different-flavors) gives the reason. |
| `hold-trigger-key-positions` | `hml` and `hsl`: each key of the right hand and each thumb key. `hmr` and `hsr`: each key of the left hand and each thumb key. | Only a key of the other hand or a thumb key makes a hold. A fast sequence on one hand stays letters. A thumb key gives the modifier, so Shift+Space works, and Alt+Backspace works after the tapping term. ZMK takes one list for each node, so each hand has its own nodes. |
| `hold-trigger-on-release` | On | ZMK reads the trigger position at the first release after the home row key, not at the first press. A second home row key of the same hand is still down at that time, so it does not count. Thus `D`+`F`+`P` gives GUI+Shift+P, and `L`+`;` gives Control+Alt. Only the release of a key that went down after the home row key counts. ZMK `main` also counted a key that went down before it (a roll into the home row key). The fork fixes this: see [The fork of ZMK](sofle.md#the-fork-of-zmk). Thus "use?" types "use?". |
| `tapping-term-ms` | 200 | A home row key that stays down for 200 ms gives the modifier, with no other key. |
| `quick-tap-ms` | 180 | A second press of the same key less than 180 ms after the first press is a tap at once. A hold of it repeats the letter. |
| Idle rule | None | No `global-quick-tap` and no `require-prior-idle-ms`. [Why the home row mods have no idle rule](#why-the-home-row-mods-have-no-idle-rule) gives the reason. |

## The key positions

The trigger lists of the nodes name key positions. The positions are the only
part that differs between the keyboards. One file for each keyboard defines
three names for them, and the nodes use the names.

| Name | Corne | Sofle |
| --- | --- | --- |
| `HRM_LEFT_HAND` | 0–5, 12–17, 24–29 | 0–5, 12–17, 24–29, 36–42 |
| `HRM_RIGHT_HAND` | 6–11, 18–23, 30–35 | 6–11, 18–23, 30–35, 43–49 |
| `HRM_THUMBS` | 36–41 | 50–59 |

On the Sofle, positions 42 and 43 are the encoder pushes.

One file for each keyboard defines the three names, and then it includes the
shared file:

- `config/corne-homerow-mods.dtsi` defines the Corne positions, and then it
  includes `homerow-mods.dtsi`.
- `config/sofle-homerow-mods.dtsi` defines the Sofle positions, and then it
  includes `homerow-mods.dtsi`.
- `config/corne.keymap` and `tests/keyboards/corne/hrm-keymap.dtsi` include
  `corne-homerow-mods.dtsi`. `config/sofle.keymap` and
  `tests/keyboards/sofle/hrm-keymap.dtsi` include `sofle-homerow-mods.dtsi`.
  Thus each test runs the positions and the timing that the firmware uses, not
  a copy.

A keymap and a test keymap must not define the three names. `firmware-test.ts`
checks this before each hrm run, and it refuses a run when a keymap or a test
keymap defines a name or does not include the file of its keyboard.

The include must come after `<behaviors.dtsi>`, because the nodes use `&kp`.

## The wired Sofle

The wired Sofle has the same rules after its Vial steps in `TODO.md`. It needs
new firmware with PR Lock-Free-Labs/vial-qmk#10 (branch `issue-35`), Permissive
Hold and Chordal Hold on, and no Flow Tap. Vial holds one Permissive Hold
switch for the whole keyboard. The `bertotrackpad` keymap, which the wired Sofle
builds, defines `PERMISSIVE_HOLD_SHIFT_ONLY` in its `config.h`. Then
`get_permissive_hold` gives the switch to the Shift mod-taps only
(`is_permissive_hold_key` in `quantum/permissive_hold_shift_only.h`). So Shift
acts like `hsl` and `hsr`, and Control, Alt, and GUI act like `hml` and `hmr`.

The same firmware gives each thumb the hand `*` for Chordal Hold in
`vial-qmk/keyboards/sofle/rev1/keyboard.json`. Thus each thumb key is a trigger
of both hands on all three keyboards. The parity check of this repository
(`./check-parity.sh`) reads both rules. See
[The parity check](sofle.md#the-parity-check).

## Why Shift and the other modifiers have different flavors

Issue Lock-Free-Labs/keyboards#11 gave each home row key the `balanced` flavor, so
that a fast `J`+`1` types "!". It left one decision open: what to do when a
roll across the hands gives a modifier too often. On 2026-11-17, a fast "smile"
typed Alt+M on the wireless Sofle, about once in a few tries. `M` went down and
came up while `S` was still down, and `balanced` made that a hold. The wireless
Corne still ran the old `tap-preferred` rules at that time, and it never typed
Alt+M.

Each fault that issue Lock-Free-Labs/keyboards#11 and issue
Lock-Free-Labs/keyboards#10 fixed came from Shift or from the idle rule. The Alt+M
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

## Why the home row mods have no idle rule

Until issue Lock-Free-Labs/keyboards#10, the `hm` node held `global-quick-tap`
with `quick-tap-ms = <180>`. ZMK reads that deprecated property as
`require-prior-idle-ms` with the same value. Thus a home row key was a tap at
once when it came less than 180 ms after the press of another key.

Two things broke on that rule:

- "why?" typed "whyf/". `F` came soon after the `y`, so `F` was a tap, and a
  hold of `F` repeated the `f`. On the Corne, "what?" typed "whatf/" in the
  same way.
- `L` and `;` held together for Control+Alt typed "l;". Control+Alt starts my
  dictation software.

The wired Sofle has no idle rule either. Its Flow Tap term, Vial setting 27,
is 0.

## Why `L` sends Left Alt

Until issue Lock-Free-Labs/keyboards#45, `L` sent Right Alt. The modifiers of the
right hand were a mirror of the left hand.

macOS gives the same special characters to both Option keys. Option+X types
`≈`. But some programs give the two Option keys different jobs. By default,
WezTerm on macOS sends Alt for Left Option, and it types the special character
for Right Option. Thus `S`+`X` gave Alt+X in WezTerm, and `L`+`X` typed `≈`.

Now `L` sends Left Alt on the wireless Sofle and the wireless Corne:
`&hmr LEFT_ALT L`. The node stays `hmr`, so `L` keeps the timing and the
trigger keys of the right hand. The test `hrm-right-alt-held-over-a-tap`
expects `0xE2`, the code of Left Alt.

The wired Sofle still sends Right Alt on `L` (`RALT_T(KC_L)`) until the Vial
step. The follow-up issue of issue Lock-Free-Labs/keyboards#45 holds that step,
and issue Lock-Free-Labs/keyboards#45 gives the number of the follow-up issue. In
the Vial app, the follow-up issue sets `L` to `LALT_T(KC_L)` and exports a new
`.vil` file (step 7). Then it changes the name of the export in
`config/sofle.keymap`, `notes/sofle.md`, and `notes/corne.md` (step 8), and it
maps `LALT_T(KC_L)` to `hmr LEFT_ALT L` again in `scripts/keymap-parity.ts`.
Until then, `./check-parity.sh` names `home L` as a difference on both wireless
keyboards.

`K` stays Right GUI, and `;` stays Right Control. Command and Control type no
special characters, so the side of these keys does not change what a program
gets. The right thumb key of both Sofles still sends Right Alt, for a program
that needs Right Alt. The wireless Corne has no thumb Alt key, so no key of the
Corne sends Right Alt.

The cost: `L`+`;` now gives Left Alt and Right Control. If the dictation
software records the side of each modifier, the chord stops. Then record the
hotkey again in the dictation software with `L`+`;`. Issue
Lock-Free-Labs/keyboards#46 does a board test of this chord.

A WezTerm setting, `send_composed_key_when_right_alt_is_pressed = false`, was
rejected. It fixes WezTerm only, and each other program with the same split
needs its own setting.

## The costs of these rules

The first cost: Control, Alt, and GUI need the full 200 ms. A fast Alt+Backspace
types "s" and Backspace, and a fast Cmd+C with `K` types "kc". Hold the key for
200 ms before the other key comes up. The test
`hrm-alt-over-a-fast-thumb-stays-letters` pins this cost.

The second cost: Shift still gives Shift when a key of the other hand goes down
and comes up while `F` or `J` is down, also in a fast word. For example, "je"
with `J` still down when `E` comes up gives "E". A small
`require-prior-idle-ms` can decrease this, but it brings back "whyf/" for a key
that comes sooner than its value.

The third cost: the NAV layer puts the arrows, Home, End, and the numbers 1 thru
5 on left-hand positions. When such a key comes up less than 200 ms after a
left-hand home row key goes down, the keyboard types the letter and then the
key. This is also true with a layer key down. For example, `S`, then NAV, then
a fast tap of the left arrow gives "s" and the left arrow, not Alt and the left
arrow. The same occurs for `hmr` and `hsr` with the right-hand numbers of NAV.
The test `hrm-same-hand-arrow-types-the-letter` pins this cost. To get the
modifier, hold the home row key for 200 ms before the other key comes up. These
facts differ for each keyboard:

- On the Corne, the SYM layer also puts keys on left-hand positions. For Shift
  and an arrow, use the LEFT_SHIFT of the SYM layer on the `F` position
  (`config/corne.keymap`), which has no timing. If the arrows move to the right
  hand, `hml` no longer has this cost, but `hmr` then has it with the arrows.
  The keymap then also no longer matches the wired Sofle.
- On the Sofle, the SYM layer puts all of its keys on right-hand positions, and
  the left-hand keys of SYM are transparent. For example, `K`, then SYM, then a
  fast tap of `=` gives "k=", not Cmd+= (zoom in). Shift of the other hand gives
  Shift also when it is down for less than 200 ms. Press that home row key
  before the layer key. On NAV, the home row positions type other keys: `J`
  types 4, and `D` types the up arrow. Thus for Shift and an arrow, press `J`,
  then NAV, then the arrow. For Cmd+= on SYM, hold `D`, the Cmd of the left
  hand, for 200 ms. If the arrows move to the right hand, the cost of the
  arrows goes away, but the keymap then no longer matches the wired Sofle.

The fourth cost: each thumb key is in both trigger lists, so a thumb key of the
same half can make a hold. With Shift, this occurs at once: Space with `J`
gives Shift+Space, and Backspace with `F` gives Shift+Backspace. With Control,
Alt, and GUI, it occurs only after the 200 ms tapping term. Thus a fast Space
with `K` types "k" and a space, and Spotlight does not open. A roll, where the
home row key comes up first, stays a letter and the thumb key. The tests
`hrm-thumb-gives-the-mod`, `hrm-right-thumb-gives-the-mod`,
`hrm-shift-thumb-gives-the-mod`, and `hrm-right-gui-thumb-gives-the-mod` pin
this rule.

[The tests of the rules](#the-tests-of-the-rules) names the test of each rule.

## The tests of the rules

Each `tests/hrm-*` case is a snapshot case of ZMK. It holds a keymap with key
presses at fixed times, and the key events that must come out. ZMK builds each
case for its `native_sim` test board and runs the result as a program.
`scripts/firmware-test.ts` runs the cases in Docker. See
[Procedure: run the firmware tests](sofle.md#procedure-run-the-firmware-tests).

Each case exists one time, and it runs on both keyboards:

- Each case includes `../hrm-keymap.dtsi`. The script gives each keyboard its
  own `tests/keyboards/<keyboard>/hrm-keymap.dtsi` in that place. That file
  includes the key positions, holds the DEF and NAV layers of the keymap of the
  keyboard, and the mock matrix. The mock matrix has 1 row of 42 columns on the
  Corne and 1 row of 60 columns on the Sofle. Thus the column of each mock event
  is a key position of the keyboard, and a trigger position means the same key
  as on the keyboard.
- The script runs one container for each keyboard. Each result prints as
  `PASS: tests/<case> on <keyboard>`, and each pair of case and keyboard counts
  as one case in the summary.
- The snapshots hold the key codes that go to the computer, and nothing else.
  Thus one snapshot is right for both keyboards. A case whose log differs
  between the keyboards fails.
- Each case names each key with a `POS_` macro of `hrm-keymap.dtsi`, so the
  case runs on both keyboards.

| Case | What it proves |
| --- | --- |
| `hrm-shift-over-a-tap` | `F` held over a tap of `/` gives `?`, also when `F` is down for less than the tapping term |
| `hrm-shift-soon-after-a-letter` | "why?" types "why?", not "whyf/", when `F` comes 80 ms after the `y` |
| `hrm-right-shift-soon-after-a-letter` | The same rule on `J` |
| `hrm-chord-soon-after-a-letter` | `L`+`;` 80 ms after a letter gives Control+Alt, not "l;" |
| `hrm-same-hand-stays-letters` | `F` held over a tap of `E`, on the same hand, gives "fe" |
| `hrm-right-same-hand-stays-letters` | `J` held over a tap of `/`, on the same hand, gives "j/" |
| `hrm-right-gui-same-hand-stays-letters` | `K` held for 300 ms over a tap of `/`, on the same hand, that comes up before the tapping term gives "k/", not GUI+`/` |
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
| `hrm-right-alt-held-over-a-tap` | `L` held for 250 ms over a tap of `E` that comes before the tapping term gives Left Alt+E, not Right Alt+E |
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
guard that the comment of its keymap names:

- On the commit before the fix of Lock-Free-Labs/keyboards#10 and #11, the first
  four cases, `hrm-thumb-gives-the-mod`, and both two-mod cases failed.
  `hrm-same-hand-stays-letters`, `hrm-right-same-hand-stays-letters`,
  `hrm-roll-stays-letters`, and `hrm-tap-again-to-repeat` are guards, and they
  passed on both sides of that fix.
- The five rollover cases failed on ZMK `main`, before the fork of ZMK. See
  [The fork of ZMK](sofle.md#the-fork-of-zmk).
- A mutation that removed the thumbs from the trigger list of `hml` made
  `hrm-thumb-gives-the-mod` fail. `hrm-right-thumb-gives-the-mod` passed at
  once. Before the split, `J` was on `hmr`, and a mutation that removed the
  thumbs from the trigger list of `hmr` made it fail. The split moved `J` to
  `hsr`, so the case now guards the thumbs of `hsr`.
- The four guards `hrm-right-gui-same-hand-stays-letters`,
  `hrm-right-gui-held-over-a-tap`, `hrm-right-gui-thumb-gives-the-mod`, and
  `hrm-shift-thumb-gives-the-mod` came from the reviews of issue
  Lock-Free-Labs/keyboards#35. Each one targets one mutant: no
  `hold-trigger-key-positions` in `hmr` (GUI+/), no `HRM_LEFT_HAND` in `hmr`
  ("ke"), no `HRM_THUMBS` in `hmr` ("k" and a space), and no `HRM_THUMBS` in
  `hsl` ("f" and Backspace).
- On 2026-11-17, Control, Alt, and GUI went back to `tap-preferred` (issue
  timmattison/keyboards#35). The cases `hrm-alt-over-a-fast-tap-stays-letters`
  and `hrm-alt-over-a-fast-thumb-stays-letters` failed on the `balanced` flavor
  of `hml`: "sm" gave Alt+M. A mutation that gave `hmr` the `balanced` flavor
  made `hrm-right-gui-over-a-fast-tap-stays-letters` fail with GUI+E.
  `hrm-alt-held-over-a-tap` is a guard: it passes on both flavors.
  `hrm-thumb-gives-the-mod` and both two-mod cases now hold the key past the
  tapping term, so they pass on both flavors.
- The case `hrm-same-hand-arrow-types-the-letter` came after the fix. It pins a
  cost, not a rule. It passed at once. A mutation that removed
  `hold-trigger-key-positions` from `hml` made it fail.
- On the commit before the fix of issue Lock-Free-Labs/keyboards#45 changed `L`
  to Left Alt, `hrm-right-alt-held-over-a-tap` and
  `hrm-chord-soon-after-a-letter` failed. `L` sent Right Alt (`0xE6`), and
  their snapshots expect Left Alt (`0xE2`).

### How to add a test

1. Make a directory `tests/hrm-<name>/`.
2. Copy `native_sim.keymap`, `events.patterns`, and `keycode_events.snapshot`
   from a case that exists.
3. Change the key presses in `native_sim.keymap`. Name each key with a `POS_`
   macro of `hrm-keymap.dtsi`, so the case runs on both keyboards. If the case
   needs a key that has no `POS_` macro, add the macro to the file of each
   keyboard.
4. Write `keycode_events.snapshot` by hand, from the rule that the test proves.
5. Run `scripts/firmware-test.ts tests/hrm-<name>`. The case runs on each
   keyboard.

CAUTION: DO NOT MAKE A SNAPSHOT FROM THE OUTPUT OF A RUN.
A SNAPSHOT FROM A RUN RECORDS THE FAULT AS THE CORRECT ANSWER.

## The board test after a flash

This test applies to the Corne. The Sofle has its own list in
[The tests after the flash](sofle.md#the-tests-after-the-flash).

Before these checks, do the "Restore Stock Settings" step of
[Procedure: flash the firmware](corne.md#procedure-flash-the-firmware). A key
that ZMK Studio changed ignores this keymap, and its check fails.

Do these checks in a text editor, with Karabiner-EventViewer open to see the
modifiers. Stop the dictation software first.

- [ ] Type "smile", "dump", "sun", "keep", and "lever" at normal speed, 20 times
      each. The count of words that give a modifier is 0. On macOS, Option+M
      types "µ".
- [ ] Hold `D` for one second and tap `C`. Cmd+C shows.
- [ ] Hold `D`, then `F`, and tap `P`. Hold both keys for one second.
      GUI+Shift+P shows.
- [ ] Hold `S` for one second, then tap Backspace. Alt+Backspace shows.
- [ ] Type "why?" fast, 20 times. The count of "whyf/" is 0.
- [ ] Type "use?" fast, 20 times. The count of "usef/" is 0.
- [ ] Type "!mosh" at normal speed, 20 times. Type each `!` this way: hold `J`,
      hold NAV, and tap `1`. Do not use the `!` of SYM. The count of "j1" is 0.
- [ ] Type `jk`, `kl`, `as`, and `df` fast, 20 times each. Release the first
      key after the second key. The count of modifiers is 0.
- [ ] Type `asdf` fast. Directly after the `f`, hold `L` and `;` together for
      one second. Do this 20 times. The count of "l;" is 0, and Control+Alt
      shows each time.
- [ ] Tap `L`. Less than 180 ms later, press and hold `L`. The `l` repeats.
- [ ] Hold `J` and tap Space. Shift+Space shows.

## How to go back to the old rules

Four tags of this repository mark the rules before issue
Lock-Free-Labs/keyboards#35. A tag keeps the rules in git, not a firmware file.
This repository keeps the builds of the Sofle in `firmware/sofle/` and the
builds of the Corne in `firmware/corne/`. Git tracks `firmware/corne/` from
issue Lock-Free-Labs/keyboards#38 only, and GitHub keeps each build for 90 days
only. Thus this repository keeps no build of the old rules of the Corne.

Each old repository had the two tags `hrm-original` and `hrm-before-split`.
Issue Lock-Free-Labs/keyboards#38 moved both repositories into this one, and one
name cannot hold two tags. Thus each tag here starts with the name of its
keyboard: `corne/hrm-original`, `corne/hrm-before-split`,
`sofle/hrm-original`, and `sofle/hrm-before-split`. Each one keeps the message
of its old tag.

| Rules | Description |
| --- | --- |
| `hrm-original` | One `hm` node for all eight keys: `tap-preferred`, `global-quick-tap` with `quick-tap-ms = <180>`, and no trigger positions. |
| `hrm-before-split` | `hml` and `hmr` for all eight keys: `balanced`, the trigger lists of each hand, `hold-trigger-on-release`, and no idle rule. ZMK comes from the fork. |

| Keyboard | Rules | Commit | ZMK of that commit | A build with these rules |
| --- | --- | --- | --- | --- |
| Sofle | `hrm-original` | `e86a645`, the tag `sofle/hrm-original` | `zmkfirmware/zmk@5b51501` | `firmware/sofle/2026-10-09-8b50040`, which `firmware/sofle/last-known-good` points at |
| Sofle | `hrm-before-split` | `1c4ac48`, the tag `sofle/hrm-before-split` | `timmattison/zmk@128d801` | `firmware/sofle/2026-10-12-0e6bfa6`. Both halves ran it from 2026-10-12. |
| Corne | `hrm-original` | `f0b6568`, the tag `corne/hrm-original` | `main` of `zmkfirmware/zmk`, with no pin | None |
| Corne | `hrm-before-split` | `c441b27`, the tag `corne/hrm-before-split` | `timmattison/zmk@a3df7cd`. [The fork of ZMK](sofle.md#the-fork-of-zmk) tells how the pin works. | None |

Both Sofle builds have the right half as the central half.

Do not flash a new build of the Corne commit of `hrm-original`. That commit
names ZMK `main` with no pin, so a build today takes a different ZMK, and the
build can fail. Put the old values into the current `config/homerow-mods.dtsi`
instead. The procedure below gives the steps.

### Try the old rules of the Sofle with a saved build

This way needs no commit, and it is the fast way to compare the rules for a
day.

- For the rules of `hrm-original`: run `scripts/flash.ts sofle both
  --firmware firmware/sofle/2026-10-09-8b50040`. That build has another ZMK
  pin, so flash both halves. See [Procedure: flash both halves](sofle.md#procedure-flash-both-halves).
- For the rules of `hrm-before-split`: run `scripts/flash.ts sofle right
  --firmware firmware/sofle/2026-10-12-0e6bfa6`. That build has the same ZMK
  pin as the split rules, so the right half is sufficient.

To go back to the current rules after a trial:

1. Run `./scripts/get-firmware.ts sofle --branch main`. It gets the newest
   build of `main` and points `firmware/sofle/latest` at it.
2. Run `./scripts/flash.ts sofle both` after a trial of `hrm-original`,
   because the ZMK pin moves back. Run `./scripts/flash.ts sofle right` after
   a trial of `hrm-before-split`.

Do not skip step 1. Without a `--firmware` value, `flash.ts` flashes
`firmware/sofle/latest`. On 2026-11-19, that link named `2026-10-12-0e6bfa6`,
the build of `hrm-before-split`, and no build in `firmware/sofle/` held the current
rules.

A saved build also holds the keymap of its day. A keymap change after that day
is not in the build.

### Keep the firmware that runs on the Corne

`firmware/corne/` keeps each build that a half of the Corne ran, and
`firmware/corne/flash-log.md` names the build of each half. On 2026-11-19,
both halves ran `firmware/corne/2026-11-19-a328685`.

Do this before each flash that changes the rules:

1. Run `./scripts/flash.ts corne --status`. The last row of each half names
   the build that the half runs.
2. If `git ls-files firmware/corne/<directory>` shows no file for that build,
   commit the directory and the log first.

To read the build from the chip, do
[Procedure: find the firmware on a half](sofle.md#procedure-find-the-firmware-on-a-half)
with `corne` in place of `sofle` in each command. The procedure never writes
to the drive.

To go back to that build, run
`./scripts/flash.ts corne left --firmware firmware/corne/<directory>`. If the
build has a different ZMK pin from the build on the halves, run
`./scripts/flash.ts corne both --firmware firmware/corne/<directory>`, because
the two halves must run the same ZMK.

### Go back to the old rules for good

One file, `config/homerow-mods.dtsi`, holds the rules of both wireless
keyboards. Thus one change moves both keyboards.

1. Make a worktree from `main`.
2. Change `config/homerow-mods.dtsi`. Keep the four nodes, the keymaps, the
   files of the key positions, and the ZMK pin.
   - For the rules of `hrm-before-split`: set the flavor of `hml` and `hmr` to
     `"balanced"`.
   - For the rules of `hrm-original`: set the flavor of each node to
     `"tap-preferred"`, add `require-prior-idle-ms = <180>;` to each node, and
     remove `hold-trigger-key-positions` and `hold-trigger-on-release`. ZMK
     reads the old `global-quick-tap` as `require-prior-idle-ms`.
   - For a part of the rules: set the flavor of `hsl` and `hsr` to
     `"tap-preferred"`. Then Shift also waits for the 200 ms tapping term, as
     Control, Alt, and GUI do now. A fast `J`+`1` types "j1" again. The
     trigger lists of each hand stay. Thus a fast tap of `/` inside a hold of
     `J` still types "j/", also when `J` stays down past the tapping term.
     The rules of `hrm-original` gave "?" there. The test
     `hrm-right-gui-same-hand-stays-letters` shows this rule on `K` now.

   `git show sofle/hrm-before-split:config/homerow-mods.dtsi` and
   `git show corne/hrm-before-split:config/homerow-mods.dtsi` show the old
   nodes of each keyboard. `git show sofle/hrm-original:config/sofle.keymap`
   and `git show corne/hrm-original:config/corne.keymap` show the nodes of
   `hrm-original`.
3. Change the `tests/hrm-*` cases. They hold the current rules, so some of
   them fail. Each case that fails names a behavior that comes back. Each case
   runs on both keyboards, so one change serves both.

   Change the text that states the current rules too: the header of
   `config/homerow-mods.dtsi`, and this file, with its tables and its
   sections. For the rules of `hrm-original`, remove the paragraph of the
   header that forbids `global-quick-tap` and `require-prior-idle-ms`.
4. Make the same change on the wired Sofle, as `CLAUDE.md` says.
   - For the rules of `hrm-before-split`, remove `PERMISSIVE_HOLD_SHIFT_ONLY`
     from `keyboards/sofle/keymaps/bertotrackpad/config.h` of `vial-qmk`.
     Then build the firmware, and flash both halves. Then turn on Permissive
     Hold and Chordal Hold in Vial, and set Flow Tap to 0.
   - For the rules of `hrm-original`, turn off Permissive Hold and Chordal
     Hold in Vial, and set Flow Tap to 180 ms. The wired Sofle needs no new
     firmware for these rules.
   - For a part of the rules, turn off Permissive Hold and turn on Chordal
     Hold in Vial, and set Flow Tap to 0. The wired Sofle needs no new
     firmware for these rules.
5. Save the Vial settings to the keyboard. Then export the layout from Vial
   as `vial/<ISO date>-wired.vil`. Commit the export in the worktree. The parity
   check reads the newest dated export, not the keyboard. Thus the check sees a
   Vial change only after an export.
6. Run `./check-parity.sh` in the worktree. It must exit 0. The script reads the
   keymaps and the exports of the worktree, and it reads `vial-qmk` from
   `~/code/keyboards`.
7. Push the branch, and wait for a green build. `scripts/get-firmware.ts` takes
   the build of the branch of the checkout, so the build reaches the keyboard
   before the merge. Merge the branch into `main` when the tests on the board
   pass.
8. Flash each wireless keyboard.
   - Sofle: run `./scripts/get-firmware.ts sofle`, then
     `./scripts/flash.ts sofle right`. A change of `config/homerow-mods.dtsi`
     alone needs no flash of the left half. See
     [Procedure: flash the right half](sofle.md#procedure-flash-the-right-half).
   - Corne: run `./scripts/get-firmware.ts corne`, then
     `./scripts/flash.ts corne left`. A change of `config/homerow-mods.dtsi`
     alone needs no flash of the right half. See
     [Procedure: flash the firmware](corne.md#procedure-flash-the-firmware).
