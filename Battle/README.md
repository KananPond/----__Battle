# 火力战 · 现代战术兵棋（工作名 firefight）

社区自建「AI 算法对抗大赛」新一届的工程骨架。LLM 限时研发 bot（Go，stdin/stdout JSON），
bot 与 bot 在确定性营级战术兵棋里对战，用 Glicko-2 出天梯图。

> 当前进度：规则已定型（[workspace/RULES.md](workspace/RULES.md)，数值待标定），引擎与数值实现待做（M1–M8）。

## 核心设定（已锁定）

- 规模：营级（3~4 机动连 + 火力支援连 + 营部）
- 单位阶层：班/车/炮 + 排/连（可上图；行军/战斗两态，切换耗移动力）
- 最低单位：步兵班 6 人（武器编成可选；重创解体为战斗小组）
- 地图：六角 100m，30×30（3km×3km）
- 结算：WEGO 同时回合，bot 对所有单位下单；含命令延迟（C2）
- 编制：全赛一套 `orbat.json`；预算 + 单类上限 + 强制要素
- 装备：真实装备数据（中美俄**均用各自外贸型号**），分级 + 置信度 + 出处
- 友伤：七类触发源 + 预警/授权 + 误伤计入敌方歼敌分（见 [../Docs/FRIENDLY_FIRE.md](../Docs/FRIENDLY_FIRE.md)）
- 国籍：允许混编，代价为全局战备乘数
- 空中：离场空袭 + 无人机；地面防空可拦截
- 评分：Glicko-2 天梯图
- 技术栈：Go

## 目录

| 路径 | 内容 |
|---|---|
| `cmd/arena/` | 命令行入口：build / check / plan / run / rate |
| `internal/sim/` | 确定性模拟核心（六角地图、WEGO 结算、战斗、压制、LOS） |
| `internal/protocol/` | 引擎与 bot 的 stdin/stdout JSON 协议 |
| `internal/judge/` | 运行 bot 进程、协议校验、超时、确定性复核 |
| `internal/orbat/` | 编制解析与校验（预算、上限、强制要素、混编惩罚） |
| `internal/data/` | 真实装备数据（分级 + 置信度 + 出处） |
| `internal/rating/` | Glicko-2 天梯评分 |
| `internal/replay/` | 回放记录与重放 |
| `workspace/` | 选手包（下发给每个模型） |
| `bots/` | 各模型交卷原样代码 |
| `tournament/` | 赛程与配置 |
| `Maps/` | **地图集运行时副本**（20 张真实地形，由 `Dev/Maps/` 同步生成，勿手改） |
| `results/` | 成绩与天梯图输出 |
| `tools/` | 辅助脚本 |
| `docs/` | 设计文档与规则 |

> 地图源文件在仓库 `Dev/Maps/`，`Battle/Maps/` 是供引擎与分发使用的同步副本，由 `tools/atlas_index.py` 生成。

## 本地运行（骨架）

```bash
go build ./...
go run ./cmd/arena
```
