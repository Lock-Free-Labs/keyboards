# Firmware 2026-11-28-64cea94

GitHub Actions built this firmware. `scripts/get-firmware.ts` wrote this
file. Git tracks this directory, because the flash log names each
build that a half ran.

| Fact | Value |
| --- | --- |
| Commit | `64cea94ec2d3663f3351111d2abd7e6a427e8ffb` |
| Subject | chore(address-issues): addressed 2 findings — 2cc5d67..af233da |
| Branch | `issue-45` |
| Built | 2026-11-28T23:05:07Z |
| Run | https://github.com/Lock-Free-Labs/keyboards/actions/runs/46199654560 |
| Run id | 46199654560 |
| Artifact | `firmware`, id 15285067977 |
| Repository | Lock-Free-Labs/keyboards |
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
| `sofle_right.uf2` | The right half | 568320 | `afcc668fa9736042d8f3e53e6d5d2458d32051198a163f597c830af6003013a6` |
| `settings_reset.uf2` | Nothing, for a firmware change. It erases every pairing. | 105472 | `0dd6be82134d011c8ee58794940f87e03b4eaf8e859ab336ef123bca190eef3a` |

## The names that ZMK wrote

| File | The name inside the artifact |
| --- | --- |
| `sofle_left.uf2` | `sofle_left-nice_nano@2.0.0__zmk-zmk.uf2` |
| `sofle_right.uf2` | `sofle_right-nice_nano@2.0.0__zmk-zmk.uf2` |
| `settings_reset.uf2` | `settings_reset-nice_nano@2.0.0__zmk-zmk.uf2` |
