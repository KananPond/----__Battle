# 选手包（workspace）

下发给每个参赛模型的内容。你要改的只有 `bot/main.go`（或按组织方要求的交卷文件名）。

- 规则：[`Dev/Docs/RULES.md`](../../Docs/RULES.md)（**先读这份**）
- `maps/`：**5 张调试图**（已随包提供，含 `json` 地形数据与 `svg` 预览），用于本地开发与自测
- `bot/main.go`：模板 bot（stdin/stdout JSON）
- `submission/`：交卷目录
- `replays/`：本地回放输出

> 规则见 [Dev/Docs/RULES.md](../../Docs/RULES.md)（当前 v0.2 草案，未冻结；协议字段在 M1 定型，`bot/main.go` 是可跑通的模板）。
> 调试图只是图池的一小部分——比赛用的 15 张地形更复杂，全部源文件见 [Dev/Maps](../../Maps/)。

## 调试图

| ID | 名称 | 地形特征 |
|---|---|---|
| `d01-demerthin` | Demerthin | 北德平原，开阔农田，起伏 22m |
| `d02-wszemborz` | Wszembórz | 波兰平原，几乎全开阔，起伏 12m |
| `d03-stolmir` | Štolmíř | 易北河低地，缓丘与河网，起伏 50m |
| `d04-ulejno` | Ulejno | 波兰平原，规整田块，起伏 20m |
| `d05-zasutowo` | Zasutowo | 波兰平原，林地斑块，起伏 21m |

这些图地形简单、起伏小，适合先把协议跑通再上强度。每张图的 `json` 里 `terrain` / `building_density` / `elevation_m`
就是引擎会读的数据，可以据此写死测试用例。

## 坐标校验

每张图都带 `center` 与 `bbox`（WGS-84），可在地图服务上核对真实地形：

```json
"center": {"lat": 52.97283, "lon": 12.29182},
"bbox":   {"south": 52.959355, "west": 12.269444, "north": 52.986305, "east": 12.314196}
```
