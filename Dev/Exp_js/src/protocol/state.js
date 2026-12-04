/**
 * State（引擎 → bot）的结构校验。对应 RULES.md R-9.1。
 *
 * 只做结构与一致性校验，不做规则裁决——"这个单位能不能看见那个敌人"属于引擎的事。
 */

import {
  PHASE,
  SIDE,
  POSTURE,
  COHESION,
  FORM,
  CONFIDENCE,
  ENEMY_CLASS,
  AMMO_TYPE,
  FF_CAUSE,
  REJECT_REASON,
  OBJECTIVE_OWNER,
  isEnum,
  enumHint,
} from './enums.js';
import { ERR, Errors, check, isPlainObject, isInt } from './errors.js';
import { PROTOCOL_VERSION, GRID, SQUAD_FULL_STRENGTH, MAX_SUPPLY_TARGETS } from './version.js';
import { inBounds, fmt } from './hex.js';

/** 压制值上限。R-2.4 标【待标定】，暂按归一的 0~1 处理。 */
export const SUPPRESSION_MAX = 1;

/** 步兵形态对应的人数区间（R-2.3.1）。 */
const STRENGTH_BY_FORM = Object.freeze({
  squad: [5, SQUAD_FULL_STRENGTH],
  team: [2, 3],
  straggler: [1, 1],
});

/**
 * @param {unknown} state
 * @param {{grid?:{cols:number,rows:number}}} [opts]
 * @returns {{ok:boolean, errors:{code:string,path:string,message:string}[]}}
 */
export function validateState(state, opts = {}) {
  const grid = opts.grid ?? GRID;
  const errs = new Errors();

  if (!isPlainObject(state)) {
    errs.add(ERR.TYPE, '$', 'State 必须是对象');
    return errs.result();
  }

  if (state.version !== PROTOCOL_VERSION) {
    errs.add(ERR.VERSION, '$.version', `协议版本必须是 ${PROTOCOL_VERSION}，收到 ${JSON.stringify(state.version)}`);
  }
  if (!isInt(state.turn) || state.turn < 0) {
    errs.add(ERR.RANGE, '$.turn', 'turn 必须是非负整数');
  }
  check(isEnum(state.phase, PHASE), errs, ERR.ENUM, '$.phase', `phase 必须是 ${enumHint(PHASE)}`);
  check(isEnum(state.side, SIDE), errs, ERR.ENUM, '$.side', `side 必须是 ${enumHint(SIDE)}`);

  validateUnits(state.units, errs, grid);
  validateEnemies(state.visible_enemies, errs, grid);
  validateTerrain(state.terrain, errs, grid);
  validateObjectives(state.objectives, errs, grid);
  validateWarnings(state.friendly_fire_warning, errs);
  validateRejections(state.rejections, errs);

  return errs.result();
}

function validateUnits(units, errs, grid) {
  if (!Array.isArray(units)) {
    errs.add(ERR.TYPE, '$.units', 'units 必须是数组');
    return;
  }
  const seen = new Set();
  units.forEach((u, i) => {
    const p = `$.units[${i}]`;
    if (!isPlainObject(u)) {
      errs.add(ERR.TYPE, p, '单位必须是对象');
      return;
    }
    if (typeof u.id !== 'string' || u.id.length === 0) {
      errs.add(ERR.MISSING, `${p}.id`, '单位缺少 id');
    } else if (seen.has(u.id)) {
      errs.add(ERR.DUPLICATE, `${p}.id`, `单位 id 重复：${u.id}`);
    } else {
      seen.add(u.id);
    }

    if (typeof u.kind !== 'string' || u.kind.length === 0) {
      errs.add(ERR.MISSING, `${p}.kind`, '单位缺少 kind');
    }

    if (!Array.isArray(u.pos) || u.pos.length !== 2 || !u.pos.every(isInt)) {
      errs.add(ERR.TYPE, `${p}.pos`, 'pos 必须是 [col, row] 两个整数');
    } else if (!inBounds(u.pos, grid)) {
      errs.add(ERR.RANGE, `${p}.pos`, `pos ${fmt(u.pos)} 越界（${grid.cols}×${grid.rows}）`);
    }

    if (u.facing !== undefined && (!isInt(u.facing) || u.facing < 0 || u.facing > 359)) {
      errs.add(ERR.RANGE, `${p}.facing`, 'facing 必须是 0~359 的整数');
    }
    if (u.posture !== undefined && !isEnum(u.posture, POSTURE)) {
      errs.add(ERR.ENUM, `${p}.posture`, `posture 必须是 ${enumHint(POSTURE)}`);
    }
    if (u.cohesion !== undefined && !isEnum(u.cohesion, COHESION)) {
      errs.add(ERR.ENUM, `${p}.cohesion`, `cohesion 必须是 ${enumHint(COHESION)}`);
    }
    if (u.concealed !== undefined && typeof u.concealed !== 'boolean') {
      errs.add(ERR.TYPE, `${p}.concealed`, 'concealed 必须是布尔值');
    }
    if (typeof u.in_net !== 'boolean') {
      errs.add(ERR.TYPE, `${p}.in_net`, 'in_net 必须是布尔值');
    }
    if (typeof u.suppression !== 'number' || u.suppression < 0 || u.suppression > SUPPRESSION_MAX) {
      errs.add(ERR.RANGE, `${p}.suppression`, `suppression 必须是 0~${SUPPRESSION_MAX} 的数`);
    }

    validateForm(u, p, errs);
    validateAmmo(u.ammo, `${p}.ammo`, errs, false);
    validateAmmo(u.supply, `${p}.supply`, errs, true);
    validateSupplyCap(u, p, errs);
    validatePending(u.pending, `${p}.pending`, errs);
  });
}

/**
 * 补给源每回合可补几个单位（R-4.7.1：营部 1 个、补给车 3 个）。
 *
 * 引擎必须显式给出，别让协议层去猜 `kind` 命名——猜错就是把规则判错。
 */
function validateSupplyCap(u, p, errs) {
  const hasPool = u.supply !== undefined;
  if (u.supply_max_targets === undefined) {
    if (hasPool) {
      errs.add(ERR.MISSING, `${p}.supply_max_targets`, '有 supply 池就必须给 supply_max_targets（营部 1、补给车 3，R-4.7.1）');
    }
    return;
  }
  if (!isInt(u.supply_max_targets) || u.supply_max_targets < 1 || u.supply_max_targets > MAX_SUPPLY_TARGETS) {
    errs.add(
      ERR.RANGE,
      `${p}.supply_max_targets`,
      `supply_max_targets 必须是 1~${MAX_SUPPLY_TARGETS} 的整数（R-4.7.1）`,
    );
    return;
  }
  if (!hasPool) {
    errs.add(ERR.INCONSISTENT, `${p}.supply_max_targets`, '没有 supply 池的单位不应带 supply_max_targets');
  }
}

/** 步兵的 form / strength / parent 三者必须自洽（R-2.3）。 */
function validateForm(u, p, errs) {
  const hasForm = u.form !== undefined;
  const hasStrength = u.strength !== undefined;

  if (!hasForm && !hasStrength) return; // 非步兵单位（车辆、火炮、补给车）

  if (!hasForm) {
    errs.add(ERR.MISSING, `${p}.form`, '给了 strength 就必须给 form');
    return;
  }
  if (!isEnum(u.form, FORM)) {
    errs.add(ERR.ENUM, `${p}.form`, `form 必须是 ${enumHint(FORM)}`);
    return;
  }
  if (!hasStrength) {
    errs.add(ERR.MISSING, `${p}.strength`, '步兵单位必须给 strength（当前人数）');
    return;
  }
  if (!isInt(u.strength) || u.strength < 1) {
    errs.add(ERR.RANGE, `${p}.strength`, 'strength 必须是 ≥1 的整数');
    return;
  }

  const [lo, hi] = STRENGTH_BY_FORM[u.form];
  if (u.strength < lo || u.strength > hi) {
    errs.add(
      ERR.INCONSISTENT,
      `${p}.strength`,
      `form=${u.form} 的人数应为 ${lo}~${hi}，收到 ${u.strength}（R-2.3.1）`,
    );
  }

  if (u.form === 'squad') {
    if (u.parent !== undefined && u.parent !== null) {
      errs.add(ERR.INCONSISTENT, `${p}.parent`, 'form=squad 不应带 parent');
    }
  } else if (typeof u.parent !== 'string' || u.parent.length === 0) {
    errs.add(ERR.MISSING, `${p}.parent`, `form=${u.form} 必须指回原班 parent`);
  }
}

/** ammo / supply 都是「弹种 → 非负整数」。supply 允许为空对象。 */
function validateAmmo(obj, p, errs, allowEmpty) {
  if (obj === undefined) return;
  if (!isPlainObject(obj)) {
    errs.add(ERR.TYPE, p, '必须是对象');
    return;
  }
  const keys = Object.keys(obj);
  if (keys.length === 0 && !allowEmpty) {
    errs.add(ERR.INCONSISTENT, p, '弹药对象不能为空');
  }
  for (const k of keys) {
    if (!isEnum(k, AMMO_TYPE)) {
      errs.add(ERR.ENUM, `${p}.${k}`, `未知弹种，应为 ${enumHint(AMMO_TYPE)}`);
      continue;
    }
    if (!isInt(obj[k]) || obj[k] < 0) {
      errs.add(ERR.RANGE, `${p}.${k}`, '弹药数是 ≥0 的整数');
    }
  }
}

/** pending 是 R-3.5.5 的可观测性字段。 */
function validatePending(pending, p, errs) {
  if (pending === null || pending === undefined) return;
  if (!isPlainObject(pending)) {
    errs.add(ERR.TYPE, p, 'pending 必须是对象或 null');
    return;
  }
  if (typeof pending.order_id !== 'string' || pending.order_id.length === 0) {
    errs.add(ERR.MISSING, `${p}.order_id`, 'pending 缺少 order_id');
  }
  if (!isInt(pending.ready_turn) || pending.ready_turn < 0) {
    errs.add(ERR.RANGE, `${p}.ready_turn`, 'ready_turn 必须是非负整数');
  }
  if (!isInt(pending.delay) || pending.delay < 0) {
    errs.add(ERR.RANGE, `${p}.delay`, 'delay 必须是非负整数');
  }
}

function validateEnemies(list, errs, grid) {
  if (!Array.isArray(list)) {
    errs.add(ERR.TYPE, '$.visible_enemies', 'visible_enemies 必须是数组');
    return;
  }
  const seen = new Set();
  list.forEach((e, i) => {
    const p = `$.visible_enemies[${i}]`;
    if (!isPlainObject(e)) {
      errs.add(ERR.TYPE, p, '必须是对象');
      return;
    }
    if (typeof e.id !== 'string' || e.id.length === 0) {
      errs.add(ERR.MISSING, `${p}.id`, '缺少 id');
    } else if (seen.has(e.id)) {
      errs.add(ERR.DUPLICATE, `${p}.id`, `敌方 id 重复：${e.id}`);
    } else {
      seen.add(e.id);
    }

    if (!Array.isArray(e.pos) || e.pos.length !== 2 || !e.pos.every(isInt)) {
      errs.add(ERR.TYPE, `${p}.pos`, 'pos 必须是 [col, row] 两个整数');
    } else if (!inBounds(e.pos, grid)) {
      errs.add(ERR.RANGE, `${p}.pos`, `pos ${fmt(e.pos)} 越界`);
    }

    check(isEnum(e.cls, ENEMY_CLASS), errs, ERR.ENUM, `${p}.cls`, `cls 必须是 ${enumHint(ENEMY_CLASS)}`);
    const confOk = check(
      isEnum(e.confidence, CONFIDENCE),
      errs,
      ERR.ENUM,
      `${p}.confidence`,
      `confidence 必须是 ${enumHint(CONFIDENCE)}`,
    );
    if (typeof e.stale !== 'boolean') {
      errs.add(ERR.TYPE, `${p}.stale`, 'stale 必须是布尔值');
    }
    if (confOk && typeof e.stale === 'boolean') {
      if (e.confidence === 'last_known' && e.stale !== true) {
        errs.add(ERR.INCONSISTENT, `${p}.stale`, 'confidence=last_known 时 stale 必须为 true');
      }
      if (e.confidence !== 'last_known' && e.stale === true) {
        errs.add(ERR.INCONSISTENT, `${p}.confidence`, 'stale=true 时 confidence 必须是 last_known');
      }
    }
    if (!isInt(e.last_seen_turn) || e.last_seen_turn < 0) {
      errs.add(ERR.RANGE, `${p}.last_seen_turn`, 'last_seen_turn 必须是非负整数');
    }
  });
}

function validateTerrain(terrain, errs, grid) {
  if (!isPlainObject(terrain)) {
    errs.add(ERR.TYPE, '$.terrain', 'terrain 必须是对象');
    return;
  }
  const g = terrain.grid;
  if (!Array.isArray(g) || g.length !== 2 || !g.every(isInt)) {
    errs.add(ERR.TYPE, '$.terrain.grid', 'grid 必须是 [cols, rows]');
  } else if (g[0] !== grid.cols || g[1] !== grid.rows) {
    errs.add(ERR.INCONSISTENT, '$.terrain.grid', `grid 应为 [${grid.cols}, ${grid.rows}]，收到 [${g[0]}, ${g[1]}]`);
  }
  if (!Array.isArray(terrain.cells)) {
    errs.add(ERR.TYPE, '$.terrain.cells', 'cells 必须是数组（首帧全量，其后仅变化格）');
  }
}

function validateObjectives(list, errs, grid) {
  if (!Array.isArray(list)) {
    errs.add(ERR.TYPE, '$.objectives', 'objectives 必须是数组');
    return;
  }
  list.forEach((o, i) => {
    const p = `$.objectives[${i}]`;
    if (!isPlainObject(o)) {
      errs.add(ERR.TYPE, p, '必须是对象');
      return;
    }
    if (typeof o.id !== 'string' || o.id.length === 0) errs.add(ERR.MISSING, `${p}.id`, '缺少 id');
    if (!Array.isArray(o.pos) || o.pos.length !== 2 || !o.pos.every(isInt)) {
      errs.add(ERR.TYPE, `${p}.pos`, 'pos 必须是 [col, row]');
    } else if (!inBounds(o.pos, grid)) {
      errs.add(ERR.RANGE, `${p}.pos`, `pos ${fmt(o.pos)} 越界`);
    }
    check(isEnum(o.owner, OBJECTIVE_OWNER), errs, ERR.ENUM, `${p}.owner`, `owner 必须是 ${enumHint(OBJECTIVE_OWNER)}`);
  });
}

function validateWarnings(list, errs) {
  if (list === undefined) return;
  if (!Array.isArray(list)) {
    errs.add(ERR.TYPE, '$.friendly_fire_warning', '必须是数组');
    return;
  }
  list.forEach((w, i) => {
    const p = `$.friendly_fire_warning[${i}]`;
    if (!isPlainObject(w)) {
      errs.add(ERR.TYPE, p, '必须是对象');
      return;
    }
    if (typeof w.order_id !== 'string' || w.order_id.length === 0) {
      errs.add(ERR.MISSING, `${p}.order_id`, '缺少 order_id');
    }
    check(isEnum(w.cause, FF_CAUSE), errs, ERR.ENUM, `${p}.cause`, `cause 必须是 ${enumHint(FF_CAUSE)}`);
    if (!isInt(w.friendlies_in_radius) || w.friendlies_in_radius < 0) {
      errs.add(ERR.RANGE, `${p}.friendlies_in_radius`, '必须是非负整数');
    }
    if (typeof w.estimated_p_ff !== 'number' || w.estimated_p_ff < 0 || w.estimated_p_ff > 1) {
      errs.add(ERR.RANGE, `${p}.estimated_p_ff`, '必须是 0~1 的数');
    }
  });
}

function validateRejections(list, errs) {
  if (list === undefined) return;
  if (!Array.isArray(list)) {
    errs.add(ERR.TYPE, '$.rejections', '必须是数组');
    return;
  }
  list.forEach((r, i) => {
    const p = `$.rejections[${i}]`;
    if (!isPlainObject(r)) {
      errs.add(ERR.TYPE, p, '必须是对象');
      return;
    }
    if (typeof r.order_id !== 'string' || r.order_id.length === 0) {
      errs.add(ERR.MISSING, `${p}.order_id`, '缺少 order_id');
    }
    check(isEnum(r.reason, REJECT_REASON), errs, ERR.ENUM, `${p}.reason`, `reason 必须是 ${enumHint(REJECT_REASON)}`);
  });
}
