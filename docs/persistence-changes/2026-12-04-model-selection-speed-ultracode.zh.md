---
description: "记录持久化类型更改及其兼容性确认。"
kind: persistence-change
---

# 2026-12-04-model-selection-speed-ultracode

[English](2026-12-04-model-selection-speed-ultracode.md) | 中文

## 概述

会话模型选择与每个已记录的请求头新增两个可选字段：`speed`（`"fast"` 或省略）与 `ultracode`（布尔值）。未选择二者的会话记录的事件与之前逐字节一致。

## 目录

- [声明](#declaration)
- [兼容性](#compatibility)
- [验证](#verification)
- [开发备注](#dev-note)

<a id="declaration"></a>
## 声明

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
## 兼容性

同版本。两个字段均为可选，因此旧读取器按原样解析每条记录并忽略它们；旧会话读回时两个字段都不存在，表示标准速度且 Ultracode 关闭。读取时不设默认值、不做钳制、不做迁移。

<a id="verification"></a>
## 验证

`pnpm run verify-persistence-changes` 与 `pnpm run verify-persistence-formats` 通过，且 `packages/core/agent` 的模型选择测试对带与不带这两个字段的选择均能往返。

<a id="dev-note"></a>
## 开发备注

无。
