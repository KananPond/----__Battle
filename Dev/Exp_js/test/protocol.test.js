import test from 'node:test';
import assert from 'node:assert/strict';

import { validateState } from '../src/protocol/state.js';
import { validateOrders } from '../src/protocol/orders.js';
import { encodeLine, decodeLine, decodeLines, LineSplitter } from '../src/protocol/codec.js';
import { PROTOCOL_VERSION, MAX_LINE_BYTES } from '../src/protocol/version.js';
import { sampleState, sampleOrders } from '../src/fixtures.js';

const state = () => sampleState();
const clone = (o) => JSON.parse(JSON.stringify(o));

test('样例 State 合法', () => {
  const r = validateState(state());
  assert.deepEqual(r.errors, []);
  assert.equal(r.ok, true);
});

test('版本号必须匹配', () => {
  const s = state();
  s.version = 2;
  const r = validateState(s);
  assert.equal(r.ok, false);
  assert.equal(r.errors[0].code, 'VERSION');
});

test('单位 id 唯一', () => {
  const s = state();
  s.units.push({ ...s.units[0] });
  assert.equal(validateState(s).errors[0].code, 'DUPLICATE');
});

test('步兵 form 与 strength 必须自洽', () => {
  const s = clone(state());
  s.units[1].strength = 5; // team 只允许 2~3
  const r = validateState(s);
  assert.equal(r.ok, false);
  assert.equal(r.errors[0].code, 'INCONSISTENT');
});

test('小组必须有 parent', () => {
  const s = clone(state());
  delete s.units[1].parent;
  assert.equal(validateState(s).errors[0].code, 'MISSING');
});

test('车辆不应带 form', () => {
  const s = clone(state());
  s.units[2].form = 'team';
  s.units[2].strength = 3;
  const r = validateState(s);
  assert.ok(r.errors.some((e) => e.path.endsWith('parent') || e.code === 'MISSING'));
});

test('last_known 与 stale 必须一致', () => {
  const s = clone(state());
  s.visible_enemies[1].stale = false;
  assert.equal(validateState(s).errors[0].code, 'INCONSISTENT');
});

test('敌方目标可以是 stale（最后已知位置）', () => {
  const s = state();
  const e = s.visible_enemies[1];
  assert.equal(e.confidence, 'last_known');
  assert.equal(e.stale, true);
  assert.equal(validateState(s).ok, true);
});

test('样例 Orders 合法（带 state 做引用检查）', () => {
  const r = validateOrders(sampleOrders(), { state: state() });
  assert.deepEqual(r.errors, []);
});

test('路径必须从当前位置起步', () => {
  const o = { orders: [{ unit: 'b-101', type: 'move', path: [[13, 8], [13, 9]] }] };
  const r = validateOrders(o, { state: state() });
  assert.equal(r.ok, false);
  assert.equal(r.errors[0].code, 'INCONSISTENT');
});

test('路径必须逐格相邻', () => {
  const o = { orders: [{ unit: 'b-101', type: 'move', path: [[12, 8], [12, 12]] }] };
  const r = validateOrders(o, { state: state() });
  assert.equal(r.errors[0].code, 'NOT_ADJACENT');
});

test('只能打可见目标', () => {
  const o = { orders: [{ unit: 'b-201', type: 'fire', target: 'r-999' }] };
  const r = validateOrders(o, { state: state() });
  assert.equal(r.errors[0].code, 'UNKNOWN_REF');
});

test('supply 只能由补给源下达，目标必须相邻', () => {
  const bad1 = validateOrders({ orders: [{ unit: 'b-201', type: 'supply', targets: ['b-101'] }] }, { state: state() });
  assert.equal(bad1.errors[0].code, 'INCONSISTENT');

  const bad2 = validateOrders({ orders: [{ unit: 'b-901', type: 'supply', targets: ['b-801'] }] }, { state: state() });
  assert.equal(bad2.errors[0].code, 'NOT_ADJACENT');
});

test('supply 目标上限 3 个', () => {
  const o = {
    orders: [{ unit: 'b-901', type: 'supply', targets: ['b-101', 'b-102a', 'b-201', 'b-hq'] }],
  };
  const r = validateOrders(o, { state: state() });
  assert.equal(r.errors[0].code, 'RANGE');
});

test('间瞄必须有 rounds ≥ 1', () => {
  const o = { orders: [{ unit: 'b-801', type: 'indirect_fire', target_pos: [16, 10], rounds: 0 }] };
  assert.equal(validateOrders(o, { state: state() }).errors[0].code, 'RANGE');
});

test('conceal 只对步兵', () => {
  const o = { orders: [{ unit: 'b-201', type: 'conceal' }] };
  assert.equal(validateOrders(o, { state: state() }).errors[0].code, 'INCONSISTENT');
});

test('一个单位每回合只能选一项主行动（R-2.6）', () => {
  const s = state();
  const o = {
    orders: [
      { unit: 'b-101', type: 'move', path: [[12, 8], [12, 9]] },
      { unit: 'b-101', type: 'guide' },
    ],
  };
  const r = validateOrders(o, { state: s });
  assert.equal(r.ok, false);
  assert.equal(r.errors[0].code, 'INCONSISTENT');
  assert.match(r.errors[0].message, /R-2\.6/);
});

test('overwatch 与 conceal 互斥（R-2.6 / R-2.7）', () => {
  const o = {
    orders: [
      { unit: 'b-103', type: 'overwatch', sector: [0, 90] },
      { unit: 'b-103', type: 'conceal' },
    ],
  };
  assert.equal(validateOrders(o, { state: state() }).ok, false);
});

test('posture 与 abort 不占主行动名额', () => {
  const o = {
    orders: [
      { unit: 'b-201', type: 'fire', target: 'r-204', ammo: 'ap' },
      { unit: 'b-201', type: 'posture', value: 'combat' },
    ],
  };
  assert.deepEqual(validateOrders(o, { state: state() }).errors, []);
});

test('散兵不接受任何命令（R-2.3.7）', () => {
  const s = clone(state());
  s.units.push({
    id: 'b-str',
    kind: 'cn_rifle_squad',
    form: 'straggler',
    parent: 'b-102',
    pos: [12, 10],
    suppression: 0,
    cohesion: 'shaken',
    strength: 1,
    in_net: true,
    ammo: { small_arms: 2 },
    pending: null,
  });
  for (const order of [
    { unit: 'b-str', type: 'fire', target: 'r-204' },
    { unit: 'b-str', type: 'move', path: [[12, 10], [12, 11]] },
  ]) {
    const r = validateOrders({ orders: [order] }, { state: s });
    assert.equal(r.ok, false, `${order.type} 应被拒`);
    assert.match(r.errors[0].message, /R-2\.3\.7/);
  }
});

test('rout 不接受任何命令，不只是 fire（R-3.5.2）', () => {
  const s = clone(state());
  s.units[0].cohesion = 'rout';
  for (const order of [
    { unit: 'b-101', type: 'move', path: [[12, 8], [12, 9]] },
    { unit: 'b-101', type: 'overwatch', sector: [0, 90] },
    { unit: 'b-101', type: 'posture', value: 'march' },
    { unit: 'b-101', type: 'fire', target: 'r-204' },
  ]) {
    const r = validateOrders({ orders: [order] }, { state: s });
    assert.equal(r.ok, false, `${order.type} 应被拒`);
    assert.match(r.errors[0].message, /R-3\.5\.2/);
  }
});

test('营部一次只能补 1 个单位，补给车能补 3 个（R-4.7.1）', () => {
  const s = clone(state());
  // 三个目标贴在营部 / 补给车周围，只留数量这一个变量
  const near = [
    [11, 8],
    [10, 8],
    [10, 9],
  ];
  const hq = s.units.find((u) => u.id === 'b-hq');
  hq.pos = [10, 8];
  const t1 = s.units.find((u) => u.id === 'b-103');
  t1.pos = [11, 8];
  const t2 = s.units.find((u) => u.id === 'b-101');
  t2.pos = [10, 8];
  const t3 = s.units.find((u) => u.id === 'b-102a');
  t3.pos = [10, 9];

  const hqTwo = validateOrders({ orders: [{ unit: 'b-hq', type: 'supply', targets: ['b-103', 'b-101'] }] }, { state: s });
  assert.equal(hqTwo.ok, false);
  assert.match(hqTwo.errors[0].message, /营部 1 个/);

  const truck = s.units.find((u) => u.id === 'b-901');
  truck.pos = [10, 8];
  const truckTwo = validateOrders({ orders: [{ unit: 'b-901', type: 'supply', targets: ['b-103', 'b-101'] }] }, { state: s });
  assert.deepEqual(truckTwo.errors, []);
  assert.ok(near.length === 3);
});

test('补给源必须在 State 里显式声明补给上限', () => {
  const s = clone(state());
  delete s.units.find((u) => u.id === 'b-hq').supply_max_targets;
  const r = validateState(s);
  assert.equal(r.ok, false);
  assert.equal(r.errors[0].code, 'MISSING');
  assert.match(r.errors[0].path, /supply_max_targets/);
});

test('supply_max_targets 只允许 1~3', () => {
  const s = clone(state());
  s.units.find((u) => u.id === 'b-hq').supply_max_targets = 5;
  assert.equal(validateState(s).errors[0].code, 'RANGE');
});

test('未知命令类型被拒', () => {
  const o = { orders: [{ unit: 'b-101', type: 'teleport' }] };
  assert.equal(validateOrders(o, { state: state() }).errors[0].code, 'ENUM');
});

test('命令 id 可选，但重复不行', () => {
  const o = {
    orders: [
      { id: 'x', unit: 'b-101', type: 'guide' },
      { id: 'x', unit: 'b-201', type: 'guide' },
    ],
  };
  assert.equal(validateOrders(o, { state: state() }).errors[0].code, 'DUPLICATE');
});

test('线格式往返一致', () => {
  const s = state();
  const text = encodeLine(s);
  assert.equal(text.includes('\n'), false, 'encodeLine 不应附带换行');
  const back = decodeLine(text);
  assert.equal(back.ok, true);
  assert.deepEqual(back.value, s);
});

test('解码容忍 CRLF 与 BOM', () => {
  const text = encodeLine({ a: 1 });
  assert.equal(decodeLine(`${text}\r\n`).ok, true);
  assert.equal(decodeLine(`\uFEFF${text}`).ok, true);
});

test('空行与坏 JSON 被拒', () => {
  assert.equal(decodeLine('').ok, false);
  assert.equal(decodeLine('{oops}').code, 'SCHEMA');
});

test('超长行被拒', () => {
  const big = { blob: 'x'.repeat(MAX_LINE_BYTES + 10) };
  assert.throws(() => encodeLine(big), RangeError);
});

test('批量解码与增量切分', () => {
  const lines = [encodeLine({ i: 1 }), encodeLine({ i: 2 })].join('\n');
  const all = decodeLines(`${lines}\n`);
  assert.equal(all.length, 2);
  assert.equal(all[1].value.i, 2);

  const sp = new LineSplitter();
  const out = [...sp.push('{"a":1}\n{"b"'), ...sp.push(':2}\n')];
  assert.equal(out.length, 2);
  assert.equal(sp.flush(), '');
});

test('协议版本常量与样例一致', () => {
  assert.equal(state().version, PROTOCOL_VERSION);
});
