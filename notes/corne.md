# Notes on this setup

These are my notes, not the upstream ones. `README.md` came from KeyboardHoarders.
This file records what my wireless Corne actually is, and why.

## Hardware

| Part | What I use |
| --- | --- |
| Controller | A nice!nano v2, one in each half. The board target is `nice_nano@2.0.0//zmk` |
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
| `settings_reset` | A recovery image. Flash it to erase the saved Bluetooth profiles and every ZMK Studio change. |

Only the **left** half talks to ZMK Studio. Plug the left half into the computer.

### The board name carries a revision and a variant

`config/west.yml` followed ZMK `main`, so this repository took Zephyr 4.1 when
ZMK did. It now pins a commit of a fork, which is ZMK `main` plus one fix.
See [The fork of ZMK](#the-fork-of-zmk). A board name now reads as
`board@revision/soc/variant`, and the old name `nice_nano_v2` no longer
resolves.

| Was | Is |
| --- | --- |
| `nice_nano_v2` | `nice_nano@2.0.0//zmk` |

The empty field between the two slashes is the SoC, which one board of this
kind does not need. `nice_nano//zmk` also works, because 2.0.0 is the default
revision today. I write the revision out, because a new default builds
firmware for another controller without a word.

Only boards changed. `corne_left`, `corne_right`, `nice_view`,
`nice_view_adapter`, `settings_reset`, and the `studio-rpc-usb-uart` snippet
all keep their names.

The artifact names hold the board name, so they changed too. The `firmware`
artifact of a green run holds these three files:

| File | Flash it to |
| --- | --- |
| `corne_left nice_view_adapter nice_view-nice_nano@2.0.0__zmk-zmk.uf2` | The left half |
| `corne_right nice_view_adapter nice_view-nice_nano@2.0.0__zmk-zmk.uf2` | The right half |
| `settings_reset-nice_nano@2.0.0__zmk-zmk.uf2` | Either half, to erase the Bluetooth profiles and every Studio change |

Each `/` of the board name becomes one `_` in a file name. This board name holds
two slashes, because the SoC field between them is empty, so a file name holds
`__`. Read the shield at the front of the name to tell the two halves apart.

### The fork of ZMK

`config/west.yml` pins ZMK to the head of the branch
`hold-trigger-on-release-rollover` of https://github.com/timmattison/zmk, a
fork of zmkfirmware/zmk. The branch is ZMK `main` plus a fix of the hold-tap
and its tests. Only `config/west.yml` and the `build` job hold the hash of the
pin, so the steps below change every copy.

The reason: ZMK has a defect in the hold-tap. The home row mods use
`hold-trigger-on-release`. ZMK counted the release of a key that went down
before the home row key. That is a roll into the home row key. For example,
"use?" typed "usef/". `E` went down first, and `F` went down while `E` was
still down. `E` came up while `F` was down. ZMK counted that release as the
first other key, and `F` became a hold when `/` came next. The fix: a release
counts only when the hold-tap captured the press of that key, so only a key
that went down after the hold-tap counts. The 5 rollover cases in `tests/` fail
without the fix. See [The tests that run the real ZMK](#the-tests-that-run-the-real-zmk).

The pin is a full hash, not a branch name. With a branch name, a new commit of
the fork changes the firmware with no change in this repository. The `build`
job in `.github/workflows/build.yml` takes the workflow file of the fork at the
same hash, so the build tools match the source. `zmk-config-sofle` pins the same
commit.

The pin does not hold Zephyr. `app/west.yml` of ZMK names the Zephyr branch
`v4.1.0+zmk-fixes`, not a commit. Thus a new commit on that branch can change
the firmware and the tests with no change here.

To follow upstream `main`:

1. Merge zmkfirmware/zmk `main` into the branch
   `hold-trigger-on-release-rollover` of the fork.
2. Run the ZMK hold-tap tests of the fork, then push the branch.
3. Put the full hash of the new head in `config/west.yml` and in the `uses:`
   line of the `build` job in `.github/workflows/build.yml`.
4. Run `./scripts/zmk-test.ts`, and get a green build.
5. Move the pin of `zmk-config-sofle` to the same hash.

No pull request to zmkfirmware/zmk exists yet. When ZMK takes the same fix, this
repository can go back to zmkfirmware/zmk. Set the remote and the revision of
`zmk` in `config/west.yml` back, and remove the remote `timmattison`. Set the
`uses:` line of the `build` job back to the workflow file of zmkfirmware/zmk.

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

Four hold-tap behaviors give a modifier on hold and a letter on tap. They live
in `config/homerow-mods.dtsi`. `corne.keymap` includes that file, and each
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
| `hold-trigger-on-release` | On | ZMK reads the trigger position at the first release after the home row key, not at the first press. A second home row key of the same hand is still down at that time, so it does not count. Thus `D`+`F`+`P` gives GUI+Shift+P, and `L`+`;` gives Control+Alt. Only the release of a key that went down after the home row key counts. ZMK `main` also counted a key that went down before it (a roll into the home row key). The fork fixes this: see [The fork of ZMK](#the-fork-of-zmk). Thus "use?" types "use?". |
| `tapping-term-ms` | 200 | A home row key that stays down for 200 ms gives the modifier, with no other key. |
| `quick-tap-ms` | 180 | A second press of the same key less than 180 ms after the first press is a tap at once. A hold of it repeats the letter. |
| Idle rule | None | No `global-quick-tap` and no `require-prior-idle-ms`. [Why the home row mods have no idle rule](#why-the-home-row-mods-have-no-idle-rule) gives the reason. |

The positions of the trigger lists are the Corne positions: the left hand is
0–5, 12–17, and 24–29, the right hand is 6–11, 18–23, and 30–35, and the
thumbs are 36–41.

`config/homerow-mods.dtsi` of `zmk-config-sofle` holds the same four nodes,
with the Sofle positions. Keep the two files the same, except the positions.

The wired Sofle has the same rules after its Vial steps in `TODO.md` of
timmattison/keyboards. It needs new firmware with PR timmattison/vial-qmk#10 (branch
`issue-35`), Permissive Hold and Chordal Hold on, and no Flow Tap. Vial holds
one Permissive Hold switch for the whole keyboard. The `bertotrackpad` keymap,
which the wired Sofle builds, defines `PERMISSIVE_HOLD_SHIFT_ONLY` in its
`config.h`. Then `get_permissive_hold` gives the switch to the Shift mod-taps
only (`is_permissive_hold_key` in `quantum/permissive_hold_shift_only.h`). So Shift acts like `hsl` and `hsr`, and Control, Alt,
and GUI act like `hml` and `hmr`. The same firmware gives each thumb the hand
`*` in `vial-qmk/keyboards/sofle/rev1/keyboard.json`, so each thumb is a
trigger of both hands. The parity check of timmattison/keyboards reads both
rules.

#### Why Shift and the other modifiers have different flavors

Issue timmattison/keyboards#11 gave each home row key the `balanced` flavor, so
that a fast `J`+`1` types "!". It left one decision open: what to do when a
roll across the hands gives a modifier too often. On 2026-11-17, a fast "smile"
typed Alt+M on the wireless Sofle, which had the `balanced` rules. This Corne
still ran the old `tap-preferred` rules at that time, and it never typed Alt+M.

Each fault that issue timmattison/keyboards#11 and issue
timmattison/keyboards#10 fixed came from Shift or from the idle rule. The Alt+M
fault came from Control, Alt, and GUI. So each group got the flavor that suits
it:

- Shift stays `balanced`. "what?", "use?", and a fast "!" still give Shift.
- Control, Alt, and GUI went back to `tap-preferred`, with no idle rule. They
  give their modifier only after the 200 ms tapping term, as this Corne did
  before.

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

- "what?" typed "whatf/". `F` came soon after the `t`, so `F` was a tap, and a
  hold of `F` repeated the `f`.
- `L` and `;` held together for Control+Alt typed "l;". Control+Alt starts my
  dictation software.

The wired Sofle has no idle rule either. Its Flow Tap term, Vial setting 27,
is 0.

#### The costs of these rules

The first cost: Control, Alt, and GUI need the full 200 ms. A fast Alt+Backspace
types "s" and Backspace, and a fast Cmd+C with `K` types "kc". Hold the key for
200 ms before the other key comes up. The test
`hrm-alt-over-a-fast-thumb-stays-letters` pins this cost.

The second cost: Shift still gives Shift when a key of the other hand goes down
and comes up while `F` or `J` is down, also in a fast word. For example, "je"
with `J` still down when `E` comes up gives "E". A small
`require-prior-idle-ms` can decrease this, but it brings back "whatf/" for a
key that comes sooner than its value.

The third cost: NAV and SYM put the arrows, Home, End, and the numbers 1 thru
5 on left-hand positions. When such a key comes up less than 200 ms after a
left-hand home row key goes down, the keyboard types the letter and then the
key. This is also true with a layer key down. For example, `S`, then NAV, then
a fast tap of the left arrow gives "s" and the left arrow, not Alt and the left
arrow. The same occurs for `hmr` and `hsr` with the right-hand numbers of NAV.
To get the modifier, hold the home row key for 200 ms before the arrow comes
up. For Shift and an arrow, use the LEFT_SHIFT of the SYM layer on the `F`
position (`config/corne.keymap`), which has no timing. If the arrows move to
the right hand, `hml` no longer has this cost, but `hmr` then has it with the
arrows. The keymap then also no longer matches the wired Sofle. The test
`hrm-same-hand-arrow-types-the-letter` pins this cost.

The fourth cost: each thumb key is in both trigger lists, so a thumb key of the
same half can make a hold. With Shift, this occurs at once: Space with `J`
gives Shift+Space. With Control, Alt, and GUI, it occurs only after the 200 ms
tapping term. Thus a fast Space with `K` types "k" and a space, and Spotlight
does not open. The tests `hrm-thumb-gives-the-mod`,
`hrm-right-thumb-gives-the-mod`, `hrm-shift-thumb-gives-the-mod`, and
`hrm-right-gui-thumb-gives-the-mod` pin this rule.

[The tests that run the real ZMK](#the-tests-that-run-the-real-zmk) names the
test of each rule.

#### The board test after a flash

Do step 7 of [Procedure: flash the firmware](#procedure-flash-the-firmware)
before these checks. A key that ZMK Studio changed ignores this keymap, and its
check fails.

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

#### How to go back to the old rules

Two tags of this repository mark the rules before issue
timmattison/keyboards#35. A tag keeps the rules in git, not a firmware file.
This repository keeps no firmware, and GitHub keeps each build for 90 days
only.

| Tag | Commit | Rules |
| --- | --- | --- |
| `hrm-original` | `f0b6568` | One `hm` node for all eight keys: `tap-preferred`, `global-quick-tap` with `quick-tap-ms = <180>`, and no trigger positions. ZMK came from `main` of `zmkfirmware/zmk`, with no pin. |
| `hrm-before-split` | `c441b27` | `hml` and `hmr` for all eight keys: `balanced`, the trigger lists of each hand, `hold-trigger-on-release`, and no idle rule. ZMK came from the fork, pinned at `timmattison/zmk@a3df7cd`. [The fork of ZMK](#the-fork-of-zmk) tells how the pin works. |

Do not flash a new build of `hrm-original`. That commit names ZMK `main` with
no pin, so a build today takes a different ZMK, and the build can fail. Put
the old values into the current `config/homerow-mods.dtsi` instead. The
procedure below gives the steps.

**Keep the firmware that runs now.** Do this before each flash that changes
the rules:

1. Do steps 4 and 5 of
   [Procedure: flash the firmware](#procedure-flash-the-firmware) for the
   left half.
2. Copy `CURRENT.UF2` from the `NICENANO` drive to a folder outside the
   repository, for example `~/keyboard-firmware/corne/2026-11-19-left.uf2`.
   The bootloader makes this file from the flash, so it holds the firmware
   that runs now.
3. Disconnect the half. Do steps 1 and 2 again for the right half.

To restore that firmware, copy the file of a half to the `NICENANO` drive of
the same half. Nobody tested a restore from `CURRENT.UF2` on this keyboard
yet. Issue timmattison/keyboards#27 gives how the bootloader makes the file.

**Go back to the old rules.**

1. Make a worktree from `master`.
2. Change `config/homerow-mods.dtsi`. Keep the four nodes, the keymap, and the
   ZMK pin.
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

   `git show hrm-before-split:config/homerow-mods.dtsi` and
   `git show hrm-original:config/corne.keymap` show the old nodes.
3. Change the `tests/hrm-*` cases. They hold the current rules, so some of
   them fail. Each case that fails names a behavior that comes back.
4. Make the same change on the wireless Sofle and on the wired Sofle, as
   `CLAUDE.md` of timmattison/keyboards says.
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
   as `vial/<ISO date>-wired.vil` of timmattison/keyboards. Commit the export,
   and push it. The parity check reads the newest dated export, not the
   keyboard. Thus the check sees a Vial change only after an export.
6. Run the parity check on the worktrees, in timmattison/keyboards. It must
   exit 0. `./check-parity.sh` reads the main checkouts, which still hold the
   rules of `master`.

   ```sh
   ./scripts/keymap-parity.ts --check --root ~/code/keyboards \
     --keymap <the worktree of zmk-config-corne>/config/corne.keymap \
     --sofle-keymap <the worktree of zmk-config-sofle>/config/sofle.keymap
   ```

7. Open a PR from the branch of the worktree, and merge it into `master`.
   `./scripts/get-firmware.ts` downloads a build of `master` only, so a build
   of the branch never gets to the keyboard.
8. When the build of the merge is green, pull `master` in the main checkout.
   Then do steps 2 thru 7 of
   [Procedure: flash the firmware](#procedure-flash-the-firmware) in the main
   checkout. A change of `config/homerow-mods.dtsi` alone needs no flash of
   the right half.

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

## The wired Sofle sets this keymap

`~/code/keyboards/vial/2026-08-14-wired.vil` is the Vial export of my wired
Sofle. The name carries the date of the export. On 2026-08-17 I made this
keymap match that file at every key position the two keyboards share.

The Sofle holds 58 keys and 2 encoders. The Corne holds 42 keys. So 126
positions are shared, which is 42 positions on each of 3 layers. Sofle layer 0
maps onto `DEF`, layer 2 maps onto `NAV`, and layer 3 maps onto `SYM`.

I took the keymap only. I did not take the timing. Only the `layout` block of
the `.vil` file is the keymap:

- The `settings` block holds the QMK timing values.
- The `tap_dance` block holds 8 entries that repeat the home row mods at 150 ms.
  No Sofle layer binds one of them.
- The `combo`, `key_override`, `alt_repeat_key`, and `macro` blocks are empty.

The ZMK timing lives in `config/homerow-mods.dtsi` and in `corne.conf`. After
timmattison/keyboards#19, `scripts/keymap-parity.ts` in timmattison/keyboards
compares the rules of the home row mods with the `settings` block of the
export: Permissive Hold, Hold On Other Key Press, Retro Tapping, Chordal Hold,
and Flow Tap. It compares no millisecond
value, because QMK and ZMK count the times in different ways. Until the Vial
steps of timmattison/keyboards#19, settings 22 and 26 of the export are off.
Thus that check gives exit 1 with 12 differences: 6 against this keymap and 6
against `zmk-config-sofle`.

### What this keymap keeps that the Sofle does not have

The Sofle holds `KC_TRNS` at 21 shared positions where this keymap holds a real
key. I kept all 21. Two of them carry the only route to a layer:

| Position | Binding | Reason |
| --- | --- | --- |
| `NAV`, right inner thumb | `&mo 3` | The only route to `ADJ` and the Bluetooth keys |
| `SYM`, left inner thumb | `&mo 4` | The only route to `EXTRA` |

The other 19 are the `SYM` layer content that the Sofle leaves empty: the
shifted number row, the left hand arrows, `LSFT`, `` ` ``, `~`, `\`, and `|`.

CAUTION: A LITERAL COPY OF THE SOFLE KEYMAP ERASES `&mo 3` AND `&mo 4`.
THAT LEAVES NO KEY THAT REACHES THE BLUETOOTH PROFILE KEYS.

### What the Sofle holds and this Corne cannot

| Sofle item | Result |
| --- | --- |
| The number row on layer 0 | The `NAV` top row already holds `1` thru `0` |
| `F1` thru `F11` on layer 2 | `ADJ` already holds `F1` thru `F12` |
| `KC_BTN1` and `KC_BTN2` | No home. `EXTRA` has mouse move and scroll, no click |
| The outer thumbs, 4 modifier keys | No home. The home row mods give all 4 |
| The encoder volume keys | No home |
| The encoder wheel keys | `EXTRA` already holds `&msc SCRL_UP` and `&msc SCRL_DOWN` |
| The trackpad | No home |
| Layer 1, a Colemak-DH alphabet | Dead on the Sofle. No Sofle key binds it |

The Sofle uses the keypad codes `KC_KP_MINUS`, `KC_KP_PLUS`, and `KC_KP_EQUAL`
on its symbol layer. This keymap uses `&kp MINUS`, `&kp PLUS`, and `&kp EQUAL`.
The characters are the same. An application that reads the keypad keys apart
from the main row sees a difference.

## Procedure: change the keymap with ZMK Studio

1. Open `zmk.studio`.
2. Connect the **left** half to the computer with a USB cable.
3. Select USB.
4. Select `CorneWireless` from the list of devices.
5. Hold `NAV`, then hold the right inner thumb key, to reach the `ADJ` layer.
6. Press the `G` position key to unlock the keyboard.

CAUTION: ZMK STUDIO WRITES THE KEYMAP TO THE KEYBOARD, NOT TO THIS REPOSITORY.
A FLASH OF `corne_left.uf2` OR `corne_right.uf2` KEEPS EVERY STUDIO CHANGE.
A KEY THAT STUDIO CHANGED IGNORES `config/corne.keymap` UNTIL YOU DO
"RESTORE STOCK SETTINGS" IN ZMK STUDIO. A FLASH OF `settings_reset` ERASES
EVERY STUDIO CHANGE.

To keep a change, edit `config/corne.keymap` and commit it. Then do
[Procedure: flash the firmware](#procedure-flash-the-firmware), step 7 included.

## Procedure: flash the firmware

1. Push the change to GitHub. The Actions workflow builds the `.uf2` files.
2. Run `./scripts/get-firmware.ts`. It writes the three files into
   `firmware/<date>-<short hash>/`, and it points `firmware/latest` at them.
3. Read the last line that the tool prints. It states whether this firmware
   holds the commit that the checkout stands on.
4. Press the `bootloader` key on the `ADJ` layer, or double-tap the reset button.
5. Wait for the `NICENANO` drive to appear.
6. Copy `firmware/latest/corne_left.uf2` to that drive.
7. If ZMK Studio ever saved a change to this keyboard, do steps 1 thru 6 of
   [Procedure: change the keymap with ZMK Studio](#procedure-change-the-keymap-with-zmk-studio).
   Then do the "Restore Stock Settings" action of ZMK Studio.
8. Do steps 4 and 5 for the right half.
9. Copy `firmware/latest/corne_right.uf2` to that drive.

If the change touches `config/corne.keymap` or `config/homerow-mods.dtsi`
alone, steps 1 thru 7 are sufficient. The left half is the central half, and
ZMK processes the keymap on the central half. A change to `corne.conf` needs
both halves.

"Restore Stock Settings" erases only the keymap changes of ZMK Studio. The
Bluetooth profiles stay.

CAUTION: FLASH `corne_left.uf2` TO THE LEFT HALF ONLY.
THE WRONG HALF MIRRORS ONE SIDE OF THE KEYBOARD.

CAUTION: FLASH `settings_reset` TO BOTH HALVES BEFORE YOU DEBUG A PAIRING FAULT.
`settings_reset` ERASES EVERY SAVED BLUETOOTH PROFILE AND EVERY STUDIO CHANGE.
TO KEEP A STUDIO CHANGE, PUT IT IN `config/corne.keymap` FIRST.

## Traps that the keymap file held

The file held three traps. I removed all three. Read this section before you
put any of them back.

- **The ASCII art was stale, and now it is correct.** The old art above `DEF`,
  `NAV`, and `SYM` came from the upstream default keymap. It did not match the
  bindings under it. Every layer now carries art that states its real bindings.
  `ADJ` and `EXTRA` had no art at all. They have art now.
- **A misspelled property did nothing.** The `hm` behavior held
  `quick_tap_ms = <0>` next to `quick-tap-ms = <180>`. Devicetree property
  names are literal, so the name with underscores was an unknown property, and
  Zephyr ignored it. The effective value was always 180 ms. I removed the dead
  line, and the timing did not change.
- **Four behaviors were dead, and I deleted them.** `para` (a tap dance for
  parentheses), `caps` (caps word), `paraless`, and `paragreat` (two mod
  morphs) sat in the `behaviors` block. No layer bound any of them. Commit
  `05b389d` in the history restores them if I want one later.
- **The empty `combos` node is gone.** I define no combos.

## The tool that keeps the art true

`scripts/keymap-art.ts` derives the art from the bindings. Do not edit the art
by hand. Edit a binding, then run the tool.

| Command | Result |
| --- | --- |
| `./scripts/keymap-art.ts --check` | Exit 1 if any layer's art is stale |
| `./scripts/keymap-art.ts --write` | Rewrite the art from the bindings |
| `./scripts/keymap-art.ts --print` | Print the art, change nothing |
| `./scripts/keymap-art.ts --self-test` | Run the tests for the tool itself |

CAUTION: EDIT A BINDING AND THE ART ABOVE IT GOES STALE.
RUN `--write` IN THE SAME COMMIT, OR THE FILE LIES ABOUT ITSELF.

`--write` never touches a binding. It replaces only the comment block between
`display-name` and `bindings`.

Two facts the tool depends on:

- Every layer holds 42 bindings. That is 3 rows of 12, then 6 thumb keys.
  The tool refuses to render a layer with any other count.
- The art uses `▽` for `&trans`, and `MO <layer>` for a momentary layer key.

I proved that `--check` can fail. I corrupted a cell, changed a binding,
deleted a line, moved the art sideways, and removed the block. `--check`
caught all five. A guard that cannot fail is worth nothing.

### GitHub Actions runs the check

The `keymap-art` job in `.github/workflows/build.yml` runs `--self-test` and
then `--check` on every push. Stale art turns the build red.

The `build` job does not wait for the `keymap-art` job. The art is a comment,
so stale art must never stop me from getting firmware. A red art check and a
good `.uf2` file can happen together, and that is correct.

## The tool that keeps the prose plain

I write the prose in this repository in ASD-STE100 Simplified Technical
English. Rule 3.4 of that standard approves three modal verbs: `can`, `will`,
and `must`. `scripts/ste-check.ts` reads every file that git tracks and reports
each unapproved modal, with its line and its column.

| Word | Write this instead |
| --- | --- |
| `should` | `must`, or a plain instruction |
| `may` | `can`, for permission and for ability |
| `might` | `can`, or state the condition |
| `would` | `will`, or write the sentence in the present tense |
| `shall` | `must` |

| Command | Result |
| --- | --- |
| `./scripts/ste-check.ts --check` | Exit 1 if a tracked file holds one of the five |
| `./scripts/ste-check.ts --list` | Print every hit, exit 0 |
| `./scripts/ste-check.ts --self-test` | Run the tests for the tool itself |

A contraction fires too. `wouldn't`, `shouldn't`, and `shan't` each hold an
unapproved modal, and rule 4.2 bans every contraction.

The tool skips quoted technical text, because the standard does not cover it. A
fenced code block and a backtick span are both quoted text, so a keycode name
and a command in this file stay silent. The tool blanks each quoted span in
place, so every reported column still points at the right character.

`README.md` is out of scope. It came from KeyboardHoarders, as line 3 of this
file says. The standard covers my prose, not the prose of another author. The
tool also steps over bytes that are not text, and over an empty file such as
`boards/shields/.gitkeep`.

The tool tests the closed list of five words and nothing else. It makes no
judgement about voice, about sentence length, or about the other rules of the
standard. A text matcher cannot judge those honestly, and a guard that guesses
is worse than no guard at all.

The file list comes from `git ls-files`. A hardcoded list of directories goes
blind to a new directory, and a blind guard prints the same word as a clean
one. The tool stops with an error, and never with a clean report, if the file
list comes out empty or if a listed file does not open.

### GitHub Actions runs this check too

The `ste` job in `.github/workflows/build.yml` runs `--self-test` and then
`--check` on every push. The order matters: a broken tool and a real violation
fail in the same way, so the tool proves itself first.

The `build` job does not wait for the `ste` job either. Prose is not firmware.

## The tool that keeps the commit hashes true

The table at the end of this file cites a commit for each decision. One row of
the traps section tells me to follow a commit to get four deleted behaviors
back. That row is a recovery instruction, and an instruction that names nothing
helps nobody.

A squash merge gives the merged work a new hash. A citation that I write on a
branch then names a commit that `master` never holds. That happened twice in
one day. Both times the file kept its confident tone, and both times the hash
reached nothing.

`scripts/hash-check.ts` reads every tracked Markdown file, finds each hash in a
backtick span, and asks git three questions about it:

| Question | A bad answer means |
| --- | --- |
| Does an object of that name exist? | `unknown`. I mistyped it, or a rebase dropped it. |
| Does one object of that name exist? | `ambiguous`. The prefix is too short. |
| Is the object a commit? | `not a commit`. I cited a tree or a blob. |
| Does HEAD reach the commit? | `unreachable`. A squash or a rebase replaced it. |

Git gives every answer. The pattern finds the candidates only, because a hash
in prose is a lexical thing, and the verdict is a fact about the repository.

| Command | Result |
| --- | --- |
| `./scripts/hash-check.ts --check` | Exit 1 if a citation reaches nothing |
| `./scripts/hash-check.ts --list` | Print every citation and its verdict, exit 0 |
| `./scripts/hash-check.ts --self-test` | Run the tests for the tool itself |

The exit code separates a rotten citation from a broken tool. Exit 1 is prose to
fix. Exit 2 is the tool, a shallow checkout, or a file that the tool cannot read.

I proved that `--check` can fail. It found the rotten citation in this file
before I fixed it, without a fixture and without a hint. The tests also walk all
four bad answers and confirm that each one keeps its own name, because a guard
that fails with the wrong reason sends a reader to the wrong fix.

CAUTION: THE TOOL READS TRACKED MARKDOWN ONLY, AND IT ASKS GIT ABOUT THIS
REPOSITORY. A HASH IN `~/code/keyboards` THAT NAMES A COMMIT HERE GETS NO CHECK.

### GitHub Actions runs this check too, and it needs the whole history

The `hashes` job in `.github/workflows/build.yml` runs `--self-test` and then
`--check` on every push.

That job sets `fetch-depth: 0` on `actions/checkout`. The default clones one
commit, and git then answers "no object of that name" for every hash in the
table. The tool refuses a shallow checkout for that reason. A guard that cannot
see the history reports a clean repository for the wrong reason, and this one
stops instead.

The `build` job does not wait for the `hashes` job. A rotten hash is prose.

## The tool that gets the firmware

`scripts/get-firmware.ts` downloads the newest green firmware of the default
branch into a directory that names the build.

| Command | Result |
| --- | --- |
| `./scripts/get-firmware.ts` | Get the firmware into `firmware/<date>-<short hash>/` |
| `./scripts/get-firmware.ts --self-test` | Run the tests for the tool itself |

The directory name carries the day of the build and 7 characters of the commit
hash, so two builds never take one name. `firmware/latest` points at the newest
download. `MANIFEST.md` in each directory holds the whole hash, the commit
subject, the run, the SHA-256 of each file, and the ZMK name that each short
name came from. Thus no `.uf2` file here is a firmware of unknown age.

Git tracks none of it. `.gitignore` keeps `firmware/` out.

`firmware/latest` is a link, and the tool replaces a link alone. A directory of
that name stops the run, because a firmware directory that a person built by
hand is a thing to keep.

The tool renames the three files, because ZMK writes a board name and two
spaces into each one, and the three differ by one word in the middle:

| The tool writes | ZMK wrote |
| --- | --- |
| `corne_left.uf2` | `corne_left nice_view_adapter nice_view-nice_nano@2.0.0__zmk-zmk.uf2` |
| `corne_right.uf2` | `corne_right nice_view_adapter nice_view-nice_nano@2.0.0__zmk-zmk.uf2` |
| `settings_reset.uf2` | `settings_reset-nice_nano@2.0.0__zmk-zmk.uf2` |

CAUTION: A FILE THAT THE TOOL CANNOT PLACE STOPS THE RUN.
A RENAME THAT GUESSES IS HOW THE WRONG HALF GETS FLASHED.

**The conclusion of the run is not the test.** The tool reads the `build /`
jobs of each run, and it reads them alone. A red `keymap-art`, `ste`,
`hashes`, `firmware`, or `zmk-tests` job turns the whole run red, but the build
jobs alone decide whether the run gave firmware. This is the rule that keeps
the `build` job free of the other checks.

**The tool names every newer run that gave it nothing.** A push whose build
still runs is the common case, and the tool takes the firmware below it. Two
lines catch that: a warning for each newer run, and the last line.

Each warning names its own reason, and a build in flight never reads as a red
one. A newer run whose build still runs reads `build still runs`, and a newer
run whose build failed reads `build not green`. One reason for both sends a
person to open the log of a red build that does not exist.

The last line reads the local `HEAD` and the working tree:

| The line says | It means |
| --- | --- |
| `HEAD is this commit, and the working tree is clean` | The firmware holds what you read |
| `HEAD is this commit, but the working tree holds changes...` | An edit of yours is not in this firmware |
| `HEAD is <hash>, which is not this firmware` | The firmware carries another commit |
| `..., and the working tree holds changes as well` | Both faults together |

### GitHub Actions runs the tests of this tool

The `firmware` job in `.github/workflows/build.yml` runs `--self-test`. That job
runs no download. A download needs the API, a token, and a disk, and none of the
three belongs in a check of a push.

## The tests that run the real ZMK

`scripts/zmk-test.ts` runs the key timing tests in `tests/`. Each test is a ZMK
test case: a keymap with key presses at fixed times, and the key events that
must come out. ZMK builds each case for its `native_sim` test board and runs
the result as a program.

Each `tests/hrm-*` case includes `tests/hrm-keymap.dtsi`. That file holds the DEF
and NAV layers of `config/corne.keymap`. It includes
`config/homerow-mods.dtsi`, so the tests run the timing that the firmware uses,
not a copy. It also sets the mock matrix to 1 row of 42 columns, so the column
of each mock event is a Corne key position, and a trigger position means the
same key as on the keyboard. The snapshots hold the key codes that go to the
computer, and nothing else.

The cases are the `tests/hrm-*` cases of `zmk-config-sofle`, file for file.
Only `tests/hrm-keymap.dtsi` differs, because it holds the positions. Keep the
cases of the two repositories the same.

| Case | What it proves |
| --- | --- |
| `hrm-shift-over-a-tap` | `F` held over a tap of `/` gives `?`, also when `F` is down for less than the tapping term |
| `hrm-shift-soon-after-a-letter` | "why?" types "why?", not "whyf/", when `F` comes 80 ms after the `y` |
| `hrm-right-shift-soon-after-a-letter` | The same rule on `J` |
| `hrm-chord-soon-after-a-letter` | `L`+`;` 80 ms after a letter gives Control+Alt, not "l;" |
| `hrm-same-hand-stays-letters` | `F` held over a tap of `E`, on the same hand, gives "fe" |
| `hrm-right-same-hand-stays-letters` | `J` held over a tap of `/`, on the same hand, gives "j/" |
| `hrm-right-gui-same-hand-stays-letters` | `K` held for 300 ms over a tap of `/`, on the same hand, gives "k/", not GUI+`/` |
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

On the commit before the fix of timmattison/keyboards#10 and #11, the first
four cases, `hrm-thumb-gives-the-mod`, and both two-mod cases failed.
`hrm-same-hand-stays-letters`, `hrm-right-same-hand-stays-letters`,
`hrm-roll-stays-letters`, and `hrm-tap-again-to-repeat` are guards, and they
passed on both sides of that fix. The five rollover cases failed on ZMK `main`,
before the [fork of ZMK](#the-fork-of-zmk). `hrm-right-thumb-gives-the-mod`
passed at once. Before the split, `J` was on `hmr`, and a mutation that
removed the thumbs from the trigger list of `hmr` made it fail. The split
moved `J` to `hsr`, so the case now guards the thumbs of `hsr`.
`hrm-right-gui-thumb-gives-the-mod` guards the thumbs of `hmr`.
The case `hrm-same-hand-arrow-types-the-letter` came after the fix. It pins a
cost, not a rule.

On 2026-11-17, Control, Alt, and GUI went back to `tap-preferred`
(issue timmattison/keyboards#35). The cases `hrm-alt-over-a-fast-tap-stays-letters` and
`hrm-alt-over-a-fast-thumb-stays-letters` failed on the `balanced` flavor of
`hml`: "sm" gave Alt+M. A mutation that gave `hmr` the `balanced` flavor made
`hrm-right-gui-over-a-fast-tap-stays-letters` fail with GUI+E.
`hrm-alt-held-over-a-tap` is a guard: it passes on both flavors.
`hrm-thumb-gives-the-mod` and both two-mod cases now hold the key past the
tapping term, so they pass on both flavors.

| Command | Result |
| --- | --- |
| `./scripts/zmk-test.ts` | Run every test case in Docker |
| `./scripts/zmk-test.ts --list` | Print the test cases, run nothing |
| `./scripts/zmk-test.ts --self-test` | Run the tests for the tool itself |

Exit 0 means that every case passed. Exit 1 means that a case failed, and the
diff of each failed case stands above the summary. Exit 2 means that the tool
could not answer.

### What a run needs

A run needs Docker. On this Mac, start Colima first with `colima start`.

The tool runs `run-test.sh` of ZMK in `zmkfirmware/zmk-build-arm:stable`, the
image that builds the firmware. It asks the Docker server for its processor,
and it runs the image of that processor. The ZMK test board builds a 64-bit
program for the processor that runs the build, so no case runs through
emulation. This Mac builds for arm64, and GitHub Actions builds for amd64. Both
build the same ZMK code from the same image tag.

Do not run the amd64 image on this Mac. Docker runs it through qemu, and gcc
crashed there with a segmentation fault in 2 of 3 cases.

The tool sends `config/` and `tests/` to the container through standard input,
not through a mount. A mount depends on the directories that Docker shares, and
a directory that Docker does not share mounts as an empty directory with no
error.

The Docker volume `zmk-config-corne-west` keeps the west workspace between
runs. Each run does a `west update`, so the cases run on the commit that
`config/west.yml` pins. The first run downloads
Zephyr and its modules, which takes some minutes.

If the volume goes bad, for example after a stopped `west update`, remove it
with `docker volume rm zmk-config-corne-west`. The next run makes it again.

### How to add a test

1. Make a directory `tests/hrm-<name>/`, in this repository and in
   `zmk-config-sofle`.
2. Copy `native_sim.keymap`, `events.patterns`, and `keycode_events.snapshot`
   from a case that exists.
3. Change the key presses in `native_sim.keymap`. Name each key with a `POS_`
   macro of `tests/hrm-keymap.dtsi`, so the case runs on both keyboards.
4. Write `keycode_events.snapshot` by hand, from the rule that the test proves.

CAUTION: DO NOT MAKE A SNAPSHOT FROM THE OUTPUT OF A RUN.
A SNAPSHOT FROM A RUN RECORDS THE FAULT AS THE CORRECT ANSWER.

### What the tool refuses

The tool stops with exit 2, and never with a clean report, in each of these
cases:

| Case | Reason |
| --- | --- |
| `tests/` holds no case | A run that finds nothing proves nothing |
| A case lacks one of its three files | `run-test.sh` reads all three |
| A case holds a file named `pending` | `run-test.sh` reports a failed pending case as a pass |
| A case holds another case | `run-test.sh` runs both under one verdict |
| A path holds a character outside letters, digits, `.`, `_`, `/`, and `-` | The container script quotes no other character |
| The Docker server is not `linux/amd64` or `linux/arm64` | The image has no other platform, and emulation crashed |
| A case has no verdict line | The run stopped before that case |

### GitHub Actions runs the tests too

The `zmk-tests` job in `.github/workflows/build.yml` runs `--self-test` and then
every case, on every push. The `build` job does not wait for it. A red
`zmk-tests` job is a real fault, but a new commit of the Zephyr branch that ZMK
names can also turn it red. A firmware to try by hand is worth more than no
firmware.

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
| `7a5cf04` | Match the wired Sofle keymap at every shared key position |
| `1f1cdb3` | Give each home row key the `balanced` flavor and no idle rule, so that "what?" and a fast "!" give Shift (issues timmattison/keyboards#10 and #11) |
| issue timmattison/keyboards#35 | Give Control, Alt, and GUI the `tap-preferred` flavor again, and move Shift to `hsl` and `hsr` with `balanced`, because a fast "smile" typed Alt+M on the wireless Sofle |

## Related repositories

`~/code/keyboards` also holds `qmk_firmware` and `vial-qmk`. Neither one holds a
keymap of mine for the Corne. `qmk_firmware` has only the `default` crkbd
keymap. `vial-qmk` has the `vial` and `vial5col` crkbd keymaps that Vial ships.
The wireless Corne uses this ZMK repository only.
