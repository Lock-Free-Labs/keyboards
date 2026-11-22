# Firmware 2026-10-10-54d3b06

GitHub Actions built this firmware. `scripts/get-firmware.ts` wrote this
file. Git tracks none of it.

| Fact | Value |
| --- | --- |
| Commit | `54d3b06858e4caecde5bd7283a9bdf8874f836c7` |
| Subject | feat(flash): flash each half with scripts/flash.ts, and record each flash in firmware/flash-log.md (#13) |
| Branch | `main` |
| Built | 2026-10-10T03:49:38Z |
| Run | https://github.com/timmattison/zmk-config-sofle/actions/runs/38021766309 |
| Run id | 38021766309 |
| Artifact | `firmware`, id 11658023632 |
| Repository | timmattison/zmk-config-sofle |
| The checkout at the download | HEAD is this commit, but the working tree holds changes that this firmware does not carry |

## Flash these files

CAUTION: BOTH HALVES OPEN A DRIVE WITH THE SAME NAME, `NICENANO`.
CONNECT ONE HALF AT A TIME. FLASH EACH FILE TO ITS OWN HALF ONLY.

CAUTION: DO NOT FLASH `settings_reset.uf2` FOR A FIRMWARE CHANGE.
IT ERASES THE PAIRING BETWEEN THE HALVES, AND EACH PAIRING WITH A COMPUTER.
AFTER THAT, YOU MUST FLASH BOTH HALVES AND PAIR EACH COMPUTER AGAIN.

| File | Flash it to | Bytes | SHA-256 |
| --- | --- | --- | --- |
| `sofle_left.uf2` | The left half, only for a change that acts on the left half | 386048 | `db5460b1392185a007edcc1f81cd63a64055d3f76475c49ac78e45cfe63e18b0` |
| `sofle_right.uf2` | The right half | 567808 | `6b33a3731d782690eb85f313baad6c95b2e847e1de0095733ca7abf879848cb9` |
| `settings_reset.uf2` | Nothing, for a firmware change. It erases every pairing. | 105472 | `0dd6be82134d011c8ee58794940f87e03b4eaf8e859ab336ef123bca190eef3a` |

## The names that ZMK wrote

| File | The name inside the artifact |
| --- | --- |
| `sofle_left.uf2` | `sofle_left-nice_nano@2.0.0__zmk-zmk.uf2` |
| `sofle_right.uf2` | `sofle_right-nice_nano@2.0.0__zmk-zmk.uf2` |
| `settings_reset.uf2` | `settings_reset-nice_nano@2.0.0__zmk-zmk.uf2` |
