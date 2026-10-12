# The flash log of the wireless Sofle

`scripts/flash.ts` writes this file. Each row is one flash of one half. The
tool adds each row at the end of the table, and it never changes a row. The
last row of a half shows the firmware that the half runs now.

Run `./scripts/flash.ts --status` to see the last row of each half. The tool
writes a row with the source `tool` when it flashes the half. It writes a row
with the source `by hand` later, when a person runs `--already-flashed`.

| Time (UTC) | Half | Image | Firmware directory | Commit | SHA-256 | Source |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-10-09 | left | `sofle_left` | `2026-10-09-8b50040` | `8b50040aa00a0e1c7464482b67ef2607b2f70e53` | `db5460b1392185a007edcc1f81cd63a64055d3f76475c49ac78e45cfe63e18b0` | by hand |
| 2026-10-09 | right | `sofle_right` | `2026-10-09-8b50040` | `8b50040aa00a0e1c7464482b67ef2607b2f70e53` | `95ca3e1d44d85026b0597d7b789f382400ec27331c41cff93e6899f42aab393a` | by hand |
