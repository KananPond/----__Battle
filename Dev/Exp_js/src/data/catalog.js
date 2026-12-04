/**
 * 装备目录（M1 的数据层）。三层：平台 / 班组 / 武器。
 *
 * 只做「加载 + 结构校验 + 索引」，不做平衡裁决——预算、单类上限、可用量由 orbat 层裁。
 */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import { UNIT_CLASS, SENSOR, AMMO_TYPE, isEnum, enumHint } from '../protocol/enums.js';
import { ERR, Errors, check, isPlainObject, isInt } from '../protocol/errors.js';

const HERE = dirname(fileURLToPath(import.meta.url));

/** 目录默认路径。 */
export const CATALOG_PATH = join(HERE, 'catalog.json');

const COUNTRIES = Object.freeze(['CN', 'US', 'RU']);
const CONFIDENCE_LEVELS = Object.freeze(['high', 'medium', 'low']);
const LAYERS = Object.freeze(['weapons', 'squads', 'platforms']);

/**
 * 从磁盘读目录。同步读——M1 阶段只在启动时读一次。
 * @param {string} [path]
 */
export function loadCatalog(path = CATALOG_PATH) {
  const raw = readFileSync(path, 'utf8');
  const data = JSON.parse(raw);
  const res = validateCatalog(data);
  if (!res.ok) {
    const detail = res.errors.map((e) => `  ${e.code} ${e.path}: ${e.message}`).join('\n');
    throw new Error(`装备目录校验失败（${res.errors.length} 处）：\n${detail}`);
  }
  return indexCatalog(data);
}

/**
 * 结构校验。
 * @param {unknown} cat
 */
export function validateCatalog(cat) {
  const errs = new Errors();

  if (!isPlainObject(cat)) {
    errs.add(ERR.TYPE, '$', '目录必须是对象');
    return errs.result();
  }
  if (!isInt(cat.version) || cat.version < 1) {
    errs.add(ERR.RANGE, '$.version', 'version 必须是 ≥1 的整数');
  }
  for (const layer of LAYERS) {
    if (!Array.isArray(cat[layer])) {
      errs.add(ERR.TYPE, `$.${layer}`, `${layer} 必须是数组`);
    }
  }
  if (errs.count > 0) return errs.result();

  const allIds = new Map();

  cat.weapons.forEach((w, i) => validateWeapon(w, `$.weapons[${i}]`, errs, allIds));
  cat.squads.forEach((s, i) => validateSquad(s, `$.squads[${i}]`, errs, allIds));
  cat.platforms.forEach((p, i) => validatePlatform(p, `$.platforms[${i}]`, errs, allIds));

  // 跨层引用：班组与平台引用的武器必须存在
  const weaponIds = new Set(cat.weapons.map((w) => w.id));
  for (const layer of ['squads', 'platforms']) {
    cat[layer].forEach((u, i) => {
      if (!Array.isArray(u.weapons)) return;
      u.weapons.forEach((entry, k) => {
        const id = isPlainObject(entry) ? entry.weapon : entry;
        if (typeof id !== 'string' || !weaponIds.has(id)) {
          errs.add(ERR.UNKNOWN_REF, `$.${layer}[${i}].weapons[${k}]`, `武器不存在：${id}`);
        }
      });
    });
  }

  return errs.result();
}

function validateCommon(u, p, errs, allIds, { requireStrength }) {
  if (!isPlainObject(u)) {
    errs.add(ERR.TYPE, p, '必须是对象');
    return false;
  }
  if (typeof u.id !== 'string' || u.id.length === 0) {
    errs.add(ERR.MISSING, `${p}.id`, '缺少 id');
  } else if (allIds.has(u.id)) {
    errs.add(ERR.DUPLICATE, `${p}.id`, `id 与其他条目重复：${u.id}`);
  } else {
    allIds.set(u.id, true);
  }
  if (typeof u.model !== 'string' || u.model.length === 0) errs.add(ERR.MISSING, `${p}.model`, '缺少 model');
  if (!isEnum(u.country, COUNTRIES)) errs.add(ERR.ENUM, `${p}.country`, `country 必须是 ${enumHint(COUNTRIES)}`);
  check(isEnum(u.class, UNIT_CLASS), errs, ERR.ENUM, `${p}.class`, `class 必须是 ${enumHint(UNIT_CLASS)}`);
  check(isEnum(u.sensor, SENSOR), errs, ERR.ENUM, `${p}.sensor`, `sensor 必须是 ${enumHint(SENSOR)}`);
  check(isEnum(u.confidence, CONFIDENCE_LEVELS), errs, ERR.ENUM, `${p}.confidence`, `confidence 必须是 ${enumHint(CONFIDENCE_LEVELS)}`);
  if (typeof u.source !== 'string' || u.source.length === 0) {
    errs.add(ERR.MISSING, `${p}.source`, '缺少出处——没有出处的数值不许进目录（DESIGN §9）');
  }
  if (typeof u.cost_usd !== 'number' || u.cost_usd < 0) errs.add(ERR.RANGE, `${p}.cost_usd`, '造价必须是非负数');
  if (!isInt(u.available) || u.available < 0) errs.add(ERR.RANGE, `${p}.available`, '可用量必须是非负整数');
  validateAmmoBase(u.ammo_base, `${p}.ammo_base`, errs);
  if (u.supply !== undefined) validateAmmoBase(u.supply, `${p}.supply`, errs);
  if (requireStrength && (!isInt(u.strength) || u.strength < 1)) {
    errs.add(ERR.RANGE, `${p}.strength`, 'strength 必须是 ≥1 的整数');
  }
  return true;
}

function validateWeapon(w, p, errs, allIds) {
  if (!isPlainObject(w)) {
    errs.add(ERR.TYPE, p, '必须是对象');
    return;
  }
  if (typeof w.id !== 'string' || w.id.length === 0) {
    errs.add(ERR.MISSING, `${p}.id`, '缺少 id');
  } else if (allIds.has(w.id)) {
    errs.add(ERR.DUPLICATE, `${p}.id`, `id 与其他条目重复：${w.id}`);
  } else {
    allIds.set(w.id, true);
  }
  if (typeof w.model !== 'string' || w.model.length === 0) errs.add(ERR.MISSING, `${p}.model`, '缺少 model');
  if (!isEnum(w.country, COUNTRIES)) errs.add(ERR.ENUM, `${p}.country`, `country 必须是 ${enumHint(COUNTRIES)}`);
  if (typeof w.kind !== 'string' || w.kind.length === 0) errs.add(ERR.MISSING, `${p}.kind`, '缺少 kind');
  if (typeof w.range_m !== 'number' || w.range_m <= 0) errs.add(ERR.RANGE, `${p}.range_m`, '射程必须是正数');
  check(isEnum(w.confidence, CONFIDENCE_LEVELS), errs, ERR.ENUM, `${p}.confidence`, `confidence 必须是 ${enumHint(CONFIDENCE_LEVELS)}`);
  if (typeof w.source !== 'string' || w.source.length === 0) errs.add(ERR.MISSING, `${p}.source`, '缺少出处');
}

function validateSquad(s, p, errs, allIds) {
  if (!validateCommon(s, p, errs, allIds, { requireStrength: true })) return;
  if (!Array.isArray(s.weapons) || s.weapons.length === 0) {
    errs.add(ERR.MISSING, `${p}.weapons`, '班组必须给出武器编成');
    return;
  }
  s.weapons.forEach((entry, k) => {
    if (!isPlainObject(entry)) {
      errs.add(ERR.TYPE, `${p}.weapons[${k}]`, '编成项必须是 {weapon, count}');
      return;
    }
    if (!isInt(entry.count) || entry.count < 1) {
      errs.add(ERR.RANGE, `${p}.weapons[${k}].count`, 'count 必须是 ≥1 的整数');
    }
  });
  const total = s.weapons.reduce((acc, e) => acc + (isInt(e.count) ? e.count : 0), 0);
  if (total !== s.strength) {
    errs.add(
      ERR.INCONSISTENT,
      `${p}.weapons`,
      `武器件数合计 ${total} 与 strength=${s.strength} 不一致：一个 6 人班配 6 件主武器`,
    );
  }
}

function validatePlatform(pl, p, errs, allIds) {
  if (!validateCommon(pl, p, errs, allIds, { requireStrength: false })) return;
  if (!Array.isArray(pl.weapons)) {
    errs.add(ERR.TYPE, `${p}.weapons`, 'weapons 必须是数组（可以为空）');
  }
  if (pl.armor_mm !== undefined && pl.armor_mm !== null) {
    if (!isPlainObject(pl.armor_mm)) {
      errs.add(ERR.TYPE, `${p}.armor_mm`, 'armor_mm 必须是 {front,side,rear} 或 null');
    } else {
      for (const face of ['front', 'side', 'rear']) {
        const v = pl.armor_mm[face];
        if (v === undefined || v === null) continue;
        if (!Array.isArray(v) || v.length !== 2 || !v.every((x) => typeof x === 'number')) {
          errs.add(ERR.TYPE, `${p}.armor_mm.${face}`, '必须是 [下限, 上限] 或 null');
        }
      }
    }
  }
}

function validateAmmoBase(obj, p, errs) {
  if (obj === undefined) return;
  if (!isPlainObject(obj)) {
    errs.add(ERR.TYPE, p, '必须是对象');
    return;
  }
  for (const [k, v] of Object.entries(obj)) {
    if (!isEnum(k, AMMO_TYPE)) {
      errs.add(ERR.ENUM, `${p}.${k}`, `未知弹种，应为 ${enumHint(AMMO_TYPE)}`);
      continue;
    }
    if (!isInt(v) || v < 0) errs.add(ERR.RANGE, `${p}.${k}`, '发数必须是 ≥0 的整数');
  }
}

/**
 * 加索引，方便按 id / 国家 / 类别取用。
 * @param {any} cat
 */
export function indexCatalog(cat) {
  const byId = new Map();
  for (const layer of LAYERS) {
    for (const item of cat[layer]) byId.set(item.id, { ...item, layer });
  }

  const pick = (layer, filter = () => true) => cat[layer].filter(filter);

  return {
    raw: cat,
    byId,
    get: (id) => byId.get(id) ?? null,
    must: (id) => {
      const v = byId.get(id);
      if (!v) throw new Error(`装备目录里没有 ${id}`);
      return v;
    },
    platforms: (filter) => pick('platforms', filter),
    squads: (filter) => pick('squads', filter),
    weapons: (filter) => pick('weapons', filter),
    byCountry: (cc) => LAYERS.flatMap((l) => cat[l].filter((x) => x.country === cc)),
    byClass: (cls) => [...cat.platforms, ...cat.squads].filter((x) => x.class === cls),
    /** 某单位可用的弹种（有基数为正就算）。 */
    ammoTypes: (id) => {
      const u = byId.get(id);
      if (!u || !u.ammo_base) return [];
      return Object.entries(u.ammo_base).filter(([, n]) => n > 0).map(([k]) => k);
    },
    /** 是否是补给源。 */
    isSupplySource: (id) => Boolean(byId.get(id)?.supply),
    /** 是否是 C2 源（营部/连部）。 */
    isC2Source: (id) => Boolean(byId.get(id)?.special?.includes('c2_source')),
    stats: () => ({
      weapons: cat.weapons.length,
      squads: cat.squads.length,
      platforms: cat.platforms.length,
      byCountry: COUNTRIES.map((cc) => ({
        country: cc,
        units: [...cat.squads, ...cat.platforms].filter((x) => x.country === cc).length,
      })),
    }),
  };
}
