# The flash log of the wireless Sofle

`scripts/flash.ts` writes this file. Each row is one flash of one half. The
tool adds each row at the end of the table, and it never changes a row. The
last row of a half records the firmware that the half runs now. A row is a
record, not a proof. To read the firmware from the half itself, run
`./scripts/flash.ts sofle left --identify` or `./scripts/flash.ts sofle right --identify`.

Run `./scripts/flash.ts sofle --status` to see the last row of each half. The
tool writes a row with the source `tool` when it flashes the half. It writes a
row with the source `by hand` later, when a person runs `--already-flashed`.

| Time (UTC) | Half | Image | Firmware directory | Commit | SHA-256 | Source |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-10-09 | left | `sofle_left` | `2026-10-09-8b50040` | `8b50040aa00a0e1c7464482b67ef2607b2f70e53` | `db5460b1392185a007edcc1f81cd63a64055d3f76475c49ac78e45cfe63e18b0` | by hand |
| 2026-10-09 | right | `sofle_right` | `2026-10-09-8b50040` | `8b50040aa00a0e1c7464482b67ef2607b2f70e53` | `95ca3e1d44d85026b0597d7b789f382400ec27331c41cff93e6899f42aab393a` | by hand |
| 2026-10-12T22:23:21Z | left | `sofle_left` | `2026-10-12-0e6bfa6` | `0e6bfa69bffd73eb72961ec74449107f1b8a294c` | `db5460b1392185a007edcc1f81cd63a64055d3f76475c49ac78e45cfe63e18b0` | tool |
| 2026-10-12T22:23:56Z | right | `sofle_right` | `2026-10-12-0e6bfa6` | `0e6bfa69bffd73eb72961ec74449107f1b8a294c` | `6b33a3731d782690eb85f313baad6c95b2e847e1de0095733ca7abf879848cb9` | tool |
| 2026-11-19T14:08:47Z | right | `sofle_right` | `2026-11-19-829a4e4` | `829a4e4702ab40c73687eee37d894acdf9405c3e` | `7c0e63790832120219baa6ec39c49697583ea91ed5e7156b11340131ec423b0b` | tool |
| 2026-11-19T14:11:52Z | left | `sofle_left` | `2026-11-19-829a4e4` | `829a4e4702ab40c73687eee37d894acdf9405c3e` | `db5460b1392185a007edcc1f81cd63a64055d3f76475c49ac78e45cfe63e18b0` | tool |
| 2026-11-22T15:24:31Z | left | `sofle_left` | `2026-11-19-829a4e4` | `829a4e4702ab40c73687eee37d894acdf9405c3e` | `db5460b1392185a007edcc1f81cd63a64055d3f76475c49ac78e45cfe63e18b0` | tool |
| 2026-11-22T15:24:52Z | right | `sofle_right` | `2026-11-19-829a4e4` | `829a4e4702ab40c73687eee37d894acdf9405c3e` | `7c0e63790832120219baa6ec39c49697583ea91ed5e7156b11340131ec423b0b` | tool |
| 2026-11-22T15:27:44Z | left | `sofle_left` | `2026-11-22-b17b378` | `b17b37890e7be6badca7affba7d0528ba6099b51` | `db5460b1392185a007edcc1f81cd63a64055d3f76475c49ac78e45cfe63e18b0` | tool |
| 2026-11-22T15:27:59Z | right | `sofle_right` | `2026-11-22-b17b378` | `b17b37890e7be6badca7affba7d0528ba6099b51` | `fd1a2ff2993dae9674c0853b953054ff2d88068493ab6fa6ba224736aaad657a` | tool |
| 2026-11-24T13:04:33Z | left | `sofle_left` | `2026-11-22-b17b378` | `b17b37890e7be6badca7affba7d0528ba6099b51` | `db5460b1392185a007edcc1f81cd63a64055d3f76475c49ac78e45cfe63e18b0` | tool |
| 2026-11-24T13:04:48Z | right | `sofle_right` | `2026-11-22-b17b378` | `b17b37890e7be6badca7affba7d0528ba6099b51` | `fd1a2ff2993dae9674c0853b953054ff2d88068493ab6fa6ba224736aaad657a` | tool |
| 2026-11-24T13:06:05Z | left | `sofle_left` | `2026-11-22-86c4dab` | `86c4dabf05bc0a3d92b777124536657d8e5f91e5` | `db5460b1392185a007edcc1f81cd63a64055d3f76475c49ac78e45cfe63e18b0` | tool |
| 2026-11-24T13:06:18Z | right | `sofle_right` | `2026-11-22-86c4dab` | `86c4dabf05bc0a3d92b777124536657d8e5f91e5` | `fd1a2ff2993dae9674c0853b953054ff2d88068493ab6fa6ba224736aaad657a` | tool |
| 2026-11-28T23:13:08Z | right | `settings_reset` | `2026-11-22-86c4dab` | `86c4dabf05bc0a3d92b777124536657d8e5f91e5` | `0dd6be82134d011c8ee58794940f87e03b4eaf8e859ab336ef123bca190eef3a` | tool |
| 2026-11-28T23:13:49Z | left | `sofle_left` | `2026-11-22-86c4dab` | `86c4dabf05bc0a3d92b777124536657d8e5f91e5` | `db5460b1392185a007edcc1f81cd63a64055d3f76475c49ac78e45cfe63e18b0` | tool |
| 2026-11-28T23:14:09Z | right | `sofle_right` | `2026-11-22-86c4dab` | `86c4dabf05bc0a3d92b777124536657d8e5f91e5` | `fd1a2ff2993dae9674c0853b953054ff2d88068493ab6fa6ba224736aaad657a` | tool |
| 2026-11-28T23:15:05Z | left | `settings_reset` | `2026-11-22-86c4dab` | `86c4dabf05bc0a3d92b777124536657d8e5f91e5` | `0dd6be82134d011c8ee58794940f87e03b4eaf8e859ab336ef123bca190eef3a` | tool |
| 2026-11-28T23:15:25Z | right | `settings_reset` | `2026-11-22-86c4dab` | `86c4dabf05bc0a3d92b777124536657d8e5f91e5` | `0dd6be82134d011c8ee58794940f87e03b4eaf8e859ab336ef123bca190eef3a` | tool |
| 2026-11-28T23:20:59Z | left | `sofle_left` | `2026-11-22-86c4dab` | `86c4dabf05bc0a3d92b777124536657d8e5f91e5` | `db5460b1392185a007edcc1f81cd63a64055d3f76475c49ac78e45cfe63e18b0` | tool |
| 2026-11-28T23:21:14Z | right | `sofle_right` | `2026-11-22-86c4dab` | `86c4dabf05bc0a3d92b777124536657d8e5f91e5` | `fd1a2ff2993dae9674c0853b953054ff2d88068493ab6fa6ba224736aaad657a` | tool |
| 2026-11-28T23:29:21Z | left | `sofle_left` | `2026-11-22-b17b378` | `b17b37890e7be6badca7affba7d0528ba6099b51` | `db5460b1392185a007edcc1f81cd63a64055d3f76475c49ac78e45cfe63e18b0` | tool |
| 2026-11-28T23:29:41Z | right | `sofle_right` | `2026-11-22-b17b378` | `b17b37890e7be6badca7affba7d0528ba6099b51` | `fd1a2ff2993dae9674c0853b953054ff2d88068493ab6fa6ba224736aaad657a` | tool |
| 2026-11-28T23:30:48Z | left | `sofle_left` | `2026-11-28-64cea94` | `64cea94ec2d3663f3351111d2abd7e6a427e8ffb` | `db5460b1392185a007edcc1f81cd63a64055d3f76475c49ac78e45cfe63e18b0` | tool |
| 2026-11-28T23:31:06Z | right | `sofle_right` | `2026-11-28-64cea94` | `64cea94ec2d3663f3351111d2abd7e6a427e8ffb` | `afcc668fa9736042d8f3e53e6d5d2458d32051198a163f597c830af6003013a6` | tool |
| 2026-11-29T15:35:08Z | left | `sofle_left` | `2026-11-29-88e0913` | `88e0913a10bfe3b263d24d55fef0d84dc6b508a6` | `db5460b1392185a007edcc1f81cd63a64055d3f76475c49ac78e45cfe63e18b0` | tool |
| 2026-11-29T15:35:21Z | right | `sofle_right` | `2026-11-29-88e0913` | `88e0913a10bfe3b263d24d55fef0d84dc6b508a6` | `afcc668fa9736042d8f3e53e6d5d2458d32051198a163f597c830af6003013a6` | tool |
