# Firmware 2026-11-19-a328685

GitHub Actions built this firmware. `scripts/get-firmware.ts` wrote this
file. Git tracks none of it.

| Fact | Value |
| --- | --- |
| Commit | `a328685dbc98f5f21acb8b4318ac0d99e50a0033` |
| Subject | docs: give the way back to the old home row mods (#10) |
| Branch | `master` |
| Built | 2026-11-19T13:14:58Z |
| Run | https://github.com/timmattison/zmk-config-corne/actions/runs/44531051732 |
| Run id | 44531051732 |
| Artifact | `firmware`, id 14533636816 |
| Repository | timmattison/zmk-config-corne |
| The checkout at the download | HEAD is this commit, and the working tree is clean |

## Flash these files

CAUTION: FLASH THE LEFT FILE TO THE LEFT HALF ONLY.
THE WRONG HALF MIRRORS ONE SIDE OF THE KEYBOARD.

| File | Flash it to | Bytes | SHA-256 |
| --- | --- | --- | --- |
| `corne_left.uf2` | The left half | 862208 | `6ee0cb4012f1393fdd633a395330a97b96c6b335d6b223a18988c0af48815997` |
| `corne_right.uf2` | The right half | 644096 | `c1e21a82a79843ef9925fa66bf0ca8dc2c656aef943fcc7958e755fd849fcfd7` |
| `settings_reset.uf2` | Either half, to erase the Bluetooth profiles and every Studio change | 105472 | `0dd6be82134d011c8ee58794940f87e03b4eaf8e859ab336ef123bca190eef3a` |

## The names that ZMK wrote

| File | The name inside the artifact |
| --- | --- |
| `corne_left.uf2` | `corne_left nice_view_adapter nice_view-nice_nano@2.0.0__zmk-zmk.uf2` |
| `corne_right.uf2` | `corne_right nice_view_adapter nice_view-nice_nano@2.0.0__zmk-zmk.uf2` |
| `settings_reset.uf2` | `settings_reset-nice_nano@2.0.0__zmk-zmk.uf2` |
