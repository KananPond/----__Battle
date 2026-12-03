import test from 'node:test';
import assert from 'node:assert/strict';

import { loadCatalog, validateCatalog } from '../src/data/catalog.js';

const catalog = loadCatalog();

test('目录可加载且规模合理', () => {
  const s = catalog.stats();
  assert.ok(s.weapons >= 30, `武器 ${s.weapons}`);
  assert.ok(s.squads === 9, '三国 × 三种编成');
  assert.ok(s.platforms >= 30, `平台 ${s.platforms}`);
});

test('三个国家都有主战装备', () => {
  for (const cc of ['CN', 'US', 'RU']) {
    const units = catalog.byCountry(cc);
    assert.ok(units.some((u) => u.role === 'mbt'), `${cc} 缺主战坦克`);
    assert.ok(units.some((u) => u.role === 'ifv' || u.role === 'apc'), `${cc} 缺步战/装输`);
    assert.ok(units.some((u) => u.class === 'hq'), `${cc} 缺指挥后勤`);
  }
});

test('每个班组的武器件数等于人数', () => {
  for (const sq of catalog.squads()) {
    const total = sq.weapons.reduce((a, w) => a + w.count, 0);
    assert.equal(total, sq.strength, `${sq.id}：${total} 件 vs ${sq.strength} 人`);
  }
});

test('班组与平台引用的武器都在武器层', () => {
  const weaponIds = new Set(catalog.weapons().map((w) => w.id));
  for (const u of [...catalog.squads(), ...catalog.platforms()]) {
    for (const w of u.weapons ?? []) {
      const id = typeof w === 'string' ? w : w.weapon;
      assert.ok(weaponIds.has(id), `${u.id} 引用了不存在的武器 ${id}`);
    }
  }
});

test('每条数据都带出处与置信度（DESIGN §9）', () => {
  for (const item of [...catalog.squads(), ...catalog.platforms(), ...catalog.weapons()]) {
    assert.ok(typeof item.source === 'string' && item.source.length > 0, `${item.id} 缺出处`);
    assert.ok(['high', 'medium', 'low'].includes(item.confidence), `${item.id} 置信度非法`);
  }
});

test('补给源与 C2 源存在', () => {
  assert.ok(catalog.isSupplySource('cn_supply_truck'));
  assert.ok(catalog.isSupplySource('cn_battalion_hq'));
  assert.ok(catalog.isC2Source('cn_battalion_hq'));
  assert.ok(catalog.isC2Source('cn_company_hq'));
  assert.equal(catalog.isSupplySource('cn_vt4'), false);
});

test('id 全局唯一', () => {
  const seen = new Set();
  for (const item of [...catalog.squads(), ...catalog.platforms(), ...catalog.weapons()]) {
    assert.equal(seen.has(item.id), false, `重复 id ${item.id}`);
    seen.add(item.id);
  }
});

test('校验器能挡住缺出处的数据', () => {
  const raw = structuredClone(catalog.raw);
  delete raw.weapons[0].source;
  const r = validateCatalog(raw);
  assert.equal(r.ok, false);
  assert.ok(r.errors.some((e) => e.path.endsWith('.source')));
});

test('校验器能挡住件数不符的班组', () => {
  const raw = structuredClone(catalog.raw);
  raw.squads[0].weapons[0].count += 1;
  const r = validateCatalog(raw);
  assert.equal(r.ok, false);
  assert.ok(r.errors.some((e) => e.code === 'INCONSISTENT'));
});

test('校验器能挡住悬空的武器引用', () => {
  const raw = structuredClone(catalog.raw);
  raw.platforms[0].weapons.push('nonexistent_gun');
  const r = validateCatalog(raw);
  assert.equal(r.ok, false);
  assert.ok(r.errors.some((e) => e.code === 'UNKNOWN_REF'));
});

test('列装的可用量是整数', () => {
  for (const u of [...catalog.squads(), ...catalog.platforms()]) {
    assert.ok(Number.isInteger(u.available) && u.available >= 0, `${u.id}`);
  }
});
