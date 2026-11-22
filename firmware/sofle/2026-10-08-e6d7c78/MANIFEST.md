# Firmware 2026-10-08-e6d7c78

GitHub Actions built this firmware. `scripts/get-firmware.ts` wrote this
file. Git tracks none of it.

| Fact | Value |
| --- | --- |
| Commit | `e6d7c78445e57e5531c3f930421e0049ed402612` |
| Subject | ci: move the tool-test job to the Node 24 versions of checkout and setup-node (#9) |
| Branch | `main` |
| Built | 2026-10-08T21:25:13Z |
| Run | https://github.com/timmattison/zmk-config-sofle/actions/runs/37846284018 |
| Run id | 37846284018 |
| Artifact | `firmware`, id 11580087371 |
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
| `sofle_left.uf2` | The left half, only for a change that acts on the left half | 386048 | `e2379d62f1a3e5d8da8d8ac2451281e371e16f7cbff9112abd998e8f898aa8e4` |
| `sofle_right.uf2` | The right half | 567296 | `2fe0fd334ae0d044c659f73f87fcf5065d518204e1771a09a0a0fd59bb7944ce` |
| `settings_reset.uf2` | Nothing, for a firmware change. It erases every pairing. | 105472 | `0dd6be82134d011c8ee58794940f87e03b4eaf8e859ab336ef123bca190eef3a` |

## The names that ZMK wrote

| File | The name inside the artifact |
| --- | --- |
| `sofle_left.uf2` | `sofle_left-nice_nano@2.0.0__zmk-zmk.uf2` |
| `sofle_right.uf2` | `sofle_right-nice_nano@2.0.0__zmk-zmk.uf2` |
| `settings_reset.uf2` | `settings_reset-nice_nano@2.0.0__zmk-zmk.uf2` |
