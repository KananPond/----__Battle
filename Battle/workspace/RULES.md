# 规则（草案占位）

> 完整规则待实现，以下为骨架。数值一律待标定，不写死。

## 目标
指挥一个营级战斗队，在 3km×3km 战场上通过占点、歼敌与瓦解敌方士气取胜。

## 回合流程（WEGO）
1. 引擎下发回合状态 State（己方全部单位 + 已点亮敌方 + 地形 + 目标）。
2. bot 对所有单位下达命令 Orders。
3. 引擎同时结算：侦察 → 直射/机会射击 → 移动 → 压制处理 → 间瞄/空袭。
4. 回放本回合，进入下一回合。

## 单位与武器
- 最低单位：步兵班（6 人整体，武器编成可选；重创解体为战斗小组）。
- 非最低阶单位有行军/战斗两态，切换消耗移动力。
- 装备为真实型号（**中美俄均使用各自外贸/对外军售型号**），数值分级并标注置信度。

## 友伤（Friendly Fire）
- 七类触发源：间瞄散布、空袭 danger close、直射穿越友军、同格混战、面杀伤溅射、制导误锁、己方雷区。
- 引擎在 `State.friendly_fire_warning` 预言风险；间瞄/空袭命令默认 `accept_fratricide=false`，
  预测半径内有友军会被**拒绝执行**；显式 `accept_fratricide=true` 才放行并承担风险。
- 友伤概率随烟幕/夜战、单位密度、C2 中断、混编战备乘数 `K` 下降而上升。
- 己方误伤损失**计入敌方歼敌分**，并额外打击己方凝聚力与 C2。
- 完整规则见仓库 [Docs/FRIENDLY_FIRE.md](../../Docs/FRIENDLY_FIRE.md)。

## 协议（stdin/stdout JSON，每行一条）
- 引擎 → bot：`State`（含 `friendly_fire_warning`）
- bot → 引擎：`Orders`（间瞄/空袭命令含 `accept_fratricide`、`abort_if_warning`）

字段定义见 `internal/protocol`（待实现）。
