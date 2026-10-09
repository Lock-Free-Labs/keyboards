# Firmware 2026-10-09-8b50040

GitHub Actions built this firmware. `scripts/get-firmware.ts` wrote this
file. Git tracks none of it.

| Fact | Value |
| --- | --- |
| Commit | `8b50040aa00a0e1c7464482b67ef2607b2f70e53` |
| Subject | chore: full pre-commit checks after TDD sequence |
| Branch | `issue-20` |
| Built | 2026-10-09T14:08:57Z |
| Run | https://github.com/timmattison/zmk-config-sofle/actions/runs/37941628828 |
| Run id | 37941628828 |
| Artifact | `firmware`, id 11621269664 |
| Repository | timmattison/zmk-config-sofle |
| The checkout at the download | HEAD is this commit, and the working tree is clean |

## Flash these files

CAUTION: BOTH HALVES OPEN A DRIVE WITH THE SAME NAME, `NICENANO`.
CONNECT ONE HALF AT A TIME. FLASH EACH FILE TO ITS OWN HALF ONLY.

CAUTION: DO NOT FLASH `settings_reset.uf2` FOR A FIRMWARE CHANGE.
IT ERASES THE PAIRING BETWEEN THE HALVES, AND EACH PAIRING WITH A COMPUTER.
AFTER THAT, YOU MUST FLASH BOTH HALVES AND PAIR EACH COMPUTER AGAIN.

| File | Flash it to | Bytes | SHA-256 |
| --- | --- | --- | --- |
| `sofle_left.uf2` | The left half, only for a change that acts on the left half | 386048 | `db5460b1392185a007edcc1f81cd63a64055d3f76475c49ac78e45cfe63e18b0` |
| `sofle_right.uf2` | The right half | 566784 | `95ca3e1d44d85026b0597d7b789f382400ec27331c41cff93e6899f42aab393a` |
| `settings_reset.uf2` | Nothing, for a firmware change. It erases every pairing. | 105472 | `0dd6be82134d011c8ee58794940f87e03b4eaf8e859ab336ef123bca190eef3a` |

## The names that ZMK wrote

| File | The name inside the artifact |
| --- | --- |
| `sofle_left.uf2` | `sofle_left-nice_nano@2.0.0__zmk-zmk.uf2` |
| `sofle_right.uf2` | `sofle_right-nice_nano@2.0.0__zmk-zmk.uf2` |
| `settings_reset.uf2` | `settings_reset-nice_nano@2.0.0__zmk-zmk.uf2` |
