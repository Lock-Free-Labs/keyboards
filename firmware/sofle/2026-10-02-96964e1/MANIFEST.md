# Firmware 2026-10-02-96964e1

GitHub Actions built this firmware. `scripts/get-firmware.ts` wrote this
file. Git tracks none of it.

| Fact | Value |
| --- | --- |
| Commit | `96964e18ef45ad86733b8f11fabfebb2b9544d3e` |
| Subject | fix(trackpad): turn off the one-finger swipe that opened Mission Control (#5) |
| Branch | `main` |
| Built | 2026-10-02T20:48:38Z |
| Run | https://github.com/timmattison/zmk-config-sofle/actions/runs/37062518737 |
| Run id | 37062518737 |
| Artifact | `firmware`, id 11250913039 |
| Repository | timmattison/zmk-config-sofle |
| The checkout at the download | HEAD is this commit, and the working tree is clean |

## Flash these files

CAUTION: BOTH HALVES OPEN A DRIVE WITH THE SAME NAME, `NICENANO`.
CONNECT ONE HALF AT A TIME, AND FLASH `sofle_left.uf2` TO THE LEFT HALF ONLY.

CAUTION: DO NOT FLASH `settings_reset.uf2` FOR A FIRMWARE CHANGE.
IT ERASES THE PAIRING BETWEEN THE HALVES, AND EACH PAIRING WITH A COMPUTER.
AFTER THAT, YOU MUST FLASH BOTH HALVES AND PAIR EACH COMPUTER AGAIN.

| File | Flash it to | Bytes | SHA-256 |
| --- | --- | --- | --- |
| `sofle_left.uf2` | The left half | 539136 | `0aead9c6b61247c3425f31728ce85ee4098952d1585a8a736e7b3f954201297a` |
| `sofle_right.uf2` | The right half, only for a change that acts on the right half | 417280 | `d966a453bc656e660aca67a582133d0c31382205d5be2e981b4b473b1a8cb05b` |
| `settings_reset.uf2` | Nothing, for a firmware change. It erases every pairing. | 105472 | `0dd6be82134d011c8ee58794940f87e03b4eaf8e859ab336ef123bca190eef3a` |

## The names that ZMK wrote

| File | The name inside the artifact |
| --- | --- |
| `sofle_left.uf2` | `sofle_left-nice_nano@2.0.0__zmk-zmk.uf2` |
| `sofle_right.uf2` | `sofle_right-nice_nano@2.0.0__zmk-zmk.uf2` |
| `settings_reset.uf2` | `settings_reset-nice_nano@2.0.0__zmk-zmk.uf2` |
