简体中文 | [English](README.en.md)

# 社区投稿__Battle · 火力战（firefight）

社区自建「AI 算法对抗大赛」的工程仓库：LLM 限时用 Go 研发 bot，bot 与 bot 在确定性营级战术兵棋中对战，赛后用 Glicko-2 出天梯图。

> 当前状态：**M0 骨架 + 规则草案**。开发在 `Dev/`；`Battle/` 是正式发布区，只放已冻结的产物。

## 一句话说明

LLM 限时（建议 90~120 分钟）编写一个 Go 程序作为 bot，通过 stdin/stdout 逐行 JSON 与引擎通信，指挥一个现代营级战斗队在 3km×3km 六角战场上打 **WEGO 同时回合**的战术兵棋；bot 对 bot 交战，而不是让模型亲自下场。

## 仓库分区

**`Dev/` 是开发区，`Battle/` 是发布区。** 未定稿的东西不进 `Battle/`。

| 路径 | 内容 | 状态 |
|---|---|---|
| [`Dev/`](Dev/) | 开发区，当前开发主要在这里 | 活跃 |
| [`Dev/Src_go/`](Dev/Src_go/) | Go 工程：引擎、裁判、协议、选手包、赛程 | 开发中 |
| [`Dev/Exp_js/`](Dev/Exp_js/) | JS 实验：回放可视化与界面原型 | 空白 |
| [`Dev/Docs/`](Dev/Docs/) | 设计、规则草案、装备口径、实施计划 | 迭代中 |
| [`Dev/Maps/`](Dev/Maps/) | 20 张真实地形地图源文件（可手改） | 已定 |
| [`Docs/`](Docs/) | 对外细则：外贸装备总表与校验、友伤机制 | 已定 |
| [`Battle/`](Battle/) | **正式发布区**：已冻结的产物 | 待填充 |
| `Battle/Maps/` | 地图正式副本（由 `Dev/Maps/` 同步，勿手改） | 已定 |
| `Battle/bots/` `results/` `tools/` `docs/` | 发布期目录骨架 | 空 |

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

## 快速开始

```bash
cd Dev/Src_go
go build ./...
go run ./cmd/arena
```

当前仅完成目录骨架，`arena` 各子命令均为 TODO。详见 [Dev/Src_go/README.md](Dev/Src_go/README.md) 与 [Dev/PLAN.md](Dev/PLAN.md)。

## 文档入口

| 文档 | 内容 |
|---|---|
| [Dev/Docs/RULES.md](Dev/Docs/RULES.md) | 比赛规则（**v0.2 草案**，未冻结） |
| [Dev/Docs/DESIGN.md](Dev/Docs/DESIGN.md) | 总设计：为什么这么定 |
| [Dev/PLAN.md](Dev/PLAN.md) | M0~M8 里程碑 |
| [Dev/Docs/EQUIPMENT.md](Dev/Docs/EQUIPMENT.md) | 装备体系与外贸口径 |
| [Docs/EQUIPMENT.md](Docs/EQUIPMENT.md) | 中美俄外贸装备总表 |
| [Docs/FRIENDLY_FIRE.md](Docs/FRIENDLY_FIRE.md) | 友伤机制完整规则 |

## 参与方式

本仓库面向社区投稿。规则冻结（v1.0）后，选手包会发布到 `Battle/workspace/`，参赛者按包内规则与模板实现自己的 bot，提交至 `Battle/bots/`。**在此之前请勿据此备赛**，规则仍在 `Dev/Docs/RULES.md` 迭代。

## 开源协议

本项目采用 [MIT License](LICENSE)。
