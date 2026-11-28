[简体中文](README.md) | English

# Community Submission__Battle · Firefight

A community-built engineering repo for an "AI Algorithm Battle" competition: LLMs develop a bot in Go under a time limit, bots fight bots in a deterministic battalion-level tactical wargame, and results are ranked with Glicko-2.

> Status: **project skeleton (M0)**. The directory layout, design docs and implementation plan are in place; rules, values and the simulation engine are still being implemented.

## In one sentence

Under a time limit (90–120 minutes recommended), an LLM writes a Go program as a bot that talks to the engine over line-delimited JSON on stdin/stdout, commanding a modern battalion combat team on a 3 km × 3 km hex grid in a **WEGO simultaneous-turn** tactical wargame. Bots fight bots — the model never plays the game directly.

## Core settings (locked)

| Item | Decision |
|---|---|
| Scale | Battalion: 3–4 maneuver companies + fire support company + battalion HQ |
| Unit echelons | Squad / vehicle / gun (base) + platoon / company (on-map; march / combat stances) |
| Minimum unit | 6-man infantry squad (weapon composition selectable; heavy losses break it into fire teams) |
| Map | Hexes of 100 m, 30×30 (3 km × 3 km) |
| Resolution | WEGO simultaneous turns; the bot issues orders for all units; includes command delay (C2) |
| Order of battle | One `orbat.json` for the whole event; budget + per-category caps + mandatory elements |
| Equipment | Real equipment data (US / China / Russia, **each using its own export/FMS variants**) with tier + confidence + sources |
| Friendly fire | Seven trigger types + warning/authorization + losses count toward the enemy's kill score |
| Nationality | Mixed formations allowed, costing a global readiness multiplier |
| Air | Off-map airstrikes + UAVs; ground air defense can intercept |
| Rating | Glicko-2 ladder |
| Tech stack | Go |

## Repository layout

| Path | Contents |
|---|---|
| [`Battle/`](Battle/) | Go project skeleton (module `firefight`) |
| `Battle/cmd/arena/` | CLI entry: build / check / plan / run / rate |
| `Battle/internal/sim/` | Deterministic simulation core (hex map, WEGO resolution, combat, suppression, LOS) |
| `Battle/internal/protocol/` | Engine ↔ bot stdin/stdout JSON protocol |
| `Battle/internal/judge/` | Run bot processes, protocol validation, timeouts, determinism re-checks |
| `Battle/internal/orbat/` | Order-of-battle parsing and validation (budget, caps, mandatory elements, mixed-formation penalty) |
| `Battle/internal/data/` | Real equipment data (tier + confidence + sources) |
| `Battle/internal/rating/` | Glicko-2 ladder rating |
| `Battle/internal/replay/` | Replay recording and playback |
| `Battle/workspace/` | Contestant package (shipped to each model): rules, template bot, local match script |
| `Battle/tournament/` | Schedule and configuration |
| `Battle/results/` | Results and ladder output |
| [`Dev/`](Dev/) | Design docs and implementation plan |
| `Dev/PLAN.md` | Milestones M0–M8 |
| `Dev/Docs/DESIGN.md` | Overall design: positioning, references, locked parameters, turn flow, combat, order of battle, rating |
| `Dev/Docs/EQUIPMENT.md` | Equipment system: three-layer data model and export-only policy (master tables under `Docs/`) |
| `Dev/Docs/SOURCES.md` | Research sources |
| [`Docs/`](Docs/) | **New**: export-equipment master tables + validation, friendly-fire rules |
| `Docs/EQUIPMENT.md` | US/China/Russia export equipment master tables (platform / squad / weapon layers, confidence + sources) |
| `Docs/EQUIPMENT-VALIDATION.md` | Data validation method and cross-check log |
| `Docs/SOURCES.md` | Equipment and mechanics source list |
| `Docs/FRIENDLY_FIRE.md` | Friendly-fire rules, formulas, worked example, calibration TODO |

## Quick start

```bash
cd Battle
go build ./...
go run ./cmd/arena
```

Only the directory skeleton exists so far; all `arena` subcommands are TODOs. See [Battle/README.md](Battle/README.md) and [Dev/PLAN.md](Dev/PLAN.md) for details.

## Contributing

This repo is open to community submissions: contestants implement their own bot following the rules and template in the contestant package (`Battle/workspace/`) and submit it under `Battle/bots/`.

## License

Released under the [MIT License](LICENSE).
