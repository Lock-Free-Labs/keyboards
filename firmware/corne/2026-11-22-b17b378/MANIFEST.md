# Firmware 2026-11-22-b17b378

GitHub Actions built this firmware. `scripts/get-firmware.ts` wrote this
file. Git tracks this directory, because the flash log names each
build that a half ran.

| Fact | Value |
| --- | --- |
| Commit | `b17b37890e7be6badca7affba7d0528ba6099b51` |
| Subject | fix(trackpad): make the reset pin of the trackpad open drain (#50) |
| Branch | `main` |
| Built | 2026-11-22T15:18:05Z |
| Run | https://github.com/timmattison/keyboards/actions/runs/45037250458 |
| Run id | 45037250458 |
| Artifact | `firmware`, id 14759919655 |
| Repository | timmattison/keyboards |
| The checkout at the download | HEAD is 9d895d2, which is not this firmware, and the working tree holds changes as well |

## Flash these files

CAUTION: BOTH HALVES OPEN A DRIVE WITH THE SAME NAME, `NICENANO`.
CONNECT ONE HALF AT A TIME. FLASH EACH FILE TO ITS OWN HALF ONLY.

CAUTION: DO NOT FLASH `settings_reset.uf2` FOR A FIRMWARE CHANGE.
IT ERASES THE PAIRING BETWEEN THE HALVES, AND EACH PAIRING WITH A COMPUTER.
AFTER THAT, YOU MUST FLASH BOTH HALVES AND PAIR EACH COMPUTER AGAIN.

| File | Flash it to | Bytes | SHA-256 |
| --- | --- | --- | --- |
| `corne_left.uf2` | The left half | 862208 | `6ee0cb4012f1393fdd633a395330a97b96c6b335d6b223a18988c0af48815997` |
| `corne_right.uf2` | The right half | 644096 | `c1e21a82a79843ef9925fa66bf0ca8dc2c656aef943fcc7958e755fd849fcfd7` |
| `settings_reset.uf2` | Nothing, for a firmware change. It erases every pairing. | 105472 | `0dd6be82134d011c8ee58794940f87e03b4eaf8e859ab336ef123bca190eef3a` |

## The names that ZMK wrote

| File | The name inside the artifact |
| --- | --- |
| `corne_left.uf2` | `corne_left nice_view_adapter nice_view-nice_nano@2.0.0__zmk-zmk.uf2` |
| `corne_right.uf2` | `corne_right nice_view_adapter nice_view-nice_nano@2.0.0__zmk-zmk.uf2` |
| `settings_reset.uf2` | `settings_reset-nice_nano@2.0.0__zmk-zmk.uf2` |
