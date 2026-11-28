简体中文 | [English](README.en.md)

# 社区投稿__Battle · 火力战（firefight）

社区自建「AI 算法对抗大赛」的工程仓库：LLM 限时用 Go 研发 bot，bot 与 bot 在确定性营级战术兵棋中对战，赛后用 Glicko-2 出天梯图。

> 当前状态：**工程骨架（M0）**。目录、设计文档与实施计划已就绪，规则、数值与模拟引擎仍在实现中。

## 一句话说明

LLM 限时（建议 90~120 分钟）编写一个 Go 程序作为 bot，通过 stdin/stdout 逐行 JSON 与引擎通信，指挥一个现代营级战斗队在 3km×3km 六角战场上打 **WEGO 同时回合**的战术兵棋；bot 对 bot 交战，而不是让模型亲自下场。

## 核心设定（已锁定）

| 项 | 定稿 |
|---|---|
| 规模 | 营级：3~4 机动连 + 火力支援连 + 营部 |
| 单位阶层 | 班/车/炮（基层）+ 排/连（可上图；行军/战斗两态） |
| 最低单位 | 步兵班 6 人（武器编成可选；重创解体为战斗小组） |
| 地图 | 六角 100m，30×30（3km×3km） |
| 结算 | WEGO 同时回合，bot 对所有单位下单，含命令延迟（C2） |
| 编制 | 全赛一套 `orbat.json`；预算 + 单类上限 + 强制要素 |
| 装备 | 真实装备数据（中美俄**均用各自外贸型号**），分级 + 置信度 + 出处 |
| 友伤 | 七类触发源 + 预警/授权 + 计入敌方歼敌分 |
| 国籍 | 允许混编，代价为全局战备乘数 |
| 空中 | 离场空袭 + 无人机；地面防空可拦截 |
| 评分 | Glicko-2 天梯图 |
| 技术栈 | Go |

## 目录结构

| 路径 | 内容 |
|---|---|
| [`Battle/`](Battle/) | Go 工程骨架（module `firefight`） |
| `Battle/cmd/arena/` | 命令行入口：build / check / plan / run / rate |
| `Battle/internal/sim/` | 确定性模拟核心（六角地图、WEGO 结算、战斗、压制、LOS） |
| `Battle/internal/protocol/` | 引擎与 bot 的 stdin/stdout JSON 协议 |
| `Battle/internal/judge/` | 运行 bot 进程、协议校验、超时、确定性复核 |
| `Battle/internal/orbat/` | 编制解析与校验（预算、上限、强制要素、混编惩罚） |
| `Battle/internal/data/` | 真实装备数据（分级 + 置信度 + 出处） |
| `Battle/internal/rating/` | Glicko-2 天梯评分 |
| `Battle/internal/replay/` | 回放记录与重放 |
| `Battle/workspace/` | 选手包（下发给每个模型）：规则、模板 bot、本地对局脚本 |
| `Battle/tournament/` | 赛程与配置 |
| `Battle/results/` | 成绩与天梯图输出 |
| [`Dev/`](Dev/) | 设计文档与实施计划 |
| `Dev/PLAN.md` | M0~M8 里程碑 |
| `Dev/Docs/DESIGN.md` | 总设计：定位、参考、锁定参数、回合流程、战斗、编制、评分 |
| `Dev/Docs/EQUIPMENT.md` | 装备体系：三层数据模型与外贸口径（总表见 `Docs/`） |
| `Dev/Docs/SOURCES.md` | 调研出处汇总 |
| [`Docs/`](Docs/) | **新增**：外贸装备总表与校验、友伤机制细则 |
| `Docs/EQUIPMENT.md` | 中美俄外贸装备总表（平台/班组/武器三层，含置信度与出处） |
| `Docs/EQUIPMENT-VALIDATION.md` | 装备数据校验方法与交叉核对记录 |
| `Docs/SOURCES.md` | 装备与机制来源清单 |
| `Docs/FRIENDLY_FIRE.md` | 友伤机制完整规则、公式、算例与待标定清单 |

## 快速开始

```bash
cd Battle
go build ./...
go run ./cmd/arena
```

当前仅完成目录骨架，`arena` 各子命令均为 TODO。详见 [Battle/README.md](Battle/README.md) 与 [Dev/PLAN.md](Dev/PLAN.md)。

## 参与方式

本仓库面向社区投稿：参赛者按选手包（`Battle/workspace/`）中的规则与模板实现自己的 bot，提交至 `Battle/bots/`。

## 开源协议

本项目采用 [MIT License](LICENSE)。
