/**
 * Orders（bot → 引擎）的结构校验。对应 RULES.md R-9.2 / R-9.3。
 *
 * 传入 state 时会做引用检查（单位是否存在、目标是否可见、路径是否从当前位置起步、
 * 补给是否相邻）。不传 state 则只做结构检查。
 */

import { ORDER_TYPE, AMMO_TYPE, POSTURE, isEnum, enumHint } from './enums.js';
import { ERR, Errors, check, isPlainObject, isInt } from './errors.js';
import { PROTOCOL_VERSION, GRID } from './version.js';
import { inBounds, isAdjacent, isContiguousPath, fmt } from './hex.js';

const MAX_SUPPLY_TARGETS = 3;

/**
 * @param {unknown} payload
 * @param {{state?:object, grid?:{cols:number,rows:number}}} [opts]
 * @returns {{ok:boolean, errors:{code:string,path:string,message:string}[]}}
 */
export function validateOrders(payload, opts = {}) {
  const grid = opts.grid ?? GRID;
  const state = opts.state ?? null;
  const errs = new Errors();

  if (!isPlainObject(payload)) {
    errs.add(ERR.TYPE, '$', 'Orders 必须是对象');
    return errs.result();
  }
  if (payload.version !== undefined && payload.version !== PROTOCOL_VERSION) {
    errs.add(ERR.VERSION, '$.version', `协议版本必须是 ${PROTOCOL_VERSION}`);
  }
  if (!Array.isArray(payload.orders)) {
    errs.add(ERR.TYPE, '$.orders', 'orders 必须是数组');
    return errs.result();
  }

  const units = state ? indexUnits(state.units) : null;
  const enemies = state ? indexEnemies(state.visible_enemies) : null;
  const seenIds = new Set();

  payload.orders.forEach((o, i) => {
    const p = `$.orders[${i}]`;
    if (!isPlainObject(o)) {
      errs.add(ERR.TYPE, p, '命令必须是对象');
      return;
    }
    if (o.id !== undefined) {
      if (typeof o.id !== 'string' || o.id.length === 0) {
        errs.add(ERR.TYPE, `${p}.id`, 'id 必须是非空字符串或省略');
      } else if (seenIds.has(o.id)) {
        errs.add(ERR.DUPLICATE, `${p}.id`, `命令 id 重复：${o.id}`);
      } else {
        seenIds.add(o.id);
      }
    }
    if (typeof o.unit !== 'string' || o.unit.length === 0) {
      errs.add(ERR.MISSING, `${p}.unit`, '缺少 unit');
      return;
    }
    if (!check(isEnum(o.type, ORDER_TYPE), errs, ERR.ENUM, `${p}.type`, `type 必须是 ${enumHint(ORDER_TYPE)}`)) {
      return;
    }

    const unit = units ? units.get(o.unit) : undefined;
    if (units && !unit) {
      errs.add(ERR.UNKNOWN_REF, `${p}.unit`, `单位不存在或已不在场上：${o.unit}`);
    }

    switch (o.type) {
      case 'move':
        validateMove(o, p, grid, unit, errs);
        break;
      case 'fire':
        validateFire(o, p, unit, enemies, errs);
        break;
      case 'overwatch':
        validateOverwatch(o, p, errs);
        break;
      case 'conceal':
        validateConceal(o, p, unit, errs);
        break;
      case 'supply':
        validateSupply(o, p, grid, unit, units, errs);
        break;
      case 'indirect_fire':
        validateIndirect(o, p, grid, errs);
        break;
      case 'air_strike':
        validateTargetPos(o, p, grid, errs);
        break;
      case 'posture':
        check(isEnum(o.value, POSTURE), errs, ERR.ENUM, `${p}.value`, `value 必须是 ${enumHint(POSTURE)}`);
        break;
      case 'guide':
        break;
      case 'abort':
        if (typeof o.order_id !== 'string' || o.order_id.length === 0) {
          errs.add(ERR.MISSING, `${p}.order_id`, 'abort 必须给出要撤销的 order_id');
        }
        break;
      default:
        break;
    }
  });

  return errs.result();
}

function indexUnits(list) {
  const m = new Map();
  if (Array.isArray(list)) for (const u of list) if (u && typeof u.id === 'string') m.set(u.id, u);
  return m;
}

function indexEnemies(list) {
  const m = new Map();
  if (Array.isArray(list)) for (const e of list) if (e && typeof e.id === 'string') m.set(e.id, e);
  return m;
}

function validateMove(o, p, grid, unit, errs) {
  if (!Array.isArray(o.path) || o.path.length < 2) {
    errs.add(ERR.MISSING, `${p}.path`, 'move 需要长度 ≥2 的连续格序列');
    return;
  }
  let boundsOk = true;
  o.path.forEach((pos, k) => {
    if (!Array.isArray(pos) || pos.length !== 2 || !pos.every(isInt)) {
      errs.add(ERR.TYPE, `${p}.path[${k}]`, '路径点必须是 [col, row]');
      boundsOk = false;
      return;
    }
    if (!inBounds(pos, grid)) {
      errs.add(ERR.RANGE, `${p}.path[${k}]`, `路径点 ${fmt(pos)} 越界`);
      boundsOk = false;
    }
  });
  if (!boundsOk) return;

  const contig = isContiguousPath(o.path);
  if (!contig.ok) {
    errs.add(ERR.NOT_ADJACENT, `${p}.path[${contig.index}]`, '路径必须逐格相邻，不可跳跃（R-9.3）');
  }
  if (unit && Array.isArray(unit.pos)) {
    const [c0, r0] = o.path[0];
    if (c0 !== unit.pos[0] || r0 !== unit.pos[1]) {
      errs.add(ERR.INCONSISTENT, `${p}.path[0]`, `路径必须从单位当前位置 ${fmt(unit.pos)} 起步`);
    }
  }
}

function validateFire(o, p, unit, enemies, errs) {
  if (typeof o.target !== 'string' || o.target.length === 0) {
    errs.add(ERR.MISSING, `${p}.target`, 'fire 需要 target');
  } else if (enemies && !enemies.has(o.target)) {
    errs.add(ERR.UNKNOWN_REF, `${p}.target`, `目标不可见：${o.target}（R-4.1 只能打 detected 及以上）`);
  }
  if (o.ammo !== undefined && !isEnum(o.ammo, AMMO_TYPE)) {
    errs.add(ERR.ENUM, `${p}.ammo`, `ammo 必须是 ${enumHint(AMMO_TYPE)}`);
  }
  if (unit && typeof unit.cohesion === 'string' && unit.cohesion === 'rout') {
    errs.add(ERR.INCONSISTENT, `${p}.unit`, 'rout 单位不接受新命令（R-3.5.2）');
  }
}

function validateOverwatch(o, p, errs) {
  if (!Array.isArray(o.sector) || o.sector.length !== 2 || !o.sector.every(Number.isFinite)) {
    errs.add(ERR.TYPE, `${p}.sector`, 'sector 必须是 [起始方位, 结束方位]');
    return;
  }
  const [a, b] = o.sector;
  if (a < 0 || a > 360 || b < 0 || b > 360) {
    errs.add(ERR.RANGE, `${p}.sector`, '方位角必须在 0~360 之间');
  }
  if (a === b) {
    errs.add(ERR.INCONSISTENT, `${p}.sector`, '射界不能退化为一条线，至少要有 1° 扇面');
  }
}

function validateConceal(o, p, unit, errs) {
  if (unit && (unit.form === undefined || !['squad', 'team'].includes(unit.form))) {
    errs.add(ERR.INCONSISTENT, `${p}.unit`, 'conceal 只对步兵班 / 战斗小组有效（R-2.7）');
  }
}

function validateSupply(o, p, grid, unit, units, errs) {
  if (!Array.isArray(o.targets) || o.targets.length === 0) {
    errs.add(ERR.MISSING, `${p}.targets`, 'supply 需要 targets 数组');
    return;
  }
  if (o.targets.length > MAX_SUPPLY_TARGETS) {
    errs.add(ERR.RANGE, `${p}.targets`, `一次最多补给 ${MAX_SUPPLY_TARGETS} 个单位（R-4.7.2）`);
  }
  if (unit && unit.supply === undefined) {
    errs.add(ERR.INCONSISTENT, `${p}.unit`, '该单位不是补给源（没有 supply 池），不能下达 supply');
  }
  if (!units) return;
  o.targets.forEach((tid, k) => {
    if (typeof tid !== 'string' || tid.length === 0) {
      errs.add(ERR.TYPE, `${p}.targets[${k}]`, 'targets 里必须是单位 id 字符串');
      return;
    }
    const target = units.get(tid);
    if (!target) {
      errs.add(ERR.UNKNOWN_REF, `${p}.targets[${k}]`, `补给目标不存在：${tid}`);
      return;
    }
    if (unit && Array.isArray(unit.pos) && Array.isArray(target.pos)) {
      const same = unit.pos[0] === target.pos[0] && unit.pos[1] === target.pos[1];
      if (!same && !isAdjacent(unit.pos, target.pos)) {
        errs.add(ERR.NOT_ADJACENT, `${p}.targets[${k}]`, `补给目标 ${tid} 必须与补给源相邻（R-4.7.2）`);
      }
    }
  });
}

function validateIndirect(o, p, grid, errs) {
  validateTargetPos(o, p, grid, errs);
  if (!isInt(o.rounds) || o.rounds < 1) {
    errs.add(ERR.RANGE, `${p}.rounds`, 'rounds 必须是 ≥1 的整数（R-4.6）');
  }
  if (o.accept_fratricide !== undefined && typeof o.accept_fratricide !== 'boolean') {
    errs.add(ERR.TYPE, `${p}.accept_fratricide`, 'accept_fratricide 必须是布尔值');
  }
  if (o.abort_if_warning !== undefined && typeof o.abort_if_warning !== 'boolean') {
    errs.add(ERR.TYPE, `${p}.abort_if_warning`, 'abort_if_warning 必须是布尔值');
  }
}

function validateTargetPos(o, p, grid, errs) {
  if (!Array.isArray(o.target_pos) || o.target_pos.length !== 2 || !o.target_pos.every(isInt)) {
    errs.add(ERR.TYPE, `${p}.target_pos`, 'target_pos 必须是 [col, row]');
    return;
  }
  if (!inBounds(o.target_pos, grid)) {
    errs.add(ERR.RANGE, `${p}.target_pos`, `落点 ${fmt(o.target_pos)} 越界`);
  }
}
