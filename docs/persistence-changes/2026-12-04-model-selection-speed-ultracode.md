---
description: "Records a persistence type transition and its compatibility acknowledgement."
kind: persistence-change
---

# 2026-12-04-model-selection-speed-ultracode

English | [中文](2026-12-04-model-selection-speed-ultracode.zh.md)

## Summary

The Session model selection and every recorded request header gain two optional fields: `speed` (`"fast"` or absent) and `ultracode` (boolean). A session that selects neither records byte-identical events to before.

## Table of Contents

- [Declaration](#declaration)
- [Compatibility](#compatibility)
- [Verification](#verification)
- [Dev Note](#dev-note)

<a id="declaration"></a>
## Declaration

```yaml persistence-change
schemaVersion: 1
id: 2026-12-04-model-selection-speed-ultracode
baseline: false
changes:
  - root: "event:model/selection"
    previous: "2026-09-11-initial"
    after: "d966e9ca4658e6fa558ff26f7a08b087c6a2e64a32a7b5070590381faae7e7a0"
    decision: same-version
  - root: "event:request/header"
    previous: "2026-09-16-session-format-v4"
    after: "4fdd25a3d4360bdcc449c7de4e99b63a302e8b1e98e35a84ea9f1a149a91b116"
    decision: same-version
```

<a id="compatibility"></a>
## Compatibility

Same version. Both fields are optional, so an older reader parses every record unchanged and ignores them; an older session reads back with both absent, which means standard speed and Ultracode off. Nothing is defaulted, clamped, or migrated on read.

<a id="verification"></a>
## Verification

`pnpm run verify-persistence-changes` and `pnpm run verify-persistence-formats` pass, and the model-selection tests in `packages/core/agent` round-trip selections with and without both fields.

<a id="dev-note"></a>
## Dev Note

None.
