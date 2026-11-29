# The flash log of the wireless Corne

`scripts/flash.ts` writes this file. Each row is one flash of one half. The
tool adds each row at the end of the table, and it never changes a row. The
last row of a half records the firmware that the half runs now. A row is a
record, not a proof. To read the firmware from the half itself, run
`./scripts/flash.ts corne left --identify` or `./scripts/flash.ts corne right --identify`.

Run `./scripts/flash.ts corne --status` to see the last row of each half. The
tool writes a row with the source `tool` when it flashes the half. It writes a
row with the source `by hand` later, when a person runs `--already-flashed`.

| Time (UTC) | Half | Image | Firmware directory | Commit | SHA-256 | Source |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-11-19 | left | `corne_left` | `2026-11-19-a328685` | `a328685dbc98f5f21acb8b4318ac0d99e50a0033` | `6ee0cb4012f1393fdd633a395330a97b96c6b335d6b223a18988c0af48815997` | by hand |
| 2026-11-19 | right | `corne_right` | `2026-11-19-a328685` | `a328685dbc98f5f21acb8b4318ac0d99e50a0033` | `c1e21a82a79843ef9925fa66bf0ca8dc2c656aef943fcc7958e755fd849fcfd7` | by hand |
| 2026-11-20T01:31:02Z | left | `corne_left` | `2026-11-19-a328685` | `a328685dbc98f5f21acb8b4318ac0d99e50a0033` | `6ee0cb4012f1393fdd633a395330a97b96c6b335d6b223a18988c0af48815997` | tool |
| 2026-11-20T01:31:57Z | right | `corne_right` | `2026-11-19-a328685` | `a328685dbc98f5f21acb8b4318ac0d99e50a0033` | `c1e21a82a79843ef9925fa66bf0ca8dc2c656aef943fcc7958e755fd849fcfd7` | tool |
| 2026-11-23T01:30:50Z | right | `corne_right` | `2026-11-22-b17b378` | `b17b37890e7be6badca7affba7d0528ba6099b51` | `c1e21a82a79843ef9925fa66bf0ca8dc2c656aef943fcc7958e755fd849fcfd7` | tool |
| 2026-11-23T01:31:13Z | left | `corne_left` | `2026-11-22-b17b378` | `b17b37890e7be6badca7affba7d0528ba6099b51` | `6ee0cb4012f1393fdd633a395330a97b96c6b335d6b223a18988c0af48815997` | tool |
