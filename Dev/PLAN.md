# 初始实施计划（PLAN）

> 目标：从工程骨架推进到「可跑一局 → 可办一届比赛」。按里程碑推进，每步可独立验收。
> 设计与数值见 [Docs/DESIGN.md](Docs/DESIGN.md)、规则见 [Docs/RULES.md](Docs/RULES.md)、装备见 [Docs/EQUIPMENT.md](Docs/EQUIPMENT.md)、出处见 [Docs/SOURCES.md](Docs/SOURCES.md)。
> **下文所有代码路径（`internal/`、`cmd/`、`workspace/`）均相对 [Src_go/](Src_go/)。**

## M0 工程骨架（已完成）

- Go module、`cmd/arena`、`internal/*` 七包、`workspace/`、`Dev/`。
- 验收：`go build ./...` 通过。

## M1 接口与数据地基

- `internal/protocol`：`State` / `Orders` 结构 + JSON 编解码 + 版本号。
- `internal/data`：平台/班组/武器三层数据结构；**中美俄外贸型号总表**（见 [../Docs/EQUIPMENT.md](../Docs/EQUIPMENT.md)）；字段含分级、置信度、出处。
- 验收：能序列化一帧 `State` 与 `Orders`；数据表可加载、可校验。

## M2 模拟核心（单机可跑一局）

- `internal/sim`：六角地图与地形、LOS、侦察/点亮、单位/武器、直射+穿甲(朝向)、压制、士气/凝聚力、步兵班解体、机会射击、间瞄、空袭、防空、C2 延迟、**友伤**（七类触发源，见 [../Docs/FRIENDLY_FIRE.md](../Docs/FRIENDLY_FIRE.md)）。
- 固定步长 + 种子随机，保证确定性。
- 验收：同种子同输入 → 结果一致；一局能从开始跑到结束。

## M3 裁判与 bot 运行

- `internal/judge`：启动 bot 进程、stdin/stdout JSON、限时、超时/崩溃判罚、确定性复核。
- `workspace/bot`：可用的模板 bot。
- `cmd/arena check`：编译 + 跑一局。
- 验收：模板 bot 与基准 bot 能对打一局并出结果。

## M4 编制与平衡

- `internal/orbat`：`orbat.json` 解析/校验（预算、单类/单型号上限、强制要素、连排编组）。
- 混编惩罚：全局战备乘数 `M=(F−1)(1+βR)`、`K=max(K_floor,1−m·M)`。
- 基准 bot ×2（中等 / 强）。
- 验收：非法编制被拒；合法编制可入场；两档基准有区分度。

## M5 回放与可视化

- `internal/replay`：记录/重放。
- viewer：Ebitengine 或 web（SVG/HTML），逐回合播放。
- 验收：能回放任意一局并导出视频素材。

## M6 评分与天梯

- `internal/rating`：Glicko-2 更新；天梯图数据（排序、RD、可选 S/A/B/C 分档）。
- `cmd/arena rate`。
- 验收：一组对局结果 → 产出天梯图。

## M7 赛事与标定

- `tournament`：赛程生成、循环赛、换边、多地图。
- 标定：用基准 bot 自动对战标定数值/系数（β、m、K_floor、预算、上限、回合数）。
- 验收：跑完一届小规模循环赛并出榜。

## M8 选手包与首场试跑

- 打包 `workspace/`、prompt、开赛/收卷/评分脚本（参照 MOBA / WoD）。
- 首场：邀请 N 个模型限时试跑。
- 验收：真实模型交卷 → 循环赛 → 天梯图 → 回放/视频。

## 待标定清单

承接 DESIGN.md §13：系数、单类上限、预算点数、回合数与阶段划分、空袭/防空、地形比例、单位造价与可用量。

## 风险

- 严格同档下纯中国编成纸面偏弱，可能没人选中国（标定后视数据微调造价，不改原则）。
- 中国外贸数据置信度偏低，需持续补源。
- 营级全单位 WEGO 对 bot 负荷大：限时 90~120 分钟并给足算力。

## 建议顺序

`M1 → M2 → M3 → M4 → M5 → M6 → M7 → M8`；其中 M2 模拟核心与 M4 装备/编制数据可并行准备。
