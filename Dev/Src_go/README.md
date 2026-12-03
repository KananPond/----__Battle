# Dev/Src_go · 火力战引擎（开发中）

Go 工程，`Battle/` 冻结版的全部代码来源。当前只有 M0 骨架：`internal/` 七个包只有 package 声明与 TODO，`cmd/arena` 打印 TODO。

> 规则见 [../Docs/RULES.md](../Docs/RULES.md)（v0.2 草案）· 设计见 [../Docs/DESIGN.md](../Docs/DESIGN.md) · 计划见 [../PLAN.md](../PLAN.md)

## 目录

| 路径 | 内容 | 状态 |
|---|---|---|
| `cmd/arena/` | 命令行入口：build / check / plan / run / rate | 桩 |
| `internal/sim/` | 确定性模拟核心（六角地图、WEGO 四相位、战斗、压制、LOS、侦察、C2） | 桩 |
| `internal/protocol/` | 引擎 ↔ bot 的 stdin/stdout JSON 协议 | 桩 |
| `internal/judge/` | 跑 bot 进程、协议校验、超时、确定性复核 | 桩 |
| `internal/orbat/` | 编制解析与校验（预算、上限、强制要素、混编惩罚） | 桩 |
| `internal/data/` | 真实装备数据（分级 + 置信度 + 出处） | 桩 |
| `internal/rating/` | Glicko-2 天梯评分 | 桩 |
| `internal/replay/` | 回放记录与重放 | 桩 |
| `workspace/` | 选手包（规则链接、模板 bot、5 张调试图、交卷目录） | 骨架 |
| `tournament/` | 赛程与配置 | 配置就绪 |

## 构建

```bash
cd Dev/Src_go
go build ./...
go run ./cmd/arena
```

module 名保持 `firefight`（见 `go.mod`），迁入 `Battle/` 时路径变化不影响包导入。

## 约定

- 地图不在这里手改：源文件在 [../Maps/](../Maps/)，正式副本由 `tools/atlas_index.py` 同步到 `Battle/Maps/`。
- 规则改动走 [../Docs/RULES.md](../Docs/RULES.md)，不在代码注释里另立一套。
- 本目录不进 `Battle/`，直到 M2/M3 验收通过、规则冻结。
