# Dev/Exp_js · M1 参考实现（协议 + 数据层）

火力战 M1 的 **JS 参考实现**。功能对应 PLAN.md 的 M1：

- `internal/protocol` → `src/protocol/`：State / Orders 结构、JSON 编解码、版本号、校验
- `internal/data` → `src/data/`：平台 / 班组 / 武器三层装备目录，加载与校验
- 验收：**能序列化一帧 State 与 Orders；数据表可加载、可校验**

不是玩具：`scripts/demo.js` 会真的起一个 bot 子进程，走 stdin/stdout 逐行 JSON 跑完一个来回。

> 规则依据：[../Docs/RULES.md](../Docs/RULES.md) v0.6 · 协议条款 `R-9`

## 跑起来

```bash
cd Dev/Exp_js
node --test              # 41 个测试
node scripts/check.js    # 自检：目录 + 协议 + 负例
node scripts/demo.js     # 端到端：引擎(本脚本) ↔ bot 子进程
```

无依赖，Node ≥ 20 即可。

## 目录

```
src/protocol/
  version.js   协议版本、线长上限、网格规模、堆叠上限
  enums.js     side / phase / posture / cohesion / form / confidence / 弹种 / 命令类型 / 拒绝码 / 友伤源
  hex.js       平顶六角、奇数列北偏半格；邻接、距离、路径连续性
  errors.js    错误码与收集器（校验结果是数据，不抛异常）
  state.js     State 校验（含 form/strength/parent 自洽、三级可见性一致性）
  orders.js    Orders 校验（含路径起点、目标可见性、补给相邻、conceal 仅步兵）
  codec.js     逐行 JSON 编解码、行长限制、增量切分器
src/data/
  catalog.json 35 平台 / 9 班组 / 36 武器，逐条带置信度与出处
  catalog.js   加载 + 三层引用校验 + 索引
src/fixtures.js          样例 State / Orders / ORBAT
examples/template-bot.js 模板 bot（stdin → stdout）
scripts/check.js         自检（含 10 个负例）
scripts/demo.js          端到端演示
test/                    41 个测试
```

## 协议要点（实现时最容易踩的几处）

| 约定 | 说明 |
|---|---|
| `pos` 一律 `[col, row]` | 全协议统一，不再有 `target_hex` 那种另一套写法 |
| 步兵三形态 | `form` + `strength` + `parent` 三者必须自洽：squad 5–6、team 2–3、straggler 1；非 squad 必须带 `parent` |
| 三级可见性 | `confidence` 与 `stale` 必须一致：`last_known` ⇔ `stale=true` |
| 命令 id | 可选；引擎缺省生成 `<unit>-<turn>-<index>` 并在 `pending` / `rejections` 回传 |
| 路径 | 必须从单位当前位置起步、逐格相邻；跳格直接 `NOT_ADJACENT` |
| 主行动互斥 | 一个单位每回合只能有一项主行动（move / fire / overwatch / guide / air_strike / conceal / supply / indirect_fire）；`posture` 与 `abort` 不占名额 |
| 单位级禁令 | `straggler` 不接受任何命令（R-2.3.7）；`rout` 不接受任何新命令（R-3.5.2） |
| 补给 | 只有带 `supply` 池的单位能下 `supply`；目标必须相邻；上限由 `supply_max_targets` 给出（营部 1、补给车 3） |
| 拒绝码 | `FF-BLOCKED` / `NO_LOS` / `OUT_OF_RANGE` / `INSUFFICIENT_AMMO` / `INVALID_PATH` / `STACK_FULL` / `C2_DELAYED` / `UNIT_DESTROYED` |

六角格几何与地图管线一致（`tools/atlas_build.py` 的 `hex_m`）：平顶、奇数列向北偏半格。这点搞错的话，路径校验会把所有合法的斜向移动判成跳跃。

## 数据层

三层模型照 [../Docs/EQUIPMENT.md](../Docs/EQUIPMENT.md)：**平台 / 班组 / 武器**。

- 每件装备必带 `confidence`（high / medium / low）与 `source`。**没有出处的不许进目录**，校验器会直接拒。
- 造价 `cost_usd`、可用量 `available` 一并给出，供 M4 的 orbat 预算裁决用。
- 班组校验一条硬规则：**武器件数合计 = strength**（6 人班配 6 件主武器）。这条能挡住"3 人班配 6 支枪"这类抄错。
- 弹种基数 `ammo_base` 是**逐型号的真实载弹量**（Pantsir-S1 12 发、Tor-M2E 8 发、BTR-82A 为 30mm 炮弹），出处见条目上的 `source`。`class` 只做归类，**不参与数值**——同一个 `class` 下不同型号的数值本来就不同。
- `R-4.6` 那张按大类的参考基数表是**缺省兜底值**（某型号没填时才取用），不是权威值，也不构成"同类必须一致"的约束。装备数值的权威是 [Docs/EQUIPMENT.md](../../Docs/EQUIPMENT.md)。
- 轻装甲车辆的 `armor_mm` 给 `null`，防护结论写在 `special`（如 `resists_14.5mm`）——**不把"抗弹口径"伪装成 RHA 厚度**。

覆盖：三国 × 主战坦克 / 步战 / 装输 / 自行炮 / 火箭炮 / 防空 / 无人机 / 营部 / 连部 / 补给车，外加班组三种编成。
**不是全表**——`Docs/EQUIPMENT.md` 里的其余型号按同一 schema 补即可，补完跑 `node scripts/check.js` 就知道有没有抄错。

## 有意不做的

- **不实现模拟**：命中、穿甲、压制、LOS 属于 M2，这里只管"消息长什么样"。
- **不裁决规则**：`conceal` 只对步兵、`supply` 必须相邻这类**结构上能判的**才校验；"这个目标有没有 LOS"留给引擎，因为协议里没有全量地形。
- **不做预算**：orbat 的预算 / 单类上限 / 强制要素是 M4 的事。

## 与 Go 版的关系

这份代码是**字段冻结前的参考实现**：先用 JS 把字段和边界情况跑通（改一行就见效），定稿后再把结构体搬进 `Dev/Src_go/internal/protocol`。

移植时只需要照抄三样东西：`State` / `Orders` 的字段表、枚举值、错误码。校验逻辑可以重写，但**校验规则本身**（比如"路径必须从当前位置起步"）是契约，不能各写一套。

## 后续

- 回放可视化（M5）：读逐帧 State 快照播放，协议已经够用
- 战术调试面板：把可见性、C2 延迟、压制值画出来，方便标定 21 项【待标定】
